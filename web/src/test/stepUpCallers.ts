import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, relative, resolve, sep } from "node:path";
import { parse } from "@babel/parser";

// #1279/#1443 — the AST walk behind the step-up caller guards.
// `symbolUses` takes every name bound by an import from a tracked module
// (stepUp, startStepUpPasskey, assertStepUpPasskey, useStepUpProofCore,
// useStepUpProof, useStepUpPasskey, useStepUpDialog) and requires each use
// to be a direct call. `stepUpActions` walks every `.prove(` and
// `.assertPasskey(` call across production source under web/src by name,
// keyed by `relativePath:enclosingFunction`. Each `EXCLUDED` entry covers
// one call at its key (a second call in the same function stays in the list)
// and requires a non-empty reason.
//
// Known limits of this static AST walk (by design, without type info):
// - No scope analysis: a local that shadows a tracked import is reported
//   (fails closed).
// - Computed member calls (`obj[expr]()`) and computed destructuring
//   (`const { [k]: fn } = obj`) fail closed, but a computed property read into
//   a variable (`const fn = proof[k]; fn()`) or `Reflect.get(proof, "prove")`
//   followed by a call is not seen.
// - The direct URL scan flags any string or template literal containing
//   `"/auth/step-up"` outside `api/session.ts` and `api/cluckwork/passkeys.ts`,
//   but does not evaluate string concatenation (`"/auth/" + "step-up"`).
// - Production code importing a helper under `web/src/test/` is not walked.

export const SRC = resolve(process.cwd(), "src");
const API_DIR = resolve(SRC, "api") + sep;
const API_MODULES = new Set([resolve(SRC, "api/client"), resolve(SRC, "api/session")]);
const PASSKEY_API_MODULES = new Set([resolve(SRC, "api/cluckwork"), resolve(SRC, "api/cluckwork/passkeys")]);
const PASSKEY_AUTH_MODULES = new Set([resolve(SRC, "auth/passkey")]);
const PROOF_HOOK_MODULE = resolve(SRC, "components/useStepUpProof");
const DIALOG_HOOK_MODULE = resolve(SRC, "components/useStepUpDialog");
const PROOF_HOOK_MODULES = new Set([PROOF_HOOK_MODULE]);
const DIALOG_HOOK_MODULES = new Set([DIALOG_HOOK_MODULE]);
// Modules allowed to re-export tracked API functions as the API's public face.
const REEXPORTER = resolve(SRC, "api/client.ts");
const CLUCKWORK_REEXPORTER = resolve(SRC, "api/cluckwork.ts");
// Defining file for prove() and assertPasskey(): only prove()'s own call to
// assertPasskey() is excluded from action sites.
const PROOF_HOOK_FILE = resolve(SRC, "components/useStepUpProof.ts");
// The one hook allowed to forward `prove: proof.prove` to its callers (which
// DIALOG_HOOK_TARGET and stepUpActions then walk).
const DIALOG_WRAPPER = resolve(SRC, "components/useStepUpDialog.ts");
// Dynamic locale pack loader (`LAZY_PACKS[language]()`) — the one computed
// method call in production web/src.
const I18N_LOADER = resolve(SRC, "i18n/index.ts");
const ACTION_NAMES = new Set(["prove", "assertPasskey"]);

// Unrelated `.prove(` or `.assertPasskey(` sites under web/src, keyed by
// `relativePath:enclosingFunction` with a non-empty reason. Each entry
// subtracts one call at that key from productionStepUpActions(), so a second
// call in the same function stays in the list; a stale key or an empty/blank
// reason is reported as a violation.
export const EXCLUDED: Record<string, string> = {};

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const TEST_FILE = /\.test\.tsx?$/;

// The module an import or export names, with any .ts/.js-style ending
// dropped, or null for a package import.
function moduleOf(file: string, specifier: unknown): string | null {
  if (typeof specifier !== "string" || !specifier.startsWith(".")) return null;
  return resolve(dirname(file), specifier).replace(SOURCE_FILE, "");
}

export type Node = { type: string; loc?: { start: { line: number } } } & Record<string, unknown>;
export const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && typeof (value as Node).type === "string";
const nameOf = (node: unknown) => isNode(node) ? (node.name ?? node.value) : undefined;

const CALLS = new Set(["CallExpression", "OptionalCallExpression"]);
const MEMBERS = new Set(["MemberExpression", "OptionalMemberExpression"]);
// TypeScript nodes whose identifiers name a type, not a value. Any other TS
// parent, such as `import x = …` or `export = …`, holds a value reference.
const TYPE_POSITIONS = new Set([
  "TSTypeReference", "TSQualifiedName", "TSTypeQuery", "TSImportType", "TSTypePredicate",
  "TSPropertySignature", "TSMethodSignature", "TSInterfaceDeclaration", "TSTypeAliasDeclaration",
  "TSEnumDeclaration", "TSEnumMember", "TSModuleDeclaration", "TSTypeParameter",
  "TSExpressionWithTypeArguments", "TSInterfaceHeritage", "TSClassImplements",
]);
// TypeScript forms that bind or export a value through a name or a dotted
// entity; any tracked name inside one is a violation.
const VALUE_ALIASES = new Set(["TSImportEqualsDeclaration", "TSExportAssignment"]);

// An identifier in these positions names something else, not the import.
const isNotAReference = (parent: Node, key: string) =>
  (MEMBERS.has(parent.type) && key === "property" && !parent.computed)
  || (/^(Object|Class)(Property|Method)$|^ClassPrivateProperty$/.test(parent.type) && key === "key" && !parent.computed)
  || /^Import(Default|Namespace)?Specifier$/.test(parent.type)
  || (/^(LabeledStatement|BreakStatement|ContinueStatement)$/.test(parent.type) && key === "label")
  || TYPE_POSITIONS.has(parent.type);

function identifiersIn(node: unknown): string[] {
  if (!isNode(node)) return [];
  const own = node.type === "Identifier" ? [node.name as string] : [];
  const children = Object.entries(node).filter(([key]) => key !== "loc").flatMap(([, child]) => [child].flat());
  return [...own, ...children.flatMap(identifiersIn)];
}

export interface StepUpUses {
  // Each stepUp() call, named by its enclosing function declarations and
  // function-valued consts ("useFlockAccess.onAssign").
  sites: string[];
  // Every other use, as "line: what".
  violations: string[];
}

export interface StepUpActionWalk extends StepUpUses {
  // Subset of `sites` that call `.assertPasskey(` (pinned to ChangePasswordSection.onSubmit).
  assertPasskeySites: string[];
}

interface WalkTarget {
  modules: Set<string>;
  symbol: string;
  reexporter: string | null;
  skipDynamicInDir: string | null;
}

const STEP_UP_TARGET: WalkTarget = {
  modules: API_MODULES,
  symbol: "stepUp",
  reexporter: REEXPORTER,
  skipDynamicInDir: API_DIR,
};

const START_STEP_UP_PASSKEY_TARGET: WalkTarget = {
  modules: PASSKEY_API_MODULES,
  symbol: "startStepUpPasskey",
  reexporter: CLUCKWORK_REEXPORTER,
  skipDynamicInDir: API_DIR,
};

const LIST_PASSKEYS_TARGET: WalkTarget = {
  modules: PASSKEY_API_MODULES,
  symbol: "listPasskeys",
  reexporter: CLUCKWORK_REEXPORTER,
  skipDynamicInDir: API_DIR,
};

const ASSERT_STEP_UP_PASSKEY_TARGET: WalkTarget = {
  modules: PASSKEY_AUTH_MODULES,
  symbol: "assertStepUpPasskey",
  reexporter: null,
  skipDynamicInDir: null,
};

const CORE_HOOK_TARGET: WalkTarget = {
  modules: PROOF_HOOK_MODULES,
  symbol: "useStepUpProofCore",
  reexporter: null,
  skipDynamicInDir: null,
};

const PROOF_HOOK_TARGET: WalkTarget = {
  modules: PROOF_HOOK_MODULES,
  symbol: "useStepUpProof",
  reexporter: null,
  skipDynamicInDir: null,
};

const PASSKEY_HOOK_TARGET: WalkTarget = {
  modules: PROOF_HOOK_MODULES,
  symbol: "useStepUpPasskey",
  reexporter: null,
  skipDynamicInDir: null,
};

const DIALOG_HOOK_TARGET: WalkTarget = {
  modules: DIALOG_HOOK_MODULES,
  symbol: "useStepUpDialog",
  reexporter: null,
  skipDynamicInDir: null,
};

// `typeof useStepUpDialog<T>` parses as TSInstantiationExpression inside TSTypeQuery.
const isTypeOnlyAncestor = (parent: Node, grand: Node | null) =>
  TYPE_POSITIONS.has(parent.type)
  || (parent.type === "TSInstantiationExpression" && grand !== null && TYPE_POSITIONS.has(grand.type));

interface DynamicImportSite {
  line: number;
  specifier: Node | undefined;
}

interface ParsedModule {
  source: string;
  body: Node[];
  dynamicImports: DynamicImportSite[];
}

// Per-worker parse cache keyed by file path and validated by exact source text,
// so repeated walks (stepUp, useStepUpProof, useStepUpDialog, .prove() actions)
// parse each production file once while still re-parsing immediately if a test
// mutates a file on disk.
const parsedCache = new Map<string, ParsedModule>();

function parseModule(source: string, file: string): ParsedModule {
  const cached = parsedCache.get(file);
  if (cached && cached.source === source) return cached;

  const tree = parse(source, { sourceType: "module", plugins: ["typescript", ...(/x$/.test(extname(file)) ? ["jsx" as const] : [])] });
  const body = tree.program.body as unknown as Node[];
  const dynamicImports: DynamicImportSite[] = [];
  const collectImports = (node: Node, parent: Node | null): void => {
    if (node.type === "ImportExpression") {
      dynamicImports.push({ line: node.loc?.start.line ?? 0, specifier: node.source as Node | undefined });
    } else if (node.type === "Import" && parent && CALLS.has(parent.type)) {
      dynamicImports.push({ line: node.loc?.start.line ?? 0, specifier: (parent.arguments as Node[])[0] });
    }
    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc" || childKey === "start" || childKey === "end" || childKey === "extra") continue;
      if (Array.isArray(child)) {
        for (const item of child) if (isNode(item)) collectImports(item, node);
      } else if (isNode(child)) {
        collectImports(child, node);
      }
    }
  };
  for (const statement of body) collectImports(statement, null);

  const entry: ParsedModule = { source, body, dynamicImports };
  parsedCache.set(file, entry);
  return entry;
}

const STEP_UP_URL_FILES = new Set([
  resolve(SRC, "api/session.ts"),
  resolve(SRC, "api/cluckwork/passkeys.ts"),
]);
const PASSKEYS_LIST_URL_FILES = new Set([resolve(SRC, "api/cluckwork/passkeys.ts")]);

// Returns any string or template literal containing `needle` outside `allowed`,
// so no caller can bypass the tracked API helper with a raw URL string.
function directUrlViolations(body: Node[], file: string, allowed: Set<string>, needle: string, message: string): string[] {
  if (allowed.has(file)) return [];
  const hits: string[] = [];
  const walk = (node: Node): void => {
    const val = node.type === "StringLiteral" ? (node.value as string)
      : node.type === "TemplateElement" ? ((node.value as { cooked?: string } | undefined)?.cooked ?? "")
      : null;
    if (val !== null && val.includes(needle)) {
      hits.push(`${node.loc?.start.line ?? 0}: ${message}`);
    }
    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc" || childKey === "start" || childKey === "end" || childKey === "extra") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) walk(item); }
      else if (isNode(child)) walk(child);
    }
  };
  for (const statement of body) walk(statement);
  return hits;
}

function symbolUses(source: string, file: string, target: WalkTarget): StepUpUses {
  const { body, dynamicImports } = parseModule(source, file);
  const direct = new Set<string>();
  const namespaces = new Set<string>();
  const sites: string[] = [];
  const violations: string[] = target === STEP_UP_TARGET
    ? directUrlViolations(body, file, STEP_UP_URL_FILES, "/auth/step-up", "direct /auth/step-up URL outside api/session.ts or api/cluckwork/passkeys.ts")
    : target === LIST_PASSKEYS_TARGET
      ? directUrlViolations(body, file, PASSKEYS_LIST_URL_FILES, "/auth/passkeys", "direct /auth/passkeys URL outside api/cluckwork/passkeys.ts")
      : [];
  const at = (node: Node) => node.loc?.start.line ?? 0;
  const isTargetModule = (specifier: unknown) => target.modules.has(moduleOf(file, specifier) ?? "");
  const isDefiningFile = target.modules.has(file.replace(SOURCE_FILE, "")) && file !== target.reexporter;
  if (isDefiningFile) direct.add(target.symbol);

  for (const statement of body) {
    if (!isTargetModule((statement.source as Node | undefined)?.value)) continue;
    const specifiers = (statement.specifiers as Node[] | undefined) ?? [];
    if (statement.type === "ImportDeclaration") {
      for (const specifier of specifiers) {
        if (specifier.type === "ImportNamespaceSpecifier") namespaces.add(nameOf(specifier.local) as string);
        if (specifier.type === "ImportSpecifier" && nameOf(specifier.imported) === target.symbol) direct.add(nameOf(specifier.local) as string);
      }
    } else if (file !== target.reexporter) {
      if (statement.type === "ExportAllDeclaration"
        || specifiers.some((s) => s.type === "ExportNamespaceSpecifier" || nameOf(s.local) === target.symbol))
        violations.push(`${at(statement)}: re-export from tracked module`);
    } else if (specifiers.some((s) => s.type === "ExportNamespaceSpecifier"
      || (nameOf(s.local) === target.symbol && nameOf(s.exported) !== target.symbol))
      || (statement.type === "ExportAllDeclaration" && statement.exported)) {
      violations.push(`${at(statement)}: re-exporter renames or nests ${target.symbol}`);
    }
  }

  if (target.skipDynamicInDir === null || !file.startsWith(target.skipDynamicInDir)) {
    for (const { line, specifier } of dynamicImports) {
      // A specifier the walk cannot read could name a tracked module, so it fails.
      const quasis = specifier?.type === "TemplateLiteral" && (specifier.expressions as Node[]).length === 0
        ? (specifier.quasis as Node[]) : null;
      const resolved = specifier?.type === "StringLiteral" ? specifier.value
        : quasis ? (quasis[0]?.value as { cooked?: string } | undefined)?.cooked : undefined;
      if (resolved === undefined) violations.push(`${line}: dynamic import the walk cannot resolve`);
      else if (isTargetModule(resolved)) violations.push(`${line}: dynamic import of a tracked module`);
    }
  }

  if (direct.size === 0 && namespaces.size === 0) return { sites, violations };

  const visit = (node: Node, parent: Node | null, key: string, grand: Node | null, names: string[]): void => {
    let inner = names;
    const id = node.id as Node | undefined;
    if (node.type === "FunctionDeclaration" && id?.name) inner = [...names, id.name as string];
    if (node.type === "VariableDeclarator" && id?.name && /Function/.test((node.init as Node | undefined)?.type ?? ""))
      inner = [...names, id.name as string];

    if (VALUE_ALIASES.has(node.type)) {
      if (identifiersIn(node).some((n) => direct.has(n) || namespaces.has(n)))
        violations.push(`${at(node)}: ${node.type} names a tracked import`);
      return;
    }

    if (node.type === "Identifier" && parent && !isNotAReference(parent, key) && !isTypeOnlyAncestor(parent, grand)) {
      const isSelfDecl = isDefiningFile && node.name === target.symbol && (
        ((parent.type === "FunctionDeclaration" || parent.type === "VariableDeclarator") && key === "id")
        || (parent.type === "ExportSpecifier" && (key === "exported" || (key === "local" && nameOf(parent.exported) === target.symbol)))
      );
      if (isSelfDecl) {
        // The symbol's own declaration/export inside its defining module.
      } else if (direct.has(node.name as string)) {
        if (CALLS.has(parent.type) && key === "callee") sites.push(names.join("."));
        else violations.push(`${at(node)}: ${node.name} used other than as a call`);
      } else if (namespaces.has(node.name as string)) {
        const property = parent.property as Node | undefined;
        const member = MEMBERS.has(parent.type) && key === "object";
        const named = !member ? undefined
          : parent.computed ? (property?.type === "StringLiteral" ? property.value : null) : property?.name;
        if (!member) violations.push(`${at(node)}: namespace ${node.name} used as a value`);
        else if (named === null) violations.push(`${at(node)}: computed member of namespace ${node.name}`);
        else if (named === target.symbol) {
          if (grand && CALLS.has(grand.type) && grand.callee === parent) sites.push(names.join("."));
          else violations.push(`${at(node)}: ${node.name}.${target.symbol} used other than as a call`);
        }
      }
    }

    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc" || childKey === "start" || childKey === "end" || childKey === "extra") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) visit(item, node, childKey, parent, inner); }
      else if (isNode(child)) visit(child, node, childKey, parent, inner);
    }
  };
  for (const statement of body) visit(statement, null, "", null, []);
  return { sites, violations };
}

// Resolves a member or destructuring property key to a static string name, or
// null when a computed expression cannot be read statically.
function staticKeyName(key: Node | undefined, computed: boolean): string | null | undefined {
  if (!key) return undefined;
  if (!computed) {
    if (typeof key.name === "string") return key.name;
    if (typeof key.value === "string") return key.value;
    return undefined;
  }
  if (key.type === "StringLiteral") return key.value as string;
  if (key.type === "TemplateLiteral" && (key.expressions as Node[]).length === 0) {
    return ((key.quasis as Node[])[0]?.value as { cooked?: string } | undefined)?.cooked ?? null;
  }
  return null;
}

// Plain name walk: finds every `.prove(` and `.assertPasskey(` call (including
// destructured bindings and static computed literals) across production code,
// whatever receiver it is called on, keyed by `relativePath:enclosingFunction`.
// Fails closed on non-call reads, unreadable computed calls, and computed
// destructuring (see header comment for known limits).
export function stepUpActions(source: string, file: string): StepUpActionWalk {
  const { body } = parseModule(source, file);
  const at = (node: Node) => node.loc?.start.line ?? 0;
  const rel = relative(SRC, file).replaceAll("\\", "/");
  const sites: string[] = [];
  const assertPasskeySites: string[] = [];
  const violations: string[] = [];
  const destructured = new Map<string, string>();
  const bindingNodes = new Set<Node>();

  const recordSite = (actionName: string, names: string[]) => {
    const site = `${rel}:${names.join(".") || "<top-level>"}`;
    sites.push(site);
    if (actionName === "assertPasskey") assertPasskeySites.push(site);
  };

  // Pass 1: collect destructured `prove` / `assertPasskey` bindings (including
  // aliases) and fail closed on computed or non-identifier destructuring.
  // Inside PROOF_HOOK_FILE, useStepUpProof/useStepUpPasskey destructure the
  // private core's `assertPasskey` to wire/return it; Check C below still
  // catches any direct call to `prove` or `assertPasskey` there.
  const collectDestructured = (node: Node, parent: Node | null, grand: Node | null): void => {
    if (parent && isTypeOnlyAncestor(parent, grand)) return;
    if (node.type === "ObjectPattern") {
      for (const prop of (node.properties as Node[]) ?? []) {
        if (prop.type !== "ObjectProperty") continue;
        const propName = staticKeyName(prop.key as Node | undefined, Boolean(prop.computed));
        if (propName === null) {
          violations.push(`${at(prop)}: computed property in destructuring pattern`);
        } else if (propName && ACTION_NAMES.has(propName)) {
          if (file === PROOF_HOOK_FILE && propName === "assertPasskey") continue;
          const val = prop.value as Node | undefined;
          if (val?.type === "Identifier") {
            destructured.set(val.name as string, propName);
            bindingNodes.add(val);
          } else {
            violations.push(`${at(prop)}: non-identifier binding for ${propName}`);
          }
        }
      }
    }
    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc" || childKey === "start" || childKey === "end" || childKey === "extra") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) collectDestructured(item, node, parent); }
      else if (isNode(child)) collectDestructured(child, node, parent);
    }
  };
  for (const statement of body) collectDestructured(statement, null, null);

  // Pass 2: walk every member access, computed call, and destructured call.
  const isDialogWrapperForward = (node: Node, parent: Node | null, named: string) =>
    file === DIALOG_WRAPPER
    && named === "prove"
    && parent?.type === "ObjectProperty"
    && !parent.computed
    && nameOf(parent.key) === "prove"
    && parent.value === node;

  const isAllowedComputedCall = (node: Node) =>
    file === I18N_LOADER
    && (node.object as Node | undefined)?.type === "Identifier"
    && (node.object as Node).name === "LAZY_PACKS";

  const walk = (node: Node, parent: Node | null, key: string, grand: Node | null, names: string[]): void => {
    if (parent && isTypeOnlyAncestor(parent, grand)) return;
    let inner = names;
    const id = node.id as Node | undefined;
    if (node.type === "FunctionDeclaration" && id?.name) inner = [...names, id.name as string];
    if (node.type === "VariableDeclarator" && id?.name && /Function/.test((node.init as Node | undefined)?.type ?? ""))
      inner = [...names, id.name as string];

    if (MEMBERS.has(node.type)) {
      const named = staticKeyName(node.property as Node | undefined, Boolean(node.computed));
      const isCall = Boolean(parent && CALLS.has(parent.type) && key === "callee");
      if (named === null) {
        if (isCall && !isAllowedComputedCall(node)) {
          violations.push(`${at(node)}: computed member call the walk cannot read`);
        }
      } else if (named && ACTION_NAMES.has(named)) {
        if (isCall) recordSite(named, names);
        else if (!isDialogWrapperForward(node, parent, named)) {
          violations.push(`${at(node)}: .${named} used other than as a call`);
        }
      }
    } else if (node.type === "Identifier" && parent && !isNotAReference(parent, key)) {
      const name = node.name as string;
      const destructuredAction = !bindingNodes.has(node) ? destructured.get(name) : undefined;
      if (destructuredAction) {
        if (CALLS.has(parent.type) && key === "callee") recordSite(destructuredAction, names);
        else violations.push(`${at(node)}: ${name} (${destructuredAction}) used other than as a call`);
      } else if (file === PROOF_HOOK_FILE && ACTION_NAMES.has(name) && CALLS.has(parent.type) && key === "callee") {
        // Inside useStepUpProof.ts, only prove() calling internal assertPasskey() is allowed.
        if (!(name === "assertPasskey" && names.join(".") === "useStepUpProof.prove")) {
          recordSite(name, names);
        }
      }
    }

    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc" || childKey === "start" || childKey === "end" || childKey === "extra") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) walk(item, node, childKey, parent, inner); }
      else if (isNode(child)) walk(child, node, childKey, parent, inner);
    }
  };
  for (const statement of body) walk(statement, null, "", null, []);

  return { sites, assertPasskeySites, violations };
}

export const stepUpUses = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, STEP_UP_TARGET);

export const startStepUpPasskeyCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, START_STEP_UP_PASSKEY_TARGET);

export const listPasskeysCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, LIST_PASSKEYS_TARGET);

export const assertStepUpPasskeyCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, ASSERT_STEP_UP_PASSKEY_TARGET);

export const stepUpProofCoreCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, CORE_HOOK_TARGET);

export const stepUpProofCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, PROOF_HOOK_TARGET);

export const stepUpPasskeyCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, PASSKEY_HOOK_TARGET);

export const stepUpDialogCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, DIALOG_HOOK_TARGET);

// A path under src/ the walk reads: any .ts/.js-style module outside real
// Vitest test files (*.test.ts, *.test.tsx) and the test/ helper folder.
export const isProductionSource = (path: string) =>
  SOURCE_FILE.test(path) && !TEST_FILE.test(path) && !path.startsWith(`test${sep}`);

export function productionSources(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: "utf8" })
    .filter(isProductionSource)
    .sort()
    .map((path) => resolve(SRC, path));
}

function productionUsesOf(target: WalkTarget): StepUpUses {
  const all: StepUpUses = { sites: [], violations: [] };
  for (const file of productionSources()) {
    const { sites, violations } = symbolUses(readFileSync(file, "utf8"), file, target);
    all.sites.push(...sites);
    all.violations.push(...violations.map((v) => `${file.slice(SRC.length + 1)}:${v}`));
  }
  return all;
}

// Every production stepUp() call site, and every other use as "file:line: what".
export const productionStepUpUses = () => productionUsesOf(STEP_UP_TARGET);

export const productionStepUpCallSites = () => productionStepUpUses().sites;

// Every production startStepUpPasskey() caller (pinned to auth/passkey.ts).
export const productionStartStepUpPasskeyCallers = () => productionUsesOf(START_STEP_UP_PASSKEY_TARGET);

// Every production listPasskeys() caller (pinned to PasskeysAvailabilityProvider).
export const productionListPasskeysCallers = () => productionUsesOf(LIST_PASSKEYS_TARGET);

// Every production assertStepUpPasskey() caller (pinned to useStepUpProofCore).
export const productionAssertStepUpPasskeyCallers = () => productionUsesOf(ASSERT_STEP_UP_PASSKEY_TARGET);

// Every production useStepUpProofCore() caller (pinned to useStepUpProof & useStepUpPasskey).
export const productionStepUpProofCoreCallers = () => productionUsesOf(CORE_HOOK_TARGET);

// Every production useStepUpProof() caller, and every other use as "file:line: what".
export const productionStepUpProofCallers = () => productionUsesOf(PROOF_HOOK_TARGET);

// Every production useStepUpPasskey() caller, and every other use as "file:line: what".
export const productionStepUpPasskeyCallers = () => productionUsesOf(PASSKEY_HOOK_TARGET);

// Every production useStepUpDialog() caller, and every other use as "file:line: what".
export const productionStepUpDialogCallers = () => productionUsesOf(DIALOG_HOOK_TARGET);

// Subtracts at most one walked call per EXCLUDED key from a walk result,
// leaving any second call in the same function in the list. Flags stale keys
// and empty/whitespace reasons as violations.
export function applyActionExclusions(walk: StepUpActionWalk, excluded: Record<string, string> = EXCLUDED): StepUpActionWalk {
  const violations = [...walk.violations];
  const seen = new Set(walk.sites);
  const toDrop = new Set<string>();

  for (const [key, reason] of Object.entries(excluded)) {
    if (reason.trim().length === 0) {
      violations.push(`EXCLUDED:${key}: exclusion requires a non-empty reason`);
    }
    if (!seen.has(key)) {
      violations.push(`EXCLUDED:${key}: stale exclusion (site not found by walk)`);
    } else {
      toDrop.add(key);
    }
  }

  const dropped = new Set<string>();
  const sites: string[] = [];
  for (const site of walk.sites) {
    if (toDrop.has(site) && !dropped.has(site)) {
      dropped.add(site);
    } else {
      sites.push(site);
    }
  }

  // Keep every assertPasskey site that can still correspond to a remaining call
  // at that key (drop one only when removing a call reduced the key's count below it).
  const remainingByKey = new Map<string, number>();
  for (const site of sites) remainingByKey.set(site, (remainingByKey.get(site) ?? 0) + 1);
  const keptAssertByKey = new Map<string, number>();
  const assertPasskeySites: string[] = [];
  for (const site of walk.assertPasskeySites) {
    const kept = keptAssertByKey.get(site) ?? 0;
    if (kept < (remainingByKey.get(site) ?? 0)) {
      keptAssertByKey.set(site, kept + 1);
      assertPasskeySites.push(site);
    }
  }

  return { sites, assertPasskeySites, violations };
}

// Every production `.prove(` and `.assertPasskey(` action site across web/src,
// minus EXCLUDED (failing closed on any stale exclusion).
export function productionStepUpActions(excluded: Record<string, string> = EXCLUDED): StepUpActionWalk {
  const all: StepUpActionWalk = { sites: [], assertPasskeySites: [], violations: [] };
  for (const file of productionSources()) {
    const { sites, assertPasskeySites, violations } = stepUpActions(readFileSync(file, "utf8"), file);
    all.sites.push(...sites);
    all.assertPasskeySites.push(...assertPasskeySites);
    all.violations.push(...violations.map((v) => `${file.slice(SRC.length + 1)}:${v}`));
  }
  return applyActionExclusions(all, excluded);
}

import { readdirSync, readFileSync } from "node:fs";
import { dirname, extname, resolve, sep } from "node:path";
import { parse } from "@babel/parser";

// #1279 — the walk behind the step-up caller guard in UsersPage.test.tsx.
// It does not list the call shapes it accepts and trust the rest. It takes
// every name bound by an import from an API module (stepUp by any alias, and
// each namespace import) and requires each use of it to be a stepUp call.
// Anything else is a violation, so a new shape fails instead of escaping.
//
// The walk has no scope analysis: a local that shadows one of those names is
// reported too. That only ever fails closed.

export const SRC = resolve(process.cwd(), "src");
const API_DIR = resolve(SRC, "api") + sep;
const API_MODULES = new Set([resolve(SRC, "api/client"), resolve(SRC, "api/session")]);
const PROOF_HOOK_MODULE = resolve(SRC, "components/useStepUpProof");
const DIALOG_HOOK_MODULE = resolve(SRC, "components/useStepUpDialog");
const PROOF_HOOK_MODULES = new Set([PROOF_HOOK_MODULE]);
const DIALOG_HOOK_MODULES = new Set([DIALOG_HOOK_MODULE]);
// The one module allowed to pass stepUp on: the API's public face.
const REEXPORTER = resolve(SRC, "api/client.ts");
// The one hook allowed to forward `prove: proof.prove` to its callers (which
// DIALOG_HOOK_TARGET and stepUpActions then walk).
const DIALOG_WRAPPER = resolve(SRC, "components/useStepUpDialog.ts");

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;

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

const PROOF_HOOK_TARGET: WalkTarget = {
  modules: PROOF_HOOK_MODULES,
  symbol: "useStepUpProof",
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

function symbolUses(source: string, file: string, target: WalkTarget): StepUpUses {
  const { body, dynamicImports } = parseModule(source, file);
  const direct = new Set<string>();
  const namespaces = new Set<string>();
  const sites: string[] = [];
  const violations: string[] = [];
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

// Walks every `.prove()` call on a result of `useStepUpProof` or
// `useStepUpDialog`, keyed by its enclosing function ("useChangeRole.onChangeRole").
// Fails closed if a hook result escapes without being bound (except inside
// `useStepUpDialog.ts`, whose callers this same walk inspects) or if `.prove`
// is read without being called.
export function stepUpActions(source: string, file: string): StepUpUses {
  const proofUses = symbolUses(source, file, PROOF_HOOK_TARGET);
  const dialogUses = symbolUses(source, file, DIALOG_HOOK_TARGET);
  const violations = [...proofUses.violations, ...dialogUses.violations];
  if (proofUses.sites.length === 0 && dialogUses.sites.length === 0) return { sites: [], violations };

  const { body } = parseModule(source, file);
  const at = (node: Node) => node.loc?.start.line ?? 0;
  const hookDirect = new Set<string>();
  const hookNamespaces = new Map<string, Set<string>>();
  const isProofDef = file.replace(SOURCE_FILE, "") === PROOF_HOOK_MODULE;
  const isDialogDef = file.replace(SOURCE_FILE, "") === DIALOG_HOOK_MODULE;
  if (isProofDef) hookDirect.add("useStepUpProof");
  if (isDialogDef) hookDirect.add("useStepUpDialog");

  for (const statement of body) {
    if (statement.type !== "ImportDeclaration") continue;
    const mod = moduleOf(file, (statement.source as Node | undefined)?.value);
    const trackedSymbol = mod === PROOF_HOOK_MODULE ? "useStepUpProof"
      : mod === DIALOG_HOOK_MODULE ? "useStepUpDialog" : null;
    if (!trackedSymbol) continue;
    for (const spec of (statement.specifiers as Node[] | undefined) ?? []) {
      if (spec.type === "ImportNamespaceSpecifier") {
        const local = nameOf(spec.local) as string;
        const set = hookNamespaces.get(local) ?? new Set<string>();
        set.add(trackedSymbol);
        hookNamespaces.set(local, set);
      }
      if (spec.type === "ImportSpecifier" && nameOf(spec.imported) === trackedSymbol) {
        hookDirect.add(nameOf(spec.local) as string);
      }
    }
  }

  const isTrackedHookCall = (node: Node): boolean => {
    if (!CALLS.has(node.type)) return false;
    const callee = node.callee as Node | undefined;
    if (!callee) return false;
    if (callee.type === "Identifier") return hookDirect.has(callee.name as string);
    if (MEMBERS.has(callee.type) && (callee.object as Node | undefined)?.type === "Identifier") {
      const syms = hookNamespaces.get((callee.object as Node).name as string);
      if (!syms) return false;
      const prop = callee.property as Node | undefined;
      const named = callee.computed ? (prop?.type === "StringLiteral" ? prop.value as string : null) : prop?.name as string | undefined;
      return typeof named === "string" && syms.has(named);
    }
    return false;
  };

  const handles = new Set<string>();
  const proveFns = new Set<string>();
  const proveBindingNodes = new Set<Node>();
  const sites: string[] = [];

  const bindFromPattern = (pattern: Node) => {
    if (pattern.type === "Identifier") {
      handles.add(pattern.name as string);
      return true;
    }
    if (pattern.type === "ObjectPattern") {
      for (const prop of (pattern.properties as Node[]) ?? []) {
        if (prop.type === "RestElement" && (prop.argument as Node | undefined)?.type === "Identifier") {
          handles.add((prop.argument as Node).name as string);
        } else if (prop.type === "ObjectProperty" && !prop.computed && nameOf(prop.key) === "prove") {
          const val = prop.value as Node | undefined;
          if (val?.type === "Identifier") {
            proveFns.add(val.name as string);
            proveBindingNodes.add(val);
          } else {
            violations.push(`${at(prop)}: non-identifier binding for prove`);
          }
        }
      }
      return true;
    }
    return false;
  };

  // Pass 1: collect bindings for hook calls and any chained `.prove()` calls.
  const collectBindings = (node: Node, parent: Node | null, key: string, grand: Node | null, names: string[]): void => {
    let inner = names;
    const id = node.id as Node | undefined;
    if (node.type === "FunctionDeclaration" && id?.name) inner = [...names, id.name as string];
    if (node.type === "VariableDeclarator" && id?.name && /Function/.test((node.init as Node | undefined)?.type ?? ""))
      inner = [...names, id.name as string];

    if (isTrackedHookCall(node)) {
      if (parent?.type === "VariableDeclarator" && key === "init" && isNode(parent.id) && bindFromPattern(parent.id)) {
        // Bound into handles / proveFns.
      } else if (parent && MEMBERS.has(parent.type) && key === "object"
        && (!parent.computed ? nameOf(parent.property) === "prove" : (parent.property as Node | undefined)?.type === "StringLiteral" && (parent.property as Node).value === "prove")
        && grand && CALLS.has(grand.type) && grand.callee === parent) {
        sites.push(inner.join("."));
      } else {
        violations.push(`${at(node)}: step-up hook result used without binding`);
      }
    }

    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) collectBindings(item, node, childKey, parent, inner); }
      else if (isNode(child)) collectBindings(child, node, childKey, parent, inner);
    }
  };
  for (const statement of body) collectBindings(statement, null, "", null, []);

  // Pass 2: propagate `const { prove } = handle` / `const h2 = handle` aliases to fixpoint.
  let changed = true;
  while (changed) {
    changed = false;
    const scanAliases = (node: Node): void => {
      if (node.type === "VariableDeclarator" && (node.init as Node | undefined)?.type === "Identifier"
        && handles.has((node.init as Node).name as string) && isNode(node.id)) {
        const beforeH = handles.size;
        const beforeP = proveFns.size;
        bindFromPattern(node.id);
        if (handles.size !== beforeH || proveFns.size !== beforeP) changed = true;
      }
      for (const [childKey, child] of Object.entries(node)) {
        if (childKey === "loc") continue;
        if (Array.isArray(child)) { for (const item of child) if (isNode(item)) scanAliases(item); }
        else if (isNode(child)) scanAliases(child);
      }
    };
    for (const statement of body) scanAliases(statement);
  }

  // Pass 3: walk every `.prove()` call and flag any non-call read of `.prove`.
  const isDialogWrapperForward = (parent: Node, grand: Node | null) =>
    file === DIALOG_WRAPPER
    && grand?.type === "ObjectProperty"
    && !grand.computed
    && nameOf(grand.key) === "prove"
    && grand.value === parent;

  const walkCalls = (node: Node, parent: Node | null, key: string, grand: Node | null, names: string[]): void => {
    let inner = names;
    const id = node.id as Node | undefined;
    if (node.type === "FunctionDeclaration" && id?.name) inner = [...names, id.name as string];
    if (node.type === "VariableDeclarator" && id?.name && /Function/.test((node.init as Node | undefined)?.type ?? ""))
      inner = [...names, id.name as string];

    if (node.type === "Identifier" && parent && !isNotAReference(parent, key) && !isTypeOnlyAncestor(parent, grand)) {
      if (handles.has(node.name as string) && MEMBERS.has(parent.type) && key === "object") {
        const property = parent.property as Node | undefined;
        const named = parent.computed
          ? (property?.type === "StringLiteral" ? property.value : null)
          : property?.name;
        if (named === null) {
          violations.push(`${at(node)}: computed member of step-up handle ${node.name}`);
        } else if (named === "prove") {
          if (grand && CALLS.has(grand.type) && grand.callee === parent) {
            sites.push(names.join("."));
          } else if (!isDialogWrapperForward(parent, grand)) {
            violations.push(`${at(node)}: ${node.name}.prove used other than as a call`);
          }
        }
      } else if (proveFns.has(node.name as string) && !proveBindingNodes.has(node)) {
        if (CALLS.has(parent.type) && key === "callee") sites.push(names.join("."));
        else violations.push(`${at(node)}: ${node.name} used other than as a call`);
      }
    }

    for (const [childKey, child] of Object.entries(node)) {
      if (childKey === "loc") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) walkCalls(item, node, childKey, parent, inner); }
      else if (isNode(child)) walkCalls(child, node, childKey, parent, inner);
    }
  };
  for (const statement of body) walkCalls(statement, null, "", null, []);

  return { sites, violations };
}

export const stepUpUses = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, STEP_UP_TARGET);

export const stepUpProofCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, PROOF_HOOK_TARGET);

export const stepUpDialogCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, DIALOG_HOOK_TARGET);

// A path under src/ the walk reads: any .ts/.js-style module outside tests.
export const isProductionSource = (path: string) =>
  SOURCE_FILE.test(path) && !path.includes(".test.") && !path.startsWith(`test${sep}`);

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

// Every production useStepUpProof() caller, and every other use as "file:line: what".
export const productionStepUpProofCallers = () => productionUsesOf(PROOF_HOOK_TARGET);

// Every production useStepUpDialog() caller, and every other use as "file:line: what".
export const productionStepUpDialogCallers = () => productionUsesOf(DIALOG_HOOK_TARGET);

// Every production `.prove()` action site across useStepUpProof and useStepUpDialog callers.
export function productionStepUpActions(): StepUpUses {
  const all: StepUpUses = { sites: [], violations: [] };
  for (const file of productionSources()) {
    const { sites, violations } = stepUpActions(readFileSync(file, "utf8"), file);
    all.sites.push(...sites);
    all.violations.push(...violations.map((v) => `${file.slice(SRC.length + 1)}:${v}`));
  }
  return all;
}

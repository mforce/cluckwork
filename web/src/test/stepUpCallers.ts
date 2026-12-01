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
const PROOF_HOOK_MODULES = new Set([resolve(SRC, "components/useStepUpProof")]);
// The one module allowed to pass stepUp on: the API's public face.
const REEXPORTER = resolve(SRC, "api/client.ts");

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

function symbolUses(source: string, file: string, target: WalkTarget): StepUpUses {
  const tree = parse(source, { sourceType: "module", plugins: ["typescript", ...(/x$/.test(extname(file)) ? ["jsx" as const] : [])] });
  const body = tree.program.body as unknown as Node[];
  const direct = new Set<string>();
  const namespaces = new Set<string>();
  const sites: string[] = [];
  const violations: string[] = [];
  const at = (node: Node) => node.loc?.start.line ?? 0;
  const isTargetModule = (specifier: unknown) => target.modules.has(moduleOf(file, specifier) ?? "");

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

    const specifier = node.type === "ImportExpression" ? node.source as Node | undefined
      : node.type === "Import" && parent && CALLS.has(parent.type) ? (parent.arguments as Node[])[0] : null;
    if (specifier !== null && (target.skipDynamicInDir === null || !file.startsWith(target.skipDynamicInDir))) {
      // A specifier the walk cannot read could name a tracked module, so it fails.
      const quasis = specifier?.type === "TemplateLiteral" && (specifier.expressions as Node[]).length === 0
        ? (specifier.quasis as Node[]) : null;
      const resolved = specifier?.type === "StringLiteral" ? specifier.value
        : quasis ? (quasis[0]?.value as { cooked?: string } | undefined)?.cooked : undefined;
      if (resolved === undefined) violations.push(`${at(node)}: dynamic import the walk cannot resolve`);
      else if (isTargetModule(resolved)) violations.push(`${at(node)}: dynamic import of a tracked module`);
    }

    if (node.type === "Identifier" && parent && !isNotAReference(parent, key)) {
      if (direct.has(node.name as string)) {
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
      if (childKey === "loc") continue;
      if (Array.isArray(child)) { for (const item of child) if (isNode(item)) visit(item, node, childKey, parent, inner); }
      else if (isNode(child)) visit(child, node, childKey, parent, inner);
    }
  };
  for (const statement of body) visit(statement, null, "", null, []);
  return { sites, violations };
}

export const stepUpUses = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, STEP_UP_TARGET);

export const stepUpProofCallers = (source: string, file: string): StepUpUses =>
  symbolUses(source, file, PROOF_HOOK_TARGET);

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

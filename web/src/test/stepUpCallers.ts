import { readdirSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import * as ts from "typescript/unstable/ast";
import { line, productionReferences, SRC, walk, type ReferenceProject } from "./references";

// Computed property reads such as proof[k] and URLs assembled by concatenation can escape this guard.
const session = resolve(SRC, "api/session.ts");
const client = resolve(SRC, "api/client.ts");
const passkeys = resolve(SRC, "api/cluckwork/passkeys.ts");
const cluckwork = resolve(SRC, "api/cluckwork.ts");
const proof = resolve(SRC, "components/useStepUpProof.ts");
const dialog = resolve(SRC, "components/useStepUpDialog.ts");
const loader = resolve(SRC, "i18n/index.ts");
const targets = {
  stepUp: session,
  startStepUpPasskey: passkeys,
  listPasskeys: passkeys,
  assertStepUpPasskey: resolve(SRC, "auth/passkey.ts"),
  useStepUpProofCore: proof,
  useStepUpProof: proof,
  useStepUpPasskey: proof,
  useStepUpDialog: dialog,
};
type Target = keyof typeof targets;
const ACTION_NAMES = new Set(["prove", "assertPasskey"]);
// Unrelated `.prove(` or `.assertPasskey(` sites under web/src, keyed by
// `relativePath:enclosingFunction` with a non-empty reason. Each entry
// subtracts one call at that key from productionStepUpActions(), so a second
// call in the same function stays in the list; a stale key or an empty/blank
// reason is reported as a violation.
export const EXCLUDED: Record<string, string> = {};

const SOURCE_FILE = /\.[cm]?[jt]sx?$/;
const TEST_FILE = /\.test\.tsx?$/;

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

function enclosingFunction(node: ts.Node): string {
  const names: string[] = [];
  for (let p = node.parent; !ts.isSourceFile(p); p = p.parent) {
    if (ts.isFunctionDeclaration(p) && p.name) names.unshift(p.name.text);
    if (ts.isVariableDeclaration(p) && ts.isIdentifier(p.name) && p.initializer
      && (ts.isArrowFunction(p.initializer) || ts.isFunctionExpression(p.initializer))) names.unshift(p.name.text);
  }
  return names.join(".");
}

function directCall(node: ts.Node) {
  return ts.isCallExpression(node.parent) && node.parent.expression === node;
}

function isErasedReference(node: ts.Node): boolean {
  for (let child = node; !ts.isSourceFile(child); child = child.parent) {
    const parent = child.parent;
    if (ts.isExpressionWithTypeArguments(parent) && parent.expression === child) continue;
    if (ts.isTypeNode(parent)) return true;
    if (ts.isHeritageClause(parent)
      && !(parent.token === ts.SyntaxKind.ExtendsKeyword && ts.isClassLikeDeclaration(parent.parent))) return true;
  }
  return false;
}

export function callerInventory(project: ReferenceProject, files: string[], target: Target): StepUpUses {
  const { nodes, moduleExports } = project.references(targets[target], target);
  const sites: string[] = [];
  const violations: string[] = [];
  const facade = targets[target] === session ? client : targets[target] === passkeys ? cluckwork : undefined;
  for (const file of files) {
    const tree = project.source(file);
    const fail = (node: ts.Node, reason: string) => violations.push(`${relative(SRC, file)}:${line(node)}: ${reason}`);
    const imported = new Set<string>();
    for (const statement of tree.statements) {
      const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : undefined;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const spec of bindings.elements) {
          if (nodes.has(spec.name) || (spec.propertyName && nodes.has(spec.propertyName))) imported.add(spec.name.text);
        }
      }
      const namespace = bindings && ts.isNamespaceImport(bindings) ? bindings.name
        : ts.isImportEqualsDeclaration(statement) ? statement.name : undefined;
      if (!namespace || !moduleExports(namespace)) continue;
      for (const ref of project.referencesTo(namespace)) {
        if (ref === namespace || ref.getSourceFile() !== tree || isErasedReference(ref)) continue;
        const p = ref.parent;
        if (ts.isQualifiedName(p) || ts.isPropertyAccessExpression(p)) continue;
        if (ts.isElementAccessExpression(p) && ts.isStringLiteralLikeNode(p.argumentExpression)) continue;
        fail(ref, "tracked namespace used as a value or computed member");
      }
    }
    walk(tree, (node) => {
      if ((ts.isParameterDeclaration(node) || ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)
        || ts.isBindingElement(node)) && node.name && ts.isIdentifier(node.name) && imported.has(node.name.text))
        fail(node, "declaration shadows a tracked import");
      if (ts.isExportDeclaration(node) && node.moduleSpecifier && (!node.exportClause || ts.isNamespaceExport(node.exportClause))
        && (file !== facade || node.exportClause) && moduleExports(node.moduleSpecifier)) fail(node, "re-exports tracked module");
      if (ts.isCallExpression(node) && ts.isImportExpression(node.expression) && !(facade && file.startsWith(resolve(SRC, "api") + sep))) {
        const arg = node.arguments[0];
        if (!arg || !ts.isStringLiteralLikeNode(arg) || moduleExports(arg)) fail(node, "dynamic import of a possible tracked module");
      }
      if (ts.isStringLiteralLikeNode(node) || ts.isTemplateLiteralToken(node)) {
        if (target === "stepUp" && file !== session && file !== passkeys && node.text.includes("/auth/step-up")) fail(node, "direct step-up URL");
        if (target === "listPasskeys" && file !== passkeys && node.text.includes("/auth/passkeys")) fail(node, "direct passkeys URL");
      }
      if (!nodes.has(node) || isErasedReference(node)) return;
      const p = node.parent;
      if (ts.isImportSpecifier(p) || ts.isNamespaceImport(p)
        || ((ts.isVariableDeclaration(p) || ts.isFunctionDeclaration(p)) && p.name === node && file === targets[target])) return;
      if (ts.isExportSpecifier(p)) {
        if (node === (p.propertyName ?? p.name) && (file !== facade || p.name.text !== target)) fail(node, "re-exports tracked binding");
        return;
      }
      const value = (ts.isPropertyAccessExpression(p) && p.name === node)
        || (ts.isElementAccessExpression(p) && p.argumentExpression === node) ? p : node;
      if (directCall(value)) sites.push(enclosingFunction(node));
      else fail(node, `${target} used other than as a call`);
    });
  }
  return { sites, violations };
}

export function actionInventory(project: ReferenceProject, file: string): StepUpActionWalk {
  const tree = project.source(file);
  const result: StepUpActionWalk = { sites: [], assertPasskeySites: [], violations: [] };
  const bindings = new Map<ts.Node, string>();
  const fail = (node: ts.Node, reason: string) => result.violations.push(`${line(node)}: ${reason}`);
  function actionKey(key: ts.Node) {
    if (ts.isComputedPropertyName(key)) {
      if (ts.isStringLiteralLikeNode(key.expression)) return key.expression.text;
      fail(key, "computed destructuring key");
    } else if (ts.isStringLiteralLikeNode(key) || ts.isIdentifier(key)) {
      return key.text;
    }
    return undefined;
  }

  // Assignment patterns reuse object/array literal nodes in the TypeScript tree.
  function checkAssignedActions(pattern: ts.Node) {
    if (ts.isBinaryExpression(pattern) && pattern.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      checkAssignedActions(pattern.left);
    } else if (ts.isArrayLiteralExpression(pattern)) {
      pattern.elements.forEach(checkAssignedActions);
    } else if (ts.isObjectLiteralExpression(pattern)) {
      for (const prop of pattern.properties) {
        if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) continue;
        const name = actionKey(prop.name);
        if (name && ACTION_NAMES.has(name)) fail(prop.name, `assigned action ${name}`);
        if (ts.isPropertyAssignment(prop)) checkAssignedActions(prop.initializer);
      }
    }
  }
  walk(tree, (node) => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) checkAssignedActions(node.left);
    if (ts.isForOfStatement(node) || ts.isForInStatement(node)) checkAssignedActions(node.initializer);
    if (!ts.isBindingElement(node) || !ts.isObjectBindingPattern(node.parent) || !node.name) return;
    const name = actionKey(node.propertyName ?? node.name);
    if (!name || !ACTION_NAMES.has(name) || (file === proof && name === "assertPasskey")) return;
    if (!ts.isIdentifier(node.name)) {
      fail(node, "non-identifier action binding");
      return;
    }
    for (const ref of project.referencesTo(node.name)) {
      if (ref !== node.name && !isErasedReference(ref)) bindings.set(ref, name);
    }
  });
  walk(tree, (node) => {
    let name = bindings.get(node);
    if (ts.isAccessExpression(node)) {
      if (ts.isPropertyAccessExpression(node)) name = node.name.text;
      else if (ts.isStringLiteralLikeNode(node.argumentExpression)) name = node.argumentExpression.text;
      else if (directCall(node) && !(file === loader && ts.isIdentifier(node.expression) && node.expression.text === "LAZY_PACKS"))
        fail(node, "computed member call");
    } else if (file === proof && ts.isIdentifier(node) && directCall(node)) {
      name = node.text;
      if (name === "assertPasskey" && enclosingFunction(node) === "useStepUpProof.prove") return;
    }
    if (!name || !ACTION_NAMES.has(name)) return;
    if (!directCall(node)) {
      const p = node.parent;
      if (!(file === dialog && name === "prove" && ts.isPropertyAssignment(p) && ts.isIdentifier(p.name)
        && p.name.text === "prove" && p.initializer === node)) fail(node, `${name} used other than as a call`);
      return;
    }
    const site = `${relative(SRC, file).split(sep).join("/")}:${enclosingFunction(node) || "<top-level>"}`;
    result.sites.push(site);
    if (name === "assertPasskey") result.assertPasskeySites.push(site);
  });
  return result;
}

const productionUsesOf = (target: Target) => callerInventory(productionReferences(), productionSources(), target);
export const productionStepUpUses = () => productionUsesOf("stepUp");
export const productionStepUpCallSites = () => productionStepUpUses().sites;
export const productionStartStepUpPasskeyCallers = () => productionUsesOf("startStepUpPasskey");
export const productionListPasskeysCallers = () => productionUsesOf("listPasskeys");
export const productionAssertStepUpPasskeyCallers = () => productionUsesOf("assertStepUpPasskey");
export const productionStepUpProofCoreCallers = () => productionUsesOf("useStepUpProofCore");
export const productionStepUpProofCallers = () => productionUsesOf("useStepUpProof");
export const productionStepUpPasskeyCallers = () => productionUsesOf("useStepUpPasskey");
export const productionStepUpDialogCallers = () => productionUsesOf("useStepUpDialog");

export function productionStepUpActions(excluded: Record<string, string> = EXCLUDED): StepUpActionWalk {
  const all: StepUpActionWalk = { sites: [], assertPasskeySites: [], violations: [] };
  for (const file of productionSources()) {
    const result = actionInventory(productionReferences(), file);
    all.sites.push(...result.sites);
    all.assertPasskeySites.push(...result.assertPasskeySites);
    all.violations.push(...result.violations.map((v) => `${relative(SRC, file)}:${v}`));
  }
  return applyActionExclusions(all, excluded);
}

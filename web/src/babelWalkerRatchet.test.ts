import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import * as ts from "typescript/unstable/ast";
import { productionReferences, walk } from "./test/references";
import { isProductionSource } from "./test/stepUpCallers";

function dependency(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (ts.isCallExpression(node) && (ts.isImportExpression(node.expression)
    || (ts.isIdentifier(node.expression) && node.expression.text === "require"))) return node.arguments[0];
  return undefined;
}

it("restricts Babel parser and traversal imports to the two legacy style walkers", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "src"], { encoding: "utf8" }).split("\0")
    .filter((path) => /\.[cm]?[jt]sx?$/.test(path));
  expect(files.some((file) => isProductionSource(file.slice("src/".length)))).toBe(true);
  expect(files.some((file) => /\.test\.tsx?$/.test(file))).toBe(true);
  const project = productionReferences();
  const walkers = new Set<string>();
  for (const file of files) {
    walk(project.source(resolve(file)), (node) => {
      const spec = dependency(node);
      if (spec && ts.isStringLiteralLikeNode(spec) && /^@babel\/(?:parser|traverse)(?:\/|$)/.test(spec.text)) walkers.add(file);
    });
  }
  expect([...walkers].sort()).toEqual(["src/styles.conversion.test.ts", "src/styles.csp.test.ts"]);
});

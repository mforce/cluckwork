import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { expect, it } from "vitest";
import * as ts from "typescript/ast";
import { openReferences, productionReferences, walk } from "./test/references";
import { isProductionSource } from "./test/stepUpCallers";

function unwrap(node: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)
    || ts.isTypeAssertion(node) || ts.isNonNullExpression(node) || ts.isExpressionWithTypeArguments(node)) node = node.expression;
  return node;
}

function dependency(node: ts.Node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return node.moduleSpecifier;
  if (ts.isExternalModuleReference(node)) return node.expression;
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return node.argument.literal;
  if (!ts.isCallExpression(node) || !node.arguments[0]) return undefined;
  const callee = node.expression;
  const vitestImport = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression)
    && callee.expression.text === "vi" && (callee.name.text === "importActual" || callee.name.text === "importMock");
  if (ts.isImportExpression(callee) || (ts.isIdentifier(callee) && callee.text === "require") || vitestImport)
    return unwrap(node.arguments[0]);
  return undefined;
}

function importsBabel(tree: ts.SourceFile) {
  let found = false;
  walk(tree, (node) => {
    const spec = dependency(node);
    if (spec && ts.isStringLiteralLikeNode(spec) && /^@babel\/(?:parser|traverse|core)(?:\/|$)/.test(spec.text)) found = true;
  });
  return found;
}

it.each([
  'import(("@babel/parser"))',
  'require((<string>"@babel/traverse")!)',
  'import("@babel/parser" as string satisfies string)',
  'require("@babel/parser"<string>)',
  'export * from "@babel/core"',
  'vi.importActual("@babel/core/subpath")',
  'vi.importMock(("@babel/parser"))',
])("detects the Babel dependency in %s", (source) => {
  const path = resolve("src/probe.ts");
  const project = openReferences({ [path]: source });
  try {
    expect(importsBabel(project.source(path))).toBe(true);
  } finally {
    project.close();
  }
});

it("restricts Babel parser and traversal imports to the two legacy style walkers", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", "src"], { encoding: "utf8" }).split("\0")
    .filter((path) => /\.[cm]?[jt]sx?$/.test(path));
  expect(files.some((file) => isProductionSource(file.slice("src/".length)))).toBe(true);
  expect(files.some((file) => /\.test\.tsx?$/.test(file))).toBe(true);
  const project = productionReferences();
  const walkers = files.filter((file) => importsBabel(project.source(resolve(file))));
  expect(walkers.sort()).toEqual(["src/styles.conversion.test.ts", "src/styles.csp.test.ts"]);
});

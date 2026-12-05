import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll } from "vitest";
// TypeScript 7.0.2 exposes its synchronous checker and AST through the unstable subpaths.
import * as ts from "typescript/unstable/ast";
import { createVirtualFileSystem } from "typescript/unstable/fs";
import { API, SymbolFlags, type Symbol } from "typescript/unstable/sync";

export const SRC = resolve("src");

export function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  node.forEachChild((child) => walk(child, visit));
}

export function line(node: ts.Node): number {
  return node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;
}

export function openReferences(files?: Record<string, string>) {
  const config = resolve("tsconfig.guard.json");
  const appConfig = resolve("tsconfig.app.json");
  const options = JSON.stringify({
    extends: "./tsconfig.app.json",
    compilerOptions: { allowJs: true, ...(files && { types: [], noLib: true }) },
    ...(files && { files: Object.keys(files), include: [] }),
  });
  const fs = files
    ? createVirtualFileSystem({ ...files, [config]: options, [appConfig]: readFileSync(appConfig, "utf8") })
    : { readFile: (path: string) => path === config ? options : undefined };
  const api = new API({ cwd: process.cwd(), fs });
  try {
    const snapshot = api.updateSnapshot({ openProjects: [config] });
    const project = snapshot.getProject(config);
    if (!project) throw new Error(`Cannot open ${config}`);
    const { checker, program, rootFiles } = project;
    let importAliases: ts.ImportEqualsDeclaration[] | undefined;

    function source(file: string) {
      const tree = program.getSourceFile(file);
      if (!tree) throw new Error(`Missing source file ${file}`);
      return tree;
    }

    function canonical(symbol: Symbol | undefined) {
      return symbol && (symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);
    }

    function referencesTo(name: ts.Node) {
      const refs = new Set<ts.Node>();
      for (const group of checker.getReferencedSymbolsForNode(name, name.getStart())) {
        for (const handle of group.references) {
          const ref = handle.resolve();
          if (!ref) throw new Error(`Missing reference in ${handle.path}`);
          refs.add(ref);
        }
      }
      return refs;
    }

    function references(file: string, name: string) {
      const tree = source(file);
      const symbol = checker.resolveName(name, SymbolFlags.Value, tree, true);
      const declaration = symbol?.valueDeclaration?.resolve();
      if (!symbol || !declaration || declaration.getSourceFile() !== tree || !(ts.isFunctionDeclaration(declaration) || ts.isVariableDeclaration(declaration)) || !declaration.name)
        throw new Error(`Missing declaration ${file}#${name}`);
      const targetId = symbol.id;
      const nodes = referencesTo(declaration.name);
      // The declaration search finds a qualified import-equals RHS but omits the alias's calls.
      importAliases ??= rootFiles.flatMap((path) => {
        const found: ts.ImportEqualsDeclaration[] = [];
        walk(source(path), (node) => { if (ts.isImportEqualsDeclaration(node)) found.push(node); });
        return found;
      });
      for (const alias of importAliases) {
        const rhs = alias.moduleReference;
        const binding = ts.isIdentifier(rhs)
          ? checker.resolveName(rhs.text, SymbolFlags.Value | SymbolFlags.Alias, rhs)
          : checker.getSymbolAtLocation(alias.name);
        if (canonical(binding)?.id !== targetId) continue;
        nodes.add(alias.name);
        for (const ref of referencesTo(alias.name)) nodes.add(ref);
      }
      const moduleCache = new Map<number, boolean>();
      function moduleExports(specifier: ts.Node) {
        const module = canonical(checker.getSymbolAtLocation(specifier));
        if (!module || !(module.flags & SymbolFlags.Module)) return false;
        let hit = moduleCache.get(module.id);
        if (hit === undefined) {
          hit = checker.getExportsOfModule(module).some((exp) => canonical(exp)?.id === targetId);
          moduleCache.set(module.id, hit);
        }
        return hit;
      }
      return { nodes, moduleExports };
    }

    return { source, references, referencesTo, close() { snapshot.dispose(); api.close(); } };
  } catch (error) {
    api.close();
    throw error;
  }
}

export type ReferenceProject = ReturnType<typeof openReferences>;
let production: ReferenceProject | undefined;
export function productionReferences() {
  return production ??= openReferences();
}
afterAll(() => {
  production?.close();
  production = undefined;
});

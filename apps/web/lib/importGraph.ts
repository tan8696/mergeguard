import { posix as path } from "node:path";
import ts from "typescript";
import type { ChangedFile, Edge, GraphNodeData } from "./types.ts";

export const isSource = (file: string) => /\.(?:tsx?|jsx?)$/.test(file) && !/\.d\.ts$/.test(file);

export function pagePath(file: string) {
  const app = /^(?:src\/)?app(?:\/(.*))?\/page\.(?:tsx?|jsx?)$/.exec(file);
  const pages = /^(?:src\/)?pages\/(.+)\.(?:tsx?|jsx?)$/.exec(file);
  if (!app && !pages) return null;
  const parts = (app?.[1] ?? pages?.[1] ?? "").split("/").filter(Boolean);
  if (app) {
    if (parts.some(part => part.startsWith("@") || /^\(\.{1,3}\)/.test(part) || part.startsWith("_"))) return null;
    return "/" + parts.filter(part => !/^\(.+\)$/.test(part)).join("/");
  }
  if (parts[0] === "api" || parts[0].startsWith("_")) return null;
  if (parts.at(-1) === "index") parts.pop();
  return "/" + parts.join("/");
}

function imports(file: string, content: string) {
  const result = new Set<string>();
  const visit = (node: ts.Node) => {
    const target = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier :
      ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        ts.isIdentifier(node.expression) && node.expression.text === "require") ? node.arguments[0] : undefined;
    if (target && ts.isStringLiteral(target)) result.add(target.text);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, content, ts.ScriptTarget.Latest, false));
  return result;
}

export function graph(files: ChangedFile[], paths: Set<string>, sources: Map<string, string>, config?: string) {
  const nodes = new Map<string, GraphNodeData>();
  const edges = new Map<string, Edge>();
  const importers = new Map<string, Set<string>>();
  const options = config ? ts.parseConfigFileTextToJson("tsconfig.json", config).config?.compilerOptions : undefined;
  const roots = new Set([...paths, ...files.flatMap(file => file.previousPath ? [file.previousPath] : [file.path])]);
  function resolve(file: string, specifier: string) {
    const candidates = [];
    if (specifier.startsWith(".")) candidates.push(path.join(path.dirname(file), specifier));
    if (!specifier.startsWith(".")) {
      for (const [alias, values] of Object.entries(options?.paths ?? {})) {
        if (!Array.isArray(values)) continue;
        const [prefix, suffix] = alias.split("*");
        const wildcard = suffix !== undefined;
        if (wildcard ? !(specifier.startsWith(prefix) && specifier.endsWith(suffix)) : specifier !== alias) continue;
        const segment = wildcard ? specifier.slice(prefix.length, specifier.length - suffix.length) : "";
        for (const value of values) {
          if (typeof value === "string") candidates.push(path.join(options?.baseUrl ?? ".", value.replace("*", segment)));
        }
      }
      if (options?.baseUrl) candidates.push(path.join(options.baseUrl, specifier));
    }
    for (const candidate of candidates) {
      const base = candidate.replace(/\.(?:m?js|jsx)$/, "");
      const matches = [candidate, ...[".ts", ".tsx", ".js", ".jsx"].flatMap(ext => [base + ext, base + "/index" + ext])];
      const match = matches.find(name => roots.has(name));
      if (match) return match;
    }
  }
  for (const [file, content] of sources) {
    for (const specifier of imports(file, content)) {
      const dependency = resolve(file, specifier);
      if (!dependency || dependency === file) continue;
      if (!importers.has(dependency)) importers.set(dependency, new Set());
      importers.get(dependency)!.add(file);
    }
  }
  const edge = (source: string, target: string) => {
    const id = JSON.stringify([source, target]);
    edges.set(id, { id, source, target });
  };
  const route = (file: string) => {
    const label = paths.has(file) ? pagePath(file) : null;
    if (!label) return;
    const id = "route:" + label;
    nodes.set(id, { id, label, kind: "route", status: "pending", riskLevel: null, template: !/^\/(?:[A-Za-z0-9_~.-]+\/?)*$/.test(label) });
    edge(file, id);
  };
  const fileNode = (file: string): GraphNodeData => ({
    id: file, label: path.basename(file), kind: "file", status: "impacted", riskLevel: null,
  });
  for (const file of files) {
    nodes.set(file.path, { ...fileNode(file.path), status: "modified", additions: file.additions, deletions: file.deletions });
    route(file.path);
  }
  for (const file of files) {
    const visited = new Set([file.path]);
    const queue = [{ id: file.path, depth: 0 }];
    while (queue.length) {
      const { id, depth } = queue.shift()!;
      if (depth >= 2) continue;
      const dependencies = id === file.path && file.previousPath ? [id, file.previousPath] : [id];
      for (const dependency of dependencies) {
        for (const importer of importers.get(dependency) ?? []) {
          if (!nodes.has(importer)) nodes.set(importer, fileNode(importer));
          edge(id, importer);
          route(importer);
          if (!visited.has(importer)) {
            visited.add(importer);
            queue.push({ id: importer, depth: depth + 1 });
          }
        }
      }
    }
  }
  return { nodes: [...nodes.values()], edges: [...edges.values()] };
}

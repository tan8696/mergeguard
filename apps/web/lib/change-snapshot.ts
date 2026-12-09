import { posix as path } from "node:path";
import type { ChangedFile } from "./types.ts";
import { graph, isSource } from "./importGraph.ts";

function distance(a: string, b: string) {
  const left = path.dirname(a).split("/");
  const right = path.dirname(b).split("/");
  let common = 0;
  while (common < Math.min(left.length, right.length) && left[common] === right[common]) common++;
  return left.length + right.length - 2 * common;
}

export async function readBoundedSource(response: Response) {
  if (!response.ok || !response.body) throw new Error("Public source unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let content = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return content + decoder.decode();
      size += chunk.value.byteLength;
      if (size > 128_000) throw new Error("Source exceeded the scan limit");
      content += decoder.decode(chunk.value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function analyzeSnapshot(
  rawFiles: ChangedFile[],
  tree: { path: string; type: string; size?: number }[],
  coverage: string[],
  read: (file: string, fromHead: boolean) => Promise<string>,
) {
  const files = rawFiles.filter(file => !/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$|\.min\.[^/]+$|\.(?:svg|png|jpe?g|gif|webp|ico|avif|mp[34]|zip|pdf|woff2?|ttf)$/i.test(file.path))
    .filter(file => file.patch || isSource(file.path));
  if (files.some(file => !file.patch && file.additions + file.deletions)) coverage.push("Some source files lack diff hunks.");

  const sizes = new Map(tree.filter(entry => entry.type === "blob").map(entry => [entry.path, entry.size ?? 0]));
  const paths = new Set(sizes.keys());
  const changed = new Set(rawFiles.map(file => file.path));
  for (const file of rawFiles) {
    if (file.previousPath) paths.delete(file.previousPath);
    if (file.status === "removed") paths.delete(file.path);
    else paths.add(file.path);
  }
  const ranked = [...paths].filter(file => isSource(file) && /^(app|src|pages|components|lib)\//.test(file))
    .map(file => ({ file, distance: files.reduce((min, item) => Math.min(min, distance(file, item.previousPath ?? item.path)), Infinity) }))
    .sort((a, b) => Number(changed.has(b.file)) - Number(changed.has(a.file)) || a.distance - b.distance || a.file.localeCompare(b.file));
  if (ranked.length > 40) coverage.push("Reverse imports were scanned in the 40 closest source files.");
  if ([...paths].some(file => isSource(file) && !/^(app|src|pages|components|lib)\//.test(file))) {
    coverage.push("Some source files were outside the scanned directories.");
  }
  const candidates = files.length ? ranked.slice(0, 40) : [];
  const sources = new Map<string, string>();
  let skipped = 0;
  for (let offset = 0; offset < candidates.length; offset += 8) {
    await Promise.all(candidates.slice(offset, offset + 8).map(async ({ file }) => {
      if ((sizes.get(file) ?? 0) > 128_000) { skipped++; return; }
      try {
        sources.set(file, await read(file, changed.has(file)));
      } catch { skipped++; }
    }));
  }
  if (skipped) coverage.push(skipped + " candidate source files could not be scanned.");
  const configFile = ["tsconfig.json", "jsconfig.json"].find(file => paths.has(file));
  const config = configFile ? await read(configFile, changed.has(configFile)).catch(() => {
    coverage.push("The import alias configuration was unavailable.");
    return undefined;
  }) : undefined;
  const result = graph(files, paths, sources, config);
  if (result.nodes.some(node => node.template)) coverage.push("Dynamic routes require a concrete parameter before testing.");
  if (!result.nodes.some(node => node.kind === "route")) coverage.push("No supported impacted route was resolved.");
  return { ...result, files, excludedCount: rawFiles.length - files.length, skipped };
}

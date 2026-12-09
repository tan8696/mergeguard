import { posix as path } from "node:path";
import type { Analysis, ChangedFile } from "./types.ts";
import { graph, isSource } from "./importGraph.ts";

type Pull = {
  title: string; body: string | null; user: { login: string }; changed_files: number;
  base: { sha: string; repo: { private: boolean } };
  head: { sha: string; repo: { full_name: string; private: boolean } | null };
};
type GitHubFile = { filename: string; previous_filename?: string; status: string; additions: number; deletions: number; patch?: string };

const cache = new Map<string, Analysis>();

export function parsePull(input: string) {
  const url = new URL(input);
  const match = /^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)\/pull\/([1-9]\d*)\/?$/.exec(url.pathname);
  if (url.origin !== "https://github.com" || url.username || url.password || !match || !Number.isSafeInteger(Number(match[3]))) {
    throw new Error("Enter a public GitHub pull request URL.");
  }
  return { repo: (match[1] + "/" + match[2]).toLowerCase(), number: Number(match[3]) };
}
export function parsePreview(input: string) {
  const url = new URL(input);
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (url.username || url.password || (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("Use an HTTPS preview URL or a local HTTP preview.");
  }
  return url.origin;
}

export function parseRepository(input: string) {
  const url = new URL(input);
  const found = /^\/([A-Za-z0-9-]+)\/([A-Za-z0-9_.-]+)\/?$/.exec(url.pathname);
  if (url.origin !== "https://github.com" || url.username || url.password || !found) throw new Error("Invalid GitHub repository URL.");
  return (found[1] + "/" + found[2]).toLowerCase();
}

function inferredPreview(text: string) {
  for (const candidate of text.match(/https:\/\/[^\s<>"')\]]+/gi) ?? []) {
    try {
      const host = new URL(candidate).hostname;
      if (/^[a-z0-9-]+\.(vercel\.app|netlify\.app)$/i.test(host)) return parsePreview(candidate);
    } catch { /* Ignore malformed text from comments. */ }
  }
  return null;
}

async function github(endpoint: string) {
  const headers: Record<string, string> = { Accept: "application/vnd.github+json" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = "Bearer " + process.env.GITHUB_TOKEN;
  const response = await fetch("https://api.github.com" + endpoint, {
    headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6500),
  });
  if (!response.ok) {
    if (response.status === 403 || response.status === 429) throw new Error("GitHub rate limited the request or denied access.");
    if (response.status === 404) throw new Error("GitHub could not find the requested public PR or revision.");
    throw new Error("GitHub returned HTTP " + response.status + ".");
  }
  return response;
}

function distance(a: string, b: string) {
  const left = path.dirname(a).split("/");
  const right = path.dirname(b).split("/");
  let common = 0;
  while (common < Math.min(left.length, right.length) && left[common] === right[common]) common++;
  return left.length + right.length - 2 * common;
}

async function readText(repo: string, sha: string, file: string) {
  const response = await fetch("https://raw.githubusercontent.com/" + repo + "/" + encodeURIComponent(sha) +
    "/" + file.split("/").map(encodeURIComponent).join("/"), {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6500),
  });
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

export async function inspectRepository(input: string) {
  const repo = parseRepository(input);
  const endpoint = "/repos/" + repo;
  const metadata: { private: boolean; default_branch: string } = await (await github(endpoint)).json();
  if (metadata.private) throw new Error("Use a public repository.");
  const { sha }: { sha: string } = await (await github(endpoint + "/commits/" + encodeURIComponent(metadata.default_branch))).json();
  const snapshot: { tree: { path: string; type: string; size?: number }[]; truncated: boolean } =
    await (await github(endpoint + "/git/trees/" + encodeURIComponent(sha) + "?recursive=1")).json();
  const candidates = snapshot.tree.filter(entry => entry.type === "blob" && isSource(entry.path) &&
    !/\.min\.|(?:^|\/)(dist|node_modules|vendor|build)\//.test(entry.path));
  const selected = candidates.filter(entry => (entry.size ?? 0) <= 128_000).slice(0, 40);
  const sources: { path: string; text: string }[] = [];
  for (let index = 0; index < selected.length; index += 8) {
    const batch = await Promise.allSettled(selected.slice(index, index + 8).map(async entry => ({
      path: entry.path, text: await readText(repo, sha, entry.path),
    })));
    for (const result of batch) if (result.status === "fulfilled") sources.push(result.value);
  }
  const coverage = ["The default branch scan covers at most 40 JavaScript and TypeScript files."];
  if (snapshot.truncated) coverage.push("GitHub truncated the source tree.");
  if (sources.length < candidates.length) coverage.push((candidates.length - sources.length) + " eligible source files were skipped or could not be read.");
  return { repo, sha, sources, coverage };
}

export async function inspectPull(input: string): Promise<Analysis> {
  const { repo, number } = parsePull(input);
  const endpoint = "/repos/" + repo + "/pulls/" + number;
  const pr: Pull = await (await github(endpoint)).json();
  if (pr.base.repo.private) throw new Error("Use a public repository.");
  const key = [repo, number, pr.base.sha, pr.head.sha].join(":");
  const comments = await github("/repos/" + repo + "/issues/" + number + "/comments?per_page=50&sort=updated&direction=desc")
    .then(response => response.json() as Promise<{ body: string }[]>).catch(() => []);
  const preview = inferredPreview([pr.body, ...comments.map(comment => comment.body)].join("\n"));
  const cached = cache.get(key);
  if (cached) return { ...cached, preview };

  const coverage: string[] = [];
  const [tree, listed] = await Promise.all([
    github("/repos/" + repo + "/git/trees/" + encodeURIComponent(pr.base.sha) + "?recursive=1")
      .then(response => response.json() as Promise<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>),
    Promise.all(Array.from({ length: Math.min(30, Math.ceil(pr.changed_files / 100)) }, (_, index) =>
      github(endpoint + "/files?per_page=100&page=" + (index + 1)).then(response => response.json() as Promise<GitHubFile[]>))),
  ]);
  const current: Pull = await (await github(endpoint)).json();
  if (pr.base.sha !== current.base.sha || pr.head.sha !== current.head.sha) throw new Error("The PR changed during analysis. Run it again.");
  const rawFiles = listed.flat();
  if (tree.truncated) coverage.push("GitHub truncated the repository tree.");
  if (rawFiles.length !== pr.changed_files) coverage.push("GitHub returned an incomplete changed-file list.");
  const files: ChangedFile[] = rawFiles.filter(file => !/(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$|\.min\.[^/]+$|\.(?:svg|png|jpe?g|gif|webp|ico|avif|mp[34]|zip|pdf|woff2?|ttf)$/i.test(file.filename))
    .filter(file => file.patch || isSource(file.filename))
    .map(file => ({ path: file.filename, previousPath: file.previous_filename, status: file.status,
      additions: file.additions, deletions: file.deletions, patch: file.patch }));
  if (files.some(file => !file.patch && file.additions + file.deletions)) coverage.push("Some source files lack diff hunks.");
  const sizes = new Map(tree.tree.filter(entry => entry.type === "blob").map(entry => [entry.path, entry.size ?? 0]));
  const paths = new Set(sizes.keys());
  const changed = new Set(rawFiles.map(file => file.filename));
  for (const file of rawFiles) {
    if (file.previous_filename) paths.delete(file.previous_filename);
    if (file.status === "removed") paths.delete(file.filename);
    else paths.add(file.filename);
  }
  const ranked = [...paths].filter(file => isSource(file) && /^(app|src|pages|components|lib)\//.test(file))
    .map(file => ({ file, distance: files.reduce((min, item) => Math.min(min, distance(file, item.previousPath ?? item.path)), Infinity) }))
    .sort((a, b) => Number(changed.has(b.file)) - Number(changed.has(a.file)) || a.distance - b.distance || a.file.localeCompare(b.file));
  if (ranked.length > 40) coverage.push("Reverse imports were scanned in the 40 closest source files.");
  if ([...paths].some(file => isSource(file) && !/^(app|src|pages|components|lib)\//.test(file))) {
    coverage.push("Some source files were outside the scanned directories.");
  }
  const candidates = files.length ? ranked.slice(0, 40) : [];
  const headRepo = pr.head.repo && !pr.head.repo.private ? pr.head.repo.full_name : null;
  const read = (file: string) => {
    const fromHead = changed.has(file);
    if (fromHead && !headRepo) return Promise.reject(new Error("Head repository unavailable"));
    return readText(fromHead ? headRepo! : repo, fromHead ? pr.head.sha : pr.base.sha, file);
  };
  const sources = new Map<string, string>();
  let skipped = 0;
  for (let offset = 0; offset < candidates.length; offset += 8) {
    await Promise.all(candidates.slice(offset, offset + 8).map(async ({ file }) => {
      if ((sizes.get(file) ?? 0) > 128_000) { skipped++; return; }
      try {
        sources.set(file, await read(file));
      } catch { skipped++; }
    }));
  }
  if (skipped) coverage.push(skipped + " candidate source files could not be scanned.");
  const configFile = ["tsconfig.json", "jsconfig.json"].find(file => paths.has(file));
  const config = configFile ? await read(configFile).catch(() => {
    coverage.push("The import alias configuration was unavailable.");
    return undefined;
  }) : undefined;
  const result = graph(files, paths, sources, config);
  if (result.nodes.some(node => node.template)) coverage.push("Dynamic routes require a concrete parameter before testing.");
  if (!result.nodes.some(node => node.kind === "route")) coverage.push("No supported impacted route was resolved.");
  const analysis: Analysis = {
    prMeta: { title: pr.title, author: pr.user.login, repo, number, url: "https://github.com/" + repo + "/pull/" + number },
    revisions: { base: pr.base.sha, head: pr.head.sha }, source: "github",
    files, changedCount: pr.changed_files, excludedCount: rawFiles.length - files.length, ...result,
    coverage, preview, riskScore: null, auditSource: "unavailable", verdictSummary: "AI audit unavailable.", findings: [], qaPlan: [],
  };
  if (!skipped) {
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, analysis);
  }
  return analysis;
}

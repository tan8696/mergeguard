import type { Analysis, ChangedFile } from "./types.ts";
import { analyzeSnapshot, readBoundedSource } from "./change-snapshot.ts";

type MergeRequest = {
  title: string;
  author: { username: string };
  source_project_id: number | null;
  changes_count?: string;
  diff_refs?: { base_sha: string; head_sha: string };
};

type GitLabDiff = {
  old_path: string; new_path: string; diff?: string;
  deleted_file: boolean; new_file: boolean; renamed_file: boolean;
  collapsed?: boolean; too_large?: boolean;
};
type TreeEntry = { path: string; type: string };

export function parseMergeRequest(input: string) {
  const url = new URL(input);
  const match = /^\/((?:[A-Za-z0-9_.-]+\/)+[A-Za-z0-9_.-]+)\/-\/merge_requests\/([1-9]\d*)\/?$/.exec(url.pathname);
  if (url.origin !== "https://gitlab.com" || url.username || url.password || !match || !Number.isSafeInteger(Number(match[2]))) {
    throw new Error("Enter a public GitLab.com merge request URL.");
  }
  return { repo: match[1], number: Number(match[2]) };
}

async function gitlab(endpoint: string) {
  const response = await fetch("https://gitlab.com/api/v4" + endpoint, {
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(6500),
  });
  if (response.status === 429) throw new Error("GitLab rate limited the request. Try again shortly.");
  if (response.status === 401 || response.status === 403 || response.status === 404) {
    throw new Error("GitLab could not read the requested public merge request or revision.");
  }
  if (!response.ok) throw new Error("GitLab returned HTTP " + response.status + ".");
  return response;
}

async function repositoryTree(project: string, base: string, coverage: string[]) {
  const tree: TreeEntry[] = [];
  for (let page = 1; page <= 10; page++) {
    const response = await gitlab(project + "/repository/tree?recursive=true&per_page=100&ref=" + base + "&page=" + page);
    const entries: TreeEntry[] = await response.json();
    tree.push(...entries);
    if (entries.length < 100 || response.headers.get("x-next-page") === "") return tree;
  }
  coverage.push("GitLab tree scanning stopped after 1,000 entries.");
  return tree;
}

function changedFile(diff: GitLabDiff): ChangedFile {
  const hunk = diff.diff?.search(/^@@ /m) ?? -1;
  const patch = hunk >= 0 && !diff.collapsed && !diff.too_large ? diff.diff?.slice(hunk) : undefined;
  return {
    path: diff.deleted_file ? diff.old_path : diff.new_path,
    previousPath: diff.renamed_file ? diff.old_path : undefined,
    status: diff.deleted_file ? "removed" : diff.new_file ? "added" : diff.renamed_file ? "renamed" : "modified",
    additions: patch?.match(/^\+/gm)?.length ?? 0,
    deletions: patch?.match(/^-/gm)?.length ?? 0,
    patch,
  };
}

export async function inspectMergeRequest(input: string): Promise<Analysis> {
  const { repo, number } = parseMergeRequest(input);
  const project = "/projects/" + encodeURIComponent(repo);
  const endpoint = project + "/merge_requests/" + number;
  const mr: MergeRequest = await (await gitlab(endpoint)).json();
  const { base_sha: base, head_sha: head } = mr.diff_refs ?? {};
  const isSha = (value: string | undefined) => value && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value);
  if (!base || !head || !isSha(base) || !isSha(head)) throw new Error("GitLab has not prepared this merge request's diff yet.");
  const coverage: string[] = [];
  const diffs: GitLabDiff[] = [];
  const [tree] = await Promise.all([
    repositoryTree(project, base, coverage).catch(() => {
      coverage.push("GitLab's base tree was unavailable. Direct route and diff findings may still be visible.");
      return [];
    }),
    (async () => {
      for (let page = 1; page <= 10; page++) {
        const response = await gitlab(endpoint + "/diffs?per_page=100&page=" + page);
        const entries: GitLabDiff[] = await response.json();
        diffs.push(...entries);
        if (entries.length < 100 || response.headers.get("x-next-page") === "") return;
      }
      coverage.push("GitLab diff scanning stopped after 1,000 file entries.");
    })(),
  ]);
  const current: MergeRequest = await (await gitlab(endpoint)).json();
  if (current.diff_refs?.base_sha !== base || current.diff_refs.head_sha !== head) {
    throw new Error("GitLab's merge request changed during analysis. Retry analysis.");
  }
  const files = diffs.map(changedFile);
  const expected = Number.parseInt(current.changes_count ?? "", 10) || files.length;
  if (expected > files.length || current.changes_count?.endsWith("+") || diffs.some(item => item.collapsed || item.too_large)) {
    coverage.push("GitLab limited the available merge request diffs.");
  }
  const { skipped: _skipped, ...snapshot } = await analyzeSnapshot(files, tree, coverage, async (file, fromHead) => {
    if (fromHead && !mr.source_project_id) throw new Error("GitLab source project unavailable.");
    const source = fromHead ? "/projects/" + mr.source_project_id : project;
    return readBoundedSource(await gitlab(source + "/repository/files/" + encodeURIComponent(file) + "/raw?ref=" + (fromHead ? head : base)));
  });

  return {
    prMeta: { title: mr.title, author: mr.author.username, repo, number, url: "https://gitlab.com/" + repo + "/-/merge_requests/" + number },
    source: "gitlab", revisions: { base, head }, changedCount: Math.max(expected, files.length),
    ...snapshot, coverage, preview: null, auditSource: "unavailable", riskScore: null,
    verdictSummary: "AI audit unavailable.", findings: [], qaPlan: [],
  };
}

import { inspectPull, inspectRepository, parsePull, parseRepository } from "../../../lib/github.ts";
import { reviewChanges, reviewSources } from "../../../lib/security-review.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  const payload = await request.json().catch(() => null);
  const url = typeof payload?.url === "string" ? payload.url.trim() : "";
  let mode: "repository" | "pull" = "repository";
  try {
    if (url.length > 500) throw new Error();
    try { parseRepository(url); } catch { parsePull(url); mode = "pull"; }
  } catch {
    return Response.json({ error: "Enter a public GitHub repository or pull request URL." }, { status: 400 });
  }
  try {
    if (mode === "repository") {
      const snapshot = await inspectRepository(url);
      const findings = reviewSources(snapshot.sources);
      return Response.json({ title: snapshot.repo, revision: snapshot.sha, coverage: snapshot.coverage,
        scanned: snapshot.sources.length, unit: "files", count: findings.length, findings: findings.slice(0, 150) });
    }
    const analysis = await inspectPull(url);
    const findings = reviewChanges(analysis.files);
    return Response.json({
      title: analysis.prMeta.title, revision: analysis.revisions?.head, coverage: analysis.coverage,
      scanned: analysis.files.filter(file => file.patch).length, unit: "patches",
      count: findings.length, findings: findings.slice(0, 150),
    });
  } catch {
    return Response.json({ error: "GitHub could not supply the source. Check repository visibility and API limits." }, { status: 502 });
  }
}

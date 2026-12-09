import { z } from "zod";
import { inspectPull, parsePreview, parsePull } from "../../../lib/github.ts";
import { inspectMergeRequest, parseMergeRequest } from "../../../lib/gitlab.ts";
import { audit } from "../../../lib/llm.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

const input = z.object({ prUrl: z.string().trim().min(1).max(500), preview: z.string().trim().max(1000).optional() });

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  const invalidUrl = { error: "Enter a public GitHub pull request or GitLab.com merge request URL." };
  if (!parsed.success) return Response.json(invalidUrl, { status: 400 });
  let preview: string | null = null;
  let inspect: typeof inspectPull;
  try {
    if (new URL(parsed.data.prUrl).origin === "https://gitlab.com") {
      parseMergeRequest(parsed.data.prUrl);
      inspect = inspectMergeRequest;
    } else {
      parsePull(parsed.data.prUrl);
      inspect = inspectPull;
    }
  } catch {
    return Response.json(invalidUrl, { status: 400 });
  }
  try {
    if (parsed.data.preview) preview = parsePreview(parsed.data.preview);
  } catch {
    return Response.json({ error: "Use an HTTPS preview URL or a local HTTP preview." }, { status: 400 });
  }
  try {
    const result = await audit(await inspect(parsed.data.prUrl));
    return Response.json({ ...result, preview: preview ?? result.preview });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return Response.json({ error: /^(GitHub |GitLab |Use a public|The PR changed)/.test(message) ? message : "Review could not complete. Check connectivity and retry." }, { status: 502 });
  }
}

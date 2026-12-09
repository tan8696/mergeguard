import { z } from "zod";
import { inspectPull, parsePreview, parsePull } from "../../../lib/github.ts";
import { audit } from "../../../lib/llm.ts";

const input = z.object({ prUrl: z.string().trim().min(1).max(500), preview: z.string().trim().max(1000).optional() });

export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a public GitHub pull request URL." }, { status: 400 });
  let preview: string | null = null;
  try { parsePull(parsed.data.prUrl); } catch {
    return Response.json({ error: "Enter a public GitHub pull request URL." }, { status: 400 });
  }
  try {
    if (parsed.data.preview) preview = parsePreview(parsed.data.preview);
  } catch {
    return Response.json({ error: "Use an HTTPS preview URL or a local HTTP preview." }, { status: 400 });
  }
  try {
    const result = await audit(await inspectPull(parsed.data.prUrl));
    return Response.json({ ...result, preview: preview ?? result.preview });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return Response.json({ error: /^(GitHub |Use a public|The PR changed)/.test(message) ? message : "GitHub analysis could not complete. Check connectivity and retry." }, { status: 502 });
  }
}

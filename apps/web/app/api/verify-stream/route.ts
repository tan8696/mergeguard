export const runtime = "nodejs";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const localOrigin = host && /^(?:127\.0\.0\.1|localhost):3000$/.test(host) ? "http://" + host : null;
  const publicOrigin = process.env.APP_URL ? URL.parse(process.env.APP_URL)?.origin : undefined;
  if (!origin || (origin !== publicOrigin && origin !== localOrigin)) {
    return new Response("Use the MergeGuard workspace to start the checkout demo.", { status: 403 });
  }
  try {
    const runner = await fetch("http://127.0.0.1:4000/verify-stream", {
      method: "POST", signal: request.signal, cache: "no-store",
    });
    return new Response(runner.body, {
      status: runner.status,
      headers: { "Content-Type": runner.headers.get("content-type") ?? "text/plain", "Cache-Control": "no-store" },
    });
  } catch {
    return new Response("Start the local verification worker with npm run worker.", { status: 503 });
  }
}

export const runtime = "nodejs";
export const maxDuration = 60;

function allowedOrigins(request: Request) {
  const origins = new Set<string>();
  const addHost = (host: string | null | undefined, proto: string) => {
    if (host && /^[A-Za-z0-9.-]+(?::\d+)?$/.test(host)) origins.add(proto + "://" + host);
  };
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (host && /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host) ? "http" : "https");
  addHost(host, proto);
  if (host && /^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(host)) addHost(host, "http");
  for (const envUrl of [process.env.APP_URL, process.env.VERCEL_URL && "https://" + process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL && "https://" + process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL && "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
    const parsed = envUrl ? URL.parse(envUrl) : null;
    if (parsed) origins.add(parsed.origin);
  }
  return origins;
}

function workerEndpoint() {
  const configured = process.env.WORKER_URL?.trim();
  if (!configured) return "http://127.0.0.1:4000/verify-stream";
  const parsed = URL.parse(configured);
  const local = parsed && ["localhost", "127.0.0.1"].includes(parsed.hostname);
  if (!parsed || parsed.username || parsed.password || (parsed.protocol !== "https:" && !(local && parsed.protocol === "http:"))) {
    return null;
  }
  return parsed.origin + "/verify-stream";
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins(request).has(origin)) {
    return new Response("Use the MergeGuard workspace to start the checkout demo.", { status: 403 });
  }
  const target = workerEndpoint();
  if (!target) {
    return new Response("Invalid WORKER_URL configuration. Use an HTTPS worker URL.", { status: 500 });
  }
  try {
    const runner = await fetch(target, {
      method: "POST", signal: request.signal, cache: "no-store",
    });
    return new Response(runner.body, {
      status: runner.status,
      headers: { "Content-Type": runner.headers.get("content-type") ?? "text/plain", "Cache-Control": "no-store" },
    });
  } catch {
    const message = process.env.VERCEL && !process.env.WORKER_URL?.trim()
      ? "Live Chromium verification requires a separate verification worker (WORKER_URL) or running locally with npm run demo and npm run worker. Static PR/MR analysis, blast-radius graph, AI audit, spec export, PromptWall, and CloakShot work directly on Vercel."
      : "Start the verification worker (npm run worker locally, or check WORKER_URL).";
    return new Response(message, { status: 503 });
  }
}

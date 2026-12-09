import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createDemoServer } from "../apps/demo-target/server.ts";
import { demoPlan, fixture } from "../apps/demo-target/fixture.ts";
import { runCheckout } from "../apps/qa-worker/runner.ts";
import { graph, pagePath } from "../apps/web/lib/importGraph.ts";
import { inspectPull } from "../apps/web/lib/github.ts";
import { audit, patchLines } from "../apps/web/lib/llm.ts";
import { planSchema } from "../apps/web/lib/types.ts";
import { spec, verdict } from "../apps/web/lib/exports.ts";
import type { RunnerSSEEvent } from "../apps/web/lib/types.ts";

test("the shared plan and graph preserve route, revision and selector evidence", () => {
  assert.equal(planSchema.safeParse(demoPlan).success, true);
  assert.equal(planSchema.safeParse(demoPlan.slice().reverse()).success, false);
  assert.equal(pagePath("src/app/(store)/checkout/page.tsx"), "/checkout");
  assert.equal(pagePath("pages/api/index.ts"), null);
  const files = fixture("checkout").files;
  const paths = new Set(["lib/cart.ts", "lib/coupons.ts", "app/checkout/page.tsx"]);
  const sources = new Map([["app/checkout/page.tsx", 'import { formatTotal } from "@/lib/cart";\nimport "../../lib/coupons";']]);
  const result = graph(files, paths, sources, '{"compilerOptions":{"paths":{"@/*":["./*"]}}}');
  assert.equal(result.nodes.filter(node => node.id === "route:/checkout").length, 1);
  assert.equal(result.edges.length, 3);
  assert.deepEqual([...patchLines(files[0].patch!)], ["base:1", "head:1"]);
});

test("an interrupted run cannot grant a merge verdict", () => {
  const passed: RunnerSSEEvent = { type: "route_result", id: 1, route: "/checkout", message: "Checkout passed", outcome: "verified" };
  const stopped: RunnerSSEEvent = { type: "done", id: 2, message: "Interrupted", complete: false };
  assert.equal(verdict([passed]), "INCONCLUSIVE");
  assert.equal(verdict([passed, stopped]), "INCONCLUSIVE");
});

test("Gemini audit accepts grounded findings and rejects fabricated diff coordinates", async context => {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-key";
  context.after(() => {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  });
  let line = 1;
  context.mock.method(globalThis, "fetch", async (url: string, request: RequestInit) => {
    assert.match(url, /^https:\/\/generativelanguage\.googleapis\.com\//);
    assert.equal(new Headers(request.headers).get("x-goog-api-key"), "mock-key");
    assert.equal(JSON.parse(String(request.body)).generationConfig.responseMimeType, "application/json");
    const result = {
      riskScore: 75, summary: { first: "Checkout can fail.", second: "Keep the fallback." }, routeChecks: [],
      findings: [{ file: "lib/cart.ts", side: "head", line, severity: "high", issue: "Null subtotal reaches toFixed.", fix: "Use a fallback." }],
    };
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }] });
  });
  const analysis = fixture("checkout");
  assert.equal((await audit(analysis)).auditSource, "model");
  line = 400;
  const rejected = await audit({ ...analysis, revisions: { base: "another-base", head: "another-head" },
    auditSource: "unavailable", riskScore: null, findings: [] });
  assert.equal(rejected.auditSource, "unavailable");
  assert.equal(rejected.riskScore, null);
  assert.deepEqual(rejected.findings, []);
});

test("Chromium captures the checkout regression and verifies the clean control", async () => {
  for (const buggy of [true, false]) {
    const server = createDemoServer(buggy).listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const events: RunnerSSEEvent[] = [];
    try {
      await runCheckout(event => events.push(event), AbortSignal.timeout(25_000), "http://127.0.0.1:" + address.port);
      assert.equal(events.at(-1)?.complete, true, JSON.stringify(events.filter(event => !event.screenshotBase64)));
      assert.equal(events.filter(event => event.type === "step_frame").length, 3);
      assert.equal(verdict(events), buggy ? "MERGE BLOCKED" : "SAFE TO MERGE");
      assert.equal(events.some(event => event.error?.kind === "pageerror"), buggy);
      assert.equal(events.some(event => event.error?.status === 500), buggy);
      assert.match(spec(fixture("checkout"), events), /waitForResponse/);
    } finally {
      server.close();
      await once(server, "close");
    }
  }
});

test("GitHub ingestion uses pinned public sources and excludes lockfiles", async context => {
  const calls: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url.href);
    if (url.hostname === "raw.githubusercontent.com") {
      if (url.pathname === "/demo/store/base/app/checkout/page.tsx") {
        return new Response('import { total } from "../../lib/cart"; export default function Checkout() { return total; }');
      }
      if (url.pathname === "/demo/store/head/lib/cart.ts") return new Response("export const total = 1;");
      return new Response(null, { status: 404 });
    }
    if (url.pathname.endsWith("/pulls/15")) return Response.json({
      title: "Update cart", body: "Preview https://store-preview.vercel.app", changed_files: 2,
      user: { login: "demo" }, base: { sha: "base", repo: { private: false } },
      head: { sha: "head", repo: { full_name: "demo/store", private: false } },
    });
    if (url.pathname.endsWith("/files")) return Response.json([
      { filename: "lib/cart.ts", status: "modified", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-export const total = 0;\n+export const total = 1;" },
      { filename: "package-lock.json", status: "modified", additions: 1, deletions: 1, patch: "excluded" },
    ]);
    if (url.pathname.endsWith("/git/trees/base")) return Response.json({
      tree: ["app/checkout/page.tsx", "lib/cart.ts", "package-lock.json"].map(path => ({ path, type: "blob" })),
    });
    return Response.json([]);
  });
  const result = await inspectPull("https://github.com/demo/store/pull/15");
  assert.deepEqual(result.coverage, []);
  assert.equal(result.preview, "https://store-preview.vercel.app");
  assert.equal(result.excludedCount, 1);
  assert.ok(result.nodes.some(node => node.id === "route:/checkout"));
  assert.ok(calls.includes("https://raw.githubusercontent.com/demo/store/head/lib/cart.ts"));
  assert.ok(calls.includes("https://raw.githubusercontent.com/demo/store/base/app/checkout/page.tsx"));
});

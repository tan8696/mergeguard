import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createDemoServer } from "../apps/demo-target/server.ts";
import { demoPlan, fixture } from "../apps/demo-target/fixture.ts";
import { runCheckout } from "../apps/qa-worker/runner.ts";
import { graph, pagePath } from "../apps/web/lib/importGraph.ts";
import { inspectPull, inspectRepository } from "../apps/web/lib/github.ts";
import { POST as analyzeRequest } from "../apps/web/app/api/analyze-pr/route.ts";
import { audit, patchLines } from "../apps/web/lib/llm.ts";
import { planSchema } from "../apps/web/lib/types.ts";
import { spec, verdict } from "../apps/web/lib/exports.ts";
import type { RunnerSSEEvent } from "../apps/web/lib/types.ts";
import { redact, restore } from "../apps/web/lib/private-text.ts";
import { reviewChanges, reviewPrompt, reviewSources } from "../apps/web/lib/security-review.ts";

test("CloakShot keeps repeat placeholders stable and restores only known values", () => {
  const input = "[EMAIL_1] contact dev@example.test; again dev@example.test";
  const result = redact(input);
  assert.equal(result.text, "[EMAIL_1] contact [EMAIL_2]; again [EMAIL_2]");
  assert.equal(result.values.size, 1);
  assert.equal(restore(result.text, result.values), input);
  assert.equal(restore("[EMAIL_88]", result.values), "[EMAIL_88]");
});

test("PromptWall flags added code with line provenance and hardens prompt wording", () => {
  const baseline = reviewPrompt("Summarize the release notes.");
  assert.equal(baseline.count, 0);
  assert.equal(reviewPrompt(baseline.hardened).count, 15);
  const findings = reviewChanges([{ path: "client.ts", status: "modified", additions: 2, deletions: 1,
    patch: "@@ -4 +4,2 @@\n-const mode = previous;\n+const verifier = { rejectUnauthorized: false };\n+const API_KEY = process.env.API_KEY;" }]);
  assert.deepEqual(findings.map(({ file, line, title }) => ({ file, line, title })),
    [{ file: "client.ts", line: 4, title: "TLS validation disabled" }]);
});

test("repository review reads source at the resolved default-branch revision", async context => {
  context.mock.method(globalThis, "fetch", async (raw: string) => {
    const url = new URL(raw);
    if (url.hostname === "raw.githubusercontent.com") {
      assert.equal(url.pathname, "/example/store/snapshot/src/client.ts");
      return new Response("export const mode = true;\nconst options = { rejectUnauthorized: false };");
    }
    if (url.pathname.endsWith("/commits/main")) return Response.json({ sha: "snapshot" });
    if (url.pathname.endsWith("/git/trees/snapshot")) return Response.json({
      tree: [{ path: "src/client.ts", type: "blob" }, { path: "dist/output.min.js", type: "blob" }],
    });
    return Response.json({ private: false, default_branch: "main" });
  });
  const snapshot = await inspectRepository("https://github.com/example/store");
  assert.equal(snapshot.sources.length, 1);
  assert.equal(snapshot.sha, "snapshot");
  assert.equal(reviewSources(snapshot.sources)[0]?.line, 2);
});

test("GitLab MR review checks pinned revisions and discovers an affected Next.js route", async context => {
  const base = "a".repeat(40);
  const head = "b".repeat(40);
  const mr = "/api/v4/projects/group%2Fsubgroup%2Fstore/merge_requests/6";
  context.mock.method(globalThis, "fetch", async (raw: string) => {
    const url = new URL(raw);
    assert.equal(url.origin, "https://gitlab.com");
    if (url.pathname === mr) return Response.json({
      title: "Update cart", author: { username: "reviewer" }, source_project_id: 54, changes_count: "1",
      diff_refs: { base_sha: base, head_sha: head },
    });
    if (url.pathname === mr + "/diffs") return Response.json([
      { old_path: "lib/cart.ts", new_path: "lib/cart.ts", diff: "@@ -1 +1 @@\n-export const total = 0;\n+export const total = 1;" },
    ]);
    if (url.pathname.endsWith("/repository/tree")) {
      assert.equal(url.searchParams.get("ref"), base);
      return Response.json(["app/checkout/page.tsx", "lib/cart.ts"].map(path => ({ path, type: "blob" })));
    }
    if (url.pathname === "/api/v4/projects/54/repository/files/lib%2Fcart.ts/raw") {
      assert.equal(url.searchParams.get("ref"), head);
      return new Response("export const total = 1;");
    }
    if (url.pathname.endsWith("app%2Fcheckout%2Fpage.tsx/raw")) {
      assert.equal(url.searchParams.get("ref"), base);
      return new Response('import { total } from "../../lib/cart"; export default function Checkout() { return total; }');
    }
    throw new Error("Unexpected GitLab request");
  });
  const link = "https://gitlab.com/group/subgroup/store/-/merge_requests/6";
  const response = await analyzeRequest(new Request("http://localhost/api/analyze-pr", {
    method: "POST", body: JSON.stringify({ prUrl: link }),
  }));
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.source, "gitlab");
  assert.deepEqual(result.revisions, { base, head });
  assert.equal(result.prMeta.url, link);
  assert.equal(result.files[0].additions, 1);
  assert.equal(result.files[0].deletions, 1);
  assert.ok(result.nodes.some((node: { id: string }) => node.id === "route:/checkout"));
  assert.equal(result.qaPlan[0].route, "/checkout");
});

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

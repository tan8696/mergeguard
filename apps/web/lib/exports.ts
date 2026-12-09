import type { Analysis, RunnerSSEEvent } from "./types.ts";

export function verdict(events: RunnerSSEEvent[]) {
  if (events.some(event => event.type === "route_result" && event.outcome === "crashed")) return "MERGE BLOCKED";
  const terminal = events.at(-1);
  if (terminal?.type === "done" && terminal.complete &&
    events.some(event => event.type === "route_result" && event.route === "/checkout" && event.outcome === "verified") &&
    !events.some(event => event.type === "route_result" && event.outcome === "incomplete")) {
    return "SAFE TO MERGE";
  }
  return "INCONCLUSIVE";
}

export function review(analysis: Analysis, events: RunnerSSEEvent[]) {
  return [
    "## MergeGuard review", "", analysis.prMeta.title,
    analysis.prMeta.url ?? "Source: local fixture", "",
    ...(analysis.revisions ? ["Base: " + analysis.revisions.base, "Head: " + analysis.revisions.head, ""] : []),
    "Risk: " + (analysis.riskScore ?? "unavailable") + " (" + analysis.auditSource + ")", analysis.verdictSummary, "",
    ...analysis.findings.map(finding => "- **" + finding.severity + "** " + finding.file + ":" + finding.line + " (" + finding.side + ") — " + finding.issue + " " + finding.fix),
    ...analysis.coverage.map(gap => "- Coverage: " + gap),
    "", "### Reviewer checklist", "",
    ...analysis.qaPlan.map(step => "- [ ] " + step.route + " · " + step.rationale),
    "", "### Runtime", "",
    ...(events.length ? [
      "**" + verdict(events) + "** for the observed checkout checks at " + analysis.preview + ".",
      ...events.flatMap(event => event.error ? ["- " + event.error.kind + " · " + event.error.detail] : []),
    ] : ["No live verification recorded."]),
  ].join("\n");
}

export function spec(analysis: Analysis, events: RunnerSSEEvent[]) {
  if (!analysis.qaPlan.length) return "";
  const failurePaths = Array.from(new Set(events.flatMap(event =>
    event.error?.blocking && event.error.path ? [event.error.path] : [])));
  const lines = [
    'import { expect, test } from "@playwright/test";', "",
    'test("checks impacted routes", async ({ page }) => {',
    '  const base = process.env.PREVIEW_URL;',
    '  if (!base) throw new Error("Set PREVIEW_URL to your authorized preview origin.");',
    '  const failures: string[] = [];',
    '  page.on("pageerror", error => failures.push(error.message));',
    '  page.on("response", response => {',
    '    const url = new URL(response.url());',
    '    if (url.origin === new URL(base).origin && response.status() >= 500) failures.push(url.pathname + " → " + response.status());',
    '  });',
  ];
  for (const step of analysis.qaPlan) {
    if (step.action === "goto") {
      lines.push("  const response_" + lines.length + " = await page.goto(new URL(" + JSON.stringify(step.route) + ", base).href);");
      lines.push("  expect(response_" + (lines.length - 1) + "?.ok()).toBe(true);");
    } else if (step.action === "fill") {
      lines.push("  await page.locator(" + JSON.stringify(step.selector) + ").fill(" + JSON.stringify(step.value) + ");");
    } else if (step.action === "click") {
      if (analysis.fixture === "checkout") {
        lines.push('  const coupon = page.waitForResponse(response => new URL(response.url()).pathname === "/api/apply-coupon" && response.request().method() === "POST");');
      }
      lines.push("  await page.locator(" + JSON.stringify(step.selector) + ").click();");
      if (analysis.fixture === "checkout") lines.push("  await coupon;");
    }
    lines.push("  await page.waitForTimeout(600);");
  }
  if (failurePaths.length) lines.push("  // Observed failure paths: " + JSON.stringify(failurePaths));
  lines.push("  expect(failures).toEqual([]);", "});", "");
  return lines.join("\n");
}

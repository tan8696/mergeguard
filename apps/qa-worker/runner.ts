import { chromium } from "playwright";
import type { Browser } from "playwright";
import { demoOrigin, demoPlan } from "../demo-target/fixture.ts";
import type { RunnerSSEEvent, Telemetry } from "../web/lib/types.ts";

const allowedRequests = new Set(["GET /checkout", "GET /checkout.js", "GET /favicon.ico", "POST /api/apply-coupon"]);

export async function runCheckout(emit: (event: RunnerSSEEvent) => void, signal: AbortSignal, origin = demoOrigin) {
  let nextId = 0;
  let browser: Browser | undefined;
  let stepId: string | undefined;
  let crashed = false;
  const seen = new Set<string>();
  const route = "/checkout";
  const send = (event: Omit<RunnerSSEEvent, "id">) => {
    if (!signal.aborted) emit({ ...event, id: ++nextId });
  };
  const report = (error: Telemetry) => {
    const key = JSON.stringify(error);
    if (seen.has(key)) return;
    seen.add(key);
    crashed ||= error.blocking;
    send({ type: "error_caught", route, stepId, message: error.detail, error });
  };
  const stop = () => { void browser?.close().catch(() => {}); };
  signal.addEventListener("abort", stop, { once: true });

  try {
    browser = await chromium.launch({ timeout: 8000, executablePath: process.env.CHROMIUM_EXECUTABLE });
    signal.throwIfAborted();
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: "block", acceptDownloads: false });
    await context.routeWebSocket("**/*", socket => socket.close());
    await context.route("**/*", interception => {
      const request = interception.request();
      const url = new URL(request.url());
      return url.origin === origin && !url.search && allowedRequests.has(request.method() + " " + url.pathname)
        ? interception.continue() : interception.abort();
    });
    const page = await context.newPage();
    page.on("popup", popup => { void popup.close().catch(() => {}); });
    page.on("pageerror", error => report({ kind: "pageerror", detail: error.message.slice(0, 500), blocking: true }));
    page.on("console", message => {
      if (message.type() === "error") report({ kind: "console", detail: message.text().slice(0, 500), blocking: false });
    });
    page.on("response", response => {
      if (response.status() < 400) return;
      const path = new URL(response.url()).pathname;
      report({
        kind: "network", path, status: response.status(), blocking: response.status() >= 500,
        detail: response.request().method() + " " + path + " → " + response.status(),
      });
    });

    for (const step of demoPlan) {
      signal.throwIfAborted();
      stepId = step.id;
      send({ type: "step_start", route, stepId, message: step.rationale });
      const deadline = Date.now() + 5000;
      const remaining = () => {
        const ms = deadline - Date.now();
        if (ms <= 0) throw new Error("Step exceeded five seconds.");
        return ms;
      };
      if (step.action === "goto") {
        await page.goto(origin + route, { timeout: remaining(), waitUntil: "domcontentloaded" });
      } else if (step.action === "click" || step.action === "fill") {
        const element = page.locator(step.selector);
        await element.evaluate(target => { (target as HTMLElement).style.outline = "2px solid #0071e3"; }, undefined, { timeout: remaining() });
        if (step.action === "fill") await element.fill(step.value, { timeout: remaining() });
        else {
          await Promise.all([
            page.waitForResponse(response => new URL(response.url()).pathname === "/api/apply-coupon" &&
              response.request().method() === "POST", { timeout: remaining() }),
            element.click({ timeout: remaining() }),
          ]);
        }
      }
      await page.waitForTimeout(Math.min(600, remaining()));
      const screenshot = await page.screenshot({ type: "jpeg", quality: 55, timeout: remaining() });
      send({ type: "step_frame", route, stepId, message: step.action + " complete", screenshotBase64: screenshot.toString("base64") });
      if (step.action === "fill" || step.action === "click") {
        await page.locator(step.selector).evaluate(target => { (target as HTMLElement).style.removeProperty("outline"); }, undefined, { timeout: remaining() });
      }
    }
    send({ type: "route_result", route, outcome: crashed ? "crashed" : "verified", message: crashed ? "Checkout failure confirmed" : "Checkout checks passed" });
    send({ type: "done", complete: true, message: "Verification finished" });
  } catch (error) {
    send({ type: "route_result", route, outcome: crashed ? "crashed" : "incomplete", message: "Checkout verification interrupted" });
    send({ type: "done", complete: false, message: error instanceof Error && error.name === "TimeoutError"
      ? "A browser action timed out." : "The runner could not complete checkout. Check that the fixture and Chromium are available." });
  } finally {
    signal.removeEventListener("abort", stop);
    await browser?.close().catch(() => {});
  }
}

import type { Analysis, ChangedFile, QAPlanStep } from "../web/lib/types.ts";

export const demoOrigin = "http://127.0.0.1:3001";
export const demoPlan: QAPlanStep[] = [
  { id: "checkout", route: "/checkout", action: "goto", rationale: "Open the affected checkout route." },
  { id: "empty-coupon", route: "/checkout", action: "fill", selector: "#coupon", value: "", rationale: "Exercise the empty-coupon path." },
  { id: "apply-coupon", route: "/checkout", action: "click", selector: "#apply-coupon", rationale: "Check that coupon submission and empty-cart rendering complete." },
];

export const presets = [
  { id: "checkout", title: "Checkout crash", detail: "Run Chromium on the bundled checkout to capture an HTTP 500 and JavaScript error." },
  { id: "auth", title: "Session banner change", detail: "Trace how a missing user name could break the account banner in this static example." },
  { id: "props", title: "UI prop mismatch", detail: "Trace how a changed product title helper could make the catalog display a number." },
] as const;

export function fixture(id: Analysis["fixture"]): Analysis {
  const live = id === "checkout";
  const auth = id === "auth";
  const route = live ? "/checkout" : auth ? "/account" : "/catalog";
  const page = "app" + route + "/page.tsx";
  const files: ChangedFile[] = live ? [
    { path: "lib/cart.ts", status: "modified", additions: 1, deletions: 1,
      patch: "@@ -1 +1 @@\n-export const formatTotal = (total: number | null) => (total ?? 0).toFixed(2);\n+export const formatTotal = (total: number | null) => total!.toFixed(2);" },
    { path: "lib/coupons.ts", status: "modified", additions: 1, deletions: 1,
      patch: "@@ -1 +1 @@\n-export const emptyCouponStatus = 422;\n+export const emptyCouponStatus = 500;" },
  ] : [{
    path: auth ? "components/SessionBanner.tsx" : "components/ProductTile.tsx",
    status: "modified", additions: 1, deletions: 1,
    patch: auth ? "@@ -1 +1 @@\n-export const sessionLabel = (name?: string) => name ?? 'Guest';\n+export const sessionLabel = (name?: string) => name!.trim();" :
      "@@ -1 +1 @@\n-export const tileName = (title: string) => title.trim();\n+export const tileName = (title: string) => title.length;",
  }];
  const routeId = "route:" + route;
  return {
    prMeta: { title: presets.find(preset => preset.id === id)!.title, author: "MergeGuard", repo: "Local demo fixture", number: null },
    revisions: null, source: "fixture", fixture: id,
    riskScore: live ? 88 : auth ? 64 : 51,
    verdictSummary: live ? "Empty coupon submission returns an HTTP 500. Rendering the empty subtotal then calls toFixed on null." :
      auth ? "The session banner assumes a name exists. Anonymous sessions can expose the missing fallback." :
      "The display helper now returns the title length. A consumer that renders its output as a name will display a number.",
    auditSource: "fixture", files, changedCount: files.length, excludedCount: 0, coverage: [],
    preview: live ? demoOrigin : null,
    nodes: [
      ...files.map(file => ({ id: file.path, label: file.path.split("/").at(-1)!, kind: "file" as const,
        status: "modified" as const, riskLevel: live ? "high" as const : "medium" as const, additions: 1, deletions: 1 })),
      { id: page, label: "page.tsx", kind: "file", status: "impacted", riskLevel: null },
      { id: routeId, label: route, kind: "route", status: "pending", riskLevel: null },
    ],
    edges: [
      ...files.map(file => ({ id: file.path + ">" + page, source: file.path, target: page })),
      { id: page + ">" + routeId, source: page, target: routeId },
    ],
    findings: files.map((file, index) => ({
      file: file.path, line: 1, side: "head", severity: live ? "high" : "medium",
      issue: live ? ["An empty subtotal reaches toFixed as null.", "Empty coupon input becomes a server failure."][index] :
        auth ? "Calling trim on a missing name can throw." : "The helper now returns a number where callers expect a name.",
      fix: live ? ["Use the zero subtotal fallback.", "Return a validation response for missing input."][index] :
        auth ? "Keep the guest fallback." : "Keep the trimmed title as the display value.",
    })),
    qaPlan: live ? demoPlan : [{
      id: "navigation", route, action: "goto",
      rationale: "Check initial rendering on the example route in a matching preview.",
    }],
  };
}

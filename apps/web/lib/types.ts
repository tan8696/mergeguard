import { z } from "zod";

export const routePath = z.string().max(512).regex(/^\/(?:[A-Za-z0-9_~.-]+\/?)*$/)
  .refine(path => !path.split("/").some(segment => segment === "." || segment === ".."));

const stepFields = {
  id: z.string().min(1).max(32),
  route: routePath,
  rationale: z.string().min(1).max(300),
};

export const stepSchema = z.discriminatedUnion("action", [
  z.object({ ...stepFields, action: z.literal("goto") }).strict(),
  z.object({ ...stepFields, action: z.literal("wait") }).strict(),
  z.object({ ...stepFields, action: z.literal("fill"), selector: z.string().min(1).max(120), value: z.string().max(120) }).strict(),
  z.object({ ...stepFields, action: z.literal("click"), selector: z.string().min(1).max(120) }).strict(),
]);
export const planSchema = z.array(stepSchema).min(3).max(5).superRefine((steps, ctx) => {
  const seen = new Set<string>();
  let activeRoute: string | undefined;
  for (const [index, step] of steps.entries()) {
    if (seen.has(step.id)) ctx.addIssue({ code: "custom", path: [index, "id"], message: "Duplicate step ID" });
    seen.add(step.id);
    if (step.action === "goto") {
      if (activeRoute !== step.route && steps.slice(0, index).some(action => action.route === step.route)) {
        ctx.addIssue({ code: "custom", path: [index, "route"], message: "Route checks must be contiguous" });
      }
      activeRoute = step.route;
    }
    if (activeRoute !== step.route) ctx.addIssue({ code: "custom", path: [index], message: "Navigate to the route first" });
  }
});

export type QAPlanStep = z.infer<typeof stepSchema>;
export type NodeStatus = "modified" | "impacted" | "pending" | "verified" | "crashed";
export type Severity = "low" | "medium" | "high";
export type GraphNodeData = {
  id: string;
  label: string;
  kind: "file" | "route";
  status: NodeStatus;
  riskLevel: Severity | null;
  additions?: number;
  deletions?: number;
  template?: boolean;
  summary?: string;
};
export interface Edge { id: string; source: string; target: string }
export interface ChangedFile {
  path: string;
  previousPath?: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}
export const findingSchema = z.object({
  file: z.string(),
  line: z.number().int().positive(),
  side: z.enum(["base", "head"]),
  severity: z.enum(["low", "medium", "high"]),
  issue: z.string().min(1).max(500),
  fix: z.string().min(1).max(500),
}).strict();
export type Finding = z.infer<typeof findingSchema>;
export interface Analysis {
  prMeta: { title: string; author: string; repo: string; number: number | null; url?: string };
  revisions: { base: string; head: string } | null;
  source: "github" | "gitlab" | "fixture";
  fixture?: "checkout" | "auth" | "props";
  riskScore: number | null;
  verdictSummary: string;
  auditSource: "model" | "fixture" | "unavailable";
  files: ChangedFile[];
  changedCount: number;
  excludedCount: number;
  coverage: string[];
  preview: string | null;
  nodes: GraphNodeData[];
  edges: Edge[];
  findings: Finding[];
  qaPlan: QAPlanStep[];
}
export interface Telemetry {
  kind: "console" | "pageerror" | "network";
  detail: string;
  path?: string;
  status?: number;
  blocking: boolean;
}
export interface RunnerSSEEvent {
  type: "step_start" | "step_frame" | "error_caught" | "route_result" | "done";
  id: number;
  message: string;
  stepId?: string;
  route?: string;
  screenshotBase64?: string;
  error?: Telemetry;
  outcome?: "verified" | "crashed" | "incomplete";
  complete?: boolean;
}

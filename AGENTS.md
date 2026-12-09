# MergeGuard | Agent guide and implementation blueprint

**Project state • 9 December 2026.** An initial implementation is in the repository. The product reference below records the intended scope. Use the implementation status to distinguish verified behavior from remaining work.

MergeGuard connects **PR-Pulse** (static PR analysis) to **BugHound** (live Chromium verification). A reviewer should be able to follow a changed line through its importers to a browser route, inspect the proposed check, watch it run and take away a review and a reproducible test.

## How agents should use this file

- Read this guide before editing. The **product reference** below captures the owner's supplied brief. The **implementation plan** and **decision register** supply proposed engineering choices where the brief leaves gaps. Later explicit owner decisions take precedence. Record accepted changes here so the next agent can distinguish decisions from proposals.
- Inspect the actual checkout, local instructions, dependency versions and existing tests before starting. Treat paths below as targets until verified. When the user invokes `/graphify`, read the installed graphify skill before any other work.
- Pick the first unfinished milestone relevant to the request. Trace its inputs and consumers. Implement the smallest complete path, run its acceptance checks and report the evidence. Update progress only when verified. Record the command or interaction, result, limitations and next unfinished step. Never mark work complete from the plan alone.
- Keep examples, demo fixtures and live observations distinguishable. Never invent a PR, selector, route, finding, line, screenshot, score, deployment SHA or passing run. Report missing evidence as unknown. Never present a cached demo as a fresh browser run.
- Keep the first release focused on public GitHub PRs, JS/TS web routes, local Chromium and user-controlled exports. Private repo access, automatic PR posting, merging, hosted multi-user execution and autonomous browsing require separate scope.

**Reading order** · [Build milestones](#build-milestones) → [Evidence and execution](#evidence-and-execution) → [Decision register](#decision-register) → [Product reference](#product-reference) → [Acceptance scenarios](#acceptance-scenarios).

## Work with the current implementation

Use Node 24 or later. Run `npm ci` and `npx playwright install chromium` from the repository root. If using an existing Chromium executable, set `CHROMIUM_EXECUTABLE` for the worker and tests.

Run `npm run demo`, `npm run worker` and `npm run dev` in three terminals. Open [the local workspace](http://127.0.0.1:3000), select **Checkout crash**, and click **Run live verification**. The three presets are labeled local fixtures and have no GitHub PR numbers. Set `DEMO_MODE=clean` for the demo server to run the clean control. Use **Export** to copy the review and download the test. Set `PREVIEW_URL` to the intended test origin when replaying that spec.

Set `GEMINI_API_KEY` in the server environment or in an ignored `apps/web/.env.local`. The audit defaults to Gemini 3.5 Flash-Lite, with `GEMINI_MODEL` for an override. If the Gemini key is absent, an existing `OPENAI_API_KEY` and optional `OPENAI_MODEL` still work. Audit requests send selected public PR hunks and route paths to the selected provider. An optional `GITHUB_TOKEN` raises the GitHub API rate limit. Without an AI key, the graph and eligible route navigation checks remain available. Run `npm test` for contract, graph and Chromium checks and `npm run build` for the production build.

### Implementation status

- PR / MR Review accepts public GitHub PR and GitLab.com MR URLs. Both providers use the same bounded graph, advisory audit and export pipeline. GitLab analysis checks that base and head revisions remain stable while reading public diff pages. The GitLab path is read-only and reports partial tree or diff coverage.
- The landing workspace shows the PR form, three tool shortcuts, and a collapsible demo menu. The workspace navigation focuses on one tool at a time. Review, prompt and redaction state stays in browser memory when switching tools. The existing direct tool URLs still work.

- PromptWall at `/promptwall` checks 15 safeguard statements in a pasted prompt and drafts hardening language locally. Its score measures wording coverage. Its GitHub review checks changed PR lines or up to 40 files from a public repository’s pinned default-branch snapshot for possible credentials and common unsafe coding patterns. Results cite file and line and omit matched values.
- CloakShot at `/cloakshot` redacts common credentials, emails and structured IDs locally, reuses placeholders within one input and restores known placeholders in pasted replies. It runs English OCR in the browser using same-origin worker and model assets, then renders opaque masks to a downloadable PNG. Inspect the preview and manually cover any missed areas. Clipboard sharing and restoration are user-triggered.

- Antideploy uses the root Dockerfile to install headless Chromium and build Next.js. The container starts the web app on `PORT` and keeps the demo target and worker on private loopback ports. `APP_URL` authorizes verification requests from the deployed workspace. The worker still runs only the fixed checkout plan. Configure the optional `GEMINI_API_KEY` as a server-side Antideploy secret.

- The checkout fixture has a three-step plan. Its worker accepts a local trigger and runs the fixed checkout sequence against the local fixture. Public PRs use static analysis and can export read-only route checks. The worker takes no URL or checks from public PRs or model output.
- The shared contract uses nullable risk and revisions, explicit fixture provenance and line side. The worker streams numbered events over a same-origin Next.js POST. It captures a post-action JPEG and sends a terminal state for completed or interrupted runs. The view uses the supplied graph layout and visual status system, with lightweight CSS motion.
- `npm test` verified route and line mapping and exercised both checkout variants in real Chromium. `npm run build` produced the production app with webpack after Turbopack hit a Windows junction restriction. A browser test on that production app selected the fixture, ran live verification, observed both error cards and the final frame, and downloaded the spec. Playwright then ran the downloaded file. It failed with the coupon HTTP 500 and the null-subtotal exception on the buggy fixture and passed on the clean control.
- GitHub ingestion resolved six changes and eight nodes from [Vercel Commerce PR #1369](https://github.com/vercel/commerce/pull/1369). The capped scan disclosed its limits and produced no route on that PR. This initial run took 4.58 seconds cold and 0.12 seconds warm, excluding model time. A later run exhausted the anonymous REST quota. Source reads now use the pinned public raw URLs, verified with a mocked GitHub response in `npm test`. Live timing for that revised path is unmeasured.
- Gemini 3.5 Flash-Lite returned valid structured output on three synthetic diffs. It cited the exact changed line for a missing null guard and an off-by-one bug, and returned zero findings for a text-only edit. The three requests took 2.1 to 2.6 seconds each. The synthetic sample supports demo use, with model findings subject to human review. Broad quality evaluation on representative public PRs remains open.
- Remaining product scope includes live verification of deployed previews, real PRs for the demo presets, review of complex route and import patterns, and a full judging rehearsal. The runner currently verifies the fixed local checkout sequence. The static presets export navigation checks for illustrative routes. Tailwind and the specified React Bits components remain design targets.

## Build milestones

The brief targets a single-day demo. Build in dependency order. Keep the live checkout path working while grounding demo data in a matching public PR.

| Milestone | Work in order | Completion evidence |
| --- | --- | --- |
| 1. Contracts and demo | Agree on identifiers, statuses, validation and the unresolved verdict rules below. Establish the three local apps and shared contract. Prepare a clean mini-store comparison and a buggy checkout matching a real public PR. | A recorded fixture links two changed files to checkout. Independently reproduce the two bugs and confirm the clean version avoids both. Label any temporary fixture until the actual PR is available. |
| 2. GitHub ingestion | Parse input, fetch metadata, paginate changed files, filter noise, pin snapshots, discover preview candidates and cache results. | A real PR yields its SHAs, patches and exclusions. A changed head refreshes the result. Malformed URLs and API failures produce actionable states. |
| 3. PR-Pulse graph | Resolve imports, traverse reverse edges, identify routes, then render the graph and node inspector. | The checkout chain is traceable in both directions. Cycles terminate, shared routes appear once and incomplete scans disclose their limits. |
| 4. Audit and static export | Connect one structured model call, validate findings and steps, render Audit and generate both exports from validated data. | A PR without a preview completes the static journey. The spec can run against a supplied base URL. Invalid model output cannot start the worker. |
| 5. BugHound | Validate scope, run Chromium, capture telemetry and frames, stream events, update the graph and clean up. | A real run identifies the checkout 500 and exception. A clean control passes. Disconnects, timeouts and stale events cannot produce a false pass. |
| 6. Verdict and reproduction | Reconcile coverage, classify evidence, link errors back to routes and regenerate the review and regression test. | Run the downloaded test against buggy and fixed targets. It fails for the recorded reason on the former and passes on the latter. |
| 7. Finish and rehearse | Complete the three presets, visual tokens, motion, accessibility, cache fallback and two-minute walkthrough. | Run every acceptance scenario below. Record measured cold and warm analysis times, live duration, environment and any missed targets. |

## Evidence and execution

### What each stage may claim

| Output | Required evidence | When evidence is missing |
| --- | --- | --- |
| Changed file and line | GitHub file status and parsed hunk at the captured base/head pair | Keep file metadata, flag missing or truncated patches and omit unsupported line claims. |
| Impact edge | Resolved import, or a page-to-path mapping, with its source path | Surface unresolved imports and scan limits. Never connect files on basename similarity alone. |
| Finding | A supplied patch and a specific observed concern | Omit unsupported findings. Show an unavailable audit separately from a valid empty findings list. |
| Planned action | A discovered route, a reason tied to the change and evidence for any selector | Prefer navigation when interactions lack evidence. Mark insufficient plan coverage explicitly. |
| Runtime failure | A current run event associated with a route and step | Keep static risks, runner failures and observed app failures distinct. An import path alone cannot identify the guilty line. |
| Verified route | Completed planned checks with no blocking evidence for that route on the displayed target | Leave untested or interrupted routes pending and explain why. |

### Proposed data flow

1. **Start a snapshot.** Validate a public GitHub pull URL and normalize owner, repository and positive PR number. Fetch title, author, description, comments as needed, base/head SHAs, changed files and base tree. Keep GitHub credentials server-side. Distinguish inaccessible PRs, rate limits, truncated trees and empty eligible diffs. Preserve total changed count alongside analyzed and excluded counts.
2. **Build the graph from source.** Use base content to find existing dependents of removed or renamed files. Overlay head changes for additions, current imports and runnable pages. Preserve old paths for tracing. Resolve relative paths, supported extensions, index files and aliases backed by repository configuration. Rank candidates by proximity with a stable path tie-breaker. Traverse from changed modules toward importers for up to two hops. Deduplicate nodes and edges, track visited paths and retain multiple causal paths. Directly edited pages also produce routes.
3. **Resolve only evidenced paths.** For App Router pages, remove the app root, route groups and page filename. Map the root page to `/`. For Pages Router, normalize index pages and exclude API and framework-only files. For other React apps, require explicit route declarations. Show unresolved dynamic segments as templates until a concrete example is available. The proposed scan cap can miss root-level pages or components. Report skipped roots, unsupported syntax, cutoffs and partial fetches.
4. **Constrain the audit.** Supply only filtered hunks with line coordinates, known graph paths and impacted routes. Treat all repository content and comments as untrusted data. Derive old/new line numbers from hunk headers, counting context on both sides, additions on head and deletions on base. Validate the returned file, side and line against the hunk. Reject invented paths, invalid scores, unsupported actions and out-of-scope routes. Preserve graph access on model failure. Generate the checklist from supported findings and uncovered checks.
5. **Prepare the run.** Display the selected preview origin and any unknown relationship to the PR head. Bind a run to one immutable analysis, validated plan and target. Revalidate at the worker boundary. Start one isolated browser context, attach listeners before navigation and attribute events to the active route and step. A new analysis or changed target invalidates previous live results.
6. **Stream and reconcile.** Proposed transport uses POST to create a run and GET on `/verify-stream` with an opaque run ID for SSE. Keep credentials and plans out of URLs. Order events per run, ignore stale or duplicate events, close each route once and emit one terminal event. Clean up the page, context, timers and listeners on completion, cancellation, timeout or disconnect. A disconnected client must see an incomplete run unless the terminal result is recovered.
7. **Export from the same record.** Build Markdown with PR identity and revisions, coverage, risk, findings, suggested fixes, checklist, target, observed errors and verdict when available. Copy only on user action. Generate the Playwright spec from allowlisted actions with safely escaped values, configurable base URL and assertions for the observed failure. Register error listeners before the triggering step. Preserve action order and distinguish generated static checks from executed reproductions. Never execute model-provided code.

### Proposed trust boundaries

- Treat inferred preview URLs as suggestions. Prefer an explicit URL. Parse hostnames exactly, display the chosen target and require the live trigger. Reject unsupported schemes, embedded credentials, deceptive hosts and unsafe destinations. Keep the worker local and restrict callers to the web app.
- Check resolved addresses and redirects, including subrequests. Deny private, link-local and metadata targets except the explicitly configured local demo or developer-approved local preview. Limit top-level navigation to validated impacted paths on the chosen origin. Allow necessary public assets and API calls under the network policy. Block unexpected popups, downloads and arbitrary script actions.
- Use an isolated, unauthenticated browser and synthetic test inputs. Restrict interactions to safe checks on authorized previews. Avoid purchases, deletion and real account changes. Redact secrets from logs, frames, reviews and cache files. Keep local caches and credentials out of version control.

## Decision register

These are proposed defaults pending owner direction. Preserve the distinction between product requirements and implementation choices.

| Question in the brief | Working decision |
| --- | --- |
| What qualifies for a final verdict? | Use **MERGE BLOCKED** for a confirmed app crash or relevant HTTP 500 even if other checks remain. Use **SAFE TO MERGE** only after every discovered runnable route has passed, coverage is nonempty and analysis has no known material gaps. Show the tested scope. Static-only, interrupted, unresolved or insufficient coverage stays explicitly inconclusive. The brief gives no risk-score blocking threshold. |
| Does every logged error count as a crash? | Capture all specified telemetry. Treat an uncaught app exception or relevant failing 5xx as blocking. Show console-only messages, expected 4xx and unrelated resource errors for review. Keep ambiguous evidence inconclusive. Deduplicate repeated signals for the same incident while preserving distinct HTTP and exception evidence. A selector timeout is a runner problem. |
| What if 3–5 steps cannot cover all routes? | Keep the budget per analysis. Prioritize evidenced risks, show uncovered routes and withhold a safe verdict. With no concrete route or too little evidence, explain why a valid plan or spec cannot be produced. Never pad a plan with invented actions. |
| Which frame and quality? | The event description suggests quality 60, the performance section specifies 55. Start with 55. Save the target bounds and apply the 2px outline before interaction. Emit one post-action frame after 600ms, using saved bounds if the target disappears and the page is unchanged. The brief also describes a pre-action snapshot. Use it only as a labeled fallback if the action prevents a post-action capture. |
| How are time limits reconciled? | Count settling and capture inside the 5,000ms step budget. Measure the whole run against the approximate 25-second target. Surface overruns and incomplete checks. |
| How fresh is the cache? | Namespace by owner/repo and PR number, then verify both SHAs. Include model, prompt and schema revision for audit reuse. Refresh preview metadata independently. Restrict disk fallback to labeled presets with capture time and revision. Never reuse live outcomes across targets or runs. |
| Which stack options are settled? | The reference lists alternatives. Select one available schema-capable provider and one highlighter when implementing. Verify model availability, actual component props, package versions and credentials then. Quoted rates, timings and animation settings are planning assumptions. |
| What is still needed for the demo? | Source real public PR URLs for all three presets, confirm a matching preview revision and choose reproducible selectors. Start with the two named checkout faults. Ensure a 500 response can trigger the null-formatting exception in the same flow. Verify both independently. |

## Product reference

The following sections preserve the supplied scope, design values and demo sequence. Contract tables describe data only. The directory tree is prospective.

## 1. Core Functionality & End-to-End Pipeline

The product runs as a single 4-stage pipeline so neither module feels bolted on:

### Stage 1: PR Ingestion & Smart Diff Filtering

* **Input:** A public GitHub PR URL (`[github.com/owner/repo/pull/123](https://github.com/owner/repo/pull/123)`) plus an optional **Live / Preview URL** (such as a Vercel preview link or `http://localhost:3001`).
* **Noise Stripping:** Automatically drops lockfiles (`package-lock.json`, `pnpm-lock.yaml`), binary assets, SVGs, and minified build artifacts before touching any LLM context window.
* **Metadata Extraction:** Pulls PR title, author, base/head SHAs, changed file patches (`additions`, `deletions`, unified diff hunks), and the repository's base file tree.

### Stage 2: Blast-Radius Dependency Graph (PR-Pulse Engine)

* **Reverse-Import Resolution:** Scans candidate source files in the repository to locate untouched files that import any modified module (depth 1–2).
* **Route Discovery:** Maps Next.js/React page files directly to live URL paths (for example, modifying `components/CartSummary.tsx` → imported by `app/checkout/page.tsx` → flags `/checkout` as an **Impacted Route**).
* **Interactive Graph Visualization:** Renders a left-to-right directed graph using `@xyflow/react` and `@dagrejs/dagre` auto-layout, clearly distinguishing:
  * **Modified File Nodes** (source of change)
  * **Downstream Dependency Nodes** (untouched code at risk)
  * **Impacted Route Nodes** (live browser endpoints ready to test)

### Stage 3: AI Risk Audit & Deterministic QA Plan Synthesis

* A single structured-output LLM call analyzes the trimmed PR patches and impacted routes to return strict JSON containing:
1. **Risk Score (0–100)** and 2-sentence executive summary.
2. **Per-File Findings** tied to exact diff lines (logic bugs, missing null checks, broken props, auth/security smells).
3. **Targeted Browser Test Plan:** 3 to 5 concrete Playwright steps aimed strictly at the impacted routes (such as `goto /checkout`, `fill #coupon ""`, `click button[type="submit"]`).

### Stage 4: Scoped Live Browser Verification (BugHound Engine)

* Clicking **"Run Live Verification"** triggers a headless Chromium worker against *only* the impacted routes.
* **Passive Telemetry Traps:** Simultaneously records uncaught runtime exceptions (`pageerror`), browser `console.error` logs, and failed network responses (HTTP 4xx/5xx).
* **Live Streaming Feedback:** After each browser action, the worker streams a compressed JPEG screenshot (with a bounding box drawn around the active target element) and step log over **Server-Sent Events (SSE)**.
* **Live Graph Mutation & Artifact Export:**
* Graph route nodes update live from **Amber (Pending)** → **Emerald (Verified Safe)** or **Crimson (Crash Caught)**.
* Generates a final **Merge Verdict** (`SAFE TO MERGE` or `MERGE BLOCKED`), a 1-click **Copy GitHub PR Review (Markdown)** button, and a downloadable **Playwright `.spec.ts` regression test** reproducing the exact failure.

---

## 2. Usage & Frictionless UX Design

To make the tool immediately understandable to both first-time users and hackathon judges within 10 seconds, structure the interface around **zero-friction entry** and **progressive disclosure**:

### Three-Pane Workspace Layout

1. **Top Command Bar (56px fixed):** Brand mark on the left, compact dual-URL omnibar in the center (`GitHub PR URL` + `Preview URL`), and primary **"Analyze PR"** / **"Verify Live"** trigger on the right.
2. **Center Interactive Canvas (65% width):** Full-bleed `@xyflow/react` blast-radius graph with subtle dot-grid background, zoom/fit controls, and a floating **Live Metrics Pill** at the top (Files Changed, Impacted Routes, Risk Score, Runtime Bugs).
3. **Right Contextual Drawer (35% width, tabbed):** Switches seamlessly between three focused tabs so the screen never feels cluttered:
* **Audit Tab:** Executive risk verdict, line-level findings, and reviewer checklist.
* **Live Runner Tab:** Live Chromium viewport feed, step-by-step action timeline, and console/network error cards.
* **Export Tab:** Ready-to-copy GitHub PR comment Markdown and syntax-highlighted `.spec.ts` test code.

### Five High-Leverage Ease-of-Use Features

* **One-Click Demo Presets:** Beneath the empty-state URL bar, display 3 clickable preset cards (e.g., *"Checkout Crash PR — Local Live Demo"*, *"Auth Middleware Change — Static Scan"*, *"UI Prop Mismatch — Static Scan"*). Users can experience the entire product with one click instead of hunting for a PR URL.
* **Bidirectional Cross-Highlighting:** Clicking a runtime error card in the Live Runner tab smoothly pans and zooms the graph to the responsible route/file node; clicking any graph node immediately filters the Right Drawer to that file's diff and findings.
* **Optional Preview URL:** If a user pastes *only* a GitHub PR URL without a live preview link, MergeGuard automatically runs in **Static + Test-Gen Mode** (full blast-radius graph + AI audit + downloadable `.spec.ts` file) and cleanly disables only live browser execution with a tooltip explaining why.
* **Auto-Inferred Preview Detection:** Parse the PR description/comments for Vercel/Netlify preview links (`https://*.vercel.app`) automatically so users often only need to paste a single GitHub PR URL.
* **Keyboard Shortcuts:** `Cmd/Ctrl + K` focuses the PR URL bar, `Space` fits the graph to view, and `Esc` closes the active node inspector.

---

## 3. Exact Tech Stack & Folder Architecture

### Recommended Stack (Fast Single-Day Shipping)

| Layer | Technology | Why It Fits This Build |
| --- | --- | --- |
| **Frontend Framework** | Next.js (App Router) + TypeScript | Fast UI iteration, clean API route proxies, strong TypeScript contract sharing |
| **Styling & Icons** | Tailwind CSS + `lucide-react` | Rapid Cupertino-style spacing, glassmorphism utilities, crisp thin-stroke icons |
| **Animations & Polish** | `reactbits.dev` (TS-TW variants) + `framer-motion` / `gsap` | Copy-paste source ownership with zero heavyweight wrapper lock-in |
| **Graph Canvas** | `@xyflow/react` + `@dagrejs/dagre` | Custom React node cards, smooth animated edges, automatic non-overlapping layout |
| **GitHub Ingestion** | GitHub REST API (`fetch` with `GITHUB_TOKEN`) | Authenticated calls raise rate limits from 60/hr to 5,000/hr on shared campus Wi-Fi |
| **AI Engine** | Gemini 2.5 Flash / GPT-4o-mini (JSON Schema mode) | Low latency (typically 2–4s) and reliable structured JSON for risk + Playwright plans |
| **QA Browser Worker** | Local Node.js + Express + `playwright` (Chromium) | Avoids serverless Chromium cold starts and timeout limits; streams cleanly via SSE |
| **Syntax Highlighting** | `shiki` or lightweight `prism-react-renderer` | Clean inline diff hunks and `.spec.ts` export preview |

### Clean Workspace Folder Structure

```text
mergeguard/
├── apps/
│   ├── web/                          # Next.js App Router (Port 3000)
│   │   ├── app/
│   │   │   ├── page.tsx              # Entry Omnibar + 3-Pane Workspace
│   │   │   ├── globals.css           # Cupertino light design tokens
│   │   │   └── api/
│   │   │       ├── analyze-pr/route.ts   # GitHub fetch -> import scan -> LLM JSON
│   │   │       └── export-spec/route.ts  # Deterministic Playwright .spec.ts builder
│   │   ├── components/
│   │   │   ├── react-bits/           # Installed @react-bits/*-TS-TW source files
│   │   │   ├── graph/
│   │   │   │   ├── BlastGraph.tsx    # @xyflow/react canvas + dagre layout
│   │   │   │   ├── FileNode.tsx      # Custom Cupertino file/route node card
│   │   │   │   └── ImpactEdge.tsx    # Animated dependency edge
│   │   │   ├── inspector/
│   │   │   │   ├── AuditPanel.tsx    # Risk score, findings, checklist
│   │   │   │   ├── LiveRunner.tsx    # SSE viewport frame + step & error stream
│   │   │   │   └── ExportPanel.tsx   # .spec.ts + Markdown PR review export
│   │   │   └── CommandBar.tsx        # Dual-URL omnibar + preset chips
│   │   └── lib/
│   │       ├── github.ts             # Authenticated GitHub API + in-memory cache
│   │       ├── importGraph.ts        # Fast JS/TS regex reverse-import & route mapper
│   │       ├── llm.ts                # Structured JSON prompt + Zod validation
│   │       └── types.ts              # Shared contracts (copied/linked with worker)
│   │
│   ├── qa-worker/                    # Local Playwright Runner (Port 4000)
│   │   ├── server.ts                 # Express SSE endpoint: POST/GET /verify-stream
│   │   ├── runner.ts                 # Headless Chromium executor + error listeners
│   │   └── highlight.ts              # Injects temporary visual focus ring before screenshot
│   │
│   └── demo-target/                  # Intentionally Buggy Mini-Store (Port 3001)
│       └── ...                       # 2-3 realistic bugs tied to a real public GitHub PR

```

### Shared data contract

Agree on these fields before splitting work across the web app, analysis and worker. Fields are required unless marked optional. Keep one authoritative definition and validate data at runtime.

| Record | Fields and meaning |
| --- | --- |
| NodeStatus | One of `modified`, `impacted`, `pending`, `verified`, `crashed`. Changed files stay modified, untouched importers stay impacted and route nodes start pending. |
| GraphNodeData | String `id` (repository path such as `src/components/Cart.tsx` or route ID such as `route:/checkout`), string `label` such as `Cart.tsx` or `/checkout`, `kind` (file or route), `status` (NodeStatus), `riskLevel` (low, medium or high). Optional numeric `additions` and `deletions`, optional string `summary`. |
| QAPlanStep | Unique string `id`, string `route`, `action` (goto, fill, click or wait), string `rationale`. Optional string `selector` (CSS or role) required for fill and click. Optional string `value` required for fill, including an intentional empty string. Bound waits by the step deadline. |
| AnalyzePRResponse | `prMeta` (string title, author and repo, numeric number), numeric `riskScore` from 0 to 100, two-sentence string `verdictSummary`, and arrays `nodes` (GraphNodeData), `edges`, `findings` and `qaPlan` (QAPlanStep). |
| Edge | Unique string `id` and string `source` and `target` referencing existing node IDs. Direction follows impact from changed file to importer to route. |
| Finding | String `file`, optional numeric `line`, `severity` (low, medium or high), string `issue` and string `fix`. Only make line-specific claims when grounded in the patch. |
| RunnerSSEEvent | Required `type` and string `message`. Optional strings `stepId`, `route`, `screenshotBase64` (JPEG), optional boolean `passed` and optional `error` object with `kind` (console, pageerror or network), string `detail` and optional numeric HTTP `status`. |

| Event type | Consumer behavior |
| --- | --- |
| `step_start` | Mark the active step and route, show the action in the timeline. |
| `step_frame` | Associate the JPEG and log with that step. |
| `error_caught` | Add a linked telemetry card with kind, detail and status when present. |
| `route_result` | Apply the completed route outcome and update graph, inspector and counters together. |
| `done` | End the feed, reconcile coverage and make the final report available. |

**Contract gaps to settle in milestone 1.** The brief requires more evidence than its example response carries. Preserve the original fields. Propose a companion analysis record for base/head SHAs, patch hunks and side, preview provenance, scan coverage, risk provenance and plan availability. Carry run identity, event order and incomplete reasons in the transport or run record. Keep unavailable risk distinct from zero and unavailable node risk distinct from low. Decide how to represent missing values before freezing the schema.

---

## 4. Engineering Efficiency & Anti-Flakiness Playbook

To keep analysis under ~5 seconds and live browser runs under ~25 seconds without crashing during judging:

1. **Zero-Clone Reverse-Import Scanning:** Never run `git clone` during a live request. Fetch the repository tree in one GitHub API call (`?recursive=1`), filter down to `.ts`, `.tsx`, `.js`, `.jsx` files inside `src/` or `app/` (capped at 40 candidate files closest in directory proximity), fetch raw file contents in parallel batches of 8, and parse `import ... from '...'` statements with a fast regex.
2. **Deterministic Action Plan Over Open-Ended Browsing:** Instead of letting an LLM call Playwright in an open 15-turn vision loop (slow, expensive, prone to getting stuck), generate a tight 3–5 step JSON `qaPlan` during Stage 3 and execute it deterministically in Playwright with a strict `5000ms` timeout per step.
3. **Action-Triggered Snapshots Instead of Video Streaming:** Capture one compressed JPEG screenshot (`type: 'jpeg', quality: 55, viewport: 1280x720`) right after highlighting each clicked/filled element and after waiting `600ms` for network settle. This looks snappy to the eye while using a fraction of the CPU and memory of continuous screencasting.
4. **Element Highlight Injection:** Right before executing a click or fill, inject a 2px cobalt outline box via `page.evaluate` on the target DOM element, snap the frame, then execute the action. Watching the box target the button before the crash triggers makes the demo visually self-explanatory.
5. **Dual-Layer Caching:** Cache GitHub API responses and LLM `AnalyzePRResponse` payloads by `owner/repo#prNumber` in an in-memory `Map` (plus a local `.cache/` JSON fallback for your preset PRs). Re-running a PR during Q&A becomes near-instant and protects against campus Wi-Fi hiccups.
6. **Hard Fallback Guarantee:** Keep `demo-target` running locally on `localhost:3001` paired with a real public GitHub PR containing 2 planted bugs (for example, an unhandled `.toFixed()` null crash on empty cart and a `POST /api/apply-coupon` HTTP 500). Judges see an authentic, full end-to-end catch without Cloudflare bot-walls interfering.

---

## 5. Cupertino-Inspired Light Design System & Color Schema

A crisp, daylight-first **Cupertino glass-and-paper aesthetic** reads far better on bright classroom projectors and laptop screens than overcrowded dark dashboards, while making semantic status colors (**Cobalt**, **Amber**, **Emerald**, **Crimson**) pop with immediate clarity.

### Core Design Tokens (`globals.css`)

| Token | Value |
| --- | --- |
| `--bg-canvas` | `#F5F5F7` |
| `--bg-surface` | `#FFFFFF` |
| `--bg-glass` | `rgba(255, 255, 255, 0.72)` |
| `--bg-subtle` | `#ECEEF2` |
| `--border-subtle` | `rgba(15, 23, 42, 0.08)` |
| `--border-strong` | `rgba(15, 23, 42, 0.14)` |
| `--border-glass` | `rgba(255, 255, 255, 0.65)` |
| `--text-primary` | `#1D1D1F` |
| `--text-secondary` | `#515154` |
| `--text-tertiary` | `#86868B` |
| `--accent-primary` | `#0071E3` |
| `--accent-primary-hover` | `#0077ED` |
| `--accent-soft` | `rgba(0, 113, 227, 0.10)` |
| `--status-modified` | `#0071E3` |
| `--status-modified-bg` | `#EEF6FF` |
| `--status-impacted` | `#D97706` |
| `--status-impacted-bg` | `#FFFBEB` |
| `--status-verified` | `#16A34A` |
| `--status-verified-bg` | `#F0FDF4` |
| `--status-crashed` | `#DC2626` |
| `--status-crashed-bg` | `#FEF2F2` |
| `--shadow-card` | `0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 24px rgba(15, 23, 42, 0.06)` |
| `--shadow-floating` | `0 12px 36px rgba(15, 23, 42, 0.10), 0 2px 6px rgba(15, 23, 42, 0.04)` |
| `--radius-panel` | `20px` |
| `--radius-card` | `14px` |
| `--radius-control` | `10px` |
| `--radius-pill` | `9999px` |

Glass panels use the glass surface, 20px backdrop blur and 180% saturation (including WebKit), a 1px solid subtle border and the card shadow.

### Typography & Component Surface Rules

* **UI Sans:** `Inter` or system SF Pro stack (`-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif`) with tight display tracking (`-0.025em`) on headings.
* **Technical Mono:** `JetBrains Mono` for file paths (`app/checkout/page.tsx`), HTTP status badges (`500`), diff lines, and `.spec.ts` exports, using `font-variant-numeric: tabular-nums` so counters never jitter horizontally.
* **Custom `@xyflow/react` Node Design:** Each node is a `220px` crisp white rounded card (`radius: 14px`) with a `3px` colored top or left accent bar matching its status (`--status-modified`, `--status-impacted`, `--status-verified`, `--status-crashed`), a file/globe icon, truncated filename, `+42 / -8` diff pill, and a subtle pulsing status dot while Playwright is actively testing that route.
* **Graph Canvas Backdrop:** `#F5F5F7` background with subtle `#D2D2D7` radial dots (`gap={20} size={1}`) so nodes float cleanly like an Apple Keynote architecture diagram.

---

## 6. React Bits (`reactbits.dev`) Animation Architecture

Use editable React Bits TypeScript and Tailwind source variants from reactbits.dev. The brief suggests the shadcn registry or jsrepo. Check component APIs before using the requested settings.

Limit active animations to two or three moments per view. Use the following design targets.

| UI Slot | React Bits Component | Exact Light-Mode Configuration & Purpose |
| --- | --- | --- |
| **Empty-State Backdrop** | **Aurora** | Soft pastel light-mode wash (`colorStops={['#DBEAFE', '#E0E7FF', '#F0FDF4']}`, `amplitude={0.8}`, `speed={0.4}`) at `opacity-45` behind the initial omnibar; unmounts smoothly once a graph loads so the workspace stays calm. |
| **Hero Headline** | **BlurText** | Clean focus-pull entrance (`effect="focus"`, `animateBy="words"`, `trigger="load"`, `delay={80}`, `blur={8}`, `distance={16}`) on *"Prove Your PR Before You Merge."* |
| **Preset & Risk Summary Cards** | **SpotlightCard** | Native light mode (`theme="light"`, `spotlightColor="rgba(0, 113, 227, 0.10)"`, `borderGlow={0.6}`, `proximity={80}`, `intensity={0.2}`) for the 3 one-click demo PR cards and severity summary cards—gives tactile Apple-store edge lighting across neighboring cards. |
| **Live Scanning Status Pill** | **ShinyText** | Sweeping metallic sheen (`color="#515154"`, `shineColor="#0071E3"`, `speed={2}`, `easing="smooth"`, `shineWidth={35}`) while tracing imports or executing Playwright actions. |
| **Metrics Strip & Risk Score** | **CountUp** | Mechanical odometer roll (`mode="roll"`, `easing="spring"`, `duration={1.1}`, `trigger="load"`) for Risk Score, Impacted Files, and Bugs Caught—re-animates crisply when Playwright catches a new crash. |
| **Live Browser Viewport Frame** | **BorderGlow** | Wraps the live Chromium screenshot viewport (`backgroundColor="#FFFFFF"`, `borderRadius={18}`, `glowRadius={28}`, `glowIntensity={0.85}`). Dynamically swap `colors` based on runner state: Cobalt (`['#0071E3', '#38BDF8', '#818CF8']`) while running → Emerald on pass → Crimson (`['#DC2626', '#F87171', '#FB923C']`) the instant a crash hits. |
| **Primary Verification CTA** | **ClickSpark** | Wraps the **"Run Live Verification"** button with subtle crisp cobalt sparks (`sparkColor="#0071E3"`, `sparkCount={8}`, `sparkRadius={18}`) for tactile micro-feedback on click. |
| **Final Merge Verdict Stamp** | **DecryptedText** | Monospace verification stamp (`effect="flip"`, `animateOn="view"`, `sequential={true}`, `speed={35}`, `scrambleColor="#86868B"`) revealing `MERGE BLOCKED — 2 RUNTIME ERRORS` or `VERIFIED SAFE TO MERGE`. |
| **Drawer Card Stagger** | **AnimatedContent** | Lightweight spring entrance for newly streamed Playwright bug cards and diff findings in the right drawer. |

### Motion Discipline Rules (Keep 60 FPS on Demo Laptops)

* **Never animate inside every React Flow node:** Keep WebGL/heavy canvas effects (`Aurora`, `BorderGlow`) strictly *outside* `@xyflow/react` nodes so dragging and zooming the graph stays silky smooth.
* **Respect `prefers-reduced-motion`:** Use CSS transitions (`200ms cubic-bezier(0.22, 1, 0.36, 1)`) for panel slides and tab switches so the app feels engineered like native macOS software rather than over-animated.

---

## 7. High-Impact 2-Minute Judging Demo Script

1. **0:00 – 0:20 (The Hook):** Open MergeGuard on the clean Cupertino empty state. State the gap in one line: *"AI PR reviewers read diffs and guess; QA bots wander sites blindly. MergeGuard maps a PR's blast radius and proves whether affected routes actually break at runtime."*
2. **0:20 – 0:50 (Blast Radius in Action):** Click Preset #1 (your live buggy PR). Watch the `@xyflow/react` graph snap into layout, showing 2 modified files rippling into `/checkout` (Amber). Click a node to show the diff summary and AI-generated 3-step QA plan.
3. **0:50 – 1:30 (Live Proof):** Hit **"Run Live Verification"**. Judges watch the `BorderGlow`-framed Chromium feed fill the coupon input, click submit, intercept a live HTTP 500 + uncaught `TypeError`, flash the `/checkout` graph node **Crimson**, roll the Bug Counter via `CountUp`, and stamp `MERGE BLOCKED` via `DecryptedText`.
4. **1:30 – 2:00 (Actionable Output & Disclosure):** Click **"Download `.spec.ts`"** to show the auto-generated Playwright regression test, mention your open-source/AI stack transparently (Next.js, `@xyflow/react`, Playwright, React Bits, LLM structured JSON), and invite any judge to drop in a public GitHub PR URL for a live static blast-radius scan.

## Acceptance scenarios

Use real observations for integration results. Fixture tests may establish deterministic behavior in isolation. Record which was used.

| Scenario | Expected result |
| --- | --- |
| Public PR only, no inferred target | Graph, audit, checklist, Markdown and generated spec are available for a supported change. Live control explains the missing preview. No runtime verdict. |
| Preview discovered or supplied | A valid explicit target wins. Show inferred origin before running. Reject lookalike domains, private redirects and out-of-scope navigation. |
| Two changed modules converge on checkout | One checkout node with traceable incoming paths. Selecting a file filters the drawer. Selecting an error focuses its route and related files. |
| Rename, deletion, direct page edit, alias, cycle or duplicate import | Stable graph, correct revision and paths, bounded traversal and no duplicate edges. A deleted page cannot become a verified live endpoint. |
| Noise-only diff, missing patch, over 40 candidates, no route or unresolved dynamic path | Show exclusions, limits and incomplete coverage. No fabricated score, actions or pass. |
| Invalid URL, GitHub failure, quota exhaustion, model outage or malformed JSON | Identify the failing stage, preserve valid earlier work and allow a retry. A preset fallback is visibly labeled and revision-specific. |
| Checkout demo | Navigate to checkout, fill an empty coupon and submit. Show the corresponding real frames and timeline, capture the coupon 500 and uncaught TypeError, turn checkout crimson and block the merge. |
| Clean control | The same relevant checks pass, route turns emerald and the verdict reflects complete tested coverage. The exported regression test distinguishes clean and buggy targets. |
| Failed selector, worker outage, interrupted SSE, stale event or target change | Show incomplete status, release resources and isolate reruns. No old frame or result changes the new graph. |
| Keyboard, motion and readability | Test shortcuts outside editable controls, keyboard access to tabs and actions, visible focus, text or icons alongside status colors, readable contrast and reduced motion. Confirm graph pan and zoom remain responsive. |
| Demo rehearsal | Verify all three presets, cached analysis during connectivity loss, genuine local live execution, copy and download, and the full two-minute script. Record actual timing against the stated targets. |

Continue from the remaining integration evidence in the implementation status. Preserve the verified checkout fixture as a repeatable smoke test.

# MergeGuard

**See which routes a pull request affects, verify a checkout failure in a real browser, and take the regression test with you.**

[Open the hosted demo](https://mergeguard.antideploy.app) · [Run locally](#run-locally) · [Implementation guide](AGENTS.md)

> The hosted build includes PR Review and the checkout demo. Run this repository locally to try PromptWall and CloakShot. If the hosted site is unavailable, the same checkout demo runs locally.

## Two-minute walkthrough

1. Open the demo and choose **Checkout crash**. Follow the changed TypeScript files to the affected `/checkout` route in the graph.
2. Click **Run live verification**. Chromium runs the fixture’s checkout sequence and streams screenshots. The browser records a coupon request returning **HTTP 500** and an uncaught **TypeError** when the app formats a null subtotal.
3. Open **Export** to copy the Markdown review or download `mergeguard.spec.ts`. The exported test was replayed against both versions of the fixture. It fails on the planted regression and passes on the clean checkout.

## What to try

On the local home page, the PR form, demo presets, and both security and privacy tools are visible in one workspace. Use the top navigation to focus on one tool.

| Tool | Input and result |
| --- | --- |
| **PR / MR Review** | Paste a public GitHub PR or GitLab.com MR URL. MergeGuard traces reverse imports from the compared revisions to supported routes and renders the impact graph. When Gemini is configured, it adds an advisory risk score and findings validated against changed lines. |
| **PromptWall** | Open `/promptwall` locally, paste a system prompt, and compare coverage across 15 safeguards before and after the hardening draft. Enter a public GitHub repository or PR URL for a static security review with file and line references. |
| **CloakShot** | Open `/cloakshot` locally, paste a sample log or drop a screenshot. Copy sanitized text with reversible placeholders, restore known placeholders in a pasted reply, or download a masked PNG. Text, OCR and the placeholder map stay in the browser. |

## How it works

1. **Resolve impact.** GitHub revisions and a bounded TypeScript import scan supply the graph and route evidence.
2. **Review the diff.** Gemini returns structured findings. MergeGuard validates their file and line references. Eligible public PR routes can be exported as read-only navigation checks.
3. **Verify the fixture.** A fixed Playwright sequence runs in headless Chromium. Browser exceptions and network responses supply the runtime evidence, and the exported regression test can replay the same steps.

Built with Next.js, TypeScript, React Flow and Dagre for the graph, Gemini for advisory review, Express and Playwright for live verification, and Tesseract.js for browser OCR.

## Run locally

Requires **Node.js 24+**. From the repository root:

```sh
git clone https://github.com/tan8696/mergeguard.git
cd mergeguard
npm ci
npx playwright install chromium
```

Run the following in three separate terminals, then visit [localhost:3000](http://127.0.0.1:3000).

| Terminal | Command |
| --- | --- |
| Web app | `npm run dev` |
| Checkout fixture | `npm run demo` |
| Chromium worker | `npm run worker` |

The fixture and the privacy tools work without an AI key. For public PR audits, optionally create `apps/web/.env.local` and set `GEMINI_API_KEY`. Set `GITHUB_TOKEN` if you need a higher GitHub API limit. Keep both server-side. Set `DEMO_MODE=clean` in the demo process to run the clean checkout control. Set `PREVIEW_URL=http://127.0.0.1:3001` when replaying the downloaded test against the local fixture.

Run `npm test` for automated checks and `npm run build` for the production build.

## Current scope

- Live browser verification exercises the bundled checkout fixture. Arbitrary deployed PR previews remain outside the live runner’s scope.
- GitHub review covers public repositories and PRs. Repository security scans sample up to 40 JavaScript and TypeScript files. Findings are review candidates and the app reports scan limits.
- GitLab review supports public GitLab.com merge requests. It reports API limits and offers the same Markdown review and eligible Playwright navigation exports.
- PromptWall measures safeguard wording. CloakShot’s English OCR and secret detectors can miss content, so inspect masks before sharing.

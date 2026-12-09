"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { FormEvent } from "react";
import {
  Activity, ArrowDownToLine, ArrowRight, Braces, Check, ChevronRight, CircleAlert, Clipboard, Code2,
  FileCode2, GitBranch, GitPullRequest, Globe2, Link2, LoaderCircle, LockKeyhole, Play, ScanLine, ShieldCheck,
} from "lucide-react";
import { demoOrigin, fixture, presets } from "../../demo-target/fixture.ts";
import BlastGraph from "../components/graph/BlastGraph.tsx";
import PromptWall from "../components/PromptWall.tsx";
import CloakShot from "../components/CloakShot.tsx";
import { review, spec, verdict } from "../lib/exports.ts";
import type { Analysis, NodeStatus, RunnerSSEEvent } from "../lib/types.ts";

const tabs = [{ label: "Audit", icon: FileCode2 }, { label: "Live runner", icon: Activity }, { label: "Export", icon: Code2 }] as const;
type Tab = typeof tabs[number]["label"];
const tools = [
  { id: "review", label: "PR / MR Review", icon: GitPullRequest,
    description: "Review a public GitHub PR or GitLab.com MR. See affected routes, inspect diff findings, and export Markdown or a Playwright check." },
  { id: "promptwall", label: "PromptWall", icon: ShieldCheck,
    description: "Check a system prompt for 15 safeguards and draft improvements, or scan public GitHub code for common security risks." },
  { id: "cloakshot", label: "CloakShot", icon: LockKeyhole,
    description: "Redact secrets from text and screenshots in your browser. Restore known placeholders in pasted replies or download a masked PNG." },
] as const;
type Tool = typeof tools[number]["id"];

export default function Workspace() {
  const [tool, setTool] = useState<Tool>("review");
  const [prUrl, setPrUrl] = useState("");
  const [preview, setPreview] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [tab, setTab] = useState<Tab>("Audit");
  const [selected, setSelected] = useState<string | null>(null);
  const [events, setEvents] = useState<RunnerSSEEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [graphKey, setGraphKey] = useState(0);
  const request = useRef<AbortController | null>(null);
  const pullInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const shortcuts = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setTool("review");
        requestAnimationFrame(() => pullInput.current?.focus());
      }
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", shortcuts);
    return () => {
      window.removeEventListener("keydown", shortcuts);
      request.current?.abort();
    };
  }, []);

  function resetRun() {
    request.current?.abort();
    request.current = null;
    setEvents([]);
    setRunning(false);
    setError("");
    setCopyStatus("");
  }
  function load(next: Analysis) {
    setAnalysis(next);
    setGraphKey(key => key + 1);
    setSelected(null);
    setTab("Audit");
  }
  function choosePreset(id: NonNullable<Analysis["fixture"]>) {
    resetRun();
    setBusy(false);
    setPrUrl("");
    const next = fixture(id);
    setPreview(next.preview ?? "");
    load(next);
  }
  async function analyze(event: FormEvent) {
    event.preventDefault();
    resetRun();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setAnalysis(null);
    try {
      const response = await fetch("/api/analyze-pr", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prUrl, preview }), signal: controller.signal });
      const next = await response.json();
      if (!response.ok) throw new Error(next.error);
      if (request.current === controller) load(next);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Analysis failed.");
    } finally {
      if (request.current === controller) { setBusy(false); request.current = null; }
    }
  }

  const liveReady = analysis?.fixture === "checkout" && preview === demoOrigin;
  async function verify() {
    if (!liveReady || running || busy) return;
    resetRun();
    setTab("Live runner");
    setRunning(true);
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch("/api/verify-stream", { method: "POST", signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(await response.text());
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      let last = 0;
      let done = false;
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done || controller.signal.aborted) break;
        pending += chunk.value;
        const entries = pending.split("\n\n");
        pending = entries.pop() ?? "";
        for (const entry of entries) {
          const line = entry.split("\n").find(value => value.startsWith("data: "));
          if (!line) continue;
          const event: RunnerSSEEvent = JSON.parse(line.slice(6));
          if (event.id <= last || done) continue;
          last = event.id;
          done = event.type === "done";
          setEvents(previous => [...previous, event]);
        }
      }
      if (!done && !controller.signal.aborted) throw new Error("The verification stream closed early. Run it again.");
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Verification failed.");
    } finally {
      if (request.current === controller) { request.current = null; setRunning(false); }
    }
  }

  const findings = analysis?.findings.filter(finding => !selected || finding.file === selected) ?? [];
  const patch = analysis?.files.find(file => file.path === selected)?.patch;
  const latestFrame = events.findLast(event => event.screenshotBase64);
  const errors = events.filter(event => event.error);
  const terminal = events.findLast(event => event.type === "done");
  const runtimeVerdict = verdict(events);
  const statuses: Record<string, NodeStatus> = {};
  for (const event of events) {
    if (event.route && (event.outcome === "crashed" || (event.outcome === "verified" && terminal?.complete))) {
      statuses["route:" + event.route] = event.outcome;
    }
  }

  async function copy() {
    if (!analysis) return;
    try {
      await navigator.clipboard.writeText(review(analysis, events));
      setCopyStatus("Copied to clipboard");
    } catch { setCopyStatus("Clipboard unavailable. Select and copy the review below."); }
  }
  function download() {
    if (!analysis) return;
    const link = document.createElement("a");
    const url = URL.createObjectURL(new Blob([spec(analysis, events)], { type: "text/plain" }));
    link.href = url;
    link.download = "mergeguard.spec.ts";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    <header className="command app-command">
      <button type="button" className="brand" aria-label="MergeGuard home" onClick={() => {
        setTool("review"); resetRun(); setBusy(false); setAnalysis(null); setPrUrl(""); setPreview(""); setSelected(null);
      }}><Image className="brand-icon" src="/mergeguard.svg" alt="" width={34} height={34} />Merge<span>Guard</span></button>
      <nav className="app-tools" aria-label="Workspace tools">
        {tools.map(({ id, label, icon: Icon }) => <button key={id} type="button" aria-pressed={tool === id} onClick={() => setTool(id)}>
          <Icon size={17} />{label}
        </button>)}
      </nav>
    </header>
    <main>
      <div hidden={tool !== "review"}>
      <form className="review-command" onSubmit={analyze} aria-label="Analyze a pull or merge request">
        <label className="field pr-field"><GitPullRequest size={16} /><input ref={pullInput} aria-label="GitHub PR or GitLab MR URL"
          placeholder="GitHub PR or GitLab MR URL" required type="url" value={prUrl} onChange={event => setPrUrl(event.target.value)} /><kbd>Ctrl K</kbd></label>
        <label className="field"><Link2 size={16} /><input aria-label="Preview URL" placeholder="Preview URL (optional)" type="url" value={preview}
          disabled={busy} onChange={event => { setPreview(event.target.value); resetRun(); }} /></label>
        <button className="button primary" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <ScanLine size={16} />}
          {busy ? "Analyzing" : "Analyze changes"}</button>
      </form>
      {error && <div className="message error" role="alert"><CircleAlert size={18} />{error}</div>}
      {!analysis ? <div className="review-home">
        <section className="review-start">
          <div className="hero-copy">
            <h1>Pull and merge request review</h1>
            <p>Try the bundled checkout demo to see a browser capture a failure and export a regression test.</p>
            <div className="hero-actions">
              <button className="button landing-primary" type="button" onClick={() => choosePreset("checkout")} disabled={busy}><Play size={16} />Try the checkout demo</button>
            </div>
            {busy && <div className="loading" role="status"><LoaderCircle className="spin" size={18} /> Reading patches and tracing imports…</div>}
          </div>
          <figure className="hero-example">
            <figcaption><GitBranch size={16} /> Checkout demo preview</figcaption>
            <div className="example-graph">
              <div className="example-node"><FileCode2 size={17} /><span><strong>cart.ts</strong><small>Changed file</small></span></div>
              <ArrowRight size={19} className="example-arrow" />
              <div className="example-node"><Globe2 size={17} /><span><strong>/checkout</strong><small>Affected page</small></span></div>
            </div>
            <div className="example-evidence"><CircleAlert size={19} /><span><strong>Checkout failure</strong><code>POST /api/apply-coupon · 500</code></span></div>
            <div className="example-export"><FileCode2 size={15} /><code>mergeguard.spec.ts</code><span>Regression test</span></div>
          </figure>
        </section>

        <section className="review-examples" aria-labelledby="tools-heading">
          <h2 id="tools-heading">Choose a tool</h2>
          <div className="preset-grid tool-card-grid">
            {tools.map(({ id, label, description, icon: Icon }, index) =>
              <button key={id} className="preset" type="button" onClick={() => {
                if (id === "review") pullInput.current?.focus();
                else {
                  setTool(id);
                  requestAnimationFrame(() => document.getElementById(id === "promptwall" ? "policy-prompt" : "original-text")?.focus());
                }
              }}>
                <span className={"preset-icon" + (index === 1 ? " preset-auth" : index === 2 ? " preset-props" : "")}><Icon size={19} /></span>
                <span><strong>{label}</strong><small>{description}</small></span><ArrowRight className="preset-arrow" size={17} />
              </button>)}
          </div>
        </section>

        <section className="review-examples" aria-labelledby="demos-heading">
          <h2 id="demos-heading">Demo scenarios</h2>
          <div className="preset-grid">
            {presets.map((preset, index) => {
              const Icon = [Play, ShieldCheck, Braces][index];
              return <button type="button" className="preset" key={preset.id} disabled={busy} onClick={() => choosePreset(preset.id)}>
                <span className={"preset-icon preset-" + preset.id}><Icon size={19} /></span>
                <span><strong>{preset.title}</strong><small>{preset.detail}</small></span><ArrowRight className="preset-arrow" size={17} />
              </button>;
            })}
          </div>
          <a className="demo-pr-link" href="https://github.com/tan8696/mergeguard/pull/3">View the checkout demo’s GitHub pull request <ArrowRight size={14} /></a>
        </section>
      </div> : <>
        <div className="workspace-head">
          <div><div className="provenance"><GitPullRequest size={15} />{analysis.prMeta.repo}{analysis.prMeta.number !== null && (analysis.source === "gitlab" ? " !" : " #") + analysis.prMeta.number}</div>
            <h1>{analysis.prMeta.title}</h1>
            {analysis.preview && <small className="muted">{analysis.source === "fixture" ? "Demo target" : "Preview candidate"} · {analysis.preview}</small>}
          </div>
          <div className="run-control">
            <button className="button primary" type="button" disabled={!liveReady || running} onClick={verify}>
              {running ? <LoaderCircle className="spin" size={17} /> : <Play size={17} />} {running ? "Running verification" : "Run live verification"}
            </button>
            {!liveReady && <small>Live verification is available in the checkout demo.</small>}
          </div>
        </div>
        <div className="workspace">
          <section className="canvas" aria-label="Blast radius graph">
            <div className="canvas-head"><div className="canvas-title"><GitBranch size={18} /><h2>Blast radius</h2></div>
              <div className="metrics" aria-label="Analysis metrics">
                <span><b>{analysis.changedCount}</b> Files changed</span>
                <span><b>{analysis.nodes.filter(node => node.kind === "route").length}</b> Routes</span>
                <span><b>{analysis.riskScore ?? "—"}</b> Risk</span>
                <span><b>{errors.filter(event => event.error?.blocking).length}</b> Runtime errors</span>
              </div></div>
            {analysis.nodes.length ? <BlastGraph key={graphKey} analysis={analysis} statuses={statuses} selected={selected}
              activeRoute={running ? events.findLast(event => event.type === "step_start")?.route : undefined}
              onSelect={node => { setSelected(node); if (node) setTab("Audit"); }} /> : <p className="canvas-empty">No source changes to map.</p>}
            <div className="legend" aria-label="Graph legend"><span><i className="blue" />Modified</span><span><i className="amber" />Impacted</span>
              <span><i className="green" />Verified</span><span><i className="red" />Crash caught</span></div>
          </section>
          <aside className="drawer" aria-label="Analysis inspector">
            <nav className="drawer-nav" aria-label="Inspector views">
              {tabs.map(({ label, icon: Icon }) => <button key={label} type="button" onClick={() => setTab(label)}
                aria-pressed={tab === label}><Icon size={15} />{label}</button>)}
            </nav>
            <div className="drawer-body">
              {tab === "Audit" && <>
                <article className="summary"><div className="summary-head"><h2>Risk audit</h2><span className="tag">{analysis.auditSource === "fixture" ? "Fixture" : analysis.auditSource === "model" ? "AI review" : "Unavailable"}</span></div>
                  <div className="risk">{analysis.riskScore ?? "—"}<small> / 100</small></div>
                  <p>{analysis.verdictSummary}</p></article>
                {(analysis.coverage.length > 0 || analysis.excludedCount > 0) && <div className="coverage"><h3>Coverage</h3>
                  {analysis.excludedCount > 0 && <p>{analysis.excludedCount} files excluded.</p>}
                  {analysis.coverage.map(gap => <p key={gap}>{gap}</p>)}</div>}
                <div className="section-heading"><h3>{selected ? "Selected node" : "Diff findings"}</h3>
                  {selected && <button type="button" className="text-button" onClick={() => setSelected(null)}>Clear</button>}</div>
                {selected && <code className="selected-path">{selected}</code>}
                {findings.length ? findings.map(finding => <article className="finding" key={JSON.stringify(finding)}>
                  <div><span className={"severity " + finding.severity}>{finding.severity}</span><code>{finding.file}:{finding.line} · {finding.side}</code></div>
                  <p>{finding.issue}</p><small>{finding.fix}</small>
                </article>) : <p className="muted">{analysis.auditSource === "unavailable" ? "Findings are unavailable." : "No findings for this view."}</p>}
                {patch && <pre className="code">{patch.split("\n").map((line, i) =>
                  <span key={i} className={line.startsWith("+") ? "add" : line.startsWith("-") ? "remove" : ""}>{line + "\n"}</span>)}</pre>}
                <h3>Reviewer checklist</h3>
                {analysis.qaPlan.length ? <ol className="timeline">{analysis.qaPlan.map(step => <li key={step.id}><ChevronRight size={15} />
                  <div><code>{step.action} {"selector" in step ? step.selector : step.route}</code><small>{step.rationale}</small></div></li>)}</ol> :
                  <p className="muted">There are no validated checks for this analysis.</p>}
              </>}
              {tab === "Live runner" && <>
                <h2>Chromium viewport</h2>
                <div className={"viewport " + (runtimeVerdict === "MERGE BLOCKED" ? "failed" : runtimeVerdict === "SAFE TO MERGE" ? "passed" : "")}>
                  {latestFrame ? <img src={"data:image/jpeg;base64," + latestFrame.screenshotBase64} alt={"Browser after " + latestFrame.stepId} /> :
                    <div><Globe2 size={30} /><p>{running ? "Starting Chromium…" : "A browser run will appear here."}</p></div>}
                </div>
                {(terminal || runtimeVerdict === "MERGE BLOCKED") && <div aria-live="polite" className={"verdict " +
                  (runtimeVerdict === "MERGE BLOCKED" ? "red" : runtimeVerdict === "SAFE TO MERGE" ? "green" : "amber")}>
                  <strong>{runtimeVerdict}</strong><small>{terminal?.message ?? "Failure confirmed"} · checkout fixture</small></div>}
                <h3>Step timeline</h3>
                <ol className="timeline">{events.filter(event => event.type === "step_start").map(event => <li key={event.id}>
                  {events.some(frame => frame.type === "step_frame" && frame.stepId === event.stepId) ? <Check size={15} /> : <Activity size={15} />}
                  <div>{event.message}<small>{event.route}</small></div></li>)}</ol>
                {!!errors.length && <h3>Browser telemetry</h3>}
                {errors.map(event => <button key={event.id} className={"error-card " + (event.error?.blocking ? "blocking" : "")} type="button"
                  onClick={() => setSelected("route:" + event.route)}>
                  <CircleAlert size={17} /><span><strong>{event.error?.kind}{event.error?.status ? " · HTTP " + event.error.status : ""}</strong>
                    <small>{event.message}</small></span><ArrowRight size={15} />
                </button>)}
              </>}
              {tab === "Export" && <>
                <h2>Review artifacts</h2>
                <div className="export-actions"><button className="button primary" type="button" onClick={copy}><Clipboard size={15} />Copy {analysis.source === "gitlab" ? "MR" : "PR"} review</button>
                  <button type="button" className="button secondary" disabled={!analysis.qaPlan.length} onClick={download}><ArrowDownToLine size={15} />Download .spec.ts</button></div>
                <p aria-live="polite" className="muted">{copyStatus}</p>
                <h3>GitHub Markdown</h3><pre className="code">{review(analysis, events)}</pre>
                {analysis.qaPlan.length > 0 && <><h3>Playwright test</h3><pre className="code">{spec(analysis, events)}</pre></>}
              </>}
            </div>
          </aside>
        </div>
      </>}
      </div>
      <div hidden={tool !== "promptwall" && (tool !== "review" || analysis !== null)}>
        <PromptWall embedded={tool === "review"} />
      </div>
      <div hidden={tool !== "cloakshot" && (tool !== "review" || analysis !== null)}>
        <CloakShot embedded={tool === "review"} />
      </div>
    </main>
  </>;
}

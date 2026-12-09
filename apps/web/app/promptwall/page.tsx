"use client";

import { useState } from "react";
import { Clipboard, GitPullRequest, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { reviewPrompt } from "../../lib/security-review.ts";

type Scan = { title: string; revision?: string; coverage: string[]; scanned: number; unit: "files" | "patches"; count: number;
  findings: { file: string; line: number; title: string; advice: string }[] };

export default function PromptWall() {
  const [prompt, setPrompt] = useState("");
  const [result, setResult] = useState<ReturnType<typeof reviewPrompt>>();
  const [url, setUrl] = useState("");
  const [scan, setScan] = useState<Scan>();
  const [status, setStatus] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  return <main className="tool-page">
    <nav className="tool-nav"><Link href="/">MergeGuard</Link><Link href="/cloakshot">CloakShot</Link></nav>
    <header className="tool-heading"><ShieldCheck size={28} /><h1>PromptWall</h1>
      <p>Review prompt safeguards and check public GitHub code for common security risks.</p></header>
    <div className="tool-columns">
      <section className="tool-panel">
        <h2>Prompt safeguards</h2>
        <label htmlFor="policy-prompt">System prompt</label>
        <textarea id="policy-prompt" rows={10} maxLength={30_000} value={prompt} onChange={e => {
          setPrompt(e.target.value); setResult(undefined); setCopied(false);
        }} />
        <button className="button primary" disabled={!prompt.trim()} onClick={() => setResult(reviewPrompt(prompt))}>Review safeguards</button>
        {result && <>
          <p role="status"><strong>{result.count} of 15</strong> safeguards mentioned. This checks policy wording. Validate enforcement in your application.</p>
          <ul className="tool-findings">{result.checks.map(check => <li key={check.label}>
            <strong>{check.label}</strong><span>{check.present ? "Mentioned" : "Needs review"}</span>
            {!check.present && <p>{check.recommendation}</p>}
          </li>)}</ul>
          <label htmlFor="hardened-prompt">Hardened prompt draft</label>
          <p className="muted">Safeguards mentioned before and after · {result.count}/15 → {reviewPrompt(result.hardened).count}/15</p>
          <textarea id="hardened-prompt" rows={8} value={result.hardened} readOnly />
          <button className="button secondary" onClick={async () => {
            try { await navigator.clipboard.writeText(result.hardened); setCopied(true); } catch { setCopied(false); }
          }}><Clipboard size={15} />{copied ? "Copied" : "Copy draft"}</button>
        </>}
      </section>
      <section className="tool-panel">
        <h2><GitPullRequest size={18} /> GitHub security review</h2>
        <form className="tool-form" onSubmit={async event => {
          event.preventDefault(); setStatus(""); setScan(undefined); setBusy(true);
          try {
            const response = await fetch("/api/security-review", { method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ url }) });
            const body = await response.json();
            if (!response.ok) throw new Error(body.error);
            setScan(body);
          } catch (error) { setStatus(error instanceof Error ? error.message : "Review failed."); }
          finally { setBusy(false); }
        }}>
          <label htmlFor="security-pr">Public GitHub repository or pull request URL</label>
          <input id="security-pr" required type="url" maxLength={500} value={url} onChange={e => { setUrl(e.target.value); setScan(undefined); }} disabled={busy} />
          <button className="button primary" disabled={busy}>{busy ? "Checking source…" : "Review code"}</button>
        </form>
        {status && <p role="alert">{status}</p>}
        {scan && <>
          <h3>{scan.title}</h3>
          {scan.revision && <code>{scan.revision.slice(0, 12)}</code>}
          <p>{scan.scanned} {scan.unit} reviewed · {scan.count} candidates</p>
          {scan.coverage.map(gap => <small key={gap}>{gap}</small>)}
          {!scan.count && <p>No candidates matched the enabled checks.</p>}
          <ul className="tool-findings">{scan.findings.map((finding, index) => <li key={index}>
            <strong>{finding.title}</strong><code>{finding.file}:{finding.line}</code><p>{finding.advice}</p>
          </li>)}</ul>
          {scan.count > scan.findings.length && <p>Showing the first {scan.findings.length} matches.</p>}
        </>}
      </section>
    </div>
  </main>;
}

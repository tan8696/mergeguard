"use client";

import { useRef, useState } from "react";
import { Clipboard, Image, LockKeyhole } from "lucide-react";
import Link from "next/link";
import { redact, restore, sensitiveSpans } from "../../lib/private-text.ts";

export default function CloakShot() {
  const [raw, setRaw] = useState("");
  const [result, setResult] = useState<ReturnType<typeof redact>>();
  const [reply, setReply] = useState("");
  const [restored, setRestored] = useState<string>();
  const [textStatus, setTextStatus] = useState("");
  const [imageStatus, setImageStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const inProgress = useRef(false);

  async function mask(file?: File) {
    if (!file || inProgress.current) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 12_000_000) {
      setImageStatus("Use a PNG, JPEG, or WebP up to 12 MB."); return;
    }
    inProgress.current = true;
    setBusy(true);
    setPreview(false);
    setImageStatus("Loading OCR in your browser…");
    try {
      const image = await createImageBitmap(file);
      try {
        if (image.width * image.height > 16_000_000) throw new Error("Use an image under 16 megapixels.");
        const surface = canvas.current;
        const context = surface?.getContext("2d");
        if (!surface || !context) return;
        surface.width = image.width;
        surface.height = image.height;
        context.drawImage(image, 0, 0);
      } finally { image.close(); }
      const { createWorker } = await import("tesseract.js");
      const assets = location.origin + "/api/ocr";
      const worker = await createWorker("eng", undefined, {
        workerPath: assets + "/worker.min.js", corePath: assets, langPath: assets, workerBlobURL: false,
      });
      let regions = 0;
      try {
        const { data } = await worker.recognize(file, {}, { blocks: true });
        const context = canvas.current?.getContext("2d");
        if (!context) return;
        context.fillStyle = "#111827";
        for (const block of data.blocks ?? []) for (const paragraph of block.paragraphs) for (const line of paragraph.lines) {
          const words = line.words;
          const spans = sensitiveSpans(words.map(word => word.text).join(" "));
          let offset = 0;
          for (const word of words) {
            const length = word.text.length;
            if (spans.some(span => span.start < offset + length && span.end > offset)) {
              const { x0, y0, x1, y1 } = word.bbox;
              context.fillRect(x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6);
              regions++;
            }
            offset += length + 1;
          }
        }
      } finally { await worker.terminate(); }
      setImageStatus(regions + " word regions covered. Inspect the full image and drag over any missed text.");
      setPreview(true);
    } catch (error) {
      setImageStatus(error instanceof Error ? "Could not process the image. " + error.message : "Could not process the image.");
    } finally { inProgress.current = false; setBusy(false); }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setTextStatus("Copied sanitized text."); }
    catch { setTextStatus("Clipboard unavailable. Select and copy the sanitized text."); }
  }

  return <main className="tool-page">
    <nav className="tool-nav"><Link href="/">MergeGuard</Link><Link href="/promptwall">PromptWall</Link></nav>
    <header className="tool-heading"><LockKeyhole size={28} /><h1>CloakShot</h1>
      <p>Redact text and screenshots in your browser before sharing them with an AI tool.</p></header>
    <div className="tool-columns">
      <section className="tool-panel">
        <h2>Text and logs</h2>
        <label htmlFor="original-text">Private input</label>
        <textarea id="original-text" rows={8} maxLength={100_000} value={raw} onChange={e => {
          setRaw(e.target.value); setResult(undefined); setReply(""); setRestored(undefined); setTextStatus("");
        }} />
        <button className="button primary" disabled={!raw.trim()} onClick={() => setResult(redact(raw))}>Redact text</button>
        {result && <>
          <label htmlFor="clean-text">Sanitized text · {result.values.size} unique values masked</label>
          <textarea id="clean-text" readOnly rows={6} value={result.text} />
          <button className="button secondary" onClick={() => copy(result.text)}><Clipboard size={15} />Copy sanitized text</button>
          <label htmlFor="ai-reply">Paste the AI reply here</label>
          <textarea id="ai-reply" rows={5} maxLength={100_000} value={reply} onChange={e => { setReply(e.target.value); setRestored(undefined); }} />
          <button className="button secondary" disabled={!reply} onClick={() => setRestored(restore(reply, result.values))}>Restore known placeholders</button>
          {restored !== undefined && <><label htmlFor="restored-text">Restored reply · contains private values</label>
            <textarea id="restored-text" readOnly rows={5} value={restored} /></>}
        </>}
        <p className="muted" role="status">{textStatus}</p>
      </section>
      <section className="tool-panel">
        <h2><Image size={18} /> Screenshot</h2>
        <label className="tool-drop" htmlFor="screenshot" onDragOver={e => e.preventDefault()} onDrop={e => {
          e.preventDefault(); void mask(e.dataTransfer.files[0]);
        }}>Choose or drop a PNG, JPEG, or WebP</label>
        <input id="screenshot" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={e => {
          const file = e.target.files?.[0]; e.target.value = ""; void mask(file);
        }} />
        <p role="status">{imageStatus}</p>
        <canvas ref={canvas} hidden={!preview} aria-label="Masked screenshot preview"
          onPointerDown={e => {
            const rect = e.currentTarget.getBoundingClientRect();
            start.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerCancel={() => { start.current = null; }}
          onPointerUp={e => {
            const begin = start.current; start.current = null;
            if (!begin) return;
            const surface = e.currentTarget;
            const rect = surface.getBoundingClientRect();
            const context = surface.getContext("2d");
            if (!context) return;
            const x = e.clientX - rect.left, y = e.clientY - rect.top;
            context.fillStyle = "#111827";
            context.fillRect(begin.x * surface.width / rect.width, begin.y * surface.height / rect.height,
              (x - begin.x) * surface.width / rect.width, (y - begin.y) * surface.height / rect.height);
          }} />
        {preview && <button className="button secondary" onClick={() => {
          canvas.current?.toBlob(blob => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a"); link.href = url; link.download = "cloakshot-redacted.png"; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          });
        }}>Download redacted PNG</button>}
        <small>OCR downloads recognition assets on first use. The image is processed locally. Review the preview before sharing.</small>
      </section>
    </div>
  </main>;
}

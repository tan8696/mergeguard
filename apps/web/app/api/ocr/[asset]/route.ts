import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export const runtime = "nodejs";

const assets = {
  "worker.min.js": "tesseract.js/dist/worker.min.js",
  "tesseract-core-lstm.wasm.js": "tesseract.js-core/tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js": "tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js": "tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
  "eng.traineddata.gz": "@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
} as const;

export async function GET(_: Request, { params }: { params: Promise<{ asset: string }> }) {
  const { asset } = await params;
  if (!Object.hasOwn(assets, asset)) return new Response(null, { status: 404 });
  const file = assets[asset as keyof typeof assets];
  const content = await readFile(resolve(process.cwd(), "node_modules", file)).catch(() =>
    readFile(resolve(process.cwd(), "../../node_modules", file)));
  return new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": asset.endsWith(".js") ? "text/javascript; charset=utf-8" : "application/octet-stream",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

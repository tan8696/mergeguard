import { resolve } from "node:path";
import type { NextConfig } from "next";

const repoRoot = resolve(import.meta.dirname, "../..");

const nextConfig: NextConfig = {
  outputFileTracingRoot: repoRoot,
  outputFileTracingIncludes: {
    "/api/ocr/[asset]": [
      "../../node_modules/tesseract.js/dist/worker.min.js",
      "../../node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
      "../../node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js",
      "../../node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js",
      "../../node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    ],
  },
};

export default nextConfig;

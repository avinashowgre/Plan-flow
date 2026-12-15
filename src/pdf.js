// Reads text out of a PDF on the device (nothing is uploaded anywhere).
// pdfjs-dist 4.10 "legacy" build: patched for CVE-2024-4367 (fixed in 4.2.67) and transpiled for older Android WebViews.
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerSrc from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { itemsToLines } from './parser.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export async function pdfToLines(file, onProgress) {
  const data = new Uint8Array(await file.arrayBuffer());
  // Security: never compile code from PDF content (CVE-2024-4367 hardening), and ignore embedded scripts/forms.
  const doc = await pdfjsLib.getDocument({ data, isEvalSupported: false, enableXfa: false, disableFontFace: false }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    lines.push(...itemsToLines(tc.items));
    onProgress?.(p, doc.numPages);
  }
  return { lines, pages: doc.numPages };
}

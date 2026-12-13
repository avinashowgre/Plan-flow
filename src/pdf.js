// Reads text out of a PDF on the device (nothing is uploaded anywhere).
// pdfjs-dist 3.x is used on purpose: it runs in older Android WebViews that 4.x+ does not support.
import * as pdfjsLib from 'pdfjs-dist';
import workerSrc from 'pdfjs-dist/build/pdf.worker.min.js?url';
import { itemsToLines } from './parser.js';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;

export async function pdfToLines(file, onProgress) {
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjsLib.getDocument({ data }).promise;
  const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    lines.push(...itemsToLines(tc.items));
    onProgress?.(p, doc.numPages);
  }
  return { lines, pages: doc.numPages };
}

import { defineConfig } from 'vite';

// Content-Security-Policy for the built app: only the app's own files may run; no eval, no remote code,
// no network requests. Added at build time only, so the Vite dev server (which needs websockets) keeps working.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const csp = {
  name: 'inject-csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<head>', `<head>\n  <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
};

export default defineConfig({
  plugins: [csp],
  build: { outDir: 'dist', target: 'es2020' },
  server: { host: true },
});

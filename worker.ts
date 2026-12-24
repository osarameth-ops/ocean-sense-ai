import { httpServerHandler } from 'cloudflare:node';
import { createApiApp } from './server/app.ts';

// Cloudflare Workers entry point.
// All /api/* requests are routed here via wrangler.jsonc (run_worker_first: ["/api/*"]).
// Frontend static files in ./dist are served directly by Cloudflare Workers Static Assets.
// Secrets (e.g. GEMINI_API_KEY) are injected by Cloudflare via `wrangler secret put`
// and exposed on process.env under the nodejs_compat compatibility flag.
const WORKER_PORT = 8080;
const app = createApiApp(() => (typeof process !== 'undefined' ? process.env : {}));

app.listen(WORKER_PORT);

export default httpServerHandler({ port: WORKER_PORT });

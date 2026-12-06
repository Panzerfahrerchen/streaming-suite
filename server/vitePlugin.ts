import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

export function apiPlugin(): Plugin {
  const indexPath = fileURLToPath(new URL('../src/index.html', import.meta.url));

  return {
    name: 'api',
    async configureServer(server) {
      const { route, startChat, startTwitch, startAlertEmbed } = await import('./api.ts');
      // Vitest also boots a Vite server; tests must never open a real Twitch connection or touch the real state.
      if (!process.env.VITEST) { startChat(); startTwitch(); startAlertEmbed(); }

      // Runs before Vite's internal middleware so the shared API + SSE are
      // served in-process. Unhandled requests fall through to Vite via next().
      server.middlewares.use((req, res, next) => {
        const url = (req.url as string).split('?')[0] as string; // a server request always has a url
        if (url === '/events' || url.indexOf('/api/') === 0 || url.indexOf('/auth/') === 0) {
          if (route(req, res)) return;
        }
        next();
      });

       // Terminal SPA fallback: runs after Vite's internal middleware (added
       // from the post-hook). Serves the single entry HTML for client-side
       // routes (e.g. /control/) that are not API, SSE, or static asset requests.
      return () => {
        server.middlewares.use(async (req, res) => {
          const url = (req.url as string).split('?')[0] as string;
          if (
            req.method === 'GET' &&
            url.indexOf('/api/') !== 0 &&
            url.indexOf('/auth/') !== 0 &&
            url !== '/events' &&
            url.indexOf('/assets/') !== 0
           ) {
            // transformIndexHtml injects the HMR client and the React refresh preamble.
            const html = await server.transformIndexHtml(req.url as string, readFileSync(indexPath, 'utf8'));
            res.writeHead(200, { 'Content-Type': 'text/html' });
            res.end(html);
           }
         });
       };
    }
  };
}

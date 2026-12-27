import type { IncomingMessage, ServerResponse } from 'node:http';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function localVercelApiPlugin(): Plugin {
  return {
    name: 'local-vercel-api-middleware',
    configureServer(server) {
      server.middlewares.use('/api/gemini', async (req: IncomingMessage, res: ServerResponse) => {
        try {
          const mod = await server.ssrLoadModule('/api/gemini.ts');
          const method = (req.method ?? 'GET').toUpperCase();
          const handler = mod[method];
          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Method Not Allowed' }));
            return;
          }

          let rawBody = '';
          if (method !== 'GET' && method !== 'HEAD') {
            rawBody = await new Promise<string>((resolve, reject) => {
              let data = '';
              req.on('data', (chunk) => {
                data += chunk;
              });
              req.on('end', () => resolve(data));
              req.on('error', reject);
            });
          }

          const webRequest = new Request(`http://localhost/api/gemini`, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: method !== 'GET' && method !== 'HEAD' ? rawBody : undefined,
          });

          const webResponse: Response = await handler(webRequest);
          res.statusCode = webResponse.status;
          webResponse.headers.forEach((value, key) => res.setHeader(key, value));
          const text = await webResponse.text();
          res.end(text);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
      });
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [react(), tailwindcss(), localVercelApiPlugin()],
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});

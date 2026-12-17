import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig, loadEnv} from 'vite';

export default defineConfig(({mode}) => {
  // Server-only secrets for api/transcribe.ts during `npm run dev` (Vercel injects them in production).
  const fileEnv = loadEnv(mode, process.cwd(), '');
  for (const name of ['ASSEMBLYAI_API_KEY', 'GROQ_API_KEY']) {
    // Guard: assigning undefined to process.env stores the string "undefined".
    if (fileEnv[name] && !process.env[name]) process.env[name] = fileEnv[name];
  }
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Serves the api/*.ts functions locally the way Vercel serves them in production.
      {
        name: 'dev-api',
        apply: 'serve',
        configureServer(server) {
          server.middlewares.use('/api', async (req, res, next) => {
            const url = `http://localhost${(req as {originalUrl?: string}).originalUrl ?? req.url}`;
            const name = new URL(url).pathname.replace(/^\/api\//, '');
            if (!['transcribe', 'romanize'].includes(name)) return next();
            try {
              const mod = await server.ssrLoadModule(`/api/${name}.ts`);
              const handler = req.method === 'POST' ? mod.POST : req.method === 'GET' ? mod.GET : null;
              if (!handler) {
                res.statusCode = 405;
                res.end();
                return;
              }
              const chunks: Buffer[] = [];
              for await (const c of req) chunks.push(c as Buffer);
              const response: Response = await handler(
                new Request(url, {
                  method: req.method,
                  headers: req.headers['content-type'] ? {'content-type': req.headers['content-type']} : undefined,
                  body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
                })
              );
              res.statusCode = response.status;
              response.headers.forEach((v, k) => res.setHeader(k, v));
              res.end(Buffer.from(await response.arrayBuffer()));
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('content-type', 'application/json');
              res.end(JSON.stringify({error: String(err)}));
            }
          });
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});

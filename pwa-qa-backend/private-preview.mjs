import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';

const edgePath = '/functions/v1/fanpage-command-review-v1';
const edgeOrigin = 'https://tpbank-ai-fanpage-manager.netlify.app';
const types = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };

export function privatePreview({ root, origin, commit, publishableKey, fetchUpstream = fetch }) {
  const privateCodespace = /^https:\/\/[a-z0-9-]+-3210\.app\.github\.dev$/.test(origin);
  const serviceWorker = readFileSync(join(root, 'sw.js'), 'utf8');
  const entries = serviceWorker.match(/const SHELL = \[([\s\S]+?)\];/)?.[1];
  if (!entries) throw Error('The frozen PWA shell list is missing.');
  const assets = new Set([...Array.from(entries.matchAll(/"\.\/([a-zA-Z0-9._/-]+)"/g), match => `/${match[1]}`), '/sw.js']);
  const index = readFileSync(join(root, 'index.html'), 'utf8').replaceAll(' https://dxoxpgudpuespexthacv.supabase.co', '');
  const config = `export const COMMAND_QA = ${JSON.stringify({ origin, commit, publishableKey, supabaseUrl: origin })};\n`;
  return createServer(async (req, res) => {
    const send = (status, body, type = 'text/plain') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer' });
      res.end(body);
    };
    try {
      const url = new URL(req.url, origin);
      const matchesOrigin = req.headers.origin === origin;
      // GitHub's forwarding layer can rewrite Origin. Browser-generated Fetch
      // Metadata still attests that the request originated on this exact site.
      const sameOriginFetch = privateCodespace && req.headers['sec-fetch-site'] === 'same-origin'
        && req.headers['sec-fetch-dest'] === 'empty' && ['cors', 'same-origin'].includes(req.headers['sec-fetch-mode']);
      if (req.method === 'POST') res.once('finish', () => {
        const route = url.pathname === edgePath ? 'review' : url.pathname === '/auth/v1/token' ? 'auth' : 'other';
        console.info(`QA proxy ${route} HTTP ${res.statusCode} originMatched=${matchesOrigin} sameOriginFetch=${sameOriginFetch} keyMatched=${req.headers.apikey === publishableKey}`);
      });
      if (req.method === 'GET') {
        if (url.pathname === '/build-info.json') return send(200, JSON.stringify({ commit, environment: 'https-qa', backendConfigured: true }), 'application/json');
        if (url.pathname === '/command-qa-config.js') return send(200, config, 'text/javascript');
        if (url.pathname === '/' || url.pathname === '/index.html') return send(200, index, 'text/html');
        if (!assets.has(url.pathname)) return send(404, 'Not found');
        return send(200, readFileSync(join(root, url.pathname)), types[extname(url.pathname)]);
      }

      if (req.method !== 'POST' || (!matchesOrigin && !sameOriginFetch) || req.headers.apikey !== publishableKey) return send(403, 'Forbidden');
      const token = /^Bearer [A-Za-z0-9._-]+$/.test(req.headers.authorization ?? '') ? req.headers.authorization : null;
      const grant = url.searchParams.get('grant_type');
      const authToken = url.pathname === '/auth/v1/token' && ['password', 'refresh_token'].includes(grant);
      const logout = url.pathname === '/auth/v1/logout' && !url.search;
      const edge = url.pathname === edgePath && !url.search;
      if (!authToken && !logout && !edge) return send(404, 'Not found');
      if (!authToken && !token) return send(401, 'Sign in');
      const body = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 8192) return send(413, 'Body too large');
        body.push(chunk);
      }
      const target = edge ? 'http://127.0.0.1:8899/' : `http://127.0.0.1:54321${url.pathname}${authToken ? `?grant_type=${grant}` : ''}`;
      const result = await fetchUpstream(target, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { apikey: publishableKey, ...(token ? { authorization: token } : {}), origin: edgeOrigin, 'content-type': 'application/json' },
        body: Buffer.concat(body) });
      return send(result.status, Buffer.from(await result.arrayBuffer()), 'application/json');
    } catch {
      return send(503, 'QA service unavailable');
    }
  });
}

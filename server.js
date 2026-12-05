'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { nodeHandler } = require('./aletheia-api.js');

const ROOT = __dirname;
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

// Load optional .env without external dependencies
try {
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let v = m[2];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!process.env[m[1]]) process.env[m[1]] = v;
    }
  }
} catch (_) {}

function loadPluginsAndConfig() {
  const plugins = [];
  let config = null;
  try {
    const cfgPath = path.join(ROOT, 'open-aletheia.config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (parsed && parsed.kernel) config = parsed.kernel;
      if (parsed && Array.isArray(parsed.plugins)) plugins.push(...parsed.plugins);
    }
  } catch (_) {}
  try {
    const pdir = path.join(ROOT, 'plugins');
    if (fs.existsSync(pdir)) {
      for (const f of fs.readdirSync(pdir).sort()) {
        if (!f.endsWith('.json')) continue;
        try {
          const item = JSON.parse(fs.readFileSync(path.join(pdir, f), 'utf8'));
          if (item && item.id) plugins.push(item);
        } catch (_) {}
      }
    }
  } catch (_) {}
  return { plugins, config };
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/api/plugins') {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.end(JSON.stringify(loadPluginsAndConfig()));
  }
  if (urlPath.startsWith('/api/')) {
    const route = urlPath.replace(/^\/api\/?/, '').replace(/\/+$/, '');
    return nodeHandler(route, req, res);
  }
  let rel = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath).replace(/^\/+/, '');
  const full = path.resolve(ROOT, rel);
  if (!full.startsWith(ROOT + path.sep) && full !== ROOT) {
    res.statusCode = 403;
    return res.end('Forbidden');
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {
      res.statusCode = 404;
      return res.end('Not Found');
    }
    const ext = path.extname(full).toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    fs.createReadStream(full).pipe(res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`\n  Open Aletheia is running at http://${HOST}:${PORT}\n  Open in your browser and enter your API key in the setup modal.\n`);
});

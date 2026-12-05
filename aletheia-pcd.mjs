// Aletheia 云电脑里的浏览器守护进程（2026-11-30）。
// 只有一个浏览器标签页，供 Aletheia 自己上网查看；他在「电脑」页实时看到画面（照 Claude Duet）。
// 只监听沙箱的 3000 端口，所有请求都要带 x-pc-token；机器里没有任何密钥，跑完由平台按时关机。
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const TOKEN = process.env.PC_TOKEN || '';
const PORT = Number(process.env.PC_PORT || 3000);
let browser = null, page = null, busy = '', shot = null, shotAt = 0, last = Date.now();

async function ensure() {
  if (page && !page.isClosed()) return page;
  if (!browser) browser = await chromium.launch({ ...(process.env.PC_CHROME ? { executablePath: process.env.PC_CHROME } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage', '--lang=zh-CN'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' });
  page = await ctx.newPage();
  // 只开网页：不下载文件、不弹窗口
  page.on('popup', (p) => p.close().catch(() => {}));
  page.on('download', (d) => d.cancel().catch(() => {}));
  page.on('dialog', (d) => d.dismiss().catch(() => {}));
  return page;
}
const okUrl = (u) => { try { const x = new URL(u); return (x.protocol === 'http:' || x.protocol === 'https:') && !/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|\[)/.test(x.hostname); } catch { return false; } };

// 读页面：正文（截断）+ 可点的元素编号（只取视口附近的，最多 40 个）
async function read() {
  const p = await ensure();
  const data = await p.evaluate(() => {
    document.querySelectorAll('[data-pc]').forEach((e) => e.removeAttribute('data-pc'));
    const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && r.bottom > -200 && r.top < innerHeight + 600; };
    const items = []; let n = 0;
    for (const e of document.querySelectorAll('a[href], button, input:not([type=hidden]), textarea, select, [role=button], [role=link], [role=tab], [contenteditable=true]')) {
      if (n >= 40) break; if (!vis(e)) continue;
      const label = (e.getAttribute('aria-label') || e.innerText || e.value || e.placeholder || e.title || e.name || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!label && !/INPUT|TEXTAREA/.test(e.tagName)) continue;
      n++; e.setAttribute('data-pc', String(n));
      items.push({ n, tag: e.tagName.toLowerCase(), type: e.type || '', label });
    }
    const text = (document.body ? document.body.innerText : '').replace(/\n{3,}/g, '\n\n').slice(0, 6000);
    return { url: location.href, title: document.title, text, items, scrollY: Math.round(scrollY), height: document.documentElement.scrollHeight };
  }).catch(() => ({ url: p.url(), title: '', text: '', items: [] }));
  return data;
}

async function act(b) {
  const p = await ensure(); const a = String(b.action || 'read');
  if (a === 'open') {
    let u = String(b.url || '').trim();
    if (!/^https?:\/\//i.test(u)) u = /\s/.test(u) || !/\./.test(u) ? 'https://www.bing.com/search?q=' + encodeURIComponent(u) : 'https://' + u;
    if (!okUrl(u)) throw Object.assign(new Error('bad_url'), { code: 400 });
    await p.goto(u, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => { if (!/timeout/i.test(String(e))) throw e; });
    await p.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
  } else if (a === 'click') {
    const el = p.locator('[data-pc="' + Number(b.n) + '"]').first();
    await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => {});
    await el.click({ timeout: 8000 });
    await p.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(800);
  } else if (a === 'type') {
    const el = p.locator('[data-pc="' + Number(b.n) + '"]').first();
    await el.fill(String(b.text || '').slice(0, 500), { timeout: 8000 });
    if (b.enter) { await el.press('Enter'); await p.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(800); }
  } else if (a === 'scroll') {
    await p.mouse.wheel(0, Math.max(-2400, Math.min(2400, Number(b.dy) || 700))); await p.waitForTimeout(400);
  } else if (a === 'back') {
    await p.goBack({ timeout: 10000 }).catch(() => {});
  } else if (a !== 'read') throw Object.assign(new Error('bad_action'), { code: 400 });
  shotAt = 0;
  return read();
}

async function frame() {
  if (!page || page.isClosed()) return null;
  if (shot && Date.now() - shotAt < 700) return shot;
  shot = await page.screenshot({ type: 'jpeg', quality: 55 }).catch(() => shot); shotAt = Date.now();
  return shot;
}

const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
http.createServer(async (req, res) => {
  if (!TOKEN || req.headers['x-pc-token'] !== TOKEN) return send(res, 401, { error: 'auth' });
  const path = (req.url || '').split('?')[0];
  try {
    if (path === '/state') { const p = page && !page.isClosed() ? page : null; return send(res, 200, { ready: true, url: p ? p.url() : '', title: p ? await p.title().catch(() => '') : '', busy, idleMs: Date.now() - last }); }
    if (path === '/frame') { const f = await frame(); if (!f) { res.writeHead(204); return res.end(); } res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }); return res.end(f); }
    if (path === '/act' && req.method === 'POST') {
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20000) break; }
      const b = JSON.parse(raw || '{}');
      if (busy) return send(res, 409, { error: 'busy' });
      busy = String(b.note || b.action || '').slice(0, 60); last = Date.now();
      try { return send(res, 200, await act(b)); } finally { busy = ''; last = Date.now(); }
    }
    send(res, 404, { error: 'not_found' });
  } catch (e) { send(res, e.code || 500, { error: String(e.message || e).slice(0, 160) }); }
}).listen(PORT, '0.0.0.0', () => console.log('pcd ready on ' + PORT));

const workerDiagnostics=[];
function recordWorkerFault(){
  if(workerDiagnostics.length>=200)workerDiagnostics.shift();
  workerDiagnostics.push({area:'worker',code:'exception',ms:0});
}
self.addEventListener('message',event=>{
  if(event.data?.type==='read-worker-diagnostics'&&event.ports[0])event.ports[0].postMessage(workerDiagnostics.slice());
});
/* Aletheia · 离线外壳
   只缓存页面本身，让断网时也能打开。规则很少：
   · /api/ 下的请求和所有跨域请求一概不碰，直接走网络（聊天、搜索、模型列表永远是实时的）
   · 打开页面：先走网络，拿到新版就顺手更新缓存；断网才用缓存
   · 页面发来 {type:'cache-page'} 时，把当前页收进缓存
   · /fonts/ 下的字体：先查缓存，没有再下载并收进 'fonts' 缓存（文件名带版本号，内容不会变），断网也是同一套字 */
const CACHE = 'aletheia-shell-v20-safety';
const FONTS = 'fonts';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE && k !== 'ecosystem-notification-ids-v1' && k !== 'nuntius' && k !== 'voice' && k !== FONTS).map(k => caches.delete(k)));
    await clearPrivateCaches();
    await self.clients.claim();
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type !== 'cache-page' || !d.url) return;
  try { if (new URL(d.url).origin !== self.location.origin) return; } catch (_) { return; }
  e.waitUntil(caches.open(CACHE).then(c => c.add(new Request(d.url, { cache: 'reload' }))).catch(() => {}));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ecosystem-api/'))) return;
  if (url.pathname.startsWith('/fonts/') && /\.woff2$/.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(FONTS);
      const hit = await c.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone()).catch(() => {});
      return res;
    })());
    return;
  }
  if (req.mode !== 'navigate') return;
  e.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res.ok) { const c = await caches.open(CACHE); c.put(url.origin + url.pathname, res.clone()); }
      return res;
    } catch (_) {
      const c = await caches.open(CACHE);
      return (await c.match(url.origin + url.pathname)) || (await c.match(url.origin + '/')) || Response.error();
    }
  })());
});

/* ───── 后台消息：杀了后台也收得到（服务器到点推过来；她在服务器上自己想到你时发的也走这里） ───── */
/* 收到一条：记进收件箱（页面下次打开时按原样写进聊天，最多留 200 条），告诉开着的页面，再弹通知 */
async function arrive(d) {
  /* 同一条可能从两条路各到一次（推送 + 收件箱）：见过的 id 不再弹 */
  if (d.id && await seen(d.id)) return;
  try {
    const c = await caches.open('nuntius');
    /* 记一笔"收到过"：设置里能看到上次收到是什么时候 */
    await c.put('/__nuntius/log', new Response(JSON.stringify({ last: Date.now(), id: d.id || '' })));
    if (d.id) {
      const r = await c.match('/__nuntius/inbox');
      let box = []; try { box = r ? await r.json() : []; } catch (_) { box = []; }
      if (!Array.isArray(box)) box = [];
      if (!box.some(x => x && x.id === d.id)) box.push({ id: d.id, body: d.body || '', lines: d.lines || null, ts: d.ts || Date.now(), title: d.title || '' });
      await c.put('/__nuntius/inbox', new Response(JSON.stringify(box.slice(-200))));
    }
  } catch (_) {recordWorkerFault();}
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  wins.forEach(w => { try { w.postMessage({ type: 'push', data: d }); } catch (_) {recordWorkerFault();} });
  /* 页面正开在眼前：消息已经在聊天里了，不再弹通知（「试一下」那条例外） */
  if (d.tag !== 'test' && wins.some(w => w.visibilityState === 'visible' && w.focused)) return;
  /* 她连着发了几条你还没看：像微信那样，标题写一共几条没看，正文只放最新这一条。
     以前把前面几句也叠进新通知里；iOS 又不按 tag 替换旧通知（WebKit bug 258922，至今没修），
     锁屏上每条通知开头都是同样那几句，看着像她一直在重复。现在旧的手动关掉（iOS 上关不掉也不要紧：每条只有自己那几句）。
     参考 stacker.news 的 SW：iOS 上不靠 tag，自己 getNotifications → close 再弹。 */
  const lines = Array.isArray(d.lines) && d.lines.length ? d.lines.map(x => String(x)) : String(d.body || '').split('\n').filter(Boolean);
  const body = lines.join('\n') || d.body || '';
  let count = Math.max(1, lines.length), old = [];
  const tag = d.tag || 'aletheia';
  if (tag === 'aletheia') {
    try {
      old = await self.registration.getNotifications({ tag });
      /* 旧通知各自记着到它为止一共几条：取最大的那个往上加（iOS 上旧的可能还在，不能逐个加起来） */
      const prev = old.reduce((m, n) => Math.max(m, Number(n.data && n.data.count) || 0), 0);
      count += prev;
    } catch (_) { old = []; }
  }
  /* 只在 Safari（iOS / Mac）上手动关：Chrome 里同 tag 的通知共用一个 id，弹完再关旧的会把新的也关掉；Chrome 自己会按 tag 替换 */
  if (WEBKIT) for (const n of old) { try { n.close(); } catch (_) {recordWorkerFault();} }
  await self.registration.showNotification((d.title || 'Aletheia') + (count > 1 ? '（' + count + ' 条）' : ''), noteOpts(d, {
    body, tag, renotify: true, timestamp: d.ts || Date.now(),
    data: { url: './', id: d.id || '', q: d.q || '', count },
  }));
}
const WEBKIT = (() => { const ua = (self.navigator && self.navigator.userAgent) || ''; return /AppleWebKit/.test(ua) && !/Chrome|Chromium|CriOS|Android|Edg/.test(ua); })();
async function seen(id) {
  try {
    const c = await caches.open('nuntius');
    const r = await c.match('/__nuntius/seen');
    let ids = []; try { ids = r ? await r.json() : []; } catch (_) { ids = []; }
    if (!Array.isArray(ids)) ids = [];
    if (ids.includes(id)) return true;
    await c.put('/__nuntius/seen', new Response(JSON.stringify(ids.concat([id]).slice(-300))));
  } catch (_) {recordWorkerFault();}
  return false;
}
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(arrive(d));
});

/* ───── 收不到系统推送的手机：隔一阵自己醒来，去服务器收件箱取她发的消息 ─────
   "定期后台同步"只有装到桌面的 Chrome / Edge 有，多久醒一次由系统按你用得多不多决定（通常几小时），不是实时的。 */
/* 只对自己这个站点的 /api 发请求；带上页面存下的会话令牌 */
const API = p => new URL('/api/' + p, self.location.origin).href;
async function authHeaders() {
  const h = { 'Content-Type': 'application/json' };
  try { const c = await caches.open('nuntius'); const r = await c.match('/__nuntius/session'); if (r) { const j = await r.json(); if (j && j.token) h.Authorization = 'Bearer ' + j.token; } } catch (_) {recordWorkerFault();}
  return h;
}
async function pullInbox() {
  try {
    const c = await caches.open('nuntius');
    const r = await c.match('/__nuntius/pull'); if (!r) return 0;
    const { id } = await r.json(); if (!id) return 0;
    const res = await fetch(API('push/inbox'), { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ pull: { id } }) });
    if (!res.ok) return 0;
    const j = await res.json();
    const items = Array.isArray(j.items) ? j.items : [];
    for (const d of items) { try { await arrive(d); } catch (_) {recordWorkerFault();} }
    return items.length;
  } catch (_) { return 0; }
}
/* 4.0 · 杀后台留存：系统在后台叫醒时，顺便看一眼交给 Aletheia bot 的任务板（凭页面留下的账号）。
   比上次记下的状态多出「已完成」或「等你确认」的，各发一条通知；回到应用时对话里还会有一张「离开期间」的汇总。 */
async function pullBoard() {
  try {
    const c = await caches.open('nuntius');
    const ra = await c.match('/__agent/acct'); if (!ra) return 0;
    const { id } = await ra.json(); if (!id) return 0;
    const rb = await c.match('/__agent/board'); let seen = {}; try { seen = rb ? await rb.json() : {}; } catch (_) {recordWorkerFault();}
    const res = await fetch('/ecosystem-api/ecosystem/command', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-aletheia-account': id }, body: JSON.stringify({ action: 'task_list' }) });
    if (!res.ok) return 0;
    const j = await res.json(); const r = j && j.result; const list = (r && (r.value || r.tasks)) || [];
    let n = 0; const now = {};
    for (const x of list.slice(0, 30)) {
      const st = String(x.state || x.status || ''); now[x.id] = st;
      if (seen[x.id] === undefined || seen[x.id] === st) continue;
      const title = String(x.title || x.goal || '一件任务').slice(0, 40);
      const done = st === 'completed' || st === 'done', wait = /blocked|waiting|needs_input|input/.test(st);
      if (!done && !wait) continue;
      await self.registration.showNotification('Aletheia', noteOpts({ id: 'ag-' + x.id }, { body: done ? '「' + title + '」已经完成，等你验收。' : '「' + title + '」需要你确认后才能继续。', tag: 'ag-task-' + x.id, data: { url: './?sheet=tasks' } }));
      n++;
    }
    await c.put('/__agent/board', new Response(JSON.stringify(now)));
    return n;
  } catch (_) { return 0; }
}
self.addEventListener('periodicsync', e => { if (e.tag === 'aletheia-inbox') e.waitUntil(Promise.all([pullInbox(), pullBoard()])); });

/* 安卓上的通知样子：
   · badge 是状态栏里的小图标，安卓只看它的透明度（彩色图标会变成一块白方块），所以单独给一张白色剪影 badge-96.png；
   · 两个按钮（安卓最多两个）："回复"直接打开聊天、光标落在输入框；"先别发了"让她这条后台的链先停下（下次你打开就恢复）；
   · 提醒（你让她到点叫你的）震得明显一点。iOS 不认这些，多给的字段它会忽略。 */
function noteOpts(d, o) {
  const acts = [{ action: 'reply', title: '回复' }];
  if (d.q && d.tag !== 'test') acts.push({ action: 'quiet', title: '先别发了' });
  return { ...o, icon: 'icon-192.png', badge: 'badge-96.png', lang: 'zh-CN', dir: 'auto',
    vibrate: /^rem-/.test(d.id || '') ? [200, 100, 200, 100, 200] : [90, 60, 90],
    actions: acts.slice(0, Math.max(0, Number(self.Notification && Notification.maxActions) || 2)) };
}
self.addEventListener('notificationclick', e => {
  const n = e.notification, data = n.data || {};
  n.close();
  e.waitUntil((async () => {
    /* "先别发了"：带着服务器签过名的凭据去叫停；同时记一笔，页面下次打开时她知道 */
    if (e.action === 'quiet' && data.q) {
      const [h, t, s] = String(data.q).split('.');
      let told = false;
      try { const r = await fetch(API('push/quiet'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ h, t, s }) }); const j = await r.json().catch(() => ({})); told = j.ok === true; } catch (_) {recordWorkerFault();}
      /* 服务器记进了她的日记就不再重复记；没记上（断网、没配队列）才由这里记一笔 */
      if (!told) { try { const c = await caches.open('nuntius'); await c.put('/__nuntius/quiet', new Response(JSON.stringify({ at: Date.now() }))); } catch (_) {recordWorkerFault();} }
      try { const old = await self.registration.getNotifications({ tag: n.tag }); old.forEach(x => x.close()); } catch (_) {recordWorkerFault();}
      return;
    }
    const url = e.action === 'reply' ? './?reply=1' : (data.url || './');
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if ('focus' in w) {
        try { const f = await w.focus(); if (e.action === 'reply') f.postMessage({ type: 'reply' }); else if (/sheet=tasks/.test(data.url || '')) f.postMessage({ type: 'agent-sheet', k: 'tasks' }); return f; } catch (_) {recordWorkerFault();}
      }
    }
    return self.clients.openWindow(url);
  })());
});

/* 浏览器把推送订阅换掉了（iOS 偶尔会）：用同一把公钥自己续订，新的订阅留给页面下次打开时取走 */
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil((async () => {
    try {
      const c = await caches.open('nuntius');
      const kr = await c.match('/__nuntius/key'); if (!kr) return;
      const { key } = await kr.json();
      const pad = '='.repeat((4 - key.length % 4) % 4), raw = atob((key + pad).replace(/-/g, '+').replace(/_/g, '/'));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, ch => ch.charCodeAt(0)) });
      const fresh = sub.toJSON();
      await c.put('/__nuntius/sub', new Response(JSON.stringify(fresh)));
      /* 告诉服务器"旧地址换成了这个"：已经排在队列里的消息到点会改推到新订阅，后台那条链不会断 */
      let old = e.oldSubscription && e.oldSubscription.endpoint;
      if (!old) { try { const cr = await c.match('/__nuntius/cur'); if (cr) old = (await cr.json()).endpoint; } catch (_) {recordWorkerFault();} }
      if (old && old !== fresh.endpoint) {
        try { await fetch(API('push/resub'), { method: 'POST', headers: await authHeaders(), body: JSON.stringify({ old, sub: fresh }) }); } catch (_) {recordWorkerFault();}
      }
      await c.put('/__nuntius/cur', new Response(JSON.stringify({ endpoint: fresh.endpoint })));
    } catch (_) {recordWorkerFault();}
  })());
});

/* Run after obsolete-cache deletion: concurrent activate handlers could recreate deleted caches. */
async function clearPrivateCaches(){
  for(const name of await caches.keys()){
    const c=await caches.open(name);
    for(const req of await c.keys()){
      const p=new URL(req.url).pathname;
      if(p.startsWith('/api/')||p.startsWith('/ecosystem-api/'))await c.delete(req);
    }
  }
}


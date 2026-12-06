/* 部署时 Vercel 自动跑这个脚本（见 vercel.json 的 buildCommand），生成 .vercel/output：
   · static/   index.html（底层核心 aletheia-core.js 内联进去）、sw.js、图标和 manifest
   · functions/api.func 与 functions/api/push/deliver.func 两个后端函数
   运行所需的文件都在同一层；tools/ 只在构建时用（缺了也能构建，只是部署出去的后端代码不去注释）。 */
'use strict';
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, '.vercel', 'output');
fs.rmSync(OUT, { recursive: true, force: true });
const mk = d => fs.mkdirSync(d, { recursive: true });
const REGION = (() => { const v = (process.env.ALETHEIA_REGION || 'hkg1').trim(); return v === 'auto' ? '' : (/^[a-z]{3}\d$/.test(v) ? v : 'hkg1'); })();

/* 还原目录：iPad / 手机网页上传只传最外层文件、丢掉子文件夹，所以部署包是平铺的
   （vendor/chrono-zh.js 存成 vendor__chrono-zh.js）。文件夹本来就在时不受影响。 */
{
  let n = 0;
  for (const f of fs.readdirSync(__dirname)) {
    if (!/^(fonts|vendor|tools|docs|tests)__/.test(f)) continue;
    const dst = path.join(__dirname, ...f.split('__'));
    if (fs.existsSync(dst)) continue;
    mk(path.dirname(dst)); fs.copyFileSync(path.join(__dirname, f), dst); n++;
  }
  if (n) console.log('从平铺文件还原了 ' + n + ' 个文件');
  const need = ['vendor/chrono-zh.js', 'vendor/pinyin-lite.js', 'vendor/fuse-basic.js', 'yomi-health.js', 'yomi-mind.js', 'yomi-design.js', 'yomi-design.css', 'yomi-intent.js', 'aletheia-agent.js', 'aletheia-portrait.js', 'aletheia-ask.js', 'open-kernel.js', 'vendor/material-web.js', 'aletheia-refine.css', 'aletheia-api.js', 'aletheia-core.js', 'index.html', 'sw.js'].filter(f => !fs.existsSync(path.join(__dirname, f)));
  if (need.length) { console.error('\n部署包不完整，缺少：\n  ' + need.join('\n  ') + '\n请把解压后的全部文件一起上传。\n'); process.exit(1); }
}

mk(path.join(OUT, 'static'));
for (const f of ['sw.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'badge-96.png', 'aletheia-core.js', 'noesis-1.json']) fs.copyFileSync(path.join(__dirname, f), path.join(OUT, 'static', f));
/* 桌面图标用的满版图（3.3 新加）：没传上来也照样部署，先拿圆角那张顶上，日志里提醒一句 */
for (const n of ['192', '512']) {
  const f = 'icon-maskable-' + n + '.png', src = path.join(__dirname, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, 'static', f));
  else { fs.copyFileSync(path.join(__dirname, 'icon-' + n + '.png'), path.join(OUT, 'static', f)); console.warn('[build] 没找到 ' + f + '，先用 icon-' + n + '.png 顶上（记得把它传上来）'); }
}
/* Open Aletheia：plugins/*.json 与 open-aletheia.config.json 打成静态的 plugins.json（线上没有 server.js 的 /api/plugins，前端会退到这里读） */
{
  const out = { plugins: [], config: null };
  try { const c = JSON.parse(fs.readFileSync(path.join(__dirname, 'open-aletheia.config.json'), 'utf8')); if (c && c.kernel) out.config = c.kernel; if (c && Array.isArray(c.plugins)) out.plugins.push(...c.plugins); } catch (_) {}
  const pdir = path.join(__dirname, 'plugins');
  if (fs.existsSync(pdir)) for (const f of fs.readdirSync(pdir).sort()) {
    if (!f.endsWith('.json')) continue;
    try { const item = JSON.parse(fs.readFileSync(path.join(pdir, f), 'utf8')); if (item && item.id) out.plugins.push(item); } catch (e) { console.warn('[build] 插件 ' + f + ' 不是合法 JSON，跳过'); }
  }
  fs.writeFileSync(path.join(OUT, 'static', 'plugins.json'), JSON.stringify(out));
  console.log('插件：' + out.plugins.length + ' 个');
}
/* 字体（Google Sans / Google Sans Code / Noto Sans SC，见 fonts/README.md）：整个目录原样拷过去 */
/* 没传 fonts/ 也照样部署：页面会退回系统字体，只在日志里提醒一句 */
if (fs.existsSync(path.join(__dirname, 'fonts'))) fs.cpSync(path.join(__dirname, 'fonts'), path.join(OUT, 'static', 'fonts'), { recursive: true });
else console.warn('⚠ 没找到 fonts/ 目录：这次部署不带字体，页面会用系统字体。把整个 fonts 文件夹一起上传即可。');
/* 底层核心 aletheia-core.js 直接内联进页面：断网时 Service Worker 只缓存页面本身，内联了才离线可用；
   源码里是 <script src="aletheia-core.js">，本机调试时照样能直接打开 */
{
  const core = fs.readFileSync(path.join(__dirname, 'aletheia-core.js'), 'utf8');
  if (/<\/script/i.test(core)) throw new Error('aletheia-core.js 里出现了 </script，不能直接内联');
  const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
  const tag = '<script src="aletheia-core.js"></script>';
  if (html.indexOf(tag) < 0) throw new Error('index.html 里找不到 ' + tag);
  let built = html.replace(tag, () => '<script id="al-core">\n' + core + '\n</script>');
  /* 4.x：互通的两个小脚本同样内联，离线也在 */
  /* 4.x：开源库（vendor/，许可证见 vendor/LICENSES.md）与意图解析层同样内联 */
  for (const f of ['vendor/material-web.js', 'aletheia-ask.js', 'open-kernel.js', 'yomi-design.js', 'yomi-health.js', 'vendor/chrono-zh.js', 'vendor/pinyin-lite.js', 'vendor/fuse-basic.js', 'yomi-intent.js', 'aletheia-agent.js', 'aletheia-portrait.js', 'aletheia-ask.js']) {
    const body = fs.readFileSync(path.join(__dirname, f), 'utf8');
    if (/<\/script/i.test(body)) throw new Error(f + ' 里出现了 </script');
    built = built.replace('<script src="' + f + '"></script>', () => '<script>\n' + body + '\n</script>');
  }
  /* 3.8：统一设计的样式与脚本同样内联 */
  for (const f of ['yomi-design.css', 'aletheia-refine.css']) {
    const body = fs.readFileSync(path.join(__dirname, f), 'utf8');
    if (/<\/style/i.test(body)) throw new Error(f + ' 里出现了 </style');
    const tag = '<link rel="stylesheet" href="' + f + '">'; if (built.indexOf(tag) < 0) throw new Error('index.html 里找不到 ' + tag);
    built = built.replace(tag, () => '<style>\n' + body + '\n</style>');
  }
  fs.writeFileSync(path.join(OUT, 'static', 'index.html'), built);
}

/* 后端只有两个函数：
   · api：所有接口（会话、聊天、搜索、模型、探活、心智、读题、推送、语音），按路径分发——源码只部署一份，不再每个接口复制一遍
   · api/push/deliver：挂着队列触发器，必须独立
   部署出去的后端代码去掉注释（tools/strip-comments.js），源码里的说明只留在仓库里。 */
let strip = x => x;
try { ({ strip } = require('./tools/strip-comments.js')); } catch (e) { console.warn('没找到 tools/strip-comments.js：后端代码按原样部署'); }
/* Credentials are supplied to the deployed functions by the project environment. */
/* 3.5：构建日志里列一张部署体检（哪些功能开了、缺什么），不打印密钥 */
try { const r = require('./tools/check-deploy.js').check(__dirname); console.log('部署体检：'); for (const [n, on, note, must] of r.rows) console.log((on ? '  ✓ ' : must ? '  ✗ ' : '  ○ ') + n + (note && !(on && /^(必填|填)/.test(note)) ? '  —— ' + note : '')); } catch (e) {}
const FUNCS = [['api', null], ['api/push/deliver', 'push/deliver']];
for (const [fpath, fixed] of FUNCS) {
  const dir = path.join(OUT, 'functions', fpath + '.func');
  mk(dir);
  for (const f of ['aletheia-api.js', 'aletheia-mind.js', 'aletheia-intellectus.js', 'aletheia-core.js', 'yomi-health.js', 'yomi-mind.js'])
    fs.writeFileSync(path.join(dir, f), strip(fs.readFileSync(path.join(__dirname, f), 'utf8')));
  /* 2026-11-30 她的云电脑里跑的浏览器守护进程：原样带上（开机时写进沙箱） */
  fs.copyFileSync(path.join(__dirname, 'aletheia-pcd.mjs'), path.join(dir, 'aletheia-pcd.mjs'));
  fs.writeFileSync(path.join(dir, 'index.js'), fixed
    ? "'use strict';\nconst { nodeHandler } = require('./aletheia-api.js');\nmodule.exports = (req, res) => nodeHandler(" + JSON.stringify(fixed) + ", req, res);\n"
    /* 路由名：改写后带在 ?r= 里；万一平台把原始路径交过来，就从 /api/<名字> 里取 */
    : "'use strict';\nconst { nodeHandler } = require('./aletheia-api.js');\nmodule.exports = (req, res) => {\n  let r = '';\n  try { const u = new URL(req.url, 'http://x'); r = u.searchParams.get('r') || u.pathname.replace(/^\\/api\\/?/, ''); } catch (e) {}\n  r = String(r).replace(/\\/+$/, '');\n  nodeHandler(r, req, res);\n};\n");
  fs.writeFileSync(path.join(dir, '.vc-config.json'), JSON.stringify({
    runtime: 'nodejs22.x', handler: 'index.js', launcherType: 'Nodejs',
    shouldAddHelpers: false, supportsResponseStreaming: true, maxDuration: 300,
    /* 函数放在香港：默认是美国东部，国内用户 → 美国 → DeepSeek → 美国 → 国内，每一轮都要多绕两趟太平洋。
       香港离用户、离 DeepSeek、离 Azure 东亚区都近。想换地方：Vercel 环境变量 ALETHEIA_REGION（比如 sin1、icn1），填 auto 用项目默认 */
    ...(REGION ? { regions: [REGION] } : {}),
    /* 定时推送的投递函数：只给 Vercel Queues 调，外网访问不到 */
    ...(fixed === 'push/deliver' ? { experimentalTriggers: [{ type: 'queue/v2beta', topic: 'aletheia-push', consumer: 'default', retryAfterSeconds: 30, maxDeliveries: 6 }] } : {})
  }, null, 2));
}

const PAGE_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://fastly.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob: https://api.open-meteo.com https://api.bigdatacloud.net https://nominatim.openstreetmap.org https://huggingface.co https://*.huggingface.co https://*.hf.co https://hf-mirror.com https://*.hf-mirror.com https://cdn.jsdelivr.net https://fastly.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com https://*.qcloud.com wss://*.qcloud.com https://*.tim.qq.com wss://*.tim.qq.com https://*.tencent.cn wss://*.tencent.cn https://*.my-imcloud.com wss://*.my-imcloud.com https://*.myqcloud.com https://*.tencentcos.cn; worker-src 'self' blob:; child-src 'self' blob:; frame-src 'self' blob: data:; manifest-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), ambient-light-sensor=(self), idle-detection=(self), payment=(), usb=(), serial=(), hid=(), bluetooth=(), browsing-topics=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload"
};
const API_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload"
};

fs.writeFileSync(path.join(OUT, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '^/api/(.*)$', headers: API_HEADERS, continue: true },
    /* 除了队列投递函数，/api/* 都交给同一个 api 函数，路由名放在 ?r= 里 */
    { src: '^/api/(?!push/deliver/?$)([a-z]+(?:/[a-z]+)?)/?$', dest: '/api?r=$1' },
    { src: '^/(?!api/).*$', headers: PAGE_HEADERS, continue: true },
    /* 字体文件名带 ?v=，内容不会变：长缓存 */
    { src: '^/fonts/.+\\.woff2$', headers: { 'Cache-Control': 'public, max-age=31536000, immutable' }, continue: true },
    { handle: 'filesystem' }
  ]
}, null, 2));
console.log('Aletheia build ok →', OUT);

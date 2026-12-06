/* Open Aletheia · OpenKernel
   ---------------------------------------------------------
   数字生命的「内核」：模块开关、请求参数、系统指令、插件、别名、记忆，全部在这里，
   全部能在聊天框里用斜杠指令改，也全部能导出成一个 open-aletheia.config.json 分享给别人。

   设计原则（照着 Linux 来）：
   · 没有黑盒：每个模块都能单独关掉，关掉就真的不跑（不是只改个开关样子）。
   · 一切皆可覆盖：系统提示词可以追加，也可以整段换掉；采样参数随便加。
   · 用户空间可扩展：Prompt 模板、Webhook、本地 JS 钩子三种插件，外加命令别名。
   · 状态透明：/kernel 看全貌，/mem 看记忆，/plugin 看插件，/export 带走全部配置。
*/
(function (global) {
  'use strict';
  const VERSION = '3.2-oss';
  const K_CFG = 'al.kernel';
  const K_PLUGINS = 'al.plugins';

  /* 模块表：名字 → 说明。顺序就是 /mod 列出来的顺序 */
  const MODULES = {
    charter:   '数字生命宪章（人设、性格与说话原则）。关掉后只留安全与诚实底线，其余交给你的系统指令',
    identity:  '身份约定（每轮提醒她「我是 Aletheia」）',
    polish:    '口语化收尾（去 Markdown、去 AI 腔）',
    mind:      '后台心智（不聊天时自己琢磨、写日记、找歌等）',
    proactive: '主动开口（想你了、补一句、回来时打招呼）',
    briefing:  '每日播报（早中晚生活简报）',
    reactions: '表情回应（给你的消息点 😊 👍 等）',
  };

  const DEFAULT_CFG = {
    promptMode: 'append', // 'append' 追加在宪章之后 | 'override' 整段替换系统提示词
    systemPrompt: '',
    temperature: null,
    maxTokens: null,
    params: {},   // 额外的请求参数，原样合并进请求体，比如 { "top_p": 0.9 }
    aliases: {},  // 命令别名，比如 { "/gm": "早安，给我一句今天的鼓励" }
    modules: Object.fromEntries(Object.keys(MODULES).map(k => [k, true])),
  };

  /* 这些字段由程序自己管，改了会直接让请求坏掉，所以 /param 不收 */
  const RESERVED_PARAMS = new Set(['messages', 'model', 'provider', 'fallbacks', 'tier', 'stream']);

  let _serverPlugins = [];

  /* ───────── 存储 ───────── */
  function readLS(k, fallback) {
    try {
      const s = (global.Store && global.Store.getItem(k)) ?? global.localStorage.getItem(k);
      if (!s) return fallback;
      return JSON.parse(s);
    } catch (_) {
      return fallback;
    }
  }
  function writeLS(k, val) {
    const raw = JSON.stringify(val);
    try { if (global.Store && global.Store.setItem) global.Store.setItem(k, raw); } catch (_) {}
    try { global.localStorage.setItem(k, raw); } catch (_) {}
  }
  function emit(name, detail) {
    try { global.dispatchEvent(new CustomEvent(name, { detail })); } catch (_) {}
  }
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  /* ───────── 内核配置 ───────── */
  function getCfg() {
    const saved = readLS(K_CFG, {}) || {};
    return {
      ...DEFAULT_CFG,
      ...saved,
      params: { ...(isObj(saved.params) ? saved.params : {}) },
      aliases: { ...(isObj(saved.aliases) ? saved.aliases : {}) },
      modules: { ...DEFAULT_CFG.modules, ...(isObj(saved.modules) ? saved.modules : {}) },
    };
  }
  function setCfg(patch) {
    patch = patch || {};
    const cur = getCfg();
    const next = {
      ...cur,
      ...patch,
      params: patch.params !== undefined ? { ...(isObj(patch.params) ? patch.params : {}) } : cur.params,
      aliases: patch.aliases !== undefined ? { ...(isObj(patch.aliases) ? patch.aliases : {}) } : cur.aliases,
      modules: { ...cur.modules, ...(isObj(patch.modules) ? patch.modules : {}) },
    };
    if (next.promptMode !== 'override') next.promptMode = 'append';
    writeLS(K_CFG, next);
    emit('open-kernel-change', next);
    return next;
  }
  function resetCfg() {
    writeLS(K_CFG, DEFAULT_CFG);
    emit('open-kernel-change', getCfg());
    return getCfg();
  }
  function modOn(name) {
    const c = getCfg();
    return c.modules[name] !== false;
  }
  /* 完全覆写模式：系统提示词只剩你写的那段，程序不再往里塞任何东西 */
  function pure() {
    const c = getCfg();
    return c.promptMode === 'override' && !!(c.systemPrompt && c.systemPrompt.trim());
  }

  /* ───────── 插件 ───────── */
  function getUserPlugins() {
    const list = readLS(K_PLUGINS, []);
    return Array.isArray(list) ? list : [];
  }
  function setUserPlugins(list) {
    writeLS(K_PLUGINS, Array.isArray(list) ? list : []);
    emit('open-kernel-plugins');
  }
  function allPlugins() {
    const user = getUserPlugins();
    const map = new Map();
    for (const p of _serverPlugins) if (p && p.id) map.set(p.id, { ...p, source: 'disk' });
    for (const p of user) if (p && p.id) map.set(p.id, { ...(map.get(p.id) || {}), ...p, source: map.has(p.id) ? 'disk+local' : 'local' });
    return [...map.values()];
  }
  function normalizePlugin(p) {
    if (!isObj(p)) throw new Error('插件必须是一个 JSON 对象');
    if (!p.id || typeof p.id !== 'string') throw new Error('插件缺少 id');
    const type = p.type || 'prompt';
    if (!['prompt', 'webhook', 'script'].includes(type)) throw new Error('不认识的插件类型：' + type);
    const out = { enabled: true, ...p, type };
    if (out.command) out.command = ('/' + String(out.command).replace(/^\/+/, '')).toLowerCase();
    if (type === 'webhook' && !out.webhookUrl) throw new Error('webhook 插件需要 webhookUrl');
    if (type === 'script' && !out.script) throw new Error('script 插件需要 script');
    if (type === 'prompt' && !out.template) throw new Error('prompt 插件需要 template');
    delete out.source;
    return out;
  }
  function upsertPlugin(plugin) {
    const item = normalizePlugin(plugin);
    const list = getUserPlugins().filter(x => x.id !== item.id);
    list.push(item);
    setUserPlugins(list);
    return allPlugins();
  }
  function removePlugin(id) {
    setUserPlugins(getUserPlugins().filter(x => x.id !== id));
    return allPlugins();
  }
  function togglePlugin(id, enabled) {
    const list = getUserPlugins();
    const idx = list.findIndex(x => x.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], enabled: !!enabled };
      setUserPlugins(list);
    } else {
      const sp = _serverPlugins.find(x => x.id === id);
      if (sp) { list.push({ ...sp, enabled: !!enabled }); setUserPlugins(list); }
    }
    return allPlugins();
  }
  function findPlugin(key) {
    const k = String(key || '').toLowerCase();
    return allPlugins().find(p => p.id.toLowerCase() === k || (p.command && (p.command === k || p.command === '/' + k)));
  }

  async function syncServerPlugins() {
    try {
      let r = await fetch('/api/plugins').catch(() => null);
      if (!r || !r.ok) r = await fetch('/plugins.json').catch(() => null); // 线上部署：build.js 生成的静态版
      if (!r || !r.ok) return;
      const j = await r.json();
      if (Array.isArray(j.plugins)) _serverPlugins = j.plugins.filter(p => p && p.id);
      if (j.config && !readLS(K_CFG, null)) setCfg(j.config);
      emit('open-kernel-plugins');
    } catch (_) {}
  }

  /* 本地 JS 钩子：拿到的 ctx 里有 kernel（整个 OpenKernel）、fetch、以及该钩子的数据 */
  function runScript(p, ctx) {
    const fn = new Function('ctx', p.script);
    return fn({ ...ctx, kernel: global.OpenKernel, plugin: p, fetch: (...a) => global.fetch(...a) });
  }
  function hookedScripts(hook) {
    return allPlugins().filter(p => {
      if (p.enabled === false || p.type !== 'script' || !p.script) return false;
      if (Array.isArray(p.hooks)) return p.hooks.includes(hook);
      return hook === 'beforePrompt' && !p.command; // 老插件：没写 hooks、也不是命令的，默认挂在 beforePrompt
    });
  }

  /* ───────── 改写发往模型的请求 ───────── */
  const PROMPT_TIERS = ['chat', 'deep', 'vision'];
  function transformPayload(tier, payload) {
    const cfg = getCfg();
    let out = { ...payload };
    for (const [k, v] of Object.entries(cfg.params)) if (!RESERVED_PARAMS.has(k)) out[k] = v;
    if (typeof cfg.temperature === 'number' && Number.isFinite(cfg.temperature)) {
      out.temperature = Math.max(0, Math.min(2, cfg.temperature));
    }
    if (typeof cfg.maxTokens === 'number' && Number.isFinite(cfg.maxTokens) && cfg.maxTokens >= 16) {
      out.max_tokens = Math.floor(cfg.maxTokens);
    }
    if (Array.isArray(out.messages)) {
      let msgs = out.messages.map(m => ({ ...m }));
      const sysParts = [];
      if (cfg.systemPrompt && cfg.systemPrompt.trim()) sysParts.push(cfg.systemPrompt.trim());
      for (const p of allPlugins()) {
        if (p.enabled !== false && p.type === 'prompt' && !p.command && p.template) sysParts.push(String(p.template));
      }
      if (PROMPT_TIERS.includes(tier)) {
        if (pure()) {
          const nonSys = msgs.filter(m => m.role !== 'system');
          msgs = [{ role: 'system', content: sysParts.join('\n\n') }, ...nonSys];
        } else if (sysParts.length) {
          const extra = '\n\n【Open Aletheia 内核指令】\n' + sysParts.join('\n\n');
          if (msgs.some(m => m.role === 'system')) {
            let done = false;
            msgs = msgs.map(m => (!done && m.role === 'system') ? (done = true, { ...m, content: m.content + extra }) : m);
          } else {
            msgs = [{ role: 'system', content: extra.trim() }, ...msgs];
          }
        }
      }
      for (const p of hookedScripts('beforePrompt')) {
        try {
          const res = runScript(p, { hook: 'beforePrompt', tier, messages: msgs, payload: out, cfg });
          if (Array.isArray(res)) msgs = res;
          else if (isObj(res) && Array.isArray(res.messages)) { msgs = res.messages; if (isObj(res.params)) Object.assign(out, res.params); }
        } catch (e) { console.warn('[OpenKernel] plugin error:', p.id, e); }
      }
      out.messages = msgs;
    }
    return out;
  }

  /* 显示前的过滤器：挂了 render 钩子的脚本插件可以改她说出来的字（只改显示，不改记录） */
  function filterReply(text) {
    let t = text;
    for (const p of hookedScripts('render')) {
      try { const r = runScript(p, { hook: 'render', text: t }); if (typeof r === 'string') t = r; }
      catch (e) { console.warn('[OpenKernel] render hook error:', p.id, e); }
    }
    return t;
  }

  /* ───────── 记忆：优先走页面给的通道，这样删了就真的删了（页面内存里那份也同步） ───────── */
  function memText(m) {
    if (typeof m === 'string') return m;
    return m && (m.text || m.fact || m.t || m.k) || JSON.stringify(m);
  }
  function readMemList() {
    try { if (global.__alMem && global.__alMem.get) { const l = global.__alMem.get(); if (Array.isArray(l)) return l.slice(); } } catch (_) {}
    const raw = readLS('dl.mem', []);
    return Array.isArray(raw) ? raw : [];
  }
  function saveMemList(list) {
    try { if (global.__alMem && global.__alMem.set) { global.__alMem.set(list); return; } } catch (_) {}
    writeLS('dl.mem', list);
  }

  /* ───────── 发行版配置（不含 API Key） ───────── */
  function buildBundle() {
    return {
      name: 'Open Aletheia Distro Config',
      version: '1.1',
      kernelVersion: VERSION,
      exportedAt: new Date().toISOString(),
      kernel: getCfg(),
      plugins: allPlugins().map(p => { const { source, ...rest } = p; return rest; }),
    };
  }
  function exportConfig() {
    const blob = new Blob([JSON.stringify(buildBundle(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'open-aletheia.config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importConfig(input) {
    const j = typeof input === 'string' ? JSON.parse(input) : input;
    if (!isObj(j) || (!j.kernel && !Array.isArray(j.plugins))) throw new Error('不是 Open Aletheia 配置文件');
    if (isObj(j.kernel)) setCfg({ ...DEFAULT_CFG, ...j.kernel });
    if (Array.isArray(j.plugins)) {
      const ok = [];
      for (const p of j.plugins) { try { ok.push(normalizePlugin(p)); } catch (_) {} }
      setUserPlugins(ok);
    }
    return true;
  }

  /* ───────── 斜杠指令 ───────── */
  const api = () => (typeof ApiCfg !== 'undefined' ? ApiCfg : global.ApiCfg) || null;
  const ok = reply => ({ handled: true, reply });

  const COMMANDS = {};
  function def(name, usage, desc, fn) { COMMANDS[name] = { usage, desc, fn }; }

  def('/help', '/help [指令]', '列出所有指令', args => {
    if (args) {
      const c = COMMANDS['/' + args.replace(/^\//, '')];
      return ok(c ? c.usage + '\n' + c.desc : '没有这个指令：' + args);
    }
    const lines = ['Open Aletheia 内核指令：'];
    for (const c of Object.values(COMMANDS)) lines.push(c.usage + ' — ' + c.desc);
    const plugs = allPlugins().filter(p => p.enabled !== false && p.command);
    if (plugs.length) {
      lines.push('', '插件指令：');
      for (const p of plugs) lines.push(`${p.command} — ${p.name || p.id}${p.desc ? '：' + p.desc : ''}`);
    }
    const al = Object.entries(getCfg().aliases);
    if (al.length) { lines.push('', '别名：'); for (const [k, v] of al) lines.push(`${k} → ${v}`); }
    return ok(lines.join('\n'));
  });

  def('/kernel', '/kernel', '查看内核全貌：服务商、模型、参数、模块、插件、记忆', () => {
    const cfg = getCfg();
    const a = (api() && api().get()) || {};
    const plugs = allPlugins();
    const params = Object.entries(cfg.params).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ');
    return ok([
      `Open Aletheia Kernel ${VERSION}`,
      `服务商：${a.provider || 'deepseek'} ｜ 模型：${a.model || '默认'}${a.key ? '' : '（未填 Key，用服务端配置）'}`,
      `系统指令：${cfg.promptMode === 'override' ? '完全覆写' : '追加'}${cfg.systemPrompt ? '（已设置，' + cfg.systemPrompt.length + ' 字）' : '（未设置）'}${cfg.promptMode === 'override' && !cfg.systemPrompt ? ' ⚠ 覆写模式需要先 /prompt 写内容才生效' : ''}`,
      `温度：${cfg.temperature == null ? 'auto' : cfg.temperature} ｜ 最大输出：${cfg.maxTokens || 'auto'}${params ? ' ｜ 额外参数：' + params : ''}`,
      `模块：${Object.keys(MODULES).map(k => (cfg.modules[k] !== false ? '+' : '-') + k).join(' ')}`,
      `插件：${plugs.filter(p => p.enabled !== false).length}/${plugs.length} 启用 ｜ 别名：${Object.keys(cfg.aliases).length} ｜ 记忆：${readMemList().length} 条`,
    ].join('\n'));
  });

  def('/mod', '/mod [模块] [on|off]', '查看或启停模块，不带参数列出全部', args => {
    const [name, state] = args.split(/\s+/).filter(Boolean);
    const cfg = getCfg();
    if (!name) return ok(['模块（+ 开 / - 关）：', ...Object.entries(MODULES).map(([k, d]) => `${cfg.modules[k] !== false ? '+' : '-'} ${k} — ${d}`), '', '用法：/mod polish off'].join('\n'));
    if (!(name in MODULES)) return ok('没有这个模块：' + name + '\n可用：' + Object.keys(MODULES).join(', '));
    const on = state ? !/^(off|0|false|关)$/i.test(state) : cfg.modules[name] === false;
    setCfg({ modules: { [name]: on } });
    return ok(`模块 ${name} 已${on ? '开启' : '关闭'}`);
  });

  def('/temp', '/temp <0~2|auto>', '采样温度', args => {
    if (!args || args === 'auto') { setCfg({ temperature: null }); return ok('温度恢复默认（auto）'); }
    const v = Number(args);
    if (!Number.isFinite(v) || v < 0 || v > 2) return ok('请输入 0 到 2 之间的数，比如 /temp 0.7');
    setCfg({ temperature: v });
    return ok(`温度已设为 ${v}`);
  });

  def('/tokens', '/tokens <数字|auto>', '最大输出长度', args => {
    if (!args || args === 'auto') { setCfg({ maxTokens: null }); return ok('最大输出恢复默认（auto）'); }
    const v = Math.floor(Number(args));
    if (!Number.isFinite(v) || v < 16) return ok('请输入不小于 16 的整数，比如 /tokens 2048');
    setCfg({ maxTokens: v });
    return ok(`最大输出已设为 ${v}`);
  });

  def('/param', '/param [名字] [值|unset]', '任意请求参数（top_p、presence_penalty、stop…），值按 JSON 解析', args => {
    const cfg = getCfg();
    const m = args.match(/^(\S+)\s*([\s\S]*)$/);
    if (!m) {
      const e = Object.entries(cfg.params);
      return ok(e.length ? '额外参数：\n' + e.map(([k, v]) => `${k} = ${JSON.stringify(v)}`).join('\n') : '还没有额外参数。用法：/param top_p 0.9');
    }
    const [, key, raw] = m;
    if (RESERVED_PARAMS.has(key)) return ok(`${key} 由程序自己管理，不能在这里改` + (key === 'model' ? '（换模型用 /model）' : ''));
    if (!raw) return ok(key in cfg.params ? `${key} = ${JSON.stringify(cfg.params[key])}` : `${key} 未设置`);
    const params = { ...cfg.params };
    if (raw === 'unset') { delete params[key]; setCfg({ params }); return ok(`已移除参数 ${key}`); }
    let v; try { v = JSON.parse(raw); } catch (_) { v = raw; }
    params[key] = v;
    setCfg({ params });
    return ok(`参数 ${key} = ${JSON.stringify(v)}`);
  });

  def('/prompt', '/prompt [内容|clear]', '查看或设置你的系统指令', args => {
    const cfg = getCfg();
    if (!args) return ok(cfg.systemPrompt ? `当前系统指令（${cfg.promptMode === 'override' ? '完全覆写' : '追加'}）：\n${cfg.systemPrompt}` : '还没有设置系统指令。用法：/prompt <内容>，/mode override 可以整段替换');
    if (args === 'clear') { setCfg({ systemPrompt: '' }); return ok('已清空系统指令'); }
    setCfg({ systemPrompt: args });
    return ok('系统指令已更新' + (cfg.promptMode === 'override' ? '（完全覆写：宪章与内置提示都不再发送）' : cfg.modules.charter === false ? '（宪章已关闭：只在安全底线之后追加这段）' : '（追加在宪章之后）'));
  });

  def('/mode', '/mode <append|override>', '系统指令是追加，还是完全覆写', args => {
    const v = args.trim().toLowerCase();
    if (!v) return ok('当前：' + getCfg().promptMode + '\nappend 追加在宪章之后；override 只发你写的那段');
    if (!['append', 'override'].includes(v)) return ok('只能是 append 或 override');
    setCfg({ promptMode: v });
    return ok(v === 'override' ? '已切到完全覆写：模型只会收到你的系统指令' + (getCfg().systemPrompt ? '' : '（先用 /prompt 写一段，写之前仍按追加处理）') : '已切到追加模式');
  });

  def('/model', '/model [名字]', '查看或切换模型', args => {
    const A = api(); if (!A) return ok('设置模块没加载');
    if (!args) return ok('当前模型：' + (A.get().model || '默认'));
    A.set({ model: args.trim() });
    return ok('模型已切换为 ' + args.trim());
  });

  def('/provider', '/provider [服务商] [接口地址]', '查看或切换服务商', args => {
    const A = api(); if (!A) return ok('设置模块没加载');
    const [id, base] = args.split(/\s+/).filter(Boolean);
    const P = A.PRESETS || {};
    if (!id) return ok('当前：' + (A.get().provider || 'deepseek') + '\n可选：' + Object.keys(P).join(', '));
    if (!P[id] && !base) return ok('不认识 ' + id + '。自定义接口请写：/provider custom https://你的地址/v1');
    const pre = P[id] || {};
    A.set({ provider: id, base: base || pre.base || '', model: pre.model || A.get().model || '' });
    return ok(`服务商已切换为 ${id}（${base || pre.base}）` + (A.hasKey() ? '' : '\n还没填 API Key，到设置里填一下'));
  });

  def('/plugin', '/plugin [ls|show|on|off|rm|add|install]', '管理插件：add 后跟 JSON，install 后跟网址', async args => {
    const sp = args.indexOf(' ');
    const sub = (sp < 0 ? args : args.slice(0, sp)).toLowerCase() || 'ls';
    const rest = sp < 0 ? '' : args.slice(sp + 1).trim();
    if (sub === 'ls') {
      const list = allPlugins();
      if (!list.length) return ok('没有插件。/plugin add {...} 或 /plugin install <网址>');
      return ok(list.map(p => `${p.enabled !== false ? '+' : '-'} ${p.id}${p.command ? ' ' + p.command : ''} [${p.type || 'prompt'}${Array.isArray(p.hooks) ? ':' + p.hooks.join(',') : ''}] ${p.source}`).join('\n'));
    }
    if (sub === 'show') { const p = findPlugin(rest); return ok(p ? JSON.stringify(p, null, 2) : '没有找到 ' + rest); }
    if (sub === 'on' || sub === 'off') { const p = findPlugin(rest); if (!p) return ok('没有找到 ' + rest); togglePlugin(p.id, sub === 'on'); return ok(`插件 ${p.id} 已${sub === 'on' ? '启用' : '停用'}`); }
    if (sub === 'rm') {
      const p = findPlugin(rest); if (!p) return ok('没有找到 ' + rest);
      if (p.source === 'disk') return ok(p.id + ' 来自 plugins/ 目录，删文件才能移除；可以先 /plugin off ' + p.id);
      removePlugin(p.id); return ok('已删除插件 ' + p.id);
    }
    if (sub === 'add') {
      try { const j = JSON.parse(rest); const items = Array.isArray(j) ? j : [j]; items.forEach(upsertPlugin); return ok('已添加：' + items.map(x => x.id).join(', ')); }
      catch (e) { return ok('添加失败：' + e.message); }
    }
    if (sub === 'install') {
      if (!/^https?:\/\//.test(rest)) return ok('用法：/plugin install https://…/plugin.json');
      try {
        const r = await fetch(rest); if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const items = Array.isArray(j) ? j : Array.isArray(j.plugins) ? j.plugins : [j];
        items.forEach(upsertPlugin);
        return ok('已安装：' + items.map(x => x.id).join(', ') + (items.some(x => x.type === 'script') ? '\n⚠ 里面有本地脚本，会在你的浏览器里运行，确认来源可信' : ''));
      } catch (e) { return ok('安装失败：' + e.message); }
    }
    return ok(COMMANDS['/plugin'].usage);
  });

  def('/alias', '/alias [/名字] [展开内容]', '给常用的话或指令起别名，内容里可以用 {{args}}', args => {
    const cfg = getCfg();
    const m = args.match(/^(\S+)\s*([\s\S]*)$/);
    if (!m) { const e = Object.entries(cfg.aliases); return ok(e.length ? e.map(([k, v]) => `${k} → ${v}`).join('\n') : '还没有别名。用法：/alias /gm 早安，给我一句鼓励'); }
    const name = ('/' + m[1].replace(/^\/+/, '')).toLowerCase();
    if (COMMANDS[name]) return ok(name + ' 是内置指令，换个名字吧');
    if (!m[2]) return ok(cfg.aliases[name] ? `${name} → ${cfg.aliases[name]}` : name + ' 还不是别名');
    setCfg({ aliases: { ...cfg.aliases, [name]: m[2] } });
    return ok(`别名 ${name} → ${m[2]}`);
  });

  def('/unalias', '/unalias </名字>', '删除别名', args => {
    const name = ('/' + args.trim().replace(/^\/+/, '')).toLowerCase();
    const aliases = { ...getCfg().aliases };
    if (!aliases[name]) return ok(name + ' 不是别名');
    delete aliases[name]; setCfg({ aliases });
    return ok('已删除别名 ' + name);
  });

  def('/mem', '/mem [关键词] | /mem rm <序号>', '检索或删除本地记忆', args => {
    const mems = readMemList();
    const rm = args.match(/^rm\s+(\d+)$/i);
    if (rm) {
      const i = Number(rm[1]) - 1;
      if (i < 0 || i >= mems.length) return ok('序号超出范围（共 ' + mems.length + ' 条）');
      const [gone] = mems.splice(i, 1); saveMemList(mems);
      return ok('已删除：' + memText(gone));
    }
    const q = args.toLowerCase();
    const rows = mems.map((m, i) => ({ i, t: memText(m) })).filter(x => !q || x.t.toLowerCase().includes(q));
    if (!rows.length) return ok(q ? `没有包含「${args}」的记忆` : '本地记忆是空的');
    const shown = rows.slice(-15);
    return ok(`记忆（共 ${mems.length} 条，显示 ${shown.length} 条；/mem rm <序号> 删除）：\n` + shown.map(x => `${x.i + 1}. ${x.t}`).join('\n'));
  });

  def('/export', '/export', '导出 open-aletheia.config.json（不含 API Key）', () => { exportConfig(); return ok('已导出 open-aletheia.config.json'); });

  def('/import', '/import <网址>', '从网址导入别人分享的配置', async args => {
    if (!/^https?:\/\//.test(args)) return ok('用法：/import https://…/open-aletheia.config.json（本地文件请用设置里的「导入」）');
    try { const r = await fetch(args); if (!r.ok) throw new Error('HTTP ' + r.status); importConfig(await r.text()); return ok('配置已导入。/kernel 看看现在的样子'); }
    catch (e) { return ok('导入失败：' + e.message); }
  });

  def('/reset', '/reset', '内核配置恢复默认（插件和记忆不动）', () => { resetCfg(); return ok('内核配置已恢复默认'); });

  async function handleCommand(text, depth) {
    depth = depth || 0;
    const t = String(text || '').trim();
    if (!t.startsWith('/') || depth > 5) return null;
    const sp = t.search(/\s/);
    const cmd = (sp < 0 ? t : t.slice(0, sp)).toLowerCase();
    const args = sp < 0 ? '' : t.slice(sp + 1).trim();

    if (COMMANDS[cmd]) return COMMANDS[cmd].fn(args);

    const alias = getCfg().aliases[cmd];
    if (alias) {
      const expanded = alias.includes('{{') ? alias.replace(/\{\{\s*args\s*\}\}/g, args) : (args ? alias + ' ' + args : alias);
      if (expanded.trim().startsWith('/')) {
        const r = await handleCommand(expanded, depth + 1);
        return r || { handled: false, prompt: expanded };
      }
      return { handled: false, prompt: expanded };
    }

    const plug = allPlugins().find(p => p.enabled !== false && p.command && p.command.toLowerCase() === cmd);
    if (!plug) return null;

    if (plug.type === 'webhook' && plug.webhookUrl) {
      try {
        const r = await fetch(plug.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(isObj(plug.headers) ? plug.headers : {}) },
          body: JSON.stringify({ command: cmd, args, timestamp: Date.now() }),
        });
        const txt = await r.text();
        let reply = txt;
        try { const j = JSON.parse(txt); if (j && typeof j.reply === 'string') reply = j.reply; else if (j && typeof j.prompt === 'string') return { handled: false, prompt: j.prompt }; } catch (_) {}
        return ok(`[${plug.name || plug.id}]\n${String(reply).slice(0, 4000)}`);
      } catch (e) {
        return ok(`[${plug.name || plug.id}] Webhook 调用失败：${e.message}`);
      }
    }

    if (plug.type === 'script' && plug.script) {
      try {
        const res = await runScript(plug, { hook: 'command', command: cmd, args });
        if (typeof res === 'string') return ok(res);
        if (isObj(res)) return res;
        return ok(`[${plug.name || plug.id}] 已执行`);
      } catch (e) {
        return ok(`[${plug.name || plug.id}] 脚本错误：${e.message}`);
      }
    }

    if (plug.template) {
      return { handled: false, prompt: String(plug.template).replace(/\{\{\s*args\s*\}\}/g, args || '') };
    }
    return null;
  }

  global.OpenKernel = {
    VERSION, MODULES,
    getCfg, setCfg, resetCfg, modOn, pure,
    allPlugins, getUserPlugins, upsertPlugin, removePlugin, togglePlugin, syncServerPlugins,
    transformPayload, filterReply, handleCommand,
    commands: () => Object.fromEntries(Object.entries(COMMANDS).map(([k, v]) => [k, { usage: v.usage, desc: v.desc }])),
    readMemList, saveMemList,
    exportConfig, importConfig, buildBundle,
  };

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('DOMContentLoaded', () => { syncServerPlugins(); });
  }
})(typeof window !== 'undefined' ? window : globalThis);

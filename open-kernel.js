/* Open Aletheia · OpenKernel — Digital Life Kernel, Modules, Plugins & Slash Commands */
(function (global) {
  'use strict';
  const K_CFG = 'al.kernel';
  const K_PLUGINS = 'al.plugins';

  const DEFAULT_CFG = {
    promptMode: 'append', // 'append' | 'override'
    systemPrompt: '',
    temperature: null,
    maxTokens: null,
    modules: {
      charter: true,
      polish: true,
      mind: true,
      proactive: true,
      briefing: true,
      reactions: true,
    },
  };

  let _serverPlugins = [];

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

  function getCfg() {
    const saved = readLS(K_CFG, {}) || {};
    return {
      ...DEFAULT_CFG,
      ...saved,
      modules: { ...DEFAULT_CFG.modules, ...(saved.modules || {}) },
    };
  }
  function setCfg(patch) {
    const cur = getCfg();
    const next = {
      ...cur,
      ...patch,
      modules: { ...cur.modules, ...(patch.modules || {}) },
    };
    writeLS(K_CFG, next);
    try { global.dispatchEvent(new CustomEvent('open-kernel-change', { detail: next })); } catch (_) {}
    return next;
  }
  function modOn(name) {
    const c = getCfg();
    return c.modules[name] !== false;
  }

  function getUserPlugins() {
    const list = readLS(K_PLUGINS, []);
    return Array.isArray(list) ? list : [];
  }
  function setUserPlugins(list) {
    writeLS(K_PLUGINS, Array.isArray(list) ? list : []);
    try { global.dispatchEvent(new CustomEvent('open-kernel-plugins')); } catch (_) {}
  }
  function allPlugins() {
    const user = getUserPlugins();
    const map = new Map();
    for (const p of _serverPlugins) if (p && p.id) map.set(p.id, { ...p, source: 'disk' });
    for (const p of user) if (p && p.id) map.set(p.id, { ...p, source: 'local' });
    return [...map.values()];
  }
  function upsertPlugin(plugin) {
    if (!plugin || !plugin.id) throw new Error('plugin.id required');
    const list = getUserPlugins().filter(x => x.id !== plugin.id);
    list.push({ enabled: true, type: 'prompt', ...plugin });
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

  async function syncServerPlugins() {
    try {
      const r = await fetch('/api/plugins');
      if (!r.ok) return;
      const j = await r.json();
      if (Array.isArray(j.plugins)) _serverPlugins = j.plugins;
      if (j.config && !readLS(K_CFG, null)) {
        setCfg(j.config);
      }
    } catch (_) {}
  }

  function transformPayload(tier, payload) {
    const cfg = getCfg();
    let out = { ...payload };
    if (typeof cfg.temperature === 'number' && Number.isFinite(cfg.temperature)) {
      out.temperature = Math.max(0, Math.min(2, cfg.temperature));
    }
    if (typeof cfg.maxTokens === 'number' && Number.isFinite(cfg.maxTokens) && cfg.maxTokens >= 64) {
      out.max_tokens = Math.floor(cfg.maxTokens);
    }
    if (Array.isArray(out.messages)) {
      let msgs = out.messages.map(m => ({ ...m }));
      const sysParts = [];
      if (cfg.systemPrompt && cfg.systemPrompt.trim()) {
        sysParts.push(cfg.systemPrompt.trim());
      }
      for (const p of allPlugins()) {
        if (p.enabled !== false && p.type === 'prompt' && !p.command && p.template) {
          sysParts.push(String(p.template));
        }
      }
      if (cfg.promptMode === 'override' && cfg.systemPrompt && cfg.systemPrompt.trim() && ['chat', 'deep', 'vision'].includes(tier)) {
        const nonSys = msgs.filter(m => m.role !== 'system');
        msgs = [{ role: 'system', content: sysParts.join('\n\n') }, ...nonSys];
      } else if (sysParts.length && ['chat', 'deep', 'vision'].includes(tier)) {
        const extra = '\n\n【Open Aletheia 内核指令】\n' + sysParts.join('\n\n');
        if (msgs.some(m => m.role === 'system')) {
          msgs = msgs.map((m, i) => (i === 0 && m.role === 'system') ? { ...m, content: m.content + extra } : m);
        } else {
          msgs = [{ role: 'system', content: extra.trim() }, ...msgs];
        }
      }
      // Run enabled JS script hooks (onBeforePrompt)
      for (const p of allPlugins()) {
        if (p.enabled !== false && p.type === 'script' && p.script) {
          try {
            const fn = new Function('ctx', p.script);
            const res = fn({ hook: 'beforePrompt', tier, messages: msgs, cfg });
            if (Array.isArray(res)) msgs = res;
          } catch (e) { console.warn('[OpenKernel] plugin error:', p.id, e); }
        }
      }
      out.messages = msgs;
    }
    return out;
  }

  function readMemList() {
    const raw = readLS('dl.mem', []);
    return Array.isArray(raw) ? raw : [];
  }
  function saveMemList(list) {
    writeLS('dl.mem', list);
  }

  function exportConfig() {
    const cfg = getCfg();
    const plugins = allPlugins();
    const bundle = {
      name: 'Open Aletheia Distro Config',
      version: '1.0',
      exportedAt: new Date().toISOString(),
      kernel: cfg,
      plugins,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'open-aletheia.config.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function importConfig(jsonText) {
    const j = JSON.parse(jsonText);
    if (j.kernel) setCfg(j.kernel);
    if (Array.isArray(j.plugins)) setUserPlugins(j.plugins);
    return true;
  }

  async function handleCommand(text) {
    const t = String(text || '').trim();
    if (!t.startsWith('/')) return null;
    const sp = t.indexOf(' ');
    const cmd = (sp < 0 ? t : t.slice(0, sp)).toLowerCase();
    const args = sp < 0 ? '' : t.slice(sp + 1).trim();

    if (cmd === '/help') {
      const plugs = allPlugins().filter(p => p.enabled !== false && p.command);
      const lines = [
        'Open Aletheia 内核指令：',
        '/kernel — 查看当前内核、模型、模块与记忆状态',
        '/mod <模块名> <on|off> — 动态启停模块（charter / polish / mind / proactive / briefing / reactions）',
        '/temp <0~2|auto> — 调整采样温度',
        '/prompt <指令|clear> — 查看、追加或清空自定义系统指令',
        '/mem [关键词] — 检索本地记忆',
        '/export — 导出 open-aletheia.config.json 发行版配置',
      ];
      if (plugs.length) {
        lines.push('', '已加载插件指令：');
        for (const p of plugs) lines.push(`${p.command} — ${p.name}${p.desc ? '：' + p.desc : ''}`);
      }
      return { handled: true, reply: lines.join('\n') };
    }

    if (cmd === '/kernel') {
      const cfg = getCfg();
      const api = (global.ApiCfg && global.ApiCfg.get()) || {};
      const mems = readMemList();
      const plugs = allPlugins();
      const mods = Object.entries(cfg.modules).map(([k, v]) => `${k}=${v ? 'ON' : 'OFF'}`).join(', ');
      const reply = [
        `Open Aletheia Kernel · v3.1-oss`,
        `Provider: ${api.provider || 'deepseek'} | Model: ${api.model || 'deepseek-chat'}`,
        `Prompt Mode: ${cfg.promptMode} | Temperature: ${cfg.temperature == null ? 'auto' : cfg.temperature} | MaxTokens: ${cfg.maxTokens || 'auto'}`,
        `Modules: ${mods}`,
        `Plugins: ${plugs.filter(p => p.enabled !== false).length}/${plugs.length} active`,
        `Memories: ${mems.length} entries`,
      ].join('\n');
      return { handled: true, reply };
    }

    if (cmd === '/mod') {
      const [name, state] = args.split(/\s+/);
      const cfg = getCfg();
      if (!name || !(name in cfg.modules)) {
        return { handled: true, reply: '可用模块：' + Object.keys(cfg.modules).join(', ') + '\n用法：/mod polish off' };
      }
      const on = state ? !/^(off|0|false)$/i.test(state) : !cfg.modules[name];
      setCfg({ modules: { [name]: on } });
      return { handled: true, reply: `模块 ${name} 已设为 ${on ? 'ON' : 'OFF'}` };
    }

    if (cmd === '/temp') {
      if (!args || args === 'auto') { setCfg({ temperature: null }); return { handled: true, reply: '温度已恢复为模型默认 (auto)' }; }
      const v = Number(args);
      if (!Number.isFinite(v) || v < 0 || v > 2) return { handled: true, reply: '请输入 0 到 2 之间的数值，例如 /temp 0.7' };
      setCfg({ temperature: v });
      return { handled: true, reply: `采样温度已设为 ${v}` };
    }

    if (cmd === '/prompt') {
      const cfg = getCfg();
      if (!args) return { handled: true, reply: cfg.systemPrompt ? `当前内核指令（${cfg.promptMode}）：\n${cfg.systemPrompt}` : '当前未设置自定义内核指令。用法：/prompt <指令内容> 或 /prompt clear' };
      if (args === 'clear') { setCfg({ systemPrompt: '' }); return { handled: true, reply: '已清空自定义内核指令' }; }
      setCfg({ systemPrompt: args });
      return { handled: true, reply: '已更新内核系统指令：\n' + args };
    }

    if (cmd === '/mem') {
      const mems = readMemList();
      const hits = args ? mems.filter(m => JSON.stringify(m).toLowerCase().includes(args.toLowerCase())) : mems.slice(-10);
      if (!hits.length) return { handled: true, reply: args ? `未找到包含「${args}」的记忆` : '本地记忆库为空' };
      const lines = hits.slice(0, 15).map((m, i) => `${i + 1}. ${typeof m === 'string' ? m : (m.t || m.text || m.k || JSON.stringify(m))}`);
      return { handled: true, reply: `记忆检索（共 ${mems.length} 条，显示 ${lines.length} 条）：\n` + lines.join('\n') };
    }

    if (cmd === '/export') {
      exportConfig();
      return { handled: true, reply: '已导出 open-aletheia.config.json' };
    }

    // Match user/disk plugins
    const plug = allPlugins().find(p => p.enabled !== false && p.command && p.command.toLowerCase() === cmd);
    if (!plug) return null;

    if (plug.type === 'webhook' && plug.webhookUrl) {
      try {
        const r = await fetch(plug.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd, args, timestamp: Date.now() }),
        });
        const txt = await r.text();
        return { handled: true, reply: `[${plug.name}]\n${txt.slice(0, 2000)}` };
      } catch (e) {
        return { handled: true, reply: `[${plug.name}] Webhook 调用失败：${e.message}` };
      }
    }

    if (plug.type === 'script' && plug.script) {
      try {
        const fn = new Function('ctx', plug.script);
        const res = await fn({ hook: 'command', command: cmd, args, kernel: global.OpenKernel });
        if (typeof res === 'string') return { handled: true, reply: res };
        if (res && typeof res === 'object') return res;
      } catch (e) {
        return { handled: true, reply: `[${plug.name}] 脚本错误：${e.message}` };
      }
    }

    if (plug.template) {
      const expanded = String(plug.template).replace(/\{\{\s*args\s*\}\}/g, args || '');
      return { handled: false, prompt: expanded };
    }
    return null;
  }

  global.OpenKernel = {
    getCfg, setCfg, modOn,
    allPlugins, getUserPlugins, upsertPlugin, removePlugin, togglePlugin, syncServerPlugins,
    transformPayload, handleCommand,
    readMemList, saveMemList,
    exportConfig, importConfig,
  };

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('DOMContentLoaded', () => { syncServerPlugins(); });
  }
})(typeof window !== 'undefined' ? window : globalThis);

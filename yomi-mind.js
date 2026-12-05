

(function (root) {
  'use strict';
  const PROTOCOL = 'yomi.mind/1';

  const CAPS = ['chat', 'zh', 'json', 'tools', 'reasoning', 'long', 'vision', 'persona', 'safety'];
  const TASKS = {
    talk:    { need: ['chat', 'zh', 'safety'],  zh: '倾谈 / 陪伴对话' },
    summary: { need: ['chat', 'zh', 'json'],    zh: '小结与结构化抽取' },
    reason:  { need: ['chat', 'reasoning'],     zh: '多步推理' },
    tool:    { need: ['chat', 'json', 'tools'], zh: '工具调用与跨应用操作' },
    quick:   { need: ['chat'],                  zh: '短小的辅助判断' },
    judge:   { need: ['chat', 'json'],          zh: '复审与评分' },
    persona: { need: ['chat', 'zh', 'persona'], zh: '以固定人格说话（Aletheia）' }
  };
  const ROLES = ['off', 'shadow', 'primary', 'tasks'];

  function selfSpec(env) {
    env = env || {};
    const g = k => String(env[k] || '').trim();
    const base = g('YOMI_MIND_BASE_URL').replace(/\/+$/, ''), model = g('YOMI_MIND_MODEL');
    if (!base || !model || !/^https?:\/\//.test(base)) return null;
    const roleRaw = g('YOMI_MIND_ROLE') || 'shadow';
    let role = roleRaw, tasks = null;
    if (/^tasks:/.test(roleRaw)) { role = 'tasks'; tasks = roleRaw.slice(6).split(',').map(s => s.trim()).filter(t => TASKS[t]); }
    if (!ROLES.includes(role)) role = 'shadow';
    const caps = (g('YOMI_MIND_CAPS') || 'chat,zh,json,persona,safety').split(',').map(s => s.trim()).filter(c => CAPS.includes(c));
    const rate = Number(g('YOMI_MIND_SHADOW_RATE'));
    return { name: g('YOMI_MIND_NAME') || 'Yomi Mind', base, model, key: g('YOMI_MIND_API_KEY'), role, tasks, caps, shadowRate: Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : 0.2 };
  }
  const canDo = (caps, task) => !!TASKS[task] && TASKS[task].need.every(c => caps.includes(c));

  function route(task, current, self, opt) {
    opt = opt || {};
    const chain = (current || []).filter(c => !c.caps || canDo(c.caps, task));
    if (!self || self.role === 'off' || !canDo(self.caps, task)) return { chain: chain.length ? chain : (current || []), shadow: null };
    const mine = { id: 'self', self: true, caps: self.caps };
    const lead = self.role === 'primary' || (self.role === 'tasks' && (self.tasks || []).includes(task));
    if (lead) return { chain: [mine].concat(chain), shadow: null };
    const roll = typeof opt.rand === 'number' ? opt.rand : Math.random();
    return { chain, shadow: self.role === 'shadow' && roll < self.shadowRate ? mine : null };
  }

  function compare(a, b, guard) {
    const m = (t, ms) => ({ len: String(t || '').length, ms: ms || 0, flags: guard ? guard(String(t || '')) : [] });
    const A = m(a.text, a.ms), B = m(b.text, b.ms);
    return { at: Date.now(), task: a.task || b.task || null, cur: A, self: B, selfBetter: B.flags.length < A.flags.length ? 1 : B.flags.length > A.flags.length ? -1 : 0 };
  }

  function verdict(records, min) {
    const R = (records || []).filter(r => r && r.cur && r.self); min = min || 50;
    if (R.length < min) return { ready: false, n: R.length, why: '样本不足（' + R.length + ' / ' + min + '）' };
    const rate = k => R.filter(r => r[k].flags.length).length / R.length;
    const slow = R.filter(r => r.self.ms > r.cur.ms * 2).length / R.length;
    const ok = rate('self') <= rate('cur') && slow < 0.3;
    return { ready: ok, n: R.length, flagCur: +rate('cur').toFixed(3), flagSelf: +rate('self').toFixed(3), slow: +slow.toFixed(3), why: ok ? '可切换为主用' : rate('self') > rate('cur') ? '自有模型触发输出闸更多' : '自有模型明显更慢' };
  }

  const RISK = ['read', 'write', 'send'];
  function defineTool(t) {
    if (!t || !/^[a-z][a-z0-9_.]{1,40}$/.test(t.name || '')) throw new Error('tool name');
    if (!RISK.includes(t.risk)) throw new Error('tool risk');
    return Object.freeze({ name: t.name, desc: String(t.desc || '').slice(0, 200), params: t.params || { type: 'object', properties: {} }, risk: t.risk, confirm: t.risk !== 'read' || t.confirm === true, app: t.app || null, run: t.run });
  }

  function checkArgs(schema, v, path) {
    path = path || 'args'; const errs = [];
    const T = schema && schema.type;
    const typeOf = x => Array.isArray(x) ? 'array' : x === null ? 'null' : Number.isInteger(x) ? 'integer' : typeof x;
    if (T && !(typeOf(v) === T || (T === 'number' && typeOf(v) === 'integer'))) { errs.push(path + ' 应为 ' + T); return errs; }
    if (schema.enum && !schema.enum.includes(v)) errs.push(path + ' 不在可选值内');
    if (typeof v === 'number') { if (schema.minimum != null && v < schema.minimum) errs.push(path + ' 过小'); if (schema.maximum != null && v > schema.maximum) errs.push(path + ' 过大'); }
    if (typeof v === 'string') { if (schema.maxLength != null && v.length > schema.maxLength) errs.push(path + ' 过长'); if (schema.pattern && !new RegExp(schema.pattern).test(v)) errs.push(path + ' 格式不符'); }
    if (T === 'object' && v) {
      for (const k of schema.required || []) if (v[k] === undefined) errs.push(path + '.' + k + ' 缺失');
      for (const [k, s] of Object.entries(schema.properties || {})) if (v[k] !== undefined) errs.push(...checkArgs(s, v[k], path + '.' + k));
      if (schema.additionalProperties === false) for (const k of Object.keys(v)) if (!(schema.properties || {})[k]) errs.push(path + '.' + k + ' 不被接受');
    }
    if (T === 'array' && schema.items) v.forEach((x, i) => errs.push(...checkArgs(schema.items, x, path + '[' + i + ']')));
    return errs;
  }
  const toolText = tools => tools.map(t => '- ' + t.name + '（' + { read: '只读', write: '修改，需确认', send: '对外发送，需确认' }[t.risk] + '）：' + t.desc + ' 参数：' + JSON.stringify(t.params)).join('\n');

  function pickJSON(s) {
    s = String(s || ''); const m = s.match(/```(?:json)?\s*([\s\S]*?)```/); if (m) s = m[1];
    const i = s.indexOf('{'), j = s.lastIndexOf('}'); if (i < 0 || j <= i) return null;
    try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { return null; }
  }

  async function agent(o) {
    const tools = o.tools || [], max = Math.min(o.maxSteps || 4, 8), log = [];
    const sys = '你可以分几步完成任务。每一步只输出一个 JSON 对象，不要输出别的内容：\n'
      + '调用工具：{"tool":"工具名","args":{参数}}\n完成时：{"final":"给用户的回答"}\n'
      + '可用工具：\n' + toolText(tools) + '\n规则：只使用列出的工具；参数不确定时先问用户（用 final 提问）；修改与对外发送类工具会先征得用户确认，被拒绝时不要换个方式绕过。';
    const msgs = [{ role: 'system', content: sys }].concat(o.messages || []);
    for (let step = 0; step < max; step++) {
      const raw = await o.ask(msgs), j = pickJSON(raw);
      if (!j) { log.push({ step, kind: 'text' }); return { final: String(raw || '').trim(), steps: log }; }
      if (typeof j.final === 'string') { log.push({ step, kind: 'final' }); return { final: j.final, steps: log }; }
      const t = tools.find(x => x.name === j.tool);
      let obs;
      if (!t) obs = { error: '没有这个工具：' + j.tool };
      else {
        const errs = checkArgs(t.params, j.args || {});
        if (errs.length) obs = { error: '参数有误：' + errs.join('；') };
        else if (t.confirm && !(o.confirm && await o.confirm(t, j.args || {}))) obs = { error: '用户未同意执行 ' + t.name };
        else { try { obs = { ok: true, result: await t.run(j.args || {}) }; } catch (e) { obs = { error: '执行失败：' + String(e && e.message || e).slice(0, 120) }; } }
      }
      log.push({ step, kind: 'tool', tool: j.tool, ok: !!obs.ok });
      if (o.onStep) o.onStep(log[log.length - 1]);
      msgs.push({ role: 'assistant', content: JSON.stringify({ tool: j.tool, args: j.args || {} }) }, { role: 'user', content: '工具结果：' + JSON.stringify(obs).slice(0, 2000) });
    }
    return { final: null, steps: log, stopped: 'max_steps' };
  }

  const SLOTS = {
    vision:    { v: 1, need: ['describe'],          zh: '看图（describe(image, prompt) → 文本）' },
    speech:    { v: 1, need: ['listen', 'speak'],   zh: '语音（listen() → 文本；speak(文本)）' },
    ondevice:  { v: 1, need: ['ready', 'complete'], zh: '端侧模型（WebGPU 等；ready() → 布尔；complete(messages) → 文本）' },
    retrieval: { v: 1, need: ['search'],            zh: '检索（search(问题, k) → [{text, src}]）' },
    memory:    { v: 1, need: ['put', 'recall'],     zh: '长期记忆（put(记录)；recall(问题, k) → 记录）' },
    planner:   { v: 1, need: ['plan'],              zh: '规划（plan(目标, 上下文) → 步骤）' }
  };
  const _ext = {};
  function register(slot, impl, meta) {
    const S = SLOTS[slot]; if (!S) throw new Error('unknown slot ' + slot);
    const miss = S.need.filter(k => !impl || typeof impl[k] !== 'function'); if (miss.length) throw new Error(slot + ' 缺少方法：' + miss.join('、'));
    const v = (meta && meta.v) || 1; if (v !== S.v) throw new Error(slot + ' 接口版本不符：需要 v' + S.v);
    _ext[slot] = { impl, name: (meta && meta.name) || slot, v };
    return true;
  }
  const ext = slot => (_ext[slot] && _ext[slot].impl) || null;

  function manifest(app, o) {
    o = o || {};
    const self = o.self || null;
    return {
      protocol: PROTOCOL, app, version: o.version || null,
      tasks: Object.fromEntries(Object.entries(TASKS).map(([k, t]) => [k, { zh: t.zh, need: t.need }])),
      models: { current: o.current || [], self: self ? { name: self.name, role: self.role, tasks: self.tasks, caps: self.caps } : null },
      tools: (o.tools || []).map(t => ({ name: t.name, desc: t.desc, risk: t.risk, confirm: t.confirm, params: t.params })),
      slots: Object.fromEntries(Object.entries(SLOTS).map(([k, s]) => [k, { v: s.v, need: s.need, zh: s.zh, registered: !!_ext[k] }])),
      env: ['YOMI_MIND_BASE_URL', 'YOMI_MIND_MODEL', 'YOMI_MIND_API_KEY', 'YOMI_MIND_ROLE', 'YOMI_MIND_CAPS', 'YOMI_MIND_NAME', 'YOMI_MIND_SHADOW_RATE']
    };
  }

  const api = { PROTOCOL, CAPS, TASKS, ROLES, SLOTS, selfSpec, canDo, route, compare, verdict, defineTool, checkArgs, toolText, pickJSON, agent, register, ext, manifest };
  root.YomiMind = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

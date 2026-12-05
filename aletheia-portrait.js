/* =========================================================
   ██ Portrait · 用户画像（2026-11-29）██
   ---------------------------------------------------------
   把他说过的事（住在哪、是哪里人、喜欢什么、在忙什么）和从聊天时间里看得出的习惯，整理成一张立体的画像，
   用来把事情办得更贴他：推荐按他的口味和所在城市、提醒按他的作息、说话按他习惯的方式。
   · 来源只有两种：他亲口说过的（底层记忆里来源为他本人的那些），和本机从聊天时间统计出来的习惯；
     由多条记录推断出来的单独标「推断」，只作参考。
   · 不推断健康、性取向、宗教、政治立场、民族、收入财务这几类，除非他亲口说过；
   · 他可以在设置里看每一条、删掉任何一条（删掉的不会再被整理回来），也可以整体关闭；
   · 数据存在本机（dl.portrait），随账号分开、随同步走；整理时用他自己的记忆调用一次模型，不发给第三方。
========================================================= */
'use strict';
const Portrait = (function () {
  const K = 'dl.portrait', DAY = 864e5;
  const CATS = ['基本情况', '作息', '饮食与口味', '兴趣与审美', '生活习惯', '工作与学习', '人际与家庭', '沟通方式', '近期关注', '在意与避讳'];
  const SENSITIVE = /(抑郁|焦虑症|双相|疾病|病史|确诊|服药|同性恋|异性恋|双性恋|性取向|宗教|信仰|佛教|基督|伊斯兰|党员|政治立场|民族|收入|工资|存款|负债|贷款)/;
  const st = () => (typeof Store !== 'undefined' ? Store : localStorage);
  let S = { v: 1, on: true, at: 0, basis: 0, items: [], summary: '', removed: [], habits: [], busy: false };
  try { const j = JSON.parse(st().getItem(K) || 'null'); if (j && Array.isArray(j.items)) S = { ...S, ...j, busy: false }; } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');}
  const save = () => { try { const { busy, ...rest } = S; st().setItem(K, JSON.stringify(rest)); } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');} };
  const hash = t => { let h = 0; const s = String(t || '').replace(/\s/g, ''); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return String(h >>> 0); };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ── 习惯：只看他发消息的时间和样子（不看内容），至少 30 条才说 ── */
  function habits(now) {
    now = now || Date.now();
    const msgs = (typeof chat !== 'undefined' && Array.isArray(chat) ? chat : []).filter(m => m && m.role === 'user' && m.ts && now - m.ts < 60 * DAY && !m.callLog);
    if (msgs.length < 30) return [];
    const out = [], hours = new Array(24).fill(0);
    for (const m of msgs) hours[new Date(m.ts).getHours()]++;
    /* 最活跃的连续三小时 */
    let best = 0, bh = 0; for (let h = 0; h < 24; h++) { const s = hours[h] + hours[(h + 1) % 24] + hours[(h + 2) % 24]; if (s > best) { best = s; bh = h; } }
    const share = best / msgs.length;
    if (share >= 0.3) {
      /* 三小时窗口里收紧到真有消息的那几个小时 */
      let a = 0, b = 2; while (a < 2 && !hours[(bh + a) % 24]) a++; while (b > a && !hours[(bh + b) % 24]) b--;
      out.push({ cat: '作息', text: '多在 ' + String((bh + a) % 24).padStart(2, '0') + ':00–' + String((bh + b + 1) % 24).padStart(2, '0') + ':00 聊天', basis: 'habit', ev: best });
    }
    const late = msgs.filter(m => { const h = new Date(m.ts).getHours(); return h >= 0 && h < 4; }).length;
    if (late / msgs.length >= 0.15) out.push({ cat: '作息', text: '常在凌晨 0 点到 4 点之间还醒着', basis: 'habit', ev: late });
    const early = msgs.filter(m => { const h = new Date(m.ts).getHours(); return h >= 5 && h < 8; }).length;
    if (early / msgs.length >= 0.12) out.push({ cat: '作息', text: '早上 5 点到 8 点之间就会来聊天', basis: 'habit', ev: early });
    const wk = msgs.filter(m => { const d = new Date(m.ts).getDay(); return d === 0 || d === 6; }).length;
    if (wk / msgs.length >= 0.45) out.push({ cat: '生活习惯', text: '周末聊得比工作日多', basis: 'habit', ev: wk });
    const lens = msgs.map(m => Array.from(String(m.content || '')).length).sort((a, b) => a - b), mid = lens[Math.floor(lens.length / 2)] || 0;
    if (mid && mid <= 8) out.push({ cat: '沟通方式', text: '习惯短句，一次说一点', basis: 'habit', ev: msgs.length });
    else if (mid >= 40) out.push({ cat: '沟通方式', text: '习惯一次把话说完整，消息偏长', basis: 'habit', ev: msgs.length });
    const emo = msgs.filter(m => /\p{Extended_Pictographic}/u.test(String(m.content || ''))).length;
    if (emo / msgs.length >= 0.25) out.push({ cat: '沟通方式', text: '聊天时常用表情符号', basis: 'habit', ev: emo });
    return out;
  }

  /* ── 他说过的事：底层记忆里关于他的、仍然有效的那些 ── */
  function facts() {
    try {
      if (typeof CORE === 'undefined' || !CORE) return [];
      return CORE.Codex.all('memory', m => m.status === 'active' && (m.subject || 'user') === 'user' && m.layer !== 'autobio' && m.text)
        .sort((a, b) => (b.importance || 0) - (a.importance || 0) || (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 160)
        .map(m => ({ id: m.id, text: String(m.text).slice(0, 160), stated: /^user_/.test(String(m.src && m.src.kind || '')) || ['stated', 'corrected', 'confirmed'].includes(m.kind), at: m.updatedAt || m.createdAt || 0 }));
    } catch (e) { return []; }
  }

  /* ── 没有模型可用时：按关键词归类（只收他亲口说过的） ── */
  const RULES = [['基本情况', /住在|家在|老家|是.{0,6}人|出生|今年.{0,3}岁|在.{0,10}(上学|读|工作|上班)|专业|职业/], ['作息', /起床|睡觉|熬夜|早睡|午睡|作息|通勤|上班时间|下班/],
    ['饮食与口味', /爱吃|喜欢吃|不吃|口味|咖啡|茶|辣|甜|忌口|外卖/], ['兴趣与审美', /喜欢|爱好|爱看|爱听|摄影|音乐|电影|游戏|小说|画/], ['工作与学习', /项目|考试|论文|课程|实习|工作|学习|开发/],
    ['人际与家庭', /妈妈|爸爸|父母|女朋友|男朋友|老婆|老公|室友|同学|同事|朋友|猫|狗/], ['在意与避讳', /讨厌|受不了|不喜欢|别|害怕|在意/]];
  function ruleItems(fs) {
    const out = [];
    for (const f of fs) { if (!f.stated || SENSITIVE.test(f.text)) continue; const r = RULES.find(([, re]) => re.test(f.text)); if (r) out.push({ cat: r[0], text: f.text.slice(0, 40), basis: 'stated', ev: 1 }); }
    return out.slice(0, 30);
  }

  function clean(list) {
    const seen = new Set(), removed = new Set(S.removed || []), out = [];
    for (const x of list || []) {
      const cat = CATS.includes(x.cat) ? x.cat : '', text = String(x.text || '').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!cat || text.length < 2 || removed.has(hash(text)) || seen.has(text)) continue;
      const basis = ['stated', 'habit', 'inferred'].includes(x.basis) ? x.basis : 'inferred';
      if (basis !== 'stated' && SENSITIVE.test(text)) continue;   /* 敏感类只收他亲口说过的 */
      seen.add(text); out.push({ id: hash(cat + text), cat, text, basis, ev: Math.max(1, Number(x.ev) || (Array.isArray(x.ev) ? x.ev.length : 1)), at: Date.now() });
    }
    return out.slice(0, 40);
  }

  /* ── 整理：用他的记忆调用一次模型；失败就按规则 ── */
  async function refresh(force) {
    if (S.busy) return false;
    const fs = facts(), hb = habits();
    if (!force && fs.length < 3 && !hb.length) return false;
    S.busy = true; paint();
    try {
      let items = null, summary = '';
      try {
        if (typeof API !== 'undefined' && API.ready && API.ready() && typeof dsPost === 'function' && fs.length) {
          const sys = '你在为一位用户整理「用户画像」，用来让陪他聊天的助手把事情办得更贴他。只根据下面列出的记录和习惯统计，不凭常识补，不编。\n'
            + '分类只能用：' + CATS.join('、') + '。\n'
            + '每条写清一件事，书面、简洁，不超过 30 字，不写评价和夸奖。basis 只能是 stated（他亲口说过，对应编号的记录写着）、habit（直接用给出的习惯统计）、inferred（由至少两条记录合理推断，ev 至少两个编号）。\n'
            + '不推断健康状况、性取向、宗教信仰、政治立场、民族、收入财务；这些只有他亲口说过才写，basis 为 stated。互相矛盾时以较新的记录为准。最多 36 条。\n'
            + '只输出 JSON：{"items":[{"cat":"分类","text":"内容","basis":"stated|habit|inferred","ev":[编号]}],"summary":"两三句的整体印象"}';
          const user = '记录（编号. 内容〔来源〕）：\n' + fs.map((f, i) => (i + 1) + '. ' + f.text + (f.stated ? '〔他说的〕' : '〔推断的记忆〕')).join('\n')
            + '\n\n习惯统计：\n' + (hb.length ? hb.map(h => '· ' + h.cat + '：' + h.text).join('\n') : '（不足 30 条消息，暂无）');
          const r = await dsPost('chat', { stream: false, temperature: 0.3, max_tokens: 1800, messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] }, { timeout: 45000 });
          if (r && r.ok) {
            const j = await r.json(); const txt = String(j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content || '');
            const m = txt.match(/\{[\s\S]*\}/); const o = m ? JSON.parse(m[0]) : null;
            if (o && Array.isArray(o.items)) {
              items = o.items.map(x => ({ ...x, basis: x.basis === 'stated' && Array.isArray(x.ev) && x.ev.some(n => fs[n - 1] && !fs[n - 1].stated) ? 'inferred' : x.basis }));
              summary = String(o.summary || '').slice(0, 160);
            }
          }
        }
      } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');}
      if (!items) items = ruleItems(fs);
      S.items = clean([...hb, ...items.filter(x => x.basis !== 'habit')]);
      if (summary) S.summary = summary;
      S.at = Date.now(); S.basis = fs.length; save();
      return true;
    } finally { S.busy = false; paint(); }
  }
  /* 每天最多自动整理一次，记忆多了 3 条以上才整理 */
  function maybe() {
    if (!S.on) return;
    let n = 0; try { n = facts().length; } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');}
    if ((Date.now() - (S.at || 0) > 20 * 3600e3 && n - (S.basis || 0) >= 3) || (!S.at && n >= 3)) refresh(false).catch(() => {});
  }
  function remove(id) {
    const x = S.items.find(i => i.id === id); if (!x) return;
    S.removed = [...(S.removed || []), hash(x.text)].slice(-200);
    S.items = S.items.filter(i => i.id !== id); save(); paint();
  }
  function setOn(v) { S.on = !!v; save(); paint(); }

  /* ── 进提示：只放和服务有关的事实，紧凑 ── */
  function block() {
    if (!S.on || !S.items.length) return '';
    const by = {}; for (const x of S.items) (by[x.cat] = by[x.cat] || []).push(x.text + (x.basis === 'inferred' ? '（推断）' : ''));
    let s = CATS.filter(c => by[c]).map(c => c + '：' + by[c].join('；')).join('\n');
    if (s.length > 900) s = s.slice(0, 900) + '…';
    return '\n【用户画像（你整理的他的样子，用来把事情办得更贴他：推荐、提醒、安排按他的口味、城市和作息来；不报告，不说「根据你的画像」；标「推断」的只作参考，他最新说的为准）】\n' + s;
  }

  /* ── 设置页 ── */
  let host = null;
  function mount(el) { host = el; paint(); }
  function paint() {
    if (!host) return;
    const by = {}; for (const x of S.items) (by[x.cat] = by[x.cat] || []).push(x);
    const label = { stated: '你说过', habit: '聊天习惯', inferred: '推断' };
    const when = S.at ? new Date(S.at).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
    host.innerHTML = '<div class="sp-row"><div class="sw-lab"><span>在回复中参考用户画像</span><span class="sub2">推荐、提醒和安排会按画像里的口味、城市与作息来</span></div><label class="sw"><input type="checkbox" id="ptOn" aria-label="在回复中参考用户画像"' + (S.on ? ' checked' : '') + '><span class="track"></span><span class="thumb"></span></label></div>'
      + (S.summary ? '<div class="pt-sum">' + esc(S.summary) + '</div>' : '')
      + (S.items.length ? CATS.filter(c => by[c]).map(c => '<div class="pt-cat"><div class="pt-h">' + esc(c) + '</div>' + by[c].map(x => '<div class="pt-item"><span class="pt-t">' + esc(x.text) + '</span><span class="pt-b pt-' + x.basis + '">' + label[x.basis] + '</span><button type="button" class="pt-x" data-pt="' + esc(x.id) + '" aria-label="删除这一条">×</button></div>').join('') + '</div>').join('')
        : '<div class="pt-empty">' + (S.busy ? '正在整理…' : '还没有足够的信息。聊得多了，她会根据你说过的事和聊天习惯整理出来。') + '</div>')
      + '<div class="pt-foot"><button type="button" class="pt-btn" id="ptRe"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '正在整理…' : '重新整理') + '</button><span class="sub2">' + (when ? '上次整理：' + esc(when) + '。' : '') + '删掉的条目不会再被整理回来。</span></div>';
    const on = host.querySelector('#ptOn'); if (on) on.onchange = () => setOn(on.checked);
    const re = host.querySelector('#ptRe'); if (re) re.onclick = () => { refresh(true).catch(() => {}); };
    host.querySelectorAll('[data-pt]').forEach(b => { b.onclick = () => remove(b.getAttribute('data-pt')); });
  }
  (globalThis.AletheiaTimers?.setTimeout || setTimeout)(() => { try { maybe(); } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');} }, 25000);
  return { block, refresh, maybe, remove, setOn, mount, habits, get state() { return S; }, CATS, _test: { clean, ruleItems, hash } };
})();

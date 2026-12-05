/* ════════════════════════════════════════════════════════════════════
   yomi.health/1 · Prism → Yomi Chat → Aletheia 共用的健康摘要协议
   ────────────────────────────────────────────────────────────────────
   三个应用各放一份同样的文件（改动时三处一起换）。它只做四件事：
     1. normalize()  把收到的摘要清洗成固定形状：未知字段丢掉、数字夹紧、过期作废
     2. encode/decode 摘要 ⇄ 一段可以放进链接 hash 或粘贴的文本（YH1.xxxx）
     3. guidance()   由摘要推出「对话该怎么调」：语气、长度、节奏、要避开什么
     4. promptBlock() 把 guidance 写成给模型看的一段中文
   规则写死在这里而不是交给模型自己读分数，是为了三边行为一致、可测试。

   隐私边界（与 Prism 3.0 的分层载荷一致）：
   · 创伤、性心理两个模块永远不进摘要；逐题作答永远不进；
   · 安全状态只传「有没有、轻重」，不传具体答了什么；
   · 摘要 14 天后自动作废；接收方必须提供一键删除。
   ════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';
  const V = 1, PREFIX = 'YH1.', TTL = 14 * 864e5;
  const DOMAINS = [
    { id: 'mind',     name: '心境', en: 'Mind' },
    { id: 'sleep',    name: '睡眠', en: 'Sleep' },
    { id: 'stress',   name: '压力', en: 'Stress' },
    { id: 'body',     name: '身体', en: 'Body' },
    { id: 'vitality', name: '活力', en: 'Vitality' },
    { id: 'social',   name: '联结', en: 'Social' }
  ];
  const DOMAIN_IDS = DOMAINS.map(d => d.id);
  const NEVER = new Set(['trauma', 'sexual']);
  const LEVELS = ['good', 'fair', 'low', 'concern'];
  const REST = { sick: '病中休养', period: '经期', exam: '考试或集中工作期', grief: '情绪低谷期', rest: '主动休息', travel: '出行期间' };
  /* 情绪词表（Prism 打卡的四个象限；Aletheia 代拟打卡草稿时只能从这里选词） */
  const MOOD = {
    hu: ['焦躁', '恼火', '紧绷', '慌乱', '憋屈', '委屈', '心急', '不安', '烦乱', '气闷', '惶惶', '愤懑'],
    hp: ['雀跃', '带劲', '畅快', '欢喜', '振奋', '期待', '得意', '投入', '踌躇满志', '兴冲冲', '骄傲', '有盼头'],
    lu: ['低落', '怅然', '疲惫', '空落', '失望', '孤单', '沮丧', '无力', '麻木', '郁郁', '倦怠', '心灰'],
    lp: ['平静', '安心', '释然', '惬意', '满足', '松弛', '自在', '踏实', '温暖', '知足', '恬淡', '舒坦']
  };
  const quadOfWord = w => Object.keys(MOOD).find(q => MOOD[q].includes(w)) || null;
  /* 倾谈小结（Prism 倾谈结束后生成，用户同意后经 Yomi 账号交给 Aletheia）
     只保留议题、感受、结论与下一步的概括，不含逐字记录；创伤与性方面的细节、伤害方式一律不进入小结（生成端已约束，这里再按长度与字段收紧） */
  const txt = (x, n) => String(x == null ? '' : x).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const arr = (a, k, n) => (Array.isArray(a) ? a : []).map(x => txt(x, n)).filter(Boolean).slice(0, k);
  function talkNote(o) {
    if (!o || typeof o !== 'object') return null;
    const at = Number(o.at); if (!(at > 0) || Date.now() - at > TTL || at > Date.now() + 864e5) return null;
    const out = { v: 1, id: txt(o.id, 24) || String(at), at, title: txt(o.title, 24), topics: arr(o.topics, 4, 24), felt: txt(o.felt, 90), insights: arr(o.insights, 4, 90), next: arr(o.next, 3, 60), turns: Math.max(0, Math.min(200, Math.round(Number(o.turns) || 0))) };
    if (o.mood && quadOfWord(String(o.mood))) out.mood = String(o.mood);
    if (o.safety === true) out.safety = true;
    if (!out.title && !out.topics.length && !out.insights.length) return null;
    return out;
  }
  function talkBlock(note, opts) {
    const n = talkNote(note); if (!n) return '';
    opts = opts || {};
    const L = ['【他在 Prism 倾谈里谈过的事（' + ago(n.at, opts.now) + '，他同意交给你；是概括，不是原话）】'];
    if (n.title) L.push('主题：' + n.title + (n.topics.length ? '（' + n.topics.join('、') + '）' : ''));
    if (n.felt) L.push('当时的感受：' + n.felt);
    if (n.insights.length) L.push('谈出来的结论：' + n.insights.join('；'));
    if (n.next.length) L.push('他打算试的：' + n.next.join('；'));
    if (n.safety) L.push('这次倾谈里出现过需要留意的安全信号：语气更稳，留意他的状态，需要时按所在地提供可靠的求助途径。');
    L.push(opts.who === 'companion'
      ? '你不是他的咨询师，是陪着他的人。像一个知道这件事的朋友那样接着关心：顺着他得出的结论鼓励他，问问打算试的事做得怎样，他想说就陪他说，不想说就不追；别复述小结、别说「我看到了你的倾谈记录」，他问起再如实说是他同意 Prism 同步过来的。不重新分析、不推翻他的结论，也不替咨询过程下评语。'
      : '据此接着关心他，不复述、不重新分析。');
    return L.join('\n');
  }
  /* 打卡草稿（其他应用代拟、由本人在 Prism 核对后保存）：只认词表里的词，其余字段夹到合法范围 */
  function draft(o) {
    if (!o || typeof o !== 'object') return null;
    const q = quadOfWord(String(o.word || '')); if (!q) return null;
    const out = { word: o.word, p: q[1] === 'p' ? 0.5 : -0.5, e: q[0] === 'h' ? 0.5 : -0.5 };
    const st = Math.round(Number(o.stress)); if (st >= 1 && st <= 5) out.stress = st;
    const sl = Math.round(Number(o.sleepH) * 2) / 2; if (o.sleepH != null && sl >= 0 && sl <= 14) out.sleepH = sl;
    return out;
  }
  const levelOf = s => s == null ? null : s >= 70 ? 'good' : s >= 50 ? 'fair' : s >= 30 ? 'low' : 'concern';

  const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };
  const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : null;
  const ts = v => { const n = Number(v); return Number.isFinite(n) && n > 1.5e12 && n < 4e12 ? Math.round(n) : null; };

  /* ── 清洗：不认识的字段一律丢掉，过期返回 null ── */
  function normalize(o, now) {
    now = now || Date.now();
    if (!o || typeof o !== 'object' || o.v !== V) return null;
    const at = ts(o.at); if (!at || at > now + 5 * 60e3) return null;
    const exp = Math.min(ts(o.exp) || at + TTL, at + TTL);
    if (exp < now) return null;
    const out = { v: V, src: str(o.src, 20) || 'prism', at, exp, detail: o.detail === 'scores' ? 'scores' : 'summary', age: o.age === 'youth' ? 'youth' : o.age === 'adult' ? 'adult' : null, domains: {} };
    const d = o.domains && typeof o.domains === 'object' ? o.domains : {};
    for (const id of DOMAIN_IDS) {
      const x = d[id]; if (!x || typeof x !== 'object') continue;
      const s = num(x.s, 0, 100);
      out.domains[id] = { s: s == null ? null : Math.round(s), lv: LEVELS.includes(x.lv) ? x.lv : levelOf(s), conf: num(x.conf, 0, 1), from: Array.isArray(x.from) ? x.from.filter(f => typeof f === 'string').slice(0, 6).map(f => f.slice(0, 24)) : [] };
    }
    if (Array.isArray(o.scales)) {
      out.scales = o.scales.filter(x => x && typeof x.id === 'string' && !NEVER.has(x.id)).slice(0, 16).map(x => {
        const r = { id: x.id.slice(0, 16), name: str(x.name, 16), inst: str(x.inst, 24), level: str(x.level, 16), over: x.over === true, at: ts(x.at) };
        if (out.detail === 'scores') { r.score = num(x.score, 0, 200); r.max = num(x.max, 0, 200); }
        return r;
      });
    }
    if (o.checkin && typeof o.checkin === 'object') {
      const c = o.checkin;
      out.checkin = { mood: num(c.mood, 1, 5), energy: num(c.energy, 1, 5), stress: num(c.stress, 1, 5), sleepH: num(c.sleepH, 0, 16), days: num(c.days, 0, 30), at: ts(c.at) };
    }
    if (o.device && typeof o.device === 'object') {
      const x = o.device;
      out.device = { sleepH: num(x.sleepH, 0, 16), steps: num(x.steps, 0, 100000), rhr: num(x.rhr, 25, 200), at: ts(x.at) };
    }
    /* 给 Aletheia 学的「关于他的规律」：Prism 用他自己的数据算出来的几句话（他打开「让 Aletheia 从 Prism 学习」才有） */
    if (Array.isArray(o.learn)) out.learn = o.learn.filter(x => x && typeof x.k === 'string' && typeof x.t === 'string').slice(0, 8).map(x => ({ k: x.k.slice(0, 32), t: x.t.slice(0, 80) }));
    /* 休整模式（参考 Gentler Streak 的 Activity Status、Oura 的 Rest Mode）：生病、经期、考试周、只想歇着 */
    /* 4.17：进行中的自助方案（Prism 按量表结果匹配的循证方案） */
    if (o.plan && typeof o.plan === 'object' && str(o.plan.name, 24)) out.plan = { name: str(o.plan.name, 24), scale: str(o.plan.scale, 16), day: num(o.plan.day, 1, 400), of: num(o.plan.of, 1, 120), done: num(o.plan.done, 0, 400), retest: ts(o.plan.retest) };
    if (o.rest && typeof o.rest === 'object' && REST[o.rest.kind]) { const until = ts(o.rest.until); if (!until || until > now) out.rest = { kind: o.rest.kind, label: REST[o.rest.kind], until }; }
    /* 4.8：近两周的心情走向（Prism「心情走势」同一套规则算出：两段各至少 3 天才比较，差值不足半级视为平稳） */
    if (o.trend && typeof o.trend === 'object') {
      const t = o.trend, dir = ['up', 'down', 'calm'].includes(t.dir) ? t.dir : null, days = num(t.days, 0, 14);
      if (dir || days) {
        out.trend = { dir, days, avg7: num(t.avg7, 1, 5), at: ts(t.at) };
        const f = t.feel && typeof t.feel === 'object' ? t.feel : null;
        if (f) { const P = num(f.pos, 0, 100), M = num(f.mid, 0, 100), N = num(f.neg, 0, 100); if (P != null && M != null && N != null) out.trend.feel = { pos: Math.round(P), mid: Math.round(M), neg: Math.round(N) }; }
        if (Array.isArray(t.words)) out.trend.words = t.words.filter(w => typeof w === 'string' && /^[\u4e00-\u9fa5]{1,4}$/.test(w)).slice(0, 3);
      }
    }
    if (o.safety && o.safety.active === true) out.safety = { active: true, level: o.safety.level === 'high' ? 'high' : 'moderate', at: ts(o.safety.at) };
    return out;
  }

  /* ── 编码：UTF-8 → base64url，前缀 YH1. ── */
  function b64u(s) {
    if (typeof Buffer !== 'undefined' && !root.btoa) return Buffer.from(s, 'utf8').toString('base64url');
    const bytes = new TextEncoder().encode(s); let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return root.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unb64u(s) {
    if (typeof Buffer !== 'undefined' && !root.atob) return Buffer.from(s, 'base64url').toString('utf8');
    s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';
    const bin = root.atob(s), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  const encode = snap => PREFIX + b64u(JSON.stringify(snap));
  function decode(text, now) {
    const m = String(text || '').match(/YH1\.([A-Za-z0-9_-]{20,12000})/);
    if (!m) return null;
    try { return normalize(JSON.parse(unb64u(m[1])), now); } catch (e) { return null; }
  }

  /* ── 由摘要推出对话方式 ──
     mode：normal 平常 / steady 稳住节奏 / gentle 先接住情绪 / safety 安全优先
     hour：对方本地小时（0–23），夜里睡眠差时额外收敛 */
  function guidance(snap, hour) {
    const g = { mode: 'normal', length: 'normal', pace: 'normal', night: false, notes: [], avoid: [], settings: [] };
    if (!snap) return g;
    const lv = id => snap.domains[id] && (snap.domains[id].conf == null || snap.domains[id].conf >= 0.3) ? snap.domains[id].lv : null;
    const bad = id => lv(id) === 'low' || lv(id) === 'concern';
    const night = hour != null && (hour >= 23 || hour < 5);
    const ci = snap.checkin && snap.checkin.at && (Date.now() - snap.checkin.at < 2 * 864e5) ? snap.checkin : null;

    if (bad('stress') || (ci && ci.stress >= 4)) {
      g.mode = 'steady'; g.pace = 'slow';
      g.notes.push('近期压力偏大：将事项拆小，每次只给出下一步；可代为排定优先级时直接排定，避免罗列冗长清单。');
      g.avoid.push('一次列很多待办', '催进度');
    }
    if (bad('mind') || (ci && ci.mood <= 2)) {
      g.mode = 'gentle'; g.length = 'short';
      g.notes.push('近期心境偏低：先回应其感受，再讨论事务；回复宜简短、节奏放缓；避免「加油」「想开点」「一切都会好的」等说法。');
      g.avoid.push('鸡汤和空泛鼓励', '玩笑');
    }
    if (bad('sleep') || (ci && ci.sleepH != null && ci.sleepH < 5.5)) {
      g.notes.push(night ? '当前为夜间，且近期睡眠欠佳：不展开长话题，不安排需熬夜完成的计划；事务处理完毕后可提示休息一次。' : '近期睡眠欠佳：避免将事务安排至深夜，规划日程时预留睡眠时间。');
      if (night) { g.night = true; g.length = 'short'; }
      g.settings.push({ key: 'quiet_hours', value: '23:00-07:00', why: '睡眠欠佳时，夜间新消息不响铃、不震动' });
    }
    if (bad('vitality') || (ci && ci.energy <= 2)) {
      g.notes.push('近期精力偏低：建议以小幅、省力为宜，不安排高强度计划。');
    }
    const tr = snap.trend && snap.trend.at && Date.now() - snap.trend.at < 3 * 864e5 ? snap.trend : null;
    if (tr && tr.dir === 'down') {
      if (g.mode === 'normal') g.mode = 'gentle';
      g.notes.push('近两周心情呈回落走势：多一分留意，先问近况再谈事务；不点破「你最近变差了」，不追问原因。');
    }
    if (tr && tr.dir === 'up') g.notes.push('近两周心情有所回升：可自然地接住他提到的好转，不夸大、不归功于自己，也不借此催他做更多。');
    if (bad('social')) {
      g.notes.push('近期社会联结偏少：语气宜温和；时机合适时可提及一位具体的人或一件小事（如回复某位朋友），不作说教。');
    }
    if (bad('body')) {
      g.notes.push('近期躯体不适偏多：涉及作息与运动的建议须量力而行；新出现或加重的症状，建议前往相应专科就诊，不归因于「心理原因」。');
    }
    if (snap.rest) {
      if (g.mode === 'normal') g.mode = 'gentle';
      g.pace = 'slow';
      g.notes.push('已开启「' + snap.rest.label + '」' + (snap.rest.until ? '（至 ' + new Date(snap.rest.until).toLocaleDateString('zh-CN') + '）' : '') + '：此期间降低期待，不催促记录、评估或运动；' + (snap.rest.kind === 'exam' ? '可协助排定待办事项，并提醒预留睡眠时间。' : '多询问其需要，少给建议。'));
      g.avoid.push('催促');
    }
    if (snap.safety && snap.safety.active) {
      g.mode = 'safety'; g.length = 'short'; g.pace = 'slow';
      g.notes.unshift('【安全优先】近期 Prism 安全筛查中有需要关注的回答' + (snap.safety.level === 'high' ? '（程度较重）' : '') + '。语气平稳、温和，不开玩笑，不催促；不主动提及此事，但一旦流露轻生或想要消失的念头，应暂停其他事务，回应眼前处境，鼓励联系信任的人；已受伤或危险迫切时，立即联系当地急救；不询问方式与细节。');
      g.avoid.push('玩笑', '催促');
      g.settings = g.settings.filter(s => s.key !== 'notif_on');
    }
    if (g.mode !== 'normal' && g.mode !== 'safety') g.settings.push({ key: 'haptic', value: 'light', why: '状态紧张时，减弱震动' });
    g.avoid = [...new Set(g.avoid)];
    return g;
  }

  const MODE_TXT = { normal: '常规', steady: '放缓节奏', gentle: '优先回应情绪', safety: '安全优先' };
  function ago(t, now) { const d = Math.round(((now || Date.now()) - t) / 864e5); return d <= 0 ? '今天' : d === 1 ? '昨天' : d + ' 天前'; }

  /* ── 给模型看的一段话 ──
     who：'assistant'（Yomi Chat 里的助理）或 'companion'（Aletheia 应用里的她） */
  function promptBlock(snap, opts) {
    opts = opts || {};
    if (!snap) return '';
    const g = guidance(snap, opts.hour);
    const doms = DOMAINS.filter(d => snap.domains[d.id] && snap.domains[d.id].lv).map(d => d.name + '·' + { good: '好', fair: '一般', low: '偏低', concern: '需留意' }[snap.domains[d.id].lv]);
    const L = [];
    L.push('【他在 Prism 同步来的近况（' + ago(snap.at, opts.now) + '，他本人授权；非诊断，用来理解他、调整你说话的方式）】');
    if (doms.length) L.push('六个方面：' + doms.join('，') + '。');
    const ci = snap.checkin;
    if (ci && ci.at) {
      const p = [];
      if (ci.mood != null) p.push('心情 ' + ci.mood + '/5'); if (ci.energy != null) p.push('精力 ' + ci.energy + '/5');
      if (ci.stress != null) p.push('压力 ' + ci.stress + '/5'); if (ci.sleepH != null) p.push('睡了约 ' + ci.sleepH + ' 小时');
      if (p.length) L.push('最近一次打卡（' + ago(ci.at, opts.now) + '）：' + p.join('，') + '。');
    }
    /* 自评结果：他在 Prism 做过的量表（近 90 天每份最新一次）。他问起、或谈到相关的事时可以直接用 */
    const scs = (snap.scales || []).filter(x => x && x.name).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 8);
    if (scs.length) L.push('他在 Prism 做过的自评（每份最新一次）：' + scs.map(x => x.name + (x.inst ? '（' + x.inst + '）' : '') + '：' + (x.level || '已完成') + (x.score != null && x.max != null ? '，' + x.score + '/' + x.max : '') + (x.over ? '，已达建议进一步评估的线' : '') + (x.at ? '，' + ago(x.at, opts.now) : '')).join('；') + '。');
    if (snap.plan) L.push('他正在 Prism 进行「' + snap.plan.name + '」方案：第 ' + snap.plan.day + ' / ' + snap.plan.of + ' 天，已完成 ' + (snap.plan.done || 0) + ' 天。合适的时候可以问问进展、肯定他做到的部分；不要替他加码。');
    const tr = snap.trend;
    if (tr && (tr.dir || tr.days)) {
      const p = [];
      if (tr.dir) p.push({ up: '较前一周有所回升', down: '较前一周有所回落', calm: '大致平稳' }[tr.dir]);
      if (tr.avg7 != null) p.push('近 7 天平均 ' + tr.avg7 + '/5');
      if (tr.days != null) p.push('两周内记录 ' + tr.days + ' 天');
      if (tr.feel) p.push('近 30 天愉快 ' + tr.feel.pos + '%、平和 ' + tr.feel.mid + '%、不愉快 ' + tr.feel.neg + '%');
      L.push('近两周的心情走向：' + p.join('；') + '。' + (tr.words && tr.words.length ? '最常记下的词：' + tr.words.join('、') + '。' : ''));
    }
    L.push('本轮方式：' + MODE_TXT[g.mode] + (g.length === 'short' ? '，回复从简' : '') + '。');
    g.notes.forEach(n => L.push('- ' + n));
    L.push('- 这些结果你看得到。他问起「我的测试结果」「你看到了吗」，就直接、具体地说出你看到的（哪一份、什么结果、什么时候做的），再谈它对他意味着什么；他没提时不主动背诵分数，但可以自然地关心相关的事（例如结果显示睡眠偏差，就留意他的作息）。不下诊断，不贴标签；结果是筛查，不是诊断，需要时如实说明。');
    if (opts.who === 'assistant' && g.settings.length) L.push('- 可以建议、但不要擅自改的 Yomi Chat 设置：' + g.settings.map(s => s.key + '=' + s.value + '（' + s.why + '）').join('；') + '。他同意了再用 settings 工具改。');
    return L.join('\n');
  }

  /* 跨应用事件（Yomi /api/link 的 hub）→ 给模型看的一段「最近在别的应用里发生了什么」 */
  const APPN = { prism: 'Prism', aletheia: 'Aletheia', yomi: 'Yomi Chat' };
  function eventsBlock(items, opts) {
    opts = opts || {}; const now = opts.now || Date.now();
    const xs = (items || []).filter(x => x && x.at && now - x.at < 3 * 864e5 && x.app !== opts.self).slice(-8);
    if (!xs.length) return '';
    const t = x => { const d = new Date(x.at), h = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(x.at).setHours(0, 0, 0, 0)) / 864e5); return (days <= 0 ? '今天' : days === 1 ? '昨天' : days + ' 天前') + ' ' + h; };
    return '【他最近在别的应用里（他本人的 Yomi 账号，事实记录，不用复述）】\n' + xs.map(x => '- ' + t(x) + ' ' + (APPN[x.app] || x.app) + '：' + String(x.text || x.k).slice(0, 120)).join('\n');
  }

  const api = { V, PREFIX, TTL, REST, MOOD, quadOfWord, draft, talkNote, talkBlock, eventsBlock, DOMAINS, DOMAIN_IDS, NEVER, levelOf, normalize, encode, decode, guidance, promptBlock, MODE_TXT };
  root.YomiHealth = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

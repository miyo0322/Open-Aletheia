/* yomi-intent.js · 跨应用指令的解析层（Yomi Chat、Aletheia 共用；两处文件须逐字节一致）
   ────────────────────────────────────────────────────────────
   用途：把一句自然语言里的「对谁」「何时」解析成确定的值，供代发、定时、撤回等跨端操作核对模型的输出。
   · match(name, list)   联系人匹配：完全一致 → 拼音同音 → 拼音首字母 → 包含 → Fuse.js 模糊；有歧义时返回候选，不擅自选择。
   · names(s)            「小王、小李和老张」→ ['小王','小李','老张']。
   · when(text, ref)     中文时间表达式 → 时间戳；基于 chrono-node 中文子集，并修正其两处已知问题（「半小时后」不识别；
                         「周五中午」一类星期 + 时段的组合丢失星期）。
   依赖（均为可选，缺失时自动降级）：
     PinyinLite  pinyin-lite.js，数据取自 pinyin-pro（MIT）
     Fuse        Fuse.js 7.1.0（Apache-2.0）
     ChronoZh    chrono-node 2.10.3 中文子集（MIT） */
(function (G) {
  'use strict';
  var g = function (k) { return typeof G[k] !== 'undefined' ? G[k] : null; };
  var low = function (s) { return String(s == null ? '' : s).trim().toLowerCase(); };
  var CJK = /[㐀-鿿]/;

  /* ── 联系人匹配 ── */
  function keyOf(x, key) { return typeof x === 'string' ? x : String((key ? x[key] : (x.nick || x.name)) || ''); }
  function idOf(x) { return typeof x === 'string' ? x : String(x.uid || x.peer || x.id || ''); }
  function stripTitle(s) { return s.replace(/^(老|小|阿)(?=[㐀-鿿])/, '').replace(/(哥|姐|老师|总|同学|师傅|叔|姨|妈|爸)$/, ''); }
  function match(name, list, opt) {
    opt = opt || {};
    var q = low(name).replace(/^@/, ''); if (!q || !list || !list.length) return { hit: null, cands: [], how: 'none' };
    var key = opt.key, P = g('PinyinLite');
    var rows = list.map(function (x) { return { x: x, n: low(keyOf(x, key)), id: low(idOf(x)) }; }).filter(function (r) { return r.n || r.id; });
    var pick = function (arr, how) { return arr.length === 1 ? { hit: arr[0].x, cands: [], how: how } : arr.length > 1 ? { hit: null, cands: arr.slice(0, 5).map(function (r) { return r.x; }), how: how } : null; };
    var r;
    /* 1 完全一致（昵称、备注或 ID） */
    if ((r = pick(rows.filter(function (x) { return x.n === q || x.id === q; }), 'exact'))) return r;
    /* 2 同音（小灵 / 小玲） */
    if (P && CJK.test(q)) { if ((r = pick(rows.filter(function (x) { return CJK.test(x.n) && P.sameSound(x.n, q); }), 'sound'))) return r; }
    /* 3 拼音或首字母（xw → 小王，wangxiao → 王晓） */
    if (P && /^[a-z]{2,}$/.test(q)) {
      if ((r = pick(rows.filter(function (x) { return CJK.test(x.n) && P.initials(x.n).indexOf(q) >= 0; }), 'initials'))) return r;
      if ((r = pick(rows.filter(function (x) { return CJK.test(x.n) && P.spell(x.n).some(function (s) { return s.replace(/ /g, '') === q; }); }), 'spell'))) return r;
    }
    /* 4 包含（王晓老师 ⊃ 王晓；称呼去掉前后缀再比一次） */
    if ((r = pick(rows.filter(function (x) { return x.n.indexOf(q) >= 0 || (q.length >= 2 && q.indexOf(x.n) >= 0 && x.n.length >= 2); }), 'contains'))) return r;
    var core = stripTitle(q), suf = q.slice(q.indexOf(core) + core.length);
    if (core && core !== q) {
      if (suf && (r = pick(rows.filter(function (x) { return x.n.indexOf(core) >= 0 && x.n.slice(-suf.length) === suf; }), 'title'))) return r;
      if ((r = pick(rows.filter(function (x) { return x.n.indexOf(core) >= 0; }), 'title'))) return r;
    }
    /* 5 模糊（Fuse.js，阈值偏严：宁可问一句，不发错人） */
    var F = g('Fuse');
    if (F && q.length >= 2) {
      try {
        var fz = new F(rows, { keys: ['n', 'id'], includeScore: true, threshold: 0.34, ignoreLocation: true }).search(q);
        if (fz.length && fz[0].score <= 0.2 && (fz.length === 1 || fz[1].score - fz[0].score > 0.12)) return { hit: fz[0].item.x, cands: [], how: 'fuzzy' };
        if (fz.length) return { hit: null, cands: fz.slice(0, 5).map(function (z) { return z.item.x; }), how: 'fuzzy' };
      } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');}
    }
    return { hit: null, cands: [], how: 'none' };
  }
  function names(s) { return String(s || '').split(/[、,，;；/]|\s+和\s*|(?<=[㐀-鿿])和(?=[㐀-鿿])|以及|还有/).map(function (x) { return x.trim().replace(/^@/, ''); }).filter(Boolean).slice(0, 5); }

  /* ── 时间解析 ── */
  var WD = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
  function prep(t) {
    return String(t || '')
      .replace(/一个半小时/g, '90分钟').replace(/半个?小时/g, '30分钟').replace(/一刻钟/g, '15分钟')
      .replace(/([0-9一二两三四五六七八九十]+)个半小时/g, function (m, n) { return n + '小时30分钟'; })
      .replace(/(分钟|小时|天)以后/g, '$1后').replace(/(分钟|小时|天)之后/g, '$1后')
      .replace(/明早/g, '明天早上').replace(/明晚/g, '明天晚上').replace(/今早/g, '今天早上').replace(/今晚/g, '今天晚上')
      .replace(/礼拜/g, '星期');
  }
  /* 时段默认时刻：只说「中午」「晚上」时用（chrono 默认 12:00 / 22:00，对发消息而言偏晚） */
  var PART = [[/凌晨/, 5], [/早上|早晨|清早/, 8], [/上午/, 10], [/中午/, 12], [/下午/, 15], [/傍晚/, 18], [/晚上|夜里|晚间/, 20]];
  function when(text, ref) {
    var C = g('ChronoZh'); ref = ref ? new Date(ref) : new Date();
    var s = prep(text);
    var rel = s.match(/([0-9]+|[一二两三四五六七八九十]+)\s*(分钟|小时|天)后/);
    if (rel) {
      var n = /\d/.test(rel[1]) ? +rel[1] : cnNum(rel[1]), unit = { 分钟: 60e3, 小时: 3600e3, 天: 864e5 }[rel[2]];
      var mins = s.match(/小时\s*(\d+)\s*分钟后/);
      if (n > 0) return { at: ref.getTime() + n * unit + (mins ? +mins[1] * 60e3 : 0), text: rel[0], exact: rel[2] !== '天' };
    }
    if (!C) return null;
    var r; try { r = C.parse(s, ref, { forwardDate: true })[0]; } catch (e) { return null; }
    if (!r) return null;
    var d = r.start.date(), st = r.start;
    /* 修正：星期 + 时段时 chrono 丢掉星期 */
    var wm = r.text.match(/(?:周|星期)([日天一二三四五六])/), want = wm ? WD[wm[1]] : null;
    if (want != null && d.getDay() !== want) { var shift = (want - d.getDay() + 7) % 7; if (/下(个)?(周|星期)/.test(r.text)) shift += 7; d = new Date(d.getTime() + shift * 864e5); }
    var exactHour = st.isCertain('hour');
    if (!exactHour) { var hh = null, around = s.slice(r.index, r.index + r.text.length + 3); for (var i = 0; i < PART.length; i++) if (PART[i][0].test(around)) { hh = PART[i][1]; break; } d.setHours(hh == null ? 9 : hh, 0, 0, 0); }
    if (d.getTime() <= ref.getTime() && !/今|刚/.test(r.text) && exactHour && !st.isCertain('day')) d = new Date(d.getTime() + 864e5);
    return { at: d.getTime(), text: r.text, exact: exactHour };
  }
  function cnNum(s) { var D = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }; if (s === '十') return 10; var m = s.match(/^([一二两三四五六七八九])?十([一二三四五六七八九])?$/); if (m) return (m[1] ? D[m[1]] : 1) * 10 + (m[2] ? D[m[2]] : 0); return D[s] != null ? D[s] : NaN; }
  function fmt(at) { var d = new Date(at), p = function (x) { return String(x).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function show(at, ref) {
    var d = new Date(at), r = ref ? new Date(ref) : new Date(), p = function (x) { return String(x).padStart(2, '0'); };
    var day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(r.getFullYear(), r.getMonth(), r.getDate())) / 864e5);
    var dl = day === 0 ? '今天' : day === 1 ? '明天' : day === 2 ? '后天' : (d.getMonth() + 1) + '月' + d.getDate() + '日（周' + '日一二三四五六'[d.getDay()] + '）';
    return dl + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  var api = { match: match, names: names, when: when, fmt: fmt, show: show, ready: function () { return { pinyin: !!g('PinyinLite'), fuse: !!g('Fuse'), chrono: !!g('ChronoZh') }; } };
  if (typeof module === 'object' && module.exports) module.exports = api; else G.YomiIntent = api;
})(typeof window !== 'undefined' ? window : globalThis);

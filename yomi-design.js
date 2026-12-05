/* YOMI 三端呼应 · yomi-design.js（Prism、Aletheia、Yomi Chat 共用，逐字节一致）
   · 三端切换已移除（4.12）：switcher() 恒返回空串，仅为兼容旧调用保留。
   · 日期与节气：YomiDesign.today() → 「11月2日 周一 · 霜降」；交节当天为「今日立冬」。termStart() 供 Aletheia 时间戳使用。
   · 时段：YomiDesign.phase() → dawn / day / dusk / night，与 Prism 插画、精力卡同一套划分。 */
(function (root) {
  'use strict';
  const ORIGINS = { prism: 'https://yomiprism.icu', aletheia: 'https://yomialetheia.asia', yomi: 'https://yomichat.asia' };
  const NAMES = { prism: 'Prism 棱镜', aletheia: 'Aletheia', yomi: 'Yomi Chat' };
  /* 单色线描：各应用标识的轮廓，随当前文字色；当前应用填主色 */
  const GLYPH = {
    prism: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M11 5.2c0-.4.3-.7.7-.7h3.4c2.6 0 4.6 2.2 4.6 5.1s-2 5.2-4.6 5.2h-3.4a.7.7 0 0 1-.7-.7z" opacity=".55"/><path d="M6.6 14.6a4.5 4.5 0 0 1 9 0c0 3.5-3.6 6-7.9 6h-.6a.5.5 0 0 1-.5-.5z"/></svg>',
    aletheia: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="2.6"/><circle cx="12" cy="7.2" r="1.5"/><circle cx="12" cy="16.8" r="1.5"/><circle cx="7.2" cy="12" r="1.5"/><circle cx="16.8" cy="12" r="1.5"/><circle cx="8.6" cy="8.6" r="1.3"/><circle cx="15.4" cy="15.4" r="1.3"/><circle cx="8.6" cy="15.4" r="1.3"/><circle cx="15.4" cy="8.6" r="1.3" opacity=".55"/><circle cx="12" cy="3" r="1.2"/><circle cx="12" cy="21" r="1.2"/><circle cx="3" cy="12" r="1.2"/><circle cx="21" cy="12" r="1.2"/></svg>',
    yomi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 5H17a3.5 3.5 0 0 1 3.5 3.5v5A3.5 3.5 0 0 1 17 17h-6.2a3 3 0 0 0-1.7.5L6.6 19.3c-.4.3-1 0-.9-.6.3-2.1.6-4.6 1-6.5C7.4 8.2 9.8 5 14.5 5z"/><path d="M11 10.2l1.6 2 1.6-2M12.6 12.2v2.3" stroke-linecap="round"/></svg>'
  };
  const ORDER = ['prism', 'aletheia', 'yomi'];
  function setOrigins(o) { for (const k of ORDER) if (o && typeof o[k] === 'string' && /^https?:\/\//.test(o[k])) ORIGINS[k] = o[k].replace(/\/+$/, ''); }
  function switcher() { return ''; }
  /* 节气（2020 年代常见日期，±1 天，只作提示） */
  const TERMS = [['小寒', 1, 5], ['大寒', 1, 20], ['立春', 2, 4], ['雨水', 2, 19], ['惊蛰', 3, 5], ['春分', 3, 20], ['清明', 4, 5], ['谷雨', 4, 20], ['立夏', 5, 5], ['小满', 5, 21], ['芒种', 6, 6], ['夏至', 6, 21],
    ['小暑', 7, 7], ['大暑', 7, 22], ['立秋', 8, 7], ['处暑', 8, 23], ['白露', 9, 7], ['秋分', 9, 23], ['寒露', 10, 8], ['霜降', 10, 23], ['立冬', 11, 7], ['小雪', 11, 22], ['大雪', 12, 7], ['冬至', 12, 21]];
  function term(t) {
    const d = new Date(t || Date.now()), y = d.getFullYear(), day0 = new Date(y, d.getMonth(), d.getDate()).getTime();
    let cur = '冬至';
    for (const [n, m, dd] of TERMS) if (new Date(y, m - 1, dd).getTime() <= day0) cur = n;
    return cur;
  }
  /* 交节当天返回节气名（如「立冬」），其余日子返回空串 */
  function termStart(t) {
    const d = new Date(t || Date.now());
    for (const [n, m, dd] of TERMS) if (d.getMonth() + 1 === m && d.getDate() === dd) return n;
    return '';
  }
  const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function today(t, html) {
    const d = new Date(t || Date.now()), s = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WD[d.getDay()], js = termStart(t), tm = js ? '今日' + js : term(t);
    return html === false ? s + ' · ' + tm : '<span class="y-today' + (js ? ' jie' : '') + '">' + s + ' · <b>' + tm + '</b></span>';
  }
  function phase(t) {
    const d = t ? new Date(t) : new Date(), m = d.getHours() * 60 + d.getMinutes();
    return m >= 300 && m < 480 ? 'dawn' : m >= 480 && m < 990 ? 'day' : m >= 990 && m < 1140 ? 'dusk' : 'night';
  }
  const api = { ORIGINS, NAMES, GLYPH, setOrigins, switcher, term, termStart, today, phase };
  root.YomiDesign = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

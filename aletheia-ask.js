/* ============================================================
   aletheia-ask.js · 2026-11-30 不用系统原生界面
   · Ask.confirm / Ask.prompt / Ask.alert：自绘对话框，代替 window.confirm / prompt / alert（返回 Promise）。
   · 下拉选择：页面里所有 <select> 自动配上自绘的按钮与菜单（原 select 留在页面里保存取值、照常触发 change），
     不再弹系统选择器；脚本直接改 select.value 时，按钮上的文字同步更新。
   · 日期与时间：<input type=date|time> 改为自绘的日历与时间面板，值的格式不变（YYYY-MM-DD / HH:MM）。
   · 提示气泡：title 属性改由自绘气泡显示。
   视觉用应用已有的 Material 3 变量（--surface-*、--on-surface、--primary、--outline），减少动态效果时不做动画。
   ============================================================ */
(function () {
  'use strict';
  if (window.Ask) return;
  const CSS = `
html:root{--md-ref-typeface-brand:var(--font);--md-ref-typeface-plain:var(--font);--md-sys-color-primary:var(--primary);--md-sys-color-on-primary:var(--on-primary);--md-sys-color-primary-container:var(--primary-c);--md-sys-color-on-primary-container:var(--on-primary-c);--md-sys-color-secondary-container:var(--secondary-c);--md-sys-color-on-secondary-container:var(--on-secondary-c);--md-sys-color-surface:var(--surface);--md-sys-color-surface-container-lowest:var(--surface-lowest);--md-sys-color-surface-container-low:var(--surface-low);--md-sys-color-surface-container:var(--surface-mid);--md-sys-color-surface-container-high:var(--surface-high);--md-sys-color-surface-container-highest:var(--surface-highest);--md-sys-color-on-surface:var(--on-surface);--md-sys-color-on-surface-variant:var(--on-surface-v);--md-sys-color-outline:var(--outline);--md-sys-color-outline-variant:var(--outline-v);--md-sys-color-error:var(--error);--md-sys-color-on-error:var(--on-error);--md-sys-color-inverse-surface:var(--on-surface);--md-sys-color-inverse-on-surface:var(--surface)}
:root{--md-outlined-text-field-container-shape:16px;--md-outlined-select-text-field-container-shape:16px}md-outlined-select.ak-mdsel{--md-outlined-select-text-field-container-shape:16px!important}md-ripple,md-focus-ring{pointer-events:none}md-ripple{--md-ripple-hover-color:currentColor;--md-ripple-pressed-color:currentColor}md-focus-ring{--md-focus-ring-color:var(--md-sys-color-secondary,var(--secondary))}:has(>md-focus-ring):focus-visible{outline:none!important}
.ak-layer{position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) 16px max(16px,env(safe-area-inset-bottom))}
.ak-scrim{position:absolute;inset:0;background:rgba(0,0,0,.32);animation:ak-fade .18s ease-out both}
.ak-dlg{position:relative;box-sizing:border-box;width:min(400px,100%);max-height:calc(100dvh - 48px);overflow:auto;padding:24px 24px 18px;border-radius:28px;background:var(--surface-high,#f3edf7);color:var(--on-surface,#1d1b20);box-shadow:0 24px 64px -16px rgba(0,0,0,.3);animation:ak-pop .32s cubic-bezier(.2,.9,.25,1.15) both;font-family:inherit}
.ak-dlg h2{margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:500;overflow-wrap:anywhere}
.ak-dlg .ak-body{margin:0 0 20px;font-size:15px;line-height:1.65;color:var(--on-surface-v,#49454f);white-space:pre-line;overflow-wrap:anywhere}
.ak-dlg .ak-field{display:block;width:100%;box-sizing:border-box;min-height:48px;margin:0 0 20px;padding:12px 14px;border:0;border-radius:14px;background:var(--surface-highest,#e6e0e9);color:var(--on-surface,#1d1b20);font:inherit;font-size:16px;resize:vertical}
.ak-dlg .ak-field:focus{outline:2px solid var(--primary,#6750a4);outline-offset:0}
.ak-acts{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.ak-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-width:64px;min-height:44px;padding:0 20px;border-radius:999px;font:inherit;font-size:15px;font-weight:600;cursor:pointer;color:var(--primary,#6750a4);transition:transform .18s cubic-bezier(.2,.9,.25,1.15),background-color .15s;-webkit-tap-highlight-color:transparent}
.ak-btn:hover{background:color-mix(in oklab,var(--primary,#6750a4) 9%,transparent)}
.ak-btn:active{transform:scale(.96)}
.ak-btn:focus-visible{outline:2px solid var(--primary,#6750a4);outline-offset:2px}
.ak-btn.is-fill{background:var(--primary,#6750a4);color:var(--on-primary,#fff)}
.ak-btn.is-danger{background:var(--error,#b3261e);color:var(--on-error,#fff)}
.ak-sel{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;gap:8px;min-height:44px;min-width:0;max-width:100%;padding:0 10px 0 14px;border-radius:14px;background:var(--surface-highest,#e6e0e9);color:var(--on-surface,#1d1b20);font:inherit;font-size:15px;cursor:pointer;-webkit-tap-highlight-color:transparent;vertical-align:middle}
.ak-sel:focus-visible{outline:2px solid var(--primary,#6750a4);outline-offset:2px}
.ak-sel[aria-disabled=true]{opacity:.5;cursor:default}
.ak-sel b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:400;text-align:left}
.ak-sel i{flex:none;width:7px;height:7px;margin:0 4px 3px;border-right:1.8px solid currentColor;border-bottom:1.8px solid currentColor;transform:rotate(45deg);opacity:.7;transition:transform .22s cubic-bezier(.2,.9,.25,1.15)}
.ak-sel[aria-expanded=true] i{transform:rotate(225deg);margin-bottom:-3px}
select.ak-hidden{position:absolute!important;width:1px!important;height:1px!important;opacity:0!important;pointer-events:none!important;clip-path:inset(50%)!important}
.ak-menu{position:fixed;z-index:2147482000;box-sizing:border-box;max-width:calc(100vw - 16px);overflow:auto;overscroll-behavior:contain;padding:6px;border-radius:16px;background:var(--surface-high,#f3edf7);color:var(--on-surface,#1d1b20);box-shadow:0 12px 36px -8px rgba(0,0,0,.25);transform-origin:top center;animation:ak-menu .26s cubic-bezier(.2,.9,.25,1.15) both;font-family:inherit}
.ak-menu[data-dir=up]{transform-origin:bottom center}
.ak-opt{display:flex;align-items:center;gap:10px;min-height:48px;padding:0 14px 0 10px;border-radius:12px;font-size:15px;cursor:pointer;-webkit-tap-highlight-color:transparent}
.ak-opt.is-hi{background:color-mix(in oklab,var(--on-surface,#1d1b20) 8%,transparent)}
.ak-opt[aria-selected=true]{background:var(--secondary-c,color-mix(in oklab,var(--primary,#6750a4) 14%,transparent));font-weight:600}
.ak-opt[aria-disabled=true]{opacity:.45;cursor:default}
.ak-opt .ak-ck{flex:none;width:20px;height:20px;display:grid;place-items:center}
.ak-opt .ak-ck::after{content:'';width:10px;height:5px;border:solid currentColor;border-width:0 0 2px 2px;transform:rotate(-45deg) scale(0);margin-top:-3px}
.ak-opt[aria-selected=true] .ak-ck::after{transform:rotate(-45deg) scale(1)}
.ak-opt span{flex:1;min-width:0;overflow-wrap:anywhere;line-height:1.35;padding:8px 0}
.ak-group{padding:10px 12px 4px;font-size:13px;font-weight:600;color:var(--on-surface-v,#49454f)}
.ak-pick{width:300px;padding:12px}
.ak-cal-h{display:flex;align-items:center;justify-content:space-between;padding:2px 2px 8px}
.ak-cal-h b{font-size:16px;font-weight:600}
.ak-cal-h button,.ak-cal button,.ak-time button{all:unset;box-sizing:border-box;display:grid;place-items:center;min-width:40px;min-height:40px;border-radius:999px;cursor:pointer;font:inherit;font-size:14px;-webkit-tap-highlight-color:transparent}
.ak-cal-h button:hover,.ak-cal button:hover,.ak-time button:hover{background:color-mix(in oklab,var(--on-surface,#1d1b20) 8%,transparent)}
.ak-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:2px;text-align:center}
.ak-cal small{font-size:12px;color:var(--on-surface-v,#49454f);padding:6px 0}
.ak-cal button[aria-pressed=true]{background:var(--primary,#6750a4);color:var(--on-primary,#fff)}
.ak-cal button.is-today{box-shadow:inset 0 0 0 1px var(--primary,#6750a4)}
.ak-cal button:focus-visible,.ak-time button:focus-visible,.ak-cal-h button:focus-visible{outline:2px solid var(--primary,#6750a4);outline-offset:1px}
.ak-time{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ak-time>div{max-height:240px;overflow:auto;display:grid;gap:2px;scrollbar-width:thin}
.ak-time button[aria-pressed=true]{background:var(--primary,#6750a4);color:var(--on-primary,#fff)}
.ak-pick-acts{display:flex;justify-content:flex-end;gap:6px;margin-top:10px}
input.ak-dt{cursor:pointer}
md-dialog{max-width:min(560px,calc(100vw - 48px));--md-dialog-container-color:var(--surface-high,#f3edf7)}
md-dialog .ak-body{white-space:pre-line;overflow-wrap:anywhere}
md-dialog .ak-field{display:block;width:100%;margin-top:12px}
md-dialog.is-danger md-filled-button{--md-filled-button-container-color:var(--error,#b3261e);--md-filled-button-label-text-color:var(--on-error,#fff)}
md-outlined-select.ak-mdsel{min-width:0;max-width:100%;vertical-align:middle;--md-outlined-field-top-space:10px;--md-outlined-field-bottom-space:10px;--md-outlined-select-text-field-container-shape:12px}
input.ak-hidden-check{display:none!important}
md-outlined-select::part(menu){max-height:min(360px,50dvh);max-width:calc(100vw - 32px)}
label.ak-md>span{display:none!important}
label.sw.ak-md,label.ag-switch.ak-md{width:auto;height:auto;display:inline-flex;align-items:center}
.ak-pick-acts md-text-button,.ak-pick-acts md-filled-button{min-width:0}
.ak-tip{position:fixed;z-index:2147483600;max-width:min(320px,calc(100vw - 24px));padding:7px 11px;border-radius:8px;background:var(--inverse-surface,#322f35);color:var(--inverse-on-surface,#f5eff7);font-size:13px;line-height:1.45;pointer-events:none;transform:translate(-50%,-100%);animation:ak-fade .16s ease-out both;overflow-wrap:anywhere}
.ak-tip.is-below{transform:translate(-50%,0)}
@keyframes ak-fade{from{opacity:0}}@keyframes ak-pop{from{opacity:0;transform:scale(.9)}}@keyframes ak-menu{from{opacity:0;transform:scaleY(.86)}}
@media (prefers-reduced-motion:reduce){.ak-scrim,.ak-dlg,.ak-menu,.ak-tip{animation:none}.ak-btn,.ak-sel i{transition:none}}`;
  const style = document.createElement('style'); style.id = 'ak-style'; style.textContent = CSS; (document.head || document.documentElement).appendChild(style);
  const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  /* ───────── 对话框 ───────── */
  const queue = []; let showing = false;
  function dialog(o) {
    return new Promise((resolve) => { queue.push({ ...o, resolve }); if (!showing) next(); });
  }
  function next() {
    const o = queue.shift(); if (!o) { showing = false; return; } showing = true;
    const back = document.activeElement;
    /* Material Web 的 md-dialog（Google 官方组件）：标题、正文、操作按钮；危险操作用 alert 类型与错误色，默认焦点在「取消」 */
    const dlg = document.createElement('md-dialog');
    if (o.danger) { dlg.setAttribute('type', 'alert'); dlg.classList.add('is-danger'); }
    const head = h('div', '', o.title); head.slot = 'headline'; dlg.appendChild(head);
    const body = h('div', 'ak-body'); body.slot = 'content'; if (o.body) body.textContent = o.body;
    let field = null;
    if (o.kind === 'prompt') {
      field = document.createElement('md-outlined-text-field'); field.className = 'ak-field';
      field.setAttribute('aria-label', o.title); field.value = o.value == null ? '' : String(o.value);
      if (o.multiline) { field.setAttribute('type', 'textarea'); field.setAttribute('rows', '5'); }
      body.appendChild(field);
    }
    if (o.body || field) dlg.appendChild(body);
    const form = document.createElement('form'); form.slot = 'actions'; form.method = 'dialog';
    if (o.kind !== 'alert') { const c = document.createElement('md-text-button'); c.setAttribute('value', 'cancel'); c.textContent = o.cancel || '取消'; if (o.danger) c.setAttribute('autofocus', ''); form.appendChild(c); }
    const ok = document.createElement('md-filled-button'); ok.setAttribute('value', 'ok'); ok.textContent = o.confirm || (o.kind === 'alert' ? '知道了' : '确定'); if (!o.danger && !field) ok.setAttribute('autofocus', ''); form.appendChild(ok);
    dlg.appendChild(form);
    if (field) { field.setAttribute('autofocus', ''); field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !o.multiline) { e.preventDefault(); dlg.returnValue = 'ok'; dlg.close('ok'); } }); }
    dlg.addEventListener('closed', () => {
      const yes = dlg.returnValue === 'ok';
      const v = o.kind === 'prompt' ? (yes ? field.value : null) : o.kind === 'alert' ? undefined : yes;
      dlg.remove(); try { back && back.focus && back.focus({ preventScroll: true }); } catch (e) {globalThis.AletheiaCore?.DiagLog?.record('runtime','exception');}
      o.resolve(v); next();
    }, { once: true });
    document.body.appendChild(dlg);
    requestAnimationFrame(() => { dlg.show(); });
  }
  /** 第一行当标题、其余当说明（与原来 confirm('标题\n说明') 的写法兼容）。 */
  const split = (s) => { const t = String(s == null ? '' : s).trim(); const i = t.indexOf('\n'); return i < 0 ? { title: t } : { title: t.slice(0, i).trim(), body: t.slice(i + 1).trim() }; };
  const norm = (x) => (typeof x === 'string' ? split(x) : x || {});
  /* 删除、清空、重置这类不可撤销的操作：按钮写明动作并用警示色，默认焦点在「取消」 */
  const DANGER = [[/^(?:清空|全部清空)/, '清空'], [/^重置/, '重置'], [/^(?:删除|删掉)/, '删除'], [/^彻底忘掉/, '忘掉'], [/^(?:使用此备份覆盖|覆盖)/, '覆盖'], [/^断开/, '断开'], [/^关闭所有/, '关闭并清除'], [/^回滚/, '回滚'], [/^用新的特征.*重新出生/, '重新出生']];
  const danger = (o) => { if (o.danger !== undefined || o.confirm) return o; const hit = DANGER.find(([re]) => re.test(o.title || '')); return hit ? { ...o, danger: true, confirm: hit[1] } : o; };
  const Ask = {
    confirm: (x, o) => dialog({ kind: 'confirm', ...danger(norm(x)), ...(o || {}) }),
    alert: (x, o) => dialog({ kind: 'alert', ...norm(x), ...(o || {}) }),
    prompt: (x, value, o) => dialog({ kind: 'prompt', ...norm(x), value, ...(o || {}) }),
  };
  window.Ask = Ask;

  /* ───────── 弹出面板定位 ───────── */
  function place(anchor, menu, minW) {
    const r = anchor.getBoundingClientRect(), W = innerWidth, H = innerHeight, m = 8, gap = 6;
    if (minW) menu.style.minWidth = Math.max(160, Math.round(r.width)) + 'px';
    const mh = Math.min(menu.scrollHeight, H * 0.6), below = H - r.bottom - gap - m, above = r.top - gap - m;
    const down = below >= Math.min(mh, 240) || below >= above, max = Math.max(120, down ? below : above);
    menu.style.maxHeight = Math.min(mh, max) + 'px';
    menu.style.top = (down ? r.bottom + gap : Math.max(m, r.top - gap - Math.min(mh, max))) + 'px';
    menu.style.left = Math.min(Math.max(m, r.left), W - menu.offsetWidth - m) + 'px';
    menu.dataset.dir = down ? 'down' : 'up';
  }
  let openPop = null;
  function closePop() { if (openPop) { const p = openPop; openPop = null; p.close(); } }
  document.addEventListener('pointerdown', (e) => { if (openPop && !openPop.owns(e.target)) closePop(); }, true);
  addEventListener('resize', closePop);
  document.addEventListener('scroll', (e) => { if (openPop && !openPop.owns(e.target)) closePop(); }, true);

  /* ───────── 下拉选择 ───────── */
  const enhanced = new WeakMap();
  function label(sel) { const o = sel.options[sel.selectedIndex]; return o ? o.textContent : ''; }
  function sync(sel) { const st = enhanced.get(sel); if (!st) return; const md = st.btn; if (md.children.length !== sel.options.length || [...sel.options].some((o, i) => md.children[i]?.getAttribute('value') !== o.value || md.children[i]?.textContent !== o.textContent)) fillOptions(sel); md.disabled = sel.disabled; if (md.value !== sel.value) { md.value = sel.value; } }
  function enhanceSelect(sel) {
    if (enhanced.has(sel)) { const st = enhanced.get(sel); if (sel.nextElementSibling !== st.btn) sel.insertAdjacentElement('afterend', st.btn); sync(sel); return; }
    if (sel.multiple || sel.size > 1 || sel.dataset.native != null || sel.closest('[data-native]')) return;
    /* Material Web 的 md-outlined-select；原 select 隐藏，继续保存取值、触发 change，页面代码不用改 */
    const md = document.createElement('md-outlined-select');
    md.className = 'ak-mdsel' + (sel.className ? ' ' + sel.className.split(/\s+/).filter((c) => c && c !== 'ak-hidden').map((c) => 'from-' + c).join(' ') : '');
    md.setAttribute('menu-positioning', Object.prototype.hasOwnProperty.call(HTMLElement.prototype, 'popover') ? 'popover' : 'fixed'); md.setAttribute('clamp-menu-width', '');
    const name = sel.getAttribute('aria-label') || (sel.id && document.querySelector('label[for="' + sel.id + '"]')?.textContent) || '';
    if (name) md.setAttribute('aria-label', String(name).trim().slice(0, 40));
    sel.classList.add('ak-hidden'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true');
    sel.insertAdjacentElement('afterend', md);
    enhanced.set(sel, { btn: md, text: null });
    fillOptions(sel); sync(sel);
    md.addEventListener('change', () => {
      const v = md.value; if (sel.value === v) return;
      const i = [...sel.options].findIndex((o) => o.value === v); if (i < 0) return;
      selIdx.call(sel, i);
      sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  function fillOptions(sel) {
    const st = enhanced.get(sel); if (!st) return; const md = st.btn;
    md.replaceChildren(...[...sel.options].map((o) => { const it = document.createElement('md-select-option'); it.setAttribute('value', o.value); if (o.disabled) it.setAttribute('disabled', ''); if (o.selected) it.setAttribute('selected', ''); const hd = h('div', '', o.textContent); hd.slot = 'headline'; it.appendChild(hd); return it; }));
  }
  /* 脚本直接改 value / selectedIndex 时同步 Material 下拉显示的值 */
  const selIdx = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex').set;
  for (const prop of ['value', 'selectedIndex']) {
    const d = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, prop);
    if (d && d.set) Object.defineProperty(HTMLSelectElement.prototype, prop, { ...d, set(v) { d.set.call(this, v); if (enhanced.has(this)) { sync(this); } } });
  }

  const mdBtn = (kind, text) => { const b = document.createElement(kind === 'filled' ? 'md-filled-button' : 'md-text-button'); b.textContent = text; return b; };
  /* ───────── 开关与勾选框：Material Web 的 md-switch / md-checkbox ─────────
     原 input 留在 label 里（隐藏），页面代码照常读 checked、收 change；md 组件放在 input 前面，成为 label 的控件。 */
  const checks = new WeakMap();
  const ckDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'checked');
  Object.defineProperty(HTMLInputElement.prototype, 'checked', { ...ckDesc, set(v) { ckDesc.set.call(this, v); const md = checks.get(this); if (md) { if ('selected' in md && md.tagName === 'MD-SWITCH') md.selected = !!v; else md.checked = !!v; } } });
  function enhanceCheck(inp) {
    if (checks.has(inp) || inp.type !== 'checkbox' || inp.dataset.native != null || inp.closest('[data-native]') || inp.classList.contains('tx-sw') || inp.hasAttribute('switch')) return;   /* iPhone 触感用的透明原生开关（.tx-sw）不是给人看的勾选框，不换 */
    const lab = inp.closest('label');
    const isSwitch = !!(lab && (lab.classList.contains('sw') || lab.classList.contains('ag-switch'))) || inp.getAttribute('role') === 'switch';
    const md = document.createElement(isSwitch ? 'md-switch' : 'md-checkbox');
    const name = inp.getAttribute('aria-label') || (lab && lab.textContent.trim()) || (inp.id && document.querySelector('label[for="' + inp.id + '"]')?.textContent?.trim()) || '';
    if (name) md.setAttribute('aria-label', name.slice(0, 60));
    if (isSwitch) md.selected = ckDesc.get.call(inp); else md.checked = ckDesc.get.call(inp);
    md.disabled = inp.disabled;
    checks.set(inp, md);
    inp.classList.add('ak-hidden-check'); inp.tabIndex = -1; inp.setAttribute('aria-hidden', 'true');
    if (lab) lab.classList.add('ak-md');
    inp.insertAdjacentElement('beforebegin', md);
    md.addEventListener('change', (e) => {
      e.stopPropagation();
      const v = isSwitch ? md.selected : md.checked; if (ckDesc.get.call(inp) === v) return;
      ckDesc.set.call(inp, v);
      inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
    });
    new MutationObserver(() => { md.disabled = inp.disabled; }).observe(inp, { attributes: true, attributeFilter: ['disabled'] });
  }

  /* ───────── 日期与时间 ───────── */
  const pad = (n) => String(n).padStart(2, '0');
  function enhanceDT(inp) {
    if (inp.dataset.akDt) return;
    const kind = inp.type === 'date' ? 'date' : inp.type === 'time' ? 'time' : ''; if (!kind) return;
    inp.dataset.akDt = kind; inp.type = 'text'; inp.readOnly = true; inp.classList.add('ak-dt'); inp.setAttribute('inputmode', 'none');
    inp.setAttribute('aria-haspopup', 'dialog'); if (!inp.placeholder) inp.placeholder = kind === 'date' ? '选择日期' : '选择时间';
    const set = (v) => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); };
    const open = () => {
      closePop(); const pop = h('div', 'ak-menu ak-pick'); pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', kind === 'date' ? '选择日期' : '选择时间');
      if (kind === 'date') {
        const cur = /^\d{4}-\d{2}-\d{2}$/.test(inp.value) ? new Date(inp.value + 'T00:00') : new Date();
        let y = cur.getFullYear(), m = cur.getMonth();
        const draw = () => {
          pop.replaceChildren();
          const head = h('div', 'ak-cal-h'), prev = h('button', '', '‹'), nxt = h('button', '', '›'); prev.type = nxt.type = 'button'; prev.setAttribute('aria-label', '上个月'); nxt.setAttribute('aria-label', '下个月');
          head.append(prev, h('b', '', y + ' 年 ' + (m + 1) + ' 月'), nxt);
          prev.onclick = () => { m--; if (m < 0) { m = 11; y--; } draw(); }; nxt.onclick = () => { m++; if (m > 11) { m = 0; y++; } draw(); };
          const grid = h('div', 'ak-cal'); ['一', '二', '三', '四', '五', '六', '日'].forEach((d) => grid.appendChild(h('small', '', d)));
          const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), today = new Date();
          for (let i = 0; i < first; i++) grid.appendChild(h('span'));
          for (let d = 1; d <= days; d++) {
            const b = h('button', '', String(d)); b.type = 'button'; const v = y + '-' + pad(m + 1) + '-' + pad(d);
            b.setAttribute('aria-label', (m + 1) + ' 月 ' + d + ' 日'); b.setAttribute('aria-pressed', String(v === inp.value));
            if (today.getFullYear() === y && today.getMonth() === m && today.getDate() === d) b.classList.add('is-today');
            b.onclick = () => { set(v); closePop(); inp.focus({ preventScroll: true }); }; grid.appendChild(b);
          }
          const acts = h('div', 'ak-pick-acts'), clr = mdBtn('text', '清除'); clr.onclick = () => { set(''); closePop(); }; acts.appendChild(clr);
          pop.append(head, grid, acts);
        };
        draw();
      } else {
        const [ch, cm] = /^\d{2}:\d{2}$/.test(inp.value) ? inp.value.split(':').map(Number) : [new Date().getHours(), 0];
        let hh = ch, mm = cm - (cm % 5);
        const wrap = h('div', 'ak-time'), H = h('div'), M = h('div'); H.setAttribute('aria-label', '小时'); M.setAttribute('aria-label', '分钟');
        const col = (box, n, stepN, cur, onPick, unit) => { for (let i = 0; i < n; i += stepN) { const b = h('button', '', pad(i)); b.type = 'button'; b.setAttribute('aria-label', i + unit); b.setAttribute('aria-pressed', String(i === cur)); b.onclick = () => { box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); onPick(i); }; box.appendChild(b); } };
        col(H, 24, 1, hh, (v) => { hh = v; }, ' 点'); col(M, 60, 5, mm, (v) => { mm = v; }, ' 分');
        wrap.append(H, M);
        const acts = h('div', 'ak-pick-acts'), clr = mdBtn('text', '清除'), ok = mdBtn('filled', '确定');
        clr.onclick = () => { set(''); closePop(); }; ok.onclick = () => { set(pad(hh) + ':' + pad(mm)); closePop(); inp.focus({ preventScroll: true }); };
        acts.append(clr, ok); pop.append(wrap, acts);
        requestAnimationFrame(() => { H.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' }); M.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'center' }); });
      }
      document.body.appendChild(pop); place(inp, pop, false);
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); closePop(); inp.focus(); } };
      pop.addEventListener('keydown', key);
      openPop = { owns: (t) => pop.contains(t) || inp.contains(t), close: () => pop.remove() };
      setTimeout(() => pop.querySelector('[aria-pressed=true],button')?.focus({ preventScroll: true }), 30);
    };
    inp.addEventListener('click', open); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); open(); } });
  }

  /* ───────── 提示气泡（接管 title） ───────── */
  let tip = null, tipTimer = 0, tipOwner = null;
  function adoptTitle(el) {
    const t = el.getAttribute('title'); if (t === null) return; el.removeAttribute('title'); if (!t.trim()) return;
    el.dataset.tip = t;
    const interactive = el.matches('a[href],button,input,select,textarea,summary,[tabindex],[role]');
    if (!interactive && !(el.textContent || '').trim()) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', t); }
    else if (!el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !(el.textContent || '').trim()) el.setAttribute('aria-label', t);
    else if (!el.getAttribute('aria-description') && (el.getAttribute('aria-label') || el.textContent || '').trim() !== t.trim()) el.setAttribute('aria-description', t);
  }
  const hideTip = () => { clearTimeout(tipTimer); tipOwner = null; if (tip) { tip.remove(); tip = null; } };
  const showTip = (el) => { hideTip(); tipOwner = el; const r = el.getBoundingClientRect(), below = r.top < 56; tip = h('div', 'ak-tip' + (below ? ' is-below' : ''), el.dataset.tip); tip.setAttribute('role', 'tooltip'); tip.style.left = Math.min(Math.max(12, r.left + r.width / 2), innerWidth - 12) + 'px'; tip.style.top = (below ? r.bottom + 8 : r.top - 8) + 'px'; document.body.appendChild(tip); };
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; const el = e.target.closest && e.target.closest('[data-tip]'); if (el === tipOwner) return; hideTip(); if (el) { tipOwner = el; tipTimer = setTimeout(() => el.isConnected && tipOwner === el && showTip(el), 550); } });
  document.addEventListener('pointerdown', hideTip, true); document.addEventListener('scroll', hideTip, true); document.addEventListener('focusout', hideTip);
  document.addEventListener('focusin', (e) => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el && e.target.matches(':focus-visible')) showTip(el); });

  /* ───────── 波纹与焦点环：页面里自己画的按钮也挂上 Material Web 官方的 md-ripple、md-focus-ring ─────────
     按压波纹、悬停状态层、键盘焦点环全部由 Google 的实现负责；只在组件已注册时启用。 */
  const RIPPLE_SKIP = 'md-dialog *, md-outlined-select *, [data-no-ripple], [data-no-ripple] *, .ak-dt *';
  function ripple(el) {
    if (!customElements.get('md-ripple') || el.querySelector(':scope > md-ripple') || el.matches(RIPPLE_SKIP)) return;
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    const r = document.createElement('md-ripple'); r.setAttribute('aria-hidden', 'true');
    const f = document.createElement('md-focus-ring'); f.setAttribute('aria-hidden', 'true');
    /* 放在最前面：按钮里后加的透明原生开关（iPhone 触感用的 .tx-sw）等覆盖层仍在最上面，手指点到的还是它们 */
    el.prepend(r, f);
  }
  let rippleQueued = false;
  const rippleSweep = () => { rippleQueued = false; document.querySelectorAll('button:not(:disabled), [role=button]:not([aria-disabled=true]), .sp-item, a.sp-item').forEach(ripple); };
  const rippleKick = () => { if (!rippleQueued) { rippleQueued = true; requestAnimationFrame(rippleSweep); } };

  /* ───────── 扫描与监听 ───────── */
  function scan(root) {
    if (!root || !root.querySelectorAll) return;
    if (root.tagName === 'SELECT') enhanceSelect(root);
    if (root.tagName === 'INPUT') enhanceDT(root);
    if (root.hasAttribute && root.hasAttribute('title')) adoptTitle(root);
    root.querySelectorAll('select').forEach(enhanceSelect);
    if (root.tagName === 'INPUT' && root.type === 'checkbox') enhanceCheck(root);
    root.querySelectorAll('input[type=checkbox]').forEach(enhanceCheck);
    root.querySelectorAll('input[type=date],input[type=time]').forEach(enhanceDT);
    root.querySelectorAll('[title]').forEach(adoptTitle);
  }
  const start = () => {
    scan(document.body); rippleKick();
    new MutationObserver(rippleKick).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] });
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'attributes') { if (m.attributeName === 'title') adoptTitle(m.target); else if (m.target.tagName === 'SELECT') sync(m.target); else if (m.target.tagName === 'INPUT' && m.attributeName === 'type') enhanceDT(m.target); }
        else { m.removedNodes.forEach((n) => { if (n.nodeType !== 1) return; const sels = n.tagName === 'SELECT' ? [n] : [...n.querySelectorAll('select')]; sels.forEach((s) => { const st = enhanced.get(s); if (st && st.btn.isConnected && !s.isConnected) st.btn.remove(); }); }); m.addedNodes.forEach((n) => n.nodeType === 1 && scan(n)); if (m.target.tagName === 'SELECT' || m.target.tagName === 'OPTGROUP') { const s = m.target.closest('select'); s && sync(s); } }
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title', 'disabled', 'type'] });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();

// The main menu, pause menu and arrival screen. Works with mouse, touch, keyboard and gamepad.
const $ = (id) => document.getElementById(id);
export class Menu {
  // act(name) is called with the name of the button used.
  constructor(act) {
    this.open = 'load'; this.act = act;
    document.querySelectorAll('[data-do]').forEach((b) => b.addEventListener('click', () => { this.panel(''); this.act(b.dataset.do); }));
    document.querySelectorAll('[data-panel]').forEach((b) => { if (b !== document.body) b.addEventListener('click', () => { this.panel(this.side === b.dataset.panel ? '' : b.dataset.panel); }); });
    addEventListener('keydown', (e) => {
      if (!this.shown || e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab' || e.key === 'Shift' || e.target.closest?.('#credit')) return;
      const m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Escape: 'back', KeyP: 'back' }[e.code] || (e.code === 'Enter' && e.target.type === 'radio' ? 'ok' : '');
      if (m) { e.preventDefault(); if (!e.repeat || m === 'up' || m === 'down') this.nav(m); }
    });
  }
  get shown() { return this.open !== 'drive' && this.open !== 'load'; }
  // Settings or controls beside the list; '' closes them.
  panel(name) { this.side = name; document.body.dataset.panel = name; document.querySelectorAll('.list [data-panel]').forEach((b) => { b.classList.toggle('on', b.dataset.panel === name); b.setAttribute('aria-expanded', b.dataset.panel === name); }); }
  show(name) {
    this.open = document.body.dataset.screen = name; this.panel(''); const el = $(name);
    if (el) { el.scrollTop = 0; el.querySelector('.main').focus({ focusVisible: false }); } else document.activeElement?.blur();
  }
  nav(m) {
    if (m === 'back') { if (this.side) { const b = $(this.open).querySelector(`[data-panel=${this.side}]`); this.panel(''); b?.focus(); return; } return { pause: () => this.act('resume'), menu: () => {}, end: () => this.act('menu') }[this.open](); }
    // Up and down walk the list, then the open settings, then the time of day and the cars. Left and right change the thing itself.
    const list = [...$(this.open).querySelectorAll('.list button')], at = list.findIndex((b) => b.classList.contains('on')), extra = this.side === 'settings' ? [...$('settings').querySelectorAll('select')] : [], items = [...list.slice(0, at + 1), ...extra, ...list.slice(at + 1), ...$(this.open).querySelectorAll('input:checked')], now = document.activeElement, i = items.indexOf(now);
    if (m === 'ok') { if (now?.type === 'radio') this.act('drive'); else if (now?.tagName === 'SELECT') this.nav('right'); else if (i >= 0) now.click(); return; }
    if (m === 'up' || m === 'down') { items[i < 0 ? 0 : (i + (m === 'up' ? -1 : 1) + items.length) % items.length].focus({ focusVisible: true }); return; }
    const d = m === 'left' ? -1 : 1;
    if (now?.tagName === 'SELECT') { const c = now.options.length; now.selectedIndex = (now.selectedIndex + d + c) % c; now.dispatchEvent(new Event('change')); }
    else if (this.open === 'menu') { const cars = [...document.querySelectorAll(now?.name === 'time' ? '#times input' : '#cars input')], n = cars[(cars.findIndex((r) => r.checked) + d + cars.length) % cars.length]; n.checked = true; n.dispatchEvent(new Event('change')); if (now?.type === 'radio') n.focus({ focusVisible: true }); }
  }
  results({ t, dist, top }) {
    $('eTime').textContent = clock(t); $('eDist').textContent = (dist / 1000).toFixed(1) + ' km'; $('eAvg').textContent = Math.round(dist / Math.max(1, t) * 3.6) + ' km/h'; $('eTop').textContent = Math.round(top) + ' km/h';
  }
}
export const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

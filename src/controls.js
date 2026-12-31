// Keyboard, touch and gamepad input, gathered into one set of pedals and a steering value.
// While a menu is open (actions.menu() is true) keys and buttons go to the menu instead of the car.
// Steering for a thumb this far from the middle of the pad (1 is the edge): gentle near the middle, full at the edge.
export const slide = (x) => { const a = Math.min(1, Math.abs(x)); return a < .12 ? 0 : Math.sign(x) * ((a - .12) / .88) ** 1.35; };
export function controls(actions) {
  const keys = {}, touch = { steer: 0, gas: 0, brake: 0, used: false }; let held = [], fresh = [], stickHeld = '';
  const drive = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
  addEventListener('keydown', (e) => { if (actions.menu() || e.ctrlKey || e.metaKey || e.altKey) return; if (drive.has(e.code)) e.preventDefault(); if (e.repeat) return; keys[e.code] = 1; if (e.code === 'Escape' || e.code === 'KeyP') e.stopImmediatePropagation(); /* or the menu would close again on the same key */ const n = /^(?:Digit|Numpad)([1-8])$/.exec(e.code); if (n) return actions.view(n[1] - 1); ({ KeyC: () => actions.view(), KeyR: actions.reset, KeyM: actions.sound, Escape: actions.pause, KeyP: actions.pause, KeyH: () => actions.horn(true) })[e.code]?.(); });
  addEventListener('keyup', (e) => { keys[e.code] = 0; if (e.code === 'KeyH') actions.horn(false); });
  const release = () => { for (const k in keys) keys[k] = 0; letGo(); actions.horn(false); };
  addEventListener('blur', release); document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  // Touch: every finger is followed on its own, so steering and pedals work together.
  const dpad = document.getElementById('dpad'), knob = dpad.querySelector('i'), pedals = document.getElementById('pedals'), [stop, go] = pedals.children, feet = new Map(); let thumb = null;
  const steerTo = (x) => { touch.steer = slide(x); knob.style.transform = x ? `translateX(${Math.max(-1, Math.min(1, x)) * 46}px)` : ''; dpad.classList.toggle('l', touch.steer < 0); dpad.classList.toggle('r', touch.steer > 0); };
  const turn = (e) => { const r = dpad.getBoundingClientRect(); steerTo((e.clientX - r.left - r.width / 2) / (r.width * .36)); };
  const press = () => { const on = new Set(feet.values()); touch.gas = +on.has(go); touch.brake = +on.has(stop); go.classList.toggle('on', !!touch.gas); stop.classList.toggle('on', !!touch.brake); };
  const foot = (e) => { const x = (stop.getBoundingClientRect().right + go.getBoundingClientRect().left) / 2; feet.set(e.pointerId, e.clientX < x ? stop : go); press(); };
  function letGo() { thumb = null; feet.clear(); steerTo(0); press(); }
  const follow = (el, down, move, up) => {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); down(e); }); el.addEventListener('pointermove', move); el.addEventListener('contextmenu', (e) => e.preventDefault());
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
  };
  follow(dpad, (e) => { thumb = e.pointerId; touch.used = true; turn(e); }, (e) => { if (e.pointerId === thumb) turn(e); }, (e) => { if (e.pointerId === thumb) { thumb = null; steerTo(0); } });
  follow(pedals, foot, (e) => { if (feet.has(e.pointerId)) foot(e); }, (e) => { feet.delete(e.pointerId); press(); });
  const pad = () => [...(navigator.getGamepads?.() || [])].find((g) => g?.connected && g.mapping === 'standard');
  return {
    release,
    // Once a frame: acts on gamepad buttons that have just been pressed.
    poll() {
      const p = pad(); if (!p) { held = []; return; } const now = p.buttons.map((b) => b.pressed), horn = held[1]; fresh = now.map((v, i) => v && !held[i]); held = now;
      if (actions.menu()) {
        const [x, y] = p.axes, dir = Math.abs(y) > .6 ? (y < 0 ? 'up' : 'down') : Math.abs(x) > .6 ? (x < 0 ? 'left' : 'right') : '', stick = dir !== stickHeld && dir; stickHeld = dir;
        const m = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'ok', 1: 'back', 9: 'back' }, i = Object.keys(m).find((i) => fresh[i]); if (i || stick) actions.nav(i ? m[i] : stick);
      } else { stickHeld = ''; if (fresh[3]) actions.view(); if (fresh[8]) actions.reset(); if (now[1] !== !!horn) actions.horn(now[1]); if (fresh[9]) actions.pause(); }
    },
    read() {
      const on = (...c) => c.some((k) => keys[k]) ? 1 : 0;
      const o = { throttle: Math.max(on('KeyW', 'ArrowUp'), touch.gas), brake: Math.max(on('KeyS', 'ArrowDown'), touch.brake), steer: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), hand: !!on('Space'), analog: false };
      if (touch.used && !o.steer) { o.steer = touch.steer; o.analog = true; }
      const p = pad();
      if (p) {
        const x = p.axes[0], b = p.buttons; if (Math.abs(x) > .1) { o.steer = Math.sign(x) * ((Math.abs(x) - .1) / .9) ** 1.5; o.analog = true; }
        o.throttle = Math.max(o.throttle, b[7].value); o.brake = Math.max(o.brake, b[6].value); o.hand ||= b[0].pressed;

      }
      return o;
    },
  };
}

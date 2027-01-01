import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARS, FILE_CARS } from '../src/cars.js';
import { Car, autopilot, finish } from '../src/car.js';
import { centre, locate, place, ground, setRoute, bend, houses, flat, section, sides, START, S1 } from '../src/road.js';

import { LEFT, RIGHT, THINGS, PADS, EXTRA, SIGNED } from '../src/sections.js';
const file = (n) => readFileSync(new URL('../public/assets/route/' + n, import.meta.url));
setRoute(JSON.parse(file('route.json')), new Uint8Array(file('ground.bin')).buffer, new Uint8Array(file('land.bin')).buffer, JSON.parse(file('side.json')), JSON.parse(file('buildings.json')).list);
// The straightest 160 m, for acceleration and braking.
let STRAIGHT = 100, least = 9; for (let s = 100; s < S1 - 400; s += 10) { let m = 0; for (let k = 0; k < 160; k += 8) m = Math.max(m, Math.abs(bend(s + k)) + Math.abs(centre(s + k).g) * .05); if (m < least) { least = m; STRAIGHT = s; } }

const DT = 1 / 120, none = { throttle: 0, brake: 0, steer: 0, hand: false };
const run = (car, t, f) => { for (let i = 0; i < t / DT; i++) { car.step(DT, typeof f === 'function' ? f(car, i * DT) : { ...none, ...f }); for (const k of ['x', 'y', 'z', 'a', 'u', 'v', 'r', 'pitch', 'roll']) assert.ok(Number.isFinite(car[k]), k + ' is not a number'); } return car; };
const at = (kmh, s = STRAIGHT, d = -1.7) => { const c = new Car(s, d); c.u = kmh / 3.6; c.gear = kmh > 45 ? 4 : kmh > 25 ? 3 : 2; return c; };

test('road coordinates convert both ways', () => { for (let s = 10; s < S1 - 10; s += 37) for (const d of [-4, 0, 3]) { const [x, , z] = place(s, d), q = locate(x, z, s + 3); assert.ok(Math.abs(q.s - s) < .1 && Math.abs(q.d - d) < .05, `${s},${d} -> ${q.s},${q.d}`); } });
test('road never crosses itself', () => { for (let a = 0; a < S1; a += 10) for (let b = a + 100; b < S1; b += 10) { const p = centre(a), q = centre(b); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) > 25, `${a} and ${b}`); } });
test('pulls away like a small modern saloon', () => { const c = new Car(STRAIGHT); let t = 0; const drive = (c) => ({ ...autopilot(c, 60), throttle: 1, brake: 0 }); while (c.kmh < 50 && t < 30) { run(c, DT, drive); t += DT; } console.log('   0-50 km/h:', t.toFixed(1), 's'); assert.ok(t > 2.8 && t < 7, `${t} s`); });
test('stops from 50 km/h in a believable wet-road distance', () => { const c = at(50), s = c.s; while (c.u > .05) run(c, DT, { brake: 1 }); console.log('   braking distance:', (c.s - s).toFixed(1), 'm'); assert.ok(c.s - s > 11 && c.s - s < 24, `${c.s - s} m`); });
test('stays parked with the brake on, rolls downhill without it', () => { let D = 60; while (centre(D).g > -.05) D += 2; const c = new Car(D); run(c, .2, { brake: 1 }); assert.ok(Math.abs(c.u) < .01); const r = new Car(D); run(r, 4, none); assert.ok(r.u > .5, 'rolled at ' + r.u); });
test('reverses after stopping', () => { const c = new Car(STRAIGHT); run(c, 3, { brake: 1 }); assert.ok(c.u < -1, `${c.u}`); run(c, 4, { throttle: 1 }); assert.ok(c.u > 1, `${c.u}`); });
test('steers the way it is told', () => { for (const e of [-1, 1]) { const c = at(25), a = c.a; run(c, .8, { steer: e, throttle: .3 }); assert.equal(Math.sign(c.a - a), e); } });
test('never passes through the wall or parapet', () => { for (const kmh of [20, 50, 90]) for (const e of [-1, 1]) for (const s of [40, 3300, 6500, 9000, 14200]) { const c = at(kmh, s, 0); c.a += e * .7; run(c, 4, { throttle: 1, steer: e }); assert.ok(c.d > -4.7 && c.d < 4.7, `${kmh} km/h ended at d=${c.d}`); assert.ok(Math.abs(c.r) < 3); } });
for (const kmh of [30, 45, 60]) test(`can be driven from Ooty to Coonoor at up to ${kmh} km/h in its lane`, () => { const c = new Car(12); let t = 0, worst = 0, at = 0, hits = 0; while (c.s < finish() && t < 4000) { run(c, .1, (c) => autopilot(c, kmh)); t += .1; const w = Math.abs(c.d + 1.7); if (w > worst) { worst = w; at = c.s; } hits += c.hit > 0; } console.log(`   ${(t / 60).toFixed(1)} min, furthest from lane centre ${worst.toFixed(2)} m at ${at.toFixed(0)} m`); assert.ok(c.s >= finish(), 'stuck at ' + c.s); assert.equal(hits, 0); assert.ok(worst < 1.1, `${worst} m`); });
test('going far too fast into a tight bend runs wide', () => { let s = 200; while (Math.abs(bend(s)) < 1 / 25) s += 2; const c = at(90, s - 45); let w = 0; run(c, 4, (c) => { w = Math.max(w, Math.abs(c.d + 1.7)); return { ...autopilot(c, 90), throttle: 1, brake: 0 }; }); console.log('   ran wide by', w.toFixed(1), 'm'); assert.ok(w > 1.5, `${w} m`); });
test('ground is smooth and never covers the road', () => { let worst = 0, at = 0; for (let s = 20; s < S1 - 20; s += 7) for (const d of [-4.4, 0, 4.4]) { const p = place(s, d), g = ground(p[0], p[2]).h; if (Math.abs(g - p[1]) > worst) { worst = Math.abs(g - p[1]); at = s; } } console.log('   worst', worst.toFixed(2), 'm at', at); assert.ok(worst < .3, `${worst} m at ${at}`); });
test('every house stands clear of the road', () => { assert.ok(houses.length > 100, 'only ' + houses.length); for (const b of houses) if (b.poly) { for (const w of b.walls) for (let t = 0; t <= 1; t += .1) { const e = ground(w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t).e; assert.ok(e > 4.4, `real building at ${b.x},${b.z} is ${e.toFixed(1)} m from the centreline`); } } else for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), u = i * b.w / 2, v = j * b.d / 2, e = ground(b.x + u * c - v * s, b.z + u * s + v * c).e; assert.ok(e > 6.5, `house at ${b.x},${b.z} is ${e.toFixed(1)} m from the road`); } });
test('every metre from Aruvankadu on has a roadside described, and single things sit where there is room', () => { for (let s = START; s < S1; s += 5) for (const e of [-1, 1]) { const q = section(s, e); assert.ok(q && q.flat >= 5.4 && (q.edge || q.wall), s + ' ' + e); } for (const [s, , what] of THINGS) if (what === 'fuel') assert.ok(flat(s, 1) > 19, 'petrol station at ' + s); for (const t of [LEFT, RIGHT]) t.forEach((q, i) => assert.ok(!i || q[0] === t[i - 1][1], 'gap at ' + q[0])); });
test('landmarks and side roads leave the road clear', () => {
  for (const o of sides) { assert.ok(o.pts.length > 4, 'side road at ' + o.s); for (let i = 1; i < o.pts.length; i++) assert.ok(Math.abs(o.pts[i].y - o.pts[i - 1].y) < .8, 'step in side road at ' + o.s); }
  for (const [s, e, u0, u1, d0, d1, level] of PADS) if (level !== undefined) { const c = centre(s), u = (u0 + u1) / 2, d = (d0 + d1) / 2 * e, x = c.x + Math.sin(c.a) * u + Math.cos(c.a) * d, z = c.z - Math.cos(c.a) * u + Math.sin(c.a) * d; assert.ok(Math.abs(ground(x, z).h - c.y - level) < .6, 'ground at ' + s + ' is ' + (ground(x, z).h - c.y)); }
  for (const what of ['church', 'station', 'police', 'busstand', 'shelter', 'mosque']) assert.ok(THINGS.some((t) => t[2] === what), what);
  assert.equal(houses.filter((b) => b.sign !== undefined).length, EXTRA.filter((q) => q[5] !== undefined).length + SIGNED.length);
});

for (const type of [...CARS, ...FILE_CARS]) test(type.name + ' pulls away, climbs, stops and keeps its lane', () => {
  const straight = () => new Car(STRAIGHT, -1.7, type); let c = straight(), t = 0; while (c.kmh < 50 && t < 30) { run(c, DT, (c) => ({ ...autopilot(c, 60), throttle: 1, brake: 0 })); t += DT; } assert.ok(t > 2.8 && t < 10, 'took ' + t);
  const from = c.s; while (c.u > .05) run(c, DT, { brake: 1 }); assert.ok(c.s - from > 11 && c.s - from < 24, 'stopped in ' + (c.s - from));
  let U = 200; for (let s = 200; s < S1 - 500; s += 10) if (centre(s).g > centre(U).g) U = s; const up = new Car(U - 5, -1.7, type); run(up, 4, (c) => ({ ...autopilot(c, 30), throttle: 1, brake: 0 })); assert.ok(up.u > 2, 'climbed at ' + up.u);
  const r = new Car(START + 14, -1.7, type); let worst = 0, hits = 0, n = 0; while (r.s < finish() && n++ < 20000) { run(r, .1, (c) => autopilot(c, 45)); worst = Math.max(worst, Math.abs(r.d + 1.7)); if (r.hit) hits++; } console.log('  ', type.name, '0-50:', t.toFixed(1), 's, worst', worst.toFixed(2), 'm off line'); assert.ok(r.s >= finish() && !hits && worst < 1.6, worst + ' ' + hits);
});

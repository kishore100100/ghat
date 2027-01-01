import * as THREE from 'three';
import { carShadow } from './carshadow.js';
import { makeWorld } from './world.js';
import { makeForest, wind } from './forest.js';
import { makeVillage } from './village.js';
import { makeRoadside } from './roadside.js';
import { makeSky, makeLandscape, near } from './landscape.js';
import { Stream } from './stream.js';
import { RouteMap, Dial } from './routemap.js';
import { centre, locate, profile, flat, loadRoute, places, S1, START } from './road.js';
import { Car, autopilot, finish } from './car.js';
import { buildCar, carSurroundings } from './carmodel.js';
import { CARS, carById } from './cars.js';
import { fileCar, loadCarFile } from './filecar.js';
import { Reflections } from './reflections.js';
import { controls } from './controls.js';
import { VIEWS, viewIndex } from './views.js';
import { Menu, clock } from './menu.js';
import { Sound } from './sound.js';
import { Post } from './post.js';
import { TIMES, timeById, useLook, look } from './times.js';

const QUALITY = {
  low: { px: 6e5, mirror: false, msaa: 0, shadow: 1024, steps: 16, ao: false, plants: .4, far: 45 },
  medium: { px: 1.2e6, mirror: true, msaa: 2, shadow: 2048, steps: 24, ao: true, plants: .7, far: 65 },
  high: { px: 2.6e6, mirror: true, msaa: 4, shadow: 4096, steps: 32, ao: true, plants: 1, far: 90 },
};
const $ = (id) => document.getElementById(id), params = new URLSearchParams(location.search), canvas = $('c');
const keep = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } /* private window */ };
let time = timeById(params.get('time') || keep('time')); useLook(time);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false;
const scene = new THREE.Scene(); const sky = makeSky(); scene.add(sky);
const camera = new THREE.PerspectiveCamera(58, 1, .08, 9500);
const sun = new THREE.DirectionalLight(time.light.clone(), time.power); sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, near: 1, far: 260 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; sun.shadow.radius = 1.6;
scene.add(sun, sun.target);
const post = new Post(renderer, scene, camera, sun, look);

// --- quality: "auto" starts in the middle and steps down if the picture gets choppy
const mobile = matchMedia('(pointer: coarse)').matches; let choice = QUALITY[params.get('q')] ? params.get('q') : 'auto', quality = choice === 'auto' ? (mobile ? 'low' : 'medium') : choice, stream = null, shadowAt = null;
function apply() {
  const o = QUALITY[quality], W = innerWidth, H = innerHeight, k = Math.min(devicePixelRatio || 1, Math.sqrt(o.px / (W * H)));
  const w = Math.max(2, Math.round(W * k)), h = Math.max(2, Math.round(H * k)); renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = W / H;
  if (sun.shadow.mapSize.x !== o.shadow) { sun.shadow.mapSize.set(o.shadow, o.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.needsUpdate = true; }
  post.resize(w, h, o); shadowAt = null; $('quality').value = choice; $('quality').options[0].text = choice === 'auto' ? `Auto (${quality})` : 'Auto';
}
const stats = { frames: 0, t: 0, fps: 0, slow: 0 };
function measure(raw) {
  if (raw > .25) { stats.frames = stats.t = 0; return; } // paused or in the background: not a real speed reading
  stats.frames++; if ((stats.t += raw) < 1) return; stats.fps = stats.frames / stats.t; stats.frames = stats.t = 0;
  stats.slow = stats.fps < 26 ? stats.slow + 1 : 0; if (choice === 'auto' && stats.slow >= 3 && quality !== 'low') { quality = quality === 'high' ? 'medium' : 'low'; stats.slow = 0; apply(); }
}

// --- time of day
let skyMap = null;
function skylight() { const pm = new THREE.PMREMGenerator(renderer), dome = new THREE.Scene(); dome.add(makeSky()); skyMap?.dispose(); skyMap = pm.fromScene(dome, 0, 1, 9500); scene.environment = skyMap.texture; scene.environmentIntensity = time.ambient; pm.dispose(); dome.children[0].geometry.dispose(); dome.children[0].material.dispose(); }
function useTime(t) {
  time = t; keep('time', t.id); useLook(t); sun.color.copy(t.light); sun.intensity = t.power; post.relight(); skylight();
  // Parked cars all reflect the same picture, so it is redrawn in place.
  carSurroundings(renderer, reflected); mirror.restart(); shadowAt = null;
}

// --- car, views and actions
const status = $('load'), fail = (err) => { console.error(err); status.textContent = 'The scene could not load. Check the browser console for details.'; throw err; };
const route = await loadRoute(import.meta.env.BASE_URL + 'assets/route/').catch(fail);
// Every drive starts at Aruvankadu, and the main menu shows the car waiting there. While developing, ?s= skips the menu and starts further on.
const HOME = START + 14, direct = import.meta.env.DEV && params.has('s'), startAt = direct ? Math.min(finish() - 50, Math.max(HOME, +params.get('s') || HOME)) : HOME;
let type = carById(params.get('car') || keep('car')), car = new Car(startAt, -1.7, type), model, nav; const map = new RouteMap(), dial = new Dial(), reflected = carSurroundings(renderer), surroundings = reflected.texture, sound = new Sound(), mirror = new Reflections(renderer, scene);
const shadow = carShadow(scene, sun, camera);
// A car that comes from a file is shown as soon as it has loaded; until then the current one stays.
let wanted = null;
async function useCar(t) {
  wanted = t; if (!t.file) return putCar(t, buildCar(t, surroundings));
  try { const g = await loadCarFile(import.meta.env.BASE_URL + (quality === 'low' ? t.lite : t.file)); if (wanted === t) putCar(t, fileCar(t, g, surroundings)); } catch (e) { console.error(e); if (!model) { wanted = CARS[0]; putCar(CARS[0], buildCar(CARS[0], surroundings)); } }
}
function putCar(t, m) { model?.dispose(); type = car.type = t; model = m; scene.add(model.group); shadow.add(model.group); nav = model.screen(map.c); dial.car(t); map.last = ''; keep('car', t.id); }
await useCar(type);
let at = viewIndex(params.get('view') || keep('view') || 'chase'), view = VIEWS[at], cockpit = !!view.inside, ride = false, lookX = 0, lookY = 0, dragging = false, ending = 0, follow = car.a, started = false, parked = true, cine = !direct, trip = { s: startAt, t: 0, top: 0, ride: false }, underway = direct; // parked: handbrake on until the player touches a control
// The dashboard dial shows the speed in the driver's view, so the on-screen one is only for the outside view.
const showView = () => { model.view(cockpit && !cine); $('speed').hidden = cockpit && model.dials !== false; $('view').value = at; };
VIEWS.forEach((v, i) => $('view').add(new Option(`${i + 1}  ${v.name}`, i)));
const actions = {
  view(n) { at = typeof n === 'number' ? n : (at + 1) % VIEWS.length; view = VIEWS[at]; cockpit = !!view.inside; keep('view', view.id); showView(); lookX = lookY = 0; follow = car.a; },
  reset(s = Math.max(HOME, car.s)) { car.reset(s); follow = car.a; parked = true; },
  sound(on = !sound.on) { sound.set(on); $('sound').value = on ? 'on' : 'off'; }, menu: () => menu.shown || moving, nav: (m) => menu.nav(m), pause() { if (menu.open === 'drive' && !moving && !ending) { $('pInfo').textContent = `${((car.s - trip.s) / 1000).toFixed(1)} km driven in ${clock(trip.t)}, ${(Math.max(0, finish() - car.s) / 1000).toFixed(1)} km to Coonoor`; show('pause'); } }, horn(v) { sound.horn(v); },
};
const input = controls(actions); showView();
const HINT = { drive: '<span class="mouse"><b>Arrow keys or WASD</b> to drive, <b>C</b> for cameras, <b>Esc</b> for the menu. Drag to look around.</span><span class="touch">Hold <b>Gas</b> to drive. Slide your thumb on the left pad to steer.</span>', ride: 'Riding along. Steer, brake or accelerate to take over.' };
let hintOff = 0; const hint = (k) => { $('hint').innerHTML = HINT[k]; $('hint').classList.remove('gone'); clearTimeout(hintOff); hintOff = setTimeout(() => $('hint').classList.add('gone'), 9000); };
function show(name) { menu.show(name); input.release(); dragging = false; sound.set(sound.on, name !== 'drive'); }
$('view').addEventListener('change', (e) => { actions.view(+e.target.value); });
for (const c of CARS) { const l = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'radio', name: 'car', value: c.id, checked: c === type }), s = document.createElement('i'), n = document.createElement('b'), i = document.createElement('small'); s.style.background = c.swatch; n.textContent = c.name; i.textContent = `${c.ps} PS, ${c.M.toLocaleString('en-IN')} kg`; l.append(r, s, n, i); $('cars').append(l); r.addEventListener('change', async () => { await useCar(c); car.reset(); showView(); }); }
for (const t of TIMES) { const l = document.createElement('label'), r = Object.assign(document.createElement('input'), { type: 'radio', name: 'time', value: t.id, checked: t === time }), s = document.createElement('i'), n = document.createElement('b'), i = document.createElement('small'); s.style.background = t.swatch; n.textContent = t.name; i.textContent = t.note; l.append(r, s, n, i); $('times').append(l); r.addEventListener('change', () => useTime(t)); }
$('sound').addEventListener('change', (e) => { sound.start(); actions.sound(e.target.value === 'on'); });
for (const [id, f] of [['cam', () => actions.view()], ['stop', actions.pause]]) $(id).addEventListener('click', (e) => { e.currentTarget.blur(); f(); });
$('quality').addEventListener('change', (e) => { choice = e.target.value; if (choice !== 'auto') quality = choice; stats.slow = 0; apply(); });
for (const t of ['keydown', 'pointerdown']) addEventListener(t, () => { if (sound.on) sound.start(); });
canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); }); for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { dragging = false; });
canvas.addEventListener('pointermove', (e) => { if (dragging) { lookX = Math.max(-2.6, Math.min(2.6, lookX + e.movementX * .004)); lookY = Math.max(-.6, Math.min(.7, lookY + e.movementY * .003)); } });
addEventListener('resize', apply);

// Moves the car to another part of the road and waits until the scenery there is built.
let moving = false; const settle = async () => { stream.want(car.x, car.z); while (stream.busy) { stream.work(30); await new Promise((r) => setTimeout(r)); } shadowAt = null; };
async function travel(s) { if (moving) return; const here = Math.abs(car.s - s) < 2 && !stream.busy; moving = true; ride = false; cine = false; ending = 0; actions.reset(s); showView(); trip = { ...trip, s: car.s, t: 0, top: 0 }; if (here) { moving = false; return; } status.textContent = 'Loading the hills…'; status.classList.remove('done'); await new Promise((r) => setTimeout(r, 50)); await settle(); mirror.restart(); moving = false; status.classList.add('done'); }
const stops = [['Aruvankadu', HOME], ['Aruvankadu bazaar', 10560], ['Velankanni church', 11500], ['Coonoor station', 15740], ...places.filter((p) => p.off < 90 && p.s > HOME + 100 && p.s < finish() - 400).map((p) => [p.name, p.s])].sort((a, b) => a[1] - b[1]);
map.places(stops.slice(1).map(([name, s]) => ({ name, s })));
async function begin(riding, s = HOME) { show('drive'); await travel(s); trip = { s, t: 0, top: 0, ride: riding }; underway = true; ride = riding; started = false; hint(riding ? 'ride' : 'drive'); }
const menu = new Menu((name) => ({
  drive: () => begin(false), ride: () => begin(true), again: () => begin(trip.ride), resume: () => show('drive'), reset() { actions.reset(); show('drive'); },
  async menu() { underway = false; if (!cine) { await travel(HOME); cine = true; showView(); } show('menu'); },
})[name]());
document.addEventListener('visibilitychange', () => { if (document.hidden) actions.pause(); });

const STEP = 1 / 120; let bank = 0;
function simulate(dt, manual) {
  if (moving || (!manual && menu.open !== 'drive')) return;
  let i = manual || input.read(); if (!manual && (i.throttle || i.brake || i.steer)) { parked = ride = false; if (!started) { started = true; $('hint').classList.add('gone'); } }
  if (ride || manual) parked = false; if (parked) i.hand = true;
  if (ride) i = autopilot(car, 36); if (ending) i = { throttle: 0, brake: .7, steer: autopilot(car, 20).steer, hand: false, analog: true };
  if (started || ride || manual) { trip.t += dt; trip.top = Math.max(trip.top, car.kmh); }
  bank += dt; while (bank >= STEP) { car.step(STEP, i); bank -= STEP; }
  if (car.s < START + 3) { car.reset(START + 3); parked = true; } // the Ooty side is not built yet
  if (car.s > finish() && !ending) ending = 3;
  if (ending && (ending -= dt) <= 0) { ending = 0; underway = false; menu.results({ t: trip.t, dist: car.s - trip.s, top: trip.top }); show('end'); }
}
const eye = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
function place(dt) {
  model.update(car, dt); if (!dragging && Math.abs(car.u) > 2) { const k = Math.exp(-dt * 2.2); lookX *= k; lookY *= k; }
  const tall = innerWidth < innerHeight ? 17 : 0;
  if (cine) { // main menu: drifting slowly in front of the car
    const k = Math.sin(wind.value * .09), p = centre(car.s + 6.2 + k * .8), r = 2.5 + k * .4; camera.position.set(p.x + Math.cos(p.a) * r, p.y + 1.25 + k * .15, p.z + Math.sin(p.a) * r); const wide = innerWidth > 760 ? 1.15 : 0, c = centre(car.s - .5); camera.lookAt(c.x + Math.cos(c.a) * (-1.7 + wide), c.y + 1.25, c.z + Math.sin(c.a) * (-1.7 + wide)); camera.fov = 50 + tall;
  } else if (view.on) { // fixed to the car
    model.group.updateMatrixWorld(true); eye.set(...model.eye(view.on, cockpit, view.id)).applyMatrix4(model.body.matrixWorld); camera.position.copy(eye);
    model.body.getWorldQuaternion(q); e.set(view.tilt + lookY, lookX + (view.yaw || 0) - (cockpit ? car.steer * .35 : 0), 0); camera.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(e)); camera.fov = view.fov + tall;
  } else { // following behind, held between the walls and above the ground
    follow += Math.atan2(Math.sin(car.a - follow), Math.cos(car.a - follow)) * Math.min(1, dt * view.lag); const a = follow - lookX - (view.turn || 0), D = view.back + (view.turn ? 0 : Math.abs(car.u) * .05);
    let x = car.x - Math.sin(a) * D, z = car.z + Math.cos(a) * D, floor = car.y - 9; if (!view.over) { const p = locate(x, z, car.s - Math.cos(a - car.a) * D), L = -flat(p.s, -1) + .9, H = flat(p.s, 1) - .9, d = Math.max(Math.max(L, -6), Math.min(Math.min(H, 6), p.d)), c = centre(p.s); x = c.x + Math.cos(c.a) * d; z = c.z + Math.sin(c.a) * d; floor = c.y + profile(p.s, d) + .5; }
    camera.position.set(x, Math.max(floor, car.y + view.up + lookY * D * .5), z); const ahead = view.look; camera.lookAt(car.x + Math.sin(a) * ahead, car.y + view.aim + centre(car.s).g * ahead * .6, car.z - Math.cos(a) * ahead); camera.fov = view.fov + tall + Math.min(8, Math.abs(car.u) * .3);
  }
  camera.updateProjectionMatrix(); sky.position.copy(camera.position);
  stream.update(car.x, car.z, QUALITY[quality]);
  // The shadow area stays ahead of the car and moves in whole steps, so shadows don't shimmer.
  const key = Math.round(car.s / 10); if (key !== shadowAt || (stream.changed && !stream.busy)) { shadowAt = key; stream.changed = false; const p = centre(key * 10 + 34); sun.target.position.set(p.x, p.y, p.z); sun.position.copy(sun.target.position).addScaledVector(look.sunDir, 130); sun.shadow.needsUpdate = true; }
  shadow.move(car.x, car.y, car.z, look.sunDir); renderer.shadowMap.needsUpdate = true;
}
// Low quality keeps the simple drawn surroundings.
function reflect() { if (!QUALITY[quality].mirror) return model.reflect(surroundings); if (menu.open === 'pause' || menu.open === 'end') return; mirror.step(model.group, stream); model.reflect(mirror.texture || surroundings); }
function hud() { dial.show(car, parked ? 'P' : car.gear < 0 ? 'R' : String(car.gear)); if (map.show(car)) nav.needsUpdate = true; }
let last = 0;
function frame(now) {
  const t = now / 1000, raw = t - (last || t), dt = Math.min(.1, raw); last = t; wind.value = t; post.fog.uniforms.base.value = car.y; input.poll(); if (menu.open === 'drive') measure(raw); simulate(dt); place(menu.open === 'pause' || menu.open === 'end' ? 0 : dt); sound.update(car, cockpit); hud(); renderer.info.reset(); post.render(t); reflect(); requestAnimationFrame(frame);
}

const manager = new THREE.LoadingManager();
try {
  const [far, forest] = await Promise.all([fetch(import.meta.env.BASE_URL + 'assets/route/far.bin').then((r) => { if (!r.ok) throw new Error('Could not load far.bin'); return r.arrayBuffer(); }), makeForest(manager)]);
  skylight();
  const land = makeLandscape(route.far, far); scene.add(land.land, ...land.homes); near.value.set(car.x, car.z);
  const world = makeWorld(); stream = new Stream(scene, world, forest, makeVillage(), makeRoadside(world.tar, surroundings), land); await settle(); apply(); if (direct) { show('drive'); hint('drive'); } else show('menu'); requestAnimationFrame(frame); setTimeout(() => { status.classList.add('done'); }, 600);
} catch (err) { fail(err); }

// Used by automated checks.
window.__scene = { useTime(id) { useTime(timeById(id)); }, async useCar(id) { await useCar(carById(id)); car.reset(); showView(); }, get model() { return model; }, renderer, scene, camera, car, post, mirror, stream, settle, travel, stats, actions, VIEWS, get quality() { return quality; }, setQuality(v) { choice = quality = v; apply(); }, look(x, y) { lookX = x; lookY = y; }, sim(sec, i) { for (let t = 0; t < sec; t += 1 / 60) { simulate(1 / 60, i || autopilot(car, 38)); place(1 / 60); } hud(); return settle(); } };

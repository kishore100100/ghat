// Needs: npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
// node tools/convert-jeep.mjs raw.glb private/jeep/jeep.gltf 1 1024   and   node tools/convert-jeep.mjs raw.glb private/jeep-lite/jeep.gltf .3 512
// Turns the downloaded Jeep into the game's form: facing -z, balance point at 0, wheels and steering wheel as their own parts, few materials.
import { NodeIO, Document } from '@gltf-transform/core'; import { ALL_EXTENSIONS, KHRMaterialsClearcoat } from '@gltf-transform/extensions';
import { prune, dedup, join, weld, simplify, textureCompress, quantize } from '@gltf-transform/functions'; import { MeshoptSimplifier } from 'meshoptimizer'; import sharp from 'sharp'; import { mkdirSync } from 'node:fs'; import { dirname } from 'node:path';
await MeshoptSimplifier.ready;
const [, , src, out, ratio, tex] = process.argv, io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src), R = doc.getRoot(), scene = R.listScenes()[0], buf = R.listBuffers()[0], MID = .125, UP = .031, WHEEL = new Set(['tyre', 'disk', 'bolt', 'silver', 'material_64', 'badge', 'calliper']);
const mul = (m, x, y, z, w) => [0, 1, 2].map((i) => m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i] * w), parts = new Map(), mats = new Map();
const clear = doc.createExtension(KHRMaterialsClearcoat);
function merged(m, name) { // materials that differ only in colour become one, with the colour kept on the corners
  const c = m.getBaseColorFactor(), blend = m.getAlphaMode() === 'BLEND', id = (t) => t ? R.listTextures().indexOf(t) : '-';
  const cc = m.getExtension('KHR_materials_clearcoat'), rough = Math.round(m.getRoughnessFactor() * 4) / 4, key = [id(m.getBaseColorTexture()), id(m.getOcclusionTexture()), id(m.getMetallicRoughnessTexture()), id(m.getNormalTexture()), m.getAlphaMode(), blend ? c[3] : 1, rough, !!cc].join();
  if (!mats.has(key)) { m.setBaseColorFactor([1, 1, 1, blend ? c[3] : 1]); m.setRoughnessFactor(rough); mats.set(key, m); } return [mats.get(key), c];
}
const jobs = []; for (const n of R.listNodes()) { const mesh = n.getMesh(); if (mesh) jobs.push([n.getWorldMatrix(), mesh, n]); }
const put = (part, prim) => { if (!parts.has(part)) parts.set(part, doc.createMesh(part)); parts.get(part).addPrimitive(prim); };
const hub = {}; let steer = null;
for (const [M, mesh] of jobs) for (const p of mesh.listPrimitives()) {
  const name = p.getMaterial().getName(); if (name === 'shadow') continue;
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), I = p.getIndices().getArray(), n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), v = [];
  for (let i = 0; i < n; i++) { const a = mul(M, ...P.getElement(i, v), 1); pos.set([-a[0], a[1] + UP, -(a[2] - MID)], i * 3); const b = mul(M, ...N.getElement(i, v), 0), l = Math.hypot(...b) || 1; nor.set([-b[0] / l, b[1] / l, -b[2] / l], i * 3); }
  const [mat, raw] = merged(p.getMaterial(), name), dark = Math.max(...raw.slice(0, 3)) < .06, col = name === 'interior_part' ? [.12, .115, .105, 1] : dark && mat.getAlphaMode() !== 'BLEND' ? raw.map((v) => .024 + v) : raw /* the file's blacks are darker than any real plastic or rubber */, groups = new Map(), at = (i, k) => pos[i * 3 + k], add = (g, t) => { (groups.get(g) || groups.set(g, []).get(g)).push(I[t], I[t + 1], I[t + 2]); };
  const spare = [...Array(n).keys()].every((i) => at(i, 2) > 2.1), wheel = WHEEL.has(name) && !spare;
  if (name === 'interior_part') { // connected pieces; the steering wheel is every piece that lies inside its box
    const up = new Int32Array(n).map((_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, weldM = new Map();
    for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((q) => Math.round(at(i, q) * 5000)).join(); if (weldM.has(k)) up[find(i)] = find(weldM.get(k)); else weldM.set(k, i); }
    for (let t = 0; t < I.length; t += 3) { up[find(I[t])] = find(I[t + 1]); up[find(I[t + 1])] = find(I[t + 2]); }
    const box = new Map(); for (let i = 0; i < n; i++) { const r = find(i), b = box.get(r) || box.set(r, [9, 9, 9, -9, -9, -9, 0]).get(r); for (let q = 0; q < 3; q++) { b[q] = Math.min(b[q], at(i, q)); b[q + 3] = Math.max(b[q + 3], at(i, q)); } b[6]++; }
    const ring = [...box].filter(([, b]) => b[3] < -.1 && b[3] - b[0] > .3 && b[3] - b[0] < .44 && b[4] - b[1] > .25 && b[4] - b[1] < .45 && b[5] < -.1 && b[2] > -.9); if (out.includes('lite') === false) console.log('steering candidates', ring.map(([, b]) => b.map((x) => +x.toFixed(2)).join(' ')));
    const big = ring.sort((a, b) => b[1][6] - a[1][6])[0]?.[1], inBox = new Set(); if (big) { for (const [r, b] of box) if ([0, 1, 2].every((q) => b[q] >= big[q] - .012 && b[q + 3] <= big[q + 3] + .012)) inBox.add(r); steer = [0, 1, 2].map((q) => (big[q] + big[q + 3]) / 2); steer.push(Math.atan2(big[5] - big[2], big[4] - big[1])); }
    for (let t = 0; t < I.length; t += 3) add(inBox.has(find(I[t])) ? 'steering' : 'inside', t);
  } else for (let t = 0; t < I.length; t += 3) { const a = I[t]; let g = 'body'; if (wheel) g = (name === 'calliper' ? 'calliper' : 'wheel') + (at(a, 2) < 0 ? 'F' : 'R') + (at(a, 0) < 0 ? 'L' : 'R'); else if (mat.getAlphaMode() === 'BLEND' && /light_glass|Dark_glass/.test(name)) g = 'glass'; else if (/break_lights|TB_light|^red_|reflectors|^inner_gls|Side_red/.test(name)) g = 'brake'; add(g, t); }
  for (const [g, idx] of groups) {
    const q = doc.createPrimitive().setMaterial(mat), map = new Map(), list = []; const ix = new Uint32Array(idx.map((i) => { if (!map.has(i)) { map.set(i, list.length); list.push(i); } return map.get(i); }));
    const attr = (type, get, k) => { const a = new Float32Array(list.length * k); list.forEach((i, j) => a.set(get(i), j * k)); return doc.createAccessor().setType(type).setArray(a).setBuffer(buf); };
    if (/^wheel/.test(g) && name === 'tyre') { const b = [9, 9, 9, -9, -9, -9]; for (const i of list) for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], at(i, c)); b[c + 3] = Math.max(b[c + 3], at(i, c)); } hub[g.slice(-2)] = [0, 1, 2].map((c) => (b[c] + b[c + 3]) / 2).concat(b[4] - b[1]); }
    q.setAttribute('POSITION', attr('VEC3', (i) => pos.subarray(i * 3, i * 3 + 3), 3)).setAttribute('NORMAL', attr('VEC3', (i) => nor.subarray(i * 3, i * 3 + 3), 3)).setAttribute('COLOR_0', attr('VEC3', () => col.slice(0, 3), 3)); for (const u of ['TEXCOORD_0', 'TEXCOORD_1']) { const A = p.getAttribute(u); q.setAttribute(u, attr('VEC2', (i) => A ? A.getElement(i, []) : [0, 0], 2)); }
    q.setIndices(doc.createAccessor().setType('SCALAR').setArray(ix).setBuffer(buf)); put(g, q);
  }
}
for (const n of R.listNodes()) n.dispose(); const old = new Set(jobs.map((j) => j[1])); for (const m of old) m.dispose();
for (const [g, mesh] of parts) { // parts that turn are stored around their own middle
  const h = /^(wheel|calliper)/.test(g) ? hub[g.slice(-2)] : g === 'steering' ? steer : [0, 0, 0]; for (const p of mesh.listPrimitives()) { const A = p.getAttribute('POSITION'), a = A.getArray().slice(); for (let i = 0; i < a.length; i++) a[i] -= h[i % 3]; A.setArray(a); } const n = doc.createNode(g).setMesh(mesh).setTranslation(h.slice(0, 3)).setExtras({ hub: h.slice(0, 3), ...(g === 'steering' ? { tilt: steer[3] } : {}) }); scene.addChild(n); }
console.log('hubs', JSON.stringify(hub), 'steer', steer, 'materials', mats.size);
// One draw per material within each part
const { joinPrimitives } = await import('@gltf-transform/functions'); for (const mesh of R.listMeshes()) { const by = new Map(); for (const p of mesh.listPrimitives()) (by.get(p.getMaterial()) || by.set(p.getMaterial(), []).get(p.getMaterial())).push(p); for (const [, l] of by) if (l.length > 1) { const j = joinPrimitives(l); for (const p of l) { mesh.removePrimitive(p); p.dispose(); } mesh.addPrimitive(j); } }
await doc.transform(weld(), ...(+ratio < 1 ? [simplify({ simplifier: MeshoptSimplifier, ratio: +ratio, error: .0012 })] : []), prune({ keepAttributes: false, keepExtras: true }), dedup(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [+tex, +tex], quality: 86 }), quantize({ quantizePosition: 15 }));
let tris = 0, draws = 0; for (const n of R.listNodes()) { const t = n.getMesh()?.listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0) || 0; tris += t; draws += n.getMesh()?.listPrimitives().length || 0; } console.log(out, 'triangles', tris, 'draws', draws, R.listNodes().map((n) => n.getName()).join(' '));
R.listTextures().forEach((t, i) => t.setURI(`t${i}.webp`)); buf.setURI('jeep.bin'); mkdirSync(dirname(out), { recursive: true }); await io.write(out, doc);

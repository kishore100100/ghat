// Builds a car from its body lines (cars.js), surface drawings (carart.js) and cabin (cabin.js).
// Local axes: x right, y up, -z forward. z = 0 is the balance point.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from './world.js';
import { makeSky } from './landscape.js';
import { drawCar, VIEW, AW, AH } from './carart.js';
import { buildCabin } from './cabin.js';

// Smooth curve through [position, value] points.
const curve = (p) => (x) => {
  let i = 0; while (i < p.length - 2 && x > p[i + 1][0]) i++; const m = (k) => { const a = p[Math.max(0, k - 1)], b = p[Math.min(p.length - 1, k + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
  const [a, y] = p[i], [b, w] = p[i + 1], h = b - a, t = Math.min(1, Math.max(0, (x - a) / h)), u = 1 - t; return y * (1 + 2 * t) * u * u + m(i) * h * t * u * u + w * t * t * (3 - 2 * t) - m(i + 1) * h * t * t * u;
};
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// fine = how closely the surface is divided: 1 for the car being driven, less for parked ones.
function shape(car, fine = 1) {
  const B = Object.fromEntries(Object.entries(car.B).map(([k, p]) => [k, curve(p)])), { Z0, Z1, REAR } = car, tail = curve(car.tail), nose = curve(car.nose), N = fine < 1 ? 3 : 8, F0 = fine < 1 ? 8 : 20, R0 = fine < 1 ? 14 : 44; B.Z0 = Z0;
  // Half of the outline across the car at z, from under the sill up to the middle of the roof. The third value marks the top surfaces.
  const section = (z) => {
    const w = B.wide(z), ty = B.topY(z), ry = B.railY(z), rx = B.railX(z), cy = B.creaseY(z), bx = B.beltX(z), by = B.beltY(z);
    const p = [[0, .17], [w * .63, .17], [w * .93, .205], [w * .97, .32], [w * .982, .56], [w * .984, cy - .035], [w, cy], [bx + (w - bx) * .45, (cy + by) / 2 + .012], [bx, by], [rx, ry], [rx * .56, ry + (ty - ry) * .8], [0, ty]], out = [];
    const at = (i) => i < 0 ? [-p[1][0], p[1][1]] : i >= p.length ? [-p.at(-2)[0], p.at(-2)[1]] : p[i];
    for (let i = 0; i < p.length - 1; i++) { const P = [at(i - 1), p[i], p[i + 1], at(i + 2)], d = (a, b) => Math.max(.02, Math.hypot(a[0] - b[0], a[1] - b[1])) ** .5, t1 = d(P[0], P[1]), t2 = t1 + d(P[1], P[2]), t3 = t2 + d(P[2], P[3]);
      for (let k = 0; k < N; k++) { const t = t1 + (t2 - t1) * k / N, m = (a, b, u, v) => [0, 1].map((c) => (a[c] * (v - t) + b[c] * (t - u)) / (v - u)), a = m(P[0], P[1], 0, t1), b = m(P[1], P[2], t1, t2), c = m(P[2], P[3], t2, t3), q = m(m(a, b, 0, t2), m(b, c, t1, t3), t1, t2); out.push([Math.max(0, q[0]), q[1], i >= 9 ? 1 : 0]); } }
    out.push([0, ty, 1]); return out;
  };
  const hw = car.halfW, bowFront = (x, y, z) => z + .2 * (Math.abs(x) / hw) ** 2.6 * Math.max(0, 1 - (z - Z0) / .75) ** 1.5 + Math.max(0, y - .47) * car.noseUp * Math.max(0, 1 - (z - Z0) / .3), bowRear = (x, y, z) => z - (car.rearBow ?? .17) * (Math.abs(x) / hw) ** 2.6 * Math.max(0, 1 - (Z1 - z) / .6) ** 1.5;
  // The metal turns out slightly around each wheel.
  const flare = (x, y, z) => { let f = 0; for (const a of [-car.LF, car.LR]) { const r = Math.hypot(y - car.WR - .009, z - a) - car.WR - .034; f = Math.max(f, step(-.03, .0, r) * (1 - step(.0, .085, r))); } return x > hw * .7 ? x + f * .012 : x; };
  const rows = [], front = section(Z0), rear = section(Z1);
  for (let i = F0; i >= 1; i--) { const a = i / F0 * Math.PI / 2, k = Math.cos(a) ** .55, q = Math.sin(a) ** .55; rows.push(front.map(([x, y]) => { const X = x * k, Y = .47 + (y - .47) * k; return [X, Y, bowFront(X, Y, Z0) - (.19 + nose(Y)) * q, 0]; })); }
  const L = Math.round((Z1 - Z0) * 32 * fine); for (let i = 0; i <= L; i++) { const z = Z0 + (Z1 - Z0) * i / L; rows.push(section(z).map(([x, y, t]) => [flare(x, y, z), y, z < 0 ? bowFront(x, y, z) : bowRear(x, y, z), t])); }
  for (let i = 1; i <= R0; i++) { const k = 1 - (i / R0) ** 1.8, q = (1 - k ** 4.5) ** (1 / 4.5); rows.push(rear.map(([x, y]) => { const X = x * k, Y = car.rearY + (y - car.rearY) * k; return [X, Y, bowRear(X, Y, Z1) + (REAR + tail(Y)) * q, 0]; })); }
  const n = rows[0].length, pos = [], top = [], idx = [];
  for (const e of [1, -1]) { const b = pos.length / 3; for (const r of rows) for (const p of r) { pos.push(p[0] * e, p[1], p[2]); top.push(p[3]); } for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < n - 1; k++) { const a = b + i * n + k, c = a + n; e > 0 ? idx.push(a, a + 1, c, c, a + 1, c + 1) : idx.push(a, c, a + 1, c, c + 1, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aTop', new THREE.Float32BufferAttribute(top, 1)); g.setIndex(idx); g.computeVertexNormals();
  const M = g.attributes.normal, v = new THREE.Vector3(); for (let i = 0; i < M.count; i++) if (Math.abs(pos[i * 3]) < 1e-5) { v.set(0, M.getY(i), M.getZ(i)).normalize(); M.setXYZ(i, v.x, v.y, v.z); }
  return { geo: g, B, back: (x, y) => bowRear(x, y, Z1) + REAR + tail(y), fore: (x, y) => bowFront(x, y, Z0) - .19 - nose(y), side: (z, y) => { const s = section(z); let best = 0; for (let i = 1; i < s.length; i++) if ((s[i - 1][1] - y) * (s[i][1] - y) <= 0) { const t = (y - s[i - 1][1]) / (s[i][1] - s[i - 1][1] || 1); best = Math.max(best, s[i - 1][0] + (s[i][0] - s[i - 1][0]) * t); } return best; } };
}

// What the paint and glass reflect: the sky, a line of trees and hills, and the road.
// Used for parked cars, and for every car on low quality. Pass an earlier result to redraw it in place.
export function carSurroundings(renderer, into = null) {
  const s = new THREE.Scene(), c = document.createElement('canvas'); c.width = 2048; c.height = 256; const g = c.getContext('2d'); let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; s.add(makeSky());
  for (const [y, h, col] of [[150, 30, '#51705a'], [176, 34, '#38532f'], [205, 40, '#1f3317']]) for (let i = 0; i < 260; i++) { const x = rnd() * 2048, r = h * (.4 + rnd() * .7) * (col === '#1f3317' && rnd() > .82 ? 1.9 : 1); g.fillStyle = col; for (const w of [-2048, 0, 2048]) { g.beginPath(); g.ellipse(x + w, y + 20, r * .75, r, 0, 0, 7); g.fill(); } } g.fillStyle = '#1f3317'; g.fillRect(0, 214, 2048, 42);
  for (let i = 0; i < 26; i++) { g.fillStyle = ['#b9b2a2', '#9fb6bd', '#c79a84', '#8f8a80'][i % 4]; g.fillRect(rnd() * 2048, 178 + rnd() * 20, 14 + rnd() * 30, 18); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const ring = new THREE.Mesh(new THREE.CylinderGeometry(100, 100, 46, 64, 1, true), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, toneMapped: false })); ring.position.y = 19; s.add(ring);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(100, 48), new THREE.MeshBasicMaterial({ color: 0x5b5a55, toneMapped: false })); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.2; s.add(ground);
  const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); new THREE.CubeCamera(.1, 9500, cube).update(renderer, s);
  const pm = new THREE.PMREMGenerator(renderer), out = pm.fromCubemap(cube.texture, into); pm.dispose(); cube.dispose(); t.dispose(); s.traverse((m) => { m.geometry?.dispose(); m.material?.dispose(); }); return out;
}

const rect = ([x, y, w, h]) => `vec4(${(x / AW).toFixed(6)},${(y / AH).toFixed(6)},${(w / AW).toFixed(6)},${(h / AH).toFixed(6)})`;
const span = (v) => `vec4(${v.slice(4).map((n) => n.toFixed(4)).join(',')})`;
const MAP = `
  varying float vT;varying vec3 vP,vEye;uniform float uSeated,uBrake;uniform vec4 uAt,uArch;uniform sampler2D aC,aM,aH;
  int viewOf(vec3 p){return vT>.5?3:p.z<uAt.y?0:p.z>uAt.w?1:2;}
  vec2 at(int v,vec3 p){float ax=abs(p.x);vec4 r,s;vec2 q;if(v==0){r=${rect(VIEW.front)};s=${span(VIEW.front)};q=vec2(ax+max(0.,p.z-uAt.x),p.y);}else if(v==1){r=${rect(VIEW.rear)};s=${span(VIEW.rear)};q=vec2(ax+max(0.,uAt.z-p.z),p.y);}else if(v==2){r=${rect(VIEW.side)};s=${span(VIEW.side)};q=vec2(p.z,p.y);}else{r=${rect(VIEW.top)};s=${span(VIEW.top)};q=vec2(p.z,ax);}
    q=clamp(vec2((q.x-s.x)/(s.y-s.x),(q.y-s.z)/(s.w-s.z)),.002,.998);return vec2(r.x+q.x*r.z,1.-(r.y+(1.-q.y)*r.w));}
  bool wheelHole(){return abs(vP.x)>uArch.w&&min(length(vP.yz-vec2(uArch.x+.009,uArch.y)),length(vP.yz-vec2(uArch.x+.009,uArch.z)))<uArch.x+.034;}
  bool cutAway(){return uSeated>.5&&vP.y>.35&&vP.z>-.72;}`;
const VERT = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTop;varying float vT;varying vec3 vP,vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position;vT=aTop;\n#ifdef USE_INSTANCING\nvEye=(inverse(modelMatrix*instanceMatrix)*vec4(cameraPosition,1.)).xyz;\n#else\nvEye=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;\n#endif\n'); };

function skin(car, U) {
  const paint = new THREE.MeshPhysicalMaterial({ ...car.paint, clearcoat: 1, clearcoatRoughness: .025, side: THREE.DoubleSide });
  paint.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U); VERT(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE_GLSL}${MAP}`).replace('#include <color_fragment>', '').replace('#include <map_fragment>', `
      #ifdef USE_COLOR
      diffuseColor.rgb*=vColor.rgb;
      #endif
      if(cutAway()||wheelHole())discard;
      int vw=viewOf(vP);vec2 uv0=at(vw,vP),gx=at(vw,vP+dFdx(vP))-uv0,gy=at(vw,vP+dFdy(vP))-uv0;vec4 h0=textureGrad(aH,uv0,gx,gy);if(h0.b>.5)discard;
      float hx=textureGrad(aH,uv0+gx,gx,gy).r-h0.r,hy=textureGrad(aH,uv0+gy,gx,gy).r-h0.r,lens=0.,wall=1.;vec2 uv1=uv0;
      if(h0.g>.02&&gl_FrontFacing){ // things set back behind the surface: look along the line of sight to where they really are
        vec3 ray=normalize(vP-vEye),fn=normalize(cross(dFdx(vP),dFdy(vP)));float deep=h0.g*.15;vec3 p1=vP+ray*min(deep/max(.3,abs(dot(ray,fn))),.12);uv1=at(vw,p1);lens=1.;if(textureGrad(aH,uv1,gx,gy).g<.02){wall=.25;uv1=uv0;}}
      vec4 pc=textureGrad(aC,uv1,gx,gy);vec3 pm=textureGrad(aM,uv1,gx,gy).rgb;if(lens>.5)pc.a=1.;float glow=vw==0?2.2:vw==1?.35+2.6*uBrake:0.;pc.rgb*=wall;
      float nv=abs(dot(normalize(vNormal),normalize(vViewPosition))),bare=1.-pc.a;
      { // metal flakes: tiny sparkles up close, and a deeper colour seen edge-on
        float px=length(fwidth(vP))*1400.;vec3 fc=floor(vP*1400.);float fl=fract(sin(dot(fc,vec3(12.99,78.23,37.72)))*43758.5);diffuseColor.rgb*=mix(1.,.72+.6*fl*fl,clamp(1.2-px,0.,1.)*metalness)*mix(.62,1.08,pow(nv,.7)); }
      diffuseColor.rgb=mix(diffuseColor.rgb,pc.rgb,pc.a);
      float dirt=smoothstep(.46,.2,vP.y+fb(vP.zy*5.)*.2)*.16*(1.-uSeated);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.13,.1),dirt);
      if(!gl_FrontFacing){diffuseColor.rgb=vec3(.02);bare=0.;pc=vec4(.02,.02,.02,1.);pm=vec3(0.,.95,0.);glow=0.;}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(roughnessFactor,pm.g,pc.a),.85,dirt);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor,pm.r,pc.a)*(1.-dirt);')
      .replace('#include <normal_fragment_maps>', `vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1)*faceDirection;normal=normalize(abs(dt)*normal-sign(dt)*(hx*r1+hy*r2)*.0255*(gl_FrontFacing?1.:0.));`)
      .replace('#include <clearcoat_normal_fragment_begin>', 'vec3 clearcoatNormal=lens>.5?nonPerturbedNormal:normal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=pc.rgb*pm.b*pc.a*glow;')
      // Close to the ground the paint would really reflect the shaded road under and beside the car, and panel gaps let little light out.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {float up=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix).y,ny=inverseTransformDirection(normal,viewMatrix).y;
        float reach=max(vP.y,.02)*sqrt(max(0.,1.-up*up))/max(-up,.001),near=up<0.?mix(.3,1.,smoothstep(.1,1.5,reach)):1.;
        float low=mix(1.,.45+.55*smoothstep(.1,.75,vP.y),clamp(.5-ny*.5,0.,1.)),gap=mix(1.,smoothstep(.36,.49,h0.r),.7);
        reflectedLight.indirectDiffuse*=low*gap;reflectedLight.indirectSpecular*=near*gap;reflectedLight.directDiffuse*=mix(1.,gap,.6);
        #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect*=near*gap;
        #endif
        }`)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat*=gl_FrontFacing?max(max(bare,lens),step(pm.g,.15))*(1.-dirt*2.):0.;');
  };
  paint.customProgramCacheKey = () => 'car-paint';
  const glass = new THREE.MeshStandardMaterial({ color: 0x04080a, roughness: .02, metalness: 0, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, envMapIntensity: 1.6 });
  glass.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); VERT(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${MAP}`).replace('#include <map_fragment>', 'int vw=viewOf(vP);vec2 uv0=at(vw,vP);if(textureGrad(aH,uv0,at(vw,vP+dFdx(vP))-uv0,at(vw,vP+dFdy(vP))-uv0).b<.5)discard;').replace('#include <opaque_fragment>', 'gl_FragColor=vec4(outgoingLight,vw==3&&vP.z<.2?.5:.92);').replace('#include <premultiplied_alpha_fragment>', ''); };
  glass.customProgramCacheKey = () => 'car-glass'; return [paint, glass];
}

const text = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; draw(g); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

// Joins still parts that share a material, so the whole car takes few draw calls.
function join(group, keep = []) {
  group.updateWorldMatrix(true, true); const inv = group.matrixWorld.clone().invert(), sets = new Map(), old = [];
  group.traverse((m) => { if (!m.isMesh || m.castShadow || m.userData.single) return; for (let p = m; p; p = p.parent) if (keep.includes(p)) return; const k = m.material.uuid + (m.userData.door ? 'd' : ''); if (Array.isArray(m.material)) return; (sets.get(k) || sets.set(k, []).get(k)).push(m); });
  for (const list of sets.values()) { const gs = list.map((m) => { let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); const M = inv.clone().multiply(m.matrixWorld); g.applyMatrix4(M); if (M.determinant() < 0) { for (const a of Object.values(g.attributes)) { const n = a.itemSize, v = a.array; for (let i = 0; i < v.length; i += n * 3) for (let k = 0; k < n; k++) { const q = v[i + n + k]; v[i + n + k] = v[i + 2 * n + k]; v[i + 2 * n + k] = q; } } } return g; }); const one = new THREE.Mesh(mergeGeometries(gs), list[0].material); one.receiveShadow = true; one.userData.door = list[0].userData.door; for (const m of list) { for (const c of [...m.children]) group.attach(c); m.removeFromParent(); old.push(m); } group.add(one); }
}

export function buildCar(car, env) {
  const root = new THREE.Group(), body = new THREE.Group(), outside = new THREE.Group(), inside = new THREE.Group(); root.add(body); body.add(outside, inside);
  const std = (o) => new THREE.MeshStandardMaterial(o), chrome = std({ color: 0xd5d9da, metalness: 1, roughness: .1 }), dark = std({ color: 0x0c0d0e, roughness: .6 }), rubber = std({ color: 0x131313, roughness: .9 }), pit = std({ color: 0x060606, roughness: 1, side: THREE.DoubleSide }), mirrorGlass = std({ color: 0x7f8a90, metalness: 1, roughness: .06, envMapIntensity: .8 });
  const plain = new THREE.MeshPhysicalMaterial({ ...car.paint, clearcoat: 1, clearcoatRoughness: .03 });
  const add = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.receiveShadow = true; parent.add(m); return m; };
  const S = shape(car), [aC, aM, aH] = drawCar(car.id, S.B), U = { uSeated: { value: 0 }, uBrake: { value: 0 }, uAt: { value: new THREE.Vector4(...car.frontAt, ...car.rearAt) }, uArch: { value: new THREE.Vector4(car.WR, -car.LF, car.LR, car.halfW * .57) }, aC: { value: aC }, aM: { value: aM }, aH: { value: aH } };
  const [paint, glassMat] = skin(car, U), { LF, LR, WR, track: TRACK, halfW: HW } = car; add(outside, S.geo, paint).castShadow = true; const glass = add(outside, S.geo, glassMat); glass.renderOrder = 2; glass.userData.single = true;

  // --- details that stand proud of the body
  const boxy = (g, n) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const v = [p.getX(i), p.getY(i), p.getZ(i)].map((a) => a / .1), l = v.reduce((s, a) => s + Math.abs(a) ** n, 0) ** (1 / n) || 1; p.setXYZ(i, v[0] / l * .1, v[1] / l * .1, v[2] / l * .1); } g.computeVertexNormals(); return g; };
  const door = (m) => { m.userData.door = true; return m; }, k = HW / .876;
  for (const e of [-1, 1]) {
    const [mx, my, mz] = car.mirror, pod = door(add(outside, boxy(new THREE.SphereGeometry(.1, 40, 28), 3), plain, e * mx, my, mz)); pod.scale.set(1.08 * k, .74, .66); const cup = door(add(outside, boxy(new THREE.SphereGeometry(.1, 40, 12, 0, 6.2832, 1.85), 3), dark, e * mx, my - .003, mz)); cup.scale.set(1.11 * k, .8, .72);
    door(add(outside, boxy(new THREE.CircleGeometry(.088, 40), 3), mirrorGlass, e * mx, my + .001, mz + .075, -.14)).scale.set(.94 * k, .6, 1); door(add(outside, new THREE.BoxGeometry(.13, .035, .07), dark, e * (mx - .1), my - .035, mz - .02, 0, 0, e * .15)); if (car.id !== 'alto') door(add(outside, new THREE.BoxGeometry(.09 * k, .008, .02), std({ color: 0xd9801f, roughness: .2 }), e * (mx + .015), my + .006, mz - .062, 0, e * -.25));
    for (const [z, y] of car.handles) { const x = S.side(z, y); add(outside, new THREE.SphereGeometry(.05, 24, 12), pit, e * (x - .016), y, z + .01).scale.set(.38, .5, 1.05); add(outside, new THREE.CapsuleGeometry(.0115, .15, 6, 14), car.chromeHandles ? chrome : car.id === 'alto' ? dark : plain, e * (x + .017), y + .004, z, Math.PI / 2).scale.set(.75, 1, 1.15); for (const q of [-.075, .075]) add(outside, new THREE.BoxGeometry(.02, .018, .02), dark, e * (x + .007), y + .004, z + q); }
    for (const z of [-LF, LR]) { const r = WR + .042; add(outside, new THREE.CylinderGeometry(r, r, .4, 40, 1, true, -.35, Math.PI + .7), pit, e * (HW - .216), WR + .009, z, 0, 0, Math.PI / 2); add(outside, new THREE.CircleGeometry(r, 40), pit, e * (HW - .405), WR + .009, z, 0, e * Math.PI / 2); }
    const w = add(outside, new THREE.BoxGeometry(e > 0 ? .56 * k : .46 * k, .012, .016), dark, e > 0 ? .2 * k : -.42 * k, S.B.topY(car.wipers + .02) + .012, car.wipers + .02, 0, 0, e * .012); w.rotation.y = e > 0 ? .05 : .03;
  }
  if (car.fin) { const fin = new THREE.Shape(); fin.moveTo(-.09, 0); fin.quadraticCurveTo(.03, .03, .075, .062); fin.lineTo(.085, 0); add(outside, new THREE.ExtrudeGeometry(fin, { depth: .012, bevelSize: .008, bevelThickness: .008 }), plain, .006, car.fin[0], car.fin[1], 0, -Math.PI / 2); } else add(outside, new THREE.CylinderGeometry(.003, .005, .32, 8), dark, 0, 1.58, .18, .5);
  const by = { slavia: .775, city: .655, alto: .712 }[car.id]; add(outside, new THREE.CylinderGeometry(.036, .036, .014, 32), chrome, 0, by, S.fore(0, by) - .004, Math.PI / 2 - .2); add(outside, new THREE.CylinderGeometry(.027, .027, .016, 32), dark, 0, by, S.fore(0, by) - .006, Math.PI / 2 - .2);
  // number plates (0000 is not a normal issued number)
  const pt = text(1024, 220, (g) => { g.fillStyle = '#f4f4ef'; g.fillRect(0, 0, 1024, 220); g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(10, 10, 1004, 200); g.fillStyle = '#0c0c0c'; g.font = 'bold 142px Bahnschrift, Arial Narrow, Arial'; g.fillText(car.plate, 540, 116, 880); g.fillStyle = '#1c4fa3'; g.font = 'bold 34px Arial'; g.fillText('IND', 56, 160); }), pmat = std({ map: pt, roughness: .45 });
  const slab = (y, z, r) => { const m = add(outside, new THREE.BoxGeometry(.5, .11, .01), [dark, dark, dark, dark, pmat, dark], 0, y, z); m.rotation.y = r; }; slab(car.plates[0][1], S.fore(0, car.plates[0][1]) - .012, Math.PI); slab(car.plates[1][0], S.back(0, car.plates[1][0]) + .008, 0);
  for (const [word, x, y, w, h] of car.words) { const n = text(1024, Math.round(1024 * h / w), (g) => { const H = g.canvas.height; g.fillStyle = '#fff'; g.font = `900 ${H * .86}px Arial`; const c = [...word]; c.forEach((ch, i) => g.fillText(ch, 1024 * (i + .5) / c.length, H * .56)); }), b = add(outside, new THREE.PlaneGeometry(w, h, 16, 2), std({ color: 0xf2f5f6, metalness: .9, roughness: .15, map: n, transparent: true, alphaTest: .4 }), 0, 0, 0), p = b.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const X = p.getX(i) - x, Y = p.getY(i) + y; p.setXYZ(i, X, Y, S.back(X, Y) + .006); } b.geometry.computeVertexNormals(); }

  // --- wheels
  const wheels = [], q = WR / .316, V2 = (l) => l.map((p) => new THREE.Vector2(...p)), rim = car.wheel === 'cover' ? .216 : .228;
  const tyre = new THREE.LatheGeometry(V2([[rim, -.085], [rim + .012, -.098], [.266, -.102], [.264, -.1], [.288, -.1], [.308, -.09], [.315, -.07], [.316, -.042], [.31, -.04], [.31, -.034], [.316, -.032], [.316, -.004], [.31, -.003], [.31, .003], [.316, .004], [.316, .032], [.31, .034], [.31, .04], [.316, .042], [.315, .07], [.308, .09], [.288, .1], [.264, .1], [.266, .102], [rim + .012, .098], [rim, .085]]), 64), lip = new THREE.LatheGeometry(V2([[rim - .018, .03], [rim - .01, .075], [rim + .003, .088], [rim + .009, .08], [rim + .006, -.08]]), 56);
  const alloy = std({ color: 0xc9ced1, metalness: .95, roughness: .22, side: THREE.DoubleSide }), grey = std({ color: car.wheel === 'blade' ? 0x15171a : 0x34383b, metalness: .7, roughness: .35 }), disc = std({ color: 0x7c7e80, metalness: .9, roughness: .3 }), plastic = std({ color: 0xb4b9bc, metalness: .55, roughness: .38, side: THREE.DoubleSide });
  const R = rim - .008, spoke = (a, b, w0, w1, r0 = .045) => { const s = new THREE.Shape(), P = (r, t) => [Math.cos(t) * r, Math.sin(t) * r]; s.moveTo(...P(r0, a - w0)); s.lineTo(...P(R, b - w1)); s.absarc(0, 0, R, b - w1, b + w1, false); s.lineTo(...P(r0, a + w0)); return s; }, ex = (s, depth, bevel) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8 });
  const face = [], under = []; if (car.wheel === 'twin') for (let i = 0; i < 5; i++) for (const e of [-1, 1]) { const a = i / 5 * 6.2832 + Math.PI / 2; face.push(spoke(a + e * .3, a + e * .2, .17, .062)); under.push(spoke(a + e * .3, a + e * .2, .26, .098)); }
  if (car.wheel === 'blade') for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832; face.push(spoke(a, a + (i % 2 ? .1 : -.06), .1, i % 2 ? .05 : .085)); under.push(spoke(a, a + .02, .27, .15)); }
  if (car.wheel === 'cover') { const s = new THREE.Shape(); s.absarc(0, 0, R + .012, 0, 6.2832); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.2832, h = new THREE.Path(), P = (r, t) => [Math.cos(t) * r, Math.sin(t) * r]; h.moveTo(...P(.12, a - .05)); h.lineTo(...P(R - .036, a - .1)); h.lineTo(...P(R - .028, a)); h.lineTo(...P(R - .036, a + .1)); h.lineTo(...P(.12, a + .05)); s.holes.push(h); } face.push(s); }
  const fg = ex(face, .01, .004), ug = under.length ? ex(under, .022, 0) : null;
  for (const [z, e] of [[-LF, -1], [-LF, 1], [LR, -1], [LR, 1]]) {
    const steer = new THREE.Group(), roll = new THREE.Group(), side = new THREE.Group(); steer.position.set(e * TRACK, WR, z); steer.add(roll); root.add(steer); side.rotation.y = e * Math.PI / 2; side.scale.set(q, q, car.id === 'alto' ? .74 : .95); roll.add(side);
    add(side, tyre, rubber, 0, 0, 0, Math.PI / 2).castShadow = true; add(side, lip, car.wheel === 'cover' ? plastic : alloy, 0, 0, 0, Math.PI / 2); add(side, new THREE.CylinderGeometry(rim, rim, .02, 40), pit, 0, 0, -.05, Math.PI / 2); add(side, new THREE.CylinderGeometry(.162, .162, .016, 40), disc, 0, 0, -.005, Math.PI / 2); add(side, new THREE.BoxGeometry(.05, .13, .05), grey, .1, .02, .005);
    if (ug) add(side, ug, grey, 0, 0, .04); add(side, fg, car.wheel === 'cover' ? plastic : alloy, 0, 0, car.wheel === 'cover' ? .07 : .062); add(side, new THREE.CylinderGeometry(.045, .056, .03, 32), car.wheel === 'cover' ? plastic : grey, 0, 0, .068, Math.PI / 2); add(side, new THREE.CylinderGeometry(.026, .026, .01, 24), chrome, 0, 0, .086, Math.PI / 2); for (let i = 0; i < 5; i++) add(side, new THREE.CylinderGeometry(.007, .007, .02, 8), dark, Math.cos(i * 1.2566) * .036, Math.sin(i * 1.2566) * .036, .078, Math.PI / 2);
    join(side); wheels.push({ steer, roll, front: z < 0 });
  }

  const cab = buildCabin(inside, car.cabin.seat, car.redline >= 6500 ? 7000 : 6000); inside.scale.set(...car.cabin.scale); inside.position.set(...car.cabin.at);
  inside.traverse((m) => { if (m.isMesh && (m.material.map || m.material === cab.screenMat)) m.userData.single = true; }); join(inside, cab.moving); join(cab.frame); cab.frame.visible = false; join(outside);

  // Soft contact shadow under the car
  const bt = text(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 14, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(.6, 'rgba(0,0,0,.66)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); });
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(HW * 2.9, (car.front + car.rear) * 1.24), new THREE.MeshBasicMaterial({ map: bt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); blob.rotation.x = -Math.PI / 2; blob.position.set(0, .025, (car.rear - car.front) / 2); root.add(blob);
  const shiny = [paint, glassMat, plain, chrome, alloy, plastic, mirrorGlass]; for (const m of shiny) m.envMap = env;

  let shown = '', lean = 0, dive = 0, rpm = 800, seated = false;
  return {
    group: root, body, car,
    reflect(t) { if (paint.envMap !== t) for (const m of shiny) m.envMap = t; },
    // Camera positions are written for the Slavia; this fits them to the car's size.
    eye([x, y, z], sitting) { const { scale: s, at } = car.cabin; return sitting ? [x * s[0], y * s[1], z * s[2] + at[2]] : [x * k, y, z * (z < 0 ? car.front / 1.97 : car.rear / 2.571)]; },
    view(cockpit) { seated = cockpit; for (const m of outside.children) if (m.geometry !== S.geo) m.visible = !cockpit || !!m.userData.door; glass.visible = !cockpit; cab.frame.visible = cockpit; U.uSeated.value = cockpit ? 1 : 0; },
    // Shows a canvas (the route map) on the centre screen.
    screen(canvas) { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; cab.screenMat.emissiveMap = t; cab.screenMat.needsUpdate = true; return t; },
    dispose() { root.removeFromParent(); root.traverse((m) => { if (m.isMesh) { m.geometry.dispose(); for (const x of [m.material].flat()) { x.map?.dispose(); x.emissiveMap?.dispose(); x.dispose(); } } }); aC.dispose(); aM.dispose(); aH.dispose(); },
    update(c, dt) {
      root.position.set(c.x, c.y, c.z); root.rotation.set(c.pitch, -c.a, c.roll, 'YXZ');
      const k = Math.min(1, dt * 7), t = performance.now() / 1000, sh = c.rough * .01; lean += (c.ay * .007 - lean) * k; dive += (c.ax * .005 - dive) * k; rpm += (c.rpm - rpm) * k;
      body.rotation.set(dive + Math.sin(t * 31) * sh * .5, 0, lean + Math.sin(t * 23) * sh); body.position.y = Math.sin(t * 37) * sh;
      for (const w of wheels) { w.steer.rotation.y = w.front ? -c.steer : 0; w.roll.rotation.x = -c.spin; }
      cab.wheel.rotation.z = -c.steer * 9; U.uBrake.value = c.brake > .1 && c.gear > 0 ? 1 : 0; if (seated) { const key = Math.round(c.kmh) + '|' + Math.round(rpm / 60) + c.gear; if (key !== shown) { shown = key; cab.drawDash(c.kmh, rpm, c.gear < 0 ? 'R' : 'D' + c.gear); } }
    },
  };
}

// The same car, light enough to park in numbers along the road: [shape, material, takes the paint colour, casts a shadow].
export function parkedCar(car, env) {
  const S = shape(car, .3), half = (t) => { const c = document.createElement('canvas'); c.width = AW / 2; c.height = AH / 2; c.getContext('2d', { willReadFrequently: false }).drawImage(t.image, 0, 0, c.width, c.height); const o = new THREE.CanvasTexture(c); for (const k of ['colorSpace', 'anisotropy', 'minFilter', 'magFilter', 'generateMipmaps', 'flipY', 'premultiplyAlpha']) o[k] = t[k]; t.dispose(); return o; };
  const [aC, aM, aH] = drawCar(car.id, S.B).map(half), { WR, LF, LR, halfW: HW, track } = car;
  const U = { uSeated: { value: 0 }, uBrake: { value: 0 }, uAt: { value: new THREE.Vector4(...car.frontAt, ...car.rearAt) }, uArch: { value: new THREE.Vector4(WR, -LF, LR, HW * .57) }, aC: { value: aC }, aM: { value: aM }, aH: { value: aH } };
  const [paint, glass] = skin({ paint: { color: 0xffffff, metalness: .45, roughness: .38 } }, U), dull = [], shiny = [], body = [];
  const put = (list, g, c, x, y, z, rx = 0, ry = 0, rz = 0, s = null) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (s) g.scale(...s); g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z)); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g); };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d), C = (r, l, n = 20, open = false) => new THREE.CylinderGeometry(r, r, l, n, 1, open), BLACK = [.012, .012, .013], TYRE = [.016, .016, .017], ALLOY = [.55, .57, .58], q = Math.PI / 2;
  for (const e of [-1, 1]) {
    const [mx, my, mz] = car.mirror; put(body, new THREE.SphereGeometry(.1, 14, 10), [1, 1, 1], e * mx, my, mz, 0, 0, 0, [1.05, .72, .62]); put(dull, B(.13, .035, .07), BLACK, e * (mx - .1), my - .035, mz);
    for (const [z, y] of car.handles) put(car.chromeHandles ? shiny : body, B(.02, .026, .17), car.chromeHandles ? ALLOY : [1, 1, 1], e * (S.side(z, y) + .012), y, z);
    for (const z of [-LF, LR]) {
      put(dull, C(WR + .04, .38, 18, true).scale(-1, 1, 1), [.004, .004, .004], e * (HW - .23), WR + .01, z, 0, 0, q); put(dull, C(WR + .04, .01, 18), [.004, .004, .004], e * (HW - .42), WR + .01, z, 0, 0, q);
      const tyre = new THREE.LatheGeometry([[WR * .64, -.09], [WR * .9, -.1], [WR, -.07], [WR, .07], [WR * .9, .1], [WR * .64, .09]].map((p) => new THREE.Vector2(...p)), 24); put(dull, tyre, TYRE, e * track, WR, z, 0, 0, q); put(dull, C(WR * .64, .1, 20), [.02, .021, .023], e * track, WR, z, 0, 0, q);
      const X = e * (track + .06), r = WR * .64; put(shiny, new THREE.TorusGeometry(r - .008, .014, 6, 24), ALLOY, X + e * .02, WR, z, 0, q); put(shiny, C(.05, .04, 12), ALLOY, X, WR, z, 0, 0, q); for (let i = 0; i < 5; i++) { const a = i * 1.2566 + .3; put(shiny, B(.022, r * .95, .042), ALLOY, X, WR + Math.cos(a) * r * .5, z + Math.sin(a) * r * .5, a); }
    }
    put(dull, B(.46, .62, .16), [.05, .045, .04], e * .36, .78, .22, -.2); put(dull, B(.24, .2, .1), [.05, .045, .04], e * .36, 1.17, .31, -.15); put(dull, B(.48, .16, .5), [.05, .045, .04], e * .36, .5, -.05);
  }
  put(dull, B(1.2, .6, .16), [.05, .045, .04], 0, .78, car.rear - 1.35, -.25); put(dull, B(1.3, .22, .3), BLACK, 0, .84, -.62); put(dull, new THREE.TorusGeometry(.17, .014, 6, 18), BLACK, .36, .9, -.36, -.4); put(dull, B(1.3, .05, 2.6), BLACK, 0, .24, .2);
  const by = { slavia: .775, city: .655, alto: .712 }[car.id]; put(shiny, C(.036, .014, 16), ALLOY, 0, by, S.fore(0, by) - .004, q - .2);
  put(dull, B(.48, .1, .012), [.6, .6, .57], 0, car.plates[0][1], S.fore(0, car.plates[0][1]) - .012); put(dull, B(.48, .1, .012), [.6, .6, .57], 0, car.plates[1][0], S.back(0, car.plates[1][0]) + .008);
  const top = S.geo.clone(), P = top.attributes.position, idx = []; for (let i = 0, I = S.geo.index.array; i < I.length; i += 3) if (Math.max(P.getY(I[i]), P.getY(I[i + 1]), P.getY(I[i + 2])) > .85) idx.push(I[i], I[i + 1], I[i + 2]); top.setIndex(idx); // only the part with windows
  const std = (o) => new THREE.MeshStandardMaterial({ envMap: env, ...o }); paint.envMap = glass.envMap = env;
  return { parts: [[S.geo, paint, true, true], [mergeGeometries(body), std({ metalness: .45, roughness: .32 }), true, false], [mergeGeometries(shiny), std({ vertexColors: true, metalness: .92, roughness: .25 }), false, false], [mergeGeometries(dull), std({ vertexColors: true, roughness: .75 }), false, true], [top, glass, false, false]], shift: (car.rear - car.front) / 2 };
}

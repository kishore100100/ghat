// Blue sky with clouds, and the wider hills seen across the valley (heights and land cover every 60 m).
import * as THREE from 'three';
import { houses, noise, rng } from './road.js';
import { NOISE_GLSL } from './world.js';
import { skyLook } from './times.js';

export const near = { value: new THREE.Vector2(1e9, 1e9) }; // where the car is: detailed scenery replaces the far landscape around it
const HOLE = 198, V = (x, y, z) => new THREE.Vector3(x, y, z);
export const SQUARE = 240, FAR = 1100;

export function makeSky() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(8800, 32, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false, uniforms: skyLook,
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vD;uniform vec3 sun,low,high,glow,halo,shade,lit,edge;uniform float band,wisp;uniform vec2 cover;${NOISE_GLSL}
      float cl(vec2 p){float a=0.,k=.5;for(int i=0;i<5;i++){a+=vn(p)*k;p=mat2(.8,.6,-.6,.8)*p*2.07+3.1;k*=.5;}return a;}
      void main(){vec3 d=normalize(vD);float h=max(d.y,0.);float s=max(dot(d,sun),0.);vec3 c=mix(low,high,pow(h,.6));
        // Towards evening the sky warms along the horizon, most of all on the sun's side.
        float w0=dot(normalize(d.xz+1e-5),normalize(sun.xz))*.5+.5;c=mix(c,mix(vec3(.74,.62,.6),vec3(1.45,.88,.4),w0),band*pow(1.-h,9.)*(.3+.6*w0*w0));
        c=mix(c,glow,pow(s,4.)*.6*(1.-h*.5));c+=halo*(pow(s,28.)*.5+pow(s,900.)*14.);
        if(d.y>.015){vec2 p=d.xz/(d.y+.16);float n=cl(p*1.5+4.),e=cl((p+sun.xz*.09)*1.5+4.),a=smoothstep(cover.x,cover.y,n)*smoothstep(.015,.12,d.y);vec3 w=mix(shade,mix(lit,edge,pow(s,3.)),clamp(.55+(n-e)*4.5,0.,1.));c=mix(c,w,a*.6);c=mix(c,vec3(.72,.72,.7),smoothstep(.45,.8,cl(p*vec2(.5,2.6)+20.))*wisp*smoothstep(.05,.3,d.y));}
        c=mix(c,vec3(.2,.24,.16),smoothstep(0.,-.12,d.y));gl_FragColor=vec4(c,1.);}` }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}

export function makeLandscape(info, bytes) {
  const { x0, z0, w, h, cell, scale } = info, H = new Uint16Array(bytes, 0, w * h), K = new Uint8Array(bytes, w * h * 2, w * h), cl = (v, m) => Math.min(m, Math.max(0, v));
  const height = (x, z) => { const u = cl((x - x0) / cell, w - 1.01), v = cl((z - z0) / cell, h - 1.01), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, a = H[j * w + i], b = H[j * w + i + 1], c = H[(j + 1) * w + i], d = H[(j + 1) * w + i + 1]; return (f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g)) / scale; };
  const kind = (x, z) => K[Math.round(cl((z - z0) / cell, h - 1)) * w + Math.round(cl((x - x0) / cell, w - 1))];
  const pos = [], col = [], idx = [], C = { 0: [.05, .085, .03], 1: [.045, .08, .028], 2: [.13, .2, .055], 3: [.13, .15, .07] }, O = V(x0 + w * cell / 2, 1800, z0 + h * cell / 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { pos.push(x0 + i * cell - O.x, H[j * w + i] / scale - 2 - O.y, z0 + j * cell - O.z); col.push(...C[K[j * w + i]]); if (i < w - 1 && j < h - 1) { const a = j * w + i; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, envMapIntensity: .8 });
  mat.onBeforeCompile = (sh) => { sh.uniforms.uNear = near; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;uniform vec2 uNear;' + NOISE_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      if(distance(vW.xz,uNear)<${HOLE}.)discard;float tr=smoothstep(.12,.07,diffuseColor.g),cr=vn(vW.xz*.16),bl=fb(vW.xz*.012);diffuseColor.rgb*=mix(.75+.5*bl,(.35+1.1*cr)*(.7+.6*bl),tr);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.08,.03),smoothstep(.56,.62,fb(vW.xz*.03+9.))*.8*(1.-tr));`); };
  mat.customProgramCacheKey = () => 'far-land'; const land = new THREE.Mesh(g, mat); land.position.copy(O);

  // Copies that vanish once the car is close enough for the detailed version to be there.
  const shy = (m, key) => { m.onBeforeCompile = (sh) => { sh.uniforms.uNear = near; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec2 uNear;').replace('#include <begin_vertex>', `#include <begin_vertex>\nif(distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xz,uNear)<${HOLE + 6}.)transformed*=0.;`); if (key === 'far-tree') { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position*3.+instanceMatrix[3].xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;' + NOISE_GLSL).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=.35+1.3*vn(vP.xy*2.3+vP.z*1.7);'); } }; m.customProgramCacheKey = () => key; return m; };
  const crown = new THREE.IcosahedronGeometry(1, 1), cp = crown.attributes.position; for (let i = 0; i < cp.count; i++) { const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), k = .72 + noise(x * 1.7 + 5, z * 1.7 + y * 1.6) * .5; cp.setXYZ(i, x * k, y * k + .8, z * k); }
  const leaf = shy(new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: .7 }), 'far-tree'), o = new THREE.Object3D(), c = new THREE.Color();
  const make = (geo, m, list, O2) => { const q = new THREE.InstancedMesh(geo, m, list.length); list.forEach((t, i) => { o.position.set(t.x - O2.x, t.y - O2.y, t.z - O2.z); o.rotation.set(0, t.ry || 0, 0); o.scale.set(...t.sc); o.updateMatrix(); q.setMatrixAt(i, o.matrix); q.setColorAt(i, c.setRGB(...t.c)); }); q.position.copy(O2); q.computeBoundingSphere(); q.userData = { far: FAR }; return q; };
  // Distant trees for one 240 m square.
  function* woods(i, j, add) {
    const r = rng(i * 911 + j * 3571), l = [], O2 = V((i + .5) * SQUARE, height((i + .5) * SQUARE, (j + .5) * SQUARE), (j + .5) * SQUARE);
    for (let n = 0; n < 620; n++) { if (n % 150 === 149) yield; const x = (i + r()) * SQUARE, z = (j + r()) * SQUARE, k = kind(x, z); if ((k === 2 && r() < .93) || (k === 3 && r() < .72)) continue; const R = 2.6 + r() * 2.6, t = .75 + r() * .6; l.push({ x, z, y: height(x, z) - 1, ry: r() * 6, sc: [R, R * (.9 + r() * .9), R], c: [.055 * t, .095 * t, .032 * t] }); }
    if (l.length) add(make(crown, leaf, l, O2));
  }
  // Every house further off is a plain coloured box with a roof.
  const PAINT = [[.7, .66, .58], [.75, .74, .7], [.25, .5, .55], [.66, .34, .32], [.72, .55, .2], [.4, .58, .4], [.35, .45, .66], [.7, .6, .45]], ROOF = [[.36, .12, .07], [.33, .13, .08], [.45, .44, .42], [.2, .3, .42]], box = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), walls = [], tops = [], r = rng(77), top = new THREE.CylinderGeometry(0, .72, 1, 4).rotateY(Math.PI / 4).translate(0, .5, 0);
  const put = (x, z, y, W, D, F, ry) => { const p = PAINT[Math.floor(r() * PAINT.length)], pitched = r() < .55; walls.push({ x, z, y: y - 4, ry, sc: [W, F * 3 + 4, D], c: p }); tops.push({ x, z, y: y + F * 3, ry, sc: [W * 1.12, pitched ? 1.9 : .3, D * 1.12], c: pitched ? ROOF[Math.floor(r() * ROOF.length)] : [.5, .49, .46] }); };
  const taken = new Set(houses.map((b) => Math.floor(b.x / 60) + ',' + Math.floor(b.z / 60))); for (const b of houses) put(b.x, b.z, b.y, b.w, b.d, b.floors, -b.yaw);
  const cx = x0 + 4500, cz = z0 + 4500, ex = x0 + w * cell - 4500, ez = z0 + h * cell - 4500;
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { if (K[j * w + i] !== 3) continue; const x = x0 + i * cell, z = z0 + j * cell, d = Math.hypot(Math.max(cx - x, 0, x - ex), Math.max(cz - z, 0, z - ez)); if (d > 1500 || taken.has(Math.floor(x / 60) + ',' + Math.floor(z / 60))) continue; for (let n = 0; n < 4; n++) { const a = x + (r() - .5) * 56, b = z + (r() - .5) * 56; put(a, b, height(a, b) + 1, 7 + r() * 5, 6 + r() * 4, 1 + Math.floor(r() * 2.4), r() * 3); } }
  const O3 = V((cx + ex) / 2, 1800, (cz + ez) / 2), wm = shy(new THREE.MeshStandardMaterial({ roughness: .9 }), 'far-wall'), all = [make(box, wm, walls, O3), make(top, wm, tops, O3)]; for (const m of all) m.frustumCulled = false;
  return { land, homes: all, woods };
}

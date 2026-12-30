import * as THREE from 'three';
import { S1, HALF, centre, profile, place, ground, walled, wallTop, flat, gap, built, section, START, noise, fbm, rng, places, landAt, nearHouse } from './road.js';
import { dry } from './times.js';

const loader = new THREE.TextureLoader();
export function tex(name, srgb = false) {
  const t = loader.load(`${import.meta.env.BASE_URL}assets/tex/${name}.webp`);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const NOISE_GLSL = `
float h21(vec2 p){uvec2 q=uvec2(ivec2(floor(p+.5)));uint n=q.x*1597334677u^q.y*3812015801u;n=(n^(n>>15u))*2246822519u;n^=n>>13u;return float(n>>8u)/16777215.;}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){mat2 r=mat2(.8,.6,-.6,.8);p=r*p;float a=vn(p)*.5;p=r*p*2.1+7.;a+=vn(p)*.29;p=r*p*2.1+3.;return a+vn(p)*.21;}`;

// Turns rows of points into a surface. The first and last rows only shape the lighting, so neighbouring pieces meet without a seam.
export function surface(rows, n, O, mat, cast = false) {
  const pos = [], uv = [], extra = [], idx = [];
  for (const row of rows) for (const p of row) { pos.push(p[0] - O.x, p[1] - O.y, p[2] - O.z); uv.push(p[3], p[4]); extra.push(p[5], p[6]); }
  for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < n - 1; c++) { const a = r * n + c, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aX', new THREE.Float32BufferAttribute(extra, 2));
  g.setIndex(idx); g.computeVertexNormals(); const per = (n - 1) * 6; g.setIndex(idx.slice(per, idx.length - per));
  const m = new THREE.Mesh(g, mat); m.position.copy(O); m.receiveShadow = true; m.castShadow = cast; m.userData = { own: true, far: 260 }; return m;
}
// Many copies of one shape. far = 0 follows the quality setting.
export function instanced(geo, mat, list, O, cast = true, far = 0) {
  const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), c = new THREE.Color();
  list.forEach((p, i) => { o.position.set(p.p[0] - O.x, p.p[1] - O.y, p.p[2] - O.z); o.rotation.set(p.rx || 0, p.ry, p.rz || 0, 'YXZ'); p.sc ? o.scale.set(...p.sc) : o.scale.setScalar(p.k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (p.c) m.setColorAt(i, c.setRGB(...p.c)); });
  m.position.copy(O); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); m.userData = { far, full: far ? 0 : list.length }; return m;
}
function patch(mat, uniforms, edit) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aX;varying vec2 vX;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvX=aX;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vX;${Object.keys(uniforms).map((k) => `uniform ${uniforms[k] === dry ? "float" : "sampler2D"} ${k};`).join('')}${NOISE_GLSL}`);
    edit(sh);
  };
  const key = edit.toString(); mat.customProgramCacheKey = () => key; return mat;
}


const mossy = (x, z, e, wall) => Math.min(1, Math.max(0, (fbm(x * .16, z * .16) - .34) * 2.2 + (wall && e > 5 && e < 10 ? .3 : 0) - (e < 5 ? .25 : 0)));
export const CHUNK = 64, TILE = 96, ROWS = 1.18; // ROWS = metres between tea bushes
// The same random numbers the shaders use, so planted tea bushes line up with the painted ones.
const h21 = (x, y) => { let n = Math.imul(x, 1597334677) ^ Math.imul(y, -482951495); n = Math.imul(n ^ (n >>> 15), -2048144777); n ^= n >>> 13; return (n >>> 8) / 16777215; };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let f = x - i, g = y - j; f *= f * (3 - 2 * f); g *= g * (3 - 2 * g); return (h21(i, j) * (1 - f) + h21(i + 1, j) * f) * (1 - g) + (h21(i, j + 1) * (1 - f) + h21(i + 1, j + 1) * f) * g; };
export function teaSpot(a, b) { const x = (a + .5 + (h21(a, b) - .5) * .4) * ROWS, z = (b + .5 + (h21(a + 71, b) - .5) * .4) * ROWS; return Math.abs(vn(x * .06, z * .06) - .5) < .022 ? null : { x, z, v: h21(a, b + 37) }; }
const tea = (x, z, e, f) => e > Math.max(6.2, f + .7) && landAt(x, z) === 2 && !nearHouse(x, z, 1) ? 2 : 1;

// Beside the road the bare earth is only a strip; past it grass grows, except in front of shops and where vehicles park.
export const grassy = (s, d) => { const q = section(s, d), e = Math.abs(d); return !!q && !q.front && (q.park || 0) < .5 && e > 4.35 + noise(s * .13, 3 + Math.sign(d)) * 1.1; };
export function makeWorld() {
  const leafD = tex('forest_leaves_03_diff', true), leafN = tex('forest_leaves_03_nor');
  const gm = patch(new THREE.MeshStandardMaterial({ map: leafD, normalMap: leafN, roughness: .95, envMapIntensity: .8 }),
    { mossD: { value: tex('forrest_ground_01_diff', true) }, mossN: { value: tex('forrest_ground_01_nor') }, roadD: { value: tex('asphalt_02_diff', true) } }, (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', `
          float mk=smoothstep(.15,.95,max(vX.x,0.)+(fb(vMapUv*2.3)-.5)*1.3),earth=smoothstep(.25,.7,-vX.x+(fb(vMapUv*1.7+3.)-.5)*1.1),litter=0.;
          vec3 lf=texture2D(map,vMapUv).rgb*vec3(1.15,1.0,.82), ms=texture2D(mossD,vMapUv*.9).rgb*vec3(.5,.58,.3);
          diffuseColor.rgb*=mix(lf,ms,mk)*(.6+.75*fb(vMapUv*.35))*min(vX.y,1.);
          { // trodden earth and grit, from the scanned ground, with fallen leaves drifted over it
            vec2 e2=vMapUv*2.6;float g2=fb(e2*.55),sc=dot(texture2D(mossD,vMapUv*1.35).rgb,vec3(.36,.5,.14)),gr=dot(texture2D(roadD,vMapUv*1.9).rgb,vec3(.333));
            vec3 soil=mix(vec3(.66,.42,.26)*(.12+sc*1.15),vec3(1.25,1.08,.88)*gr*1.25,smoothstep(.46,.74,g2+(sc-.28)*.4));soil*=.62+.7*fb(e2*.23+4.);
            litter=smoothstep(.46,.6,fb(e2*.8+11.)+(fb(e2*5.)-.5)*.4)*.3;diffuseColor.rgb=mix(diffuseColor.rgb,mix(soil,lf*1.05,litter),earth);}
          float crop=smoothstep(1.3,1.7,vX.y);if(crop>0.){vec2 wp=vMapUv*2.6,q=wp/1.18,c=floor(q);float m=9.,id=0.,px=length(fwidth(q));
            for(int i=-1;i<2;i++)for(int j=-1;j<2;j++){vec2 k=c+vec2(i,j);float r=length(q-k-.5-(vec2(h21(k),h21(k+vec2(71.,0.)))-.5)*.4);if(r<m){m=r;id=h21(k+vec2(0.,37.));}}
            float top=smoothstep(.56,.4,m);top=mix(top,.72,smoothstep(.35,1.1,px));float way=smoothstep(.016,.026,abs(vn(wp*.06)-.5));
            vec3 bush=mix(vec3(.07,.125,.027),vec3(.15,.22,.05),fb(wp*.5))*(.85+.3*id);
            diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.12,.075,.045)*(.7+.5*fb(wp*2.)),mix(vec3(.022,.026,.012),bush,top),way),crop);}`)
        .replace('#include <normal_fragment_maps>', `
          vec3 mapN=mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(mossN,vNormalMapUv*.9).xyz,mk)*2.-1.;
          mapN=mix(mapN,mix(texture2D(mossN,vMapUv*1.35).xyz*2.-1.,texture2D(normalMap,vNormalMapUv).xyz*2.-1.,litter),earth);normal=normalize(tbn*mapN);`);
    });
  const rm = patch(new THREE.MeshStandardMaterial({ map: tex('asphalt_02_diff', true), normalMap: tex('asphalt_02_nor'), roughnessMap: tex('asphalt_02_rough'), envMapIntensity: 1 }),
    { leafD: { value: leafD }, uDry: dry }, (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', `
          float d=vX.x,s=vX.y,ad=abs(d);
          float big=fb(vec2(d*.35,s*.12)),fine=vn(vec2(d,s)*9.);
          float track=exp(-pow((ad-.95)/.32,2.))+exp(-pow((ad-2.45)/.32,2.));
          float damp=big+track*.05+smoothstep(2.2,3.3,ad)*.05+(fb(vec2(d*1.4,s*.45)+31.)-.5)*.3-uDry;float wet=smoothstep(.6,.8,damp),pud=smoothstep(.77,.83,damp+(fine-.5)*.04);vec2 pc=floor(vec2(d*.42+20.,s*.13)),pf=fract(vec2(d*.42+20.,s*.13));float ph=h21(pc),mend=step(.86,ph)*smoothstep(.0,.03,pf.x-.08)*smoothstep(.0,.03,.92-pf.x)*smoothstep(0.,.02,pf.y-.1-ph*.2)*smoothstep(0.,.02,.85-pf.y);
          vec3 tar=texture2D(map,vMapUv).rgb*vec3(1.02,1.,.97)*mix(1.1+track*.08,.5,wet);tar*=mix(1.,.72,mend);
          tar*=.8+.4*fb(vec2(d*1.3,s*.5));
          float wear=smoothstep(.34,.6,fb(vec2(d*7.,s*3.))+.04)*(.35+.65*smoothstep(.4,.55,vn(vec2(s*.03,sign(d)*7.))));
          float edge=smoothstep(.07,.045,abs(ad-3.02));
          float dash=smoothstep(.065,.045,ad)*step(fract(s/7.5),.4)*smoothstep(.6,.75,vn(vec2(s*.012,3.)));
          tar=mix(tar,vec3(.62,.61,.56)*mix(1.,.6,wet),max(edge*max(wear,.55),dash*wear)*.9);
          float lit=smoothstep(.0,.5,ad-2.98+fb(vec2(d*3.,s*1.6))*.95-.36)*.95;
          lit=max(lit,step(.8,vn(vec2(d*13.,s*13.)))*step(.66,vn(vec2(d*1.1,s*.9)+9.))*.85);
          vec3 lv=texture2D(leafD,vMapUv*1.1).rgb*vec3(1.2,.95,.68);
          diffuseColor.rgb*=mix(tar,lv,lit);`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor=mix(mix(.84,.3,wet),.05,pud);roughnessFactor=mix(roughnessFactor,.8,lit);`)
        .replace('#include <normal_fragment_maps>', `
          vec3 mapN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;mapN.xy*=mix(mix(1.1,.6,wet),.04,pud);
          normal=normalize(tbn*mapN);`);
    });
  const wm = patch(new THREE.MeshStandardMaterial({ map: tex('mossy_stone_wall_diff', true), normalMap: tex('mossy_stone_wall_nor'), normalScale: new THREE.Vector2(1.4, 1.4), roughness: .8, side: THREE.DoubleSide }),
    { mossD: { value: tex('concrete_moss_diff', true) }, clayD: { value: tex('bark_bluegum_diff', true) }, clayN: { value: tex('bark_bluegum_nor') } }, (sh) => {
      // Cut earth and rock use the scanned bark, whose ridges read as weathered clay; everything else is the scanned stone wall.
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `
        vec3 mapN=(vX.y>.5&&vX.y<1.5||vX.y>3.5)?texture2D(clayN,cuv).xyz*2.-1.:texture2D(normalMap,vNormalMapUv).xyz*2.-1.;if(vX.y>1.5&&vX.y<3.5)mapN.xy*=.25;mapN.xy*=normalScale;normal=normalize(tbn*mapN);`)
        .replace('#include <map_fragment>', `
        vec2 cuv=vMapUv*vec2(.62,.7)+fb(vMapUv*.4)*.35;
        float m=smoothstep(.42,.75,fb(vMapUv*2.2)*.75+smoothstep(.55,1.05,vX.x)*.5);
        vec3 st=texture2D(map,vMapUv).rgb*.75*(.65+.6*fb(vMapUv*.7));
        vec3 mo=texture2D(mossD,vMapUv*2.).rgb,cw=mix(st,mo*vec3(.6,.72,.5),m*.85);vec2 wq=vMapUv*2.2;float kd=vX.y,dirt=fb(wq*.9);
        if(kd>.5&&kd<1.5){float bed=fb(wq*vec2(.35,.8));vec3 cl=texture2D(clayD,cuv).rgb;cw=cl*mix(vec3(2.1,1.22,.78),vec3(1.85,1.42,1.05),smoothstep(.35,.62,bed));cw*=mix(1.,.55,smoothstep(.5,.72,dirt));cw=mix(cw,texture2D(mossD,vMapUv*.8).rgb*vec3(.55,.66,.5),smoothstep(.52,.68,fb(wq*.8+7.)+smoothstep(.45,1.,vX.x)*.24+(cl.r-.12)*.5)*.85);}
        else if(kd>1.5&&kd<2.5){float b2=step(.5,fract(wq.x/1.5+wq.y*.06));cw=mix(vec3(.66,.65,.6),vec3(.035,.035,.04),b2)*(.65+.45*dirt);cw=mix(cw,vec3(.3,.18,.11),smoothstep(.5,0.,vX.x)*dirt);}
        else if(kd>2.5&&kd<3.5){cw=vec3(.62,.6,.54)*(.6+.5*dirt);cw=mix(cw,mo*.8,smoothstep(.45,.7,dirt+smoothstep(.55,1.,vX.x)*.25));cw=mix(cw,vec3(.33,.2,.12),smoothstep(.45,.05,vX.x)*.7);}
        else if(kd>3.5){vec3 cl=texture2D(clayD,cuv).rgb;cw=cl*vec3(1.25,1.18,1.08)*(.65+.6*fb(wq*.7));cw=mix(cw,mo*vec3(.52,.64,.42),smoothstep(.42,.62,fb(wq*.9+3.)+smoothstep(.5,1.,vX.x)*.15)*.88);}
        diffuseColor.rgb*=cw*mix(.6,1.,smoothstep(-.2,.35,vX.x));`);
    });
  const r = rng(5), geo = new THREE.BoxGeometry(.38, .78, 2.5, 3, 5, 14), bp = geo.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), k = noise(z * 3 + 9, y * 5 + x * 7) - .5, top = y > .38 ? .93 : 1;
    bp.setXYZ(i, x * top + k * .035, y + (y > .38 ? k * .05 : 0), z + k * .03);
  }
  geo.computeVertexNormals();
  const pm = new THREE.MeshStandardMaterial({ map: tex('concrete_moss_diff', true), normalMap: tex('concrete_moss_nor'), roughness: .85 });
  pm.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;varying float vI;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;vI=instanceMatrix[3].x+instanceMatrix[3].z;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL;varying float vI;${NOISE_GLSL}`)
      .replace('#include <map_fragment>', `
        vec2 q=vec2(vL.z+vL.x,vL.y)+vI;float band=step(.5,fract(vL.z/1.25+.25));
        vec3 paint=mix(vec3(.62,.6,.54),vec3(.05,.05,.048),band);
        float worn=smoothstep(.45,.7,fb(q*4.));vec3 conc=vec3(.27,.26,.23)*(.7+.6*fb(q*9.));
        vec3 c=mix(paint*(.72+.4*fb(q*2.5)),conc,worn);
        float mo=smoothstep(.52,.78,fb(q*2.3+4.)*.7+smoothstep(.1,.42,vL.y)*.28+smoothstep(-.1,-.4,vL.y)*.38);
        diffuseColor.rgb=mix(c,texture2D(map,vMapUv).rgb*vec3(.55,.66,.45),mo);`);
  };

  const half = [3.3, 3.7, 3.95, 4.2, 4.45, 4.7, 4.95, 5, 5.25, 5.6, 6, 6.7, 7.4, 8.2, 9.2, 10.2, 11.2, 11.25], cols = [...half.map((v) => -v).reverse(), ...half], rc = Array.from({ length: 17 }, (_, i) => -3.55 + i * 7.1 / 16);
  const prof = [[4.86, -.45], [4.88, .12], [4.9, .3], [4.92, .46], [4.935, .63], [4.95, .8], [5.0, 1], [5.03, 1.06], [5.4, 1.06], [5.45, .7]], CREST = 7;
  const rows = (a, b, ds, make) => { const o = []; for (let i = -1; i <= Math.round((b - a) / ds) + 1; i++) o.push(make(a + i * ds)); return o; };

  const WALLS = { stone: 0, earth: 1, stripes: 2, plaster: 3, rock: 4 };
  // Column distance d, stretched so that the level ground reaches as far as this stretch needs.
  const reach = (s, d) => { const e = Math.abs(d), x = flat(s, d) - 5; return Math.sign(d) * (e <= 3.95 ? e : e < 5 ? e + x * (e - 3.95) / 1.05 : e + x); };
  // One 64 m length of road: tarmac, verges, walls and parapets.
  function* road(k, add) {
    const a = k * CHUNK, b = Math.min(S1, a + CHUNK), m = centre((a + b) / 2), O = new THREE.Vector3(m.x, m.y, m.z);
    add(surface(rows(a, b, 1, (s) => { const c = centre(s); return rc.map((d) => [c.x + Math.cos(c.a) * d, Math.abs(d) > HALF ? c.y - .11 : c.y + profile(s, d), c.z + Math.sin(c.a) * d, d / 2.4, s / 2.4, d, s]); }), rc.length, O, rm)); yield;
    const strip = []; for (let i = -1; i <= (b - a) / .8 + 1; i++) { const s = a + i * (b - a) / Math.round((b - a) / .8); strip.push(cols.map((c0) => { const e = Math.abs(c0), d = reach(s, c0), p = place(s, d, e <= 3.31 ? -.05 : e > 11.21 ? -1.3 : 0), w = walled(s, d), q = section(s, d); return [...p, p[0] / 2.6, p[2] / 2.6, q && e <= 5.01 ? (grassy(s, d) ? .5 : q.flat > 7.5 || q.wall ? -1 : e < 4.5 ? -.8 : -.2) : q && w > .5 && e < 5.7 ? -.6 : mossy(p[0], p[2], e, w > .5) + (q ? .35 : 0), tea(p[0], p[2], Math.abs(d), flat(s, d))]; })); if (i % 8 === 0) yield; }
    add(surface(strip, cols.length, O, gm)); yield;
    for (const e of [-1, 1]) {
      let any = false; for (let s = a - 2; s <= b + 2; s += 2) any ||= walled(s, e) > 0;
      if (any) add(surface(rows(a, b, .5, (s) => { const c = centre(s), t = wallTop(s, e); const kd = WALLS[section(s, e)?.wall] ?? 0, rough = kd === 1 || kd === 4, F = flat(s, e) - 5; return prof.map(([d, h], i) => { const j = i > 0 && i <= CREST ? (rough ? (noise(s * .55, h * 2.2) - .5) * .5 + (noise(s * 1.7 + 40, h * 6) - .5) * .28 : (noise(s * 2.3, h * 9) - .5) * (kd ? .02 : .09)) - (rough ? (1 - h) * .35 : 0) : rough && !i ? -.35 : 0, dd = e * (d + j + F), up = i > CREST ? prof[CREST][1] * t + (i - CREST) * .3 : h * t; return [c.x + Math.cos(c.a) * dd, c.y + (t < .12 ? -.7 : h <= 0 ? h : h * t), c.z + Math.sin(c.a) * dd, s / 2.2, up / 2.2, h, kd]; }); }), prof.length, O, wm, true)); yield;
      // low wall along the valley side
      { const low = (s) => { const q = gap(s, e) || built(s, e) ? '' : section(s, e)?.edge; return q === 'stone' ? 1.35 : q === 'kerb' ? .5 : 0; }; let on = false; for (let s = a - 1; s <= b + 1; s++) on ||= low(s) > 0;
        if (on) add(surface(rows(a, b, 1, (s) => { const c = centre(s), t = low(s), F = flat(s, e); return [[-.2, -.4], [-.2, 1], [-.18, 1.01], [.14, 1.01], [.16, 1], [.16, -1.2]].map(([o, h]) => [c.x + Math.cos(c.a) * e * (F + o), c.y + (t ? h * t : -2.6), c.z + Math.sin(c.a) * e * (F + o), s / 2.2, h * t / 2.2, h, t > 1 ? 0 : 3]); }), 6, O, wm, true)); yield; }
      const q = rng(k * 2 + (e > 0) + 5), blocks = [];
      for (let i = Math.ceil(a / 3.1); i * 3.1 < b; i++) { const s = i * 3.1, c = centre(s), d = e * (4.72 + (q() - .5) * .06); if (walled(s, e) > .3 || section(s, e)) continue;
        blocks.push({ k: 1, p: [c.x + Math.cos(c.a) * d, c.y + .26 + (q() - .5) * .05, c.z + Math.sin(c.a) * d], rx: Math.atan(c.g) + (q() - .5) * .03, ry: -c.a + (q() - .5) * .04, rz: (q() - .5) * .05 }); }
      if (blocks.length) add(instanced(geo, pm, blocks, O, true, 200)); yield;
    }
    for (let km = Math.ceil(a / 1000); km * 1000 < b; km++) if (km * 1000 >= a && km) add(milestone(km * 1000, -4.5, String(Math.round((S1 - km * 1000) / 1000))));
    for (const p of places) if (p.off < 90 && p.s >= a && p.s < b) add(board(p.s, p.name));
  }
  // One 96 m square of hillside. It dips under the road strip, which covers the join.
  function* hills(i, j, add) {
    const n = 32, h = TILE / n, x0 = i * TILE, z0 = j * TILE, out = [], O = new THREE.Vector3(x0 + TILE / 2, ground(x0 + TILE / 2, z0 + TILE / 2).h, z0 + TILE / 2);
    for (let q = -1; q <= n + 1; q++) { const row = []; for (let p = n + 1; p >= -1; p--) { const x = x0 + p * h, z = z0 + q * h, g = ground(x, z); row.push([x, g.e < g.f + 3 ? Math.min(g.h, centre(g.s).y) - 1.1 : g.h, z, x / 2.6, z / 2.6, mossy(x, z, g.e, false) + (g.s > START ? .35 : 0), tea(x, z, g.e, g.f)]); } out.push(row); if (q % 4 === 0) yield; }
    // Rows run east to west so the surface faces up; the outer columns are trimmed like the outer rows.
    const m = surface(out, n + 3, O, gm), idx = Array.from(m.geometry.index.array), keep = []; for (let t = 0; t < idx.length; t += 6) { const c = (t / 6) % (n + 2); if (c > 0 && c < n + 1) keep.push(...idx.slice(t, t + 6)); } m.geometry.setIndex(keep); add(m);
  }
  return { road, hills, tar: rm };
}

function board(s, name) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const g = cv.getContext('2d'); g.fillStyle = '#14573a'; g.fillRect(0, 0, 512, 128); g.strokeStyle = '#e8e8e0'; g.lineWidth = 6; g.strokeRect(9, 9, 494, 110); g.fillStyle = '#f0f0ea'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 54px Arial'; g.fillText(name.toUpperCase(), 256, 68, 460);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const o = new THREE.Group(), post = new THREE.MeshStandardMaterial({ color: 0x8b8f8c, roughness: .6, metalness: .4 }), c = centre(s), d = -flat(s, -1) - .15, y = Math.max(profile(s, d), wallTop(s, d));
  const face = new THREE.Mesh(new THREE.BoxGeometry(1.7, .425, .03), [post, post, post, post, new THREE.MeshStandardMaterial({ map: t, roughness: .5 }), post]); face.position.y = 1.75; o.add(face); for (const e of [-.6, .6]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 2.6, 8), post); p.position.set(e, .7, -.04); o.add(p); }
  o.traverse((m) => { m.castShadow = m.receiveShadow = true; m.userData.own = true; }); o.position.set(c.x + Math.cos(c.a) * d, c.y + y, c.z + Math.sin(c.a) * d); o.rotation.y = -c.a + .12; o.userData = { far: 200 }; return o;
}
export function milestone(s, d, km) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 384; const g = cv.getContext('2d');
  g.fillStyle = '#d9d5c6'; g.fillRect(0, 0, 256, 384); g.fillStyle = '#d3a21a'; g.fillRect(0, 0, 256, 140);
  g.fillStyle = '#161512'; g.textAlign = 'center'; g.font = 'bold 50px Arial'; g.fillText('NH 181', 128, 104);
  g.font = 'bold 44px Arial'; g.fillText('COONOOR', 128, 214, 236); g.font = 'bold 88px Arial'; g.fillText(km, 128, 308);
  const r = rng(3); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${60 + r() * 40},${62 + r() * 40},${40 + r() * 20},${r() * .22})`; const y = 384 * Math.sqrt(r()); g.beginPath(); g.arc(r() * 256, y, r() * 7, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const sh = new THREE.Shape(); sh.moveTo(-.24, 0); sh.lineTo(.24, 0); sh.lineTo(.24, .52); sh.absarc(0, .52, .24, 0, Math.PI); sh.lineTo(-.24, 0);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: .2, bevelSize: .015, bevelThickness: .015, bevelSegments: 2, curveSegments: 20 });
  const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / .5 + .5, p.getY(i) / .77);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: .75 })); m.castShadow = m.receiveShadow = true; m.userData = { own: true, far: 160 };
  const [x, y, z] = place(s, d), c = centre(s); m.position.set(x, y - .04, z); m.rotation.set(0, -c.a + .22, .04);
  return m;
}

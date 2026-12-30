// Tea slopes and hill houses for the stretches around Ketti and Wellington.
// Where they go comes from map and satellite data (see tools/build-route.mjs); how they look is invented.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ground, houses, landAt, nearHouse, rng } from './road.js';
import { tex, instanced, NOISE_GLSL, TILE, ROWS, teaSpot } from './world.js';
import { foliage } from './forest.js';
import { Clutter, shopArt, STOCK, SHUT } from './street.js';

export const PATCH = 32; // tea is planted in 32 m squares
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function bush() {
  const r = rng(4), pts = [[.36, 0], [.56, .16], [.63, .38], [.56, .56], [.36, .645], [0, .67]].map((p) => new THREE.Vector2(...p)), g = new THREE.LatheGeometry(pts, 9), p = g.attributes.position, uv = g.attributes.uv;
  const wob = Array.from({ length: 9 }, () => .88 + r() * .24); for (let i = 0; i < p.count; i++) { const k = wob[Math.floor(i / 6) % 9]; p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); uv.setXY(i, p.getX(i) + p.getY(i) * .8, p.getZ(i) + p.getY(i) * .6); }
  const idx = Array.from(g.index.array); for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; const a = new THREE.Vector3(p.getX(idx[0]), p.getY(idx[0]), p.getZ(idx[0])), b = new THREE.Vector3(p.getX(idx[1]), p.getY(idx[1]), p.getZ(idx[1])), c = new THREE.Vector3(p.getX(idx[2]), p.getY(idx[2]), p.getZ(idx[2]));
  if (b.sub(a).cross(c.sub(a)).dot(a.clone().setY(0)) > 0) g.setIndex(idx); g.computeVertexNormals(); const n = g.attributes.normal; for (let i = 0; i < 6; i++) { const j = 54 + i, v = V(n.getX(i) + n.getX(j), n.getY(i) + n.getY(j), n.getZ(i) + n.getZ(j)).normalize(); n.setXYZ(i, v.x, v.y, v.z); n.setXYZ(j, v.x, v.y, v.z); } return g;
}
function gable() { // ridge runs along x
  const v = [[-.5, 0, .5], [.5, 0, .5], [.5, 1, 0], [-.5, 1, 0], [-.5, 0, -.5], [.5, 0, -.5]], f = [[0, 1, 2], [0, 2, 3], [5, 4, 3], [5, 3, 2], [1, 5, 2], [4, 0, 3], [4, 5, 1], [4, 1, 0]], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap((i) => v[i]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(f.length * 6).fill(0), 2)); g.computeVertexNormals(); return g;
}
// Passes each copy's real size to the shader, so windows and stains keep their true size on every house.
// bump: the body sets hg, the surface height in metres, and the light follows it.
export function sized(mat, uniforms, head, body, rough = '', glow = '', bump = false) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ,vD,vO,vE;varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvD=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));vQ=position*vD;vO=normal;vE=(inverse(modelMatrix*instanceMatrix)*vec4(cameraPosition,1.)).xyz*vD;vS=floor(abs(instanceMatrix[3].x)*7.+abs(instanceMatrix[3].z)*13.);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vQ,vD,vO,vE;varying float vS;${Object.keys(uniforms).map((k) => `uniform sampler2D ${k};`).join('')}${NOISE_GLSL}${head}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + body).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + glow);
    if (bump) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{hg*=clamp(1.6-length(vViewPosition)*.025,0.,1.);vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1);normal=normalize(abs(dt)*normal-sign(dt)*(dFdx(hg)*r1+dFdy(hg)*r2));}');
  }; const key = head + body + rough + bump; mat.customProgramCacheKey = () => key; return mat; // without its own key three.js would reuse another material's shader
}

export function makeVillage() {
  const teaMat = foliage(new THREE.MeshStandardMaterial({ normalMap: tex('forest_leaves_03_nor'), normalScale: new THREE.Vector2(1.3, 1.3), roughness: .62, envMapIntensity: .9 }), .004), base = teaMat.onBeforeCompile, teaGeo = bush();
  teaMat.customProgramCacheKey = () => 'tea'; teaMat.onBeforeCompile = (sh) => { base(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ=position+vec3(instanceMatrix[3].x,0.,instanceMatrix[3].z);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vQ;' + NOISE_GLSL).replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q=vQ.xz+vQ.y*vec2(.8,.6);float lf=vn(q*34.)*.6+vn(q*15.)*.4,tp=smoothstep(.3,.66,vQ.y);
      diffuseColor.rgb*=mix(vec3(.028,.05,.016),mix(vec3(.075,.135,.028),vec3(.2,.29,.06),smoothstep(.45,.8,lf)*tp),smoothstep(.2,.55,lf+tp*.25))*(.35+.65*smoothstep(0.,.45,vQ.y));`); };

  // Tea bushes for one 32 m square. The ground shader paints the same pattern further away.
  function* tea(i, j, add) {
    const x0 = i * PATCH, z0 = j * PATCH, l = [], O = V(x0 + PATCH / 2, ground(x0 + PATCH / 2, z0 + PATCH / 2).h, z0 + PATCH / 2);
    for (let b = Math.floor(z0 / ROWS); b < (z0 + PATCH) / ROWS; b++) { for (let a = Math.floor(x0 / ROWS); a < (x0 + PATCH) / ROWS; a++) {
      const t = teaSpot(a, b); if (!t || Math.floor(t.x / PATCH) !== i || Math.floor(t.z / PATCH) !== j || landAt(t.x, t.z) !== 2 || nearHouse(t.x, t.z, 1.4)) continue; const g = ground(t.x, t.z); if (g.e < Math.max(6.7, g.f + 1.2)) continue;
      const v = t.v; l.push({ p: [t.x, g.h - .06, t.z], ry: v * 6.3, k: .86 + v * .26, c: [.85 + v * .3, .9 + v * .2, .9] });
    } if (b % 3 === 0) yield; }
    if (l.length) add(instanced(teaGeo, teaMat, l, O, false));
  }

  // --- house materials
  const grime = tex('concrete_moss_diff', true), stone = tex('mossy_stone_wall_diff', true);
  const wallMat = sized(new THREE.MeshStandardMaterial({ roughness: .86 }), { tG: { value: grime } }, 'float hg=0.;', `
    bool sd=abs(vO.x)>.5;float u=sd?vQ.z:vQ.x,W=sd?vD.z:vD.x,gl=0.,lamp=0.;vec2 st=vec2(u+vS,vQ.y);
    vec3 wall=diffuseColor.rgb*(.8+.3*fb(st*.9));float run=fb(vec2(st.x*3.,st.y*.35));wall*=mix(1.,.55,smoothstep(.5,.75,run)*.75);
    float pl=texture2D(tG,st*.62).g*10.6;wall=mix(vec3(dot(wall,vec3(.33))),wall,.74)*clamp(.52+.48*pl,.45,1.4);hg=pl*.006+fb(st*3.)*.012; // sun-faded paint on uneven plaster
    float bare=smoothstep(.69,.73,fb(st*1.15+3.)+(pl-1.)*.09+smoothstep(1.2,.1,vQ.y)*.05);wall=mix(wall,vec3(.36,.33,.29)*(.6+.4*pl),bare*.65);hg-=bare*.008; // where it has come off
    wall=mix(wall,texture2D(tG,st*.45).rgb*.6,smoothstep(.85,0.,vQ.y+fb(st*2.)*.6)*.75);wall*=1.-.35*smoothstep(.05,.02,abs(fract(vQ.y/3.)*3.-.02));
    if(abs(vO.y)<.5){float fl=floor(vQ.y/3.),fy=vQ.y-fl*3.,n=max(1.,floor((W-1.)/2.5)),cw=(W-.8)/n,cu=u+W*.5-.4,ci=floor(cu/cw),x=(fract(cu/cw)-.5)*cw,h=h21(vec2(ci+fl*7.+(sd?31.:0.)+(vO.x+vO.z>0.?13.:0.),vS));
      vec3 trim=mix(vec3(.6,.58,.52),vec3(.13,.07,.035),step(.5,h21(vec2(vS,3.))));
      if(vO.z>.5&&fl<.5&&ci==floor(n*.5)){float ax=abs(x);if(ax<.56&&fy<2.2){wall=trim;if(ax<.47&&fy<2.1){wall=mix(vec3(.12,.055,.025),vec3(.05,.16,.24),step(.6,h21(vec2(vS,8.))))*(.8+.4*vn(vec2(u*30.,vQ.y*2.)));wall*=.55+.45*smoothstep(.0,.03,min(abs(ax-.24),abs(fract(vQ.y/.7)-.5)*.7));}}}
      else if(h>.16&&ci>=0.&&ci<n){float ax=abs(x),hw=min(.66,cw*.32);if(ax<hw+.07&&fy>.88&&fy<2.2){wall=trim;if(ax<hw&&fy>.95&&fy<2.13){vec3 ray=normalize(vQ-vE);vec2 in2=(sd?ray.zy:ray.xy)/max(.12,abs(sd?ray.x:ray.z))*.13;float x0=x,y0=fy,px0=fwidth(u);x+=in2.x;fy+=in2.y;ax=abs(x);if(ax>hw||fy<.95||fy>2.13){wall=(fy<.95?vec3(.55,.53,.48):trim*(fy>2.13?.3:.55));ax=abs(x0);fy=y0;}else{float bar=min(abs(ax-hw*.02),abs(ax-hw*.52));gl=smoothstep(.018,.026,bar)*smoothstep(.012,.02,abs(fy-1.72));
          vec3 cur=mix(vec3(.32,.28,.22),vec3(.3,.12,.1),h21(vec2(h*91.,vS)))*(.75+.25*sin(x*60.)*smoothstep(.02,.004,px0))*smoothstep(.1,.4,ax/hw);wall=mix(trim*.7,mix(vec3(.02,.025,.028),cur*.35,step(.45,fract(h*17.))),gl);wall*=(.45+.55*smoothstep(2.13,1.85,fy))*(.6+.4*smoothstep(hw,hw-.12,ax));float px=max(fwidth(vQ.y),.0015),g0=min(abs(fract((x0+hw)/.12)-.5)*.12,min(abs(y0-1.32),abs(y0-1.76))),g1=smoothstep(.007+px,.007,g0)*min(1.,.014/px);wall=mix(wall,trim*.35+.03,g1);gl*=1.-g1;lamp=0.;}}}}}
    hg-=gl*.05;diffuseColor.rgb=wall;`, 'roughnessFactor=mix(roughnessFactor,.12,gl*.9);', 'totalEmissiveRadiance+=vec3(1.,.6,.24)*lamp*.55;', true);
  const plinthMat = sized(new THREE.MeshStandardMaterial({ roughness: .9 }), { tS: { value: stone } }, '', 'vec2 st=vec2(abs(vO.x)>.5?vQ.z:vQ.x,vQ.y)+vS;diffuseColor.rgb=abs(vO.y)>.5?vec3(.2,.19,.17)*(.7+.5*fb(vQ.xz*2.)):texture2D(tS,st*.42).rgb*(.55+.5*fb(st*.7));');
  const bitMat = sized(new THREE.MeshStandardMaterial({ roughness: .85 }), {}, '', 'vec2 st=vQ.xz+vQ.y+vS;diffuseColor.rgb*=.55+.6*fb(st*1.7);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.05,.06,.03),smoothstep(.5,.75,fb(st*1.1+5.))*.6*step(.5,vO.y));');
  const roofMat = sized(new THREE.MeshStandardMaterial({ roughness: .6 }), {}, 'float rib,hg=0.;', 'rib=.5+.5*sin(vQ.x*27.);hg=rib*.03;diffuseColor.rgb*=(.68+.4*rib)*(.75+.45*fb(vQ.xz*vec2(1.6,.5)+vS));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.055,.025),smoothstep(.52,.72,fb(vQ.xz*vec2(2.4,.7)+vS+9.))*.7);if(abs(vO.x)>.5)diffuseColor.rgb*=.5;', '', '', true);
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x0d0e0f, roughness: .55 }), cube = new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0), prism = gable(), tank = new THREE.CylinderGeometry(.55, .6, 1.25, 16).translate(0, .62, 0);
  const PAINT = [[.68, .6, .44], [.72, .7, .64], [.17, .47, .45], [.66, .3, .3], [.7, .47, .13], [.36, .56, .33], [.4, .34, .58], [.22, .4, .6], [.52, .22, .13], [.7, .56, .36]], ROOF = [[.3, .085, .05], [.24, .1, .06], [.09, .2, .13], [.1, .17, .28], [.3, .3, .29]];

  // Shop fronts: rolled-down shutters, or open and full of goods. Sizes are in metres, like the house walls.
  // An open shop is a room 2.5 m deep, worked out for each spot from the line of sight, so shelves, counter and shopkeeper sit at their real depths.
  // The red part of the colour also carries the kind of stock (see STOCK): kind * 2 + red.
  const shopMat = sized(new THREE.MeshStandardMaterial({ roughness: .7 }), { tShop: { value: shopArt() } }, `vec3 em=vec3(0.);
    vec4 art(float cell,vec2 m,float far){vec2 q=vec2(mod(cell,4.)*.25,cell<4.?.5:0.)+clamp(m*.5,.004,.996)*vec2(.25,.5);return textureLod(tShop,q,clamp(log2(max(.2,far*.26)),0.,6.));}`, `
    float kind=floor(diffuseColor.r*.5);diffuseColor.r-=kind*2.;vec2 q=vQ.xy;float n=max(1.,floor(vD.x/2.7)),cw=vD.x/n,u=vQ.x+vD.x*.5,ci=floor(u/cw),x=(fract(u/cw)-.5)*cw,k=h21(vec2(ci+5.,vS)),k2=h21(vec2(ci+9.,vS));vec3 c=diffuseColor.rgb*(.7+.4*fb(q*1.5));
    if(vO.z>.5&&abs(x)<cw*.5-.14&&q.y>.05&&q.y<2.42){float W=cw*.5-.14;
      if(kind>3.5){float sl=fract(q.y*11.);vec3 sh=k<.3?vec3(.06,.2,.32):k<.55?vec3(.1,.3,.2):k<.8?vec3(.42,.43,.42):vec3(.35,.09,.05);c=sh*(.45+.6*smoothstep(0.,.35,sl)*smoothstep(1.,.6,sl))*(.72+.45*fb(q*2.));c=mix(c,vec3(.2,.1,.05),smoothstep(.6,.8,fb(q*3.+k*20.)+smoothstep(.5,0.,q.y)*.2)*.6);if(q.y<.13)c=vec3(.12);if(length(vec2(abs(x)-W*.75,q.y-.2))<.035)c=vec3(.35,.3,.2);}
      else{vec3 d=normalize(vQ-vE);float far=length(vQ-vE),D=2.5,z=max(-d.z,.02),tb=D/z,ts=(W-sign(d.x)*x)/max(abs(d.x),1e-3),tf=d.y<0.?(q.y-.05)/-d.y:(2.42-q.y)/max(d.y,1e-3),t=min(tb,min(ts,tf));vec3 p=vec3(x,q.y,0.)+d*t;float back=-p.z;
        if(t==tb)c=art(kind,vec2(mod(p.x+W+k*2.,2.),mod(p.y+.1,2.)),far+t).rgb;
        else if(t==ts)c=mix(vec3(.5,.5,.42),vec3(.3,.42,.44),step(.5,k))*(.8+.3*fb(p.zy*2.)),c=mix(c,art(kind,vec2(mod(back+k,2.),mod(p.y+.1,2.)),far+t).rgb,step(.5,back)*step(p.y,2.05));
        else if(d.y<0.)c=vec3(.2,.17,.14)*(.7+.5*step(.03,fract(p.x*2.5))*step(.03,fract(p.z*2.5)));else c=vec3(.42,.41,.37);
        // shopkeeper, then counter, then jars on it, then goods hanging in the doorway: nearest last
        float ta=1.25/z;vec3 a=vec3(x,q.y,0.)+d*ta;if(ta<t&&k2>.3){float ax=a.x-(k2-.65)*W*1.6;if(abs(ax)<.25&&a.y>.7&&a.y<1.72){vec4 m=art(6.,vec2(floor(k*4.)*.5+.25+ax*.98,(a.y-.7)*.98),far+ta);if(m.a>.5){c=m.rgb;t=ta;back=1.25;}}}
        float shop=step(.18,fract(k*13.))*step(q.y,3.),tc=.4/z,Y=.92;a=vec3(x,q.y,0.)+d*tc;float gapx=(k-.5)*1.4;
        if(shop>.5){if(a.y<Y&&tc<t&&abs(a.x-W*.75*sign(gapx))>.42){c=art(7.,vec2(mod(a.x+W,2.),a.y*1.08),far+tc).rgb;t=tc;back=.4;c*=a.y>Y-.06?.0:.75;if(a.y>Y-.06)c=vec3(.42,.38,.32);}
          else if(d.y<0.){float tt=(q.y-Y)/-d.y;vec3 b=vec3(x,q.y,0.)+d*tt;if(tt>0.&&tt<t&&-b.z>.4&&-b.z<.95&&abs(b.x-W*.75*sign(gapx))>.42){c=vec3(.33,.3,.26)*(.8+.4*fb(b.xz*6.));t=tt;back=-b.z;}}
          float tj=.6/z;a=vec3(x,q.y,0.)+d*tj;if(tj<t+.3&&a.y>Y&&a.y<Y+.45&&abs(a.x-W*.75*sign(gapx))>.42){vec4 m=art(5.,vec2(mod(a.x+W+k*2.,2.),a.y-Y),far+tj);if(m.a>.5){c=m.rgb;t=tj;back=.6;}}}
        float th=.1/z;a=vec3(x,q.y,0.)+d*th;if(kind<1.5&&a.y>1.35){vec4 m=art(4.,vec2(mod(a.x+W+k*2.,2.),2.-(2.42-a.y)),far+th);if(m.a>.5){c=m.rgb;back=.1;}}
        {float gy=dot(c,vec3(.3,.55,.15));c=mix(vec3(gy),c,.74)*(.7+.5*fb(p.xy*1.7+k*9.));}float lamp=exp(-2.2*distance(p.xy,vec2(0.,2.35)))*step(1.,back);c*=mix(1.,.42,smoothstep(0.,2.2,back))*smoothstep(-.1,.5,p.y+.25)*(1.-.45*smoothstep(.35,0.,W-abs(p.x))*step(.3,back));em=c*(.2+1.2*lamp)*vec3(1.,.93,.8);
        if(length(vec2(max(0.,abs(p.x)-.5),p.y-2.3))<.025&&back>2.3)em=vec3(3.);}}
    diffuseColor.rgb=c;`, '', 'totalEmissiveRadiance+=em;');
  // Invented signboards in Tamil and English, all in one picture. None are real businesses.
  const SIGNS = [['தேநீர் கடை', 'TEA STALL', '#7d1410', '#ffe9a8'], ['பேக்கரி', 'HILL BAKERY', '#e8b21c', '#5b1207'], ['மளிகை கடை', 'PROVISION STORE', '#0f4a8a', '#ffffff'], ['மருந்தகம்', 'MEDICALS', '#f3f3ee', '#0a7a3c'], ['உணவகம்', 'HOTEL · MEALS READY', '#b3161c', '#ffffff'], ['காய்கறி', 'FRUITS & VEGETABLES', '#1d7a34', '#fff3b0'], ['துணிக்கடை', 'TEXTILES', '#6b1d6e', '#ffffff'], ['மொபைல்', 'MOBILE CARE', '#10151c', '#59d1ff'], ['ஹார்டுவேர்', 'HARDWARE & PAINTS', '#e46a12', '#ffffff'], ['சாக்லேட்', 'HOME MADE CHOCOLATES', '#4a2413', '#ffd98a'], ['தேயிலை', 'NILGIRI TEA SHOP', '#14573a', '#fff7d0'], ['புத்தகம்', 'STATIONERY · XEROX', '#ffffff', '#1a3fa0'], ['தையல்', 'TAILOR', '#156b78', '#ffffff'], ['வாகனம்', 'AUTO WORKS', '#f0c419', '#111111'], ['ஸ்டுடியோ', 'DIGITAL STUDIO', '#a0125a', '#ffffff'], ['குளிர்பானம்', 'COOL BAR', '#0d7fb5', '#ffffff'],
    // from here on: used only where the map says there is one
    ['பழம்பொருட்கள்', 'ANTIQUES', '#3d2412', '#f0d9a0'], ['கார்கள்', 'CARS · SALES', '#0f4a8a', '#ffe14d'], ['வீட்டு உபயோகப் பொருட்கள்', 'HOME NEEDS · FURNITURE', '#8a1f13', '#ffffff'], ['மருத்துவ மையம்', 'MEDICAL CENTRE', '#ffffff', '#b3161c'], ['அஞ்சல் நிலையம்', 'POST OFFICE', '#b3161c', '#ffe14d'], ['ஏ.டி.எம்', 'BANK · ATM', '#123a86', '#ffffff'], ['காவல் நிலையம்', 'POLICE STATION', '#14234f', '#ffffff'], ['மருத்துவமனை', 'HOSPITAL', '#f3f3ee', '#0b4aa2'], ['பல் மருத்துவம்', 'DENTAL CLINIC', '#0d7f8a', '#ffffff'], ['ரயில்வே அலுவலகம்', 'RAILWAY OFFICE', '#5b1712', '#ffffff']];
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 2496; const cg = cv.getContext('2d'); cg.textAlign = 'center'; cg.textBaseline = 'middle';
  SIGNS.forEach(([ta, en, bg, fg], i) => { const x = (i % 2) * 512, y = (i >> 1) * 192; cg.fillStyle = bg; cg.fillRect(x, y, 512, 192); cg.fillStyle = fg; cg.font = 'bold 74px "Nirmala UI","Noto Sans Tamil",sans-serif'; cg.fillText(ta, x + 256, y + 70, 470); cg.font = 'bold 42px Arial'; cg.fillText(en, x + 256, y + 146, 470); cg.strokeStyle = fg; cg.lineWidth = 4; cg.strokeRect(x + 8, y + 8, 496, 176); });
  const st = new THREE.CanvasTexture(cv); st.colorSpace = THREE.SRGBColorSpace; st.anisotropy = 8; const signMat = new THREE.MeshStandardMaterial({ map: st, roughness: .6 });
  const signs = (list, O) => { const pos = [], uv = [], nor = [], idx = []; for (const [p, ry, w, h, i] of list) { const n = pos.length / 3, c = Math.cos(ry), s = Math.sin(ry), u = (i % 2) / 2, v = 1 - (i >> 1) / 13; for (const [a, b] of [[-.5, 0], [.5, 0], [-.5, 1], [.5, 1]]) { pos.push(p[0] - O.x + c * a * w, p[1] - O.y + b * h, p[2] - O.z - s * a * w); nor.push(s, 0, c); uv.push(u + (a + .5) / 2, v - (1 - b) / 13); } idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const m = new THREE.Mesh(g, signMat); m.position.copy(O); m.receiveShadow = true; m.userData = { own: true, keep: true, far: 230 }; return m; };

  // A building on its real outline. The outline, place and direction are real; floors, colours, roof and shop fronts are made up.
  const capMat = new THREE.MeshStandardMaterial({ map: tex('asphalt_02_diff', true), color: 0xcfcabd, roughness: .95 });
  function real(b, O, { walls, plinths, bits, roofs, tanks, shops, boards, caps, clutter }) {
    const r = rng(Math.round(b.x * 31 + b.z * 17)), pick = (l) => l[Math.floor(r() * l.length)], H = b.shed ? 2.5 : b.floors * 3, paint = b.paint || pick(PAINT), pale = r() < .5 ? [.6, .58, .53] : paint.map((k) => k * .55), box = b.poly.length === 4 && b.area > b.w * b.d * .9;
    // u along the wall, v outwards from it
    const on = (w, l, u, y, v, sc, col, o = {}) => { const tx = -w.nz, tz = w.nx; l.push({ p: [w.x + tx * u + w.nx * v, y, w.z + tz * u + w.nz * v], ry: Math.atan2(w.nx, w.nz) + (o.back ? Math.PI : 0), rx: o.rx || 0, sc, c: col }); }, spot = (w, u, y, v) => [w.x - w.nz * u + w.nx * v, y, w.z + w.nx * u + w.nz * v];
    const pitched = box && Math.min(b.w, b.d) < 13 && (b.shed || r() < (b.street ? .72 : .5)), tin = b.shed || r() < .3, open = b.street && !b.shed && b.front[0].e < 15;
    for (const w of b.walls) { if (w.l < .3) continue; const f = b.front.includes(w); on(w, walls, 0, b.y, -.15, [w.l - .02, H, .26], paint, { back: !f || open }); on(w, plinths, 0, b.base, -.13, [w.l + .16, b.y - b.base, .34]);
      if (!b.shed && w.l > 2.4) for (let l = open && f ? 1 : 0; l < b.floors; l++) on(w, bits, 0, b.y + l * 3 + 2.3, .2, [w.l * .96, .07, .42], [.45, .43, .39]);
      if (!pitched) { on(w, bits, 0, b.y + H + .12, -.02, [w.l + .2, .6, .13], pale); on(w, bits, 0, b.y + H - .02, .1, [w.l + .4, .15, .3], [.4, .39, .36]); } }
    if (pitched) { const flip = b.d > b.w, L = Math.max(b.w, b.d), D = Math.min(b.w, b.d); roofs.push({ p: [b.x, b.y + H - .06, b.z], ry: -b.yaw + (flip ? Math.PI / 2 : 0), sc: [L + .7, D * (tin ? .17 : .3), D + (b.shed ? .5 : 1)], c: tin ? pick([[.3, .3, .29], [.24, .1, .06], [.1, .17, .28], [.34, .33, .31]]) : [.3 + r() * .08, .11, .06] }); }
    else { const s = new THREE.Shape(b.poly.map(([x, z]) => new THREE.Vector2(x - O.x, -(z - O.z)))); caps.push(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, b.y + H + .1 - O.y, 0)); if (r() < .6 && b.area > 45) tanks.push({ p: [b.x + (r() - .5) * 2, b.y + H + .12, b.z + (r() - .5) * 2], ry: 0, k: .85 + r() * .4 }); if (b.area > 90 && r() < .4) roofs.push({ p: [b.x, b.y + H + 2.1, b.z], ry: -b.yaw, sc: [3.4, .4, 3], c: [.3, .3, .29] }) && walls.push({ p: [b.x, b.y + H, b.z], ry: -b.yaw, sc: [2.9, 2.15, 2.5], c: paint }); }
    if (open) for (const w of b.front) { // a row of shops, each about 4 m wide
      const n = Math.max(1, Math.round(w.l / 4)), cw = w.l / n; for (let i = 0; i < n; i++) { const u = (i + .5) * cw - w.l / 2; if (r() < .2 && n > 1) { on(w, walls, u, b.y, .03, [cw - .3, 2.7, .1], paint); continue; }
        const sg = i === 0 && b.sign !== undefined ? b.sign : Math.floor(r() * 16), shut = r() < .3, kind = shut ? SHUT : STOCK[sg], g = ground(...[0, 2].map((k) => spot(w, u, 0, .7)[k])).h, low = b.y - g < .45, room = Math.min(1.3, w.e - 4.75), P = (what, k, a, y, v, ry = 0, size = 1) => clutter.put(what, k, spot(w, a, y, v), Math.atan2(w.nx, w.nz) + ry, size), rk = () => Math.floor(r() * 30);
        on(w, shops, u, b.y, .02, [cw - .16, 2.62, .16], [paint[0] + kind * 2, paint[1], paint[2]]); const deep = Math.min(1.5, w.e - 4.5); if (deep > .6) on(w, bits, u, b.y + 2.42, deep / 2 + .05, [cw - .2, .05, deep], pick([[.05, .2, .5], [.5, .12, .06], [.12, .36, .2], [.55, .5, .42], [.3, .3, .29], [.3, .3, .29]]), { rx: .3 });
        on(w, bits, u, b.y + 2.44, .16, [cw - .3, .2, .2], [.3, .31, .31]); // the box the shutter rolls into
        if (H > 3.4 || (i === 0 && b.sign !== undefined)) { const sw = Math.min(cw - .4, 3.6); boards.push([spot(w, u, b.y + 2.72, .36), Math.atan2(w.nx, w.nz), sw, sw * .24, sg]); on(w, bits, u, b.y + 2.7, .29, [sw + .08, sw * .24 + .05, .09], [.2, .2, .2]); if (r() < .5) P('tubelight', 0, u, b.y + 2.72 + sw * .24 + .1, .36);
          if (r() < .4 && w.e > 6) { const a = u + cw * .5 - .1, y = b.y + 3.75, yaw = Math.atan2(w.nx, w.nz), s2 = Math.floor(r() * 16); for (const e of [-1, 1]) boards.push([[spot(w, a + e * .03, y, .62)[0], y, spot(w, a + e * .03, y, .62)[2]], yaw + e * Math.PI / 2, 1, .375, s2]); on(w, bits, a, y - .02, .62, [.05, .415, 1.04], [.2, .2, .2]); } } // small board sticking out from the wall
        if (!low || room < .45) continue; const at = (a, v) => Math.max(ground(...[0, 2].map((k) => spot(w, a, 0, v)[k])).h + .01, b.y - .5), side = r() < .5 ? -1 : 1;
        if (!shut) { // goods set out on both sides of the way in
          for (const e of [-1, 1]) for (let a = cw * .5 - .4, n2 = 0; a > cw * .5 - 1.5 && n2 < 2; n2++) { const t = r(), what = kind === 0 ? (t < .5 ? 'crate' : t < .8 ? 'sack' : 'stacked') : kind === 1 ? (t < .4 ? 'stacked' : t < .6 ? 'can' : t < .75 ? 'gas' : 'crate') : kind === 2 ? (t < .5 ? 'stool' : 'plant') : t < .3 ? 'pots' : t < .85 ? 'carton' : 'can'; P(what, rk(), u + e * a, at(u + e * a, .35), .3 + r() * .1, (r() - .5) * .3); if (what === 'crate' && r() < .6) P('crate', rk(), u + e * a, at(u + e * a, .72), .72, (r() - .5) * .2); a -= .55 + r() * .15; }
          if (kind < 2 && deep > .8 && r() < .55) P('bananas', 0, u + side * (cw * .5 - .55), b.y + 2.3, .55); if (r() < .3 && room > .9) P(r() < .4 ? 'bench' : 'stool', rk(), u + side * cw * .3, at(u + side * cw * .3, .95), .95, 0);
          if (r() < .62 && room > .8) { const a = u - side * r() * cw * .3, v = Math.min(room, .85 + r() * .4); P('person', rk(), a, at(a, v), v, r() < .6 ? Math.PI + (r() - .5) * 1.4 : (r() - .5) * 2.4); }
        } else { if (r() < .35) P('person', rk(), u + side * cw * .25, at(u + side * cw * .25, .45), .45, (r() - .5) * .8); if (r() < .35) P('carton', rk(), u - side * cw * .3, at(u - side * cw * .3, .3), .3); if (r() < .25) P('bench', 0, u, at(u, .4), .4); }
      }
      if (H > 3.4) for (let a = -w.l / 2 + 1 + r() * 2; a < w.l / 2 - .6; a += 3.5 + r() * 4) { const t = r(), yaw = Math.atan2(w.nx, w.nz); if (t < .4) clutter.put('ac', 0, spot(w, a, b.y + 3.75, .02), yaw); else if (t < .75) clutter.put('pipe', Math.floor(r() * 2), spot(w, a, b.y + .1, .0), yaw); else clutter.put('meter', 0, spot(w, a, b.y + 3.7, .02), yaw); }
      if (!pitched) { if (r() < .7) clutter.put('dish', 0, spot(w, (r() - .5) * w.l * .7, b.y + H + .12, -1.1), Math.PI * .75); if (r() < .6 && w.l > 6) clutter.put('washing', Math.floor(r() * 4), spot(w, (r() - .5) * (w.l - 5), b.y + H + .12, -2), Math.atan2(w.nx, w.nz) + .1); if (r() < .4) clutter.put('rods', Math.floor(r() * 2), spot(w, w.l * .45, b.y + H + .5, -.2), 0); } }
    else if (!b.shed) { const w = b.front[0], g = ground(...[0, 2].map((k) => spot(w, 0, 0, 1)[k])).h, m = Math.min(10, Math.max(1, Math.ceil((b.y - g) / .18))); for (let k = 0; k < m; k++) on(w, bits, 0, b.y - (k + 1) * .18 - .3, .25 + k * .28, [1.3, .48, .34], [.34, .33, .3]); if (b.sign !== undefined) { const sw = Math.min(w.l - .4, 4); boards.push([spot(w, 0, b.y + 2.5, .5), Math.atan2(w.nx, w.nz), sw, sw * .24, b.sign]); on(w, bits, 0, b.y + 2.48, .43, [sw + .08, sw * .24 + .05, .09], [.2, .2, .2]); } }
    if (b.floors > 1 && !b.shed && !open) { const w = b.front[0]; if (w.l > 5 && r() < .6) { const W = w.l * .55, y = b.y + 3, z = Math.min(1.1, w.e - 4.4); if (z > .7) { on(w, bits, 0, y - .1, z / 2, [W, .12, z], [.42, .4, .37]); on(w, bits, 0, y + .92, z - .04, [W, .06, .06], pale); const n = Math.round(W / .4); for (let k = 0; k <= n; k++) on(w, bits, (k / n - .5) * (W - .05), y, z - .04, [.035, .95, .035], pale); } } }
  }

  // Houses whose middle lies in one 96 m square.
  const byTile = new Map(); for (const b of houses) { const k = Math.floor(b.x / TILE) + ',' + Math.floor(b.z / TILE); if (!byTile.has(k)) byTile.set(k, []); byTile.get(k).push(b); }
  function* homes(i, j, add) {
    const list = byTile.get(i + ',' + j); if (!list) return; const O = V((i + .5) * TILE, list[0].y, (j + .5) * TILE), walls = [], plinths = [], bits = [], roofs = [], tanks = [], shops = [], boards = [];
    const caps = [], clutter = new Clutter(O);
    for (const b of list) {
      if (b.poly) { real(b, O, { walls, plinths, bits, roofs, tanks, shops, boards, caps, clutter }); yield; continue; }
      const r = rng(Math.round(b.x * 31 + b.z * 17)), c = Math.cos(b.yaw), s = Math.sin(b.yaw), near = (v) => ground(b.x - v * s, b.z + v * c), f = near(b.d / 2 + 2).e <= near(-b.d / 2 - 2).e ? 1 : -1, ry = -b.yaw + (f < 0 ? Math.PI : 0), shed = b.w * b.d > 500, H = shed ? 5.4 : b.floors * 3;
      const at = (u, y, v) => { u *= f; v *= f; return [b.x + u * c - v * s, y, b.z + u * s + v * c]; }, put = (l, u, y, v, sc, col) => l.push({ p: at(u, y, v), ry, sc, c: col }), pick = PAINT[Math.floor(r() * PAINT.length)], paint = b.paint || pick, pale = r() < .5 ? [.6, .58, .53] : paint.map((k) => k * .55);
      const shop = b.kind === 1, old = b.kind === 2, arcade = b.kind === 3; put(walls, 0, b.y, 0, [b.w, H, b.d], arcade ? [.3, .22, .15] : paint); put(plinths, 0, b.base, 0, [b.w + .22, b.y - b.base, b.d + .22]);
      if (shop) { const T = [[.05, .2, .5], [.5, .12, .06], [.12, .36, .2], [.55, .5, .42]][Math.floor(r() * 4)]; put(shops, 0, b.y, b.d / 2 - .02, [b.w - .1, 2.62, .16], [paint[0] + 2 * (r() < .25 ? SHUT : STOCK[b.sign ?? Math.floor(r() * 16)]), paint[1], paint[2]]); bits.push({ p: at(0, b.y + 2.42, b.d / 2 + .78), ry, rx: .3, sc: [b.w - .2, .05, 1.5], c: T }); for (const e of [-1, 1]) put(bits, e * (b.w / 2 - .16), b.y, b.d / 2 + 1.42, [.05, 2.25, .05], [.3, .3, .3]);
        const sw = Math.min(b.w - .5, 4.4); boards.push([at(0, b.y + 2.95, b.d / 2 + .5), ry, sw, sw * .24, b.sign ?? Math.floor(r() * 16)]); put(bits, 0, b.y + 2.93, b.d / 2 + .42, [sw + .1, sw * .24 + .06, .1], [.2, .2, .2]); if (r() < .5) for (let k = 0; k < 7; k++) put(bits, (r() - .5) * (b.w - 1), b.y - .1, b.d / 2 + .5 + r() * .5, [.42, .3 + r() * .3, .42], [[.6, .12, .04], [.62, .36, .03], [.14, .35, .06], [.05, .2, .45], [.5, .42, .3]][Math.floor(r() * 5)]); }
      if (!shop && b.sign !== undefined) { const sw = Math.min(b.w - .6, 5), y = b.floors > 1 ? 2.62 : 2.05, v = b.d / 2 + (b.floors > 1 ? .5 : .7); boards.push([at(0, b.y + y, v), ry, sw, sw * .24, b.sign]); put(bits, 0, b.y + y - .02, v - .08, [sw + .1, sw * .24 + .06, .1], [.2, .2, .2]); }
      if (arcade) { for (const y of [0, 3]) for (let k = 0; k <= 8; k++) put(bits, (k / 8 - .5) * (b.w - .3), b.y + y, b.d / 2 + 1.5, [.2, 2.9, .2], [.2, .12, .07]); put(bits, 0, b.y + 2.85, b.d / 2 + .8, [b.w, .16, 1.7], [.24, .15, .09]); put(bits, 0, b.y + 3.9, b.d / 2 + 1.5, [b.w, .08, .08], [.2, .12, .07]); for (let k = 0; k < 90; k++) put(bits, (k / 89 - .5) * b.w, b.y + 3, b.d / 2 + 1.5, [.04, .95, .04], [.2, .12, .07]); put(roofs, 0, b.y + H - .05, .8, [b.w + 1, 1.9, b.d + 3.2], [.3, .1, .055]); }
      else if (old) { put(roofs, 0, b.y + H - .08, 0, [b.w + .3, b.d * .3, b.d + 1.2], [.32 + r() * .06, .115, .06]); for (const e of [-1, 1]) put(bits, 0, b.y - .02, b.d / 2 + .02, [b.w, .5, .06], [.12, .25, .36]); }
      else if (shed || r() < (shop ? .12 : .42)) { put(roofs, 0, b.y + H - .05, 0, [b.w + 1, shed ? b.d * .16 : b.d * .3, b.d + 1.1], ROOF[Math.floor(r() * ROOF.length)]); }
      else { const w = b.w + .5, d = b.d + .5; put(bits, 0, b.y + H, 0, [w + .3, .15, d + .3], [.4, .39, .36]); for (const e of [-1, 1]) { put(bits, 0, b.y + H + .15, e * (d / 2 - .06), [w, .62, .12], pale); put(bits, e * (w / 2 - .06), b.y + H + .15, 0, [.12, .62, d - .24], pale); }
        if (r() < .65) tanks.push({ p: at((r() - .5) * b.w * .6, b.y + H + .15, -b.d * .22), ry: 0, k: .85 + r() * .4 }); if (r() < .3) put(bits, b.w * .28, b.y + H + .15, -b.d * .15, [2.4, 2.2, 2.4], paint); }
      if (!shed && !arcade) for (let l = shop ? 1 : 0; l < b.floors; l++) for (const e of [-1, 1]) put(bits, 0, b.y + l * 3 + 2.3, e * (b.d / 2 + .22), [b.w * .97, .07, .46], [.45, .43, .39]);
      if (!shed && !arcade && !old && b.floors > 1 && r() < .55) { const w = b.w * .48, u = (r() - .5) * b.w * .4, y = b.y + 3; put(bits, u, y - .1, b.d / 2 + .6, [w, .12, 1.2], [.42, .4, .37]); put(bits, u, y + .92, b.d / 2 + 1.16, [w, .06, .06], pale); const n = Math.round(w / .4); for (let k = 0; k <= n; k++) put(bits, u + (k / n - .5) * (w - .05), y, b.d / 2 + 1.16, [.035, .95, .035], pale); }
      if (!shed && !shop && !old && !arcade) { const n = Math.max(1, Math.floor((b.w - 1) / 2.5)), cw = (b.w - .8) / n, u = -b.w / 2 + .4 + (Math.floor(n * .5) + .5) * cw, g = ground(...[0, 2].map((k) => at(u, 0, b.d / 2 + 1)[k])).h, m = Math.min(12, Math.max(1, Math.ceil((b.y - g) / .18))); for (let k = 0; k < m; k++) put(bits, u, b.y - (k + 1) * .18 - .3, b.d / 2 + .3 + k * .28, [1.3, .48, .34], [.34, .33, .3]); }
      yield;
    }
    for (const [g, m, l] of [[cube, wallMat, walls], [cube, plinthMat, plinths], [cube, bitMat, bits], [prism, roofMat, roofs], [tank, tankMat, tanks], [cube, shopMat, shops]]) if (l.length) add(instanced(g, m, l, O, true, 230)); if (boards.length) add(signs(boards, O)); if (caps.length) { const m = new THREE.Mesh(mergeGeometries(caps), capMat); m.position.copy(O); m.castShadow = m.receiveShadow = true; m.userData = { own: true, keep: true, far: 230 }; add(m); } yield; for (const m of clutter.meshes()) { add(m); yield; }
  }
  return { tea, homes };
}

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { NOISE_GLSL } from './world.js';

const VERT = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}';
const mat = (uniforms, fragmentShader, defines = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: 'varying vec2 vUv;\n' + fragmentShader, defines, depthTest: false, depthWrite: false, toneMapped: false });
const u = (value) => ({ value });
// rel() gives positions measured from the camera, which stays exact however far the car is from the map's middle.
const RECON = 'uniform sampler2D tDepth;uniform mat4 invPV;uniform vec3 eye;vec3 rel(vec2 uv){vec4 p=invPV*vec4(vec3(uv,texture2D(tDepth,uv).r)*2.-1.,1.);return p.xyz/p.w;}\n';

export class Post {
  constructor(renderer, scene, camera, sun, look) {
    Object.assign(this, { renderer, scene, camera, sun, look });
    this.common = { tDepth: u(null), invPV: u(new THREE.Matrix4()), eye: u(new THREE.Vector3()) };
    // Mist lit by the sun: march each view ray through the fog and test the shadow map for shafts.
    this.fog = mat({ ...this.common, tShadow: u(null), shadowM: u(new THREE.Matrix4()), sunDir: u(look.sunDir), time: u(0), sunCol: u(look.shaft), ambCol: u(look.mist), dens: u(look.density), base: u(0), airCol: u(look.air), haze: u(look.haze) }, RECON + NOISE_GLSL + `
      uniform highp sampler2DShadow tShadow;uniform mat4 shadowM;uniform vec3 sunDir,sunCol,ambCol;uniform vec3 airCol;uniform float time,dens,base,haze;
      float bay(vec2 p){ivec2 q=ivec2(p)&3;int m[16]=int[16](0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5);return (float(m[q.y*4+q.x])+.5)/16.;}
      float rho(vec3 p){float h=exp(-max(p.y-base+4.,0.)*.045);float n=fb(p.xz*.045+vec2(time*.02,time*.012)+p.y*.05);return dens*h*(.35+1.5*n*n*1.6);}
      void main(){
        vec3 dir=rel(vUv);float L=length(dir);dir/=L;float M=min(L,130.),j=bay(gl_FragCoord.xy);
        float c=dot(dir,sunDir),g=.72,ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.21+.13;
        vec3 acc=vec3(0.);float T=1.,prev=0.;
        for(int i=0;i<STEPS;i++){float f=(float(i)+j)/float(STEPS),t=M*f*(.35+.65*f),dt=M*(.35+1.3*f)/float(STEPS);
          vec3 p=eye+dir*t;float r=rho(p);vec4 sc=shadowM*vec4(p,1.);vec3 q=sc.xyz/sc.w;
          float lit=all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))?texture(tShadow,vec3(q.xy,q.z-.002)):.4;
          float a=1.-exp(-r*dt);acc+=T*a*(ambCol+sunCol*ph*lit);T*=1.-a;}
        if(L>8000.){gl_FragColor=vec4(acc,T);return;}float rest=max(L-130.,0.);float a=1.-exp(-haze*rest);acc+=T*a*(airCol+sunCol*ph*.25);T*=1.-a;
        gl_FragColor=vec4(acc,T);}`, { STEPS: 28 });
    this.ao = mat({ ...this.common, view: u(new THREE.Matrix4()), proj: u(new THREE.Matrix4()) }, RECON + `uniform mat4 view,proj;
      void main(){vec3 p=rel(vUv);float L=length(p);if(L>60.){gl_FragColor=vec4(1.);return;}
        vec3 n=normalize(cross(dFdx(p),dFdy(p)));if(dot(n,p)>0.)n=-n;
        float ang=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.283,o=0.;
        for(int i=0;i<10;i++){float f=(float(i)+.5)/10.,t=ang+float(i)*2.4,z=1.-f;vec3 h=vec3(cos(t)*sqrt(1.-z*z),sin(t)*sqrt(1.-z*z),z);
          vec3 a=normalize(abs(n.y)<.9?cross(n,vec3(0,1,0)):cross(n,vec3(1,0,0))),b=cross(n,a);
          vec3 q=p+(a*h.x+b*h.y+n*h.z)*(.12+.75*f*f)+n*.03;vec4 c=proj*vec4(mat3(view)*q,1.);vec2 uv=c.xy/c.w*.5+.5;
          float dq=length(q),ds=length(rel(uv));o+=step(ds,dq-.03)*smoothstep(1.3,.4,dq-ds);}
        gl_FragColor=vec4(1.-o/10.);}`);
    this.blur = mat({ t: u(null), px: u(new THREE.Vector2()), tDepth: this.common.tDepth }, `uniform sampler2D t,tDepth;uniform vec2 px;float ld(vec2 q){return 1./(1.0001-texture2D(tDepth,q).r);}
      void main(){vec4 s=vec4(0.);float w=0.,z=ld(vUv);for(int x=0;x<4;x++)for(int y=0;y<4;y++){vec2 q=vUv+(vec2(x,y)-1.5)*px;float k=1./(.03+abs(ld(q)-z)/z);s+=texture2D(t,q)*k;w+=k;}gl_FragColor=s/w;}`);
    this.mix = mat({ ...this.common, tScene: u(null), tFog: u(null), tAO: u(null), aoOn: u(1), px: u(new THREE.Vector2()) }, RECON + `
      uniform sampler2D tScene,tFog,tAO;uniform float aoOn;uniform vec2 px;
      void main(){vec3 c=texture2D(tScene,vUv).rgb;float L=length(rel(vUv));vec4 f=vec4(0.);float w=0.;
        for(int i=0;i<4;i++){vec2 o=(vec2(i&1,i>>1)-.5)*px*1.5;float k=1./(.02+abs(length(rel(vUv+o))-L)/L);f+=texture2D(tFog,vUv+o)*k;w+=k;}
        f/=w;c*=mix(1.,pow(texture2D(tAO,vUv).r,1.5),aoOn);gl_FragColor=vec4(min(c,vec3(40.))*f.a+f.rgb,1.);}`);
    this.down = mat({ t: u(null), px: u(new THREE.Vector2()), first: u(0) }, 'uniform sampler2D t;uniform vec2 px;uniform float first;void main(){vec3 s=texture2D(t,vUv).rgb*4.;s+=texture2D(t,vUv+px*vec2(1,1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv-px).rgb;s/=8.;if(first>.5){float l=max(s.r,max(s.g,s.b));s*=max(l-.85,0.)/max(l,1e-4);s=min(s,vec3(8.));}gl_FragColor=vec4(s,1.);}');
    this.up = mat({ t: u(null), px: u(new THREE.Vector2()) }, 'uniform sampler2D t;uniform vec2 px;void main(){vec3 s=vec3(0.);for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)s+=texture2D(t,vUv+vec2(x,y)*px).rgb*float((2-abs(x))*(2-abs(y)));gl_FragColor=vec4(s/16.*.85,1.);}');
    this.up.blending = THREE.AdditiveBlending; this.up.transparent = true;
    this.final = mat({ t: u(null), b: u(null), time: u(0), px: u(new THREE.Vector2()), expo: u(look.exposure) }, `uniform sampler2D t,b;uniform float time,expo;uniform vec2 px;
      vec3 aces(vec3 c){c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c;c=(c*(c+.0245786)-.000090537)/(c*(.983729*c+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
      void main(){vec3 c=texture2D(t,vUv).rgb;vec3 bl=(texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv-px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv-px*vec2(0,1)).rgb)*.25;
        c=max(c+clamp(c-bl,-.15,.15)*.35,0.)+texture2D(b,vUv).rgb*.22;c=aces(c*expo);
        float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,.96);c*=mix(vec3(.93,1.,1.03),vec3(1.04,1.,.95),smoothstep(.1,.75,l));c=mix(c,c*c*(3.-2.*c),.22);
        vec2 q=vUv-.5;c*=1.-dot(q,q)*.5;c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));
        c+=(fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.018;gl_FragColor=vec4(c,1.);}`);
    this.q = new FullScreenQuad(); this.rts = [];
  }
  // The colours are shared with the shaders; the plain numbers have to be passed on.
  relight() { const F = this.fog.uniforms, l = this.look; F.dens.value = l.density; F.haze.value = l.haze; this.final.uniforms.expo.value = l.exposure; }
  resize(w, h, o) {
    this.rts.forEach((r) => r.dispose()); this.rts = [];
    const rt = (x, y, opt = {}) => { const r = new THREE.WebGLRenderTarget(Math.max(1, x | 0), Math.max(1, y | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...opt }); this.rts.push(r); return r; };
    this.main = rt(w, h, { depthBuffer: true, samples: o.msaa }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.f0 = rt(w / 2, h / 2); this.f1 = rt(w / 2, h / 2); this.a0 = rt(w / 2, h / 2); this.a1 = rt(w / 2, h / 2); this.comp = rt(w, h);
    this.bl = [1, 2, 3, 4, 5].map((i) => rt(w / 2 ** i, h / 2 ** i));
    if (this.fog.defines.STEPS !== o.steps) { this.fog.defines.STEPS = o.steps; this.fog.needsUpdate = true; }
    this.aoOn = o.ao; this.w = w; this.h = h;
  }
  pass(m, target, clear = true) { this.q.material = m; this.renderer.setRenderTarget(target); this.renderer.autoClear = clear; this.q.render(this.renderer); this.renderer.autoClear = true; }
  soften(src, dst) { this.blur.uniforms.t.value = src.texture; this.blur.uniforms.px.value.set(1 / src.width, 1 / src.height); this.pass(this.blur, dst); }
  render(time) {
    const { renderer: R, camera: C, common } = this;
    R.setRenderTarget(this.main); R.render(this.scene, C);
    common.tDepth.value = this.main.depthTexture; common.invPV.value.copy(C.matrixWorldInverse).setPosition(0, 0, 0).premultiply(C.projectionMatrix).invert(); common.eye.value.setFromMatrixPosition(C.matrixWorld);
    const F = this.fog.uniforms; F.tShadow.value = this.sun.shadow.map.depthTexture; F.shadowM.value.copy(this.sun.shadow.matrix); F.time.value = time;
    this.pass(this.fog, this.f0); this.soften(this.f0, this.f1);
    if (this.aoOn) { this.ao.uniforms.view.value.copy(C.matrixWorldInverse); this.ao.uniforms.proj.value.copy(C.projectionMatrix); this.pass(this.ao, this.a0); this.soften(this.a0, this.a1); }
    const X = this.mix.uniforms; X.tScene.value = this.main.texture; X.tFog.value = this.f1.texture; X.tAO.value = this.a1.texture; X.aoOn.value = this.aoOn ? 1 : 0; X.px.value.set(2 / this.w, 2 / this.h);
    this.pass(this.mix, this.comp);
    let src = this.comp; this.bl.forEach((r, i) => { this.down.uniforms.t.value = src.texture; this.down.uniforms.px.value.set(1 / src.width, 1 / src.height); this.down.uniforms.first.value = i ? 0 : 1; this.pass(this.down, r); src = r; });
    for (let i = this.bl.length - 1; i > 0; i--) { this.up.uniforms.t.value = this.bl[i].texture; this.up.uniforms.px.value.set(1 / this.bl[i].width, 1 / this.bl[i].height); this.pass(this.up, this.bl[i - 1], false); }
    const Z = this.final.uniforms; Z.t.value = this.comp.texture; Z.b.value = this.bl[0].texture; Z.time.value = time; Z.px.value.set(1 / this.w, 1 / this.h); this.pass(this.final, null);
  }
}

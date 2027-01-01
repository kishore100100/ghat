// A car read from a 3D model file instead of drawn in code. It offers the same things as buildCar in carmodel.js.
// The file has these parts: body, glass, brake (lamps), inside, steering, wheelFL .. wheelRR and calliperFL .. calliperRR.
// Each part's extras.hub is the point it turns about. The nose points to -z and 0 is the balance point.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Pictures inside the file are opened as ordinary images, because private pages block the loader's usual way.
const loader = () => new GLTFLoader().register((p) => { p.textureLoader = new THREE.TextureLoader(p.options.manager); return { name: 'plain-images' }; });
const files = new Map();
export const loadCarFile = (url) => { if (!files.has(url)) files.set(url, loader().loadAsync(url).then((g) => g.scene, (e) => { files.delete(url); throw e; })); return files.get(url); };

export function fileCar(car, scene, env) {
  const root = new THREE.Group(), body = new THREE.Group(), part = {}, mats = new Map(), lamps = []; root.add(body);
  // Parts are copied so that the loaded file can be used again after this car is put away.
  const own = (m, brake) => { const k = m.uuid + brake; if (!mats.has(k)) { const c = m.clone(); c.envMap = env; c.shadowSide = THREE.BackSide; if (c.clearcoat) { c.clearcoatRoughness = .05; c.roughness = .42; c.alphaTest = 0; } else if (!c.transparent) c.roughness = Math.max(c.roughness, .5); if (brake) { c.emissive.set(0xff1408); c.emissiveIntensity = 0; lamps.push(c); } mats.set(k, c); } return mats.get(k); };
  for (const node of scene.children) {
    const n = node.name, hub = new THREE.Vector3(...(node.userData.hub || [0, 0, 0])), turn = new THREE.Group(), copy = node.clone(); copy.position.sub(hub); turn.position.copy(hub); turn.add(copy); part[n] = turn; (/^(wheel|calliper)/.test(n) ? root : body).add(turn);
    copy.traverse((m) => { if (!m.isMesh) return; m.material = own(m.material, n === 'brake'); m.receiveShadow = true; m.castShadow = n !== 'glass' && n !== 'steering' && !m.material.transparent && m.geometry.index.count > 2400; if (m.material.transparent) { m.material.depthWrite = false; m.renderOrder = 2; } });
  }
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 14, 64, 64, 64); gr.addColorStop(0, 'rgba(0,0,0,.9)'); gr.addColorStop(.6, 'rgba(0,0,0,.66)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(car.halfW * 2.9, (car.front + car.rear) * 1.2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); blob.rotation.x = -Math.PI / 2; blob.position.set(0, .025, (car.rear - car.front) / 2); root.add(blob);
  const tilt = scene.children.find((n) => n.name === 'steering')?.userData.tilt || 0, column = new THREE.Vector3(0, Math.sin(tilt), Math.cos(tilt)), ends = ['FL', 'FR', 'RL', 'RR']; let now = env, lean = 0, dive = 0;
  for (const e of ends) for (const k of ['wheel', 'calliper']) if (part[k + e]) part[k + e].rotation.order = 'YXZ';
  return {
    group: root, body, car, dials: false, // no working dials on the dashboard, so the on-screen one stays
    reflect(t) { if (now !== t) { now = t; for (const m of mats.values()) m.envMap = t; } },
    eye([x, y, z], sitting, id) { return car.eyes[id] || [x * car.halfW / .876, y, z * (z < 0 ? car.front / 1.97 : car.rear / 2.571)]; },
    view(cockpit) { part.glass.visible = !cockpit; },
    screen() { return {}; },
    dispose() { root.removeFromParent(); for (const m of mats.values()) m.dispose(); blob.geometry.dispose(); blob.material.map.dispose(); blob.material.dispose(); },
    update(c, dt) {
      root.position.set(c.x, c.y, c.z); root.rotation.set(c.pitch, -c.a, c.roll, 'YXZ');
      // Taller and softer than the saloons, so it leans and dips more.
      const k = Math.min(1, dt * 5.5), t = performance.now() / 1000, sh = c.rough * .01; lean += (c.ay * .011 - lean) * k; dive += (c.ax * .008 - dive) * k;
      body.rotation.set(dive + Math.sin(t * 31) * sh * .5, 0, lean + Math.sin(t * 23) * sh); body.position.y = Math.sin(t * 37) * sh;
      for (const e of ends) { const a = e[0] === 'F' ? -c.steer : 0; part['wheel' + e].rotation.set(-c.spin, a, 0); if (part['calliper' + e]) part['calliper' + e].rotation.y = a; }
      part.steering?.quaternion.setFromAxisAngle(column, -c.steer * 9); const on = c.brake > .1 && c.gear > 0 ? 1.6 : 0; for (const m of lamps) m.emissiveIntensity = on;
    },
  };
}

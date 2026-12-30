// What the driven car's paint and glass reflect: the real road, walls, trees and sky around it.
// One side of the view is drawn every second frame, so the cost is spread out; when all six are ready they are filtered for shiny and dull surfaces.
import * as THREE from 'three';

const MOVE = 2.5; // metres driven before the surroundings are drawn again
const TREES = 45; // trees further off than this (metres) are left to the simple far woods and hills
const SMALL = new Set(['p', 'e']); // scenery pieces (see stream.js) too small to notice in a reflection: undergrowth and tea

export class Reflections {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene; this.face = 0; this.at = new THREE.Vector3(1e9, 0, 0); this.ready = false; this.rest = false;
    this.cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }); this.rig = new THREE.CubeCamera(.1, 9500, this.cube);
    this.rig.coordinateSystem = renderer.coordinateSystem; this.rig.updateCoordinateSystem();
    this.filter = new THREE.PMREMGenerator(renderer); this.out = null;
  }
  // Start again, for example after a jump along the road or a change of light.
  restart() { this.face = 0; this.at.x = 1e9; }
  // Draws one side. Returns true when a full new picture is ready.
  step(car, stream) {
    const { renderer: R, scene, rig } = this, p = car.position;
    if ((this.rest = !this.rest)) return false;
    if (this.face === 0) { if (this.ready && Math.hypot(p.x - this.at.x, p.z - this.at.z) < MOVE) return false; this.at.copy(p); rig.position.set(p.x, p.y + .85, p.z); rig.updateMatrixWorld(true); }
    const hidden = [car]; for (const [k, v] of stream.live) if (SMALL.has(k[0]) || k[0] === 't') for (const m of v.items) if (m.visible && (k[0] !== 't' || Math.hypot(m.position.x - p.x, m.position.z - p.z) - (m.isInstancedMesh ? m.boundingSphere.radius : 40) > TREES)) hidden.push(m);
    for (const m of hidden) m.visible = false;
    const auto = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false; // the main picture has just updated everything
    R.setRenderTarget(this.cube, this.face); R.render(scene, rig.children[this.face]); R.setRenderTarget(null);
    scene.matrixWorldAutoUpdate = auto; for (const m of hidden) m.visible = true;
    if (++this.face < 6) return false;
    this.face = 0; this.out = this.filter.fromCubemap(this.cube.texture, this.out); this.ready = true; return true;
  }
  get texture() { return this.out?.texture; }
}

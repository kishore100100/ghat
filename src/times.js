// The light and sky for each time of day. Directions: x is east, z is south.
import * as THREE from 'three';

const rgb = (r, g, b) => new THREE.Color(r, g, b);
export const TIMES = [
  // A clear winter evening about an hour before sunset: the sun is low in the west-south-west, mostly behind the car on the way down.
  { id: 'evening', name: 'Golden hour', note: 'Clear evening', swatch: 'linear-gradient(#3f78c4,#f3b562)',
    sun: [-.87, .29, .44], light: rgb(1, .6, .26), power: 8.4, ambient: 1.6,
    shaft: rgb(1.5, .84, .36), mist: rgb(.13, .19, .28), air: rgb(.27, .36, .5), haze: .00028, density: .0011, exposure: 1.3, dry: .3,
    sky: { low: rgb(.3, .54, .88), high: rgb(.03, .16, .62), glow: rgb(1.9, 1.12, .42), halo: rgb(1, .68, .34), band: 1, shade: rgb(.46, .42, .48), lit: rgb(1.15, .92, .74), edge: rgb(1.6, 1.05, .6), cover: [.625, .75], wisp: .05 } },
  // An early winter morning: the sun is low in the south-east, ahead of the car on the way down, with light mist in the valley.
  { id: 'morning', name: 'Morning', note: 'Light mist, some cloud', swatch: 'linear-gradient(#9fb4c4,#e9dcc0)',
    sun: [.68, .5, .54], light: rgb(1, .85, .62), power: 5.2, ambient: 1.45,
    shaft: rgb(1.6, 1.17, .7), mist: rgb(.19, .235, .255), air: rgb(.33, .39, .41), haze: .0009, density: .0044, exposure: 1.3, dry: 0,
    sky: { low: rgb(.62, .68, .7), high: rgb(.16, .34, .62), glow: rgb(1.05, .86, .6), halo: rgb(1, .8, .52), band: 0, shade: rgb(.4, .43, .47), lit: rgb(.86, .84, .8), edge: rgb(1.5, 1.24, .9), cover: [.54, .7], wisp: .16 } },
];
export const timeById = (id) => TIMES.find((t) => t.id === id) || TIMES[0];

// What the scene is using now. These objects are shared with the shaders, so they are changed in place.
export const look = { sunDir: new THREE.Vector3(), shaft: rgb(), mist: rgb(), air: rgb(), haze: 0, density: 0, exposure: 1 };
export const dry = { value: 0 }; // how far the damp patches on the road have dried up
export const skyLook = { sun: { value: look.sunDir }, band: { value: 0 }, wisp: { value: 0 }, cover: { value: new THREE.Vector2() } };
for (const k of ['low', 'high', 'glow', 'halo', 'shade', 'lit', 'edge']) skyLook[k] = { value: rgb() };
export function useLook(t) {
  look.sunDir.set(...t.sun).normalize(); dry.value = t.dry; for (const k of ['shaft', 'mist', 'air']) look[k].copy(t[k]); for (const k of ['haze', 'density', 'exposure']) look[k] = t[k];
  const s = t.sky; for (const k of ['low', 'high', 'glow', 'halo', 'shade', 'lit', 'edge']) skyLook[k].value.copy(s[k]); skyLook.band.value = s.band; skyLook.wisp.value = s.wisp; skyLook.cover.value.set(...s.cover);
}

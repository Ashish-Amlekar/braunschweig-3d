// Hand-built detail that the open data does not contain. Likenesses, not survey replicas.
import * as THREE from 'three';

// Landmark ids match tools/convert.py: 1 Schloss, 2 Rathaus, 3 Dom, 4 Dankwarderode, 5 TU Altgebäude.
const colors = (wall, pitched, flat) => [wall, pitched, flat].map((c) => new THREE.Color(c));
export const LANDMARK_COLORS = [
  null,
  colors('#ead9b4', '#6f7f78', '#a39e93'),
  colors('#d3bf97', '#4f565f', '#7d7b76'),
  colors('#c0aa85', '#5e7a72', '#8d877b'),
  colors('#b99c82', '#6d9a8a', '#8d877b'),
  colors('#dcc197', '#6c6a66', '#9b958a'),
];

const material = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
const STONE = material('#f0e2c2');
const TRIM = material('#e4d3ac');
const DARK = material('#4a423a');
const SLATE = material('#4d545e');
const BRONZE = material('#55705c', { metalness: 0.45, roughness: 0.5 });
const GOLD = material('#d9b152', { metalness: 0.6, roughness: 0.35 });

function add(parent, geometry, mat, x, y, z) {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (p, mat, x, y, z, w, h, d) => add(p, new THREE.BoxGeometry(w, h, d), mat, x, y + h / 2, z);
const post = (p, mat, x, y, z, bottom, top, h, sides = 12) =>
  add(p, new THREE.CylinderGeometry(top, bottom, h, sides), mat, x, y + h / 2, z);
const ball = (p, mat, x, y, z, rx, ry = rx, rz = rx) => {
  const mesh = add(p, new THREE.SphereGeometry(1, 14, 10), mat, x, y, z);
  mesh.scale.set(rx, ry, rz);
  return mesh;
};
// A rounded bar between two points: legs, necks, tails.
function limb(p, mat, from, to, radius, tip = radius * 0.75) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const mesh = add(p, new THREE.CylinderGeometry(tip, radius, a.distanceTo(b), 8), mat, 0, 0, 0);
  mesh.position.lerpVectors(a, b, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  ball(p, mat, ...to, tip);
  return mesh;
}
function gable(p, mat, x, y, z, width, height, depth) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0); shape.lineTo(0, height);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  geometry.translate(0, 0, -depth / 2);
  return add(p, geometry, mat, x, y, z);
}
// A local frame for a facade: +z points out of the wall, +x runs to the viewer's right.
function facade(scene, x, y, z, outX, outZ) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = Math.atan2(outX, outZ);
  scene.add(group);
  return group;
}

const FACE = material('#f6f0e0');

// Floodlighting after dark.
export function lightLandmarks(night) {
  for (const [mat, strength] of [[STONE, 0.46], [TRIM, 0.42], [FACE, 0.9], [BRONZE, 0.12], [GOLD, 0.2]]) {
    mat.emissive.set(mat === BRONZE ? '#7fa58a' : '#d99a4e');
    mat.emissiveIntensity = night * strength;
  }
}

// A horse facing +z with its hooves at y = 0.
function horse(p, mat, x, y, z, prance = true) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  p.add(g);
  ball(g, mat, 0, 1.75, 0, 0.48, 0.6, 1.15);
  limb(g, mat, [0, 1.95, 0.75], [0, 2.95, 1.35], 0.38, 0.22);
  limb(g, mat, [0, 3.0, 1.35], [0, 2.65, 1.95], 0.22, 0.13);
  for (const side of [-0.28, 0.28]) {
    limb(g, mat, [side, 1.6, -0.75], [side, 0.8, -1.05], 0.2, 0.12);
    limb(g, mat, [side, 0.8, -1.05], [side, 0.05, -0.85], 0.12, 0.1);
    const raised = prance && side > 0;
    limb(g, mat, [side, 1.6, 0.75], raised ? [side, 1.4, 1.5] : [side, 0.8, 0.85], 0.18, 0.11);
    limb(g, mat, raised ? [side, 1.4, 1.5] : [side, 0.8, 0.85], raised ? [side, 0.8, 1.4] : [side, 0.05, 0.85], 0.11, 0.09);
  }
  limb(g, mat, [0, 2.0, -1.05], [0, 0.9, -1.65], 0.16, 0.08);
  return g;
}

function figure(p, mat, x, y, z, s = 1) {
  post(p, mat, x, y, z, 0.55 * s, 0.28 * s, 2.0 * s);
  ball(p, mat, x, y + 2.35 * s, z, 0.34 * s);
  limb(p, mat, [x, y + 1.8 * s, z], [x + 0.75 * s, y + 2.5 * s, z + 0.25 * s], 0.13 * s);
}

function quadriga(p, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.scale.setScalar(1.35);                   // a little oversize so it reads from afar
  p.add(g);
  for (const side of [-2.1, -0.7, 0.7, 2.1]) horse(g, BRONZE, side, 0, 0.8);
  box(g, BRONZE, 0, 0.55, -1.7, 2.0, 1.1, 1.1);
  for (const side of [-1.15, 1.15]) {
    const wheel = add(g, new THREE.TorusGeometry(0.8, 0.13, 8, 20), BRONZE, side, 0.9, -1.7);
    wheel.rotation.y = Math.PI / 2;
  }
  figure(g, BRONZE, 0, 1.4, -1.7, 1.25);
  limb(g, GOLD, [0.95, 3.4, -1.4], [0.95, 6.3, -1.4], 0.07);
  ball(g, GOLD, 0.95, 6.5, -1.4, 0.28);
}

function schloss(scene, height) {
  const ground = height(224, 66);
  // Central front of the palace, facing west onto the Schlossplatz.
  const f = facade(scene, 227, ground, 65.5, -0.963, -0.268);
  for (let i = 0; i < 3; i++) box(f, TRIM, 0, i * 0.35, 3.2 - i * 0.45, 25 - i, 0.35, 4);
  box(f, STONE, 0, 1, 1.4, 23.6, 5.4, 2.8);
  for (let i = -2; i <= 2; i++) {                // entrance arches
    box(f, DARK, i * 4.3, 1, 2.85, 2.2, 3.1, 0.1);
    const arch = add(f, new THREE.CircleGeometry(1.1, 16, 0, Math.PI), DARK, i * 4.3, 4.1, 2.91);
    arch.castShadow = false;
  }
  box(f, TRIM, 0, 6.4, 1.8, 24.6, 0.6, 3.8);
  for (const x of [-10.2, -6.2, -2.2, 2.2, 6.2, 10.2]) {
    box(f, TRIM, x, 7, 2.6, 1.9, 0.6, 1.9);
    post(f, STONE, x, 7.6, 2.6, 0.72, 0.6, 9.8, 16);
    box(f, TRIM, x, 17.4, 2.6, 1.8, 0.8, 1.8);
  }
  box(f, STONE, 0, 18.2, 1.8, 24, 2.2, 3.8);
  box(f, TRIM, 0, 20.4, 1.9, 25.2, 0.5, 4.2);
  gable(f, STONE, 0, 20.9, 2.4, 24, 4.6, 2.6);
  gable(f, TRIM, 0, 21.5, 3.75, 17, 3.0, 0.15);
  for (const x of [-12, 12]) figure(f, STONE, x, 20.9, 2.8, 1.1);
  box(f, STONE, 0, 20.9, -2.6, 13, 5.2, 7);       // attic carrying the Quadriga
  box(f, TRIM, 0, 26.1, -2.6, 14, 0.7, 8);
  quadriga(f, 0, 26.8, -2.4);
  // The two equestrian monuments on the square.
  for (const x of [-27, 27]) {
    box(f, TRIM, x, 0, 24, 5, 0.6, 7);
    box(f, STONE, x, 0.6, 24, 3, 4, 5);
    const rider = new THREE.Group();
    rider.position.set(x, 4.6, 24);
    rider.scale.setScalar(1.15);
    f.add(rider);
    horse(rider, BRONZE, 0, 0, 0);
    figure(rider, BRONZE, 0, 2.0, 0, 0.75);
  }
}

function rathaus(scene, height) {
  const ground = height(57, -34);
  const t = facade(scene, 57.2, ground, -33.6, -0.29, 0.957);   // tower, square to the south front
  const top = 44, half = 4.4;
  box(t, STONE, 0, 0, 0, half * 2, top, half * 2);              // shaft encloses the plain block below
  for (const y of [18, 28.5]) box(t, TRIM, 0, y, 0, half * 2 + 0.6, 0.6, half * 2 + 0.6);
  box(t, TRIM, 0, top - 0.3, 0, 10.2, 1, 10.2);
  for (const x of [-half, half]) for (const z of [-half, half]) {
    post(t, TRIM, x, 0, z, 0.85, 0.85, top - 5, 8);
    post(t, STONE, x, top - 5, z, 1.15, 1.15, 9, 8);
    post(t, SLATE, x, top + 4, z, 1.45, 0, 6.5, 8);
    ball(t, GOLD, x, top + 10.8, z, 0.28);
  }
  const spire = post(t, SLATE, 0, top + 0.7, 0, 5.4, 0, 16.5, 4);
  spire.rotation.y = Math.PI / 4;
  limb(t, GOLD, [0, 60, 0], [0, 64, 0], 0.12);
  ball(t, GOLD, 0, 64.2, 0, 0.45);
  for (let side = 0; side < 4; side++) {         // clock faces and tower openings
    const face = new THREE.Group();
    face.rotation.y = side * Math.PI / 2;
    t.add(face);
    const out = half + 0.08;
    add(face, new THREE.CircleGeometry(1.75, 28), GOLD, 0, 32.5, out);
    add(face, new THREE.CircleGeometry(1.45, 28), FACE, 0, 32.5, out + 0.05);
    box(face, DARK, 0, 32.5, out + 0.1, 0.14, 1.15, 0.05);
    box(face, DARK, 0.4, 32.43, out + 0.1, 0.85, 0.14, 0.05);
    for (const x of [-1.7, 0, 1.7]) {
      for (const [y, h] of [[21, 5], [36, 5.4]]) {
        box(face, DARK, x, y, out - 0.04, 0.9, h, 0.1);
        gable(face, DARK, x, y + h, out - 0.04, 0.9, 1.1, 0.1);
      }
    }
  }
}

function lion(scene, height) {
  const x = -23, z = -73, ground = height(x, z);
  const g = facade(scene, x, ground, z, -0.35, -0.94);
  box(g, TRIM, 0, 0, 0, 5.4, 0.5, 7);
  box(g, TRIM, 0, 0.5, 0, 4, 0.5, 5.6);
  box(g, STONE, 0, 1, 0, 2.4, 4.6, 4);
  box(g, TRIM, 0, 5.6, 0, 3.1, 0.5, 4.7);
  const body = new THREE.Group();
  body.position.y = 6.1;
  body.scale.setScalar(1.35);                  // oversize so it can be found
  g.add(body);
  ball(body, BRONZE, 0, 1.25, -0.2, 0.55, 0.6, 1.2);
  ball(body, BRONZE, 0, 1.65, 0.75, 0.75, 0.85, 0.65);      // mane
  ball(body, BRONZE, 0, 2.15, 1.2, 0.45, 0.45, 0.45);
  box(body, BRONZE, 0, 1.98, 1.65, 0.4, 0.22, 0.4);
  box(body, BRONZE, 0, 1.65, 1.6, 0.34, 0.14, 0.34);        // open jaw
  for (const s of [-0.3, 0.3]) {
    ball(body, BRONZE, s, 2.58, 1.1, 0.12);
    limb(body, BRONZE, [s, 1.3, 0.7], [s * 1.2, 0.08, 1.05], 0.24, 0.15);
    limb(body, BRONZE, [s, 1.2, -1.0], [s * 1.3, 0.55, -0.65], 0.3, 0.17);
    limb(body, BRONZE, [s * 1.3, 0.55, -0.65], [s * 1.3, 0.08, -1.05], 0.16, 0.12);
  }
  limb(body, BRONZE, [0, 1.35, -1.3], [0, 0.7, -1.8], 0.12, 0.09);
  limb(body, BRONZE, [0, 0.7, -1.8], [0, 1.7, -2.1], 0.09, 0.07);
}

function tu(scene, height) {
  const ground = height(306, -1028);
  const f = facade(scene, 304.3, ground, -1027.8, 0.981, -0.19);   // east front of the Altgebäude
  for (let i = 0; i < 4; i++) box(f, TRIM, 0, i * 0.3, 2.6 - i * 0.4, 14 - i, 0.3, 3);
  box(f, STONE, 0, 0, 0.7, 19, 6, 1.4);
  for (const x of [-4.4, 0, 4.4]) {
    box(f, DARK, x, 1.2, 1.42, 2.3, 2.9, 0.1);
    add(f, new THREE.CircleGeometry(1.15, 16, 0, Math.PI), DARK, x, 4.1, 1.48);
  }
  box(f, TRIM, 0, 6, 1, 19.8, 0.6, 2.2);
  for (const x of [-8.6, -6.6, -2.2, 2.2, 6.6, 8.6]) {
    box(f, TRIM, x, 6.6, 1.3, 1.2, 0.5, 1.2);
    post(f, STONE, x, 7.1, 1.3, 0.48, 0.4, 9.2);
    box(f, TRIM, x, 16.3, 1.3, 1.2, 0.5, 1.2);
  }
  box(f, STONE, 0, 16.8, 1, 19.6, 1.8, 2.2);
  box(f, TRIM, 0, 18.6, 1.1, 20.6, 0.5, 2.6);
  box(f, STONE, 0, 19.1, 0.6, 12, 2.6, 1.4);
  gable(f, STONE, 0, 21.7, 0.6, 13, 3.2, 1.4);
  for (const x of [-9.2, -6.4, 6.4, 9.2]) figure(f, TRIM, x, 19.1, 1.1, 0.85);
  figure(f, BRONZE, 0, 24.9, 0.6, 1);
}

// Cornices follow the real wall tops of the landmark buildings; pinnacles crown the Gothic ones.
function cornices(scene, height, { position: p, wall, mark }) {
  const edges = [], spikes = new Map();
  for (let i = 0; i < wall.length; i += 3) {
    const id = mark[i];
    if (!wall[i] || ![1, 2, 4, 5].includes(id)) continue;
    for (let k = 0; k < 3; k++) {
      const a = (i + k) * 3, b = (i + (k + 1) % 3) * 3, c = (i + (k + 2) % 3) * 3;
      const dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], length = Math.hypot(dx, dz), y = p[a + 1];
      if (Math.abs(p[b + 1] - y) > 0.1 || p[c + 1] > y - 1 || length < 2) continue;
      if (y - height(p[a], p[a + 2]) < 8 || y > 40) continue;
      edges.push([(p[a] + p[b]) / 2, y, (p[a + 2] + p[b + 2]) / 2, length, Math.atan2(-dz, dx)]);
      if (id !== 2) continue;
      for (let s = 0; s <= length; s += length / Math.max(1, Math.round(length / 4.5))) {
        const x = p[a] + dx * s / length, z = p[a + 2] + dz * s / length;
        spikes.set(`${Math.round(x / 2)},${Math.round(z / 2)}`, [x, y, z]);
      }
    }
  }
  const dummy = new THREE.Object3D();
  const instanced = (geometry, mat, items, place) => {
    const mesh = new THREE.InstancedMesh(geometry, mat, items.length);
    items.forEach((item, i) => { place(item); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  instanced(new THREE.BoxGeometry(1, 1, 1), TRIM, edges, ([x, y, z, length, angle]) => {
    dummy.position.set(x, y - 0.15, z);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(length + 0.5, 0.55, 0.85);
  });
  const points = [...spikes.values()];
  const shifted = (geometry, y) => geometry.translate(0, y, 0);
  instanced(shifted(new THREE.BoxGeometry(0.65, 2, 0.65), 0.9), STONE, points, ([x, y, z]) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
  });
  instanced(shifted(new THREE.ConeGeometry(0.55, 2, 4), 2.9), STONE, points, ([x, y, z]) => {
    dummy.position.set(x, y, z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(1);
  });
}

export function buildLandmarks(scene, height, buildings) {
  cornices(scene, height, buildings);
  schloss(scene, height);
  rathaus(scene, height);
  lion(scene, height);
  tu(scene, height);
}

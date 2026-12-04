// Cars, trams and people moving along the real street and track network.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { uniforms } from './atmosphere.js';

const rand = Math.random;
const pick = (list) => list[(rand() * list.length) | 0];

// A graph of street corners: every vertex of every matching line is a node.
function network(lines, accept, offsetFor) {
  const nodes = new Map(), edges = [];
  const node = ([x, z]) => {
    const key = `${x},${z}`;
    if (!nodes.has(key)) nodes.set(key, { x, z, out: [] });
    return nodes.get(key);
  };
  for (const line of lines) {
    if (!accept(line)) continue;
    for (let i = 1; i < line.p.length; i++) {
      const a = node(line.p[i - 1]), b = node(line.p[i]);
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      if (length < 0.2) continue;
      const link = (from, to) => {
        const edge = { from, to, length, dx: (to.x - from.x) / length, dz: (to.z - from.z) / length, offset: offsetFor(line) };
        from.out.push(edge);
        edges.push(edge);
      };
      if (line.o !== -1) link(a, b);
      if (line.o !== 1) link(b, a);
    }
  }
  // spawn in proportion to length
  let total = 0;
  const sums = edges.map((e) => (total += e.length));
  const random = () => {
    const at = rand() * total;
    let lo = 0, hi = edges.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] < at) lo = mid + 1; else hi = mid; }
    return edges[lo];
  };
  return { edges, random };
}

// Something that travels the graph and remembers its recent path, so long vehicles can bend.
class Traveller {
  constructor(net, speed, length, sharpest) {
    Object.assign(this, { net, speed, length, sharpest });
    this.spawn();
  }

  spawn() {
    this.edge = this.net.random();
    this.s = rand() * this.edge.length;
    this.trail = [this.point(this.edge, 0)];
    this.head = this.point(this.edge, this.s);
    this.age = 0;
    // run a little so that the tail has somewhere to be
    if (this.length > 1) for (let d = 0; d < this.length; d += 2) this.advance(2);
  }

  point(edge, s) {
    return {
      x: edge.from.x + edge.dx * s - edge.dz * edge.offset,   // keep to the right
      z: edge.from.z + edge.dz * s + edge.dx * edge.offset,
    };
  }

  advance(distance) {
    this.s += distance;
    while (this.s > this.edge.length) {
      const e = this.edge;
      const options = e.to.out.filter((n) => n.dx * e.dx + n.dz * e.dz > this.sharpest);
      if (!options.length) return false;
      this.s -= e.length;
      // mostly carry straight on
      const straight = options.reduce((a, b) => (a.dx * e.dx + a.dz * e.dz > b.dx * e.dx + b.dz * e.dz ? a : b));
      this.edge = rand() < 0.65 ? straight : pick(options);
      this.trail.unshift(this.point(this.edge, 0));
    }
    this.head = this.point(this.edge, this.s);
    let walked = 0, last = this.head;
    for (let i = 0; i < this.trail.length; i++) {
      walked += Math.hypot(this.trail[i].x - last.x, this.trail[i].z - last.z);
      last = this.trail[i];
      if (walked > this.length + 4) { this.trail.length = i + 1; break; }
    }
    return true;
  }

  move(seconds, factor = 1) {
    this.age += seconds;
    if (!this.advance(this.speed * factor * seconds)) this.spawn();
    if (!this.head) this.head = this.point(this.edge, this.s);
  }

  // Position the given number of metres behind the head.
  behind(distance) {
    let last = this.head;
    for (const next of this.trail) {
      const step = Math.hypot(next.x - last.x, next.z - last.z);
      if (step >= distance && step > 0) {
        const f = distance / step;
        return { x: last.x + (next.x - last.x) * f, z: last.z + (next.z - last.z) * f };
      }
      distance -= step;
      last = next;
    }
    return last;
  }
}

const part = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const standard = (color, extra) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...extra });

function fleet(scene, geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}

export function createTraffic(scene, city, height, lite) {
  const group = new THREE.Group();
  scene.add(group);

  const roads = network(city.lines, (l) => l.k === 'road' && l.w >= 7, (l) => (l.o ? 0 : l.w * 0.23));
  const rails = network(city.lines, (l) => l.k === 'tram', () => 0);
  const walks = network(city.lines, (l) => l.k === 'walk' || l.k === 'path' || (l.k === 'road' && l.w <= 11),
    (l) => (l.k === 'road' ? l.w / 2 + 0.9 : l.k === 'walk' ? (rand() - 0.5) * 5 : 0.4));

  const make = (n, net, speed, length, sharpest) =>
    Array.from({ length: n }, () => new Traveller(net, speed(), length, sharpest));
  const cars = make(lite ? 140 : 380, roads, () => 7 + rand() * 5, 1, -0.5);
  const trams = make(lite ? 9 : 16, rails, () => 6.5 + rand() * 2, 30, 0.75);
  const people = make(lite ? 600 : 1800, walks, () => 1 + rand() * 0.8, 1, -0.7);

  // Cars: painted body, dark glass, wheels and lamps.
  const carBody = fleet(group, mergeGeometries([part(1.9, 0.65, 4.4, 0, 0.75, 0), part(1.7, 0.12, 2.0, 0, 1.68, -0.25)]), standard('#ffffff', { roughness: 0.35, metalness: 0.25 }), cars.length);
  const carGlass = fleet(group, part(1.75, 0.55, 2.3, 0, 1.35, -0.25), standard('#26313b', { roughness: 0.2, metalness: 0.5 }), cars.length);
  const wheels = [];
  for (const x of [-0.85, 0.85]) for (const z of [-1.45, 1.45]) wheels.push(new THREE.CylinderGeometry(0.38, 0.38, 0.3, 10).rotateZ(Math.PI / 2).translate(x, 0.38, z));
  const carWheels = fleet(group, mergeGeometries(wheels), standard('#1c1c1e'), cars.length);
  const headMat = standard('#fff7da', { emissive: '#ffe7a8' });
  const tailMat = standard('#8c1d18', { emissive: '#ff2a1a' });
  const heads = fleet(group, mergeGeometries([part(0.4, 0.2, 0.08, -0.6, 0.8, 2.22), part(0.4, 0.2, 0.08, 0.6, 0.8, 2.22)]), headMat, cars.length);
  const tails = fleet(group, mergeGeometries([part(0.4, 0.2, 0.08, -0.6, 0.85, -2.22), part(0.4, 0.2, 0.08, 0.6, 0.85, -2.22)]), tailMat, cars.length);
  const paints = ['#e9e9e6', '#c8cacd', '#74787e', '#2b2d31', '#1f3f6e', '#a3241f', '#e9e9e6', '#456a55', '#d0a62c'].map((c) => new THREE.Color(c));
  cars.forEach((_, i) => carBody.setColorAt(i, pick(paints)));

  // Trams: articulated sections that follow the rails.
  const SECTIONS = 4, PITCH = 7.4;
  const total = trams.length * SECTIONS;
  const windowMat = standard('#27333d', { roughness: 0.2, metalness: 0.4, emissive: '#ffd99a' });
  const tramParts = [
    fleet(group, mergeGeometries([part(2.45, 1.15, 7, 0, 1.05, 0), part(2.45, 0.3, 7, 0, 2.95, 0)]), standard('#b3231f', { roughness: 0.4 }), total),
    fleet(group, part(2.38, 1.18, 6.9, 0, 2.21, 0), windowMat, total),
    fleet(group, mergeGeometries([part(2.2, 0.28, 6.6, 0, 3.24, 0), part(1.2, 0.3, 2.4, 0, 3.5, 0)]), standard('#d9d9d4'), total),
    fleet(group, mergeGeometries([part(2.1, 0.55, 1.8, 0, 0.3, -2.2), part(2.1, 0.55, 1.8, 0, 0.3, 2.2), part(1.9, 2.2, 0.7, 0, 1.9, -3.7)]), standard('#33343a'), total),
  ];

  // People: legs that swing, a coat in some colour, a head.
  const legGeometry = part(0.17, 0.85, 0.2, 0, -0.42, 0);
  const legs = fleet(group, legGeometry, standard('#3a3f4b'), people.length * 2);
  const torso = fleet(group, new THREE.CapsuleGeometry(0.26, 0.45, 1, 6).scale(1, 1, 0.75).translate(0, 1.22, 0), standard('#ffffff', { roughness: 0.9 }), people.length);
  const skull = fleet(group, new THREE.IcosahedronGeometry(0.2, 0).translate(0, 1.9, 0), standard('#ffffff', { roughness: 0.9 }), people.length);
  const coats = ['#b5493b', '#35618e', '#e2c15a', '#4d7a56', '#2f3138', '#d9d4ca', '#8a5a87', '#d7804a', '#6aa3b5'].map((c) => new THREE.Color(c));
  const skins = ['#e8bd9b', '#d3a079', '#a8754f', '#f1cdb0', '#7c5238'].map((c) => new THREE.Color(c));
  people.forEach((p, i) => {
    torso.setColorAt(i, pick(coats));
    skull.setColorAt(i, pick(skins));
    p.size = 1.05 + rand() * 0.25;                 // a touch larger than life, to be seen
    p.phase = rand() * 6.3;
  });

  // Soft contact shadows, since the big shadow map is not redrawn for moving things.
  const shade = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.22, depthWrite: false });
  const shadows = fleet(group, new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), shade, cars.length + total);

  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const set = (meshes, i, x, y, z, yaw, scale = 1, pitch = 0) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(pitch, yaw, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    for (const mesh of meshes) mesh.setMatrixAt(i, dummy.matrix);
  };
  const shadow = (i, x, y, z, yaw, w, d) => {
    dummy.position.set(x + 0.5, y + 0.06, z - 0.35);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(w, 1, d);
    dummy.updateMatrix();
    shadows.setMatrixAt(i, dummy.matrix);
  };

  // Cars queue behind whatever is just ahead of them.
  const cells = new Map();
  const cellKey = (x, z) => ((x / 12) | 0) * 4096 + ((z / 12) | 0);
  function gapFactor(car) {
    const { x, z } = car.head, e = car.edge;
    const ax = x + e.dx * 5, az = z + e.dz * 5;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      for (const other of cells.get(cellKey(ax + i * 12, az + j * 12)) || []) {
        if (other === car) continue;
        const dx = other.head.x - x, dz = other.head.z - z;
        const along = dx * e.dx + dz * e.dz, across = Math.abs(dz * e.dx - dx * e.dz);
        if (along > 0 && along < 9 && across < 1.8 && other.edge.dx * e.dx + other.edge.dz * e.dz > 0.6) return along < 6 ? 0 : 0.4;
      }
    }
    return 1;
  }

  function update(seconds, time) {
    if (!group.visible) return;
    const night = uniforms.night.value;
    const gloom = Math.max(night, uniforms.cover.value * 0.45);       // lamps go on in bad weather
    const caution = 1 - uniforms.snow.value * 0.4 - uniforms.wet.value * 0.15;
    headMat.emissiveIntensity = gloom * 2.2;
    tailMat.emissiveIntensity = gloom * 1.6;
    windowMat.emissiveIntensity = night * 0.85;

    cells.clear();
    for (const car of cars) {
      if (!car.head) car.head = car.point(car.edge, car.s);
      const key = cellKey(car.head.x, car.head.z);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(car);
    }
    // fewer cars and far fewer walkers late at night
    const carsOut = Math.round(cars.length * (1 - night * 0.55));
    cars.forEach((car, i) => {
      car.move(seconds, gapFactor(car) * caution);
      const { x, z } = car.head, tail = car.behind(2);
      const yaw = Math.atan2(x - tail.x || car.edge.dx, z - tail.z || car.edge.dz);
      const y = height(x, z) + 0.05;
      const scale = i < carsOut ? 1 : 0;
      set([carBody, carGlass, carWheels, heads, tails], i, x, y, z, yaw, scale);
      shadow(i, x, y, z, yaw, 2.5 * scale, 5 * scale);
    });

    trams.forEach((tram, t) => {
      tram.move(seconds);
      for (let k = 0; k < SECTIONS; k++) {
        const a = tram.behind(k * PITCH), b = tram.behind(k * PITCH + 6.6);
        const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, yaw = Math.atan2(a.x - b.x, a.z - b.z);
        const y = height(x, z) + 0.15, i = t * SECTIONS + k;
        set(tramParts, i, x, y, z, yaw);
        shadow(cars.length + i, x, y, z, yaw, 3.2, 7.6);
      }
    });

    const indoors = Math.max(uniforms.snow.value * 0.4, uniforms.wet.value * 0.55);
    const peopleOut = Math.round(people.length * (1 - night * 0.8) * (1 - indoors));
    people.forEach((p, i) => {
      p.move(seconds);
      const { x, z } = p.head;
      const yaw = Math.atan2(p.edge.dx, p.edge.dz);
      const stride = time * p.speed * 4.2 + p.phase;
      const y = height(x, z) + Math.abs(Math.sin(stride)) * 0.07;
      const size = i < peopleOut ? p.size : 0;
      set([torso, skull], i, x, y, z, yaw, size);
      for (const side of [0, 1]) {
        const shift = (side ? 0.13 : -0.13) * size;
        set([legs], i * 2 + side, x + Math.cos(yaw) * shift, y + 0.9 * size, z - Math.sin(yaw) * shift, yaw, size,
          Math.sin(stride + side * Math.PI) * 0.55);
      }
    });

    for (const mesh of group.children) mesh.instanceMatrix.needsUpdate = true;
  }

  return { update, group, trams, counts: { cars: cars.length, trams: trams.length, people: people.length } };
}

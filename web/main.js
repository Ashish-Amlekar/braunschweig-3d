import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createAtmosphere, dressGround, uniforms } from './atmosphere.js';
import { createGuide } from './guide.js';
import { buildLandmarks, lightLandmarks, LANDMARK_COLORS } from './landmarks.js';
import { FACADE_PARS, FACADE_COLOR } from './facades.js';
import { createTraffic } from './traffic.js';
import { createWeather } from './weather.js';
import { addRooftops, crownGeometry, paintStreetDetail } from './details.js';

// Coordinates are metres: x = east, z = south, y = height. Origin is near the Burgplatz.
const PLACES = [
  { name: 'Overview', card: 'city', target: [0, 0, -150], eye: [650, 1250, 1350] },
  { name: 'Schloss', card: 'schloss', label: 'Schloss', target: [232, 15, 66], eye: [112, 62, 55], tag: [227, 44, 66] },
  { name: 'Rathaus', card: 'rathaus', label: 'Rathaus', target: [75, 24, -48], eye: [-20, 100, 80], tag: [57, 72, -34] },
  { name: 'Burgplatz & Dom', card: 'burgplatz', label: 'Burgplatz', target: [-12, 10, -50], eye: [-105, 95, -135], tag: [-22, 30, -73] },
  { name: 'TU Braunschweig', card: 'tu', label: 'TU Braunschweig', target: [288, 12, -1028], eye: [405, 70, -990], tag: [296, 48, -1028] },
];

const $ = (id) => document.getElementById(id);
// Phones and tablets get smaller textures and shadows. Add ?quality=high or ?quality=low to override.
const quality = new URLSearchParams(location.search).get('quality');
const lite = quality ? quality === 'low' : matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 600;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, lite ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;          // the sun and city are static
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
const atmosphere = createAtmosphere(scene, renderer, lite ? 2048 : 8192);

const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 2, 12000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.46;
controls.minDistance = 25;
controls.maxDistance = 3800;
controls.screenSpacePanning = false;

// Small seeded random generator so the city looks the same on every visit.
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The data files are stored gzipped, so they stay small on any web host.
async function load(url, as) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  let bytes = await response.arrayBuffer();
  const head = new Uint8Array(bytes, 0, 2);
  if (head[0] === 0x1f && head[1] === 0x8b) {   // some servers unpack it on the way
    bytes = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  }
  return as === 'json' ? JSON.parse(new TextDecoder().decode(bytes)) : bytes;
}

function makeSampler({ bounds, terrain: { cell, nx, nz, h } }) {
  return (x, z) => {
    const u = THREE.MathUtils.clamp((x - bounds[0]) / cell, 0, nx - 1.001);
    const v = THREE.MathUtils.clamp((z - bounds[2]) / cell, 0, nz - 1.001);
    const i = u | 0, j = v | 0, a = u - i, b = v - j;
    const at = (p, q) => h[q * nx + p];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

function canvasFor(bounds, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round((bounds[1] - bounds[0]) * scale);
  canvas.height = Math.round((bounds[3] - bounds[2]) * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  ctx.translate(-bounds[0], -bounds[2]);
  ctx.lineCap = ctx.lineJoin = 'round';
  return [canvas, ctx];
}

function trace(ctx, rings, close) {
  ctx.beginPath();
  for (const ring of rings) {
    ring.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
    if (close) ctx.closePath();
  }
}

function fillAreas(ctx, city, kind, color) {
  ctx.fillStyle = color;
  for (const area of city.areas) {
    if (area.k !== kind) continue;
    trace(ctx, area.r, true);
    ctx.fill('evenodd');
  }
}

function strokeLines(ctx, city, kind, color, extra = 0, dash = []) {
  ctx.strokeStyle = color;
  ctx.setLineDash(dash);
  for (const line of city.lines) {
    if (line.k !== kind) continue;
    ctx.lineWidth = line.w + extra;
    trace(ctx, [line.p], false);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

function paintGround(city, scale) {
  const [canvas, ctx] = canvasFor(city.bounds, scale);
  const [x0, x1, z0, z1] = city.bounds;
  ctx.fillStyle = '#d9d2c3';
  ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
  const rand = random(7);
  for (let i = 0; i < 26000; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(120,105,80,.05)' : 'rgba(255,255,250,.07)';
    ctx.fillRect(x0 + rand() * (x1 - x0), z0 + rand() * (z1 - z0), 3 + rand() * 12, 3 + rand() * 12);
  }
  fillAreas(ctx, city, 'green', '#a9c283');
  fillAreas(ctx, city, 'wood', '#8aa968');
  fillAreas(ctx, city, 'pitch', '#c7a981');
  fillAreas(ctx, city, 'plaza', '#cdc2ae');
  strokeLines(ctx, city, 'path', '#e9e2d2');
  strokeLines(ctx, city, 'water', '#8d9d78', 5);           // river bank
  strokeLines(ctx, city, 'water', '#4f8199');
  fillAreas(ctx, city, 'water', '#4f8199');
  strokeLines(ctx, city, 'walk', '#c6bba7', 1);
  strokeLines(ctx, city, 'road', '#f1ece0', 3);            // pavement edge
  strokeLines(ctx, city, 'road', '#9d9a95');
  strokeLines(ctx, city, 'rail', '#82786b', 1);
  strokeLines(ctx, city, 'tram', '#6f6a64', -1.4);
  paintStreetDetail(ctx, city, random(19));
  return canvas;
}

// Mask for the water shader: water is dark, everything else white.
function paintWaterMask(city) {
  const [canvas, ctx] = canvasFor(city.bounds, lite ? 0.5 : 1);
  const [x0, x1, z0, z1] = city.bounds;
  ctx.fillStyle = '#fff';
  ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
  strokeLines(ctx, city, 'water', '#444');
  fillAreas(ctx, city, 'water', '#444');
  strokeLines(ctx, city, 'road', '#fff', 3);               // bridges
  return canvas;
}

// Pools of lamplight along the streets, shown after dark.
function paintLamps(city) {
  const [canvas, ctx] = canvasFor(city.bounds, lite ? 0.5 : 1);
  const [x0, x1, z0, z1] = city.bounds;
  ctx.fillStyle = '#000';
  ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
  ctx.globalCompositeOperation = 'lighter';
  const glow = document.createElement('canvas');
  glow.width = glow.height = 64;
  const g = glow.getContext('2d');
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,214,140,.85)');
  fade.addColorStop(0.12, 'rgba(255,185,95,.4)');
  fade.addColorStop(1, 'rgba(255,160,70,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  for (const line of city.lines) {
    if (line.k !== 'road' && line.k !== 'walk') continue;
    let carry = 0;
    for (let i = 1; i < line.p.length; i++) {
      const [ax, az] = line.p[i - 1], [bx, bz] = line.p[i];
      const length = Math.hypot(bx - ax, bz - az);
      for (; carry < length; carry += 28) {
        const f = carry / length;
        ctx.drawImage(glow, ax + (bx - ax) * f - 13, az + (bz - az) * f - 13, 26, 26);
      }
      carry -= length;
    }
  }
  return canvas;
}

function buildTerrain(city, height) {
  const [x0, x1, z0, z1] = city.bounds;
  const geometry = new THREE.PlaneGeometry(x1 - x0, z1 - z0, (x1 - x0) / 10, (z1 - z0) / 10);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = geometry.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  geometry.computeVertexNormals();
  const scale = Math.min(lite ? 1 : 2, renderer.capabilities.maxTextureSize / (z1 - z0));
  const map = new THREE.CanvasTexture(paintGround(city, scale));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const material = new THREE.MeshStandardMaterial({ map, roughness: 1 });
  const lamps = new THREE.CanvasTexture(paintLamps(city));
  lamps.colorSpace = THREE.SRGBColorSpace;
  dressGround(material, new THREE.CanvasTexture(paintWaterMask(city)), lamps);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);

  const apron = new THREE.Mesh(new THREE.PlaneGeometry(30000, 30000), new THREE.MeshStandardMaterial({ color: 0xbfc3a8, roughness: 1 }));
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = -4;
  scene.add(apron);
}

function buildBuildings(buffer, height) {
  const count = new DataView(buffer).getUint32(0, true);
  const raw = new Int16Array(buffer, 4, count * 3);
  const info = new Uint8Array(buffer, 4 + count * 6, count * 2);
  const position = Float32Array.from(raw, (v) => v / 20);
  const color = new Float32Array(count * 3);
  const wall = new Float32Array(count);        // 0 = roof, otherwise window style + 1
  const mark = new Uint8Array(count);
  const palettes = [
    ['#e4dccb', '#d8c39c', '#ebe8e0', '#c9ac8b', '#b98a72', '#d9cfba', '#c4c1b8', '#cdb27a', '#aeb4ae'],  // walls
    ['#b05c46', '#c06f55', '#94503f', '#77706a', '#626870', '#a2644c', '#85594c'],   // pitched roofs
    ['#8f8c86', '#a5a198', '#77756f', '#b4b0a6', '#6e6c69'],                        // flat roofs
  ].map((list) => list.map((hex) => new THREE.Color(hex)));
  for (let i = 0; i < count; i++) {
    const kind = info[i * 2] & 3;
    mark[i] = info[i * 2] >> 2;
    const palette = palettes[kind];
    const special = LANDMARK_COLORS[mark[i]];
    (special ? special[kind] : palette[info[i * 2 + 1] % palette.length]).toArray(color, i * 3);
    wall[i] = kind === 0 ? mark[i] + 1 : 0;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('wall', new THREE.BufferAttribute(wall, 1));
  geometry.computeVertexNormals();

  const lift = new Float32Array(count);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    lift[i] = position[i * 3 + 1] - height(position[i * 3], position[i * 3 + 2]);
    seeds[i] = info[i * 2 + 1];
  }
  // Faces of one building are stored together. Small ones with a pitched roof may be half-timbered.
  for (let start = 0, i = 0, pitched = false, tallest = 0; i <= count; i++) {
    if (i === count || info[i * 2 + 1] !== info[start * 2 + 1]) {
      if (pitched && tallest < 19) for (let j = start; j < i; j++) seeds[j] += 256;
      start = i; pitched = false; tallest = 0;
      if (i === count) break;
    }
    pitched ||= (info[i * 2] & 3) === 1;
    tallest = Math.max(tallest, lift[i]);
  }
  geometry.setAttribute('up', new THREE.BufferAttribute(lift, 1));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));

  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { night: uniforms.night, zenith: uniforms.zenith, horizon: uniforms.horizon });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float wall, up, seed; varying float vWall, vUp, vSeed; varying vec3 vSpot, vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = wall; vUp = up; vSeed = seed; vSpot = position; vFace = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FACADE_PARS}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${FACADE_COLOR}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.16, gloss);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow * night;');
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return { position, wall, mark };
}

function plantTrees(city, height) {
  const rand = random(42);
  const spots = city.trees;                 // positions are prepared by tools/convert.py
  const crown = new THREE.InstancedMesh(crownGeometry(lite),
    new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), spots.length);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.45, 1, 5),
    new THREE.MeshStandardMaterial({ color: 0x75614c, roughness: 1 }), spots.length);
  const dummy = new THREE.Object3D();
  const greens = ['#6f9450', '#7fa35a', '#5f8648', '#8fae62', '#a3a857'].map((c) => new THREE.Color(c));
  spots.forEach(([x, z], i) => {
    const r = 2.4 + rand() * 2, y = height(x, z);
    dummy.position.set(x, y + 2 + r, z);
    dummy.scale.set(r, r * (1 + rand() * 0.35), r);
    dummy.rotation.y = rand() * 6;
    dummy.updateMatrix();
    crown.setMatrixAt(i, dummy.matrix);
    crown.setColorAt(i, greens[(rand() * greens.length) | 0]);
    dummy.position.y = y + 1.8;
    dummy.scale.set(1, 3.6, 1);
    dummy.updateMatrix();
    trunk.setMatrixAt(i, dummy.matrix);
  });
  crown.castShadow = crown.receiveShadow = true;
  scene.add(crown, trunk);
}

let flight = null;
function flyTo(place, instant, duration = 1800) {
  const to = new THREE.Vector3(...place.target);
  const eye = new THREE.Vector3(...place.eye);
  if (camera.aspect < 1) eye.sub(to).multiplyScalar(Math.min(1.8, 1 / camera.aspect)).add(to);
  if (instant) {
    camera.position.copy(eye);
    controls.target.copy(to);
    controls.update();
  } else {
    flight = { from: camera.position.clone(), look: controls.target.clone(), eye, to, duration, start: performance.now() };
  }
}
controls.addEventListener('start', () => { flight = null; });

const slider = $('time');
function setTime(hour) {
  slider.value = hour;
  const minutes = Math.round(hour * 60) % 1440;
  $('clock').textContent = `${String(minutes / 60 | 0).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  atmosphere.setTime(hour);
  lightLandmarks(uniforms.night.value);
}
let playing = false;
function play(on) {
  playing = on;
  $('play').textContent = on ? '❚❚' : '▶';
  $('play').setAttribute('aria-label', on ? 'Pause the day' : 'Play the day');
}
slider.oninput = () => { play(false); setTime(Number(slider.value)); };
$('play').onclick = () => play(!playing);
setTime(15.5);

const guide = createGuide({ places: PLACES, flyTo, controls });

const labels = [];
for (const place of PLACES) {
  const button = document.createElement('button');
  button.textContent = place.name;
  button.onclick = () => guide.visit(place);
  $('places').append(button);
  if (!place.label) continue;
  const label = document.createElement('button');
  label.className = 'label';
  label.textContent = place.label;
  label.onclick = () => guide.visit(place);
  $('labels').append(label);
  labels.push({ element: label, anchor: new THREE.Vector3(...place.tag) });
}

const projected = new THREE.Vector3();
function placeLabels() {
  const taken = [];
  for (const { element, anchor } of labels) {
    projected.copy(anchor).project(camera);
    element.hidden = projected.z > 1;
    if (element.hidden) continue;
    const x = (projected.x + 1) / 2 * innerWidth;
    let y = (1 - projected.y) / 2 * innerHeight;
    const w = element.offsetWidth, h = element.offsetHeight + 4;
    // lift a label that would cover one already placed
    for (let hit; (hit = taken.find((t) => Math.abs(t.x - x) < (t.w + w) / 2 && Math.abs(t.y - y) < h));) y = hit.y - h - 1;   // the extra pixel avoids a rounding loop
    taken.push({ x, y, w });
    element.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Lets the loading message paint before the next heavy step.
const stage = (text) => {
  $('status').textContent = text;
  return new Promise((resolve) => setTimeout(resolve, 30));
};

try {
  const [city, buffer] = await Promise.all([load('data/city.json.gz', 'json'), load('data/buildings.bin.gz', 'arrayBuffer')]);
  const height = makeSampler(city);
  await stage('Painting streets and water…');
  buildTerrain(city, height);
  await stage('Raising 17,500 buildings…');
  const buildings = buildBuildings(buffer, height);
  await stage('Planting trees and landmarks…');
  plantTrees(city, height);
  buildLandmarks(scene, height, buildings);
  addRooftops(scene, buildings, random(23), lite);
  const weather = createWeather(scene, atmosphere, lite);
  const traffic = createTraffic(scene, city, height, lite);
  const choices = [...$('weather').children];
  function setWeather(name, instant) {
    weather.set(name, instant);
    for (const button of choices) button.setAttribute('aria-pressed', button.value === name);
  }
  for (const button of choices) button.onclick = () => setWeather(button.value);
  // a link ending in ?weather=snow opens straight into that weather
  const asked = new URLSearchParams(location.search).get('weather');
  if (choices.some((button) => button.value === asked)) setWeather(asked, true);
  $('life').onchange = () => { traffic.group.visible = $('life').checked; };
  flyTo(PLACES[0], true);
  let before = performance.now();
  // If frames come slowly, trade a little sharpness for smooth motion.
  let frames = 0, since = before;
  function adapt(now) {
    frames++;
    if (now - since < 3000) return;
    const rate = frames * 1000 / (now - since), ratio = renderer.getPixelRatio();
    if (rate < 45 && rate > 5 && ratio > 1) renderer.setPixelRatio(Math.max(1, ratio - 0.25));
    frames = 0;
    since = now;
  }
  renderer.setAnimationLoop((now) => {
    adapt(now);
    const elapsed = Math.min(0.1, (now - before) / 1000);
    before = now;
    if (playing) setTime((Number(slider.value) + elapsed * 1.2) % 24);
    if (flight) {
      const t = Math.min(1, Math.max(0, (now - flight.start) / flight.duration));
      const e = t * t * (3 - 2 * t);
      camera.position.lerpVectors(flight.from, flight.eye, e);
      camera.position.y += Math.sin(Math.PI * e) * flight.from.distanceTo(flight.eye) * 0.15;
      controls.target.lerpVectors(flight.look, flight.to, e);
      if (t === 1) flight = null;
    }
    guide.update(elapsed);
    controls.update(elapsed);
    placeLabels();
    weather.update(elapsed, camera, renderer);
    atmosphere.update(now / 1000, camera, camera.position.distanceTo(controls.target));
    traffic.update(elapsed, now / 1000);
    renderer.render(scene, camera);
  });
  $('loading').classList.add('done');
  requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('city-ready')));
  window.city3d = { flyTo: (i) => flyTo(PLACES[i], true), look: (target, eye) => flyTo({ target, eye }, true), renderer, setTime, setWeather, camera, traffic };
} catch (error) {
  console.error(error);
  $('status').textContent = `The city could not be loaded: ${error.message}`;
}

// Rain, snow and fog: falling particles, wet or snow-covered surfaces, and a grey sky.
import * as THREE from 'three';
import { uniforms } from './atmosphere.js';

// near and far are [metres, share of the viewing distance], so the city stays readable from far off.
const PRESETS = {
  clear: { cover: 0, wet: 0, snow: 0, rain: 0, flakes: 0, near: [2200, 0], far: [6000, 0], sky: '#8e98a3' },
  rain: { cover: 1, wet: 1, snow: 0, rain: 1, flakes: 0, near: [250, 0.5], far: [2100, 1.3], sky: '#848f9b' },
  snow: { cover: 0.85, wet: 0, snow: 1, rain: 0, flakes: 1, near: [180, 0.5], far: [1800, 1.35], sky: '#bac2cc' },
  fog: { cover: 0.95, wet: 0.35, snow: 0, rain: 0, flakes: 0, near: [20, 0.3], far: [420, 1.3], sky: '#bdc2c6' },
};

// Particles fill a box that travels with the view and wraps around, so the supply never runs out.
const BOX = 180;
const PLACE = `
uniform float time, amount; uniform vec3 centre; varying float vShow;
vec3 place(vec3 seed, vec3 velocity) {
  return mod(seed * ${BOX}.0 + velocity * time - centre, ${BOX}.0) - ${BOX / 2}.0 + centre;
}
float showing(vec3 p) {
  return amount * smoothstep(6.0, 22.0, distance(p, cameraPosition)) * (1.0 - smoothstep(${(BOX * 0.36).toFixed(1)}, ${(BOX * 0.5).toFixed(1)}, distance(p, centre)));
}`;

function seeds(count, perItem) {
  const seed = new Float32Array(count * perItem * 3), end = new Float32Array(count * perItem);
  for (let i = 0; i < count; i++) {
    const s = [Math.random(), Math.random(), Math.random()];
    for (let k = 0; k < perItem; k++) {
      seed.set(s, (i * perItem + k) * 3);
      end[i * perItem + k] = k;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seed, 3));
  geometry.setAttribute('end', new THREE.BufferAttribute(end, 1));
  return geometry;
}

function particles(Type, geometry, vertex, fragment, shared) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...shared, time: uniforms.time, night: uniforms.night, amount: { value: 0 } },
    transparent: true, depthWrite: false,
    vertexShader: PLACE + vertex,
    fragmentShader: `uniform float night; varying float vShow;\n${fragment}`,
  });
  const object = new Type(geometry, material);
  object.frustumCulled = false;
  object.visible = false;
  return object;
}

// Wet sheen and settled snow, added to an existing material.
function weatherSurface(material) {
  const before = material.onBeforeCompile;
  const key = `weather ${before.toString()}`;
  const ground = Boolean(material.map);
  material.customProgramCacheKey = () => key + ground;
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    Object.assign(shader.uniforms, { wxWet: uniforms.wet, wxSnow: uniforms.snow, wxSky: uniforms.horizon, wxNight: uniforms.night });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 wxSpot;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wxWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
        wxWorld = instanceMatrix * wxWorld;
        #endif
        wxSpot = (modelMatrix * wxWorld).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float wxWet, wxSnow, wxNight; uniform vec3 wxSky; varying vec3 wxSpot;
        float wxHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float wxNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(wxHash(i), wxHash(i + vec2(1, 0)), f.x), mix(wxHash(i + vec2(0, 1)), wxHash(i + vec2(1, 1)), f.x), f.y);
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float wxUp = abs(normalize(cross(dFdx(wxSpot), dFdy(wxSpot))).y);
        float wxPatch = wxNoise(wxSpot.xz * 0.11) * 0.65 + wxNoise(wxSpot.xz * 0.9) * 0.35;
        float wxPuddle = smoothstep(0.5, 0.68, wxPatch) * smoothstep(0.9, 0.99, wxUp);
        diffuseColor.rgb *= 1.0 - wxWet * (0.22 + 0.2 * wxUp + 0.12 * wxPuddle);
        roughnessFactor = mix(roughnessFactor, 0.35, wxWet * wxUp * 0.7);
        float wxLie = smoothstep(0.2, 0.72, wxUp) * smoothstep(0.0, 0.55, wxSnow * 1.35 - wxPatch * 0.55);
        float wxDepth = 0.8 + 0.18 * wxPatch;
        ${ground ? `// traffic turns the snow on the streets to slush
        vec3 wxBase = diffuseColor.rgb;
        float wxRoad = (1.0 - step(0.075, max(wxBase.r, max(wxBase.g, wxBase.b)) - min(wxBase.r, min(wxBase.g, wxBase.b)))) * (1.0 - step(0.4, wxBase.g));
        wxDepth *= 1.0 - 0.45 * wxRoad;` : ''}
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), wxLie * wxDepth);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.79, 0.85), wxSnow * 0.08);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.035, 0.042, 0.062) * wxLie * wxNight;        // snow stays pale after dark
        float wxGlance = pow(1.0 - clamp(normalize(cameraPosition - wxSpot).y, 0.0, 1.0), 3.0);
        totalEmissiveRadiance += wxSky * wxWet * smoothstep(0.55, 0.95, wxUp) * (0.025 + 0.3 * wxGlance + wxPuddle * (0.08 + 0.35 * wxGlance));`);
  };
  material.needsUpdate = true;
}

// Call after the city is built and before the traffic, which stays free of snow.
export function createWeather(scene, atmosphere, lite) {
  const materials = new Set();
  scene.traverse((o) => { if (o.material?.isMeshStandardMaterial) materials.add(o.material); });
  materials.forEach(weatherSurface);

  const centre = { value: new THREE.Vector3() };
  const rain = particles(THREE.LineSegments, seeds(lite ? 3500 : 9000, 2), `
    attribute float end;
    void main() {
      vec3 velocity = vec3(9.0, -62.0, 4.0);
      vec3 p = place(position, velocity);
      vShow = showing(p) * (1.0 - end * 0.8);
      p -= velocity * end * 0.045;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`, `void main() { gl_FragColor = vec4(mix(vec3(0.86, 0.9, 0.96), vec3(0.45, 0.52, 0.66), night), vShow * 0.6); }`, { centre });
  const flakes = particles(THREE.Points, seeds(lite ? 3000 : 8000, 1), `
    uniform float scale;
    void main() {
      float own = fract(position.x * 71.3 + position.z * 13.7);
      vec3 p = place(position, vec3(1.5, -5.0 - own * 3.0, 0.8));
      p.x += sin(time * (0.6 + own) + own * 40.0) * 1.2;
      p.z += cos(time * (0.5 + own) + own * 23.0) * 1.2;
      vShow = showing(p);
      vec4 seen = viewMatrix * vec4(p, 1.0);
      gl_PointSize = clamp(scale * (0.22 + own * 0.2) / -seen.z, 1.5, scale * 0.012);
      gl_Position = projectionMatrix * seen;
    }`, `void main() {
      float soft = 1.0 - smoothstep(0.2, 0.5, length(gl_PointCoord - 0.5));
      gl_FragColor = vec4(mix(vec3(1.0), vec3(0.6, 0.67, 0.82), night), soft * vShow * 0.92);
    }`, { centre, scale: { value: 1000 } });
  scene.add(rain, flakes);

  const now = structuredClone(PRESETS.clear);
  const sky = new THREE.Color(now.sky), skyGoal = new THREE.Color(now.sky);
  let goal = PRESETS.clear;
  const forward = new THREE.Vector3(), size = new THREE.Vector2();

  function apply() {
    uniforms.cover.value = now.cover;
    uniforms.wet.value = now.wet;
    uniforms.snow.value = now.snow;
    atmosphere.setWeather({ sky, near: now.near, far: now.far });
    rain.material.uniforms.amount.value = now.rain;
    flakes.material.uniforms.amount.value = now.flakes;
    rain.visible = now.rain > 0.01;
    flakes.visible = now.flakes > 0.01;
  }

  let moving = false;
  function set(name, instant) {
    goal = PRESETS[name] || PRESETS.clear;
    skyGoal.set(goal.sky);
    moving = true;
    if (instant) {
      Object.assign(now, structuredClone(goal));
      sky.copy(skyGoal);
      moving = false;
      apply();
    }
  }

  function update(seconds, camera, renderer) {
    if (moving) {
      let left = 0;
      const ease = (from, to, time) => {
        const next = from + (to - from) * (1 - Math.exp(-seconds / time));
        left = Math.max(left, Math.abs(to - next) / Math.max(1, Math.abs(to)));
        return next;
      };
      for (const k of ['cover', 'wet', 'rain', 'flakes']) now[k] = ease(now[k], goal[k], 0.7);
      now.snow = ease(now.snow, goal.snow, goal.snow ? 2.2 : 0.9);       // snow takes a while to settle
      for (const k of ['near', 'far']) now[k] = now[k].map((v, i) => ease(v, goal[k][i], 0.7));
      sky.lerp(skyGoal, 1 - Math.exp(-seconds / 0.7));
      moving = left > 0.003;
      if (!moving) { Object.assign(now, structuredClone(goal)); sky.copy(skyGoal); }
      apply();
    }
    camera.getWorldDirection(forward);
    centre.value.copy(camera.position).addScaledVector(forward, BOX * 0.42);
    flakes.material.uniforms.scale.value = renderer.getDrawingBufferSize(size).y / (2 * Math.tan(camera.fov * Math.PI / 360));
  }

  return { set, update };
}

// Sky, sun, water and the day/night cycle.
import * as THREE from 'three';

// Values shared by every shader that reacts to the time of day.
export const uniforms = {
  night: { value: 0 },
  time: { value: 0 },
  zenith: { value: new THREE.Color() },
  horizon: { value: new THREE.Color() },
  sunColor: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3(0, 1, 0) },
  cover: { value: 0 },        // overcast, wetness and settled snow, set by weather.js
  wet: { value: 0 },
  snow: { value: 0 },
};

// Keyframes by sun height (sine of its elevation).
const KEYS = [
  //  height  zenith     horizon    sunlight   sun  skylight   ground     ambient exposure
  [-0.30, '#081126', '#1b2742', '#8fa8e0', 0.45, '#5a72ad', '#1d2236', 0.75, 1.0],
  [-0.08, '#1b2b55', '#5d5378', '#a58fc0', 0.30, '#7a80b8', '#342f40', 0.85, 1.0],
  [0.03, '#40619b', '#e9a07a', '#ff9a58', 1.30, '#b6b0d0', '#6a5448', 0.95, 1.0],
  [0.20, '#6499d2', '#f0d3b0', '#ffcf94', 2.30, '#d2dcf2', '#857260', 1.15, 1.0],
  [0.55, '#5f9bd8', '#cfdde8', '#fff0d8', 2.45, '#dcebff', '#8d7f68', 1.35, 1.0],
  [1.00, '#4f8fd4', '#c8dcec', '#fff6e8', 2.50, '#dcebff', '#8d7f68', 1.35, 0.98],
];

const mixColor = (target, a, b, t) => target.set(a).lerp(new THREE.Color(b), t);

// Approximate sun for Braunschweig (52° N) in early summer, hour in local solar time.
function sunDirection(hour, target) {
  const latitude = THREE.MathUtils.degToRad(52.26), tilt = THREE.MathUtils.degToRad(18);
  const angle = (hour - 12) / 12 * Math.PI;
  const east = -Math.cos(tilt) * Math.sin(angle);
  const north = Math.cos(latitude) * Math.sin(tilt) - Math.sin(latitude) * Math.cos(tilt) * Math.cos(angle);
  const up = Math.sin(latitude) * Math.sin(tilt) + Math.cos(latitude) * Math.cos(tilt) * Math.cos(angle);
  return target.set(east, up, -north).normalize();
}

const NOISE = `
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise21(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), f.x), f.y);
}`;

function skyDome() {
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir;
      void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float night, time, cover; uniform vec3 zenith, horizon, sunColor, sunDir; varying vec3 vDir;
      ${NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 color = mix(horizon, zenith, pow(min(1.0, h * 2.2), 0.7));
        float facing = max(0.0, dot(d, sunDir));
        color += sunColor * (pow(facing, 900.0) * 1.5 + pow(facing, 12.0) * 0.16) * (1.0 - night * 0.6) * (1.0 - cover);
        if (d.y > 0.0) {
          vec2 q = d.xz / (d.y + 0.12) * 1.4 + vec2(time * 0.006, 0.0);
          float c = noise21(q) * 0.55 + noise21(q * 2.3) * 0.3 + noise21(q * 5.1) * 0.15;
          float cloud = smoothstep(0.52 - cover * 0.25, 0.78, c) * smoothstep(0.0, 0.12, d.y);
          vec3 lit = mix(mix(horizon, vec3(1.0), 0.65 * (1.0 - night)), horizon * 1.18, cover);
          color = mix(color, lit, cloud * mix(0.8, 0.25, night));
          vec2 s = floor(d.xz / (d.y + 0.4) * 320.0);
          color += vec3(step(0.9965, hash21(s))) * night * (1.0 - cloud) * (1.0 - cover) * smoothstep(0.02, 0.1, d.y) * 0.8;
        }
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 16), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return mesh;
}

// Rippling, sky-reflecting water and lamp-lit streets on the painted ground.
export function dressGround(material, waterMask, lamps) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, { waterMask: { value: waterMask }, lamps: { value: lamps } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D waterMask, lamps; uniform float night, time;
        uniform vec3 zenith, horizon, sunColor, sunDir; varying vec3 vGround;
        ${NOISE}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float water = 1.0 - smoothstep(0.35, 0.85, texture2D(waterMask, vMapUv).r);
        totalEmissiveRadiance += texture2D(lamps, vMapUv).rgb * night * (1.0 - water) * 1.5;`)
      .replace('#include <opaque_fragment>', `
        if (water > 0.01) {
          vec2 p = vGround.xz;
          vec2 a = p * 0.22 + vec2(time * 0.35, time * 0.22), b = p * 0.61 - vec2(time * 0.5, -time * 0.31);
          vec2 slope = vec2(noise21(a) + noise21(b) - 1.0, noise21(a.yx + 17.0) + noise21(b.yx + 5.0) - 1.0);
          float calm = 1.0 - smoothstep(0.3, 1.6, length(fwidth(p)) * 0.4);
          vec3 n = normalize(vec3(slope.x * 0.07 * calm, 1.0, slope.y * 0.07 * calm));
          vec3 view = normalize(cameraPosition - vGround);
          vec3 r = reflect(-view, n);
          float fresnel = 0.12 + 0.88 * pow(1.0 - max(dot(view, n), 0.0), 4.0);
          vec3 deep = mix(vec3(0.022, 0.095, 0.13), vec3(0.004, 0.008, 0.02), night);
          vec3 mirrored = mix(horizon, zenith, clamp(r.y * 1.6, 0.0, 1.0));
          vec3 wet = mix(deep, mirrored, clamp(fresnel * 0.7 + 0.12, 0.0, 1.0));
          wet += sunColor * pow(max(dot(r, sunDir), 0.0), 180.0) * mix(2.5, 0.7, night);
          outgoingLight = mix(outgoingLight, wet, water);
        }
        #include <opaque_fragment>`);
  };
}

export function createAtmosphere(scene, renderer, shadowSize) {
  const sky = skyDome();
  scene.add(sky);
  scene.fog = new THREE.Fog(0xffffff, 2200, 6000);

  const ambient = new THREE.HemisphereLight();
  const sun = new THREE.DirectionalLight();
  sun.castShadow = true;
  const size = Math.min(shadowSize, renderer.capabilities.maxTextureSize);
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -1800, right: 1800, top: 1800, bottom: -1800, near: 500, far: 4500 });
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.8;
  scene.add(ambient, sun);

  const moon = new THREE.Vector3(0.45, 0.65, 0.6).normalize();
  const direction = new THREE.Vector3();

  // Redrawing the large shadow map is costly, so while time runs it happens a few times a second.
  let stale = true, drawn = -1, clock = 12;
  let weather = { sky: new THREE.Color(), near: [2200, 0], far: [6000, 0] };
  const grey = new THREE.Color();
  function setTime(hour) {
    clock = hour;
    sunDirection(hour, direction);
    const h = direction.y;
    let i = 0;
    while (i < KEYS.length - 2 && h > KEYS[i + 1][0]) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = THREE.MathUtils.clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
    const mix = (k) => THREE.MathUtils.lerp(a[k], b[k], t);
    mixColor(uniforms.zenith.value, a[1], b[1], t);
    mixColor(uniforms.horizon.value, a[2], b[2], t);
    mixColor(sun.color, a[3], b[3], t);
    sun.intensity = mix(4);
    mixColor(ambient.color, a[5], b[5], t);
    mixColor(ambient.groundColor, a[6], b[6], t);
    ambient.intensity = mix(7);
    renderer.toneMappingExposure = mix(8);
    uniforms.night.value = 1 - THREE.MathUtils.smoothstep(h, -0.1, 0.14);
    // An overcast sky is grey, hides the sun and softens the light.
    const cover = uniforms.cover.value, dim = 1 - uniforms.night.value * 0.9;
    grey.copy(weather.sky).multiplyScalar(dim);
    uniforms.horizon.value.lerp(grey, cover);
    uniforms.zenith.value.lerp(grey.multiplyScalar(0.72), cover);
    grey.setScalar(0.75);
    ambient.color.lerp(grey, cover * 0.5 * dim);
    ambient.intensity *= 1 - cover * 0.08;
    sun.intensity *= 1 - cover * 0.82;
    uniforms.sunColor.value.copy(sun.color).multiplyScalar(1 - cover * 0.85);
    scene.fog.color.copy(uniforms.horizon.value);

    // After sunset the key light becomes the moon. It fades through zero so the swap is unseen.
    const below = h < -0.04;
    sun.intensity *= THREE.MathUtils.clamp(Math.abs(h + 0.04) / 0.07, 0, 1);
    const source = below ? moon : direction.clone().setY(Math.max(h, 0.06)).normalize();
    uniforms.sunDir.value.copy(source);
    sun.position.copy(source).multiplyScalar(2400);
    stale = true;
  }

  function setWeather(next) {
    weather = next;
    setTime(clock);
  }

  function update(seconds, camera, distance) {
    uniforms.time.value = seconds;
    if (stale && seconds - drawn > 0.25) {
      renderer.shadowMap.needsUpdate = true;
      stale = false;
      drawn = seconds;
    }
    sky.position.copy(camera.position);
    const reach = camera.aspect < 1 ? 1.7 : 1;      // upright screens view the city from further off
    scene.fog.near = (weather.near[0] + weather.near[1] * distance) * reach;
    scene.fog.far = (weather.far[0] + weather.far[1] * distance) * reach;
  }

  return { setTime, setWeather, update };
}

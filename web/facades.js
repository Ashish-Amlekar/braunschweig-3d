// Surface detail for every building, drawn in the shader: no image files needed.
// vWall: 0 = roof, otherwise window style + 1. vUp: metres above the ground. vSeed: per-building number.

export const FACADE_PARS = `
uniform float night; uniform vec3 zenith, horizon;
varying float vWall, vUp, vSeed; varying vec3 vSpot, vFace;
float hashF(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noiseF(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hashF(i), hashF(i + vec2(1, 0)), f.x), mix(hashF(i + vec2(0, 1)), hashF(i + vec2(1, 1)), f.x), f.y);
}
// 1 while a pattern of the given size is large enough on screen to draw, fading to 0
float visibleF(float metres, float pixel) { return 1.0 - smoothstep(0.25, 0.75, pixel / metres); }`;

export const FACADE_COLOR = `
vec3 glow = vec3(0.0);
float gloss = 0.0;
float code = floor(vSeed + 0.5);
bool cottage = code > 255.5;
float seed = mod(code, 256.0);
float pick = hashF(vec2(seed, 3.7)), pick2 = hashF(vec2(seed, 11.3));
vec3 flat_ = normalize(vFace);
vec2 along = normalize(vec2(-vFace.z, vFace.x) + 1e-5);
float u = dot(vSpot.xz, along);
float pixel = max(length(fwidth(vSpot.xz)), fwidth(vSpot.y));
diffuseColor.rgb *= 0.9 + 0.2 * pick2;

if (vWall > 0.5) {
  int style = int(vWall - 0.5);
  vec2 w = vec2(u, vSpot.y);
  // old-town character: some low houses are brick, some half-timbered
  float old = 1.0 - smoothstep(450.0, 750.0, length(vSpot.xz - vec2(-250.0, 50.0)));
  bool brick = style == 0 && pick > 0.72;
  bool timber = style == 0 && cottage && !brick && pick < 0.45 * old;
  if (brick) diffuseColor.rgb = mix(vec3(0.4, 0.15, 0.09), vec3(0.55, 0.29, 0.16), pick2);
  if (timber) diffuseColor.rgb = mix(vec3(0.78, 0.72, 0.6), vec3(0.72, 0.5, 0.34), step(0.7, pick2));

  // material grain
  float grain = noiseF(w * 3.1) - 0.5, patchy = noiseF(w * 0.23 + seed) - 0.5;
  diffuseColor.rgb *= 1.0 + grain * 0.16 * visibleF(0.35, pixel) + patchy * 0.18;
  if (brick || style == 3 || style == 4 || style == 2) {        // coursed brick or ashlar
    vec2 size_ = brick ? vec2(0.62, 0.24) : vec2(1.25, 0.55);
    vec2 q = w / size_; q.x += mod(floor(q.y), 2.0) * 0.5;
    float mortar = max(step(fract(q.x), 0.07), step(fract(q.y), 0.14));
    float shade_ = hashF(floor(q)) - 0.5;
    float see = visibleF(size_.y, pixel);
    diffuseColor.rgb *= 1.0 + (shade_ * 0.3 - mortar * (brick ? -0.35 : 0.22)) * see;
  }

  // window grid: bay width, storey height, half width; sill, head, arch rise
  vec3 size = vec3(2.3 + pick2 * 1.1, 2.9 + hashF(vec2(seed, 5.0)) * 0.5, 0.48 + pick * 0.2);
  vec3 shape = vec3(0.95, 2.35, 0.0);
  if (style == 1) { size = vec3(3.1, 5.0, 0.62); shape = vec3(1.2, 3.7, 0.0); }        // classical
  else if (style == 2) { size = vec3(2.7, 5.2, 0.6); shape = vec3(1.0, 3.5, 1.1); }    // gothic
  else if (style == 3) { size = vec3(4.6, 8.5, 0.6); shape = vec3(2.6, 5.6, 0.6); }    // romanesque
  else if (style == 4) { size = vec3(4.6 * 0.63, 5.3, 0.8); shape = vec3(1.5, 3.4, 0.85); } // arcades
  else if (style == 5) { size = vec3(3.4, 5.3, 0.8); shape = vec3(1.2, 3.5, 0.8); }    // renaissance
  float v = style == 0 ? vUp : vSpot.y + 0.4 - (style == 5 ? 2.3 : 0.0);
  float x = (fract(u / size.x) - 0.5) * size.x, y = fract(v / size.y) * size.y;
  vec2 room = vec2(floor(u / size.x), floor(v / size.y));
  bool shop = style == 0 && vUp < 3.4 && hashF(vec2(seed, 9.1)) < 0.25 + old * 0.55;
  if (shop) { size.z = size.x * 0.43; shape = vec3(0.35, 2.55, 0.0); y = vUp; }
  float edge = size.z - abs(x);
  float top = shape.y;
  if (shape.z > 0.0) {
    float curve = sqrt(max(0.0, size.z * size.z - x * x)) * shape.z / size.z;
    top += style == 2 ? max(0.0, edge) * shape.z / size.z : curve;                      // pointed or round
  }
  float pane = step(0.0, edge) * step(shape.x, y) * step(y, top);
  float frame = step(-0.17, edge) * step(shape.x - 0.2, y) * step(y, top + 0.2) * (1.0 - pane);
  float detail = visibleF(size.z * 2.6, pixel);
  float fine = visibleF(0.45, pixel);

  if (timber && !shop) {
    vec2 bay = vec2(u / 1.45, vUp / 2.85);
    vec2 f = fract(bay);
    float beam = max(step(f.x, 0.12), step(abs(f.y - 0.04), 0.045));
    float brace = step(abs(f.x - (mod(floor(bay.x), 2.0) < 0.5 ? f.y : 1.0 - f.y)), 0.07) * step(f.y, 0.36);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.075, 0.04, 0.022), max(beam, brace) * visibleF(0.4, pixel));
  }
  if (style > 0) diffuseColor.rgb *= 1.0 + step(size.y - 0.35, y) * 0.2 * detail;       // string courses
  if (style == 2) diffuseColor.rgb *= 1.0 - 0.18 * step(size.x * 0.5 - 0.22, abs(x)) * detail;  // buttresses

  vec3 frameColor = style == 0 ? (hashF(vec2(seed, 2.0)) < 0.7 ? vec3(0.82, 0.8, 0.74) : vec3(0.16, 0.1, 0.07)) : diffuseColor.rgb * 1.35;
  diffuseColor.rgb = mix(diffuseColor.rgb, frameColor, frame * detail);
  diffuseColor.rgb *= 1.0 - 0.35 * step(abs(y - shape.x + 0.32), 0.1) * step(-0.2, edge) * detail;   // shadow under the sill

  // glass: dark inside, some curtains, the sky mirrored towards the top
  float chance = hashF(room + vec2(seed, floor(flat_.x * 7.0) * 13.0));
  vec3 glass = mix(vec3(0.025, 0.035, 0.05), vec3(0.09, 0.13, 0.18), clamp((y - shape.x) / max(0.1, top - shape.x), 0.0, 1.0));
  glass = mix(glass, mix(horizon, zenith, 0.5) * 0.42, 0.25 + 0.5 * step(0.72, chance));
  if (chance < 0.2 && !shop) glass = mix(glass, vec3(0.55, 0.5, 0.42), 0.6);             // curtain
  float bars = max(step(abs(x), 0.045), step(abs(y - mix(shape.x, top, 0.65)), 0.04)) * fine;
  glass = mix(glass, frameColor, bars * (shop ? 0.4 : 1.0));
  diffuseColor.rgb *= 1.0 - 0.45 * step(top - 0.2, y) * pane * detail;                   // reveal shadow
  glass *= 1.0 - 0.4 * step(top - 0.22, y) * detail;
  vec3 average = mix(diffuseColor.rgb, vec3(0.07, 0.09, 0.12), 0.16);
  diffuseColor.rgb = mix(average, mix(diffuseColor.rgb, glass, pane), detail);
  gloss = pane * detail;

  if (shop) {                                                                           // awnings and signs
    vec3 awning = 0.12 + 0.55 * vec3(hashF(vec2(room.x, seed)), hashF(vec2(seed, room.x)) * 0.6, hashF(vec2(room.x * 3.0, seed)) * 0.7);
    float band = step(2.65, vUp) * step(vUp, 3.15) * step(-0.12, edge);
    diffuseColor.rgb = mix(diffuseColor.rgb, awning, band * detail);
  }
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 2.8, vUp));                        // grime and shade at the foot

  // lit rooms after dark, averaged out in the distance
  float lit = step(shop ? 0.35 : 0.7, chance);
  glow = mix(vec3(0.07, 0.045, 0.018), vec3(1.0, 0.62, 0.26) * pane * lit * (0.45 + chance * 0.7), detail);
  if (style > 0) glow += diffuseColor.rgb * vec3(0.5, 0.33, 0.15) * (1.0 - pane * 0.6); // floodlit landmarks
} else if (abs(flat_.y) < 0.97) {
  // pitched roof: rows of tiles running along the eaves
  float row = vSpot.y / 0.34, column = u / 0.42 + mod(floor(row), 2.0) * 0.5;
  float see = visibleF(0.5, pixel);
  float tile = hashF(vec2(floor(column), floor(row)) + seed) - 0.5;
  float shadow_ = smoothstep(0.65, 1.0, fract(row));
  diffuseColor.rgb *= 1.0 + (tile * 0.34 - shadow_ * 0.32 - step(fract(column), 0.1) * 0.16) * see;
  diffuseColor.rgb *= 0.86 + 0.28 * noiseF(vSpot.xz * 0.35 + seed);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.11, 0.06), 0.25 * smoothstep(0.62, 0.9, noiseF(vSpot.xz * 0.8)));
} else {
  // flat roof: gravel, sheet seams, a raised rim of colour
  float see = visibleF(0.6, pixel);
  diffuseColor.rgb *= 0.82 + 0.3 * noiseF(vSpot.xz * 0.3 + seed) + (noiseF(vSpot.xz * 2.4) - 0.5) * 0.25 * see;
  diffuseColor.rgb *= 1.0 - 0.14 * step(fract(vSpot.x / 3.0 + pick), 0.05) * visibleF(0.9, pixel);
}`;

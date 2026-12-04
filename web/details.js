// Small things that make the city read as a real place.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Lane markings, crossings and paving texture painted onto the ground canvas.
export function paintStreetDetail(ctx, city, rand) {
  const [x0, x1, z0, z1] = city.bounds;
  for (let i = 0; i < 90000; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(40,35,28,.09)' : 'rgba(255,250,240,.08)';
    ctx.fillRect(x0 + rand() * (x1 - x0), z0 + rand() * (z1 - z0), 0.6 + rand() * 1.8, 0.6 + rand() * 1.8);
  }
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(245,242,232,.85)';
  ctx.lineWidth = 0.25;
  ctx.setLineDash([3, 4.5]);
  for (const line of city.lines) {
    if (line.k !== 'road' || line.w < 7 || line.o) continue;
    ctx.beginPath();
    line.p.forEach(([x, z], i) => (i ? ctx.lineTo(x, z) : ctx.moveTo(x, z)));
    ctx.stroke();
  }
  // zebra stripes where a long street begins
  ctx.setLineDash([0.55, 0.55]);
  ctx.lineWidth = 3;
  for (const line of city.lines) {
    if (line.k !== 'road' || line.w < 7 || rand() > 0.14) continue;
    const [ax, az] = line.p[0], [bx, bz] = line.p[1];
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 12) continue;
    const cx = ax + (bx - ax) * 7 / length, cz = az + (bz - az) * 7 / length;
    const nx = -(bz - az) / length * line.w * 0.45, nz = (bx - ax) / length * line.w * 0.45;
    ctx.beginPath();
    ctx.moveTo(cx - nx, cz - nz);
    ctx.lineTo(cx + nx, cz + nz);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
}

// A lumpy crown made of several leaf clusters, darker underneath.
export function crownGeometry(lite) {
  if (lite) return new THREE.IcosahedronGeometry(1, 0);
  const clumps = [[0, 0.1, 0, 0.78], [0.5, -0.15, 0.1, 0.55], [-0.45, -0.1, 0.25, 0.58], [0.05, -0.2, -0.52, 0.52], [-0.1, 0.55, 0.05, 0.5]];
  const geometry = mergeGeometries(clumps.map(([x, y, z, r], n) => {
    const g = new THREE.IcosahedronGeometry(r, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.17 * Math.sin(p.getX(i) * 23 + n) * Math.sin(p.getY(i) * 19) * Math.cos(p.getZ(i) * 29);
      p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k + y, p.getZ(i) * k + z);
    }
    return g;
  }));
  geometry.computeVertexNormals();
  return geometry;
}

// Chimneys on pitched roofs, plant rooms and vents on flat ones.
export function addRooftops(scene, { position: p, wall, mark }, rand, lite) {
  const chimneys = [], units = [];
  for (let i = 0; i < wall.length; i += 3) {
    if (wall[i] || mark[i]) continue;
    const a = i * 3, b = a + 3, c = a + 6;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const size = Math.hypot(nx, ny, nz);
    if (size < 40) continue;                                   // twice the area, in square metres
    const flat = Math.abs(ny) / size > 0.97;
    if (rand() > (flat ? 0.45 : 0.22) * (lite ? 0.4 : 1)) continue;
    // a point well inside the triangle
    const s = 0.25 + rand() * 0.3, t = 0.2 + rand() * 0.2;
    const spot = [p[a] + ux * s + vx * t, p[a + 1] + uy * s + vy * t, p[a + 2] + uz * s + vz * t, Math.atan2(-uz, ux)];
    (flat ? units : chimneys).push(spot);
  }
  const dummy = new THREE.Object3D();
  const scatter = (items, color, shape) => {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color, roughness: 0.9 }), items.length);
    items.forEach(([x, y, z, angle], i) => {
      const [w, h, d] = shape();
      dummy.position.set(x, y + h / 2 - 0.25, z);
      dummy.rotation.set(0, angle, 0);
      dummy.scale.set(w, h, d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  scatter(chimneys, '#7d4a3b', () => [0.6, 1.5 + rand() * 0.8, 0.6]);
  scatter(units, '#a7a9a8', () => [1.2 + rand() * 2.2, 0.7 + rand() * 1.1, 1.2 + rand() * 1.8]);
}

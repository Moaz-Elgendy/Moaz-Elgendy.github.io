// The stops of the voyage. Each one is scenery plus a small working model of what that chapter is about.
import * as T from './vendor/three.js';
import { PAINT as P, Kit, steel, containerGeometry, canvasTexture, logo, painted, noise2, rng, clamp, mix, smooth } from './kit.js';
import { Cargo, hull } from './ship.js';
import { halfWidth, LIGHT } from './world.js';
import { route, incident } from './logic.js';

const m4 = new T.Matrix4(), q = new T.Quaternion(), UP = new T.Vector3(0, 1, 0), v3 = (x, y, z) => new T.Vector3(x, y, z), col = new T.Color();
const place = (mesh, i, x, y, z, ry = 0, s = 1) => mesh.setMatrixAt(i, m4.compose(v3(x, y, z), q.setFromAxisAngle(UP, ry), typeof s === 'number' ? v3(s, s, s) : s));

function instances(geo, mat, n, cast = true) {
  const m = new T.InstancedMesh(geo, mat, n);
  m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false;
  return m;
}

// ---------- props ----------
const CLOUD = new T.MeshLambertMaterial({ color: '#ffffff', emissive: '#9fb4c0', emissiveIntensity: .35 });
/** Puffy clouds: clusters of flattened spheres. Each spot is [x, y, z, size]. */
function clouds(spots, seed = 3) {
  const rand = rng(seed), per = 11, m = instances(new T.SphereGeometry(1, 16, 10), CLOUD, spots.length * per, false);
  m.receiveShadow = false;
  spots.forEach(([x, y, z, s], i) => { for (let k = 0; k < per; k++) { const a = (k / per - .5) * 2, r = (1 - a * a * .7) * (.55 + rand() * .5); place(m, i * per + k, x + a * s * 2.1, y + r * s * .32, z + (rand() - .5) * s * .9, 0, v3(r * s * .8, r * s * .55, r * s * .7)); } });
  return m;
}

function palmKit() {
  const k = new Kit(), rand = rng(9);
  let x = 0;
  for (let i = 0; i < 6; i++) { k.cyl(.2 - i * .015, .25 - i * .015, 1.35, i % 2 ? '#8a6746' : '#7c5b3d', x, .6 + i * 1.25, 0, 6, 0, 0, -.05 - i * .018); x += .07 + i * .035; }
  for (let i = 0; i < 11; i++) { // each frond is a bent strip
    const a = i / 11 * Math.PI * 2 + rand() * .3, len = 3 + rand() * .8, pos = [], idx = [];
    for (let j = 0; j <= 4; j++) { const t = j / 4, r = t * len, y = Math.sin(t * 2.1) * 1.1 - t * t * 1.9, w = Math.sin((t * .86 + .1) * Math.PI) * .46;
      for (const s of [-1, 1]) pos.push(Math.cos(a) * r - Math.sin(a) * w * s, y - w * .35, Math.sin(a) * r + Math.cos(a) * w * s);
      if (j < 4) { const n = j * 2; idx.push(n, n + 1, n + 3, n, n + 3, n + 2, n + 3, n + 1, n, n + 2, n + 3, n); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const flat = g.toNonIndexed(); flat.setAttribute('normal', new T.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 3).map((_, n) => n % 3 === 1 ? 1 : 0), 3));
    k.geo(flat, i % 2 ? P.palm : '#4f9158', x, 8, 0);
  }
  return k;
}
let palmGeo;
function palms(spots) {
  const m = instances(palmGeo ??= palmKit().geometry(), painted, spots.length);
  spots.forEach(([x, y, z, s = 1], i) => place(m, i, x, y, z, i * 2.4, s));
  return m;
}

/** Low-poly ground made of squares. paint gets the centre of a triangle and the number of its square. */
function ground(geo, paint) {
  const g = geo.toNonIndexed(), p = g.attributes.position, cols = new Float32Array(p.count * 3), mid = (get, i) => (p[get](i) + p[get](i + 1) + p[get](i + 2)) / 3;
  for (let i = 0; i < p.count; i += 3) { col.set(paint(mid('getX', i), mid('getZ', i), Math.floor(i / 6))); for (let k = 0; k < 3; k++) col.toArray(cols, (i + k) * 3); }
  g.setAttribute('color', new T.Float32BufferAttribute(cols, 3)); g.computeVertexNormals();
  // both triangles of a square get the same shade, otherwise long squares look like saw teeth
  const n = g.attributes.normal.array;
  for (let i = 0; i < n.length; i += 18) for (let k = 0; k < 3; k++) { const v = n[i + k] + n[i + 9 + k]; for (let j = 0; j < 18; j += 3) n[i + j + k] = v; }
  const m = new T.Mesh(g, FACETED); m.receiveShadow = true;
  return m;
}
const FACETED = new T.MeshLambertMaterial({ vertexColors: true }), FIELDS = [P.grass, '#93b368', '#b9b56b', '#729a52', '#c9ba74', '#87ab5c'];

/** Desert and farmland beside the water. side -1 is Sinai, side 1 is the green west bank. */
function bank(x0, x1, side, flat) {
  const across = [-3, 0, 1.6, 4, 9, 16, 26, 38, 52, 70, 94, 125, 165, 215, 280, 380], step = 6.5, n = Math.ceil((x1 - x0) / step), pos = [], idx = [], w = across.length;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, edge = halfWidth(x);
    across.forEach((d, j) => {
      const z = side * (edge + d + (j > 2 ? (noise2(x * .06 / (1 + d * .02), j * 3.1) - .5) * d * .25 : 0)), far = smooth(12, 150, d), fine = 1 - smooth(50, 170, d); // small bumps only near the water: far squares are too long to show them
      const ridge = 1 - Math.abs(noise2(x * .011 + 7, d * .016) * 2 - 1), dune = (side < 0 ? far * (1.5 + 15 * ridge ** 2.2 + 3 * fine * noise2(x * .05, d * .05)) : far * 3 * noise2(x * .02, d * .02)) * (1 - smooth(230, 380, d));
      const y = [-1.6, .1, 1.5, 2][j] ?? 2 + dune * (1 - flat(x, d)) + noise2(x * .2, d * .2) * .5 * fine;
      pos.push(x, y, z);
      if (i < n && j < w - 1) { const a = i * w + j, b = a + w; idx.push(...(side > 0 ? [a, a + 1, b + 1, a, b + 1, b] : [a, b + 1, a + 1, a, b, b + 1])); }
    });
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return ground(g, (x, z, square) => { // the green side is a patchwork of fields
    const j = square % (w - 1), i = Math.floor(square / (w - 1));
    if (j < 2) return '#c3a26c';
    if (side > 0 && j > 2) return FIELDS[Math.floor(noise2(Math.floor(i / 4), j) * 6)];
    return noise2(i * .23, j * .8) > .5 ? P.sand : P.dune;
  });
}

function felucca(kit, x, z, ry, s = 1) {
  kit.at(x, 0, z, ry, s);
  hull(kit, { length: 11, beam: 2.8, height: 1, sheer: .9, steps: 14, deck: '#a87c50', bands: [[-.5, null, P.white]] });
  kit.bar(v3(.6, 0, 0), v3(.4, 7, 0), .09, P.trunk); kit.bar(v3(3.6, 2, 0), v3(-3.4, 13, 0), .07, P.trunk);
  const pos = []; for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, edge = t => [mix(3.6, -3.4, t), mix(2, 13, t), 0], back = t => [mix(3.4, -4.6, t), mix(1.9, 5, t) + t * t * 7.8, Math.sin(t * 3.14) * .9];
    pos.push(...edge(a), ...edge(b), ...back(b), ...edge(a), ...back(b), ...back(a), ...back(b), ...edge(b), ...edge(a), ...back(a), ...back(b), ...edge(a)); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); kit.geo(g, '#fdfbf2');
  kit.at();
}

export function tugKit(paint) {
  const k = new Kit();
  hull(k, { length: 11, beam: 4.4, height: 1.6, sheer: 1, rail: .3, steps: 16, deck: '#8d4a3c', bands: [[-.6, .5, P.ink], [.5, null, paint]] });
  k.box(3.6, 2, 2.8, P.white, .6, 2.6, 0).box(2.6, 1.5, 2.4, P.white, .8, 4.3, 0).box(2.7, .7, 2.5, '#35566b', .8, 4.45, 0).box(3, .22, 2.8, paint, .8, 5.15, 0);
  k.cyl(.45, .5, 1.9, P.ink, -1.8, 3.2, 0, 8).bar(v3(.8, 5.2, 0), v3(.8, 7.4, 0), .07, P.white);
  return k;
}

function gulls(time) {
  const pos = [], bird = [], idx = [];
  for (let i = 0; i < 9; i++) { const n = i * 6, s = .9 + i % 3 * .25; pos.push(0, 0, .5 * s, 0, 0, -.5 * s, 1.7 * s, .25, -.1, 0, 0, .5 * s, 0, 0, -.5 * s, -1.7 * s, .25, -.1); for (let k = 0; k < 6; k++) bird.push(i, k === 2 || k === 5 ? 1 : 0); idx.push(n, n + 1, n + 2, n + 3, n + 5, n + 4); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('bird', new T.Float32BufferAttribute(bird, 2)); g.setIndex(idx);
  const mat = new T.MeshBasicMaterial({ color: '#ffffff', side: T.DoubleSide });
  mat.onBeforeCompile = s => { s.uniforms.time = time; s.vertexShader = 'attribute vec2 bird; uniform float time;\n' + s.vertexShader.replace('#include <begin_vertex>', `
    float a = time * (.16 + bird.x * .012) + bird.x * 1.9, r = 26. + bird.x * 5.; vec3 p = position; p.y += bird.y * sin(time * 7. + bird.x * 3.) * .9;
    vec3 transformed = vec3(cos(a) * r - p.x * sin(a + 1.57), 33. + sin(a * 2.3) * 4. + bird.x * 1.1 + p.y, sin(a) * r * .7 + p.x * cos(a + 1.57)) + vec3(p.z * cos(a + 1.57), 0., p.z * sin(a + 1.57));`); };
  const m = new T.Mesh(g, mat); m.frustumCulled = false;
  return m;
}

/** Shared scenery: both canal banks from the entrance to the laptop, with trees. */
export function canalBanks() {
  const g = new T.Group(), rand = rng(21), trees = [];
  for (let x = 380; x < 1340; x += 5 + rand() * 9) {
    const green = rand() < .82, d = green ? 7 + rand() * 46 : 9 + rand() * 12;
    if (x > 690 && x < 850 && d < 40) continue; // the terminal needs this ground
    trees.push([x, 1.8, (green ? 1 : -1) * (halfWidth(x) + d), .8 + rand() * .55]);
  }
  g.add(bank(330, 1600, -1, (x, d) => smooth(1330, 1360, x) * (1 - smooth(150, 190, d))), bank(330, 1600, 1, x => smooth(1330, 1360, x)), palms(trees));
  return g;
}

// ---------- 0. Port Said roads ----------
export function roads(world) {
  const group = new T.Group(), k = new Kit(), rand = rng(4);
  const coast = []; for (let i = 0; i < 26; i++) coast.push([-420 + i * 34 + rand() * 14, 3, -395 - rand() * 40, 1.5 + rand() * .8]);
  const land = new T.PlaneGeometry(1500, 260, 90, 12); land.rotateX(-Math.PI / 2);
  const p = land.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i) + 130; p.setY(i, smooth(260, 235, z) * (2 + smooth(230, 60, z) * 24 * noise2(p.getX(i) * .012 + 3, z * .02) ** 1.4) - 1); }
  land.computeVertexNormals(); k.geo(land, P.sand, 0, 0, -510);
  // lighthouse
  k.at(168, 1.5, -362); for (let i = 0; i < 6; i++) k.cyl(4.2 - i * .42, 4.62 - i * .42, 8, i % 2 ? P.oxide : P.white, 0, 4 + i * 8, 0, 16);
  k.cyl(3.4, 3.4, .8, P.ink, 0, 48.4, 0, 16).cyl(1.7, 1.7, 3.6, P.butter, 0, 50.4, 0, 12).cyl(.1, 2.6, 2.6, P.oxide, 0, 53.4, 0, 16).at();
  for (let i = 0; i < 4; i++) crane(k.at(-265 + i * 44, 2, -385, 0, .82), i % 2 ? P.cobalt : P.oxide, 30); k.at();
  felucca(k, -118, -118, .5, 1.25); felucca(k, 128, -160, 2.7, 1.3); felucca(k, 74, -215, .2, 1.2);
  group.add(k.mesh(false), palms(coast), gulls(world.time), clouds([[-330, 58, -640, 34], [-150, 84, -700, 26], [90, 66, -680, 40], [330, 92, -660, 30], [520, 60, -600, 36], [-560, 88, -600, 40]]));
  return { group };
}

function crane(k, paint, reach = 46) {
  for (const x of [-7, 7]) { for (const z of [0, -17]) k.box(1.5, 41, 1.5, paint, x, 20.5, z); k.box(1.1, 1.1, 17, paint, x, 13, -8.5).box(1.3, 1.3, 17, paint, x, 40, -8.5); }
  for (const z of [0, -17]) k.box(15, 1.4, 1.4, paint, 0, 13, z).box(15, 1.6, 1.4, paint, 0, 40.4, z);
  for (const x of [-2.6, 2.6]) k.box(1, 1.8, reach + 30, paint, x, 42, reach / 2 - 15);
  for (const x of [-4.4, 4.4]) k.bar(v3(x, 41, 0), v3(0, 57, -2), .5, paint);
  for (const z of [reach - 3, reach * .5, -28]) k.bar(v3(0, 57, -2), v3(0, 42.8, z), .16, P.ink);
  k.box(6, 4, 7, P.white, 0, 45, -20);
}

/** A label that always faces the camera. */
function label(text, { size = 5, ink = P.white, paint = P.ink } = {}) {
  const map = canvasTexture(512, 160, x => {
    x.font = '700 118px Handjet, monospace'; const w = Math.min(500, x.measureText(text).width + 56);
    x.fillStyle = paint; x.fillRect(256 - w / 2, 14, w, 132); x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 256, 84, 460);
  });
  document.fonts.load('700 118px Handjet').then(map.redraw);
  const s = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false }));
  s.scale.set(size * 3.2, size, 1);
  return s;
}

const GLOW = canvasTexture(64, 64, x => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
/** Soft lights that can change colour one by one. Black means off. */
function glows(spots, size) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(spots.flat(), 3)); g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(spots.length * 3), 3));
  const m = new T.Points(g, new T.PointsMaterial({ size, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }));
  m.frustumCulled = false;
  m.set = (i, paint, k = 1) => { col.set(paint).multiplyScalar(k).toArray(g.attributes.color.array, i * 3); g.attributes.color.needsUpdate = true; };
  return m;
}

// ---------- 1. Packets: boats follow the shortest path, and find another when a buoy goes down ----------
export function packets(world) {
  const X = 190, group = new T.Group(); group.position.x = X;
  const nodes = [[-60, 64], [-26, 30], [-22, 98], [12, 62], [36, 27], [44, 100], [74, 60]], links = [[0, 1], [0, 2], [1, 3], [2, 3], [1, 4], [3, 4], [3, 5], [2, 5], [4, 6], [5, 6], [3, 6]];
  const down = new Map(), names = nodes.map((_, i) => 'R' + (i + 1));
  let path = route(nodes, links, down, 0, 6);

  const buoys = nodes.map(([x, z], i) => {
    const b = new T.Group(), k = new Kit(), end = i === 0 || i === 6, paint = end ? P.cobalt : P.sea;
    k.cyl(3.5, 4, 1.4, P.ink, 0, .5, 0, 20).cyl(2.2, 3, 3.6, P.white, 0, 3, 0, 16).cyl(2.36, 2.7, 1.3, paint, 0, 3, 0, 16).cyl(1.4, 1.4, .4, P.ink, 0, 5, 0, 12);
    for (let a = 0; a < 4; a++) k.bar(v3(Math.cos(a * 1.57) * 1.2, 5, Math.sin(a * 1.57) * 1.2), v3(Math.cos(a * 1.57) * .5, 7.6, Math.sin(a * 1.57) * .5), .12, P.ink);
    b.lamp = new T.Mesh(new T.SphereGeometry(.85, 12, 8), new T.MeshBasicMaterial({ color: P.butter })); b.lamp.position.y = 8;
    b.sign = label(names[i], { size: 4.6, paint }); b.sign.position.y = 13;
    b.add(k.mesh(), b.lamp, b.sign); b.position.set(x, 0, z); b.index = i;
    group.add(b);
    return b;
  });

  const floats = [];
  for (const [a, b] of links) { const [ax, az] = nodes[a], [bx, bz] = nodes[b], len = Math.hypot(bx - ax, bz - az), n = Math.floor((len - 9) / 3.4); for (let i = 0; i <= n; i++) floats.push({ a, b, k: (4.5 + (len - 9) * i / n) / len }); }
  const line = instances(new T.SphereGeometry(.5, 8, 6), new T.MeshLambertMaterial(), floats.length, false); group.add(line);
  const drawFloats = t => {
    floats.forEach((f, i) => {
      const hop = path ? path.findIndex((n, j) => (n === f.a && path[j + 1] === f.b) || (n === f.b && path[j + 1] === f.a)) : -1, k = path?.[hop] === f.b ? 1 - f.k : f.k, live = hop >= 0, wave = live ? .5 + .5 * Math.sin((hop + k) * 9 - t * 6) : 0;
      place(line, i, mix(nodes[f.a][0], nodes[f.b][0], f.k), .15 + wave * .3, mix(nodes[f.a][1], nodes[f.b][1], f.k), 0, live ? 1.25 + wave * .5 : .8);
      line.setColorAt(i, col.set(live ? P.butter : down.has(f.a) || down.has(f.b) ? '#6f9aa0' : P.white));
    });
    line.instanceMatrix.needsUpdate = line.instanceColor.needsUpdate = true;
  };

  const boatKit = new Kit(); hull(boatKit, { length: 8, beam: 3.4, height: 1.1, sheer: .7, steps: 12, deck: '#8d4a3c', bands: [[-.4, null, P.ink]] }); boatKit.box(1.5, 1.9, 2.1, P.white, -2.5, 1.9, 0).box(1.55, .6, 2.15, '#35566b', -2.5, 2.3, 0);
  const COUNT = 9, hulls = instances(boatKit.geometry(), painted, COUNT), boxes = instances(new T.BoxGeometry(3.2, 1.9, 2.1), new T.MeshLambertMaterial(), COUNT);
  const boats = Array.from({ length: COUNT }, (_, i) => { boxes.setColorAt(i, col.set([P.oxide, P.cobalt, P.ochre, P.plum, P.sea][i % 5])); return { hop: [path[0], path[1]], k: 0, wait: i * .85, ry: 0, shown: 0 }; });
  group.add(hulls, boxes);

  const toggle = i => {
    if (i === 0 || i === 6) return;
    down.has(i) ? down.delete(i) : down.set(i, 9);
    if (down.has(i)) world.splash(X + nodes[i][0], nodes[i][1]);
    path = route(nodes, links, down, 0, 6);
  };
  const scene = {
    group,
    /** Take down the first intermediate buoy on the current path. */
    cut() { const mid = path?.slice(1, -1); if (mid?.length) toggle(mid[Math.floor(mid.length / 2)]); },
    get status() { return path ? `Route: ${path.map(n => names[n]).join(', ')}${down.size ? `. ${[...down.keys()].map(n => names[n]).join(' and ')} down, back soon` : ''}` : 'No route. Waiting for a buoy to return'; },
    pick(ray) { const hit = ray.intersectObjects(buoys, true)[0]; let o = hit?.object; while (o && o.index === undefined) o = o.parent; if (o && o.index % 6) return () => toggle(o.index); },
    update(dt, t) {
      for (const [i, left] of down) if (left - dt <= 0) toggle(i); else down.set(i, left - dt);
      buoys.forEach((b, i) => { const off = down.has(i), k = Math.min(1, dt * 4); b.position.y += ((off ? -3.2 : Math.sin(t * 1.3 + i * 2) * .25) - b.position.y) * k; b.rotation.z += ((off ? .5 : Math.sin(t * .9 + i) * .05) - b.rotation.z) * k; b.lamp.material.color.set(off ? '#d8402c' : P.butter); });
      drawFloats(t);
      boats.forEach((b, i) => {
        if (b.wait > 0) { b.wait -= dt; b.shown = 0; } else {
          b.shown = Math.min(1, b.shown + dt * 3);
          const [from, to] = b.hop, len = Math.hypot(nodes[to][0] - nodes[from][0], nodes[to][1] - nodes[from][1]);
          if (down.has(to)) { b.hop = [to, from]; b.k = 1 - b.k; } // next hop lost: turn around
          else if ((b.k += 19 * dt / len) >= 1) {
            const on = route(nodes, links, down, to, 6);
            if (to === 6) Object.assign(b, { hop: [0, path?.[1] ?? 1], k: 0, wait: .5, shown: 0 }); else if (on) { b.hop = [to, on[1]]; b.k = 0; } else b.k = 1;
          }
        }
        const [from, to] = b.hop, x = mix(nodes[from][0], nodes[to][0], b.k), z = mix(nodes[from][1], nodes[to][1], b.k), want = -Math.atan2(nodes[to][1] - nodes[from][1], nodes[to][0] - nodes[from][0]);
        b.ry += Math.atan2(Math.sin(want - b.ry), Math.cos(want - b.ry)) * Math.min(1, dt * 7);
        const y = Math.sin(t * 2 + i) * .12, off = Math.sin(b.ry) * 1.6, offZ = Math.cos(b.ry) * 1.6; // keep to one side of the floats
        place(hulls, i, x + off, y, z + offZ, b.ry, b.shown); place(boxes, i, x + off + Math.cos(b.ry) * .9, y + 1.9, z + offZ - Math.sin(b.ry) * .9, b.ry, b.shown);
      });
      hulls.instanceMatrix.needsUpdate = boxes.instanceMatrix.needsUpdate = true;
    },
  };
  return scene;
}

// ---------- 2. Automation: fifty canal lights, by hand or with code ----------
export function automation(world) {
  const group = new T.Group(), N = 50, k = new Kit(), spots = [], heads = instances(new T.BoxGeometry(1.5, .5, .9), new T.MeshBasicMaterial(), N, false);
  for (let i = 0; i < N; i++) {
    const side = i % 2 ? 1 : -1, x = 396 + Math.floor(i / 2) * 10, z = side * (halfWidth(x) + 3.4);
    k.cyl(.17, .26, 9.4, P.ink, x, 6.4, z, 6).box(.24, .24, 3, P.ink, x, 11, z - side * 1.3).box(1.3, .9, 1.3, P.white, x, 2.1, z);
    place(heads, i, x, 10.8, z - side * 2.6); spots.push([x, 10.4, z - side * 2.6]);
  }
  const halo = glows(spots, 13), pool = instances(new T.PlaneGeometry(22, 22).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: GLOW, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }), N, false);
  spots.forEach(([x, , z], i) => place(pool, i, x, 2.5, z + Math.sign(z) * 3));
  group.add(k.mesh(), heads, pool, halo);
  const on = new Float32Array(N), at = Array(N).fill(Infinity);
  let clock = 0, mode = '', played = false;
  const count = () => at.filter(a => a <= clock).length;
  return {
    group,
    hand() { at.fill(Infinity); mode = 'hand'; at.forEach((_, i) => { at[i] = clock + .3 + i * 1.7; }); },
    code() { mode = 'code'; at.forEach((a, i) => { at[i] = Math.min(a, clock + .25 + Math.floor(i / 2) * .07); }); },
    get status() { const n = count(); return `${n} of ${N} lights configured${mode === 'hand' && n < N ? `. ${Math.ceil((N - n) * 1.7)} s to go by hand` : mode === 'code' && n === N ? '. One command' : ''}`; },
    update(dt, t, active) {
      clock += dt;
      if (active && !played) { played = true; this.hand(); at.forEach((a, i) => { if (i) at[i] = clock + 2.6 + Math.floor(i / 2) * .07; }); mode = 'code'; }
      for (let i = 0; i < N; i++) {
        const goal = at[i] <= clock ? 1 : 0; on[i] += (goal - on[i]) * Math.min(1, dt * 9);
        const flash = goal ? 1 + .9 * Math.exp(-(clock - at[i]) * 5) : 1;
        heads.setColorAt(i, col.set('#4c5273').lerp(new T.Color('#fff0c4'), on[i])); halo.set(i, '#ffc46b', on[i] * flash * .85); pool.setColorAt(i, col.set('#ffb45c').multiplyScalar(on[i] * .55 * flash));
      }
      heads.instanceColor.needsUpdate = pool.instanceColor.needsUpdate = true;
    },
  };
}

// ---------- 3. Terminal: a commit rides the belt through four gates; five services pass one request around ----------
export function terminal(world) {
  const X = 745, group = new T.Group(), k = new Kit(), rand = rng(31); group.position.x = X;
  k.box(190, 6, 40, '#b9b2a3', 6, 0, -48.5).box(190, .5, 1.6, P.butter, 6, 3.2, -29.4).box(190, 6, 40, '#b9b2a3', 6, 0, 48.5).box(190, .5, 1.2, P.butter, 6, 3.2, 29.2);
  for (let i = 0; i < 12; i++) for (const z of [-28.2, 28.2]) k.cyl(.7, .8, 1.6, P.ink, -84 + i * 16, 3.6, z * 1.03, 8);
  for (const [x, paint] of [[-6, P.salmon], [32, P.salmon], [68, P.salmon]]) crane(k.at(x, 3, -34, 0, 1), paint, 38);
  k.at();
  // the yard behind the cranes
  const yard = []; for (let r = 0; r < 5; r++) for (let c = 0; c < 22; c++) { const h = 1 + Math.floor(rand() * 4); for (let y = 0; y < h; y++) yard.push([-80 + c * 8, 4.6 + y * 3, -62 - r * 4, rand()]); }
  const stack = instances(containerGeometry(2.9, 2.9, 7.4), new T.MeshLambertMaterial({ map: steel }), yard.length);
  yard.forEach(([x, y, z, r], i) => { place(stack, i, x, y, z, Math.PI / 2); stack.setColorAt(i, col.set([P.oxide, P.cobalt, P.sea, P.ochre, P.plum, P.white, P.slate][Math.floor(r * 7)])); });

  // belt and gates
  const GATES = [['Test', -30], ['Build', 0], ['S3', 30], ['EC2', 60]], BELT = 38, START = -72, END = 76;
  k.box(END - START, 1.2, 5, P.ink, (START + END) / 2, 3.9, BELT); for (let x = START; x <= END; x += 4) k.box(.5, .3, 5.3, P.steel, x, 4.6, BELT);
  const lamps = glows(GATES.map(([, x]) => [x, 15.6, BELT + 4]), 9);
  GATES.forEach(([name, x], i) => {
    const paint = [P.sea, P.oxide, P.ochre, P.cobalt][i];
    for (const s of [-1, 1]) k.box(1.6, 9, 1.4, paint, x, 7.4, BELT + s * 3.9);
    k.box(3, 2.2, 9.6, paint, x, 12.6, BELT);
    const s = label(name, { size: 4.4, paint }); s.position.set(x, 17.6, BELT); group.add(s);
  });
  const parcels = instances(containerGeometry(2.7, 2.7, 6.4), new T.MeshLambertMaterial({ map: steel }), 6), jobs = [];
  const PAINTS = [P.plum, P.butter, P.salmon, P.sky, P.cobalt, P.oxide]; let runs = 0, idle = 1.2, last = 'Waiting for a commit';

  // five services on the quay
  const NAMES = ['client', 'api', 'postgres', 'redis', 'worker'], spot = i => v3(-52 + i * 27, 6.4, 58);
  NAMES.forEach((n, i) => { const p = spot(i), paint = [P.sky, P.sea, P.cobalt, P.oxide, P.ochre][i]; k.box(15, 6, 7, paint, p.x, 6, p.z); for (let r = -6; r <= 6; r += 1.5) k.box(.3, 5.4, .2, P.ink, p.x + r, 6, p.z + 3.45); const s = label(n, { size: 4.2, paint: P.ink }); s.position.set(p.x, 12.6, p.z); group.add(s); });
  const HOPS = [[0, 0, 1], [1, 1, 2], [1, 1, 3], [2, 3, 4], [3, 4, 3]], hop = instances(new T.BoxGeometry(1.7, 1.7, 1.7), new T.MeshLambertMaterial({ color: P.butter }), 2);
  group.add(k.mesh(), stack, parcels, lamps, hop);

  return {
    group,
    commit() { if (jobs.length < 6) jobs.push({ x: START, gate: 0, hold: 0, id: ++runs, done: 0 }); last = `Run ${runs}: queued`; },
    get status() { return last; },
    update(dt, t, active) {
      if (active && (idle -= dt) < 0 && !jobs.length) { this.commit(); idle = 4; }
      GATES.forEach((_, i) => lamps.set(i, '#7dffb0', Math.max(0, ...jobs.map(j => j.gate > i && j.gate < i + 2 ? 1 - j.since : 0))));
      for (let i = 0; i < 6; i++) {
        const j = jobs[i];
        if (!j) { place(parcels, i, 0, -50, 0); continue; }
        j.since = Math.min(1, (j.since ?? 1) + dt * .9);
        if (j.hold > 0) j.hold -= dt; else j.x += 24 * dt;
        const g = GATES[j.gate];
        if (g && j.x >= g[1]) { j.x = g[1]; j.hold = .55; j.gate++; j.since = 0; last = `Run ${j.id}: ${['tests passed', 'image built', 'artifact in S3', 'live on EC2'][j.gate - 1]}`; }
        if (j.x > END - 3) j.done += dt * 1.6;
        place(parcels, i, Math.min(j.x, END - 3), 6 - Math.max(0, j.done - .2) * 5, BELT, Math.PI / 2, clamp(1 - j.done));
        parcels.setColorAt(i, col.set(j.gate > 1 ? PAINTS[j.id % 6] : '#c9cfd2'));
      }
      while (jobs[0]?.done > 1) jobs.shift();
      parcels.instanceMatrix.needsUpdate = true; if (parcels.instanceColor) parcels.instanceColor.needsUpdate = true;
      const beat = t * .8 % 4.6, now = HOPS.filter(([s]) => s === Math.floor(beat)), f = smooth(0, .85, beat % 1);
      for (let i = 0; i < 2; i++) { const h = now[i]; if (!h) { place(hop, i, 0, -50, 0); continue; } const p = spot(h[1]).lerp(spot(h[2]), f); place(hop, i, p.x, 10 + Math.sin(f * Math.PI) * 8, p.z, t * 3); }
      hop.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- 4. Pulse: a speedboat draws a heartbeat across the lake ----------
export function pulse(world) {
  const X = 970, group = new T.Group(), BEATS = 4, W = 43, FROM = -66; group.position.x = X;
  const bump = (x, at, w, h) => h * Math.exp(-(((x - at) / w) ** 2));
  const wave = (x, odd) => { const f = (x - FROM) / W, n = Math.floor(f), u = f - n; return n === 2 && odd ? bump(u, .30, .085, 21) - bump(u, .52, .11, 11) : bump(u, .2, .045, 2.6) - bump(u, .365, .016, 3) + bump(u, .405, .018, 23) - bump(u, .45, .02, 7) + bump(u, .68, .07, 5); };
  const build = odd => { // points spaced evenly along the curve, so the boat keeps a steady speed
    const raw = []; let len = 0; for (let i = 0; i <= 4000; i++) { const x = FROM + i / 4000 * BEATS * W, z = 46 - wave(x, odd); if (i) len += Math.hypot(x - raw[i - 1][0], z - raw[i - 1][1]); raw.push([x, z, len]); }
    const pts = []; for (let i = 0, j = 0; i <= 700; i++) { const goal = len * i / 700; while (raw[j][2] < goal && j < 4000) j++; pts.push(raw[j]); }
    const pos = [], s = [], bad = [], idx = [];
    pts.forEach(([x, z], i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(700, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, nz = (b[0] - a[0]) / d, w = .8;
      pos.push(x + nx * w, .3, z + nz * w, x - nx * w, .3, z - nz * w); s.push(i / 700, i / 700); const o = odd && x > FROM + 2 * W && x < FROM + 3 * W ? 1 : 0; bad.push(o, o); if (i < 700) { const n = i * 2; idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); } });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('s', new T.Float32BufferAttribute(s, 1)); g.setAttribute('bad', new T.Float32BufferAttribute(bad, 1)); g.setIndex(idx);
    return { pts, g };
  };
  const shapes = [build(false), build(true)], head = { value: 0 };
  const trail = new T.Mesh(shapes[0].g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { head }, vertexShader: 'attribute float s, bad; varying float vS, vB; void main() { vS = s; vB = bad; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float head; varying float vS, vB; void main() { float d = head - vS; float a = d >= 0. ? mix(1., .55, d) : smoothstep(.05, .16, -d) * .3; gl_FragColor = vec4(mix(vec3(1.), vec3(.78, .2, .14), vB), a); }' }));
  trail.frustumCulled = false;
  const k = new Kit(); hull(k, { length: 6.4, beam: 2.4, height: .8, sheer: .7, steps: 12, deck: P.white, bands: [[-.2, null, P.oxide]] }); k.box(1.7, 1, 1.7, P.white, -.4, 1.2, 0).box(.2, .9, 1.7, '#35566b', .6, 1.5, 0);
  const boat = k.mesh(), tags = Array.from({ length: BEATS }, (_, i) => { const a = label('normal', { size: 4, paint: P.sea }), b = label('irregular', { size: 4, paint: P.oxide }); const x = FROM + (i + .42) * W; for (const s of [a, b]) { s.position.set(x, 4, 46 - 31); s.visible = false; group.add(s); } return [a, b]; });
  group.add(trail, boat);
  const shore = new Kit(); felucca(shore, 40, -48, 2.9, 1.2); felucca(shore, -70, -62, .4, 1.1); group.add(shore.mesh());
  let next = false, odd = false, beats = 0, seen = -1;
  return {
    group,
    irregular() { next = true; },
    get status() { return `Beat ${beats}: ${odd && seen === 2 ? 'irregular, flagged' : 'normal'}${next || (odd && seen < 2) ? '. Irregular beat coming up' : ''}`; },
    update(dt) {
      head.value += dt * .145;
      const at = shapes[+odd], x = at.pts[Math.min(700, Math.floor(clamp(head.value) * 700))][0], beat = Math.floor((x - FROM) / W - .5);
      if (head.value >= 1.03) { head.value = 0; odd = next; next = false; seen = -1; trail.geometry = shapes[+odd].g; tags.flat().forEach(s => { s.visible = false; }); }
      else if (beat > seen && beat < BEATS) { seen = beat; beats++; tags[beat][odd && beat === 2 ? 1 : 0].visible = true; }
      const i = Math.min(699, Math.floor(clamp(head.value) * 700)), a = at.pts[i], b = at.pts[Math.min(700, i + 3)];
      boat.position.set(a[0], .1, a[1]); boat.rotation.y = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    },
  };
}

/** A smaller ship for company: other traffic, or the dev and stg environments. */
function freighter({ paint = P.sea, word, seed = 2 } = {}) {
  const g = new T.Group(), k = new Kit(), rand = rng(seed);
  hull(k, { length: 48, beam: 8, height: 5.2, sheer: 1.6, rail: .8, steps: 28, deck: '#8d4a3c', bands: [[-2, .75, '#a8402f'], [.75, 1, P.white], [1, null, paint]] });
  k.box(4.2, 11, 6.8, P.white, -17, 10.6, 0).box(4.8, 2, 8.6, P.white, -16.8, 17, 0).box(4.9, .9, 8.7, '#35566b', -16.8, 17.2, 0).box(2.2, 7, 3, paint, -21, 8.6, 0).bar(v3(-17, 18, 0), v3(-17, 23, 0), .12, P.white);
  if (word) { g.cargo = new Cargo({ lines: [[word, 0]], left: -12, tools: false }); g.add(g.cargo); }
  else for (let c = 0; c < 4; c++) for (let h = 0; h < 2 + Math.floor(rand() * 3); h++) k.box(5.8, 2.4, 6.4, [P.oxide, P.cobalt, P.ochre, P.plum, P.white][Math.floor(rand() * 5)], -10 + c * 6.2, 6.4 + h * 2.5, 0);
  g.add(k.mesh());
  return g;
}

// ---------- 5. Sentinel: the ship blocks the canal, and the loop frees it ----------
export function sentinel(world) {
  const X = 1215, group = new T.Group(), k = new Kit(); group.position.x = X;
  const digger = new T.Group(), arm = new T.Group(), body = new Kit(), boom = new Kit();
  for (const s of [-1, 1]) body.box(5.4, 1.5, 1.2, P.ink, 0, .8, s * 1.7);
  body.box(4, 1.9, 3.4, P.butter, -.4, 2.7, 0).box(1.8, 1.9, 1.5, '#35566b', .7, 4.4, .8).box(1.9, .25, 1.6, P.butter, .7, 5.4, .8);
  boom.bar(v3(0, 0, 0), v3(4.2, 3.6, 0), .38, P.butter).bar(v3(4.2, 3.6, 0), v3(7, .6, 0), .3, P.butter).box(1.5, 1.4, 1.7, P.ink, 7, -.2, 0);
  arm.add(boom.mesh()); arm.position.set(1.2, 3, -.5); digger.add(body.mesh(), arm); digger.position.set(47, 2.6, -26); digger.rotation.y = 2.75; digger.scale.setScalar(1.15);
  const tugs = [P.oxide, P.ochre].map(c => tugKit(c).mesh()); tugs.forEach(m => m.scale.setScalar(1.15));
  const waiting = [freighter({ paint: P.sea, seed: 5 }), freighter({ paint: P.plum, seed: 8 })];
  waiting.forEach((f, i) => { f.rotation.y = Math.PI; f.position.set(160 + i * 62, 0, -7.5); f.spot = 98 + i * 62; f.speed = 0; });
  for (let i = 0; i < 5; i++) { k.cyl(.2, .3, 13, P.ink, -46 + i * 40, 8.5, -29, 6).box(3, 1, .6, P.white, -46 + i * 40, 15, -28.6); }
  const lamps = glows([...Array.from({ length: 5 }, (_, i) => [-46 + i * 40, 15, -28]), [0, 38, 0], [40, 10, -20], [-37, 10, 20]], 26), beacon = lamps.geometry.attributes.position;
  group.add(digger, ...tugs, ...waiting, k.mesh(), lamps);
  let t0 = -1, wedge = 0, dawn = 0, played = false, auto = 0;
  const scene = {
    group, light: () => dawn, done: -1, clock: 0,
    block() { t0 = 0; scene.done = -1; dawn = Math.min(dawn, .999); world.splash(X + 30, -15); world.splash(X - 30, 15); },
    get running() { return t0 >= 0 && scene.done < 5; },
    get status() { return t0 < 0 ? 'Canal clear' : scene.done < 5 ? `Canal blocked. ${scene.clock} s` : `Canal clear again after ${scene.clock} s, on its own`; },
    update(dt, t, active) {
      if (active && !played && (auto += dt) > 1.4) { played = true; scene.block(); }
      if (t0 >= 0) { t0 += dt; const now = incident(t0); scene.done = now.done; scene.clock = now.clock; }
      const stuck = t0 >= 0 ? smooth(0, 1.5, t0) * (1 - smooth(8.6, 11.8, t0)) : 0, acting = t0 >= 0 ? smooth(8, 8.8, t0) * (1 - smooth(12.6, 14, t0)) : 0, night = t0 >= 0 && t0 < 11.8;
      dawn += ((t0 > 11.4 ? 1 : 0) - dawn) * Math.min(1, dt * (night ? 3 : .8));
      wedge += (stuck - wedge) * Math.min(1, dt * 6);
      const s = world.ship, near = clamp(1 - Math.abs(world.at - 5) * 2);
      s.rotation.y += wedge * .46 * near; s.position.z += 4.5 * smooth(1120, 1200, s.position.x) * (1 - smooth(1375, 1412, s.position.x)) * (1 - wedge * near); // keep right, so oncoming ships can pass
      s.rotation.z += Math.sin(clamp((t0 - 1) * 2) * Math.PI) * .02 * wedge;
      const red = scene.running && scene.done < 4 ? .5 + .5 * Math.sin(t * 9) : 0, dark = 1 - dawn;
      beacon.setXYZ(5, s.position.x - X - 31.2 * Math.cos(s.rotation.y), 38.6, s.position.z + 31.2 * Math.sin(s.rotation.y)); beacon.needsUpdate = true;
      for (let i = 0; i < 5; i++) lamps.set(i, '#ffd9a0', .55 * dark); lamps.set(5, '#ff3a24', red); lamps.set(6, '#ffe2ad', .8 * dark * wedge); lamps.set(7, '#ffe2ad', .8 * dark * wedge);
      arm.rotation.z = Math.sin(t * 2.4) * .28 * (acting ? 1 : .15); arm.rotation.y = Math.sin(t * 1.1) * .5 * acting;
      tugs.forEach((m, i) => { const side = i ? 1 : -1, home = v3(side * 64 - 8, 0, side * -4), work = v3(side * 41, 0, side * -4.5); m.position.copy(home).lerp(work, clamp(wedge * 1.4) * near); m.position.y = Math.sin(t * 2 + i) * .15; m.rotation.y = side > 0 ? -.3 + Math.PI : -.3; m.visible = t0 >= 0 && t0 < 15; });
      waiting.forEach((f, i) => { // oncoming traffic stops at its spot while the canal is blocked, and flows again afterwards
        const at = f.position.x, stop = t0 < 0 || (t0 < 12 && at > f.spot - 8);
        f.speed += ((stop ? (t0 < 0 ? 0 : clamp((at - f.spot) * .5, 0, 22)) : 22) - f.speed) * Math.min(1, dt * (stop ? 3 : .8));
        f.position.x = at < -300 ? f.spot + 230 : at - f.speed * dt; f.position.y = Math.sin(t * .7 + i) * .15;
      });
    },
  };
  return scene;
}

// ---------- 6. GitOps: the canal runs through one colossal old laptop ----------
export function gitops(world) {
  const X = 1452, group = new T.Group(), k = new Kit(), BODY = '#4a5b6c', DARK = '#34414f'; group.position.x = X;
  const GAP = 12.4, HALF = 122, FRONT = -86, BACK = 108, len = BACK - FRONT, mid = (FRONT + BACK) / 2;
  for (const s of [-1, 1]) { k.box(len, 9, HALF - GAP, BODY, mid, .6, s * (HALF + GAP) / 2).box(len, .5, .7, '#7f93a5', mid, 5.2, s * (GAP + .35)); k.box(30, .25, 22, DARK, -62, 5.2, s * (GAP + 11.7)).box(98, .3, HALF - GAP - 6, DARK, 22, 5.2, s * (HALF + GAP) / 2); }
  // sixty keys, readable from where the ship comes in
  const ROWS = [' ZXCVB|NM,./ ', ' ASDFG|HJKL; ', ' QWERT|YUIOP ', '`12345|67890-', '      |      '], keys = [];
  ROWS.forEach((row, r) => { const [a, b] = row.split('|'); [...a].forEach((c, i) => keys.push([c, r, -(GAP + 9.4 + (5 - i) * 17.6)])); [...b.slice(0, 6)].forEach((c, i) => keys.push([c, r, GAP + 9.4 + i * 17.6])); });
  const legends = [...new Set(keys.map(key => key[0]))], cap = new T.BoxGeometry(15.2, 5, 15.2, 1, 1, 1), cp = cap.attributes.position, uv = cap.attributes.uv;
  for (let i = 0; i < 24; i++) { if (cp.getY(i) > 0) { cp.setX(i, cp.getX(i) * .84); cp.setZ(i, cp.getZ(i) * .84); } const top = i >= 8 && i < 12; const u = cp.getZ(i) / 12.8 + .5, v = cp.getX(i) / 12.8 + .5; uv.setXY(i, top ? clamp(u) : .06, top ? clamp(v) : .06); }
  cap.computeVertexNormals();
  const atlas = canvasTexture(1024, 1024, x => { x.fillStyle = '#fff'; x.fillRect(0, 0, 1024, 1024); x.fillStyle = P.ink; x.font = '700 78px Anybody, sans-serif'; x.textBaseline = 'middle'; x.textAlign = 'center'; legends.forEach((c, i) => x.fillText(c, i % 8 * 128 + 56, Math.floor(i / 8) * 128 + 60)); });
  document.fonts.load('700 78px Anybody').then(atlas.redraw);
  const tile = new Float32Array(keys.length * 2); keys.forEach(([c], i) => { const n = legends.indexOf(c); tile.set([n % 8 / 8, 1 - (Math.floor(n / 8) + 1) / 8], i * 2); }); cap.setAttribute('tile', new T.InstancedBufferAttribute(tile, 2));
  const capMat = new T.MeshLambertMaterial({ map: atlas }); capMat.onBeforeCompile = s => { s.vertexShader = 'attribute vec2 tile;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = tile + vMapUv * .125;'); };
  const caps = instances(cap, capMat, keys.length), rand = rng(17), spots = keys.map(([, r, z]) => [-18 + r * 18.4, 7.6, z]);
  spots.forEach(([x, y, z], i) => { place(caps, i, x, y, z); caps.setColorAt(i, col.set(i === 11 || i === 23 ? P.salmon : i % 12 === 0 && i > 40 ? P.butter : '#eef0e6').multiplyScalar(.96 + rand() * .06)); });

  // the screen: the pipeline as it runs
  const STEPS = ['Commit', 'Webhook', 'Jenkins', 'Trivy', 'Docker Hub', 'Argo CD'], WIDE = 2 * HALF, TALL = 128;
  let step = 6, version = 1, clock = 0, phase = 2;
  const PHASES = [['rolling out', 'Out of sync', P.butter], ['rolling out', 'Synced, progressing', P.butter], ['live', 'Synced, healthy', '#8fe3bd']];
  const screen = canvasTexture(1536, 806, x => {
    x.fillStyle = '#16283d'; x.fillRect(0, 0, 1536, 806); x.fillStyle = '#20364f'; x.fillRect(0, 0, 1536, 92);
    x.textBaseline = 'middle'; x.fillStyle = P.white; x.font = '600 58px Handjet, monospace'; x.fillText('gitops-platform', 48, 48); x.textAlign = 'right'; x.fillText(`v${phase ? version : version + 1} ${PHASES[phase][0]}`, 1488, 48);
    STEPS.forEach((n, i) => {
      const u = 70 + i % 3 * 486, v = 160 + Math.floor(i / 3) * 200, state = i < step ? P.sea : i === step ? P.butter : '#2d455f';
      x.fillStyle = state; x.fillRect(u, v, 424, 138); x.fillStyle = i === step ? P.ink : P.white; x.textAlign = 'center'; x.font = '700 76px Handjet, monospace'; x.fillText(n, u + 212, v + 74);
      if (i % 3 < 2) { x.fillStyle = i < step ? P.sea : '#2d455f'; x.fillRect(u + 424, v + 62, 62, 14); }
    });
    x.textAlign = 'center'; x.fillStyle = PHASES[phase][2]; x.font = '700 96px Handjet, monospace'; x.fillText(PHASES[phase][1], 768, 660);
    x.textAlign = 'left';
  });
  let drawn = 26; document.fonts.load('600 58px Handjet').then(screen.redraw);
  const lid = new T.Group(), frame = new Kit(); frame.box(5, TALL + 12, WIDE + 6, BODY, 3.2, TALL / 2 + 4, 0).box(7, 5, 40, DARK, 0, 1, -74).box(7, 5, 40, DARK, 0, 1, 74);
  const glass = new T.Mesh(new T.PlaneGeometry(WIDE - 8, TALL - 6), new T.MeshBasicMaterial({ map: screen, fog: true })); glass.position.set(.6, TALL / 2 + 5, 0); glass.rotation.y = -Math.PI / 2;
  lid.add(frame.mesh(), glass); lid.position.set(BACK - 1, 4, 0); lid.rotation.z = -.16;
  // stickers on the palm rest
  const stickers = [['linux', -100, 13], ['kubernetes', -76, 15], ['argo', -52, 12], ['jenkins', 58, 13], ['helm', 80, 14], ['ansible', 103, 12]].map(([id, z, size], i) => {
    const map = canvasTexture(256, 256, () => {}); logo(id).then(img => { const x = map.image.getContext('2d'); x.fillStyle = P.white; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.drawImage(img, 52, 52, 152, 152); map.needsUpdate = true; });
    const m = new T.Mesh(new T.PlaneGeometry(size, size), new T.MeshLambertMaterial({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.set(-Math.PI / 2, 0, -Math.PI / 2 + (i % 2 ? .2 : -.25)); m.position.set(-62 + (i % 3) * 5, 5.2, z); m.receiveShadow = true; return m;
  });
  group.add(k.mesh(), caps, lid, ...stickers);
  return {
    group,
    commit() { if (step < 6 || world.ship.cargo.rolling) return; step = 0; clock = 0; },
    get status() { return step < 6 ? `v${version + 1}: ${['commit pushed', 'webhook received', 'Jenkins building', 'Trivy scanning', 'image pushed, tag committed', 'Argo CD syncing'][step]}` : world.ship.cargo.rolling ? `v${version} rolling out, a few containers at a time` : `v${version} synced and healthy. 0 manual kubectl apply`; },
    update(dt, t) {
      if (step < 6 && (clock += dt) > .75) { clock = 0; if (++step === 6) { version++; world.ship.cargo.roll(world.ship.cargo.release + 1); } }
      phase = step < 6 ? 0 : world.ship.cargo.rolling ? 1 : 2; if (drawn !== step + phase * 10) { drawn = step + phase * 10; screen.redraw(); }
      spots.forEach(([x, y, z], i) => place(caps, i, x, y - Math.max(0, Math.sin(t * 2.1 + i * 94.8) - .93) * 28, z)); // keys press themselves, a few at a time
      caps.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- 7. EKS: three environments above the clouds, and prod waits for a person ----------
export function eks(world) {
  const X = 1760, group = new T.Group(), rand = rng(77), spots = []; group.position.x = X;
  for (let i = 0; i < 96; i++) { // a floor of cloud: low in front, just under the decks around the ships, piling up behind them
    const z = 110 - i / 96 * 620, x = (rand() - .5) * (330 + Math.max(0, -z) * 1.4), s = 17 + rand() * 16 + Math.max(0, -z) * .05, top = z > 10 ? 1 - z * .05 : z > -115 ? 2 + rand() * 2.8 : 3 + (-z - 115) * .08;
    spots.push([x, top - s * .82, z, s]);
  }
  const sea = clouds(spots, 6), dev = freighter({ paint: P.sea, word: 'DEV' }), stg = freighter({ paint: P.cobalt, word: 'STG' });
  const HOME = [26, 14]; dev.position.set(26, 0, -98); stg.position.set(14, 0, -50);
  const lamps = glows([[0, 0, 0], [0, 0, 0], [0, 0, 0]], 16); lamps.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
  group.add(sea, dev, stg, lamps);
  let stage = 0, clock = 0, tag = 2, lead = [0, 0, 0];
  const synced = i => stage > i, scene = {
    group,
    /** A new tag lands on the dev branch, then stg. Prod waits. */
    release() { if (stage < 3 && stage > 0) return; tag++; stage = 0; clock = 0; },
    approve() { if (stage !== 2) return; stage = 3; const c = world.ship.cargo; if (!c.rolling) c.roll(dev.cargo.release); },
    get waiting() { return stage === 2; },
    get status() { return stage < 1 ? `v${tag}: dev is syncing` : stage < 2 ? `v${tag}: dev synced, stg is syncing` : stage < 3 ? `v${tag}: dev and stg synced. Prod waits for you` : `v${tag}: live in dev, stg and prod`; },
    update(dt, t, active) {
      if (active && stage < 2 && (clock += dt) > 1.6) { clock = 0; const c = [dev, stg][stage].cargo; c.roll(stage ? dev.cargo.release : world.ship.cargo.release + 1); stage++; }
      [dev, stg].forEach((s, i) => { s.cargo.update(dt); s.position.y = Math.sin(t * .8 + i * 2) * .9; s.rotation.z = Math.sin(t * .6 + i) * .012; lead[i] += ((synced(i) ? 9 : 0) - lead[i]) * Math.min(1, dt); s.position.x = HOME[i] + lead[i]; });
      lead[2] += ((synced(2) ? 9 : 0) - lead[2]) * Math.min(1, dt);
      const near = clamp(1 - Math.abs(world.at - 7)); world.ship.position.y += Math.sin(t * .75 + 4) * .8 * near; world.ship.position.x += lead[2] * near;
      const at = lamps.geometry.attributes.position; [dev, stg].forEach((s, i) => at.setXYZ(i, s.position.x - 17, s.position.y + 24, s.position.z)); at.setXYZ(2, world.ship.position.x - X - 31.2, world.ship.position.y + 39, 0); at.needsUpdate = true;
      for (let i = 0; i < 3; i++) lamps.set(i, synced(i) ? '#3fe08f' : '#ffab2e', synced(i) ? .9 : .5 + .5 * Math.sin(t * 6));
    },
  };
  return scene;
}

// ---------- 9. Giza: home port ----------
export function giza(world) {
  const X = 2150, group = new T.Group(), k = new Kit(), rand = rng(41); group.position.x = X;
  const pyramid = (x, z, base, tall, cap) => { const n = 30; for (let i = 0; i < n; i++) { const w = base * (1 - i / n), smoothTop = cap && i > n * .74; k.box(w + (smoothTop ? .6 : 0), tall / n + .02, w + (smoothTop ? .6 : 0), smoothTop ? '#f3ddb4' : i % 2 ? '#dcae6c' : '#d2a261', x, tall * (i + .5) / n + 3, z); } };
  pyramid(150, -420, 190, 121); pyramid(-28, -470, 178, 119, true); pyramid(-172, -430, 92, 57); pyramid(-226, -372, 30, 17); pyramid(-262, -376, 30, 17);
  const land = new T.PlaneGeometry(1500, 620, 110, 40); land.rotateX(-Math.PI / 2);
  const p = land.attributes.position; for (let i = 0; i < p.count; i++) { const z = 310 - p.getZ(i); p.setY(i, -1.5 + smooth(0, 10, z) * 3 + smooth(60, 200, z) * 9 * noise2(p.getX(i) * .012 + 9, z * .02) ** 1.5); }
  const shore = ground(land, (x, z, square) => { const far = 310 - z, n = noise2(x * .03, far * .05); return far < 12 ? '#c3a26c' : far < 75 ? FIELDS[Math.floor(noise2(square % 110, Math.floor(square / 110)) * 6)] : n > .5 ? P.sand : P.dune; }); shore.position.z = -48 - 310;
  const trees = []; for (let i = 0; i < 90; i++) trees.push([-300 + rand() * 640, 1.6, -56 - rand() ** 1.6 * 80, .9 + rand() * .7]);
  felucca(k, -92, -28, .3, 1.35); felucca(k, 96, -34, 2.9, 1.2); felucca(k, -60, 62, .1, 1.4);
  k.box(120, 5, 9, '#b9a88a', 8, 0, -15).box(120, .4, 1, P.butter, 8, 2.7, -11); for (let i = 0; i < 8; i++) k.cyl(.6, .7, 1.4, P.ink, -46 + i * 15, 3.2, -11.4, 8);
  group.add(k.mesh(), shore, palms(trees), clouds([[-260, 150, -800, 34], [120, 178, -820, 40], [360, 140, -800, 30]], 8));
  return { group };
}

// ---------- the voyage: one stop per section of the page ----------
/** Distance at which `wide` by `tall` units fit the part of the screen that text leaves free. A phone shows `crop` of the width. */
const fit = (w, wide, tall, share = .56, crop = .8) => { const k = 2 * Math.tan(12 * Math.PI / 180); if (share < .9) share *= Math.min(1, (1 - 540 / w.w) / .52); /* below 1130px the text column stops shrinking */ return w.portrait ? Math.max(wide * crop / (k * w.aspect), tall * crop / (k * .44)) : Math.max(wide / (k * w.aspect * share), tall / (k * (w.h < 800 ? .62 : .8))); };
/** Text covers the left, the control panel the lower right: move the subject right and up. */
const side = (w, up = .08) => w.portrait ? {} : { shiftX: .19, shiftY: w.h < 800 ? up + .05 : up };
export const STOPS = [
  { id: 'top', x: 0, light: 'morning', make: roads, view: w => ({ near: 120, far: 960, ...(w.portrait ? { x: .5, y: 14, yaw: 13, pitch: 7, dist: fit(w, 60, 30, 1, 1) } : { y: 14.5, yaw: 17, pitch: 7, dist: fit(w, 92, w.h < 800 ? 37 : 47, .97), shiftY: .095 }) }) },
  { id: 'packets', x: 190, light: 'noon', make: packets, view: w => ({ x: 6, y: 3, z: 40, yaw: 14, pitch: w.portrait ? 46 : 33, dist: fit(w, 166, 112, .56, .9), ...side(w, .13) }) },
  { id: 'automation', x: 462, light: 'dusk', make: automation, view: w => ({ x: 27, y: 7, z: 0, yaw: w.portrait ? -68 : -58, pitch: 15, dist: fit(w, 112, 74), ...side(w) }) },
  { id: 'training', x: 745, light: 'port', make: terminal, view: w => ({ x: 5, y: 9, z: 24, yaw: 12, pitch: 23, dist: fit(w, 154, 96), ...side(w, .1) }) },
  { id: 'pulse', x: 984, light: 'calm', make: pulse, view: w => ({ x: 4, y: 4, z: 24, yaw: 8, pitch: 26, dist: fit(w, 158, 92), ...side(w) }) },
  { id: 'sentinel', x: 1215, light: 'dark', then: 'dawn', make: sentinel, view: w => ({ x: 12, y: 8, z: 0, yaw: -32, pitch: 27, dist: fit(w, 134, 100), ...side(w, .15) }) },
  { id: 'gitops', x: 1412, light: 'gold', make: gitops, view: w => ({ x: 74, y: 46, z: 0, yaw: w.portrait ? -84 : -64, pitch: 19, dist: fit(w, 262, 200, .53, .96), near: 30, far: 1170, ...side(w, .07), ...(!w.portrait && { shiftX: .165 }) }) },
  { id: 'eks', x: 1760, light: 'heaven', veil: true, sky: true, make: eks, view: w => ({ x: 3, y: 10, z: -36, yaw: 17, pitch: 27, dist: fit(w, 132, 100, .56, .92), near: -66, far: 454, ...side(w, .1) }) },
  { id: 'manifest', x: 2150, light: 'gold', veil: true, make: giza, view: w => ({ x: 10, y: 30, z: -70, yaw: -26, pitch: 16, dist: fit(w, 240, 160, 1), near: 147, far: 1150 }) },
  { id: 'contact', x: 2150, light: 'sunset', view: w => ({ x: 4, y: 25, z: -20, yaw: 13, pitch: 4.5, dist: fit(w, 128, 88), near: 144, far: 1160, ...side(w) }) },
];

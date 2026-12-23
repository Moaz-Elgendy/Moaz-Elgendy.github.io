// The ship. Its cargo spells the name, and a small control loop keeps every container where it belongs.
import * as T from './vendor/three.js';
import { PAINT, Kit, steel, containerGeometry, canvasTexture, logo, rng, clamp, mix, smooth } from './kit.js';

const GLYPH = {
  M: '##....## ###..### ######## ######## ##.##.## ##....## ##....## ##....## ##....##',
  O: '.####. ###### ##..## ##..## ##..## ##..## ##..## ###### .####.',
  A: '.####. ###### ##..## ##..## ###### ###### ##..## ##..## ##..##',
  Z: '###### ###### ....## ...### ..###. .###.. ###... ###### ######',
  E: '##### ##### ##... ####. ####. ##... ##... ##### #####',
  L: '##... ##... ##... ##... ##... ##... ##... ##### #####',
  G: '.####. ###### ##..## ##.... ##.### ##.### ##..## ###### .####.',
  N: '##...## ###..## ####.## ####.## ##.#### ##.#### ##..### ##...## ##...##',
  S: '.##### ###### ##.... ##.... #####. .##### ....## ###### #####.',
  T: '###### ###### ..##.. ..##.. ..##.. ..##.. ..##.. ..##.. ..##..',
  V: '##..## ##..## ##..## ##..## ##..## ##..## ##..## .####. ..##..',
  D: '#####. ###### ##..## ##..## ##..## ##..## ##..## ###### #####.',
  Y: '##..## ##..## ##..## ###### .####. ..##.. ..##.. ..##.. ..##..',
};
const DECK = 5.2, BAY = 11; // deck height, rows per line of text
const P = PAINT, p = (...names) => names.map(n => P[n]);
/** Paint schemes a visitor can roll out: letters, then one colour per letter bay. */
const RELEASES = [
  { letters: () => P.white, bays: p('oxide', 'cobalt', 'sea', 'ochre', 'slate', 'plum', 'sea', 'oxide', 'cobalt', 'ochre', 'plum') },
  { letters: () => P.ink, bays: p('butter', 'salmon', 'sky', 'blush', 'cream', 'sky', 'blush', 'butter', 'salmon', 'cream', 'sky') },
  { letters: b => RELEASES[0].bays[b], bays: Array(11).fill(P.white) },
];
export const CARGO_LOGOS = ['kubernetes', 'docker', 'terraform', 'aws', 'ansible', 'jenkins', 'argo', 'githubactions', 'helm', 'prometheus', 'grafana', 'linux', 'python'];

const m4 = new T.Matrix4(), col = new T.Color(), one = new T.Vector3(1, 1, 1), size = new T.Vector3(), euler = new T.Euler();
const GRAVITY = 42;

export class Cargo extends T.Group {
  slots = []; moving = []; grid = new Map(); release = 0; down = 0;
  onSplash = () => {};

  /** lines: [word, height above the deck]. left: x of the first column. */
  constructor({ lines = [['MOAZ', BAY], ['ELGENDY', 0]], left: LEFT = -26, tools: withTools = true } = {}) {
    super();
    this.left = LEFT;
    const rand = rng(11);
    let bay = 0;
    for (const [word, up] of lines) {
      const width = [...word].reduce((n, c) => n + GLYPH[c].indexOf(' ') + 2, 0);
      let left = 0;
      for (const char of word) {
        const rows = GLYPH[char].split(' '), w = rows[0].length + 2;
        for (const side of [1, -1]) for (let r = 0; r < BAY; r++) for (let c = 0; c < w; c++) {
          const on = rows[r - 1]?.[c - 1] === '#', across = left + c + .5;
          // the far side is mirrored, so the name reads correctly from both banks
          this.slot({ x: LEFT + (side > 0 ? across : width - across), y: DECK + .5 + up + BAY - 1 - r, z: side * (on ? 1.72 : 1.29), side, on, bay, shade: rand() });
        }
        left += w; bay++;
      }
    }
    this.boxes = this.instanced(containerGeometry(.95, .95, 2.5), new T.MeshLambertMaterial({ map: steel }), this.slots);
    this.slots.forEach(s => this.paint(s));

    // tool logos ride on double-size containers, stepped down towards the bow
    const tools = [];
    if (withTools) [4, 4, 3, 2].forEach((n, row) => { for (let c = 0; c < n; c++) tools.push({ x: LEFT + 34 + 2.45 + c * 4.75, y: DECK + BAY + 1 + row * 2, z: 0, tool: tools.length, bay: 0, shade: .5 }); });
    if (withTools) this.instanced(this.toolGeometry(), this.toolMaterial(), tools);
    this.slots.push(...tools);
    this.total = this.slots.length;
  }

  slot(s) { this.slots.push(s); this.grid.set(`${s.side},${Math.floor(s.x)},${Math.floor(s.y - DECK)}`, s); }

  instanced(geo, mat, slots) {
    const mesh = new T.InstancedMesh(geo, mat, slots.length);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
    slots.forEach((s, id) => { s.mesh = mesh; s.id = id; mesh.setMatrixAt(id, m4.makeTranslation(s.x, s.y, s.z)); });
    this.add(mesh);
    return mesh;
  }

  paint(s) {
    if (s.tool !== undefined) return;
    const { letters, bays } = RELEASES[this.release % RELEASES.length];
    col.set(s.on ? letters(s.bay) : bays[s.bay]).multiplyScalar(s.on ? .97 + s.shade * .06 : .84 + s.shade * .3);
    this.boxes.setColorAt(s.id, col);
    this.boxes.instanceColor.needsUpdate = true;
  }

  toolGeometry() {
    const g = containerGeometry(4.6, 1.92, 5.1), uv = g.attributes.uv;
    for (let i = 0; i < 24; i++) uv.setX(i, i < 16 ? .02 + (uv.getX(i) - .5) * .1 : uv.getX(i) * 2); // logo on the two long faces only
    const tile = new Float32Array(CARGO_LOGOS.length * 2);
    CARGO_LOGOS.forEach((_, i) => tile.set([(i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 4], i * 2));
    g.setAttribute('tile', new T.InstancedBufferAttribute(tile, 2));
    return g;
  }
  toolMaterial() {
    const imgs = [], tints = [P.white, '#e7f1f3', '#fbf1d8', '#f7e6e4'];
    const map = canvasTexture(1024, 440, x => CARGO_LOGOS.forEach((_, i) => {
      const u = i % 4 * 256, v = Math.floor(i / 4) * 110;
      x.fillStyle = tints[i * 7 % 4]; x.fillRect(u, v, 256, 110);
      for (let r = 0; r < 256; r += 16) { x.fillStyle = 'rgba(19,38,59,.10)'; x.fillRect(u + r + 9, v, 4, 110); }
      x.fillStyle = 'rgba(19,38,59,.28)'; x.fillRect(u, v, 256, 5); x.fillRect(u, v + 105, 256, 5);
      if (imgs[i]) x.drawImage(imgs[i], u + 88, v + 15, 80, 80);
    }));
    CARGO_LOGOS.forEach((id, i) => logo(id).then(img => { imgs[i] = img; map.redraw(); }));
    const mat = new T.MeshLambertMaterial({ map });
    mat.onBeforeCompile = s => { s.vertexShader = 'attribute vec2 tile;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = tile + vMapUv * .25;'); };
    return mat;
  }

  get running() { return this.total - this.down; }

  /** First load: every container is scheduled and dropped into place, bottom row first. */
  arrive() {
    const rand = rng(5);
    this.down = this.total;
    for (const s of this.slots) {
      s.busy = true;
      this.moving.push({ s, mode: 'drop', wait: (s.y - DECK) * .05 + (s.x - this.left) * .007 + rand() * .22, t: 0, from: 34 + rand() * 12, time: .5, p: new T.Vector3(s.x, 999, s.z), q: new T.Quaternion() });
    }
  }

  /** Remove one container. The loop in update() notices and lowers a replacement. */
  knock(s, blast, power = 1, delay = 0) {
    if (s.busy) return;
    s.busy = true; this.down++;
    const v = new T.Vector3(s.x, s.y, s.z).sub(blast).normalize();
    v.set(v.x * 13 + (Math.random() - .5) * 8, v.y * 9 + 9 + Math.random() * 9, (s.side || Math.sign(blast.z) || 1) * (9 + Math.random() * 11)).multiplyScalar(power);
    this.moving.push({ s, mode: 'fly', t: 0, wait: 0, delay, p: new T.Vector3(s.x, s.y, s.z), q: new T.Quaternion(), v, spin: new T.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(11) });
  }

  /** Remove the containers closest to a random point. They come back bottom row first. */
  blast(count, side = 1) {
    const centre = new T.Vector3(this.left + 8 + Math.random() * 36, DECK + 5 + Math.random() * 9, -side * 1.5);
    const near = this.slots.filter(s => !s.busy).map(s => [Math.hypot(s.x - centre.x, (s.y - centre.y) * 1.15, s.side === side || !s.side ? 0 : 3), s]).sort((a, b) => a[0] - b[0]).slice(0, count).map(e => e[1]);
    near.sort((a, b) => a.y - b.y || a.x - b.x).forEach((s, i) => this.knock(s, centre, .8 + Math.random() * .7, .5 + i * Math.min(.016, 4 / count)));
  }

  /** One container falls off by itself. */
  slip() {
    const s = this.slots[Math.floor(Math.random() * this.slots.length)];
    this.knock(s, new T.Vector3(s.x, s.y - 1, -(s.side || 1) * 2), .8, .3);
  }

  /** Rolling update: turn containers around column by column. The name stays readable the whole time. */
  roll(to) {
    this.release = to;
    for (const s of this.slots) if (!s.busy && s.tool === undefined) {
      s.busy = true;
      this.moving.push({ s, mode: 'roll', t: 0, wait: (s.x - this.left) * .045 + (s.y - DECK) * .012, p: new T.Vector3(s.x, s.y, s.z), q: new T.Quaternion() });
    }
  }
  get rolling() { return this.moving.some(m => m.mode === 'roll'); }

  update(dt) {
    if (!this.moving.length) return;
    const touched = new Set();
    this.moving = this.moving.filter(m => {
      const { s, p, q } = m;
      let keep = true;
      size.copy(one);
      if (m.wait > 0) { m.wait -= dt; if (m.mode === 'roll') return true; size.setScalar(0); }
      else if (m.mode === 'fly') {
        m.v.y -= GRAVITY * dt; p.addScaledVector(m.v, dt);
        q.multiply(new T.Quaternion().setFromEuler(euler.set(m.spin.x * dt, m.spin.y * dt, m.spin.z * dt)));
        if (p.y < .2) { m.mode = 'float'; m.t = 0; this.onSplash(p.x, p.z); }
      } else if (m.mode === 'float') { // bob, then sink; the replacement is scheduled straight after
        m.t += dt; p.y = .1 + Math.sin(m.t * 7) * .22 * Math.exp(-m.t * 2) - Math.max(0, m.t - .7) * 2.6;
        if (m.t > 1.5) Object.assign(m, { mode: 'drop', wait: m.delay, t: 0, from: 26, time: .8, soft: true }) && this.paint(s);
      } else if (m.mode === 'drop') {
        m.t += dt / m.time;
        const k = Math.min(1, m.t), land = Math.max(0, m.t - 1);
        q.identity(); p.set(s.x, s.y + (m.soft ? m.from * (1 - k) ** 3 : m.from * (1 - k * k)) + (k === 1 && !m.soft ? Math.abs(Math.sin(land * 9)) * .3 * Math.max(0, 1 - land * 2.4) : 0), s.z);
        if (k === 1 && !m.landed) { m.landed = true; this.down--; }
        if (m.t > (m.soft ? 1 : 1.42)) { p.set(s.x, s.y, s.z); s.busy = keep = false; }
      } else if (m.mode === 'roll') {
        m.t += dt / .62;
        const k = clamp(m.t), e = smooth(0, 1, k);
        if (k > .5 && !m.painted) { m.painted = true; this.paint(s); }
        q.setFromEuler(euler.set(0, Math.PI * e, 0)); p.set(s.x, s.y, s.z + s.side * Math.sin(Math.PI * e) * 1.9);
        if (k === 1) { q.identity(); p.set(s.x, s.y, s.z); s.busy = keep = false; }
      }
      s.mesh.setMatrixAt(s.id, m4.compose(p, q, size)); touched.add(s.mesh);
      return keep;
    });
    touched.forEach(mesh => { mesh.instanceMatrix.needsUpdate = true; });
  }

  /** Which container does a ray (in ship space) hit? Checks the raised letters first, then the wall behind them. */
  pick(ray) {
    const side = Math.sign(ray.origin.z) || 1;
    for (const depth of [2.97, 2.54]) {
      const k = (side * depth - ray.origin.z) / ray.direction.z;
      if (k < 0) continue;
      const x = ray.origin.x + ray.direction.x * k, y = ray.origin.y + ray.direction.y * k - DECK;
      const s = this.grid.get(`${side},${Math.floor(x)},${Math.floor(y)}`);
      if (s && (depth < 2.9 || s.on)) return s;
      const tool = this.slots.find(t => t.tool !== undefined && Math.abs(t.x - x) < 2.3 && Math.abs(t.y - DECK - y) < .96);
      if (tool) return tool;
    }
  }
}

/** Lofts a hull along x: stern at -length/2, bow at +length/2, waterline at y = 0. Bands are [bottom, top, paint]; a null top means "up to the rail". */
export function hull(kit, { length: L, beam: B, height: H, sheer = 0, bands, deck, rail = 0, steps = 44 }) {
  const rim = u => H + sheer * smooth(.7, 1, u) + rail * smooth(.74, .82, u);
  const at = (u, y) => { // half-beam and x for a point u along the hull at height y: fuller and longer towards the deck
    const k = clamp(y / H), start = mix(.66, .8, k), nose = clamp((u - start) / (1 - start));
    const half = B / 2 * Math.sqrt(Math.max(0, 1 - nose ** mix(1.7, 2.3, k))) * mix(mix(.62, .9, k), 1, smooth(0, .14, u));
    return [-L / 2 + L * u * mix(.95, 1, k), half];
  };
  for (const [y0, y1, paint] of bands) for (const side of [1, -1]) {
    const pos = [], idx = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      for (const y of [y0, y1 ?? rim(u)]) { const [x, z] = at(u, Math.max(0, y)); pos.push(x, y, z * side); }
      if (i < steps) { const a = i * 2; idx.push(...(side > 0 ? [a, a + 2, a + 3, a, a + 3, a + 1] : [a, a + 3, a + 2, a, a + 1, a + 3])); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    kit.geo(g, paint);
  }
  const flat = (pts, paint) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); g.computeVertexNormals(); kit.geo(g, paint); };
  for (const [y0, y1, paint] of bands) { // transom
    const top = y1 ?? rim(0), [x0, a] = at(0, Math.max(0, y0)), [x1, b] = at(0, top);
    flat([x0, y0, -a, x0, y0, a, x1, top, b, x0, y0, -a, x1, top, b, x1, top, -b], paint);
  }
  for (let i = 0; i < steps; i++) { // deck
    const u = i / steps, w = (i + 1) / steps, y = H + sheer * smooth(.7, 1, u) - .05, v = H + sheer * smooth(.7, 1, w) - .05, [x0, a] = at(u, H), [x1, b] = at(w, H);
    flat([x0, y, a, x1, v, b, x1, v, -b, x0, y, a, x1, v, -b, x0, y, -a], deck);
  }
}

/** International signal flags, drawn on a 128 px square. The eight on the ship spell a message. */
export const FLAGS = {
  H: x => { x.fillStyle = '#f8f8f1'; x.fillRect(0, 0, 64, 128); x.fillStyle = '#c4412f'; x.fillRect(64, 0, 64, 128); },
  I: x => { x.fillStyle = '#f2b93b'; x.fillRect(0, 0, 128, 128); x.fillStyle = P.ink; x.beginPath(); x.arc(64, 64, 32, 0, 7); x.fill(); },
  R: x => { x.fillStyle = '#c4412f'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#f2b93b'; x.fillRect(51, 0, 26, 128); x.fillRect(0, 51, 128, 26); },
  E: x => { x.fillStyle = '#2c57a0'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#c4412f'; x.fillRect(0, 64, 128, 64); },
  M: x => { x.fillStyle = '#2c57a0'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#f8f8f1'; x.lineWidth = 24; x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 128); x.moveTo(0, 128); x.lineTo(128, 0); x.stroke(); },
  O: x => { x.fillStyle = '#c4412f'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#f2b93b'; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, 128); x.lineTo(128, 128); x.fill(); },
  A: x => { x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 0); x.lineTo(96, 64); x.lineTo(128, 128); x.lineTo(0, 128); x.clip(); x.fillStyle = '#f8f8f1'; x.fillRect(0, 0, 64, 128); x.fillStyle = '#2c57a0'; x.fillRect(64, 0, 64, 128); },
  Z: x => { for (const [c, a, b] of [['#f2b93b', [0, 0], [128, 0]], ['#2c57a0', [128, 0], [128, 128]], ['#c4412f', [128, 128], [0, 128]], [P.ink, [0, 128], [0, 0]]]) { x.fillStyle = c; x.beginPath(); x.moveTo(64, 64); x.lineTo(...a); x.lineTo(...b); x.fill(); } },
};

function flagLine(time, from, to) {
  const word = 'HIRE MOAZ', pos = [], uv = [], phase = [], idx = [], W = 3.1, HGT = 2.6;
  const map = canvasTexture(1024, 128, x => [...word.replace(' ', '')].forEach((c, i) => { x.save(); x.translate(i * 128, 0); FLAGS[c](x); x.restore(); }));
  let n = 0;
  [...word].forEach((c, i) => {
    if (c === ' ') return;
    const k = .05 + i * .105, x0 = mix(from.x, to.x, k), y0 = mix(from.y, to.y, k) - Math.sin(k * Math.PI) * 1.1;
    for (let a = 0; a <= 8; a++) for (let b = 0; b <= 2; b++) {
      if (a < 8 && b < 2) { const q = pos.length / 3; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3); }
      pos.push(x0 + a / 8 * W, y0 - b / 2 * HGT, 0); uv.push((n + mix(.01, .99, a / 8)) / 8, 1 - b / 2); phase.push(a / 8, i);
    }
    n++;
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('wave', new T.Float32BufferAttribute(phase, 2)); g.setIndex(idx); g.computeVertexNormals();
  const mat = new T.MeshLambertMaterial({ map, side: T.DoubleSide, alphaTest: .5 });
  mat.onBeforeCompile = s => {
    s.uniforms.time = time;
    s.vertexShader = 'attribute vec2 wave; uniform float time;\n' + s.vertexShader
      .replace('#include <beginnormal_vertex>', 'float ph = wave.x * 5.5 - time * 5. + wave.y * 1.7;\nvec3 objectNormal = normalize(vec3(-cos(ph) * .9 * wave.x, .25, 1.));')
      .replace('#include <begin_vertex>', 'vec3 transformed = position + vec3(0., -wave.x * wave.x * .25, sin(ph) * .5 * wave.x);');
  };
  const mesh = new T.Mesh(g, mat);
  mesh.castShadow = true;
  return mesh;
}

export class Ship extends T.Group {
  constructor(time) {
    super();
    this.cargo = new Cargo();
    const k = new Kit(), glass = new Kit(), v = (x, y, z) => new T.Vector3(x, y, z);
    hull(k, { length: 86, beam: 8.4, height: DECK, sheer: 2.2, rail: 1, deck: '#8d4a3c', bands: [[-2, .75, '#a8402f'], [.75, 1, P.white], [1, null, P.ink]] });

    // accommodation tower and bridge
    k.box(6.2, 21, 7.4, P.white, -31.4, 15.7, 0);
    for (let f = 0; f < 9; f++) {
      const y = 7.6 + f * 2.2;
      k.box(6.35, .14, 7.55, '#c9d2d3', -31.4, y - 1.1, 0);
      for (const s of [1, -1]) for (let i = 0; i < 3; i++) glass.box(1, .85, .1, P.white, -33.2 + i * 1.8, y, s * 3.72);
      for (let i = 0; i < 4; i++) glass.box(.1, .85, .95, P.white, -34.52, y, -2.4 + i * 1.6);
    }
    k.box(6.8, 3, 10.6, P.white, -31.2, 27.7, 0); k.box(7.2, .3, 11, '#c9d2d3', -31.2, 29.3, 0);
    glass.box(6.95, 1.15, 10.75, P.white, -31.2, 28.1, 0);
    k.bar(v(-31.2, 29.3, 0), v(-31.2, 38, 0), .16, P.white); k.box(.2, .2, 5, P.white, -31.2, 34.5, 0); k.box(1.6, .5, 1.6, P.white, -31.2, 31.2, 0);
    // funnel, lifeboats, foredeck
    k.box(3.6, 13, 4.4, P.oxide, -37.6, 11.6, 0); k.box(3.7, 2.4, 4.5, P.white, -37.6, 14.6, 0); k.box(3.75, 1.5, 4.55, P.ink, -37.6, 18.5, 0); k.box(1, 1.6, 1, P.steel, -37.6, 19.6, 0);
    for (const s of [1, -1]) { k.box(4, 1.3, 1.3, '#e0703a', -37.4, 9.4, s * 3.5); k.box(2.6, .6, 1.1, '#e0703a', -37.4, 10.2, s * 3.5); }
    k.box(2.4, .9, 3.4, P.steel, 33, 6.6, 0); k.cyl(.5, .5, 2.6, P.steel, 35.6, 7.2, 0, 10, 0, Math.PI / 2); k.box(1.6, .5, 4.6, P.ochre, 30.4, 6.2, 0);
    k.bar(v(38.6, 7, 0), v(38.6, 16, 0), .13, P.white);
    const top = v(8.7, 36.4, 0), bow = v(38.6, 15.8, 0);
    k.bar(v(8.7, 27, 0), top, .13, P.white); k.bar(v(-31.2, 37.8, 0), top, .035, P.ink); k.bar(top, bow, .035, P.ink); k.bar(bow, v(43, 8.4, 0), .035, P.ink);
    for (const s of [1, -1]) { k.box(1.1, .28, .2, P.steel, 36.2, 4.6, s * 2.62, s * -.42); k.box(.25, 1.3, .2, P.steel, 36.2, 5, s * 2.62, s * -.42); }

    this.glass = new T.Mesh(glass.geometry(), new T.MeshBasicMaterial({ color: '#35566b' }));
    this.radar = new Kit().box(.3, .35, 3.6, P.white, 0, 0, 0).mesh(true, false); this.radar.position.set(-31.2, 32, 0);
    this.add(this.cargo, k.mesh(), this.glass, this.radar, flagLine(time, top, bow), ...this.lettering());
  }

  /** The name in Arabic on both sides, and name plus home port on the stern, as every ship carries it. */
  lettering() {
    const side = canvasTexture(2048, 220, x => { x.fillStyle = P.white; x.font = '700 190px "Reem Kufi"'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.direction = 'rtl'; x.fillText('معاذ الجندي', 1024, 104); });
    const stern = canvasTexture(1024, 400, x => { x.fillStyle = P.white; x.textAlign = 'center'; x.font = '800 118px Anybody'; x.fillText('MOAZ ELGENDY', 512, 170, 960); x.font = '700 84px Anybody'; x.fillText('GIZA', 512, 310); });
    document.fonts.load('700 190px "Reem Kufi"', 'معاذ').then(side.redraw); document.fonts.load('800 118px Anybody').then(stern.redraw);
    const decal = (map, w, h) => new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshLambertMaterial({ map, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    const a = decal(side, 34, 3.65), b = decal(side, 34, 3.65), c = decal(stern, 6.6, 2.6);
    a.position.set(-2, 3.05, 4.26); b.position.set(-2, 3.05, -4.26); b.rotation.y = Math.PI; c.position.set(-43.06, 3.2, 0); c.rotation.y = -Math.PI / 2;
    return [a, b, c];
  }

  update(dt, t, night) {
    this.cargo.update(dt);
    this.radar.rotation.y = t * 1.6;
    this.glass.material.color.set('#35566b').lerp(col.set('#ffd98a'), night);
  }
}

// Shared 3D building blocks: paint, merged geometry, canvas textures.
import * as T from './vendor/three.js';

export const PAINT = {
  ink: '#13263b', white: '#f8f8f1', oxide: '#b8492f', cobalt: '#28508f', sea: '#1f7f79', ochre: '#c98a2b', plum: '#b8547a', slate: '#22385a',
  butter: '#f2b544', salmon: '#ee8d6c', sky: '#9ccfe8', blush: '#f4a6bd', cream: '#f7e3a1',
  sand: '#e6c78f', dune: '#dcb878', grass: '#7fa35a', palm: '#3f7a4d', trunk: '#8a6746', steel: '#8fa1ad', road: '#c9b48c', stone: '#d9b67c',
};

/** Seeded random numbers, so the world looks the same on every visit. */
export const rng = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const mix = (a, b, k) => a + (b - a) * k;
export const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };

const m4 = new T.Matrix4(), quat = new T.Quaternion(), eul = new T.Euler(), pos = new T.Vector3(), one = new T.Vector3(1, 1, 1), col = new T.Color();

/** Smooth 2D noise in 0..1, for dunes and patches of colour. */
export function noise2(x, y) {
  const h = (i, j) => { const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return n - Math.floor(n); };
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j);
  return mix(mix(h(i, j), h(i + 1, j), u), mix(h(i, j + 1), h(i + 1, j + 1), u), v);
}

/** Collects painted primitives and merges them into one mesh: a whole harbour costs one draw call. */
export class Kit {
  parts = []; base = new T.Matrix4();
  /** Everything added after this call is placed relative to this spot. */
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.base.compose(pos.set(x, y, z), quat.setFromEuler(eul.set(0, ry, 0)), new T.Vector3(s, s, s)); return this; }
  geo(g, paint, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(m4.compose(pos.set(x, y, z), quat.setFromEuler(eul.set(rx, ry, rz, 'YXZ')), one).premultiply(this.base));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    col.set(paint);
    for (let i = 0; i < n; i++) col.toArray(c, i * 3);
    this.parts.push([g.attributes.position.array, g.attributes.normal.array, c]);
    return this;
  }
  box(w, h, d, paint, ...at) { return this.geo(new T.BoxGeometry(w, h, d), paint, ...at); }
  cyl(top, bottom, h, paint, x, y, z, seg = 10, ...rot) { return this.geo(new T.CylinderGeometry(top, bottom, h, seg), paint, x, y, z, ...rot); }
  /** A thin bar between two points: masts, crane booms, cables. */
  bar(a, b, r, paint) {
    const d = new T.Vector3().subVectors(b, a), g = new T.CylinderGeometry(r, r, d.length(), 6);
    g.applyQuaternion(quat.setFromUnitVectors(pos.set(0, 1, 0), d.normalize()));
    return this.geo(g, paint, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  geometry() {
    const g = new T.BufferGeometry();
    ['position', 'normal', 'color'].forEach((name, k) => {
      const out = new Float32Array(this.parts.reduce((n, p) => n + p[k].length, 0));
      let at = 0;
      for (const p of this.parts) { out.set(p[k], at); at += p[k].length; }
      g.setAttribute(name, new T.BufferAttribute(out, 3));
    });
    return g;
  }
  mesh(cast = true, receive = true) {
    const m = new T.Mesh(this.geometry(), painted);
    m.castShadow = cast; m.receiveShadow = receive;
    return m;
  }
}
/** One material for everything whose colour lives in its vertices. */
export const painted = new T.MeshLambertMaterial({ vertexColors: true });

export function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  t.redraw = () => { const x = c.getContext('2d'); x.clearRect(0, 0, w, h); draw(x, w, h); t.needsUpdate = true; };
  t.redraw();
  return t;
}

/** Loads a tool logo. The files carry no width or height, and Firefox refuses to draw those onto a canvas, so add them. */
export async function logo(id) {
  const svg = await (await fetch(new URL(`../logos/${id}.svg`, import.meta.url))).text();
  const img = new Image();
  img.src = 'data:image/svg+xml,' + encodeURIComponent(svg.replace('<svg', '<svg width="256" height="256"'));
  await img.decode();
  return img;
}

/** Grey container steel, multiplied by each container's own paint. Left half: door end. Right half: corrugated side. */
export const steel = canvasTexture(1024, 512, x => {
  x.fillStyle = '#efefef'; x.fillRect(0, 0, 1024, 512);
  x.strokeStyle = '#b4b4b4'; x.lineWidth = 34; x.strokeRect(6, 6, 500, 500);
  x.strokeStyle = '#fff'; x.lineWidth = 8; x.strokeRect(30, 30, 452, 452);
  x.fillStyle = '#8c8c8c'; x.fillRect(251, 26, 10, 460);
  for (const rod of [96, 186, 316, 406]) {
    x.fillStyle = '#a2a2a2'; x.fillRect(rod + 12, 30, 9, 452);
    x.fillStyle = '#fff'; x.fillRect(rod, 30, 12, 452);
    x.fillStyle = '#8f8f8f'; x.fillRect(rod - 14, 300, 46, 16);
  }
  x.fillStyle = '#9d9d9d'; for (let i = 0; i < 4; i++) x.fillRect(338, 70 + i * 26, i % 2 ? 40 : 56, 10);
  for (let i = 0; i < 16; i++) { // ribs
    const g = x.createLinearGradient(512 + i * 32, 0, 544 + i * 32, 0);
    g.addColorStop(0, '#f4f4f4'); g.addColorStop(.42, '#f0f0f0'); g.addColorStop(.55, '#b9b9b9'); g.addColorStop(.8, '#cfcfcf'); g.addColorStop(1, '#f4f4f4');
    x.fillStyle = g; x.fillRect(512 + i * 32, 0, 32, 512);
  }
  x.fillStyle = '#bdbdbd'; x.fillRect(512, 0, 512, 22); x.fillRect(512, 490, 512, 22);
});

/** A container box whose ends show the doors and whose sides and top show the ribs. Its length runs along z. */
export function containerGeometry(w, h, l) {
  const g = new T.BoxGeometry(w, h, l), uv = g.attributes.uv; // faces come as +x -x +y -y +z -z, four corners each
  for (let i = 0; i < 24; i++) uv.setX(i, uv.getX(i) / 2 + (i < 16 ? .5 : 0));
  return g;
}

// The world: sky, water, canal banks, light, and a camera that follows the scroll position.
import * as T from './vendor/three.js';
import { clamp, mix, smooth } from './kit.js';
import { Ship } from './ship.js';

/** Half the width of the canal along x. Sea and lake are wide, the cuttings are narrow. Water shader and banks both use it. */
const WIDTHS = [[330, 190], [420, 21], [640, 21], [690, 27], [800, 27], [880, 92], [1060, 92], [1130, 17.5], [1300, 17.5], [1350, 12]];
export const halfWidth = x => WIDTHS.reduce((w, [at, to], i) => i ? mix(w, to, smooth(WIDTHS[i - 1][0], at, x)) : to, 0);

/** One light setting per stop of the voyage. Colours blend while the ship travels. */
export const LIGHT = {
  morning: { top: '#5fb9d0', haze: '#e6f4ee', sun: '#fff0d6', power: 2.9, az: -30, el: 38, air: '#e2f3f6', ground: '#a9c2b6', fill: 1.75, shallow: '#7fd0c4', deep: '#2f9a9c', night: 0 },
  noon: { top: '#58b4d2', haze: '#dff2f1', sun: '#ffffff', power: 2.6, az: -20, el: 58, air: '#d5eef7', ground: '#8fbab2', fill: 1.5, shallow: '#8ad9cd', deep: '#2b8fa6', night: 0 },
  port: { top: '#7fb6d9', haze: '#fbeedd', sun: '#ffe7bd', power: 2.8, az: 28, el: 34, air: '#e4eef5', ground: '#c2b49a', fill: 1.75, shallow: '#8fd0c8', deep: '#3b91a0', night: 0 },
  calm: { top: '#9a94d6', haze: '#f6e2ea', sun: '#ffe9ee', power: 2.3, az: -46, el: 30, air: '#e6def6', ground: '#a9a2c4', fill: 1.85, shallow: '#a9b7e2', deep: '#5f6bb4', night: 0 },
  dark: { top: '#101a44', haze: '#34457f', sun: '#a9bcff', power: 1.5, az: -34, el: 44, air: '#6d7fd0', ground: '#2f3a70', fill: 1.5, shallow: '#2f6196', deep: '#14265a', night: 1 },
  dawn: { top: '#7bb4d8', haze: '#ffd2ae', sun: '#ffdcae', power: 2.6, az: -52, el: 24, air: '#dfe6f2', ground: '#c0a58d', fill: 1.65, shallow: '#8ccfca', deep: '#3f8ba0', night: 0 },
  gold: { top: '#8fa9d8', haze: '#ffdcae', sun: '#ffd49a', power: 2.7, az: -78, el: 27, air: '#ece4ee', ground: '#cdb08a', fill: 1.7, shallow: '#8fd0c4', deep: '#3f93a0', night: .12 },
  heaven: { top: '#5aa9e6', haze: '#fdeef0', sun: '#fff1d6', power: 2.5, az: -48, el: 34, air: '#dbe8fb', ground: '#c9bfe0', fill: 1.55, shallow: '#d7e9f7', deep: '#9ec9ea', night: 0 },
  sunset: { top: '#6b79bd', haze: '#ffc49a', sun: '#ffc78c', power: 2.5, az: -62, el: 17, air: '#e3d3e6', ground: '#c4997c', fill: 1.6, shallow: '#e8a78e', deep: '#5c6fa6', night: .3 },
  dusk: { top: '#4a4f8c', haze: '#f4b79a', sun: '#ffb98a', power: 1.5, az: 65, el: 13, air: '#9b96cf', ground: '#6d5f7d', fill: 1.25, shallow: '#c08aa0', deep: '#4b4f86', night: .8 },
};

const RINGS = 14;
const NOISE = /* glsl */`
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
vec3 glow(vec3 v) { float s = max(dot(v, sunDir), 0.); return sun * (pow(s, 60.) * .22 + pow(s, 6.) * .07); }`;

function sky(uniforms) {
  const mat = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, haze, sun, sunDir; uniform float night, time; ${NOISE}
      void main() {
        vec3 v = normalize(d); float h = max(v.y, 0.), s = max(dot(v, sunDir), 0.);
        vec3 c = mix(haze, top, 1. - exp(-h * 4.2));
        c += glow(v) + sun * smoothstep(.9994, .9996, s) * .9 * (1. - night);
        vec2 g = vec2(atan(v.z, v.x) * 90., v.y * 110.); float star = hash(floor(g));
        c += smoothstep(.988, 1., star) * smoothstep(.35, .0, length(fract(g) - .5)) * night * smoothstep(.03, .2, h) * (.6 + .4 * sin(time * 2. + star * 900.));
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const m = new T.Mesh(new T.SphereGeometry(1500, 32, 24), mat);
  m.frustumCulled = false; m.renderOrder = -1;
  return m;
}

function water(uniforms, resolution) {
  const m = new T.Reflector(new T.CircleGeometry(1450, 48), {
    textureWidth: resolution, textureHeight: Math.round(resolution * .62), multisample: 0, clipBias: .003,
    shader: {
      name: 'Canal', uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vP;
        void main() { vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 shallow, deep, haze, sun, sunDir, rings[${RINGS}]; uniform float time, near, far, night, wake;
        uniform vec4 hull; varying vec4 vUv; varying vec3 vP; ${NOISE}
        float halfWidth(float x) { float w = ${WIDTHS[0][1].toFixed(1)}; ${WIDTHS.slice(1).map(([x, w], i) => `w = mix(w, ${w.toFixed(1)}, smoothstep(${WIDTHS[i][0].toFixed(1)}, ${x.toFixed(1)}, x));`).join(' ')} return w; }
        float swell(vec2 p) { return noise(p * vec2(.10, .34) + time * vec2(.16, .10)) + .5 * noise(p * vec2(.27, .92) - time * vec2(.22, -.16)); }
        void main() {
          vec2 p = vP.xz; vec3 V = cameraPosition - vP; float dist = length(V); V /= dist;
          float calm = 1. / (1. + dist * .004), e = .35;
          float h = swell(p); vec2 n = vec2(swell(p + vec2(e, 0.)) - h, swell(p + vec2(0., e)) - h) / e * calm;
          vec4 uv = vUv; uv.xy += n * uv.w * vec2(.035, .05);
          vec3 mirror = texture2DProj(tDiffuse, uv).rgb;
          float edge = halfWidth(p.x) - abs(p.y), inCanal = step(300., p.x) * step(p.x, 1360.) * step(-9., edge), shelf = smoothstep(26., 0., edge) * inCanal;
          vec3 c = mix(deep, shallow, clamp(.25 + h * .34 + shelf * .6, 0., 1.));
          c = mix(c, mirror, clamp(.12 + pow(1. - max(V.y, 0.), 3.) * .62, 0., .8));
          // sparkle: short bright dashes that thin out with distance
          float dash = noise(p * vec2(.16, 1.5) + vec2(time * .25, time * .5)) * noise(p * vec2(.05, .22) - time * .08);
          c = mix(c, vec3(1.), smoothstep(.60, .66, dash) * .5 * (1. - night * .75) * smoothstep(500., 60., dist));
          c += sun * pow(max(dot(normalize(vec3(-n.x * .9, 1., -n.y * .9)), normalize(V + sunDir)), 0.), 220.) * .8;
          // foam: along the hull, the bow wave, the wash behind the stern, the banks, and rings where something fell in
          vec2 q = p - hull.xy; q = vec2(q.x * hull.z + q.y * hull.w, -q.x * hull.w + q.y * hull.z);
          float along = clamp((q.x + 43.) / 84., 0., 1.), b = 4.15 * sqrt(1. - pow(clamp((along - .66) / .34, 0., 1.), 1.7)) * mix(.66, 1., smoothstep(0., .14, along));
          float off = abs(q.y) - b, froth = noise(q * vec2(.5, 1.6) + vec2(time * (1.2 + wake * 3.), 0.));
          float foam = step(abs(q.x + 1.), 42.) * smoothstep(.75 + wake * .9, .1, off - froth * .7);
          float v = abs(q.y) - (41. - q.x) * .20; foam = max(foam, wake * smoothstep(1.6, .2, abs(v) - froth) * smoothstep(-110., 20., q.x) * step(q.x, 41.) * step(0., off));
          foam = max(foam, wake * step(q.x, -42.) * smoothstep(5., 1., abs(q.y)) * smoothstep(-130., -42., q.x) * smoothstep(.35, .75, froth));
          foam = max(foam, smoothstep(1.6, .2, edge - froth * 1.3) * inCanal * .8);
          for (int i = 0; i < ${RINGS}; i++) { float age = rings[i].z; if (age < 1.6) { float r = length(p - rings[i].xy);
            foam = max(foam, smoothstep(.55, .0, abs(r - age * 5.) - .2) * (1. - age / 1.6)); foam = max(foam, smoothstep(1.7, .6, r) * smoothstep(.7, .0, age)); } }
          c = mix(c, mix(vec3(1.), haze, night * .6), foam * .85);
          c = mix(c, haze + glow(-V), smoothstep(near, far, dist));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    },
  });
  Object.assign(m.material.uniforms, uniforms);
  m.rotation.x = -Math.PI / 2;
  return m;
}

const deg = Math.PI / 180, tint = new T.Color(), tint2 = new T.Color(), ndc = new T.Vector2(), ray = new T.Raycaster(), local = new T.Ray(), inverse = new T.Matrix4();
/** A camera view: the point it looks at (x relative to the ship), its angles and distance, how far the picture is moved aside, and where haze starts and ends, counted from that point. */
const VIEW = { x: 0, y: 12, z: 0, yaw: 0, pitch: 10, dist: 200, fov: 24, shiftX: 0, shiftY: 0, near: -170, far: 670 };

export class World {
  time = { value: 0 }; stops = []; at = 0; veil = 0; aim = 0; still = false; pointer = { x: 0, y: 0 }; pose = {}; ring = 0;
  /** Extra upward shift of the picture at stop i, as a share of its height. */
  pan = i => 0;

  /** quality: { pixels, shadow, mirror }: how many pixels to draw, and the size of the shadow and reflection images. */
  constructor(canvas, { quality }) {
    this.quality = quality;
    const r = this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
    this.scene = new T.Scene(); this.scene.fog = new T.Fog('#fff', 200, 900);
    this.camera = new T.PerspectiveCamera(24, 1, 5, 2600);
    this.sun = new T.DirectionalLight('#fff', 2.5); this.fill = new T.HemisphereLight('#fff', '#888', 1.4);
    this.sun.castShadow = true; this.sun.shadow.mapSize.setScalar(quality.shadow); this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .06;
    Object.assign(this.sun.shadow.camera, { left: -74, right: 74, top: 74, bottom: -74, near: 10, far: 420 });
    const c = () => ({ value: new T.Color() });
    this.u = { time: this.time, top: c(), haze: c(), sun: c(), sunDir: { value: new T.Vector3(0, 1, 0) }, night: { value: 0 }, shallow: c(), deep: c(), near: { value: 200 }, far: { value: 900 }, wake: { value: 0 },
      hull: { value: new T.Vector4(0, 0, 1, 0) }, rings: { value: Array.from({ length: RINGS }, () => new T.Vector3(0, 0, 9)) } };
    this.sky = sky(this.u); this.water = water(this.u, quality.mirror);
    this.ship = new Ship(this.time);
    this.ship.cargo.onSplash = (x, z) => this.splash(x + this.ship.position.x, z + this.ship.position.z);
    this.scene.add(this.sky, this.water, this.sun, this.sun.target, this.fill, this.ship);
  }

  splash(x, z) { this.u.rings.value[this.ring = (this.ring + 1) % RINGS].set(x, z, 0); }

  resize(w, h) {
    this.w = w; this.h = h; this.aspect = w / h; this.portrait = w < 900;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(this.quality.pixels / (w * h)))); this.renderer.setSize(w, h, false);
    this.camera.aspect = this.aspect;
  }

  /** Switch quality while running. */
  tune(quality) {
    this.quality = quality;
    const { shadow } = this.sun; shadow.mapSize.setScalar(quality.shadow); shadow.map?.dispose(); shadow.map = null;
    this.water.getRenderTarget().setSize(quality.mirror, Math.round(quality.mirror * .62));
    this.resize(this.w, this.h);
  }

  /** Build the scenery for every stop of the voyage. A stop without its own scenery shares the previous one's. */
  embark(stops, extra) {
    let scene;
    this.stops = stops.map(s => { if (s.make) { scene = s.make(this); this.scene.add(scene.group); } return { ...s, scene }; });
    this.scenes = Object.fromEntries(this.stops.map(s => [s.id, s.scene]));
    this.scene.add(this.shared = extra);
  }

  /** The light at a stop. Sentinel's changes from night to dawn once the canal is clear. */
  light(s) {
    const k = s.then ? s.scene.light() : 0, A = LIGHT[s.light], B = LIGHT[s.then];
    if (!k) return A;
    return Object.fromEntries(Object.keys(A).map(key => [key, typeof A[key] === 'number' ? mix(A[key], B[key], k) : '#' + tint.set(A[key]).lerp(tint2.set(B[key]), k).getHexString()]));
  }

  /** Blend two stops: light, fog, ship position and camera orbit. */
  blend(a, b, k) {
    const A = this.light(a), B = this.light(b), u = this.u, p = this.pose;
    for (const key of ['top', 'haze', 'sun', 'shallow', 'deep']) u[key].value.set(A[key]).lerp(tint.set(B[key]), k);
    this.fill.color.set(A.air).lerp(tint.set(B.air), k); this.fill.groundColor.set(A.ground).lerp(tint.set(B.ground), k); this.fill.intensity = mix(A.fill, B.fill, k);
    this.sun.color.copy(u.sun.value); this.sun.intensity = mix(A.power, B.power, k); u.night.value = mix(A.night, B.night, k);
    const az = mix(A.az, B.az, k) * deg, el = mix(A.el, B.el, k) * deg;
    u.sunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    this.scene.fog.color.copy(u.haze.value);
    const va = a.view(this), vb = b.view(this);
    for (const key in VIEW) p[key] = mix(va[key] ?? VIEW[key], vb[key] ?? VIEW[key], k);
    p.shiftY += mix(this.pan(this.stops.indexOf(a)), this.pan(this.stops.indexOf(b)), k);
    p.ship = mix(a.x, b.x, k);
  }

  /** dt drives the scenery, idle is true when nothing should start by itself (reduced motion). */
  frame(dt, idle = false) {
    const { u, pose: p, camera, ship } = this;
    this.time.value += dt;
    const t = this.time.value, before = ship.position.x;
    this.at = this.still ? Math.round(this.aim) : this.at + (this.aim - this.at) * (1 - Math.exp(-dt * 5));
    if (Math.abs(this.aim - this.at) < .001) this.at = this.aim;
    const i = clamp(Math.floor(this.at), 0, this.stops.length - 1), a = this.stops[i], b = this.stops[Math.min(i + 1, this.stops.length - 1)], k = this.at - i;
    this.blend(a, b, smooth(0, 1, k));
    this.veil = b.veil && !this.still ? smooth(.2, .47, k) * (1 - smooth(.53, .8, k)) : 0; // white-out while the world changes underneath
    const here = k < .5 ? a : b;
    this.water.visible = !here.sky; this.shared.visible = this.at < 6.5; // the canal ends where the clouds begin

    ship.position.set(p.ship, Math.sin(t * .7) * .14, 0); ship.rotation.set(Math.sin(t * .55) * .006, 0, Math.sin(t * .4) * .002);
    const near = new Set([a.scene, b.scene].filter((s, n) => k > .001 || n === 0).filter(s => !b.veil || s === here.scene));
    for (const s of this.stops) s.scene.group.visible = near.has(s.scene);
    near.forEach(s => s.update?.(dt, t, !idle && s === here.scene));
    const speed = dt ? Math.abs(ship.position.x - before) / dt : 0;
    u.wake.value += (clamp(speed / 60, .12, 1) - u.wake.value) * Math.min(1, dt * 2.5);
    u.hull.value.set(ship.position.x, ship.position.z, Math.cos(ship.rotation.y), -Math.sin(ship.rotation.y));
    u.rings.value.forEach(r => { r.z += dt; });
    ship.update(dt, t, u.night.value);

    const yaw = p.yaw * deg + this.pointer.x * .05, pitch = p.pitch * deg + this.pointer.y * .025, x = ship.position.x + p.x;
    camera.fov = p.fov;
    camera.position.set(x + Math.sin(yaw) * Math.cos(pitch) * p.dist, p.y + Math.sin(pitch) * p.dist, p.z + Math.cos(yaw) * Math.cos(pitch) * p.dist);
    camera.lookAt(x, p.y, p.z);
    camera.setViewOffset(this.w, this.h, -p.shiftX * this.w, p.shiftY * this.h, this.w, this.h);
    this.sky.position.copy(camera.position); this.water.position.set(x, 0, 0);
    this.scene.fog.near = u.near.value = p.dist + p.near; this.scene.fog.far = u.far.value = p.dist + p.far;
    this.sun.target.position.set(x, 8, 0); this.sun.position.copy(u.sunDir.value).multiplyScalar(210).add(this.sun.target.position);
    this.renderer.render(this.scene, camera);
  }

  /** What is under the pointer? Returns the action for it, if there is one. */
  pick(x, y) {
    ray.setFromCamera(ndc.set(x / this.w * 2 - 1, 1 - y / this.h * 2), this.camera);
    const act = this.stops[Math.round(this.at)].scene.pick?.(ray);
    if (act) return act;
    const { ship } = this, slot = ship.cargo.pick(local.copy(ray.ray).applyMatrix4(inverse.copy(ship.matrixWorld).invert()));
    if (slot) return () => ship.cargo.knock(slot, new T.Vector3(slot.x, slot.y - 1, -Math.sign(local.origin.z) * 2), 1, .3);
  }
}

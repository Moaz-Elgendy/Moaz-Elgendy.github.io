// Wires the page to the world: headings, chart, scroll position, buttons and status text.
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const root = document.documentElement, sections = $$('[data-stop]');
const el = (tag, props = {}) => Object.assign(document.createElement(tag), props);

// ---------- headings: every line is stretched to fill its container ----------
const lines = $$('.lines .box').map(box => { const b = el('b'); b.append(...box.childNodes); box.append(b); return { box, b }; });
function stretch() {
  const width = ({ b }) => b.getBoundingClientRect().width, set = f => lines.forEach(({ b }, i) => f(b.style, i));
  set(s => { s.cssText = ''; });
  const room = lines.map(({ box }) => box.clientWidth - 2 * parseFloat(getComputedStyle(box).paddingLeft));
  const [slim, normal, wide] = [50, 100, 150].map(w => { set(s => { s.fontStretch = w + '%'; }); return lines.map(width); });
  set((s, i) => {
    const r = room[i];
    if (r < slim[i]) { s.fontStretch = '50%'; s.fontSize = r / slim[i] + 'em'; }
    else s.fontStretch = (r < normal[i] ? 50 + 50 * (r - slim[i]) / (normal[i] - slim[i]) : 100 + 50 * Math.min(1, (r - normal[i]) / (wide[i] - normal[i]))) + '%';
  });
  const now = lines.map(width);
  set((s, i) => { s.transform = `scaleX(${Math.min(1.9, room[i] / now[i])})`; });
}

// ---------- tool lists ----------
for (const list of $$('[data-tools]')) for (const tool of list.dataset.tools.split(',')) {
  const [id, name] = tool.split(':'), li = el('li');
  if (id) li.append(el('img', { src: `assets/logos/${id}.svg`, alt: '', width: 21, height: 21, loading: 'lazy' }));
  li.append(name); list.append(li);
}

// ---------- chart: one mark per stop along the course of the canal ----------
const course = document.createElementNS('http://www.w3.org/2000/svg', 'path');
course.setAttribute('d', $('#course').getAttribute('d'));
const along = k => course.getPointAtLength(course.getTotalLength() * k);
const marks = sections.map((s, i) => {
  const { x, y } = along(i / (sections.length - 1)), a = el('a', { href: '#' + s.id });
  a.style.cssText = `left:${x / .46}%;top:${y / 4.6}%`; a.append(el('span', { textContent: s.dataset.stop }));
  $('.chart').append(a);
  return a;
});
const marker = el('i', { className: 'ship' }); $('.chart').append(marker);
let current = -1, lastY = scrollY;
addEventListener('scroll', () => {
  if (Math.abs(scrollY - lastY) < 12) return;
  root.classList.toggle('reading', scrollY > lastY && scrollY > 120); lastY = scrollY;
}, { passive: true });
function chart(at) {
  const k = at / (sections.length - 1), p = along(k), q = along(Math.min(1, k + .01)), o = along(Math.max(0, k - .01));
  marker.style.cssText = `left:${p.x / .46}%;top:${p.y / 4.6}%;rotate:${Math.atan2(q.y - o.y, q.x - o.x)}rad`;
  const stop = Math.round(at);
  if (stop !== current) { marks[current]?.removeAttribute('aria-current'); marks[current = stop].setAttribute('aria-current', 'location'); }
  root.classList.toggle('at-start', at < .8); root.classList.toggle('at-manifest', sections[stop].id === 'manifest');
}

// ---------- scroll position to position on the voyage: 0 is the first stop, 9 the last ----------
let holds = [], gaps = [];
function measure() {
  const h = innerHeight, edge = (e, side) => e.getBoundingClientRect()[side] + scrollY;
  // phone layout: the scene shows through a gap above the control panel
  gaps = sections.map((s, i) => { const rig = s.querySelector('.rig'); return rig && ((i ? edge(s.querySelector('.lines'), 'bottom') : 50) + edge(rig, 'top')) / 2; });
  holds = sections.map(s => { const a = s.offsetTop + h * .45, b = s.offsetTop + s.offsetHeight - h * .45; return a < b ? [a, b] : [(a + b) / 2, (a + b) / 2]; });
}
function position() {
  const y = scrollY + innerHeight / 2;
  let i = 0; while (holds[i + 1] && y >= holds[i + 1][0]) i++;
  const [, end] = holds[i], next = holds[i + 1];
  return next && y > end ? i + (y - end) / (next[0] - end) : i;
}

const layout = () => { stretch(); measure(); };
layout(); chart(position());
new ResizeObserver(layout).observe(document.body);
document.fonts.load('850 72px Anybody').then(layout);

// ---------- the world ----------
const TIERS = [{ pixels: 3.6e6, shadow: 2048, mirror: 1024 }, { pixels: 2e6, shadow: 1024, mirror: 512 }, { pixels: 1.1e6, shadow: 1024, mirror: 256 }, { pixels: 6e5, shadow: 512, mirror: 256 }];

async function sail() {
  const [{ World }, { STOPS, canalBanks }, { FLAGS }] = await Promise.all([import('./world.js'), import('./scenes.js'), import('./ship.js')]);
  const canvas = $('#world'), veil = $('.veil'), news = $('#news'), steps = $$('#steps li'), approve = $('#approve');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let tier = matchMedia('(pointer: coarse), (max-width: 899px)').matches ? 1 : 0;

  const world = window.voyage = new World(canvas, { quality: TIERS[tier] });
  const { cargo } = world.ship;
  world.resize(canvas.clientWidth, canvas.clientHeight);
  world.embark(STOPS, canalBanks());
  world.at = world.aim = position();
  world.pan = i => world.portrait && gaps[i] ? Math.max(-.1, Math.min(.36, .5 - (gaps[i] - scrollY) / world.h)) : 0;
  if (scrollY < innerHeight * .4 && !calm.matches) cargo.arrive();

  // buttons and clicks on the scene; under reduced motion nothing moves unless the visitor asked for it a moment ago
  let asked = -1e9, voice = null, tried = false;
  const ask = led => { asked = performance.now(); voice = led; tried = true; };
  document.addEventListener('click', e => {
    const button = e.target.closest('[data-act]');
    if (button) {
      const [scene, act] = button.dataset.act.split('.');
      if (scene === 'cargo') cargo.blast(100, Math.sign(world.camera.position.z)); else world.scenes[scene][act]();
      ask(button.closest('.rig').querySelector('.led'));
    }
  });
  canvas.addEventListener('click', e => { const act = world.pick(e.clientX, e.clientY); if (act) { act(); ask(null); } });

  // status displays
  let hurt = 0, healed = 0;
  const number = n => n.toLocaleString('en'), read = {
    cargo() {
      if (cargo.down) { healed = 0; return `${number(cargo.running)} of ${number(cargo.total)} containers running`; }
      if (hurt) { healed = (performance.now() - hurt) / 1000; hurt = 0; }
      return healed ? `Healed in ${healed.toFixed(1)} s. All ${number(cargo.total)} running` : `${number(cargo.total)} of ${number(cargo.total)} containers running`;
    },
  };
  const leds = $$('[data-led]').map(led => ({ led, read: read[led.dataset.led] ?? (() => world.scenes[led.dataset.led].status) }));
  let steady = '', since = 0;
  function report(now) {
    if (cargo.down && !hurt && tried) hurt = now;
    for (const { led, read } of leds) { const text = read(); if (led.textContent !== text) led.textContent = text; }
    const { sentinel, eks } = world.scenes;
    steps.forEach((li, i) => { li.classList.toggle('done', i <= sentinel.done); li.classList.toggle('now', sentinel.running && i === sentinel.done + 1); });
    if (approve.disabled === eks.waiting) approve.disabled = !eks.waiting;
    // screen readers hear a result once it has settled, not every tick
    if (voice && voice.textContent !== steady) { steady = voice.textContent; since = now; } else if (voice && now - since > 1500 && news.textContent !== steady) news.textContent = steady;
  }

  // signal flags
  const flags = $('#flags'), decode = $('#decode'), signal = $('#signal');
  for (const c of 'HIRE MOAZ') {
    const flag = el('i', c === ' ' ? { className: 'gap' } : { textContent: c });
    if (c !== ' ') { const art = el('canvas', { width: 128, height: 128 }); FLAGS[c](art.getContext('2d')); flag.style.setProperty('--flag', `url(${art.toDataURL()})`); }
    flags.append(flag);
  }
  decode.onclick = () => {
    const clear = flags.classList.toggle('read');
    signal.textContent = news.textContent = clear ? 'HIRE MOAZ' : 'Eight signal flags, one message';
    decode.textContent = clear ? 'Show the flags' : 'Decode the flags';
  };

  // the view follows the mouse a little
  const look = { x: 0, y: 0 }; let hover = null;
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    look.x = e.clientX / innerWidth * 2 - 1; look.y = e.clientY / innerHeight * 2 - 1;
    hover = e.target === canvas ? [e.clientX, e.clientY] : null;
  }, { passive: true });

  let dirty = true;
  new ResizeObserver(() => { world.resize(canvas.clientWidth, canvas.clientHeight); dirty = true; }).observe(canvas);

  let last = performance.now(), polled = 0, pace = 16, frames = 0, before = Infinity, stuck = false, nudge = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    const ms = now - last, aim = position();
    if (ms < 10.5 && aim === world.at) return; // screens of 120 Hz and up: every second frame is enough while the page stands still
    const dt = Math.min(.1, Math.max(0, ms / 1000)), free = !calm.matches || now - asked < 20000;
    last = now;
    if (!free && !dirty && aim === world.aim) return;
    world.aim = aim; world.still = calm.matches; dirty = false;
    if (!calm.matches) for (const axis of ['x', 'y']) world.pointer[axis] += (look[axis] - world.pointer[axis]) * Math.min(1, dt * 3);
    // until someone tries it, a container falls off now and then to show what this ship does
    if (!tried && !calm.matches && world.at < .3 && !cargo.down && (nudge += dt) > 6) { nudge = 0; cargo.slip(); }
    world.frame(free ? dt : 0, !free);
    veil.style.opacity = world.veil;
    if (!free || now - polled > 160) { polled = now; report(now); chart(world.at); if (hover) canvas.style.cursor = world.pick(...hover) ? 'pointer' : ''; }
    // slow machine: draw fewer pixels, unless that does not help (phones in low-power mode never go above 30 frames per second)
    if (ms < 250) pace += (ms - pace) * .06;
    if (++frames > 80) {
      frames = 0;
      if (pace > before * .9) { world.tune(TIERS[--tier]); stuck = true; }
      before = Infinity;
      if (!stuck && pace > 27 && tier < TIERS.length - 1) { before = pace; world.tune(TIERS[++tier]); }
    }
  }
  world.frame(0, true);
  root.classList.add('sailing');
  requestAnimationFrame(loop);
  world.renderer.compile(world.scene, world.camera); // scenes further along start without a hitch
  console.log('%cYou found the engine room. Try voyage.ship.cargo.blast(900)', 'font:700 15px sans-serif');
}
sail().catch(error => { console.warn('The 3D voyage could not start, showing the plain page.', error); root.classList.replace('live', 'flat'); });

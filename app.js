import { World, lerp, clamp, smooth, ease } from './world.js';
import { mount } from './interact.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const mq = matchMedia('(prefers-reduced-motion: reduce)'), reduced = mq.matches;
const mem = new Map(); // answers last for this visit
export const store = { get: (k, d) => mem.has(k) ? mem.get(k) : d, set: (k, v) => { mem.set(k, v); } };
const canvas = $('#world'), still = $('#still');
const small = () => innerWidth <= 820;
let world = null;
try { if (new URLSearchParams(location.search).has('nogl')) throw 0; world = new World(canvas, window.META, { low: innerWidth < 821 || (navigator.deviceMemory || 8) < 4, reduced }); } catch { document.body.classList.add('nogl'); }

/* beats */
const rooms = $$('main > .room').map(el => ({ el, key: el.dataset.key, exit: el.dataset.exit.split(',').map(Number) }));
const beats = $$('.beat').map(el => { const room = rooms.find(r => r.el.contains(el)), c = el.dataset.cam; const cam = c.startsWith('gallery') ? { u: .5, v: .5, s: 1 + c.split(':')[1] * .15, w: 0, g: +c.split(':')[1] } : (([u, v, s, w]) => ({ u, v, s, w, g: 0 }))(c.split(',').map(Number)); return { el, room, cam, txt: $('.txt', el), side: el.classList.contains('l') ? -1 : el.classList.contains('r') ? 1 : 0, kind: el.classList.contains('room') ? 'room' : el.classList.contains('hero') ? 'hero' : '', pins: el.dataset.pins ? JSON.parse(el.dataset.pins) : null, a0: 0, a1: 0 }; });
const sheets = $$('.sheet');
let H = innerHeight, sheetBox = [];
function measure() {
  H = innerHeight; const y = scrollY;
  for (const b of beats) { b.el.classList.remove('flow'); if (b.txt.offsetHeight > H - (small() ? 110 : 96)) b.el.classList.add('flow'); }
  for (const b of beats) { const r = b.el.getBoundingClientRect(); b.top = r.top + y; b.bot = r.bottom + y; b.flow = b.el.classList.contains('flow'); b.tall0 = (b.txt.offsetHeight * (b.kind && !small() ? .85 : 1) + 30) / H; b.hs = b.top; b.he = b.flow ? b.bot - H * 1.25 : b.bot - H; }
  sheetBox = sheets.map(s => { const r = s.getBoundingClientRect(); return { el: s, a: r.top + y, b: r.bottom + y, dark: s.classList.contains('dark') }; });
}

/* camera from scroll */
function cam(b, t) { // t: how far through the hold, 0..1
  const c = b.ovN > .001 ? mix(b.cam, b.ovC, ease(b.ovN)) : b.cam, P = world && world.p[b.room.key], drift = reduced ? 0 : (t - .5) * .05, m = small();
  const o = { ...c, w: clamp(c.w + (c.g ? 0 : b.kind === 'room' ? t * .07 : drift), 0, .85), g: c.g ? Math.max(.02, c.g - (reduced ? 0 : t * .22)) : 0 };
  if (b.side && !m) o.ox = b.side * -.42; if (m && b.kind !== 'room') o.oy = b.cam.g ? .12 : .36; if (b.kind === 'hero' && !m) o.oy = .16;
  o.z = P && P.ok ? clamp(world.zAt(P, c.u, c.v), 1.4, P.m.far) : 4; if (P && P.ok && !c.g) { const nk = world.asp.toFixed(2) + c.u.toFixed(3) + c.s.toFixed(3); if (b.nk !== nk) { b.nk = nk; b.nz = world.near(P, c.u, c.v, c.s); } o.w = Math.min(o.w, b.nz * .5 / o.z + drift * .5); }
  o.par = reduced ? 0 : c.g ? .12 : .05; o.inf = b.infN ?? 1; return o;
}
const mix = (a, b, t) => { const o = { inf: 1 }; for (const k of ['u', 'v', 's', 'w', 'g', 'ox', 'oy', 'z', 'par', 'inf']) o[k] = lerp(a[k] ?? 0, b[k] ?? 0, t); return o; };
let sy = scrollY, cur = 0, lastKey = '', on = true, active = null;
function state(y) { y += 1;
  let i = 0; while (i < beats.length - 1 && y >= beats[i + 1].hs) i++;
  const b = beats[i], n = beats[i + 1], tt = clamp((y - b.hs) / Math.max(1, b.he - b.hs)); cur = i;
  if (!n || y <= b.he) return { a: { key: b.room.key, cam: cam(b, tt) }, b: null, p: 0, sh: [b, b, 0] };
  const t = clamp((y - b.he) / (n.hs - b.he)), A = cam(b, 1), B = cam(n, 0);
  if (n.room === b.room) return { a: { key: b.room.key, cam: mix(A, B, reduced ? (t > .5 ? 1 : 0) : ease(t)) }, b: null, p: 0, sh: [b, n, t] };
  // the portal: walk toward the exit while the next painting opens from it
  const [fu, fv] = b.room.exit, P = world && world.p[b.room.key], E = { u: fu, v: fv, s: .34, w: .74, g: 0, ox: 0, oy: 0, z: P && P.ok ? clamp(world.zAt(P, fu, fv), 1.4, P.m.far) : 4, par: .03, inf: 1 };
  if (P && P.ok) { E.w = Math.min(E.w, world.near(P, fu, fv, .34) * .7 / E.z); }
  const cA = reduced ? A : mix(A, E, smooth(0, .95, t)); cA.fu = fu; cA.fv = fv;
  if (!reduced) { B.s = lerp(.86, 1, smooth(.4, 1, t)); }
  return { a: { key: b.room.key, cam: cA }, b: { key: n.room.key, cam: B }, p: reduced ? smooth(.35, .65, t) : clamp((t - .34) / .6), sh: [b, n, t] };
}
const shade = b => { const z = shade0(b); z[3] = clamp(b.tall0 || .4, .25, .95); return z; };
const shade0 = b => b.kind === 'room' || b.kind === 'hero' ? [0, 0, .95] : small() ? [0, 0, 1] : b.side < 0 ? [1, 0, 0] : b.side > 0 ? [0, 1, 0] : [.85, .85, .3];

/* loading: this room, then its neighbours */
let want = '';
function stream(key) {
  if (!world || want === key) return; want = key; const i = rooms.findIndex(r => r.key === key), near = [i, i + 1, i - 1].filter(k => rooms[k]).map(k => rooms[k].key);
  for (const k of Object.keys(world.p)) if (!near.includes(k) && Math.abs(rooms.findIndex(r => r.key === k) - i) > 1) world.drop(k);
  world.load(key).catch(() => {}).then(() => { if (want === key) near.slice(1).reduce((p, k) => p.then(() => want === key ? world.load(k).catch(() => {}) : 0), Promise.resolve()); });
}

/* pins */
const pinBox = $('#pins'), svg = $('svg', pinBox); const pinsets = new Map();
function setPins(owner, list, opt = {}) { const old = pinsets.get(owner); if (old) old.els.forEach(e => e.remove()); if (old && old.paths) old.paths.forEach(e => e.remove()); if (!list) { pinsets.delete(owner); return; }
  const els = list.map(p => { const d = document.createElement('div'); d.className = 'pin ' + (p[3] || ''); d.style.opacity = 0; const s = document.createElement('span'); s.textContent = p[2]; d.append(s); pinBox.append(d); return d; });
  const paths = opt.link ? list.slice(1).map(() => { const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.style.opacity = 0; svg.append(p); return p; }) : null; pinsets.set(owner, { list, els, paths, opt }); }
function drawPins(b, vis, key) {
  for (const [o, s] of pinsets) { const show = world && o === b && s.list && key === b.room.key && world.p[key] && world.p[key].ok ? smooth(.35, .8, vis) : 0; const pts = s.els.map((e, i) => { if (!show) { e.style.opacity = 0; return null; } const q = world.project(world.p[key], s.list[i][0], s.list[i][1]); const inb = q.front > .25 && q.x > 30 && q.x < innerWidth - 30 && q.y > 90 && q.y < H - 10; e.style.transform = `translate(${q.x}px,${q.y}px)`; e.style.opacity = inb ? show : 0; return inb ? q : null; });
    if (s.paths) s.paths.forEach((p, i) => { const a = pts[0], c = pts[i + 1]; p.style.opacity = a && c ? show * .8 : 0; if (a && c) p.setAttribute('d', `M${a.x},${a.y + 26}Q${(a.x + c.x) / 2 + (c.x - a.x) * .25},${a.y + (c.y - a.y) * .25} ${c.x},${c.y - 14}`); }); }
}

/* text fades with position */
function texts() {
  let best = null, bv = 0;
  for (const b of beats) { const r0 = b.top - scrollY, r1 = b.bot - scrollY; if (r1 < -50 || r0 > H + 50) { if (b.op !== 0) { b.op = 0; b.txt.style.opacity = 0; b.txt.style.pointerEvents = 'none'; } continue; }
    let o; if (b.flow) { const r = b.txt.getBoundingClientRect(); o = Math.min(smooth(1, .72, r.top / H), smooth(0, .22, r.bottom / H)); } else o = Math.min(b.kind === 'hero' ? 1 : smooth(.55, .06, r0 / H), smooth(.45, .94, r1 / H));
    if (o !== b.op) { b.op = o; b.txt.style.opacity = o.toFixed(3); b.txt.style.pointerEvents = o < .3 ? 'none' : 'auto'; } if (o > bv) { bv = o; best = b; } }
  return [best, bv];
}

const where = $('#where'), bar = $('#prog i'); let lastIn = '', lastWhere = '';
let sh = [0, 0, .8, .4], prev = performance.now(), slow = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame); if (!on) { prev = now; return; } const raw = now - prev, dt = Math.min(.05, raw / 1000); prev = now;
  const y = scrollY; if (Math.abs(y - sy) > H * 2.5) sy = y - Math.sign(y - sy) * H * .35; sy = reduced ? y : lerp(sy, y, 1 - Math.exp(-dt * 7)); if (Math.abs(sy - y) < .3) sy = y;
  const [b, v] = texts(); const mid = y + H * .5, cov = sheetBox.find(s => y >= s.a - 60 && y <= s.b - 60), full = sheetBox.some(s => y >= s.a && y + H <= s.b);
  document.body.classList.toggle('onsheet', !!cov && !cov.dark); document.body.classList.toggle('ondark', !!cov && cov.dark); bar.style.transform = `scaleX(${clamp(y / (document.documentElement.scrollHeight - H))})`;
  for (const q of beats) if (q.ov || q.ovN) { if (q.ov && q.ov !== q.ovG) { q.ovC = q.ovN > .001 ? mix(q.cam, q.ovC, ease(q.ovN)) : { ...q.cam }; q.ovA = q.ovC; q.ovG = q.ov; q.ovN = 1; q.ovT = 0; } if (q.ov) { q.ovT = Math.min(1, q.ovT + dt / (reduced ? .01 : 1.8)); q.ovC = mix(q.ovA, q.ov, ease(q.ovT)); } else q.ovN = Math.max(0, q.ovN - dt / 1.2), q.ovG = null; }
  for (const q of beats) if (q.inf !== undefined) q.infN = lerp(q.infN ?? 1, q.inf, 1 - Math.exp(-dt * 3.5));
  const S = state(sy), key = S.p > .5 ? S.b.key : S.a.key; const rm = rooms.find(r => r.key === key);
  if (key !== lastKey) { lastKey = key; still.style.backgroundImage = `url(art/${key}-s.webp)`; pinBox.style.setProperty('--a', rm.el.style.getPropertyValue('--a')); $('#prog').style.setProperty('--a', rm.el.style.getPropertyValue('--a')); stream(key); }
  const w = cov ? (cov.el.id === 'practice' ? 'The practice room' : cov.el.id === 'hall' ? 'The Combat Manual' : '') : cur < 3 && !S.b ? '' : rm.el.getAttribute('aria-label').split(':')[0]; if (w !== lastWhere) where.textContent = lastWhere = w;
  const nb = b && v > .6 ? b : null; if (nb !== active) { if (active && active.leave) active.leave(); active = nb; if (nb && nb.enter) nb.enter(); }
  if (!world || full) return;
  const [ba, bb, t] = S.sh, sa = shade(ba), sb = shade(bb), k = smooth(.3, .7, t); sh = sa.map((q, i) => lerp(q, sb[i], k));
  const ok = world.render(dt, S.a, S.b, S.p, 1, sh); canvas.classList.toggle('on', ok); drawPins(b, v, S.b ? '' : S.a.key);
  if (raw < 200) { frames++; slow += raw; if (frames === 90) { if (slow / 90 > 30 && (world.scale || 1) > .55) { world.scale = (world.scale || 1) * .78; world.resize(); } frames = slow = 0; } }
}

/* going places */
export function go(id) { const el = document.getElementById(id); if (!el) return; const y = el.getBoundingClientRect().top + scrollY; scrollTo({ top: y, behavior: 'instant' }); el.focus?.({ preventScroll: true }); }
document.addEventListener('click', e => { const a = e.target.closest('[data-go]'); if (a) { e.preventDefault(); $('#menu').close(); go(a.dataset.go); return; } const r = e.target.closest('[data-read]'); if (r) { openRead(r.dataset.read); return; } if (e.target.closest('[data-close]')) e.target.closest('dialog').close(); else if (e.target.tagName === 'DIALOG') e.target.close(); });
const lock = v => document.documentElement.style.overflow = v ? 'hidden' : '';
$$('dialog').forEach(d => d.addEventListener('close', () => { lock(0); on = !document.hidden; }));
$('#open').addEventListener('click', () => { $('#menu').showModal(); lock(1); on = false; });
let lib; const getJ = f => fetch('data/' + f).then(r => { if (!r.ok) throw new Error(f); return r.json(); });
async function openRead(id) { const d = $('#reader'); try { lib = lib || await getJ('read.json'); } catch { $('#rh').textContent = 'This page did not load'; $('#rb').textContent = 'Check your connection, close this and try again.'; d.showModal(); return; } const t = lib[id]; $('#rs').textContent = t.src; $('#rh').textContent = t.t; $('#rsub').textContent = t.sub || ''; $('#rb').innerHTML = t.h; d.showModal(); d.scrollTop = 0; lock(1); on = false; }
document.addEventListener('focusin', e => { const b = beats.find(b => b.el !== e.target && b.el.contains(e.target)); if (b && b.op < .5 && e.target.matches(':focus-visible') && !b.flow) scrollTo({ top: b.hs + 4, behavior: 'instant' }); });
/* music */
const au = $('#audio'), snd = $('#snd'); let fade;
snd.addEventListener('click', async () => { const play = au.paused || snd.getAttribute('aria-pressed') === 'false'; clearInterval(fade); snd.setAttribute('aria-pressed', play); snd.textContent = play ? 'Music on' : 'Music off'; if (play) { au.volume = au.paused ? 0 : au.volume; try { await au.play(); } catch { snd.setAttribute('aria-pressed', false); snd.textContent = 'Music off'; return; } } fade = setInterval(() => { const g = play ? .5 : 0; au.volume = clamp(au.volume + Math.sign(g - au.volume) * .02); if (Math.abs(au.volume - g) < .021) { clearInterval(fade); if (!play) au.pause(); } }, 50); });
/* input */
if (!reduced && matchMedia('(pointer:fine)').matches) addEventListener('pointermove', e => { if (world) { world.mouse.tx = e.clientX / innerWidth * 2 - 1; world.mouse.ty = 1 - e.clientY / innerHeight * 2; } }, { passive: true });
let rw = innerWidth, rt; addEventListener('resize', () => { if (innerWidth === rw && Math.abs(innerHeight - H) < 130 && small()) return; clearTimeout(rt); rt = setTimeout(() => { rw = innerWidth; world && world.resize(); measure(); }, 80); });
document.addEventListener('visibilitychange', () => { on = !document.hidden && !$('dialog[open]'); });
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); canvas.classList.remove('on'); world = null; document.body.classList.add('nogl'); });

mount({ $, $$, beats, world: () => world, setPins, store, reduced, getJ, go, measure });
beats.forEach(b => { if (b.pins) setPins(b, b.pins); });
document.fonts.ready.then(measure); measure(); new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(measure, 60); }).observe($('main'));
addEventListener('load', () => { measure(); if (location.hash.length > 1) go(location.hash.slice(1)); });
requestAnimationFrame(frame);
window.__doi = { snap: () => { sy = scrollY; }, beats, go, state: () => state(sy), world: () => world };

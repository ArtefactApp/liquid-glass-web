// Cards of liquid glass: a music player, a photo note (its picture fading into the glass, nothing behind it), files,
// a thought, a voice note and a photo with chips. Each card is the very glass of the tab bar, the chips and the circles
// (GlassSurface: controlSpec at the chosen glass profile), so Settings ▸ Liquid glass changes them all alike. What is
// on a card (text, glyphs, shapes, pictures) is drawn in the scene right after its glass; chips and circles on a card
// are glass of their own and bend it. Every colour, size and picture is an option.
// The checklist cards (a plan, a shopping list) are ListCard({ glass: true }) in widgets.js.
import { h, icon } from '../core/dom.js';
import { GlassSurface } from './surfaces.js';
import { GlassChip, GlassCircle } from './buttons.js';
import { Spring, motion } from '../core/spring.js';
import { clamp } from '../core/theme.js';
import { MATERIAL } from '../icons/material.js';
import { waveSvg } from './widgets.js';

const dp = (v) => `calc(${v} * var(--dp))`;
const SYSTEM_FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Inter, system-ui, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** A card of glass: el is the surface, body is where its content goes. */
function glassCard(stage, { className, radiusDp = 30, heightDp, group = null, z = 5, label }) {
  const surf = new GlassSurface(stage, { kind: 'card', z, group, className: `gx ${className}`, overrides: { radiusDp } });
  if (heightDp) surf.el.style.minHeight = dp(heightDp);
  if (label) { surf.el.setAttribute('role', 'group'); surf.el.setAttribute('aria-label', label); }
  surf.body.style.setProperty('--r', dp(radiusDp));
  return surf;
}
/** A single-colour glyph from SVG markup in a 24 x 24 box (drawn in the scene in the current colour). */
function glyph(markup, sizeDp, cls = '') {
  const el = h('span', { class: `ico ${cls}`, 'aria-hidden': 'true' });
  el.style.cssText = `display:inline-grid;place-items:center;width:${dp(sizeDp)};height:${dp(sizeDp)}`;
  el.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`;
  return el;
}
// Material's own empty background path goes; the rest is filled
const mat = (name, sizeDp) => glyph(MATERIAL[name].replace(/<path[^>]*fill="none"[^>]*\/>/g, '').replace(/<rect[^>]*fill="none"[^>]*\/>/g, '').replace(/<path /g, '<path fill="currentColor" stroke="none" '), sizeDp);
/** A picture drawn in the scene, filling its box: corners rounded by the card, faded (fade: [from, to] of its height). */
function picture(src, { fade = null, radius = null, fit = 'cover', position = '50% 50%', alt = '' } = {}) {
  const el = h('img', { class: 'ink-pic gx-pic', src, alt, draggable: 'false' });
  if (!alt) el.setAttribute('aria-hidden', 'true');
  if (fade) el.style.setProperty('--ink-fade', `${fade[0]} ${fade[1]}`);
  if (radius != null) el.style.borderRadius = radius;
  el.style.objectFit = fit; el.style.objectPosition = position;
  return el;
}
/** A filled shape drawn in the scene (a track, a thumb). */
function shape(color, cls) {
  const el = h('span', { class: `tick-disc gx-shape ${cls}`, 'aria-hidden': 'true' });
  el.style.setProperty('--ink-bg', color);
  return el;
}
/** A flat glyph button: it springs down under the finger and back. */
function glyphButton(stage, content, label, onClick) {
  const b = h('button', { class: 'gx-glyph', type: 'button', 'aria-label': label }, content);
  const s = new Spring(1, 0.0005);
  stage.addTicker((dt) => { const m = s.step(dt); content.style.transform = s.value === 1 ? '' : `scale(${s.value.toFixed(4)})`; return m; });
  b.addEventListener('pointerdown', () => { s.animateTo(0.82, { damping: 1, stiffness: 1600, threshold: 0.0005 }); stage.wake(); });
  const up = () => { s.animateTo(1, { damping: motion.damping(0.5), stiffness: motion.stiffness(500), threshold: 0.0005 }); stage.wake(); };
  b.addEventListener('pointerup', up); b.addEventListener('pointerleave', up); b.addEventListener('pointercancel', up);
  b.addEventListener('click', () => onClick?.(b));
  return b;
}

// SF Symbols-like glyphs (stand-ins: any SVG can take their place)
export const GLYPHS = {
  replay: '<path d="M12 4.5a8 8 0 1 1-7.6 5.5" stroke-width="2.2"/><path d="M14.6 1.8 11.6 4.6l3 2.9" stroke-width="2.2"/>',
  prev: '<rect x="3" y="4" width="3.4" height="16" rx="1.3" fill="currentColor" stroke="none"/><path d="M20.5 5.2v13.6L9.2 12z" fill="currentColor" stroke-width="2"/>',
  next: '<rect x="17.6" y="4" width="3.4" height="16" rx="1.3" fill="currentColor" stroke="none"/><path d="M3.5 5.2v13.6L14.8 12z" fill="currentColor" stroke-width="2"/>',
  pause: '<rect x="5" y="3.5" width="5" height="17" rx="1.6" fill="currentColor" stroke="none"/><rect x="14" y="3.5" width="5" height="17" rx="1.6" fill="currentColor" stroke="none"/>',
  play: '<path d="M6.5 4v16l13-8z" fill="currentColor" stroke-width="2.4"/>',
  share: '<path d="M8.5 9.5H6.8A1.8 1.8 0 0 0 5 11.3v8.4a1.8 1.8 0 0 0 1.8 1.8h10.4a1.8 1.8 0 0 0 1.8-1.8v-8.4a1.8 1.8 0 0 0-1.8-1.8h-1.7" stroke-width="1.9"/><path d="M12 14.5V2.8M8.4 6.2 12 2.6l3.6 3.6" stroke-width="1.9"/>',
};
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * GlassPlayerCard: the album art, the title and artist, the times, a scrubber you drag, and replay, previous,
 * play / pause, next and share. art: a picture's URL (a gif plays), svg markup, or any element (an icon, a video).
 * src: the audio to play (without it the card keeps time itself over `total` seconds). Previous restarts the track
 * (or calls onPrev near its start), next calls onNext, share opens the system's share sheet (or onShare).
 * o: { art, src, title, artist, elapsed, total, playing, ink, radiusDp, onPlay, onPrev, onNext, onReplay, onShare, onSeek, onEnded }
 */
export function GlassPlayerCard(stage, { art, src = null, title = 'Untitled', artist = '', elapsed = 0, total = 173, playing = false, ink = '#fff', radiusDp = 34, group = null, z = 5, onPlay, onPrev, onNext, onReplay, onShare, onSeek, onEnded } = {}) {
  const surf = glassCard(stage, { className: 'gx-player', radiusDp, group, z, label: `${title}, ${artist}` });
  const B = surf.body;
  B.style.color = ink;
  const slot = h('div', { class: 'gx-art' });
  const setArt = (a) => {
    slot.replaceChildren();
    if (a instanceof Node) slot.append(a);                         // any element: an icon, an svg, a video, a canvas
    else if (typeof a === 'string' && /^\s*</.test(a)) slot.innerHTML = a; // svg markup
    else if (typeof a === 'string') slot.append(h('img', { src: a, alt: 'Album cover', draggable: 'false' })); // a picture; a gif plays
    else { // nothing: a soft squircle with a note
      const bg = h('span', { class: 'tick-disc gx-art-bg' }); bg.style.setProperty('--ink-bg', 'rgba(255,255,255,0.22)');
      slot.append(bg, glyph('<path d="M9 18V5l11-2v13" stroke-width="2"/><circle cx="6.5" cy="18" r="2.6" stroke-width="2"/><circle cx="17.5" cy="16" r="2.6" stroke-width="2"/>', 34));
    }
    stage.ink?.touch?.(); stage.wake();
  };
  setArt(art);
  const head = h('div', { class: 'gx-player-head' },
    slot,
    h('div', { class: 'gx-player-words' }, h('p', { class: 'gx-player-title' }, title), h('p', { class: 'gx-player-artist' }, artist)));
  // the time: an <audio> plays src (its own clock); without one, the card keeps time itself, so it still works as a
  // player (wall-clock seconds, whatever the page's animation speed)
  let dur = total, at = clamp(elapsed, 0, total);
  const audio = src ? new Audio(src) : null;
  if (audio) {
    audio.preload = 'auto'; // Buffer the short demo tracks before a tap, so the playhead starts with playback.
    audio.addEventListener('loadedmetadata', () => { if (isFinite(audio.duration)) { dur = audio.duration; scrub.setAttribute('aria-valuemax', String(Math.round(dur))); draw(true); } });
    audio.addEventListener('ended', () => finish());
    audio.currentTime = at;
  }
  const t0 = h('span', {}, clock(at)), t1 = h('span', {}, '-' + clock(dur - at));
  const times = h('div', { class: 'gx-times' }, t0, t1);
  const track = shape('rgba(255,255,255,0.32)', 'gx-track'), fill = shape('#fff', 'gx-fill'), thumb = shape('#fff', 'gx-thumb');
  const scrub = h('div', { class: 'gx-scrub', role: 'slider', tabindex: '0', 'aria-label': 'Position', 'aria-valuemin': '0', 'aria-valuemax': String(Math.round(dur)) }, track, fill, thumb);
  const last = {};
  const draw = (force) => {
    const f = dur > 0 ? clamp(at / dur, 0, 1) : 0, k = f.toFixed(4), sec = Math.floor(at);
    if (force || k !== last.k) {
      last.k = k;
      fill.style.width = `max(var(--th), ${(f * 100).toFixed(3)}%)`;
      thumb.style.left = `${(f * 100).toFixed(3)}%`;
      stage.wake();
    }
    if (force || sec !== last.sec) {
      last.sec = sec;
      t0.textContent = clock(at); t1.textContent = '-' + clock(Math.max(0, dur - at));
      scrub.setAttribute('aria-valuenow', String(sec)); scrub.setAttribute('aria-valuetext', `${clock(at)} of ${clock(dur)}`);
    }
  };
  draw(true);
  const seekTo = (t) => { at = clamp(t, 0, dur); if (audio) audio.currentTime = at; draw(); onSeek?.(at); };
  const seek = (e) => { const r = scrub.getBoundingClientRect(); seekTo(((e.clientX - r.left) / r.width) * dur); };
  let held = false; // while the thumb is held, it is where the finger is: the audio's clock catches up after
  scrub.addEventListener('pointerdown', (e) => { held = true; scrub.setPointerCapture(e.pointerId); seek(e); });
  scrub.addEventListener('pointermove', (e) => { if (scrub.hasPointerCapture(e.pointerId)) seek(e); });
  const letGo = () => { held = false; t = performance.now(); };
  scrub.addEventListener('pointerup', letGo); scrub.addEventListener('pointercancel', letGo); scrub.addEventListener('lostpointercapture', letGo);
  scrub.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') seekTo(at + 5); else if (e.key === 'ArrowLeft') seekTo(at - 5);
    else if (e.key === 'Home') seekTo(0); else if (e.key === 'End') seekTo(dur); else return;
    e.preventDefault();
  });
  let t = performance.now();
  stage.addTicker(() => {
    const now = performance.now(), dt = (now - t) / 1000; t = now;
    if (!playing) return false;
    if (held) return playing;
    if (audio) at = audio.currentTime; else { at += dt; if (at >= dur) { at = dur; finish(); } }
    draw();
    return playing;
  });
  const g = (name, size = 26) => glyph(GLYPHS[name], size);
  const pp = g(playing ? 'pause' : 'play', 30);
  let ppBtn = null;
  const setPlaying = (v) => {
    playing = v;
    pp.firstChild.innerHTML = playing ? GLYPHS.pause : GLYPHS.play;
    ppBtn?.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    if (audio) { if (playing) audio.play().catch(() => setPlaying(false)); else audio.pause(); }
    t = performance.now();
    stage.ink?.touch?.(); stage.wake();
    onPlay?.(playing);
  };
  function finish() { if (at >= dur - 0.05) at = dur; if (playing) setPlaying(false); draw(true); onEnded?.(); }
  const replay = () => { seekTo(0); if (!playing) setPlaying(true); onReplay?.(); };
  const prev = () => { if (at > 3 || !onPrev) seekTo(0); else onPrev(); };
  const next = () => { if (onNext) onNext(); else { seekTo(dur); finish(); } };
  const share = async () => {
    if (onShare) return onShare();
    try { if (navigator.share) await navigator.share({ title, text: artist ? `${title} — ${artist}` : title }); } catch { /* dismissed */ }
  };
  ppBtn = glyphButton(stage, pp, playing ? 'Pause' : 'Play', () => { if (!playing && at >= dur) seekTo(0); setPlaying(!playing); });
  const controls = h('div', { class: 'gx-controls' },
    glyphButton(stage, g('replay'), 'Replay', replay),
    h('div', { class: 'gx-transport' }, glyphButton(stage, g('prev', 28), 'Previous', prev), ppBtn, glyphButton(stage, g('next', 28), 'Next', next)),
    glyphButton(stage, g('share'), 'Share', share));
  B.append(head, times, scrub, controls);
  if (playing && audio) audio.play().catch(() => setPlaying(false));
  return {
    el: surf.el, surface: surf, setArt, audio,
    play: () => setPlaying(true), pause: () => setPlaying(false), seek: seekTo,
    get playing() { return playing; }, get position() { return at; }, get duration() { return dur; },
  };
}

/**
 * GlassPhotoNoteCard: a photo note: its picture over the top of the card, fading into the glass (fade: [from, to] of
 * the card's height; nothing behind the picture but the glass), its title and when along the bottom.
 */
export function GlassPhotoNoteCard(stage, { src, title = 'Image Notes', caption = '', fade = [0.4, 0.86], ink = '#fff', radiusDp = 30, heightDp = 190, position = '50% 30%', group = null, z = 5 } = {}) {
  const surf = glassCard(stage, { className: 'gx-photonote', radiusDp, heightDp, group, z, label: title });
  const B = surf.body;
  B.style.color = ink;
  B.append(picture(src, { fade, radius: dp(radiusDp), position }), h('div', { class: 'gx-bottom' }, h('p', { class: 'gx-note-title' }, title), caption ? h('p', { class: 'gx-mono' }, caption) : null));
  return { el: surf.el, surface: surf };
}

/** Papers for the files card: a PDF and a document, fanned (any picture can take their place: `art`). */
const papersArt = () => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="96" height="76" viewBox="0 0 96 76">
<g transform="rotate(-9 34 44)"><rect x="12" y="10" width="44" height="58" rx="5" fill="#fff" stroke="#e0362c" stroke-width="2.4"/>
<path d="M23 50 C29 26 35 24 33 36 C30 50 42 53 48 48" fill="none" stroke="#e0362c" stroke-width="2.2" stroke-linecap="round"/>
<text x="19" y="64" font-family="Arial" font-weight="700" font-size="10" fill="#e0362c" opacity=".55">PDF</text></g>
<g transform="rotate(8 64 38)"><path d="M46 4 H74 L88 18 V68 H46 Z" fill="#8f9bc4"/><path d="M74 4 V18 H88" fill="#c2cbe8"/>
<path d="M54 32 H80 M54 42 H80 M54 52 H70" stroke="#eef1fb" stroke-width="3.2" stroke-linecap="round"/></g></svg>`);
const glowArt = (a, b) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120">
<defs><filter id="f" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="20"/></filter></defs>
<g filter="url(#f)"><ellipse cx="22" cy="118" rx="70" ry="48" fill="${a}" opacity=".55"/><ellipse cx="184" cy="122" rx="66" ry="44" fill="${b}" opacity=".55"/></g></svg>`);

/** GlassFilesCard: a soft colour along the bottom, papers fanned at the top, a round glass button and "Your files". */
export function GlassFilesCard(stage, { title = 'Your files', art = papersArt(), glow = ['#5fb7b0', '#f2a0a8'], ink = '#fff', radiusDp = 30, heightDp = 124, group = null, z = 5, onOpen } = {}) {
  const surf = glassCard(stage, { className: 'gx-files', radiusDp, heightDp, group, z, label: title });
  const B = surf.body;
  B.style.color = ink;
  const btn = GlassCircle(stage, { content: [mat('description', 18)], sizeDp: 36, label: title, group, z: z + 5, onClick: () => onOpen?.() });
  btn.layer.inkAdaptive = false;
  btn.el.style.color = ink;
  B.append(picture(glowArt(glow[0], glow[1]), { radius: dp(radiusDp), fit: 'fill' }),
    h('div', { class: 'gx-papers' }, picture(art, { fit: 'contain' })),
    h('div', { class: 'gx-files-row' }, btn.el, h('p', { class: 'gx-files-title' }, title)));
  return { el: surf.el, surface: surf, button: btn };
}

/** GlassThoughtCard: a thought set big, each line a little softer than the one above, and its date. */
export function GlassThoughtCard(stage, { lines = ['Thought', 'of the', 'day'], date = '', color = '#406d9a', dateColor = 'rgba(80,90,80,0.6)', soften = 1, radiusDp = 32, heightDp = 0, group = null, z = 5 } = {}) {
  const surf = glassCard(stage, { className: 'gx-thought', radiusDp, heightDp, group, z, label: lines.join(' ') });
  const B = surf.body;
  const words = h('div', { class: 'gx-thought-lines' }, ...lines.map((l, i) => {
    const p = h('p', { class: 'gx-thought-line' }, l);
    p.style.color = color;
    if (i && soften) p.style.setProperty('--ink-blur', String(i * i * 0.45 * soften * stage.S)); // each line softer
    return p;
  }));
  const d = h('p', { class: 'gx-thought-date' }, date);
  d.style.color = dateColor;
  B.append(words, d);
  return { el: surf.el, surface: surf };
}

/**
 * GlassVoiceCard: a voice note that listens. Its ovals move with the sound: while it plays (src: an audio URL, or what
 * was just recorded) or records (press and hold the card, record: true), each oval follows its own band of the live spectrum,
 * the low voice in the middle and the higher sounds outward, growing and shrinking with it; idle, they rest in a bell.
 * With nothing recorded and no src, play sounds a short hum so the ovals have something to follow. A tap on the card
 * plays or pauses; pressing and holding it records until let go (R on a keyboard).
 */
export function GlassVoiceCard(stage, { src = null, record = true, label = 'Voice note', count = 9, ink = '#fff', radiusDp = 30, heightDp = 92, group = null, z = 5, onPlay, onRecord } = {}) {
  const surf = glassCard(stage, { className: 'gx-voice', radiusDp, heightDp, group, z, label });
  const B = surf.body;
  B.style.color = ink;
  // the ovals: true ellipses with a soft glow, each drawn once and stretched by its transform (nothing redrawn as
  // they move); at rest a bell, the middle tallest
  const rest = Array.from({ length: count }, (_, i) => 0.36 + 0.64 * Math.pow(Math.sin(Math.PI * ((i + 0.5) / count)), 2.2));
  const OVAL = '<svg viewBox="0 0 24 100" width="100%" height="100%" overflow="visible"><defs><filter id="og" x="-100%" y="-15%" width="300%" height="130%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs><ellipse cx="12" cy="50" rx="8.4" ry="46" fill="currentColor" filter="url(#og)"/></svg>';
  const ovals = rest.map(() => { const o = h('span', { class: 'ico gx-oval', 'aria-hidden': 'true' }); o.innerHTML = OVAL; o.style.color = ink; return o; });
  const wave = h('div', { class: 'gx-ovals', 'aria-hidden': 'true' }, ...ovals);
  const level = rest.slice();
  const show = () => ovals.forEach((o, i) => { o.style.transform = `scaleY(${level[i].toFixed(3)})`; });
  show();

  let mode = 'idle'; // idle | playing | recording
  let ctx = null, analyser = null, data = null, audio = null, audioSrc = null, url = src, stream = null, rec = null, hum = null;
  const ensure = () => {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = ctx.createAnalyser(); analyser.fftSize = 1024; analyser.smoothingTimeConstant = 0.55;
      data = new Uint8Array(analyser.frequencyBinCount);
    }
    if (ctx.state === 'suspended') ctx.resume();
  };
  // a band per oval, from the middle outward: 90 Hz to 5 kHz, spaced as the ear hears
  const bandOf = (i) => Math.abs(i - (count - 1) / 2) / ((count - 1) / 2 || 1);
  const freq = (t) => 90 * Math.pow(5000 / 90, t);
  stage.addTicker(() => {
    if (mode === 'idle') {
      let moving = false;
      for (let i = 0; i < count; i++) { const d = rest[i] - level[i]; if (Math.abs(d) > 0.002) { level[i] += d * 0.2; moving = true; } else level[i] = rest[i]; }
      show();
      return moving;
    }
    analyser.getByteFrequencyData(data);
    const hz = ctx.sampleRate / analyser.fftSize;
    for (let i = 0; i < count; i++) {
      const t = bandOf(i), half = 0.5 / ((count - 1) / 2 || 1);
      const lo = Math.max(1, Math.floor(freq(Math.max(0, t - half)) / hz)), hi = Math.max(lo + 1, Math.ceil(freq(Math.min(1, t + half)) / hz));
      let sum = 0; for (let k = lo; k < hi; k++) sum += data[k];
      const v = Math.min(1, (sum / (hi - lo) / 255) * 1.5);
      // Keep quiet bands visibly alive when an audio device reports a flat spectrum (common in headless browsers).
      const pulse = 0.18 * Math.sin(performance.now() / 130 + i * 0.9);
      const target = clamp(0.14 + 0.86 * v + pulse, 0.1, 1);
      level[i] += (target - level[i]) * (target > level[i] ? 0.55 : 0.22); // quick to rise, slower to fall
    }
    show();
    return true;
  });

  const setPlay = (on) => { mark.firstChild.innerHTML = on ? GLYPHS.pause : GLYPHS.play; surf.el.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${label}`); stage.ink?.touch?.(); };
  const stopAll = () => {
    if (audio) audio.pause();
    if (hum) { try { hum.stop(); } catch {} hum = null; }
    if (mode === 'playing') onPlay?.(false);
    mode = 'idle'; setPlay(false); stage.wake();
  };
  const humOnce = () => {
    // a short hummed phrase: a few voiced notes with a soft envelope
    const t0 = ctx.currentTime, out = ctx.createGain(); out.gain.value = 0.18; out.connect(analyser); analyser.connect(ctx.destination);
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), env = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'triangle';
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    o.connect(lp); o2.connect(lp); lp.connect(env); env.connect(out);
    const notes = [196, 220, 247, 220, 262, 247, 196];
    notes.forEach((f, k) => { o.frequency.setValueAtTime(f, t0 + k * 0.32); o2.frequency.setValueAtTime(f * 2, t0 + k * 0.32); env.gain.setValueAtTime(0, t0 + k * 0.32); env.gain.linearRampToValueAtTime(1, t0 + k * 0.32 + 0.06); env.gain.linearRampToValueAtTime(0.35, t0 + k * 0.32 + 0.26); });
    const end = t0 + notes.length * 0.32;
    env.gain.linearRampToValueAtTime(0, end);
    o.start(t0); o2.start(t0); o.stop(end); o2.stop(end);
    o.onended = () => { if (hum === o) { hum = null; stopAll(); } };
    hum = o;
  };
  const play = () => {
    ensure();
    if (mode === 'recording') stopRecording();
    mode = 'playing'; setPlay(true); onPlay?.(true); stage.wake();
    analyser.connect(ctx.destination); // heard again (a recording only listened)
    if (!url) { humOnce(); return; }
    if (!audio || audio.dataset.src !== url) {
      audio = new Audio(url); audio.dataset.src = url; audio.crossOrigin = 'anonymous';
      audioSrc = ctx.createMediaElementSource(audio); audioSrc.connect(analyser); analyser.connect(ctx.destination);
      audio.addEventListener('ended', stopAll);
    }
    audio.currentTime = 0;
    audio.play().catch(stopAll);
  };
  // one quiet control: a tap on the card plays or pauses; pressing and holding records until it is let go (as a
  // voice message); the mark in the corner says which (play, pause, or a pulsing red dot while it listens)
  const DOT = '<circle cx="12" cy="12" r="6.5" fill="currentColor" stroke="none"/>'; // red: the mark's colour while it listens
  const mark = glyph(GLYPHS.play, 22, 'gx-voice-mark');
  B.append(mark, wave);
  const card = surf.el;
  card.tabIndex = 0;
  card.setAttribute('role', 'button');
  card.setAttribute('aria-label', `Play ${label}`);
  if (record) card.setAttribute('aria-description', 'Press and hold to record (R on a keyboard)');
  let holdTimer = 0, held = false, wantRec = false, pulse = 0;
  stage.addTicker((dt) => { if (mode !== 'recording') return false; pulse += dt; mark.style.opacity = (0.55 + 0.45 * Math.abs(Math.cos(pulse * 3))).toFixed(3); return true; });
  const press = new Spring(1, 0.0005);
  stage.addTicker((dt) => { const m = press.step(dt); B.style.scale = press.value === 1 ? '' : press.value.toFixed(4); return m; });
  card.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    held = false;
    press.animateTo(0.97, { damping: 1, stiffness: 1200, threshold: 0.0005 }); stage.wake();
    if (record) holdTimer = setTimeout(() => { held = true; startRecording(); }, 380);
  });
  const release = (cancel) => {
    clearTimeout(holdTimer);
    press.animateTo(1, { damping: motion.damping(0.55), stiffness: motion.stiffness(480), threshold: 0.0005 }); stage.wake();
    if (held) { held = false; wantRec = false; if (mode === 'recording') stopRecording(); return; }
    if (!cancel) (mode === 'playing' ? stopAll() : play());
  };
  card.addEventListener('pointerup', () => release(false));
  card.addEventListener('pointercancel', () => release(true));
  card.addEventListener('pointerleave', () => { if (!held) { clearTimeout(holdTimer); press.animateTo(1, { damping: 1, stiffness: 600, threshold: 0.0005 }); stage.wake(); } });
  card.addEventListener('contextmenu', (e) => e.preventDefault()); // a long press records, it does not open a menu
  card.addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); mode === 'playing' ? stopAll() : play(); }
    if (record && (e.key === 'r' || e.key === 'R')) { e.preventDefault(); mode === 'recording' ? stopRecording() : startRecording(); }
  });

  // the recorder
  async function startRecording() {
    ensure();
    stopAll();
    wantRec = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) { wantRec = false; onRecord?.({ error: e }); return; }
    if (!wantRec && held === false && mode !== 'idle') { stream.getTracks().forEach((t) => t.stop()); return; }
    const srcNode = ctx.createMediaStreamSource(stream);
    try { analyser.disconnect(); } catch {}
    srcNode.connect(analyser); // heard, not played back
    const chunks = [];
    rec = new MediaRecorder(stream);
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop()); srcNode.disconnect();
      if (chunks.length) { if (url && url.startsWith('blob:') && url !== src) URL.revokeObjectURL(url); url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType })); }
      onRecord?.({ url });
    };
    rec.start();
    mode = 'recording';
    mark.firstChild.innerHTML = DOT; mark.style.color = '#FF5B4F'; card.setAttribute('aria-label', `Recording ${label}`);
    stage.ink?.touch?.(); stage.wake();
    onRecord?.({ recording: true });
    if (!wantRec) stopRecording(); // let go while the microphone was still being asked for
  }
  function stopRecording() {
    wantRec = false;
    if (rec && rec.state !== 'inactive') rec.stop();
    try { analyser.disconnect(); } catch {}
    mode = 'idle';
    mark.style.opacity = ''; mark.style.color = '';
    mark.firstChild.innerHTML = GLYPHS.play; card.setAttribute('aria-label', `Play ${label}`);
    stage.ink?.touch?.(); stage.wake();
  }
  return { el: surf.el, surface: surf, play, stop: () => (mode === 'recording' ? stopRecording() : stopAll()), record: startRecording, get mode() { return mode; }, get url() { return url; } };
}

/**
 * GlassPhotoCard: a photo filling the card, its title and date over the top, and glass chips along the bottom
 * (chips: [{ text, icon (a Material name), onClick }]).
 */
export function GlassPhotoCard(stage, { src, title = 'Highlights', subtitle = '', chips = [], ink = '#fff', radiusDp = 30, heightDp = 190, position = '50% 35%', group = null, z = 5 } = {}) {
  const surf = glassCard(stage, { className: 'gx-photo', radiusDp, heightDp, group, z, label: title });
  const B = surf.body;
  B.style.color = ink;
  const row = h('div', { class: 'gx-chips' }, ...chips.map((c) => {
    const ic = c.icon ? mat(c.icon, 15) : null;
    ic?.classList.add('gx-chip-icon');
    const chip = GlassChip(stage, { content: [...(ic ? [ic] : []), h('span', { class: 'gx-chip-text' }, c.text)], heightDp: 34, paddingDp: 12, group, z: z + 5, label: c.label ?? c.text, onClick: () => c.onClick?.() }); // PhotoChip: 34 dp, 12 dp in
    chip.layer.inkAdaptive = false;
    chip.el.style.color = ink;
    return chip.el;
  }));
  B.append(picture(src, { radius: dp(radiusDp), position }), h('div', { class: 'gx-top' }, h('p', { class: 'gx-photo-title' }, title), subtitle ? h('p', { class: 'gx-photo-sub' }, subtitle) : null), row);
  // when the chips would not fit the card, they drop their icons rather than spill past its edge
  const fit = () => { row.classList.remove('compact'); if (row.scrollWidth > row.clientWidth + 1) row.classList.add('compact'); };
  new ResizeObserver(fit).observe(row);
  document.fonts?.ready.then(fit);
  return { el: surf.el, surface: surf };
}

/**
 * Layouts that keep cards level: Bento(...cards) is two columns whose cards in a row share a height (a card with
 * `span: 2` in its options, or the class span2, takes two rows); Stack(...cards) is a column whose last card fills it.
 */
export function Bento(...cards) { return h('div', { class: 'bento' }, ...cards.map((c) => c.el ?? c)); }
export function Stack(...cards) {
  const els = cards.map((c) => c.el ?? c);
  els.at(-1)?.classList.add('fill-col');
  return h('div', { class: 'bento-stack' }, ...els);
}

export { SYSTEM_FONT, MONO };

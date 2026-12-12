// Tiny DOM helpers for the components.
import { ICONS, BACK_ARROW } from '../icons/lucide.js';

/** h('div', { class: 'x', onclick }, child, 'text') */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') { for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) {
    if (kid === undefined || kid === null || kid === false) continue;
    el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

const NS = 'http://www.w3.org/2000/svg';

/** A Lucide icon at size dp (stroke 2, round caps, currentColor). */
export function icon(name, sizeDp = 20) {
  const wrap = document.createElement('span');
  wrap.className = 'ico';
  wrap.style.cssText = `display:inline-grid;place-items:center;width:calc(${sizeDp} * var(--dp));height:calc(${sizeDp} * var(--dp))`;
  wrap.innerHTML = `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return wrap;
}

/** The app's Back arrow (filled Material path). */
export function backArrow(sizeDp = 16) {
  const wrap = document.createElement('span');
  wrap.className = 'ico';
  wrap.style.cssText = `display:inline-grid;place-items:center;width:calc(${sizeDp} * var(--dp));height:calc(${sizeDp} * var(--dp))`;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', BACK_ARROW);
  p.setAttribute('fill', 'currentColor');
  svg.append(p);
  wrap.append(svg);
  return wrap;
}

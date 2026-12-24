/* Gráfico de línea en SVG con cursor y tooltip. pts: [{v, label}] */
window.lineChart = function (box, pts, opt) {
  'use strict';
  opt = opt || {};
  const fmt = opt.fmt || (v => String(Math.round(v)));
  box.textContent = ''; box.classList.add('chart');
  if (pts.length < 2) {
    const p = document.createElement('p'); p.className = 'empty';
    p.textContent = opt.empty || 'Juega al menos dos partidas para ver la evolución.';
    box.append(p); return;
  }
  const W = Math.max(260, box.clientWidth), H = opt.h || 220, L = 52, R = 14, T = 14, B = 26;
  let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
  const pad = (hi - lo || hi || 1) * 0.15; lo = Math.max(0, lo - pad); hi += pad;
  const raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = i => L + i / (pts.length - 1) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const NS = 'http://www.w3.org/2000/svg';
  const el = (n, a, parent, txt) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (txt !== undefined) e.textContent = txt; parent.append(e); return e; };
  const s = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': opt.title || 'Evolución' }, box);
  for (let v = lo; v <= hi + step / 2; v += step) {
    el('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: 'grid' }, s);
    el('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, s, step < 1 ? v.toFixed(1) : fmt(v));
  }
  el('text', { x: L, y: H - 6 }, s, pts[0].label);
  el('text', { x: W - R, y: H - 6, 'text-anchor': 'end' }, s, pts[pts.length - 1].label);
  el('polyline', { points: pts.map((p, i) => X(i).toFixed(1) + ',' + Y(p.v).toFixed(1)).join(' '), class: 'line' }, s);
  if (pts.length <= 25) pts.forEach((p, i) => el('circle', { cx: X(i), cy: Y(p.v), r: 3, class: 'pt' }, s));
  el('circle', { cx: X(pts.length - 1), cy: Y(pts[pts.length - 1].v), r: 5, class: 'pt end' }, s);
  const cur = el('line', { y1: T, y2: H - B, class: 'cur', visibility: 'hidden' }, s);
  const dot = el('circle', { r: 5, class: 'pt end', visibility: 'hidden' }, s);
  const tip = document.createElement('div'); tip.className = 'tip'; tip.hidden = true;
  const b = document.createElement('b'), sm = document.createElement('span'); tip.append(b, sm); box.append(tip);
  s.addEventListener('pointermove', e => {
    const r = s.getBoundingClientRect(), i = Core.clamp(Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (pts.length - 1)), 0, pts.length - 1);
    const x = X(i), y = Y(pts[i].v);
    cur.setAttribute('x1', x); cur.setAttribute('x2', x); dot.setAttribute('cx', x); dot.setAttribute('cy', y);
    cur.setAttribute('visibility', 'visible'); dot.setAttribute('visibility', 'visible');
    b.textContent = fmt(pts[i].v) + (opt.unit || ''); sm.textContent = pts[i].label + (pts[i].sub ? ', ' + pts[i].sub : '');
    tip.hidden = false; tip.style.left = Core.clamp(x, 70, W - 70) + 'px'; tip.style.top = Math.max(0, y - 58) + 'px';
  });
  s.addEventListener('pointerleave', () => { tip.hidden = true; cur.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); });
};

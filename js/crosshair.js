/* Dibuja la mira. La usan el editor y la partida, así que lo que ves es lo que juegas. */
window.drawCrosshair = function (canvas, ch, scale) {
  'use strict';
  const dpr = window.devicePixelRatio || 1, k = Math.max(1, Math.round(dpr * (scale || 1)));
  const half = (ch.gap + ch.len + ch.thick + ch.outlineW + 3) * k, size = half * 2;
  canvas.width = canvas.height = size;
  canvas.style.width = canvas.style.height = size / dpr + 'px';
  const c = canvas.getContext('2d'), rects = [];
  // Con grosor par la mira queda centrada en un vértice de píxel; con impar, en un píxel.
  const T = ch.thick * k, L = ch.len * k, G = ch.gap * k, a = half - Math.floor(T / 2), b = a + T;
  if (ch.lines && L) rects.push([a - G - L, a, L, T], [b + G, a, L, T], [a, a - G - L, T, L], [a, b + G, T, L]);
  if (ch.dot) {
    const D = ch.dotSize * k, p = Math.round(a + (T - D) / 2);
    rects.push([p, p, D, D]);
  }
  if (ch.outline) {
    const o = ch.outlineW * k;
    c.fillStyle = '#000';
    for (const r of rects) c.fillRect(r[0] - o, r[1] - o, r[2] + 2 * o, r[3] + 2 * o);
  }
  c.fillStyle = ch.color;
  for (const r of rects) c.fillRect(...r);
};

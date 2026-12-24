/* Motor FPS: cámara, proyección, modos y bucle de juego. */
window.Game = (function () {
  'use strict';
  const { clamp, MODES, DIFFS, degPerCount } = Core;
  const RAD = Math.PI / 180, DEG = 180 / Math.PI, NEAR = 0.05;
  const TAN_V = Math.tan(103 / 2 * RAD) / (16 / 9); // FOV de Valorant: 103° horizontales en 16:9
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const sign = () => (Math.random() < 0.5 ? -1 : 1);

  const canvas = document.getElementById('view');
  const ctx = canvas.getContext('2d', { alpha: false });
  const hud = {}; // elementos del HUD, cacheados con su último texto
  for (const k of ['time', 'score', 'acc', 'streak', 'fps', 'big', 'note']) hud[k] = { el: document.getElementById('hud-' + k), v: null };
  const text = (k, v) => { const h = hud[k]; if (h.v !== v) { h.v = v; h.el.textContent = v; } };

  let S = Core.cleanSettings(null), g = null, onEnd = null, raf = 0, last = 0;
  let W = 0, H = 0, F = 0, sy = 0, cy = 1, sp = 0, cp = 1;
  const keys = { l: false, r: false };

  /* ---------- Sprites ---------- */
  function ball(light, mid, dark) {
    const c = document.createElement('canvas'); c.width = c.height = 192;
    const x = c.getContext('2d'), gr = x.createRadialGradient(70, 62, 8, 96, 96, 96);
    gr.addColorStop(0, light); gr.addColorStop(0.45, mid); gr.addColorStop(1, dark);
    x.fillStyle = gr; x.beginPath(); x.arc(96, 96, 95, 0, 7); x.fill();
    return c;
  }
  const SPR = { red: ball('#ffb3b8', '#ff4655', '#a81e31'), cyan: ball('#d9fffb', '#2fe0d0', '#0d7f79'), white: ball('#ffffff', '#ffffff', '#b9d4ff') };

  function resize() {
    const k = (window.devicePixelRatio || 1) * S.quality;
    W = canvas.width = Math.max(1, Math.round(canvas.clientWidth * k));
    H = canvas.height = Math.max(1, Math.round(canvas.clientHeight * k));
    F = H / 2 / TAN_V;
  }

  /* ---------- Cámara ---------- */
  function setCam() { sy = Math.sin(g.yaw); cy = Math.cos(g.yaw); sp = Math.sin(g.pitch); cp = Math.cos(g.pitch); }
  function toCam(x, y, z) {
    const dx = x - g.px, a = dx * sy + z * cy;
    return [dx * cy - z * sy, y * cp - a * sp, y * sp + a * cp];
  }
  const angTo = (x, y, z) => { const dx = x - g.px; return [Math.atan2(dx, z), Math.atan2(y, Math.hypot(dx, z))]; };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function angDist(yaw, pitch) {
    const d = Math.sin(pitch) * sp + Math.cos(pitch) * cp * Math.cos(yaw - g.yaw);
    return Math.acos(clamp(d, -1, 1));
  }

  function poly(pts, fill) { // recorta contra el plano cercano y rellena
    const cam = pts.map(p => toCam(p[0], p[1], p[2])), o = [];
    for (let i = 0; i < cam.length; i++) {
      const a = cam[i], b = cam[(i + 1) % cam.length], ia = a[2] > NEAR, ib = b[2] > NEAR;
      if (ia) o.push(a);
      if (ia !== ib) { const t = (NEAR - a[2]) / (b[2] - a[2]); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR]); }
    }
    if (o.length < 3) return;
    ctx.fillStyle = fill; ctx.beginPath();
    for (const p of o) ctx.lineTo(W / 2 + F * p[0] / p[2], H / 2 - F * p[1] / p[2]);
    ctx.closePath(); ctx.fill();
  }
  function line(x0, y0, z0, x1, y1, z1) {
    let a = toCam(x0, y0, z0), b = toCam(x1, y1, z1);
    if (a[2] <= NEAR && b[2] <= NEAR) return;
    if (a[2] <= NEAR || b[2] <= NEAR) {
      const t = (NEAR - a[2]) / (b[2] - a[2]), c = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, NEAR];
      if (a[2] <= NEAR) a = c; else b = c;
    }
    ctx.moveTo(W / 2 + F * a[0] / a[2], H / 2 - F * a[1] / a[2]);
    ctx.lineTo(W / 2 + F * b[0] / b[2], H / 2 - F * b[1] / b[2]);
  }
  // Una esfera en perspectiva se proyecta como elipse estirada hacia fuera.
  function sphere(x, y, z, r, spr) {
    const c = toCam(x, y, z), L = Math.hypot(c[0], c[1], c[2]);
    if (L <= r) return;
    const a = Math.asin(r / L), off = Math.hypot(c[0], c[1]), th = Math.atan2(off, c[2]);
    if (th + a > 1.45) return;
    const t0 = Math.tan(th - a), t1 = Math.tan(th + a), sa = r / L, ct = Math.cos(th);
    const A = F * (t1 - t0) / 2, B = F * sa / Math.sqrt(ct * ct - sa * sa), m = F * (t0 + t1) / 2;
    const ux = off > 1e-6 ? c[0] / off : 1, uy = off > 1e-6 ? -c[1] / off : 0;
    ctx.setTransform(ux * A, uy * A, -uy * B, ux * B, W / 2 + ux * m, H / 2 + uy * m);
    ctx.drawImage(spr, -1, -1, 2, 2);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  const BODY = [[-0.07, -0.1], [-0.24, -0.2], [-0.27, -0.75], [-0.17, -0.8], [-0.19, -1.6], [-0.03, -1.6], [0, -0.95],
    [0.03, -1.6], [0.19, -1.6], [0.17, -0.8], [0.27, -0.75], [0.24, -0.2], [0.07, -0.1]];
  function bot(t) {
    const dx = t.x - g.px, d = Math.hypot(dx, t.z), rx = t.z / d, rz = -dx / d, w = t.w;
    poly(BODY.map(p => [t.x + p[0] * w * rx, t.y + p[1], t.z + p[0] * w * rz]), '#7d2a38');
    sphere(t.x, t.y, t.z, t.r, SPR.red);
  }

  function box(b, front, side, top) { // solo las caras que ve el jugador desde el origen
    const [x0, x1, y0, y1, z0, z1] = b;
    if (y1 < 0) poly([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], top);
    if (x0 > 0) poly([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], side);
    if (x1 < 0) poly([[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], side);
    poly([[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], front);
  }

  /* ---------- Intersección del disparo ---------- */
  function rayHit(t, fx, fy, fz) {
    const dx = t.x - g.px, dy = t.y, dz = t.z, p = dx * fx + dy * fy + dz * fz;
    if (p > 0 && dx * dx + dy * dy + dz * dz - p * p < t.r * t.r) return 'head';
    if (t.bot) {
      const d = Math.hypot(dx, dz), nx = dx / d, nz = dz / d, den = fx * nx + fz * nz;
      if (den > 0.01) {
        const k = d / den, side = (fx * k - dx) * nz - (fz * k - dz) * nx, h = fy * k - dy;
        if (Math.abs(side) < 0.25 * t.w && h > -1.6 && h < -0.1) return 'body';
      }
    }
    return null;
  }
  // Distancia desde el ojo (0,0,0) a una caja [x0,x1,y0,y1,z0,z1]; Infinity si no la toca.
  function rayBox(b, fx, fy, fz) {
    let n = 0, f = Infinity; const v = [fx, fy, fz];
    for (let i = 0; i < 3; i++) {
      const d = v[i] || 1e-9, p = b[i * 2] / d, q = b[i * 2 + 1] / d;
      n = Math.max(n, Math.min(p, q)); f = Math.min(f, Math.max(p, q));
    }
    return n <= f && n > 0 ? n : Infinity;
  }
  function cast(yaw, pitch) {
    const c = Math.cos(pitch), fx = Math.sin(yaw) * c, fy = Math.sin(pitch), fz = Math.cos(yaw) * c;
    if (g.wall && fz > 0) { const x = g.px + fx / fz * WALL_Z; if ((x - g.wall.edge) * g.wall.dir < 0) return null; }
    let best = null, bd = g.cover ? rayBox(g.cover, fx, fy, fz) : Infinity;
    for (const t of g.targets) {
      const zone = rayHit(t, fx, fy, fz), d = Math.hypot(t.x - g.px, t.y, t.z);
      if (zone && d < bd) { bd = d; best = { t, zone }; }
    }
    return best;
  }

  /* ---------- Utilidades de modos ---------- */
  function add(t) {
    t.born = g.t; g.targets.push(t); return t;
  }
  const drop = t => { const i = g.targets.indexOf(t); if (i >= 0) g.targets.splice(i, 1); };
  function polar(yaw, pitch, dist, r) {
    return { x: Math.sin(yaw) * Math.cos(pitch) * dist, y: Math.sin(pitch) * dist, z: Math.cos(yaw) * Math.cos(pitch) * dist, r };
  }
  const mkBot = (x, z, y) => ({ bot: true, x, y: y || 0, z, r: 0.15 * g.D.size, w: g.D.size });
  // Bonus de velocidad: 1 si matas en `fast` ms o menos, 0.5 si tardas `slow` o más.
  const quick = (ms, fast, slow) => 0.5 + 0.5 * clamp((slow - ms) / (slow - fast), 0, 1);
  const pts = n => { g.raw = Math.max(0, g.raw + n * g.D.mult); };
  function sideFor() { // lado del próximo objetivo; el plan puede cargar uno de los dos
    if (g.mod && g.mod.side) return (Math.random() < 0.78) === (g.mod.side === 'left') ? -1 : 1;
    return sign();
  }
  // Movimiento A-D impredecible, compartido por Tracking y Strafe Shot.
  function strafeMove(t, dt, limit) {
    t.next -= dt;
    if (t.next <= 0) { t.next = rnd(0.25, 1.1); t.want = Math.random() < 0.13 ? 0 : (t.want > 0 ? -1 : 1) * rnd(0.65, 1) * 5.4 * g.D.speed; }
    if (t.x > limit && t.want > 0 || t.x < -limit && t.want < 0) { t.want = -t.want; t.next = rnd(0.4, 1); }
    t.vx += clamp(t.want - t.vx, -32 * dt, 32 * dt);
    t.x += t.vx * dt;
  }

  /* ---------- Modos ---------- */
  const WALL_Z = 6, V_MAX = 5.4, V_OK = 1.5;
  const M = {
    gridshot: {
      floor: -5,
      spawn() {
        let c, tries = 0;
        do { c = [Math.floor(rnd(-2, 3)), Math.floor(rnd(-2, 3))]; }
        while (++tries < 60 && (g.targets.some(t => t.gx === c[0] && t.gy === c[1]) || g.lastCell === c.join()));
        const t = add({ x: c[0] * 1.6, y: c[1] * 1.45, z: 12, r: 0.55 * g.D.size });
        t.gx = c[0]; t.gy = c[1];
      },
      init() { for (let i = 0; i < 3; i++) this.spawn(); },
      hit(h, ms) { pts(100 * quick(ms, 300, 1200)); g.lastCell = h.t.gx + ',' + h.t.gy; drop(h.t); this.spawn(); },
      miss() { pts(-30); }
    },
    micro: {
      floor: -5,
      spawn() {
        let s = sideFor();
        const p = g.ref || [0, 0], dx = rnd(2.5, 11) * RAD;
        if (Math.abs(p[0] + s * dx) > 28 * RAD) s = -s;
        g.ref = [p[0] + s * dx, clamp(p[1] + rnd(-4, 4) * RAD, -7 * RAD, 9 * RAD)];
        add(polar(g.ref[0], g.ref[1], rnd(12, 22), 0.16 * g.D.size));
      },
      init() { this.spawn(); },
      hit(h, ms) { pts(100 * quick(ms, 400, 1600)); drop(h.t); this.spawn(); },
      miss() { pts(-35); }
    },
    spider: {
      floor: -5,
      center() { add(polar(0, 0, 12, 0.7 * g.D.size)).big = true; },
      init() { this.center(); },
      hit(h, ms) {
        pts((h.t.big ? 60 : 100) * quick(ms, 400, 1300)); drop(h.t);
        if (!h.t.big) return this.center();
        const a = rnd(-0.7, 0.7), d = rnd(15, 30) * RAD;
        add(polar(sideFor() * Math.cos(a) * d, Math.sin(a) * d * 0.8, 12, 0.3 * g.D.size));
      },
      miss() { pts(-30); }
    },
    track: {
      floor: -1.6, noShoot: true,
      init() { Object.assign(add({ x: 0, y: 0, z: 12, r: 0.42 * g.D.size }), { vx: 0, want: 0, next: 0.4 }); g.offT = null; g.tick = 0; },
      update(dt) {
        const t = g.targets[0], prev = angTo(t.x, t.y, t.z)[0];
        strafeMove(t, dt, 7);
        const on = !!cast(g.yaw, g.pitch), v = angTo(t.x, t.y, t.z)[0];
        t.on = on; g.shots += dt * 1000;
        if (on) {
          g.hits += dt * 1000; g.streak += dt; g.best = Math.max(g.best, g.streak); pts(dt * 10000 / 60);
          if (g.offT !== null) { g.x.reN++; g.x.reT += (g.t - g.offT) * 1000; g.offT = null; }
          if ((g.tick -= dt) <= 0) { Sfx.tick(); g.tick = 0.12; }
        } else {
          if (g.offT === null) { g.offT = g.t; g.streak = 0; }
          const e = wrap(g.yaw - v) * (v - prev);
          if (e < 0) g.x.lag += dt; else if (e > 0) g.x.lead += dt;
        }
      }
    },
    strafe: {
      floor: -1.6,
      spawn() {
        const l = g.lastX || 0; let x;
        do { x = rnd(-6, 6); } while (Math.abs(x - l) < 2);
        const t = add(mkBot(x, rnd(9, 14))); t.vx = 0; t.want = sign(); t.next = 0;
      },
      init() { this.spawn(); },
      update(dt) { for (const t of g.targets) strafeMove(t, dt, 7); },
      hit(h, ms) {
        const head = h.zone === 'head'; if (head) g.x.head++;
        pts((head ? 100 : 50) * quick(ms, 450, 1800)); g.lastX = h.t.x; drop(h.t); this.spawn();
      },
      miss() { pts(-25); }
    },
    counter: {
      floor: -1.6, moves: true,
      spawn() {
        const dir = g.px > 1.2 ? -1 : g.px < -1.2 ? 1 : sign(), z = rnd(11, 15), k = WALL_Z / z;
        const tx = g.px + dir * rnd(0.4, 2.2), need = g.px + dir * rnd(1.1, 2);
        g.wall = { dir, edge: need * (1 - k) + tx * k };
        add(mkBot(tx, z)).hidden = true; text('note', dir < 0 ? '◄ A' : 'D ►');
      },
      init() { this.spawn(); },
      update(dt) {
        const want = (keys.r ? 1 : 0) - (keys.l ? 1 : 0);
        // La fricción frena siempre; la tecla contraria suma aceleración y para antes.
        const fr = 26 * dt; g.vx = Math.abs(g.vx) <= fr ? 0 : g.vx - Math.sign(g.vx) * fr;
        if (want) g.vx = clamp(g.vx + want * 62 * dt, -V_MAX, V_MAX);
        g.px += g.vx * dt;
        if (Math.abs(g.px) > 7) { g.px = clamp(g.px, -7, 7); g.vx = 0; }
        const t = g.targets[0];
        if (!t) { if ((g.wait -= dt) <= 0) this.spawn(); return; }
        const seen = t.x + g.wall.dir * 0.2 * t.w; // cuenta desde que asoma el hombro
        if (t.hidden && (g.px + (seen - g.px) * WALL_Z / t.z - g.wall.edge) * g.wall.dir > 0) { t.hidden = false; t.born = g.since = g.t; text('note', ''); }
      },
      aim() { // error de disparo en movimiento
        if (Math.abs(g.vx) <= V_OK) return [0, 0];
        g.x.mv++; g.moved = true;
        const e = rnd(1.5, 4) * RAD, a = rnd(0, 6.28); return [Math.cos(a) * e, Math.sin(a) * e];
      },
      hit(h) {
        pts((h.zone === 'head' ? 100 : 55) * quick((g.t - h.t.born) * 1000, 350, 1500));
        if (h.zone === 'head') g.x.head++;
        drop(h.t); g.wait = 0.2;
      },
      miss() { pts(-25); if (g.moved) { flashNote('EN MOVIMIENTO'); g.moved = false; } }
    },
    recoil: {
      floor: -1.6, auto: true,
      spawn() { g.targets.length = 0; let x; do { x = rnd(-4, 4); } while (Math.abs(x - (g.lastX || 0)) < 1.2); g.lastX = x; add(mkBot(x, rnd(9, 12))); },
      init() { g.ammo = 25; g.cool = 0; g.idx = 0; g.kick = [0, 0]; g.decals = []; g.sway = [sign(), 5]; this.spawn(); },
      reload() { if (g.ammo < 25 && !g.reloading) { g.reloading = 0.9; Sfx.reload(); } },
      update(dt) {
        // El retroceso llega a la cámara repartido en unos 60 ms, no de golpe.
        const k = Math.min(1, dt / 0.06), a = g.kick[0] * k, b = g.kick[1] * k;
        g.yaw += a; g.pitch = clamp(g.pitch + b, -1.5, 1.5); g.kick[0] -= a; g.kick[1] -= b; setCam();
        g.cool -= dt;
        if (g.reloading) { if ((g.reloading -= dt) <= 0) { g.reloading = 0; g.ammo = 25; g.idx = 0; g.decals.length = 0; this.spawn(); } }
        else if (g.down || g.tap) { while (g.cool <= 0 && g.ammo > 0) { this.fire(); g.tap = false; } }
        else { if (g.cool < -0.3) g.idx = 0; }
        if (g.cool < 0 && !g.down) g.cool = Math.max(g.cool, -1);
        if (g.ammo <= 0) this.reload();
        text('note', g.reloading ? 'RECARGANDO' : g.ammo + ' / 25');
      },
      fire() {
        g.cool = Math.max(g.cool, g.idx ? -0.05 : 0) + 1 / 9.75; g.ammo--; g.shots++;
        const h = cast(g.yaw, g.pitch), t = g.targets[0], a = angTo(t.x, t.y, t.z), i = g.idx++;
        Sfx.shot();
        if (i >= 3 && angDist(a[0], a[1]) < 8 * RAD) { g.x.rn++; g.x.ry += (g.pitch - a[1]) * DEG; g.x.rx += Math.abs(wrap(g.yaw - a[0])) * DEG; }
        if (h) { g.hits++; bump(); pts(h.zone === 'head' ? 25 : 15); if (h.zone === 'head') { g.x.head++; Sfx.tick(); } }
        else { g.streak = 0; pts(-3); }
        const d = Math.hypot(t.x, t.z), c = Math.cos(g.pitch);
        g.decals.push([g.px + Math.sin(g.yaw) * c * d, Math.sin(g.pitch) * d, Math.cos(g.yaw) * c * d, !!h]);
        // Patrón inspirado en un rifle automático: sube, se estabiliza y oscila.
        const m = RAD * (0.7 + 0.3 * g.D.speed), up = i < 2 ? 0.35 : i < 8 ? 0.78 : 0.1;
        if (i >= 7 && --g.sway[1] <= 0) g.sway = [-g.sway[0], Math.floor(rnd(4, 9))];
        g.kick[1] += up * m * rnd(0.88, 1.12);
        g.kick[0] += (i < 7 ? rnd(-0.1, 0.1) : g.sway[0] * rnd(0.28, 0.5)) * m;
      }
    },
    flash: {
      floor: -1.6,
      spawn() { const l = g.lastX || 0; let x; do { x = rnd(-6, 6); } while (Math.abs(x - l) < 2); g.lastX = x; add(mkBot(x, rnd(10, 14))); g.since = g.t; },
      init() { this.spawn(); g.nextF = rnd(1.4, 2.4); g.blind = 0; g.fl = null; g.back = null; },
      update(dt) {
        g.blind = Math.max(0, g.blind - dt);
        if (!g.targets.length && (g.wait -= dt) <= 0) this.spawn();
        const f = g.fl;
        if (!f) {
          if ((g.nextF -= dt) <= 0) {
            const fuse = [1.2, 0.95, 0.78, 0.64][g.diff] * rnd(0.92, 1.1), yaw = rnd(-30, 30) * RAD;
            g.fl = { yaw, x0: rnd(-5, 5), t: 0, fuse, turned: null, to: polar(yaw, rnd(4, 14) * RAD, 5.5, 0.16) };
            Sfx.flashIn(fuse, clamp(wrap(yaw - g.yaw) / 1.2, -1, 1));
          }
          return;
        }
        f.t += dt;
        const k = Math.min(1, f.t / (f.fuse * 0.6)), e = 1 - (1 - k) * (1 - k);
        f.x = f.x0 + (f.to.x - f.x0) * e; f.y = -0.6 + (f.to.y + 0.6) * e; f.z = 13 + (f.to.z - 13) * e;
        const p = angTo(f.x, f.y, f.z), away = angDist(p[0], p[1]) * DEG;
        if (away >= 90) { if (f.turned === null) f.turned = f.t; } else f.turned = null;
        if (f.t >= f.fuse) {
          const full = clamp((90 - away) / 38, 0, 1); g.x.fN++;
          Sfx.flashPop(clamp(wrap(p[0] - g.yaw) / 1.2, -1, 1), full > 0);
          if (full === 0) {
            g.x.fD++; g.x.fT += f.turned * 1000; pts(150); flashNote('ESQUIVADA'); g.pop = 0.18; g.back = g.t;
          } else { g.blind = 0.5 + 1.4 * full; g.blindMax = g.blind; g.streak = 0; pts(-50); flashNote(full > 0.6 ? 'CEGADO' : 'PARCIAL'); g.back = null; }
          g.fl = null; g.nextF = rnd(1.7, 3.4) / g.D.speed;
        }
      },
      hit(h, ms) {
        if (g.back !== null) { g.x.fR += (g.t - g.back) * 1000; g.x.fRn++; g.back = null; }
        if (h.zone === 'head') g.x.head++;
        pts((h.zone === 'head' ? 80 : 45) * quick(ms, 450, 1800)); drop(h.t); g.wait = 0.3;
      },
      miss() { pts(-20); }
    },
    preaim: {
      floor: -1.6,
      spawn() {
        const l = g.lastYaw || 0; let yaw;
        do { yaw = rnd(-32, 32) * RAD; } while (Math.abs(yaw - l) < 9 * RAD);
        g.lastYaw = yaw;
        const side = sign(), z0 = rnd(7, 13), z1 = z0 + 0.5, zb = z1 + 0.7, up = Math.random() < 0.3 ? 0.8 : 0;
        const e = Math.tan(yaw) * z0;
        g.cover = side > 0 ? [e - 2.6, e, -1.6, up + 0.8, z0, z1] : [e, e + 2.6, -1.6, up + 0.8, z0, z1];
        // Punto donde la línea de visión roza la esquina, a la profundidad del bot.
        const los = zb * (e * side > 0 ? e / z0 : e / z1), t = add(mkBot(los - side * 0.65, zb, up));
        Object.assign(t, { hp: 150, side, end: los + side * 0.5, wait: rnd(0.75, 1.7), hidden: true });
        if (up) t.base = [Math.min(los, e) - 2.4, Math.max(los, e) + 2.4, -1.6, up - 1.6, zb - 0.4, zb + 0.6];
        g.edge = [e, z0, up + 0.8];
      },
      init() { this.spawn(); },
      update(dt) {
        const t = g.targets[0];
        if (!t) { if ((g.wait -= dt) <= 0) this.spawn(); return; }
        if ((t.wait -= dt) > 0) return;
        t.x = t.side > 0 ? Math.min(t.end, t.x + 5.4 * dt * g.D.speed) : Math.max(t.end, t.x - 5.4 * dt * g.D.speed);
        const d = Math.hypot(t.x, t.y, t.z);
        if (t.hidden && rayBox(g.cover, t.x / d, t.y / d, t.z / d) === Infinity) {
          t.hidden = false; t.born = g.since = g.t;
          // Es buena colocación cualquier punto entre la esquina y donde el bot se detiene.
          const a = angTo(t.x, t.y, t.z), b = angTo(t.end, t.y, t.z)[0];
          const dx = g.yaw - clamp(g.yaw, Math.min(a[0], b), Math.max(a[0], b));
          t.err = Math.hypot(dx, g.pitch - a[1]) * DEG;
          g.x.pN++; g.x.pE += Math.min(t.err, 20); g.x.pY += clamp((g.pitch - a[1]) * DEG, -10, 10);
        } else if (!t.hidden && g.t - t.born > [1.4, 1.1, 0.9, 0.75][g.diff]) { drop(t); died(40); g.wait = 0.5; }
      },
      hit(h, ms) {
        const t = h.t; if (h.zone === 'head') g.x.head++;
        pts((h.zone === 'head' ? 100 : 40) * quick((g.t - t.born) * 1000, 250, 900) + 50 * clamp((4 - (t.hidden ? 4 : t.err)) / 3.5, 0, 1));
        drop(t); g.wait = 0.35;
      },
      miss() { pts(-25); }
    },
    entry: {
      floor: -1.6,
      spawn() {
        const step = rnd(9, 15) * RAD, c = rnd(-10, 10) * RAD;
        for (let i = -1; i <= 1; i++) {
          const yaw = c + i * step + rnd(-2, 2) * RAD, z = rnd(8, 15), up = Math.random() < 0.35 ? 0.8 : 0;
          const x = Math.tan(yaw) * z, t = add(mkBot(x, z, up)); t.hp = 150;
          if (up) t.base = [x - 0.7, x + 0.7, -1.6, up - 1.6, z - 0.5, z + 0.5];
        }
        g.since = g.t; g.x.wN++; g.left = g.limit = [4, 3, 2.4, 1.9][g.diff];
      },
      init() { this.spawn(); },
      update(dt) {
        if (!g.targets.length) { if ((g.wait -= dt) <= 0) this.spawn(); return; }
        if ((g.left -= dt) <= 0) { g.targets.length = 0; g.x.die++; died(60); g.wait = 0.6; }
      },
      hit(h, ms) {
        if (h.zone === 'head') g.x.head++;
        pts((h.zone === 'head' ? 100 : 50) * quick(ms, 350, 1300)); drop(h.t);
        if (!g.targets.length) g.wait = 0.4;
      },
      miss() { pts(-25); }
    }
  };
  function died(n) { if (g.mode === 'preaim') g.x.die++; g.streak = 0; pts(-n); Sfx.dead(); flashNote('TE ELIMINARON'); }

  let noteT = 0;
  function flashNote(s) { text('big', s); noteT = 0.7; }
  function bump() { g.streak++; if (g.streak > g.best) g.best = g.streak; }

  /* ---------- Disparo semiautomático ---------- */
  function shoot() {
    const mode = M[g.mode];
    const e = mode.aim ? mode.aim() : [0, 0], half = g.t < g.dur / 2 ? '1' : '2';
    const h = cast(g.yaw + e[0], g.pitch + e[1]);
    g.shots++; g.x['s' + half]++; Sfx.shot();
    if (h) {
      const ms = (g.t - Math.max(g.lastKill, g.since)) * 1000, a = angTo(h.t.x, h.t.y, h.t.z);
      g.hits++; g.x['h' + half]++; bump();
      if (h.t.hp && h.zone === 'body' && (h.t.hp -= 40) > 0) { Sfx.tick(); return; } // daño del Vandal: 40 al cuerpo
      if (g.kills++) { // el primero no tiene baja anterior con la que medir
        g.gapSum += ms;
        const d = wrap(a[0] - g.from[0]);
        if (Math.abs(d) > 1.5 * RAD) { const s = d < 0 ? 'L' : 'R'; g.x['n' + s]++; g.x['t' + s] += ms; }
      }
      g.lastKill = g.t;
      if (h.zone === 'head' && h.t.bot) Sfx.head(); else Sfx.hit(g.streak);
      burst(h.t);
      mode.hit(h, ms);
      g.from = [g.yaw, g.pitch];
    } else {
      g.streak = 0; Sfx.miss(); overUnder(); mode.miss();
    }
  }
  // Clasifica un fallo como pasado o corto según el recorrido desde la última baja.
  function overUnder() {
    let best = null, bd = 6 * RAD;
    for (const t of g.targets) { const a = angTo(t.x, t.y, t.z), d = angDist(a[0], a[1]); if (d < bd) { bd = d; best = a; } }
    if (!best) return;
    const vx = wrap(best[0] - g.from[0]), vy = best[1] - g.from[1], l2 = vx * vx + vy * vy;
    if (l2 < (3 * RAD) ** 2) return;
    const p = (wrap(g.yaw - g.from[0]) * vx + (g.pitch - g.from[1]) * vy) / l2;
    if (p > 1.0) g.x.over++; else g.x.under++;
  }
  function burst(t) {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.28;
      g.parts.push({ x: t.x, y: t.y, z: t.z - 0.1, vx: Math.cos(a) * rnd(2, 5), vy: Math.sin(a) * rnd(2, 5), life: 0.25 });
    }
  }

  /* ---------- Dibujo ---------- */
  function room() {
    const f = M[g.mode].floor, c = 8, X = 16, Z0 = -16, Z1 = 24;
    poly([[-X, f, Z0], [X, f, Z0], [X, f, Z1], [-X, f, Z1]], '#14181d');
    poly([[-X, c, Z0], [X, c, Z0], [X, c, Z1], [-X, c, Z1]], '#101317');
    poly([[-X, f, Z1], [X, f, Z1], [X, c, Z1], [-X, c, Z1]], '#252b32');
    poly([[-X, f, Z0], [X, f, Z0], [X, c, Z0], [-X, c, Z0]], '#1b2026');
    poly([[-X, f, Z0], [-X, f, Z1], [-X, c, Z1], [-X, c, Z0]], '#1e242a');
    poly([[X, f, Z0], [X, f, Z1], [X, c, Z1], [X, c, Z0]], '#1e242a');
    ctx.strokeStyle = '#2d343c'; ctx.lineWidth = Math.max(1, H / 1080); ctx.beginPath();
    for (let x = -X; x <= X; x += 4) { line(x, f, Z0, x, f, Z1); line(x, f, Z1, x, c, Z1); line(x, f, Z0, x, c, Z0); }
    for (let z = Z0; z <= Z1; z += 4) { line(-X, f, z, X, f, z); line(-X, f, z, -X, c, z); line(X, f, z, X, c, z); }
    ctx.stroke();
  }
  function bar(k, color) {
    const w = H * 0.12, x = W / 2 - w / 2, y = H * 0.6, h = Math.max(3, H * 0.006);
    ctx.fillStyle = '#0b0d10'; ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
    ctx.fillStyle = color; ctx.fillRect(x, y, Math.max(h, w * k), h);
  }
  function render(dt) {
    ctx.fillStyle = '#14181d'; ctx.fillRect(0, 0, W, H);
    room();
    if (g.targets.length > 1) g.targets.sort((a, b) => b.z - a.z);
    for (const t of g.targets) { if (t.base) box(t.base, '#3a444f', '#303942', '#4b5661'); if (t.bot) bot(t); else sphere(t.x, t.y, t.z, t.r, t.on ? SPR.cyan : SPR.red); }
    if (g.wall) {
      const f = -1.6, c = 3, e = g.wall.edge, far = e - g.wall.dir * 40;
      poly([[e, f, WALL_Z], [e, f, WALL_Z + 0.5], [e, c, WALL_Z + 0.5], [e, c, WALL_Z]], '#4b5661');
      poly([[e, f, WALL_Z], [far, f, WALL_Z], [far, c, WALL_Z], [e, c, WALL_Z]], '#353e48');
      ctx.strokeStyle = '#2fe0d0'; ctx.lineWidth = H / 500; ctx.beginPath(); line(e, f, WALL_Z, e, c, WALL_Z); ctx.stroke();
    }
    if (g.cover) {
      if (g.targets.length) box(g.cover, '#353e48', '#4b5661', '#4b5661');
      if (g.targets.length) { ctx.strokeStyle = '#2fe0d0'; ctx.lineWidth = H / 500; ctx.beginPath(); line(g.edge[0], -1.6, g.edge[1], g.edge[0], g.edge[2], g.edge[1]); ctx.stroke(); }
    }
    if (g.limit && g.targets.length) bar(g.left / g.limit, g.left / g.limit > 0.35 ? '#2fe0d0' : '#ff4655');
    if (g.decals) for (const d of g.decals) {
      const p = toCam(d[0], d[1], d[2]); if (p[2] < NEAR) continue;
      const s = Math.max(2, F * 0.035 / p[2]);
      ctx.fillStyle = d[3] ? '#2fe0d0' : '#e8edf2'; ctx.fillRect(W / 2 + F * p[0] / p[2] - s / 2, H / 2 - F * p[1] / p[2] - s / 2, s, s);
    }
    ctx.fillStyle = '#ff8a94';
    for (let i = g.parts.length - 1; i >= 0; i--) {
      const q = g.parts[i]; q.life -= dt;
      if (q.life <= 0) { g.parts[i] = g.parts[g.parts.length - 1]; g.parts.pop(); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt;
      const p = toCam(q.x, q.y, q.z); if (p[2] < NEAR) continue;
      const s = F * 0.3 * q.life / p[2]; ctx.fillRect(W / 2 + F * p[0] / p[2] - s / 2, H / 2 - F * p[1] / p[2] - s / 2, s, s);
    }
    if (g.fl && g.fl.z) { sphere(g.fl.x, g.fl.y, g.fl.z, 0.16 + 0.1 * g.fl.t / g.fl.fuse, SPR.white); }
    if (M[g.mode].moves) {
      const v = Math.abs(g.vx); bar(v / V_MAX, v <= V_OK ? '#2fe0d0' : '#ff4655');
    }
    const rgb = S.softFlash ? '70,80,92' : '255,255,255';
    if (g.pop > 0) { g.pop -= dt; ctx.fillStyle = `rgba(${rgb},${clamp(g.pop, 0, 0.18)})`; ctx.fillRect(0, 0, W, H); }
    if (g.blind > 0) { ctx.fillStyle = `rgba(${rgb},${clamp(g.blind / (g.blindMax * 0.55), 0, 1)})`; ctx.fillRect(0, 0, W, H); }
  }

  /* ---------- Bucle ---------- */
  let fpsN = 0, fpsT = 0;
  function updateHud() {
    text('time', String(Math.max(0, Math.ceil(g.dur - g.t))));
    text('score', String(Math.round(g.raw)));
    text('acc', g.shots ? Math.round(g.hits / g.shots * 100) + '%' : '—');
    text('streak', M[g.mode].noShoot ? g.streak.toFixed(1) + ' s' : String(g.streak));
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const real = (now - last) / 1000, dt = clamp(real, 0, 0.05); last = now;
    if (S.showFps) { fpsN++; fpsT += real; if (fpsT >= 0.5) { text('fps', Math.round(fpsN / fpsT) + ' FPS'); fpsN = fpsT = 0; } }
    setCam();
    if (g.state === 'count') {
      const c = Math.ceil(g.count); g.count -= dt;
      if (Math.ceil(g.count) !== c || g.fresh) { g.fresh = false; const n = Math.ceil(g.count); Sfx.count(n <= 0); text('big', n > 0 ? String(n) : ''); }
      if (g.count <= 0) { g.state = 'play'; text('big', ''); }
    } else if (g.state === 'play') {
      g.t += dt;
      if (M[g.mode].update) M[g.mode].update(dt);
      if (noteT > 0 && (noteT -= dt) <= 0) text('big', '');
      updateHud();
      if (g.t >= g.dur) return finish();
    }
    render(dt);
  }
  function finish() {
    stop();
    Sfx.end();
    const run = Core.cleanRun({
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8), t: Date.now(), mode: g.mode, dur: g.dur, diff: g.diff,
      score: g.raw, acc: g.shots ? Math.round(g.hits / g.shots * 1000) / 10 : 0,
      shots: Math.round(g.shots), hits: Math.round(g.hits), streak: Math.round(g.best * 10) / 10,
      gapMs: g.kills > 1 ? Math.round(g.gapSum / (g.kills - 1)) : null,
      x: Object.fromEntries(Object.entries(g.x).map(([k, v]) => [k, Math.round(v * 100) / 100]))
    });
    g.state = 'done';
    if (document.pointerLockElement) document.exitPointerLock();
    onEnd(run);
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; }

  /* ---------- API ---------- */
  // Prepara la partida y pinta el primer fotograma; empieza con begin().
  function prepare(opts, settings, done) {
    stop(); S = settings; onEnd = done;
    g = { mode: opts.mode, dur: opts.dur, diff: opts.diff, D: DIFFS[opts.diff], mod: opts.mod || null, state: 'ready',
      t: 0, yaw: 0, pitch: 0, px: 0, vx: 0, targets: [], parts: [], raw: 0, shots: 0, hits: 0, streak: 0, best: 0, kills: 0,
      lastKill: 0, since: 0, gapSum: 0, from: [0, 0], blind: 0, x: {} };
    for (const k of ['over', 'under', 'nL', 'nR', 'tL', 'tR', 's1', 'h1', 's2', 'h2', 'mv', 'lag', 'lead', 'reN', 'reT', 'rn', 'ry', 'rx', 'fN', 'fD', 'fT', 'fR', 'fRn', 'head', 'pN', 'pE', 'pY', 'die', 'wN']) g.x[k] = 0;
    keys.l = keys.r = false; noteT = 0;
    text('big', ''); text('note', ''); text('fps', '');
    M[g.mode].init(); updateHud(); resize(); setCam(); render(0);
  }
  function begin() { // también reanuda tras una pausa
    if (!g || g.state === 'done') return;
    g.state = 'count'; g.count = 3; g.fresh = true; g.down = g.tap = false;
    fpsN = fpsT = 0; last = performance.now(); stop(); raf = requestAnimationFrame(frame);
  }
  function pause() {
    if (!g || (g.state !== 'play' && g.state !== 'count')) return false;
    g.state = 'paused'; g.down = false; keys.l = keys.r = false; stop(); return true;
  }
  const live = () => g && (g.state === 'play' || g.state === 'count');

  document.addEventListener('mousemove', e => {
    if (!live() || document.pointerLockElement !== canvas) return;
    const k = degPerCount(S) * RAD;
    g.yaw = wrap(g.yaw + e.movementX * k);
    g.pitch = clamp(g.pitch - e.movementY * k * (S.invertY ? -1 : 1), -89 * RAD, 89 * RAD);
  });
  document.addEventListener('mousedown', e => {
    if (e.button !== 0 || !g || g.state !== 'play' || document.pointerLockElement !== canvas) return;
    setCam(); // el movimiento previo al clic ya cuenta para este disparo
    const m = M[g.mode];
    if (m.auto) { g.down = true; g.tap = true; } else if (!m.noShoot) shoot();
  });
  document.addEventListener('mouseup', e => { if (e.button === 0 && g) g.down = false; });
  function key(e, v) {
    if (!live()) return;
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.l = v;
    else if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.r = v;
    else if (e.code === 'KeyR' && v && !e.repeat && !e.ctrlKey && !e.metaKey && M[g.mode].reload && g.state === 'play') M[g.mode].reload();
    else return;
    e.preventDefault();
  }
  // Los botones laterales del mouse harían "Atrás" en plena partida.
  for (const n of ['mousedown', 'mouseup', 'auxclick']) document.addEventListener(n, e => { if (e.button > 2 && g && document.pointerLockElement === canvas) e.preventDefault(); });
  document.getElementById('game').addEventListener('contextmenu', e => e.preventDefault());
  document.addEventListener('keydown', e => key(e, true));
  document.addEventListener('keyup', e => key(e, false));
  window.addEventListener('resize', () => { if (g && canvas.clientWidth) { resize(); setCam(); if (!raf) render(0); } });

  return { canvas, prepare, begin, pause, stop, get state() { return g; } };
})();

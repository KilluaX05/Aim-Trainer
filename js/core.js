/* Lógica pura: ajustes, sensibilidad, puntuación, nivel, diagnóstico y plan.
   Sin DOM, para poder probarla con `node --test`. */
(function (root) {
  'use strict';

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  const DAY = 86400000;

  /* ---------- Sensibilidad ---------- */
  const VAL_YAW = 0.07; // grados por "count" del mouse con sensibilidad 1 en Valorant
  const degPerCount = s => VAL_YAW * s.sens * s.calib;
  const cm360 = (sens, dpi) => (360 / (VAL_YAW * sens * dpi)) * 2.54;
  const sensFromCm = (cm, dpi) => (360 * 2.54) / (VAL_YAW * dpi * cm);

  /* ---------- Modos ----------
     lo/hi: puntos por minuto que equivalen a nivel 0 y 100. */
  const MODES = {
    gridshot: { name: 'Gridshot', skill: 'Velocidad', lo: 1000, hi: 14500,
      desc: 'Tres objetivos medianos a la vez. Velocidad y ritmo.',
      game: 'Agiliza la mano para el resto; úsalo como calentamiento, no como medida de tu nivel.',
      how: 'Elimina los tres objetivos en cadena. Mira ya el siguiente mientras disparas al actual.' },
    micro: { name: 'Micro-Flicks', skill: 'Precisión', lo: 500, hi: 10500,
      desc: 'Un objetivo del tamaño de una cabeza cada vez, a media y larga distancia.',
      game: 'Es la corrección final antes de cada tiro a la cabeza a media y larga distancia.',
      how: 'Correcciones cortas y limpias. Llega, confirma y dispara: un fallo cuesta más que 50 ms.' },
    track: { name: 'Strafe Tracking', skill: 'Tracking', lo: 1000, hi: 8200,
      desc: 'Mantén la mira sobre un objetivo que cambia de dirección sin avisar.',
      game: 'Seguir a un rival que hace A-D mientras disparas de cerca, o a una Jett en el aire.',
      how: 'No hace falta disparar: puntúas por el tiempo con la mira encima. Reacciona al cambio, no lo adivines.' },
    strafe: { name: 'Strafe Shot', skill: 'Lectura', lo: 500, hi: 8500,
      desc: 'Bots que se mueven en A-D. Un tiro preciso a la cabeza.',
      game: 'El duelo típico: el rival se mueve de lado a lado y tú decides cuándo disparar.',
      how: 'La cabeza da el doble de puntos que el cuerpo. Coloca la mira en su camino y dispara al cruce.' },
    spider: { name: 'Spider Shot', skill: 'Flicks', lo: 500, hi: 9500,
      desc: 'Uno grande en el centro y luego uno pequeño y lejano, siempre alternando.',
      game: 'Cuando te aparecen por un lado que no estabas mirando.',
      how: 'Flick largo hacia fuera y vuelta al centro. Frena antes de llegar en lugar de pasarte y volver.' },
    counter: { name: 'Counter-Strafe', skill: 'Movimiento', lo: 300, hi: 5000,
      desc: 'Asómate con A y D, frena en seco y dispara. En movimiento las balas se desvían.',
      game: 'Cada vez que te asomas a un ángulo: si no frenas, la primera bala no va donde apuntas.',
      how: 'Muévete en la dirección de la flecha, pulsa la tecla contraria para frenar y dispara con la barra en cian.' },
    recoil: { name: 'Control de Recoil', skill: 'Recoil', lo: 1000, hi: 7500,
      desc: 'Ráfagas de 25 balas con retroceso vertical y vaivén lateral.',
      game: 'Ráfagas a corta distancia. De lejos, mejor dos o tres balas y parar.',
      how: 'Mantén el clic y tira del mouse hacia abajo. Tras la octava bala, corrige también a los lados. R recarga.' },
    flash: { name: 'Esquivar Flashes', skill: 'Flashes', lo: 300, hi: 4300,
      desc: 'Elimina bots y gírate a tiempo cuando te lancen una flash.',
      game: 'Girarte ante una flash y volver antes de que entren te salva la ronda.',
      how: 'Al oír y ver la esfera blanca, gira más de 90° para darle la espalda. Luego vuelve y elimina al bot.' },
    preaim: { name: 'Colocación de Mira', skill: 'Colocación', lo: 300, hi: 4200,
      desc: 'Un ángulo cada vez. Ten la mira a la altura de la cabeza antes de que salga.',
      game: 'Limpiar ángulos con la mira ya puesta. Es lo que más duelos gana y no depende de tener buenos reflejos.',
      how: 'El bot sale por el borde cian. Apunta junto a ese borde, a la altura de su cabeza, y espera. Si tardas, te elimina. Fíjate en la plataforma: a veces está más alto.' },
    entry: { name: 'Entrada a Site', skill: 'Transferencia', lo: 500, hi: 7500,
      desc: 'Tres bots a la vez, a distinta altura y distancia, y poco tiempo.',
      game: 'Entrar a un site o aguantar un rush: eliminar a uno y pasar al siguiente sin perder el control.',
      how: 'Elimina a los tres antes de que se vacíe la barra. Una bala a la cabeza basta; al cuerpo hacen falta cuatro.' }
  };
  // Peso en el plan según lo que más influye en un duelo de Valorant (criterio propio).
  const IMPACT = { gridshot: 0.8, micro: 1.15, track: 0.9, strafe: 1.05, spider: 0.9, counter: 1.2, recoil: 0.95, flash: 1, preaim: 1.3, entry: 1.1 };
  const MODE_IDS = Object.keys(MODES);

  const DIFFS = [
    { name: 'Fácil', size: 1.35, speed: 0.75, mult: 0.8 },
    { name: 'Normal', size: 1, speed: 1, mult: 1 },
    { name: 'Difícil', size: 0.8, speed: 1.2, mult: 1.2 },
    { name: 'Experto', size: 0.62, speed: 1.4, mult: 1.45 }
  ];

  const TIERS = [[0, 'Hierro'], [12, 'Bronce'], [25, 'Plata'], [38, 'Oro'], [50, 'Platino'],
    [62, 'Diamante'], [74, 'Ascendente'], [85, 'Inmortal'], [95, 'Radiante']];
  function tier(r) {
    let i = 0;
    while (i < TIERS.length - 1 && r >= TIERS[i + 1][0]) i++;
    const next = TIERS[i + 1] || null;
    return { name: TIERS[i][1], index: i, next: next && next[1], at: next && next[0],
      progress: next ? (r - TIERS[i][0]) / (next[0] - TIERS[i][0]) : 1 };
  }

  const perMin = run => run.score * 60 / run.dur;
  function rate(mode, score, dur) {
    const m = MODES[mode];
    return Math.round(clamp((score * 60 / dur - m.lo) / (m.hi - m.lo), 0, 1) * 1000) / 10;
  }

  /* ---------- Ajustes ---------- */
  const COLORS = { verde: '#00ff66', cian: '#00ffff', blanco: '#ffffff', amarillo: '#ffff00', rojo: '#ff3040' };
  const DEFAULTS = {
    sens: 0.4, dpi: 800, calib: 1, invertY: false,
    dur: 60, diff: 1, planMin: 10,
    volume: 0.6, softFlash: false, quality: 1, showFps: false,
    ch: { color: '#00ff66', len: 6, thick: 2, gap: 3, dot: false, dotSize: 2, outline: true, outlineW: 1, lines: true }
  };
  const num = (v, a, b, d) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
  const bool = (v, d) => (typeof v === 'boolean' ? v : d);
  function cleanSettings(s) {
    s = s && typeof s === 'object' ? s : {};
    const c = s.ch && typeof s.ch === 'object' ? s.ch : {}, D = DEFAULTS, C = D.ch;
    return {
      sens: num(s.sens, 0.01, 10, D.sens), dpi: num(s.dpi, 100, 32000, D.dpi), calib: num(s.calib, 0.1, 10, 1),
      invertY: bool(s.invertY, false), dur: s.dur === 30 ? 30 : 60,
      diff: Math.round(num(s.diff, 0, 3, 1)), planMin: [5, 10, 15].includes(s.planMin) ? s.planMin : 10,
      volume: num(s.volume, 0, 1, D.volume), softFlash: bool(s.softFlash, false),
      quality: num(s.quality, 0.5, 1, 1), showFps: bool(s.showFps, false),
      ch: {
        color: /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : C.color,
        len: Math.round(num(c.len, 0, 30, C.len)), thick: Math.round(num(c.thick, 1, 10, C.thick)),
        gap: Math.round(num(c.gap, 0, 20, C.gap)), dot: bool(c.dot, C.dot),
        dotSize: Math.round(num(c.dotSize, 1, 10, C.dotSize)), outline: bool(c.outline, C.outline),
        outlineW: Math.round(num(c.outlineW, 1, 4, C.outlineW)), lines: bool(c.lines, C.lines)
      }
    };
  }

  /* Código de mira de Valorant: sección P (primaria), solo líneas interiores y punto. */
  function parseCrosshair(code) {
    const p = String(code).trim().split(';');
    if (p[0] !== '0' || p.length < 2) return null;
    const palette = ['#ffffff', '#00ff00', '#7fff00', '#dfff00', '#ffff00', '#00ffff', '#ff00ff', '#ff0000'];
    const v = {};
    let sec = '';
    for (let i = 1; i < p.length;) {
      if (/^[PAS]$/.test(p[i])) { sec = p[i++]; continue; }
      if (sec === 'P') v[p[i]] = p[i + 1];
      i += 2;
    }
    if (!sec) return null;
    const n = (k, d) => (v[k] !== undefined && isFinite(+v[k]) ? +v[k] : d);
    let color = palette[n('c', 0)] || '#ffffff';
    if (n('c', 0) === 8 && /^[0-9a-f]{6}/i.test(v.u || '')) color = '#' + v.u.slice(0, 6).toLowerCase();
    return cleanSettings({ ch: {
      color, len: n('0l', 6), thick: n('0t', 2), gap: n('0o', 3), dot: n('d', 0) === 1, dotSize: n('z', 2),
      outline: n('h', 1) === 1, outlineW: n('t', 1), lines: n('0b', 1) === 1 && n('0l', 6) > 0 && n('0a', 0.8) > 0
    } }).ch;
  }

  /* ---------- Historial ---------- */
  // Contadores por partida; se guardan sumas para poder agregarlas entre partidas.
  const X_KEYS = ['over', 'under', 'nL', 'nR', 'tL', 'tR', 's1', 'h1', 's2', 'h2', 'mv',
    'lag', 'lead', 'reN', 'reT', 'rn', 'ry', 'rx', 'fN', 'fD', 'fT', 'fR', 'fRn', 'head', 'pN', 'pE', 'pY', 'die', 'wN'];
  function cleanRun(r) {
    if (!r || typeof r !== 'object' || !Object.hasOwn(MODES, r.mode)) return null;
    if (typeof r.id !== 'string' || !/^[\w-]{1,40}$/.test(r.id)) return null;
    if (![r.t, r.score, r.dur].every(Number.isFinite)) return null;
    if ((r.dur !== 30 && r.dur !== 60) || r.score < 0 || r.t <= 0 || r.t > 8e15) return null;
    const x = {};
    for (const k of X_KEYS) if (r.x && Number.isFinite(r.x[k]) && r.x[k] !== 0) x[k] = r.x[k];
    const score = Math.round(r.score);
    return {
      id: r.id, t: r.t, mode: r.mode, dur: r.dur, diff: Math.round(num(r.diff, 0, 3, 1)), score,
      acc: num(r.acc, 0, 100, 0), shots: num(r.shots, 0, 1e5, 0), hits: num(r.hits, 0, 1e5, 0),
      streak: num(r.streak, 0, 1e5, 0), gapMs: Number.isFinite(r.gapMs) ? r.gapMs : null,
      rating: rate(r.mode, score, r.dur), x
    };
  }
  function mergeRuns(a, b) {
    const map = new Map();
    for (const r of a) map.set(r.id, r);
    let added = 0;
    for (const raw of b) {
      const r = cleanRun(raw);
      if (r && !map.has(r.id)) { map.set(r.id, r); added++; }
    }
    return { runs: [...map.values()].sort((p, q) => p.t - q.t).slice(-3000), added };
  }

  /* ---------- Nivel ---------- */
  function byMode(runs) {
    const o = {};
    for (const m of MODE_IDS) o[m] = [];
    for (const r of runs) o[r.mode].push(r);
    return o;
  }
  // Media de las 5 últimas, con más peso en las recientes.
  function current(arr) {
    const l = arr.slice(-5);
    let s = 0, w = 0;
    l.forEach((r, i) => { const k = i + 6 - l.length; s += r.rating * k; w += k; });
    return w ? s / w : null;
  }
  const MIN_PROGRESS = 6;
  function profile(runs) {
    const by = byMode(runs), skills = {};
    for (const m of MODE_IDS) {
      const a = by[m], cur = current(a);
      // El punto de partida son las 3 primeras; solo se compara cuando ya no son casi las mismas.
      const base = a.length >= MIN_PROGRESS ? mean(a.slice(0, 3).map(r => r.rating)) : null;
      skills[m] = { n: a.length, rating: cur, base, delta: base === null ? null : cur - base,
        best: a.length ? Math.max(...a.map(r => r.score * 60 / r.dur)) : null,
        last: a.length ? a[a.length - 1].t : null, missing: Math.max(0, MIN_PROGRESS - a.length) };
    }
    const S = Object.values(skills);
    return { skills, tested: S.filter(s => s.n).length,
      overall: mean(S.filter(s => s.n).map(s => s.rating)),
      progress: mean(S.filter(s => s.delta !== null).map(s => s.delta)) };
  }

  const dayKey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const prevDay = t => { const d = new Date(t); d.setDate(d.getDate() - 1); return d.getTime(); };
  function dayStreak(runs, now) {
    const days = new Set(runs.map(r => dayKey(r.t)));
    let t = now, n = 0;
    if (!days.has(dayKey(t))) t = prevDay(t);
    while (days.has(dayKey(t))) { n++; t = prevDay(t); }
    return n;
  }
  // Nivel global al cierre de cada día entrenado.
  function timeline(runs) {
    const out = [], by = byMode([]);
    runs.forEach((r, i) => {
      by[r.mode].push(r);
      if (i === runs.length - 1 || dayKey(runs[i + 1].t) !== dayKey(r.t)) {
        out.push({ t: r.t, v: mean(MODE_IDS.filter(m => by[m].length).map(m => current(by[m]))) });
      }
    });
    return out;
  }
  // Compara solo los modos jugados en ambas semanas, para no mezclar pruebas distintas.
  function weekly(runs, now) {
    const a = byMode(runs.filter(r => r.t > now - 7 * DAY && r.t <= now));
    const b = byMode(runs.filter(r => r.t > now - 14 * DAY && r.t <= now - 7 * DAY));
    const d = MODE_IDS.filter(m => a[m].length && b[m].length)
      .map(m => mean(a[m].map(r => r.rating)) - mean(b[m].map(r => r.rating)));
    return { delta: mean(d), modes: d.length };
  }

  /* ---------- Diagnóstico ---------- */
  const autoDiff = r => (r === null || r === undefined ? 1 : r < 25 ? 0 : r < 62 ? 1 : r < 84 ? 2 : 3);

  function insights(runs) {
    const by = byMode(runs), P = profile(runs), out = [];
    const agg = m => {
      const o = {}; let shots = 0, hits = 0;
      for (const r of by[m].slice(-5)) { shots += r.shots; hits += r.hits; for (const k in r.x) o[k] = (o[k] || 0) + r.x[k]; }
      for (const k of X_KEYS) o[k] = o[k] || 0;
      o.shots = shots; o.acc = shots ? hits / shots * 100 : null; return o;
    };
    const add = (id, sev, title, text, mode, mod) =>
      out.push({ id, sev, title, text, mode, mod: mod || null, diff: autoDiff(P.skills[mode].rating) });
    const A = {}; for (const m of MODE_IDS) A[m] = agg(m);

    // Puntería general sobre los modos de clic
    const click = ['gridshot', 'micro', 'spider', 'strafe'];
    const sum = k => click.reduce((s, m) => s + A[m][k], 0);
    const over = sum('over'), under = sum('under');
    if (over + under >= 15) {
      const f = over / (over + under);
      if (f > 0.64) add('over', 40 + f * 40, 'Te pasas del objetivo',
        `El ${Math.round(f * 100)}% de tus fallos de flick quedan más allá del objetivo. Frena antes del final; si persiste durante semanas, prueba a bajar la sensibilidad un 5-10%.`, 'spider');
      else if (f < 0.36) add('under', 40 + (1 - f) * 40, 'Te quedas corto en los flicks',
        `El ${Math.round((1 - f) * 100)}% de tus fallos se quedan antes del objetivo. Haz el flick completo en un gesto; si persiste, prueba a subir la sensibilidad un 5-10%.`, 'spider');
    }
    const nL = sum('nL'), nR = sum('nR');
    if (nL >= 15 && nR >= 15) {
      const l = sum('tL') / nL, r = sum('tR') / nR, d = Math.abs(l - r) / Math.min(l, r);
      if (d > 0.12) {
        const side = l > r ? 'left' : 'right';
        add('side', 35 + Math.min(d, 0.5) * 80, `Eres más lento hacia la ${side === 'left' ? 'izquierda' : 'derecha'}`,
          `Tardas un ${Math.round(d * 100)}% más en objetivos de ese lado (${Math.round(Math.max(l, r))} ms frente a ${Math.round(Math.min(l, r))} ms). El ejercicio lleva más objetivos hacia ahí.`, 'micro', { side });
      }
    }
    for (const m of ['gridshot', 'micro', 'spider']) {
      const a = A[m];
      if (a.shots < 40) continue;
      if (a.acc < 78) { add('acc-' + m, 45 + (78 - a.acc), 'Disparas antes de llegar',
        `Tu precisión en ${MODES[m].name} es del ${Math.round(a.acc)}%. Baja el ritmo hasta superar el 85% y recupera la velocidad después.`, 'micro'); break; }
      if (a.acc > 95 && P.skills[m].rating < 70) { add('slow-' + m, 34, 'Tienes margen para ir más rápido',
        `Aciertas el ${Math.round(a.acc)}% en ${MODES[m].name}. Con tanta precisión puedes arriesgar: acepta bajar al 90% a cambio de ritmo.`, m === 'micro' ? 'micro' : 'gridshot'); break; }
    }
    const s1 = sum('s1'), s2 = sum('s2');
    if (s1 > 60 && s2 > 60) {
      const d = (sum('h1') / s1 - sum('h2') / s2) * 100;
      if (d > 6) add('fatigue', 32 + d, 'Pierdes precisión al final',
        `En la segunda mitad de cada partida aciertas ${Math.round(d)} puntos menos. Afloja la mano y mantén el mismo ritmo de principio a fin.`, 'gridshot');
    }
    const t = A.track;
    if (t.lag + t.lead > 10) {
      const f = t.lag / (t.lag + t.lead);
      if (f > 0.68) add('lag', 38 + (f - 0.68) * 60, 'Vas por detrás del objetivo',
        `Cuando pierdes al objetivo, el ${Math.round(f * 100)}% del tiempo tu mira va rezagada. Acompaña su velocidad en lugar de perseguirlo a tirones.`, 'track');
      else if (f < 0.32) add('lead', 38, 'Te adelantas al objetivo',
        `El ${Math.round((1 - f) * 100)}% del tiempo que lo pierdes vas por delante. Espera a ver el cambio de dirección.`, 'track');
    }
    const c = A.counter;
    if (c.shots >= 15 && c.mv / c.shots > 0.15) add('moving', 48 + c.mv / c.shots * 50, 'Disparas en movimiento',
      `El ${Math.round(c.mv / c.shots * 100)}% de tus disparos en Counter-Strafe salen antes de frenar. Pulsa la tecla contraria y espera a que la barra se ponga cian.`, 'counter');
    const st = A.strafe;
    if (st.shots >= 25) {
      const hits = by.strafe.slice(-5).reduce((s, r) => s + r.hits, 0);
      if (hits > 10 && st.head / hits < 0.45) add('head', 42, 'Muchos tiros al cuerpo',
        `Solo el ${Math.round(st.head / hits * 100)}% de tus aciertos en Strafe Shot son a la cabeza. Mantén la mira a la altura de la cabeza antes de que aparezca el bot.`, 'strafe');
    }
    const rc = A.recoil;
    if (rc.rn >= 60) {
      const y = rc.ry / rc.rn, x = rc.rx / rc.rn;
      if (y > 0.9) add('recoil-up', 44 + y * 8, 'La ráfaga se te va hacia arriba',
        `Tus balas acaban de media ${y.toFixed(1)}° por encima de la cabeza. Tira más hacia abajo entre la tercera y la octava bala.`, 'recoil');
      else if (y < -1.4) add('recoil-down', 44 - y * 8, 'Compensas de más el recoil',
        `Tus balas acaban de media ${(-y).toFixed(1)}° por debajo de la cabeza. Tira con más suavidad.`, 'recoil');
      else if (x > 1) add('recoil-x', 38 + x * 8, 'El vaivén lateral te saca del bot',
        `Te desvías ${x.toFixed(1)}° de media a los lados. Tras la octava bala, corrige en horizontal o corta la ráfaga.`, 'recoil');
    }
    const pa = A.preaim;
    if (pa.pN >= 12) {
      const e = pa.pE / pa.pN, y = pa.pY / pa.pN;
      if (Math.abs(y) > 0.8) add('height', 52 + Math.min(3, Math.abs(y)) * 8, y < 0 ? 'Llevas la mira demasiado baja' : 'Llevas la mira demasiado alta',
        `Cuando sale el bot, tu mira está de media ${Math.abs(y).toFixed(1)}° por ${y < 0 ? 'debajo' : 'encima'} de su cabeza. Corrige la altura antes de mirar el ángulo, no después.`, 'preaim');
      else if (e > 2.2) add('place', 46 + Math.min(5, e) * 4, 'Tu mira espera lejos del ángulo',
        `Está a ${e.toFixed(1)}° de la cabeza cuando el bot aparece. Acércala al borde y deja solo el hueco que necesitas para reaccionar.`, 'preaim');
    }
    const en = A.entry;
    if (en.wN >= 8 && en.die / en.wN > 0.35) add('entry', 44 + en.die / en.wN * 25, 'No te da tiempo a limpiar la entrada',
      `Te eliminan en el ${Math.round(en.die / en.wN * 100)}% de las oleadas. Ve del más cercano al más lejano y pasa al siguiente en cuanto dispares.`, 'entry');
    const f = A.flash;
    if (f.fN >= 8 && f.fD / f.fN < 0.7) add('flash', 46 + (0.7 - f.fD / f.fN) * 50, 'Las flashes te están cegando',
      `Esquivas el ${Math.round(f.fD / f.fN * 100)}%. Gírate en cuanto oigas el silbido, sin buscar la esfera con la mirada.`, 'flash');
    // Estancamiento: las 5 últimas no superan a las 5 anteriores.
    let flat = null;
    for (const m of MODE_IDS) {
      const a = by[m].slice(-10);
      if (a.length < 10) continue;
      const d = mean(a.slice(5).map(r => r.rating)) - mean(a.slice(0, 5).map(r => r.rating));
      if (Math.abs(d) < 1.5 && (!flat || d < flat.d)) flat = { m, d };
    }
    if (flat) {
      const last = by[flat.m][by[flat.m].length - 1].diff, nd = last < 3 ? last + 1 : 2;
      add('flat', 36, `Estancado en ${MODES[flat.m].name}`,
        `Tus últimas 10 partidas rinden igual. Un cambio a dificultad ${DIFFS[nd].name.toLowerCase()} durante unos días suele destapar qué te frena.`, flat.m);
      out[out.length - 1].diff = nd;
    }
    return out.sort((a, b) => b.sev - a.sev);
  }

  /* ---------- Plan diario ---------- */
  const ORDER = [0, 1, 0, 2, 1, 0, 3, 2, 1, 4, 0, 2, 3, 1];
  function buildPlan(runs, minutes, now) {
    const P = profile(runs), ins = insights(runs), byM = byMode(runs);
    const cand = MODE_IDS.map(m => {
      const s = P.skills[m], i = ins.find(k => k.mode === m);
      let w, reason;
      if (!s.n) { w = 60; reason = `Aún no hay datos de ${MODES[m].skill.toLowerCase()}`; }
      else {
        const days = (now - s.last) / DAY;
        w = 100 - s.rating + Math.min(15, days * 2) + (i ? i.sev / 3 : 0);
        reason = i ? i.title : days > 5 ? `Hace ${Math.floor(days)} días que no lo entrenas` : `${MODES[m].skill}: nivel ${Math.round(s.rating)}`;
      }
      return { m, w: w * IMPACT[m], reason, mod: i ? i.mod : null, diff: i ? i.diff : autoDiff(s.rating) };
    }).sort((a, b) => b.w - a.w);
    const goal = (m, diff) => {
      const a = byM[m].filter(r => r.diff === diff).slice(-5);
      return a.length ? Math.max(100, Math.round(mean(a.map(perMin)) * 1.04 / 10) * 10) : null;
    };
    const item = (m, diff, mod, reason) => ({ mode: m, dur: 60, diff, mod, reason, goal: goal(m, diff), done: null });
    const items = [item('gridshot', Math.min(1, autoDiff(P.skills.gridshot.rating)), null, 'Calentamiento')];
    // Primero una vuelta por lo que nunca se ha medido; después, repeticiones de lo más flojo.
    const fresh = cand.filter(c => !P.skills[c.m].n && c.m !== 'gridshot'), known = cand.filter(c => P.skills[c.m].n);
    const pool = known.length ? known : cand;
    for (let i = 0; i < minutes - 1; i++) {
      const c = fresh[i] || pool[ORDER[(i - fresh.length) % ORDER.length] % pool.length];
      items.push(item(c.m, c.diff, c.mod, c.reason));
    }
    return { day: dayKey(now), minutes, items };
  }
  function cleanPlan(p) {
    if (!p || typeof p.day !== 'string' || !Array.isArray(p.items)) return null;
    return p.items.every(i => i && Object.hasOwn(MODES, i.mode) && DIFFS[i.diff] && typeof i.reason === 'string') ? p : null;
  }

  const Core = { clamp, mean, DAY, VAL_YAW, degPerCount, cm360, sensFromCm, MODES, MODE_IDS, DIFFS, TIERS, tier, rate, perMin,
    COLORS, DEFAULTS, cleanSettings, parseCrosshair, cleanRun, mergeRuns, byMode, profile, dayKey, prevDay, dayStreak, timeline,
    weekly, insights, buildPlan, cleanPlan, autoDiff };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);

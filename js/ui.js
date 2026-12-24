/* Interfaz: vistas, flujo de partida, ajustes y persistencia. */
(function () {
  'use strict';
  const C = Core, { MODES, MODE_IDS, DIFFS } = C;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const main = $('#main'), gameEl = $('#game'), overlay = $('#overlay'), dlg = $('#dlg');
  const fmtN = n => Math.round(n).toLocaleString('es');
  const fmt1 = n => n.toLocaleString('es', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const signed = n => (n > 0.05 ? '+' : n < -0.05 ? '−' : '') + fmt1(Math.abs(n));
  const trendCls = n => (n > 0.05 ? 'up' : n < -0.05 ? 'down' : '');
  const date = t => new Date(t).toLocaleDateString('es', { day: 'numeric', month: 'short' });
  const dateTime = t => new Date(t).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  /* ---------- Persistencia ---------- */
  const KEY = 'aimtrainer.v1';
  let settings, runs = [], plan = null;
  (function load() {
    let d = {};
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* datos ilegibles: se empieza de cero */ }
    settings = C.cleanSettings(d.settings);
    if (!d.settings && matchMedia('(prefers-reduced-motion: reduce)').matches) settings.softFlash = true;
    if (Array.isArray(d.runs)) runs = C.mergeRuns([], d.runs).runs;
    plan = C.cleanPlan(d.plan);
  })();
  let saveWarned = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ settings, runs, plan })); }
    catch (e) { if (!saveWarned) { saveWarned = true; toast('El navegador no permite guardar. Exporta tu historial antes de cerrar.'); } }
  }
  function todayPlan() {
    if (!plan || plan.day !== C.dayKey(Date.now()) || plan.minutes !== settings.planMin) {
      plan = C.buildPlan(runs, settings.planMin, Date.now()); save();
    }
    return plan;
  }

  let toastT = 0;
  function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4500); }

  /* ---------- Miniaturas de los modos ---------- */
  const o = (x, y, r, c) => `<circle cx="${x}" cy="${y}" r="${r}" class="${c || 'r'}"/>`;
  const man = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><path class="b" d="M-5 8 5 8 7 26-7 26ZM-5 26-1 26-1 46-5 46ZM1 26 5 26 5 46 1 46Z"/><circle r="5" class="r"/></g>`;
  const THUMB = {
    gridshot: o(48, 30, 11) + o(82, 54, 11) + o(116, 24, 11),
    micro: o(98, 34, 3.5) + '<path class="c" d="M74 40v-7M74 54v-7M67 47h-7M88 47h-7"/><path class="d" d="M78 44 94 36"/>',
    track: o(80, 40, 12, 'y') + '<path class="d" d="M60 40H28M100 40h32"/><path class="c" d="m34 34-6 6 6 6M126 34l6 6-6 6"/>',
    strafe: man(62, 20, 1.05) + '<path class="d" d="M76 20h40"/><path class="c" d="m110 14 6 6-6 6"/>',
    spider: o(80, 42, 15) + o(132, 20, 5) + '<path class="d" d="M96 35 126 22"/>',
    counter: man(104, 22, 1) + '<path class="w" d="M20 8h70v64H20Z"/><path class="c" d="M90 8v64"/>',
    recoil: [[80, 64], [79, 57], [81, 49], [80, 41], [82, 33], [80, 26], [87, 22], [95, 24], [102, 21], [94, 18], [84, 20], [74, 17], [66, 21]].map(p => o(p[0], p[1], 2.4, 'y')).join(''),
    flash: man(44, 24, .9) + o(104, 34, 9, 'f') + '<path class="f2" d="M104 14v6M104 48v6M84 34h6M118 34h6M90 20l4 4M114 44l4 4M118 20l-4 4M94 44l-4 4"/>'
  };
  THUMB.preaim = man(98, 24, 1) + '<path class="w" d="M24 10h62v62H24Z"/><path class="c" d="M86 10v62M98 12v5M98 31v5M86 24h5M105 24h5"/>';
  THUMB.entry = man(36, 26, .85) + man(80, 12, .7) + man(124, 26, .95) + '<path class="w" d="M66 45h28v27H66Z"/><path class="d" d="M46 24 70 14M90 14l24 10"/>';
  const thumb = m => `<svg class="thumb" viewBox="0 0 160 80" aria-hidden="true">${THUMB[m]}</svg>`;

  /* ---------- Entrenar ---------- */
  const N = MODE_IDS.length;
  function levelPanel(P) {
    if (!P.tested) return `<section class="panel level"><h2>Tu nivel</h2>
      <p class="tier">Sin medir</p><p class="muted">Una prueba de 30 segundos por habilidad, ${N} en total. Con eso el plan sabe por dónde empezar.</p>
      <button class="btn" data-act="eval">Hacer la evaluación (${N / 2} min)</button></section>`;
    const t = C.tier(P.overall), streak = C.dayStreak(runs, Date.now());
    return `<section class="panel level"><h2>Tu nivel</h2>
      <p class="tier">${t.name}<b>${Math.round(P.overall)}<small>/100</small></b></p>
      <div class="bar"><i style="width:${Math.round(t.progress * 100)}%"></i></div>
      <p class="muted">${t.next ? `${t.next} a partir de ${t.at}.` : 'Nivel máximo.'} Es una escala propia, no tu rango de Valorant.</p>
      <dl class="kv"><div><dt>Avance desde el inicio</dt><dd class="${P.progress === null ? '' : trendCls(P.progress)}">${P.progress === null ? '—' : signed(P.progress)}</dd></div>
      <div><dt>Días seguidos</dt><dd>${streak}</dd></div></dl>
      ${P.tested < N ? `<button class="btn ghost" data-act="eval">Completar evaluación (${P.tested} de ${N})</button>` : ''}
      <div class="warm"><h3>¿Vas a jugar ranked?</h3><p class="muted">Cinco minutos para llegar con la mano caliente, sin cansarte.</p><button class="btn ghost" data-act="warm">Calentar 5 min</button></div></section>`;
  }
  function viewTrain() {
    const P = C.profile(runs), pl = todayPlan(), done = pl.items.filter(i => i.done).length, ins = C.insights(runs).slice(0, 3);
    const next = pl.items.findIndex(i => !i.done);
    main.innerHTML = `
    ${matchMedia('(any-pointer: fine)').matches ? '' : '<p class="warn">Para entrenar necesitas un mouse. Desde aquí puedes consultar tu progreso y tus ajustes.</p>'}
    <div class="hero">
      <section class="panel plan">
        <div class="row"><h1>Plan de hoy</h1>
          <div class="seg" role="group" aria-label="Duración del plan">${[5, 10, 15].map(m => `<button data-plan="${m}" aria-pressed="${m === settings.planMin}">${m} min</button>`).join('')}</div></div>
        <ol>${pl.items.map((i, n) => `<li class="${i.done ? 'done' : n === next ? 'next' : ''}"><button data-item="${n}">
          <span class="n">${i.done ? '✓' : n + 1}</span><span class="m">${MODES[i.mode].name}<small>${DIFFS[i.diff].name}</small></span>
          <span class="why">${esc(i.reason)}</span><span class="goal">${i.goal ? 'Meta ' + fmtN(i.goal) : 'Sin meta aún'}</span></button></li>`).join('')}</ol>
        <div class="row foot">${next >= 0 ? `<button class="btn" data-item="${next}">${done ? 'Continuar plan' : 'Empezar plan'}</button>` : '<p><b>Plan completado.</b> Mañana tendrás uno nuevo con lo que has jugado hoy.</p>'}
          <span class="muted">${done} de ${pl.items.length} hechos</span>
          <button class="link" data-act="replan">Rehacer con mis últimos datos</button></div>
      </section>
      ${levelPanel(P)}
    </div>
    <section><h2>Qué mejorar</h2>
      ${ins.length ? `<div class="ins">${ins.map((i, n) => `<article><h3>${i.title}</h3><p>${i.text}</p><button class="btn ghost" data-ins="${n}">Entrenar ${MODES[i.mode].name}</button></article>`).join('')}</div>`
        : `<p class="muted">${runs.length < N ? 'Tras unas cuantas partidas aquí verás tus fallos concretos: si te pasas o te quedas corto, qué lado te cuesta más, si disparas en movimiento.' : 'No aparece ningún fallo repetido en tus últimas partidas. Prueba a subir la dificultad.'}</p>`}
    </section>
    <section><div class="row"><h2>Ejercicios</h2>
      <div class="ctl"><div class="seg" role="group" aria-label="Duración">${[30, 60].map(d => `<button data-dur="${d}" aria-pressed="${d === settings.dur}">${d} s</button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Dificultad">${DIFFS.map((d, i) => `<button data-diff="${i}" aria-pressed="${i === settings.diff}">${d.name}</button>`).join('')}</div></div></div>
      <div class="modes">${MODE_IDS.map(m => { const s = P.skills[m]; return `<button class="mode" data-mode="${m}">${thumb(m)}
        <strong>${MODES[m].name}</strong><span>${MODES[m].desc}</span>
        <em><i style="width:${s.n ? Math.max(2, s.rating) : 0}%"></i></em><small>${s.n ? `${MODES[m].skill} ${Math.round(s.rating)}, ${C.tier(s.rating).name}` : `${MODES[m].skill} sin medir`}</small></button>`; }).join('')}</div>
    </section>`;
    main.onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.plan) { settings.planMin = +d.plan; save(); viewTrain(); }
      else if (d.dur) { settings.dur = +d.dur; save(); viewTrain(); }
      else if (d.diff) { settings.diff = +d.diff; save(); viewTrain(); }
      else if (d.item) playPlan(+d.item);
      else if (d.ins) { const i = ins[+d.ins]; play({ mode: i.mode, dur: settings.dur, diff: i.diff, mod: i.mod }); }
      else if (d.mode) play({ mode: d.mode, dur: settings.dur, diff: settings.diff });
      else if (d.act === 'eval') playEval();
      else if (d.act === 'warm') playWarm();
      else if (d.act === 'replan') { plan = null; viewTrain(); }
    };
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

  /* ---------- Progreso ---------- */
  let fMode = 'all', fDays = 0;
  function viewProgress() {
    const P = C.profile(runs), W = C.weekly(runs, Date.now()), secs = runs.reduce((s, r) => s + r.dur, 0);
    const tile = (k, v, c, note) => `<div><dt>${k}</dt><dd class="${c || ''}">${v}</dd><small>${note || ''}</small></div>`;
    main.innerHTML = `<div class="row"><h1>Progreso</h1><div class="ctl"><button class="btn ghost" data-act="export">Exportar JSON</button><button class="btn ghost" data-act="import">Importar JSON</button></div></div>
    <dl class="kpi">
      ${tile('Nivel global', P.tested ? Math.round(P.overall) : '—', '', P.tested ? C.tier(P.overall).name : 'Juega para medirlo')}
      ${tile('Avance desde el inicio', P.progress === null ? '—' : signed(P.progress), P.progress === null ? '' : trendCls(P.progress), P.progress === null ? 'Necesita 6 partidas de un modo' : 'puntos de nivel')}
      ${tile('Últimos 7 días', W.delta === null ? '—' : signed(W.delta), W.delta === null ? '' : trendCls(W.delta), W.delta === null ? 'Aún no hay semana anterior' : `frente a los 7 anteriores, en ${W.modes} ${W.modes === 1 ? 'modo' : 'modos'}`)}
      ${tile('Tiempo entrenado', secs < 3600 ? Math.round(secs / 60) + ' min' : fmt1(secs / 3600) + ' h', '', `${fmtN(runs.length)} partidas`)}
    </dl>
    <section class="panel"><div class="row"><h2 id="ct"></h2><div class="ctl">
      <select id="fm" aria-label="Modo"><option value="all">Nivel global</option>${MODE_IDS.map(m => `<option value="${m}">${MODES[m].name}</option>`).join('')}</select>
      <select id="fd" aria-label="Periodo"><option value="0">Todo</option><option value="7">7 días</option><option value="30">30 días</option><option value="90">90 días</option></select></div></div>
      <div id="chart"></div></section>
    <section><h2>Habilidades</h2><div class="scroll"><table class="skills"><thead><tr><th>Habilidad</th><th>Nivel actual</th><th class="r">Inicio</th><th class="r">Ahora</th><th class="r">Cambio</th><th class="r">Partidas</th></tr></thead><tbody>
      ${MODE_IDS.map(m => { const s = P.skills[m]; return `<tr><th>${MODES[m].skill}<small>${MODES[m].name}</small></th>
        <td><div class="sk">${s.n ? `<i style="width:${s.rating}%"></i>` : ''}${s.base === null ? '' : `<u style="left:${s.base}%" title="Inicio"></u>`}</div></td>
        <td class="r">${s.base === null ? '—' : Math.round(s.base)}</td><td class="r">${s.n ? Math.round(s.rating) : '—'}</td>
        <td class="r ${s.delta === null ? '' : trendCls(s.delta)}">${s.delta === null ? `<small>faltan ${s.missing}</small>` : signed(s.delta)}</td><td class="r">${s.n}</td></tr>`; }).join('')}
      </tbody></table></div><p class="muted">La marca blanca es tu punto de partida: la media de tus tres primeras partidas en ese modo. El nivel actual sale de las cinco últimas.</p></section>
    <section><h2>Historial</h2>${runs.length ? `<div class="scroll"><table><thead><tr><th>Fecha</th><th>Modo</th><th>Dificultad</th><th class="r">Puntos</th><th class="r">Precisión</th><th class="r">Entre bajas</th><th class="r">Nivel</th></tr></thead><tbody>
      ${runs.slice(-40).reverse().map(r => `<tr><td>${dateTime(r.t)}</td><td>${MODES[r.mode].name}, ${r.dur} s</td><td>${DIFFS[r.diff].name}</td><td class="r">${fmtN(r.score)}</td><td class="r">${fmt1(r.acc)}%</td><td class="r">${r.gapMs === null ? '—' : fmtN(r.gapMs) + ' ms'}</td><td class="r">${Math.round(r.rating)}</td></tr>`).join('')}
      </tbody></table></div>${runs.length > 40 ? '<p class="muted">Se muestran las 40 últimas. El JSON exportado las incluye todas.</p>' : ''}` : '<p class="muted">Todavía no has jugado ninguna partida.</p>'}</section>`;
    const draw = () => {
      const from = fDays ? Date.now() - fDays * C.DAY : 0;
      $('#ct').textContent = fMode === 'all' ? 'Nivel global por día' : `${MODES[fMode].name}: puntos por minuto`;
      if (fMode === 'all') lineChart($('#chart'), C.timeline(runs).filter(p => p.t >= from).map(p => ({ v: p.v, label: date(p.t) })), { fmt: v => fmtN(v), empty: 'La línea aparece cuando hayas entrenado dos días distintos.' });
      else lineChart($('#chart'), scorePts(runs.filter(r => r.mode === fMode && r.t >= from)), { fmt: fmtN });
    };
    $('#fm').value = fMode; $('#fd').value = fDays;
    $('#fm').onchange = e => { fMode = e.target.value; draw(); };
    $('#fd').onchange = e => { fDays = +e.target.value; draw(); };
    redraw = draw; draw();
    main.onclick = e => { const a = e.target.closest('[data-act]'); if (a) data(a.dataset.act); };
  }
  const scorePts = a => a.map(r => ({ v: C.perMin(r), label: date(r.t), sub: DIFFS[r.diff].name }));
  let redraw = null;
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => redraw && redraw(), 150); });

  function data(act) {
    if (act === 'export') {
      const b = new Blob([JSON.stringify({ app: 'aim-trainer', version: 1, exportedAt: new Date().toISOString(), settings, runs }, null, 1)], { type: 'application/json' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `aim-trainer-${C.dayKey(Date.now())}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast(`Exportadas ${runs.length} partidas y tus ajustes.`);
    } else if (act === 'import') $('#file').click();
    else if (act === 'wipe') ask('Borrar historial', `Se eliminarán tus ${runs.length} partidas de este navegador. Tus ajustes se conservan. Si quieres una copia, exporta primero.`, 'Borrar historial', () => { runs = []; plan = null; save(); route(); toast('Historial borrado.'); });
  }
  $('#file').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    let d; try { d = JSON.parse(await f.text()); } catch (x) { return toast('Ese archivo no es un JSON válido. No se ha cambiado nada.'); }
    const list = Array.isArray(d) ? d : d && d.runs;
    if (!Array.isArray(list)) return toast('El archivo no contiene un historial de Aim Trainer. No se ha cambiado nada.');
    const m = C.mergeRuns(runs, list), apply = withS => {
      runs = m.runs; plan = null; if (withS) settings = C.cleanSettings(d.settings);
      Sfx.volume(settings.volume); save(); route(); toast(`${m.added} partidas añadidas. Las repetidas o dañadas se omiten.`);
    };
    if (d.settings) ask('Importar', `El archivo trae ${m.added} partidas nuevas y también ajustes de sensibilidad y mira.`, 'Importar todo', () => apply(true), 'Solo partidas', () => apply(false));
    else apply(false);
  };
  function ask(title, text, ok, fn, alt, altFn) {
    dlg.innerHTML = `<h2>${title}</h2><p>${text}</p><div class="ctl"><button class="btn" value="ok">${ok}</button>${alt ? `<button class="btn ghost" value="alt">${alt}</button>` : ''}<button class="btn ghost" value="no">Cancelar</button></div>`;
    dlg.onclick = e => { const v = e.target.value; if (!v) return; dlg.close(); if (v === 'ok') fn(); if (v === 'alt') altFn(); };
    dlg.showModal();
  }

  /* ---------- Ajustes ---------- */
  function viewSettings() {
    const s = settings, c = s.ch;
    const rng = (k, l, a, b, v) => `<label class="f">${l}<input type="range" data-ch="${k}" min="${a}" max="${b}" step="1" value="${v}"><output>${v}</output></label>`;
    const chk = (attr, l, v) => `<label class="f ck"><input type="checkbox" ${attr} ${v ? 'checked' : ''}>${l}</label>`;
    main.innerHTML = `<h1>Ajustes</h1><div class="cols">
    <section class="panel"><h2>Sensibilidad</h2>
      <div class="grid2"><label class="f">Sensibilidad de Valorant<input type="number" id="sens" min="0.01" max="10" step="0.001"></label>
      <label class="f">DPI del mouse<input type="number" id="dpi" min="100" max="32000" step="50"></label>
      <label class="f">cm por 360°<input type="number" id="cm" min="1" max="2000" step="0.1"></label>
      <div class="f">eDPI<output id="edpi" class="big"></output></div></div>
      <p class="muted">Pon los mismos valores que en el juego. La sensibilidad es la que gira la cámara; el DPI solo sirve para calcular los cm, porque tu mouse ya lo aplica. Si cambias los cm, se ajusta la sensibilidad.</p>
      ${chk('id="inv"', 'Invertir eje Y', s.invertY)}
      <h3>Calibración</h3><p class="muted">Si el giro no coincide con el del juego, el navegador o el sistema están escalando el movimiento. Mídelo con una regla.</p>
      <div class="ctl"><button class="btn ghost" id="cal">Calibrar con 10 cm</button><label class="f inl">Multiplicador<input type="number" id="calib" min="0.1" max="10" step="0.01"></label></div>
    </section>
    <section class="panel"><h2>Sonido e imagen</h2>
      <label class="f">Volumen<input type="range" id="vol" min="0" max="100" value="${Math.round(s.volume * 100)}"><output>${Math.round(s.volume * 100)}</output></label>
      <label class="f">Resolución de la partida<select id="q"><option value="1">Nativa</option><option value="0.75">75%</option><option value="0.5">50% (más FPS)</option></select></label>
      ${chk('id="fps"', 'Mostrar FPS', s.showFps)}
      ${chk('id="soft"', 'Flashes en gris en lugar de blanco', s.softFlash)}
      <p class="muted">Esquivar Flashes ilumina toda la pantalla de golpe. Usa el modo gris si eres sensible a los destellos.</p>
    </section>
    <section class="panel"><h2>Datos</h2><p class="muted">Todo se guarda solo en este navegador. Exporta de vez en cuando para no perderlo.</p>
      <div class="ctl"><button class="btn ghost" data-act="export">Exportar JSON</button><button class="btn ghost" data-act="import">Importar JSON</button><button class="btn ghost" data-act="wipe">Borrar historial</button></div></section>
    <section class="panel"><h2>Mira</h2><div class="prev"><canvas id="pv"></canvas></div>
      <div class="sw" role="group" aria-label="Color">${Object.entries(C.COLORS).map(([n, h]) => `<button data-col="${h}" style="--c:${h}" aria-label="${n}" title="${n}" aria-pressed="${h === c.color}"></button>`).join('')}<input type="color" id="col" value="${c.color}" aria-label="Color personalizado"></div>
      ${chk('data-chk="lines"', 'Líneas', c.lines)}
      ${rng('len', 'Tamaño', 0, 20, c.len)}${rng('thick', 'Grosor', 1, 10, c.thick)}${rng('gap', 'Separación', 0, 20, c.gap)}
      ${chk('data-chk="dot"', 'Punto central', c.dot)}${rng('dotSize', 'Tamaño del punto', 1, 10, c.dotSize)}
      ${chk('data-chk="outline"', 'Contorno negro', c.outline)}${rng('outlineW', 'Grosor del contorno', 1, 4, c.outlineW)}
      <label class="f">Código de mira de Valorant<span class="ctl"><input type="text" id="code" placeholder="0;P;c;5;h;0;0l;4;0o;2" spellcheck="false"><button class="btn ghost" id="usecode">Aplicar</button></span></label>
      <p class="muted">Se importan color, líneas interiores, punto y contorno. Las líneas exteriores no.</p>
    </section>
    </div>`;
    const sync = skip => {
      const v = { sens: +s.sens.toFixed(4), dpi: s.dpi, cm: +C.cm360(s.sens, s.dpi).toFixed(2), calib: +s.calib.toFixed(3) };
      for (const k in v) if (k !== skip) $('#' + k).value = v[k];
      $('#edpi').textContent = fmtN(s.sens * s.dpi);
    };
    const upd = () => { settings = C.cleanSettings(s); Object.assign(s, settings); save(); };
    const field = (id, set) => { $('#' + id).oninput = e => { const v = parseFloat(e.target.value); if (v > 0) { set(v); upd(); sync(id); } }; $('#' + id).onchange = () => sync(); };
    field('sens', v => { s.sens = v; }); field('dpi', v => { s.dpi = v; }); field('calib', v => { s.calib = v; });
    field('cm', v => { s.sens = C.sensFromCm(v, s.dpi); });
    const prev = () => drawCrosshair($('#pv'), s.ch); sync(); prev();
    const chg = () => { upd(); prev(); };
    $$('[data-ch]').forEach(i => { i.oninput = () => { s.ch[i.dataset.ch] = +i.value; i.nextElementSibling.textContent = i.value; chg(); }; });
    $$('[data-chk]').forEach(i => { i.onchange = () => { s.ch[i.dataset.chk] = i.checked; chg(); }; });
    const color = h => { s.ch.color = h; $('#col').value = h; $$('[data-col]').forEach(b => b.setAttribute('aria-pressed', b.dataset.col === h)); chg(); };
    $$('[data-col]').forEach(b => { b.onclick = () => color(b.dataset.col); });
    $('#col').oninput = e => color(e.target.value);
    $('#usecode').onclick = () => { const r = C.parseCrosshair($('#code').value); if (!r) return toast('Ese código no es válido. Cópialo desde Ajustes, Mira, en Valorant.'); s.ch = r; upd(); viewSettings(); toast('Mira importada.'); };
    $('#vol').oninput = e => { s.volume = e.target.value / 100; e.target.nextElementSibling.textContent = e.target.value; Sfx.init(); Sfx.volume(s.volume); upd(); };
    $('#vol').onchange = () => Sfx.hit(0);
    $('#q').value = String(s.quality); $('#q').onchange = e => { s.quality = +e.target.value; upd(); };
    $('#inv').onchange = e => { s.invertY = e.target.checked; upd(); };
    $('#fps').onchange = e => { s.showFps = e.target.checked; upd(); };
    $('#soft').onchange = e => { s.softFlash = e.target.checked; upd(); };
    $('#cal').onclick = calibrate;
    main.onclick = e => { const a = e.target.closest('[data-act]'); if (a) data(a.dataset.act); };
  }

  // Mide cuántos counts llegan al navegador en 10 cm y los compara con el DPI declarado.
  function calibrate() {
    dlg.innerHTML = `<h2>Calibrar con 10 cm</h2><p>Pon una regla junto al mouse. Haz clic en el recuadro, desplaza el mouse <b>10 cm exactos</b> a la derecha y vuelve a hacer clic.</p>
      <div id="calbox" tabindex="0">Clic para empezar</div><div class="ctl"><button class="btn" id="calok" disabled>Aplicar</button><button class="btn ghost" id="calno">Cancelar</button></div>`;
    dlg.onclick = null;
    const box = $('#calbox'); let sum = 0, on = false, val = 0;
    const move = e => { if (on) { sum += e.movementX; box.textContent = Math.round(sum) + ' unidades. Clic al llegar a 10 cm.'; } };
    document.addEventListener('mousemove', move);
    box.onclick = async () => {
      if (!on) { sum = 0; try { await lock(box); on = true; box.textContent = 'Mueve el mouse 10 cm a la derecha'; } catch (e) { box.textContent = 'No se pudo capturar el mouse. Espera un segundo y prueba otra vez.'; } return; }
      on = false; document.exitPointerLock();
      if (sum < 100) { box.textContent = 'Apenas hubo movimiento. Clic para repetir.'; return; }
      const eff = sum / (10 / 2.54); val = C.clamp(settings.dpi / eff, 0.1, 10);
      box.textContent = `DPI medido: ${Math.round(eff)}. Declarado: ${settings.dpi}. Multiplicador: ${val.toFixed(2)}. Clic para repetir.`; $('#calok').disabled = false;
    };
    $('#calno').onclick = () => dlg.close();
    $('#calok').onclick = () => { settings.calib = val; save(); dlg.close(); viewSettings(); toast('Calibración aplicada.'); };
    dlg.addEventListener('close', () => { on = false; document.removeEventListener('mousemove', move); }, { once: true });
    dlg.showModal();
  }

  /* ---------- Partida ---------- */
  // unadjustedMovement pide movimiento sin la aceleración del sistema; no todos los navegadores lo admiten.
  async function lock(el) {
    if (!el.requestPointerLock) throw new Error('sin Pointer Lock');
    try { await el.requestPointerLock({ unadjustedMovement: true }); }
    catch (e) { if (e.name !== 'NotSupportedError') throw e; await el.requestPointerLock(); }
  }
  let cur = null, queue = null, phase = 'menu', guard = 0;

  function play(opts, q) {
    cur = opts; queue = q || null; phase = 'ready'; redraw = null;
    $('#app').hidden = true; gameEl.hidden = false; gameEl.dataset.mode = opts.mode;
    Game.prepare(opts, settings, results);
    drawCrosshair($('#cross'), settings.ch);
    const m = MODES[opts.mode], pos = queue ? `${{ plan: 'Plan', eval: 'Evaluación', warm: 'Calentamiento' }[queue.kind]}, ${queue.i + 1} de ${queue.items.length}` : '';
    show(`<div class="card start">${pos ? `<p class="muted">${pos}</p>` : ''}<h1>${m.name}</h1><p>${m.how}</p><p class="muted"><b>En Valorant:</b> ${m.game}</p>
      <p class="muted">${opts.dur} segundos, dificultad ${DIFFS[opts.diff].name.toLowerCase()}${opts.goal ? `. Meta: ${fmtN(opts.goal)} puntos` : ''}</p>
      <p class="cta">Haz clic para empezar</p><p class="muted" id="msg">Esc pausa la partida.</p><div class="ctl"><button class="btn ghost" data-g="full">Pantalla completa</button><button class="link" data-g="exit">Volver al menú</button></div></div>`);
  }
  function playWarm() {
    const P = C.profile(runs), items = ['gridshot', 'micro', 'preaim', 'counter', 'strafe']
      .map(m => ({ mode: m, dur: 60, diff: Math.min(2, C.autoDiff(P.skills[m].rating)) }));
    playEval({ kind: 'warm', i: 0, items });
  }
  function playPlan(i) {
    const items = todayPlan().items, it = items[i];
    play({ mode: it.mode, dur: it.dur, diff: it.diff, mod: it.mod, goal: it.goal }, { kind: 'plan', items, i });
  }
  function playEval(q) {
    if (!q) {
      const P = C.profile(runs);
      q = { kind: 'eval', i: 0, items: MODE_IDS.filter(m => !P.skills[m].n).map(m => ({ mode: m, dur: 30, diff: 1 })) };
    }
    if (q.items[q.i]) play({ ...q.items[q.i] }, q);
  }
  function show(html) { overlay.innerHTML = html; overlay.hidden = false; overlay.scrollTop = 0; }
  function exit() {
    Game.stop(); phase = 'menu'; cur = null;
    if (document.pointerLockElement) document.exitPointerLock();
    if (document.fullscreenElement) document.exitFullscreen();
    gameEl.hidden = true; $('#app').hidden = false; route();
  }
  async function start() {
    Sfx.init(); Sfx.volume(settings.volume);
    try { await lock(Game.canvas); }
    catch (e) { const m = $('#msg'); if (m) m.textContent = Game.canvas.requestPointerLock ? 'El navegador aún no deja capturar el mouse. Espera un segundo y vuelve a hacer clic.' : 'Este navegador no permite capturar el mouse. Prueba con Chrome, Edge o Firefox.'; }
  }
  document.addEventListener('pointerlockchange', () => {
    const on = document.pointerLockElement === Game.canvas;
    if (on && (phase === 'ready' || phase === 'paused')) { phase = 'play'; overlay.hidden = true; Game.begin(); }
    else if (!on && phase === 'play') pause();
  });
  function pause() {
    if (!Game.pause()) return;
    phase = 'paused';
    show(`<div class="card start"><h1>En pausa</h1><p class="cta">Haz clic para continuar</p><p class="muted" id="msg">Cuenta atrás de 3 segundos al volver.</p>
      <div class="ctl"><button class="btn ghost" data-g="again">Reiniciar</button><button class="btn ghost" data-g="exit">Salir sin guardar</button></div></div>`);
  }
  addEventListener('blur', () => { if (phase === 'play') { if (document.pointerLockElement) document.exitPointerLock(); pause(); } });
  function next() {
    if (!queue) return;
    if (queue.kind !== 'plan') { queue.i++; return queue.items[queue.i] ? playEval(queue) : exit(); }
    const n = queue.items.findIndex(i => !i.done); n >= 0 ? playPlan(n) : exit();
  }
  overlay.onclick = e => {
    if (phase === 'results' && performance.now() < guard) return; // el último disparo no debe pulsar un botón
    const b = e.target.closest('[data-g]');
    if (b) {
      if (b.dataset.g === 'full') { document.fullscreenElement ? document.exitFullscreen() : gameEl.requestFullscreen && gameEl.requestFullscreen().catch(() => {}); return; }
      if (b.dataset.g === 'exit') exit(); else if (b.dataset.g === 'again') play(cur, queue); else if (b.dataset.g === 'next') next();
    } else if (phase === 'ready' || phase === 'paused') start();
  };
  addEventListener('keydown', e => {
    if (phase === 'ready' && e.code === 'Escape') exit();
    else if (phase === 'results' && performance.now() > guard) {
      if (e.code === 'Escape') exit();
      else if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey) play(cur, queue);
    }
  });

  /* ---------- Resumen ---------- */
  function details(r) {
    const x = r.x, v = k => x[k] || 0, ms = n => fmtN(n) + ' ms', t = [];
    t.push([r.mode === 'track' ? 'Tiempo encima' : r.mode === 'recoil' ? 'Balas al objetivo' : 'Precisión', fmt1(r.acc) + '%']);
    if (r.mode === 'track') t.push(['Recuperar la mira', v('reN') ? ms(v('reT') / v('reN')) : '—'], ['Mejor seguimiento', fmt1(r.streak) + ' s']);
    else if (r.mode === 'recoil') t.push(['Desvío vertical', v('rn') ? signed(v('ry') / v('rn')) + '°' : '—'], ['Desvío lateral', v('rn') ? fmt1(v('rx') / v('rn')) + '°' : '—'], ['Mejor racha', r.streak]);
    else t.push(['Reacción entre bajas', r.gapMs === null ? '—' : ms(r.gapMs)], ['Mejor racha', r.streak], ['Aciertos', `${r.hits} de ${r.shots}`]);
    if (['strafe', 'counter', 'preaim', 'entry'].includes(r.mode)) t.push(['A la cabeza', r.hits ? Math.round(v('head') / r.hits * 100) + '%' : '—']);
    if (r.mode === 'counter') t.push(['Disparos en movimiento', r.shots ? Math.round(v('mv') / r.shots * 100) + '%' : '—']);
    if (r.mode === 'preaim') t.push(['Error de colocación', v('pN') ? fmt1(v('pE') / v('pN')) + '°' : '—'], ['Error de altura', v('pN') ? signed(v('pY') / v('pN')) + '°' : '—'], ['Te eliminaron', `${v('die')} de ${v('pN')}`]);
    if (r.mode === 'entry') t.push(['Entradas perdidas', `${v('die')} de ${v('wN')}`]);
    if (r.mode === 'flash') t.push(['Flashes esquivadas', `${v('fD')} de ${v('fN')}`], ['Tiempo en girarte', v('fD') ? ms(v('fT') / v('fD')) : '—'], ['Vuelta y baja', v('fRn') ? ms(v('fR') / v('fRn')) : '—']);
    return t;
  }
  function results(r) {
    phase = 'results'; guard = performance.now() + 700;
    if (!runs.length && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const prev = runs.filter(k => k.mode === r.mode), before = C.profile(runs).skills[r.mode];
    const best = !prev.length || C.perMin(r) > before.best;
    runs = C.mergeRuns(runs, [r]).runs;
    if (queue && queue.kind === 'plan') queue.items[queue.i].done = r.id;
    else if (plan && !plan.items.some(i => i.done)) plan = null; // sin empezar: se rehace con el dato nuevo
    save();
    const now = C.profile(runs).skills[r.mode], tip = C.insights(runs).find(i => i.mode === r.mode);
    const hasNext = queue && (queue.kind !== 'plan' ? queue.i + 1 < queue.items.length : queue.items.some(i => !i.done));
    const up = before.n ? now.rating - before.rating : null, meta = cur.goal ? r.score >= cur.goal : null;
    show(`<div class="card res"><p class="muted">${MODES[r.mode].name}, ${r.dur} s, ${DIFFS[r.diff].name.toLowerCase()}</p>
      <div class="scoreline"><h1>${fmtN(r.score)}</h1><div>${best && prev.length ? '<p class="tag">Récord personal</p>' : ''}
        ${meta === null ? '' : `<p class="${meta ? 'up' : ''}">${meta ? 'Meta superada' : `A ${fmtN(cur.goal - r.score)} de la meta`} (${fmtN(cur.goal)})</p>`}
        <p>${MODES[r.mode].skill}: nivel ${Math.round(now.rating)}, ${C.tier(now.rating).name}${up === null ? '' : ` <span class="${trendCls(up)}">${signed(up)}</span>`}</p></div></div>
      <dl class="kpi">${details(r).map(t => `<div><dt>${t[0]}</dt><dd>${t[1]}</dd></div>`).join('')}</dl>
      <h2>Puntos por minuto</h2><div id="rchart"></div>
      ${tip ? `<div class="tipbox"><h3>${tip.title}</h3><p>${tip.text}</p></div>` : ''}
      <div class="ctl">${queue ? `<button class="btn" data-g="next">${hasNext ? 'Siguiente ejercicio' : 'Terminar y ver resultado'}</button>` : ''}
        <button class="btn ${queue ? 'ghost' : ''}" data-g="again">Repetir (R)</button><button class="btn ghost" data-g="exit">Menú (Esc)</button></div></div>`);
    redraw = () => { const b = $('#rchart'); if (b) lineChart(b, scorePts(runs.filter(k => k.mode === r.mode).slice(-30)), { fmt: fmtN, h: 180 }); };
    redraw(); const f = $('.btn', overlay); if (f) f.focus({ preventScroll: true });
  }

  /* ---------- Rutas ---------- */
  function route() {
    const h = location.hash.slice(1) || 'entrenar'; redraw = null;
    $$('nav a').forEach(a => { if (a.hash === '#' + h) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    (h === 'progreso' ? viewProgress : h === 'ajustes' ? viewSettings : viewTrain)();
  }
  addEventListener('hashchange', () => { if (phase !== 'menu') exit(); else { route(); scrollTo(0, 0); } });
  route();
})();

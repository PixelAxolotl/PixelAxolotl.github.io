/* Interactive PluginRack window for the home page. Everything here is a demo:
   no audio is processed, but routing, mute/solo and levels drive each other. */
(function () {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- model ---------- */
  const slot = (n, vst) => ({ n, vst: !!vst, byp: false, p: [.5, .5, .5, .5] });
  const S = [
    { id: 'mic', kind: 'in', n: 'Mic', d: 'Shure MV7 (USB)', k: '--pink', db: -7.5, sig: -13, v: [slot('Noise Gate', 1), slot('Vocal Leveler', 1), slot('Limiter')] },
    { id: 'game', kind: 'in', n: 'Game', d: 'System loopback', k: '--cyan', db: -3, sig: -11, v: [slot('Limiter')] },
    { id: 'music', kind: 'in', n: 'Music', d: 'VB-Cable', k: '--amber', db: -14.5, sig: -8, v: [slot('EQ'), slot('Multiband Comp')] },
    { id: 'disc', kind: 'in', n: 'Discord', d: 'CABLE Output', k: '--violet', db: -9, sig: -15, v: [slot('De-esser')] },
    { id: 'busA', kind: 'bus', n: 'Bus A', d: 'Aux bus', k: '--orange', db: -6, v: [slot('Reverb')] },
    { id: 'stream', kind: 'out', n: 'Stream', d: 'CABLE Input', k: '--blue', db: -0.1, v: [slot('EQ'), slot('Comp/Gate'), slot('Limiter')] },
    { id: 'phones', kind: 'out', n: 'Phones', d: 'Realtek · Headphones', k: '--green', db: -20, v: [slot('Limiter')] }
  ];
  S.forEach(s => { s.def = s.db; s.mute = false; s.solo = false; s.trim = .5; s.pan = .5; s.arm = false; s.map = s.kind === 'out' ? 'Stereo' : (s.id === 'mic' ? 'Mono' : 'Stereo'); s.from = '1/2'; });
  const byId = Object.fromEntries(S.map(s => [s.id, s]));
  const INS = S.filter(s => s.kind === 'in'), OUTS = S.filter(s => s.kind === 'out');
  const R = {};
  ['mic>stream', 'mic>phones', 'game>stream', 'game>phones', 'music>stream', 'music>phones', 'music>busA', 'disc>stream', 'busA>stream'].forEach(k => R[k] = 1);
  const destsOf = s => s.kind === 'in' ? [byId.stream, byId.phones, byId.busA] : s.kind === 'bus' ? [byId.stream, byId.phones] : [];
  const dBtoF = db => (db + 60) / 72, fToDb = f => Math.round((f * 72 - 60) * 10) / 10;
  const fmtDb = db => (db <= -60 ? '-inf' : (db > 0 ? '+' : '') + db.toFixed(1)) + ' dB';

  const PARAMS = {
    'Noise Gate': ['Threshold', 'Range', 'Attack', 'Release'], 'Vocal Leveler': ['Target', 'Range', 'Speed', 'Mix'],
    'Limiter': ['Ceiling', 'Input gain', 'Lookahead', 'Release'], 'EQ': ['Low', 'Low-mid', 'High-mid', 'High'],
    'Multiband Comp': ['Low', 'Mid', 'High', 'Dry/Wet'], 'De-esser': ['Freq', 'Threshold', 'Range', 'Q'],
    'Comp/Gate': ['Threshold', 'Ratio', 'Attack', 'Release'], 'Reverb': ['Size', 'Damping', 'Pre-delay', 'Mix'],
    'Delay': ['Time', 'Feedback', 'Low cut', 'Mix'], 'Saturation': ['Drive', 'Tone', 'Mix', 'Output'],
    'Feedback Suppressor': ['Cuts', 'Attenuation', 'Sensitivity', 'Hold'], 'Spectral Denoiser': ['Amount', 'Floor', 'Attack', 'Release'],
    'Tape Warmer': ['Drive', 'Tone', 'Wow', 'Mix'], 'Spectrum Tuner': ['Low', 'Mid', 'High', 'Gain']
  };
  const BUILTIN = ['EQ', 'Comp/Gate', 'Multiband Comp', 'De-esser', 'Limiter', 'Feedback Suppressor', 'Spectral Denoiser', 'Delay', 'Reverb', 'Saturation'];
  const DEMO_VST = ['Noise Gate', 'Vocal Leveler', 'Tape Warmer', 'Spectrum Tuner'];
  const DEVICES = {
    in: ['System Default', 'Shure MV7 (USB)', 'System loopback', 'VB-Cable', 'CABLE Output', 'None - silent'],
    out: ['System Default', 'CABLE Input', 'Realtek · Headphones', 'Focusrite USB ASIO', 'None - silent']
  };

  let view = 'mixer', sel = 'mic', selSlot = 0, dirty = true, patchSel = null, ioTab = 'in';
  let snaps = [{ n: 'Default', st: null }], scene = 0, recOn = false, recT = 0, takes = [], asio = false;
  let meterMode = 'RMS';
  const opts = { tray: true, hidden: false, cap: false };
  let saves = [{ n: 'Stream setup', def: true }, { n: 'Podcast rig', def: false }, { n: 'Autosave', def: false, auto: true }];
  let activeSave = 0;

  /* ---------- helpers ---------- */
  const win = $('#appwin'), vEl = $('#view'), toastEl = $('#toast');
  let toastT;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600); }
  const soloAny = () => INS.some(s => s.solo);
  function mark() { dirty = true; $('#save').textContent = 'Save*'; }
  function status() {
    const sm = smp(), ms = Math.round(sm / 48 * 2 + (asio ? 1 : 6));
    $('#stat').textContent = '48 kHz · ' + sm + ' smp · ' + ms + ' ms' + (asio ? ' · ASIO' : '');
  }

  /* ---------- knob ---------- */
  function knobSvg(v, k) {
    const a = -135 + v * 270, r = 11, c = 14, p = d => { const t = (d - 90) * Math.PI / 180; return [c + r * Math.cos(t), c + r * Math.sin(t)]; };
    const [x0, y0] = p(-135), [x1, y1] = p(a), [x2, y2] = p(135);
    const ex = 14 + 6 * Math.cos((a - 90) * Math.PI / 180), ey = 14 + 6 * Math.sin((a - 90) * Math.PI / 180);
    return `<svg width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="8" fill="var(--control)" stroke="var(--border)"/><path d="M${x0} ${y0}A${r} ${r} 0 1 1 ${x2} ${y2}" fill="none" stroke="var(--line)" stroke-width=".8" opacity=".6"/>${v > .001 ? `<path d="M${x0} ${y0}A${r} ${r} 0 ${a + 135 > 180 ? 1 : 0} 1 ${x1} ${y1}" fill="none" stroke="${k}" stroke-width="2.2"/>` : ''}<line x1="14" y1="14" x2="${ex}" y2="${ey}" stroke="var(--text)" stroke-width="1.6" stroke-linecap="round"/></svg>`;
  }
  const knobHtml = (label, v, ref, k, extra = '') => `<div class="knob" tabindex="0" role="slider" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(v * 100)}" data-ref="${ref}" data-v="${v}" ${extra}>${knobSvg(v, k)}<span>${esc(label)}</span></div>`;
  function setKnob(el, v) {
    v = clamp(v, 0, 1); el.dataset.v = v; el.setAttribute('aria-valuenow', Math.round(v * 100));
    el.querySelector('svg').outerHTML = knobSvg(v, getComputedStyle(el).getPropertyValue('--k') || 'var(--green)');
    const [kind, id, i] = el.dataset.ref.split(':');
    if (kind === 'trim') byId[id].trim = v; else if (kind === 'pan') byId[id].pan = v;
    else if (kind === 'p') byId[id].v[+selSlot].p[+i] = v;
    touch = { ref: el.dataset.ref, label: el.getAttribute('aria-label') }; updTouch();
    mark();
  }

  /* ---------- Mixer ---------- */
  let meters = [];
  const scaleDb = [12, 0, -10, -20, -40, -60];
  const mapText = s => s.kind === 'out' ? s.map + ' · out ' + s.from : s.map === 'Mono' ? 'Mono · in 1' : 'Stereo · in 1/2';
  function stripHtml(s, bare) {
    const slots = s.v.map((x, i) => `<div class="slot${x.vst ? '' : ' bi'}${x.byp ? ' byp' : ''}" data-sid="${s.id}" data-i="${i}" tabindex="0" role="button" title="Click to bypass, right-click to remove">${esc(x.n)}</div>`).join('');
    const knobs = s.kind === 'out' ? '' : `<div class="knobs">${knobHtml('Trim', s.trim, 'trim:' + s.id, `var(${s.k})`)}${knobHtml('Pan', s.pan, 'pan:' + s.id, `var(${s.k})`)}</div>`;
    const sc = scaleDb.map(d => `<span style="top:calc((100% - 25px) * ${1 - dBtoF(d)} + 7.5px)">${d}</span>`).join('');
    return `<div class="strip ${s.kind}${['busA','phones','disc','music'].includes(s.id) ? ' x' : ''}" data-sid="${s.id}" style="--k:var(${s.k});--on-k:${['--green', '--amber', '--cyan', '--blue', '--pink', '--orange'].includes(s.k) ? 'var(--on-green)' : '#000'}">
      <div class="sh"><span class="grip" aria-hidden="true">⠿</span><b>${s.n}</b><i>${s.kind}</i></div><div class="dev" role="button" tabindex="0" data-dev="${s.id}" title="Choose device">${esc(s.d)}</div>${s.kind === 'bus' ? '' : `<div class="mapchip" role="button" tabindex="0" data-map="${s.id}" title="Switch mono or stereo">${mapText(s)}</div>`}${knobs}
      ${bare ? '' : `<div class="rack">VST RACK</div>${slots}<div class="slot add" data-sid="${s.id}" tabindex="0" role="button">+ Add VST3</div>`}
      <div class="fm"><div class="scale">${sc}</div><div class="ft" tabindex="0" role="slider" aria-label="${s.n} fader" aria-valuemin="-60" aria-valuemax="12" aria-valuenow="${s.db}" data-sid="${s.id}"><div class="fill"></div><div class="cap"></div></div><div class="mt"><div><u></u><s></s></div><div><u></u><s></s></div></div></div>
      <div class="dbv"></div><div class="ms"><span class="m" role="button" tabindex="0" data-sid="${s.id}">Mute</span><span class="s" role="button" tabindex="0" data-sid="${s.id}"${s.kind === 'in' ? '' : ' hidden'}>Solo</span>${s.kind === 'bus' ? '' : `<span class="rc" role="button" tabindex="0" data-sid="${s.id}">Rec</span>`}${bare ? `<span class="gomix" role="button" tabindex="0">Mixer</span>` : ''}</div></div>`;
  }
  function renderMixer() {
    vEl.className = 'view desk';
    const parts = S.map((s, i) => (s.id === 'stream' ? '<div class="gap"></div>' : '') + stripHtml(s));
    vEl.innerHTML = parts.join('');
    hook(S, vEl);
  }
  function hook(list, root) {
    meters = [];
    list.forEach(s => { const el = $(`.strip[data-sid=${s.id}]`, root); s.el = el; updStrip(s); $$('.mt div', el).forEach(m => meters.push({ s, u: $('u', m), h: $('s', m), hold: 0, ph: Math.random() * 9 })); });
  }
  const stripsView = () => view === 'mixer' || view === 'io' || view === 'racks';
  function updStrip(s) {
    const el = s.el; if (!el || !el.isConnected) return;
    const f = dBtoF(s.db), inset = 6;
    const ft = $('.ft', el), h = ft.clientHeight || 280, usable = h - inset * 2 - 13;
    $('.cap', el).style.top = (inset + (1 - f) * usable) + 'px';
    $('.fill', el).style.height = (f * usable + 6) + 'px';
    ft.setAttribute('aria-valuenow', s.db); ft.setAttribute('aria-valuetext', fmtDb(s.db));
    $('.dbv', el).textContent = fmtDb(s.db);
    $('.m', el).classList.toggle('on', s.mute); $('.s', el).classList.toggle('on', s.solo); const rc = $('.rc', el); if (rc) rc.classList.toggle('on', s.arm); const mc = $('.mapchip', el); if (mc) mc.textContent = mapText(s); $('.dev', el).textContent = s.d;
    $$('.slot:not(.add)', el).forEach((n, i) => n.classList.toggle('byp', !!s.v[i].byp));
  }
  /* strip levels, in dB, from the routing, mutes and solos */
  const t0 = performance.now();
  function sigDb(s, t, ph) { return s.sig + Math.sin(t / 430 + ph) * 5 + Math.sin(t / 140 + ph * 3) * 2.2 + Math.random() * 1.2; }
  function levels(t) {
    const L = {}, sa = soloAny();
    INS.forEach((s, i) => { L[s.id] = (s.mute || (sa && !s.solo)) ? -99 : sigDb(s, t, i * 2.1) + s.db + (s.trim - .5) * 24; });
    const feed = (dst, srcs) => { let m = -99; srcs.forEach(x => { if (R[x.id + '>' + dst.id] && L[x.id] > m) m = L[x.id]; }); return m; };
    L.busA = byId.busA.mute ? -99 : feed(byId.busA, INS) + byId.busA.db;
    OUTS.forEach(o => { L[o.id] = o.mute ? -99 : Math.max(feed(o, INS), feed(o, [byId.busA]) ) + o.db; });
    return L;
  }
  function tick(t) {
    if (view === 'mixer' || view === 'io' || view === 'racks') {
      const L = levels(t);
      meters.forEach(m => {
        const db = L[m.s.id] - (m.ph % 2 > 1 ? 1.2 : 0), p = clamp((db + 60) / 72 * 100, 2, 99);
        m.u.style.height = p + '%'; m.hold = Math.max(p, m.hold - .3); m.h.style.bottom = m.hold + '%'; m.h.style.display = db < -59 ? 'none' : '';
      });
    } else if (view === 'record') updRecord();
    if (!still) requestAnimationFrame(tick);
  }

  /* ---------- Racks ---------- */
  let touch = null;
  function updTouch() {
    const n = $('#tsn'), v = $('#tsv'), t = $('#tsl'); if (!n) return;
    if (!touch) { n.textContent = '--'; v.textContent = '--'; t.style.setProperty('--v', 0); return; }
    const kn = $(`[data-ref="${touch.ref}"]`, vEl), val = kn ? +kn.dataset.v : 0;
    n.textContent = touch.label; v.textContent = Math.round(val * 100); t.style.setProperty('--v', val);
  }
  function renderRacks() {
    vEl.className = 'view racks5';
    const s = byId[sel], sl = s.v[selSlot] || null, dests = destsOf(s);
    const opt = S.map(x => `<option value="${x.id}"${x.id === sel ? ' selected' : ''}>${x.n}</option>`).join('');
    const chain = s.v.map((x, i) => `<div class="card${i === selSlot ? ' sel' : ''}${x.vst ? '' : ' bi'}${x.byp ? ' byp' : ''}" data-ci="${i}" tabindex="0" role="button"><span class="grip" aria-hidden="true">⋮⋮</span><b>${esc(x.n)}</b><em>${x.vst ? 'VST3' : 'Built-in'}</em><button class="tg" data-tg="${i}" aria-pressed="${!x.byp}" title="Bypass">${x.byp ? 'Off' : 'On'}</button><button class="rm" data-rm="${i}" aria-label="Remove ${esc(x.n)}">×</button></div>`).join('');
    const params = sl ? PARAMS[sl.n] || ['Param 1', 'Param 2', 'Param 3', 'Param 4'] : [];
    const bay = sl ? `<div class="bayhead"><b>${esc(sl.n)}</b><span>${sl.vst ? 'VST3 plugin, running in its own process' : 'Built-in effect'}</span></div><div class="baykn">${params.map((p, i) => knobHtml(p, sl.p[i], `p:${s.id}:${i}`, 'var(--violet)')).join('')}</div>`
      : `<div class="empty"><b>No plugins on this strip.</b><br>Use + Add VST3 above to load one.</div>`;
    const sends = dests.map(d => `<button class="chip" data-send="${s.id}>${d.id}" aria-pressed="${!!R[s.id + '>' + d.id]}" style="--k:var(${d.k})">${d.n}</button>`).join('') || '<span class="hint">Outputs have no sends.</span>';
    vEl.innerHTML = `<div class="c1"><div class="rh">${s.kind === 'in' ? 'INPUT' : s.kind === 'bus' ? 'BUS' : 'OUTPUT STRIP'}</div><select id="racksel" aria-label="Strip">${opt}</select>${stripHtml(s, true)}</div>
      <div class="c2"><div class="rh">INSERTS</div><div class="chain">${chain}</div><button class="addvst" data-add="${s.id}">+ Add VST3</button></div>
      <div class="c3"><div class="rh">PLUGIN EDITOR</div><div class="bay" style="--k:var(--violet)">${bay}</div></div>
      <div class="c4"><span id="tsv">--</span><div class="tsl" id="tsl" role="slider" tabindex="0" aria-label="Touch slide" aria-valuemin="0" aria-valuemax="100"><i></i></div><small>TOUCH SLIDE</small><span id="tsn">--</span></div>
      <div class="c5"><div class="rh">OUTPUT</div><div class="oh">Output / Bus</div><div class="chips2">${sends}</div></div>`;
    hook([s], vEl); updTouch();
  }

  /* ---------- Patches ---------- */
  function renderPatches() {
    vEl.className = 'view patches';
    const W = 1000, H = 430, col = { in: 110, bus: 500, out: 890 };
    const ys = (arr, top, bot) => Object.fromEntries(arr.map((s, i) => [s.id, top + (bot - top) * (arr.length === 1 ? .5 : i / (arr.length - 1))]));
    const Y = { ...ys(INS, 70, 360), ...ys([byId.busA], 215, 215), ...ys(OUTS, 120, 310) };
    const X = s => col[s.kind], act = patchSel, n = Object.keys(R).length;
    let cables = '';
    Object.keys(R).forEach(k => { const [a, b] = k.split('>'), A = byId[a], B = byId[b]; const hot = !act || act === a || act === b; const x1 = X(A) + 62, x2 = X(B) - 62, mx = (x1 + x2) / 2;
      cables += `<path d="M${x1} ${Y[a]}C${mx} ${Y[a]} ${mx} ${Y[b]} ${x2} ${Y[b]}" fill="none" stroke="var(${A.k})" stroke-width="${hot && act ? 3 : 2}" stroke-dasharray="7 5" opacity="${hot ? .95 : .18}"/>`; });
    const node = s => { const on = act === s.id, up = s.n.toUpperCase();
      return `<g class="node${on ? ' on' : ''}" data-node="${s.id}" tabindex="0" role="button" aria-label="${s.n}${on ? ', selected' : ''}" transform="translate(${X(s) - 62} ${Y[s.id] - 20})"><rect width="124" height="40" rx="20" fill="var(--strip)" stroke="var(${s.k})" stroke-width="${on ? 3 : 1.6}"/><text x="18" y="25" fill="var(${s.k})" font-size="12.5" font-weight="700" letter-spacing=".05em">${up}</text><path d="M101 18l4 4 4-4" fill="none" stroke="var(--dim)" stroke-width="1.5"/>${s.kind !== 'out' ? `<circle cx="124" cy="20" r="5" fill="var(--bg)" stroke="var(${s.k})" stroke-width="1.6"/>` : ''}${s.kind !== 'in' ? `<circle cx="0" cy="20" r="5" fill="var(--bg)" stroke="var(${s.k})" stroke-width="1.6"/>` : ''}</g>`; };
    const help = !act ? 'Click an input or bus, then click where it should send. Click again to disconnect.' : `${byId[act].n} selected. Click ${byId[act].kind === 'in' ? 'an output or bus' : 'an output'} to connect or disconnect it. Click ${byId[act].n} again to clear.`;
    vEl.innerHTML = `<div class="vh"><b>Patches</b><span>${INS.length} inputs - 1 buses - ${OUTS.length} outputs - ${n} patches</span></div><div class="phelp">${help}</div><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Signal flow: inputs on the left, bus in the middle, outputs on the right">${cables}${S.map(node).join('')}</svg>`;
    meters = [];
  }

  /* ---------- I/O ---------- */
  function renderIO() {
    vEl.className = 'view io';
    const kinds = { in: INS, bus: [byId.busA], out: OUTS }, rows = kinds[ioTab];
    const names = { in: 'Inputs', out: 'Outputs', bus: 'Buses' }, add = { in: '+ Ch', out: '+ Out', bus: '+ Bus' };
    const tabs = ['in', 'out', 'bus'].map(k => `<button class="subtab${k === ioTab ? ' on' : ''}" data-io="${k}">${names[k]}</button>`).join('');
    vEl.innerHTML = `<div class="subtabs">${tabs}</div><div class="addrow2"><button data-add>${add[ioTab]}</button></div><div class="lane">${names[ioTab]}</div><div class="iostrips">${rows.map(stripHtml).join('')}</div><p class="hint foot">System loopback (WASAPI) is capture-only and never owns the clock. It captures the Windows default multimedia output, so playback sent to another endpoint can read silence.</p>`;
    hook(rows, vEl);
  }

  /* ---------- Saves ---------- */
  function renderSaves() {
    vEl.className = 'view saves2';
    const today = new Date(), mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], when = today.getDate() + ' ' + mon[today.getMonth()] + ' ' + today.getFullYear();
    const cards = saves.map((x, i) => {
      const cnt = i === activeSave ? snaps.length : 1, meta = (x.auto ? 'Autosave - previous session - ' : 'Modified ' + when + ' - ') + cnt + ' snapshot' + (cnt === 1 ? '' : 's');
      const open = openSave === i;
      const name = renaming === i ? `<input class="ren" id="renin" value="${esc(x.n)}" aria-label="Save name">` : `<b>${esc(x.n)}</b>`;
      const btns = x.auto ? '<button class="mini" data-load="' + i + '">Load</button>' :
        `<button class="mini def${x.def ? ' on' : ''}" data-def="${i}" aria-pressed="${!!x.def}">DEF</button><button class="mini" data-load="${i}">Load</button><button class="mini" data-edit="${i}">${renaming === i ? 'Done' : 'Edit'}</button><button class="mini del" data-del="${i}">Delete</button>`;
      let body = '';
      if (open) {
        body = i === activeSave
          ? `<div class="snaps">${snaps.map((s2, k) => `<div class="srow${k === scene ? ' on' : ''}" data-snap="${k}" tabindex="0" role="button"><b>${esc(s2.n)}</b>${k === scene ? '<span class="tag">live</span>' : ''}</div>`).join('')}<div class="btnrow"><button class="mini" data-act="snap">Snapshot</button><button class="mini" data-act="delsnap"${scene === 0 ? ' disabled' : ''}>Delete snapshot</button></div><p class="hint">A snapshot stores levels, mutes, solos, routing and plugin settings. Recalling one never touches devices or buffer size.</p></div>`
          : '<div class="snaps"><p class="hint">Load this save to see and recall its snapshots.</p></div>';
      }
      return `<div class="scard${x.auto ? ' dim' : ''}${i === activeSave ? ' cur' : ''}${x.def ? ' isdef' : ''}"><div class="shead"><button class="chev" data-open="${i}" aria-expanded="${open}" aria-label="Show snapshots">${open ? '⌄' : '›'}</button>${name}<span class="meta">${meta}</span><span class="bt">${btns}</span></div>${body}</div>`;
    }).join('');
    vEl.innerHTML = `<div class="vh"><b>Saves</b><span>${saves.length} saves</span></div>${cards}`;
    meters = [];
    const ri = $('#renin'); if (ri) { ri.focus(); ri.select(); }
  }
  let openSave = null, renaming = null;
  function capture() { return JSON.stringify({ s: S.map(s => [s.id, s.db, s.mute, s.solo, s.trim, s.pan, s.v.map(x => [x.n, x.vst, x.byp, x.p.slice()])]), R }); }
  function recall(txt) {
    const o = JSON.parse(txt);
    o.s.forEach(([id, db, m, so, tr, pa, v]) => { const s = byId[id]; s.db = db; s.mute = m; s.solo = so; s.trim = tr; s.pan = pa; s.v = v.map(([n, vst, byp, p]) => ({ n, vst, byp, p })); });
    Object.keys(R).forEach(k => delete R[k]); Object.assign(R, o.R);
  }
  snaps[0].st = capture();
  function syncScenes() { const sel2 = $('#scenes'); sel2.innerHTML = snaps.map((x, i) => `<option value="${i}"${i === scene ? ' selected' : ''}>${esc(x.n)}</option>`).join(''); }

  /* ---------- Record ---------- */
  const fmtT = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
  function renderRecord() {
    vEl.className = 'view rec2';
    const n = S.filter(s => s.arm).length;
    const arms = S.filter(s => s.kind !== 'bus').map(s => `<label class="arm" style="--k:var(${s.k})"><input type="checkbox" data-arm="${s.id}"${s.arm ? ' checked' : ''}${recOn ? ' disabled' : ''}><span></span>${s.n}<small>${s.kind === 'in' ? 'channel' : 'output'}</small></label>`).join('');
    const tk = takes.length ? takes.map((t, i) => `<div class="srow${playing === i ? ' on' : ''}" data-take="${i}" tabindex="0" role="button"><b>${t.n}</b><span class="hint">${fmtT(t.sec)}, ${t.tr} track${t.tr === 1 ? '' : 's'}, ${rec.fmt.replace(' WAV', '')}</span></div>`).join('') : '<p class="hint">No recordings yet. Arm a track, press Record, then Stop.</p>';
    vEl.innerHTML = `<div class="vh"><b>Record</b><span>${n ? n + ' track' + (n === 1 ? '' : 's') + ' armed' : 'No tracks armed'}</span></div>
      <div class="rrow"><button class="recbtn${recOn ? ' on' : ''}" data-act="rec">${recOn ? 'Stop' : 'Record'}</button><span class="clock" id="rclock">${recOn ? '' : ''}</span><span class="hint" id="rinfo"></span><span style="flex:1"></span><button class="mini" data-act="patchrec">Patch</button></div>
      <div class="rrow"><button class="mini" data-act="folder">Record folder...</button><span class="hint">${rec.folder || 'No folder chosen'}</span><span style="flex:1"></span>
        <select data-rec="fmt" aria-label="Format">${['16-bit WAV', '24-bit WAV', '32-bit float WAV'].map(x => `<option${x === rec.fmt ? ' selected' : ''}>${x}</option>`).join('')}</select>
        <select data-rec="pre" aria-label="Tap point">${['Pre-fader', 'Post-fader'].map(x => `<option${x === rec.pre ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
      <div class="rrow tr"><button class="mini" data-act="play">Play</button><button class="mini" data-act="stop">Stop</button><button class="mini${rec.loop ? ' on' : ''}" data-act="loop" aria-pressed="${rec.loop}">Loop</button><div class="pbar" id="pbar"><i></i></div><span class="hint" id="ptime">0:00 / 0:00</span></div>
      <div class="rh">TRACKS - ARM TO RECORD</div><div class="arms">${arms}</div>
      <div class="rrow" style="margin-top:14px"><div class="rh" style="margin:0">RECORDINGS</div><span style="flex:1"></span><button class="mini" disabled>Recover unfinished</button><button class="mini" data-act="refresh">Refresh</button></div>${tk}`;
    meters = []; updRecord();
  }
  function updRecord() {
    const c = $('#rclock'); if (c && recOn) { const sec = (performance.now() - recT) / 1000, n = S.filter(s => s.arm).length; c.textContent = fmtT(sec); $('#rinfo').textContent = n + ' tracks · ' + (sec * n * 0.29).toFixed(1) + ' MB · 0 dropped frames'; }
    const pb = $('#pbar'); if (!pb) return;
    if (playing != null && takes[playing]) { const len = takes[playing].sec, el = (performance.now() - playT) / 1000; let pos = el; if (pos >= len) { if (rec.loop) { playT = performance.now(); pos = 0; } else { playing = null; renderRecord(); return; } } $('i', pb).style.width = (pos / len * 100) + '%'; $('#ptime').textContent = fmtT(pos) + ' / ' + fmtT(len); }
  }

  /* ---------- Settings ---------- */
  const TUN = [['lowIn', 'Low-latency input (1-block read delay)', 1], ['sameDev', 'Same-device input (one-block start)', 0], ['lowOut', 'Low-latency outputs (2-block FIFO) - reopens outputs', 1], ['scrub', 'Scrub non-finite samples at inserts', 0], ['cap', 'Cap WASAPI channel probe', 0], ['excl', 'Prefer exclusive mode', 0], ['minFifo', 'Minimal clock FIFO - reopens devices', 0], ['sliced', 'Deadline-aware sliced rendering', 0], ['reloadYR', 'Reload streams that stay yellow/red', 0]];
  const BUFS = ['Auto (driver default)', '64', '128', '256', '512', '1024'];
  let cur = { bin: 'Auto (driver default)', bout: 'Auto (driver default)', max: 8, tun: Object.fromEntries(TUN.map(t => [t[0], !!t[2]])) };
  let pend = JSON.parse(JSON.stringify(cur));
  const smp = () => cur.bout.startsWith('Auto') ? 128 : +cur.bout;
  const sdirty = () => JSON.stringify(cur) !== JSON.stringify(pend);
  function renderSettings() {
    vEl.className = 'view set2';
    const d = sdirty(), sm = smp(), ms = Math.round(sm / 48 * 2 + (asio ? 1 : 6));
    const buf = (id, label, v) => `<div class="field"><label for="${id}">${label}</label><select id="${id}" data-buf="${id}">${BUFS.map(b => `<option${b === v ? ' selected' : ''}>${b}</option>`).join('')}</select></div>`;
    const tun = TUN.map(t => `<label class="lamp"><input type="checkbox" data-tun="${t[0]}"${pend.tun[t[0]] ? ' checked' : ''}><span></span><b>${t[1]}</b></label>`).join('');
    vEl.innerHTML = `<div class="vh"><b>Settings</b><span class="ok">No audio errors</span><span style="flex:1"></span><button class="mini" data-act="revert"${d ? '' : ' disabled'}>Revert</button><button class="mini ap" data-act="apply"${d ? '' : ' disabled'}>Apply</button></div>
      <div class="sec"><div class="rh">AUDIO STATUS</div><div class="stat4"><div><small>CLOCK</small>${esc(byId.stream.d)} · 48 kHz</div><div><small>LATENCY (EST.)</small>${ms} ms</div><div><small>BUFFER</small>${sm} samples${asio ? ' · ASIO' : ''}</div></div></div>
      <div class="sec"><div class="rh">BUFFER SIZE</div><div class="flds">${buf('bin', 'Input buffer', pend.bin)}${buf('bout', 'Output buffer', pend.bout)}</div><div class="btnrow"><button class="mini" data-act="asio">${asio ? 'Back to WASAPI' : 'Force ASIO'}</button><button class="mini" data-act="find">Find low-latency setting</button><button class="mini" data-act="reload">Reload All Audio Devices</button></div></div>
      <div class="sec"><div class="rh">ROUND-TRIP LATENCY <span class="beta">BETA</span></div><div class="big">${rt || 'Not measured'}</div><div class="warn">${rt ? 'Connect a cable from the clock output to the input chosen in Listen on.' : 'The click leaves through the clock output, so you need a cable from it back into an input.'}</div><div class="hint">Render load: waiting for audio</div><div class="btnrow"><label class="inl">Listen on <select aria-label="Listen on"><option>Any open input</option>${INS.map(s => `<option>${esc(s.n)}</option>`).join('')}</select></label><button class="mini" data-act="rt">Measure Round-Trip</button></div></div>
      <div class="sec"><div class="rh">LATENCY TUNING <span class="beta">OPT-IN</span> <span class="beta">BETA</span></div><div class="tuns">${tun}</div><div class="field"><label>Max channels</label><div class="step"><button class="mini" data-step="-1" aria-label="Fewer channels">-</button><output>${pend.max} ch</output><button class="mini" data-step="1" aria-label="More channels">+</button></div></div></div>
      <div class="sec"><div class="rh">METERS AND APP</div><div class="field"><label>Second meter readout</label><div class="seg"><button data-meter="RMS" aria-pressed="${meterMode === 'RMS'}">RMS</button><button data-meter="LUFS" aria-pressed="${meterMode === 'LUFS'}">LUFS</button></div></div>
      <label class="lamp"><input type="checkbox" data-opt="tray"${opts.tray ? ' checked' : ''}><span></span><b>Minimize to system tray when closed</b></label><label class="lamp"><input type="checkbox" data-opt="hidden"${opts.hidden ? ' checked' : ''}><span></span><b>Keep hidden plugin editors running</b></label><div class="btnrow"><button class="mini" data-act="quar">Clear Fault Quarantine</button></div></div>`;
    meters = [];
  }
  let rt = '', playing = null, playT = 0;
  const rec = { fmt: '24-bit WAV', pre: 'Pre-fader', loop: false, folder: '' };

  /* ---------- view switch ---------- */
  const views = { mixer: renderMixer, racks: renderRacks, patches: renderPatches, io: renderIO, saves: renderSaves, record: renderRecord, settings: renderSettings };
  function go(v) {
    view = v; $$('.bar .tab[data-v]').forEach(t => { const on = t.dataset.v === v; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    closeMenu(); views[v](); $('#addrow').style.display = v === 'mixer' ? '' : 'none';
    win.classList.toggle('is-mixer', v === 'mixer');
    requestAnimationFrame(() => { if (v === 'mixer' || v === 'io') S.forEach(updStrip); });
    if (still) tick(performance.now());
  }

  /* ---------- plugin menu ---------- */
  let menuEl = null;
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } }
  function openMenu(anchor, sid) {
    closeMenu();
    const s = byId[sid];
    const m = document.createElement('div'); m.className = 'pmenu'; m.setAttribute('role', 'menu');
    m.innerHTML = `<div class="mh">ADD PLUGIN</div><div class="mg">Built-In effects</div>${BUILTIN.map(n => `<button role="menuitem" data-addfx="${n}">${n}</button>`).join('')}<div class="mg">VST3 (demo list)</div>${DEMO_VST.map(n => `<button role="menuitem" data-addvst="${n}">${n}</button>`).join('')}<div class="mg">Add plugin folder...</div><div class="mg">Rescan plugin folders</div>`;
    win.appendChild(m); menuEl = m; m.dataset.sid = sid;
    const a = anchor.getBoundingClientRect(), w = win.getBoundingClientRect();
    m.style.left = clamp(a.left - w.left, 6, w.width - 210) + 'px'; m.style.top = clamp(a.bottom - w.top + 4, 40, w.height - m.offsetHeight - 6) + 'px';
    $('button', m).focus();
  }
  function openDeviceMenu(anchor, sid) {
    closeMenu(); const s = byId[sid];
    if (s.kind === 'bus') { toast('Aux buses have no device. They mix the channels you send to them.'); return; }
    const m = document.createElement('div'); m.className = 'pmenu'; m.setAttribute('role', 'menu'); m.dataset.sid = sid;
    m.innerHTML = `<div class="mh">${s.kind === 'in' ? 'INPUT DEVICE' : 'OUTPUT DEVICE'}</div>` + DEVICES[s.kind].map(d => `<button role="menuitem" data-setdev="${esc(d)}"${d === s.d ? ' class="cur"' : ''}>${esc(d)}</button>`).join('');
    win.appendChild(m); menuEl = m;
    const a = anchor.getBoundingClientRect(), w = win.getBoundingClientRect();
    m.style.left = clamp(a.left - w.left, 6, w.width - 210) + 'px'; m.style.top = clamp(a.bottom - w.top + 4, 40, w.height - m.offsetHeight - 6) + 'px'; $('button', m).focus();
  }
  function addSlot(sid, name, vst) {
    const s = byId[sid]; if (s.v.length >= 6) { toast('This demo holds six slots per strip. The app allows 64.'); return; }
    s.v.push(slot(name, vst)); selSlot = s.v.length - 1; mark(); closeMenu();
    if (view === 'racks') renderRacks();
    else if (stripsView()) { const el = s.el, rep = document.createElement('div'); rep.innerHTML = stripHtml(s); const nu = rep.firstElementChild; el.replaceWith(nu); s.el = nu; meters = meters.filter(m => m.s !== s); $$('.mt div', nu).forEach(mm => meters.push({ s, u: $('u', mm), h: $('s', mm), hold: 0, ph: Math.random() * 9 })); updStrip(s); }
    else views[view]();
    toast(name + ' added to ' + s.n);
  }

  /* ---------- drag ---------- */
  function dragFader(ev, ft) {
    const s = byId[ft.dataset.sid], horiz = ft.classList.contains('h'); ev.preventDefault(); ft.setPointerCapture(ev.pointerId);
    const move = e => { const r = ft.getBoundingClientRect(); const f = horiz ? (e.clientX - r.left - 7) / (r.width - 14) : 1 - (e.clientY - r.top - 12) / (r.height - 24); s.db = clamp(fToDb(clamp(f, 0, 1)), -60, 12); mark(); updStrip(s); if (still) tick(performance.now()); };
    move(ev); ft.addEventListener('pointermove', move); const up = () => { ft.removeEventListener('pointermove', move); ft.removeEventListener('pointerup', up); ft.removeEventListener('pointercancel', up); }; ft.addEventListener('pointerup', up); ft.addEventListener('pointercancel', up);
  }
  function dragKnob(ev, kn) {
    ev.preventDefault(); kn.setPointerCapture(ev.pointerId); const y0 = ev.clientY, v0 = +kn.dataset.v; touch = { ref: kn.dataset.ref, label: kn.getAttribute('aria-label') }; updTouch();
    const move = e => setKnob(kn, v0 + (y0 - e.clientY) / 140); kn.addEventListener('pointermove', move);
    const up = () => { kn.removeEventListener('pointermove', move); kn.removeEventListener('pointerup', up); kn.removeEventListener('pointercancel', up); }; kn.addEventListener('pointerup', up); kn.addEventListener('pointercancel', up);
  }

  /* ---------- events ---------- */
  $$('.bar .tab[data-v]').forEach(t => t.addEventListener('click', () => go(t.dataset.v)));
  $('.bar').addEventListener('keydown', e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const tabs = $$('.bar .tab[data-v]'), i = tabs.findIndex(t => t.classList.contains('on')); const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; go(n.dataset.v); n.focus(); });
  function dragTouch(ev, tl) {
    if (!touch) { toast('Touch a knob first. This slider follows the last one you touched.'); return; }
    ev.preventDefault(); tl.setPointerCapture(ev.pointerId);
    const move = e => { const r = tl.getBoundingClientRect(), kn = $(`[data-ref="${touch.ref}"]`, vEl); if (kn) setKnob(kn, 1 - (e.clientY - r.top) / r.height); };
    move(ev); tl.addEventListener('pointermove', move); const up = () => { tl.removeEventListener('pointermove', move); tl.removeEventListener('pointerup', up); tl.removeEventListener('pointercancel', up); }; tl.addEventListener('pointerup', up); tl.addEventListener('pointercancel', up);
  }
  vEl.addEventListener('pointerdown', e => {
    const tl = e.target.closest('.tsl'); if (tl) { dragTouch(e, tl); return; }
    const ft = e.target.closest('.ft'); if (ft) { dragFader(e, ft); return; }
    const kn = e.target.closest('.knob'); if (kn) dragKnob(e, kn);
  });
  vEl.addEventListener('dblclick', e => {
    const ft = e.target.closest('.ft'); if (ft) { const s = byId[ft.dataset.sid]; s.db = s.def; updStrip(s); mark(); return; }
    const kn = e.target.closest('.knob'); if (kn) setKnob(kn, kn.dataset.ref.startsWith('p:') ? .5 : .5);
  });
  vEl.addEventListener('contextmenu', e => {
    const sl = e.target.closest('.slot:not(.add)'); if (sl) { e.preventDefault(); const s = byId[sl.dataset.sid]; const [n] = s.v.splice(+sl.dataset.i, 1); mark(); renderMixerStrip(s); toast(n.n + ' removed'); return; }
    const c = e.target.closest('.card[data-ci]'); if (c) { e.preventDefault(); removeCard(+c.dataset.ci); }
  });
  function renderMixerStrip(s) { const rep = document.createElement('div'); rep.innerHTML = stripHtml(s); const nu = rep.firstElementChild; s.el.replaceWith(nu); s.el = nu; meters = meters.filter(m => m.s !== s); $$('.mt div', nu).forEach(mm => meters.push({ s, u: $('u', mm), h: $('s', mm), hold: 0, ph: Math.random() * 9 })); updStrip(s); }
  function removeCard(i) { const s = byId[sel], [n] = s.v.splice(i, 1); selSlot = clamp(selSlot, 0, Math.max(0, s.v.length - 1)); mark(); renderRacks(); toast(n.n + ' removed'); }
  vEl.addEventListener('keydown', e => {
    const ft = e.target.closest('.ft');
    if (ft) { const s = byId[ft.dataset.sid]; let d = 0; if (e.key === 'ArrowUp' || e.key === 'ArrowRight') d = 1; if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') d = -1; if (e.key === 'Home') { s.db = s.def; } else if (d) { s.db = clamp(Math.round(s.db + d * (e.shiftKey ? 5 : 1)), -60, 12); } else return; e.preventDefault(); mark(); updStrip(s); return; }
    const kn = e.target.closest('.knob'); if (kn && /Arrow/.test(e.key)) { e.preventDefault(); setKnob(kn, +kn.dataset.v + (/Up|Right/.test(e.key) ? .05 : -.05)); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]:not(button), .card, .node')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    if (e.key === 'Delete' && e.target.matches('.card[data-ci]')) removeCard(+e.target.dataset.ci);
  });
  vEl.addEventListener('click', e => {
    const t = e.target;
    let el;
    if ((el = t.closest('.addvst'))) { openMenu(el, el.dataset.add); return; }
    if (t.closest('.gomix')) { go('mixer'); return; }
    if (t.closest('button[data-add=""]')) { toast('The full app adds channels, buses and outputs here. This demo keeps a fixed rig.'); return; }
    if ((el = t.closest('.ms .m'))) { const s = byId[el.dataset.sid]; s.mute = !s.mute; mark(); stripsView() ? updStrip(s) : el.classList.toggle('on', s.mute); return; }
    if ((el = t.closest('.ms .s'))) { const s = byId[el.dataset.sid]; s.solo = !s.solo; mark(); stripsView() ? updStrip(s) : el.classList.toggle('on', s.solo); return; }
    if ((el = t.closest('.ms .rc'))) { const s = byId[el.dataset.sid]; s.arm = !s.arm; updStrip(s); toast(s.n + (s.arm ? ' armed for recording' : ' disarmed')); return; }
    if ((el = t.closest('.mapchip'))) { const s = byId[el.dataset.map]; if (s.kind === 'out') s.from = s.from === '1/2' ? '3/4' : '1/2'; else s.map = s.map === 'Mono' ? 'Stereo' : 'Mono'; mark(); updStrip(s); return; }
    if ((el = t.closest('.dev'))) { openDeviceMenu(el, el.dataset.dev); return; }
    if ((el = t.closest('.slot.add'))) { openMenu(el, el.dataset.sid); return; }
    if ((el = t.closest('.slot'))) { const s = byId[el.dataset.sid], x = s.v[+el.dataset.i]; x.byp = !x.byp; mark(); updStrip(s); toast(x.n + (x.byp ? ' bypassed' : ' active')); return; }
    if ((el = t.closest('[data-pick]'))) { sel = el.dataset.pick; selSlot = 0; renderRacks(); return; }
    if ((el = t.closest('[data-tg]'))) { const x = byId[sel].v[+el.dataset.tg]; x.byp = !x.byp; mark(); renderRacks(); e.stopPropagation(); return; }
    if ((el = t.closest('[data-rm]'))) { removeCard(+el.dataset.rm); return; }
    if ((el = t.closest('.card[data-ci]'))) { selSlot = +el.dataset.ci; renderRacks(); return; }
    if ((el = t.closest('[data-send]'))) { const k = el.dataset.send; R[k] ? delete R[k] : R[k] = 1; mark(); el.setAttribute('aria-pressed', !!R[k]); drawMatrix(); return; }
    if ((el = t.closest('[data-node]'))) {
      const id = el.dataset.node, s = byId[id];
      if (!patchSel) { if (s.kind === 'out') { toast('Outputs are destinations. Pick an input or bus first.'); return; } patchSel = id; }
      else if (patchSel === id) patchSel = null;
      else { const src = byId[patchSel]; if (!destsOf(src).includes(s)) toast(src.n + ' can’t send to ' + s.n + '.'); else { const k = patchSel + '>' + id; R[k] ? delete R[k] : R[k] = 1; mark(); drawMatrix(); toast(src.n + (R[k] ? ' now sends to ' : ' no longer sends to ') + s.n); } }
      renderPatches(); return;
    }
    if ((el = t.closest('[data-io]'))) { ioTab = el.dataset.io; renderIO(); return; }
    if ((el = t.closest('[data-open]'))) { const i = +el.dataset.open; openSave = openSave === i ? null : i; renderSaves(); return; }
    if ((el = t.closest('[data-def]'))) { const i = +el.dataset.def; saves.forEach((x, k) => x.def = k === i); renderSaves(); toast(saves[i].n + ' will load at startup'); return; }
    if ((el = t.closest('[data-load]'))) { const i = +el.dataset.load; if (i !== activeSave) { activeSave = i; snaps = [snaps[0]]; scene = 0; recall(snaps[0].st); syncScenes(); drawMatrix(); } openSave = i; renderSaves(); toast('Loaded ' + saves[i].n); return; }
    if ((el = t.closest('[data-edit]'))) { const i = +el.dataset.edit; if (renaming === i) { const v = ($('#renin').value || '').trim(); if (v) saves[i].n = v; renaming = null; } else renaming = i; renderSaves(); return; }
    if ((el = t.closest('[data-del]'))) { const i = +el.dataset.del; if (saves.filter(x => !x.auto).length < 2) { toast('Keep at least one save.'); return; } const n = saves[i].n; saves.splice(i, 1); if (activeSave >= i) activeSave = Math.max(0, activeSave - (activeSave === i ? 0 : 1)); if (saves[activeSave] && saves[activeSave].auto && saves.length > 1) activeSave = 0; openSave = null; renderSaves(); toast(n + ' deleted'); return; }
    if ((el = t.closest('[data-take]'))) { playing = +el.dataset.take; playT = performance.now(); renderRecord(); return; }
    if ((el = t.closest('[data-step]'))) { pend.max = clamp(pend.max + (+el.dataset.step) * 2, 2, 64); renderSettings(); return; }
    if ((el = t.closest('[data-snap]'))) { scene = +el.dataset.snap; recall(snaps[scene].st); syncScenes(); renderSaves(); toast('Recalled ' + snaps[scene].n); drawMatrix(); return; }
    if ((el = t.closest('[data-meter]'))) { meterMode = el.dataset.meter; renderSettings(); return; }
    if ((el = t.closest('[data-act]'))) act(el.dataset.act);
  });
  vEl.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.arm) { byId[t.dataset.arm].arm = t.checked; renderRecord(); }
    else if (t.dataset.opt) opts[t.dataset.opt] = t.checked;
    else if (t.dataset.buf) { pend[t.dataset.buf] = t.value; renderSettings(); }
    else if (t.dataset.tun) { pend.tun[t.dataset.tun] = t.checked; renderSettings(); }
    else if (t.dataset.rec) rec[t.dataset.rec] = t.value;
    else if (t.id === 'racksel') { sel = t.value; selSlot = 0; renderRacks(); }
    else if (t.id === 'renin') { /* committed on Done */ }
  });
  function act(a) {
    if (a === 'snap') snapshot();
    else if (a === 'delsnap') { snaps.splice(scene, 1); scene = 0; recall(snaps[0].st); syncScenes(); renderSaves(); drawMatrix(); }
    else if (a === 'rec') {
      if (!recOn) { if (!S.some(s => s.arm)) { toast('Arm at least one track first.'); return; } recOn = true; recT = performance.now(); }
      else { recOn = false; const sec = Math.floor((performance.now() - recT) / 1000), d = new Date(), p = n => String(n).padStart(2, '0'); takes.unshift({ n: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`, sec: Math.max(1, sec), tr: S.filter(s => s.arm).length }); toast('Take saved'); }
      renderRecord();
    }
    else if (a === 'play') { if (!takes.length) { toast('No recordings yet. Record a take first.'); return; } if (playing == null) playing = 0; playT = performance.now(); renderRecord(); }
    else if (a === 'stop') { playing = null; renderRecord(); }
    else if (a === 'loop') { rec.loop = !rec.loop; renderRecord(); }
    else if (a === 'folder') { rec.folder = rec.folder ? '' : 'Documents\\PluginRack Recordings'; renderRecord(); }
    else if (a === 'refresh') { renderRecord(); toast('Recordings refreshed'); }
    else if (a === 'patchrec') go('patches');
    else if (a === 'apply') { cur = JSON.parse(JSON.stringify(pend)); status(); renderSettings(); toast('Applied. Output buffer is ' + (smp()) + ' samples.'); }
    else if (a === 'revert') { pend = JSON.parse(JSON.stringify(cur)); renderSettings(); }
    else if (a === 'asio') { asio = !asio; status(); renderSettings(); toast(asio ? 'Clock switched to ASIO' : 'Clock back on WASAPI'); }
    else if (a === 'find') toast('Stepping the buffer down one size at a time. The app listens about 45 s per step.');
    else if (a === 'rt') { rt = 'No return'; renderSettings(); }
    else if (a === 'reload') toast('Audio devices reloaded');
    else if (a === 'quar') toast('Fault quarantine cleared');
  }
  function snapshot() { const n = 'Snapshot ' + snaps.length; if (snaps.length >= 32) { toast('A save holds 32 snapshots.'); return; } snaps.push({ n, st: capture() }); scene = snaps.length - 1; syncScenes(); if (view === 'saves') renderSaves(); toast(n + ' captured'); }
  document.addEventListener('click', e => {
    const b = e.target.closest('.pmenu button'); if (b && b.dataset.setdev) { const s = byId[menuEl.dataset.sid]; s.d = b.dataset.setdev; mark(); closeMenu(); updStrip(s); toast(s.n + ': ' + s.d); return; }
    if (b) { const sid = menuEl.dataset.sid; b.dataset.addfx ? addSlot(sid, b.dataset.addfx, false) : addSlot(sid, b.dataset.addvst, true); return; }
    if (menuEl && !e.target.closest('.pmenu') && !e.target.closest('.slot.add, .addvst, .dev')) closeMenu();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  $('#snapbtn').addEventListener('click', snapshot);
  $('#save').addEventListener('click', () => { dirty = false; $('#save').textContent = 'Save'; toast('Saved “' + saves[activeSave].n + '”'); });
  $('#scenes').addEventListener('change', e => { scene = +e.target.value; recall(snaps[scene].st); if (view === 'mixer') renderMixer(); else views[view](); drawMatrix(); toast('Recalled ' + snaps[scene].n); });
  $('#errbtn').addEventListener('click', () => toast('No audio errors.'));
  $('#ctlbtn').addEventListener('click', () => toast('Controller: map a MIDI or hardware control surface to faders and mutes.'));
  $('#menubtn').addEventListener('click', () => toast('Menu: Save As, Load, Undo Last Load, Open Scenes Folder, Reset to Defaults'));
  $$('#appwin [data-add]').forEach(b => b.addEventListener('click', () => toast('The full app adds channels, buses and outputs here. This demo keeps a fixed rig.')));

  /* ---------- routing matrix (page section, shares R) ---------- */
  const mx = $('#mx'), ro = $('#readout');
  const mdest = [byId.stream, byId.phones, byId.busA];
  function drawMatrix() {
    mx.innerHTML = '<thead><tr><th></th>' + mdest.map(o => `<th scope="col">${o.n}</th>`).join('') + '</tr></thead><tbody>' +
      INS.map(s => `<tr><th scope="row">${s.n}</th>` + mdest.map(d => { const p = !!R[s.id + '>' + d.id]; return `<td><button class="lit" data-k="${s.id}>${d.id}" aria-pressed="${p}" aria-label="${s.n} to ${d.n}">${p ? fmtDb(s.db).replace(' dB', '') : ''}</button></td>`; }).join('') + '</tr>').join('') + '</tbody>';
    ro.innerHTML = INS.map(s => { const t = mdest.filter(d => R[s.id + '>' + d.id]).map(d => d.n); return t.length ? `<em>${s.n}</em> goes to ${t.join(', ')}` : `<em>${s.n}</em> is not routed`; }).join('<br>');
    if (view === 'patches') renderPatches(); if (view === 'racks') renderRacks();
  }
  mx.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; R[k] ? delete R[k] : R[k] = 1; mark(); drawMatrix(); const nb = mx.querySelector(`[data-k="${CSS.escape(k)}"]`); nb && nb.focus(); });

  /* ---------- boot ---------- */
  status(); syncScenes(); go('mixer'); drawMatrix();
  window.addEventListener('resize', () => { if (stripsView()) S.forEach(updStrip); });
  requestAnimationFrame(tick);
})();

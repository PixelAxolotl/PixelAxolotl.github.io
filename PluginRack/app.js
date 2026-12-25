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
  let snaps = [{ n: 'Default', st: null }], scene = 0, recOn = false, recT = 0, takes = [], bufSmp = 128, pendBuf = 128, asio = false;
  let meterMode = 'RMS';
  const opts = { tray: true, hidden: false, cap: false };
  let saves = [{ n: 'Stream setup', def: true }, { n: 'Podcast rig', def: false }, { n: 'Autosave (last session)', def: false }];
  let activeSave = 0;

  /* ---------- helpers ---------- */
  const win = $('#appwin'), vEl = $('#view'), toastEl = $('#toast');
  let toastT;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600); }
  const soloAny = () => INS.some(s => s.solo);
  function mark() { dirty = true; $('#save').textContent = 'Save*'; }
  function status() {
    const ms = Math.round(bufSmp / 48 * 2 + (asio ? 1 : 6));
    $('#stat').textContent = '48 kHz · ' + bufSmp + ' smp · ' + ms + ' ms' + (asio ? ' · ASIO' : '');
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
    mark();
  }

  /* ---------- Mixer ---------- */
  let meters = [];
  const scaleDb = [12, 0, -10, -20, -40, -60];
  const mapText = s => s.kind === 'out' ? s.map + ' · out ' + s.from : s.map === 'Mono' ? 'Mono · in 1' : 'Stereo · in 1/2';
  function stripHtml(s) {
    const slots = s.v.map((x, i) => `<div class="slot${x.vst ? '' : ' bi'}${x.byp ? ' byp' : ''}" data-sid="${s.id}" data-i="${i}" tabindex="0" role="button" title="Click to bypass, right-click to remove">${esc(x.n)}</div>`).join('');
    const knobs = s.kind === 'out' ? '' : `<div class="knobs">${knobHtml('Trim', s.trim, 'trim:' + s.id, `var(${s.k})`)}${knobHtml('Pan', s.pan, 'pan:' + s.id, `var(${s.k})`)}</div>`;
    const sc = scaleDb.map(d => `<span style="top:calc((100% - 25px) * ${1 - dBtoF(d)} + 7.5px)">${d}</span>`).join('');
    return `<div class="strip ${s.kind}${['busA','phones','disc','music'].includes(s.id) ? ' x' : ''}" data-sid="${s.id}" style="--k:var(${s.k});--on-k:${['--green', '--amber', '--cyan', '--blue', '--pink', '--orange'].includes(s.k) ? 'var(--on-green)' : '#000'}">
      <div class="sh"><span class="grip" aria-hidden="true">⠿</span><b>${s.n}</b><i>${s.kind}</i></div><div class="dev" role="button" tabindex="0" data-dev="${s.id}" title="Choose device">${esc(s.d)}</div>${s.kind === 'bus' ? '' : `<div class="mapchip" role="button" tabindex="0" data-map="${s.id}" title="Switch mono or stereo">${mapText(s)}</div>`}${knobs}
      <div class="rack">VST RACK</div>${slots}<div class="slot add" data-sid="${s.id}" tabindex="0" role="button">+ Add VST3</div>
      <div class="fm"><div class="scale">${sc}</div><div class="ft" tabindex="0" role="slider" aria-label="${s.n} fader" aria-valuemin="-60" aria-valuemax="12" aria-valuenow="${s.db}" data-sid="${s.id}"><div class="fill"></div><div class="cap"></div></div><div class="mt"><div><u></u><s></s></div><div><u></u><s></s></div></div></div>
      <div class="dbv"></div><div class="ms"><span class="m" role="button" tabindex="0" data-sid="${s.id}">Mute</span><span class="s" role="button" tabindex="0" data-sid="${s.id}"${s.kind === 'in' ? '' : ' hidden'}>Solo</span>${s.kind === 'bus' ? '' : `<span class="rc" role="button" tabindex="0" data-sid="${s.id}">Rec</span>`}</div></div>`;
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
  const stripsView = () => view === 'mixer' || view === 'io';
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
    if (view === 'mixer' || view === 'io') {
      const L = levels(t);
      meters.forEach(m => {
        const db = L[m.s.id] - (m.ph % 2 > 1 ? 1.2 : 0), p = clamp((db + 60) / 72 * 100, 2, 99);
        m.u.style.height = p + '%'; m.hold = Math.max(p, m.hold - .3); m.h.style.bottom = m.hold + '%'; m.h.style.display = db < -59 ? 'none' : '';
      });
    } else if (view === 'record' && recOn) updRecord();
    if (!still) requestAnimationFrame(tick);
  }

  /* ---------- Racks ---------- */
  function renderRacks() {
    vEl.className = 'view racks';
    const s = byId[sel], sl = s.v[selSlot] || null;
    const list = S.map(x => `<button class="pick${x.id === sel ? ' on' : ''}" data-pick="${x.id}" style="--k:var(${x.k})"><i></i>${x.n}<small>${x.kind}</small></button>`).join('');
    const chain = s.v.map((x, i) => `<div class="card${i === selSlot ? ' sel' : ''}${x.vst ? '' : ' bi'}${x.byp ? ' byp' : ''}" data-ci="${i}" tabindex="0" role="button"><span class="grip" aria-hidden="true">⋮⋮</span><b>${esc(x.n)}</b><em>${x.vst ? 'VST3' : 'Built-in'}</em><button class="tg" data-tg="${i}" aria-pressed="${!x.byp}" title="Bypass">${x.byp ? 'Off' : 'On'}</button><button class="rm" data-rm="${i}" aria-label="Remove ${esc(x.n)}">×</button></div>`).join('') + `<div class="card add" data-add="${s.id}" tabindex="0" role="button">+ Add VST3 or effect</div>`;
    const params = sl ? PARAMS[sl.n] || ['Param 1', 'Param 2', 'Param 3', 'Param 4'] : [];
    const bay = sl ? `<div class="bayhead"><b>${esc(sl.n)}</b><span>${sl.vst ? 'VST3 plugin, running in its own process' : 'Built-in effect'}</span></div><div class="baykn">${params.map((p, i) => knobHtml(p, sl.p[i], `p:${s.id}:${i}`, 'var(--violet)')).join('')}</div>` : '<div class="bayhead"><span>Click a card to open it here.</span></div>';
    const sends = destsOf(s).map(d => `<button class="chip" data-send="${s.id}>${d.id}" aria-pressed="${!!R[s.id + '>' + d.id]}">${d.n}</button>`).join('') || '<span class="hint">Outputs have no sends.</span>';
    vEl.innerHTML = `<div class="r1"><div class="rh">Strips</div>${list}</div>
      <div class="r2"><div class="rh">${esc(s.n)} <small>${esc(s.d)}</small></div>
        <div class="rowc"><div class="chain">${chain}</div></div>
        <div class="bay" style="--k:var(--violet)">${bay}</div></div>
      <div class="r3"><div class="rh">Output / Bus</div><div class="chips2">${sends}</div>
        <div class="rh" style="margin-top:14px">Level</div>
        <div class="ft h" data-sid="${s.id}" tabindex="0" role="slider" aria-label="${s.n} fader" aria-valuemin="-60" aria-valuemax="12" aria-valuenow="${s.db}" style="--k:var(${s.k})"><div class="fill"></div><div class="cap"></div></div>
        <div class="dbv" id="rdb">${fmtDb(s.db)}</div>
        <div class="ms"><span class="m${s.mute ? ' on' : ''}" role="button" tabindex="0" data-sid="${s.id}" style="--k:var(${s.k});--on-k:#000">Mute</span>${s.kind === 'in' ? `<span class="s${s.solo ? ' on' : ''}" role="button" tabindex="0" data-sid="${s.id}" style="--k:var(${s.k});--on-k:#000">Solo</span>` : ''}</div></div>`;
    meters = []; paintHFader(s);
  }
  function paintHFader(s) { const ft = $('.ft.h', vEl); if (!ft) return; const f = dBtoF(s.db); $('.cap', ft).style.left = `calc(${f * 100}% - ${f * 14}px)`; $('.fill', ft).style.width = (f * 100) + '%'; ft.setAttribute('aria-valuenow', s.db); const r = $('#rdb'); if (r) r.textContent = fmtDb(s.db); }

  /* ---------- Patches ---------- */
  function renderPatches() {
    vEl.className = 'view patches';
    const W = 1000, H = 430, col = { in: 110, bus: 500, out: 890 };
    const ys = (arr, top, bot) => Object.fromEntries(arr.map((s, i) => [s.id, top + (bot - top) * (arr.length === 1 ? .5 : i / (arr.length - 1))]));
    const Y = { ...ys(INS, 70, 360), ...ys([byId.busA], 215, 215), ...ys(OUTS, 120, 310) };
    const X = s => col[s.kind];
    const act = patchSel;
    let cables = '';
    Object.keys(R).forEach(k => { const [a, b] = k.split('>'), A = byId[a], B = byId[b]; const hot = !act || act === a || act === b; const x1 = X(A) + 62, x2 = X(B) - 62, mx = (x1 + x2) / 2;
      cables += `<path d="M${x1} ${Y[a]}C${mx} ${Y[a]} ${mx} ${Y[b]} ${x2} ${Y[b]}" fill="none" stroke="var(${A.k})" stroke-width="${hot && act ? 3 : 2}" stroke-dasharray="7 5" opacity="${hot ? .95 : .18}"/>`; });
    const node = s => `<g class="node${act === s.id ? ' on' : ''}" data-node="${s.id}" tabindex="0" role="button" aria-label="${s.n}${act === s.id ? ', selected' : ''}" transform="translate(${X(s) - 62} ${Y[s.id] - 22})"><rect width="124" height="44" rx="3" fill="var(--strip)" stroke="${act === s.id ? 'var(--cyan)' : 'var(--border)'}" stroke-width="${act === s.id ? 2 : 1}"/><rect width="4" height="44" fill="var(${s.k})"/><text x="16" y="19" fill="var(--text)" font-size="14" font-weight="600">${s.n}</text><text x="16" y="35" fill="var(--dim)" font-size="10.5">${esc(s.d)}</text></g>`;
    const label = (t, x) => `<text x="${x}" y="24" fill="var(--dim)" font-size="13" text-anchor="middle" font-weight="600">${t}</text>`;
    const help = !act ? 'Click an input or bus, then click where it should send. Click again to disconnect.' : `${byId[act].n} selected. Click an output${byId[act].kind === 'in' ? ' or bus' : ''} to connect or disconnect it. Click ${byId[act].n} again to clear.`;
    vEl.innerHTML = `<div class="phelp">${help}</div><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Signal flow: inputs on the left, bus in the middle, outputs on the right">${label('Inputs', col.in)}${label('Aux buses', col.bus)}${label('Outputs', col.out)}${cables}${S.map(node).join('')}</svg>`;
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
    vEl.className = 'view saves';
    const sv = saves.map((x, i) => `<div class="srow${i === activeSave ? ' on' : ''}" data-save="${i}" tabindex="0" role="button"><b>${esc(x.n)}</b>${x.def ? '<span class="tag">DEF</span>' : ''}</div>`).join('');
    const sn = snaps.map((x, i) => `<div class="srow${i === scene ? ' on' : ''}" data-snap="${i}" tabindex="0" role="button"><b>${esc(x.n)}</b>${i === scene ? '<span class="tag">live</span>' : ''}</div>`).join('');
    vEl.innerHTML = `<div class="two"><div><div class="rh">Saves</div>${sv}<div class="btnrow"><button class="mini" data-act="def">Set as default</button><button class="mini" data-act="load">Load</button></div></div>
      <div><div class="rh">Snapshots in “${esc(saves[activeSave].n)}” <small>${snaps.length} of 32</small></div>${sn}<div class="btnrow"><button class="mini" data-act="snap">Snapshot</button><button class="mini" data-act="delsnap"${scene === 0 ? ' disabled' : ''}>Delete</button></div>
      <p class="hint">A snapshot stores levels, mutes, solos, routing and plugin settings. Recalling one never touches devices or buffer size.</p></div></div>`;
    meters = [];
  }
  function capture() { return JSON.stringify({ s: S.map(s => [s.id, s.db, s.mute, s.solo, s.trim, s.pan, s.v.map(x => [x.n, x.vst, x.byp, x.p.slice()])]), R }); }
  function recall(txt) {
    const o = JSON.parse(txt);
    o.s.forEach(([id, db, m, so, tr, pa, v]) => { const s = byId[id]; s.db = db; s.mute = m; s.solo = so; s.trim = tr; s.pan = pa; s.v = v.map(([n, vst, byp, p]) => ({ n, vst, byp, p })); });
    Object.keys(R).forEach(k => delete R[k]); Object.assign(R, o.R);
  }
  snaps[0].st = capture();
  function syncScenes() { const sel2 = $('#scenes'); sel2.innerHTML = snaps.map((x, i) => `<option value="${i}"${i === scene ? ' selected' : ''}>${esc(x.n)}</option>`).join(''); }

  /* ---------- Record ---------- */
  function renderRecord() {
    vEl.className = 'view rec';
    const arms = S.filter(s => s.kind !== 'bus').map(s => `<label class="arm" style="--k:var(${s.k})"><input type="checkbox" data-arm="${s.id}"${s.arm ? ' checked' : ''}${recOn ? ' disabled' : ''}><span></span>${s.n}<small>${s.kind === 'in' ? 'pre-fader' : 'post-fader'}</small></label>`).join('');
    const tk = takes.length ? takes.map(t => `<div class="srow"><b>${t.n}</b><span class="hint">${t.len}, ${t.tr} tracks, 24-bit</span></div>`).join('') : '<p class="hint">No takes yet. Arm a channel, press Record, then Stop.</p>';
    vEl.innerHTML = `<div class="two"><div><div class="rh">Arm tracks</div>${arms}<p class="hint">Buses can’t be recorded.</p></div>
      <div><div class="rh">Take</div><div class="recbox"><button class="recbtn${recOn ? ' on' : ''}" data-act="rec">${recOn ? 'Stop' : 'Record'}</button><div class="clock" id="rclock">00:00</div><div class="hint" id="rinfo">${recOn ? '' : 'Ready'}</div></div><div class="rh" style="margin-top:16px">Recordings</div>${tk}</div></div>`;
    meters = [];
  }
  function updRecord() { const sec = Math.floor((performance.now() - recT) / 1000), n = S.filter(s => s.arm).length; const c = $('#rclock'); if (!c) return; c.textContent = String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); $('#rinfo').textContent = n + ' tracks · ' + (sec * n * 0.29).toFixed(1) + ' MB · 0 dropped frames'; }

  /* ---------- Settings ---------- */
  function renderSettings() {
    vEl.className = 'view set';
    const row = (key, label, on, note) => `<label class="lamp"><input type="checkbox" data-opt="${key}"${on ? ' checked' : ''}><span></span><b>${label}</b><small>${note}</small></label>`;
    vEl.innerHTML = `<div class="two"><div><div class="rh">Audio</div>
      <div class="field"><label for="bufsel">Buffer size</label><select id="bufsel">${[64, 128, 256, 512].map(n => `<option value="${n}"${n === pendBuf ? ' selected' : ''}>${n} samples</option>`).join('')}</select></div>
      <div class="btnrow"><button class="mini" data-act="apply"${pendBuf === bufSmp ? ' disabled' : ''}>Apply</button><button class="mini" data-act="revert"${pendBuf === bufSmp ? ' disabled' : ''}>Revert</button></div>
      <div class="btnrow"><button class="mini" data-act="asio">${asio ? 'Back to WASAPI' : 'Force ASIO'}</button><button class="mini" data-act="rt">Measure Round-Trip</button><button class="mini" data-act="reload">Reload All Audio Devices</button></div>
      <p class="hint">Changes to buffer size wait for Apply. Round-trip needs a cable from the clock output back into an input.</p></div>
      <div><div class="rh">Preferences</div>${row('tray', 'Minimize to system tray when closed', opts.tray, 'Audio keeps playing')}${row('hidden', 'Keep hidden plugin editors running', opts.hidden, 'Uses more memory')}${row('cap', 'Cap WASAPI channel probe', opts.cap, 'Faster USB startup')}
      <div class="field" style="margin-top:12px"><label>Second meter readout</label><div class="seg"><button data-meter="RMS" aria-pressed="${meterMode === 'RMS'}">RMS</button><button data-meter="LUFS" aria-pressed="${meterMode === 'LUFS'}">LUFS</button></div></div></div></div>`;
    meters = [];
  }

  /* ---------- view switch ---------- */
  const views = { mixer: renderMixer, racks: renderRacks, patches: renderPatches, io: renderIO, saves: renderSaves, record: renderRecord, settings: renderSettings };
  function go(v) {
    view = v; $$('.bar .tab[data-v]').forEach(t => { const on = t.dataset.v === v; t.classList.toggle('on', on); t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
    closeMenu(); views[v](); $('#addrow').style.display = v === 'mixer' ? '' : 'none';
    win.classList.toggle('is-mixer', v === 'mixer');
    requestAnimationFrame(() => { if (v === 'mixer' || v === 'io') S.forEach(updStrip); if (v === 'racks') paintHFader(byId[sel]); });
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
    if (stripsView()) { const el = s.el, rep = document.createElement('div'); rep.innerHTML = stripHtml(s); const nu = rep.firstElementChild; el.replaceWith(nu); s.el = nu; meters = meters.filter(m => m.s !== s); $$('.mt div', nu).forEach(mm => meters.push({ s, u: $('u', mm), h: $('s', mm), hold: 0, ph: Math.random() * 9 })); updStrip(s); }
    else views[view]();
    toast(name + ' added to ' + s.n);
  }

  /* ---------- drag ---------- */
  function dragFader(ev, ft) {
    const s = byId[ft.dataset.sid], horiz = ft.classList.contains('h'); ev.preventDefault(); ft.setPointerCapture(ev.pointerId);
    const move = e => { const r = ft.getBoundingClientRect(); const f = horiz ? (e.clientX - r.left - 7) / (r.width - 14) : 1 - (e.clientY - r.top - 12) / (r.height - 24); s.db = clamp(fToDb(clamp(f, 0, 1)), -60, 12); mark(); horiz ? paintHFader(s) : updStrip(s); if (still) tick(performance.now()); };
    move(ev); ft.addEventListener('pointermove', move); const up = () => { ft.removeEventListener('pointermove', move); ft.removeEventListener('pointerup', up); ft.removeEventListener('pointercancel', up); }; ft.addEventListener('pointerup', up); ft.addEventListener('pointercancel', up);
  }
  function dragKnob(ev, kn) {
    ev.preventDefault(); kn.setPointerCapture(ev.pointerId); const y0 = ev.clientY, v0 = +kn.dataset.v;
    const move = e => setKnob(kn, v0 + (y0 - e.clientY) / 140); kn.addEventListener('pointermove', move);
    const up = () => { kn.removeEventListener('pointermove', move); kn.removeEventListener('pointerup', up); kn.removeEventListener('pointercancel', up); }; kn.addEventListener('pointerup', up); kn.addEventListener('pointercancel', up);
  }

  /* ---------- events ---------- */
  $$('.bar .tab[data-v]').forEach(t => t.addEventListener('click', () => go(t.dataset.v)));
  $('.bar').addEventListener('keydown', e => { if (!/Arrow(Left|Right)/.test(e.key)) return; const tabs = $$('.bar .tab[data-v]'), i = tabs.findIndex(t => t.classList.contains('on')); const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; go(n.dataset.v); n.focus(); });
  vEl.addEventListener('pointerdown', e => {
    const ft = e.target.closest('.ft'); if (ft) { dragFader(e, ft); return; }
    const kn = e.target.closest('.knob'); if (kn) dragKnob(e, kn);
  });
  vEl.addEventListener('dblclick', e => {
    const ft = e.target.closest('.ft'); if (ft) { const s = byId[ft.dataset.sid]; s.db = s.def; ft.classList.contains('h') ? paintHFader(s) : updStrip(s); mark(); return; }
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
    if (ft) { const s = byId[ft.dataset.sid]; let d = 0; if (e.key === 'ArrowUp' || e.key === 'ArrowRight') d = 1; if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') d = -1; if (e.key === 'Home') { s.db = s.def; } else if (d) { s.db = clamp(Math.round(s.db + d * (e.shiftKey ? 5 : 1)), -60, 12); } else return; e.preventDefault(); mark(); ft.classList.contains('h') ? paintHFader(s) : updStrip(s); return; }
    const kn = e.target.closest('.knob'); if (kn && /Arrow/.test(e.key)) { e.preventDefault(); setKnob(kn, +kn.dataset.v + (/Up|Right/.test(e.key) ? .05 : -.05)); return; }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=button]:not(button), .card, .node')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
    if (e.key === 'Delete' && e.target.matches('.card[data-ci]')) removeCard(+e.target.dataset.ci);
  });
  vEl.addEventListener('click', e => {
    const t = e.target;
    let el;
    if (t.closest('button[data-add]')) { toast('The full app adds channels, buses and outputs here. This demo keeps a fixed rig.'); return; }
    if ((el = t.closest('.ms .m'))) { const s = byId[el.dataset.sid]; s.mute = !s.mute; mark(); stripsView() ? updStrip(s) : el.classList.toggle('on', s.mute); return; }
    if ((el = t.closest('.ms .s'))) { const s = byId[el.dataset.sid]; s.solo = !s.solo; mark(); stripsView() ? updStrip(s) : el.classList.toggle('on', s.solo); return; }
    if ((el = t.closest('.ms .rc'))) { const s = byId[el.dataset.sid]; s.arm = !s.arm; updStrip(s); toast(s.n + (s.arm ? ' armed for recording' : ' disarmed')); return; }
    if ((el = t.closest('.mapchip'))) { const s = byId[el.dataset.map]; if (s.kind === 'out') s.from = s.from === '1/2' ? '3/4' : '1/2'; else s.map = s.map === 'Mono' ? 'Stereo' : 'Mono'; mark(); updStrip(s); return; }
    if ((el = t.closest('.dev'))) { openDeviceMenu(el, el.dataset.dev); return; }
    if ((el = t.closest('.slot.add'))) { openMenu(el, el.dataset.sid); return; }
    if ((el = t.closest('.slot'))) { const s = byId[el.dataset.sid], x = s.v[+el.dataset.i]; x.byp = !x.byp; mark(); updStrip(s); toast(x.n + (x.byp ? ' bypassed' : ' active')); return; }
    if ((el = t.closest('[data-pick]'))) { sel = el.dataset.pick; selSlot = 0; renderRacks(); return; }
    if ((el = t.closest('.card[data-add]'))) { openMenu(el, el.dataset.add); return; }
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
    if ((el = t.closest('[data-save]'))) { activeSave = +el.dataset.save; renderSaves(); return; }
    if ((el = t.closest('[data-snap]'))) { scene = +el.dataset.snap; recall(snaps[scene].st); syncScenes(); renderSaves(); toast('Recalled ' + snaps[scene].n); drawMatrix(); return; }
    if ((el = t.closest('[data-meter]'))) { meterMode = el.dataset.meter; renderSettings(); return; }
    if ((el = t.closest('[data-act]'))) act(el.dataset.act);
  });
  vEl.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.arm) byId[t.dataset.arm].arm = t.checked;
    else if (t.dataset.opt) opts[t.dataset.opt] = t.checked;
    else if (t.id === 'bufsel') { pendBuf = +t.value; renderSettings(); }
  });
  function act(a) {
    if (a === 'def') { saves.forEach((x, i) => x.def = i === activeSave); renderSaves(); toast(saves[activeSave].n + ' will load at startup'); }
    else if (a === 'load') { toast('Loaded ' + saves[activeSave].n); }
    else if (a === 'snap') snapshot();
    else if (a === 'delsnap') { snaps.splice(scene, 1); scene = 0; recall(snaps[0].st); syncScenes(); renderSaves(); drawMatrix(); }
    else if (a === 'rec') {
      if (!recOn) { if (!S.some(s => s.arm)) { toast('Arm at least one track first.'); return; } recOn = true; recT = performance.now(); }
      else { recOn = false; const sec = Math.floor((performance.now() - recT) / 1000), d = new Date(), p = n => String(n).padStart(2, '0'); takes.unshift({ n: `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`, len: `${Math.floor(sec / 60)}:${p(sec % 60)}`, tr: S.filter(s => s.arm).length }); toast('Take saved'); }
      renderRecord();
    }
    else if (a === 'apply') { bufSmp = pendBuf; status(); renderSettings(); toast('Applied. Buffer is now ' + bufSmp + ' samples.'); }
    else if (a === 'revert') { pendBuf = bufSmp; renderSettings(); }
    else if (a === 'asio') { asio = !asio; status(); renderSettings(); toast(asio ? 'Clock switched to ASIO' : 'Clock back on WASAPI'); }
    else if (a === 'rt') toast('No return. Connect a cable from the clock output to the input in Listen on.');
    else if (a === 'reload') toast('Audio devices reloaded');
  }
  function snapshot() { const n = 'Snapshot ' + snaps.length; if (snaps.length >= 32) { toast('A save holds 32 snapshots.'); return; } snaps.push({ n, st: capture() }); scene = snaps.length - 1; syncScenes(); if (view === 'saves') renderSaves(); toast(n + ' captured'); }
  document.addEventListener('click', e => {
    const b = e.target.closest('.pmenu button'); if (b && b.dataset.setdev) { const s = byId[menuEl.dataset.sid]; s.d = b.dataset.setdev; mark(); closeMenu(); updStrip(s); toast(s.n + ': ' + s.d); return; }
    if (b) { const sid = menuEl.dataset.sid; b.dataset.addfx ? addSlot(sid, b.dataset.addfx, false) : addSlot(sid, b.dataset.addvst, true); return; }
    if (menuEl && !e.target.closest('.pmenu') && !e.target.closest('.slot.add, .card.add, .dev')) closeMenu();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  $('#snapbtn').addEventListener('click', snapshot);
  $('#save').addEventListener('click', () => { dirty = false; $('#save').textContent = 'Save'; toast('Saved “' + saves[activeSave].n + '”'); });
  $('#scenes').addEventListener('change', e => { scene = +e.target.value; recall(snaps[scene].st); if (view === 'mixer') renderMixer(); else views[view](); drawMatrix(); toast('Recalled ' + snaps[scene].n); });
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

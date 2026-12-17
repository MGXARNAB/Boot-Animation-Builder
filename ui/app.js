(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const PREF_KEY = 'bas_desktop_v2_prefs';
  const ORD = { intro: 0, video: 1, loop: 2 };
  const ALLOWED_THEMES = new Set(['auto', 'dark', 'light', 'amoled']);
  const ALLOWED_ACCENTS = new Set(['violet', 'blue', 'green', 'rose', 'amber', 'teal']);
  const FIT_MAP = { crop: 'cover', fit: 'contain', stretch: 'fill' };
  const IC = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;

  const state = {
    cwd: '',
    parentDir: '',
    subdirs: [],
    videos: [],
    boots: [],
    donors: [],
    clips: [],
    actId: null,
    premade: null,
    donor: null,
    busy: false,
    jobId: null,
    es: null,
    lastResult: null,
    history: [],
    aboutLoaded: false,
    seqPlaying: false,
    useThumb: false,
    thumbTimer: null,
    premadePlaying: false,
    premadeTimer: null,
    premadePartIdx: 0,
    premadeFrameIdx: 0,
    premadeErrors: 0,
    buildT0: 0,
    elapsedTimer: null,
  };

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function log(msg, level = '') {
    const map = { success: 'k', error: 'e', warn: 'w', k: 'k', e: 'e', w: 'w' };
    const box = $('log');
    const div = document.createElement('div');
    div.className = map[level] || '';
    div.textContent = '\u203a ' + msg;
    box.appendChild(div);
    while (box.childElementCount > 400) box.removeChild(box.firstElementChild);
    box.scrollTop = box.scrollHeight;
  }

  function prog(pct, label, stepText) {
    const p = Math.max(0, Math.min(100, pct));
    $('pb').style.width = p + '%';
    if (label !== undefined) $('stage').textContent = label;
    if (stepText !== undefined) $('stepBadge').textContent = stepText;
  }

  const setPlayBtn = on => {
    $('play').innerHTML = IC(on ? 'pause' : 'play') + (on ? ' Pause' : ' Play');
  };

  const fps = () => Math.max(15, Math.min(60, +$('fps').value || 30));
  const W = () => Math.max(240, Math.min(2160, (+$('w').value || 720) & ~1));
  const H = () => Math.max(240, Math.min(3840, (+$('h').value || 1600) & ~1));

  function syncSeg(segId, inputId, val) {
    $(inputId).value = val;
    document.querySelectorAll(`#${segId} button`).forEach(b => {
      b.classList.toggle('on', b.dataset.v === val);
    });
  }

  function baseClips() {
    return state.clips
      .map((c, i) => ({ c, i }))
      .sort((a, b) => (ORD[a.c.role] - ORD[b.c.role]) || a.i - b.i)
      .map((e, k) => ({ ...e.c, part: 'part' + k }));
  }

  function orderedClips() {
    const o = baseClips();
    const c = o[0];
    if (o.length === 1 && c.role === 'loop' && c.len >= 2 && $('split').checked) {
      const maxLen = !c.pad && c.dur > 0 ? Math.min(c.len, Math.max(1, c.dur - c.start - 0.05)) : c.len;
      if (maxLen > 1) {
        const n = Math.min(Math.floor(maxLen - 0.05) || 1, c.len - 1, Math.max(1, +$('introLen').value || 1));
        if (c.pad || !c.dur || c.start + n < c.dur - 0.05) {
          return [
            { ...c, role: 'intro', part: 'part0', count: 1, len: n },
            { ...c, role: 'loop', part: 'part1', start: c.start + n, len: c.len - n },
          ];
        }
      }
    }
    return o;
  }

  function directive(c) {
    const tpl = $('tpl').value;
    const isLoop = c.role === 'loop';
    let t = 'p';
    if (tpl === 'complete_intro') t = c.role === 'intro' ? 'c' : 'p';
    else if (tpl === 'complete_all') t = isLoop ? 'p' : 'c';
    else if (tpl === 'custom') t = c.ptype === 'c' ? 'c' : 'p';
    return `${t} ${isLoop ? 0 : c.count} ${c.pause} ${c.part}`;
  }

  function nFrames(c) {
    const av = c.dur > 0 ? Math.max(0.1, c.dur - c.start) : c.len;
    const eff = c.pad ? c.len : Math.min(c.len, av);
    return Math.max(1, Math.round(eff * fps()));
  }

  function descText() {
    const o = orderedClips();
    if (!o.length) return `${W()} ${H()} ${fps()}\np 0 0 part0\n`;
    return [`${W()} ${H()} ${fps()}`, ...o.map(directive)].join('\n') + '\n';
  }

  function activeClip() {
    return state.clips.find(k => k.id === state.actId) || null;
  }

  function setTimeline(pct) {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
    $('tlFill').style.width = clamped + '%';
    $('tlHead').style.left = clamped + '%';
  }

  function updateTimelineWin() {
    if (state.premade) {
      $('tlWin').style.left = '0%';
      $('tlWin').style.width = '100%';
      return;
    }
    const c = activeClip();
    if (!c || !c.dur) {
      $('tlWin').style.left = '0%';
      $('tlWin').style.width = '0%';
      return;
    }
    const left = Math.max(0, Math.min(100, (c.start / c.dur) * 100));
    const width = Math.min(100 - left, (c.len / c.dur) * 100);
    $('tlWin').style.left = left + '%';
    $('tlWin').style.width = Math.max(1, width) + '%';
  }

  /* ---- Render UI ---- */
  function render() {
    const P = state.premade;
    const sc = !P && state.clips.length === 1 && state.clips[0].role === 'loop' && state.clips[0].len >= 2;
    $('splitWrap').classList.toggle('hid', !sc);
    if (sc) {
      const maxIntro = Math.max(1, state.clips[0].len - 1);
      $('introLen').max = String(maxIntro);
      if (+$('introLen').value > maxIntro) $('introLen').value = String(maxIntro);
    }

    const o = orderedClips();
    $('cnt').textContent = P ? 'PREMADE' : `${state.clips.length} / 3`;
    $('list').innerHTML = '';
    baseClips().forEach(c => {
      const d = document.createElement('div');
      d.className = 'clip' + (c.id === state.actId ? ' on' : '');
      d.innerHTML = '<span></span><span class="clip-right"><b class="pill"></b> <button class="x" type="button" title="Remove" aria-label="Remove clip">' + IC('close') + '</button></span>';
      d.children[0].textContent = `${c.part} \u00b7 ${c.name}`;
      d.querySelector('b').textContent = c.role;
      d.onclick = e => {
        if (state.busy) return;
        if (e.target.closest('.x')) {
          state.clips = state.clips.filter(k => k.id !== c.id);
          if (state.actId === c.id) state.actId = state.clips[0]?.id || null;
          render();
          pick();
          drawEx();
        } else {
          state.actId = c.id;
          render();
          pick();
        }
      };
      $('list').appendChild(d);
    });

    const totalF = o.reduce((a, c) => a + nFrames(c), 0);
    $('desc').textContent = descText();
    $('frames').textContent = totalF + ' frames';
    $('typeWrap').classList.toggle('hid', $('tpl').value !== 'custom');
    $('qWrap').classList.toggle('hid', $('fmt').value !== 'jpg');
    $('pngWrap').classList.toggle('hid', $('fmt').value !== 'png');

    const px = W() * H();
    let bpp;
    if ($('fmt').value === 'jpg') {
      const q = Math.max(2, Math.min(8, +$('q').value || 3));
      bpp = Math.max(0.05, 0.24 - (q - 2) * 0.028);
    } else {
      const lvl = $('pngLevel').value;
      bpp = lvl === 'max' ? 0.36 : lvl === 'fast' ? 0.52 : 0.43;
    }
    const mult = $('dark').checked ? 2 : 1;
    const estMb = totalF > 0 ? Math.max(0.2, (totalF * px * bpp * mult) / 1048576) : 0;
    $('estSize').textContent = P ? `${P.size_mb} MB ZIP` : (estMb > 0 ? `~${estMb < 10 ? estMb.toFixed(1) : Math.round(estMb)} MB est.` : '~0 MB est.');

    $('clipsCard').classList.toggle('hid', !!P);
    $('canvasCard').classList.toggle('hid', !!P);
    document.querySelectorAll('.tw').forEach(el => el.classList.toggle('hid', !!P));
    $('premCard').classList.toggle('hid', !P);
    $('donorNote').textContent = 'Template: ' + (state.donor ? state.donor.name + ' (donor module)' : 'built-in KernelSU / Magisk');

    if (P) {
      $('ed').classList.add('hid');
      $('desc').textContent = P.desc_txt + '\n';
      $('frames').textContent = P.total_frames + ' frames';
      $('phone').style.aspectRatio = P.width + '/' + P.height;
      $('dim').textContent = `${P.width}\u00d7${P.height} \u00b7 ${P.fps} FPS \u00b7 PREMADE`;
      $('pv').classList.add('hid');
      $('pi').classList.remove('hid');
      $('pi').style.objectFit = 'contain';
      $('tlWrap').classList.remove('disabled');
      $('play').disabled = state.busy;
      $('playSeq').disabled = state.busy;
      $('setStartBtn').disabled = true;
      $('buildBtn').disabled = state.busy;
      $('buildBtn').textContent = state.busy ? 'Building\u2026' : 'Build premade module';
    } else {
      const hasClip = !!activeClip();
      $('phone').style.aspectRatio = W() + '/' + H();
      $('dim').textContent = `${W()}\u00d7${H()} \u00b7 ${fps()} FPS \u00b7 ${$('scale').value.toUpperCase()}`;
      const fit = FIT_MAP[$('scale').value] || 'cover';
      $('pv').style.objectFit = fit;
      $('pi').style.objectFit = fit;
      $('pv').classList.toggle('hid', state.useThumb);
      $('pi').classList.toggle('hid', !state.useThumb);
      $('tlWrap').classList.toggle('disabled', !hasClip);
      $('play').disabled = state.busy || !hasClip || state.useThumb;
      $('playSeq').disabled = state.busy || !state.clips.length || state.useThumb;
      $('setStartBtn').disabled = state.busy || !hasClip;
      $('buildBtn').disabled = state.busy || !state.clips.length;
      $('buildBtn').textContent = state.busy
        ? 'Building\u2026'
        : state.clips.length
          ? `Build module (${state.clips.length} clip${state.clips.length > 1 ? 's' : ''})`
          : 'Add a video first';
    }
    updateTimelineWin();
  }

  function refreshThumbFallback() {
    const c = activeClip();
    if (!state.useThumb || !c) return;
    clearTimeout(state.thumbTimer);
    state.thumbTimer = setTimeout(() => {
      const t = Math.max(0, c.start || 0);
      $('pi').src = `/api/video-thumb?path=${encodeURIComponent(c.path)}&t=${t.toFixed(2)}&_=${Date.now()}`;
    }, 180);
  }

  function pick(preserveSeq = false) {
    if (state.busy || state.premade) return;
    if (!preserveSeq) stopSequence();
    const c = activeClip();
    $('ed').classList.toggle('hid', !c);
    $('fbTag').classList.add('hid');
    state.useThumb = false;
    setPlayBtn(false);

    const v = $('pv');
    v.pause();
    if (!c) {
      v.removeAttribute('src');
      v.dataset.id = '';
      v.load();
      $('pi').removeAttribute('src');
      $('tlLabel').textContent = 'No media loaded';
      $('tlTime').textContent = '0.0s / 0.0s';
      setTimeline(0);
      render();
      return;
    }

    $('edName').textContent = c.name;
    $('role').value = c.role;
    $('start').value = c.start;
    $('len').value = c.len;
    $('count').value = c.role === 'loop' ? 0 : c.count;
    $('count').disabled = c.role === 'loop';
    $('pause').value = c.pause;
    $('ptype').value = c.ptype;
    $('pad').checked = c.pad;

    const srcUrl = `/api/video-preview?path=${encodeURIComponent(c.path)}`;
    if (v.dataset.id !== c.id) {
      v.src = srcUrl;
      v.dataset.id = c.id;
      v.load();
    }
    v.currentTime = c.start || 0;
    $('tlLabel').textContent = c.name;
    $('tlTime').textContent = `${(c.start || 0).toFixed(1)}s / ${(c.dur || 0).toFixed(1)}s`;
    setTimeline(c.dur > 0 ? ((c.start || 0) / c.dur) * 100 : 0);
    render();
  }

  function editClip(fn) {
    const c = activeClip();
    if (!c) return null;
    fn(c);
    render();
    return c;
  }

  /* ---- Playback ---- */
  function stopSequence() {
    state.seqPlaying = false;
    $('playSeq').classList.remove('on-pill');
  }

  function stopPremade() {
    state.premadePlaying = false;
    clearTimeout(state.premadeTimer);
    state.premadeTimer = null;
    $('playSeq').classList.remove('on-pill');
    setPlayBtn(false);
  }

  function stepPremadeFrame() {
    const P = state.premade;
    if (!P || !state.premadePlaying) return;
    const parts = (P.parts || []).filter(p => p.frame_count > 0);
    if (!parts.length) return stopPremade();
    const part = parts[state.premadePartIdx % parts.length];
    const idx = state.premadeFrameIdx;
    const url = `/api/bootanim-frame?path=${encodeURIComponent(P.path)}&part=${encodeURIComponent(part.path)}&index=${idx}`;

    const next = () => {
      if (!state.premadePlaying || !state.premade) return;
      state.premadeFrameIdx++;
      if (state.premadeFrameIdx >= part.frame_count) {
        state.premadeFrameIdx = 0;
        if (part.count !== 0 && state.premadePartIdx < parts.length - 1) state.premadePartIdx++;
      }
      const playFps = Math.min(20, Math.max(4, P.fps || 15));
      state.premadeTimer = setTimeout(stepPremadeFrame, Math.round(1000 / playFps));
    };

    const img = new Image();
    img.onload = () => {
      if (!state.premadePlaying || !state.premade) return;
      state.premadeErrors = 0;
      $('pi').src = img.src;
      $('tlLabel').textContent = `${P.name} \u00b7 ${part.path}`;
      $('tlTime').textContent = `${idx + 1} / ${part.frame_count}`;
      setTimeline(((idx + 1) / Math.max(1, part.frame_count)) * 100);
      next();
    };
    img.onerror = () => {
      if (++state.premadeErrors >= 3) {
        stopPremade();
        toast('Stopped preview: could not read frames from ZIP');
        return;
      }
      next();
    };
    img.src = url;
  }

  function playPremade(restart = false) {
    if (state.premadePlaying) return stopPremade();
    if (!state.premade) return;
    if (restart) {
      state.premadePartIdx = 0;
      state.premadeFrameIdx = 0;
    }
    state.premadeErrors = 0;
    state.premadePlaying = true;
    setPlayBtn(true);
    if (restart) $('playSeq').classList.add('on-pill');
    stepPremadeFrame();
  }

  function startSeqAt(ordered, idx) {
    const target = ordered[idx];
    if (!target) return stopSequence();
    const v = $('pv');
    const go = () => {
      v.currentTime = target.start || 0;
      v.play().then(() => setPlayBtn(true)).catch(() => setPlayBtn(false));
    };
    if (state.actId !== target.id) {
      state.actId = target.id;
      pick(true);
      if (v.readyState >= 1) go();
      else v.addEventListener('loadedmetadata', go, { once: true });
    } else {
      go();
    }
  }

  function advanceSeq(v, c) {
    const o = baseClips();
    const idx = o.findIndex(k => k.id === c.id);
    const isSingleSplit = o.length === 1 && c.role === 'loop' && c.len >= 2 && $('split').checked;
    if (isSingleSplit) {
      const introN = Math.max(1, Math.min(c.len - 1, +$('introLen').value || 1));
      v.currentTime = (c.start || 0) + introN;
      v.play().catch(() => {});
    } else if (idx >= 0 && idx < o.length - 1) {
      startSeqAt(o, idx + 1);
    } else if (c.role === 'loop') {
      v.currentTime = c.start || 0;
      v.play().catch(() => {});
    } else {
      v.pause();
      stopSequence();
      setPlayBtn(false);
    }
  }

  /* ---- Clips, Premade & Donor Loading ---- */
  function addClipInfo(info) {
    if (state.premade) return toast('Remove the premade ZIP first.');
    if (state.clips.length >= 3) return toast('Maximum 3 clips allowed.');
    const id = Math.random().toString(36).slice(2, 9);
    const role = !state.clips.some(c => c.role === 'loop')
      ? 'loop'
      : !state.clips.some(c => c.role === 'intro')
        ? 'intro'
        : 'video';
    const len = info.duration > 0 ? Math.max(1, Math.min(30, Math.round(info.duration))) : 6;
    state.clips.push({
      id, path: info.path, name: info.name, dur: info.duration || 0,
      role, start: 0, len, count: 1, pause: 0, ptype: 'p', pad: false,
    });
    state.actId = id;
    render();
    pick();
    drawEx();
    toast(`Added ${info.name} (${role})`);
  }

  function applyPremadeInfo(info) {
    if (state.clips.length) return toast('Remove video clips before loading a premade ZIP.');
    stopSequence();
    stopPremade();
    state.premade = info;
    state.premadePartIdx = 0;
    state.premadeFrameIdx = 0;
    $('premInfo').textContent = `${info.name} \u00b7 ${info.width}\u00d7${info.height} @ ${info.fps} FPS \u00b7 ${info.total_frames} frames \u00b7 ${info.size_mb} MB${info.needs_fix ? ' \u00b7 will repack as ZIP_STORED' : ' \u00b7 already ZIP_STORED'}`;
    const f0 = (info.parts || []).find(p => p.frame_count > 0);
    if (f0) {
      $('pi').src = `/api/bootanim-frame?path=${encodeURIComponent(info.path)}&part=${encodeURIComponent(f0.path)}&index=0`;
      $('tlLabel').textContent = `${info.name} \u00b7 ${f0.path}`;
      $('tlTime').textContent = `1 / ${f0.frame_count}`;
      setTimeline(0);
    }
    render();
    drawEx();
    toast(`Loaded premade ${info.name}`);
  }

  function clearPremade() {
    if (state.busy || !state.premade) return;
    stopPremade();
    state.premade = null;
    $('pi').removeAttribute('src');
    pick();
    render();
    drawEx();
    toast('Premade ZIP removed');
  }

  function fillProps(props) {
    if (!props) return;
    [['pid', 'id'], ['pname', 'name'], ['pver', 'version'], ['pcode', 'versionCode'], ['pauth', 'author'], ['pdesc', 'description']]
      .forEach(([id, k]) => { if (props[k]) $(id).value = props[k]; });
  }

  /* ---- Backend API Calls ---- */
  async function scanDir(path) {
    try {
      const res = await fetch('/api/scan?dir=' + encodeURIComponent(path || ''));
      const d = await res.json();
      if (!res.ok) return toast(d.error || 'Could not open folder.');
      state.cwd = d.dir;
      state.parentDir = d.parent || '';
      state.subdirs = d.subdirs || [];
      state.videos = d.videos || [];
      state.boots = d.bootanims || [];
      state.donors = d.donors || [];
      $('exPath').textContent = d.dir;
      $('dirInput').value = d.dir;
      $('upDir').disabled = !state.parentDir || state.parentDir === state.cwd;
      document.querySelectorAll('#quickDirs button').forEach(b => b.classList.toggle('on', b.dataset.path === d.dir));
      drawEx();
    } catch {
      toast('Folder scan failed.');
    }
  }

  function makeRow(box, name, tag, on, fn) {
    const d = document.createElement('div');
    d.className = 'clip' + (on ? ' on' : '');
    d.innerHTML = '<span></span><b class="pill"></b>';
    d.children[0].textContent = name;
    d.children[1].textContent = tag;
    d.onclick = fn;
    box.appendChild(d);
  }

  function drawEx() {
    const q = $('exFilter').value.trim().toLowerCase();
    const ok = f => !q || f.name.toLowerCase().includes(q);
    const sd = $('subdirs');
    sd.innerHTML = '';
    state.subdirs.slice(0, 32).forEach(d => {
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = IC('folder');
      b.append(d.name);
      b.onclick = () => scanDir(d.path);
      sd.appendChild(b);
    });

    const V = $('exVideos'), B = $('exBoot'), D = $('exDonor');
    [V, B, D].forEach(x => { x.innerHTML = ''; });
    const vs = state.videos.filter(ok);
    const bs = state.boots.filter(ok);
    const ds = state.donors.filter(ok);

    if (vs.length) {
      vs.forEach(f => {
        const inQ = state.clips.some(c => c.path === f.path);
        makeRow(V, f.name, inQ ? 'added' : `${f.size_mb} MB`, inQ, () => probeVideo(f.path));
      });
    } else V.innerHTML = '<p class="mu">No videos in this folder</p>';

    if (bs.length) {
      bs.forEach(f => makeRow(B, f.name, 'zip', state.premade && state.premade.path === f.path, () => inspectBootanim(f.path)));
    } else B.innerHTML = '<p class="mu">None found</p>';

    makeRow(D, 'Built-in KernelSU / Magisk template', 'default', !state.donor, () => {
      if (state.busy) return;
      state.donor = null;
      render();
      drawEx();
    });
    ds.forEach(f => makeRow(D, f.name, 'donor', state.donor && state.donor.path === f.path, () => selectDonor(f)));
  }

  async function probeVideo(path) {
    if (state.busy) return;
    try {
      const res = await fetch('/api/probe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
      const info = await res.json();
      if (!res.ok) return toast(info.error || 'Could not probe video.');
      addClipInfo(info);
    } catch { toast('Failed to probe video.'); }
  }

  async function inspectBootanim(path) {
    if (state.busy) return;
    try {
      const res = await fetch('/api/inspect-bootanim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
      const info = await res.json();
      if (!res.ok) return toast(info.error || 'Invalid bootanimation.zip.');
      applyPremadeInfo(info);
    } catch { toast('Failed to inspect ZIP.'); }
  }

  async function selectDonor(obj) {
    if (state.busy) return;
    try {
      const res = await fetch('/api/donor-info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: obj.path }) });
      const d = await res.json();
      if (!res.ok) return toast(d.error || 'Invalid donor ZIP.');
      state.donor = obj;
      fillProps(d.props);
      render();
      drawEx();
      save();
      toast(`Loaded donor ${obj.name}`);
    } catch { toast('Failed to read donor ZIP.'); }
  }

  async function uploadFile(file, kind) {
    if (state.busy || !file) return { ok: false };
    toast(`Loading ${file.name}\u2026`);
    const fd = new FormData();
    fd.append('kind', kind);
    fd.append('file', file);
    try {
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const d = await res.json();
      if (!res.ok) return { ok: false, error: d.error || 'Upload failed.' };
      if (kind === 'video') addClipInfo(d.info);
      else if (kind === 'bootanim') applyPremadeInfo(d.info);
      else {
        state.donor = { name: d.name, path: d.path };
        fillProps(d.props);
        render();
        drawEx();
        save();
        toast(`Loaded donor ${d.name}`);
      }
      return { ok: true };
    } catch { return { ok: false, error: 'Upload failed.' }; }
  }

  async function handleFiles(fileList) {
    if (state.busy) return;
    for (const f of fileList) {
      if (/\.zip$/i.test(f.name)) {
        const first = await uploadFile(f, 'bootanim');
        if (!first.ok) {
          const second = await uploadFile(f, 'donor');
          if (!second.ok) toast(first.error || second.error || 'Unrecognized ZIP file.');
        }
      } else {
        const res = await uploadFile(f, 'video');
        if (!res.ok && res.error) toast(res.error);
      }
    }
  }

  /* ---- Build Execution & Live SSE Stream ---- */
  function stopElapsed() {
    clearInterval(state.elapsedTimer);
    state.elapsedTimer = null;
  }

  function renderHistory() {
    $('histCard').classList.toggle('hid', !state.history.length);
    $('histCnt').textContent = String(state.history.length);
    const box = $('histList');
    box.innerHTML = '';
    state.history.slice(0, 8).forEach(r => {
      makeRow(box, `${r.filename} (${r.size_mb} MB)`, r.mode === 'premade' ? 'premade' : `.${r.format}`, false, () => showResult(r));
    });
  }

  function showResult(r) {
    state.lastResult = r;
    $('dl').href = r.download_url;
    $('dl').download = r.filename;
    $('resTxt').textContent =
      `File    : ${r.filename}\n` +
      `Size    : ${r.size_mb} MB\n` +
      `Frames  : ${r.frames} (${r.actual_seconds}s @ ${r.fps} FPS)\n` +
      `Target  : ${r.media_dir}\n` +
      `Saved   : ${r.path}\n` +
      `SHA-256 : ${r.sha256}\n\n` +
      r.desc_txt;
    $('res').classList.remove('hid');
  }

  function endBuild(statusLabel, stageLabel, errMsg) {
    stopElapsed();
    state.busy = false;
    state.jobId = null;
    document.body.classList.remove('is-building');
    $('cancel').classList.add('hid');
    prog(errMsg ? 0 : 100, stageLabel, statusLabel);
    if (errMsg) { log(errMsg, 'e'); toast(errMsg); }
    render();
  }

  async function build() {
    if (state.busy) return;
    if (!state.premade && !state.clips.length) return;

    stopSequence();
    stopPremade();
    $('pv').pause();
    setPlayBtn(false);

    const common = {
      donor_path: state.donor ? state.donor.path : '',
      output_dir: $('outDir').value.trim(),
      output_name: $('oname').value.trim(),
      media_dir: $('media').value,
      include_dark: $('dark').checked,
      cleanup_work: $('cleanup').checked,
      module_prop: {
        id: $('pid').value.trim(),
        name: $('pname').value.trim(),
        version: $('pver').value.trim(),
        versionCode: $('pcode').value.trim(),
        author: $('pauth').value.trim(),
        description: $('pdesc').value.trim(),
      },
    };

    let payload;
    if (state.premade) {
      payload = { ...common, mode: 'premade', premade_zip_path: state.premade.path };
    } else {
      const o = baseClips();
      const canSplit = o.length === 1 && o[0].role === 'loop' && o[0].len >= 2 && $('split').checked;
      payload = {
        ...common,
        mode: 'video',
        width: W(),
        height: H(),
        fps: fps(),
        scale_mode: $('scale').value,
        image_format: $('fmt').value,
        png_level: $('pngLevel').value,
        jpg_quality: Math.max(2, Math.min(8, +$('q').value || 3)),
        desc_template: $('tpl').value,
        single_split_intro_sec: canSplit ? Math.max(1, +$('introLen').value || 1) : 0,
        clips: o.map(c => ({
          video_path: c.path, name: c.name, role: c.role,
          start_sec: c.start, duration: c.len,
          play_count: c.role === 'loop' ? 0 : c.count,
          pause: c.pause, part_type: c.ptype, pad_short_video: c.pad,
          scale_mode: $('scale').value,
        })),
      };
    }

    state.busy = true;
    state.buildT0 = performance.now();
    document.body.classList.add('is-building');
    $('cancel').classList.remove('hid');
    $('res').classList.add('hid');
    $('log').innerHTML = '';
    $('elapsed').textContent = '0.0s';
    prog(2, 'Starting build\u2026', 'STEP 1');
    render();

    stopElapsed();
    state.elapsedTimer = setInterval(() => {
      $('elapsed').textContent = ((performance.now() - state.buildT0) / 1000).toFixed(1) + 's';
    }, 150);

    try {
      const res = await fetch('/api/build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const d = await res.json();
      if (!res.ok) return endBuild('FAILED', 'Build failed', d.error || 'Could not start build.');
      state.jobId = d.job_id;
      connectSSE(d.job_id);
    } catch {
      endBuild('FAILED', 'Build failed', 'Lost connection to Flask backend.');
    }
  }

  function connectSSE(jobId) {
    if (state.es) state.es.close();
    const es = new EventSource('/api/build/stream/' + jobId);
    state.es = es;

    es.addEventListener('progress', ev => {
      const p = JSON.parse(ev.data);
      prog(p.progress, p.stage, `STEP ${p.step}/${p.total_steps}`);
    });
    es.addEventListener('log', ev => {
      const l = JSON.parse(ev.data);
      log(l.message, l.level);
    });
    es.addEventListener('complete', ev => {
      es.close();
      const r = JSON.parse(ev.data);
      const sec = ((performance.now() - state.buildT0) / 1000).toFixed(1);
      endBuild('VERIFIED', `Done in ${sec}s`);
      showResult(r);
      state.history.unshift(r);
      renderHistory();
      toast('Module verified & ready!');
    });
    es.addEventListener('cancelled', () => {
      es.close();
      endBuild('CANCELLED', 'Cancelled');
      toast('Build cancelled.');
    });
    es.addEventListener('error_event', ev => {
      es.close();
      const e = JSON.parse(ev.data);
      endBuild('FAILED', 'Failed', e.message || 'Build failed.');
    });
    es.onerror = async () => {
      if (!state.busy || !state.jobId) return es.close();
      try {
        const res = await fetch('/api/build/status/' + jobId);
        if (!res.ok) return;
        const snap = await res.json();
        if (snap.status === 'done' && snap.result) {
          es.close(); endBuild('VERIFIED', 'Done'); showResult(snap.result); state.history.unshift(snap.result); renderHistory();
        } else if (snap.status === 'cancelled') {
          es.close(); endBuild('CANCELLED', 'Cancelled');
        } else if (snap.status === 'error') {
          es.close(); endBuild('FAILED', 'Failed', snap.error || 'Build failed.');
        }
      } catch {
        es.close(); endBuild('FAILED', 'Failed', 'Lost connection to backend.');
      }
    };
  }

  /* ---- Preferences, Theme Swatches & Backend Init ---- */
  const root = document.documentElement;
  const PIDS = ['tpl', 'fps', 'w', 'h', 'scale', 'fmt', 'pngLevel', 'q', 'media', 'dark', 'cleanup', 'oname', 'pid', 'pauth', 'pname', 'pver', 'pcode', 'pdesc', 'cut', 'introLen', 'split'];

  function save() {
    try {
      const p = { theme: $('theme').value, accent: root.dataset.accent };
      PIDS.forEach(i => { p[i] = $(i).type === 'checkbox' ? $(i).checked : $(i).value; });
      localStorage.setItem(PREF_KEY, JSON.stringify(p));
    } catch {}
  }

  function applyAccent(name) {
    if (!ALLOWED_ACCENTS.has(name)) return;
    root.dataset.accent = name;
    document.querySelectorAll('#swatches .sw').forEach(b => b.classList.toggle('on', b.dataset.a === name));
    applyTheme();
  }

  function load() {
    try {
      const p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      if (!p || typeof p !== 'object') return;
      if (ALLOWED_THEMES.has(p.theme)) $('theme').value = p.theme;
      if (ALLOWED_ACCENTS.has(p.accent)) applyAccent(p.accent);
      PIDS.forEach(i => {
        if (!Object.prototype.hasOwnProperty.call(p, i) || p[i] === undefined) return;
        const el = $(i);
        if (el.type === 'checkbox') el.checked = !!p[i];
        else if (el.tagName === 'SELECT') {
          if ([...el.options].some(o => o.value === String(p[i]))) el.value = String(p[i]);
        } else el.value = String(p[i]);
      });
      syncSeg('scaleSeg', 'scale', $('scale').value || 'crop');
      syncSeg('fmtSeg', 'fmt', $('fmt').value || 'png');
      const pr = $('w').value + 'x' + $('h').value;
      if ([...$('preset').options].some(o => o.value === pr)) $('preset').value = pr;
    } catch {}
  }

  const mq = matchMedia('(prefers-color-scheme: light)');
  function applyTheme() {
    const v = $('theme').value;
    root.dataset.theme = v === 'auto' ? (mq.matches ? 'light' : 'dark') : v;
    $('tc').content = getComputedStyle(root).getPropertyValue('--bg').trim() || '#111116';
  }

  function applyCutout() { $('cutEl').dataset.c = $('cut').value; }

  async function loadAbout() {
    if (state.aboutLoaded) return;
    try {
      const res = await fetch('/api/about');
      if (!res.ok) return;
      const d = await res.json();
      state.aboutLoaded = true;
      if (d.version) $('creditsSub').textContent = `Boot Animation Studio v${d.version} \u00b7 Desktop Edition`;
      if (d.developer) $('devName').textContent = d.developer;
      if (d.handle) $('devHandle').textContent = d.handle;
      if (d.bio) $('devBio').textContent = d.bio;
      if (d.github) $('devGithub').href = d.github;
      if (d.instagram_url) $('devInsta').href = d.instagram_url;
      if (d.license && d.license.summary) $('licSummary').textContent = d.license.summary;
      if (d.disclaimer) $('devDisclaimer').textContent = d.disclaimer;
    } catch {}
  }

  async function initBackend() {
    try {
      const res = await fetch('/api/status');
      const d = await res.json();
      const badge = $('engineBadge');
      if (!d.deps.ffmpeg || !d.deps.ffprobe) {
        badge.textContent = 'FFmpeg missing';
        badge.className = 'status-pill err';
        $('depBanner').textContent = 'FFmpeg / FFprobe not found in PATH. Install FFmpeg for video builds (premade ZIP mode still works).';
        $('depBanner').classList.remove('hid');
      } else {
        badge.textContent = `FFmpeg \u00b7 ${d.cpu_count}T Parallel`;
        badge.className = 'status-pill ok';
      }
      if (!$('outDir').value.trim()) $('outDir').value = d.output_dir || d.cwd || '';

      const qd = $('quickDirs');
      qd.innerHTML = '';
      (d.quick_dirs || []).forEach(item => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = item.label;
        b.dataset.path = item.path;
        b.onclick = () => scanDir(item.path);
        qd.appendChild(b);
      });

      await scanDir(d.cwd || '');
    } catch {
      $('engineBadge').textContent = 'Offline';
      $('engineBadge').className = 'status-pill err';
      toast('Could not connect to Flask backend.');
    }
  }

  /* ---- Events ---- */
  const tBtn = $('themeBtn'), tPop = $('themePop'), cvEl = $('creditsView'), kMod = $('keysModal');
  function setPop(open) {
    tPop.classList.toggle('hid', !open);
    tBtn.setAttribute('aria-expanded', String(open));
  }
  function showCredits(open) {
    if (open) { setPop(false); kMod.classList.add('hid'); loadAbout(); cvEl.scrollTop = 0; }
    cvEl.classList.toggle('hid', !open);
    if (open) $('closeCredits').focus();
  }

  tBtn.onclick = e => { e.stopPropagation(); setPop(tPop.classList.contains('hid')); };
  document.addEventListener('click', e => { if (!tPop.contains(e.target) && !tBtn.contains(e.target)) setPop(false); });
  $('openCredits').onclick = () => showCredits(true);
  $('openCreditsFoot').onclick = () => showCredits(true);
  $('closeCredits').onclick = () => showCredits(false);

  $('keysBtn').onclick = () => { setPop(false); kMod.classList.toggle('hid'); };
  $('closeKeys').onclick = () => kMod.classList.add('hid');
  kMod.onclick = e => { if (e.target === kMod) kMod.classList.add('hid'); };

  $('theme').onchange = () => { applyTheme(); save(); };
  mq.addEventListener('change', applyTheme);
  document.querySelectorAll('#swatches .sw').forEach(b => {
    b.onclick = () => { applyAccent(b.dataset.a); save(); };
  });
  $('cut').onchange = () => { applyCutout(); save(); };

  document.querySelectorAll('#scaleSeg button').forEach(b => {
    b.onclick = () => { syncSeg('scaleSeg', 'scale', b.dataset.v); render(); save(); };
  });
  document.querySelectorAll('#fmtSeg button').forEach(b => {
    b.onclick = () => { syncSeg('fmtSeg', 'fmt', b.dataset.v); render(); save(); };
  });

  $('cleanUploadsBtn').onclick = async () => {
    setPop(false);
    try {
      const res = await fetch('/api/cleanup-uploads', { method: 'POST' });
      const d = await res.json();
      toast(d.message || 'Cache cleared');
    } catch { toast('Could not clear cache.'); }
  };
  $('resetPrefsBtn').onclick = () => { setPop(false); localStorage.removeItem(PREF_KEY); location.reload(); };

  // Explorer & Uploads
  $('goDir').onclick = () => scanDir($('dirInput').value.trim());
  $('dirInput').onkeydown = e => { if (e.key === 'Enter') scanDir($('dirInput').value.trim()); };
  $('upDir').onclick = () => { if (state.parentDir) scanDir(state.parentDir); };
  $('refreshDir').onclick = () => scanDir(state.cwd);
  $('exFilter').oninput = drawEx;
  $('premClear').onclick = clearPremade;

  $('file').onchange = e => { const fl = [...e.target.files]; e.target.value = ''; if (fl.length) handleFiles(fl); };
  $('bootIn').onchange = e => { const fl = [...e.target.files]; e.target.value = ''; if (fl.length) handleFiles(fl); };
  const dz = $('drop');
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('o'); };
  dz.ondragleave = () => dz.classList.remove('o');
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove('o'); handleFiles([...e.dataTransfer.files]); };

  // Clip editor
  $('role').onchange = e => {
    editClip(c => {
      if (e.target.value === 'loop') {
        state.clips.forEach(o => {
          if (o.id !== c.id && o.role === 'loop') {
            o.role = state.clips.some(z => z.role === 'intro' && z.id !== o.id) ? 'video' : 'intro';
          }
        });
      }
      c.role = e.target.value;
    });
    pick();
  };
  $('start').oninput = e => {
    const c = editClip(c => { c.start = Math.max(0, +e.target.value || 0); });
    if (c && !state.busy && !state.useThumb) $('pv').currentTime = c.start;
    refreshThumbFallback();
  };
  $('len').oninput = e => editClip(c => { c.len = Math.max(1, Math.min(30, +e.target.value || 6)); });
  $('count').oninput = e => editClip(c => { c.count = Math.max(1, Math.min(10, +e.target.value || 1)); });
  $('pause').oninput = e => editClip(c => { c.pause = Math.max(0, Math.min(120, +e.target.value || 0)); });
  $('ptype').onchange = e => editClip(c => { c.ptype = e.target.value === 'c' ? 'c' : 'p'; });
  $('pad').onchange = e => editClip(c => { c.pad = e.target.checked; });

  ['tpl', 'fps', 'w', 'h', 'pngLevel', 'q', 'dark', 'split', 'introLen'].forEach(i => $(i).addEventListener('input', render));
  $('preset').onchange = e => {
    const [a, b] = e.target.value.split('x');
    $('w').value = a;
    $('h').value = b;
    render();
    save();
  };

  // Preview video & timeline
  const pv = $('pv');
  pv.onerror = () => {
    if (!activeClip() || state.premade) return;
    state.useThumb = true;
    $('fbTag').classList.remove('hid');
    render();
    refreshThumbFallback();
  };
  pv.ontimeupdate = () => {
    if (state.busy || state.premade) return;
    const c = activeClip();
    if (!c) return;
    const cur = pv.currentTime || 0;
    const dur = c.dur || pv.duration || 0;
    $('tlTime').textContent = `${cur.toFixed(1)}s / ${dur.toFixed(1)}s`;
    if (dur > 0) setTimeline((cur / dur) * 100);
    if (!pv.paused && cur >= c.start + c.len - 0.05) {
      if (state.seqPlaying) advanceSeq(pv, c);
      else pv.currentTime = c.start;
    }
  };
  pv.onended = () => {
    if (state.busy || state.premade) return;
    const c = activeClip();
    if (state.seqPlaying && c) return advanceSeq(pv, c);
    setPlayBtn(false);
  };

  $('play').onclick = () => {
    if (state.busy) return;
    if (state.premade) return playPremade(false);
    const c = activeClip();
    if (!c || state.useThumb) return;
    stopSequence();
    if (!pv.paused) { pv.pause(); setPlayBtn(false); return; }
    pv.currentTime = c.start || 0;
    pv.play().then(() => setPlayBtn(true)).catch(() => setPlayBtn(false));
  };

  $('playSeq').onclick = () => {
    if (state.busy) return;
    if (state.premade) return playPremade(true);
    const o = baseClips();
    if (!o.length || state.useThumb) return;
    if (state.seqPlaying) { stopSequence(); pv.pause(); setPlayBtn(false); return; }
    state.seqPlaying = true;
    $('playSeq').classList.add('on-pill');
    startSeqAt(o, 0);
  };

  $('setStartBtn').onclick = () => {
    const c = activeClip();
    if (!c || state.premade) return;
    const t = +(pv.currentTime || 0).toFixed(1);
    c.start = t;
    $('start').value = String(t);
    render();
    refreshThumbFallback();
    toast(`Start offset set to ${t}s`);
  };

  const tlTrack = $('tlTrack');
  const scrub = ev => {
    const rect = tlTrack.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    if (state.premade) {
      const parts = (state.premade.parts || []).filter(p => p.frame_count > 0);
      if (!parts.length) return;
      const part = parts[state.premadePartIdx % parts.length];
      const idx = Math.min(part.frame_count - 1, Math.floor(ratio * part.frame_count));
      state.premadeFrameIdx = idx;
      $('pi').src = `/api/bootanim-frame?path=${encodeURIComponent(state.premade.path)}&part=${encodeURIComponent(part.path)}&index=${idx}`;
      $('tlTime').textContent = `${idx + 1} / ${part.frame_count}`;
      setTimeline(ratio * 100);
      return;
    }
    const c = activeClip();
    if (!c || !c.dur) return;
    const t = ratio * c.dur;
    setTimeline(ratio * 100);
    $('tlTime').textContent = `${t.toFixed(1)}s / ${c.dur.toFixed(1)}s`;
    if (!state.useThumb) pv.currentTime = t;
    else {
      c.start = +t.toFixed(1);
      $('start').value = String(c.start);
      render();
      refreshThumbFallback();
    }
  };
  let dragging = false;
  tlTrack.addEventListener('pointerdown', ev => { dragging = true; try { tlTrack.setPointerCapture(ev.pointerId); } catch {} scrub(ev); });
  tlTrack.addEventListener('pointermove', ev => { if (dragging) scrub(ev); });
  tlTrack.addEventListener('pointerup', () => { dragging = false; });
  tlTrack.addEventListener('pointercancel', () => { dragging = false; });

  $('buildBtn').onclick = build;
  $('cancel').onclick = async () => { if (state.jobId) await fetch('/api/build/cancel/' + state.jobId, { method: 'POST' }); };

  async function openFolder(path) {
    try {
      const res = await fetch('/api/open-folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path }) });
      const d = await res.json();
      if (!res.ok) toast(d.error || 'Could not open folder.');
    } catch { toast('Could not open folder.'); }
  }
  $('useCurOut').onclick = () => { if (state.cwd) { $('outDir').value = state.cwd; toast('Output folder set to current directory'); } };
  $('openOutDirBtn').onclick = () => openFolder($('outDir').value.trim());
  $('openOutBtn').onclick = () => { if (state.lastResult) openFolder(state.lastResult.path); };
  $('copyShaBtn').onclick = async () => {
    if (!state.lastResult) return;
    try { await navigator.clipboard.writeText(state.lastResult.sha256); toast('SHA-256 copied'); } catch { toast('Clipboard unavailable'); }
  };
  $('copyLogBtn').onclick = async () => {
    try { await navigator.clipboard.writeText($('log').innerText); toast('Logs copied'); } catch { toast('Clipboard unavailable'); }
  };
  $('clearLogBtn').onclick = () => { $('log').innerHTML = ''; };

  document.addEventListener('input', save);
  document.addEventListener('change', save);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (!cvEl.classList.contains('hid')) return showCredits(false);
      if (!kMod.classList.contains('hid')) return kMod.classList.add('hid');
      if (!tPop.classList.contains('hid')) { setPop(false); tBtn.focus(); }
      return;
    }
    if (!cvEl.classList.contains('hid')) return;
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); build(); return; }
    if (/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName)) return;
    if (e.code === 'Space' && !$('play').disabled) { e.preventDefault(); $('play').click(); }
    else if (e.key.toLowerCase() === 'p' && !$('playSeq').disabled) { e.preventDefault(); $('playSeq').click(); }
    else if (e.key.toLowerCase() === 'i' && !$('setStartBtn').disabled) { e.preventDefault(); $('setStartBtn').click(); }
    else if (e.key === '?') { e.preventDefault(); kMod.classList.toggle('hid'); }
  });

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  document.addEventListener('pointerdown', e => {
    if (reduceMotion.matches || e.button > 0) return;
    const el = e.target.closest('button:not(:disabled):not(.link-btn):not(.sw), .btn, .clip');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const sz = Math.hypot(r.width, r.height) * 2.1;
    const s = document.createElement('span');
    s.className = 'm3-rip';
    s.style.cssText = `width:${sz}px;height:${sz}px;left:${e.clientX - r.left - sz / 2}px;top:${e.clientY - r.top - sz / 2}px`;
    el.appendChild(s);
    s.addEventListener('animationend', () => s.remove(), { once: true });
  }, { passive: true });

  // Bootstrap
  applyAccent('violet');
  load();
  applyTheme();
  applyCutout();
  render();
  log('Boot Animation Studio (Desktop) ready. Select a video from Explorer or drop one to begin.');
  initBackend();
})();

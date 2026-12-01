// Operator window
(function () {
  const $ = (id) => document.getElementById(id);
  const editor = $('editor');

  const DEFAULTS = {
    speed: 9, countdown: 3, autoStopAtMarkers: true,
    fontFamily: "'Segoe UI', Arial, sans-serif", fontSize: 64, lineHeight: 1.45, bold: '600', margin: 10, align: 'left', uppercase: false,
    textColor: '#ffffff', bgColor: '#000000', accent: '#e10600', cueColor: '#ffcc33',
    mirrorH: false, mirrorV: false, guide: true, guidePos: 33, shade: true, hud: true, hideCursor: true,
    alwaysOnTop: false, opacity: 1, frameless: false,
    voice: false, voiceThreshold: 0.12, voiceHold: 800,
    clickerMode: 'nudge', globalKeys: true,
    displayId: null, launchFull: false
  };
  const PRESETS = {
    classic: { textColor: '#ffffff', bgColor: '#000000', accent: '#e10600', cueColor: '#ffcc33' },
    yellow: { textColor: '#ffd400', bgColor: '#000000', accent: '#e10600', cueColor: '#7fd3ff' },
    green: { textColor: '#3dff7a', bgColor: '#000000', accent: '#ff3b30', cueColor: '#ffd400' },
    paper: { textColor: '#111111', bgColor: '#ffffff', accent: '#e10600', cueColor: '#0066cc' },
    night: { textColor: '#d7dde8', bgColor: '#0b1630', accent: '#ff5a4f', cueColor: '#ffcc33' }
  };
  const SAMPLE = `# Welcome
Welcome to the **Mera Teleprompter**. Paste your script here, press **Launch Prompter**, then hit **Space** to start scrolling.

[SMILE — look into the lens]

Use the arrow keys to change the speed while you read. Up is faster, down is slower. Left and right nudge the text back or forward.

# How to format your script
Start a line with a hash sign to create a section. Press N and P on the prompter to jump between sections.

Anything inside square brackets is a cue, like [PAUSE] or [B-ROLL], and shows up in a different colour so you know not to read it out.

Wrap words in double stars for **bold**, single stars for *emphasis*, and double equals for ==highlight==.

[STOP]

A STOP line pauses the prompter automatically. Press Space to carry on.

# Hindi bhi chalega
Hindi script ke liye Font mein "Nirmala UI" select kariye.
नमस्ते! यह टेलीप्रॉम्प्टर हिंदी भी दिखाता है।

---

That's it. Mirror mode is under Display, for beam-splitter glass rigs. Good luck with the shoot!`;

  // ---------- State ----------
  let S = Object.assign({}, DEFAULTS, load('vwtp.settings', {}));
  let file = load('vwtp.file', { name: null, path: null });
  let dirty = load('vwtp.dirty', false);
  let prompterOpen = false;
  let lastStatus = null;

  function load(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }

  editor.value = localStorage.getItem('vwtp.script') ?? SAMPLE;

  function toast(msg) {
    const t = $('ctoast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 1800);
  }
  function fmt(sec) { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

  // ---------- Settings UI binding ----------
  const inputs = [...document.querySelectorAll('[data-k]')];
  function paint() {
    for (const el of inputs) {
      const k = el.dataset.k, v = S[k];
      if (el.type === 'checkbox') el.checked = !!v;
      else el.value = v;
    }
    for (const o of document.querySelectorAll('[data-o]')) {
      const k = o.dataset.o; let v = S[k];
      if (o.dataset.pct) v = Math.round(v * 100) + '%';
      else if (typeof v === 'number' && !Number.isInteger(v)) v = (k === 'voiceThreshold' ? v.toFixed(2) : v.toFixed(k === 'lineHeight' ? 2 : 1));
      o.textContent = v + (o.dataset.suffix || '');
    }
    $('speedVal').textContent = Number(S.speed).toFixed(1);
    $('launchFull').checked = !!S.launchFull;
    $('micThr').style.left = (S.voiceThreshold * 100) + '%';
  }
  for (const el of inputs) {
    el.addEventListener('input', () => {
      const k = el.dataset.k;
      let v;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'range' || el.type === 'number') v = parseFloat(el.value);
      else v = el.value;
      setSetting({ [k]: v });
    });
  }

  const WINDOW_KEYS = ['alwaysOnTop', 'opacity'];
  function setSetting(patch, quiet) {
    const prevFrameless = S.frameless;
    Object.assign(S, patch);
    S.speed = Math.max(0.5, Math.min(40, Math.round(S.speed * 10) / 10));
    S.fontSize = Math.max(20, Math.min(220, S.fontSize));
    store('vwtp.settings', S);
    paint();
    broadcastState();
    const w = {};
    for (const k of WINDOW_KEYS) if (k in patch) w[k] = S[k];
    if (Object.keys(w).length) window.tp.prompterWindow(w);
    if ('globalKeys' in patch) window.tp.setShortcuts(S.globalKeys);
    if ('frameless' in patch && prevFrameless !== S.frameless && prompterOpen) launch();
    if (!quiet && 'mirrorH' in patch) promptToast(S.mirrorH ? 'Mirror ON' : 'Mirror OFF');
  }
  function promptToast(msg) { window.tp.toPrompter('transport', { cmd: 'toast', value: msg }); }

  function stateForPrompter() {
    return {
      fontSize: S.fontSize, lineHeight: S.lineHeight, margin: S.margin, fontFamily: S.fontFamily, bold: S.bold,
      textColor: S.textColor, bgColor: S.bgColor, accent: S.accent, cueColor: S.cueColor,
      mirrorH: S.mirrorH, mirrorV: S.mirrorV, guide: S.guide, guidePos: S.guidePos, shade: S.shade, align: S.align,
      uppercase: S.uppercase, speed: S.speed, countdown: S.countdown, voice: S.voice, voiceThreshold: S.voiceThreshold,
      voiceHold: S.voiceHold, hud: S.hud, autoStopAtMarkers: S.autoStopAtMarkers, hideCursor: S.hideCursor
    };
  }
  function broadcastState() { window.tp.toPrompter('state', stateForPrompter()); }
  function broadcastScript(keepPosition) { window.tp.toPrompter('script', { text: editor.value, keepPosition }); }

  // ---------- Displays & launching ----------
  async function refreshDisplays() {
    const list = await window.tp.displays();
    const sel = $('displaySel');
    sel.innerHTML = list.map(d => `<option value="${d.id}">${d.label}</option>`).join('');
    const want = list.find(d => String(d.id) === String(S.displayId)) || list.find(d => !d.primary) || list[0];
    if (want) { sel.value = want.id; S.displayId = want.id; }
  }
  $('displaySel').addEventListener('change', (e) => { S.displayId = Number(e.target.value); store('vwtp.settings', S); });
  $('launchFull').addEventListener('change', (e) => { S.launchFull = e.target.checked; store('vwtp.settings', S); });

  function launch() {
    window.tp.openPrompter({
      displayId: S.displayId, fullscreen: !!S.launchFull, alwaysOnTop: !!S.alwaysOnTop,
      opacity: S.opacity, frameless: !!S.frameless
    });
  }
  $('btnLaunch').addEventListener('click', () => {
    if (prompterOpen) window.tp.closePrompter(); else launch();
  });

  function setOpen(open) {
    prompterOpen = open;
    $('btnLaunch').textContent = open ? 'Close Prompter' : 'Launch Prompter';
    $('btnLaunch').classList.toggle('primary', !open);
    if (!open) {
      $('rState').textContent = 'PROMPTER CLOSED'; $('rState').className = 'state';
      $('tPlay').textContent = '▶';
    }
  }

  // ---------- Commands ----------
  let pendingPlay = false;
  function transport(cmd, value) {
    if (!prompterOpen) {
      if (cmd === 'toggle' || cmd === 'play') { pendingPlay = true; launch(); }
      return;
    }
    window.tp.toPrompter('transport', { cmd, value });
  }
  function handleCommand(cmd) {
    switch (cmd) {
      case 'faster': setSetting({ speed: S.speed + 0.5 }); promptToast('Speed ' + S.speed.toFixed(1)); break;
      case 'slower': setSetting({ speed: S.speed - 0.5 }); promptToast('Speed ' + S.speed.toFixed(1)); break;
      case 'fontUp': setSetting({ fontSize: S.fontSize + 4 }); break;
      case 'fontDown': setSetting({ fontSize: S.fontSize - 4 }); break;
      case 'mirrorH': setSetting({ mirrorH: !S.mirrorH }); break;
      case 'mirrorV': setSetting({ mirrorV: !S.mirrorV }); break;
      case 'guide': setSetting({ guide: !S.guide }); break;
      case 'hud': setSetting({ hud: !S.hud }); break;
      case 'pgdn':
      case 'pgup': {
        const fwd = cmd === 'pgdn';
        const m = S.clickerMode;
        if (m === 'section') transport(fwd ? 'nextSection' : 'prevSection');
        else if (m === 'speed') handleCommand(fwd ? 'faster' : 'slower');
        else if (m === 'playpause') transport(fwd ? 'toggle' : 'back');
        else transport(fwd ? 'pageForward' : 'pageBack');
        break;
      }
      case 'toggleFullscreen': window.tp.prompterWindow({ toggleFullscreen: true }); break;
      case 'exitFullscreen': window.tp.prompterWindow({ fullscreen: false }); break;
      default: transport(cmd);
    }
  }

  // Transport buttons
  const btn = (id, cmd) => $(id).addEventListener('click', () => handleCommand(cmd));
  btn('tRestart', 'restart'); btn('tPrevSec', 'prevSection'); btn('tBack', 'back'); btn('tPlay', 'toggle');
  btn('tFwd', 'forward'); btn('tNextSec', 'nextSection'); btn('tBlank', 'blank'); btn('tSlower', 'slower'); btn('tFaster', 'faster');
  $('seek').addEventListener('input', (e) => transport('seek', e.target.value / 1000));
  $('fitBtn').addEventListener('click', () => {
    const m = String($('fitIn').value).trim().match(/^(\d+)(?::(\d{1,2}))?$/);
    if (!m) return toast('Enter a duration like 2:30');
    const secs = m[2] != null ? (+m[1]) * 60 + (+m[2]) : (+m[1]) * 60;
    if (!prompterOpen) return toast('Launch the prompter first');
    transport('fit', secs);
  });

  // Presets
  for (const b of document.querySelectorAll('[data-preset]')) b.addEventListener('click', () => setSetting(PRESETS[b.dataset.preset]));
  $('btnReset').addEventListener('click', () => {
    if (!confirm('Reset all settings to defaults?')) return;
    const keep = { displayId: S.displayId };
    S = Object.assign({}, DEFAULTS, keep);
    setSetting({});
    window.tp.setShortcuts(S.globalKeys);
  });

  // ---------- Editor ----------
  let scriptTimer = null;
  function updateStats() {
    const words = window.TPMarkup.countWords(editor.value);
    const secs = window.TPMarkup.sections(editor.value).length;
    const mins = words / 150;
    $('stats').textContent = `${words} words · ${secs} section${secs === 1 ? '' : 's'} · ~${fmt(mins * 60)} at 150 wpm`;
  }
  function markDirty(v) { dirty = v; store('vwtp.dirty', v); $('dirty').classList.toggle('on', v); }
  function setFileName() { $('fileName').textContent = file.name || 'Untitled script'; document.title = (file.name || 'Untitled') + ' — Mera Teleprompter'; }
  editor.addEventListener('input', () => {
    localStorage.setItem('vwtp.script', editor.value);
    markDirty(true);
    updateStats();
    clearTimeout(scriptTimer);
    scriptTimer = setTimeout(() => broadcastScript(true), 300);
  });

  // Toolbar insert / wrap
  for (const b of document.querySelectorAll('[data-insert],[data-wrap]')) {
    b.addEventListener('click', () => {
      editor.focus();
      const s = editor.selectionStart, e = editor.selectionEnd, v = editor.value;
      const sel = v.slice(s, e);
      let ins, caret;
      if (b.dataset.wrap) {
        const [a, z] = b.dataset.wrap.split(',');
        const inner = sel || (a === '[' ? 'PAUSE' : 'text');
        ins = a + inner + z; caret = [s + a.length, s + a.length + inner.length];
      } else if (b.dataset.line) {
        const before = s > 0 && v[s - 1] !== '\n' ? '\n\n' : '';
        ins = before + b.dataset.insert + '\n\n'; caret = [s + ins.length, s + ins.length];
      } else {
        const lineStart = v.lastIndexOf('\n', s - 1) + 1;
        editor.setSelectionRange(lineStart, lineStart);
        if (v.slice(lineStart).startsWith('# ')) return;
        document.execCommand('insertText', false, b.dataset.insert);
        return;
      }
      document.execCommand('insertText', false, ins);
      editor.setSelectionRange(caret[0], caret[1]);
    });
  }

  // Find & replace
  function findNext() {
    const q = $('findIn').value; if (!q) return;
    const v = editor.value.toLowerCase(), ql = q.toLowerCase();
    let i = v.indexOf(ql, editor.selectionEnd);
    if (i < 0) i = v.indexOf(ql);
    const count = v.split(ql).length - 1;
    $('findInfo').textContent = count ? `${count} match${count > 1 ? 'es' : ''}` : 'No matches';
    if (i >= 0) {
      editor.focus(); editor.setSelectionRange(i, i + q.length);
      const lines = editor.value.slice(0, i).split('\n').length;
      editor.scrollTop = Math.max(0, lines * 28 - editor.clientHeight / 2);
    }
  }
  $('btnFind').addEventListener('click', () => { $('findbar').classList.toggle('on'); $('findIn').focus(); });
  $('findClose').addEventListener('click', () => $('findbar').classList.remove('on'));
  $('findNext').addEventListener('click', findNext);
  $('findIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); findNext(); } });
  $('replOne').addEventListener('click', () => {
    const q = $('findIn').value; const sel = editor.value.slice(editor.selectionStart, editor.selectionEnd);
    if (q && sel.toLowerCase() === q.toLowerCase()) { editor.focus(); document.execCommand('insertText', false, $('replIn').value); }
    findNext();
  });
  $('replAll').addEventListener('click', () => {
    const q = $('findIn').value; if (!q) return;
    const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    const n = (editor.value.match(re) || []).length;
    editor.focus(); editor.select();
    document.execCommand('insertText', false, editor.value.replace(re, $('replIn').value));
    $('findInfo').textContent = `Replaced ${n}`;
  });

  // ---------- Files ----------
  function loadDoc(r) {
    if (!r) return;
    if (dirty && editor.value.trim() && !confirm('Discard unsaved changes to the current script?')) return;
    editor.value = r.text;
    file = { name: r.name, path: r.path || null };
    store('vwtp.file', file);
    localStorage.setItem('vwtp.script', editor.value);
    markDirty(false); setFileName(); updateStats();
    broadcastScript(false);
    toast('Opened ' + r.name);
  }
  async function openFile() { try { loadDoc(await window.tp.openFile()); } catch (e) { toast('Could not open file: ' + e.message); } }
  async function save(saveAs) {
    try {
      const r = await window.tp.saveFile({ text: editor.value, name: file.name, path: file.path, saveAs });
      if (!r) return;
      file = r; store('vwtp.file', file); markDirty(false); setFileName(); toast('Saved ' + r.name);
    } catch (e) { toast('Save failed: ' + e.message); }
  }
  function newDoc() {
    if (dirty && editor.value.trim() && !confirm('Discard unsaved changes and start a new script?')) return;
    editor.value = ''; file = { name: null, path: null }; store('vwtp.file', file);
    localStorage.setItem('vwtp.script', ''); markDirty(false); setFileName(); updateStats(); broadcastScript(false); editor.focus();
  }
  $('btnOpen').addEventListener('click', openFile);
  $('btnSave').addEventListener('click', () => save(false));
  $('btnSaveAs').addEventListener('click', () => save(true));
  $('btnNew').addEventListener('click', newDoc);

  // Drag & drop
  let dragDepth = 0;
  window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; $('dropzone').classList.add('on'); });
  window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('dropzone').classList.remove('on'); } });
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', async (e) => {
    e.preventDefault(); dragDepth = 0; $('dropzone').classList.remove('on');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (!f) return;
    const p = window.tp.pathForFile(f);
    try {
      if (p) loadDoc(await window.tp.readFile(p));
      else loadDoc({ name: f.name, text: await f.text() });
    } catch (err) { toast('Could not open: ' + err.message); }
  });

  // ---------- Keyboard (operator window) ----------
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 's') { e.preventDefault(); save(e.shiftKey); return; }
      if (k === 'o') { e.preventDefault(); openFile(); return; }
      if (k === 'n') { e.preventDefault(); newDoc(); return; }
      if (k === 'f') { e.preventDefault(); $('findbar').classList.add('on'); $('findIn').focus(); $('findIn').select(); return; }
      if (k === 'enter') { e.preventDefault(); handleCommand('toggle'); return; }
    }
    const typing = /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox' && document.activeElement.type !== 'range';
    if (typing && !['F5', 'F11'].includes(e.key)) return;
    if (document.activeElement.type === 'range' && /^Arrow/.test(e.key)) return;
    const cmd = window.TPKeys.map(e);
    if (!cmd) return;
    e.preventDefault();
    if (cmd === 'exitFullscreen') { document.activeElement.blur(); }
    handleCommand(cmd);
  });

  // ---------- IPC ----------
  window.tp.on('command', handleCommand);
  window.tp.on('prompter-ready', () => {
    setOpen(true);
    broadcastState();
    broadcastScript(false);
    if (pendingPlay) { pendingPlay = false; setTimeout(() => transport('toggle'), 250); }
  });
  window.tp.on('prompter-closed', () => setOpen(false));
  window.tp.on('prompter-status', (st) => {
    lastStatus = st;
    if (!prompterOpen) setOpen(true);
    $('tPlay').textContent = st.playing ? '❚❚' : '▶';
    const rs = $('rState');
    rs.textContent = st.playing ? '● LIVE' : (st.counting ? 'COUNTDOWN' : 'PAUSED');
    rs.className = 'state' + (st.playing ? ' live' : (st.counting ? ' ready' : ''));
    $('rElapsed').textContent = fmt(st.elapsed);
    $('rRemain').textContent = fmt(st.remaining);
    $('rWpm').textContent = st.wpm ? `~${st.wpm} wpm` : '— wpm';
    $('rSection').textContent = st.section ? '§ ' + st.section : '';
    if (document.activeElement !== $('seek')) $('seek').value = Math.round(st.pct * 1000);
  });
  window.tp.on('setting-request', (patch) => {
    const err = patch._error; delete patch._error;
    setSetting(patch, true);
    if (err) toast(err);
  });
  window.tp.on('mic-level', ({ level, active }) => {
    const b = $('micBar'); b.style.width = Math.round(level * 100) + '%'; b.classList.toggle('active', !!active);
  });
  window.tp.on('file-loaded', loadDoc);
  window.tp.on('displays-changed', refreshDisplays);

  window.addEventListener('beforeunload', (e) => {
    // Script is autosaved locally, so closing never loses work.
    localStorage.setItem('vwtp.script', editor.value);
  });

  // ---------- Init ----------
  paint();
  setFileName();
  markDirty(dirty);
  updateStats();
  refreshDisplays();
  window.tp.setShortcuts(S.globalKeys);
  window.tp.isPrompterOpen().then(setOpen);
})();

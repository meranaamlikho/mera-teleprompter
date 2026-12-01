// Prompter window: renders the script and owns scrolling / playback.
(function () {
  const $ = (id) => document.getElementById(id);
  const flip = $('flip'), content = $('content'), textEl = $('text');
  const padTop = $('pad-top'), padBottom = $('pad-bottom');
  const guide = $('guide'), shadeTop = $('shade-top'), shadeBottom = $('shade-bottom');
  const progress = $('progress'), hud = $('hud'), countdownEl = $('countdown');
  const blankEl = $('blank'), emptyEl = $('empty'), toastEl = $('toast');
  const root = document.documentElement;

  let S = {
    fontSize: 64, lineHeight: 1.45, margin: 10, fontFamily: "'Segoe UI', Arial, sans-serif",
    textColor: '#ffffff', bgColor: '#000000', accent: '#e10600', cueColor: '#ffcc33',
    mirrorH: false, mirrorV: false, guide: true, guidePos: 33, shade: true, align: 'left',
    uppercase: false, speed: 9, countdown: 3, voice: false, voiceThreshold: 0.12, voiceHold: 800,
    hud: true, bold: 600, autoStopAtMarkers: true, hideCursor: true
  };
  let scriptText = '';
  let words = 0;

  // Playback state
  let pos = 0, vel = 0, playing = false, maxPos = 0, lineH = 90;
  let jumpRemaining = 0;
  let elapsed = 0;
  let last = performance.now();
  let countdownTimer = null, countdownLeft = 0;
  let stops = [], secs = [];
  let lastStatus = 0;
  let blanked = false;
  let holding = false;

  // ---------- Helpers ----------
  function pxPerSec() { return Math.max(0, S.speed) * 6 * (S.fontSize / 60); }
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('on');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove('on'), 1100);
  }
  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }

  // ---------- Layout ----------
  function applySettings(keepRatio) {
    root.style.setProperty('--fs', S.fontSize + 'px');
    root.style.setProperty('--lh', S.lineHeight);
    root.style.setProperty('--margin', S.margin + '%');
    root.style.setProperty('--text', S.textColor);
    root.style.setProperty('--bg', S.bgColor);
    root.style.setProperty('--accent', S.accent);
    root.style.setProperty('--cue', S.cueColor);
    root.style.setProperty('--guide', S.guidePos + '%');
    root.style.setProperty('--font', S.fontFamily);
    textEl.style.fontWeight = S.bold;
    textEl.className = (S.uppercase ? 'upper ' : '') + 'align-' + S.align;
    flip.style.transform = `scale(${S.mirrorH ? -1 : 1}, ${S.mirrorV ? -1 : 1})`;
    guide.classList.toggle('on', !!S.guide);
    shadeTop.classList.toggle('on', !!S.shade);
    shadeBottom.classList.toggle('on', !!S.shade);
    hud.classList.toggle('on', !!S.hud);
    document.body.classList.toggle('hide-cursor', !!S.hideCursor);
    if (S.voice) startMic(); else stopMic();
    relayout(keepRatio);
  }

  function relayout(keepRatio) {
    const ratio = maxPos > 0 ? pos / maxPos : 0;
    const vh = window.innerHeight;
    padTop.style.height = (vh * S.guidePos / 100) + 'px';
    padBottom.style.height = vh + 'px';
    lineH = S.fontSize * S.lineHeight;
    maxPos = Math.max(0, textEl.offsetHeight - lineH);
    const base = textEl.offsetTop;
    // Stop when the marker's top reaches the reading line; sections align their title to it
    stops = [...textEl.querySelectorAll('.stop')].map(el => ({ y: Math.max(0, el.offsetTop - base), el }));
    secs = [...textEl.querySelectorAll('.sec')].map(el => ({ y: Math.max(0, el.offsetTop - base), title: el.dataset.title }));
    if (keepRatio) pos = ratio * maxPos;
    pos = Math.min(Math.max(0, pos), maxPos);
    render();
  }

  function setScript(text, keepPosition) {
    // Keep the reading position anchored when the operator edits live
    const ratio = maxPos > 0 ? pos / maxPos : 0;
    scriptText = text || '';
    textEl.innerHTML = window.TPMarkup.renderScript(scriptText);
    words = window.TPMarkup.countWords(scriptText);
    emptyEl.style.display = scriptText.trim() ? 'none' : 'flex';
    relayout();
    if (keepPosition) pos = Math.min(maxPos, ratio * maxPos); else { pos = 0; elapsed = 0; }
    render();
  }

  function render() {
    content.style.transform = `translate3d(0, ${-pos}px, 0)`;
    progress.style.width = (maxPos > 0 ? (pos / maxPos) * 100 : 0) + '%';
  }

  // ---------- Transport ----------
  function play() {
    if (!scriptText.trim()) return;
    if (pos >= maxPos - 1) { pos = 0; elapsed = 0; }
    playing = true; status(true);
  }
  function pause() { playing = false; cancelCountdown(); status(true); }
  function toggle() {
    if (countdownTimer) { cancelCountdown(); status(true); return; }
    if (playing) return pause();
    if (S.countdown > 0 && pos < 5) return startCountdown();
    play();
  }
  function startCountdown() {
    cancelCountdown();
    countdownLeft = Math.round(S.countdown);
    countdownEl.textContent = countdownLeft;
    countdownEl.classList.add('on');
    countdownTimer = setInterval(() => {
      countdownLeft--;
      if (countdownLeft <= 0) { cancelCountdown(); play(); }
      else countdownEl.textContent = countdownLeft;
    }, 1000);
    status(true);
  }
  function cancelCountdown() {
    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = null;
    countdownEl.classList.remove('on');
  }
  function jumpBy(px) { jumpRemaining += px; }
  function jumpTo(y) { jumpRemaining = y - pos; }
  function nextSection() {
    const s = secs.find(x => x.y > pos + 4);
    if (s) { jumpTo(s.y); toast('▶ ' + (s.title || 'Next section')); } else toast('Last section');
  }
  function prevSection() {
    const cands = secs.filter(x => x.y < pos - lineH * 0.5);
    const s = cands[cands.length - 1];
    if (s) { jumpTo(s.y); toast('◀ ' + (s.title || 'Previous section')); } else { jumpTo(0); toast('Start'); }
  }
  function currentSection() {
    let t = '';
    for (const s of secs) { if (s.y <= pos + 2) t = s.title; else break; }
    return t;
  }

  function transport(msg) {
    const { cmd, value } = typeof msg === 'string' ? { cmd: msg } : msg;
    switch (cmd) {
      case 'play': play(); break;
      case 'pause': pause(); break;
      case 'toggle': toggle(); break;
      case 'countdown': if (!playing) startCountdown(); break;
      case 'restart': cancelCountdown(); playing = false; jumpRemaining = 0; pos = 0; elapsed = 0; render(); status(true); toast('⏮ Start'); break;
      case 'end': jumpTo(maxPos); break;
      case 'back': jumpBy(-lineH * 2); break;
      case 'forward': jumpBy(lineH * 2); break;
      case 'pageBack': jumpBy(-window.innerHeight * 0.4); break;
      case 'pageForward': jumpBy(window.innerHeight * 0.4); break;
      case 'nextSection': nextSection(); break;
      case 'prevSection': prevSection(); break;
      case 'seek': pos = Math.max(0, Math.min(maxPos, Number(value) * maxPos)); jumpRemaining = 0; render(); status(true); break;
      case 'blank': blanked = !blanked; blankEl.classList.toggle('on', blanked); break;
      case 'toast': toast(value); break;
      case 'fit': {
        const secsLeft = Number(value);
        if (secsLeft > 0 && maxPos > pos) {
          const need = (maxPos - pos) / secsLeft;
          const speed = Math.round((need / (6 * (S.fontSize / 60))) * 10) / 10;
          window.tp.toControl('setting-request', { speed: Math.max(0.5, Math.min(40, speed)) });
          toast('Speed fitted to ' + fmt(secsLeft));
        }
        break;
      }
    }
  }

  // ---------- Microphone (voice-activated scroll) ----------
  let mic = null, micLevel = 0, lastVoice = 0, lastMicSend = 0;
  let micStarting = false;
  async function startMic() {
    if (mic || micStarting) return;
    micStarting = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      mic = { stream, ctx, an, buf: new Float32Array(an.fftSize) };
      toast('🎙 Voice-activated scrolling ON');
    } catch (e) {
      toast('Microphone unavailable');
      window.tp.toControl('setting-request', { voice: false, _error: 'Microphone not available: ' + e.message });
    }
    micStarting = false;
    if (!S.voice) stopMic();
  }
  function stopMic() {
    if (!mic) return;
    mic.stream.getTracks().forEach(t => t.stop());
    mic.ctx.close();
    mic = null; micLevel = 0;
  }
  function sampleMic(t) {
    if (!mic) return;
    mic.an.getFloatTimeDomainData(mic.buf);
    let sum = 0;
    for (let i = 0; i < mic.buf.length; i++) sum += mic.buf[i] * mic.buf[i];
    const rms = Math.sqrt(sum / mic.buf.length);
    const lvl = Math.min(1, rms * 5);
    micLevel = micLevel * 0.6 + lvl * 0.4;
    if (micLevel > S.voiceThreshold) lastVoice = t;
    if (t - lastMicSend > 70) { lastMicSend = t; window.tp.toControl('mic-level', { level: micLevel, active: t - lastVoice < S.voiceHold }); }
  }

  // ---------- Main loop ----------
  function frame(t) {
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    sampleMic(t);

    let target = playing && !holding ? pxPerSec() : 0;
    if (playing && S.voice && mic) target = (t - lastVoice < S.voiceHold) ? target : 0;
    vel += (target - vel) * Math.min(1, dt * 5);
    if (target === 0 && Math.abs(vel) < 0.5) vel = 0;
    if (holding) vel = 0;

    const prev = pos;
    let delta = vel * dt;
    if (Math.abs(jumpRemaining) > 0.5) {
      const take = jumpRemaining * Math.min(1, dt * 9);
      delta += take; jumpRemaining -= take;
    } else jumpRemaining = 0;
    pos = Math.min(Math.max(0, pos + delta), maxPos);
    if (pos <= 0 || pos >= maxPos) jumpRemaining = 0;
    if (playing) elapsed += dt;

    // Auto-pause at [STOP] markers
    if (playing && S.autoStopAtMarkers && vel > 0) {
      for (const s of stops) {
        if (prev < s.y && pos >= s.y) { pos = s.y; playing = false; vel = 0; toast('■ STOP — press Space to continue'); status(true); break; }
      }
    }
    if (playing && pos >= maxPos && maxPos > 0) { playing = false; vel = 0; toast('End of script'); status(true); }

    if (prev !== pos) render();
    if (t - lastStatus > 200) status();
    requestAnimationFrame(frame);
  }

  function status(force) {
    lastStatus = performance.now();
    const pps = pxPerSec();
    const wpm = maxPos > 0 ? Math.round(words / (maxPos + lineH) * pps * 60) : 0;
    const remaining = pps > 0 ? (maxPos - pos) / pps : 0;
    const st = {
      playing, counting: !!countdownTimer, pos, maxPos, pct: maxPos > 0 ? pos / maxPos : 0,
      wpm, remaining, elapsed, section: currentSection(), words, total: pps > 0 ? maxPos / pps : 0
    };
    if (S.hud) {
      hud.innerHTML = `<span class="live ${playing ? 'play' : ''}"></span>${playing ? 'LIVE' : (countdownTimer ? 'READY' : 'PAUSED')}`
        + ` &nbsp;·&nbsp; Speed ${S.speed.toFixed(1)} &nbsp;·&nbsp; ~${wpm} wpm &nbsp;·&nbsp; ${fmt(elapsed)} / -${fmt(remaining)}`
        + (S.voice ? ` &nbsp;·&nbsp; <span class="mic">🎙${micLevel > S.voiceThreshold ? '●' : '○'}</span>` : '');
    }
    window.tp.toControl('prompter-status', st);
  }

  // ---------- Input ----------
  window.addEventListener('keydown', (e) => {
    const cmd = window.TPKeys.map(e);
    if (!cmd) {
      if (e.key === 'Enter') { e.preventDefault(); window.tp.toControl('command', 'toggle'); }
      return;
    }
    e.preventDefault();
    window.tp.toControl('command', cmd);
  });
  window.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dir = S.mirrorV ? -1 : 1;
    jumpBy(e.deltaY * dir * 0.9);
  }, { passive: false });
  blankEl.addEventListener('pointerup', () => window.tp.toControl('command', 'blank'));
  // Touch screen / pen / mouse-drag
  let pinchBase = 0, pinchRaf = 0;
  window.TPTouch.attach(flip, {
    invert: () => S.mirrorV,
    onHold: (on) => { holding = on; if (on) { vel = 0; jumpRemaining = 0; } },
    onDrag: (dy) => { pos = Math.min(Math.max(0, pos + dy), maxPos); jumpRemaining = 0; render(); },
    onFling: (px) => jumpBy(px),
    onTap: () => window.tp.toControl('command', 'toggle'),
    onDoubleTap: () => window.tp.toControl('command', 'toggleFullscreen'),
    onTwoFingerTap: () => window.tp.toControl('command', 'restart'),
    onPinch: (r, phase) => {
      if (phase === 'start') { pinchBase = S.fontSize; return; }
      if (phase === 'end') return;
      const fs = Math.round(Math.max(20, Math.min(220, pinchBase * r)) / 2) * 2;
      if (fs === S.fontSize || pinchRaf) return;
      pinchRaf = requestAnimationFrame(() => { pinchRaf = 0; window.tp.toControl('setting-request', { fontSize: fs }); });
    }
  });
  let lastPointer = 'mouse';
  window.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
  window.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (lastPointer === 'mouse') window.tp.toControl('command', 'toggle'); // touch long-press does nothing
  });
  window.addEventListener('resize', () => relayout(true));

  // ---------- IPC ----------
  window.tp.on('state', (s) => {
    const fontChanged = s.fontSize !== S.fontSize || s.lineHeight !== S.lineHeight || s.margin !== S.margin || s.fontFamily !== S.fontFamily || s.uppercase !== S.uppercase || s.bold !== S.bold;
    Object.assign(S, s);
    applySettings(true);
    if (fontChanged && document.fonts) document.fonts.ready.then(() => relayout(true));
    status(true);
  });
  window.tp.on('script', (d) => setScript(d.text, d.keepPosition));
  window.tp.on('transport', transport);

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => relayout(true));
  applySettings();
  requestAnimationFrame((t) => { last = t; frame(t); });
  window.tp.toControl('prompter-ready');
})();

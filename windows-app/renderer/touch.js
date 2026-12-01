// Touch / pen / mouse-drag gestures for the prompter surface.
//   drag up/down  -> scroll (with momentum fling on release)
//   single tap    -> play / pause
//   double tap    -> fullscreen
//   two-finger pinch -> text size
//   two-finger tap   -> restart countdown / back to start (optional handler)
(function () {
  function attach(el, h) {
    const pts = new Map();
    let mode = null;            // 'drag' | 'pinch' | null
    let startY = 0, lastY = 0, lastT = 0, moved = 0, downT = 0;
    let samples = [];
    let pinchStart = 0, pinchMoved = false, twoDownT = 0;
    let tapTimer = null, lastTapT = 0;
    const dir = () => (h.invert && h.invert()) ? -1 : 1;
    const dist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

    el.style.touchAction = 'none';

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (e.target.closest && e.target.closest('[data-notouch]')) return;
      el.setPointerCapture && el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) {
        mode = 'drag'; startY = lastY = e.clientY; lastT = downT = performance.now(); moved = 0; samples = [];
        h.onHold && h.onHold(true);
      } else if (pts.size === 2) {
        mode = 'pinch'; pinchStart = dist(); pinchMoved = false; twoDownT = performance.now();
        h.onPinch && h.onPinch(1, 'start');
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (mode === 'drag') {
        const now = performance.now();
        const dy = e.clientY - lastY;
        moved += Math.abs(dy);
        if (moved > 6) h.onDrag && h.onDrag(-dy * dir());
        samples.push({ t: now, y: e.clientY });
        while (samples.length && now - samples[0].t > 100) samples.shift();
        lastY = e.clientY; lastT = now;
      } else if (mode === 'pinch' && pts.size === 2 && pinchStart > 0) {
        const r = dist() / pinchStart;
        if (Math.abs(r - 1) > 0.04) pinchMoved = true;
        if (pinchMoved) h.onPinch && h.onPinch(r, 'move');
      }
    });

    function up(e) {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      const now = performance.now();
      if (mode === 'pinch') {
        if (pts.size < 2) {
          h.onPinch && h.onPinch(1, 'end');
          if (!pinchMoved && now - twoDownT < 300 && h.onTwoFingerTap) h.onTwoFingerTap();
          mode = pts.size ? 'none' : null;
        }
        if (!pts.size) { mode = null; h.onHold && h.onHold(false); }
        return;
      }
      if (mode === 'none') { if (!pts.size) { mode = null; h.onHold && h.onHold(false); } return; }
      if (mode !== 'drag') return;
      mode = null;
      h.onHold && h.onHold(false);
      if (e.type === 'pointercancel') return;
      if (moved <= 10 && now - downT < 400) {
        // tap / double tap
        if (now - lastTapT < 320 && tapTimer) {
          clearTimeout(tapTimer); tapTimer = null; lastTapT = 0;
          h.onDoubleTap && h.onDoubleTap(e);
        } else {
          lastTapT = now;
          tapTimer = setTimeout(() => { tapTimer = null; h.onTap && h.onTap(e); }, h.onDoubleTap ? 260 : 0);
        }
        return;
      }
      // fling
      if (samples.length >= 2) {
        const a = samples[0], b = samples[samples.length - 1];
        const dt = (b.t - a.t) / 1000;
        if (dt > 0 && now - b.t < 80) {
          const v = -(b.y - a.y) / dt * dir(); // px/s, positive = forward
          if (Math.abs(v) > 250) h.onFling && h.onFling(v * 0.32);
        }
      }
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
  }
  window.TPTouch = { attach };
})();

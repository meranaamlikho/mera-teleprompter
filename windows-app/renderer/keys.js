// Shared keyboard map (prompter window + operator window)
window.TPKeys = {
  map(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return null;
    switch (e.key) {
      case ' ': case 'Spacebar': return 'toggle';
      case 'F5': return 'toggle';
      case 'ArrowUp': return 'faster';
      case 'ArrowDown': return 'slower';
      case 'ArrowLeft': return 'back';
      case 'ArrowRight': return 'forward';
      case 'PageDown': return 'pgdn';
      case 'PageUp': return 'pgup';
      case 'Home': return 'restart';
      case 'End': return 'end';
      case '+': case '=': return 'fontUp';
      case '-': case '_': return 'fontDown';
      case 'F11': return 'toggleFullscreen';
      case 'Escape': return 'exitFullscreen';
      case '.': return 'blank';
    }
    switch ((e.key || '').toLowerCase()) {
      case 'm': return 'mirrorH';
      case 'v': return 'mirrorV';
      case 'n': return 'nextSection';
      case 'p': return 'prevSection';
      case 'g': return 'guide';
      case 'h': return 'hud';
      case 'b': return 'blank';
      case 'c': return 'countdown';
    }
    return null;
  }
};

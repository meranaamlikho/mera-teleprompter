// Shared script markup renderer
// Syntax:
//   # Heading            -> section marker (jump with N / P)
//   [cue]                -> stage direction, shown in a different colour (not counted as words)
//   **bold**  *emphasis*  ==highlight==
//   [STOP]  (own line)   -> auto-pause when it reaches the reading line
//   ---     (own line)   -> visual break
(function () {
  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function inline(s) {
    s = esc(s);
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/==(.+?)==/g, '<mark>$1</mark>');
    s = s.replace(/(^|[^*\w])\*(?!\s)(.+?)\*(?!\w)/g, '$1<em>$2</em>');
    s = s.replace(/\[([^\]\n]{1,80})\]/g, '<span class="cue">[$1]</span>');
    return s;
  }
  function renderScript(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const out = [];
    let para = [];
    let secIndex = 0;
    const flush = () => {
      if (para.length) out.push('<p>' + para.map(inline).join('<br>') + '</p>');
      para = [];
    };
    for (const raw of lines) {
      const line = raw.replace(/\s+$/, '');
      const t = line.trim();
      if (!t) { flush(); continue; }
      if (/^#{1,6}\s*/.test(t)) {
        flush();
        const title = t.replace(/^#{1,6}\s*/, '');
        out.push(`<div class="sec" data-sec="${secIndex++}" data-title="${esc(title)}">${inline(title)}</div>`);
        continue;
      }
      if (/^\[\s*stop\s*\]$/i.test(t)) { flush(); out.push('<div class="stop">■ STOP</div>'); continue; }
      if (/^(-{3,}|_{3,}|\*{3,})$/.test(t)) { flush(); out.push('<hr class="brk">'); continue; }
      para.push(line);
    }
    flush();
    return out.join('\n');
  }
  function countWords(text) {
    const clean = String(text || '')
      .replace(/^#{1,6}.*$/gm, ' ')
      .replace(/\[[^\]\n]*\]/g, ' ')
      .replace(/[*=_#-]+/g, ' ');
    const m = clean.match(/[^\s]+/g);
    return m ? m.length : 0;
  }
  function sections(text) {
    return String(text || '').replace(/\r/g, '').split('\n')
      .map(l => l.trim()).filter(l => /^#{1,6}\s*/.test(l)).map(l => l.replace(/^#{1,6}\s*/, ''));
  }
  window.TPMarkup = { renderScript, countWords, sections };
})();

// Speech to text for a text box. See "The page" in the design document.
// The browser turns speech into text, on this computer when it can. It listens only after a press of
// the button, and never sends sound to an online service before the person has agreed to it.
bb.voice = (() => {
  const TIP = 'On Windows, press Win+H to dictate into the box. On a Mac, use Dictation.';
  const QUIET_MS = 15000, FINISH_MS = 3000, CHECK_MS = 4000;
  const LANGUAGES = 'en-US en-GB en-IN en-AU es-ES es-MX pt-BR pt-PT fr-FR de-DE it-IT nl-NL sv-SE da-DK nb-NO fi-FI pl-PL cs-CZ ro-RO hu-HU el-GR uk-UA ru-RU tr-TR ar-SA he-IL hi-IN pa-IN bn-IN gu-IN mr-IN ta-IN te-IN ur-PK id-ID ms-MY fil-PH vi-VN th-TH ko-KR ja-JP zh-CN zh-TW'.split(' ');

  // Remembered in this browser only, or until the page closes when the browser refuses to store it.
  const kept = {};
  const recall = name => { try { return localStorage.getItem('veinboard.' + name) ?? kept[name]; } catch { return kept[name]; } };
  const remember = (name, value) => {
    kept[name] = value;
    try { value ? localStorage.setItem('veinboard.' + name, value) : localStorage.removeItem('veinboard.' + name); } catch { /* kept above */ }
  };
  const nameOf = tag => { try { return new Intl.DisplayNames([tag], { type: 'language', languageDisplay: 'standard' }).of(tag); } catch { return tag; } };
  const words = text => text.trim().split(/\s+/).filter(Boolean);

  // Gives `box` a microphone. Returns the pieces for the page to place: `field` (holds the box), `button`,
  // `status` and `options`; `show(text)` to fill the box, and `stop()` to end at once and keep the words.
  // An `input` event fires on the box whenever speech changes its text.
  function attach(box) {
    const Recognizer = window.SpeechRecognition || window.webkitSpeechRecognition;
    const field = bb.el('div', 'voice-field'), shade = bb.el('div', 'voice-shade');
    const button = bb.el('button', 'voice-button'), word = bb.el('span', '', 'Speak');
    const status = bb.el('p', 'voice-status quiet'), ask = bb.el('div', 'voice-ask'), options = bb.el('div', 'voice-options');
    status.setAttribute('role', 'status'); shade.setAttribute('aria-hidden', 'true');
    ask.setAttribute('role', 'group'); ask.tabIndex = -1; ask.hidden = true;
    button.type = 'button'; button.append(microphone(), word);
    field.append(box, shade); options.append(ask);

    let state = 'off';     // 'off', 'busy' (checking, asking, downloading, waiting for permission), 'on', 'ending'
    let turn = 0;          // goes up whenever what came before no longer counts
    let recognizer = null, settled = 0, heard = false, trouble = '', reason = '', local = false, localFailed = false, timer = 0;
    let guess = null;      // where the words that may still change are: {from, to}
    let taken = 0;         // how many of the current words the person has already edited, so they aren't added twice
    let last = '', own = false, composing = false, waiting = null;
    let lang = recall('speech-language') || navigator.language || 'en-US';

    // ---- text ----
    function paint() {
      box.style.height = 'auto'; box.style.height = box.scrollHeight + 2 + 'px';
      shade.replaceChildren();
      if (guess) shade.append(box.value.slice(0, guess.from), bb.el('mark', '', box.value.slice(guess.from, guess.to)), box.value.slice(guess.to));
      last = box.value;
    }
    function show(text) { guess = null; box.value = text; paint(); }
    // Puts `text` where the current guess is, or at the cursor. Typed text and the cursor stay as they were.
    function put(text, final) {
      text = text.trim();
      if (!guess && !text) return;
      const begins = !guess;
      guess ??= { from: box.selectionEnd, to: box.selectionEnd };
      const before = box.value.slice(0, guess.from), after = box.value.slice(guess.to), joined = /^(zh|yue|ja|th|lo|km|my)\b/i.test(lang);
      if (text && !joined) {
        if (/\S$/.test(before) && !/[(\[“‘]$/.test(before) && !/^[.,!?;:)]/.test(text)) text = ' ' + text;
        if (/^[^\s.,!?;:)]/.test(after)) text += ' ';
      }
      const end = guess.from + text.length, was = guess.to;
      const move = at => at >= was ? at + end - was : Math.min(at, end), stop = move(box.selectionEnd), start = begins ? stop : move(box.selectionStart);
      box.value = before + text + after; box.setSelectionRange(start, stop);
      guess = final || !text ? null : { from: guess.from, to: end };
      told();
    }
    function told() { paint(); own = true; box.dispatchEvent(new Event('input', { bubbles: true })); own = false; }
    // Follows typing that happens while words are still coming in.
    function edited(old, now) {
      let a = 0, z = 0;
      while (a < old.length && a < now.length && old[a] === now[a]) a++;
      while (z < old.length - a && z < now.length - a && old[old.length - 1 - z] === now[now.length - 1 - z]) z++;
      const grew = now.length - old.length;
      if (old.length - z <= guess.from) guess = { from: guess.from + grew, to: guess.to + grew };
      else if (a < guess.to) { taken += words(old.slice(guess.from, guess.to)).length; guess = null; }
    }
    box.addEventListener('input', () => { if (own) return; if (guess) edited(last, box.value); paint(); });
    box.addEventListener('compositionstart', () => { composing = true; });
    box.addEventListener('compositionend', () => { composing = false; const late = waiting; waiting = null; if (late) hear(late); });
    addEventListener('resize', () => { if (box.offsetParent) paint(); });

    function hear(results) {
      if (composing) { waiting = results; return; }
      const fresh = (text, final) => {
        if (!taken) return text;
        const all = words(text), cut = Math.min(taken, all.length);
        if (final) taken -= cut;
        return all.slice(cut).join(' ');
      };
      // Counts settled results itself: browsers disagree on `resultIndex`, and may split one phrase in two.
      for (; settled < results.length && results[settled].isFinal; settled++) put(fresh(results[settled][0].transcript, true), true);
      let rest = '';
      for (let i = settled; i < results.length; i++) rest += results[i][0].transcript;
      if (rest.trim()) put(fresh(rest, false), false); else { taken = 0; if (guess) put('', false); }
    }

    // ---- listening ----
    function set(next, message) {
      state = next; clearTimeout(timer);
      const on = next === 'on' || next === 'ending';
      button.classList.toggle('on', on); field.classList.toggle('on', on);
      word.textContent = next === 'off' ? 'Speak' : next === 'on' ? 'Stop' : next === 'ending' ? 'Stopping' : 'Cancel';
      button.setAttribute('aria-label', { off: 'Speak instead of typing', busy: 'Cancel speaking', on: 'Stop listening', ending: 'Stopping' }[next]);
      if (message != null && status.textContent !== message) status.textContent = message;
    }
    const awaitQuiet = () => { clearTimeout(timer); timer = setTimeout(() => finish('Stopped, because it went quiet.'), QUIET_MS); };

    async function onDevice() {
      if (localFailed || !Recognizer.available || !('processLocally' in Recognizer.prototype)) return 'unavailable';
      const check = extra => Promise.race([Recognizer.available({ langs: [lang], processLocally: true, ...extra }), new Promise(done => setTimeout(done, CHECK_MS, 'unavailable'))]);
      try {
        const best = await check({ quality: 'dictation' });
        return best === 'unavailable' ? await check({}) : best;
      } catch { return 'unavailable'; }
    }
    async function press() {
      if (state === 'on') return finish();
      if (state === 'ending') return;
      if (state === 'busy') return cut('');
      const mine = ++turn;
      set('busy', 'Getting ready…');
      const found = await onDevice();
      if (mine !== turn) return;
      if (found === 'available') listen(true);
      else if (found !== 'unavailable') offerDownload();
      else online();
    }
    function listen(here) {
      const r = recognizer = new Recognizer();
      local = here; settled = taken = 0; heard = false; trouble = reason = ''; waiting = null;
      r.lang = lang; r.continuous = true; r.interimResults = true;
      if ('processLocally' in r) r.processLocally = here;
      const live = () => {
        if (recognizer !== r || state === 'ending') return;
        if (state === 'busy') set('on', `Listening${here ? ' on this computer' : ''}. Underlined words may still change.`);
        awaitQuiet();
      };
      r.onstart = r.onspeechstart = live;
      r.onresult = e => { if (recognizer !== r) return; live(); heard = true; hear(e.results); };
      r.onerror = e => { if (recognizer === r) { trouble = e.error || 'unknown'; clearTimeout(timer); timer = setTimeout(ended, 1000); } };
      r.onend = () => { if (recognizer === r) ended(); };
      set('busy', 'Waiting for the microphone. Your browser may ask you to allow it.');
      try { r.start(); } catch { trouble = 'unknown'; ended(); }
    }
    // Stops listening but waits a moment for the last words.
    function finish(why = '') {
      reason = why; set('ending', 'Finishing the last words…');
      timer = setTimeout(ended, FINISH_MS);
      try { recognizer.stop(); } catch { ended(); }
    }
    // Stops everything at once. Words that were still uncertain stay in the box, to be edited.
    function cut(message) {
      if (!Recognizer) return;
      turn++;
      const r = recognizer, active = state !== 'off', focused = ask.contains(document.activeElement); recognizer = null; waiting = null; ask.hidden = true;
      if (guess) { guess = null; told(); }
      set('off', active ? message : '');
      if (focused) button.focus();
      try { r?.abort(); } catch { /* it had already ended */ }
    }
    const stop = () => cut('');
    function ended() {
      const code = trouble, unsure = !!guess, why = reason;
      if (local && (code === 'service-not-allowed' || code === 'language-not-supported')) {
        localFailed = true; cut('');
        return online(`Your browser couldn’t turn ${nameOf(lang)} into text on this computer.`);
      }
      cut(why && heard ? why + ' Read it through, then save.'
        : heard && (!code || code === 'no-speech' || code === 'aborted') ? `Stopped listening. ${unsure ? 'The last words may be wrong, so read' : 'Read'} it through, then save.`
        : { 'not-allowed': 'The microphone is blocked for this page. Allow it in your browser’s site settings, next to the address, then press Speak again.',
            'service-not-allowed': 'This browser doesn’t allow speech to text here. ' + TIP,
            'audio-capture': 'No microphone was found. Connect one or turn it on, then press Speak again.',
            network: 'The online speech service can’t be reached. Check your internet connection. ' + TIP,
            'language-not-supported': `This browser can’t turn ${nameOf(lang)} into text. Choose another language below.`,
            'no-speech': 'Nothing was heard. Check that your microphone is on, then press Speak again.',
          }[code] || (code && code !== 'aborted' ? 'Listening didn’t work. Press Speak to try again. ' + TIP : 'Nothing was heard. Press Speak to try again.'));
    }

    // ---- questions ----
    function question(text, ...choices) {
      const say = bb.el('p', '', text), row = bb.el('div', 'row');
      for (const [label, act] of choices) {
        const b = bb.el('button', 'plain-button', label); b.type = 'button';
        b.onclick = () => { ask.hidden = true; button.focus(); act(); };
        row.append(b);
      }
      ask.setAttribute('aria-label', text); ask.replaceChildren(say, row); ask.hidden = false;
      set('busy', ''); ask.focus();
    }
    const cancel = ['Cancel', () => cut('')];
    function online(because = '') {
      turn++;
      if (recall('online-speech') === 'yes' && !because) return listen(false);
      question(`${because ? because + ' It can use' : 'To turn speech into text, this browser uses'} its maker’s online service, which means the recording leaves this computer. Only the text comes back here. Continue?`,
        ['Continue', () => { remember('online-speech', 'yes'); choices(); listen(false); }], cancel);
    }
    function offerDownload() {
      question(`Your browser can turn ${nameOf(lang)} into text on this computer, so the recording never leaves it. It needs a one-time download first.`,
        ['Download', download], ['Use the online service', () => online()], cancel);
    }
    async function download() {
      const mine = ++turn, name = nameOf(lang), ask = extra => Recognizer.install({ langs: [lang], processLocally: true, ...extra });
      set('busy', `Downloading ${name}. You can keep typing.`);
      let ok = false;
      try { ok = await ask({ quality: 'dictation' }) || await ask({}); } catch { /* the same as a refused download */ }
      if (mine !== turn) return;
      if (ok) return set('off', `${name} is ready. Press Speak to begin.`);
      question(`The download of ${name} didn’t work. You can try again later.`, ['Use the online service', () => online()], cancel);
    }

    // ---- language ----
    const language = bb.el('select'), label = bb.el('label', '', 'Speaking '), forget = bb.el('button', '', 'Ask again before using the online service');
    function choices() { forget.hidden = recall('online-speech') !== 'yes'; }
    for (const tag of new Set([lang, ...(navigator.languages || []), ...LANGUAGES])) {
      const o = bb.el('option', '', nameOf(tag)); o.value = o.lang = tag; language.append(o);
    }
    language.value = lang;
    language.onchange = () => { lang = language.value; localFailed = false; remember('speech-language', lang); cut(''); status.textContent = 'Language changed. Press Speak to begin.'; };
    forget.type = 'button'; forget.onclick = () => { remember('online-speech', null); choices(); cut(''); status.textContent = 'You’ll be asked first next time.'; language.focus(); };
    label.append(language); choices();

    if (Recognizer) {
      const row = bb.el('div', 'voice-language quiet'); row.append(label, forget); options.append(row);
      button.onclick = press; set('off', '');
      document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.isComposing || state === 'off') return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (state === 'on') finish(); else if (state === 'busy') cut('');
      }, true);
      addEventListener('pagehide', stop);
      document.addEventListener('visibilitychange', () => { if (document.hidden && recognizer) cut('Stopped listening, because you left the page.'); });
    } else {
      button.hidden = true; status.textContent = 'This browser can’t turn speech into text. ' + TIP;
    }
    return { field, button, status, options, show, stop };
  }

  function microphone() {
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
    svg.setAttribute('viewBox', '0 0 20 26'); svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M10 1.5a4 4 0 0 1 4 4v6a4 4 0 0 1-8 0v-6a4 4 0 0 1 4-4ZM2 11.5a8 8 0 0 0 16 0M10 19.5v5M5.5 24.5h9');
    svg.append(path); return svg;
  }
  return { attach };
})();

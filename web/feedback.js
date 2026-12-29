// The side panel: what the selected steps do, whether that's right, and what should change.
// See "The page" in the design document.
(() => {
  const panel = document.querySelector('#panel'), board = document.querySelector('#board-screen');
  const el = bb.el, quote = text => `“${text}”`, plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const command = /Mac|iPhone|iPad/.test(navigator.platform) ? 'Cmd' : 'Ctrl';
  const make = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };

  // Copies `text`. When the browser refuses, shows it in `holder`, selected and ready to copy by hand.
  bb.copy = async (text, holder) => {
    holder.replaceChildren();
    try { await navigator.clipboard.writeText(text); return true; } catch { /* shown below */ }
    const label = el('label', '', `Press ${command}+C to copy this:`), box = el('textarea', 'field');
    box.readOnly = true; box.rows = 6; box.value = text;
    label.append(box); holder.append(label); box.focus(); box.select();
    return false;
  };

  let part = '', steps = [], chart = null, key = '';
  let queue = Promise.resolve(), saving = '';
  const removed = [];       // feedback removed since this chart was opened, for Undo
  const replies = new Map(); // words typed in answer to a coding agent, by feedback id: {part, text}

  // Words not saved yet, by selection: {part, text, titles}. They survive a reload of the page.
  const drafts = new Map((() => { try { return JSON.parse(sessionStorage.getItem('veinboard.drafts')) || []; } catch { return []; } })());
  const keyOf = (p, list) => list.length ? JSON.stringify([p, ...list.map(s => s.id).sort()]) : '';
  const names = titles => titles.map(quote).join(', ');
  function draft(at, text, about) {
    drafts.delete(at); if (text.trim()) drafts.set(at, { text, ...about });
    try { sessionStorage.setItem('veinboard.drafts', JSON.stringify([...drafts])); } catch { /* still kept until the page closes */ }
  }

  // ---- the pieces, made once so that typing is never interrupted ----
  const say = el('div', 'say'), check = el('div', 'check'), verdict = el('div', 'verdict'), mixed = el('p', 'quiet small');
  const right = make('', '✓ Right', () => mark('right')), wrong = make('wrong', '✗ Wrong', () => mark('wrong'));
  const write = el('div', 'write'), box = el('textarea', 'field'), label = el('label', 'quiet', 'What should change?'), line = el('div', 'line');
  const save = make('main-button', 'Save feedback', () => submit()), told = el('p', 'told'), other = el('p', 'quiet small');
  const list = el('div', 'saved'), copy = make('plain-button', 'Copy all feedback', copyAll), copied = el('p', 'told'), byHand = el('div');
  const voice = bb.voice.attach(box);

  say.setAttribute('aria-live', 'polite'); say.setAttribute('aria-atomic', 'true'); say.tabIndex = -1;
  verdict.setAttribute('role', 'group'); verdict.setAttribute('aria-label', 'Is this right?'); verdict.append(right, wrong);
  right.setAttribute('aria-keyshortcuts', 'R'); wrong.setAttribute('aria-keyshortcuts', 'W'); box.setAttribute('aria-keyshortcuts', 'N');
  right.title = 'Or press R'; wrong.title = 'Or press W'; save.title = `Or press ${command}+Enter in the box`;
  box.id = 'what-should-change'; box.rows = 3; label.htmlFor = box.id;
  told.setAttribute('role', 'status'); copied.setAttribute('role', 'status');
  line.append(voice.field, voice.button); write.append(label, line, voice.status, voice.options, save, told, other);
  check.append(verdict, mixed, write);
  panel.append(el('h2', 'poster', 'What happens here'), say, check, list);
  const tell = (text, bad) => { told.textContent = text; told.classList.toggle('bad', !!bad); };

  // On a narrow page the panel is below the chart, so say what is selected and offer to go there.
  const jump = make('jump', '', () => { say.scrollIntoView({ block: 'start' }); say.focus({ preventScroll: true }); }), jumpTitle = el('b');
  let inView = true;
  jump.append(jumpTitle, el('span', '', 'See more ↓')); jump.hidden = true; board.append(jump);
  new IntersectionObserver(seen => { inView = seen.at(-1).isIntersecting; paintJump(); }, { rootMargin: '0px 0px -80px 0px' }).observe(panel);
  function paintJump() { jump.hidden = inView || !steps.length; }

  // ---- what is selected ----
  bb.on('selection', now => pick(now.part, now.steps));
  bb.on('chart', reply => {
    if (reply.part === 'ai-test') return;
    if (chart?.part !== reply.part) { removed.length = 0; copied.textContent = ''; byHand.replaceChildren(); }
    chart = reply;
    const all = reply.saved?.chart.steps || [];
    pick(reply.part, part === reply.part ? steps.map(s => all.find(x => x.id === s.id)).filter(Boolean) : []);
  });
  bb.on('open-ai', () => voice.stop());

  function pick(nextPart, nextSteps) {
    const next = keyOf(nextPart, nextSteps), moved = next !== key;
    if (moved) voice.stop();          // before anything changes, so the last words stay with their own steps
    part = nextPart; steps = nextSteps; key = next;
    paint();
    if (moved) { tell(''); fill(); }
  }
  const titles = () => steps.map(s => s.title);
  function fill() { box.readOnly = !!key && saving === key; voice.show(drafts.get(key)?.text || ''); hint(); }
  box.addEventListener('input', () => { if (!key) return; draft(key, box.value, { part, titles: titles() }); if (told.textContent) tell(''); hint(); bb.emit('typed'); });
  // Words nobody has saved yet, in the box or in an answer: Send means those as well.
  const answered = () => [...replies].filter(([, r]) => r.text.trim());
  bb.unsaved = () => (key && box.value.trim() ? 1 : 0) + answered().length;
  bb.saveNow = async () => {
    await queue;
    for (const [id, r] of answered()) await saveReply(r.part, id, r.text.trim());
    return key && box.value.trim() ? submit() : true;
  };
  async function saveReply(at, id, text) { const reply = await bb.post('/api/feedback/reply', { part: at, id, text }); replies.delete(id); changed(reply); paint(); bb.emit('typed'); }

  // Points out words that belong to other steps, so nothing typed is forgotten.
  function hint() {
    other.replaceChildren();
    const mine = drafts.get(key);
    if (mine) { if ([...mine.titles].sort().join() !== titles().sort().join()) other.append(`You wrote this about ${names(mine.titles)}.`); return; }
    const found = [...drafts].reverse().find(([at, d]) => d.part === part && at !== key && at !== saving);
    if (!found) return;
    other.append(`You have unsaved words on ${names(found[1].titles)}. `, make('link', 'Use them here', () => {
      draft(found[0], ''); draft(key, found[1].text, { part, titles: titles() }); fill(); box.focus();
    }));
  }

  // ---- painting ----
  // Rebuilds `node` only when `data` changed, so progress updates don't move the focus or repeat announcements.
  function redraw(node, data, build) {
    const now = JSON.stringify(data);
    if (node.drawn === now) return;
    const focus = node.contains(document.activeElement) && document.activeElement.id;
    node.drawn = now; node.replaceChildren(...build());
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  }
  const verdictOf = id => chart?.part === part ? chart.marks.find(m => m.step === id)?.verdict : undefined;
  function paint() {
    const n = steps.length, ready = !!chart?.saved;
    check.hidden = !n;
    redraw(say, [ready, steps.map(s => [s.title, s.explain])], () => {
      if (!n) return [el('p', 'quiet', !ready ? 'When the chart is ready, pick a step to check it.' : `Pick a step to see what it does and say if that’s right. To give the same feedback on several steps, turn on “Select several”, or hold ${command} while you click.`)];
      const items = el('ul'); (n === 1 ? steps[0].explain : titles()).forEach(text => items.append(el('li', '', text)));
      return [el('p', 'title', n === 1 ? steps[0].title : `${n} steps selected`), items, ...(n > 1 ? [el('p', 'quiet small', `What you mark or write below applies to all ${n}.`)] : [])];
    });
    jumpTitle.textContent = n === 1 ? steps[0].title : `${n} steps selected`; paintJump();

    const count = v => steps.filter(s => verdictOf(s.id) === v).length, r = count('right'), w = count('wrong'), again = count('again');
    for (const [b, c] of [[right, r], [wrong, w]]) b.setAttribute('aria-pressed', c && c === n ? 'true' : c ? 'mixed' : 'false');
    const rest = n - r - w;
    mixed.textContent = [
      r < n && w < n && r + w ? [r && `${r} right`, w && `${w} wrong`, rest && `${rest} not checked`].filter(Boolean).join(', ') + '.' : '',
      again ? (n === 1 ? 'This step has changed since you checked it.' : `${again} of these changed since you checked them.`) : ''].filter(Boolean).join(' ');

    const saved = chart?.feedback || [];
    redraw(list, [chart?.part, saved, removed, [...replies.keys()]], () => {
      if (!saved.length && !removed.length) return ready ? [copy, copied, byHand] : [];
      const items = el('ul');
      for (const f of saved) {
        const li = el('li', f.state || ''), done = f.state === 'done', b = make('link', done ? 'That’s right, remove it' : 'Remove', () => remove(f));
        b.setAttribute('aria-label', `Remove feedback: ${f.text}`); b.dataset.id = f.id;
        li.append(el('p', 'words', f.text), el('p', 'quiet small', names(f.titles)));
        for (const t of f.talk || []) { const p = el('p', t.by ? 'answer' : 'answer mine'); p.append(el('b', '', t.by || 'You'), ' ', t.text); li.append(p); }
        if (replies.has(f.id)) li.append(replyBox(f));
        else if (f.state) li.append(make('link', done ? 'Not right yet' : 'Answer', () => { replies.set(f.id, { part: f.part, text: '' }); paint(); document.getElementById('reply-' + f.id)?.focus(); }), ' ');
        li.append(b); items.append(li);
      }
      for (const f of removed) {
        const li = el('li', 'quiet'), b = make('link', 'Undo', () => restore(f)); b.f = f;
        b.setAttribute('aria-label', `Undo removing: ${f.text}`);
        li.append(el('p', 'small gone', `Removed: ${f.text}`), b); items.append(li);
      }
      return [el('h2', 'poster', 'Saved feedback'), items, copy, copied, byHand];
    });
  }

  // The box for answering a coding agent. Its words survive the list being drawn again.
  function replyBox(f) {
    const holder = el('div', 'reply'), label = el('label', 'quiet small', f.state === 'question' ? 'Your answer' : 'What still isn’t right?'), field = el('textarea', 'field'), row = el('div', 'acts');
    field.id = label.htmlFor = 'reply-' + f.id; field.rows = 2; field.value = replies.get(f.id).text; field.oninput = () => { replies.get(f.id).text = field.value; bb.emit('typed'); };
    row.append(make('plain-button', 'Save', () => {
      const text = field.value.trim(); if (!text) { field.focus(); return; }
      send(() => saveReply(f.part, f.id, text), listFailed);
    }), make('link', 'Cancel', () => { replies.delete(f.id); paint(); bb.emit('typed'); }));
    holder.append(label, field, row); return holder;
  }

  // ---- sending ----
  // One request at a time, so quick presses arrive in order. A reply for a chart that is no longer open is left alone.
  const send = (work, failed = text => tell(text, true)) => queue = queue.then(work).catch(e => failed(e.message));
  const listFailed = text => { copied.textContent = text; };
  function changed(reply) { if (reply.part === part) bb.emit('chart', reply); }

  function mark(v) {
    const at = part, ids = steps.map(s => s.id);
    if (!ids.length) return;
    send(async () => {
      const all = part === at && ids.every(id => verdictOf(id) === v);
      changed(await bb.post('/api/mark', { part: at, steps: ids, verdict: all ? '' : v })); tell('');
    });
  }
  async function submit() {
    if (saving || !key) return false;
    voice.stop();
    const text = box.value.trim(), at = key, about = { part, steps: steps.map(s => s.id) }, on = names(titles());
    if (!text) { tell('Write or say what should change first.', true); box.focus(); return false; }
    saving = at; box.readOnly = true; save.setAttribute('aria-disabled', 'true'); tell('Saving…');
    const done = () => { saving = ''; box.readOnly = false; save.removeAttribute('aria-disabled'); };
    try {
      const reply = await bb.post('/api/feedback', { ...about, text });
      done(); draft(at, '');
      if (key === at) voice.show('');
      changed(reply); hint();
      tell(key === at ? 'Saved.' : `Saved your feedback on ${on}.`); bb.emit('typed');
      return true;
    } catch (e) {
      done(); hint();
      tell(key === at ? `Not saved. ${e.message} Your words are still in the box.` : `Your feedback on ${on} wasn’t saved. ${e.message} Select the same steps again to find your words.`, true);
      return false;
    }
  }
  function remove(f) {
    send(async () => {
      const reply = await bb.post('/api/feedback/remove', { part: f.part, id: f.id });
      replies.delete(f.id); bb.emit('typed');
      if (f.part !== part) return;
      const undoable = f.steps?.length > 0 && !f.talk?.length && !f.state;
      if (undoable) removed.push(f);
      changed(reply); paint();
      (undoable ? [...list.querySelectorAll('.link')].find(b => b.f === f) : list.querySelector('[data-id]') || (copy.isConnected ? copy : null))?.focus({ preventScroll: true });
    }, listFailed);
  }
  function restore(f) {
    send(async () => {
      const reply = await bb.post('/api/feedback', { part: f.part, steps: f.steps, text: f.text });
      if (removed.includes(f)) removed.splice(removed.indexOf(f), 1);
      changed(reply); paint();
      if (f.part === part) list.querySelector(`[data-id="${CSS.escape(reply.feedback.at(-1)?.id || '')}"]`)?.focus();
    }, listFailed);
  }
  async function copyAll() {
    copied.textContent = '';
    try { copied.textContent = await bb.copy((await bb.get('/api/findings')).text, byHand) ? 'Copied. Paste it to whoever changes the code, or to your AI.' : ''; }
    catch (e) { copied.textContent = e.message; }
  }

  // ---- keys ----
  box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.isComposing) { e.preventDefault(); submit(); } });
  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat || e.isComposing || !steps.length || board.hidden || document.querySelector('#all-parts')?.hidden === false) return;
    if (e.target.closest?.('input:not([type=checkbox], [type=radio], [type=button]), textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
    const act = { r: () => mark('right'), w: () => mark('wrong'), n: () => box.focus() }[e.key.toLowerCase()];
    if (act) { e.preventDefault(); act(); }
  });
  addEventListener('beforeunload', e => { if (drafts.size || answered().length) e.preventDefault(); });
  paint();
})();

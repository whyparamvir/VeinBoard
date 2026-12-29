// The flowchart, and moving around the program. See "The page" in the design document.
(() => {
  const { el } = bb, $ = id => document.getElementById(id), root = $('chart'), board = $('board-screen');
  const shape = (tag, set) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in set) e.setAttribute(k, set[k]); return e; };
  const button = (cls, text, onclick) => Object.assign(el('button', cls, text), { type: 'button', onclick });
  const unseen = text => el('span', 'unseen', text); // for screen readers
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const openAi = () => bb.emit('open-ai');

  // What the page knows.
  let state = { project: { name: '' }, settings: { kind: '', label: '' }, parts: [], problems: [], warning: '' };
  let at = { part: 'whole', trail: [] }; // the part on screen, and the parts looked through to get here
  let data = null, trouble = null;       // the last chart reply, or what went wrong: {text, retry}
  // What is drawn.
  let order = [], steps = new Map(), boxes = new Map(), seen = '', drawn = '', newsKey = '';
  // What is selected. Shift reaches from `anchor`, on top of `base`.
  let picked = new Set(), anchor = '', base = new Set(), cursor = '', several = false;
  let loads = 0, timer = 0, clock = 0, checkedAt = 0, ours = false, sending = '';
  const began = new Map();

  // The fixed parts of the page.
  const top = el('div', 'top'), trail = el('nav', 'trail'), partsButton = button('link', '', () => partsOpen(partsBox.hidden));
  const partsBox = el('div', 'parts'), find = el('input', 'field'), found = el('div', 'found');
  const title = el('h2', 'poster'), gist = el('p', 'gist'), by = el('p', 'by quiet'), news = el('div', 'news'), said = unseen('');
  const bar = el('div', 'bar'), progress = el('span', 'progress quiet'), count = el('span', 'count'), clear = button('link', 'Clear', () => pick([]));
  const severalButton = button('plain-button', 'Select several', () => setSeveral(!several)), flowBox = el('div', 'flow-box');
  trail.setAttribute('aria-label', 'Where you are');
  partsButton.setAttribute('aria-expanded', 'false'); partsButton.setAttribute('aria-controls', 'all-parts');
  partsBox.id = 'all-parts'; partsBox.hidden = true; partsBox.setAttribute('role', 'group'); partsBox.setAttribute('aria-label', 'All parts of the program');
  find.type = 'search'; find.placeholder = 'Find a part'; find.setAttribute('aria-label', 'Find a part'); find.oninput = () => paintParts();
  title.tabIndex = -1; news.setAttribute('role', 'status'); said.setAttribute('role', 'status'); count.setAttribute('aria-live', 'polite');
  severalButton.setAttribute('aria-pressed', 'false');
  partsBox.append(find, found); top.append(trail, partsButton, partsBox);
  bar.append(progress, severalButton, count, clear); bar.hidden = true;
  const note = el('p', 'by quiet');
  root.append(top, title, gist, by, note, news, said, bar, flowBox);
  const notices = el('div', 'board-notices'); $('notices').append(notices);

  // ---- Names ----
  const partOf = id => state.parts.find(p => p.id === id);
  const nameOf = id => id === 'whole' ? 'Whole program' : partOf(id)?.title || 'This part';
  const canOpen = step => !!step?.opens && step.opens !== at.part && (!state.parts.length || !!partOf(step.opens));
  const verdicts = () => new Map((data?.marks || []).filter(m => m.part === at.part).map(m => [m.step, m.verdict]));
  const checkedIn = marks => order.filter(id => marks.get(id) === 'right' || marks.get(id) === 'wrong').length;

  // ---- Drawing the chart ----
  // Steps nested by the repeat they happen inside. A step that names no earlier repeat stays at the top.
  function nest(list) {
    const top = [], repeats = new Map();
    for (const step of list) {
      const node = { step, inner: [] };
      (repeats.get(step.inside) || top).push(node);
      if (step.kind === 'repeat') repeats.set(step.id, node.inner);
    }
    return top;
  }
  const NOTES = { uses: ['in', 'Uses '], sends: ['', 'Sends to '], stops: ['stop', 'Stops the program: '], crashes: ['stop crash', 'Crashes the program: '], answer: ['', 'Answer: '] };
  const KINDS = { question: 'Question.', repeat: 'Repeats the steps inside it.', end: 'The end.' };
  function drawNote(note) {
    const [cls, spoken] = NOTES[note.kind] || NOTES.answer, li = el('li', cls);
    li.append(unseen(spoken), note.text);
    // Red never says it alone: when the words don't tell that it stops or crashes, they are added.
    const word = { stops: 'stops', crashes: 'crashes' }[note.kind];
    if (word && !new RegExp(word.slice(0, 4), 'i').test(note.text)) li.append(` (${word})`);
    return li;
  }
  function drawFlow(nodes) {
    const list = el('ol', 'flow');
    for (const { step, inner } of nodes) {
      const early = step.kind === 'end' && step !== nodes.at(-1).step; // the work can finish here, or go on past it
      const li = el('li', 'item'), into = el('div', 'into'), row = el('div', 'row'), n = order.length, told = [];
      const box = button('box' + (step.kind === 'question' || step.kind === 'end' ? ' round' : ''), null, e => clicked(e, step.id));
      if (step.label) { const lab = el('span', 'lab', step.label); lab.id = 'into-' + n; told.push(lab.id); lab.prepend(unseen('When: ')); into.append(lab); }
      box.append(el('b', '', step.title), el('span', 'signs')); if (step.detail) box.append(el('small', '', step.detail));
      if (KINDS[step.kind]) box.append(unseen(' ' + (early ? 'The work can end here.' : KINDS[step.kind])));
      box.append(el('small', 'again'));
      box.onmousedown = e => { if (e.shiftKey) e.preventDefault(); }; // keeps Shift from selecting text
      box.dataset.step = step.id; row.append(box); order.push(step.id); steps.set(step.id, step); boxes.set(step.id, box);
      if (step.notes?.length) {
        const side = el('ul', 'side'); side.id = 'notes-' + n; told.push(side.id);
        side.append(...step.notes.map(drawNote)); row.append(side); li.classList.add('noted');
      }
      if (told.length) box.setAttribute('aria-describedby', told.join(' '));
      if (canOpen(step)) { const look = button('look link', 'look inside', () => lookInside(step.id)); look.setAttribute('aria-label', `look inside: ${step.title}`); row.append(look); li.classList.add('opens'); }
      li.append(into, row); if (early) li.classList.add('early');
      if (inner.length) { const loop = el('div', 'loop'), flow = drawFlow(inner); flow.setAttribute('aria-label', 'Repeated steps'); loop.append(flow); li.append(loop); li.classList.add('repeats'); }
      list.append(li);
    }
    return list;
  }
  function draw() {
    order = []; steps = new Map(); boxes = new Map();
    const chart = data?.saved?.chart;
    flowBox.replaceChildren(...(chart ? [drawFlow(nest(chart.steps))] : []));
    flowBox.firstChild?.classList.add('outer');
  }
  const drop = part => { // the drop that fills as steps are checked
    const d = 'M13 0 24 18a13 13 0 1 1-22 0Z', e = shape('svg', { viewBox: '-1 -1 28 41', 'aria-hidden': 'true' }), clip = shape('clipPath', { id: 'filled' });
    clip.append(shape('rect', { x: -1, y: 38 - 38 * part, width: 28, height: 41 }));
    e.append(clip, shape('path', { d, class: 'full', 'clip-path': 'url(#filled)' }), shape('path', { d, class: 'rim' }));
    return e;
  };
  function paintMarks() {
    const marks = verdicts(), said = new Set();
    // A chart written again can give an old number to a new step, so the title has to match too.
    for (const f of data?.feedback || []) f.steps.forEach((id, i) => { if (!f.titles?.[i] || f.titles[i] === steps.get(id)?.title) said.add(id); });
    for (const [id, box] of boxes) {
      const verdict = marks.get(id), signs = box.querySelector('.signs'), again = box.querySelector('.again');
      signs.replaceChildren(); again.textContent = verdict === 'again' ? 'Check again' : ''; again.hidden = verdict !== 'again';
      if (said.has(id)) {
        const bubble = shape('svg', { viewBox: '0 0 16 15', 'aria-hidden': 'true' }); bubble.append(shape('path', { d: 'M1.5 1.5h13v8.5H7l-3 3v-3H1.5z' }));
        const sign = el('span', 'said'); sign.title = 'Has feedback'; sign.append(bubble, unseen(' Has feedback.')); signs.append(sign);
      }
      if (verdict === 'right' || verdict === 'wrong') { const right = verdict === 'right', m = el('span', 'mark'), sign = el('span', '', right ? '✓' : '✗'); sign.setAttribute('aria-hidden', 'true'); m.append(sign, unseen(right ? ' Marked right.' : ' Marked wrong.')); signs.append(m); }
    }
    // Stays in view on a long chart, so it also says when the chart can't be relied on.
    const n = checkedIn(marks), doubt = data?.state === 'old' ? ', code changed' : data?.saved?.issues?.length ? ', chart has gaps' : '';
    progress.replaceChildren(drop(order.length ? n / order.length : 0), `${n} of ${order.length} checked${doubt}`);
  }
  function paintPicked() {
    for (const [id, box] of boxes) { box.setAttribute('aria-pressed', picked.has(id)); box.tabIndex = id === (cursor || order[0]) ? 0 : -1; }
    const show = several || picked.size > 1;
    count.textContent = show ? `${picked.size} selected` : ''; clear.hidden = !show || !picked.size;
  }

  // ---- Words around the chart ----
  // An address on this computer, and not one of the cloud models a local server can pass questions on to.
  function staysHere(ai) {
    if (ai.kind !== 'api' || /[-:]cloud$/i.test(ai.model || '')) return false;
    try { return /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(new URL(ai.base_url).hostname); } catch { return false; }
  }
  // A connected coding agent explains parts too, unless the person chose another AI.
  const helper = () => ['', 'mcp'].includes(state.settings.kind) && ['waiting', 'working'].includes(bb.agent?.state) ? bb.agent.name : '';
  const aiName = () => helper() || state.settings.label || 'your AI';
  const sends = again => staysHere(state.settings) ? 'The code stays on this computer.' : `${again ? 'Explaining it again sends the code to' : 'To do this, the code is sent to'} ${aiName()}.`;
  const part = () => at.part === 'whole' ? 'the whole program' : `“${nameOf(at.part)}”`;
  // Text and buttons for asking (again). An app connected with MCP can only be asked in that app.
  function asking(again) {
    const kind = helper() ? 'agent' : state.settings.kind;
    if (!kind) return ['You choose which AI does it. The code is sent to that AI, unless it runs on this computer.', button('main-button', `Choose an AI to explain this${again ? ' again' : ''}`, openAi)];
    if (kind === 'mcp') return [`Ask your AI app to explain ${part()} with VeinBoard${again ? ' again' : ''}. It gets the code from VeinBoard, and the chart then appears here.`, button('link', 'Choose another AI', openAi)];
    return [sends(again) + (again ? '' : ' It can take a few minutes.'), button(again ? 'plain-button' : 'main-button', again ? 'Explain again' : 'Explain this', explain), ...(again ? [] : [button('link', 'Choose another AI', openAi)])];
  }
  function newsBox(cls, lead, ...rest) {
    const box = el('div', 'news-box ' + cls), acts = el('div', 'acts');
    if (lead) box.append(el('p', 'lead', lead));
    for (const r of rest) if (typeof r === 'string') box.append(el('p', 'quiet', r)); else if (r?.tagName === 'BUTTON') acts.append(r); else if (r) box.append(r);
    if (acts.childElementCount) box.append(acts);
    return box;
  }
  function paintNews(held = news.contains(document.activeElement)) { // `held`: the button that had the focus is about to go
    const { job, saved } = data || {}, issues = saved?.issues || [], old = data?.state === 'old' && !!saved;
    const working = !trouble && job?.state === 'working', failed = !trouble && job?.state === 'failed', none = !!data && !saved;
    const { label, base_url, model } = state.settings, kind = helper() ? 'agent' : state.settings.kind;
    const key = JSON.stringify([at.part, nameOf(at.part), trouble?.text, working && job.message, failed && job.message, none, old, issues, kind, aiName(), label, base_url, model]);
    if (key === newsKey) return;
    newsKey = key; clearInterval(clock);
    const list = []; let ask = !working && !failed && !trouble;
    const askOnce = () => { const a = ask ? asking(true) : []; ask = false; return a; };
    if (trouble) list.push(newsBox('', trouble.text, button('plain-button', 'Try again', () => trouble.retry())));
    if (working) {
      const time = el('span', 'time quiet'); time.setAttribute('aria-live', 'off');
      const start = job.started_ms > Date.now() - 864e5 ? job.started_ms : began.get(at.part) || (began.set(at.part, Date.now()), Date.now());
      const tick = () => { const s = Math.max(0, Math.round((Date.now() - start) / 1000)); time.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
      tick(); clock = setInterval(tick, 1000);
      const box = newsBox('working', job.message, none ? 'This can take a few minutes. You can look at other parts meanwhile.' : 'This can take a few minutes. The earlier chart stays below.', button('plain-button', 'Stop', stop));
      box.querySelector('.lead').append(' ', time); list.push(box);
    }
    if (failed) list.push(newsBox('', job.message, none ? 'There is no chart for this part yet.' : 'The earlier chart is still below.', ...(kind && kind !== 'mcp' ? [button('plain-button', 'Try again', explain)] : []), button('link', kind ? 'Choose another AI' : 'Choose an AI', openAi)));
    if (old) list.push(newsBox('', 'The code changed after this chart was made', 'Some of it may no longer be true.', ...askOnce()));
    if (issues.length) {
      const gaps = issues.some(i => i.kind === 'uncovered' || i.kind === 'fact'), ul = el('ul'); ul.append(...issues.map(i => el('li', '', i.text)));
      list.push(newsBox('', gaps ? 'This explanation is incomplete' : 'This explanation has problems', ul, ...askOnce()));
    }
    if (none && ask) list.push(newsBox('invite', 'Not explained yet', `${kind ? aiName() : 'An AI'} reads the code of ${part()} and describes what it does, step by step, in plain words.`, ...asking(false)));
    news.replaceChildren(...list);
    if (held) (news.querySelector('button') || title).focus({ preventScroll: true });
  }
  function paintWords() {
    const held = news.contains(document.activeElement) || by.contains(document.activeElement), chart = data?.saved?.chart, name = chart?.title || (at.part === 'whole' && partOf('whole')?.title) || nameOf(at.part);
    title.textContent = name; document.title = `${name} - VeinBoard`;
    gist.textContent = chart?.gist || ''; gist.hidden = !gist.textContent;
    by.textContent = chart ? `Written by ${data.saved.by || 'an AI'}. An AI can be wrong, so check each step. ` : ''; by.hidden = !chart;
    note.textContent = chart && data.note || ''; note.hidden = !note.textContent;
    // Where nothing is wrong, asking again is still possible, and the button says who gets the code.
    if (chart && data.state === 'fresh' && !data.saved.issues?.length && !['working', 'failed'].includes(data.job?.state) && (helper() || !['', 'mcp'].includes(state.settings.kind))) by.append(button('link', `Explain again with ${aiName()}`, explain));
    root.classList.toggle('old', data?.state === 'old'); bar.hidden = !chart || !order.length;
    trail.replaceChildren(...at.trail.flatMap((id, i) => [...(i ? [el('span', 'sep', '›')] : []), button('link', (i ? '' : '← ') + nameOf(id), () => visit({ part: id, trail: at.trail.slice(0, i) }, { push: true, from: at.trail[i + 1] || at.part }))]));
    trail.hidden = !at.trail.length;
    partsButton.textContent = `All ${state.parts.length} parts`; partsButton.hidden = state.parts.length < 2;
    paintNews(held);
  }
  function paintState() {
    $('project').textContent = state.project.name;
    const chosen = !!state.settings.kind || !!helper(), ai = $('ai-button');
    ai.textContent = chosen ? helper() || state.settings.label || 'Your AI' : 'Choose your AI'; ai.title = chosen ? 'Your AI. Click to choose another.' : '';
    const list = [];
    if (state.warning) list.push(el('p', '', state.warning));
    if (state.problems?.length) {
      const more = el('details'), ul = el('ul'); ul.append(...state.problems.map(p => el('li', '', `${p.file}: ${p.message}`)));
      more.append(el('summary', '', `Some of the code could not be read, so the charts may leave things out (${plural(state.problems.length, 'problem')})`), ul); list.push(more);
    }
    notices.replaceChildren(...list);
  }

  // ---- All parts ----
  function paintParts() {
    const words = find.value.trim().toLowerCase(), hits = state.parts.filter(p => `${nameOf(p.id)} ${p.id}`.toLowerCase().includes(words)); // code names are found too, never shown
    const entry = p => {
      const li = el('li'), b = button('', null, () => { partsOpen(false); if (p.id !== at.part) visit({ part: p.id, trail: p.id === 'whole' ? [] : ['whole'] }, { push: true }); });
      b.append(el('span', '', nameOf(p.id)), el('small', 'quiet', p.state === 'none' ? 'not explained yet' : `${p.checked} of ${p.total} checked` + (p.state === 'old' ? ', code changed' : '')));
      if (p.id === at.part) b.setAttribute('aria-current', 'page');
      li.append(b); return li;
    };
    const list = parts => { const ul = el('ul'); ul.append(...parts.map(entry)); return ul; };
    const main = hits.filter(p => !p.is_test), tests = hits.filter(p => p.is_test);
    find.hidden = state.parts.length <= 12; found.replaceChildren(list(main));
    if (tests.length) { const more = el('details'); more.open = !!words || tests.some(p => p.id === at.part); more.append(el('summary', 'quiet', `Tests (${tests.length})`), list(tests)); found.append(more); }
    if (!hits.length) found.replaceChildren(el('p', 'quiet', `No part matches “${find.value.trim()}”.`));
  }
  function partsOpen(open) {
    const held = partsBox.contains(document.activeElement);
    partsBox.hidden = !open; partsButton.setAttribute('aria-expanded', open);
    if (open) { find.value = ''; paintParts(); (find.hidden ? found.querySelector('[aria-current]') || found.querySelector('button') : find)?.focus({ preventScroll: true }); }
    else if (held) partsButton.focus({ preventScroll: true });
  }
  document.addEventListener('pointerdown', e => { if (!partsBox.hidden && !partsBox.contains(e.target) && !partsButton.contains(e.target)) partsOpen(false); });

  // ---- Selecting ----
  function tell(name, what) { ours = true; try { bb.emit(name, what); } finally { ours = false; } }
  const tellPicked = () => tell('selection', { part: data?.part || at.part, steps: order.filter(id => picked.has(id)).map(id => steps.get(id)) });
  function pick(ids) {
    const next = new Set(ids), same = next.size === picked.size && [...next].every(id => picked.has(id));
    picked = next; paintPicked(); if (!same) tellPicked();
  }
  const between = (a, b) => { const i = Math.max(0, order.indexOf(a)), j = order.indexOf(b); return order.slice(Math.min(i, j), Math.max(i, j) + 1); };
  // Adds everything from the anchor to `id`. `adding` keeps what was selected before the anchor.
  function reach(id, adding) { cursor = id; pick([...(adding ? base : []), ...between(anchor, id)]); }
  function only(id) { cursor = anchor = id; base = new Set(); pick([id]); }
  function toggle(id) { const next = new Set(picked); if (!next.delete(id)) next.add(id); cursor = anchor = id; base = next; pick(next); }
  function clicked(e, id) {
    const adding = several || e.ctrlKey || e.metaKey;
    boxes.get(id).focus({ preventScroll: true });
    if (e.shiftKey) reach(id, adding); else if (adding) toggle(id); else only(id);
  }
  function setSeveral(on) { several = on; severalButton.setAttribute('aria-pressed', on); base = new Set(picked); paintPicked(); }

  document.addEventListener('keydown', e => {
    const t = e.target, box = t.closest?.('.box');
    if (e.defaultPrevented || e.altKey || !board.getClientRects().length) return;
    if (e.key === 'Escape' && !partsBox.hidden) { e.preventDefault(); return partsOpen(false); }
    if (partsBox.contains(t)) {
      const list = [...partsBox.querySelectorAll('input, button, summary')].filter(b => b.getClientRects().length), to = list[list.indexOf(t) + ({ ArrowDown: 1, ArrowUp: -1 }[e.key] || NaN)];
      if (to) { e.preventDefault(); to.focus(); }
      return;
    }
    if (!order.length || t.closest?.('input, textarea, select, [contenteditable]')) return;
    if (e.key === 'Escape') return picked.size ? pick([]) : undefined;
    // Arrows belong to the chart when it has the focus, or when nothing has and a step is selected.
    if (!box && !((t === document.body || t === title) && picked.size)) return;
    if (e.key === 'Enter') { if (box && !e.repeat && canOpen(steps.get(box.dataset.step))) { e.preventDefault(); lookInside(box.dataset.step); } return; }
    const here = order.indexOf(box ? box.dataset.step : cursor), to = { ArrowDown: here + 1, ArrowRight: here + 1, ArrowUp: here - 1, ArrowLeft: here - 1, Home: 0, End: order.length - 1 }[e.key];
    if (to === undefined || (e.metaKey && !e.shiftKey) || !order[to]) return;
    e.preventDefault();
    const id = order[to], keep = several || e.ctrlKey || e.metaKey;
    if (e.shiftKey) { if (!picked.size) { anchor = order[here] || id; base = new Set(); } reach(id, keep); } else if (keep) { cursor = id; paintPicked(); } else only(id);
    boxes.get(id).focus({ preventScroll: true }); boxes.get(id).scrollIntoView({ block: 'nearest' });
  });

  // ---- Loading ----
  // Takes a chart reply for the part on screen. Marks change in place; only a different chart is drawn again.
  function take(reply, { mine, step } = {}) {
    // While an AI works, the server doesn't look whether the code changed and calls every chart fresh. The list of parts knows.
    if (reply.saved && reply.job?.state === 'working' && partOf(at.part)?.state === 'old') reply = { ...reply, state: 'old' };
    if (reply.saved && reply.job?.state === 'working' && !reply.note && data?.part === reply.part && data.note) reply = { ...reply, note: data.note };
    const text = JSON.stringify(reply), was = data?.part === reply.part ? data.job?.state : '', had = !!data?.saved, isNew = data?.part !== reply.part;
    root.removeAttribute('aria-busy');
    if (text === seen && !trouble && !isNew) return schedule();
    seen = text; data = reply; trouble = null;
    const chart = reply.saved?.chart, stepsKey = JSON.stringify(chart?.steps || null), look = at.part + stepsKey + (chart?.steps || []).map(s => +canOpen(s)).join('');
    const changed = isNew || !drawn.startsWith(at.part + stepsKey), focused = root.contains(document.activeElement) && document.activeElement.dataset.step;
    if (look !== drawn) { draw(); drawn = look; if (!changed && focused) boxes.get(focused)?.focus({ preventScroll: true }); }
    if (changed) { // start at the step asked for, or the first one nobody checked
      const marks = verdicts(), first = boxes.has(step) ? step : order.find(id => !['right', 'wrong'].includes(marks.get(id))) || order[0];
      picked = new Set(first ? [first] : []); anchor = cursor = first || ''; base = new Set();
    }
    if (reply.job?.state !== 'working') began.delete(at.part);
    paintWords(); paintMarks(); paintPicked();
    const mine_ = partOf(at.part);
    if (mine_) { mine_.state = reply.state; mine_.total = order.length; mine_.checked = checkedIn(verdicts()); if (chart?.title) mine_.title = chart.title; if (!partsBox.hidden && !partsBox.contains(document.activeElement)) paintParts(); }
    if (mine) tell('chart', reply);
    if (changed) tellPicked();
    if (was === 'working' && reply.job?.state !== 'working') { if (chart && reply.job?.state !== 'failed') said.textContent = `The chart is ready: ${chart.title}, ${plural(order.length, 'step')}.`; loadState(); }
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    if (document.hidden || trouble) return;
    if (data?.job?.state === 'working') timer = setTimeout(load, 1000);
    else if (data && !data.saved && state.settings.kind === 'mcp') timer = setTimeout(load, 5000); // the AI app hands it in by itself
  }
  // The newest question wins: an answer that was overtaken by a later one is dropped.
  async function load(opts = {}) {
    clearTimeout(timer);
    const mine = ++loads, part = at.part;
    try {
      const reply = await bb.get('/api/chart?part=' + encodeURIComponent(part));
      if (mine === loads) take(reply, { mine: true, ...opts });
    } catch (e) { if (mine === loads) fail(e.message, refresh); }
    return mine === loads;
  }
  function fail(text, retry) {
    clearTimeout(timer); trouble = { text, retry }; newsKey = ''; root.removeAttribute('aria-busy');
    if (data && data.part !== at.part) { data = null; seen = drawn = ''; draw(); picked = new Set(); tellPicked(); }
    paintWords();
  }
  async function loadState() {
    try { state = await bb.get('/api/state'); } catch (e) { return fail(e.message, refresh); }
    paintState(); if (data) paintWords(); if (!partsBox.hidden && !partsBox.contains(document.activeElement)) paintParts();
  }
  async function refresh() { checkedAt = Date.now(); await loadState(); await load(); }
  async function send(path, retry) {
    const part = at.part; if (sending === path + part) return; // a second click while the first is on its way
    sending = path + part; ++loads; clearTimeout(timer);
    try {
      const job = await bb.post(path, { part });
      if (part !== at.part) return;
      take({ ...data, job }, { mine: true }); if (job.state === 'done') load();
    } catch (e) { if (part === at.part) fail(e.message, retry); } finally { sending = ''; }
  }
  function explain() { if (!state.settings.kind && !helper()) return openAi(); began.set(at.part, Date.now()); return send('/api/explain', refresh); }
  function stop() { return send('/api/stop', refresh); }

  // ---- Moving around ----
  // Each place is one entry in the browser's history. The address, with its token, never changes.
  async function visit(to, { push, y, step, from } = {}) {
    if (push) { history.replaceState({ ...history.state, ...at, y: scrollY, step: cursor }, ''); history.pushState({ part: to.part, trail: to.trail }, ''); }
    at = { part: to.part, trail: to.trail || [] }; partsOpen(false); setSeveral(false); said.textContent = '';
    root.setAttribute('aria-busy', 'true');
    if (!await load({ step })) return;
    const back = step || (from && order.find(id => steps.get(id).opens === from)); // coming back out lands on the step that was looked into
    if (back && boxes.has(back)) only(back);
    if (!board.hidden) {
      if (back && boxes.has(back)) { boxes.get(back).focus({ preventScroll: true }); if (y === undefined) boxes.get(back).scrollIntoView({ block: 'center' }); } else title.focus({ preventScroll: true });
      if (y !== undefined || !back) scrollTo(0, y || 0);
    }
  }
  const lookInside = id => { if (data?.part !== at.part) return; cursor = id; visit({ part: steps.get(id).opens, trail: [...at.trail, at.part] }, { push: true }); };
  addEventListener('popstate', e => { if (e.state?.part && e.state.part !== at.part) visit(e.state, { y: e.state.y || 0, step: e.state.step }); });

  // ---- Listening ----
  bb.on('chart', reply => { if (ours || reply?.part !== at.part) return; ++loads; take(reply); });
  bb.on('selection', now => { if (ours || now?.part !== at.part) return; picked = new Set(now.steps.map(s => s.id).filter(id => boxes.has(id))); base = new Set(picked); paintPicked(); });
  bb.on('agent', () => { paintState(); if (data) paintWords(); });
  bb.on('refresh', () => refresh());
  $('ai-button').onclick = openAi;
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else refresh(); });
  addEventListener('focus', () => { if (Date.now() - checkedAt > 3000) refresh(); });
  new MutationObserver(() => { if (!board.hidden) refresh(); }).observe(board, { attributes: true, attributeFilter: ['hidden'] }); // back from the AI screen

  function drips() {
    const w = innerWidth, g = $('drips'); g.setAttribute('viewBox', `0 0 ${w} 30`); let d = `M0 0H${w}V3`, x = w, k = 7; const rnd = () => (k = k * 16807 % 2147483647) / 2147483647;
    while (x > 0) { const gap = 60 + rnd() * 170, r = 2.5 + rnd() * 2, len = 6 + rnd() ** 2 * 18; d += `H${x - gap}q-2 0 -2 3V${len}a${r} ${r} 0 0 1 -${2 * r} 0V6q0 -3 -2 -3`; x -= gap + 2 * r + 4; }
    g.firstElementChild.setAttribute('d', d + 'H0Z');
  }
  drips(); addEventListener('resize', drips);

  (async () => {
    history.scrollRestoration = 'manual'; checkedAt = Date.now();
    await loadState();
    const kept = history.state; // a reload stays where it was
    if (kept?.part && (kept.part === 'whole' || partOf(kept.part))) at = { part: kept.part, trail: kept.trail || [] };
    history.replaceState({ ...kept, ...at }, '');
    await load({ step: kept?.step });
  })();
})();

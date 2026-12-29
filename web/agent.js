// The coding agent the program is written with: whether it's there, sending it the review, and
// connecting it. Also notices when it has changed a chart. See "Working with a coding agent" in the design.
(() => {
  const el = bb.el, box = el('section', 'agent'), lead = el('p', 'lead'), more = el('p', 'quiet small'), acts = el('div', 'acts'), told = el('p', 'told');
  const make = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
  box.setAttribute('aria-label', 'Your coding agent'); lead.tabIndex = -1; lead.setAttribute('role', 'status'); told.setAttribute('role', 'status');
  box.append(lead, more, acts, told); box.hidden = true;
  document.querySelector('#panel').append(box);
  let now = null, drawn = '', timer = 0, missed = 0, busy = false, poll = 0;

  const WORDS = { 'Claude Code': '/veinboard', Codex: '$veinboard' };
  const call = name => WORDS[name] ? `type ${WORDS[name]} there` : 'ask it there to get your VeinBoard feedback';
  const changes = n => n === 1 ? '1 change' : `${n} changes`;

  function paint() {
    if (!now) return;
    const typed = bb.unsaved?.() || 0, ready = now.tools.filter(t => t.connected), name = now.name || ready[0]?.label || '';
    const key = JSON.stringify([now, typed, busy]);
    if (key === drawn) return;
    const held = acts.contains(document.activeElement);
    drawn = key; box.hidden = false;
    const say = (a, b = '', ...buttons) => { if (lead.textContent !== a) lead.textContent = a; more.textContent = b; acts.replaceChildren(...buttons); if (held) (buttons[0] || lead).focus?.({ preventScroll: true }); };
    if (!name) return say('Do you change the code with an AI?', 'Connect it, and your feedback goes straight to it. Its answers appear here.', ...bb.connectors());

    const { state, sent, what, open } = now, fresh = now.fresh + typed, waits = state === 'waiting', gone = state === 'gone' || state === 'none';
    const button = busy ? null
      : fresh ? make('main-button', open > now.fresh ? `Send ${fresh} more to ${name}` : `Send ${changes(fresh)} to ${name}`, send)
      : open && waits ? make('plain-button', `Send ${changes(open)} again`, send)
      : !open && waits ? make('plain-button', 'It looks right, nothing to change', send) : null;
    const buttons = button ? [button] : [];
    if (sent === 'sent') return say(`Sent to ${name}`, waits ? 'It’s picking it up now.' : gone ? `It isn’t listening right now. Open ${name} in this program’s folder and ${call(name)}, and it gets this.` : `It gets this when it’s done with what it’s doing. If nothing happens, ${call(name)}.`, ...(typed || now.fresh ? buttons : []));
    if (waits) return say(`${name} is waiting for you`, open || typed ? 'It changes the code when you press Send, and answers here.' : 'Check the steps and say what should change. When it all looks right, tell it so.', ...buttons);
    if (sent === 'taken' && what === 'feedback' && !gone) return say(`${name} has your feedback`, 'It’s working on it. New charts and answers appear here by themselves.', ...buttons);
    if (sent === 'taken' && what === 'right' && !open) return say(`${name} knows that it looks right`, `To check again after more changes, ${call(name)}.`, ...buttons);
    if (state === 'none') return say(`${name} is set up for this program`, `Open it in this program’s folder and ${call(name)}. Then you can send it your feedback from here.`, ...buttons);
    say(gone ? `${name} isn’t connected right now` : `${name} is connected`, gone ? `Open it in this program’s folder and ${call(name)}.` : `When you’re ready, send it what should change.`, ...buttons);
  }

  async function send() {
    if (busy) return;
    busy = true; told.textContent = ''; paint();
    try {
      // Words still in the box count too: whoever presses Send means those as well.
      if (bb.unsaved?.() && !await bb.saveNow()) { busy = false; paint(); return; }
      const reply = await bb.post('/api/send');
      ++poll; now = reply; bb.agent = now;
    } catch (e) { told.textContent = `Not sent. ${e.message}`; }
    busy = false; paint(); clearTimeout(timer); timer = setTimeout(look, 500); // an agent that waits has it by then
  }

  // Buttons that set the project up for a coding agent, for this box and the "Choose your AI" screen.
  bb.connectors = () => {
    const tools = now?.tools || [], here = tools.filter(t => t.found);
    return (here.length ? here : tools).map(t => {
      const b = make('plain-button', t.connected ? `Connect ${t.label} again` : `Connect ${t.label}`, async () => {
        if (b.getAttribute('aria-disabled')) return;
        b.setAttribute('aria-disabled', 'true');
        const out = b.closest('.agent') ? told : b.parentElement.nextElementSibling;
        try { out.textContent = (await bb.post('/api/connect', { tool: t.id })).text; } catch (e) { out.textContent = e.message; }
        b.removeAttribute('aria-disabled'); look();
      });
      return b;
    });
  };

  async function look() {
    clearTimeout(timer);
    const mine = ++poll;
    try {
      const reply = await bb.get('/api/agent');
      if (mine !== poll) return;
      const was = now; now = reply; missed = 0; bb.agent = now;
      if (was && was.stamp !== now.stamp && !document.hidden) bb.emit('refresh');
      if (was && (was.state !== now.state || was.name !== now.name)) bb.emit('agent');
      // Someone who went to do something else sees in the tab that it's their turn.
      if (document.hidden && was && was.state !== 'waiting' && now.state === 'waiting' && !document.title.startsWith('● ')) document.title = '● ' + document.title;
      paint(); if (!was) bb.emit('agent');
    } catch (e) {
      if (mine !== poll) return;
      if (++missed === 2) { box.hidden = false; drawn = ''; lead.textContent = 'VeinBoard has stopped'; more.textContent = 'Start it again and use the new page. Everything you saved is kept.'; acts.replaceChildren(); }
    }
    timer = setTimeout(look, missed > 1 ? 10000 : 2000);
  }
  bb.on('typed', paint); bb.on('selection', () => setTimeout(paint));
  bb.on('chart', () => { if (now) look(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { document.title = document.title.replace(/^● /, ''); look(); } });
  addEventListener('pagehide', () => bb.leave());
  addEventListener('pageshow', e => { if (e.persisted) look(); });
  look();
})();

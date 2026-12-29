// The "Choose your AI" screen, opened by the `open-ai` event. See "The page" in the design document.
(() => {
  const screen = document.querySelector('#screen'), board = document.querySelector('#board-screen');
  const el = bb.el, KEY_NAME = 'VEINBOARD_KEY';
  const make = (cls, text, act) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = act; return b; };
  // Text in which `commands` look like something to type and web addresses can be opened.
  const rich = text => text.split(/(`[^`]+`|https:\/\/[^\s,;)]*[^\s,;).])/).map((bit, i) => {
    if (i % 2 === 0) return bit;
    if (bit[0] === '`') return el('code', '', bit.slice(1, -1));
    const a = el('a', '', bit); a.href = bit; a.target = '_blank'; a.rel = 'noreferrer'; return a;
  });
  const para = (cls, text) => { const e = el('p', cls); e.append(...rich(text)); return e; };
  let ai = null, rows = [], current = null, running = null, opener = null, scrolled = 0, visit = 0, testRun = 0;

  // ---- opening and closing ----
  // The screen is an entry in the browser's history, so the Back button closes it.
  if (history.state?.ai) { const { ai: _, ...rest } = history.state; history.replaceState(rest, ''); }
  bb.on('open-ai', () => {
    if (!screen.hidden) return;
    history.pushState({ ...history.state, ai: true }, '');
    open();
  });
  addEventListener('popstate', e => { if (e.state?.ai && screen.hidden) open(); else if (!e.state?.ai && !screen.hidden) shut(); });
  const close = () => history.back();
  function open() {
    opener = document.activeElement; scrolled = scrollY;
    board.hidden = true; screen.hidden = false; scrollTo(0, 0);
    load();
  }
  function shut() {
    visit++; testRun++; running?.(); running = null; screen.hidden = true; screen.replaceChildren(); board.hidden = false; scrollTo(0, scrolled);
    (opener?.isConnected && opener !== document.body ? opener : document.querySelector('#ai-button'))?.focus({ preventScroll: true });
  }
  async function load() {
    const mine = ++visit, title = el('h2', 'poster', 'Choose your AI'), say = el('p', 'intro', 'Getting your choices…'), body = el('div');
    title.tabIndex = -1; say.setAttribute('role', 'status');
    screen.setAttribute('aria-label', 'Choose your AI');
    screen.replaceChildren(make('link', '← Back to the board', close), title, say, body);
    title.focus({ preventScroll: true });
    try { ai = await bb.get('/api/ai'); }
    catch (e) { if (mine === visit) { say.textContent = e.message; body.append(make('plain-button', 'Try again', load)); } return; }
    if (mine !== visit) return;
    say.removeAttribute('role'); current = say;
    draw(body);
  }

  // ---- the list ----
  const isLocalHost = host => /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(host);
  const hostOf = address => { try { return new URL(address).hostname; } catch { return ''; } };
  const same = p => ai.settings.preset === p.settings.preset && (ai.settings.kind === p.settings.kind || (p.settings.preset === 'custom' && ai.presets.filter(x => x.settings.preset === 'custom').length === 1));
  const GROUPS = [
    ['Ready on this computer', '', p => p.found],
    ['Free and open-source, on this computer', 'No account and no cost. The AI runs on this computer.', p => p.local],
    ['A subscription you already have', 'Used through the AI’s own command-line tool.', p => p.settings.kind === 'cli'],
    ['An API key', 'The provider charges you for what you use.', p => p.settings.kind === 'api'],
    ['Through MCP', 'Your AI app does the work and sends the charts here.', p => p.settings.kind === 'mcp'],
    ['Not listed here', '', () => true]];
  function groupOf(p) {
    if (p.settings.preset === 'custom') return 5;
    if (p.settings.kind === 'mcp') return 4;
    return GROUPS.findIndex(g => g[2](p));
  }
  // Where the code goes, for the address and model as they are now.
  function where(p, address = p.settings.base_url, model = p.settings.model) {
    if (p.settings.kind === 'mcp') return 'Your code goes wherever your AI app sends it.';
    if (p.settings.preset === 'custom') return 'Where your code goes depends on what you connect.';
    if (!p.local) return 'Your code is sent to this AI’s online service.';
    if (address && !isLocalHost(hostOf(address))) return `Your code is sent to ${hostOf(address) || 'that address'}.`;
    if (/[-:]cloud$/i.test(model)) return 'This model runs online, so your code leaves this computer.';
    return 'Your code never leaves this computer.';
  }
  function draw(body) {
    rows = []; const groups = GROUPS.map(() => []);
    for (const p of ai.presets) { const row = option(p); rows.push(row); groups[groupOf(p)].push(row.li); }
    body.replaceChildren(...groups.flatMap((items, i) => {
      if (!items.length) return [];
      const list = el('ul'), head = el('h3', 'poster', GROUPS[i][0]); head.id = 'ai-group-' + i; list.setAttribute('aria-labelledby', head.id);
      list.append(...items); return [head, ...(GROUPS[i][1] ? [el('p', 'quiet small', GROUPS[i][1])] : []), list];
    }));
    tags();
  }
  function option(p) {
    const li = el('li'), button = make('choice', '', () => toggle(row)), tag = el('span', 'tag'), setup = el('div', 'setup'), blurb = el('small');
    blurb.append(...p.blurb.split('`').map((bit, i) => i % 2 ? el('code', '', bit) : bit));
    const place = el('small', '', /your code/i.test(p.blurb) ? '' : where(p)), row = { p, li, button, tag, setup, place, name: p.settings.preset + ' ' + p.settings.kind };
    button.setAttribute('aria-expanded', 'false'); setup.hidden = true;
    button.append(el('b', '', p.settings.label), tag, blurb, place); li.append(button, setup);
    return row;
  }
  function tags() {
    current.textContent = `It reads your program and explains it in plain words. ${ai.settings.kind ? `You’re using ${ai.settings.label} now.` : 'Nothing is chosen yet.'}`;
    for (const { p, tag } of rows) {
      const now = !!ai.settings.kind && same(p), open = p.settings.kind === 'mcp' || p.settings.preset === 'custom';
      tag.textContent = now ? 'In use' : open ? '' : p.found ? 'Ready' : p.settings.key_env ? 'Needs a key' : 'Not set up yet';
      tag.classList.toggle('now', now);
    }
  }
  function toggle(row) {
    testRun++;
    if (running) { running(); running = null; }
    const opening = row.setup.hidden;
    for (const r of rows) {
      const on = r === row && opening;
      r.setup.hidden = !on; r.li.classList.toggle('open', on); r.button.setAttribute('aria-expanded', String(on));
      if (!on && r.key) r.key.value = '';
    }
    if (opening && !row.setup.firstChild) (row.p.settings.kind === 'mcp' ? mcp : form)(row);
    if (opening) row.li.scrollIntoView({ block: 'nearest' });
  }

  // ---- setting one up ----
  let ids = 0;
  function field(into, text, value, help, type = 'text') {
    const label = el('label', '', text), input = el('input', 'field'), note = el('p', 'quiet small', help); input.id = 'ai-field-' + ++ids; note.id = input.id + '-help';
    input.type = type; input.value = value; input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('autocapitalize', 'off');
    label.htmlFor = input.id; input.setAttribute('aria-describedby', note.id); into.append(label, input, note);
    return Object.assign(input, { note });
  }
  // What to do first, or how things stand, in the preset's own words.
  function nextStep(row) {
    const box = el('div'), { kind, preset, key_env } = row.p.settings;
    const paint = () => {
      const help = row.p.help, missing = !row.p.found && kind !== 'mcp' && preset !== 'custom' && !key_env;
      box.replaceChildren(...(!help ? [] : missing ? [para('next', `Do this first: ${help}`), make('link', 'I’ve done it, check again', again)] : [para('quiet small', help)]));
    };
    async function again(e) {
      const b = e.currentTarget; b.textContent = 'Checking…';
      try {
        const now = await bb.get('/api/ai'); if (!row.setup.isConnected) return;
        ai = now; for (const r of rows) r.p = ai.presets.find(p => p.settings.preset + ' ' + p.settings.kind === r.name) || r.p;
        tags();
        if (row.p.found) { paint(); box.prepend(el('p', 'next', `${row.p.settings.label} is ready.`)); box.tabIndex = -1; box.focus(); }
        else b.textContent = 'Not found yet. Check again';
      } catch (x) { b.textContent = `${x.message} Check again`; }
    }
    paint(); return box;
  }

  function form(row) {
    const p = row.p, custom = p.settings.preset === 'custom', now = same(p) && !!ai.settings.kind, start = now ? { ...p.settings, ...ai.settings } : p.settings;
    const f = el('form'), api = el('div'), cli = el('div'), warn = el('p', 'quiet small'); f.noValidate = true; warn.setAttribute('role', 'status');
    let kind = start.kind === 'api' ? 'api' : 'cli', model, address, command, needsKey;
    const cleanUrl = () => address ? address.value.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '') : start.base_url;
    const keyForPreset = () => ai.key_set && same(p) && ai.settings.key_env === (start.key_env || KEY_NAME);
    f.append(nextStep(row));

    if (custom) {
      const set = el('fieldset'); set.append(el('legend', '', 'How should VeinBoard reach it?'));
      for (const [value, text] of [['cli', 'By running a command'], ['api', 'At a web address that works like OpenAI’s']]) {
        const label = el('label', 'pick'), radio = el('input'); radio.type = 'radio'; radio.name = 'ai-kind'; radio.checked = kind === value;
        radio.onchange = () => { kind = value; paint(); }; label.append(radio, text); set.append(label);
      }
      f.append(set);
    }
    f.append(cli, api);
    if (custom || p.settings.kind === 'cli') {
      let into = cli;
      if (!custom) {
        into = el('details'); into.append(el('summary', '', 'More options')); cli.append(into);
        model = field(into, 'Model', start.model, 'Leave this empty to use the tool’s usual one.');
      }
      command = field(into, 'Command', join(start.kind === 'cli' ? start.command : []), 'It gets the question as its input and prints the answer. It is saved on this computer, so don’t put a key in it.');
      const args = el('div', 'args'); if (custom) cli.append(args);
      command.preview = () => { const got = split(command.value); args.replaceChildren(...(got?.length ? [el('span', '', 'Runs'), ...got.map(a => el('code', '', a))] : [])); };
    }
    if (custom || p.settings.kind === 'api') {
      if (custom || p.local || !p.settings.base_url) address = field(api, 'Address', start.kind === 'api' ? start.base_url : '', p.settings.base_url ? `Usually ${p.settings.base_url}` : 'The part before “/chat/completions”, such as http://127.0.0.1:8080/v1');
      model = field(api, 'Model', start.kind === 'api' ? start.model : '', p.local ? 'The name of a model you have downloaded.' : 'The model’s name, as your provider writes it.');
      if (custom) {
        const label = el('label', 'pick'); needsKey = el('input'); needsKey.type = 'checkbox'; needsKey.checked = !!start.key_env; needsKey.onchange = paint;
        label.append(needsKey, 'It needs a key'); api.append(label);
      }
      if (custom || p.settings.key_env) {
        const name = start.key_env || KEY_NAME, holder = el('div'); api.append(holder);
        row.key = field(holder, 'API key', '', '', 'password'); row.key.holder = holder;
        row.key.note.append('Kept only until VeinBoard closes. To keep it for good, store it in an environment variable named ', el('code', '', name), ' and start VeinBoard again.');
        row.key.known = () => keyForPreset() && sameHome({ ...start, kind, style: custom ? start.style || 'openai' : start.style, base_url: cleanUrl() });
        row.key.onDisk = !custom && p.found;
        row.key.name = 'ai-key';
      }
    }
    f.append(warn);

    const go = el('button', 'main-button', 'Save and test'), stop = make('plain-button', 'Stop', () => run.stop?.()), buttons = el('div', 'row'), result = el('div', 'result');
    go.type = 'submit'; stop.hidden = true; result.setAttribute('role', 'status'); buttons.append(go, stop); f.append(buttons, result);
    const run = { go, stopButton: stop, result, row, paint };
    f.oninput = e => { e.target.removeAttribute('aria-invalid'); paint(); };
    f.onsubmit = e => { e.preventDefault(); if (!run.busy) check(); };
    row.setup.append(f); paint();

    function paint() {
      cli.hidden = kind !== 'cli'; api.hidden = kind !== 'api'; command?.preview();
      if (row.key) { row.key.holder.hidden = !!needsKey && !needsKey.checked; row.key.placeholder = row.key.known() ? 'Set. Leave empty to keep using it' : row.key.onDisk ? 'Leave empty to use the one already set' : ''; }
      if (p.local) { const now = where(p, address?.value.trim(), model?.value.trim()); row.place.textContent = now === where(p) && /your code/i.test(p.blurb) ? '' : now; }
      const url = kind === 'api' && address?.value.trim(), host = url && hostOf(url);
      warn.textContent = !host ? '' : isLocalHost(host) ? (custom ? 'That address is on this computer. Your code stays here unless the program there passes it on.' : '')
        : (custom ? `Your code will be sent to ${host}.` : '') + (/^http:/i.test(url) ? ' This address isn’t encrypted, so others on the network could read your code and key.' : '');
    }
    function wrong(input, text) {
      const more = input.closest('details'); if (more) more.open = true;
      input.setAttribute('aria-invalid', 'true'); result.replaceChildren(el('p', 'bad', text)); result.said = ''; input.focus();
    }
    function check() {
      const settings = { ...start, kind };
      if (kind === 'cli') {
        const args = split(command.value);
        if (!args) return wrong(command, 'A quotation mark in the command has no partner.');
        if (!args.length) return wrong(command, 'Type the command to run.');
        if (holdsKey(command.value) || /--?(api[-_]?key|secret|auth[-_]?token)[=\s]+\S/i.test(command.value)) return wrong(command, `This command seems to hold a key, and it would be saved on this computer. Store the key in an environment variable instead.`);
        if (!custom && model && holdsKey(model.value)) return wrong(model, 'That looks like a key, and it would be saved on this computer. Put the model’s name here instead.');
        Object.assign(settings, { command: args, style: '', base_url: '', key_env: custom ? '' : start.key_env, model: custom ? '' : model ? model.value.trim() : start.model });
        if (custom) settings.label = args[0].split(/[\\/]/).pop().replace(/\.(exe|cmd|bat|ps1)$/i, '') || p.settings.label;
      } else {
        const url = cleanUrl();
        let parsed;
        try { parsed = new URL(url); } catch { /* checked next */ }
        if (!parsed || !/^https?:$/.test(parsed.protocol)) return wrong(address || model, 'Type the whole address, starting with http:// or https://');
        if (parsed.username || parsed.password || /key|token|secret/i.test(parsed.search) || holdsKey(url)) return wrong(address, 'Put the key in the key box below, not in the address.');
        if (!model.value.trim()) return wrong(model, 'Type the name of the model to use.');
        if (holdsKey(model.value)) return wrong(model, 'That looks like a key. Put it in the key box, and the model’s name here.');
        const keyed = needsKey ? needsKey.checked : !!p.settings.key_env;
        Object.assign(settings, { base_url: url, model: model.value.trim(), command: [], key_env: keyed ? start.key_env || KEY_NAME : '' });
        if (custom) Object.assign(settings, { style: start.style || 'openai', label: `${settings.model} ${isLocalHost(parsed.hostname) ? 'on this computer' : `at ${parsed.host}`}` });
      }
      const key = row.key && kind === 'api' && settings.key_env ? row.key.value.trim() : '';
      if (settings.key_env && !key && !custom && !row.key.onDisk && !row.key.known()) {
        return wrong(row.key, keyForPreset() ? 'Type the key for this address. The one you typed before was for another.' : `Type your key, or store it in ${settings.key_env} and start VeinBoard again.`);
      }
      saveAndTest(run, settings, key);
    }
  }

  // Mirrors what VeinBoard refuses to write to disk, so the reason can be given next to the right box.
  const holdsKey = text => /(^|[^\w-])(sk-|sk_|AIza|gh[pou]_|github_pat_|xai-|gsk_|hf_|AKIA|pk-|rk_)[\w-]{12,}/.test(text) || (text.match(/[a-z0-9]{30,}/gi) || []).some(run => /(\d.*){3}/.test(run));
  // VeinBoard keeps a typed key only for the AI and address it was typed for.
  const sameHome = s => ['kind', 'preset', 'style', 'base_url'].every(k => s[k] === ai.settings[k]);
  const unchanged = s => ['kind', 'preset', 'command', 'style', 'base_url', 'model', 'key_env'].every(k => JSON.stringify(s[k]) === JSON.stringify(ai.settings[k]));
  const post = async (settings, key) => { ai = await bb.post('/api/ai', { settings, key }); tags(); bb.emit('ai', ai); };
  async function saveAndTest(run, settings, key) {
    const { go, stopButton, result, row } = run, mine = visit, myRun = ++testRun, gone = () => mine !== visit || myRun !== testRun;
    const say = (text, cls, ...more) => { if (result.said !== text) result.replaceChildren(el('p', cls, text), ...more); result.said = text; };
    const free = () => { if (stopButton.contains(document.activeElement)) go.focus(); run.busy = false; run.stop = null; stopButton.hidden = true; go.removeAttribute('aria-disabled'); };
    const keep = !key && ai.key_set && unchanged(settings);
    run.busy = true; go.setAttribute('aria-disabled', 'true'); say(keep ? 'Testing…' : 'Saving…');
    running = () => { free(); result.replaceChildren(); result.said = ''; };
    try { if (!keep) await post(settings, key); }
    catch (e) { if (gone()) return; running = null; free(); return say(`Not saved. ${e.message}`, 'bad'); }
    if (gone()) return;
    if (row.key) { row.key.value = ''; run.paint(); }

    let job, stopped = false, misses = 0;
    try {
      say(`${keep ? '' : 'Saved. '}Testing it now, which can take a minute.`);
      job = await bb.post('/api/ai/test', {});
      if (gone()) { bb.post('/api/stop', { part: 'ai-test' }).catch(() => {}); return; }
      run.stop = async () => {
        if (stopped) return; stopped = true; say('Stopping…');
        try { await bb.post('/api/stop', { part: 'ai-test' }); } catch (e) { stopped = false; say(`Couldn’t stop it. ${e.message}`, 'bad'); }
      };
      running = () => { free(); result.replaceChildren(); result.said = ''; bb.post('/api/stop', { part: 'ai-test' }).catch(() => {}); };
      stopButton.hidden = false;
      while (job?.state === 'working' && !stopped) {
        if (gone()) return;
        say(`${job.message.replace(/[.…]+$/, '')}… This can take a minute.`);
        await new Promise(done => setTimeout(done, 1000));
        if (gone()) return;
        try { const began = job.started_ms, next = (await bb.get('/api/chart?part=ai-test')).job; misses = 0; if (!next || next.started_ms >= began) job = next; }
        catch (e) { if (++misses === 3) throw e; }
      }
    } catch (e) { job = { state: 'failed', message: e.message }; }
    if (gone()) return;
    running = null; free();
    const name = ai.settings.label;
    if (stopped) say(`Stopped. ${name} is saved as your choice, but hasn’t been tested.`);
    else if (job?.state === 'done') {
      const back = el('div', 'row'); back.append(make('plain-button', 'Go to the board', close));
      say(`It works. ${job.message}`, '', back);
    } else say(`That didn’t work. ${job?.message || 'The test ended without an answer.'}`, 'bad', el('p', 'quiet', `Once that’s fixed, press “Save and test” again. ${name} stays saved as your choice.`));
  }

  // ---- MCP ----
  function mcp(row) {
    const known = row.p.settings.command.length > 1, folder = 'path/to/your/project';
    const [program, ...args] = known ? row.p.settings.command : ['veinboard', 'mcp', folder], line = join([program, ...args]);
    const snippet = JSON.stringify({ mcpServers: { veinboard: { command: program, args } } }, null, 2);
    const use = make('main-button', 'Use this', async () => {
      if (use.getAttribute('aria-disabled')) return;
      use.setAttribute('aria-disabled', 'true'); said.textContent = 'Saving…';
      try { await post(row.p.settings, ''); said.textContent = 'Saved. Now ask your AI app to “review this program with VeinBoard”. The charts appear on the board.'; }
      catch (e) { said.textContent = `Not saved. ${e.message}`; }
      use.removeAttribute('aria-disabled');
    }), said = el('p'), buttons = el('div', 'row');
    said.setAttribute('role', 'status'); buttons.append(use);
    const quick = el('div', 'row'), out = el('p', 'told'), tools = bb.connectors(); out.setAttribute('role', 'status'); quick.append(...tools);
    if (tools.length) row.setup.append(para('', 'Claude Code and Codex can be connected with one press. This adds VeinBoard to this program’s folder and changes nothing else.'), quick, out);
    row.setup.append(copyable('For any other app, add this to its MCP settings, then start the app again:', snippet, 'settings'), ...(known ? [] : [para('quiet small', `Put your project’s own folder in place of \`${folder}\`.`)]), copyable('If the app asks for a command instead:', line, 'command'), buttons, said);
  }
  function copyable(text, code, what) {
    const box = el('div'), pre = el('pre', '', code), told = el('span', 'quiet small'), byHand = el('div'), bar = el('div', 'row'); told.setAttribute('role', 'status');
    bar.append(make('plain-button', `Copy the ${what}`, async () => { told.textContent = await bb.copy(code, byHand) ? 'Copied.' : ''; }), told);
    box.append(el('p', '', text), pre, bar, byHand); return box;
  }

  // ---- commands ----
  // Splits a typed command into its parts, or gives null when a quotation mark has no partner. A backslash
  // is an ordinary character, because Windows paths are full of them, except in \" inside double quotes.
  function split(text) {
    const parts = []; let now = null, quote = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) {
        if (c === '\\' && quote === '"' && text[i + 1] === '"' && text.indexOf('"', i + 2) > 0) { now += '"'; i++; }
        else if (c === quote) quote = '';
        else now += c;
      } else if (c === '"' || (c === "'" && (now === null || now.endsWith('=')))) { quote = c; now ??= ''; }
      else if (/\s/.test(c)) { if (now !== null) parts.push(now); now = null; }
      else now = (now ?? '') + c;
    }
    if (quote) return null;
    if (now !== null) parts.push(now);
    return parts;
  }
  const join = parts => parts.map(p => p && !/[\s"']/.test(p) ? p : p.endsWith('\\') && !p.includes("'") ? `'${p}'` : `"${p.replaceAll('"', '\\"')}"`).join(' ');
})();

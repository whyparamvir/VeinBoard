// Shared by every script on the page. See "The page" in the design document.
const bb = (() => {
  const token = location.hash.slice(1), mock = new URLSearchParams(location.search).has('mock'), heard = {};
  async function call(method, path, body) {
    if (mock) return bbMock(method, path, body);
    let reply;
    try {
      reply = await fetch(path, { method, headers: { 'X-VeinBoard-Token': token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    } catch { throw new Error('VeinBoard has stopped. Start it again, then reload this page.'); }
    const data = await reply.json().catch(() => ({}));
    if (!reply.ok) throw new Error(data.error || 'That didn’t work. Try again.');
    return data;
  }
  return {
    // Tells the server that this page is closing. Nobody is left to hear the answer.
    leave() { if (!mock) fetch('/api/left', { method: 'POST', headers: { 'X-VeinBoard-Token': token }, keepalive: true }).catch(() => {}); },
    get: path => call('GET', path), post: (path, body = {}) => call('POST', path, body),
    on: (name, fn) => (heard[name] ??= []).push(fn), emit: (name, data) => (heard[name] || []).forEach(fn => fn(data)),
    // Always inserts text as text, never as HTML.
    el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; },
  };
})();

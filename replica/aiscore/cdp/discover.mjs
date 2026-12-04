#!/usr/bin/env node
// List every network request a page makes (URLs + status + type), no bodies.
// Usage: node discover.mjs <pageUrl> [waitMs] [outFile]
const [, , pageUrl, waitArg, outFile] = process.argv;
const WAIT = Number(waitArg || 25000);
const fs = await import('node:fs/promises');

const ws = new WebSocket('ws://127.0.0.1:9222/devtools/browser');
let id = 0;
const pending = new Map();
let sessionId = null;

function send(method, params = {}, sid = sessionId) {
  const msgId = ++id;
  const payload = { id: msgId, method, params };
  if (sid) payload.sessionId = sid;
  return new Promise((res, rej) => {
    pending.set(msgId, { res, rej });
    ws.send(JSON.stringify(payload));
  });
}

const reqs = new Map(); // requestId -> {url, method, type, status, mime, bytes}
ws.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    return;
  }
  const { method, params } = m;
  if (method === 'Network.requestWillBeSent') {
    reqs.set(params.requestId, {
      url: params.request.url,
      method: params.request.method,
      type: params.type,
      status: null,
      mime: null,
      bytes: null,
    });
  }
  if (method === 'Network.responseReceived') {
    const r = reqs.get(params.requestId);
    if (r) Object.assign(r, { status: params.response.status, mime: params.response.mimeType });
  }
  if (method === 'Network.loadingFinished') {
    const r = reqs.get(params.requestId);
    if (r) r.bytes = params.encodedDataLength;
  }
});

await new Promise((res, rej) => {
  ws.addEventListener('open', res, { once: true });
  ws.addEventListener('error', () => rej(new Error('ws error')), { once: true });
});

const created = await send('Target.createTarget', { url: 'about:blank' }, null);
sessionId = (await send('Target.attachToTarget', { targetId: created.targetId, flatten: true }, null)).sessionId;
await send('Network.enable', {});
await send('Page.enable');
send('Page.navigate', { url: pageUrl }).catch(() => {});
await new Promise(r => setTimeout(r, WAIT));

const rows = [...reqs.values()];
// tag interesting ones
const interesting = /(api|match|stat|odds|predict|analy|h2h|tip|lineup|injur|trend|vip|graphql|json)/i;
for (const r of rows) r.tag = interesting.test(r.url) ? '*' : ' ';
rows.sort((a, b) => (b.tag === '*' ? 1 : 0) - (a.tag === '*' ? 1 : 0) || a.url.localeCompare(b.url));

const text = rows
  .map(r => `${r.tag} ${r.status ?? '---'} ${r.type.padEnd(10)} ${String(r.bytes ?? 0).padStart(8)} ${r.url}`)
  .join('\n');
console.log(`# ${pageUrl} — ${rows.length} requests\n`);
console.log(text);

if (outFile) {
  const path = await import('node:path');
  await fs.mkdir(path.dirname(outFile), { recursive: true });
  await fs.writeFile(outFile, `# ${pageUrl} — ${rows.length} requests\n${text}\n`);
  console.log(`\nwritten: ${outFile}`);
}
try { await send('Target.closeTarget', { targetId: created.targetId }, null); } catch {}
ws.close();
process.exit(0);

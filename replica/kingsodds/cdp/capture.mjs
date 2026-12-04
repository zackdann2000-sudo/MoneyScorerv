#!/usr/bin/env node
// CDP capture for KingsOdds: list every request the page makes and save the body of
// non-document responses (XHR/fetch/JSON). Usage: node capture.mjs <pageUrl> [waitMs]
const [, , pageUrl = 'https://www.kingsodds.com/', waitArg] = process.argv;
const WAIT = Number(waitArg || 30000);
const fs = await import('node:fs/promises');
const path = await import('node:path');

const OUT = path.resolve('replica/kingsodds/raw');
await fs.mkdir(OUT, { recursive: true });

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

const reqs = new Map(); // requestId -> record
const bodies = []; // {url, mime, size, savedAs}

ws.addEventListener('message', async ev => {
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
      status: null, mime: null, bytes: null,
    });
  }
  if (method === 'Network.responseReceived') {
    const r = reqs.get(params.requestId);
    if (r) Object.assign(r, { status: params.response.status, mime: params.response.mimeType });
  }
  if (method === 'Network.loadingFinished') {
    const r = reqs.get(params.requestId);
    if (r) r.bytes = params.encodedDataLength;
    // grab bodies of data responses only
    if (r && r.type !== 'Document' && /json|javascript|text\/html/i.test(r.mime || '')) {
      if ((r.bytes || 0) < 3_000_000) {
        try {
          const b = await send('Network.getResponseBody', { requestId: params.requestId });
          const text = b.base64Encoded ? Buffer.from(b.body, 'base64').toString('utf8') : b.body;
          const slug = (new URL(r.url)).pathname.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'root';
          const ext = /json/i.test(r.mime) ? 'json' : /javascript/i.test(r.mime) ? 'js' : 'html';
          const file = `cdp-${slug}.${ext}`;
          await fs.writeFile(path.join(OUT, file), text);
          bodies.push({ url: r.url, mime: r.mime, size: text.length, savedAs: file });
        } catch { /* body already evicted */ }
      }
    }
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
await send('Runtime.enable');
send('Page.navigate', { url: pageUrl }).catch(() => {});
await new Promise(r => setTimeout(r, WAIT));

// does the page mutate after load? (SPA check)
let domProbe = null;
try {
  const r = await send('Runtime.evaluate', {
    expression: `JSON.stringify({
      title: document.title,
      scripts: [...document.scripts].map(s=>s.src||'inline').filter(Boolean),
      xhrWrappers: typeof window.fetch,
      nodes: document.querySelectorAll('*').length,
      hasNextData: !!document.getElementById('__NEXT_DATA__'),
      hasReact: !!window.React || !!document.querySelector('[data-reactroot]'),
      lsKeys: Object.keys(localStorage)
    })`,
    returnByValue: true,
  });
  domProbe = r.result.value;
} catch (e) { domProbe = 'probe failed: ' + e.message; }

const rows = [...reqs.values()];
const interesting = /(api|match|stat|odds|predict|analys|h2h|tip|lineup|injur|trend|vip|graphql|json|live|search|part=)/i;
for (const r of rows) r.tag = interesting.test(r.url) ? '*' : ' ';
rows.sort((a, b) => (b.tag === '*' ? 1 : 0) - (a.tag === '*' ? 1 : 0) || a.url.localeCompare(b.url));

const text = rows
  .map(r => `${r.tag} ${String(r.status ?? '---').padEnd(3)} ${(r.type || '').padEnd(9)} ${String(r.bytes ?? 0).padStart(8)} ${r.method.padEnd(4)} ${r.url}`)
  .join('\n');

console.log(`# ${pageUrl} — ${rows.length} requests (Obscura CDP, wait ${WAIT}ms)\n`);
console.log(text);
console.log('\n## bodies saved\n');
console.log(bodies.map(b => `${String(b.size).padStart(8)}  ${b.savedAs}  <- ${b.url}`).join('\n') || '(none)');
console.log('\n## DOM probe\n' + domProbe);

const md = [
  `# Captura CDP — ${pageUrl}`,
  '',
  `Obscura 0.2.8 headless (Chrome 145 UA), CDP :9222, espera ${WAIT} ms.`,
  '',
  `| # | status | tipo | bytes | método | URL |`,
  `| --- | --- | --- | --- | --- | --- |`,
  ...rows.map((r, i) => `| ${i + 1} | ${r.status ?? '---'} | ${r.type} | ${r.bytes ?? 0} | ${r.method} | \`${r.url}\` |`),
  '',
  '## Corpos salvos',
  '',
  ...(bodies.length
    ? ['| bytes | arquivo | URL |', '| --- | --- | --- |', ...bodies.map(b => `| ${b.size} | \`${b.savedAs}\` | \`${b.url}\` |`)]
    : ['(nenhum corpo JSON/XHR capturado)']),
  '',
  '## Sonda do DOM',
  '',
  '```json',
  typeof domProbe === 'string' && domProbe.startsWith('{') ? JSON.stringify(JSON.parse(domProbe), null, 2) : String(domProbe),
  '```',
  '',
].join('\n');
await fs.writeFile(path.resolve('replica/kingsodds/cdp/requests-home.md'), md);

try { await send('Target.closeTarget', { targetId: created.targetId }, null); } catch {}
ws.close();
process.exit(0);

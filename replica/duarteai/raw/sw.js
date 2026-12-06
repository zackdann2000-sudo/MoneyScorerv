// Service Worker - PropsBR
// CACHE_VERSION bumpado AUTOMATICAMENTE pelo deploy-hook.sh a cada deploy.
// iOS PWA compara byte-by-byte o sw.js — se NÃO muda, NÃO atualiza nunca.
// NÃO editar essa linha manualmente — deploy-hook substitui com timestamp.
const CACHE_VERSION = 'v4.3.0-20260920-farol';
const CACHE_NAME = `propsbr-${CACHE_VERSION}`;

// Install - skipWaiting imediato (próximo reload do USER pega versão nova)
self.addEventListener('install', (event) => {
  console.log('[SW] Instalando versão:', CACHE_VERSION);
  self.skipWaiting();
});

// Activate - limpa caches antigos. NÃO força reload (causava loop logado/deslogado
// em iOS WKWebView quando user abria app e SW novo dava clients.navigate() — bug
// observado 2026-05-19). Cache-Control: no-cache do servidor + cache-buster ?v=
// no JS já garantem fetch novo. Próxima navegação natural do user pega novo.
self.addEventListener('activate', (event) => {
  console.log('[SW] Ativando versão:', CACHE_VERSION);
  event.waitUntil(
    caches.keys().then((names) => Promise.all(names.map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

// Listener pra forçar atualização sob demanda (postMessage do app)
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

// ─── Web Push do usuario (prop GREEN, pick do dia, renovacao, etc.) ───
self.addEventListener('push', (event) => {
  let data = { title: 'PropsBR', body: 'Novidade no PropsBR', icon: '/img/icon-192.png' };
  if (event.data) {
    try { data = event.data.json(); }
    catch (e) { data.body = event.data.text(); }
  }
  const options = {
    body: data.body,
    icon: data.icon || '/img/icon-192.png',
    badge: data.badge || '/img/icon-192.png',
    vibrate: [200, 100, 200],
    data: { url: data.url || '/' },
    tag: data.tag || 'propsbr',
    renotify: true
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || 'PropsBR', options),
    farol('push'),
  ]));
});

// Clique na notificacao.
// 🚨 13/09/2026: com o app JA ABERTO o clique so fazia `focus()` + `client.navigate(url)`.
// No iPhone (PWA) o `navigate` nao leva a lugar nenhum e o `.catch` engolia: o app vinha
// pra frente na tela em que estava (ex.: outro esporte) e o destino do push sumia — nem o
// `?pl=` chegava, entao o clique nem era contado. Agora o destino vai por MENSAGEM pra
// pagina aberta (part 32 aplica sem recarregar) e so cai no navigate/openWindow se a
// pagina nao confirmar (bundle antigo sem o listener).
const ACK_MS = 1500;

// 🚨 20/09/2026 — O ACK NAO PODE SER A UNICA VIA.
// No iPhone o PWA em segundo plano fica SUSPENSO: o `postMessage` nao e respondido
// dentro dos 1500ms, o `navigate` nao funciona em PWA iOS (o proprio codigo abaixo ja
// dizia isso) e o `openWindow` com o app aberto so traz a janela pra frente — SEM a
// URL. Resultado medido: o dono clicou em 18 push e **nenhum** registrou `clicked_at`,
// ou seja nem o `?pl=` chegava; todos caiam na home.
// Agora o destino fica GUARDADO num Cache Storage que a pagina le quando acorda
// (`visibilitychange`/`focus`), entao nao depende mais de a pagina responder a tempo.
const CACHE_DESTINO = 'pbr-destino-push';
const CHAVE_DESTINO = '/__pbr_destino';

/**
 * 🚨 20/09/2026 — o SW conta o clique SOZINHO.
 *
 * Ate aqui quem reportava o `?pl=` era a PAGINA (`PBRPushClick.report`). Com o PWA
 * suspenso a pagina nao roda, entao o clique nao era contado — e sem `clicked_at` nao
 * da pra saber se o push chegou, o que apagou o unico sinal de entrega que existe.
 * Medido: o dono clicou em 27 push e o `clicked_at` ficou NULL em TODOS.
 * O service worker sempre pode fazer `fetch`, mesmo com a pagina dormindo.
 */
/**
 * FAROL (20/09/2026) — diz QUAL service worker esta vivo no aparelho.
 *
 * Web push nao confirma entrega e o `clicked_at` depende do clique, entao quando o
 * dono dizia "nao abriu" nao dava pra saber se o SW novo tinha sequer chegado nele.
 * Isto bate num endpoint que ja existe (`/api/health`) so pra deixar rastro no log do
 * nginx com a versao — sem rota nova, sem gravar nada.
 */
function farol(evento) {
  try {
    return fetch(`https://api.duarteai.com/api/health?swv=${encodeURIComponent(CACHE_VERSION)}&ev=${evento}`,
      { cache: 'no-store' }).catch(() => {});
  } catch (_) { return Promise.resolve(); }
}

async function reportaClique(url) {
  try {
    const u = new URL(url, self.location.origin);
    const pl = u.searchParams.get('pl');
    if (!pl) return;
    await fetch('https://api.duarteai.com/api/push/click', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pl }),
      keepalive: true,
    });
  } catch (_) { /* nunca derruba o clique */ }
}

async function guardaDestino(url) {
  try {
    const c = await caches.open(CACHE_DESTINO);
    await c.put(CHAVE_DESTINO, new Response(JSON.stringify({ url, ts: Date.now() }),
      { headers: { 'Content-Type': 'application/json' } }));
    return true;
  } catch (_) { return false; }
}

function _mandaPraPagina(client, url) {
  return new Promise((resolve) => {
    let feito = false;
    const fim = (ok) => { if (!feito) { feito = true; resolve(ok); } };
    try {
      const canal = new MessageChannel();
      canal.port1.onmessage = (e) => fim(!!(e.data && e.data.ok));
      client.postMessage({ type: 'pbr-push-click', url }, [canal.port2]);
    } catch (_) { fim(false); return; }
    setTimeout(() => fim(false), ACK_MS);
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = event.notification.data?.url || '/';
  event.waitUntil((async () => {
    // conta o clique JA, antes de qualquer tentativa de entrega: e o unico sinal de
    // que o push chegou de fato no aparelho.
    // 🚨 TEM que ser aguardado: chamado solto, o fetch era abortado quando o SW era
    // encerrado no fim do handler (`keepalive` nao salva dentro de service worker).
    await Promise.all([reportaClique(url), farol('click')]);
    const windowClients = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = windowClients.find(c => !c.url.includes('affiliates') && !c.url.includes('admin'));
    if (!app) return clients.openWindow(url);
    // Guarda ANTES de tentar entregar: se a pagina estiver suspensa (iPhone em segundo
    // plano) ela le isto ao acordar. Guardar nao atrapalha o caminho rapido — quem
    // aplica pelo postMessage limpa a chave.
    if (url !== '/') await guardaDestino(url);
    // focus primeiro: so vale dentro do gesto do clique
    try { await app.focus(); } catch (_) {}
    if (url === '/') return;
    if (await _mandaPraPagina(app, url)) return;          // pagina aplicou o destino
    if ('navigate' in app) {
      try { if (await app.navigate(url)) return; } catch (_) {}
    }
    return clients.openWindow(url);                        // ultimo recurso
  })());
});

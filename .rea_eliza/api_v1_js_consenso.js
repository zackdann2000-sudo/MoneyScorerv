/* Consenso e misurazione — prodotto API (le sette pagine di elizascore.xyz).
 *
 * Un file solo, incluso da tutte: sette copie in linea divergono al primo
 * ritocco, ed e' gia' successo con styles.css.
 *
 * ORDINE OBBLIGATO. Questo script e' sincrono e sta in cima all'<head> perche'
 * il comando `consent default` deve essere eseguito PRIMA che gtag.js venga
 * caricato: dopo, il Consent Mode non ha piu' effetto e i tag partono come se
 * il consenso ci fosse.
 *
 * DUE CATEGORIE separate, come chiede la normativa: `analytics` (GA4) e
 * `marketing` (Google Ads + Meta Pixel). Rifiutare costa un clic quanto
 * accettare — un "Accetta" pieno accanto a un "Rifiuta" grigio e' un consenso
 * viziato, ed e' quello che le autorita' contestano.
 */
(function () {
  'use strict';

  var CHIAVE = 'eliza_consenso_api_v1';
  var CHIAVE_ATTR = 'eliza_attribuzione_v1';
  var GA4 = 'G-RVXJ2DQ4SV';
  var ADS = 'AW-17703479892';
  var PIXEL = '1335969446256699';

  // ---------------------------------------------------------------- memoria
  function leggi(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function scrivi(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function scelta() {
    var g = leggi(CHIAVE);
    if (!g) return null;
    try { return JSON.parse(g); } catch (e) { return null; }
  }

  // ------------------------------------------------- Consent Mode v2, PRIMA
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  window.gtag = gtag;

  var s = scelta();
  var analytics = !!(s && s.analytics);
  var marketing = !!(s && s.marketing);

  // Modalita' avanzata: i default sono `denied` per tutti e quattro, e si
  // aggiornano solo dopo una scelta esplicita.
  gtag('consent', 'default', {
    ad_storage: 'denied',
    analytics_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    wait_for_update: 500
  });

  function aggiornaConsenso() {
    gtag('consent', 'update', {
      ad_storage: marketing ? 'granted' : 'denied',
      ad_user_data: marketing ? 'granted' : 'denied',
      ad_personalization: marketing ? 'granted' : 'denied',
      analytics_storage: analytics ? 'granted' : 'denied'
    });
  }

  // ------------------------------------------------------------- caricatori
  var caricatoGoogle = false, caricatoMeta = false;

  function caricaGoogle() {
    if (caricatoGoogle) return;
    caricatoGoogle = true;
    var el = document.createElement('script');
    el.async = true;
    el.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA4;
    document.head.appendChild(el);
    gtag('js', new Date());
    // Una sola libreria per entrambi: GA4 e Google Ads.
    gtag('config', GA4);
    gtag('config', ADS);
  }

  function caricaMeta() {
    if (caricatoMeta) return;
    caricatoMeta = true;
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0';
      n.queue = []; t = b.createElement(e); t.async = !0;
      t.src = v; s = b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t, s);
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', PIXEL);
    window.fbq('track', 'PageView', {}, { eventID: idEvento('pv') });
  }

  function applica() {
    aggiornaConsenso();
    // GA4 e Ads condividono gtag.js: basta il consenso analytics per caricarla,
    // e il Consent Mode tiene spenta la parte pubblicitaria finche' manca
    // l'altro. Senza nessuno dei due, la libreria non si scarica affatto.
    if (analytics || marketing) caricaGoogle();
    if (marketing) { caricaMeta(); catturaIdentificatori(); }
  }

  // ------------------------------------------------------ eventi e id unici
  function idEvento(prefisso) {
    // Deve essere lo stesso lato browser e lato server per la deduplicazione.
    // Per Purchase si usa l'id del PaymentIntent, che entrambi conoscono gia'.
    var r;
    try {
      r = (crypto.randomUUID && crypto.randomUUID()) ||
          Array.from(crypto.getRandomValues(new Uint8Array(12)))
               .map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    } catch (e) { r = String(Math.floor(Date.now() % 1e9)); }
    return prefisso + '_' + r;
  }

  function eventoMeta(nome, dati, eid) {
    if (!marketing || !window.fbq) return;
    try { window.fbq('track', nome, dati || {}, { eventID: eid || idEvento(nome) }); } catch (e) {}
  }

  // ------------------------------------------- identificatori di campagna
  function cookie(nome) {
    var m = document.cookie.match('(^|;)\\s*' + nome + '\\s*=\\s*([^;]+)');
    return m ? m.pop() : null;
  }

  function catturaIdentificatori() {
    // Sono identificatori: senza consenso marketing non si toccano.
    if (!marketing) return;
    var attuale = {};
    try { attuale = JSON.parse(leggi(CHIAVE_ATTR) || '{}'); } catch (e) {}
    var q = new URLSearchParams(location.search);
    var cambiato = false;

    // Il primo valore vince: fra la visita e l'acquisto passa tempo, e chi
    // torna dal segnalibro non deve cancellare la campagna che l'ha portato.
    ['gclid', 'fbclid', 'gbraid', 'wbraid'].forEach(function (k) {
      var v = q.get(k);
      if (v && !attuale[k]) { attuale[k] = v; attuale[k + '_ts'] = Date.now(); cambiato = true; }
    });
    // _fbp e _fbc li scrive il Pixel: si rileggono a ogni giro perche' possono
    // arrivare dopo il primo caricamento.
    ['_fbp', '_fbc'].forEach(function (k) {
      var v = cookie(k);
      if (v && attuale[k] !== v) { attuale[k] = v; cambiato = true; }
    });
    if (cambiato) scrivi(CHIAVE_ATTR, JSON.stringify(attuale));
  }

  function attribuzione() {
    try { return JSON.parse(leggi(CHIAVE_ATTR) || '{}'); } catch (e) { return {}; }
  }

  // -------------------------------------------------------------- il banner
  var CSS = '#eliza-cc{position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.66);' +
    'display:flex;align-items:center;justify-content:center;padding:20px;' +
    'font:400 14px/1.6 Inter,system-ui,-apple-system,sans-serif}' +
    '#eliza-cc[hidden]{display:none}' +
    '#eliza-cc .box{background:#00332f;border:1px solid rgba(232,184,75,.32);border-radius:16px;' +
    'padding:24px;max-width:470px;width:100%;box-shadow:0 24px 70px rgba(0,0,0,.55);color:#cfe0da}' +
    '#eliza-cc h3{color:#f0ede4;font:700 17px/1.3 Archivo,Inter,sans-serif;margin:0 0 10px}' +
    '#eliza-cc p{margin:0 0 14px;color:#8ba69e;font-size:13.5px}' +
    '#eliza-cc a{color:#e8b84b}' +
    '#eliza-cc .dett{color:#7d968f;font-size:12.5px;line-height:1.55;margin:0 0 4px}' +
    '#eliza-cc .scelte{display:flex;gap:10px;margin-top:18px}' +
    '#eliza-cc button{flex:1 1 0;font:600 14px Inter,sans-serif;padding:11px 10px;border-radius:9px;' +
    'cursor:pointer;border:1px solid #e8b84b;background:transparent;color:#e8b84b}' +
    '#eliza-cc button:hover{background:#e8b84b;color:#2a2100}' +
    '@media(max-width:480px){#eliza-cc .scelte{flex-direction:column-reverse}}';

  var HTML =
    '<div class="box" role="dialog" aria-modal="true" aria-labelledby="eliza-cc-t">' +
    '<h3 id="eliza-cc-t">Cookies</h3>' +
    '<p>We use cookies to measure how this site is used and how our advertising performs. ' +
    'Nothing is loaded until you choose, and you can change your mind at any time. See our <a href="/api/v1/privacy">Privacy Policy</a>.</p>' +
    '<p class="dett">Analytics: audience measurement (Google Analytics).<br>' +
    'Marketing: advertising performance (Google Ads, Meta).</p>' +
    '<div class="scelte">' +
    '<button type="button" id="eliza-cc-no">Essential only</button>' +
    '<button type="button" id="eliza-cc-si">Accept all</button>' +
    '</div></div>';

  function mostraBanner() {
    if (document.getElementById('eliza-cc')) {
      document.getElementById('eliza-cc').hidden = false;
      return;
    }
    var st = document.createElement('style'); st.textContent = CSS;
    document.head.appendChild(st);
    var d = document.createElement('div');
    d.id = 'eliza-cc'; d.innerHTML = HTML;
    document.body.appendChild(d);
    // Due pulsanti, nessuna casella: "Accept all" accetta tutto, "Essential
    // only" e' un rifiuto pieno e da' accesso al sito esattamente come l'altro.
    // Se accettare fosse l'unica uscita il consenso non sarebbe libero, e
    // quindi non varrebbe: e' quello a distinguere questo da un cookie wall.
    document.getElementById('eliza-cc-si').onclick = function () { decidi(true, true); };
    document.getElementById('eliza-cc-no').onclick = function () { decidi(false, false); };
  }

  function decidi(a, m) {
    analytics = !!a; marketing = !!m;
    scrivi(CHIAVE, JSON.stringify({ analytics: analytics, marketing: marketing, v: 1, ts: Date.now() }));
    var d = document.getElementById('eliza-cc');
    if (d) d.hidden = true;
    applica();
    contaVisita(marketing ? 'si' : (analytics ? 'parziale' : 'no'));
    if (window.__elizaDopoScelta) { try { window.__elizaDopoScelta(); } catch (e) {} }
  }

  // ----------------------------------------------------- interfaccia esterna
  window.elizaConsenso = {
    stato: function () { return { analytics: analytics, marketing: marketing, scelto: !!scelta() }; },
    apri: function () { mostraBanner(); },
    attribuzione: attribuzione,
    idEvento: idEvento,
    eventoMeta: eventoMeta,
    // ViewContent, InitiateCheckout, Purchase: i tre eventi richiesti.
    viewContent: function (dati) { eventoMeta('ViewContent', dati || {}); },
    initiateCheckout: function (dati) { eventoMeta('InitiateCheckout', dati || {}); },
    purchase: function (valore, eid) {
      eventoMeta('Purchase', { value: valore, currency: 'EUR' }, eid);
    },
    gtag: function () { if (window.gtag) window.gtag.apply(null, arguments); },
    // L'imbuto nostro: vale per tutti, non dipende dal consenso.
    evento: function (tipo, extra) { evento(tipo, extra); }
  };

  // ------------------------------------------- conteggio nostro, per tutti
  function evento(tipo, extra) {
    // Vale per TUTTI: chi accetta, chi sceglie essenziali, chi non risponde.
    // E' l'unico conteggio che copre il 100% del traffico, perche' non dipende
    // da script di terze parti ne' dal consenso — non identificando nessuno,
    // non c'e' nulla per cui chiederlo.
    try {
      var q = new URLSearchParams(location.search);
      var s = scelta();
      var corpo = Object.assign({
        tipo: tipo,
        sito: 'api',
        pagina: location.pathname,
        titolo: (document.title || '').slice(0, 120),
        consenso: s ? (s.marketing ? 'si' : (s.analytics ? 'parziale' : 'no')) : null,
        ref: document.referrer || null,
        campagna: q.get('utm_campaign') || q.get('campaign') || null,
        sorgente: q.get('utm_source') || null,
        mezzo: q.get('utm_medium') || null
      }, extra || {});
      var b = JSON.stringify(corpo);
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/v1/track/evento', new Blob([b], { type: 'application/json' }));
      } else {
        fetch('/api/v1/track/evento', {
          method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'application/json' }, body: b
        });
      }
    } catch (e) {}
  }

  function contaVisita(consenso) {
    // Primo-party e anonimo: nessun cookie, nessun identificatore sul
    // dispositivo. L'impronta la calcola il server ed e' un hash che **cambia
    // ogni giorno**, quindi non segue nessuno da un giorno all'altro.
    //
    // Gira anche per chi sceglie "Essential only", ed e' il punto: senza,
    // sapremmo solo quanti hanno acconsentito, e ogni numero sul traffico
    // sarebbe una frazione sconosciuta del vero. Non e' un modo di aggirare il
    // rifiuto — non identifica nessuno e non esce da questo server.
    try {
      var q = new URLSearchParams(location.search);
      var corpo = JSON.stringify({
        sito: 'api',
        consent: consenso,
        ref: document.referrer || null,
        campaign: q.get('utm_campaign') || q.get('campaign') || null
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/v1/track/visita',
                             new Blob([corpo], { type: 'application/json' }));
      } else {
        fetch('/api/v1/track/visita', {
          method: 'POST', keepalive: true,
          headers: { 'Content-Type': 'application/json' }, body: corpo
        });
      }
    } catch (e) { /* una misurazione non deve mai rompere la pagina */ }
  }

  // ------------------------------------------------------------------- avvio
  applica();

  function pronto() {
    if (!scelta()) mostraBanner();
    // La voce per cambiare idea: il consenso dev'essere revocabile con la
    // stessa facilita' con cui e' stato dato. Se la pagina non ne ha una — i
    // footer di home e docs li genera React — la si aggiunge al footer esistente
    // invece di lasciare l'utente senza via d'uscita.
    var v = document.getElementById('riapri-consenso');
    if (!v) {
      var sede = document.querySelector('.foot__inner') ||
                 document.querySelector('footer .footer-links') ||
                 document.querySelector('footer');
      if (sede) {
        v = document.createElement('a');
        v.id = 'riapri-consenso';
        v.href = '#';
        v.textContent = 'Cookies';
        if (sede.tagName === 'UL') {
          var li = document.createElement('li'); li.appendChild(v); sede.appendChild(li);
        } else {
          sede.appendChild(document.createTextNode(' '));
          sede.appendChild(v);
        }
      }
    }
    if (v) v.onclick = function (e) { e.preventDefault(); mostraBanner(); };
    if (marketing) {
      catturaIdentificatori();
      window.elizaConsenso.viewContent({ content_name: document.title });
    }
    var s0 = scelta();
    contaVisita(s0 ? (s0.marketing ? 'si' : (s0.analytics ? 'parziale' : 'no')) : null);
    evento('pagina');
    if (location.pathname.indexOf('/checkout') === 0 ||
        location.pathname.indexOf('/api/v1/checkout') === 0) evento('checkout_aperto');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', pronto);
  else pronto();
})();

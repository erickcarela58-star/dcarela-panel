// DCARELA_PWA_VERSION: 36.19
const CACHE = 'dcarela-finanzas-v36-19';
const SHELL = [
  // Raíz del sitio: configuración, módulos financieros y SDK (index.html y plaza.html los cargan con ../)
  '../firebase-config.js',
  '../nube-config.js',
  '../finance-revision-core.js',
  '../finance-core.js?v=36.19',
  '../money-manager-core.js?v=36.19',
  '../simple-finance-core.js',
  '../firebase-adapter.js?v=36.19',
  '../nube-sdk/compat.mjs',
  '../nube-sdk/core.mjs',
  '../nube-sdk/app.mjs',
  '../nube-sdk/auth.mjs',
  '../nube-sdk/firestore.mjs',
  // Documentos y manifiestos
  './',
  './index.html',
  './plaza.html',
  './manifest.webmanifest',
  './manifest-plaza.webmanifest',
  './sin-conexion.html',
  // Estilo único y tipografías
  './sistema.css?v=36.19',
  './assets/fonts/inter-400.woff2',
  './assets/fonts/inter-500.woff2',
  './assets/fonts/inter-600.woff2',
  './assets/fonts/inter-700.woff2',
  './assets/fonts/instrument-serif-italic.woff2',
  './assets/fonts/jetbrains-mono-500.woff2',
  // Aplicación
  './app.js?v=36.19',
  './movimiento.js?v=36.19',
  './apple-motion.mjs?v=36.19',
  './data-source.js?v=36.19',
  './demo-data.js?v=36.19',
  './facturador-sales.mjs?v=36.19',
  './recurrentes-core.js?v=36.19',
  './recurrentes-ui.js?v=36.19',
  './recurrentes-nube.js?v=36.19',
  './cuotas.js?v=36.19',
  './ya-pague.js?v=36.19',
  './quitar-aviso.js?v=36.19',
  './auto.js?v=36.19',
  './v35-26-category-emojis.js?v=36.19',
  './v35-26-inbox-fiscal.js?v=36.19',
  './cut-review.js?v=36.19',
  './cut-attachments.js?v=36.19',
  './subir-factura.js?v=36.19',
  './review-queue.js?v=36.19',
  './bancos.js?v=36.19',
  './cola-nube.js?v=36.19',
  './ventas-caja.js?v=36.19',
  './conciliar.js?v=36.19',
  './conciliar-core.js?v=36.19',
  './conciliar-texto.js?v=36.19',
  './conciliar-datos.js?v=36.19',
  './bancos-archivos.js?v=36.19',
  './inventario.js?v=36.19',
  './inventario-core.js?v=36.19',
  './inventario-cola.js?v=36.19',
  './inventario-foto.js?v=36.19',
  './inventario-demo.js?v=36.19',
  './inventario-ui.js?v=36.19',
  './inventario-conteo.js?v=36.19',
  './inventario-contexto.js?v=36.19',
  './inventario-escaner.js?v=36.19',
  './reconcile-guard.js?v=36.19',
  './tarjetas.js?v=36.19',
  './montos.js?v=36.19',
  // Íconos y pantallas de arranque
  './icons/dcarela-logo.png',
  './icons/apple-touch-icon.png',
  './icons/apple-touch-icon-120.png',
  './icons/apple-touch-icon-152.png',
  './icons/apple-touch-icon-167.png',
  './icons/apple-touch-icon-plaza.png',
  './icons/apple-touch-icon-plaza-120.png',
  './icons/apple-touch-icon-plaza-152.png',
  './icons/apple-touch-icon-plaza-167.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/icon-plaza-192.png',
  './icons/icon-plaza-512.png',
  './icons/icon-plaza-maskable-192.png',
  './icons/icon-plaza-maskable-512.png',
  './icons/splash/splash-1125x2436.png',
  './icons/splash/splash-1170x2532.png',
  './icons/splash/splash-1179x2556.png',
  './icons/splash/splash-1206x2622.png',
  './icons/splash/splash-1242x2208.png',
  './icons/splash/splash-1242x2688.png',
  './icons/splash/splash-1260x2736.png',
  './icons/splash/splash-1284x2778.png',
  './icons/splash/splash-1290x2796.png',
  './icons/splash/splash-1320x2868.png',
  './icons/splash/splash-750x1334.png',
  './icons/splash/splash-828x1792.png',
  // Emojis de categoría (imágenes locales)
  './assets/emojis/1f4b8.png',
  './assets/emojis/1f4b0.png',
  './assets/emojis/1f501.png',
  './assets/emojis/23f0.png',
  './assets/emojis/1f514.png',
  './assets/emojis/1f4b3.png',
  './assets/emojis/1f9fe.png',
  './assets/emojis/2709.png',
  './assets/emojis/1f4d1.png',
  './assets/emojis/1f5a5.png',
  './assets/emojis/1f3a8.png',
  './assets/emojis/1f58c.png',
  './assets/emojis/2600.png',
  './assets/emojis/1f319.png',
  './assets/emojis/1f3e2.png',
  './assets/emojis/1f310.png',
  './assets/emojis/1f4b1.png',
  './assets/emojis/2728.png',
  './assets/emojis/2705.png',
  './assets/emojis/26a0.png',
  './assets/emojis/1f6a8.png',
  './assets/emojis/1f4cb.png',
  './assets/emojis/1f4e5.png',
  './assets/emojis/1f4e4.png',
  './assets/emojis/1f3e6.png',
  './assets/emojis/1f4b5.png',
  './assets/emojis/1f3f7.png',
  './assets/emojis/1f50d.png',
  './assets/emojis/1f4c5.png',
  './assets/emojis/1f5d3.png',
  './assets/emojis/1f4ca.png',
  './assets/emojis/2699.png',
  './assets/emojis/1f4f8.png',
  './assets/emojis/1f3ac.png',
  './assets/emojis/1f4bb.png',
  './assets/emojis/1f4e3.png',
  './assets/emojis/1f697.png',
  './assets/emojis/26a1.png',
  './assets/emojis/1f37d.png',
  './assets/emojis/1f527.png',
  './assets/emojis/1f465.png',
  './assets/emojis/1f3e7.png',
  './assets/emojis/1f916.png',
  './assets/emojis/1f695.png',
  './assets/emojis/1f6d2.png',
  './assets/emojis/1f4f6.png',
  './assets/emojis/1f48a.png',
  './assets/emojis/2615.png',
  './assets/emojis/1f512.png',
  './assets/emojis/1f7e2.png',
  './assets/emojis/1f7e1.png',
  './assets/emojis/23f3.png',
  './assets/emojis/1f4dd.png',
];

// Sin íconos, splash o emojis la app funciona; sin cualquier otro archivo, no: la instalación falla y sigue la versión anterior.
const DECORATIVO = /^\.\/(icons|assets\/emojis)\//;
const PREFIJO = 'dcarela-finanzas-';

async function precacheShellInBatches(cache, urls, batchSize = 6) {
  for (let i = 0; i < urls.length; i += batchSize) {
    await Promise.all(urls.slice(i, i + batchSize).map((url) => (
      DECORATIVO.test(url) ? cache.add(url).catch(() => {}) : cache.add(url)
    )));
  }
}

// El origen también guarda las cachés de la Caja (dcarela-pos-shell-*): solo se tocan las de Finanzas.
const borraViejas = () => caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIJO) && k !== CACHE).map((k) => caches.delete(k))));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => precacheShellInBatches(cache, SHELL, 6))
      .then(() => (!self.registration?.active ? self.skipWaiting() : undefined))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    borraViejas()
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  } else if (event.data?.type === 'CLEAR_OLD_CACHES') {
    event.waitUntil(borraViejas());
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for Finanzas documents/modules so version upgrades land immediately on iPhone,
  // with full offline fallback from cache.
  const bypassDiskCache = req.mode === 'navigate' || url.pathname.endsWith('/sw.js');
  const networkReq = bypassDiskCache ? new Request(req.url, { cache: 'no-cache' }) : req;
  event.respondWith(
    fetch(networkReq)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      // Solo se mira la caché propia: la de la Caja puede tener guardada una versión vieja de estos mismos archivos.
      .catch(() => caches.open(CACHE).then((cache) => cache.match(req).then((cached) => (
        // Mismo archivo con otra versión en la dirección (?v=): se sirve la copia guardada antes que fallar sin conexión.
        cached || cache.match(req, { ignoreSearch: true })
      )).then((matched) => (
        matched || (req.mode === 'navigate' ? cache.match(url.pathname.endsWith('/plaza.html') ? './plaza.html' : './index.html') : undefined)
      )).then((matched) => (
        // Última red de seguridad: sin conexión y sin nada guardado, pantalla propia en lugar del error del navegador.
        matched || (req.mode === 'navigate' ? cache.match('./sin-conexion.html') : undefined)
      ))))
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }
  const title = String(payload.title || "D' Carela · Finanzas");
  const body = String(payload.body || 'Tienes una actualización financiera pendiente.');
  const targetUrl = String(payload.url || payload.data?.url || './?inbox=all');
  const kind = String(payload.kind || payload.data?.kind || 'finance');
  const urgent = ['cut', 'consumption', 'payment_alert', 'mail_movement'].includes(kind);

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/icon-192.png',
      tag: String(payload.tag || `dcarela-${kind}-${Date.now()}`),
      renotify: true,
      requireInteraction: urgent,
      data: { ...(payload.data || {}), url: targetUrl, kind },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification?.data?.url || './?inbox=all', self.location.href).href;

  event.waitUntil((async () => {
    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of allClients) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.focus();
        client.postMessage({ type: 'DCARELA_PUSH_OPEN', url: targetUrl });
        if ('navigate' in client) {
          try { await client.navigate(targetUrl); } catch { /* Safari standalone fallback via postMessage */ }
        }
        return;
      }
    }
    if (self.clients.openWindow) {
      await self.clients.openWindow(targetUrl);
    }
  })());
});

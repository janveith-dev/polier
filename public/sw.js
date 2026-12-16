// Service Worker von Polier. Er macht die App installierbar und zeigt ohne
// Netz eine eigene Seite statt des Browserfehlers.
//
// Bewusst schmal: Gespeichert werden nur die Programmdateien (Skripte, Stile,
// Schriften mit Prüfsumme im Namen) und die Seite "Kein Netz". Seiten der App
// und alles vom Server (Kunden, Belege, Fotos) landen nie im Speicher des
// Geräts; die holt Polier jedes Mal frisch.
const VERSION = 'polier-v2'
const OHNE_NETZ = '/offline.html'

self.addEventListener('install', (ereignis) => {
  ereignis.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll([OHNE_NETZ, '/polier-icon.svg']))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (ereignis) => {
  ereignis.waitUntil(
    caches
      .keys()
      .then((namen) => Promise.all(namen.filter((n) => n !== VERSION).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (ereignis) => {
  const anfrage = ereignis.request
  if (anfrage.method !== 'GET') return
  const url = new URL(anfrage.url)
  if (url.origin !== self.location.origin) return

  // Seitenaufrufe: immer aus dem Netz, ohne Netz die Hinweisseite.
  if (anfrage.mode === 'navigate') {
    ereignis.respondWith(fetch(anfrage).catch(() => caches.match(OHNE_NETZ).then((antwort) => antwort ?? Response.error())))
    return
  }

  // Programmdateien ändern ihren Namen mit dem Inhalt und dürfen deshalb bleiben.
  if (url.pathname.startsWith('/assets/')) {
    ereignis.respondWith(
      caches.match(anfrage).then(
        (treffer) =>
          treffer ??
          fetch(anfrage).then((antwort) => {
            if (antwort.ok && antwort.type === 'basic') {
              const kopie = antwort.clone()
              caches.open(VERSION).then((cache) => cache.put(anfrage, kopie))
            }
            return antwort
          }),
      ),
    )
  }
})

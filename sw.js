/* Service worker: cho phép cài ứng dụng và dùng khi mất mạng.
   Khi sửa index.html, tăng VERSION để máy người dùng nhận bản mới. */
const VERSION = 'v24';
const CACHE = 'pdfscan-' + VERSION;
const APP_FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png'];
const LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js',
  'https://cdn.jsdelivr.net/npm/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js',
  // Đọc Word / Excel để gộp PDF
  'https://cdn.jsdelivr.net/npm/docx-preview@0.3.6/dist/docx-preview.min.js',
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
];
// Bộ nhận dạng chữ (worker, lõi wasm, dữ liệu ngôn ngữ) và font dự phòng Noto: lưu lại khi dùng lần đầu
const OCR_RUNTIME = /^https:\/\/cdn\.jsdelivr\.net\/(npm\/(tesseract\.js|tesseract\.js-core|@tesseract\.js-data)[@/]|gh\/googlefonts\/noto-fonts@)/;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(APP_FILES);
    // Thư viện: cố gắng lưu sẵn, thiếu mạng thì bỏ qua (sẽ lưu khi dùng lần đầu)
    await Promise.all(LIBS.map(u => c.add(new Request(u, { mode: 'cors' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('pdfscan-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === location.origin){
    // File của ứng dụng: ưu tiên mạng để luôn mới, mất mạng thì dùng bản đã lưu
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const res = await fetch(req, { cache: 'no-cache' }); // luôn hỏi máy chủ bản mới nhất
        if (res.ok) c.put(req, res.clone());
        return res;
      } catch (err) {
        return (await c.match(req, { ignoreSearch: true })) ||
               (req.mode === 'navigate' ? await c.match('./index.html') : Response.error());
      }
    })());
    return;
  }

  if (LIBS.includes(req.url)){
    // Thư viện CDN: dùng bản đã lưu, chưa có thì tải và lưu lại
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req.url);
      if (hit) return hit;
      const res = await fetch(new Request(req.url, { mode: 'cors' }));
      if (res.ok) c.put(req.url, res.clone());
      return res;
    })());
    return;
  }

  if (OCR_RUNTIME.test(req.url)){
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req.url, res.clone());
      return res;
    })());
  }
});

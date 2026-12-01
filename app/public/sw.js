// รับรูปที่ "แชร์" เข้าแอป (Android Web Share Target) แล้วส่งต่อให้หน้าแอปผ่าน IndexedDB
const DB = 'slip-share';
const STORE = 'files';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'POST' || !url.pathname.endsWith('/share-target')) return;
  e.respondWith((async () => {
    const form = await e.request.formData();
    const files = form.getAll('slips').filter((f) => f && f.size);
    await put(files);
    return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
  })());
});

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function put(files) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    files.forEach((f) => tx.objectStore(STORE).add(f));
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

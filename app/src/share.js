// รูปสลิปที่แชร์เข้ามา (Android) — public/sw.js เก็บไว้ใน IndexedDB นี้ แอปมารับไปอ่านต่อ
const DB = 'slip-share';
const STORE = 'files';

function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { autoIncrement: true });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export async function takeSharedFiles() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const req = store.getAll();
    req.onsuccess = () => { store.clear(); };
    tx.oncomplete = () => resolve(req.result || []);
    tx.onerror = () => reject(tx.error);
  });
}

import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// หน้าโหลดใน index.html: ให้เห็นแป๊บหนึ่งพอสวย แล้วจางออกเมื่อแอปวาดเสร็จ
const splash = document.getElementById('splash');
if (splash) {
  const shownFor = performance.now();
  setTimeout(() => {
    splash.classList.add('out');
    setTimeout(() => splash.remove(), 400);
  }, Math.max(0, 500 - shownFor));
}

// service worker: ให้ Android แชร์สลิปเข้าแอปได้ (Web Share Target)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

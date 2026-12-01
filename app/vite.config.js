import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' ทำให้ build ไปวางที่ไหนก็ได้ (GitHub Pages / Cloudflare Pages / โฟลเดอร์ย่อย)
export default defineConfig({
  base: './',
  plugins: [react()],
  // ใช้ตัวอ่านสลิป apps-script/Parser.js ร่วมกับฝั่ง Apps Script
  server: { fs: { allow: ['..'] } }
});

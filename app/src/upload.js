// เลือกรูปสลิปจากเครื่อง → ย่อรูป → ส่งให้ Apps Script อ่านด้วย Google Drive OCR (ฟรี)
// กันซ้ำฝั่งเครื่อง: จำ hash ของรูปที่ส่งสำเร็จแล้ว จะไม่ส่งรูปเดิมซ้ำ (server กันซ้ำอีกชั้น)
import { mutate } from './api.js';
import { ocrImage } from './ocr.js';
import { hasImage, needsThaiPass } from './local.js';

const SENT_KEY = 'slip-tracker:sent-images';
const MAX_SIDE = 1600;
const CONCURRENCY = 3;

function loadSent() {
  try { return new Set(JSON.parse(localStorage.getItem(SENT_KEY)) || []); } catch { return new Set(); }
}
function saveSent(set) {
  try { localStorage.setItem(SENT_KEY, JSON.stringify([...set].slice(-3000))); } catch { /* full */ }
}

async function sha256(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function toJpegBase64(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close?.();
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * @param {object} cfg
 * @param {File[]} files
 * @param {(p:{done:number,total:number})=>void} onProgress
 * @returns {Promise<{saved:number,duplicate:number,unparsed:number,ignored:number,failed:number,skipped:number}>}
 */
export async function uploadSlips(cfg, files, onProgress) {
  const tally = { saved: 0, duplicate: 0, unparsed: 0, ignored: 0, failed: 0, skipped: 0, old: 0 };
  const sent = loadSent();
  const queue = [];
  for (const f of files) {
    const hash = await sha256(await f.arrayBuffer());
    // โหมดในเครื่อง: ซ้ำเฉพาะเมื่อยังมีรายการจากรูปนี้อยู่ (ลบรายการแล้วอัปรูปเดิมใหม่ได้)
    if (cfg.local ? hasImage(hash) : sent.has(hash)) tally.skipped++;
    else queue.push({ f, hash });
  }
  const total = queue.length;
  let done = 0;
  onProgress({ done, total });

  async function worker() {
    while (queue.length) {
      const { f, hash } = queue.shift();
      try {
        if (cfg.local) {
          const text = await ocrImage(f);
          const thaiText = needsThaiPass(text) ? await ocrImage(f, ['tha']) : '';
          const res = await mutate(cfg, 'ingest', { text, hash, thaiText });
          tally[res.status] !== undefined ? tally[res.status]++ : tally.failed++;
        } else if (cfg.demo) {
          await new Promise((r) => setTimeout(r, 600));
          tally.unparsed++;
        } else {
          const image = await toJpegBase64(f);
          const res = await mutate(cfg, 'ingest', { image }).catch((e) => ({ status: 'error', error: e.message }));
          if (res.status && tally[res.status] !== undefined) tally[res.status]++;
          else tally.failed++;
          if (['saved', 'duplicate', 'ignored', 'unparsed'].includes(res.status)) sent.add(hash);
        }
      } catch {
        tally.failed++;
      }
      done++;
      onProgress({ done, total });
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, worker));
  saveSent(sent);
  return tally;
}

export function summarize(t) {
  const parts = [];
  parts.push(t.saved ? `บันทึกใหม่ ${t.saved}` : 'ไม่มีสลิปใหม่');
  if (t.duplicate + t.skipped) parts.push(`ซ้ำ ${t.duplicate + t.skipped}`);
  if (t.unparsed) parts.push(`อ่านไม่ออก ${t.unparsed}`);
  if (t.ignored) parts.push(`ไม่ใช่สลิป ${t.ignored}`);
  if (t.failed) parts.push(`ส่งไม่สำเร็จ ${t.failed}`);
  return parts.join(' · ');
}

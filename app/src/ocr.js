// อ่านข้อความจากรูปสลิปในเครื่อง (Tesseract.js, ภาษาไทย+อังกฤษ) — ฟรี ไม่ส่งรูปออกไปไหน
// ครั้งแรกจะดาวน์โหลดตัวอ่าน (~ไม่กี่ MB) แล้วเบราว์เซอร์เก็บไว้ใช้ครั้งต่อไป
import { createWorker } from 'tesseract.js';

const MAX_SIDE = 2000;
const workers = {};

function getWorker(langs) {
  const k = langs.join('+');
  if (!workers[k]) workers[k] = createWorker(langs).catch((e) => { delete workers[k]; throw e; });
  return workers[k];
}

async function prepare(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas;
}

/**
 * langs ['tha','eng'] (ค่าเริ่มต้น) อ่านเลขบัญชี/เลขอ้างอิงได้ดี แต่บางทีเดาชื่อไทยตัวหนาเป็นอักษรอังกฤษ
 * ['tha'] อ่านชื่อไทยได้ดีกว่า — ใช้อ่านซ้ำเฉพาะเมื่อชื่อผู้รับดูไม่ถูก
 */
export async function ocrImage(file, langs = ['tha', 'eng']) {
  const worker = await getWorker(langs);
  const { data } = await worker.recognize(await prepare(file));
  // นิคหิต+า → สระอำ (Tesseract แยกเป็น 2 ตัว เช่น "จํานวน"); ช่องว่างระหว่างคำเก็บไว้ (ชื่อ-นามสกุล)
  return data.text.replace(/\u0E4D\u0E32/g, '\u0E33');
}

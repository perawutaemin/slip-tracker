// อ่านข้อความจากรูปสลิปในเครื่อง (Tesseract.js, ภาษาไทย+อังกฤษ) — ฟรี ไม่ส่งรูปออกไปไหน
// ครั้งแรกจะดาวน์โหลดตัวอ่าน (~ไม่กี่ MB) แล้วเบราว์เซอร์เก็บไว้ใช้ครั้งต่อไป
import { createWorker } from 'tesseract.js';

const MAX_SIDE = 2000;
let workerP = null;

function getWorker() {
  if (!workerP) workerP = createWorker(['tha', 'eng']).catch((e) => { workerP = null; throw e; });
  return workerP;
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

export async function ocrImage(file) {
  const worker = await getWorker();
  const { data } = await worker.recognize(await prepare(file));
  return data.text
    .replace(/ํา/g, 'ำ') // นิคหิต+า → สระอำ (Tesseract แยกเป็น 2 ตัว เช่น "จํานวน")
    .replace(/(?<=[฀-๿]) (?=[฀-๿])/g, ''); // ช่องว่างแทรกระหว่างอักษรไทย
}

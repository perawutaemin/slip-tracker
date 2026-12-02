// รันด้วย: node --test tests/
// ข้อความตัวอย่างด้านล่างเป็นข้อความสมมติ — ควรเพิ่มข้อความ OCR จากสลิปจริงของคุณ (ลบเลขบัญชี/ชื่อออกก่อน)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Parser.js'), 'utf8'), ctx);
const parseSlip = (t, o) => JSON.parse(JSON.stringify(ctx.parseSlip(t, o)));

const RULES = [['7-eleven', 'อาหาร/ของใช้'], ['grab', 'เดินทาง']];

test('กรุงไทย: โอนเงิน พ.ศ. 2 หลัก', () => {
  const r = parseSlip(`โอนเงินสำเร็จ
30 พ.ย. 69 14:22
จาก
นาย ก ทดสอบ
XXX-X-XX123-4
ไปยัง
ร้าน 7-Eleven สาขา 1234
xxx-x-x5678-x
จำนวนเงิน
1,250.00 บาท
ค่าธรรมเนียม 0.00 บาท
รหัสอ้างอิง
2026113014221234`, { source: 'ktb', rules: RULES });
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-11-30');
  assert.equal(r.time, '14:22');
  assert.equal(r.amount, 1250);
  assert.equal(r.type, 'รายจ่าย');
  assert.equal(r.account, 'กรุงไทย 1234');
  assert.equal(r.counterparty, 'ร้าน 7-Eleven สาขา 1234');
  assert.equal(r.category, 'อาหาร/ของใช้');
  assert.equal(r.ref, '2026113014221234');
});

test('กรุงเทพ: ภาษาอังกฤษ ค.ศ.', () => {
  const r = parseSlip(`Transfer Successful
01 Dec 2026 09:05:33
To
GRAB TAXI (THAILAND)
Amount 89.00 THB
Fee 0.00 THB
Reference No. BBL20261201ABC`, { source: 'bbl', rules: RULES });
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-12-01');
  assert.equal(r.time, '09:05:33');
  assert.equal(r.amount, 89);
  assert.equal(r.account, 'กรุงเทพ');
  assert.equal(r.category, 'เดินทาง');
  assert.equal(r.ref, 'BBL20261201ABC');
});

test('TrueMoney: จ่ายร้านค้า พ.ศ. 4 หลัก + ฿', () => {
  const r = parseSlip(`TrueMoney
ชำระเงินสำเร็จ
฿45.00
ร้านค้า: ก๋วยเตี๋ยวเรือ
วันที่ 15/11/2569 12:01
เลขที่รายการ 50012345678`, {});
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-11-15');
  assert.equal(r.amount, 45);
  assert.equal(r.account, 'TrueMoney');
  assert.equal(r.counterparty, 'ก๋วยเตี๋ยวเรือ');
  assert.equal(r.ref, '50012345678');
});

test('เติมเงิน TrueMoney = โอนระหว่างบัญชี', () => {
  const r = parseSlip(`เติมเงินเข้า TrueMoney Wallet สำเร็จ
2 ธ.ค. 2569 08:00
จำนวนเงิน 500.00 บาท`, { source: 'ktb' });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
});

test('โอนให้ตัวเอง (OWNER_NAMES)', () => {
  const r = parseSlip(`โอนเงินสำเร็จ
3 ธ.ค. 69 10:00
ไปยัง
นาย ทดสอบ ตัวเอง
จำนวนเงิน 1,000.00 บาท`, { ownerNames: ['ทดสอบ ตัวเอง'] });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
});

test('รูปที่ไม่ใช่สลิป → ok=false', () => {
  const r = parseSlip('ภาพหน้าจอทั่วไป ไม่มีตัวเลขเงิน', {});
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing, ['amount', 'date']);
});

// ---- จากสลิปกรุงไทยจริง (OCR บน iPhone อ่าน "พ.ย." เพี้ยน) — ลบชื่อ/เลขบัญชีแล้ว ----
const NOW = new Date(2026, 10, 30, 13, 30);

test('กรุงไทย จ่ายบิล: เดือน OCR เพี้ยน "W.a." + วันที่จากเลขอ้างอิง', () => {
  const r = parseSlip(`Krungthai
กรุงไทย
จ่ายบิลสำเร็จ
รหัสอ้างอิง
C20261130633412638640
จาก
นาย ทดสอบ *
กรุงไทย
XXX-X-XX000-0
ไปยัง
ข้าวแกงนายดล
010753600031501)
รหัสร้านค้า
รหัสธุรกรรม
KB000001697380
จำนวนเงิน
ค่าธรรมเนียม
วันที่ทำรายการ
60.00 บาท
0.00 บาท
30 W.a.2569 - 12:12`, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-11-30');
  assert.equal(r.time, '12:12');
  assert.equal(r.amount, 60);
  assert.equal(r.account, 'กรุงไทย 0000');
  assert.equal(r.counterparty, 'ข้าวแกงนายดล');
  assert.equal(r.category, 'อาหาร/ของใช้');
  assert.equal(r.ref, 'C20261130633412638640');
});

test('กรุงไทย โอนพร้อมเพย์: ไม่มีวันที่ในเลขอ้างอิง → เดาเดือนจาก "W.g."', () => {
  const r = parseSlip(`Krungthai
กรุงไทย
โอนเงินสำเร็จ
รหัสอ้างอิง A91f665915b8d46ce
จาก
นาย ทดสอบ *
กรุงไทย
XXX-X-XX000-0
ไปยัง
นาย ผู้รับ ทดสอบ
พร้อมเพย์
XXX-XXXXXXXX-0000
จำนวนเงิน
ค่าธรรมเนียม
วันที่ทำรายการ
500.00 บาท
0.00 บาท
30 W.g. 2569 -11:20`, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-11-30');
  assert.equal(r.time, '11:20');
  assert.equal(r.amount, 500);
  assert.equal(r.counterparty, 'นาย ผู้รับ ทดสอบ');
  assert.equal(r.ref, 'A91f665915b8d46ce');
});

test('กรุงไทย: "29 W.8.2569" + LAWSON → อาหาร/ของใช้', () => {
  const r = parseSlip(`Krungthai
จ่ายบิลสำเร็จ
รหัสอ้างอิง C20261129633321541621
ไปยัง
LAWSON108_P3532 -BUUIC
จำนวนเงิน
ค่าธรรมเนียม
วันที่ทำรายการ
46.00 บาท
0.00 บาท
29 W.8.2569 -21:14`, { now: NOW });
  assert.equal(r.date, '2026-11-29');
  assert.equal(r.amount, 46);
  assert.equal(r.category, 'อาหาร/ของใช้');
});

test('หน้าจอ QR รับเงิน (ไม่ใช่สลิป) → ok=false', () => {
  const r = parseSlip(`THAI QR PAYMENT
Prompt Pay
สแกน QR เพื่อจ่าย
ชื่อ: นาย ทดสอบ
เลขที่อ้างอิง: 004999103071386`, { now: NOW });
  assert.equal(r.ok, false);
});

// ---- โอนให้ตัวเอง (ชื่อสมมติ) ----
test('โอนให้ตัวเอง: คำนำหน้า + ช่องว่างต่างกัน', () => {
  const r = parseSlip(`Krungthai
โอนเงินสำเร็จ
รหัสอ้างอิง A1234567890ab
ไปยัง
นายสมชาย  ใจดี
ไทยพาณิชย์
จำนวนเงิน
2,000.00 บาท
30 W.a.2569 - 09:00`, { ownerNames: ['สมชาย ใจดี'], now: NOW });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
  assert.equal(r.category, 'โอนระหว่างบัญชี');
});

test('โอนให้ตัวเอง: นามสกุลถูกปิดบางส่วน "ใ***"', () => {
  const r = parseSlip(`โอนเงินสำเร็จ
ไปยัง
นาย สมชาย ใ***
จำนวนเงิน 500.00 บาท
30 พ.ย. 69 10:00`, { ownerNames: ['สมชาย ใจดี'], now: NOW });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
});

test('คนอื่นชื่อต้นเหมือนกันแต่นามสกุลต่าง → ยังเป็นรายจ่าย', () => {
  const r = parseSlip(`โอนเงินสำเร็จ
ไปยัง
นาย สมชาย รักดี
จำนวนเงิน 500.00 บาท
30 พ.ย. 69 10:00`, { ownerNames: ['สมชาย ใจดี'], now: NOW });
  assert.equal(r.type, 'รายจ่าย');
});

test('กรุงไทย → ผู้รับ "ทรูมันนี่" = เติมเงินตัวเอง, บัญชีต้นทางกรุงไทย', () => {
  const r = parseSlip(`Krungthai
กรุงไทย
เติมเงินสำเร็จ
รหัสอ้างอิง mKTB7910351039
จาก
นาย ทดสอบ *
กรุงไทย
XXX-X-XX000-0
ไปยัง
ทรูมันนี่
จำนวนเงิน
100.00 บาท
ค่าธรรมเนียม 0.00 บาท
24 W.a.2569 - 10:00`, { now: NOW });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
  assert.equal(r.account, 'กรุงไทย 0000');
  assert.equal(r.amount, 100);
});

test('OCR อ่าน "ต.ค." เป็น "0.A." → 31 ต.ค.', () => {
  const r = parseSlip(`Krungthai
โอนเงินสำเร็จ
รหัสอ้างอิง A97e28ec5496c406e
ไปยัง
นาย ผู้รับ ทดสอบ
จำนวนเงิน
ค่าธรรมเนียม
วันที่ทำรายการ
50.00 บาท
0.00 บาท
31 0.A. 2569 - 09:13`, { now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.date, '2026-10-31');
  assert.equal(r.amount, 50);
});

test('แยกบัญชีต้นทางจากเลขท้าย (ไม่สับกับบัญชีผู้รับพร้อมเพย์)', () => {
  const base = (acct) => `Krungthai
โอนเงินสำเร็จ
รหัสอ้างอิง A1${acct}
จาก
นาย ทดสอบ *
กรุงไทย
${acct}
ไปยัง
นาย ผู้รับ ทดสอบ
พร้อมเพย์
XXX-XXXXXXXX-7435
จำนวนเงิน
10.00 บาท
30 W.a.2569 - 15:00`;
  assert.equal(parseSlip(base('XXX-X-XX391-5'), { now: NOW }).account, 'กรุงไทย 3915');
  assert.equal(parseSlip(base('XXX-X-XX040-6'), { now: NOW }).account, 'กรุงไทย 0406');
  assert.equal(parseSlip(base('XXX-X-XX326-3'), { now: NOW }).account, 'กรุงไทย 3263');
});

test('TrueMoney ไม่มีเลขบัญชี → ชื่อบัญชีคงเดิม', () => {
  const r = parseSlip(`TrueMoney
ชำระเงินสำเร็จ
฿45.00
ร้านค้า: ร้านทดสอบ
15/11/2569 12:01`, {});
  assert.equal(r.account, 'TrueMoney');
});

// ---- รายรับ: คนอื่นโอนเข้าบัญชีเรา (ชื่อสมมติ) ----
const incomingSlip = (from, toAcct) => `SCB
โอนเงินสำเร็จ
รหัสอ้างอิง 202611301530XYZ
จาก
${from}
ไทยพาณิชย์
XXX-X-X1234-X
ไปยัง
นาย สมชาย ใจดี
กรุงไทย
${toAcct}
จำนวนเงิน
1,500.00 บาท
30 พ.ย. 69 15:30`;

test('คนอื่นโอนเข้า → รายรับ, คู่รายการ = ผู้โอน, บัญชี = บัญชีรับของเรา', () => {
  const r = parseSlip(incomingSlip('นาย มานะ ขยันดี', 'XXX-X-XX391-5'), { ownerNames: ['สมชาย ใจดี'], now: NOW });
  assert.equal(r.ok, true);
  assert.equal(r.type, 'รายรับ');
  assert.equal(r.counterparty, 'นาย มานะ ขยันดี');
  assert.equal(r.category, 'รายรับอื่นๆ');
  assert.equal(r.account, 'กรุงไทย 3915');
  assert.equal(r.amount, 1500);
});

test('เราโอนจากอีกบัญชีเข้าบัญชีตัวเอง → ยังเป็นโอนระหว่างบัญชี', () => {
  const r = parseSlip(incomingSlip('นาย สมชาย ใ* **', 'XXX-X-XX391-5'), { ownerNames: ['สมชาย ใจดี'], now: NOW });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
});

test('ผู้โอนเป็นเราแต่ OCR อ่านนามสกุลที่ถูกปิดเพี้ยน "(***", "[***", "1***" → ยังเป็นโอนระหว่างบัญชี', () => {
  for (const masked of ['นายสมชาย (***', 'นาย สมชาย [***', 'นายสมชาย 1***', 'นาย สมชาย ใ* **']) {
    const r = parseSlip(incomingSlip(masked, 'XXX-X-XX391-5'), { ownerNames: ['สมชาย ใจดี'], now: NOW });
    assert.equal(r.type, 'โอนระหว่างบัญชี', masked);
  }
});

test('ผู้โอนชื่อต้นเหมือนเราแต่นามสกุลขึ้นต้นต่าง ("ร***") → รายรับ', () => {
  const r = parseSlip(incomingSlip('นาย สมชาย ร***', 'XXX-X-XX391-5'), { ownerNames: ['สมชาย ใจดี'], now: NOW });
  assert.equal(r.type, 'รายรับ');
});

test('รับผ่านพร้อมเพย์เบอร์ → บัญชีตามตารางพร้อมเพย์', () => {
  const r = parseSlip(`Krungthai
โอนเงินสำเร็จ
รหัสอ้างอิง Af466d02f052a4dde
จาก
มานะ ข* * *
กรุงไทย
XXX-X-XX508-0
ไปยัง
นายสมชาย ใจดี
พร้อมเพย์
XXX XXX 2244
จำนวนเงิน
ค่าธรรมเนียม
วันที่ทำรายการ
140.00 บาท
0.00 บาท
21 W.g. 2569 - 23:57`, { ownerNames: ['สมชาย ใจดี'], promptpay: { '2244': 'กรุงไทย 0406' }, now: NOW });
  assert.equal(r.type, 'รายรับ');
  assert.equal(r.account, 'กรุงไทย 0406');
  assert.equal(r.counterparty, 'มานะ ข* * *');
});

test('ไม่มีคำว่า "ไปยัง": ใช้ชื่อที่สองเป็นผู้รับ (ข้อความจาก OCR ในแอป)', () => {
  const r = parseSlip(`โอนเงินสำเร็จ
1 ธ.ค. 2569 - 12:45
น.ส. ใจดี มาก
กรุงไทย
XXX-X-XX391-5
น.ส. สิริพร คนซื่อ
ไทยพาณิชย์
XXX-X-XX567-8
จำนวนเงิน 85.00 บาท
ค่าธรรมเนียม 0.00 บาท
รหัสอ้างอิง 2026120112455521`, { rules: RULES });
  assert.equal(r.ok, true);
  assert.equal(r.amount, 85);
  assert.equal(r.counterparty, 'น.ส. สิริพร คนซื่อ');
  assert.equal(r.account, 'กรุงไทย 3915');
  assert.equal(r.type, 'รายจ่าย');
});

// ข้อความจาก Tesseract (OCR ในแอป) ของสลิปกรุงไทยจริง — เปลี่ยนชื่อ/เลขแล้ว
test('OCR ในแอป: ขยะจากไอคอนหน้า "ไปยัง" และหน้าชื่อผู้โอน', () => {
  const r = parseSlip(`๕ โอนเงินสำเรือ เขทล
รหัสอฮ้างอิง Alef1e91d8d494c5c ว
SY นายสมชาย ttt
กรุงไทย
XXX-X-XX123-4
-| ไปยัง
น.ส. ASWS คนดี
พร้อมเพย์
XXX XXX 1111
จำนวนเงิน 40.00 บาท
ค่าธรรมเนียม 0.00 บาท
วันที่ทำรายการ 02 ธ.ค. 2569 - 09:21`, { rules: RULES });
  assert.equal(r.ok, true);
  assert.equal(r.amount, 40);
  assert.equal(r.date, '2026-12-02');
  assert.equal(r.time, '09:21');
  assert.equal(r.counterparty, 'น.ส. ASWS คนดี');
  assert.equal(r.account, 'กรุงไทย 1234');
  assert.equal(r.type, 'รายจ่าย');
});

test('OCR ไทยล้วน: ขยะภาษาไทยหน้า "ไปยัง"', () => {
  const r = parseSlip(`- ” นายสมชาย เ***
กรุงไทย
เ= ไปยัง
น.ส. ศีรีพร คนดี
พร้อมเพย์
จำนวนเงิน 40.00 บาท
วันที่ทำรายการ 02 ธ.ค. 2569 - 09:21`, { rules: RULES });
  assert.equal(r.counterparty, 'น.ส. ศีรีพร คนดี');
});

test('โอนเข้าบัญชีตัวเอง: เป็นโอนระหว่างบัญชี พร้อมบัญชีปลายทาง', () => {
  const r = parseSlip(`โอนเงินสำเร็จ
รหัสอ้างอิง A1b2c3d4e5f6
จาก
นาย สมชาย ใจดี
กรุงไทย
XXX-X-XX391-5
ไปยัง
นาย สมชาย ใจดี
กรุงไทย
XXX-X-XX040-6
จำนวนเงิน 500.00 บาท
วันที่ทำรายการ 02 ธ.ค. 2569 - 10:00`, { rules: RULES, ownerNames: ['สมชาย ใจดี'] });
  assert.equal(r.type, 'โอนระหว่างบัญชี');
  assert.equal(r.account, 'กรุงไทย 3915');
  assert.equal(r.toAccount, 'กรุงไทย 0406');
});

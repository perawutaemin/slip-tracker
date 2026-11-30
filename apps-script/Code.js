/**
 * Code.js — Web App รับข้อความ OCR จาก iOS Shortcuts แล้วบันทึกลง Google Sheets
 * ฟรีทั้งหมด: Apps Script + Sheets + (สำรอง) Drive OCR
 */

var SHEETS = {
  TX: 'Transactions',
  CAT: 'Categories',
  UNPARSED: 'Unparsed',
  SUMMARY: 'Summary'
};

var TX_HEADERS = ['วันที่', 'เวลา', 'ประเภท', 'จำนวนเงิน', 'คู่รายการ', 'หมวดหมู่', 'บัญชี', 'เลขอ้างอิง', 'Key', 'บันทึกเมื่อ', 'ข้อความ OCR'];
var KEY_COL = 9; // คอลัมน์ I

var DEFAULT_RULES = [
  ['7-eleven', 'อาหาร/ของใช้'], ['เซเว่น', 'อาหาร/ของใช้'], ['lotus', 'อาหาร/ของใช้'], ['โลตัส', 'อาหาร/ของใช้'],
  ['big c', 'อาหาร/ของใช้'], ['บิ๊กซี', 'อาหาร/ของใช้'], ['makro', 'อาหาร/ของใช้'], ['แม็คโคร', 'อาหาร/ของใช้'],
  ['grab', 'เดินทาง/เดลิเวอรี'], ['lineman', 'เดินทาง/เดลิเวอรี'], ['bolt', 'เดินทาง'], ['bts', 'เดินทาง'], ['mrt', 'เดินทาง'],
  ['ptt', 'น้ำมัน'], ['ปตท', 'น้ำมัน'], ['bangchak', 'น้ำมัน'], ['บางจาก', 'น้ำมัน'], ['shell', 'น้ำมัน'],
  ['shopee', 'ช้อปปิ้ง'], ['lazada', 'ช้อปปิ้ง'],
  ['การไฟฟ้า', 'ค่าน้ำค่าไฟ'], ['การประปา', 'ค่าน้ำค่าไฟ'], ['ais', 'โทรศัพท์/เน็ต'], ['true move', 'โทรศัพท์/เน็ต'], ['dtac', 'โทรศัพท์/เน็ต'],
  ['netflix', 'บันเทิง'], ['spotify', 'บันเทิง'], ['youtube', 'บันเทิง']
];

// ---------- ตั้งค่าครั้งแรก: รัน setup() หนึ่งครั้งจาก Apps Script editor ----------
function setup() {
  var props = PropertiesService.getScriptProperties();
  var ss;
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create('รายรับรายจ่าย (อัตโนมัติ)');
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  ss.setSpreadsheetTimeZone('Asia/Bangkok');

  var tx = ensureSheet_(ss, SHEETS.TX, TX_HEADERS);
  tx.getRange('A:A').setNumberFormat('yyyy-mm-dd');
  tx.getRange('D:D').setNumberFormat('#,##0.00');
  tx.hideColumns(KEY_COL);

  var cat = ensureSheet_(ss, SHEETS.CAT, ['คำค้น (ไม่สนตัวพิมพ์เล็ก/ใหญ่)', 'หมวดหมู่']);
  if (cat.getLastRow() < 2) cat.getRange(2, 1, DEFAULT_RULES.length, 2).setValues(DEFAULT_RULES);

  ensureSheet_(ss, SHEETS.UNPARSED, ['ได้รับเมื่อ', 'บัญชี (hint)', 'ขาดข้อมูล', 'ข้อความ OCR']);

  var sum = ensureSheet_(ss, SHEETS.SUMMARY, []);
  sum.getRange('A1').setValue('รายรับ / รายจ่าย รายเดือน');
  sum.getRange('A2').setFormula(
    "=IFERROR(QUERY(Transactions!A2:D,\"select year(A), month(A)+1, sum(D) where A is not null and C <> 'โอนระหว่างบัญชี' " +
    "group by year(A), month(A)+1 pivot C label year(A) 'ปี', month(A)+1 'เดือน'\",0),\"ยังไม่มีข้อมูล\")");
  sum.getRange('H1').setValue('รายจ่ายรายเดือนแยกหมวด');
  sum.getRange('H2').setFormula(
    "=IFERROR(QUERY(Transactions!A2:F,\"select year(A), month(A)+1, sum(D) where A is not null and C = 'รายจ่าย' " +
    "group by year(A), month(A)+1 pivot F label year(A) 'ปี', month(A)+1 'เดือน'\",0),\"ยังไม่มีข้อมูล\")");

  var defaultSheet = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่น1');
  if (defaultSheet && ss.getSheets().length > 1) ss.deleteSheet(defaultSheet);

  if (!props.getProperty('API_TOKEN')) props.setProperty('API_TOKEN', Utilities.getUuid());

  Logger.log('Spreadsheet: ' + ss.getUrl());
  Logger.log('API_TOKEN (ใส่ใน iOS Shortcut): ' + props.getProperty('API_TOKEN'));
  Logger.log('ถ้าอยากให้ตรวจจับการโอนเข้าบัญชีตัวเอง ให้ตั้ง Script Property OWNER_NAMES เช่น "พีรวุฒิ,PEERAWUT"');
}

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (headers.length && sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

// ---------- Web App ----------
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    if (!body.token || body.token !== props.getProperty('API_TOKEN')) {
      return json_({ ok: false, error: 'unauthorized' });
    }
    var text = body.text || '';
    if (!text.trim() && body.image) text = ocrImage_(body.image);
    if (!text.trim()) return json_({ ok: false, error: 'empty text' });

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      return json_(ingest_(text, String(body.source || '').toLowerCase()));
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json_({ ok: true, service: 'slip-tracker' });
}

function ingest_(text, source) {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID'));
  var rules = readRules_(ss);
  var owners = String(props.getProperty('OWNER_NAMES') || '').split(',').map(function (s) { return s.trim(); });

  var r = parseSlip(text, { source: source, rules: rules, ownerNames: owners });

  if (!r.ok) {
    ss.getSheetByName(SHEETS.UNPARSED).appendRow([new Date(), source, r.missing.join(','), text]);
    return { ok: false, status: 'unparsed', missing: r.missing };
  }

  var key = r.ref ? r.account + '|' + r.ref : [r.account, r.date, r.time, r.amount].join('|');
  var tx = ss.getSheetByName(SHEETS.TX);
  var last = tx.getLastRow();
  if (last >= 2) {
    var keys = tx.getRange(2, KEY_COL, last - 1, 1).getValues();
    for (var i = 0; i < keys.length; i++) {
      if (keys[i][0] === key) return { ok: true, status: 'duplicate', key: key };
    }
  }

  var p = r.date.split('-');
  tx.appendRow([
    new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])),
    r.time, r.type, r.amount, r.counterparty, r.category, r.account, r.ref, key, new Date(), text
  ]);
  return { ok: true, status: 'saved', type: r.type, amount: r.amount, category: r.category, date: r.date };
}

function readRules_(ss) {
  var sh = ss.getSheetByName(SHEETS.CAT);
  if (!sh || sh.getLastRow() < 2) return DEFAULT_RULES;
  return sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().filter(function (r) { return r[0]; });
}

/** OCR สำรองด้วย Google Drive (ฟรี) — ใช้เมื่อ Shortcut ส่งรูป base64 มาแทนข้อความ */
function ocrImage_(base64) {
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', 'slip.jpg');
  var file = Drive.Files.create(
    { name: 'slip-ocr-' + Date.now(), mimeType: 'application/vnd.google-apps.document' },
    blob,
    { ocrLanguage: 'th' }
  );
  try {
    return DocumentApp.openById(file.id).getBody().getText();
  } finally {
    Drive.Files.remove(file.id);
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** ทดสอบใน editor: แก้ข้อความแล้วกด Run */
function testIngest() {
  Logger.log(JSON.stringify(ingest_('โอนเงินสำเร็จ\n30 พ.ย. 69 12:34\nไปยัง\nร้าน 7-Eleven\nจำนวนเงิน\n120.00 บาท\nรหัสอ้างอิง 2026113012345', 'ktb')));
}

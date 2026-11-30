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
  // เก็บเวลา / เลขอ้างอิง / key เป็นข้อความ (กัน Sheets แปลงเป็นเวลาหรือตัวเลขจนเลขอ้างอิงยาวๆ เพี้ยน)
  tx.getRange('B:B').setNumberFormat('@');
  tx.getRange('H:I').setNumberFormat('@');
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
  Logger.log('ถ้าอยากให้ตรวจจับการโอนเข้าบัญชีตัวเอง ให้ตั้ง Script Property OWNER_NAMES เช่น "สมชาย ใจดี,SOMCHAI JAIDEE"');
  appLink();
}

var APP_URL = 'https://perawutaemin.github.io/slip-tracker/';

/** พิมพ์ลิงก์เชื่อมต่อแอปแบบแตะครั้งเดียว (ส่งลิงก์นี้เข้า iPhone แล้วเปิดใน Safari) */
function appLink() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('WEBAPP_URL') || ScriptApp.getService().getUrl() || '';
  if (!/\/exec$/.test(url)) {
    Logger.log('ยังไม่รู้ Web App URL — ตั้ง Script Property WEBAPP_URL เป็น URL ที่ลงท้าย /exec แล้วรัน appLink() อีกครั้ง');
    return;
  }
  Logger.log('ลิงก์เชื่อมต่อแอป (อย่าแชร์ให้คนอื่น): ' + APP_URL + '#url=' + encodeURIComponent(url) +
    '&token=' + encodeURIComponent(props.getProperty('API_TOKEN')));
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
/** ห่อ handlePost_ เพื่อจดบันทึกสั้นๆ 30 คำขอล่าสุด (สถานะ + ความยาวข้อความ ไม่เก็บเนื้อหา) */
function doPost(e) {
  var out = handlePost_(e);
  invalidateList_();
  try {
    var res = JSON.parse(out.getContent());
    var body = {};
    try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) { /* ignore */ }
    var props = PropertiesService.getScriptProperties();
    var log = JSON.parse(props.getProperty('RECENT_REQS') || '[]');
    log.unshift({
      at: Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss'),
      action: body.action || 'ingest',
      textLen: String(body.text || '').length,
      tokenLen: String(body.token || '').length,
      status: res.status || res.error || (res.ok ? 'ok' : 'fail')
    });
    props.setProperty('RECENT_REQS', JSON.stringify(log.slice(0, 30)));
  } catch (x) { /* logging must never break the request */ }
  return out;
}

function handlePost_(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    if (!body.token || body.token !== props.getProperty('API_TOKEN')) {
      return json_({ ok: false, error: 'unauthorized' });
    }
    var action = body.action || 'ingest';
    var text = '';
    if (action === 'ingest') {
      text = body.text || '';
      if (!text.trim() && body.image) text = ocrImage_(body.image);
      if (!text.trim()) return json_({ ok: false, error: 'empty text' });
    }

    var lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (action === 'ingest' && body.batch) {
        var onlyYm = body.month === 'current' ? Utilities.formatDate(new Date(), TZ, 'yyyy-MM') : '';
        return json_(ingestBatch_(text, String(body.source || '').toLowerCase(), onlyYm));
      }
      if (action === 'ingest') return json_(ingest_(text, String(body.source || '').toLowerCase()));
      if (action === 'renameCategory') return json_(renameCategory_(body.from, body.to));
      if (action === 'reclassifyOwners') return json_(reclassifyOwners_());
      if (action === 'reassignAccounts') return json_(reassignAccounts_());
      if (action === 'addCategory') return json_(addCategory_(body.name));
      if (action === 'deleteCategory') return json_(deleteCategory_(body.name));
      if (action === 'setPromptpay') {
        // {last4: '2244', account: 'กรุงไทย 0406'}  (account ว่าง = ลบ)
        var props3 = PropertiesService.getScriptProperties();
        var pm = JSON.parse(props3.getProperty('PROMPTPAY_MAP') || '{}');
        var l4 = String(body.last4 || '').replace(/\D/g, '').slice(-4);
        if (l4.length !== 4) return json_({ ok: false, error: 'last4 must be 4 digits' });
        if (body.account) pm[l4] = String(body.account); else delete pm[l4];
        props3.setProperty('PROMPTPAY_MAP', JSON.stringify(pm));
        return json_({ ok: true, promptpay: pm });
      }
      if (action === 'setAlias') {
        var props2 = PropertiesService.getScriptProperties();
        var al = JSON.parse(props2.getProperty('ACCOUNT_ALIASES') || '{}');
        var acct = String(body.account || '').trim();
        if (!acct) return json_({ ok: false, error: 'missing account' });
        var alias = String(body.alias || '').trim();
        if (alias && alias !== acct) al[acct] = alias; else delete al[acct];
        props2.setProperty('ACCOUNT_ALIASES', JSON.stringify(al));
        return json_({ ok: true, aliases: al });
      }
      if (action === 'setOwners') {
        var names = String(body.names || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean).join(',');
        PropertiesService.getScriptProperties().setProperty('OWNER_NAMES', names);
        return json_({ ok: true, owners: names });
      }
      if (action === 'add') return json_(addManual_(body));
      if (action === 'update') return json_(updateTx_(body));
      if (action === 'delete') return json_(deleteTx_(body));
      if (action === 'reprocess') return json_(reprocessUnparsed_());
      if (action === 'setBudget') return json_(setKeyValue_(SHEETS.BUDGETS, BUDGET_HEADERS, body.category, body.amount));
      if (action === 'setWallet') return json_(setKeyValue_(SHEETS.WALLETS, WALLET_HEADERS, body.name, body.opening));
      return json_({ ok: false, error: 'unknown action' });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

/** GET ?token=...&action=list → รายการทั้งหมด + รายชื่อหมวด (ให้แอป React ใช้) */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.action !== 'list' && p.action !== 'unparsed' && p.action !== 'detail') return json_({ ok: true, service: 'slip-tracker' });
  if (!p.token || p.token !== PropertiesService.getScriptProperties().getProperty('API_TOKEN')) {
    return json_({ ok: false, error: 'unauthorized' });
  }
  var cache = CacheService.getScriptCache();
  if (p.action === 'list') {
    var hit = cache.get(LIST_CACHE_KEY);
    if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  }
  var ss = openSs_();
  if (p.action === 'detail') {
    // ข้อความ OCR เต็มของรายการเดียว (ไว้ตรวจว่าตัวอ่านเข้าใจถูกไหม)
    var txs = ss.getSheetByName(SHEETS.TX);
    var rowN = findRow_(txs, p.key);
    if (rowN < 0) return json_({ ok: false, error: 'not found' });
    var v = txs.getRange(rowN, 1, 1, 11).getValues()[0];
    return json_({ ok: true, key: p.key, account: v[6], type: v[2], amount: v[3], text: String(v[10]) });
  }
  if (p.action === 'unparsed') {
    // 20 แถวล่าสุดในแท็บ Unparsed (ไว้ปรับตัวอ่านสลิป)
    var u = ss.getSheetByName(SHEETS.UNPARSED);
    var n = u.getLastRow() - 1;
    var rows = n > 0 ? u.getRange(Math.max(2, n - 18), 1, Math.min(n, 20), 4).getValues() : [];
    return json_({ ok: true, count: Math.max(0, n),
      recent: JSON.parse(PropertiesService.getScriptProperties().getProperty('RECENT_REQS') || '[]'),
      rows: rows.map(function (r) {
      return { at: fmtCell_(r[0], 'yyyy-MM-dd HH:mm'), source: r[1], missing: r[2], text: String(r[3]) };
    }) });
  }
  var payload = JSON.stringify({
    ok: true,
    transactions: listTx_(ss),
    categories: listCategories_(ss),
    budgets: readKeyValues_(ss, SHEETS.BUDGETS, BUDGET_HEADERS),
    wallets: readKeyValues_(ss, SHEETS.WALLETS, WALLET_HEADERS),
    owners: String(PropertiesService.getScriptProperties().getProperty('OWNER_NAMES') || ''),
    aliases: JSON.parse(PropertiesService.getScriptProperties().getProperty('ACCOUNT_ALIASES') || '{}')
  });
  if (payload.length < 95000) cache.put(LIST_CACHE_KEY, payload, 21600); // แคช 6 ชม. (ล้างทุกครั้งที่มีการแก้)
  return ContentService.createTextOutput(payload).setMimeType(ContentService.MimeType.JSON);
}

var LIST_CACHE_KEY = 'list_v1';
function invalidateList_() {
  try { CacheService.getScriptCache().remove(LIST_CACHE_KEY); } catch (e) { /* ignore */ }
}

// ---------- งบประมาณ / กระเป๋าเงิน (ชีตแบบ key → ตัวเลข) ----------
SHEETS.BUDGETS = 'Budgets';
SHEETS.WALLETS = 'Wallets';
var BUDGET_HEADERS = ['หมวดหมู่ (หรือ "ทั้งหมด")', 'งบต่อเดือน'];
var WALLET_HEADERS = ['ชื่อบัญชี', 'ยอดยกมา'];

function readKeyValues_(ss, name, headers) {
  var sh = ensureSheet_(ss, name, headers);
  var out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(function (r) {
    if (String(r[0]).trim()) out[String(r[0]).trim()] = Number(r[1]) || 0;
  });
  return out;
}

/** ตั้งค่า key → number; value ว่าง/null = ลบ */
function setKeyValue_(name, headers, key, value) {
  key = String(key || '').trim();
  if (!key) return { ok: false, error: 'missing name' };
  var remove = value === null || value === undefined || value === '';
  var num = Number(value);
  if (!remove && !isFinite(num)) return { ok: false, error: 'invalid number' };
  var sh = ensureSheet_(openSs_(), name, headers);
  var last = sh.getLastRow();
  var keys = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues() : [];
  for (var i = 0; i < keys.length; i++) {
    if (String(keys[i][0]).trim() === key) {
      if (remove) sh.deleteRow(i + 2);
      else sh.getRange(i + 2, 2).setValue(num);
      return { ok: true };
    }
  }
  if (!remove) sh.appendRow([key, num]);
  return { ok: true };
}

// ---------- API สำหรับแอป ----------
var TZ = 'Asia/Bangkok';

function openSs_() {
  return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID'));
}

function fmtCell_(v, pattern) {
  return v instanceof Date ? Utilities.formatDate(v, TZ, pattern) : String(v || '');
}

function listTx_(ss) {
  var sh = ss.getSheetByName(SHEETS.TX);
  var last = sh.getLastRow();
  if (last < 2) return [];
  if (!sh.getRange(1, NOTE_COL).getValue()) sh.getRange(1, NOTE_COL).setValue('หมายเหตุ').setFontWeight('bold');
  return sh.getRange(2, 1, last - 1, NOTE_COL).getValues()
    .filter(function (r) { return r[0] && r[KEY_COL - 1]; })
    .map(function (r) {
      return {
        date: fmtCell_(r[0], 'yyyy-MM-dd'),
        time: fmtCell_(r[1], 'HH:mm'),
        type: r[2],
        amount: Number(r[3]) || 0,
        counterparty: String(r[4] || ''),
        category: String(r[5] || ''),
        account: String(r[6] || ''),
        ref: String(r[7] || ''),
        key: String(r[KEY_COL - 1]),
        note: String(r[NOTE_COL - 1] || '')
      };
    });
}

function listCategories_(ss) {
  var seen = {};
  var out = [];
  readRules_(ss).forEach(function (r) {
    var c = String(r[1] || '').trim();
    if (c && !seen[c]) { seen[c] = true; out.push(c); }
  });
  catSet_('CUSTOM_CATEGORIES').concat(['อื่นๆ', 'โอนระหว่างบัญชี', 'เงินเดือน', 'รายรับอื่นๆ']).forEach(function (c) {
    if (!seen[c]) { seen[c] = true; out.push(c); }
  });
  var hidden = catSet_('HIDDEN_CATEGORIES');
  return out.filter(function (c) { return hidden.indexOf(c) < 0; });
}

var NOTE_COL = 12; // L: หมายเหตุ
var PROTECTED_CATS = ['อื่นๆ', 'โอนระหว่างบัญชี', 'รายรับอื่นๆ'];

function catSet_(prop) {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(prop) || '[]'); } catch (e) { return []; }
}
function saveCatSet_(prop, arr) {
  PropertiesService.getScriptProperties().setProperty(prop, JSON.stringify(arr));
}

function addCategory_(name) {
  name = String(name || '').trim();
  if (!name) return { ok: false, error: 'missing name' };
  var custom = catSet_('CUSTOM_CATEGORIES');
  if (custom.indexOf(name) < 0) custom.push(name);
  saveCatSet_('CUSTOM_CATEGORIES', custom);
  saveCatSet_('HIDDEN_CATEGORIES', catSet_('HIDDEN_CATEGORIES').filter(function (c) { return c !== name; }));
  return { ok: true };
}

/** ลบหมวด: ซ่อนจากรายการ + ย้ายรายการที่ใช้หมวดนี้ไป "อื่นๆ" */
function deleteCategory_(name) {
  name = String(name || '').trim();
  if (!name || PROTECTED_CATS.indexOf(name) >= 0) return { ok: false, error: 'cannot delete this category' };
  var hidden = catSet_('HIDDEN_CATEGORIES');
  if (hidden.indexOf(name) < 0) hidden.push(name);
  saveCatSet_('HIDDEN_CATEGORIES', hidden);
  saveCatSet_('CUSTOM_CATEGORIES', catSet_('CUSTOM_CATEGORIES').filter(function (c) { return c !== name; }));
  var moved = renameCategory_(name, 'อื่นๆ').changed || 0;
  return { ok: true, moved: moved };
}

function findRow_(sh, key) {
  var last = sh.getLastRow();
  if (last < 2 || !key) return -1;
  var keys = sh.getRange(2, KEY_COL, last - 1, 1).getValues();
  for (var i = 0; i < keys.length; i++) if (String(keys[i][0]) === String(key)) return i + 2;
  return -1;
}

var TYPES = ['รายจ่าย', 'รายรับ', 'โอนระหว่างบัญชี'];

/** บันทึกเอง เช่น จ่ายเงินสด: {date:'2026-11-30', time, type, amount, counterparty, category, account} */
function addManual_(b) {
  var amount = Number(b.amount);
  if (!(amount > 0)) return { ok: false, error: 'invalid amount' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date || ''))) return { ok: false, error: 'invalid date' };
  var type = TYPES.indexOf(b.type) >= 0 ? b.type : 'รายจ่าย';
  var p = b.date.split('-');
  var key = 'manual|' + Utilities.getUuid();
  openSs_().getSheetByName(SHEETS.TX).appendRow([
    new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])),
    String(b.time || ''), type, amount, String(b.counterparty || ''), String(b.category || 'อื่นๆ'),
    String(b.account || 'เงินสด'), '', key, new Date(), '', String(b.note || '')
  ]);
  return { ok: true, status: 'saved', key: key };
}

/** แก้ไข: {key, category?, type?, counterparty?, amount?} */
function updateTx_(b) {
  var sh = openSs_().getSheetByName(SHEETS.TX);
  var row = findRow_(sh, b.key);
  if (row < 0) return { ok: false, error: 'not found' };
  if (b.type !== undefined) {
    if (TYPES.indexOf(b.type) < 0) return { ok: false, error: 'invalid type' };
    sh.getRange(row, 3).setValue(b.type);
  }
  if (b.amount !== undefined) {
    var a = Number(b.amount);
    if (!(a > 0)) return { ok: false, error: 'invalid amount' };
    sh.getRange(row, 4).setValue(a);
  }
  if (b.counterparty !== undefined) sh.getRange(row, 5).setValue(String(b.counterparty));
  if (b.category !== undefined) sh.getRange(row, 6).setValue(String(b.category));
  if (b.account !== undefined) sh.getRange(row, 7).setValue(String(b.account));
  if (b.note !== undefined) sh.getRange(row, NOTE_COL).setValue(String(b.note));
  if (b.date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(b.date))) return { ok: false, error: 'invalid date' };
    var p = b.date.split('-');
    sh.getRange(row, 1).setValue(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])));
  }
  return { ok: true, status: 'updated' };
}

function deleteTx_(b) {
  var sh = openSs_().getSheetByName(SHEETS.TX);
  var row = findRow_(sh, b.key);
  if (row < 0) return { ok: false, error: 'not found' };
  sh.deleteRow(row);
  return { ok: true, status: 'deleted' };
}

var BATCH_SEP = '###SLIP###';

/** หลายสลิปในคำขอเดียว (Shortcut รวมข้อความ OCR คั่นด้วย ###SLIP###) */
function ingestBatch_(text, source, onlyYm) {
  var parts = String(text).split(BATCH_SEP).map(function (t) { return t.trim(); }).filter(Boolean);
  var tally = { saved: 0, duplicate: 0, unparsed: 0, ignored: 0, old: 0 };
  var ctx = null;
  parts.forEach(function (t) {
    if (!/\d[\d,]*\.\d{2}/.test(t)) { tally.ignored++; return; } // รูปทั่วไป: ข้ามเร็ว
    ctx = ctx || ingestCtx_();
    var r = ingest_(t, source, false, onlyYm, ctx);
    if (tally[r.status] !== undefined) tally[r.status]++;
  });
  var msg = tally.saved > 0 ? 'บันทึกใหม่ ' + tally.saved + ' รายการ' : 'ไม่มีสลิปใหม่';
  if (tally.duplicate) msg += ' · มีอยู่แล้ว ' + tally.duplicate;
  if (tally.unparsed) msg += ' · อ่านไม่ออก ' + tally.unparsed;
  if (tally.old) msg += ' · ข้ามสลิปเดือนก่อน ' + tally.old;
  msg += ' (ตรวจ ' + parts.length + ' รูป)';
  return { ok: true, status: 'batch', total: parts.length, saved: tally.saved, duplicate: tally.duplicate,
    unparsed: tally.unparsed, ignored: tally.ignored, old: tally.old, message: msg };
}

/** รายการเดิมที่โอนให้ตัวเอง / เติม TrueMoney → โอนระหว่างบัญชี (และแก้บัญชีต้นทางที่เดาผิด) */
function reclassifyOwners_() {
  var owners = String(PropertiesService.getScriptProperties().getProperty('OWNER_NAMES') || '').split(',');
  var sh = openSs_().getSheetByName(SHEETS.TX);
  var last = sh.getLastRow();
  if (last < 2) return { ok: true, changed: 0, accountFixed: 0 };
  var rng = sh.getRange(2, 1, last - 1, 11); // A..K
  var vals = rng.getValues();
  var n = 0, fixed = 0;
  var income = 0;
  vals.forEach(function (r) {
    var cp = String(r[4]);
    var topup = isTopUp_(cp);
    // อ่านข้อความสลิปเดิมใหม่: โอนเข้าจากคนอื่น = รายรับ, เราโอนให้ตัวเอง = โอนระหว่างบัญชี
    if (r[10]) {
      var p = parseSlip(String(r[10]), { ownerNames: owners,
        promptpay: JSON.parse(PropertiesService.getScriptProperties().getProperty('PROMPTPAY_MAP') || '{}') });
      var ownerRelated = p.type === 'รายรับ' || (p.type === 'โอนระหว่างบัญชี' && r[2] === 'รายรับ');
      if (ownerRelated && r[2] !== p.type && (isOwner_(cp, owners) || r[2] === 'รายรับ')) {
        r[2] = p.type; r[4] = p.counterparty; r[5] = p.category; r[6] = p.account || r[6];
        if (p.type === 'รายรับ') income++;
        n++;
        return;
      }
    }
    if (r[2] !== 'โอนระหว่างบัญชี' && (topup || isOwner_(cp, owners))) {
      r[2] = 'โอนระหว่างบัญชี'; r[5] = 'โอนระหว่างบัญชี'; n++;
    }
    if (topup && r[6] === 'TrueMoney') {
      var src = detectSource_(String(r[10]).split(cp).join(' ') + ' ' + String(r[7]), '');
      if (src !== 'TrueMoney' && src !== 'ไม่ทราบ') { r[6] = src; fixed++; }
    }
  });
  if (n || fixed) {
    sh.getRange(2, 3, last - 1, 5).setValues(vals.map(function (r) { return [r[2], r[3], r[4], r[5], r[6]]; }));
  }
  return { ok: true, changed: n, income: income, accountFixed: fixed };
}

/** รายการเดิมที่บัญชีเป็นแค่ "กรุงไทย" → "กรุงไทย 3915" ตามเลขท้ายบัญชีในข้อความสลิป */
function reassignAccounts_() {
  var sh = openSs_().getSheetByName(SHEETS.TX);
  var last = sh.getLastRow();
  if (last < 2) return { ok: true, changed: 0 };
  var vals = sh.getRange(2, 1, last - 1, 11).getValues(); // A..K
  var n = 0, counts = {};
  vals.forEach(function (r) {
    var acct = String(r[6]);
    if (/\d{4}$/.test(acct) || acct === 'TrueMoney' || acct === 'เงินสด') return;
    var last4 = sourceLast4_(String(r[10]));
    if (!last4) return;
    var base = acct === 'ไม่ทราบ' ? '' : acct;
    if (!base) return;
    var next = base + ' ' + last4;
    var oldKey = String(r[KEY_COL - 1]);
    r[6] = next;
    if (oldKey.indexOf(acct + '|') === 0) r[KEY_COL - 1] = next + oldKey.slice(acct.length);
    counts[next] = (counts[next] || 0) + 1;
    n++;
  });
  if (n) {
    sh.getRange(2, 7, last - 1, 1).setValues(vals.map(function (r) { return [r[6]]; }));
    sh.getRange(2, KEY_COL, last - 1, 1).setValues(vals.map(function (r) { return [r[KEY_COL - 1]]; }));
  }
  return { ok: true, changed: n, accounts: counts };
}

/** เปลี่ยนชื่อหมวดของทุกรายการ เช่น ไม่ระบุ → อื่นๆ */
function renameCategory_(from, to) {
  from = String(from || ''); to = String(to || '');
  if (!from || !to) return { ok: false, error: 'missing from/to' };
  var sh = openSs_().getSheetByName(SHEETS.TX);
  var last = sh.getLastRow();
  if (last < 2) return { ok: true, changed: 0 };
  var rng = sh.getRange(2, 6, last - 1, 1);
  var vals = rng.getValues();
  var n = 0;
  vals.forEach(function (r) { if (String(r[0]) === from) { r[0] = to; n++; } });
  if (n) rng.setValues(vals);
  return { ok: true, changed: n };
}

/** อ่านแท็บ Unparsed ใหม่ด้วยตัวอ่านล่าสุด — ที่อ่านได้ย้ายไป Transactions */
function reprocessUnparsed_() {
  var sh = openSs_().getSheetByName(SHEETS.UNPARSED);
  var last = sh.getLastRow();
  var result = { ok: true, saved: 0, duplicate: 0, removed: 0, still: 0 };
  if (last < 2) return result;
  var rows = sh.getRange(2, 1, last - 1, 4).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    var r = ingest_(String(rows[i][3] || ''), String(rows[i][1] || ''), true);
    if (r.status === 'saved' || r.status === 'duplicate' || r.status === 'ignored') {
      result[r.status === 'ignored' ? 'removed' : r.status]++;
      sh.deleteRow(i + 2);
    } else {
      result.still++;
    }
  }
  return result;
}

/** โหลดของที่ต้องใช้ครั้งเดียว (ใช้ซ้ำได้ทั้ง batch) */
function ingestCtx_() {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID'));
  var tx = ss.getSheetByName(SHEETS.TX);
  var last = tx.getLastRow();
  return {
    ss: ss,
    tx: tx,
    rules: readRules_(ss),
    owners: String(props.getProperty('OWNER_NAMES') || '').split(',').map(function (x) { return x.trim(); }),
    promptpay: JSON.parse(props.getProperty('PROMPTPAY_MAP') || '{}'),
    hidden: JSON.parse(props.getProperty('HIDDEN_CATEGORIES') || '[]'),
    rows: last >= 2 ? tx.getRange(2, 1, last - 1, KEY_COL).getValues() : null // โหลดเมื่อจำเป็น
  };
}

function ingest_(text, source, skipUnparsed, onlyYm, ctx) {
  // ตรวจเร็วก่อน: ข้อความที่ไม่มีตัวเลขเงินเลย ไม่ต้องแตะ Sheet
  if (!/\d[\d,]*\.\d{2}/.test(text)) return { ok: false, status: 'ignored', reason: 'no amount' };
  ctx = ctx || ingestCtx_();

  var r = parseSlip(text, { source: source, rules: ctx.rules, ownerNames: ctx.owners, promptpay: ctx.promptpay });
  if (ctx.hidden && ctx.hidden.indexOf(r.category) >= 0) r.category = 'อื่นๆ';

  if (!r.ok) {
    // ต้องมีทั้ง "ตัวเลขเงิน" และ "คำของสลิป" ถึงจะเก็บไว้ตรวจ (กันภาพหน้าจออีเมล/แชท/QR รับเงิน)
    var slipish = /\d[\d,]*\.\d{2}\s*(บาท|THB)|฿\s*\d/.test(text) &&
      /สำเร็จ|รหัสอ้างอิง|เลขที่รายการ|ค่าธรรมเนียม|successful|reference/i.test(text);
    if (!slipish) return { ok: false, status: 'ignored', reason: 'not a slip' };
    if (!skipUnparsed) ctx.ss.getSheetByName(SHEETS.UNPARSED).appendRow([new Date(), source, r.missing.join(','), text]);
    return { ok: false, status: 'unparsed', missing: r.missing };
  }

  if (onlyYm && r.date.slice(0, 7) !== onlyYm) return { ok: true, status: 'old', date: r.date };

  var key = r.ref ? r.account + '|' + r.ref : [r.account, r.date, r.time, r.amount].join('|');
  var rows = ctx.rows || [];
  // กันซ้ำ: (1) key เดียวกัน (2) วัน+เวลา(นาที)+ยอด+บัญชี ตรงกัน — กรณี OCR อ่านเลขอ้างอิงต่างกัน
  var hm = String(r.time || '').slice(0, 5);
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (String(row[KEY_COL - 1]) === key) return { ok: true, status: 'duplicate', key: key };
    if (hm && Number(row[3]) === Number(r.amount) && String(row[6]) === r.account &&
        fmtCell_(row[0], 'yyyy-MM-dd') === r.date && fmtCell_(row[1], 'HH:mm').slice(0, 5) === hm) {
      return { ok: true, status: 'duplicate', key: String(row[KEY_COL - 1]) };
    }
  }

  var p = r.date.split('-');
  var newRow = [
    new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])),
    r.time, r.type, r.amount, r.counterparty, r.category, r.account, r.ref, key, new Date(), text
  ];
  ctx.tx.appendRow(newRow);
  ctx.rows = rows.concat([newRow.slice(0, KEY_COL)]); // สลิปซ้ำใน batch เดียวกันก็จับได้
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

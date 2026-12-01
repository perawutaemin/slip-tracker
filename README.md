# slip-tracker — รายรับรายจ่ายอัตโนมัติจากสลิป

## แอป (แนะนำ): เก็บข้อมูลในเครื่อง ใช้ได้ทั้ง iPhone และ Android
เปิด https://perawutaemin.github.io/slip-tracker/ แล้ว "เพิ่มไปยังหน้าจอโฮม" — ไม่ต้องมีบัญชี ไม่ต้องตั้ง Google Sheet หรือ token
ข้อมูลของแต่ละคนอยู่ในเครื่องตัวเองเท่านั้น (localStorage)

- **เพิ่มสลิป**: ปุ่ม + → "จากสลิป" เลือกรูปได้หลายใบ แอปอ่านเองในเครื่องด้วย Tesseract.js (ไทย+อังกฤษ) แล้วใช้ตัวอ่านเดียวกับ `apps-script/Parser.js`
- **Android**: แชร์สลิปจากแอปธนาคาร/แกลเลอรีมาที่ "เงินไปไหน" ได้เลย (Web Share Target ผ่าน `app/public/sw.js`)
- **สำรอง/ย้ายเครื่อง**: แท็บบัญชี → สำรองข้อมูล / กู้คืน (ไฟล์ .json) · ใครเคยใช้แบบ Google Sheet กด "ย้ายข้อมูลมาเก็บในเครื่องนี้" ได้

ส่วนด้านล่าง (Apps Script + Google Sheets + Shortcut อัตโนมัติ) เป็นระบบเดิม ยังใช้ได้แต่แอปไม่ได้อ่านจาก Sheet แล้ว

**ฟรีทั้งหมด 100%** ไม่มี API เสียเงิน ไม่ต้องใช้บัตรเครดิต

```
แอปกรุงไทย / บัวหลวง / TrueMoney ──(บันทึกสลิปลงอัลบั้ม)──▶ Photos
        │ ปิดแอป
        ▼
iOS Shortcuts automation ── Extract Text from Image (OCR ในเครื่อง ฟรี) ──▶ POST ข้อความ
        ▼
Google Apps Script Web App ── Parser.js (regex) ── ตัดรายการซ้ำ ──▶ Google Sheets
        ▲
GitHub Actions: เทสต์ parser + clasp deploy อัตโนมัติเมื่อ push main
```

| ส่วนประกอบ | ค่าใช้จ่าย |
|---|---|
| iOS Shortcuts + OCR บน iPhone | ฟรี |
| Google Apps Script / Sheets / Drive OCR (สำรอง) | ฟรี (โควต้าส่วนตัวเกินพอ) |
| GitHub private repo + Actions | ฟรี (ใช้ไม่ถึง 1 นาทีต่อ push) |

## โครงสร้าง
```
apps-script/
  Parser.js        แปลงข้อความ OCR → {date, time, amount, type, counterparty, category, account, ref}
  Code.js          doPost webhook, บันทึก Sheets, ตัดรายการซ้ำ, setup()
  appsscript.json  manifest (Asia/Bangkok, Drive advanced service สำหรับ OCR สำรอง)
tests/             node --test (ไม่ต้องติดตั้งอะไรเพิ่ม)
docs/ios-shortcut.md  วิธีตั้ง Shortcut ทีละขั้น
```

## ติดตั้ง (ครั้งเดียว)

### 1. Apps Script
```bash
npm install                      # ติดตั้ง clasp ในโปรเจกต์ (ไม่ต้อง sudo)
npx clasp login                    # login ด้วย Google account ของคุณ
npx clasp create --type standalone --title "slip-tracker" --rootDir apps-script
npx clasp push
npx clasp open                     # เปิด editor
```
ใน editor:
1. เลือกฟังก์ชัน `setup` → **Run** → อนุญาตสิทธิ์ → ดู **Execution log** จะได้ลิงก์ Spreadsheet และ `API_TOKEN`
2. **Deploy → New deployment → Web app** · Execute as: *Me* · Who has access: *Anyone* → คัดลอก **Web App URL** และ **Deployment ID**
3. (ทางเลือก) Project Settings → Script Properties → เพิ่ม `OWNER_NAMES` = ชื่อ-นามสกุลของคุณตามที่ขึ้นในสลิป (คั่นด้วย `,`) เพื่อให้การโอนเข้าบัญชีตัวเองไม่ถูกนับเป็นรายจ่าย

> "Anyone" คือใครก็เรียก URL ได้ แต่ถ้าไม่มี `API_TOKEN` จะถูกปฏิเสธ — อย่าแชร์ token

### 2. iPhone
ทำตาม [docs/ios-shortcut.md](docs/ios-shortcut.md)

### 3. GitHub auto-deploy (ทางเลือก)
ตั้ง repo secrets (Settings → Secrets and variables → Actions):
| Secret | ค่า |
|---|---|
| `CLASPRC_JSON` | เนื้อหาไฟล์ `~/.clasprc.json` (หลัง `clasp login`) |
| `SCRIPT_ID` | ค่า `scriptId` ใน `.clasp.json` |
| `DEPLOYMENT_ID` | Deployment ID จากขั้นที่ 1.2 |

หลังจากนั้น push ขึ้น `main` → เทสต์ผ่าน → deploy ไปยัง URL เดิมอัตโนมัติ (Shortcut ไม่ต้องแก้)

## ปรับแต่ง
- **หมวดหมู่**: แก้แท็บ `Categories` ใน Sheet ได้เลย (คำค้น → หมวด) ไม่ต้องแก้โค้ด
- **สลิปที่อ่านไม่ออก**: ไปอยู่ในแท็บ `Unparsed` พร้อมข้อความ OCR — คัดลอกมาเพิ่มเป็นเทสต์ใน `tests/` แล้วปรับ regex ใน `Parser.js`
- **สรุป**: แท็บ `Summary` มีตารางรายรับ/รายจ่ายรายเดือน และรายจ่ายแยกหมวด (ใส่กราฟเพิ่มได้จากเมนู Insert → Chart)

## ข้อจำกัด
- **เงินโอนเข้า** ไม่มีสลิป → ยังไม่ถูกบันทึกอัตโนมัติ (แผนต่อไป: นำเข้า Statement PDF รายเดือนที่ขอจากธนาคารได้ฟรี)
- regex ปัจจุบันเขียนจากรูปแบบสลิปทั่วไป ควรเทสต์กับสลิปจริงของคุณ แล้วปรับตาม

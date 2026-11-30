# ตั้งค่า iOS Shortcuts (ฟรี, ประมวลผลในเครื่อง)

ต้องใช้ iOS 17 ขึ้นไป (เพื่อให้ "Extract Text from Image" อ่านภาษาไทยได้)

## 0. เปิดบันทึกสลิปอัตโนมัติในแต่ละแอป
- **Krungthai NEXT**: ตั้งค่า → บันทึกสลิปอัตโนมัติ → เปิด
- **Bualuang mBanking**: ตั้งค่า → บันทึกสลิปลงอัลบั้ม → เปิด
- **TrueMoney**: หลังทำรายการกด "บันทึกสลิป" (หรือเปิดบันทึกอัตโนมัติในตั้งค่า ถ้ามี)

(ชื่อเมนูอาจต่างกันตามเวอร์ชันแอป)

## 1. สร้าง Shortcut ชื่อ `บันทึกสลิป`

| # | Action | ค่า |
|---|--------|-----|
| 1 | **Receive** *Text* input from *Nowhere* | (ค่าที่ได้คือ `ktb` / `bbl` / `tmn`) |
| 2 | **Find Photos** | Filter: *Date Taken* **is in the last** `5` *minutes* · Sort by *Date Taken* · *Latest First* · Limit `5` |
| 3 | **Repeat with Each** item in *Photos* | |
| 4 | &nbsp;&nbsp;**Extract Text from** *Repeat Item* | |
| 5 | &nbsp;&nbsp;**Dictionary** | `token` = *(API_TOKEN จาก setup)* · `source` = *Shortcut Input* · `text` = *Text from Image* |
| 6 | &nbsp;&nbsp;**Get Contents of URL** | URL = *Web App URL* · Method **POST** · Request Body **File** = *Dictionary* (หรือเลือก JSON แล้วใส่ 3 ช่องด้านบน) |
| 7 | End Repeat | |

> ถ้ารูปที่เจอไม่ใช่สลิป (เช่น screenshot ทั่วไป) server จะไม่บันทึกเป็นรายการ แต่เก็บไว้ในแท็บ `Unparsed`
> ส่งรูปเดิมซ้ำได้ไม่มีปัญหา เพราะ server ตัดรายการซ้ำด้วยเลขอ้างอิง

## 2. สร้าง Automation (ทำ 3 อัน)

Shortcuts → Automation → **+** → **App** → เลือกแอป → ติ๊ก **Is Closed** → **Run Immediately** → Next →
Action: **Run Shortcut** `บันทึกสลิป` → แตะช่อง Input แล้วพิมพ์ข้อความ:

| แอป | Input |
|-----|-------|
| Krungthai NEXT | `ktb` |
| Bualuang mBanking | `bbl` |
| TrueMoney | `tmn` |

เพียงเท่านี้ จ่ายเงินเสร็จ ปัดปิดแอป รายการก็จะเข้า Google Sheets เองภายในไม่กี่วินาที

## 3. (ทางเลือก) Shortcut แชร์สลิปเก่าเข้าระบบด้วยมือ
สร้าง Shortcut อีกอันชื่อ `ส่งสลิป` → เปิด *Show in Share Sheet* · รับ *Images* →
Repeat with Each *Shortcut Input* → Extract Text → Dictionary (`source` เว้นว่างไว้ได้) → Get Contents of URL (เหมือนด้านบน)
จากนั้นเลือกสลิปหลายรูปในแอป Photos → แชร์ → `ส่งสลิป`

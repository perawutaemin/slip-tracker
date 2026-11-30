// ข้อมูลตัวอย่าง (สุ่ม) สำหรับลองใช้แอปก่อนต่อกับ Google Sheet จริง
const SHOPS = [
  ['7-Eleven', 'อาหาร/ของใช้', [35, 180]],
  ['ก๋วยเตี๋ยวเรือ', 'อาหาร/ของใช้', [50, 120]],
  ['Grab', 'เดินทาง/เดลิเวอรี', [60, 320]],
  ['LINE MAN', 'เดินทาง/เดลิเวอรี', [90, 260]],
  ['ปตท.', 'น้ำมัน', [400, 1200]],
  ['Shopee', 'ช้อปปิ้ง', [150, 1500]],
  ['BTS', 'เดินทาง', [17, 62]],
  ['Netflix', 'บันเทิง', [419, 419]]
];
const ACCOUNTS = ['กรุงไทย', 'กรุงเทพ', 'TrueMoney'];

function seeded(seed) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function demoData() {
  const rnd = seeded(42);
  const today = new Date();
  const transactions = [];
  let n = 0;
  for (let back = 0; back < 75; back++) {
    const d = new Date(today);
    d.setDate(today.getDate() - back);
    const count = Math.floor(rnd() * 4);
    for (let i = 0; i < count; i++) {
      const [shop, category, [lo, hi]] = SHOPS[Math.floor(rnd() * SHOPS.length)];
      transactions.push({
        date: iso(d),
        time: `${pad(8 + Math.floor(rnd() * 14))}:${pad(Math.floor(rnd() * 60))}`,
        type: 'รายจ่าย',
        amount: Math.round(lo + rnd() * (hi - lo)),
        counterparty: shop,
        category,
        account: ACCOUNTS[Math.floor(rnd() * ACCOUNTS.length)],
        ref: '',
        key: `demo|${n++}`
      });
    }
    if (d.getDate() === 25) {
      transactions.push({
        date: iso(d), time: '09:00', type: 'รายรับ', amount: 25000, counterparty: 'เงินเดือน',
        category: 'เงินเดือน', account: 'กรุงไทย', ref: '', key: `demo|${n++}`
      });
    }
  }
  return {
    ok: true,
    budgets: { 'ทั้งหมด': 15000, 'อาหาร/ของใช้': 4000, 'เดินทาง/เดลิเวอรี': 2500, 'ช้อปปิ้ง': 1500 },
    wallets: { 'กรุงไทย': 32000, 'กรุงเทพ': 12000, 'TrueMoney': 1500, 'เงินสด': 2000 },
    transactions,
    categories: ['อาหาร/ของใช้', 'เดินทาง/เดลิเวอรี', 'เดินทาง', 'น้ำมัน', 'ช้อปปิ้ง', 'บันเทิง',
      'ค่าน้ำค่าไฟ', 'โทรศัพท์/เน็ต', 'ไม่ระบุ', 'โอนระหว่างบัญชี', 'เงินเดือน', 'รายรับอื่นๆ']
  };
}

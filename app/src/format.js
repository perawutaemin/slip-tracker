export const TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
  'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const TH_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.',
  'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

const pad = (n) => String(n).padStart(2, '0');

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
export const nowHM = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const ymOf = (iso) => iso.slice(0, 7);
export const shiftYm = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
export const daysInYm = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};
export const ymLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${TH_MONTHS[m - 1]} ${y + 543}`;
};
export const dayLabel = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (iso === todayISO()) return 'วันนี้';
  const yest = new Date();
  yest.setDate(yest.getDate() - 1);
  if (dt.toDateString() === yest.toDateString()) return 'เมื่อวาน';
  return `${TH_DAYS[dt.getDay()]} ${d} ${TH_MONTHS_SHORT[m - 1]}`;
};

const nf = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 });
export const baht = (n) => (n < 0 ? `−฿${nf.format(-n)}` : `฿${nf.format(n)}`);
export const bahtShort = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : nf0.format(n));

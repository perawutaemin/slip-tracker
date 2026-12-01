// ไอคอน (Lucide — ชุดเดียวกับที่ gluestack-ui ใช้) + สีประจำหมวด (สีตามหมวด ไม่ใช่ตามอันดับ)
import {
  ArrowLeftRight, Banknote, Bike, BookOpen, Clapperboard, Coins, Fuel, HeartPulse, House,
  Lightbulb, Package, ShoppingBag, TrainFront, Utensils, Wifi
} from 'lucide-react';

const META = {
  'อาหาร/ของใช้': [Utensils, '#ff7a00'],
  'อาหาร': [Utensils, '#ff7a00'],
  'เดินทาง/เดลิเวอรี': [Bike, '#1e9bf0'],
  'เดินทาง': [TrainFront, '#1e9bf0'],
  'น้ำมัน': [Fuel, '#8b5cf6'],
  'ช้อปปิ้ง': [ShoppingBag, '#ec4899'],
  'บันเทิง': [Clapperboard, '#16b364'],
  'ค่าน้ำค่าไฟ': [Lightbulb, '#f59e0b'],
  'โทรศัพท์/เน็ต': [Wifi, '#06b6d4'],
  'สุขภาพ': [HeartPulse, '#ef4444'],
  'การศึกษา': [BookOpen, '#6366f1'],
  'ที่พัก': [House, '#f97316'],
  'เงินเดือน': [Banknote, '#008300'],
  'รายรับอื่นๆ': [Coins, '#008300'],
  'โอนระหว่างบัญชี': [ArrowLeftRight, '#898781'],
  'อื่นๆ': [Package, '#14b8a6'],
  'ไม่ระบุ': [Package, '#898781']
};

export function catMeta(name) {
  const m = META[name];
  if (m) return { Icon: m[0], color: m[1] };
  return { Icon: Package, color: '#898781' };
}

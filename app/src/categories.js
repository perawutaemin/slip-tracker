// ไอคอน (Lucide — ชุดเดียวกับที่ gluestack-ui ใช้) + สีประจำหมวด (สีตามหมวด ไม่ใช่ตามอันดับ)
import {
  ArrowLeftRight, Banknote, Bike, BookOpen, Clapperboard, Coins, Fuel, HeartPulse, House,
  Lightbulb, Package, ShoppingBag, TrainFront, Utensils, Wifi
} from 'lucide-react';

const META = {
  'อาหาร/ของใช้': [Utensils, '#eb6834'],
  'อาหาร': [Utensils, '#eb6834'],
  'เดินทาง/เดลิเวอรี': [Bike, '#1baf7a'],
  'เดินทาง': [TrainFront, '#1baf7a'],
  'น้ำมัน': [Fuel, '#e34948'],
  'ช้อปปิ้ง': [ShoppingBag, '#e87ba4'],
  'บันเทิง': [Clapperboard, '#6250d6'],
  'ค่าน้ำค่าไฟ': [Lightbulb, '#eda100'],
  'โทรศัพท์/เน็ต': [Wifi, '#2a78d6'],
  'สุขภาพ': [HeartPulse, '#008300'],
  'การศึกษา': [BookOpen, '#2a78d6'],
  'ที่พัก': [House, '#eda100'],
  'เงินเดือน': [Banknote, '#008300'],
  'รายรับอื่นๆ': [Coins, '#008300'],
  'โอนระหว่างบัญชี': [ArrowLeftRight, '#898781'],
  'อื่นๆ': [Package, '#898781'],
  'ไม่ระบุ': [Package, '#898781']
};

export function catMeta(name) {
  const m = META[name];
  if (m) return { Icon: m[0], color: m[1] };
  return { Icon: Package, color: '#898781' };
}

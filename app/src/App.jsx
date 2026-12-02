import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAll, loadConfig, mutate, saveConfig } from './api.js';
import { exportBackup, importData, listLocal, slipText } from './local.js';
import { takeSharedFiles } from './share.js';
import { CatIcon, CategoryBars, CategoryTiles, DailyChart, Money } from './charts.jsx';
import { BANKS, bankOf, setWalletBanks, WalletLogo } from './logos.jsx';
import { summarize, uploadSlips } from './upload.js';
import {
  ArrowDown, ArrowLeft, ArrowRight, Camera, ChartColumn, Check, ChevronLeft, ChevronRight, CircleCheck, Download, Eye, EyeOff, Globe, OctagonX,
  Pencil, Plus, Receipt, RefreshCw, Search, Target, Trash2, TriangleAlert, Upload, Wallet, X
} from 'lucide-react';
import {
  baht, daysInYm, nowHM, shiftYm, todayISO, ymLabel, ymOf, TH_MONTHS, TH_MONTHS_SHORT
} from './format.js';

const TYPES = ['รายจ่าย', 'รายรับ', 'โอนระหว่างบัญชี'];
const PROTECTED_CATS = ['อื่นๆ', 'โอนระหว่างบัญชี', 'รายรับอื่นๆ'];
const TH_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
const sum = (a) => a.reduce((s, t) => s + t.amount, 0);
const signed = (t) => (t.type === 'รายรับ' ? t.amount : -t.amount);
const isTransfer = (t) => t.type === 'โอนระหว่างบัญชี';

// ลิงก์เชื่อมต่อแบบแตะครั้งเดียว: …/slip-tracker/#url=<webapp>&token=<token>
// (ค่าใน # ไม่ถูกส่งไปที่ server ใดๆ)
function configFromHash() {
  try {
    const p = new URLSearchParams(location.hash.slice(1));
    const url = p.get('url');
    const token = p.get('token');
    if (url && token) {
      const c = { url, token };
      saveConfig(c);
      history.replaceState(null, '', location.pathname + location.search);
      return c;
    }
  } catch { /* ignore */ }
  return null;
}

// ข้อมูลอยู่ในเครื่องของแต่ละคน; การเชื่อมต่อ Google Sheet แบบเดิม (ถ้ามี) ใช้แค่ตอนย้ายข้อมูลเข้าเครื่อง
const LOCAL = { local: true };

export default function App() {
  const [legacy, setLegacy] = useState(() => configFromHash() || loadConfig());
  return <Main cfg={LOCAL} legacy={legacy} forgetLegacy={() => { saveConfig(null); setLegacy(null); }} />;
}

// ================= โครงหลัก + แท็บด้านล่าง =================
// ---- แคชข้อมูลในเครื่อง: เปิดแอปแล้วเห็นทันที ----
const DATA_KEY = 'slip-tracker:data';
function readCache(cfg) {
  if (cfg.local) return { data: listLocal(), at: Date.now() };
  if (cfg.demo) return null;
  try {
    const c = JSON.parse(localStorage.getItem(DATA_KEY));
    return c && c.url === cfg.url ? c : null;
  } catch { return null; }
}
function writeCache(cfg, data) {
  if (cfg.demo || cfg.local) return;
  try { localStorage.setItem(DATA_KEY, JSON.stringify({ url: cfg.url, at: Date.now(), data })); } catch { /* full */ }
}

// อัปเดตหน้าจอทันที (optimistic) ก่อนส่งไป Sheet
function applyLocal(data, action, p) {
  const d = { ...data, transactions: [...(data.transactions || [])], budgets: { ...(data.budgets || {}) }, wallets: { ...(data.wallets || {}) } };
  if (action === 'add') d.transactions.push({ ref: '', ...p, amount: Number(p.amount), key: 'tmp|' + Date.now() });
  else if (action === 'update') d.transactions = d.transactions.map((t) => (t.key === p.key ? { ...t, ...p, amount: p.amount !== undefined ? Number(p.amount) : t.amount } : t));
  else if (action === 'delete') d.transactions = d.transactions.filter((t) => t.key !== p.key);
  else if (action === 'setBudget') { if (p.amount === null) delete d.budgets[p.category]; else d.budgets[p.category] = Number(p.amount); }
  else if (action === 'setOwners') d.owners = p.names;
  else if (action === 'addCategory') d.categories = [...new Set([...(d.categories || []), p.name])];
  else if (action === 'deleteCategory') {
    d.categories = (d.categories || []).filter((c) => c !== p.name);
    d.transactions = d.transactions.map((t) => (t.category === p.name ? { ...t, category: 'อื่นๆ' } : t));
  }
  else if (action === 'setAlias') { d.aliases = { ...(d.aliases || {}) }; if (p.alias) d.aliases[p.account] = p.alias; else delete d.aliases[p.account]; }
  else if (action === 'setWalletBank') { d.walletBanks = { ...(d.walletBanks || {}), [p.name]: p.bank }; }
  else if (action === 'setWallet') { if (p.opening === null) delete d.wallets[p.name]; else d.wallets[p.name] = Number(p.opening); }
  return d;
}

// ดึงลงเพื่อรีเฟรช — ขยับ DOM ตรงๆ (ไม่ setState ทุกครั้งที่นิ้วขยับ) จึงลื่น
function usePullToRefresh(onRefresh, enabled) {
  const ref = useRef(null);
  const st = useRef(null);
  const busy = useRef(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const THRESHOLD = 64;
    const paint = (p) => {
      const el = ref.current;
      if (!el) return;
      el.style.transform = `translateY(${p - 48}px)`;
      el.style.opacity = String(Math.min(1, p / THRESHOLD));
      const icon = el.firstChild;
      if (icon && !busy.current) icon.style.transform = `rotate(${p >= THRESHOLD ? 180 : 0}deg)`;
    };
    const start = (e) => {
      if (busy.current || window.scrollY > 0 || e.touches.length !== 1) return;
      st.current = { y: e.touches[0].clientY, p: 0 };
      if (ref.current) ref.current.style.transition = 'none';
    };
    const move = (e) => {
      if (!st.current) return;
      const d = e.touches[0].clientY - st.current.y;
      if (d <= 0) { st.current.p = 0; paint(0); return; }
      st.current.p = Math.min(120, d * 0.5);
      paint(st.current.p);
    };
    const end = async () => {
      const s0 = st.current;
      st.current = null;
      const el = ref.current;
      if (!s0 || !el) return;
      el.style.transition = 'transform .2s, opacity .2s';
      if (s0.p >= THRESHOLD) {
        busy.current = true;
        el.classList.add('spinning');
        paint(THRESHOLD);
        try { await onRefresh(); } finally {
          busy.current = false;
          el.classList.remove('spinning');
          paint(0);
        }
      } else {
        paint(0);
      }
    };
    window.addEventListener('touchstart', start, { passive: true });
    window.addEventListener('touchmove', move, { passive: true });
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      window.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, [onRefresh, enabled]);
  return ref;
}

function Main({ cfg, legacy, forgetLegacy }) {
  const cached = useMemo(() => readCache(cfg), [cfg]);
  const [data, setDataRaw] = useState(cached?.data || null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('tx');
  const [ym, setYm] = useState(ymOf(todayISO()));
  const [wallet, setWallet] = useState(null); // null = ทุกบัญชี
  const [sheet, setSheet] = useState(null); // {kind:'tx', tx} | {kind:'budget', ...} | {kind:'wallet', ...}
  const [toast, setToast] = useState('');
  const [updatedAt, setUpdatedAt] = useState(cached ? new Date(cached.at) : null);
  const lastFetch = useRef(0);
  const pending = useRef(0);
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(null); // {done,total}
  const [addMenu, setAddMenu] = useState(false); // ปุ่ม + : บันทึกเอง / จากสลิป

  const onPickFiles = (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    ingestFiles(files);
  };
  const ingestFiles = async (files) => {
    if (!files.length) return;
    setUploading({ done: 0, total: files.length });
    try {
      // โหมดในเครื่อง: อ่านเสร็จทีละใบก็โชว์รายการจริงแทนแถว skeleton ทันที
      const t = await uploadSlips(cfg, files, (p) => { setUploading(p); if (cfg.local && p.done) reload(); });
      setToast(summarize(t));
    } catch (ex) {
      setErr('ส่งรูปไม่สำเร็จ: ' + ex.message);
    } finally {
      setUploading(null);
      reload();
    }
  };
  const pickSlips = () => fileRef.current?.click();

  const setData = useCallback((d) => { setDataRaw(d); writeCache(cfg, d); }, [cfg]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(''), 2200);
    return () => clearTimeout(id);
  }, [toast]);

  const reload = useCallback(async () => {
    if (pending.current > 0) return; // รอให้การบันทึกเสร็จก่อน จะได้ไม่ทับของที่เพิ่งแก้
    setLoading(true);
    lastFetch.current = Date.now();
    try {
      const fresh = await fetchAll(cfg);
      if (pending.current === 0) setData(fresh);
      setUpdatedAt(new Date());
      setErr('');
    } catch (ex) {
      setErr(ex.message || 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [cfg, setData]);

  useEffect(() => { reload(); }, [reload]);
  // Android: แชร์สลิปจากแอปธนาคาร/แกลเลอรีเข้าแอป → service worker เก็บรูปไว้ แล้วเปิด ?shared=1
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('shared')) return;
    history.replaceState(null, '', location.pathname);
    takeSharedFiles().then(ingestFiles).catch((ex) => setErr('รับสลิปที่แชร์มาไม่สำเร็จ: ' + ex.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // สลับกลับมาที่แอป → โหลดใหม่เบื้องหลัง (ไม่เกินทุก 20 วินาที)
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && Date.now() - lastFetch.current > 20000 && reload();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [reload]);

  const model = useMemo(() => buildModel(data), [data]);
  const ptrRef = usePullToRefresh(reload, !sheet);

  // บันทึกแบบไม่ต้องรอ: เปลี่ยนหน้าจอก่อน แล้วส่งไป Sheet เบื้องหลัง
  const dataRef = useRef(data);
  dataRef.current = data;
  const save = async (action, payload, opts = {}) => {
    const before = dataRef.current;
    const next = applyLocal(before, action, payload);
    dataRef.current = next; // กันการบันทึกต่อเนื่อง (เช่น เปลี่ยนชื่อ + ปรับยอด) ทับกัน
    setData(next);
    if (!opts.keepSheet) setSheet(null);
    setToast(opts.toast || (action === 'delete' ? 'ลบรายการแล้ว' : action === 'add' ? 'บันทึกรายการแล้ว' : 'บันทึกแล้ว'));
    pending.current++;
    try {
      await mutate(cfg, action, payload);
      pending.current--;
      // add: เอา key จริง · local: การแก้ชื่ออาจไปแก้รายการอื่นที่ชื่อเดียวกันด้วย
      if ((action === 'add' || cfg.local) && pending.current === 0) reload();
    } catch (ex) {
      pending.current--;
      setData(before);
      setErr('บันทึกไม่สำเร็จ: ' + (ex.message || 'ลองใหม่อีกครั้ง'));
    }
  };

  return (
    <div className="app">
      <div className="ptr" ref={ptrRef} aria-hidden="true"><ArrowDown className="ptr-arrow" size={20} strokeWidth={2.5} /><RefreshCw className="ptr-spin" size={19} strokeWidth={2.5} /></div>
      {err && <div className="banner error">{err} <button onClick={reload}>ลองใหม่</button></div>}
      {!data && !err && <HomeSkeleton />}

      {data && tab === 'tx' && (
        <TransactionsTab model={model} ym={ym} setYm={setYm} wallet={wallet} setWallet={setWallet}
          loading={loading} reload={reload} updatedAt={updatedAt} goBudget={() => setTab('budget')}
          onOpen={(tx) => setSheet({ kind: 'tx', tx })} pickSlips={pickSlips}
          pendingSlips={uploading ? Math.max(0, uploading.total - uploading.done) : 0}
          onDelete={(tx) => save('delete', { key: tx.key }).catch((ex) => setErr(ex.message))} />
      )}
      {data && tab === 'report' && <ReportTab model={model} ym={ym} setYm={setYm} wallet={wallet} />}
      {data && tab === 'budget' && (
        <BudgetTab model={model} onEdit={(b) => setSheet({ kind: 'budget', ...b })} />
      )}
      {data && tab === 'wallets' && (
        <WalletsTab model={model} cfg={cfg} legacy={legacy} forgetLegacy={forgetLegacy}
          onImported={(n) => { reload(); setToast(`นำเข้า ${n} รายการ`); }} onSaveOwners={(names) => save('setOwners', { names })}
          onEdit={(w) => setSheet({ kind: 'wallet', ...w })}
          onPick={(w) => { setWallet(w); setTab('tx'); }} />
      )}

      <nav className="tabbar">
        <TabBtn id="tx" cur={tab} set={setTab} Icon={Receipt} label="รายการ" />
        <TabBtn id="report" cur={tab} set={setTab} Icon={ChartColumn} label="รายงาน" />
        <button className={'tab-add' + (addMenu ? ' open' : '')} onClick={() => data && setAddMenu((v) => !v)} aria-label="เพิ่มรายการ" aria-expanded={addMenu}><Plus size={28} strokeWidth={2.5} /></button>
        <TabBtn id="budget" cur={tab} set={setTab} Icon={Target} label="งบประมาณ" />
        <TabBtn id="wallets" cur={tab} set={setTab} Icon={Wallet} label="บัญชี" />
      </nav>

      {addMenu && (
        <div className="add-menu-backdrop" onClick={() => setAddMenu(false)}>
          <div className="add-menu" onClick={(e) => e.stopPropagation()}>
            <button className="dock-pill" onClick={() => { setAddMenu(false); setSheet({ kind: 'tx', tx: null }); }}><Pencil size={18} /> บันทึกเอง</button>
            <button className="dock-pill" onClick={() => { setAddMenu(false); pickSlips(); }}><Camera size={18} /> จากสลิป</button>
          </div>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={onPickFiles} />
      {/* หน้ารายการมีแถว skeleton บอกอยู่แล้ว — การ์ดนี้ไว้ให้เห็นความคืบหน้าตอนอยู่แท็บอื่น */}
      {uploading && tab !== 'tx' && (
        <div className="upload-card" role="status">
          <div className="upload-head">
            <span className="spinner" aria-hidden="true" />
            <b>กำลังอ่านสลิป {uploading.done}/{uploading.total}</b>
          </div>
          <span className="track"><span className="fill" style={{ width: `${uploading.total ? (uploading.done / uploading.total) * 100 : 0}%` }} /></span>
          <span className="muted tiny">ใบละประมาณ 5–10 วินาที · ใช้แอปต่อได้เลย</span>
        </div>
      )}
      {toast && <div className="toast" role="status"><Check size={16} strokeWidth={3} /> {toast}</div>}

      {sheet?.kind === 'tx' && (
        <TxSheet tx={sheet.tx} model={model} defaultWallet={wallet} onClose={() => setSheet(null)} onSave={save}
          onQuiet={(a, p, toast) => save(a, p, { keepSheet: true, toast })} />
      )}
      {sheet?.kind === 'budget' && (
        <BudgetSheet init={sheet} model={model} onClose={() => setSheet(null)} onSave={save} />
      )}
      {sheet?.kind === 'wallet' && (
        <WalletSheet init={sheet} model={model} onClose={() => setSheet(null)} onSave={save} />
      )}
    </div>
  );
}

function TabBtn({ id, cur, set, Icon, label }) {
  return (
    <button className={'tab' + (cur === id ? ' on' : '')} onClick={() => set(id)} aria-current={cur === id ? 'page' : undefined}>
      <Icon className="tab-icon" size={22} strokeWidth={cur === id ? 2.4 : 1.9} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

// ชื่อที่แสดงของบัญชี (ตั้งได้ในแท็บบัญชี) — ข้อมูลจริงยังเป็น "กรุงไทย 3915"
let ALIASES = {};
const label = (acct) => ALIASES[acct] || acct;

function buildModel(data) {
  ALIASES = data?.aliases || {};
  setWalletBanks(data?.walletBanks);
  const tx = data?.transactions || [];
  const openings = data?.wallets || {};
  const names = new Set(Object.keys(openings));
  tx.forEach((t) => { if (t.account) names.add(t.account); if (t.toAccount) names.add(t.toAccount); });
  const wallets = [...names].map((name) => {
    // โอนระหว่างบัญชี: หักจากบัญชีต้นทาง (signed) และเพิ่มเข้าบัญชีปลายทาง
    const net = tx.reduce((s, t) => s + (t.account === name ? signed(t) : 0) + (isTransfer(t) && t.toAccount === name ? t.amount : 0), 0);
    const opening = openings[name] || 0;
    return { name, opening, net, balance: opening + net };
  }).sort((a, b) => b.balance - a.balance);
  return {
    tx,
    wallets,
    walletNames: wallets.map((w) => w.name),
    total: wallets.reduce((s, w) => s + w.balance, 0),
    categories: [...new Set([...(data?.categories || []), ...tx.map((t) => t.category).filter(Boolean)])],
    budgets: data?.budgets || {},
    owners: data?.owners || ''
  };
}

function byCategory(arr) {
  const m = {};
  arr.forEach((t) => { const c = t.category || 'อื่นๆ'; m[c] = (m[c] || 0) + t.amount; });
  return Object.entries(m).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

function monthOf(model, ym, wallet) {
  return model.tx.filter((t) => ymOf(t.date) === ym && (!wallet || t.account === wallet || t.toAccount === wallet));
}

// ================= แท็บ: รายการ =================
// ตัวเลือกเดือนแบบล็อกตำแหน่ง: ‹ เดือน › + แตะชื่อเดือนเพื่อเลือกจากตาราง
function MonthTabs({ ym, setYm }) {
  const [open, setOpen] = useState(false);
  const cur = ymOf(todayISO());
  const isCur = ym === cur;
  const [y, m] = ym.split('-').map(Number);
  const [pickYear, setPickYear] = useState(y);
  useEffect(() => setPickYear(y), [y, open]);
  const sub = isCur ? 'เดือนนี้' : ym === shiftYm(cur, -1) ? 'เดือนที่แล้ว' : '';
  const curY = Number(cur.slice(0, 4));
  return (
    <div className="month-switch">
      <div className="month-bar">
        <button className="month-arrow" onClick={() => setYm(shiftYm(ym, -1))} aria-label="เดือนก่อน"><ChevronLeft size={22} /></button>
        <button className="month-label" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <b>{TH_MONTHS[m - 1]} {y + 543}</b>
          <span className="muted tiny">{sub || 'แตะเพื่อเลือกเดือน'}</span>
        </button>
        <button className="month-arrow" onClick={() => setYm(shiftYm(ym, 1))} disabled={isCur} aria-label="เดือนถัดไป"><ChevronRight size={22} /></button>
      </div>
      {!isCur && <button className="month-today" onClick={() => setYm(cur)}>กลับเดือนนี้</button>}
      {open && (
        <div className="month-pop">
          <div className="month-pop-head">
            <button className="month-arrow" onClick={() => setPickYear((v) => v - 1)} aria-label="ปีก่อน"><ChevronLeft size={20} /></button>
            <b>{pickYear + 543}</b>
            <button className="month-arrow" onClick={() => setPickYear((v) => v + 1)} disabled={pickYear >= curY} aria-label="ปีถัดไป"><ChevronRight size={20} /></button>
          </div>
          <div className="month-grid">
            {TH_MONTHS_SHORT.map((name, idx) => {
              const v = `${pickYear}-${String(idx + 1).padStart(2, '0')}`;
              const future = v > cur;
              return (
                <button key={v} disabled={future} className={(v === ym ? 'on' : '') + (v === cur ? ' now' : '')}
                  onClick={() => { setYm(v); setOpen(false); }}>{name}</button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function WalletPicker({ model, wallet, setWallet }) {
  return (
    <div className="wallet-picker">
      <button className={'wchip' + (!wallet ? ' on' : '')} onClick={() => setWallet(null)}>
        <Globe size={16} aria-hidden="true" /> ทุกบัญชี
      </button>
      {model.walletNames.map((w) => (
        <button key={w} className={'wchip' + (wallet === w ? ' on' : '')} onClick={() => setWallet(w)}>
          <WalletLogo name={w} size={22} /> {label(w)}
        </button>
      ))}
    </div>
  );
}

// ปัดซ้ายเพื่อเผยปุ่ม "ลบ"
function SwipeRow({ children, onDelete }) {
  const [dx, setDx] = useState(0);
  const [busy, setBusy] = useState(false);
  const start = useRef(null);
  const OPEN = -88;
  const down = (e) => { start.current = { x: e.clientX, y: e.clientY, base: dx, moved: false }; };
  const move = (e) => {
    const s0 = start.current;
    if (!s0) return;
    const ddx = e.clientX - s0.x;
    if (!s0.moved && Math.abs(ddx) < 8) return;
    if (!s0.moved && Math.abs(e.clientY - s0.y) > Math.abs(ddx)) { start.current = null; return; }
    if (!s0.moved) { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    s0.moved = true;
    setDx(Math.max(-120, Math.min(0, s0.base + ddx)));
  };
  const up = () => {
    const s0 = start.current;
    start.current = null;
    if (s0?.moved) setDx((v) => (v < OPEN / 2 ? OPEN : 0));
  };
  const clickCapture = (e) => {
    if (dx !== 0) { e.stopPropagation(); e.preventDefault(); setDx(0); }
  };
  return (
    <li className="swipe">
      <button className="swipe-del" onClick={async () => { setBusy(true); try { await onDelete(); } finally { setBusy(false); setDx(0); } }}
        tabIndex={dx ? 0 : -1} aria-label="ลบรายการ">{busy ? '…' : <><Trash2 size={18} /><span>ลบ</span></>}</button>
      <div className="swipe-body" style={{ transform: `translateX(${dx}px)`, transition: start.current ? 'none' : 'transform .2s' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClickCapture={clickCapture}>
        {children}
      </div>
    </li>
  );
}

// ---- Skeleton: กล่องเทาวิบวับจองที่ไว้ระหว่างรอข้อมูล ----
function TxSkeleton({ rows = 3, label }) {
  return (
    <section className="card day" aria-busy="true" aria-label={label || 'กำลังโหลด'}>
      {label && <div className="day-head skel-head"><span className="spinner" aria-hidden="true" /><span className="muted small">{label}</span></div>}
      <ul>
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="tx skel-row" aria-hidden="true">
            <span className="skel skel-circle" />
            <span className="tx-main"><span className="skel skel-line" style={{ width: `${62 - i * 7}%` }} /><span className="skel skel-line short" /></span>
            <span className="skel skel-amt" />
          </li>
        ))}
      </ul>
    </section>
  );
}

function HomeSkeleton() {
  return (
    <div aria-busy="true" aria-label="กำลังโหลด">
      <div className="home-head"><span className="skel skel-line short" /><span className="skel skel-balance" /></div>
      <div className="skel skel-block" />
      <div className="tiles skel-tiles"><span className="skel skel-tile" /><span className="skel skel-tile" /></div>
      <TxSkeleton rows={4} />
    </div>
  );
}

function TransactionsTab({ model, ym, setYm, wallet, setWallet, loading, reload, updatedAt, goBudget, onOpen, onDelete, pickSlips, pendingSlips = 0 }) {
  const [q, setQ] = useState('');
  const all = monthOf(model, ym, wallet);
  const needle = q.trim().toLowerCase();
  const list = needle
    ? all.filter((t) => [t.counterparty, t.category, t.account, label(t.account), String(t.amount)].join(' ').toLowerCase().includes(needle))
    : all;
  const outflow = sum(all.filter((t) => t.type === 'รายจ่าย'));
  const inflow = sum(all.filter((t) => t.type === 'รายรับ'));
  const balance = wallet ? model.wallets.find((w) => w.name === wallet)?.balance ?? 0 : model.total;
  const isCur = ym === ymOf(todayISO());
  const today = sum(all.filter((t) => t.type === 'รายจ่าย' && t.date === todayISO()));
  const budget = !wallet && isCur ? model.budgets['ทั้งหมด'] : 0;
  const st = budget ? budgetStatus(outflow, budget) : null;
  const [hide, setHide] = useState(() => { try { return localStorage.getItem('slip-tracker:hide') === '1'; } catch { return false; } });
  const toggleHide = () => setHide((h) => { try { localStorage.setItem('slip-tracker:hide', h ? '0' : '1'); } catch { /* ignore */ } return !h; });

  const groups = [];
  list.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).forEach((t) => {
    const g = groups[groups.length - 1];
    if (g && g.date === t.date) g.items.push(t);
    else groups.push({ date: t.date, items: [t] });
  });

  return (
    <>
      <header className="home-head">
        <div className="home-top">
          <span className="muted small">
            {wallet ? <><WalletLogo name={wallet} size={16} /> {label(wallet)}</> : 'ยอดเงินทุกบัญชี'}
          </span>
          <button className="circle-btn" onClick={toggleHide} aria-label={hide ? 'แสดงยอดเงิน' : 'ซ่อนยอดเงิน'}>
            {hide ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>
        <div className={'balance-num' + (balance < 0 ? ' neg' : '')}><Money v={balance} hide={hide} /></div>
        {updatedAt && <div className="muted tiny">อัปเดต {updatedAt.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.</div>}
      </header>

      <WalletPicker model={model} wallet={wallet} setWallet={setWallet} />

      <section className="card glance">
        {isCur && (
          <div className="glance-item">
            <span className="muted small">วันนี้ใช้ไป</span>
            <b>{baht(today)}</b>
          </div>
        )}
        <div className="glance-item">
          <span className="muted small">{isCur ? 'เดือนนี้ใช้ไป' : `ใช้ไปใน${ymLabel(ym)}`}</span>
          <b className="neg">{baht(outflow)}</b>
        </div>
        <div className="glance-item">
          <span className="muted small">{isCur ? 'เดือนนี้รับ' : `รับใน${ymLabel(ym)}`}</span>
          <b className="pos">{baht(inflow)}</b>
        </div>
        {budget > 0 && (
          <button className="glance-budget" onClick={goBudget}>
            <span className="track"><span className={'fill ' + st.cls} style={{ width: `${Math.min(100, Math.max(1.5, (outflow / budget) * 100))}%` }} /></span>
            <span className="small">
              {outflow > budget ? <b className="neg">เกินงบ {baht(outflow - budget)}</b> : <>เหลืองบ <b>{baht(budget - outflow)}</b></>}
              <span className="muted"> จาก {baht(budget)}</span><ChevronRight size={14} className="muted" />
            </span>
          </button>
        )}
      </section>

      <CategoryTiles rows={byCategory(all.filter((t) => t.type === 'รายจ่าย'))} onPick={setQ} />

      <MonthTabs ym={ym} setYm={setYm} />

      <div className="search">
        <Search size={18} className="search-icon" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาร้าน หมวด หรือจำนวนเงิน"
          enterKeyHint="search" onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        {q && <button onClick={() => setQ('')} aria-label="ล้าง"><X size={18} /></button>}
      </div>

      {pendingSlips > 0 && <TxSkeleton rows={Math.min(pendingSlips, 5)} label={`กำลังอ่านสลิป · เหลือ ${pendingSlips} ใบ`} />}

      {!groups.length && !pendingSlips && (
        <div className="empty">
          <div className="empty-icon" aria-hidden="true">{needle ? <Search size={40} /> : <Receipt size={40} />}</div>
          <p>{needle ? `ไม่พบ “${q}”` : `ยังไม่มีรายการใน${ymLabel(ym)}`}</p>
          {!needle && <p className="muted small">กดปุ่ม + แล้วเลือก “จากสลิป” แอปจะอ่านสลิปให้เอง<br />Android: แชร์สลิปจากแอปธนาคารมาที่ “เงินไปไหน” ได้เลย</p>}
          {!needle && <button className="btn primary with-icon" onClick={pickSlips}><Camera size={18} /> เลือกสลิปจากรูปภาพ</button>}
        </div>
      )}

      {groups.map((g) => {
        const [y, m, d] = g.date.split('-').map(Number);
        const dow = new Date(y, m - 1, d).getDay();
        // ยอดสุทธิของวัน (รับ − จ่าย) ไม่นับโอนระหว่างบัญชีตัวเอง
        const dayNet = sum(g.items.filter((t) => t.type === 'รายรับ')) - sum(g.items.filter((t) => t.type === 'รายจ่าย'));
        return (
          <section key={g.date} className="card day">
            <div className="day-head">
              <span className="day-num">{d}</span>
              <span className="day-meta">
                <span>{g.date === todayISO() ? 'วันนี้' : `วัน${TH_DAYS[dow]}`}</span>
                <span className="muted small">{TH_MONTHS[m - 1]} {y + 543}</span>
              </span>
              <b className={'day-total ' + (dayNet > 0 ? 'pos' : '')}>{dayNet > 0 ? '+' : dayNet < 0 ? '−' : ''}{baht(Math.abs(dayNet))}</b>
            </div>
            <ul>
              {g.items.map((t) => (
                <SwipeRow key={t.key} onDelete={() => onDelete(t)}>
                  <button className="tx" onClick={() => onOpen(t)}>
                    <CatIcon name={t.type === 'โอนระหว่างบัญชี' ? 'โอนระหว่างบัญชี' : t.category} />
                    <span className="tx-main">
                      <span className="tx-name">{isTransfer(t) && t.toAccount ? `โอนไป ${label(t.toAccount)}` : t.counterparty || t.note || t.category || 'อื่นๆ'}</span>
                      <span className="tx-sub">
                        {!wallet && <WalletLogo name={t.account} size={14} />}
                        {[t.counterparty ? (t.note ? `${t.category}: ${t.note}` : t.category) : (t.note ? t.category : null), wallet ? null : label(t.account), t.time].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className={'tx-amt ' + (t.type === 'รายรับ' ? 'pos' : t.type === 'รายจ่าย' ? 'neg' : 'muted')}>
                      {t.type === 'รายรับ' ? '+' : t.type === 'รายจ่าย' ? '−' : ''}{baht(t.amount)}
                    </span>
                  </button>
                </SwipeRow>
              ))}
            </ul>
          </section>
        );
      })}
      {groups.length > 0 && <p className="muted tiny center">ปัดรายการไปทางซ้ายเพื่อลบ</p>}
    </>
  );
}

// ================= แท็บ: รายงาน =================
function ReportTab({ model, ym, setYm, wallet }) {
  const [catFilter, setCatFilter] = useState(null);
  const list = monthOf(model, ym, wallet);
  const expense = list.filter((t) => t.type === 'รายจ่าย');
  const income = list.filter((t) => t.type === 'รายรับ');
  const exp = sum(expense);
  const inc = sum(income);
  const days = daysInYm(ym);
  const perDay = (arr) => {
    const d = Array(days).fill(0);
    arr.forEach((t) => { d[Number(t.date.slice(8, 10)) - 1] += t.amount; });
    return d;
  };
  const cur = ymOf(todayISO());
  const isCur = ym === cur;
  const elapsed = isCur ? Number(todayISO().slice(8, 10)) : days;
  const filtered = catFilter ? expense.filter((t) => (t.category || 'อื่นๆ') === catFilter) : [];

  return (
    <>
      <header className="page-head left">
        <h1>วิเคราะห์รายรับรายจ่าย</h1>
      </header>
      {wallet && <p className="muted small center">เฉพาะบัญชี {label(wallet)}</p>}

      <section className="card">
        <div className="month-nav">
          <b>{ymLabel(ym)}</b>
          <span>
            <button className="icon-btn" onClick={() => setYm(shiftYm(ym, -1))} aria-label="เดือนก่อน"><ArrowLeft size={22} /></button>
            <button className="icon-btn" onClick={() => setYm(shiftYm(ym, 1))} disabled={isCur} aria-label="เดือนถัดไป"><ArrowRight size={22} /></button>
          </span>
        </div>
        <div className="hero-num"><Money v={exp} /> <span className="hero-unit">ใช้ไป</span></div>
        <div className="stats">
          <div><span className="muted">รายรับ</span><b className="pos">{baht(inc)}</b></div>
          <div><span className="muted">คงเหลือ</span><b className={inc - exp < 0 ? 'neg' : 'pos'}>{inc - exp < 0 ? '−' : '+'}{baht(Math.abs(inc - exp))}</b></div>
          <div><span className="muted">จ่ายเฉลี่ย/วัน</span><b>{baht(Math.round(exp / Math.max(1, elapsed)))}</b></div>
        </div>
      </section>

      <section className="card">
        <h2>รายรับ–รายจ่ายรายวัน</h2>
        <DailyChart ym={ym} todayDay={isCur ? elapsed : null} series={[
          { key: 'inc', label: 'รายรับ', values: perDay(income) },
          { key: 'exp', label: 'รายจ่าย', values: perDay(expense) }
        ]} />
      </section>

      <section className="card">
        <h2>รายจ่ายตามหมวด</h2>
        <CategoryBars rows={byCategory(expense)} total={exp} active={catFilter} onPick={setCatFilter} />
        {catFilter && (
          <ul className="mini-list">
            {filtered.sort((a, b) => b.amount - a.amount).slice(0, 8).map((t) => (
              <li key={t.key}><span>{t.counterparty || '—'} <span className="muted small">{Number(t.date.slice(8))} {TH_MONTHS_SHORT[Number(t.date.slice(5, 7)) - 1]}</span></span><b>{baht(t.amount)}</b></li>
            ))}
          </ul>
        )}
      </section>

      {income.length > 0 && (
        <section className="card">
          <h2>รายรับตามหมวด</h2>
          <CategoryBars rows={byCategory(income)} total={inc} active={null} onPick={() => {}} />
        </section>
      )}
    </>
  );
}

// ================= แท็บ: งบประมาณ =================
function budgetStatus(spent, budget) {
  const pct = budget > 0 ? spent / budget : 0;
  if (pct >= 1) return { cls: 'critical', label: 'เกินงบ', Icon: OctagonX };
  if (pct >= 0.8) return { cls: 'warning', label: 'ใกล้เต็ม', Icon: TriangleAlert };
  return { cls: 'good', label: 'ปกติ', Icon: CircleCheck };
}

function BudgetTab({ model, onEdit }) {
  const ym = ymOf(todayISO());
  const expense = monthOf(model, ym, null).filter((t) => t.type === 'รายจ่าย');
  const spentBy = {};
  expense.forEach((t) => { const c = t.category || 'อื่นๆ'; spentBy[c] = (spentBy[c] || 0) + t.amount; });
  const totalSpent = sum(expense);
  const daysLeft = daysInYm(ym) - Number(todayISO().slice(8, 10)) + 1;
  const entries = Object.entries(model.budgets).filter(([k]) => k !== 'ทั้งหมด');
  const total = model.budgets['ทั้งหมด'];

  return (
    <>
      <header className="page-head"><h1>งบประมาณ · {ymLabel(ym)}</h1></header>

      {total ? (
        <BudgetCard name="ทั้งหมด" total budget={total} spent={totalSpent} daysLeft={daysLeft} big
          onClick={() => onEdit({ category: 'ทั้งหมด', amount: total })} />
      ) : (
        <button className="card add-card" onClick={() => onEdit({ category: 'ทั้งหมด', amount: '' })}>
          <Target size={18} /> ตั้งงบรวมต่อเดือน
        </button>
      )}

      {entries.map(([cat, b]) => (
        <BudgetCard key={cat} name={cat} budget={b} spent={spentBy[cat] || 0} daysLeft={daysLeft}
          onClick={() => onEdit({ category: cat, amount: b })} />
      ))}

      <button className="btn ghost wide with-icon" onClick={() => onEdit({ category: '', amount: '' })}><Plus size={18} /> เพิ่มงบรายหมวด</button>
    </>
  );
}

function BudgetCard({ name, total, budget, spent, daysLeft, big, onClick }) {
  const left = budget - spent;
  const st = budgetStatus(spent, budget);
  const pct = Math.min(100, (spent / budget) * 100);
  return (
    <button className={'card budget' + (big ? ' big' : '')} onClick={onClick}>
      <div className="budget-head">
        {total ? <span className="cat-icon" style={{ width: 40, height: 40, color: 'var(--series)', background: 'var(--wash)' }}><Target size={20} /></span> : <CatIcon name={name} />}
        <span className="tx-main">
          <span className="tx-name">{name === 'ทั้งหมด' ? 'งบรวมทั้งเดือน' : name}</span>
          <span className="tx-sub">งบ {baht(budget)}</span>
        </span>
        <span className="budget-left">
          <b className={left < 0 ? 'neg' : ''}>{left < 0 ? `เกิน ${baht(-left)}` : `เหลือ ${baht(left)}`}</b>
          <span className={'status ' + st.cls}><st.Icon size={12} strokeWidth={2.5} aria-hidden="true" /> {st.label}</span>
        </span>
      </div>
      <span className="track thick"><span className={'fill ' + st.cls} style={{ width: `${Math.max(1.5, pct)}%` }} /></span>
      <div className="budget-foot muted small">
        <span>ใช้ไป {baht(spent)} ({Math.round((spent / budget) * 100)}%)</span>
        {left > 0 && <span>ใช้ได้วันละ {baht(Math.floor(left / daysLeft))}</span>}
      </div>
    </button>
  );
}

// ================= แท็บ: บัญชี =================
function WalletsTab({ model, cfg, legacy, forgetLegacy, onImported, onEdit, onPick, onSaveOwners }) {
  return (
    <>
      <header className="page-head"><h1>บัญชีของฉัน</h1></header>
      <section className="card">
        <div className="muted small">ยอดรวมทุกบัญชี</div>
        <div className={'hero-num' + (model.total < 0 ? ' neg' : '')}>{baht(model.total)}</div>
      </section>
      <section className="card tight">
        <ul>
          {model.wallets.map((w) => (
            <li key={w.name} className="wallet-row">
              <button className="tx" onClick={() => onPick(w.name)}>
                <WalletLogo name={w.name} size={40} />
                <span className="tx-main">
                  <span className="tx-name">{label(w.name)}</span>
                  <span className="tx-sub">{label(w.name) !== w.name ? w.name : 'แตะเพื่อดูรายการ'}</span>
                </span>
                <b className={'tx-amt' + (w.balance < 0 ? ' neg' : '')}>{baht(w.balance)}</b>
              </button>
              <button className="icon-btn" onClick={() => onEdit({ name: w.name, balance: w.balance, net: w.net, isNew: false })} aria-label={`แก้ไข ${label(w.name)}`}><Pencil size={17} /></button>
            </li>
          ))}
        </ul>
      </section>
      <button className="btn ghost wide with-icon" onClick={() => onEdit({ name: '', balance: '', net: 0, isNew: true })}><Plus size={18} /> เพิ่มบัญชี / กระเป๋าเงิน</button>

      <OwnerCard owners={model.owners} onSave={(names) => onSaveOwners(names)} demo={cfg.demo} />

      <DataCard legacy={legacy} forgetLegacy={forgetLegacy} onImported={onImported} />
    </>
  );
}

// ================= ชื่อเจ้าของ (จับการโอนให้ตัวเอง) =================
function OwnerCard({ owners, onSave, demo }) {
  const [v, setV] = useState(owners);
  useEffect(() => setV(owners), [owners]);
  const dirty = v.trim() !== String(owners || '').trim();
  return (
    <section className="card">
      <h2>ชื่อของฉัน</h2>
      <p className="muted small">โอนเงินไปชื่อนี้ = ย้ายเงินระหว่างบัญชีตัวเอง ไม่นับเป็นรายจ่าย (หลายชื่อคั่นด้วย ,)</p>
      <div className="owner-row">
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="ชื่อ นามสกุล" disabled={demo} />
        <button className="btn primary small-btn" disabled={!dirty || demo} onClick={() => onSave(v.trim())}>บันทึก</button>
      </div>
    </section>
  );
}

// ================= ติดตั้ง iOS Shortcuts =================
// ================= ข้อมูลในเครื่อง: สำรอง / กู้คืน / ย้ายจาก Google Sheet =================
async function saveFile(name, text) {
  const file = new File([text], name, { type: 'application/json' });
  // มือถือ: เปิดแผ่นแชร์ให้เลือก "บันทึกลงไฟล์" / Drive / LINE ได้
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function DataCard({ legacy, forgetLegacy, onImported }) {
  const fileIn = useRef(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const restore = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { onImported(importData(JSON.parse(await f.text()))); setMsg(''); }
    catch { setMsg('ไฟล์นี้ไม่ใช่ไฟล์สำรองของแอป'); }
  };
  const migrate = async () => {
    setBusy(true);
    setMsg('');
    try { onImported(importData(await fetchAll(legacy))); forgetLegacy(); }
    catch (ex) { setMsg('ย้ายไม่สำเร็จ: ' + ex.message); }
    finally { setBusy(false); }
  };

  return (
    <section className="card">
      <h2>ข้อมูลของฉัน</h2>
      <p className="muted small">ข้อมูลเก็บอยู่ในเครื่องนี้เท่านั้น ไม่มีใครเห็น ถ้าลบแอปหรือล้างข้อมูลเบราว์เซอร์จะหายไป — สำรองไว้เป็นระยะ หรือใช้ย้ายไปเครื่องใหม่</p>
      {legacy?.url && (
        <div className="tip">
          มีข้อมูลเดิมใน Google Sheet
          <button className="btn primary wide with-icon" onClick={migrate} disabled={busy}><Download size={18} /> {busy ? 'กำลังย้าย…' : 'ย้ายข้อมูลมาเก็บในเครื่องนี้'}</button>
        </div>
      )}
      <div className="row2">
        <button className="btn ghost with-icon" onClick={() => saveFile(`เงินไปไหน-สำรอง-${todayISO()}.json`, exportBackup())}><Download size={18} /> สำรองข้อมูล</button>
        <button className="btn ghost with-icon" onClick={() => fileIn.current?.click()}><Upload size={18} /> กู้คืน</button>
      </div>
      <input ref={fileIn} type="file" accept="application/json,.json" hidden onChange={restore} />
      {msg && <p className="error">{msg}</p>}
    </section>
  );
}

// ================= แผ่นเพิ่ม/แก้ไขรายการ =================
// บัญชีที่ใช้ล่าสุด (เดาให้ตอนเพิ่มรายการเอง)
function lastUsedAccount(model) {
  const t = model.tx.slice().sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))[0];
  return t?.account || model.walletNames[0];
}

function TxSheet({ tx, model, defaultWallet, onClose, onSave, onQuiet }) {
  const isNew = !tx;
  const [f, setF] = useState(() => tx
    ? { ...tx, amount: String(tx.amount) }
    : { date: todayISO(), time: nowHM(), type: 'รายจ่าย', amount: '', counterparty: '', category: 'อื่นๆ',
        account: defaultWallet || lastUsedAccount(model) || 'เงินสด' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const [showAllCats, setShowAllCats] = useState(false);
  const [customCat, setCustomCat] = useState(null); // null = ปิด, string = กำลังพิมพ์
  const [manage, setManage] = useState(false);
  const [confirmCat, setConfirmCat] = useState(null);
  const addCat = () => {
    const name = (customCat || '').trim();
    if (!name) return;
    setF((prev) => ({ ...prev, category: name }));
    setCustomCat(null);
    if (!model.categories.includes(name)) onQuiet('addCategory', { name }, `เพิ่มหมวด ${name} แล้ว`);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const run = async (action, payload) => {
    setBusy(true);
    setErr('');
    try { await onSave(action, payload); } catch (ex) { setErr(ex.message); setBusy(false); }
  };

  const submit = (e) => {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!(amount > 0)) return setErr('กรอกจำนวนเงิน');
    const transfer = f.type === 'โอนระหว่างบัญชี';
    if (transfer && !f.toAccount) return setErr('เลือกบัญชีที่โอนไป');
    if (transfer && f.toAccount === f.account) return setErr('บัญชีต้นทางกับปลายทางต้องไม่ใช่บัญชีเดียวกัน');
    const toAccount = transfer ? f.toAccount : '';
    const category = transfer ? 'โอนระหว่างบัญชี' : f.category;
    if (isNew) run('add', { ...f, amount, toAccount, category });
    else run('update', { key: tx.key, type: f.type, amount, counterparty: f.counterparty, category, account: f.account, toAccount, date: f.date, note: f.note || '' });
  };

  const incomeCats = ['เงินเดือน', 'รายรับอื่นๆ'];
  const pool = model.categories.filter((c) => (f.type === 'รายรับ' ? incomeCats.includes(c) || c === 'อื่นๆ' : !incomeCats.includes(c)));
  // หมวดที่ใช้บ่อยขึ้นก่อน
  const freq = {};
  model.tx.forEach((t) => { freq[t.category] = (freq[t.category] || 0) + 1; });
  const ranked = (pool.includes(f.category) ? pool : [f.category, ...pool]).slice().sort((a, b) => (freq[b] || 0) - (freq[a] || 0));
  const cats = showAllCats ? ranked : ranked.slice(0, 8);
  if (!cats.includes(f.category)) cats[cats.length - 1] = f.category;
  const wallets = model.walletNames.includes(f.account) ? model.walletNames : [f.account, ...model.walletNames];
  if (!wallets.includes('เงินสด')) wallets.push('เงินสด');
  const isXfer = f.type === 'โอนระหว่างบัญชี';
  const toOptions = wallets.filter((w) => w !== f.account);

  return (
    <Sheet onClose={onClose} title={isNew ? 'เพิ่มรายการ' : 'แก้ไขรายการ'} busy={busy} onSubmit={submit}>
      <div className="seg">
        {TYPES.map((t) => (
          <button type="button" key={t} className={f.type === t ? 'on' : ''} onClick={() => setF({ ...f, type: t, category: t === 'รายรับ' ? 'รายรับอื่นๆ' : t === 'โอนระหว่างบัญชี' ? 'โอนระหว่างบัญชี' : f.category })}>{t}</button>
        ))}
      </div>
      <label className="amount-field">
        <span>฿</span>
        <input value={f.amount} onChange={set('amount')} inputMode="decimal" placeholder="0" />
      </label>

      {!isXfer && (<>
      <div className="field-label row-between">
        <span>หมวดหมู่</span>
        <button type="button" className="link small" onClick={() => { setManage((v) => !v); setConfirmCat(null); }}>
          {manage ? 'เสร็จ' : 'ลบหมวด'}
        </button>
      </div>
      <div className="cat-grid">
        {cats.map((c) => {
          const locked = PROTECTED_CATS.includes(c);
          return (
            <button type="button" key={c}
              className={'cat-pick' + (f.category === c && !manage ? ' on' : '') + (manage && !locked ? ' removable' : '') + (manage && locked ? ' locked' : '')}
              onClick={() => (manage ? !locked && setConfirmCat(c) : setF({ ...f, category: c }))}>
              <CatIcon name={c} size={36} />
              <span>{c}</span>
              {manage && !locked && <span className="cat-x" aria-label={`ลบหมวด ${c}`}><X size={12} strokeWidth={3} /></span>}
            </button>
          );
        })}
        {!manage && (
          <button type="button" className="cat-pick add" onClick={() => setCustomCat(customCat === null ? '' : null)}>
            <span className="cat-icon" style={{ width: 36, height: 36, color: 'var(--series)', background: 'var(--wash)' }}><Plus size={18} /></span>
            <span>เพิ่มหมวดหมู่</span>
          </button>
        )}
      </div>
      {confirmCat && (
        <div className="confirm-bar">
          <span>ลบหมวด <b>{confirmCat}</b>? {model.tx.filter((t) => t.category === confirmCat).length > 0 &&
            <>รายการ {model.tx.filter((t) => t.category === confirmCat).length} รายการจะย้ายไป “อื่นๆ”</>}</span>
          <span className="confirm-actions">
            <button type="button" className="btn ghost small-btn" onClick={() => setConfirmCat(null)}>ยกเลิก</button>
            <button type="button" className="btn danger small-btn" onClick={() => {
              const name = confirmCat;
              setConfirmCat(null);
              if (f.category === name) setF({ ...f, category: 'อื่นๆ' });
              onQuiet('deleteCategory', { name }, `ลบหมวด ${name} แล้ว`);
            }}>ลบ</button>
          </span>
        </div>
      )}
      {customCat !== null && !manage && (
        <div className="owner-row custom-cat">
          <input value={customCat} onChange={(e) => setCustomCat(e.target.value)} placeholder="ชื่อหมวดใหม่ เช่น ค่าเทอม, ของขวัญ"
            enterKeyHint="done"
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCat(); } }} />
          <button type="button" className="btn primary small-btn" disabled={!customCat.trim()} onClick={addCat}>เพิ่ม</button>
        </div>
      )}
      {f.category === 'อื่นๆ' && !manage && (
        <label>อื่นๆ คืออะไร
          <input value={f.note || ''} onChange={set('note')} placeholder="เช่น ค่าซ่อมรองเท้า, ซื้อของฝาก" />
        </label>
      )}
      {ranked.length > 8 && (
        <button type="button" className="link more" onClick={() => setShowAllCats((v) => !v)}>
          {showAllCats ? 'แสดงน้อยลง' : `ดูหมวดทั้งหมด (${ranked.length})`}
        </button>
      )}

      <label>จ่ายให้ใคร / ร้านไหน
        <input value={f.counterparty} onChange={set('counterparty')} placeholder="เช่น ร้านข้าวมันไก่" />
        {!isNew && tx.ref && <span className="muted tiny">แก้ชื่อหรือหมวดแล้ว แอปจะจำไว้ใช้กับสลิปของคนนี้ครั้งต่อไป</span>}
      </label>
      </>)}

      <div className="field-label">{isXfer ? 'โอนจากบัญชี' : f.type === 'รายรับ' ? 'เข้าบัญชี' : 'จ่ายจากบัญชี'}</div>
      <div className="chips">
        {wallets.map((w) => (
          <button type="button" key={w} className={'chip wallet' + (f.account === w ? ' on' : '')} onClick={() => setF({ ...f, account: w })}>
            <WalletLogo name={w} size={20} /> {label(w)}
          </button>
        ))}
      </div>

      {isXfer && (
        <label>โอนไปบัญชี
          <span className="bank-select">
            <WalletLogo key={f.toAccount || 'none'} name={f.toAccount || ''} size={28} />
            <select value={f.toAccount || ''} onChange={set('toAccount')}>
              <option value="" disabled>เลือกบัญชีปลายทาง…</option>
              {toOptions.map((w) => <option key={w} value={w}>{label(w)}</option>)}
            </select>
          </span>
          {toOptions.length === 0 && <span className="muted tiny">ยังไม่มีบัญชีอื่น — เพิ่มบัญชีได้ที่แท็บบัญชี</span>}
        </label>
      )}

      <label>วันที่<input type="date" value={f.date} onChange={set('date')} /></label>

      {!isNew && tx.ref && <p className="muted small">เลขอ้างอิง {tx.ref}</p>}
      {!isNew && slipText(tx.key) && (
        <details className="ocr-text">
          <summary className="muted small">ข้อความที่อ่านได้จากสลิป</summary>
          <pre>{slipText(tx.key)}</pre>
        </details>
      )}
      {err && <p className="error">{err}</p>}
      {!isNew && (confirmDel
        ? <button type="button" className="btn danger" disabled={busy} onClick={() => run('delete', { key: tx.key })}>ยืนยันลบรายการนี้</button>
        : <button type="button" className="btn ghost danger-text" onClick={() => setConfirmDel(true)}>ลบรายการ</button>)}
    </Sheet>
  );
}

function BudgetSheet({ init, model, onClose, onSave }) {
  const [category, setCategory] = useState(init.category);
  const [amount, setAmount] = useState(String(init.amount ?? ''));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const existing = init.amount !== '' && init.amount !== undefined;
  const cats = model.categories.filter((c) => !['เงินเดือน', 'รายรับอื่นๆ', 'โอนระหว่างบัญชี'].includes(c));

  const run = async (amt) => {
    setBusy(true);
    try { await onSave('setBudget', { category, amount: amt }); } catch (ex) { setErr(ex.message); setBusy(false); }
  };
  const submit = (e) => {
    e.preventDefault();
    if (!category) return setErr('เลือกหมวดหมู่');
    if (!(Number(amount) > 0)) return setErr('กรอกงบต่อเดือน');
    run(Number(amount));
  };

  return (
    <Sheet onClose={onClose} title={existing ? 'แก้ไขงบ' : 'ตั้งงบประมาณ'} busy={busy} onSubmit={submit}>
      <label className="amount-field">
        <span>฿</span>
        <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="งบต่อเดือน" />
      </label>
      {init.category === 'ทั้งหมด' ? <p className="muted">งบรวมทุกหมวดต่อเดือน</p> : (
        <>
          <div className="field-label">หมวดหมู่</div>
          <div className="cat-grid">
            {cats.map((c) => (
              <button type="button" key={c} className={'cat-pick' + (category === c ? ' on' : '')} onClick={() => setCategory(c)} disabled={existing && c !== init.category}>
                <CatIcon name={c} size={36} /><span>{c}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {err && <p className="error">{err}</p>}
      {existing && <button type="button" className="btn ghost danger-text" onClick={() => run(null)} disabled={busy}>ลบงบนี้</button>}
    </Sheet>
  );
}

function WalletSheet({ init, onClose, onSave }) {
  const [name, setName] = useState(init.name);
  const [alias, setAlias] = useState(init.isNew ? '' : label(init.name) === init.name ? '' : label(init.name));
  const [balance, setBalance] = useState(init.isNew ? '' : String(init.balance));
  const initBank = init.isNew ? '' : bankOf(init.name)?.code || '';
  const [bank, setBank] = useState(initBank);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    const b = Number(balance);
    if (init.isNew && !bank) return setErr('เลือกธนาคาร / กระเป๋าเงิน');
    if (!name.trim()) return setErr('ใส่ชื่อบัญชี');
    if (balance === '' || !isFinite(b)) return setErr('ใส่ยอดเงินปัจจุบัน');
    setBusy(true);
    // ยอดยกมา = ยอดจริงตอนนี้ − ผลรวมรายการที่บันทึกไว้
    try {
      const acct = name.trim();
      if (!init.isNew && alias.trim() !== (ALIASES[acct] || '')) await onSave('setAlias', { account: acct, alias: alias.trim() });
      if (bank && bank !== initBank) await onSave('setWalletBank', { name: acct, bank });
      await onSave('setWallet', { name: acct, opening: b - (init.net || 0) });
    } catch (ex) { setErr(ex.message); setBusy(false); }
  };
  return (
    <Sheet onClose={onClose} title={init.isNew ? 'เพิ่มบัญชี' : `แก้ไข ${label(init.name)}`} busy={busy} onSubmit={submit}>
      <label>ธนาคาร / กระเป๋าเงิน
        <span className="bank-select">
          <WalletLogo key={bank || 'none'} name={bank ? BANKS.find((b) => b.code === bank).name : ''} size={28} />
          <select value={bank} onChange={(e) => setBank(e.target.value)}>
            <option value="" disabled>เลือก…</option>
            {BANKS.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}
          </select>
        </span>
      </label>
      {init.isNew && <label>ชื่อบัญชี<input value={name} onChange={(e) => setName(e.target.value)} placeholder="ตั้งชื่อเองได้ เช่น เงินเดือน, เก็บเงิน" /></label>}
      {!init.isNew && (
        <label>ชื่อที่แสดง
          <input value={alias} onChange={(e) => setAlias(e.target.value)} placeholder={init.name} />
        </label>
      )}
      <div className="field-label">ยอดเงินจริงตอนนี้</div>
      <label className="amount-field">
        <span>฿</span>
        <input value={balance} onChange={(e) => setBalance(e.target.value)} inputMode="decimal" placeholder="0" />
      </label>
      <p className="muted small">ดูยอดจากแอปธนาคารแล้วใส่ตรงนี้ ระบบจะปรับยอดยกมาให้ตรงกับยอดจริง</p>
      {err && <p className="error">{err}</p>}
      {!init.isNew && (
        <button type="button" className="btn ghost danger-text" disabled={busy}
          onClick={async () => { setBusy(true); try { await onSave('setWallet', { name: init.name, opening: null }); } catch (ex) { setErr(ex.message); setBusy(false); } }}>
          ลบบัญชีนี้
        </button>
      )}
      {!init.isNew && init.net !== 0 && <p className="muted tiny">ถ้ายังมีรายการที่ใช้บัญชีนี้ บัญชีจะยังแสดงอยู่ (ยอดยกมาจะถูกล้างเป็น 0)</p>}
    </Sheet>
  );
}

function Sheet({ title, onClose, onSubmit, busy, children }) {
  const [dy, setDy] = useState(0);
  const drag = useRef(null);
  useEffect(() => {
    // iOS: overflow:hidden ไม่พอ — ตรึง body ไว้ที่ตำแหน่งเดิม หน้าหลังจะไม่กระโดดตอนคีย์บอร์ดขึ้น
    const y = window.scrollY;
    const b = document.body.style;
    const prev = { position: b.position, top: b.top, left: b.left, right: b.right };
    Object.assign(b, { position: 'fixed', top: `-${y}px`, left: '0', right: '0' });
    document.body.classList.add('no-scroll');
    return () => {
      Object.assign(b, prev);
      document.body.classList.remove('no-scroll');
      window.scrollTo(0, y);
    };
  }, []);
  // ลากหัวแผ่นลงเพื่อปิด
  const down = (e) => { drag.current = { y: e.clientY }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { if (drag.current) setDy(Math.max(0, e.clientY - drag.current.y)); };
  const up = () => {
    if (!drag.current) return;
    drag.current = null;
    if (dy > 110) onClose();
    else setDy(0);
  };
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}
        style={{ transform: dy ? `translateY(${dy}px)` : undefined, transition: drag.current ? 'none' : undefined }}>
        <div className="sheet-drag" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="sheet-grip" aria-hidden="true" />
        </div>
        <div className="sheet-head">
          <button type="button" className="link" onClick={onClose}>ยกเลิก</button>
          <b>{title}</b>
          <span className="sheet-head-pad" />
        </div>
        {children}
        <div className="sheet-foot">
          <button className="btn primary big" disabled={busy}>{busy ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </form>
    </div>
  );
}

// คุยกับ Google Apps Script Web App (ฟรี)
// GET  ?action=list&token=…           → { transactions, categories }
// POST {token, action:'add'|'update'|'delete', …}   (ใช้ text/plain เพื่อเลี่ยง CORS preflight)

import { demoData } from './demo.js';
import { listLocal, mutateLocal } from './local.js';

const LS_KEY = 'slip-tracker:config';

export function loadConfig() {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY)) || null;
  } catch {
    return null;
  }
}

export function saveConfig(cfg) {
  try {
    if (cfg) localStorage.setItem(LS_KEY, JSON.stringify(cfg));
    else localStorage.removeItem(LS_KEY);
  } catch {
    /* private mode — ใช้ได้เฉพาะ session นี้ */
  }
}

let demoState = null;

export async function fetchAll(cfg) {
  if (cfg.local) return listLocal();
  if (cfg.demo) {
    if (!demoState) demoState = demoData();
    return structuredClone(demoState);
  }
  const url = `${cfg.url}?action=list&token=${encodeURIComponent(cfg.token)}`;
  const res = await fetch(url, { redirect: 'follow' });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error === 'unauthorized' ? 'Token ไม่ถูกต้อง' : data.error || 'โหลดข้อมูลไม่สำเร็จ');
  return data;
}

export async function mutate(cfg, action, payload) {
  if (cfg.local) return mutateLocal(action, payload);
  if (cfg.demo) return demoMutate(action, payload);
  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: cfg.token, action, ...payload }),
    redirect: 'follow'
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || 'บันทึกไม่สำเร็จ');
  return data;
}

function demoMutate(action, p) {
  const tx = demoState.transactions;
  if (action === 'add') {
    tx.push({ ...p, amount: Number(p.amount), ref: '', key: 'manual|' + Math.random().toString(36).slice(2) });
  } else if (action === 'update') {
    const t = tx.find((x) => x.key === p.key);
    if (t) Object.assign(t, p);
  } else if (action === 'delete') {
    demoState.transactions = tx.filter((x) => x.key !== p.key);
  } else if (action === 'setBudget' || action === 'setWallet') {
    const store = action === 'setBudget' ? demoState.budgets : demoState.wallets;
    const k = action === 'setBudget' ? p.category : p.name;
    const v = action === 'setBudget' ? p.amount : p.opening;
    if (v === null || v === '' || v === undefined) delete store[k];
    else store[k] = Number(v);
  }
  return { ok: true };
}

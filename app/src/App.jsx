import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchAll, loadConfig, mutate, saveConfig } from './api.js';
import { CategoryBars, DailyChart } from './charts.jsx';
import { baht, dayLabel, daysInYm, nowHM, shiftYm, todayISO, ymLabel, ymOf } from './format.js';

const TYPES = ['รายจ่าย', 'รายรับ', 'โอนระหว่างบัญชี'];

export default function App() {
  const [cfg, setCfg] = useState(loadConfig);
  if (!cfg) {
    return <Setup onDone={(c) => { saveConfig(c.demo ? null : c); setCfg(c); }} />;
  }
  return <Main cfg={cfg} onLogout={() => { saveConfig(null); setCfg(null); }} />;
}

// ---------------- ตั้งค่าครั้งแรก ----------------
function Setup({ onDone, initial }) {
  const [url, setUrl] = useState(initial?.url || '');
  const [token, setToken] = useState(initial?.token || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const c = { url: url.trim(), token: token.trim() };
    if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(c.url)) {
      setErr('URL ต้องเป็น https://script.google.com/macros/s/…/exec');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await fetchAll(c);
      onDone(c);
    } catch (ex) {
      setErr(ex.message || 'เชื่อมต่อไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="setup">
      <h1>เงินไปไหน</h1>
      <p className="muted">เชื่อมกับ Google Sheet ของคุณ (ค่าจาก <code>setup()</code> ใน Apps Script)</p>
      <form onSubmit={submit} className="form">
        <label>
          Web App URL
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" inputMode="url" autoCapitalize="off" autoCorrect="off" />
        </label>
        <label>
          API Token
          <input value={token} onChange={(e) => setToken(e.target.value)} placeholder="xxxxxxxx-xxxx-…" autoCapitalize="off" autoCorrect="off" />
        </label>
        {err && <p className="error">{err}</p>}
        <button className="btn primary" disabled={busy}>{busy ? 'กำลังเชื่อมต่อ…' : 'เชื่อมต่อ'}</button>
        <button type="button" className="btn ghost" onClick={() => onDone({ demo: true })}>ลองด้วยข้อมูลตัวอย่าง</button>
      </form>
    </div>
  );
}

// ---------------- หน้าหลัก ----------------
function Main({ cfg, onLogout }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [ym, setYm] = useState(ymOf(todayISO()));
  const [catFilter, setCatFilter] = useState(null);
  const [editing, setEditing] = useState(null); // tx | 'new'
  const [menu, setMenu] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetchAll(cfg));
      setErr('');
    } catch (ex) {
      setErr(ex.message || 'โหลดข้อมูลไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [cfg]);

  useEffect(() => { reload(); }, [reload]);
  // จ่ายเงินเสร็จ → สลับกลับมาที่แอป → โหลดใหม่อัตโนมัติ
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && reload();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [reload]);
  useEffect(() => setCatFilter(null), [ym]);

  const view = useMemo(() => {
    const all = data?.transactions || [];
    const inMonth = all.filter((t) => ymOf(t.date) === ym);
    const expense = inMonth.filter((t) => t.type === 'รายจ่าย');
    const income = inMonth.filter((t) => t.type === 'รายรับ');
    const sum = (a) => a.reduce((s, t) => s + t.amount, 0);
    const days = daysInYm(ym);
    const daily = Array(days).fill(0);
    expense.forEach((t) => { daily[Number(t.date.slice(8, 10)) - 1] += t.amount; });
    const byCat = {};
    expense.forEach((t) => { byCat[t.category || 'ไม่ระบุ'] = (byCat[t.category || 'ไม่ระบุ'] || 0) + t.amount; });
    const cats = Object.entries(byCat).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
    const list = (catFilter ? inMonth.filter((t) => t.type === 'รายจ่าย' && (t.category || 'ไม่ระบุ') === catFilter) : inMonth)
      .slice()
      .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    const groups = [];
    list.forEach((t) => {
      const g = groups[groups.length - 1];
      if (g && g.date === t.date) g.items.push(t);
      else groups.push({ date: t.date, items: [t] });
    });
    const today = todayISO();
    return {
      expense: sum(expense),
      income: sum(income),
      today: sum(expense.filter((t) => t.date === today)),
      daily,
      cats,
      groups,
      isCurrent: ym === ymOf(today),
      todayDay: ym === ymOf(today) ? Number(today.slice(8, 10)) : null
    };
  }, [data, ym, catFilter]);

  const save = async (action, payload) => {
    await mutate(cfg, action, payload);
    setEditing(null);
    await reload();
  };

  return (
    <div className="app">
      <header className="topbar">
        <button className="icon-btn" onClick={() => setYm(shiftYm(ym, -1))} aria-label="เดือนก่อน">‹</button>
        <button className="month" onClick={() => setYm(ymOf(todayISO()))}>{ymLabel(ym)}</button>
        <button className="icon-btn" onClick={() => setYm(shiftYm(ym, 1))} aria-label="เดือนถัดไป" disabled={view.isCurrent}>›</button>
        <span className="spacer" />
        <button className={'icon-btn' + (loading ? ' spin' : '')} onClick={reload} aria-label="โหลดใหม่">↻</button>
        <button className="icon-btn" onClick={() => setMenu((v) => !v)} aria-label="เมนู">⋯</button>
        {menu && (
          <div className="menu" onClick={() => setMenu(false)}>
            {cfg.demo && <div className="menu-note">โหมดข้อมูลตัวอย่าง</div>}
            <button onClick={onLogout}>{cfg.demo ? 'ออกจากโหมดตัวอย่าง' : 'ตั้งค่าการเชื่อมต่อใหม่'}</button>
          </div>
        )}
      </header>

      {err && <div className="banner error">{err} <button onClick={reload}>ลองใหม่</button></div>}
      {!data && !err && <div className="loading">กำลังโหลด…</div>}

      {data && (
        <main>
          <section className="hero card">
            <div className="hero-label">รายจ่าย{view.isCurrent ? 'เดือนนี้' : ''}</div>
            <div className="hero-num">{baht(view.expense)}</div>
            <div className="stats">
              {view.isCurrent && (
                <div><span className="muted">วันนี้</span><b>{baht(view.today)}</b></div>
              )}
              <div><span className="muted">รายรับ</span><b>{baht(view.income)}</b></div>
              <div>
                <span className="muted">คงเหลือ</span>
                <b className={view.income - view.expense < 0 ? 'neg' : 'pos'}>
                  {view.income - view.expense < 0 ? '−' : '+'}{baht(Math.abs(view.income - view.expense))}
                </b>
              </div>
            </div>
          </section>

          <section className="card">
            <h2>รายจ่ายรายวัน</h2>
            <DailyChart ym={ym} values={view.daily} todayDay={view.todayDay} />
          </section>

          <section className="card">
            <h2>แยกตามหมวด</h2>
            <CategoryBars rows={view.cats} total={view.expense} active={catFilter} onPick={setCatFilter} />
          </section>

          <section className="list">
            <h2>
              {catFilter ? <>รายการ: {catFilter} <button className="chip" onClick={() => setCatFilter(null)}>ล้าง ✕</button></> : 'รายการทั้งหมด'}
            </h2>
            {!view.groups.length && <p className="muted small pad">ยังไม่มีรายการในเดือนนี้</p>}
            {view.groups.map((g) => (
              <div key={g.date} className="group">
                <div className="group-head">{dayLabel(g.date)}</div>
                <ul className="card tight">
                  {g.items.map((t) => (
                    <li key={t.key}>
                      <button className="tx" onClick={() => setEditing(t)}>
                        <span className="tx-main">
                          <span className="tx-name">{t.counterparty || t.category || '—'}</span>
                          <span className="tx-sub">{t.category} · {t.account}{t.time ? ` · ${t.time}` : ''}</span>
                        </span>
                        <span className={'tx-amt ' + (t.type === 'รายรับ' ? 'pos' : t.type === 'รายจ่าย' ? '' : 'muted')}>
                          {t.type === 'รายรับ' ? '+' : t.type === 'รายจ่าย' ? '−' : '⇄ '}{baht(t.amount)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        </main>
      )}

      {data && <button className="fab" onClick={() => setEditing('new')} aria-label="เพิ่มรายการ">＋</button>}

      {editing && (
        <TxSheet
          tx={editing === 'new' ? null : editing}
          categories={data?.categories || []}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </div>
  );
}

// ---------------- แผ่นแก้ไข / เพิ่มรายการ ----------------
function TxSheet({ tx, categories, onClose, onSave }) {
  const isNew = !tx;
  const [f, setF] = useState(() => tx
    ? { ...tx, amount: String(tx.amount) }
    : { date: todayISO(), time: nowHM(), type: 'รายจ่าย', amount: '', counterparty: '', category: 'ไม่ระบุ', account: 'เงินสด' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target ? e.target.value : e });

  const run = async (action, payload) => {
    setBusy(true);
    setErr('');
    try {
      await onSave(action, payload);
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    const amount = Number(f.amount);
    if (!(amount > 0)) return setErr('กรอกจำนวนเงิน');
    if (isNew) run('add', { ...f, amount });
    else run('update', { key: tx.key, type: f.type, amount, counterparty: f.counterparty, category: f.category });
  };

  const cats = categories.includes(f.category) ? categories : [f.category, ...categories];

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="sheet-head">
          <button type="button" className="link" onClick={onClose}>ยกเลิก</button>
          <b>{isNew ? 'เพิ่มรายการ' : 'แก้ไขรายการ'}</b>
          <button className="link strong" disabled={busy}>{busy ? '…' : 'บันทึก'}</button>
        </div>

        <div className="seg">
          {TYPES.map((t) => (
            <button type="button" key={t} className={f.type === t ? 'on' : ''} onClick={() => setF({ ...f, type: t })}>{t}</button>
          ))}
        </div>

        <label className="amount-field">
          <span>฿</span>
          <input value={f.amount} onChange={set('amount')} inputMode="decimal" placeholder="0" autoFocus={isNew} />
        </label>

        <label>
          ร้าน / ผู้รับ
          <input value={f.counterparty} onChange={set('counterparty')} placeholder="เช่น ร้านข้าวมันไก่" />
        </label>

        {isNew && (
          <div className="row2">
            <label>วันที่<input type="date" value={f.date} onChange={set('date')} /></label>
            <label>บัญชี<input value={f.account} onChange={set('account')} /></label>
          </div>
        )}

        <div className="field-label">หมวดหมู่</div>
        <div className="chips">
          {cats.map((c) => (
            <button type="button" key={c} className={'chip' + (f.category === c ? ' on' : '')} onClick={() => setF({ ...f, category: c })}>{c}</button>
          ))}
        </div>

        {!isNew && (
          <p className="muted small">
            {tx.date}{tx.time ? ` ${tx.time}` : ''} · {tx.account}{tx.ref ? ` · อ้างอิง ${tx.ref}` : ''}
          </p>
        )}
        {err && <p className="error">{err}</p>}

        {!isNew && (
          confirmDel
            ? <button type="button" className="btn danger" disabled={busy} onClick={() => run('delete', { key: tx.key })}>ยืนยันลบรายการนี้</button>
            : <button type="button" className="btn ghost danger-text" onClick={() => setConfirmDel(true)}>ลบรายการ</button>
        )}
      </form>
    </div>
  );
}

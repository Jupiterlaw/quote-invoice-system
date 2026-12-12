import {useEffect, useMemo, useRef, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {TextInput} from '@astryxdesign/core/TextInput';
import ConfirmDialog from './components/ConfirmDialog';
import DocView from './components/DocView';
import {
  IconAlert,
  IconBack,
  IconCheck,
  IconCloud,
  IconConvert,
  IconEdit,
  IconEye,
  IconInbox,
  IconInvoice,
  IconKey,
  IconMoon,
  IconPlus,
  IconPrint,
  IconQuote,
  IconReceipt,
  IconSearch,
  IconSettings,
  IconSun,
  IconTrash,
} from './components/Icons';
import {fetchRemoteState, isEmptyData, loadData, pushRemoteState, saveData} from './store';
import {SHEET_URL, WEB_APP_URL, loadSecret, saveSecret} from './sheetsConfig';
import type {AppData, Invoice, LineItem, Quotation, Receipt} from './types';
import {invoiceBalance, invoiceStatus, paymentStatusLabel, totalOf} from './types';
import {applyIssuedReceipt, receiptUsingNumber} from './numbering';
import {addMonthsISO, formatDate, formatMoney, todayISO, uid} from './utils';

type View =
  | {kind: 'quotations'}
  | {kind: 'invoices'}
  | {kind: 'receipts'}
  | {kind: 'quote-form'; id: string | null}
  | {kind: 'quote-doc'; id: string}
  | {kind: 'invoice-doc'; id: string}
  | {kind: 'receipt-doc'; id: string}
  | {kind: 'settings'};

type Dialog =
  | {kind: 'delete-quotation'; q: Quotation}
  | {kind: 'delete-invoice'; inv: Invoice}
  | {kind: 'delete-invoice-blocked'; inv: Invoice}
  | {kind: 'convert'; q: Quotation}
  | {kind: 'record-payment'; inv: Invoice}
  | {kind: 'receipt'; inv: Invoice}
  | {kind: 'receipt-number-taken'; inv: Invoice; existing: Receipt}
  | null;

const matchesSearch = (hay: (string | undefined)[], needle: string) =>
  hay.some(h => (h ?? '').toLowerCase().includes(needle.toLowerCase()));

const initialChar = (name: string) => name.trim().slice(0, 1) || '?';

export default function App() {
  const [data, setData] = useState<AppData>(() => loadData());
  const [view, setView] = useState<View>({kind: 'quotations'});
  const [dialog, setDialog] = useState<Dialog>(null);
  const [receiptDate, setReceiptDate] = useState<string>(todayISO());
  // 記收款／轉做發票嗰陣用嘅訂金欄（兩個 dialog 輪流用）
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState<string>(todayISO());
  const [payRef, setPayRef] = useState('');
  const [quoteSearch, setQuoteSearch] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [receiptSearch, setReceiptSearch] = useState('');
  const [theme, setTheme] = useState<'light' | 'dark'>(
    () => (localStorage.getItem('jupiter-theme') as 'light' | 'dark') ?? 'light',
  );

  useEffect(() => {
    saveData(data);
  }, [data]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('jupiter-theme', theme);
  }, [theme]);

  // ---------- Google Sheet 同步 ----------

  type SyncStatus = 'off' | 'loading' | 'synced' | 'saving' | 'error';
  const [secret, setSecret] = useState<string>(() => loadSecret());
  const [secretInput, setSecretInput] = useState('');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('off');
  const hydratedRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);

  const syncReady = Boolean(WEB_APP_URL) && Boolean(secret);

  // 開機：有密鑰就由 Sheet 讀最新狀態；Sheet 係空、本機有資料就將本機資料推上去（首次搬遷）
  useEffect(() => {
    if (!WEB_APP_URL || !secret) {
      setSyncStatus('off');
      hydratedRef.current = false;
      return;
    }
    let cancelled = false;
    setSyncStatus('loading');
    fetchRemoteState(secret)
      .then(async remote => {
        if (cancelled) return;
        const local = loadData();
        if (isEmptyData(remote) && !isEmptyData(local)) {
          await pushRemoteState(secret, local);
          if (cancelled) return;
          setData(local);
        } else {
          setData(remote);
        }
        hydratedRef.current = true;
        setSyncStatus('synced');
      })
      .catch(() => {
        if (!cancelled) setSyncStatus('error');
      });
    return () => {
      cancelled = true;
    };
    // 只喺密鑰改變時重行
  }, [secret]);

  // 每次改動：debounce 後推返去 Sheet
  useEffect(() => {
    if (!syncReady || !hydratedRef.current) return;
    setSyncStatus('saving');
    if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = window.setTimeout(() => {
      pushRemoteState(secret, data)
        .then(() => setSyncStatus('synced'))
        .catch(() => setSyncStatus('error'));
    }, 1200);
    return () => {
      if (pushTimerRef.current) window.clearTimeout(pushTimerRef.current);
    };
  }, [data, secret, syncReady]);

  const syncLabel =
    syncStatus === 'synced'
      ? '已同步去 Google Sheet'
      : syncStatus === 'saving'
        ? '同步緊…'
        : syncStatus === 'loading'
          ? '載入 Sheet 資料緊…'
          : syncStatus === 'error'
            ? '同步失敗 — 資料暫存喺呢部機'
            : '未連接 Google Sheet';

  const applySecret = () => {
    const v = secretInput.trim();
    if (!v) return;
    saveSecret(v);
    setSecret(v);
    setSecretInput('');
  };

  const clearSecret = () => {
    saveSecret('');
    setSecret('');
  };

  const invoiceById = (id: string | null) => data.invoices.find(i => i.id === id);
  const receiptById = (id: string | null) => data.receipts.find(r => r.id === id);

  // ---------- actions ----------

  const saveQuotation = (fields: Omit<Quotation, 'id' | 'invoiceId'>, id: string | null) => {
    setData(prev => {
      if (id) {
        return {
          ...prev,
          quotations: prev.quotations.map(q => (q.id === id ? {...q, ...fields} : q)),
        };
      }
      const q: Quotation = {id: uid(), invoiceId: null, ...fields};
      return {...prev, quotations: [q, ...prev.quotations]};
    });
    setView({kind: 'quotations'});
  };

  const convertQuotation = (
    q: Quotation,
    deposit: {amount: number; date: string; ref: string},
  ) => {
    const seq = data.counters.invoice;
    const total = totalOf(q.items);
    const depositAmount = Math.max(0, Math.min(deposit.amount, total));
    const inv: Invoice = {
      id: uid(),
      number: `INV-2026-${String(seq).padStart(3, '0')}`,
      clientName: q.clientName,
      phone: q.phone,
      address: q.address,
      date: q.date,
      items: q.items.map(i => ({...i})),
      paidAmount: depositAmount,
      depositDate: depositAmount > 0 ? deposit.date || null : null,
      depositRef: depositAmount > 0 && deposit.ref.trim() ? deposit.ref.trim() : null,
      quotationId: q.id,
      receiptId: null,
    };
    setData(prev => ({
      ...prev,
      invoices: [inv, ...prev.invoices],
      quotations: prev.quotations.map(x => (x.id === q.id ? {...x, invoiceId: inv.id} : x)),
      counters: {...prev.counters, invoice: seq + 1},
    }));
    setDialog(null);
    setView({kind: 'invoice-doc', id: inv.id});
  };

  /**
   * 記收款：已收金額係累計數（例如訂金 $7,500；收到尾數嗰陣改做全數）。
   * 收齊（已收金額追平總額）嗰陣狀態自動變「已收齊」，之後就可以開收據。
   * 訂金日期／參考編號跟住一齊記低；改返 0 即係清走晒收款記錄。
   */
  const recordPayment = (inv: Invoice, amount: number, date: string, ref: string) => {
    const total = totalOf(inv.items);
    const paidAmount = Math.max(0, Math.min(amount, total));
    setData(prev => ({
      ...prev,
      invoices: prev.invoices.map(i =>
        i.id === inv.id
          ? {
              ...i,
              paidAmount,
              depositDate: paidAmount > 0 ? date || i.depositDate : null,
              depositRef: paidAmount > 0 ? (ref.trim() ? ref.trim() : i.depositRef) : null,
            }
          : i,
      ),
    }));
    setDialog(null);
  };

  const issueReceipt = (inv: Invoice, date: string) => {
    const existing = receiptUsingNumber(data.receipts, inv.number);
    if (existing) {
      setDialog({kind: 'receipt-number-taken', inv, existing});
      return;
    }
    const id = uid();
    const next = applyIssuedReceipt(data, inv, date, id);
    if (next === data) return;
    setData(next);
    setDialog(null);
    setView({kind: 'receipt-doc', id});
  };

  const deleteQuotation = (q: Quotation) => {
    setData(prev => ({
      ...prev,
      quotations: prev.quotations.filter(x => x.id !== q.id),
      // Deleting a converted quotation keeps its invoice; the invoice just stands alone.
      invoices: q.invoiceId
        ? prev.invoices.map(i => (i.id === q.invoiceId ? {...i, quotationId: null} : i))
        : prev.invoices,
    }));
    setDialog(null);
    setView({kind: 'quotations'});
  };

  const deleteInvoice = (inv: Invoice) => {
    setData(prev => ({
      ...prev,
      invoices: prev.invoices.filter(i => i.id !== inv.id),
      // Free the source quotation so it can be converted again.
      quotations: inv.quotationId
        ? prev.quotations.map(q => (q.id === inv.quotationId ? {...q, invoiceId: null} : q))
        : prev.quotations,
    }));
    setDialog(null);
    setView({kind: 'invoices'});
  };

  // ---------- filtered lists ----------

  const shownQuotations = useMemo(
    () =>
      data.quotations.filter(
        q =>
          !quoteSearch.trim() ||
          matchesSearch([q.clientName, q.phone, q.address], quoteSearch.trim()),
      ),
    [data.quotations, quoteSearch],
  );

  const shownInvoices = useMemo(
    () =>
      data.invoices.filter(
        i =>
          !invoiceSearch.trim() ||
          matchesSearch([i.clientName, i.phone, i.address, i.number], invoiceSearch.trim()),
      ),
    [data.invoices, invoiceSearch],
  );

  const shownReceipts = useMemo(
    () =>
      data.receipts.filter(
        r =>
          !receiptSearch.trim() ||
          matchesSearch([r.clientName, r.phone, r.number, r.invoiceNumber], receiptSearch.trim()),
      ),
    [data.receipts, receiptSearch],
  );

  // 未收錢 = 未收齊（包括只收咗訂金嗰啲）；合共計尚欠尾數，唔係全數總額
  const unpaid = data.invoices.filter(i => invoiceStatus(i) !== 'paid');
  const unpaidTotal = unpaid.reduce((s, i) => s + invoiceBalance(i), 0);
  const paidInvoices = data.invoices.filter(i => invoiceStatus(i) === 'paid');
  const paidTotal = paidInvoices.reduce((s, i) => s + (i.paidAmount || 0), 0);
  const quotedTotal = data.quotations.reduce((s, q) => s + totalOf(q.items), 0);
  const pendingConversion = data.quotations.filter(q => !q.invoiceId).length;

  // ---------- shared cell renderers ----------

  const clientCell = (name: string, sub: string) => (
    <div className="client-cell">
      <div className="avatar" aria-hidden>
        {initialChar(name)}
      </div>
      <div className="client-cell__text">
        <div className="client-name">{name}</div>
        <div className="client-sub">{sub}</div>
      </div>
    </div>
  );

  // ---------- render ----------

  const navItems: {kind: View['kind']; label: string; count?: number}[] = [
    {kind: 'quotations', label: '報價單', count: pendingConversion},
    {kind: 'invoices', label: '發票', count: unpaid.length},
    {kind: 'receipts', label: '收據'},
  ];

  const pageTitle =
    view.kind === 'quotations'
      ? {t: '報價單', s: '所有報價單同其狀態'}
      : view.kind === 'invoices'
        ? {t: '發票', s: '已開立嘅發票同收款狀態'}
        : view.kind === 'receipts'
          ? {t: '收據', s: '已收款嘅正式收據'}
          : view.kind === 'settings'
            ? {t: '設定', s: '同步、後端同裝置設定'}
            : {t: '', s: ''};

  return (
    <>
      {/* ---------- top bar ---------- */}
      <header className="topbar no-print">
        <div className="topbar__inner">
          <div className="brand">
            <div className="brand__mark" aria-hidden>
              JD
            </div>
            <div className="brand__text">
              <span className="brand__name">報價及發票系統</span>
              <span className="brand__sub">Jupiter&apos;s Design Limited</span>
            </div>
          </div>

          <nav className="nav" aria-label="主要導覽">
            {navItems.map(item => (
              <button
                key={item.kind}
                type="button"
                className="nav__item"
                aria-current={view.kind === item.kind ? 'page' : undefined}
                onClick={() => setView({kind: item.kind} as View)}>
                {item.kind === 'quotations' && <IconQuote size={14} />}
                {item.kind === 'invoices' && <IconInvoice size={14} />}
                {item.kind === 'receipts' && <IconReceipt size={14} />}
                {item.label}
                {item.count != null && item.count > 0 && (
                  <span className="nav__count">{item.count}</span>
                )}
              </button>
            ))}
            <button
              type="button"
              className="nav__item"
              aria-current={view.kind === 'settings' ? 'page' : undefined}
              onClick={() => setView({kind: 'settings'})}>
              <IconSettings size={14} />
              設定
            </button>
          </nav>

          <div className="topbar__spacer" />

          <div className={`sync sync--${syncStatus}`} title={syncLabel}>
            <span className="sync__dot" aria-hidden />
            <span className="sync__text">{syncLabel}</span>
          </div>

          <button
            type="button"
            className="icon-btn"
            aria-label={theme === 'light' ? '切換到深色模式' : '切換到淺色模式'}
            title={theme === 'light' ? '深色模式' : '淺色模式'}
            onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>
            {theme === 'light' ? <IconMoon size={16} /> : <IconSun size={16} />}
          </button>
        </div>
      </header>

      <div className="app-shell">
        {/* ---------- quotations ---------- */}
        {view.kind === 'quotations' && (
          <section>
            <div className="page-head">
              <div className="page-head__text">
                <h2>{pageTitle.t}</h2>
                <p>{pageTitle.s}</p>
              </div>
            </div>

            <div className="stats">
              <div className="stat">
                <span className="stat__label">報價總數</span>
                <span className="stat__value">{data.quotations.length}</span>
                <span className="stat__sub">合共 {formatMoney(quotedTotal)}</span>
              </div>
              <div className="stat stat--warn">
                <span className="stat__label">未轉發票</span>
                <span className="stat__value">{pendingConversion}</span>
                <span className="stat__sub">仲可以做埋單</span>
              </div>
              <div className="stat stat--muted">
                <span className="stat__label">已轉發票</span>
                <span className="stat__value">
                  {data.quotations.length - pendingConversion}
                </span>
                <span className="stat__sub">已開咗發票</span>
              </div>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <TextInput
                  label="搜尋報價"
                  isLabelHidden
                  type="search"
                  placeholder="搜尋客名、電話或地址"
                  value={quoteSearch}
                  onChange={setQuoteSearch}
                />
              </div>
              <div className="toolbar__right">
                <Button
                  label="新增報價"
                  variant="primary"
                  onClick={() => setView({kind: 'quote-form', id: null})}
                />
              </div>
            </div>

            <div className="data-card">
              <div className="data-card__head">
                <span className="data-card__title">報價一覽</span>
                <span className="data-card__count">
                  {shownQuotations.length} / {data.quotations.length} 張
                </span>
              </div>
              {shownQuotations.length === 0 ? (
                <div className="empty">
                  <div className="empty__icon">
                    <IconInbox size={20} />
                  </div>
                  <p className="empty__title">
                    {data.quotations.length === 0 ? '仲未有報價單' : '搵唔到相符嘅報價單'}
                  </p>
                  <p className="empty__text">
                    {data.quotations.length === 0
                      ? '㩒「新增報價」開第一張，填好客戶同工程項目就得。'
                      : '試下用其他客名、電話或者地址搜尋。'}
                  </p>
                </div>
              ) : (
                <table className="list-table">
                  <thead>
                    <tr>
                      <th>日期</th>
                      <th>客戶</th>
                      <th>電話</th>
                      <th style={{textAlign: 'right'}}>總額</th>
                      <th>狀態</th>
                      <th style={{textAlign: 'right'}}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownQuotations.map(q => (
                      <tr key={q.id}>
                        <td className="td--date" data-label="日期">
                          {formatDate(q.date)}
                        </td>
                        <td data-label="客戶">{clientCell(q.clientName, q.address)}</td>
                        <td className="td--muted" data-label="電話">
                          {q.phone}
                        </td>
                        <td className="td--num" data-label="總額">
                          {formatMoney(totalOf(q.items))}
                        </td>
                        <td className="cell-status" data-label="狀態">
                          {q.invoiceId ? (
                            <span className="badge badge--success">
                              <span className="badge__dot" aria-hidden />
                              已轉發票
                            </span>
                          ) : (
                            <span className="badge badge--neutral">
                              <span className="badge__dot" aria-hidden />
                              未轉發票
                            </span>
                          )}
                        </td>
                        <td className="cell-actions" data-label="操作">
                          <Button
                            label="查看"
                            size="sm"
                            variant="secondary"
                            onClick={() => setView({kind: 'quote-doc', id: q.id})}
                          />
                          {!q.invoiceId && (
                            <>
                              <Button
                                label="修改"
                                size="sm"
                                variant="ghost"
                                onClick={() => setView({kind: 'quote-form', id: q.id})}
                              />
                              <Button
                                label="轉做發票"
                                size="sm"
                                variant="primary"
                                onClick={() => {
                                  setPayAmount('0');
                                  setPayDate(todayISO());
                                  setPayRef('');
                                  setDialog({kind: 'convert', q});
                                }}
                              />
                            </>
                          )}
                          <Button
                            label="刪除"
                            size="sm"
                            variant="ghost"
                            onClick={() => setDialog({kind: 'delete-quotation', q})}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* ---------- invoices ---------- */}
        {view.kind === 'invoices' && (
          <section>
            <div className="page-head">
              <div className="page-head__text">
                <h2>{pageTitle.t}</h2>
                <p>{pageTitle.s}</p>
              </div>
            </div>

            <div className="stats">
              <div className="stat stat--warn">
                <span className="stat__label">未收款</span>
                <span className="stat__value">{unpaid.length}</span>
                <span className="stat__sub">合共 {formatMoney(unpaidTotal)}</span>
              </div>
              <div className="stat">
                <span className="stat__label">已收款</span>
                <span className="stat__value">{paidInvoices.length}</span>
                <span className="stat__sub">合共 {formatMoney(paidTotal)}</span>
              </div>
              <div className="stat stat--muted">
                <span className="stat__label">發票總數</span>
                <span className="stat__value">{data.invoices.length}</span>
                <span className="stat__sub">
                  合計 {formatMoney(unpaidTotal + paidTotal)}
                </span>
              </div>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <TextInput
                  label="搜尋發票"
                  isLabelHidden
                  type="search"
                  placeholder="搜尋客名、電話、地址或編號"
                  value={invoiceSearch}
                  onChange={setInvoiceSearch}
                />
              </div>
            </div>

            <div className="data-card">
              <div className="data-card__head">
                <span className="data-card__title">發票一覽</span>
                <span className="data-card__count">
                  {shownInvoices.length} / {data.invoices.length} 張
                </span>
              </div>
              {shownInvoices.length === 0 ? (
                <div className="empty">
                  <div className="empty__icon">
                    <IconInbox size={20} />
                  </div>
                  <p className="empty__title">
                    {data.invoices.length === 0 ? '仲未有發票' : '搵唔到相符嘅發票'}
                  </p>
                  <p className="empty__text">
                    {data.invoices.length === 0
                      ? '喺報價單嗰度㩒「轉做發票」，發票就會自動出現喺度。'
                      : '試下用其他客名、電話、地址或者發票編號搜尋。'}
                  </p>
                </div>
              ) : (
                <table className="list-table">
                  <thead>
                    <tr>
                      <th>編號</th>
                      <th>日期</th>
                      <th>客戶</th>
                      <th style={{textAlign: 'right'}}>總額</th>
                      <th style={{textAlign: 'right'}}>已收金額</th>
                      <th style={{textAlign: 'right'}}>尚欠尾數</th>
                      <th>狀態</th>
                      <th>收據</th>
                      <th style={{textAlign: 'right'}}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownInvoices.map(i => (
                      <tr key={i.id}>
                        <td className="td--docno" data-label="編號">
                          {i.number}
                        </td>
                        <td className="td--date" data-label="日期">
                          {formatDate(i.date)}
                        </td>
                        <td data-label="客戶">{clientCell(i.clientName, i.address)}</td>
                        <td className="td--num" data-label="總額">
                          {formatMoney(totalOf(i.items))}
                        </td>
                        <td className="td--num" data-label="已收金額">
                          {formatMoney(i.paidAmount || 0)}
                        </td>
                        <td className="td--num" data-label="尚欠尾數">
                          {formatMoney(invoiceBalance(i))}
                        </td>
                        <td className="cell-status" data-label="狀態">
                          {(() => {
                            const s = invoiceStatus(i);
                            return (
                              <span
                                className={`badge ${
                                  s === 'paid'
                                    ? 'badge--success'
                                    : s === 'deposit'
                                      ? 'badge--info'
                                      : 'badge--warning'
                                }`}>
                                <span className="badge__dot" aria-hidden />
                                {paymentStatusLabel(s)}
                              </span>
                            );
                          })()}
                        </td>
                        <td data-label="收據">
                          {receiptById(i.receiptId)?.number ? (
                            <span className="badge badge--brand">
                              {receiptById(i.receiptId)!.number}
                            </span>
                          ) : invoiceStatus(i) === 'paid' ? (
                            <span className="badge badge--info">待開收據</span>
                          ) : (
                            <span className="td--muted">—</span>
                          )}
                        </td>
                        <td className="cell-actions" data-label="操作">
                          <Button
                            label="查看"
                            size="sm"
                            variant="secondary"
                            onClick={() => setView({kind: 'invoice-doc', id: i.id})}
                          />
                          {!i.receiptId && (
                            <Button
                              label="記收款"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setPayAmount(String(i.paidAmount || 0));
                                setPayDate(i.depositDate ?? todayISO());
                                setPayRef(i.depositRef ?? '');
                                setDialog({kind: 'record-payment', inv: i});
                              }}
                            />
                          )}
                          {invoiceStatus(i) === 'paid' && !i.receiptId && (
                            <Button
                              label="開收據"
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                setReceiptDate(todayISO());
                                setDialog({kind: 'receipt', inv: i});
                              }}
                            />
                          )}
                          {i.receiptId && (
                            <Button
                              label="睇收據"
                              size="sm"
                              variant="ghost"
                              onClick={() => setView({kind: 'receipt-doc', id: i.receiptId!})}
                            />
                          )}
                          <Button
                            label="刪除"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              setDialog(
                                i.receiptId
                                  ? {kind: 'delete-invoice-blocked', inv: i}
                                  : {kind: 'delete-invoice', inv: i},
                              )
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* ---------- receipts ---------- */}
        {view.kind === 'receipts' && (
          <section>
            <div className="page-head">
              <div className="page-head__text">
                <h2>{pageTitle.t}</h2>
                <p>{pageTitle.s}</p>
              </div>
            </div>

            <div className="stats">
              <div className="stat">
                <span className="stat__label">收據總數</span>
                <span className="stat__value">{data.receipts.length}</span>
                <span className="stat__sub">
                  合共 {formatMoney(data.receipts.reduce((s, r) => s + totalOf(r.items), 0))}
                </span>
              </div>
              <div className="stat stat--muted">
                <span className="stat__label">對應發票</span>
                <span className="stat__value">
                  {new Set(data.receipts.map(r => r.invoiceId)).size}
                </span>
                <span className="stat__sub">張發票已收訖</span>
              </div>
              <div className="stat stat--warn">
                <span className="stat__label">待開收據</span>
                <span className="stat__value">
                  {data.invoices.filter(i => invoiceStatus(i) === 'paid' && !i.receiptId).length}
                </span>
                <span className="stat__sub">已收但未開收據</span>
              </div>
            </div>

            <div className="toolbar">
              <div className="search-box">
                <TextInput
                  label="搜尋收據"
                  isLabelHidden
                  type="search"
                  placeholder="搜尋客名、收據編號或發票編號"
                  value={receiptSearch}
                  onChange={setReceiptSearch}
                />
              </div>
            </div>

            <div className="data-card">
              <div className="data-card__head">
                <span className="data-card__title">收據一覽</span>
                <span className="data-card__count">
                  {shownReceipts.length} / {data.receipts.length} 張
                </span>
              </div>
              {shownReceipts.length === 0 ? (
                <div className="empty">
                  <div className="empty__icon">
                    <IconInbox size={20} />
                  </div>
                  <p className="empty__title">
                    {data.receipts.length === 0 ? '仲未有收據' : '搵唔到相符嘅收據'}
                  </p>
                  <p className="empty__text">
                    {data.receipts.length === 0
                      ? '發票標記「已收」之後就可以開收據。'
                      : '試下用其他客名、收據編號或者發票編號搜尋。'}
                  </p>
                </div>
              ) : (
                <table className="list-table">
                  <thead>
                    <tr>
                      <th>編號</th>
                      <th>日期</th>
                      <th>客戶</th>
                      <th>對應發票</th>
                      <th style={{textAlign: 'right'}}>已收金額</th>
                      <th style={{textAlign: 'right'}}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shownReceipts.map(r => (
                      <tr key={r.id}>
                        <td className="td--docno" data-label="編號">
                          {r.number}
                        </td>
                        <td className="td--date" data-label="日期">
                          {formatDate(r.date)}
                        </td>
                        <td data-label="客戶">{clientCell(r.clientName, r.address)}</td>
                        <td className="td--docno" data-label="對應發票">
                          {r.invoiceNumber}
                        </td>
                        <td className="td--num" data-label="已收金額">
                          {formatMoney(totalOf(r.items))}
                        </td>
                        <td className="cell-actions" data-label="操作">
                          <Button
                            label="查看"
                            size="sm"
                            variant="secondary"
                            onClick={() => setView({kind: 'receipt-doc', id: r.id})}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {/* ---------- settings ---------- */}
        {view.kind === 'settings' && (
          <section>
            <div className="page-head">
              <div className="page-head__text">
                <h2>{pageTitle.t}</h2>
                <p>{pageTitle.s}</p>
              </div>
            </div>

            <div className="settings">
              <div className="settings-card">
                <div className="settings-card__head">
                  <div className="settings-card__icon">
                    <IconCloud size={18} />
                  </div>
                  <div>
                    <h3 className="settings-card__title">Google Sheet 後端</h3>
                    <p className="settings-card__desc">
                      資料中央倉：報價／發票／收據／編號，一張單一行，你隨時開嚟睇到同備份到。
                    </p>
                  </div>
                </div>
                <div className="settings-card__body">
                  <p>
                    <a href={SHEET_URL} target="_blank" rel="noreferrer">
                      「報價及發票系統資料」Google Sheet
                    </a>
                  </p>
                  <div className="settings-note">
                    <IconAlert size={16} />
                    <span>
                      同步係成份狀態一齊寫返去 Sheet；同一時間只用一部機改單最穩陣。
                    </span>
                  </div>
                </div>
              </div>

              <div className="settings-card">
                <div className="settings-card__head">
                  <div className="settings-card__icon">
                    <IconKey size={18} />
                  </div>
                  <div>
                    <h3 className="settings-card__title">呢部機嘅存取權限</h3>
                    <p className="settings-card__desc">
                      未設定密鑰嗰陣，資料只存喺呢部機嘅瀏覽器。入咗密鑰就會同 Sheet 同步。
                    </p>
                  </div>
                </div>
                <div className="settings-card__body">
                  {secret ? (
                    <>
                      <p>
                        呢部機已設定存取密鑰。當前同步狀態：
                        <strong>{syncLabel}</strong>
                      </p>
                      <Button
                        label="移除呢部機嘅密鑰（停止同步）"
                        variant="secondary"
                        onClick={clearSecret}
                      />
                    </>
                  ) : (
                    <>
                      <div className="toolbar" style={{marginBottom: 0}}>
                        <div className="search-box">
                          <TextInput
                            label="存取密鑰"
                            isLabelHidden
                            type="password"
                            placeholder="貼上存取密鑰"
                            value={secretInput}
                            onChange={setSecretInput}
                          />
                        </div>
                        <Button label="儲存密鑰並同步" variant="primary" onClick={applySecret} />
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ---------- quotation form ---------- */}
        {view.kind === 'quote-form' && (
          <QuoteForm
            initial={view.id ? data.quotations.find(q => q.id === view.id) : undefined}
            onSave={saveQuotation}
            onCancel={() => setView({kind: 'quotations'})}
          />
        )}

        {/* ---------- documents (單據本體樣式完全冇改) ---------- */}
        {view.kind === 'quote-doc' &&
          (() => {
            const q = data.quotations.find(x => x.id === view.id);
            if (!q) return <p className="empty-note">搵唔到呢張報價單。</p>;
            const inv = invoiceById(q.invoiceId);
            return (
              <div className="doc-wrap">
                <div className="doc-wrap__bar no-print">
                  <span className="doc-wrap__title">
                    <IconQuote size={14} />
                    報價單
                  </span>
                  <span className="doc-wrap__spacer" />
                  <Button
                    label="返回清單"
                    size="sm"
                    variant="secondary"
                    onClick={() => setView({kind: 'quotations'})}
                  />
                  <Button
                    label="列印／存 PDF"
                    size="sm"
                    variant="secondary"
                    onClick={() => window.print()}
                  />
                  {inv ? (
                    <Button
                      label={`睇發票 ${inv.number}`}
                      size="sm"
                      variant="primary"
                      onClick={() => setView({kind: 'invoice-doc', id: inv.id})}
                    />
                  ) : (
                    <Button
                      label="轉做發票"
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setPayAmount('0');
                        setPayDate(todayISO());
                        setPayRef('');
                        setDialog({kind: 'convert', q});
                      }}
                    />
                  )}
                </div>
                <DocView
                  title="報價單"
                  dateISO={q.date}
                  clientName={q.clientName}
                  phone={q.phone}
                  address={q.address}
                  items={q.items}
                  validityUntilISO={addMonthsISO(q.date, 6)}
                />
              </div>
            );
          })()}

        {view.kind === 'invoice-doc' &&
          (() => {
            const inv = data.invoices.find(x => x.id === view.id);
            if (!inv) return <p className="empty-note">搵唔到呢張發票。</p>;
            const receipt = receiptById(inv.receiptId);
            return (
              <div className="doc-wrap">
                <div className="doc-wrap__bar no-print">
                  <span className="doc-wrap__title">
                    <IconInvoice size={14} />
                    發票
                  </span>
                  <span className="doc-wrap__spacer" />
                  <Button
                    label="返回清單"
                    size="sm"
                    variant="secondary"
                    onClick={() => setView({kind: 'invoices'})}
                  />
                  <Button
                    label="列印／存 PDF"
                    size="sm"
                    variant="secondary"
                    onClick={() => window.print()}
                  />
                  {!receipt && (
                    <Button
                      label="記收款"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setPayAmount(String(inv.paidAmount || 0));
                        setPayDate(inv.depositDate ?? todayISO());
                        setPayRef(inv.depositRef ?? '');
                        setDialog({kind: 'record-payment', inv});
                      }}
                    />
                  )}
                  {invoiceStatus(inv) === 'paid' && !receipt && (
                    <Button
                      label="開收據"
                      size="sm"
                      variant="primary"
                      onClick={() => {
                        setReceiptDate(todayISO());
                        setDialog({kind: 'receipt', inv});
                      }}
                    />
                  )}
                  {receipt && (
                    <Button
                      label={`睇收據 ${receipt.number}`}
                      size="sm"
                      variant="primary"
                      onClick={() => setView({kind: 'receipt-doc', id: receipt.id})}
                    />
                  )}
                </div>
                <DocView
                  title="發票"
                  numberLabel="發票編號"
                  number={inv.number}
                  dateISO={inv.date}
                  clientName={inv.clientName}
                  phone={inv.phone}
                  address={inv.address}
                  items={inv.items}
                  paidAmount={inv.paidAmount}
                  depositDateISO={inv.depositDate}
                />
              </div>
            );
          })()}

        {view.kind === 'receipt-doc' &&
          (() => {
            const r = data.receipts.find(x => x.id === view.id);
            if (!r) return <p className="empty-note">搵唔到呢張收據。</p>;
            return (
              <div className="doc-wrap">
                <div className="doc-wrap__bar no-print">
                  <span className="doc-wrap__title">
                    <IconReceipt size={14} />
                    收據
                  </span>
                  <span className="doc-wrap__spacer" />
                  <Button
                    label="返回清單"
                    size="sm"
                    variant="secondary"
                    onClick={() => setView({kind: 'receipts'})}
                  />
                  <Button
                    label="列印／存 PDF"
                    size="sm"
                    variant="secondary"
                    onClick={() => window.print()}
                  />
                  <Button
                    label="睇返發票"
                    size="sm"
                    variant="secondary"
                    onClick={() => setView({kind: 'invoice-doc', id: r.invoiceId})}
                  />
                </div>
                <DocView
                  title="收據"
                  numberLabel="收據編號"
                  number={r.number}
                  dateISO={r.date}
                  clientName={r.clientName}
                  phone={r.phone}
                  address={r.address}
                  items={r.items}
                  invoiceNumber={r.invoiceNumber}
                />
              </div>
            );
          })()}

        {/* ---------- dialogs ---------- */}

        {dialog?.kind === 'convert' && (
          <ConfirmDialog
            title="轉做發票"
            confirmLabel="轉做發票"
            onCancel={() => setDialog(null)}
            onConfirm={() =>
              convertQuotation(dialog.q, {
                amount: Number(payAmount) || 0,
                date: payDate,
                ref: payRef,
              })
            }>
            <p>將呢張報價單轉做發票？</p>
            <div className="dialog-detail">
              客戶：<strong>{dialog.q.clientName}</strong>
              <br />
              日期：<strong>{formatDate(dialog.q.date)}</strong>
              <br />
              總額：<strong>{formatMoney(totalOf(dialog.q.items))}</strong>
            </div>
            <div className="date-field">
              <label htmlFor="convert-deposit-amount">已收訂金（HK$，未收就留 0）</label>
              <input
                id="convert-deposit-amount"
                type="number"
                min="0"
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
              />
            </div>
            <div className="date-field">
              <label htmlFor="convert-deposit-date">訂金日期</label>
              <input
                id="convert-deposit-date"
                type="date"
                value={payDate}
                onChange={e => setPayDate(e.target.value)}
              />
            </div>
            <div className="date-field">
              <label htmlFor="convert-deposit-ref">參考編號（例如轉數快編號）</label>
              <input
                id="convert-deposit-ref"
                type="text"
                value={payRef}
                onChange={e => setPayRef(e.target.value)}
                placeholder="例如 NC0123456789"
              />
            </div>
            <p>轉咗之後，報價單唔可以再改，發票會自動攞下一個編號。</p>
          </ConfirmDialog>
        )}

        {dialog?.kind === 'record-payment' && (
          <ConfirmDialog
            title="記收款"
            confirmLabel="儲存收款記錄"
            onCancel={() => setDialog(null)}
            onConfirm={() =>
              recordPayment(dialog.inv, Number(payAmount) || 0, payDate, payRef)
            }>
            <p>
              幫發票 {dialog.inv.number}（{dialog.inv.clientName}）記收款。
            </p>
            <div className="dialog-detail">
              總額：<strong>{formatMoney(totalOf(dialog.inv.items))}</strong>
              <br />
              尚欠尾數：<strong>{formatMoney(invoiceBalance(dialog.inv))}</strong>
            </div>
            <div className="date-field">
              <label htmlFor="pay-amount">已收金額（HK$，累計數）</label>
              <input
                id="pay-amount"
                type="number"
                min="0"
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
              />
            </div>
            <div className="date-field">
              <label htmlFor="pay-date">訂金／收款日期</label>
              <input
                id="pay-date"
                type="date"
                value={payDate}
                onChange={e => setPayDate(e.target.value)}
              />
            </div>
            <div className="date-field">
              <label htmlFor="pay-ref">參考編號（例如轉數快編號）</label>
              <input
                id="pay-ref"
                type="text"
                value={payRef}
                onChange={e => setPayRef(e.target.value)}
                placeholder="例如 NC0123456789"
              />
            </div>
            <p>
              已收金額係累計數：收到尾數嗰陣改做全數，狀態會自動變「已收齊」，之後就可以開收據。改返
              0 即係清走收款記錄。
            </p>
          </ConfirmDialog>
        )}

        {dialog?.kind === 'delete-quotation' && (
          <ConfirmDialog
            title="刪除報價單"
            confirmLabel="確認刪除"
            isDestructive
            onCancel={() => setDialog(null)}
            onConfirm={() => deleteQuotation(dialog.q)}>
            <p>真係要刪呢張報價單？</p>
            <div className="dialog-detail">
              客戶：<strong>{dialog.q.clientName}</strong>
              <br />
              日期：<strong>{formatDate(dialog.q.date)}</strong>
              <br />
              總額：<strong>{formatMoney(totalOf(dialog.q.items))}</strong>
            </div>
            {dialog.q.invoiceId && (
              <p>
                注意：呢張報價已經轉咗發票 {invoiceById(dialog.q.invoiceId)?.number}
                。刪報價唔會刪張發票，張發票會保留。
              </p>
            )}
          </ConfirmDialog>
        )}

        {dialog?.kind === 'delete-invoice' && (
          <ConfirmDialog
            title="刪除發票"
            confirmLabel="確認刪除"
            isDestructive
            onCancel={() => setDialog(null)}
            onConfirm={() => deleteInvoice(dialog.inv)}>
            <p>真係要刪呢張發票？</p>
            <div className="dialog-detail">
              客戶：<strong>{dialog.inv.clientName}</strong>
              <br />
              編號：<strong>{dialog.inv.number}</strong>
              <br />
              總額：<strong>{formatMoney(totalOf(dialog.inv.items))}</strong>
            </div>
            <p>刪咗之後，呢個編號唔會再用返。</p>
          </ConfirmDialog>
        )}

        {dialog?.kind === 'delete-invoice-blocked' && (
          <ConfirmDialog
            title="刪唔到"
            confirmLabel="知道"
            onCancel={() => setDialog(null)}
            onConfirm={() => setDialog(null)}>
            <p>
              發票 {dialog.inv.number}（{dialog.inv.clientName}）已經開咗收據{' '}
              {receiptById(dialog.inv.receiptId)?.number}，唔可以刪除。
            </p>
          </ConfirmDialog>
        )}

        {dialog?.kind === 'receipt-number-taken' && (
          <ConfirmDialog
            title="開唔到收據"
            confirmLabel="知道"
            onCancel={() => setDialog(null)}
            onConfirm={() => setDialog(null)}>
            <p>
              收據編號 {dialog.existing.number} 已經用咗，對應發票 {dialog.existing.invoiceNumber}
              （{dialog.existing.clientName}）。
            </p>
            <p>
              已有收據保持原樣，系統唔會改編號，亦唔會改派另一個編號。發票 {dialog.inv.number} 唔可以用 {dialog.existing.number} 開系統收據。
            </p>
          </ConfirmDialog>
        )}

        {dialog?.kind === 'receipt' && (
          <ConfirmDialog
            title="開收據"
            confirmLabel="開收據"
            onCancel={() => setDialog(null)}
            onConfirm={() => issueReceipt(dialog.inv, receiptDate)}>
            <p>幫呢張發票開收據？</p>
            <div className="dialog-detail">
              客戶：<strong>{dialog.inv.clientName}</strong>
              <br />
              發票編號：<strong>{dialog.inv.number}</strong>
              <br />
              金額：<strong>{formatMoney(totalOf(dialog.inv.items))}</strong>
            </div>
            <div className="date-field">
              <label htmlFor="receipt-date">收款日期</label>
              <input
                id="receipt-date"
                type="date"
                value={receiptDate}
                onChange={e => setReceiptDate(e.target.value)}
              />
            </div>
          </ConfirmDialog>
        )}
      </div>
    </>
  );
}

// ---------- quotation form ----------

interface QuoteFormProps {
  initial?: Quotation;
  onSave: (fields: Omit<Quotation, 'id' | 'invoiceId'>, id: string | null) => void;
  onCancel: () => void;
}

function QuoteForm({initial, onSave, onCancel}: QuoteFormProps) {
  const [clientName, setClientName] = useState(initial?.clientName ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [items, setItems] = useState<LineItem[]>(
    initial?.items.map(i => ({...i})) ?? [{id: uid(), name: '', amount: 0}],
  );
  const [error, setError] = useState('');

  const setItem = (id: string, patch: Partial<LineItem>) =>
    setItems(prev => prev.map(i => (i.id === id ? {...i, ...patch} : i)));

  const submit = () => {
    const cleanItems = items
      .map(i => ({...i, name: i.name.trim(), amount: Number(i.amount) || 0}))
      .filter(i => i.name);
    if (!clientName.trim()) {
      setError('請入客戶公司名。');
      return;
    }
    if (cleanItems.length === 0) {
      setError('請至少入一個工程項目。');
      return;
    }
    onSave(
      {
        clientName: clientName.trim(),
        phone: phone.trim(),
        address: address.trim(),
        date,
        items: cleanItems,
      },
      initial?.id ?? null,
    );
  };

  return (
    <section className="form-card">
      <div className="form-card__head">
        <h2>{initial ? '修改報價' : '新增報價'}</h2>
        <p>填好客戶資料同工程項目，儲存後就可以出報價單。</p>
      </div>

      <div className="form-section">
        <h3 className="form-section__title">客戶資料</h3>
        <div className="form-grid">
          <TextInput label="客戶公司名" value={clientName} onChange={setClientName} />
          <TextInput label="聯絡電話" value={phone} onChange={setPhone} />
          <div className="full">
            <TextInput label="地址" value={address} onChange={setAddress} />
          </div>
          <div className="date-field">
            <label htmlFor="quote-date">報價日期</label>
            <input
              id="quote-date"
              type="date"
              value={date}
              onChange={e => setDate(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="form-section">
        <h3 className="form-section__title">工程項目</h3>
        <div className="item-editor">
          {items.map(item => (
            <div className="item-row" key={item.id}>
              <TextInput
                label="項目"
                isLabelHidden
                placeholder="項目名稱"
                value={item.name}
                onChange={v => setItem(item.id, {name: v})}
              />
              <TextInput
                label="金額"
                isLabelHidden
                placeholder="金額 HK$"
                inputMode="decimal"
                value={item.amount === 0 ? '' : String(item.amount)}
                onChange={v => setItem(item.id, {amount: Number(v.replace(/[^0-9.]/g, '')) || 0})}
              />
              <Button
                label="移除"
                variant="ghost"
                size="sm"
                onClick={() => setItems(prev => prev.filter(i => i.id !== item.id))}
              />
            </div>
          ))}
        </div>
        <div style={{marginTop: 'var(--sp-3)'}}>
          <Button
            label="加多一行"
            variant="secondary"
            size="sm"
            onClick={() => setItems(prev => [...prev, {id: uid(), name: '', amount: 0}])}
          />
        </div>
      </div>

      <div className="form-section">
        <div className="form-total">
          <span className="form-total__label">總額</span>
          <span className="form-total__value">{formatMoney(totalOf(items))}</span>
        </div>
        {error && (
          <p className="form-error" style={{marginTop: 'var(--sp-3)'}}>
            <IconAlert size={14} />
            {error}
          </p>
        )}
      </div>

      <div className="form-actions">
        <Button label="儲存" variant="primary" onClick={submit} />
        <Button label="取消" variant="secondary" onClick={onCancel} />
      </div>
    </section>
  );
}

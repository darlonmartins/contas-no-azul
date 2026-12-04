import React, { useEffect, useState, useCallback } from 'react';
import {
  getBills, createBill, updateBill, payBill, unpayBill, deleteBill, copyMonth,
} from '../services/billService';
import api from '../services/api';
import { toast } from 'react-toastify';
import {
  PlusCircle, ChevronLeft, ChevronRight, Check, Trash2, Pencil,
  CreditCard, Home, Zap, Droplets, Wifi, Phone, Key, TrendingDown,
  Repeat, Tag, Copy, X, Circle, Download, Wallet, Undo2,
} from 'lucide-react';

/* ─── helpers ─────────────────────────────────────────────────────── */
const fmt = (v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const toMonthStr = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const monthLabel = (str) => {
  const [y, m] = str.split('-');
  const names = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  return `${names[parseInt(m, 10) - 1]} ${y}`;
};

/* ─── category config ──────────────────────────────────────────────── */
const CATEGORIES = [
  { value: 'cartao',      label: 'Cartão de crédito', icon: CreditCard,   color: '#7c3aed', bg: '#f5f3ff' },
  { value: 'moradia',     label: 'Moradia',            icon: Home,         color: '#0ea5e9', bg: '#f0f9ff' },
  { value: 'energia',     label: 'Energia',            icon: Zap,          color: '#f59e0b', bg: '#fffbeb' },
  { value: 'agua',        label: 'Água',               icon: Droplets,     color: '#06b6d4', bg: '#ecfeff' },
  { value: 'internet',    label: 'Internet',           icon: Wifi,         color: '#3b82f6', bg: '#eff6ff' },
  { value: 'telefone',    label: 'Telefone',           icon: Phone,        color: '#10b981', bg: '#f0fdf4' },
  { value: 'aluguel',     label: 'Aluguel',            icon: Key,          color: '#f97316', bg: '#fff7ed' },
  { value: 'emprestimo',  label: 'Empréstimo/Dívida',  icon: TrendingDown, color: '#ef4444', bg: '#fef2f2' },
  { value: 'assinatura',  label: 'Assinatura',         icon: Repeat,       color: '#8b5cf6', bg: '#faf5ff' },
  { value: 'outros',      label: 'Outros',             icon: Tag,          color: '#64748b', bg: '#f8fafc' },
];

const getCat = (value) => CATEGORIES.find((c) => c.value === value) || CATEGORIES[CATEGORIES.length - 1];

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const EMPTY_FORM = { name: '', amount: '', dueDay: '', category: 'outros', notes: '' };

/* ═══════════════════════════════════════════════════════════════════ */
const ContasAPagar = () => {
  const today = new Date();
  const [monthDate, setMonthDate] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const month = toMonthStr(monthDate);

  const [bills, setBills]           = useState([]);
  const [loading, setLoading]       = useState(true);
  const [showModal, setShowModal]   = useState(false);
  const [editing, setEditing]       = useState(null);
  const [form, setForm]             = useState(EMPTY_FORM);
  const [saving, setSaving]         = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [showCopy, setShowCopy]     = useState(false);
  const [filterCat, setFilterCat]   = useState('all');

  // Pagamento
  const [accounts, setAccounts]     = useState([]);
  const [payTarget, setPayTarget]   = useState(null);   // conta sendo paga
  const [payForm, setPayForm]       = useState({ amount: '', paymentDate: '', accountId: '' });
  const [paying, setPaying]         = useState(false);
  const [unpayTarget, setUnpayTarget] = useState(null); // conta paga sendo desfeita

  // Import modal
  const [showImport, setShowImport]       = useState(false);
  const [importItems, setImportItems]     = useState([]);
  const [importLoading, setImportLoading] = useState(false);
  const [importSaving, setImportSaving]   = useState(false);
  const [selectedImport, setSelectedImport] = useState({});

  /* fetch bills */
  const fetchBills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getBills(month);
      setBills(res.data);
    } catch {
      toast.error('Erro ao carregar contas.');
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => { fetchBills(); }, [fetchBills]);

  const fetchAccounts = useCallback(async () => {
    try {
      const res = await api.get('/accounts');
      setAccounts(res.data || []);
    } catch { /* sem carteiras: só marcar como paga continua funcionando */ }
  }, []);

  useEffect(() => { fetchAccounts(); }, [fetchAccounts]);

  const accountName = (id) => accounts.find((a) => a.id === id)?.name;

  /* nav */
  const prevMonth = () => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1));
  const nextMonth = () => setMonthDate(new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 1));

  /* pagar / marcar como paga / desfazer */
  const handleToggle = (bill) => {
    if (bill.paid) setUnpayTarget(bill);
    else openPay(bill);
  };

  const openPay = (bill) => {
    const main = accounts.find((a) => a.isMain);
    setPayForm({
      amount: parseFloat(bill.amount || 0).toFixed(2),
      paymentDate: todayISO(),
      accountId: main ? String(main.id) : '',
    });
    setPayTarget(bill);
    fetchAccounts();
  };

  const submitPay = async (registerPayment) => {
    if (!payTarget) return;
    const amount = parseFloat(String(payForm.amount).replace(',', '.'));
    if (!amount || amount <= 0) return toast.error('Informe um valor válido.');
    if (registerPayment && !payForm.accountId) return toast.error('Selecione a carteira de onde saiu o pagamento.');

    setPaying(true);
    try {
      const res = await payBill(payTarget.id, {
        amount,
        paymentDate: payForm.paymentDate || todayISO(),
        accountId: registerPayment ? Number(payForm.accountId) : null,
      });
      if (res.data?.alreadyPaid) toast.info(res.data.message);
      else if (registerPayment) toast.success(payTarget.category === 'cartao'
        ? 'Pagamento registrado e fatura marcada como paga em Cartões!'
        : 'Pagamento registrado!');
      else toast.success('Conta marcada como paga.');
      setPayTarget(null);
      fetchBills();
      fetchAccounts();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Erro ao pagar conta.');
    } finally { setPaying(false); }
  };

  const confirmUnpay = async () => {
    if (!unpayTarget) return;
    try {
      await unpayBill(unpayTarget.id);
      toast.success('Pagamento desfeito.');
      setUnpayTarget(null);
      fetchBills();
      fetchAccounts();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Erro ao desfazer pagamento.');
    }
  };

  /* open modal */
  const openCreate = () => { setEditing(null); setForm(EMPTY_FORM); setShowModal(true); };
  const openEdit   = (bill) => {
    setEditing(bill);
    setForm({ name: bill.name, amount: bill.amount, dueDay: bill.dueDay, category: bill.category, notes: bill.notes || '' });
    setShowModal(true);
  };

  /* save */
  const handleSave = async () => {
    if (!form.name || !form.dueDay) return toast.error('Preencha o nome e o dia de vencimento.');
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        amount: parseFloat(String(form.amount).replace(',', '.')) || 0,
        dueDay: parseInt(form.dueDay, 10),
        month,
        category: form.category,
        notes: form.notes,
      };
      if (editing) {
        await updateBill(editing.id, payload);
        toast.success('Conta atualizada!');
      } else {
        await createBill(payload);
        toast.success('Conta adicionada!');
      }
      setShowModal(false);
      fetchBills();
    } catch { toast.error('Erro ao salvar conta.'); }
    finally { setSaving(false); }
  };

  /* delete */
  const handleDelete = async () => {
    if (!confirmDel) return;
    try {
      await deleteBill(confirmDel);
      toast.success('Conta removida.');
      setConfirmDel(null);
      fetchBills();
    } catch { toast.error('Erro ao remover conta.'); }
  };

  /* copy month */
  const handleCopyMonth = async () => {
    const prevDate = new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1);
    try {
      await copyMonth(toMonthStr(prevDate), month);
      toast.success(`Contas de ${monthLabel(toMonthStr(prevDate))} copiadas!`);
      setShowCopy(false);
      fetchBills();
    } catch { toast.error('Erro ao copiar contas.'); }
  };

  /* ── IMPORT: busca cartões + despesas fixas ── */
  const openImport = async () => {
    setShowImport(true);
    setImportLoading(true);
    setSelectedImport({});

    try {
      // 1) Cartões — busca todos e depois a fatura de cada um para o mês
      const cardsRes = await api.get('/cards/with-available-limit');
      const cards = cardsRes.data || [];

      const cardItems = [];
      await Promise.all(cards.map(async (card) => {
        try {
          // Garante que a invoice existe
          const invRes = await api.post('/invoices/create', { cardId: card.id, month });
          const invoicePaid = !!invRes.data?.invoice?.paid;
          // Busca o total de transações do período
          const txRes = await api.get(`/transactions/by-card/${card.id}`, { params: { month } });
          const transactions = txRes.data?.transactions || [];
          const total = transactions.reduce((s, t) => s + parseFloat(t.amount || 0), 0);

          if (total > 0) {
            cardItems.push({
              key: `card-${card.id}`,
              name: card.name,
              amount: total,
              dueDay: card.dueDate,
              category: 'cartao',
              notes: `Fatura ${monthLabel(month)}`,
              cardId: card.id,
              paid: invoicePaid,
            });
          }
        } catch { /* ignora cartão sem fatura */ }
      }));

      // 2) Despesas fixas — somente tipo expense (não despesa_cartao) com parcelas futuras
      const fixedRes = await api.get('/fixed-expenses');
      const fixed = fixedRes.data || [];

      const fixedItems = fixed
        .filter(g => g.type === 'expense' && g.remainingInstallments > 0 && g.nextDate)
        .map(g => {
          // Extrai o dia da próxima data (nextDate: "YYYY-MM-DD")
          const dueDay = parseInt(g.nextDate.split('-')[2], 10);
          return {
            key: `fixed-${g.fixedGroupId}`,
            name: g.title,
            amount: g.amount,
            dueDay,
            category: 'outros',
            fixedGroupId: g.fixedGroupId,
            notes: `Despesa fixa${g.totalInstallments > 1 ? ` (${g.paidInstallments + 1}/${g.totalInstallments})` : ''}`,
          };
        });

      // Monta lista completa, marcando quais já existem no mês
      const existingByName = {};
      bills.forEach(b => { existingByName[b.name.toLowerCase()] = b; });

      const allItems = [...cardItems, ...fixedItems].map(item => {
        const existing = existingByName[item.name.toLowerCase()];
        return {
          ...item,
          alreadyExists: !!existing,
          existingId: existing?.id || null,
          existingAmount: existing ? parseFloat(existing.amount) : null,
        };
      });

      setImportItems(allItems);

      // Pré-seleciona os que ainda não existem
      const preSelected = {};
      allItems.forEach(item => {
        if (!item.alreadyExists) preSelected[item.key] = true;
      });
      setSelectedImport(preSelected);

    } catch {
      toast.error('Erro ao buscar dados para importação.');
    } finally {
      setImportLoading(false);
    }
  };

  const handleImport = async () => {
    const toImport = importItems.filter(item => selectedImport[item.key]);
    const toUpdate = importItems.filter(item => item.alreadyExists && selectedImport[`update-${item.key}`]);
    if (!toImport.length && !toUpdate.length) return toast.error('Selecione pelo menos uma conta.');

    setImportSaving(true);
    try {
      await Promise.all([
        ...toImport.map(item =>
          createBill({ name: item.name, amount: item.amount, dueDay: item.dueDay, month, category: item.category, notes: item.notes, paid: !!item.paid, cardId: item.cardId || null, fixedGroupId: item.fixedGroupId || null })
        ),
        ...toUpdate.map(item =>
          updateBill(item.existingId, { amount: item.amount, dueDay: item.dueDay, notes: item.notes, ...(item.cardId ? { cardId: item.cardId } : {}), ...(item.fixedGroupId ? { fixedGroupId: item.fixedGroupId } : {}) })
        ),
      ]);
      const total = toImport.length + toUpdate.length;
      toast.success(`${total} conta(s) importada(s)/atualizada(s)!`);
      setShowImport(false);
      fetchBills();
    } catch {
      toast.error('Erro ao importar contas.');
    } finally {
      setImportSaving(false);
    }
  };

  /* computed */
  const filtered      = filterCat === 'all' ? bills : bills.filter((b) => b.category === filterCat);
  const totalAll      = bills.reduce((s, b) => s + parseFloat(b.amount || 0), 0);
  const totalPaid     = bills.filter((b) => b.paid).reduce((s, b) => s + parseFloat(b.amount || 0), 0);
  const payIsCard     = payTarget?.category === 'cartao';
  const totalPending  = totalAll - totalPaid;
  const paidCount     = bills.filter((b) => b.paid).length;

  const isOverdue = (bill) => {
    if (bill.paid) return false;
    return month === toMonthStr(today) && bill.dueDay < today.getDate();
  };
  const isDueSoon = (bill) => {
    if (bill.paid) return false;
    if (month !== toMonthStr(today)) return false;
    const diff = bill.dueDay - today.getDate();
    return diff >= 0 && diff <= 3;
  };

  /* ── render ── */
  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
        .cp-page { font-family: 'DM Sans', sans-serif; }
        .cp-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 24px; }
        @media(max-width:640px){ .cp-summary { grid-template-columns: 1fr; } }
        .cp-sum-card { background: #fff; border: 1.5px solid #f1f5f9; border-radius: 16px; padding: 18px 20px; display: flex; flex-direction: column; gap: 4px; }
        .cp-sum-label { font-size: 12px; font-weight: 600; color: #94a3b8; letter-spacing: .4px; text-transform: uppercase; }
        .cp-sum-value { font-size: 22px; font-weight: 700; color: #0f172a; }
        .cp-filter-btn { padding: 6px 14px; border-radius: 8px; border: 1.5px solid #e2e8f0; font-size: 12px; font-weight: 600; font-family: 'DM Sans', sans-serif; cursor: pointer; background: #fff; color: #64748b; transition: all .15s; white-space: nowrap; }
        .cp-filter-btn:hover { background: #f8fafc; }
        .cp-filter-btn.active { background: #0f172a; color: #fff; border-color: #0f172a; }
        .cp-bill { background: #fff; border: 1.5px solid #f1f5f9; border-radius: 14px; padding: 14px 18px; display: flex; align-items: center; gap: 14px; transition: box-shadow .15s, border-color .15s; }
        .cp-bill:hover { box-shadow: 0 2px 12px rgba(0,0,0,.06); border-color: #e2e8f0; }
        .cp-bill.paid { opacity: .6; }
        .cp-bill.overdue { border-left: 3px solid #ef4444; }
        .cp-bill.due-soon { border-left: 3px solid #f59e0b; }
        .cp-check { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #cbd5e1; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: all .15s; }
        .cp-check:hover { border-color: #0f172a; }
        .cp-check.checked { background: #16a34a; border-color: #16a34a; }
        .cp-cat-icon { width: 36px; height: 36px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .cp-action { background: none; border: none; cursor: pointer; color: #94a3b8; padding: 4px; border-radius: 6px; transition: color .15s, background .15s; display: flex; }
        .cp-action:hover { background: #f1f5f9; color: #475569; }
        .cp-action.del:hover { background: #fef2f2; color: #ef4444; }
        .cp-progress { height: 6px; background: #f1f5f9; border-radius: 99px; overflow: hidden; margin-top: 6px; }
        .cp-progress-fill { height: 100%; border-radius: 99px; background: #16a34a; transition: width .4s; }
        .cp-overlay { position: fixed; inset: 0; background: rgba(15,23,42,.55); backdrop-filter: blur(4px); z-index: 999; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .cp-modal { background: #fff; border-radius: 18px; width: 100%; max-width: 480px; box-shadow: 0 24px 60px rgba(0,0,0,.18); overflow: hidden; }
        .cp-modal-head { background: #0f172a; padding: 20px 24px; display: flex; align-items: center; justify-content: space-between; }
        .cp-modal-body { padding: 24px; display: flex; flex-direction: column; gap: 16px; }
        .cp-label { font-size: 12px; font-weight: 600; color: #64748b; margin-bottom: 5px; display: block; }
        .cp-input { width: 100%; padding: 10px 12px; border: 1.5px solid #e2e8f0; border-radius: 9px; font-size: 14px; font-family: 'DM Sans', sans-serif; color: #0f172a; background: #f8fafc; outline: none; transition: border-color .15s; box-sizing: border-box; }
        .cp-input:focus { border-color: #0f172a; background: #fff; }
        .cp-cat-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
        .cp-cat-opt { padding: 8px 10px; border-radius: 9px; border: 1.5px solid #e2e8f0; display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12px; font-weight: 500; font-family: 'DM Sans', sans-serif; color: #475569; transition: all .15s; background: #f8fafc; }
        .cp-cat-opt:hover { border-color: #94a3b8; }
        .cp-cat-opt.selected { border-color: transparent; color: #fff; }
        .cp-btn-primary { background: #0f172a; color: #fff; border: none; padding: 11px 24px; border-radius: 9px; font-size: 14px; font-weight: 600; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: opacity .15s; }
        .cp-btn-primary:hover { opacity: .85; }
        .cp-btn-primary:disabled { opacity: .5; cursor: not-allowed; }
        .cp-btn-ghost { background: #f1f5f9; color: #64748b; border: none; padding: 11px 20px; border-radius: 9px; font-size: 14px; font-weight: 500; font-family: 'DM Sans', sans-serif; cursor: pointer; transition: background .15s; }
        .cp-btn-ghost:hover { background: #e2e8f0; }
        .cp-skeleton { height: 68px; border-radius: 14px; background: linear-gradient(90deg, #f8fafc 25%, #f1f5f9 50%, #f8fafc 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; margin-bottom: 10px; }
        @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }

        .cp-pay-btn { display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 8px; border: 1.5px solid #bbf7d0; background: #f0fdf4; color: #15803d; font-size: 12px; font-weight: 600; font-family: 'DM Sans', sans-serif; cursor: pointer; flex-shrink: 0; transition: all .15s; }
        .cp-pay-btn:hover { background: #16a34a; border-color: #16a34a; color: #fff; }
        .cp-btn-green { background: #16a34a; }
        .cp-note { font-size: 12px; line-height: 1.5; padding: 10px 12px; border-radius: 9px; background: #f5f3ff; color: #5b21b6; }
        html.dark .cp-pay-btn { background: #052e16; border-color: #166534; color: #4ade80; }
        html.dark .cp-note { background: #2e1065; color: #ddd6fe; }

        /* import items */
        .cp-import-item { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; border: 1.5px solid #f1f5f9; cursor: pointer; transition: border-color .15s, background .15s; }
        .cp-import-item:hover { border-color: #cbd5e1; background: #fafafa; }
        .cp-import-item.selected { border-color: #0f172a; background: #f8fafc; }
        .cp-import-item.exists { opacity: .5; }
        .cp-import-check { width: 18px; height: 18px; border-radius: 5px; border: 2px solid #cbd5e1; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all .15s; }
        .cp-import-check.on { background: #0f172a; border-color: #0f172a; }

        /* dark */
        html.dark .cp-sum-card, html.dark .cp-bill, html.dark .cp-modal { background: #1e293b; border-color: #334155; }
        html.dark .cp-sum-label { color: #64748b; }
        html.dark .cp-sum-value { color: #f1f5f9; }
        html.dark .cp-input { background: #0f172a; border-color: #334155; color: #f1f5f9; }
        html.dark .cp-input:focus { border-color: #94a3b8; background: #1e293b; }
        html.dark .cp-cat-opt { background: #0f172a; border-color: #334155; color: #94a3b8; }
        html.dark .cp-filter-btn { background: #1e293b; border-color: #334155; color: #94a3b8; }
        html.dark .cp-filter-btn.active { background: #f1f5f9; color: #0f172a; border-color: #f1f5f9; }
        html.dark .cp-action:hover { background: #334155; color: #94a3b8; }
        html.dark .cp-skeleton { background: linear-gradient(90deg, #1e293b 25%, #334155 50%, #1e293b 75%); background-size: 200% 100%; }
        html.dark .cp-btn-ghost { background: #334155; color: #94a3b8; }
        html.dark .cp-btn-ghost:hover { background: #475569; }
        html.dark .cp-progress { background: #334155; }
        html.dark .cp-import-item { border-color: #334155; }
        html.dark .cp-import-item:hover { border-color: #475569; background: #0f172a; }
        html.dark .cp-import-item.selected { border-color: #94a3b8; background: #0f172a; }
      `}</style>

      <div className="cp-page">

        {/* ── Header ── */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700, color: '#0f172a' }}>Contas a Pagar</h1>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: '#94a3b8' }}>
              {paidCount} de {bills.length} conta{bills.length !== 1 ? 's' : ''} paga{paidCount !== 1 ? 's' : ''}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="cp-btn-ghost" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }} onClick={openImport}>
              <Download size={15} /> Importar
            </button>
            {bills.length === 0 && (
              <button className="cp-btn-ghost" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }} onClick={() => setShowCopy(true)}>
                <Copy size={15} /> Copiar mês anterior
              </button>
            )}
            <button className="cp-btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={openCreate}>
              <PlusCircle size={16} /> Nova conta
            </button>
          </div>
        </div>

        {/* ── Month nav ── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
          <button className="cp-action" onClick={prevMonth} style={{ border: '1.5px solid #e2e8f0', borderRadius: 8, padding: '6px 8px' }}>
            <ChevronLeft size={16} />
          </button>
          <span style={{ fontSize: 16, fontWeight: 700, color: '#0f172a', minWidth: 100, textAlign: 'center' }}>
            {monthLabel(month)}
          </span>
          <button className="cp-action" onClick={nextMonth} style={{ border: '1.5px solid #e2e8f0', borderRadius: 8, padding: '6px 8px' }}>
            <ChevronRight size={16} />
          </button>
        </div>

        {/* ── Summary cards ── */}
        <div className="cp-summary">
          <div className="cp-sum-card">
            <span className="cp-sum-label">Total do mês</span>
            <span className="cp-sum-value">{fmt(totalAll)}</span>
            <div className="cp-progress">
              <div className="cp-progress-fill" style={{ width: totalAll > 0 ? `${(totalPaid / totalAll) * 100}%` : '0%' }} />
            </div>
          </div>
          <div className="cp-sum-card">
            <span className="cp-sum-label">Pago</span>
            <span className="cp-sum-value" style={{ color: '#16a34a' }}>{fmt(totalPaid)}</span>
          </div>
          <div className="cp-sum-card">
            <span className="cp-sum-label">Pendente</span>
            <span className="cp-sum-value" style={{ color: totalPending > 0 ? '#ef4444' : '#16a34a' }}>{fmt(totalPending)}</span>
          </div>
        </div>

        {/* ── Category filter ── */}
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, marginBottom: 16 }}>
          <button className={`cp-filter-btn${filterCat === 'all' ? ' active' : ''}`} onClick={() => setFilterCat('all')}>
            Todas
          </button>
          {CATEGORIES.filter((c) => bills.some((b) => b.category === c.value)).map((c) => (
            <button key={c.value} className={`cp-filter-btn${filterCat === c.value ? ' active' : ''}`} onClick={() => setFilterCat(c.value)}>
              {c.label}
            </button>
          ))}
        </div>

        {/* ── Bill list ── */}
        {loading ? (
          <>{[1,2,3,4,5].map((i) => <div key={i} className="cp-skeleton" />)}</>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#94a3b8' }}>
            <Circle size={40} style={{ marginBottom: 12, opacity: .4 }} />
            <p style={{ margin: 0, fontSize: 15, fontWeight: 500 }}>Nenhuma conta{filterCat !== 'all' ? ' nesta categoria' : ' para este mês'}</p>
            {filterCat === 'all' && (
              <p style={{ margin: '6px 0 0', fontSize: 13 }}>
                <span style={{ color: '#0f172a', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }} onClick={openImport}>Importar cartões e despesas fixas</span>
                {' '}ou{' '}
                <span style={{ color: '#0f172a', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setShowCopy(true)}>copiar do mês anterior</span>
              </p>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filtered.map((bill) => {
              const cat = getCat(bill.category);
              const Icon = cat.icon;
              const overdue = isOverdue(bill);
              const soon = isDueSoon(bill);
              return (
                <div key={bill.id} className={`cp-bill${bill.paid ? ' paid' : ''}${overdue ? ' overdue' : soon ? ' due-soon' : ''}`}>
                  <div className={`cp-check${bill.paid ? ' checked' : ''}`} onClick={() => handleToggle(bill)} title={bill.paid ? 'Desfazer pagamento' : 'Pagar / marcar como paga'}>
                    {bill.paid && <Check size={13} color="#fff" strokeWidth={3} />}
                  </div>
                  <div className="cp-cat-icon" style={{ background: cat.bg }}>
                    <Icon size={17} color={cat.color} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#0f172a', textDecoration: bill.paid ? 'line-through' : 'none' }}>
                        {bill.name}
                      </span>
                      {overdue && <span style={{ fontSize: 10, fontWeight: 700, background: '#fef2f2', color: '#ef4444', padding: '2px 7px', borderRadius: 99 }}>VENCIDA</span>}
                      {soon && !overdue && <span style={{ fontSize: 10, fontWeight: 700, background: '#fffbeb', color: '#d97706', padding: '2px 7px', borderRadius: 99 }}>VENCE EM BREVE</span>}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>Vence dia {bill.dueDay}</span>
                      <span style={{ fontSize: 12, color: cat.color, fontWeight: 500 }}>{cat.label}</span>
                      {bill.notes && <span style={{ fontSize: 12, color: '#94a3b8' }}>{bill.notes}</span>}
                      {bill.paid && (
                        <span style={{ fontSize: 12, color: '#16a34a', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {bill.accountId ? <><Wallet size={12} /> Pago com {accountName(bill.accountId) || 'carteira'}</> : 'Marcada como paga'}
                          {bill.paymentDate && ` em ${fmtDate(bill.paymentDate)}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <span style={{ fontSize: 15, fontWeight: 700, color: bill.paid ? '#16a34a' : '#0f172a', flexShrink: 0 }}>
                    {fmt(bill.amount)}
                  </span>
                  {!bill.paid && (
                    <button className="cp-pay-btn" onClick={() => openPay(bill)}>
                      <Wallet size={13} /> Pagar
                    </button>
                  )}
                  <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <button className="cp-action" onClick={() => openEdit(bill)}><Pencil size={15} /></button>
                    <button className="cp-action del" onClick={() => setConfirmDel(bill.id)}><Trash2 size={15} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {filterCat !== 'all' && filtered.length > 0 && (
          <div style={{ marginTop: 16, padding: '14px 18px', background: '#fff', border: '1.5px solid #f1f5f9', borderRadius: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#64748b' }}>Total — {getCat(filterCat).label}</span>
            <span style={{ fontSize: 16, fontWeight: 700, color: '#0f172a' }}>
              {fmt(filtered.reduce((s, b) => s + parseFloat(b.amount || 0), 0))}
            </span>
          </div>
        )}
      </div>

      {/* ══ Import Modal ══ */}
      {showImport && (
        <div className="cp-overlay" onClick={(e) => e.target === e.currentTarget && setShowImport(false)}>
          <div className="cp-modal" style={{ maxWidth: 520 }}>
            <div className="cp-modal-head">
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Importar para {monthLabel(month)}</span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setShowImport(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
              {importLoading ? (
                <>{[1,2,3,4].map(i => <div key={i} className="cp-skeleton" style={{ height: 56 }} />)}</>
              ) : importItems.length === 0 ? (
                <p style={{ margin: 0, fontSize: 14, color: '#94a3b8', textAlign: 'center', padding: '20px 0' }}>
                  Nenhum cartão com fatura ou despesa fixa encontrada.
                </p>
              ) : (
                <>
                  <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                    Selecione os itens para importar. Itens já existentes neste mês estão indicados.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {importItems.map(item => {
                      const cat = getCat(item.category);
                      const CatIcon = cat.icon;
                      const sel = !!selectedImport[item.key];
                      const selUpdate = !!selectedImport[`update-${item.key}`];
                      const valueChanged = item.alreadyExists && item.existingAmount !== item.amount;

                      if (item.alreadyExists) {
                        return (
                          <div key={item.key} style={{ border: '1.5px solid #f1f5f9', borderRadius: 12, padding: '10px 14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <div className="cp-cat-icon" style={{ background: cat.bg, width: 32, height: 32, borderRadius: 8 }}>
                                <CatIcon size={15} color={cat.color} />
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{item.name}</div>
                                <div style={{ fontSize: 11, color: '#94a3b8' }}>Dia {item.dueDay} · {item.notes}</div>
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                {valueChanged ? (
                                  <div>
                                    <span style={{ fontSize: 11, color: '#94a3b8', textDecoration: 'line-through' }}>{fmt(item.existingAmount)}</span>
                                    <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginLeft: 6 }}>{fmt(item.amount)}</span>
                                  </div>
                                ) : (
                                  <span style={{ fontSize: 13, fontWeight: 700, color: '#94a3b8' }}>{fmt(item.amount)}</span>
                                )}
                              </div>
                            </div>
                            {valueChanged && (
                              <div
                                style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '7px 10px', borderRadius: 8, background: selUpdate ? '#eff6ff' : '#f8fafc', border: `1.5px solid ${selUpdate ? '#3b82f6' : '#e2e8f0'}`, cursor: 'pointer' }}
                                onClick={() => setSelectedImport(prev => ({ ...prev, [`update-${item.key}`]: !prev[`update-${item.key}`] }))}
                              >
                                <div className={`cp-import-check${selUpdate ? ' on' : ''}`} style={{ borderColor: selUpdate ? '#3b82f6' : '#cbd5e1', background: selUpdate ? '#3b82f6' : 'transparent' }}>
                                  {selUpdate && <Check size={11} color="#fff" strokeWidth={3} />}
                                </div>
                                <span style={{ fontSize: 12, fontWeight: 500, color: selUpdate ? '#1d4ed8' : '#64748b' }}>
                                  Atualizar para {fmt(item.amount)}
                                </span>
                              </div>
                            )}
                            {!valueChanged && (
                              <div style={{ marginTop: 6, fontSize: 11, color: '#f59e0b', fontWeight: 600 }}>✓ Valor já está atualizado</div>
                            )}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={item.key}
                          className={`cp-import-item${sel ? ' selected' : ''}`}
                          onClick={() => setSelectedImport(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                        >
                          <div className={`cp-import-check${sel ? ' on' : ''}`}>
                            {sel && <Check size={11} color="#fff" strokeWidth={3} />}
                          </div>
                          <div className="cp-cat-icon" style={{ background: cat.bg, width: 32, height: 32, borderRadius: 8 }}>
                            <CatIcon size={15} color={cat.color} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{item.name}</div>
                            <div style={{ fontSize: 11, color: '#94a3b8' }}>Dia {item.dueDay} · {item.notes}</div>
                          </div>
                          <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', flexShrink: 0 }}>
                            {fmt(item.amount)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
            {!importLoading && importItems.length > 0 && (
              <div style={{ padding: '0 24px 24px', display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="cp-btn-ghost" onClick={() => setShowImport(false)}>Cancelar</button>
                <button className="cp-btn-primary" onClick={handleImport} disabled={importSaving || !Object.values(selectedImport).some(Boolean)}>
                  {importSaving ? 'Importando…' : (() => {
                    const novos = importItems.filter(i => !i.alreadyExists && selectedImport[i.key]).length;
                    const atualizados = importItems.filter(i => i.alreadyExists && selectedImport[`update-${i.key}`]).length;
                    const parts = [];
                    if (novos) parts.push(`${novos} novo(s)`);
                    if (atualizados) parts.push(`${atualizados} atualização(ões)`);
                    return parts.length ? `Confirmar — ${parts.join(' + ')}` : 'Selecione itens';
                  })()}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══ Create / Edit Modal ══ */}
      {showModal && (
        <div className="cp-overlay" onClick={(e) => e.target === e.currentTarget && setShowModal(false)}>
          <div className="cp-modal">
            <div className="cp-modal-head">
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>
                {editing ? 'Editar conta' : 'Nova conta'}
              </span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setShowModal(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body">
              <div>
                <label className="cp-label">Nome da conta *</label>
                <input className="cp-input" placeholder="Ex: Nubank, Energia, Aluguel…" value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="cp-label">Valor (R$)</label>
                  <input className="cp-input" type="number" step="0.01" placeholder="0,00" value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })} />
                </div>
                <div>
                  <label className="cp-label">Dia de vencimento *</label>
                  <input className="cp-input" type="number" min="1" max="31" placeholder="Ex: 15" value={form.dueDay}
                    onChange={(e) => setForm({ ...form, dueDay: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="cp-label">Categoria</label>
                <div className="cp-cat-grid">
                  {CATEGORIES.map((c) => {
                    const CatIcon = c.icon;
                    const sel = form.category === c.value;
                    return (
                      <div key={c.value} className={`cp-cat-opt${sel ? ' selected' : ''}`}
                        style={sel ? { background: c.color, borderColor: c.color } : {}}
                        onClick={() => setForm({ ...form, category: c.value })}>
                        <CatIcon size={14} color={sel ? '#fff' : c.color} />
                        {c.label}
                      </div>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className="cp-label">Observação (opcional)</label>
                <input className="cp-input" placeholder="Ex: parcela 2/12, conta compartilhada…" value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button className="cp-btn-ghost" onClick={() => setShowModal(false)}>Cancelar</button>
                <button className="cp-btn-primary" onClick={handleSave} disabled={saving}>
                  {saving ? 'Salvando…' : editing ? 'Salvar' : 'Adicionar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ Pay Modal ══ */}
      {payTarget && (
        <div className="cp-overlay" onClick={(e) => e.target === e.currentTarget && !paying && setPayTarget(null)}>
          <div className="cp-modal" style={{ maxWidth: 440 }}>
            <div className="cp-modal-head">
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Pagar {payTarget.name}</span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setPayTarget(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body">
              {payIsCard && (
                <div className="cp-note">
                  A fatura de <strong>{monthLabel(payTarget.month)}</strong> deste cartão também será marcada como paga em Cartões.
                  Se ela já estiver paga lá, nada é cobrado de novo.
                </div>
              )}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label className="cp-label">Valor pago (R$)</label>
                  <input className="cp-input" type="number" step="0.01" min="0" value={payForm.amount}
                    onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
                </div>
                <div>
                  <label className="cp-label">Data do pagamento</label>
                  <input className="cp-input" type="date" value={payForm.paymentDate}
                    onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="cp-label">Carteira utilizada</label>
                <select className="cp-input" value={payForm.accountId}
                  onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })}>
                  <option value="">Selecione</option>
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>{a.name} ({fmt(a.saldoAtual)})</option>
                  ))}
                </select>
                <p style={{ margin: '6px 0 0', fontSize: 11, color: '#94a3b8' }}>
                  {payIsCard
                    ? 'O valor sai da carteira e volta para o limite do cartão.'
                    : 'O valor sai da carteira e a despesa aparece em Registros.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'space-between', alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                <button className="cp-btn-ghost" style={{ fontSize: 13 }} onClick={() => submitPay(false)} disabled={paying}
                  title="Não registra saída de dinheiro em nenhuma carteira">
                  Só marcar como paga
                </button>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button className="cp-btn-ghost" onClick={() => setPayTarget(null)} disabled={paying}>Cancelar</button>
                  <button className="cp-btn-primary cp-btn-green" style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                    onClick={() => submitPay(true)} disabled={paying || !payForm.accountId}>
                    <Wallet size={15} /> {paying ? 'Pagando…' : 'Pagar'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ Confirm Unpay ══ */}
      {unpayTarget && (
        <div className="cp-overlay" onClick={(e) => e.target === e.currentTarget && setUnpayTarget(null)}>
          <div className="cp-modal" style={{ maxWidth: 400 }}>
            <div className="cp-modal-head">
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Desfazer pagamento</span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setUnpayTarget(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body">
              <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
                <strong>{unpayTarget.name}</strong> voltará a ficar pendente.
                {unpayTarget.accountId && <> O valor de <strong>{fmt(unpayTarget.paidAmount || unpayTarget.amount)}</strong> volta para <strong>{accountName(unpayTarget.accountId) || 'a carteira'}</strong>.</>}
                {unpayTarget.category === 'cartao' && <> A fatura do cartão em Cartões também será reaberta.</>}
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="cp-btn-ghost" onClick={() => setUnpayTarget(null)}>Cancelar</button>
                <button className="cp-btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={confirmUnpay}>
                  <Undo2 size={14} /> Desfazer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ Confirm Delete ══ */}
      {confirmDel && (
        <div className="cp-overlay" onClick={(e) => e.target === e.currentTarget && setConfirmDel(null)}>
          <div className="cp-modal" style={{ maxWidth: 380 }}>
            <div className="cp-modal-head" style={{ background: '#ef4444' }}>
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Confirmar exclusão</span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setConfirmDel(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body">
              <p style={{ margin: 0, fontSize: 14, color: '#475569' }}>
                Tem certeza que deseja remover esta conta? Esta ação não pode ser desfeita.
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="cp-btn-ghost" onClick={() => setConfirmDel(null)}>Cancelar</button>
                <button className="cp-btn-primary" style={{ background: '#ef4444' }} onClick={handleDelete}>Excluir</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ Copy Month ══ */}
      {showCopy && (
        <div className="cp-overlay" onClick={(e) => e.target === e.currentTarget && setShowCopy(false)}>
          <div className="cp-modal" style={{ maxWidth: 400 }}>
            <div className="cp-modal-head">
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Copiar mês anterior</span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setShowCopy(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body">
              <p style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
                Isso vai copiar todas as contas de{' '}
                <strong>{monthLabel(toMonthStr(new Date(monthDate.getFullYear(), monthDate.getMonth() - 1, 1)))}</strong>{' '}
                para <strong>{monthLabel(month)}</strong>, com status em aberto.
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="cp-btn-ghost" onClick={() => setShowCopy(false)}>Cancelar</button>
                <button className="cp-btn-primary" style={{ display: 'flex', alignItems: 'center', gap: 6 }} onClick={handleCopyMonth}>
                  <Copy size={14} /> Copiar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default ContasAPagar;

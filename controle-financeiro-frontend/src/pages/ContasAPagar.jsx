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
  { value: 'energia',     label: 'Energia',            icon: Zap,          color: '#f59e0b', bg: '#fdf4e3' },
  { value: 'agua',        label: 'Água',               icon: Droplets,     color: '#06b6d4', bg: '#ecfeff' },
  { value: 'internet',    label: 'Internet',           icon: Wifi,         color: '#1f6fd1', bg: '#e8f3fd' },
  { value: 'telefone',    label: 'Telefone',           icon: Phone,        color: '#10b981', bg: '#eaf7f1' },
  { value: 'aluguel',     label: 'Aluguel',            icon: Key,          color: '#f97316', bg: '#fff7ed' },
  { value: 'emprestimo',  label: 'Empréstimo/Dívida',  icon: TrendingDown, color: '#d94444', bg: '#fcefef' },
  { value: 'assinatura',  label: 'Assinatura',         icon: Repeat,       color: '#8b5cf6', bg: '#faf5ff' },
  { value: 'outros',      label: 'Outros',             icon: Tag,          color: '#5a6b82', bg: '#f6f9fc' },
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
  const [payForm, setPayForm]       = useState({ amount: '', paymentDate: '', accountId: '', parentCategoryId: '', subcategoryId: '' });
  const [categories, setCategories] = useState([]); // categorias de Registros (pais com children)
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

  useEffect(() => {
    api.get('/categories').then((r) => setCategories(r.data || [])).catch(() => {});
  }, []);

  // categoryId gravado na conta -> { pai, subcategoria } para preencher os selects
  const splitCategory = (categoryId) => {
    if (!categoryId) return { parentCategoryId: '', subcategoryId: '' };
    const asParent = categories.find((c) => c.id === categoryId);
    if (asParent) return { parentCategoryId: String(asParent.id), subcategoryId: '' };
    const parent = categories.find((c) => (c.children || []).some((ch) => ch.id === categoryId));
    return parent ? { parentCategoryId: String(parent.id), subcategoryId: String(categoryId) } : { parentCategoryId: '', subcategoryId: '' };
  };
  const paySubcategories = categories.find((c) => String(c.id) === String(payForm.parentCategoryId))?.children || [];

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
      ...splitCategory(bill.categoryId),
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
        // só envia se escolheu: deixar em branco não apaga a categoria de uma despesa fixa já existente
        ...(payTarget.category !== 'cartao' && (payForm.subcategoryId || payForm.parentCategoryId)
          ? { categoryId: Number(payForm.subcategoryId || payForm.parentCategoryId) }
          : {}),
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
            categoryId: g.category?.id || null,
            notes: `Despesa fixa${g.totalInstallments > 1 ? ` (${g.totalInstallments - g.remainingInstallments + 1}/${g.totalInstallments})` : ''}`,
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
          createBill({ name: item.name, amount: item.amount, dueDay: item.dueDay, month, category: item.category, notes: item.notes, paid: !!item.paid, cardId: item.cardId || null, fixedGroupId: item.fixedGroupId || null, categoryId: item.categoryId || null })
        ),
        ...toUpdate.map(item =>
          updateBill(item.existingId, { amount: item.amount, dueDay: item.dueDay, notes: item.notes, ...(item.cardId ? { cardId: item.cardId } : {}), ...(item.fixedGroupId ? { fixedGroupId: item.fixedGroupId } : {}), ...(item.categoryId ? { categoryId: item.categoryId } : {}) })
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
        .cp-page { font-family: inherit; }
        .cp-hero { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 32px; align-items: center; background: var(--bg-card); border: 1px solid var(--border); border-radius: 16px; padding: 24px 28px; margin-bottom: 24px; }
        @media(max-width:720px){ .cp-hero { grid-template-columns: 1fr; gap: 20px; padding: 20px; } }
        .cp-hero-main { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
        .cp-hero-label { font-size: 14px; font-weight: 500; color: var(--text-secondary); }
        .cp-hero-value { font-size: 44px; color: var(--text-primary); }
        html.dark .cp-hero-value { color: #e8f1fb; }
        @media(max-width:720px){ .cp-hero-value { font-size: 36px; } }
        .cp-hero-sub { font-size: 13px; color: var(--text-secondary); }
        .cp-hero-side { display: flex; flex-direction: column; gap: 10px; padding-left: 28px; border-left: 1px solid #edf2f7; }
        @media(max-width:720px){ .cp-hero-side { padding-left: 0; border-left: none; padding-top: 16px; border-top: 1px solid var(--border-soft); } }
        .cp-hero-row { display: flex; justify-content: space-between; align-items: baseline; font-size: 14px; color: var(--text-secondary); }
        .cp-hero-row .money { font-size: 16px; color: var(--text-primary); }
        .cp-hero-total { padding-top: 10px; border-top: 1px solid var(--border-soft); }
        html.dark .cp-hero-total { border-color: #1f3a5a; }
        html.dark .cp-hero { background: #0f2238; border-color: #1f3a5a; }
        html.dark .cp-hero-side { border-color: #1f3a5a; }
        html.dark .cp-hero-row .money { color: #e8f1fb; }
        .cp-sum { background: var(--bg-card); border: 1px solid var(--border); border-radius: 16px; padding: 20px; margin-bottom: 24px; }
        .cp-sum-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
        @media(max-width:640px){ .cp-sum-tiles { grid-template-columns: 1fr; } }
        .cp-tile { display: flex; flex-direction: column; gap: 4px; border-radius: 12px; padding: 18px 20px; border-left: 4px solid; min-width: 0; }
        .cp-tile-label { font-size: 14px; font-weight: 600; }
        .cp-tile-value { font-size: 40px; line-height: 1.05; }
        @media(max-width:720px){ .cp-tile-value { font-size: 32px; } }
        .cp-tile-sub { font-size: 13px; color: var(--text-secondary); }
        .cp-tile-sub strong { font-weight: 600; color: #c43434; }
        .cp-tile-due { background: #fcefef; border-color: #c43434; }
        .cp-tile-due .cp-tile-label, .cp-tile-due .cp-tile-value { color: #c43434; }
        .cp-tile-ok { background: #eaf7f1; border-color: #12805a; }
        .cp-tile-ok .cp-tile-label, .cp-tile-ok .cp-tile-value { color: #12805a; }
        html.dark .cp-sum { background: #0f2238; border-color: #1f3a5a; }
        html.dark .cp-tile-due { background: rgba(196,52,52,.16); border-color: #f07a7a; }
        html.dark .cp-tile-due .cp-tile-label, html.dark .cp-tile-due .cp-tile-value, html.dark .cp-tile-sub strong { color: #f59b9b; }
        html.dark .cp-tile-ok { background: rgba(18,128,90,.18); border-color: #3fbf8f; }
        html.dark .cp-tile-ok .cp-tile-label, html.dark .cp-tile-ok .cp-tile-value { color: #6fd6ab; }
        .cp-split { display: flex; gap: 2px; height: 10px; border-radius: 99px; overflow: hidden; background: var(--border-soft); margin-top: 18px; }
        .cp-split-ok { background: #12805a; }
        .cp-split-due { background: #c43434; }
        html.dark .cp-split-ok { background: #3fbf8f; }
        html.dark .cp-split-due { background: #f07a7a; }
        .cp-split-legend { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 18px; margin-top: 10px; font-size: 13px; color: var(--text-secondary); }
        .cp-dot { display: inline-block; width: 8px; height: 8px; border-radius: 2px; margin-right: 6px; vertical-align: 1px; }
        .cp-dot-ok { background: #12805a; } .cp-dot-due { background: #c43434; }
        .cp-split-total { margin-left: auto; font-size: 15px; display: inline-flex; align-items: baseline; }
        .cp-split-total strong { color: var(--text-primary); font-weight: 650; margin-left: 8px; font-size: 20px; }
        html.dark .cp-split-total strong { color: #e8f1fb; }
        .cp-sum-card { background: var(--bg-card); border: 1.5px solid var(--border-soft); border-radius: 16px; padding: 18px 20px; display: flex; flex-direction: column; gap: 4px; }
        .cp-sum-label { font-size: 12px; font-weight: 600; color: var(--text-muted); letter-spacing: .4px; }
        .cp-sum-value { font-size: 22px; font-weight: 700; color: var(--text-primary); }
        .cp-filter-btn { padding: 6px 14px; border-radius: 8px; border: 1.5px solid var(--border); font-size: 12px; font-weight: 600; font-family: inherit; cursor: pointer; background: var(--bg-card); color: var(--text-secondary); transition: all .15s; white-space: nowrap; }
        .cp-filter-btn:hover { background: var(--bg-hover); }
        .cp-filter-btn.active { background: var(--tinta); color: #fff; border-color: #0c2d52; }
        .cp-bill { background: var(--bg-card); border: 1.5px solid var(--border-soft); border-radius: 14px; padding: 14px 18px; display: flex; align-items: center; gap: 14px; transition: box-shadow .15s, border-color .15s; }
        .cp-bill:hover { box-shadow: 0 2px 12px rgba(0,0,0,.06); border-color: var(--border); }
        .cp-bill.paid { opacity: .6; }
        .cp-bill.overdue { border-left: 3px solid #d94444; }
        .cp-bill.due-soon { border-left: 3px solid #f59e0b; }
        .cp-check { width: 22px; height: 22px; border-radius: 50%; border: 2px solid #c6d2e0; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; transition: all .15s; }
        .cp-check:hover { border-color: #0c2d52; }
        .cp-check.checked { background: #12805a; border-color: #12805a; }
        .cp-cat-icon { width: 36px; height: 36px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
        .cp-action { background: none; border: none; cursor: pointer; color: var(--text-muted); padding: 4px; border-radius: 6px; transition: color .15s, background .15s; display: flex; }
        .cp-action:hover { background: var(--border-soft); color: #46597a; }
        .cp-action.del:hover { background: #fcefef; color: #d94444; }
        .cp-progress { height: 8px; background: var(--border-soft); border-radius: 99px; overflow: hidden; margin-top: 6px; }
        .cp-progress-fill { height: 100%; border-radius: 99px; background: #12805a; transition: width .4s; }
        .cp-overlay { position: fixed; inset: 0; background: rgba(6,18,35,0.5); backdrop-filter: blur(4px); z-index: 999; display: flex; align-items: center; justify-content: center; padding: 20px; }
        .cp-modal { background: var(--bg-card); border-radius: 16px; width: 100%; max-width: 480px; box-shadow: 0 24px 60px rgba(0,0,0,.18); overflow: hidden; }
        .cp-modal-head { background: var(--tinta); padding: 20px 24px; display: flex; align-items: center; justify-content: space-between; }
        .cp-modal-body { padding: 24px; display: flex; flex-direction: column; gap: 16px; }
        .cp-label { font-size: 12px; font-weight: 600; color: var(--text-secondary); margin-bottom: 5px; display: block; }
        .cp-input { width: 100%; padding: 10px 12px; border: 1.5px solid var(--border); border-radius: 10px; font-size: 14px; font-family: inherit; color: var(--text-primary); background: var(--bg-hover); outline: none; transition: border-color .15s; box-sizing: border-box; }
        .cp-input:focus { border-color: #0c2d52; background: var(--bg-card); }
        .cp-cat-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
        .cp-cat-opt { padding: 8px 10px; border-radius: 10px; border: 1.5px solid var(--border); display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: 12px; font-weight: 500; font-family: inherit; color: #46597a; transition: all .15s; background: var(--bg-hover); }
        .cp-cat-opt:hover { border-color: #8796ab; }
        .cp-cat-opt.selected { border-color: transparent; color: #fff; }
        .cp-btn-primary { background: var(--tinta); color: #fff; border: none; padding: 11px 24px; border-radius: 10px; font-size: 14px; font-weight: 600; font-family: inherit; cursor: pointer; transition: opacity .15s; }
        .cp-btn-primary:hover { opacity: .85; }
        .cp-btn-primary:disabled { opacity: .5; cursor: not-allowed; }
        .cp-btn-ghost { background: var(--border-soft); color: var(--text-secondary); border: none; padding: 11px 20px; border-radius: 10px; font-size: 14px; font-weight: 500; font-family: inherit; cursor: pointer; transition: background .15s; }
        .cp-btn-ghost:hover { background: #dce4ee; }
        .cp-skeleton { height: 68px; border-radius: 14px; background: linear-gradient(90deg, #f6f9fc 25%, #edf2f7 50%, #f6f9fc 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; margin-bottom: 10px; }
        @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }

        .cp-pay-btn { display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 8px; border: 1.5px solid #bfe6d4; background: #eaf7f1; color: #0f6b4b; font-size: 12px; font-weight: 600; font-family: inherit; cursor: pointer; flex-shrink: 0; transition: all .15s; }
        .cp-pay-btn:hover { background: #12805a; border-color: #12805a; color: #fff; }
        .cp-btn-green { background: #12805a; }
        .cp-note { font-size: 12px; line-height: 1.5; padding: 10px 12px; border-radius: 10px; background: #f5f3ff; color: #5b21b6; }
        html.dark .cp-pay-btn { background: #052e16; border-color: #166534; color: #4ade80; }
        html.dark .cp-note { background: #2e1065; color: #ddd6fe; }

        /* import items */
        .cp-import-item { display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: 12px; border: 1.5px solid var(--border-soft); cursor: pointer; transition: border-color .15s, background .15s; }
        .cp-import-item:hover { border-color: #c6d2e0; background: #fafafa; }
        .cp-import-item.selected { border-color: #0c2d52; background: var(--bg-hover); }
        .cp-import-item.exists { opacity: .5; }
        .cp-import-check { width: 18px; height: 18px; border-radius: 5px; border: 2px solid #c6d2e0; display: flex; align-items: center; justify-content: center; flex-shrink: 0; transition: all .15s; }
        .cp-import-check.on { background: var(--tinta); border-color: #0c2d52; }

        /* dark */
        html.dark .cp-sum-card, html.dark .cp-bill, html.dark .cp-modal { background: #0f2238; border-color: #1f3a5a; }
        html.dark .cp-sum-label { color: #6f849c; }
        html.dark .cp-sum-value { color: #e8f1fb; }
        html.dark .cp-input { background: #08172a; border-color: #1f3a5a; color: #e8f1fb; }
        html.dark .cp-input:focus { border-color: #9fb2c8; background: #0f2238; }
        html.dark .cp-cat-opt { background: #08172a; border-color: #1f3a5a; color: #9fb2c8; }
        html.dark .cp-filter-btn { background: #0f2238; border-color: #1f3a5a; color: #9fb2c8; }
        html.dark .cp-filter-btn.active { background: #e8f1fb; color: #08172a; border-color: #e8f1fb; }
        html.dark .cp-action:hover { background: #1f3a5a; color: #9fb2c8; }
        html.dark .cp-skeleton { background: linear-gradient(90deg, #0f2238 25%, #1f3a5a 50%, #0f2238 75%); background-size: 200% 100%; }
        html.dark .cp-btn-ghost { background: #1f3a5a; color: #9fb2c8; }
        html.dark .cp-btn-ghost:hover { background: #2b4a6e; }
        html.dark .cp-progress { background: #1f3a5a; }
        html.dark .cp-import-item { border-color: #1f3a5a; }
        html.dark .cp-import-item:hover { border-color: #2b4a6e; background: #08172a; }
        html.dark .cp-import-item.selected { border-color: #9fb2c8; background: #08172a; }
      `}</style>

      <div className="cp-page">

        {/* ── Header ── */}
        <div className="page-head">
          <div>
            <h1 className="page-title">Contas a pagar</h1>
            <p className="page-sub">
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
          <button className="cp-action" onClick={prevMonth} style={{ border: '1.5px solid #dce4ee', borderRadius: 8, padding: '6px 8px' }}>
            <ChevronLeft size={16} />
          </button>
          <span style={{ fontSize: 16, fontWeight: 700, color: '#0c2d52', minWidth: 100, textAlign: 'center' }}>
            {monthLabel(month)}
          </span>
          <button className="cp-action" onClick={nextMonth} style={{ border: '1.5px solid #dce4ee', borderRadius: 8, padding: '6px 8px' }}>
            <ChevronRight size={16} />
          </button>
        </div>

        {/* ── Resumo: o que falta pagar é o destaque ── */}
        {(() => {
          const pendingCount = bills.filter((b) => !b.paid).length;
          const overdueCount = bills.filter(isOverdue).length;
          const pct = totalAll > 0 ? Math.round((totalPaid / totalAll) * 100) : 0;
          const allPaid = bills.length > 0 && pendingCount === 0;
          const paidCount = bills.length - pendingCount;
          return (
            <section className="cp-sum" aria-label="Resumo do mês">
              <div className="cp-sum-tiles">
                <div className={`cp-tile ${allPaid ? "cp-tile-ok" : "cp-tile-due"}`}>
                  <span className="cp-tile-label">{allPaid ? "Tudo pago" : "Falta pagar"}</span>
                  <span className="cp-tile-value money-hero">{fmt(totalPending)}</span>
                  <span className="cp-tile-sub">
                    {bills.length === 0 ? "Nenhuma conta neste mês"
                      : allPaid ? "Nenhuma conta em aberto"
                      : <>{pendingCount} conta{pendingCount !== 1 ? "s" : ""} em aberto{overdueCount > 0 && <strong>, {overdueCount} vencida{overdueCount !== 1 ? "s" : ""}</strong>}</>}
                  </span>
                </div>
                <div className="cp-tile cp-tile-ok">
                  <span className="cp-tile-label">Já pago</span>
                  <span className="cp-tile-value money-hero">{fmt(totalPaid)}</span>
                  <span className="cp-tile-sub">{paidCount} conta{paidCount !== 1 ? "s" : ""} paga{paidCount !== 1 ? "s" : ""}</span>
                </div>
              </div>
              <div className="cp-split" role="img" aria-label={`${pct}% do mês pago, ${100 - pct}% falta pagar`}>
                {totalPaid > 0 && <div className="cp-split-ok" style={{ flexGrow: totalPaid }} />}
                {totalPending > 0 && <div className="cp-split-due" style={{ flexGrow: totalPending }} />}
              </div>
              <div className="cp-split-legend">
                <span><i className="cp-dot cp-dot-ok" />{pct}% pago</span>
                {totalPending > 0 && <span><i className="cp-dot cp-dot-due" />{100 - pct}% falta</span>}
                <span className="cp-split-total">Total do mês <strong className="money">{fmt(totalAll)}</strong></span>
              </div>
            </section>
          );
        })()}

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
          <div style={{ textAlign: 'center', padding: '60px 20px', color: '#8796ab' }}>
            <Circle size={40} style={{ marginBottom: 12, opacity: .4 }} />
            <p style={{ margin: 0, fontSize: 15, fontWeight: 500 }}>Nenhuma conta{filterCat !== 'all' ? ' nesta categoria' : ' para este mês'}</p>
            {filterCat === 'all' && (
              <p style={{ margin: '6px 0 0', fontSize: 13 }}>
                <span style={{ color: '#0c2d52', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }} onClick={openImport}>Importar cartões e despesas fixas</span>
                {' '}ou{' '}
                <span style={{ color: '#0c2d52', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }} onClick={() => setShowCopy(true)}>copiar do mês anterior</span>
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
                      <span style={{ fontSize: 14, fontWeight: 600, color: '#0c2d52', textDecoration: bill.paid ? 'line-through' : 'none' }}>
                        {bill.name}
                      </span>
                      {overdue && <span style={{ fontSize: 10, fontWeight: 700, background: '#fcefef', color: '#d94444', padding: '2px 7px', borderRadius: 99 }}>VENCIDA</span>}
                      {soon && !overdue && <span style={{ fontSize: 10, fontWeight: 700, background: '#fdf4e3', color: '#a8650a', padding: '2px 7px', borderRadius: 99 }}>VENCE EM BREVE</span>}
                    </div>
                    <div style={{ display: 'flex', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 12, color: '#8796ab' }}>Vence dia {bill.dueDay}</span>
                      <span style={{ fontSize: 12, color: cat.color, fontWeight: 500 }}>{cat.label}</span>
                      {bill.notes && <span style={{ fontSize: 12, color: '#8796ab' }}>{bill.notes}</span>}
                      {bill.paid && (
                        <span style={{ fontSize: 12, color: '#12805a', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {bill.accountId ? <><Wallet size={12} /> Pago com {accountName(bill.accountId) || 'carteira'}</> : 'Marcada como paga'}
                          {bill.paymentDate && ` em ${fmtDate(bill.paymentDate)}`}
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="money" style={{ fontSize: 16, fontWeight: 650, color: bill.paid ? '#12805a' : '#0c2d52', flexShrink: 0 }}>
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
          <div style={{ marginTop: 16, padding: '14px 18px', background: '#fff', border: '1.5px solid #edf2f7', borderRadius: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 14, fontWeight: 600, color: '#5a6b82' }}>Total — {getCat(filterCat).label}</span>
            <span className="money" style={{ fontSize: 16, fontWeight: 700, color: '#0c2d52' }}>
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
                <p style={{ margin: 0, fontSize: 14, color: '#8796ab', textAlign: 'center', padding: '20px 0' }}>
                  Nenhum cartão com fatura ou despesa fixa encontrada.
                </p>
              ) : (
                <>
                  <p style={{ margin: 0, fontSize: 13, color: '#5a6b82' }}>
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
                          <div key={item.key} style={{ border: '1.5px solid #edf2f7', borderRadius: 12, padding: '10px 14px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                              <div className="cp-cat-icon" style={{ background: cat.bg, width: 32, height: 32, borderRadius: 8 }}>
                                <CatIcon size={15} color={cat.color} />
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 13, fontWeight: 600, color: '#0c2d52' }}>{item.name}</div>
                                <div style={{ fontSize: 11, color: '#8796ab' }}>Dia {item.dueDay} · {item.notes}</div>
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                {valueChanged ? (
                                  <div>
                                    <span className="money" style={{ fontSize: 11, color: '#8796ab', textDecoration: 'line-through' }}>{fmt(item.existingAmount)}</span>
                                    <span className="money" style={{ fontSize: 13, fontWeight: 700, color: '#0c2d52', marginLeft: 6 }}>{fmt(item.amount)}</span>
                                  </div>
                                ) : (
                                  <span className="money" style={{ fontSize: 13, fontWeight: 700, color: '#8796ab' }}>{fmt(item.amount)}</span>
                                )}
                              </div>
                            </div>
                            {valueChanged && (
                              <div
                                style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, padding: '7px 10px', borderRadius: 8, background: selUpdate ? '#e8f3fd' : '#f6f9fc', border: `1.5px solid ${selUpdate ? '#1f6fd1' : '#dce4ee'}`, cursor: 'pointer' }}
                                onClick={() => setSelectedImport(prev => ({ ...prev, [`update-${item.key}`]: !prev[`update-${item.key}`] }))}
                              >
                                <div className={`cp-import-check${selUpdate ? ' on' : ''}`} style={{ borderColor: selUpdate ? '#1f6fd1' : '#c6d2e0', background: selUpdate ? '#1f6fd1' : 'transparent' }}>
                                  {selUpdate && <Check size={11} color="#fff" strokeWidth={3} />}
                                </div>
                                <span style={{ fontSize: 12, fontWeight: 500, color: selUpdate ? '#164f9c' : '#5a6b82' }}>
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
                            <div style={{ fontSize: 13, fontWeight: 600, color: '#0c2d52' }}>{item.name}</div>
                            <div style={{ fontSize: 11, color: '#8796ab' }}>Dia {item.dueDay} · {item.notes}</div>
                          </div>
                          <span className="money" style={{ fontSize: 13, fontWeight: 700, color: '#0c2d52', flexShrink: 0 }}>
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
                <p style={{ margin: '6px 0 0', fontSize: 12, color: '#8796ab' }}>
                  {payIsCard
                    ? 'O valor sai da carteira e volta para o limite do cartão.'
                    : 'O valor sai da carteira e a despesa aparece em Registros.'}
                </p>
              </div>
              {!payIsCard && (
                <div style={{ display: 'grid', gridTemplateColumns: paySubcategories.length ? '1fr 1fr' : '1fr', gap: 12 }}>
                  <div>
                    <label className="cp-label" htmlFor="pay-category">Categoria</label>
                    <select id="pay-category" className="cp-input" value={payForm.parentCategoryId}
                      onChange={(e) => setPayForm({ ...payForm, parentCategoryId: e.target.value, subcategoryId: '' })}>
                      <option value="">Sem categoria</option>
                      {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                  {paySubcategories.length > 0 && (
                    <div>
                      <label className="cp-label" htmlFor="pay-subcategory">Subcategoria</label>
                      <select id="pay-subcategory" className="cp-input" value={payForm.subcategoryId}
                        onChange={(e) => setPayForm({ ...payForm, subcategoryId: e.target.value })}>
                        <option value="">Nenhuma</option>
                        {paySubcategories.map((ch) => <option key={ch.id} value={ch.id}>{ch.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}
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
              <p style={{ margin: 0, fontSize: 14, color: '#46597a', lineHeight: 1.5 }}>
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
            <div className="cp-modal-head" style={{ background: '#d94444' }}>
              <span style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Confirmar exclusão</span>
              <button className="cp-action" style={{ color: 'rgba(255,255,255,.6)' }} onClick={() => setConfirmDel(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="cp-modal-body">
              <p style={{ margin: 0, fontSize: 14, color: '#46597a' }}>
                Tem certeza que deseja remover esta conta? Esta ação não pode ser desfeita.
              </p>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button className="cp-btn-ghost" onClick={() => setConfirmDel(null)}>Cancelar</button>
                <button className="cp-btn-primary" style={{ background: '#d94444' }} onClick={handleDelete}>Excluir</button>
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
              <p style={{ margin: 0, fontSize: 14, color: '#46597a', lineHeight: 1.5 }}>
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

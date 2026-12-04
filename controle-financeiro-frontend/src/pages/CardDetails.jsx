import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../services/api";
import { format, parseISO, subDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, LabelList,
} from "recharts";
import TransactionModal from "../components/records/TransactionModal";
import ConfirmDeleteModal from "../components/ui/ConfirmDeleteModal";
import InvoiceModal from "../components/invoices/InvoiceModal";
import ConfirmInvoiceModal from "../components/invoices/ConfirmInvoiceModal";
import PayInvoiceModal from "../components/invoices/PayInvoiceModal";
import AttachInvoiceModal from "../components/invoices/AttachInvoiceModal";
import { toast } from "react-toastify";
import {
  PlusCircle, ArrowLeft, Calendar, CreditCard,
  Pencil, Trash2, CheckCircle2, Paperclip, ListX, Check, EyeOff, Eye,
} from "lucide-react";

const fmt = (v) => Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 });

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#fff", border: "1px solid #dce4ee", borderRadius: 10, padding: "10px 14px", fontSize: 13, boxShadow: "0 4px 16px rgba(0,0,0,0.08)" }}>
      <p style={{ fontWeight: 600, color: "#0c2d52", marginBottom: 4 }}>{label}</p>
      <p className="money" style={{ color: "#7c3aed" }}>R$ {fmt(payload[0].value)}</p>
    </div>
  );
};

const CardDetails = () => {
  const { cardId } = useParams();
  const [cards, setCards]                   = useState([]);
  const [selectedCardId, setSelectedCardId] = useState(cardId || "");
  const [month, setMonth]                   = useState(() => new Date().toISOString().slice(0, 7));
  const [transactions, setTransactions]     = useState([]);
  const [chartData, setChartData]           = useState([]);
  const [dateRange, setDateRange]           = useState(null);
  const [futureInstallmentsTotal, setFutureInstallmentsTotal] = useState(0);
  const [isModalOpen, setIsModalOpen]       = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [confirmDeleteTx, setConfirmDeleteTx]   = useState(null); // transaction object for installment choice
  const [totalSpentCard, setTotalSpentCard] = useState(0);
  const [invoice, setInvoice]               = useState(null);
  const [invoiceInfo, setInvoiceInfo]       = useState(null);
  const [isUnmarkModalOpen, setIsUnmarkModalOpen] = useState(false);
  const [selectedCard, setSelectedCard]     = useState({});
  const [totalFuture, setTotalFuture]       = useState(0);
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [isDeleting, setIsDeleting]         = useState(false);
  const [isAttachOpen, setIsAttachOpen]     = useState(false);
  const [hideReconciled, setHideReconciled] = useState(false);

  // Conciliação manual: marca/desmarca compras conferidas com a fatura física (otimista)
  const setReconciled = async (ids, reconciled) => {
    if (!ids.length) return;
    const idSet = new Set(ids);
    const previous = transactions;
    setTransactions(prev => prev.map(t => idSet.has(t.id) ? { ...t, reconciled } : t));
    try {
      await api.patch("/transactions/reconcile", { ids, reconciled });
    } catch {
      setTransactions(previous);
      toast.error("Erro ao salvar a conferência.");
    }
  };

  useEffect(() => { fetchCards(); }, []);

  useEffect(() => {
    if (selectedCardId && month) {
      fetchTransactions();
      fetchFutureChart();
      fetchFutureInstallments();
      checkOrCreateInvoice();
      fetchInvoiceInfo();
    }
  }, [selectedCardId, month]);

  useEffect(() => {
    if (selectedCardId) fetchFutureInstallments();
  }, [selectedCardId]);

  useEffect(() => {
    if (cards.length > 0) {
      const updated = cards.find(c => String(c.id) === String(selectedCardId));
      if (updated) setSelectedCard(updated);
    }
  }, [cards, selectedCardId]);

  const fetchCards = async () => {
    try {
      const res = await api.get("/cards/with-available-limit", {
        headers: { "Cache-Control": "no-cache", "Pragma": "no-cache" },
        params: { _: Date.now() },
      });
      setCards(res.data);
      return res.data;
    } catch (err) { console.error("Erro ao carregar cartões:", err); return []; }
  };

  const loadSelectedCard = async () => {
    try {
      const updated = await fetchCards();
      const card = updated.find(c => String(c.id) === String(selectedCardId));
      if (card) setSelectedCard(card);
    } catch (err) { console.error("Erro ao atualizar cartão:", err); }
  };

  const fetchTransactions = async () => {
    try {
      const res = await api.get(`/transactions/by-card/${selectedCardId}?month=${encodeURIComponent(month)}`);
      const { transactions, startDate, endDate } = res.data;
      setTransactions(transactions || []);
      if (startDate && endDate) {
        setDateRange({
          start: format(parseISO(startDate), "dd/MM/yyyy"),
          end: format(subDays(parseISO(endDate), 1), "dd/MM/yyyy"),
        });
      } else { setDateRange(null); }
    } catch (err) { console.error("Erro ao carregar transações:", err); }
  };

  const fetchFutureChart = async () => {
    try {
      const res = await api.get(`/transactions/card/${selectedCardId}/forecast-monthly`);
      setChartData(res.data.map(item => ({
        month: format(parseISO(item.month + "-01"), "MMM yyyy", { locale: ptBR }),
        total: parseFloat(item.total),
      })));
    } catch (err) { console.error("Erro ao buscar gráfico:", err); }
  };

  const fetchFutureInstallments = async () => {
    try {
      const res = await api.get(`/transactions/card/${selectedCardId}/forecast`, { params: { month } });
      const total = parseFloat(res.data?.total || 0);
      setFutureInstallmentsTotal(total);
      setTotalFuture(total);
    } catch (err) { console.error("Erro ao buscar parcelas:", err); }
  };

  const checkOrCreateInvoice = async () => {
    try {
      const res = await api.post("/invoices/create", { cardId: selectedCardId, month });
      setInvoice(res.data.invoice);
    } catch (err) { console.error("Erro ao criar fatura:", err); }
  };

  const fetchInvoiceInfo = async () => {
    try {
      const res = await api.get("/invoices/invoice-info", { params: { cardId: selectedCardId, month } });
      setInvoiceInfo(res.data);
    } catch (err) { console.error("Erro ao carregar info da fatura:", err); }
  };

  const handleUnmarkInvoice = async () => {
    try {
      await api.put(`/invoices/${invoice.id}/unpay`);
      await loadSelectedCard();
      await fetchFutureInstallments();
      await checkOrCreateInvoice();
      await fetchInvoiceInfo();
      setIsUnmarkModalOpen(false);
    } catch (err) { console.error("Erro ao desfazer pagamento:", err); }
  };

  const handleDelete = async (deleteAll = false) => {
    if (!confirmDeleteId) return;
    setIsDeleting(true);
    try {
      await api.delete(`/transactions/${confirmDeleteId}`, { params: { deleteAll } });
      toast.success(deleteAll ? "Todas as parcelas excluídas!" : "Transação excluída com sucesso");
      setConfirmDeleteId(null);
      setConfirmDeleteTx(null);
      fetchTransactions(); fetchFutureChart(); fetchFutureInstallments();
      loadSelectedCard(); checkOrCreateInvoice(); fetchInvoiceInfo();
    } catch (err) {
      toast.error("Erro ao excluir transação");
    } finally { setIsDeleting(false); }
  };

  const cardLimit       = selectedCard.limit || 0;
  const cardAvailable   = selectedCard.availableLimit || 0;
  const totalSpentMonth = transactions.reduce((s, t) => s + parseFloat(t.amount || 0), 0);
  const usedPercentage  = cardLimit > 0 ? Math.round(((cardLimit - cardAvailable) / cardLimit) * 100) : 0;
  const barColor        = usedPercentage > 80 ? "#d94444" : usedPercentage > 50 ? "#f59e0b" : "#1fa274";

  return (
    <>
      <style>{`
        .cd-page { font-family: inherit; }
        .cd-btn { display: inline-flex; align-items: center; gap: 7px; padding: 9px 16px; border-radius: 10px; border: none; font-size: 13px; font-weight: 500; font-family: inherit; cursor: pointer; transition: all 0.15s; }
        .cd-btn-dark { background: var(--tinta); color: #fff; }
        .cd-btn-dark:hover { background: var(--tinta-2); }
        .cd-btn-purple { background: #7c3aed; color: #fff; }
        .cd-btn-purple:hover { background: #6d28d9; }
        .cd-btn-outline { background: var(--bg-card); color: var(--text-primary); border: 1.5px solid var(--border); }
        .cd-btn-outline:hover { background: var(--bg-hover); }
        .cd-card { background: var(--bg-card); border: 1.5px solid var(--border-soft); border-radius: 16px; padding: 20px 22px; margin-bottom: 16px; }
        .cd-select, .cd-month { padding: 9px 13px; border: 1.5px solid var(--border); border-radius: 10px; font-size: 13px; font-family: inherit; color: var(--text-primary); background: var(--bg-card); outline: none; transition: border-color 0.15s; }
        .cd-select:focus, .cd-month:focus { border-color: #1f6fd1; }
        .cd-tx-item { background: var(--bg-card); border: 1px solid var(--border-soft); border-radius: 12px; padding: 13px 16px; display: flex; align-items: center; gap: 12px; margin-bottom: 8px; transition: box-shadow 0.15s; }
        .cd-tx-item:hover { box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
        .cd-action-btn { width: 30px; height: 30px; border-radius: 7px; border: none; background: transparent; cursor: pointer; display: flex; align-items: center; justify-content: center; transition: background 0.15s; }
        .cd-label { font-size: 13px; font-weight: 500; color: var(--text-secondary); margin-bottom: 4px; }
        .cd-tx-item.reconciled { background: #f0fdfa; border-color: #99f6e4; }
        .cd-tx-item.reconciled .cd-tx-title { text-decoration: line-through; color: var(--text-muted); }
        .cd-tx-item.reconciled .cd-tx-meta, .cd-tx-item.reconciled .cd-tx-amount { color: var(--text-muted) !important; }
        .cd-tx-check { width: 22px; height: 22px; border-radius: 6px; border: 2px solid #c6d2e0; background: var(--bg-card); display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; padding: 0; transition: all 0.15s; }
        .cd-tx-check:hover { border-color: #14b8a6; }
        .cd-tx-check.on { background: #14b8a6; border-color: #14b8a6; }
        .cd-rec-bar { height: 6px; background: var(--border-soft); border-radius: 99px; overflow: hidden; }
        .cd-rec-fill { height: 100%; background: #14b8a6; border-radius: 99px; transition: width 0.3s; }
        .cd-link-btn { background: none; border: none; padding: 4px 6px; border-radius: 6px; font-size: 12px; font-weight: 500; font-family: inherit; color: var(--text-secondary); cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
        .cd-link-btn:hover { background: var(--border-soft); color: var(--text-primary); }
        .cd-invoice { padding: 22px 24px; }
        .cd-invoice-id { display: flex; align-items: center; gap: 12px; margin-bottom: 20px; }
        .cd-status { margin-left: auto; font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px; }
        .cd-invoice-main { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; flex-wrap: wrap; padding-bottom: 20px; border-bottom: 1px solid var(--border-soft); }
        .cd-invoice-value { font-size: 42px; color: var(--text-primary); margin: 2px 0 8px; }
        .cd-invoice-dates { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 13px; color: var(--text-secondary); }
        .cd-btn-pay { background: #12805a; color: #fff; padding: 11px 20px; font-size: 14px; font-weight: 600; }
        .cd-btn-pay:hover { background: #0f6b4b; }
        .cd-btn-paid { background: #eaf7f1; color: #12805a; border: 1.5px solid #bfe6d4; padding: 10px 18px; font-size: 14px; font-weight: 600; }
        .cd-btn-paid:hover { background: #dff1e8; }
        .cd-limit { padding-top: 18px; }
        .cd-limit-head { display: flex; justify-content: space-between; font-size: 13px; color: var(--text-secondary); margin-bottom: 8px; }
        .cd-limit-bar { height: 8px; background: var(--border-soft); border-radius: 99px; overflow: hidden; }
        .cd-limit-bar > div { height: 100%; border-radius: 99px; transition: width 0.4s; }
        .cd-figures { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px; margin: 18px 0 0; }
        .cd-figures dt { font-size: 13px; color: var(--text-secondary); margin-bottom: 2px; }
        .cd-figures dd { margin: 0; font-size: 18px; font-weight: 650; color: var(--text-primary); }
        @media (max-width: 720px) { .cd-figures { grid-template-columns: repeat(2, minmax(0, 1fr)); } .cd-invoice-value { font-size: 34px; } }
        html.dark .cd-card, html.dark .cd-tx-item { background: var(--bg-card); border-color: var(--border); }
        html.dark .cd-invoice-value, html.dark .cd-figures dd, html.dark .cd-tx-title { color: var(--text-primary) !important; }
        html.dark .cd-invoice-main, html.dark .cd-limit-bar { border-color: var(--border); }
        html.dark .cd-tx-item.reconciled { background: #0d2f33; border-color: #115e59; }
        .cd-section-title { font-size: 15px; font-weight: 600; color: '#0c2d52'; letter-spacing: '-0.2px'; margin: '0 0 14px'; }
      `}</style>

      <div className="cd-page">
        {/* Voltar */}
        <Link to="/cards" style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "#5a6b82", textDecoration: "none", marginBottom: 20 }}
          onMouseEnter={e => e.currentTarget.style.color = "#0c2d52"}
          onMouseLeave={e => e.currentTarget.style.color = "#5a6b82"}
        >
          <ArrowLeft size={15} /> Voltar para Cartões
        </Link>

        {/* Header */}
        <div className="page-head">
          <div>
            <h1 className="page-title">Fatura do cartão</h1>
            {dateRange && <p className="page-sub">Compras de {dateRange.start} a {dateRange.end}</p>}
          </div>
        </div>

        {/* Filtros */}
        <div style={{ display: "flex", gap: 10, marginBottom: 20, flexWrap: "wrap", alignItems: "center" }}>
          <select className="cd-select" value={selectedCardId} onChange={e => setSelectedCardId(e.target.value)}>
            <option value="">Selecione o cartão</option>
            {cards.map(c => <option key={c.id} value={c.id}>{c.name} — {c.brand}</option>)}
          </select>
          <input className="cd-month" type="month" value={month} onChange={e => setMonth(e.target.value)} />
          <button className="cd-btn cd-btn-dark" onClick={() => { setIsModalOpen(true); setEditingTransaction(null); }}>
            <PlusCircle size={15} /> Nova despesa
          </button>
          <button className="cd-btn cd-btn-purple" onClick={() => setIsAttachOpen(true)}>
            <Paperclip size={15} /> Anexar PDF
          </button>
        </div>

        {selectedCardId && (
          <>
            {/* Fatura do mês: valor em destaque, pagamento ao lado, limite abaixo */}
            {(() => {
              const monthName = format(parseISO(month + "-01"), "MMMM", { locale: ptBR });
              const due = invoiceInfo?.dueDate ? new Date(invoiceInfo.dueDate) : null;
              const closing = invoiceInfo?.closingDate ? new Date(invoiceInfo.closingDate) : null;
              const overdue = invoice && !invoice.paid && due && due < new Date(new Date().toDateString());
              const status = invoice?.paid
                ? { label: "Paga", bg: "#eaf7f1", color: "#12805a" }
                : overdue
                  ? { label: "Vencida", bg: "#fcefef", color: "#c43434" }
                  : { label: "Em aberto", bg: "#e8f3fd", color: "#1a5fb8" };
              return (
                <section className="cd-card cd-invoice">
                  <div className="cd-invoice-id">
                    <div style={{ width: 40, height: 40, borderRadius: 10, background: "#f5f3ff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <CreditCard size={20} color="#7c3aed" />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 16, fontWeight: 600, color: "#0c2d52" }}>{selectedCard.name || "Cartão"}</div>
                      <div style={{ fontSize: 13, color: "#8796ab" }}>{selectedCard.brand}</div>
                    </div>
                    {invoice && (
                      <span className="cd-status" style={{ background: status.bg, color: status.color }}>{status.label}</span>
                    )}
                  </div>

                  <div className="cd-invoice-main">
                    <div style={{ minWidth: 0 }}>
                      <div className="cd-label">Fatura de {monthName}</div>
                      <div className="money-hero cd-invoice-value">R$ {fmt(invoice?.paid ? invoice.amount : totalSpentMonth)}</div>
                      {(closing || due) && (
                        <div className="cd-invoice-dates">
                          <Calendar size={14} color="#8796ab" />
                          {closing && <span>Fecha em {format(closing, "dd/MM")}</span>}
                          {due && <span style={overdue ? { color: "#c43434", fontWeight: 600 } : undefined}>Vence em {format(due, "dd/MM/yyyy")}</span>}
                        </div>
                      )}
                    </div>
                    {invoice && (invoice.paid ? (
                      <button className="cd-btn cd-btn-paid" onClick={() => setIsUnmarkModalOpen(true)} title="Desfazer pagamento">
                        <CheckCircle2 size={16} /> Fatura paga
                      </button>
                    ) : (
                      <button className="cd-btn cd-btn-pay" onClick={() => setIsPayModalOpen(true)}>
                        <CheckCircle2 size={16} /> Pagar fatura
                      </button>
                    ))}
                  </div>

                  <div className="cd-limit">
                    <div className="cd-limit-head">
                      <span>Limite usado</span>
                      <span className="money" style={{ fontWeight: 600, color: usedPercentage > 80 ? "#c43434" : "#0c2d52" }}>{usedPercentage}%</span>
                    </div>
                    <div className="cd-limit-bar" role="progressbar" aria-valuenow={usedPercentage} aria-valuemin={0} aria-valuemax={100} aria-label="Limite usado">
                      <div style={{ width: `${Math.min(usedPercentage, 100)}%`, background: barColor }} />
                    </div>
                    <dl className="cd-figures">
                      <div><dt>Disponível</dt><dd className="money" style={{ color: "#12805a" }}>R$ {fmt(cardAvailable)}</dd></div>
                      <div><dt>Limite total</dt><dd className="money">R$ {fmt(cardLimit)}</dd></div>
                      <div><dt>Parcelas futuras</dt><dd className="money">R$ {fmt(futureInstallmentsTotal)}</dd></div>
                      <div><dt>Total comprometido</dt><dd className="money">R$ {fmt(totalSpentMonth + futureInstallmentsTotal)}</dd></div>
                    </dl>
                  </div>
                </section>
              );
            })()}

            {/* Gráfico */}
            <div className="cd-card">
              <h3 style={{ fontSize: 15, fontWeight: 600, color: "#0c2d52", margin: "0 0 16px" }}>Previsão de gastos futuros</h3>
              {chartData.length === 0 ? (
                <div style={{ textAlign: "center", padding: "32px 0", color: "#8796ab", fontSize: 14 }}>
                  Nenhuma previsão de gastos futuros.
                </div>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={300}>
                    <BarChart data={chartData} margin={{ top: 30, right: 10, bottom: 30, left: -10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#edf2f7" />
                      <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#8796ab" }} angle={-30} textAnchor="end" />
                      <YAxis tick={{ fontSize: 11, fill: "#8796ab" }} tickFormatter={v => v >= 1000 ? `R$ ${(v/1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil` : `R$ ${v}`} width={72} />
                      <Tooltip content={<CustomTooltip />} />
                      <Bar dataKey="total" fill="#7c3aed" radius={[5, 5, 0, 0]}>
                        <LabelList
                          dataKey="total"
                          position="top"
                          formatter={v => `R$ ${fmt(v)}`}
                          style={{ fontSize: 11, fill: "#7c3aed", fontWeight: 600, fontFamily: "inherit" }}
                        />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                  <p style={{ fontSize: 12, color: "#8796ab", textAlign: "center", marginTop: 8 }}>
                    Previsão dos próximos 6 meses, incluindo parcelas futuras.
                  </p>
                </>
              )}
            </div>

            {/* Transações */}
            <div className="cd-card">
              <h3 style={{ fontSize: 15, fontWeight: 600, color: "#0c2d52", margin: "0 0 16px" }}>
                Transações da fatura
                {transactions.length > 0 && (
                  <span style={{ fontSize: 13, fontWeight: 400, color: "#8796ab", marginLeft: 8 }}>({transactions.length})</span>
                )}
              </h3>

              {transactions.length > 0 && (() => {
                const done = transactions.filter(t => t.reconciled);
                const doneTotal = done.reduce((s, t) => s + Number(t.amount || 0), 0);
                const allDone = done.length === transactions.length;
                return (
                  <div style={{ marginBottom: 16, padding: "12px 14px", borderRadius: 12, background: "#f6f9fc" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
                      <span style={{ fontSize: 13, color: "#46597a" }}>
                        <strong style={{ color: allDone ? "#0d9488" : "#0c2d52" }}>{done.length} de {transactions.length}</strong> conferidas
                        <span className="money" style={{ color: "#8796ab" }}>, R$ {fmt(doneTotal)} de R$ {fmt(totalSpentMonth)}</span>
                        {allDone && <span style={{ color: "#0d9488", fontWeight: 600, marginLeft: 8 }}>Fatura conferida</span>}
                      </span>
                      <div style={{ display: "flex", gap: 2 }}>
                        <button className="cd-link-btn" onClick={() => setHideReconciled(h => !h)}>
                          {hideReconciled ? <><Eye size={13} /> Mostrar conferidas</> : <><EyeOff size={13} /> Ocultar conferidas</>}
                        </button>
                        {!allDone && (
                          <button className="cd-link-btn" onClick={() => setReconciled(transactions.filter(t => !t.reconciled).map(t => t.id), true)}>
                            <Check size={13} /> Marcar todas
                          </button>
                        )}
                        {done.length > 0 && (
                          <button className="cd-link-btn" onClick={() => setReconciled(done.map(t => t.id), false)}>
                            Limpar
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="cd-rec-bar">
                      <div className="cd-rec-fill" style={{ width: `${(done.length / transactions.length) * 100}%` }} />
                    </div>
                  </div>
                );
              })()}

              {transactions.length === 0 ? (
                <div style={{ textAlign: "center", padding: "32px 0" }}>
                  <div style={{ width: 48, height: 48, borderRadius: 12, background: "#f6f9fc", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
                    <ListX size={22} color="#8796ab" />
                  </div>
                  <p style={{ fontSize: 14, color: "#8796ab" }}>Nenhuma transação nesse mês.</p>
                </div>
              ) : (
                <>
                  {transactions.filter(t => !(hideReconciled && t.reconciled)).map(t => (
                    <div key={t.id} className={`cd-tx-item${t.reconciled ? " reconciled" : ""}`}>
                      <button
                        className={`cd-tx-check${t.reconciled ? " on" : ""}`}
                        onClick={() => setReconciled([t.id], !t.reconciled)}
                        title={t.reconciled ? "Desmarcar conferência" : "Marcar como conferida na fatura"}
                        aria-pressed={!!t.reconciled}
                      >
                        {t.reconciled && <Check size={14} color="#fff" strokeWidth={3} />}
                      </button>
                      <div style={{ width: 36, height: 36, borderRadius: 9, background: "#f5f3ff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <CreditCard size={16} color="#7c3aed" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="cd-tx-title" style={{ fontSize: 14, fontWeight: 500, color: "#0c2d52", marginBottom: 2 }}>{t.title}</div>
                        <div className="cd-tx-meta" style={{ display: "flex", gap: 12, fontSize: 13, color: "#5a6b82", flexWrap: "wrap", alignItems: "center", marginTop: 2 }}>
                          <span>{format(parseISO(t.date), "dd/MM/yyyy")}</span>
                          {t.Category && (
                            <span>{t.Category.parent ? `${t.Category.parent.name} › ` : ""}{t.Category.name}</span>
                          )}
                          {t.installmentNumber && t.totalInstallments && (
                            <span>{t.installmentNumber}/{t.totalInstallments}x</span>
                          )}
                        </div>
                      </div>
                      <span className="cd-tx-amount money" style={{ fontSize: 15, fontWeight: 600, color: "#0c2d52", whiteSpace: "nowrap" }}>
                        R$ {fmt(t.amount)}
                      </span>
                      <div style={{ display: "flex", gap: 2 }}>
                        <button className="cd-action-btn"
                          onClick={() => { setEditingTransaction(t); setIsModalOpen(true); }}
                          onMouseEnter={e => e.currentTarget.style.background = "#edf2f7"}
                          onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                          <Pencil size={14} color="#5a6b82" />
                        </button>
                        <button className="cd-action-btn"
                          onClick={() => { setConfirmDeleteId(t.id); setConfirmDeleteTx(t); }}
                          onMouseEnter={e => e.currentTarget.style.background = "#fcefef"}
                          onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                          <Trash2 size={14} color="#d94444" />
                        </button>
                      </div>
                    </div>
                  ))}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 14, marginTop: 6, borderTop: "1px solid #edf2f7" }}>
                    <span style={{ fontSize: 14, fontWeight: 500, color: "#5a6b82" }}>Total do mês</span>
                    <span className="money" style={{ fontSize: 20, fontWeight: 650, color: "#0c2d52" }}>
                      R$ {fmt(totalSpentMonth)}
                    </span>
                  </div>
                </>
              )}
            </div>
          </>
        )}
      </div>

      {/* Modais */}
      {isModalOpen && (
        <TransactionModal
          isOpen={isModalOpen}
          onClose={() => { setIsModalOpen(false); setEditingTransaction(null); }}
          transaction={editingTransaction}
          initialType="despesa_cartao"
          defaultCardId={selectedCardId}
          onSave={async () => {
            await fetchTransactions(); await fetchFutureChart(); await fetchFutureInstallments();
            const updated = await fetchCards();
            const card = updated.find(c => String(c.id) === String(selectedCardId));
            if (card) setSelectedCard(card);
          }}
          refresh={() => { fetchTransactions(); fetchFutureChart(); fetchFutureInstallments(); }}
        />
      )}

      {confirmDeleteId && confirmDeleteTx && (
        confirmDeleteTx.isInstallment ? (
          // Modal de escolha para parcelas intermediárias
          <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
            <div style={{ background: '#fff', borderRadius: 16, width: '100%', maxWidth: 400, padding: 28, textAlign: 'center', boxShadow: '0 24px 60px rgba(0,0,0,.18)' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
                <Trash2 size={40} color="#d94444" />
              </div>
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: '0 0 8px' }}>Excluir parcela?</h2>
              <p style={{ fontSize: 13, color: '#5a6b82', margin: '0 0 20px' }}>
                Esta é a parcela <strong>{confirmDeleteTx.installmentNumber}/{confirmDeleteTx.totalInstallments}</strong>. O que deseja fazer?
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <button
                  disabled={isDeleting}
                  onClick={() => handleDelete(false)}
                  style={{ padding: '11px 16px', borderRadius: 9, border: '1.5px solid #dce4ee', background: '#f6f9fc', fontSize: 14, fontWeight: 500, cursor: 'pointer', color: '#0c2d52' }}
                >
                  Excluir só esta parcela ({confirmDeleteTx.installmentNumber}/{confirmDeleteTx.totalInstallments}x)
                </button>
                <button
                  disabled={isDeleting}
                  onClick={() => handleDelete(true)}
                  style={{ padding: '11px 16px', borderRadius: 9, border: 'none', background: '#d94444', fontSize: 14, fontWeight: 600, cursor: 'pointer', color: '#fff' }}
                >
                  {isDeleting ? 'Excluindo…' : `Excluir todas as ${confirmDeleteTx.totalInstallments} parcelas`}
                </button>
                <button
                  disabled={isDeleting}
                  onClick={() => { setConfirmDeleteId(null); setConfirmDeleteTx(null); }}
                  style={{ padding: '10px 16px', borderRadius: 9, border: 'none', background: '#edf2f7', fontSize: 14, fontWeight: 500, cursor: 'pointer', color: '#5a6b82' }}
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        ) : (
          <ConfirmDeleteModal
            isOpen={!!confirmDeleteId}
            onConfirm={() => handleDelete(false)}
            onCancel={() => { setConfirmDeleteId(null); setConfirmDeleteTx(null); }}
            loading={isDeleting}
            message={confirmDeleteTx?.isInstallment
              ? `Excluir todas as ${confirmDeleteTx.totalInstallments} parcelas desta compra?`
              : "Tem certeza que deseja excluir esta transação?"}
          />
        )
      )}

      {isUnmarkModalOpen && (
        <ConfirmInvoiceModal
          isOpen={isUnmarkModalOpen}
          onClose={() => setIsUnmarkModalOpen(false)}
          onConfirm={handleUnmarkInvoice}
          message="A fatura volta a ficar em aberto, o limite reservado volta a ser descontado e, se a carteira usada ficou registrada no pagamento, o valor volta para ela."
        />
      )}

      {isPayModalOpen && (
        <PayInvoiceModal
          isOpen={isPayModalOpen}
          onClose={() => setIsPayModalOpen(false)}
          invoice={invoice}
          invoiceValue={totalSpentMonth}
          onSuccess={async () => {
            try {
              await new Promise(r => setTimeout(r, 600));
              const updated = await fetchCards();
              const card = updated.find(c => String(c.id) === String(selectedCardId));
              if (card) setSelectedCard(card);
              await fetchFutureInstallments();
              await checkOrCreateInvoice();
              await fetchInvoiceInfo();
              toast.success("Fatura marcada como paga!");
            } catch (err) { console.error("Erro após pagamento:", err); }
          }}
        />
      )}

      {isAttachOpen && (
        <AttachInvoiceModal
          open={isAttachOpen}
          onClose={() => setIsAttachOpen(false)}
          cardId={Number(selectedCardId)}
          month={month}
          onDone={async () => {
            await fetchTransactions(); await fetchFutureChart(); await fetchFutureInstallments();
            await loadSelectedCard(); await checkOrCreateInvoice(); await fetchInvoiceInfo();
          }}
        />
      )}
    </>
  );
};

export default CardDetails;

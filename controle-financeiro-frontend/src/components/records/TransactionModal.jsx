import React, { useEffect, useState } from "react";
import api from "../../services/api";
import { toast } from "react-toastify";
import { CheckCircle2, X } from "lucide-react";
import ConfirmUpdateModal from "../ui/ConfirmUpdateModal";

const formatCurrencyInput = (value) => {
  const numeric = value.replace(/\D/g, "");
  if (!numeric) return "";
  return (Number(numeric) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
};

const parseAmountToFloat = (formatted) => {
  if (!formatted) return 0;
  return parseFloat(formatted.replace("R$", "").replace(/\./g, "").replace(",", ".").trim());
};

const typeConfig = {
  income:         { label: "Registrar ganho",             name: "Ganho",             done: "Ganho registrado",             color: "#12805a", bg: "#eaf7f1" },
  expense:        { label: "Registrar despesa",           name: "Despesa",           done: "Despesa registrada",           color: "#c43434", bg: "#fcefef" },
  despesa_cartao: { label: "Registrar despesa no cartão", name: "Despesa no cartão", done: "Despesa no cartão registrada", color: "#7c3aed", bg: "#f5f3ff" },
  transfer:       { label: "Registrar transferência",     name: "Transferência",     done: "Transferência registrada",     color: "#1a5fb8", bg: "#e8f3fd" },
};
typeConfig.ganho = typeConfig.income;
typeConfig.despesa = typeConfig.expense;
typeConfig.transferencia = typeConfig.transfer;

const TransactionModal = ({ transaction, onClose, onSave, initialType, refresh, defaultCardId }) => {
  const isEditing = !!transaction;

  const getLocalToday = () => {
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    return today.toISOString().split("T")[0];
  };

  const [title, setTitle]                             = useState("");
  const [amount, setAmount]                           = useState("");
  const [type, setType]                               = useState(initialType || "despesa_cartao");
  const [date, setDate]                               = useState(getLocalToday());
  const [isInstallment, setIsInstallment]             = useState(false);
  const [totalInstallments, setTotalInstallments]     = useState(1);
  const [showConfirmUpdate, setShowConfirmUpdate]     = useState(false);
  const [pendingPayload, setPendingPayload]           = useState(null);
  const [isFixedExpense, setIsFixedExpense]           = useState(false);
  const [isAnnuity, setIsAnnuity]                     = useState(false);
  const [showConfirmFixedExpense, setShowConfirmFixedExpense] = useState(false);
  const [originalTotalAmount, setOriginalTotalAmount] = useState(null);
  const [isSubmitting, setIsSubmitting]               = useState(false);
  const [categories, setCategories]                   = useState([]);
  const [selectedCategoryId, setSelectedCategoryId]   = useState("");
  const [subcategories, setSubcategories]             = useState([]);
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState("");
  const [accounts, setAccounts]                       = useState([]);
  const [fromAccountId, setFromAccountId]             = useState("");
  const [toAccountId, setToAccountId]                 = useState("");
  const [cards, setCards]                             = useState([]);
  const [cardId, setCardId]                           = useState(defaultCardId || "");
  const [success, setSuccess]                         = useState(false);

  useEffect(() => {
    api.get("/categories").then(r => setCategories(r.data || [])).catch(() => {});
  }, []);

  useEffect(() => {
    const selected = categories.find(cat => parseInt(cat.id) === parseInt(selectedCategoryId));
    setSubcategories(selected?.children?.length > 0 ? selected.children : []);
  }, [selectedCategoryId, categories]);

  useEffect(() => {
    if (["income", "expense", "transfer"].includes(type)) {
      api.get("/accounts").then(r => setAccounts(r.data || [])).catch(() => {});
    }
    if (type === "despesa_cartao") {
      api.get("/cards").then(r => setCards(r.data || [])).catch(() => {});
    }
  }, [type]);

  useEffect(() => {
    if (transaction) {
      setTitle(transaction.title || "");
      setAmount(transaction.amount ? String(transaction.amount).replace(".", ",") : "");
      setType(transaction.type || initialType || "despesa_cartao");
      setDate(transaction.date ? transaction.date.slice(0, 10) : getLocalToday());
      setIsInstallment(transaction.isInstallment || false);
      setTotalInstallments(transaction.totalInstallments || 1);
      setSelectedCategoryId(transaction.Category?.parentId || transaction.categoryId || "");
      setSelectedSubcategoryId(transaction.categoryId || "");
      setFromAccountId(transaction.fromAccountId || "");
      setToAccountId(transaction.toAccountId || "");
      setCardId(transaction.cardId || "");
      setIsAnnuity(transaction.isAnnuity || false);
    }
  }, [transaction]);

  const resetForm = () => {
    setTitle(""); setAmount(""); setDate(getLocalToday());
    setSelectedCategoryId(""); setSelectedSubcategoryId("");
    setIsInstallment(false); setTotalInstallments(1);
    setFromAccountId(""); setToAccountId(""); setCardId(defaultCardId || "");
    setSuccess(false);
  };

  const convertType = (t) => {
    switch (t) {
      case "income": return "ganho";
      case "expense": return "despesa";
      case "transfer": return "transferencia";
      default: return t;
    }
  };

  const saveTransaction = async (payload) => {
    try {
      if (isEditing) {
        await api.put(`/transactions/${transaction.id}`, payload);
        toast.success("Transação atualizada com sucesso.");
        if (onSave) onSave();
        if (refresh) refresh();
        onClose();
      } else {
        await api.post("/transactions", { ...payload, isFixedExpense });
        setSuccess(true);
        if (onSave) onSave();
        if (refresh) refresh();
      }
    } catch (err) {
      console.error("Erro ao salvar transação:", err);
      toast.error("Erro ao salvar transação.");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);

    const categoryId = selectedSubcategoryId || selectedCategoryId;
    const convertedType = convertType(type);

    const payload = {
      title,
      // Na edição de parcela, o valor é sempre o da parcela (o backend aplica às demais)
      amount: parseAmountToFloat(amount),
      type: convertedType,
      date,
      isInstallment,
      totalInstallments: isInstallment ? totalInstallments : null,
      categoryId: type === "transfer" ? null : categoryId ? parseInt(categoryId) : null,
      fromAccountId: ["ganho", "despesa"].includes(convertedType) || convertedType === "transferencia"
        ? parseInt(fromAccountId) : null,
      toAccountId: convertedType === "transferencia" ? parseInt(toAccountId) : null,
      cardId: convertedType === "despesa_cartao" ? parseInt(cardId) : null,
      isAnnuity: convertedType === "despesa_cartao" ? isAnnuity : false,
      ...(isEditing && showConfirmUpdate ? { updateAllInstallments: true } : {}),
      ...(isEditing && showConfirmFixedExpense ? { updateFixedExpense: true } : {}),
      ...(!isEditing && isFixedExpense ? { isFixedExpense: true } : {}),
    };

    if (!payload.title || !payload.type || !payload.amount || !payload.date) {
      toast.warn("Preencha todos os campos obrigatórios.");
      setIsSubmitting(false);
      return;
    }

    if (convertedType === "despesa_cartao" && !payload.cardId) {
      toast.warn("Selecione um cartão para despesas do tipo cartão.");
      setIsSubmitting(false);
      return;
    }

    if (isInstallment) {
      const valorTotal = parseAmountToFloat(amount);
      const qtd = parseInt(totalInstallments);
      if (valorTotal < 1) { toast.error("Valor mínimo para parcelamento é R$ 1,00."); setIsSubmitting(false); return; }
      if (valorTotal / qtd < 0.01) { toast.error("Valor de cada parcela não pode ser menor que R$ 0,01."); setIsSubmitting(false); return; }
      if (qtd > 999) { toast.error("Número máximo de parcelas é 999."); setIsSubmitting(false); return; }
    }

    if (isEditing && isInstallment && transaction?.totalInstallments > 1) {
      setPendingPayload(payload);
      setShowConfirmUpdate(true);
      setIsSubmitting(false);
    } else {
      await saveTransaction(payload);
      setIsSubmitting(false);
    }
  };

  const cfg = typeConfig[type] || typeConfig.expense;
  const modalTitle = isEditing ? "Editar transação" : cfg.label;

  return (
    <>
      <style>{`
        .tm-overlay {
          position: fixed; inset: 0; z-index: 50;
          display: flex; align-items: center; justify-content: center; padding: 16px;
          background: rgba(6,18,35,0.5); backdrop-filter: blur(3px);
        }
        .tm-modal {
          background: var(--bg-card); color: var(--text-primary); border-radius: 16px;
          width: 100%; max-width: 520px; max-height: 92vh;
          display: flex; flex-direction: column; overflow: hidden;
          box-shadow: var(--shadow-pop);
        }
        .tm-header {
          display: flex; align-items: center; gap: 10px;
          padding: 18px 20px 16px 24px; border-bottom: 1px solid var(--border-soft); flex-shrink: 0;
        }
        .tm-title { font-size: 18px; font-weight: 650; letter-spacing: -0.01em; }
        .tm-type { font-size: 12px; font-weight: 600; padding: 3px 9px; border-radius: 999px; white-space: nowrap; }
        .tm-close {
          margin-left: auto; width: 34px; height: 34px; border-radius: 10px; border: none; flex-shrink: 0;
          background: transparent; cursor: pointer; display: flex; align-items: center;
          justify-content: center; color: var(--text-secondary); transition: background-color 0.15s;
        }
        .tm-close:hover { background: var(--border-soft); color: var(--text-primary); }
        .tm-body { padding: 20px 24px 0; overflow-y: auto; flex: 1; }
        .tm-field { margin-bottom: 16px; }
        .tm-field label { font-size: 13px; font-weight: 500; color: var(--text-secondary); display: block; margin-bottom: 6px; }
        .tm-input, .tm-select {
          width: 100%; padding: 10px 12px;
          border: 1.5px solid var(--border); border-radius: 10px;
          font-size: 14px; color: var(--text-primary);
          background: var(--bg-input); outline: none;
          transition: border-color 0.15s, box-shadow 0.15s;
        }
        .tm-input:focus, .tm-select:focus { border-color: var(--azul); box-shadow: 0 0 0 3px rgba(31,111,209,0.12); }
        .tm-input::placeholder { color: var(--text-muted); }
        .tm-installment-preview { min-height: 44px; display: flex; flex-direction: column; justify-content: center; padding: 6px 14px; border-radius: 10px; background: var(--ceu); color: var(--tinta); font-variant-numeric: tabular-nums; }
        .tm-installment-preview strong { font-size: 17px; font-weight: 650; }
        .tm-preview-muted { font-size: 12px; color: var(--text-secondary); }
        html.dark .tm-installment-preview { background: #17375c; color: #e8f1fb; }
        .tm-input.tm-amount { font-size: 18px; font-weight: 600; font-variant-numeric: tabular-nums; }
        .tm-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
        @media (max-width: 480px) { .tm-row { grid-template-columns: 1fr; gap: 0; } }
        .tm-check-wrap {
          display: flex; align-items: center; gap: 10px; padding: 8px 0;
          cursor: pointer; font-size: 14px; color: var(--text-primary);
        }
        .tm-check-wrap input[type=checkbox] { width: 18px; height: 18px; accent-color: var(--tinta); cursor: pointer; flex-shrink: 0; }
        html.dark .tm-check-wrap input[type=checkbox] { accent-color: var(--azul); }
        .tm-divider { height: 1px; background: var(--border-soft); margin: 6px 0 16px; }
        .tm-actions {
          position: sticky; bottom: 0; margin: 8px -24px 0; padding: 14px 24px 18px;
          display: flex; gap: 10px; justify-content: flex-end;
          background: var(--bg-card); border-top: 1px solid var(--border-soft);
        }
        .tm-btn-cancel {
          padding: 11px 20px; border-radius: 10px; border: 1.5px solid var(--border);
          background: var(--bg-card); color: var(--text-primary); font-size: 14px; font-weight: 500;
          cursor: pointer; transition: background-color 0.15s;
        }
        .tm-btn-cancel:hover { background: var(--bg-hover); }
        .tm-btn-submit {
          padding: 11px 24px; border-radius: 10px; border: none;
          background: var(--tinta); color: #fff; font-size: 14px; font-weight: 600;
          cursor: pointer; transition: background-color 0.15s, opacity 0.15s;
        }
        .tm-btn-submit:hover { background: var(--tinta-2); }
        html.dark .tm-btn-submit { background: var(--azul); }
        .tm-btn-submit:disabled { opacity: 0.6; cursor: not-allowed; }
        .tm-success {
          display: flex; flex-direction: column; align-items: center;
          padding: 36px 8px 28px; text-align: center; gap: 10px;
        }
        .tm-success-icon { width: 56px; height: 56px; border-radius: 16px; background: var(--verde-bg); display: flex; align-items: center; justify-content: center; }
        .tm-success h3 { font-size: 18px; font-weight: 650; margin: 0; }
        .tm-success p { font-size: 14px; color: var(--text-secondary); margin: 0; }
        .tm-success-actions { display: flex; gap: 10px; margin-top: 10px; flex-wrap: wrap; justify-content: center; }
      `}</style>

      <div className="tm-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="tm-modal" role="dialog" aria-modal="true" aria-label={modalTitle}>
          <div className="tm-header">
            <h2 className="tm-title" style={{ margin: 0 }}>{modalTitle}</h2>
            {isEditing && <span className="tm-type" style={{ background: cfg.bg, color: cfg.color }}>{cfg.name}</span>}
            <button className="tm-close" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
          </div>

          <div className="tm-body">
            {success && !isEditing ? (
              <div className="tm-success">
                <div className="tm-success-icon">
                  <CheckCircle2 size={28} color="#12805a" />
                </div>
                <h3>{cfg.done}</h3>
                <p>Já aparece em Registros e no Dashboard.</p>
                <div className="tm-success-actions">
                  <button
                    className="tm-btn-submit"
                    onClick={resetForm}
                  >
                    Adicionar outro
                  </button>
                  <button className="tm-btn-cancel" onClick={onClose}>Fechar</button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit}>
                {/* Título */}
                <div className="tm-field">
                  <label>Título</label>
                  <input className="tm-input" type="text" value={title} onChange={e => setTitle(e.target.value)} required placeholder="Ex: Salário, Mercado..." />
                </div>

                {/* Valor + Data */}
                <div className="tm-row">
                  <div className="tm-field">
                    <label>{isInstallment ? (isEditing ? "Valor da parcela (R$)" : "Valor total da compra (R$)") : "Valor (R$)"}</label>
                    <input
                      className="tm-input tm-amount" type="text" inputMode="numeric"
                      value={amount}
                      onChange={e => {
                        setAmount(formatCurrencyInput(e.target.value));
                        if (isEditing && isInstallment && transaction?.totalInstallments > 1) {
                          setOriginalTotalAmount(parseFloat(transaction.amount) * transaction.totalInstallments);
                        }
                      }}
                      required placeholder="R$ 0,00"
                    />
                  </div>
                  <div className="tm-field">
                    <label>Data</label>
                    <input className="tm-input" type="date" value={date} onChange={e => setDate(e.target.value)} required />
                  </div>
                </div>

                <div className="tm-divider" />

                {/* Campos por tipo */}
                {type === "transfer" ? (
                  <div className="tm-row">
                    <div className="tm-field">
                      <label>Conta de origem</label>
                      <select className="tm-select" value={fromAccountId} onChange={e => setFromAccountId(e.target.value)} required>
                        <option value="">Selecione...</option>
                        {accounts.map(acc => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                      </select>
                    </div>
                    <div className="tm-field">
                      <label>Conta de destino</label>
                      <select className="tm-select" value={toAccountId} onChange={e => setToAccountId(e.target.value)} required>
                        <option value="">Selecione...</option>
                        {accounts.map(acc => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                      </select>
                    </div>
                  </div>
                ) : type === "despesa_cartao" ? (
                  <>
                    <div className="tm-field">
                      <label>Cartão</label>
                      <select className="tm-select" value={cardId} onChange={e => setCardId(e.target.value)} required>
                        <option value="">Selecione...</option>
                        {cards.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                    <div className="tm-row">
                      <div className="tm-field">
                        <label>Categoria</label>
                        <select className="tm-select" value={selectedCategoryId} onChange={e => { setSelectedCategoryId(e.target.value ? parseInt(e.target.value) : ""); setSelectedSubcategoryId(""); }}>
                          <option value="">Selecione...</option>
                          {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                        </select>
                      </div>
                      {subcategories.length > 0 && (
                        <div className="tm-field">
                          <label>Subcategoria</label>
                          <select className="tm-select" value={selectedSubcategoryId} onChange={e => setSelectedSubcategoryId(e.target.value ? parseInt(e.target.value) : "")}>
                            <option value="">Selecione...</option>
                            {subcategories.map(sub => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
                          </select>
                        </div>
                      )}
                    </div>
                    <label className="tm-check-wrap">
                      <input type="checkbox" checked={isInstallment} onChange={e => setIsInstallment(e.target.checked)} />
                      Parcelado?
                    </label>
                    {isInstallment && (() => {
                      // Mesma conta do backend (parseInstallments): parcela arredondada ao centavo,
                      // diferença de arredondamento vai na última. Na edição o valor já é da parcela.
                      const n = parseInt(totalInstallments, 10);
                      const v = parseAmountToFloat(amount) || 0;
                      const ok = n >= 1 && v > 0;
                      const brl = (x) => x.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
                      const parcela = !ok ? 0 : isEditing ? v : Math.round((v / n) * 100) / 100;
                      const ultima = !ok || isEditing ? parcela : Number((v - parcela * (n - 1)).toFixed(2));
                      const total = !ok ? 0 : isEditing ? Number((v * n).toFixed(2)) : v;
                      return (
                        <div className="tm-row">
                          <div className="tm-field">
                            <label htmlFor="tm-installments">Total de parcelas</label>
                            <input id="tm-installments" className="tm-input" type="number" value={totalInstallments}
                              onChange={e => { if (e.target.value.length <= 3 && parseInt(e.target.value) <= 999) setTotalInstallments(e.target.value); }}
                              min={1} max={999} />
                          </div>
                          <div className="tm-field">
                            <label>{isEditing ? "Total da compra" : "Valor de cada parcela"}</label>
                            <div className="tm-installment-preview" aria-live="polite">
                              {!ok ? <span className="tm-preview-muted">Informe valor e parcelas</span>
                                : isEditing ? <strong>{brl(total)}</strong>
                                : <><strong>{n}x de {brl(parcela)}</strong>{ultima !== parcela && <span className="tm-preview-muted">última de {brl(ultima)}</span>}</>}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                    <label className="tm-check-wrap">
                      <input type="checkbox" checked={isFixedExpense} onChange={e => setIsFixedExpense(e.target.checked)} />
                      Despesa fixa (repetir por 12 meses)
                    </label>
                    <label className="tm-check-wrap" title="Anuidade não conta no limite disponível do cartão — diferente de uma despesa fixa normal (ex: academia), que reserva e devolve limite como uma compra">
                      <input type="checkbox" checked={isAnnuity} onChange={e => setIsAnnuity(e.target.checked)} />
                      É a anuidade do cartão (não conta no limite)
                    </label>
                  </>
                ) : (
                  <>
                    <div className="tm-field">
                      <label>Conta</label>
                      <select className="tm-select" value={fromAccountId} onChange={e => setFromAccountId(e.target.value)} required>
                        <option value="">Selecione...</option>
                        {accounts.map(acc => <option key={acc.id} value={acc.id}>{acc.name}</option>)}
                      </select>
                    </div>
                    <div className="tm-row">
                      <div className="tm-field">
                        <label>Categoria</label>
                        <select className="tm-select" value={selectedCategoryId} onChange={e => { setSelectedCategoryId(e.target.value ? parseInt(e.target.value) : ""); setSelectedSubcategoryId(""); }}>
                          <option value="">Selecione...</option>
                          {categories.map(cat => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
                        </select>
                      </div>
                      {subcategories.length > 0 && (
                        <div className="tm-field">
                          <label>Subcategoria</label>
                          <select className="tm-select" value={selectedSubcategoryId} onChange={e => setSelectedSubcategoryId(e.target.value ? parseInt(e.target.value) : "")}>
                            <option value="">Selecione...</option>
                            {subcategories.map(sub => <option key={sub.id} value={sub.id}>{sub.name}</option>)}
                          </select>
                        </div>
                      )}
                    </div>
                    {(type === "expense" || type === "despesa") && (
                      <label className="tm-check-wrap">
                        <input type="checkbox" checked={isFixedExpense} onChange={e => setIsFixedExpense(e.target.checked)} />
                        Despesa fixa (repetir por 12 meses)
                      </label>
                    )}
                  </>
                )}

                <div className="tm-divider" />

                <div className="tm-actions">
                  <button type="button" className="tm-btn-cancel" onClick={onClose}>Cancelar</button>
                  <button
                    type="submit"
                    className="tm-btn-submit"
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? "Salvando…" : isEditing ? "Salvar alterações" : cfg.label}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>

      {showConfirmUpdate && (
        <ConfirmUpdateModal
          isOpen={showConfirmUpdate}
          onClose={() => { setShowConfirmUpdate(false); setPendingPayload(null); }}
          onConfirm={async () => { if (pendingPayload) await saveTransaction({ ...pendingPayload, updateAllInstallments: true }); setShowConfirmUpdate(false); setPendingPayload(null); }}
          onCancel={async () => { if (pendingPayload) await saveTransaction({ ...pendingPayload, updateAllInstallments: false }); setShowConfirmUpdate(false); setPendingPayload(null); }}
          title="Editar compra parcelada"
          message={`Esta é a parcela ${transaction?.installmentNumber || ""}/${transaction?.totalInstallments || ""}. Aplicar a alteração a todas as ${totalInstallments} parcelas desta compra? Título e categoria são copiados para todas; se você mudou valor, data ou número de parcelas, a sequência é refeita mantendo as datas a partir da 1ª parcela.`}
          confirmLabel={`Todas as ${totalInstallments} parcelas`}
          cancelLabel="Só esta parcela"
        />
      )}

      {showConfirmFixedExpense && (
        <ConfirmUpdateModal
          isOpen={showConfirmFixedExpense}
          onClose={() => { setShowConfirmFixedExpense(false); setPendingPayload(null); }}
          onConfirm={async () => { if (pendingPayload) await saveTransaction({ ...pendingPayload, updateFixedExpense: true }); setShowConfirmFixedExpense(false); setPendingPayload(null); }}
          onCancel={async () => { if (pendingPayload) await saveTransaction({ ...pendingPayload, updateFixedExpense: false }); setShowConfirmFixedExpense(false); setPendingPayload(null); }}
          title="Editar despesa fixa"
          message="Aplicar esta alteração também aos próximos meses desta despesa fixa?"
          confirmLabel="Este e os próximos meses"
          cancelLabel="Só este mês"
        />
      )}
    </>
  );
};

export default TransactionModal;

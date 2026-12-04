import React, { useEffect, useState } from "react";
import { Dialog } from "@headlessui/react";
import { toast } from "react-toastify";
import api from "../../services/api";
import { format } from "date-fns";

// Helper: converte "R$ 1.234,56" -> 1234.56 (Number)
const parseCurrencyToNumber = (str) => {
  if (typeof str === "number") return str;
  if (!str) return NaN;
  return Number(
    String(str)
      .replace(/\s/g, "")
      .replace("R$", "")
      .replace(/\./g, "")
      .replace(",", ".")
  );
};

// Helper: formata número para pt-BR currency
const formatBRL = (num) =>
  Number(num).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const PayInvoiceModal = ({ isOpen, onClose, invoice, invoiceValue, onSuccess }) => {

  const [accounts, setAccounts] = useState([]);
  const [paymentDate, setPaymentDate] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [amount, setAmount] = useState("");
  const [accountId, setAccountId] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 📥 Define valor inicial do campo com base em várias fontes
  useEffect(() => {
    const candidatesRaw = [
      invoiceValue,               // valor explicitamente passado pelo pai (ideal)
      invoice?.currentTotal,      // alguns controllers usam esse nome
      invoice?.invoiceTotal,      // alternativa comum
      invoice?.total,             // total genérico
      invoice?.amount             // às vezes o model Invoice tem 'amount'
    ];

    const candidatesParsed = candidatesRaw.map((v) =>
      typeof v === "string" ? parseCurrencyToNumber(v) : Number(v)
    );

    const base = candidatesParsed.find((v) => !isNaN(v) && v > 0) ?? 0;

    if (base > 0) setAmount(formatBRL(base));
  }, [invoice, invoiceValue]);

  // 📡 Buscar contas ao abrir
  useEffect(() => {
    const fetchAccounts = async () => {
      try {
        const res = await api.get("/accounts");
        setAccounts(res.data);
      } catch (err) {
        console.error("❌ Erro ao carregar contas:", err?.response?.data || err);
      }
    };

    if (isOpen && invoice) {
      fetchAccounts();
    }
  }, [isOpen, invoice]);

  const handleSubmit = async () => {
    if (isSubmitting) {
      return;
    }

    if (!invoice?.id) {
      toast.error("Fatura inválida.");
      return;
    }

    if (!accountId || !amount) {
      toast.error("Escolha a carteira e informe o valor pago.");
      return;
    }

    const valorNumerico = parseCurrencyToNumber(amount);

    if (isNaN(valorNumerico)) {
      toast.error("Valor inválido.");
      return;
    }

    const payload = {
      amount: valorNumerico,
      paymentDate,
      accountId,
    };

    try {
      setIsSubmitting(true);

      await api.put(`/invoices/${invoice.id}/pay`, payload);

      toast.success("Fatura paga.");

      onClose?.();
      onSuccess?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || "Não foi possível pagar a fatura. Tente novamente.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={onClose} className="pim-root">
      <style>{`
        .pim-root { position: fixed; inset: 0; z-index: 50; }
        .pim-overlay { position: fixed; inset: 0; background: rgba(6,18,35,.5); backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; padding: 20px; }
        .pim-panel { background: var(--bg-card); color: var(--text-primary); border-radius: 16px; width: 100%; max-width: 420px; box-shadow: var(--shadow-pop); overflow: hidden; }
        .pim-head { padding: 22px 24px 4px; }
        .pim-title { margin: 0; font-size: 18px; font-weight: 650; }
        .pim-sub { margin: 4px 0 0; font-size: 13px; color: var(--text-secondary); }
        .pim-body { padding: 18px 24px 24px; display: flex; flex-direction: column; gap: 16px; }
        .pim-label { display: block; font-size: 13px; font-weight: 500; color: var(--text-secondary); margin-bottom: 6px; }
        .pim-input { width: 100%; padding: 10px 12px; border: 1.5px solid var(--border); border-radius: 10px; font-size: 14px; color: var(--text-primary); background: var(--bg-input); outline: none; transition: border-color .15s; }
        .pim-input:focus { border-color: var(--azul); }
        .pim-amount { font-size: 22px; font-weight: 650; padding: 10px 12px; }
        .pim-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 4px; }
        .pim-btn { padding: 11px 20px; border-radius: 10px; border: none; font-size: 14px; font-weight: 600; cursor: pointer; transition: background-color .15s, opacity .15s; }
        .pim-btn-ghost { background: var(--border-soft); color: var(--text-secondary); }
        .pim-btn-ghost:hover { background: var(--border); }
        .pim-btn-primary { background: #12805a; color: #fff; }
        .pim-btn-primary:hover { background: #0f6b4b; }
        .pim-btn:disabled { opacity: .55; cursor: not-allowed; }
      `}</style>
      <div className="pim-overlay">
        <Dialog.Panel className="pim-panel">
          <div className="pim-head">
            <Dialog.Title className="pim-title">Pagar fatura</Dialog.Title>
            <p className="pim-sub">O valor sai da carteira escolhida e volta para o limite do cartão.</p>
          </div>

          <div className="pim-body">
            <div>
              <label className="pim-label" htmlFor="pim-amount">Valor pago</label>
              <input
                id="pim-amount"
                type="text"
                inputMode="numeric"
                className="pim-input pim-amount money"
                value={amount}
                onChange={(e) => {
                  const onlyDigits = e.target.value.replace(/D/g, "");
                  setAmount(formatBRL(Number(onlyDigits) / 100));
                }}
              />
            </div>

            <div>
              <label className="pim-label" htmlFor="pim-date">Data do pagamento</label>
              <input
                id="pim-date"
                type="date"
                className="pim-input"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>

            <div>
              <label className="pim-label" htmlFor="pim-account">Carteira utilizada</label>
              <select
                id="pim-account"
                className="pim-input"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
              >
                <option value="">Selecione</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({formatBRL(parseFloat(acc.saldoAtual || 0))})
                  </option>
                ))}
              </select>
            </div>

            <div className="pim-actions">
              <button onClick={onClose} className="pim-btn pim-btn-ghost" disabled={isSubmitting}>
                Cancelar
              </button>
              <button onClick={handleSubmit} disabled={isSubmitting || !accountId} className="pim-btn pim-btn-primary">
                {isSubmitting ? "Pagando…" : "Pagar fatura"}
              </button>
            </div>
          </div>
        </Dialog.Panel>
      </div>
    </Dialog>
  );
};

export default PayInvoiceModal;

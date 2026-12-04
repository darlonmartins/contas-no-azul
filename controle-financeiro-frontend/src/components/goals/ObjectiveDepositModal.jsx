import React, { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import api from '@/services/api';


const ObjectiveDepositModal = ({ objective, onClose, onDepositSuccess }) => {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState('');

  useEffect(() => {
    fetchAccounts();
  }, []);

  const fetchAccounts = async () => {
    try {
      const res = await api.get('/accounts');
      setAccounts(res.data);
    } catch (err) {
      console.error('Erro ao buscar contas:', err);
      toast.error('Erro ao carregar contas');
    }
  };

  const formatCurrencyInput = (value) => {
    const cleaned = value.replace(/\D/g, '');
    const numeric = parseFloat(cleaned) / 100;

    if (isNaN(numeric)) return '';
    return numeric.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
  };

  const handleDeposit = async () => {
        const parsedAmount = parseFloat(
      amount.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')
    );

    if (!parsedAmount || parsedAmount <= 0) {
      toast.warning('Informe um valor válido.');
      return;
    }

    if (!accountId) {
      toast.warning('Escolha a conta de onde sai o dinheiro.');
      return;
    }

    try {
      await api.post(`/goals/${objective.id}/deposit`, {
        amount: parsedAmount,
        accountId,
        date,
      });



      toast.success('Valor guardado no objetivo.');
      if (onDepositSuccess) onDepositSuccess();
    } catch (err) {
      toast.error(err?.response?.data?.error || 'Não foi possível guardar o valor. Tente novamente.');
      console.error(err);
    }
  };

  const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  return (
    <div className="dlg-overlay" onClick={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="dlg" role="dialog" aria-modal="true" aria-labelledby="odm-title">
        <h2 id="odm-title" className="dlg-title">Guardar em {objective?.name || 'objetivo'}</h2>
        <p className="dlg-text" style={{ marginBottom: 18 }}>O valor sai da conta escolhida e soma ao progresso do objetivo.</p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 22 }}>
          <div>
            <label htmlFor="odm-amount" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>Valor</label>
            <input
              id="odm-amount"
              type="text"
              inputMode="numeric"
              className="field money"
              style={{ width: '100%', height: 46, fontSize: 18, fontWeight: 600 }}
              value={amount}
              onChange={(e) => setAmount(formatCurrencyInput(e.target.value))}
              placeholder="R$ 0,00"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="odm-date" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>Data</label>
            <input id="odm-date" type="date" className="field" style={{ width: '100%', height: 42 }} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div>
            <label htmlFor="odm-account" style={{ display: 'block', fontSize: 13, fontWeight: 500, color: 'var(--text-secondary)', marginBottom: 6 }}>Conta de origem</label>
            <select id="odm-account" className="field" style={{ width: '100%', height: 42 }} value={accountId} onChange={(e) => setAccountId(e.target.value)}>
              <option value="">Selecione</option>
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>{acc.name} ({fmtBRL(acc.saldoAtual)})</option>
              ))}
            </select>
          </div>
        </div>

        <div className="dlg-actions">
          <button className="btn btn-ghost" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" onClick={handleDeposit}>Guardar valor</button>
        </div>
      </div>
    </div>
  );
};

export default ObjectiveDepositModal;

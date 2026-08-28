import React, { useEffect, useState, useMemo } from 'react';
import api from '../services/api';
import dayjs from 'dayjs';
import { AlertTriangle, Snowflake, Flame, Calculator } from 'lucide-react';

const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const parseMoneyInput = (v) => {
  const n = Number(String(v).replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};

const STRATEGIES = [
  { key: 'menor', label: 'Menor dívida primeiro', sublabel: 'bola de neve', icon: Snowflake },
  { key: 'maior', label: 'Maior dívida primeiro', sublabel: 'reduz risco de limite mais rápido', icon: Flame },
];

// Simulação SEM JUROS: cada mês, distribui o orçamento nos cartões na ordem da
// estratégia (efeito cascata — o que sobra de um cartão quitado no mês já vai pro próximo).
function simulatePayoff(cardsInput, monthlyBudget, strategy) {
  const ordered = [...cardsInput].sort((a, b) =>
    strategy === 'menor' ? a.balance - b.balance : b.balance - a.balance
  );
  const state = ordered.map((c) => ({ ...c, remaining: c.balance }));
  const closes = [];

  if (monthlyBudget <= 0) return { months: null, order: state, closes: [] };

  let month = 0;
  const MAX_MONTHS = 600; // trava de segurança (50 anos) contra loop infinito
  while (state.some((c) => c.remaining > 0.005) && month < MAX_MONTHS) {
    month += 1;
    let budgetLeft = monthlyBudget;
    for (const c of state) {
      if (c.remaining <= 0.005 || budgetLeft <= 0) continue;
      const pay = Math.min(c.remaining, budgetLeft);
      c.remaining = Math.max(0, Number((c.remaining - pay).toFixed(2)));
      budgetLeft = Number((budgetLeft - pay).toFixed(2));
      if (c.remaining <= 0.005 && !closes.find((x) => x.id === c.id)) {
        closes.push({ id: c.id, name: c.name, month });
      }
    }
  }

  return { months: month >= MAX_MONTHS ? null : month, order: state, closes };
}

const DebtPayoffSimulator = () => {
  const [unpaidSummary, setUnpaidSummary] = useState([]);
  const [loading, setLoading] = useState(true);
  const [budgetInput, setBudgetInput] = useState('');
  const [strategy, setStrategy] = useState('menor');

  useEffect(() => {
    api.get('/invoices/unpaid-summary')
      .then((r) => setUnpaidSummary(Array.isArray(r.data) ? r.data : []))
      .catch(() => setUnpaidSummary([]))
      .finally(() => setLoading(false));
  }, []);

  // Dívida = faturas JÁ VENCIDAS e ainda não pagas — não o limite comprometido
  // (que inclui parcelas futuras já agendadas, algo que não dá pra "quitar mais rápido")
  const debts = useMemo(() => {
    return unpaidSummary
      .map((c) => ({ id: c.cardId, name: c.cardName, balance: c.unpaidAmount }))
      .sort((a, b) => b.balance - a.balance);
  }, [unpaidSummary]);

  const totalDebt = useMemo(() => debts.reduce((s, c) => s + c.balance, 0), [debts]);
  const monthlyBudget = parseMoneyInput(budgetInput);

  const resultMenor = useMemo(() => simulatePayoff(debts, monthlyBudget, 'menor'), [debts, monthlyBudget]);
  const resultMaior = useMemo(() => simulatePayoff(debts, monthlyBudget, 'maior'), [debts, monthlyBudget]);
  const activeResult = strategy === 'menor' ? resultMenor : resultMaior;

  const monthLabel = (n) => {
    if (n == null) return null;
    const d = dayjs().add(n, 'month');
    return d.format('MMM/YYYY').replace('.', '');
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap');
        .dps-page { font-family: 'DM Sans', sans-serif; }
        .dps-strategy-btn {
          display: flex; align-items: center; gap: 10px; flex: 1;
          padding: 14px 16px; border-radius: 12px; border: 1.5px solid #e2e8f0;
          background: #fff; cursor: pointer; text-align: left; transition: all 0.15s;
          font-family: 'DM Sans', sans-serif;
        }
        .dps-strategy-btn:hover { border-color: #cbd5e1; }
        .dps-strategy-btn.active { border-color: #0f172a; background: #f8fafc; }
        .dps-input {
          width: 100%; padding: 11px 14px; border-radius: 10px; border: 1.5px solid #e2e8f0;
          font-size: 15px; font-family: 'DM Sans', sans-serif; color: #0f172a; box-sizing: border-box;
        }
        .dps-input:focus { outline: none; border-color: #3b82f6; }
        .dps-card { background: #fff; border: 1px solid #f1f5f9; border-radius: 16px; padding: 20px 22px; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
      `}</style>

      <div className="dps-page">
        <div style={{ marginBottom: 20 }}>
          <h1 style={{ fontSize: 22, fontWeight: 600, color: '#0f172a', letterSpacing: '-0.4px', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Calculator size={22} />
            Simulador de quitação de dívida
          </h1>
          <p style={{ fontSize: 13, color: '#94a3b8', margin: 0 }}>
            Baseado nas faturas já vencidas e ainda não pagas — não conta parcelas futuras já agendadas nem o limite comprometido
          </p>
        </div>

        {/* Aviso: sem juros */}
        <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 12, padding: '12px 16px', marginBottom: 20 }}>
          <AlertTriangle size={15} color="#d97706" style={{ flexShrink: 0, marginTop: 1 }} />
          <p style={{ fontSize: 13, color: '#92400e', margin: 0 }}>
            Essa simulação <strong>não considera juros do rotativo do cartão</strong> — no Brasil eles costumam ser
            altíssimos (podem passar de 10% ao mês). Se você não pagar a fatura integral, sua dívida real pode
            demorar bem mais que isso pra acabar, ou até crescer. Trate os números abaixo como um{' '}
            <strong>piso otimista</strong>, não uma promessa.
          </p>
        </div>

        {loading ? (
          <p style={{ fontSize: 13, color: '#94a3b8' }}>Carregando cartões...</p>
        ) : debts.length === 0 ? (
          <div className="dps-card">
            <p style={{ fontSize: 14, color: '#16a34a', fontWeight: 500, margin: 0 }}>
              🎉 Nenhuma fatura vencida em aberto nos seus cartões no momento. Nada pra simular por aqui.
            </p>
          </div>
        ) : (
          <>
            <div className="dash-grid-3" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 16, marginBottom: 20 }}>
              <div className="dps-card">
                <div style={{ fontSize: 13, color: '#64748b', marginBottom: 8 }}>Dívida total hoje</div>
                <div style={{ fontSize: 24, fontWeight: 600, color: '#0f172a' }}>R$ {fmt(totalDebt)}</div>
                <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>em {debts.length} cartão{debts.length > 1 ? 'ões' : ''}</div>
              </div>
              <div className="dps-card" style={{ gridColumn: 'span 2' }}>
                <label style={{ fontSize: 13, color: '#64748b', display: 'block', marginBottom: 8 }}>
                  Quanto você pode dedicar por mês pra quitar essas dívidas?
                </label>
                <input
                  className="dps-input"
                  type="text"
                  inputMode="decimal"
                  placeholder="Ex: 500,00"
                  value={budgetInput}
                  onChange={(e) => setBudgetInput(e.target.value)}
                />
              </div>
            </div>

            {monthlyBudget > 0 && (
              <>
                {/* Estratégia */}
                <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
                  {STRATEGIES.map((s) => {
                    const Icon = s.icon;
                    const res = s.key === 'menor' ? resultMenor : resultMaior;
                    return (
                      <button
                        key={s.key}
                        className={`dps-strategy-btn${strategy === s.key ? ' active' : ''}`}
                        onClick={() => setStrategy(s.key)}
                      >
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: '#f5f3ff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                          <Icon size={17} color="#7c3aed" />
                        </div>
                        <div>
                          <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{s.label}</div>
                          <div style={{ fontSize: 11, color: '#94a3b8' }}>{s.sublabel}</div>
                          {res.months != null && (
                            <div style={{ fontSize: 11, color: '#3b82f6', fontWeight: 500, marginTop: 2 }}>
                              livre em {res.months} {res.months === 1 ? 'mês' : 'meses'}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {resultMenor.months != null && resultMaior.months === resultMenor.months && (
                  <p style={{ fontSize: 12, color: '#94a3b8', marginTop: -12, marginBottom: 20 }}>
                    Sem juros, o tempo total pra quitar tudo é o mesmo nas duas estratégias — a diferença real é qual cartão fecha primeiro.
                  </p>
                )}

                {/* Resultado */}
                <div className="dps-card" style={{ marginBottom: 20 }}>
                  {activeResult.months == null ? (
                    <p style={{ fontSize: 14, color: '#dc2626', margin: 0 }}>
                      Com esse valor por mês, a dívida não some em tempo razoável (mais de 50 anos). Tente um valor maior.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 16 }}>
                      <span style={{ fontSize: 28, fontWeight: 600, color: '#0f172a' }}>
                        Livre de dívida em {activeResult.months} {activeResult.months === 1 ? 'mês' : 'meses'}
                      </span>
                      <span style={{ fontSize: 14, color: '#94a3b8' }}>(~{monthLabel(activeResult.months)})</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    {activeResult.order.map((c, i) => {
                      const close = activeResult.closes.find((x) => x.id === c.id);
                      const maxBalance = Math.max(...activeResult.order.map((o) => o.balance), 1);
                      return (
                        <div key={c.id}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{ fontSize: 11, color: '#94a3b8' }}>{i + 1}º</span>
                              {c.name}
                            </span>
                            <span style={{ fontSize: 13, color: '#64748b' }}>R$ {fmt(c.balance)} hoje</span>
                          </div>
                          <div style={{ height: 6, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                            <div style={{ height: '100%', borderRadius: 99, width: `${(c.balance / maxBalance) * 100}%`, background: '#eb6834' }} />
                          </div>
                          <div style={{ fontSize: 11, color: close ? '#16a34a' : '#94a3b8', marginTop: 4, fontWeight: close ? 600 : 400 }}>
                            {close ? `Quitado no mês ${close.month} (~${monthLabel(close.month)})` : 'Sem previsão com esse orçamento'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </>
  );
};

export default DebtPayoffSimulator;

import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, PlusCircle } from 'lucide-react';
import ObjectiveDepositModal from '../components/goals/ObjectiveDepositModal';
import api from '@/services/api';

const fmtBRL = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const ObjectiveDetails = () => {
  const { id } = useParams();
  const [objective, setObjective] = useState(null);
  const [error, setError] = useState(false);
  const [showDepositModal, setShowDepositModal] = useState(false);

  const fetchObjective = async () => {
    try {
      const res = await api.get(`/goals/${id}`);
      setObjective(res.data);
      setError(false);
    } catch {
      setError(true);
    }
  };

  useEffect(() => { fetchObjective(); }, [id]);

  const current = Number(objective?.currentAmount || 0);
  const target = Number(objective?.targetAmount || 0);
  const pct = target > 0 ? Math.min(Math.round((current / target) * 100), 100) : 0;
  const missing = Math.max(target - current, 0);
  const due = objective?.dueDate ? new Date(objective.dueDate) : null;

  return (
    <div style={{ maxWidth: 760 }}>
      <Link to="/objectives" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 14, color: 'var(--text-secondary)', textDecoration: 'none', marginBottom: 16 }}>
        <ArrowLeft size={15} /> Voltar para Objetivos
      </Link>

      {error ? (
        <p style={{ color: 'var(--text-secondary)' }}>Não foi possível carregar este objetivo. Recarregue a página ou volte para a lista.</p>
      ) : !objective ? (
        <p style={{ color: 'var(--text-muted)' }}>Carregando…</p>
      ) : (
        <>
          <div className="page-head">
            <div>
              <h1 className="page-title">{objective.name}</h1>
              {due && <p className="page-sub">Prazo: {due.toLocaleDateString('pt-BR')}</p>}
            </div>
            <button className="btn btn-primary" onClick={() => setShowDepositModal(true)}>
              <PlusCircle size={16} /> Guardar valor
            </button>
          </div>

          <section style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 16, padding: '24px 28px' }}>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginBottom: 4 }}>Guardado até agora</div>
            <div className="money-hero" style={{ fontSize: 44, color: 'var(--text-primary)' }}>{fmtBRL(current)}</div>
            <div style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 6 }}>
              de <span className="money" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{fmtBRL(target)}</span>
              {missing > 0 ? <>, faltam <span className="money" style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{fmtBRL(missing)}</span></> : <span style={{ color: 'var(--verde)', fontWeight: 600 }}>, objetivo alcançado</span>}
            </div>
            <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso do objetivo"
              style={{ height: 10, background: 'var(--border-soft)', borderRadius: 99, overflow: 'hidden', marginTop: 18 }}>
              <div style={{ height: '100%', width: `${pct}%`, background: pct >= 100 ? 'var(--verde)' : 'var(--azul)', borderRadius: 99, transition: 'width .4s' }} />
            </div>
            <div className="money" style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 8 }}>{pct}% do objetivo</div>
          </section>
        </>
      )}

      {showDepositModal && (
        <ObjectiveDepositModal
          objective={objective}
          onClose={() => setShowDepositModal(false)}
          onDepositSuccess={() => { setShowDepositModal(false); fetchObjective(); }}
        />
      )}
    </div>
  );
};

export default ObjectiveDetails;

import React, { useEffect, useState } from 'react';
import { getFixedExpenses, cancelFutureFixed, deleteAllFixed, updateFixed } from '../services/fixedExpenseService';
import { RefreshCw, Repeat, Trash2, StopCircle, AlertTriangle, Pencil, X } from 'lucide-react';
import { toast } from 'react-toastify';
import api from '@/services/api';

const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtDate = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '—';

const typeLabel = { expense: 'Despesa', despesa_cartao: 'Cartão', income: 'Ganho' };
const typeColor = { expense: '#c43434', despesa_cartao: '#7c3aed', income: '#12805a' };
const typeBg    = { expense: '#fcefef', despesa_cartao: '#f5f3ff', income: '#eaf7f1' };

// Texto do progresso: o que conta como "concluído" depende do tipo
const progressInfo = (g) => {
  if (g.type === 'income') {
    const elapsed = g.totalInstallments - g.remainingInstallments;
    return { done: elapsed, label: `${elapsed} de ${g.totalInstallments} meses já passaram` };
  }
  if (g.type === 'despesa_cartao') {
    return { done: g.paidInstallments, label: `${g.paidInstallments} de ${g.totalInstallments} em faturas pagas` };
  }
  return { done: g.paidInstallments, label: `${g.paidInstallments} de ${g.totalInstallments} pagas` };
};

const FixedExpenses = () => {
  const [groups, setGroups]             = useState([]);
  const [loading, setLoading]           = useState(true);
  const [filter, setFilter]             = useState('active'); // active | finished | all
  const [confirmModal, setConfirmModal] = useState(null); // { group, mode: 'future' | 'all' }
  const [editing, setEditing]           = useState(null); // group
  const [form, setForm]                 = useState({});
  const [saving, setSaving]             = useState(false);
  const [categories, setCategories]     = useState([]);
  const [accounts, setAccounts]         = useState([]);

  const fetch = async () => {
    setLoading(true);
    try {
      const res = await getFixedExpenses();
      setGroups(res.data);
    } catch {
      toast.error('Não foi possível carregar as despesas fixas. Tente atualizar a página.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetch();
    api.get('/categories').then((r) => setCategories(r.data || [])).catch(() => {});
    api.get('/accounts').then((r) => setAccounts(r.data || [])).catch(() => {});
  }, []);

  const handleConfirm = async () => {
    if (!confirmModal) return;
    const { group, mode } = confirmModal;
    try {
      if (mode === 'future') {
        const r = await cancelFutureFixed(group.fixedGroupId);
        toast.success(`${r.data?.deleted ?? 0} ocorrência(s) futura(s) cancelada(s).`);
      } else {
        const r = await deleteAllFixed(group.fixedGroupId);
        toast.success(r.data?.refunded
          ? `Despesa fixa removida. ${r.data.refunded} pagamento(s) desfeito(s) e devolvido(s) à conta.`
          : 'Despesa fixa removida.');
      }
      setConfirmModal(null);
      fetch();
    } catch {
      toast.error('Não foi possível concluir. Tente de novo.');
    }
  };

  // ── Edição ──
  const openEdit = (g) => {
    const catId = g.category?.id || null;
    let parentCategoryId = '';
    let subcategoryId = '';
    if (catId) {
      if (categories.some((c) => c.id === catId)) parentCategoryId = String(catId);
      else {
        const parent = categories.find((c) => (c.children || []).some((ch) => ch.id === catId));
        if (parent) { parentCategoryId = String(parent.id); subcategoryId = String(catId); }
      }
    }
    setForm({
      title: g.title,
      amount: String(g.amount).replace('.', ','),
      dueDay: String(g.dueDay || ''),
      accountId: g.account ? String(g.account.id) : '',
      parentCategoryId,
      subcategoryId,
    });
    setEditing(g);
  };

  const subcategories = categories.find((c) => String(c.id) === String(form.parentCategoryId))?.children || [];

  const handleSave = async (e) => {
    e.preventDefault();
    const amount = parseFloat(String(form.amount).replace(/\./g, '').replace(',', '.'));
    if (!form.title?.trim()) return toast.error('Informe o nome.');
    if (!(amount > 0)) return toast.error('Informe um valor maior que zero.');
    const dia = parseInt(form.dueDay, 10);
    if (!(dia >= 1 && dia <= 31)) return toast.error('O dia de vencimento deve ser de 1 a 31.');

    const payload = {
      title: form.title.trim(),
      amount,
      dueDay: dia,
      categoryId: Number(form.subcategoryId || form.parentCategoryId) || null,
    };
    if (editing.type !== 'despesa_cartao') payload.fromAccountId = Number(form.accountId) || null;

    setSaving(true);
    try {
      const r = await updateFixed(editing.fixedGroupId, payload);
      const { updated = 0, keptPaid = 0 } = r.data || {};
      toast.success(keptPaid
        ? `${updated} ocorrência(s) atualizada(s). ${keptPaid} já paga(s) ficaram como estavam.`
        : `${updated} ocorrência(s) atualizada(s).`);
      setEditing(null);
      fetch();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Não foi possível salvar. Tente de novo.');
    } finally {
      setSaving(false);
    }
  };

  const filtered = groups.filter(g => {
    if (filter === 'active')   return g.remainingInstallments > 0;
    if (filter === 'finished') return g.remainingInstallments === 0;
    return true;
  });

  const activeCount   = groups.filter(g => g.remainingInstallments > 0).length;
  const finishedCount = groups.filter(g => g.remainingInstallments === 0).length;

  return (
    <>
      <style>{`
        .fe-filter { padding: 7px 16px; border-radius: 8px; border: 1.5px solid var(--border); font-size: 13px; font-weight: 500; font-family: inherit; cursor: pointer; background: var(--bg-card); color: var(--text-secondary); }
        .fe-filter:hover { background: var(--bg-hover); }
        .fe-filter.active { background: var(--tinta); color: #fff; border-color: var(--tinta); }
        .fe-card { background: var(--bg-card); border: 1.5px solid var(--border-soft); border-radius: 16px; padding: 18px 20px; margin-bottom: 10px; }
        .fe-action-btn { display: inline-flex; align-items: center; gap: 5px; padding: 7px 12px; border-radius: 8px; border: 1.5px solid; font-size: 12px; font-weight: 500; font-family: inherit; cursor: pointer; }
        .fe-action-btn:focus-visible { outline: 2px solid var(--azul); outline-offset: 2px; }
        .fe-skeleton { height: 88px; border-radius: 16px; background: var(--border-soft); margin-bottom: 10px; }
        .fe-label { display: block; font-size: 13px; font-weight: 500; color: var(--text-secondary); margin-bottom: 6px; }
        .fe-form .field { width: 100%; }
        .fe-note { font-size: 13px; line-height: 1.5; color: var(--text-secondary); background: var(--bg-hover); border-radius: 10px; padding: 10px 12px; margin: 0; }
      `}</style>

      <div>
        <div className="page-head">
          <div>
            <h1 className="page-title">Despesas fixas</h1>
            <p className="page-sub">
              {activeCount} ativa{activeCount !== 1 ? 's' : ''}, {finishedCount} encerrada{finishedCount !== 1 ? 's' : ''}
            </p>
          </div>
          <button className="btn btn-ghost" onClick={fetch}>
            <RefreshCw size={14} /> Atualizar
          </button>
        </div>

        <p className="fe-note" style={{ marginBottom: 20 }}>
          Despesas fixas não saem da conta sozinhas. O valor só é descontado quando você paga em <strong>Contas a pagar</strong>.
        </p>

        {/* Filtros */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 20, flexWrap: 'wrap' }}>
          {[
            { key: 'active',   label: `Ativas (${activeCount})` },
            { key: 'finished', label: `Encerradas (${finishedCount})` },
            { key: 'all',      label: `Todas (${groups.length})` },
          ].map(f => (
            <button key={f.key} className={`fe-filter${filter === f.key ? ' active' : ''}`} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>

        {/* Lista */}
        {loading ? (
          <>{[1,2,3].map(i => <div key={i} className="fe-skeleton" />)}</>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '56px 24px', background: 'var(--bg-card)', border: '1.5px solid var(--border-soft)', borderRadius: 16 }}>
            <Repeat size={24} color="var(--text-muted)" style={{ marginBottom: 12 }} />
            <h3 style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 6px' }}>Nenhuma despesa fixa aqui</h3>
            <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: 0 }}>
              Para criar uma, registre uma despesa em Registros e marque "Despesa fixa".
            </p>
          </div>
        ) : (
          filtered.map(group => {
            const { done, label } = progressInfo(group);
            const pct = group.totalInstallments > 0 ? Math.round((done / group.totalInstallments) * 100) : 0;
            const isActive = group.remainingInstallments > 0;
            const color    = typeColor[group.type] || '#5a6b82';
            const bg       = typeBg[group.type] || '#f6f9fc';
            const overdue  = group.type === 'expense' ? group.overdueInstallments : 0;

            return (
              <div key={group.fixedGroupId} className="fe-card">
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                  <div style={{ width: 40, height: 40, borderRadius: 10, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 18 }}>
                    {group.category?.icon || <Repeat size={18} color={color} />}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <span style={{ fontSize: 15, fontWeight: 600, color: 'var(--text-primary)' }}>{group.title}</span>
                        <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, background: bg, color, marginLeft: 8 }}>
                          {typeLabel[group.type] || group.type}
                        </span>
                        {!isActive && (
                          <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, background: 'var(--border-soft)', color: 'var(--text-secondary)', marginLeft: 6 }}>
                            Encerrada
                          </span>
                        )}
                      </div>
                      <span className="money" style={{ fontSize: 16, fontWeight: 600, color: 'var(--text-primary)' }}>
                        R$ {fmt(group.amount)}<span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 400 }}>/mês</span>
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: 14, marginTop: 4, flexWrap: 'wrap', fontSize: 13, color: 'var(--text-secondary)' }}>
                      {group.category && <span>{group.category.name}</span>}
                      {group.account && <span>Conta: {group.account.name}</span>}
                      {group.card && <span>Cartão: {group.card.name}</span>}
                      {isActive && group.nextDate && <span>Próxima: {fmtDate(group.nextDate)}</span>}
                      {!isActive && group.lastDate && <span>Encerrou em {fmtDate(group.lastDate)}</span>}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                      <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}
                        style={{ flex: 1, height: 4, background: 'var(--border-soft)', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', borderRadius: 99, width: `${pct}%`, background: isActive ? 'var(--azul)' : 'var(--verde)' }} />
                      </div>
                      <span className="money" style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>{label}</span>
                    </div>
                    {overdue > 0 && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 8, fontSize: 12, color: 'var(--ambar)' }}>
                        <AlertTriangle size={13} aria-hidden="true" />
                        {overdue} {overdue === 1 ? 'mês já venceu' : 'meses já venceram'} sem pagamento registrado
                      </div>
                    )}
                  </div>
                </div>

                {isActive && (
                  <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
                    <button className="fe-action-btn" style={{ borderColor: 'var(--border)', color: 'var(--text-primary)', background: 'var(--bg-card)' }}
                      onClick={() => openEdit(group)}>
                      <Pencil size={13} /> Editar
                    </button>
                    <button className="fe-action-btn" style={{ borderColor: '#fde68a', color: '#a8650a', background: '#fdf4e3' }}
                      onClick={() => setConfirmModal({ group, mode: 'future' })}>
                      <StopCircle size={13} /> Cancelar parcelas futuras
                    </button>
                    <button className="fe-action-btn" style={{ borderColor: '#fecaca', color: '#c43434', background: '#fcefef' }}
                      onClick={() => setConfirmModal({ group, mode: 'all' })}>
                      <Trash2 size={13} /> Remover tudo
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Edição */}
      {editing && (
        <div className="dlg-overlay" onMouseDown={(e) => e.target === e.currentTarget && !saving && setEditing(null)}>
          <form className="dlg fe-form" style={{ maxWidth: 480 }} onSubmit={handleSave} role="dialog" aria-modal="true" aria-labelledby="fe-edit-title">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
              <h2 id="fe-edit-title" className="dlg-title">Editar despesa fixa</h2>
              <button type="button" onClick={() => setEditing(null)} aria-label="Fechar"
                style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--text-muted)', padding: 4 }}>
                <X size={18} />
              </button>
            </div>
            <p className="dlg-text" style={{ marginBottom: 18 }}>
              Vale para as ocorrências deste mês em diante que ainda não foram pagas. As já pagas ficam como estão.
            </p>

            <div style={{ display: 'grid', gap: 14 }}>
              <div>
                <label className="fe-label" htmlFor="fe-title">Nome</label>
                <input id="fe-title" className="field" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} autoFocus />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px', gap: 12 }}>
                <div>
                  <label className="fe-label" htmlFor="fe-amount">Valor por mês</label>
                  <input id="fe-amount" className="field money" inputMode="decimal" value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.,]/g, '') })} />
                </div>
                <div>
                  <label className="fe-label" htmlFor="fe-day">Dia</label>
                  <input id="fe-day" className="field" type="number" min={1} max={31} value={form.dueDay}
                    onChange={(e) => setForm({ ...form, dueDay: e.target.value })} />
                </div>
              </div>

              {editing.type !== 'despesa_cartao' && (
                <div>
                  <label className="fe-label" htmlFor="fe-account">Conta</label>
                  <select id="fe-account" className="field" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>
                    <option value="">Sem conta definida</option>
                    {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: subcategories.length ? '1fr 1fr' : '1fr', gap: 12 }}>
                <div>
                  <label className="fe-label" htmlFor="fe-category">Categoria</label>
                  <select id="fe-category" className="field" value={form.parentCategoryId}
                    onChange={(e) => setForm({ ...form, parentCategoryId: e.target.value, subcategoryId: '' })}>
                    <option value="">Sem categoria</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                {subcategories.length > 0 && (
                  <div>
                    <label className="fe-label" htmlFor="fe-subcategory">Subcategoria</label>
                    <select id="fe-subcategory" className="field" value={form.subcategoryId}
                      onChange={(e) => setForm({ ...form, subcategoryId: e.target.value })}>
                      <option value="">Nenhuma</option>
                      {subcategories.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                  </div>
                )}
              </div>

              {editing.type === 'despesa_cartao' && editing.card && (
                <p className="fe-note">Cobrada no cartão {editing.card.name}. Para trocar de cartão, remova esta despesa fixa e crie outra.</p>
              )}
            </div>

            <div className="dlg-actions" style={{ marginTop: 22 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)} disabled={saving}>Cancelar</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar alterações'}</button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmação */}
      {confirmModal && (
        <div className="dlg-overlay">
          <div className="dlg" role="alertdialog" aria-modal="true" aria-labelledby="fe-confirm-title">
            <div className="dlg-icon" style={{ background: confirmModal.mode === 'future' ? '#fdf4e3' : '#fcefef' }}>
              {confirmModal.mode === 'future' ? <StopCircle size={22} color="#a8650a" /> : <Trash2 size={22} color="#c43434" />}
            </div>
            <h2 id="fe-confirm-title" className="dlg-title">
              {confirmModal.mode === 'future' ? 'Cancelar parcelas futuras?' : 'Remover despesa fixa?'}
            </h2>
            <p className="dlg-text">
              <strong>{confirmModal.group.title}</strong>, R$ {fmt(confirmModal.group.amount)}/mês.{' '}
              {confirmModal.mode === 'future'
                ? 'As ocorrências futuras que ainda não foram pagas serão canceladas. As passadas e as já pagas ficam.'
                : `Todas as ${confirmModal.group.totalInstallments} ocorrências serão removidas. As que foram pagas em Contas a pagar têm o pagamento desfeito e o valor volta para a conta.`}
            </p>
            <div className="dlg-actions">
              <button className="btn btn-ghost" onClick={() => setConfirmModal(null)}>Voltar</button>
              <button className={`btn ${confirmModal.mode === 'future' ? 'btn-primary' : 'btn-danger'}`} onClick={handleConfirm}>
                {confirmModal.mode === 'future' ? 'Cancelar parcelas futuras' : 'Remover tudo'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default FixedExpenses;

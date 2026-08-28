import React, { useEffect, useState } from 'react';
import api from '../services/api';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  LineChart, Line, ResponsiveContainer, PieChart, Pie, Cell, LabelList,
} from 'recharts';
import MonthSelector from '../components/dashboard/MonthSelector';
import CategorySelectorCompact from '../components/dashboard/CategorySelector.compact';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp, TrendingDown, CreditCard, Repeat2,
  Wallet, Target, Download, Plus, ArrowRight,
  AlertTriangle, AlertCircle, Info, CalendarCheck, Clock,
  ChevronDown, Store,
} from 'lucide-react';

const fmt = (v) => Number(v || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtShort = (v) => {
  const n = Number(v || 0);
  if (n >= 1000) return `R$ ${(n / 1000).toFixed(1)}k`;
  return `R$ ${n.toFixed(0)}`;
};

// Rampa sequencial (azul, único hue, claro→escuro) para o calendário de intensidade de gastos
const HEATMAP_STEPS = ['#f1f5f9', '#cde2fb', '#6da7ec', '#2a78d6', '#184f95'];
// Hue único pra ranking de estabelecimentos — laranja pra não colidir com o azul do calendário
// (dois contextos sequenciais na mesma tela usam hues distintas, cada um seu próprio "1 hue ramp")
const MERCHANT_BAR_COLOR = '#eb6834';

// goodDirection: 'up' quando subir é bom (ex: Ganhos), 'down' quando subir é ruim (ex: Despesas)
const StatCard = ({ label, value, sub, icon: Icon, iconBg, iconColor, trend, trendLabel, goodDirection = 'up' }) => {
  const isGood = trend == null ? null : (goodDirection === 'up' ? trend >= 0 : trend <= 0);
  const trendColor = isGood === null ? '#94a3b8' : (isGood ? '#16a34a' : '#dc2626');
  return (
    <div style={{
      background: '#fff', border: '1px solid #f1f5f9', borderRadius: 16,
      padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12,
      boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: 13, fontWeight: 500, color: '#64748b' }}>{label}</span>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={18} color={iconColor} />
        </div>
      </div>
      <div>
        <div style={{ fontSize: 26, fontWeight: 600, color: '#0f172a', letterSpacing: '-0.5px', lineHeight: 1 }}>
          R$ {fmt(value)}
        </div>
        {sub && <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 4 }}>{sub}</div>}
      </div>
      {trendLabel && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, color: trendColor }}>
          {trend >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
          {trendLabel}
        </div>
      )}
    </div>
  );
};

const SectionTitle = ({ children }) => (
  <h3 style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', letterSpacing: '-0.2px', margin: '0 0 16px' }}>
    {children}
  </h3>
);

const Card = ({ children, style = {} }) => (
  <div style={{
    background: '#fff', border: '1px solid #f1f5f9', borderRadius: 16,
    padding: '22px 24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)', ...style
  }}>
    {children}
  </div>
);

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 14px', fontSize: 13, boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}>
      <p style={{ fontWeight: 600, color: '#0f172a', marginBottom: 6 }}>{label}</p>
      {payload.map((p, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#64748b' }}>
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: p.color }} />
          {p.name}: <strong style={{ color: '#0f172a' }}>R$ {fmt(p.value)}</strong>
        </div>
      ))}
    </div>
  );
};

const Dashboard = () => {
  const [data, setData] = useState(null);
  const [monthFilter, setMonthFilter] = useState(() => dayjs().format('YYYY-MM'));
  const [categoryFilter, setCategoryFilter] = useState('');
  const [categories, setCategories] = useState([]);
  const [bills, setBills] = useState({ total: 0, paid: 0, pending: 0, count: 0, paidCount: 0 });
  const [billsForecast, setBillsForecast] = useState([]);
  const [categoryTrend, setCategoryTrend] = useState(null);
  const [showAllCards, setShowAllCards] = useState(false);
  const [expandedCategory, setExpandedCategory] = useState(null);
  const navigate = useNavigate();

  const handleDownloadPdf = async () => {
    try {
      const params = new URLSearchParams();
      if (monthFilter) params.set('month', monthFilter);
      if (typeof categoryFilter === 'object' && categoryFilter?.id) params.set('categoryId', categoryFilter.id);
      const res = await api.get(`/pdf/monthly-report?${params.toString()}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const a = document.createElement('a');
      a.href = url; a.download = `relatorio-${monthFilter || 'atual'}.pdf`; a.click();
      window.URL.revokeObjectURL(url);
    } catch (e) { console.error('Erro ao baixar PDF', e); }
  };

  useEffect(() => {
    const saved = JSON.parse(localStorage.getItem('dashFilters') || '{}');
    if (saved.month) setMonthFilter(saved.month);
    if (saved.category) setCategoryFilter(saved.category);
  }, []);

  useEffect(() => {
    localStorage.setItem('dashFilters', JSON.stringify({ month: monthFilter, category: categoryFilter }));
  }, [monthFilter, categoryFilter]);

  const buildParams = () => {
    const p = {};
    if (monthFilter) p.month = monthFilter;
    if (categoryFilter) {
      if (typeof categoryFilter === 'object' && categoryFilter?.id) p.categoryId = categoryFilter.id;
      else if (typeof categoryFilter === 'string') p.category = categoryFilter;
    }
    return p;
  };

  const fetchDashboard = async () => {
    try {
      const res = await api.get('/dashboard', { params: buildParams() });
      setData(res.data);
    } catch (err) { console.error('Erro ao buscar dashboard:', err); }
  };

  const fetchBills = async (month) => {
    try {
      const res = await api.get('/bills', { params: { month } });
      const data = res.data || [];
      const total = data.reduce((s, b) => s + parseFloat(b.amount || 0), 0);
      const paid = data.filter(b => b.paid).reduce((s, b) => s + parseFloat(b.amount || 0), 0);
      setBills({ total, paid, pending: total - paid, count: data.length, paidCount: data.filter(b => b.paid).length });
    } catch { /* silently fail */ }
  };

  const fetchBillsForecast = async () => {
    try {
      const res = await api.get('/dashboard/commitment-forecast');
      const forecast = res.data.map(item => ({
        month: item.month,
        total: item.total,
        cardTotal: item.cardTotal,
        fixedTotal: item.fixedTotal,
        source: item.source,
      }));
      setBillsForecast(forecast);
    } catch { /* silently fail */ }
  };

  const fetchCategoryTrend = async () => {
    try {
      const res = await api.get('/dashboard/category-trend', { params: { months: 6 } });
      setCategoryTrend(res.data);
    } catch { /* silently fail */ }
  };

  useEffect(() => { fetchDashboard(); api.get('/categories').then(r => setCategories(r.data)).catch(() => {}); fetchBillsForecast(); fetchCategoryTrend(); }, []);
  useEffect(() => { fetchDashboard(); fetchBills(monthFilter); }, [monthFilter, categoryFilter]);

  if (!data) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 64, gap: 12, color: '#94a3b8' }}>
        <div style={{ width: 36, height: 36, border: '3px solid #e2e8f0', borderTopColor: '#3b82f6', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <p style={{ fontSize: 14 }}>Carregando dashboard...</p>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  const {
    summary = {}, chart = [], topCategories = [], goals = [],
    accounts = [], cards = [], monthlyGoals = [],
    cardSummaryChart = [], incomeExpenseTrend = [], monthlyBalanceTrend = [],
    alerts = [], topMerchants = [], dailySpending = [], deltas = {},
  } = data;

  const trendLabelFor = (key) => {
    const d = deltas[key];
    if (d === null || d === undefined) return null;
    const prevMonthShort = dayjs(monthFilter + '-01').subtract(1, 'month').format('MMM').replace('.', '');
    return `${d >= 0 ? '+' : ''}${d}% vs ${prevMonthShort}`;
  };

  const metaFromMonthlyGoals = monthlyGoals.reduce((acc, g) => acc + (g?.amount || 0), 0);
  const usedFromMonthlyGoals = monthlyGoals.reduce((acc, g) => acc + (g?.usedAmount || 0), 0);
  const meta = metaFromMonthlyGoals > 0 ? metaFromMonthlyGoals : (summary.totalGoals ?? 0);
  const usado = metaFromMonthlyGoals > 0 ? usedFromMonthlyGoals : (summary.totalExpenses ?? 0);
  const percentual = meta > 0 ? Math.round((usado / meta) * 100) : 0;

  const alertIcon = { warning: AlertTriangle, danger: AlertCircle, info: Info };
  const alertColor = { warning: { bg: '#fffbeb', color: '#d97706', border: '#fde68a' }, danger: { bg: '#fef2f2', color: '#dc2626', border: '#fecaca' }, info: { bg: '#eff6ff', color: '#3b82f6', border: '#bfdbfe' } };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600&display=swap');
        .dash { font-family: 'DM Sans', sans-serif; }
        .dash-btn {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 8px 14px; border-radius: 8px; border: 1.5px solid #e2e8f0;
          font-size: 13px; font-weight: 500; font-family: 'DM Sans', sans-serif;
          cursor: pointer; background: #fff; color: #374151;
          transition: all 0.15s; text-decoration: none;
        }
        .dash-btn:hover { background: #f8fafc; border-color: #cbd5e1; }
        .dash-btn-primary { background: #0f172a; color: #fff; border-color: #0f172a; }
        .dash-btn-primary:hover { background: #1e293b; }
        .dash-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-bottom: 20px; }
        .dash-grid-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 20px; }
        .dash-grid-2 { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; margin-bottom: 20px; }
        .dash-grid-2 > * { min-width: 0; }
        @media (max-width: 900px) {
          .dash-grid-3, .dash-grid-4 { grid-template-columns: 1fr 1fr; }
          .dash-grid-2 { grid-template-columns: 1fr; }
        }
        @media (max-width: 600px) {
          .dash-grid-3, .dash-grid-4, .dash-grid-2 { grid-template-columns: 1fr; }
        }
      `}</style>

      <div className="dash">

        {/* ── Header ── */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 24, flexWrap: 'wrap' }}>
          <div style={{ flex: 1 }}>
            <h2 style={{ fontSize: 22, fontWeight: 600, color: '#0f172a', letterSpacing: '-0.4px', margin: 0 }}>Dashboard</h2>
            <p style={{ fontSize: 13, color: '#94a3b8', margin: '2px 0 0' }}>
              {dayjs(monthFilter + '-01').format('MMMM [de] YYYY')}
            </p>
          </div>
          <MonthSelector value={monthFilter} onChange={setMonthFilter} hideLabel className="!h-9 min-w-[200px]" />
          <CategorySelectorCompact value={categoryFilter} onChange={setCategoryFilter} categories={categories} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="dash-btn" onClick={() => navigate('/registros', { state: { preset: 'expense' } })}>
              <Plus size={13} /> Despesa
            </button>
            <button className="dash-btn" onClick={() => navigate('/registros', { state: { preset: 'income' } })}>
              <Plus size={13} /> Ganho
            </button>
            <button className="dash-btn dash-btn-primary" onClick={handleDownloadPdf}>
              <Download size={13} /> PDF
            </button>
          </div>
        </div>

        {/* ── Alertas ── */}
        {alerts.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 20 }}>
            {alerts.map((alert, i) => {
              const cfg = alertColor[alert.type] || alertColor.info;
              const Icon = alertIcon[alert.type] || Info;
              return (
                <div key={i} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '12px 16px', borderRadius: 10,
                  background: cfg.bg, border: `1px solid ${cfg.border}`,
                }}>
                  <Icon size={15} color={cfg.color} style={{ flexShrink: 0 }} />
                  <span style={{ fontSize: 13, color: cfg.color, fontWeight: 500 }}>{alert.message}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Cards de resumo ── */}
        <div className="dash-grid-4">
          <StatCard label="Ganhos" value={summary.income} icon={TrendingUp} iconBg="#f0fdf4" iconColor="#16a34a" trend={deltas.income} trendLabel={trendLabelFor('income')} goodDirection="up" />
          <StatCard label="Despesas" value={summary.expense} icon={TrendingDown} iconBg="#fef2f2" iconColor="#dc2626" trend={deltas.expense} trendLabel={trendLabelFor('expense')} goodDirection="down" />
          <StatCard label="Cartão" value={summary.despesa_cartao} icon={CreditCard} iconBg="#f5f3ff" iconColor="#8b5cf6" trend={deltas.despesa_cartao} trendLabel={trendLabelFor('despesa_cartao')} goodDirection="down" />
          <StatCard label="Transferências" value={summary.transfer} icon={Repeat2} iconBg="#eff6ff" iconColor="#3b82f6" />
        </div>

        {/* ── Contas a Pagar — resumo do mês ── */}
        <div style={{ marginBottom: 20 }}>
          <div style={{
            background: '#fff', border: '1px solid #f1f5f9', borderRadius: 16,
            padding: '20px 24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CalendarCheck size={18} color="#d97706" />
                </div>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: '#0f172a' }}>Contas a Pagar</div>
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>{bills.paidCount} de {bills.count} pagas</div>
                </div>
              </div>
              <button className="dash-btn" onClick={() => navigate('/contas-a-pagar')} style={{ fontSize: 12, padding: '6px 12px' }}>
                Ver todas <ArrowRight size={12} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
              <div style={{ background: '#f8fafc', borderRadius: 10, padding: '12px 16px' }}>
                <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.3px' }}>Total</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#0f172a' }}>R$ {fmt(bills.total)}</div>
              </div>
              <div style={{ background: '#f0fdf4', borderRadius: 10, padding: '12px 16px' }}>
                <div style={{ fontSize: 11, color: '#16a34a', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.3px' }}>Pago</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: '#16a34a' }}>R$ {fmt(bills.paid)}</div>
              </div>
              <div style={{ background: bills.pending > 0 ? '#fef2f2' : '#f0fdf4', borderRadius: 10, padding: '12px 16px' }}>
                <div style={{ fontSize: 11, color: bills.pending > 0 ? '#dc2626' : '#16a34a', fontWeight: 600, marginBottom: 4, textTransform: 'uppercase', letterSpacing: '.3px' }}>Pendente</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: bills.pending > 0 ? '#dc2626' : '#16a34a' }}>R$ {fmt(bills.pending)}</div>
              </div>
            </div>
            {bills.total > 0 && (
              <div style={{ marginTop: 12 }}>
                <div style={{ height: 5, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 99, background: '#16a34a', width: `${Math.min((bills.paid / bills.total) * 100, 100)}%`, transition: 'width 0.4s' }} />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ── Previsão de compromissos futuros ── */}
        {billsForecast.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <div style={{
              background: '#fff', border: '1px solid #f1f5f9', borderRadius: 16,
              padding: '22px 24px', boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
                <h3 style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', margin: 0 }}>Previsão de compromissos</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16, fontSize: 12, color: '#94a3b8' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}><div style={{ width: 10, height: 10, borderRadius: 3, background: '#8b5cf6' }} /> Cartões</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}><div style={{ width: 10, height: 10, borderRadius: 3, background: '#f59e0b' }} /> Despesas fixas</div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10 }}>
                {billsForecast.map((item, i) => {
                  const [y, m] = item.month.split('-');
                  const monthName = new Date(parseInt(y), parseInt(m) - 1).toLocaleDateString('pt-BR', { month: 'short' });
                  const isCurrentMonth = item.month === new Date().toISOString().slice(0, 7);
                  const maxVal = Math.max(...billsForecast.map(b => b.total), 1);
                  const barH = item.total > 0 ? Math.max((item.total / maxVal) * 120, 8) : 0;
                  const cardH = item.total > 0 ? (item.cardTotal / item.total) * barH : 0;
                  const fixedH = barH - cardH;
                  return (
                    <div key={item.month} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <div
                        style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600, color: '#0f172a' }}
                        title={item.source === 'bills' ? 'Baseado em contas a pagar cadastradas manualmente' : 'Calculado a partir de faturas de cartão e despesas fixas'}
                      >
                        {item.total > 0 ? `R$ ${fmt(item.total)}` : '-'}
                        {item.total > 0 && (
                          <span style={{ width: 5, height: 5, borderRadius: '50%', background: item.source === 'bills' ? '#0f172a' : 'transparent', border: item.source === 'bills' ? 'none' : '1px solid #cbd5e1' }} />
                        )}
                      </div>
                      <div style={{ width: '100%', height: 130, display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', alignItems: 'center' }}>
                        {item.total > 0 ? (
                          <div style={{ width: '70%', display: 'flex', flexDirection: 'column-reverse', borderRadius: 6, overflow: 'hidden' }}>
                            {fixedH > 0 && <div style={{ height: fixedH, background: '#f59e0b', transition: 'height 0.4s' }} />}
                            {cardH > 0 && <div style={{ height: cardH, background: '#8b5cf6', transition: 'height 0.4s' }} />}
                          </div>
                        ) : (
                          <div style={{ width: '70%', height: 4, background: '#f1f5f9', borderRadius: 99 }} />
                        )}
                      </div>
                      <div style={{ fontSize: 11, color: isCurrentMonth ? '#0f172a' : '#94a3b8', fontWeight: isCurrentMonth ? 700 : 400, textTransform: 'capitalize' }}>
                        {monthName}
                      </div>
                      {isCurrentMonth && <div style={{ width: 4, height: 4, borderRadius: '50%', background: '#3b82f6' }} />}
                    </div>
                  );
                })}
              </div>
              <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 12, color: '#94a3b8' }}>
                <span>Calculado de faturas de cartões + despesas fixas</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#0f172a' }} />
                  contas a pagar cadastradas
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ── Saldo + Gastos + Cartões ── */}
        <div className="dash-grid-3">
          {/* Saldo */}
          <Card>
            <SectionTitle>Saldo em contas</SectionTitle>
            <div style={{ fontSize: 28, fontWeight: 600, color: '#0f172a', letterSpacing: '-0.5px', marginBottom: 16 }}>
              R$ {fmt(summary.balance)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {accounts.map(acc => (
                <div key={acc.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#3b82f6' }} />
                    <span style={{ fontSize: 13, color: '#64748b' }}>{acc.name}</span>
                  </div>
                  <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>R$ {fmt(acc.saldoAtual)}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Gastos vs Meta */}
          <Card>
            <SectionTitle>Gastos do mês</SectionTitle>
            <div style={{ fontSize: 28, fontWeight: 600, color: '#0f172a', letterSpacing: '-0.5px', marginBottom: 6 }}>
              R$ {fmt(usado)}
            </div>
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 14 }}>
              Meta: R$ {fmt(meta)} · {percentual}% utilizado
            </div>
            <div style={{ height: 6, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{
                height: '100%', borderRadius: 99,
                width: `${Math.min(percentual, 100)}%`,
                background: percentual > 100 ? '#ef4444' : percentual > 80 ? '#f59e0b' : '#22c55e',
                transition: 'width 0.4s',
              }} />
            </div>
            {monthlyGoals.length > 0 && (
              <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {monthlyGoals.slice(0, 3).map(g => {
                  const pct = Math.min(Math.round(g.percentageUsed || 0), 100);
                  return (
                    <div key={g.id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b', marginBottom: 3 }}>
                        <span>{g.Category?.name}</span>
                        <span>{pct}%</span>
                      </div>
                      <div style={{ height: 4, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', borderRadius: 99, width: `${pct}%`, background: pct > 80 ? '#ef4444' : '#3b82f6' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Cartões */}
          <Card>
            <SectionTitle>Cartões de crédito</SectionTitle>
            {(() => {
              const cardsWithSpend = cards.filter(c => (c.currentMonthSpent || 0) > 0);
              const zeroCount = cards.length - cardsWithSpend.length;
              const visibleCards = showAllCards ? cards : cardsWithSpend;
              return (
                <>
                  {cards.length === 0 && <p style={{ fontSize: 13, color: '#94a3b8' }}>Nenhum cartão cadastrado.</p>}
                  {cards.length > 0 && cardsWithSpend.length === 0 && !showAllCards && (
                    <p style={{ fontSize: 13, color: '#94a3b8' }}>Nenhum gasto neste mês nos cartões cadastrados.</p>
                  )}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: 380, overflowY: 'auto', paddingRight: 4 }}>
                    {visibleCards.map(card => {
                if (card.unassigned) {
                  return (
                    <div key={card.id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 }}>
                        <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>{card.name}</span>
                        <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>R$ {fmt(card.currentMonthSpent || 0)}</span>
                      </div>
                      <div style={{ fontSize: 11, color: '#94a3b8' }} title="Despesas do tipo cartão lançadas sem selecionar um cartão específico">
                        Despesas de cartão sem cartão vinculado
                      </div>
                    </div>
                  );
                }
                const limit = Number(card.limit || 0);
                const used = Number(card.used || 0);
                const available = typeof card.availableLimit === 'number' ? card.availableLimit : Math.max(limit - used, 0);
                const pct = limit > 0 ? Math.round((used / limit) * 100) : 0;
                return (
                  <div key={card.id}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 4 }}>
                      <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>{card.name}</span>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
                        <span
                          style={{ fontSize: 13, fontWeight: 700, color: card.currentMonthSpent > 0 ? '#0f172a' : '#94a3b8' }}
                          title="Valor da fatura no mês selecionado"
                        >
                          R$ {fmt(card.currentMonthSpent || 0)}
                        </span>
                        <span style={{ fontSize: 9, color: '#cbd5e1' }}>fatura do mês</span>
                      </div>
                    </div>
                    <div
                      style={{ height: 4, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden', marginBottom: 4 }}
                      title={`${pct}% do limite total comprometido (inclui parcelas futuras)`}
                    >
                      <div style={{ height: '100%', borderRadius: 99, width: `${Math.min(pct, 100)}%`, background: pct > 80 ? '#ef4444' : '#22c55e' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#94a3b8' }}>
                      <span>Disponível: R$ {fmt(available)} de R$ {fmt(card.limit)}</span>
                      <span
                        style={{
                          fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 999,
                          background: pct > 80 ? '#fef2f2' : '#f0fdf4',
                          color: pct > 80 ? '#dc2626' : '#16a34a',
                        }}
                        title="% do limite total já comprometido (inclui parcelas futuras), não é a fatura do mês acima"
                      >
                        {pct}% do limite
                      </span>
                    </div>
                  </div>
                      );
                    })}
                  </div>
                  {zeroCount > 0 && (
                    <button
                      onClick={() => setShowAllCards(v => !v)}
                      style={{
                        marginTop: 12, background: 'none', border: 'none', cursor: 'pointer',
                        fontSize: 12, color: '#3b82f6', fontFamily: "'DM Sans', sans-serif", padding: 0,
                      }}
                    >
                      {showAllCards ? 'Ocultar cartões sem gasto' : `Mostrar ${zeroCount} cartão${zeroCount > 1 ? 'ões' : ''} sem gasto neste mês`}
                    </button>
                  )}
                </>
              );
            })()}
          </Card>
        </div>

        {/* ── Gráficos ── */}
        <div className="dash-grid-2">
          {/* Receitas vs Despesas */}
          <Card>
            <SectionTitle>Receitas vs Despesas</SectionTitle>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={incomeExpenseTrend} margin={{ top: 10, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={v => { const [a, m] = v.split('-'); return new Date(a, m-1).toLocaleDateString('pt-BR', { month: 'short' }); }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={fmtShort} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="receitas" fill="#22c55e" name="Receitas" radius={[4,4,0,0]} />
                <Bar dataKey="despesas" fill="#ef4444" name="Despesas" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </Card>

          {/* Evolução do saldo */}
          <Card>
            <SectionTitle>Evolução do saldo</SectionTitle>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={monthlyBalanceTrend} margin={{ top: 10, right: 10, bottom: 0, left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={v => { const [a, m] = v.split('-'); return new Date(a, m-1).toLocaleDateString('pt-BR', { month: 'short' }); }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={fmtShort} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="saldo" stroke="#3b82f6" name="Saldo" strokeWidth={2.5} dot={{ r: 3, fill: '#3b82f6' }} activeDot={{ r: 5 }} />
              </LineChart>
            </ResponsiveContainer>
          </Card>
        </div>

        <div className="dash-grid-2" style={{ overflow: 'hidden' }}>
          {/* Categorias - Pizza */}
          <Card>
            <SectionTitle>Gastos por categoria</SectionTitle>
            {topCategories.length === 0
              ? <p style={{ fontSize: 13, color: '#94a3b8' }}>Nenhuma despesa no período.</p>
              : <>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={topCategories} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} innerRadius={48}>
                      {topCategories.map((cat, i) => <Cell key={i} fill={cat.color} />)}
                    </Pie>
                    <Tooltip formatter={v => `R$ ${fmt(v)}`} />
                  </PieChart>
                </ResponsiveContainer>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 8 }}>
                  {topCategories.map((cat, i) => {
                    const clickable = cat.name !== 'Outros';
                    const hasSubcats = (cat.subcategories || []).length > 1;
                    const isExpanded = expandedCategory === cat.name;
                    const maxSubValue = Math.max(...(cat.subcategories || []).map(s => s.value), 1);
                    return (
                      <div key={i}>
                        <div
                          onClick={clickable ? () => navigate('/registros', { state: { categoryNames: cat.categoryNames || [cat.name], categoryLabel: cat.name, month: monthFilter, type: 'all' } }) : undefined}
                          title={clickable ? `Ver transações de "${cat.name}" em ${dayjs(monthFilter + '-01').format('MMMM/YYYY')}` : undefined}
                          style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: clickable ? 'pointer' : 'default', padding: '2px 4px', borderRadius: 6 }}
                          onMouseEnter={e => { if (clickable) e.currentTarget.style.background = '#f8fafc'; }}
                          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                        >
                          <div style={{ width: 8, height: 8, borderRadius: '50%', background: cat.color, flexShrink: 0 }} />
                          <span style={{ fontSize: 14, flexShrink: 0 }}>{cat.icon}</span>
                          <span style={{ fontSize: 13, color: clickable ? '#3b82f6' : '#64748b', flex: 1, textDecoration: clickable ? 'underline' : 'none', textDecorationColor: '#dbeafe' }}>{cat.name}</span>
                          <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>R$ {fmt(cat.value)}</span>
                          <span style={{ fontSize: 11, color: '#94a3b8', minWidth: 32, textAlign: 'right' }}>{cat.percentage}%</span>
                          {hasSubcats && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setExpandedCategory(isExpanded ? null : cat.name); }}
                              title="Ver subcategorias"
                              style={{
                                background: 'none', border: 'none', cursor: 'pointer', padding: 2,
                                display: 'flex', color: '#94a3b8', flexShrink: 0,
                                transform: isExpanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s',
                              }}
                            >
                              <ChevronDown size={14} />
                            </button>
                          )}
                        </div>
                        {hasSubcats && isExpanded && (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: '6px 4px 8px 34px' }}>
                            {cat.subcategories.map((sub, si) => (
                              <div key={si} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <span style={{ fontSize: 11, color: '#64748b', width: 96, flexShrink: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub.name}</span>
                                <div style={{ flex: 1, height: 6, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                                  <div style={{ height: '100%', borderRadius: 99, width: `${(sub.value / maxSubValue) * 100}%`, background: cat.color, opacity: 0.55 }} />
                                </div>
                                <span style={{ fontSize: 11, color: '#0f172a', fontWeight: 500, width: 64, textAlign: 'right', flexShrink: 0 }}>R$ {fmt(sub.value)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p style={{ fontSize: 11, color: '#cbd5e1', marginTop: 10, marginBottom: 0 }}>
                  Clique numa categoria para ver as transações que a compõem, ou na seta pra ver as subcategorias
                </p>
              </>
            }
          </Card>

          {/* Gastos com cartões */}
          <Card style={{ overflow: 'hidden', minWidth: 0 }}>
            <SectionTitle>Gastos com cartões</SectionTitle>
            {cardSummaryChart.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8' }}>Nenhum dado disponível.</p>
            ) : (
              <div style={{ overflowX: 'auto', overflowY: 'hidden', width: '100%' }}>
                <BarChart
                  width={Math.max(cardSummaryChart.length * 72, 300)}
                  height={260}
                  data={cardSummaryChart}
                  margin={{ top: 28, right: 16, bottom: 8, left: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                  <XAxis
                    dataKey="mes"
                    tick={{ fontSize: 11, fill: '#94a3b8' }}
                    tickFormatter={v => { const [a, m] = v.split('-'); return new Date(a, m-1).toLocaleDateString('pt-BR', { month: 'short' }); }}
                  />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={fmtShort} width={45} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="total" fill="#8b5cf6" name="Total cartões" radius={[4,4,0,0]}>
                    <LabelList
                      dataKey="total"
                      position="top"
                      formatter={v => v > 0 ? fmtShort(v) : ''}
                      style={{ fontSize: 10, fill: '#8b5cf6', fontWeight: 600, fontFamily: "'DM Sans', sans-serif" }}
                    />
                  </Bar>
                </BarChart>
              </div>
            )}
          </Card>
        </div>

        {/* ── Tendência de gastos por categoria ── */}
        {categoryTrend && categoryTrend.series.length > 0 && (
          <Card style={{ marginBottom: 20 }}>
            <SectionTitle>Tendência de gastos por categoria</SectionTitle>
            <ResponsiveContainer width="100%" height={280}>
              <LineChart
                data={categoryTrend.months.map((m, i) => {
                  const row = { mes: m };
                  categoryTrend.series.forEach(s => { row[s.name] = s.data[i]; });
                  return row;
                })}
                margin={{ top: 10, right: 20, bottom: 0, left: -10 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={v => { const [a, m] = v.split('-'); return new Date(a, m-1).toLocaleDateString('pt-BR', { month: 'short' }); }} />
                <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} tickFormatter={fmtShort} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {categoryTrend.series.map(s => (
                  <Line key={s.name} type="monotone" dataKey={s.name} stroke={s.color} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </Card>
        )}

        {/* ── Top estabelecimentos + Calendário de gastos ── */}
        <div className="dash-grid-2">
          <Card>
            <SectionTitle>
              <Store size={14} style={{ display: 'inline', verticalAlign: -2, marginRight: 6, color: '#94a3b8' }} />
              Top estabelecimentos
            </SectionTitle>
            {topMerchants.length === 0 ? (
              <p style={{ fontSize: 13, color: '#94a3b8' }}>Nenhuma despesa no período.</p>
            ) : (() => {
              const maxMerchant = Math.max(...topMerchants.map(m => m.value), 1);
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {topMerchants.map((m, i) => (
                    <div key={i}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4, gap: 8 }}>
                        <span style={{ fontSize: 13, color: '#0f172a', fontWeight: 500, display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                          <span style={{ fontSize: 11, color: '#94a3b8', flexShrink: 0 }}>{i + 1}º</span>
                          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{m.name}</span>
                          {m.count > 1 && <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 400, flexShrink: 0 }}>({m.count}x)</span>}
                        </span>
                        <span style={{ fontSize: 13, fontWeight: 600, color: '#0f172a', flexShrink: 0 }}>R$ {fmt(m.value)}</span>
                      </div>
                      <div style={{ height: 6, background: '#f1f5f9', borderRadius: 99, overflow: 'hidden' }}>
                        <div style={{ height: '100%', borderRadius: 99, width: `${(m.value / maxMerchant) * 100}%`, background: MERCHANT_BAR_COLOR }} />
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </Card>

          <Card>
            <SectionTitle>Calendário de gastos</SectionTitle>
            {(() => {
              const monthStart = dayjs(monthFilter + '-01');
              const daysInMonth = monthStart.daysInMonth();
              const firstWeekday = monthStart.day();
              const dailyMap = {};
              dailySpending.forEach(d => { dailyMap[d.date] = d.value; });
              const maxDaily = Math.max(...dailySpending.map(d => d.value), 1);
              const todayStr = dayjs().format('YYYY-MM-DD');
              const weekDayLabels = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

              const stepIndex = (value) => {
                if (!value || value <= 0) return 0;
                const ratio = value / maxDaily;
                if (ratio > 0.75) return 4;
                if (ratio > 0.5) return 3;
                if (ratio > 0.25) return 2;
                return 1;
              };

              const cells = [];
              for (let i = 0; i < firstWeekday; i++) cells.push(null);
              for (let d = 1; d <= daysInMonth; d++) cells.push(d);

              if (dailySpending.length === 0) {
                return <p style={{ fontSize: 13, color: '#94a3b8' }}>Nenhuma despesa no período.</p>;
              }

              return (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4, marginBottom: 4 }}>
                    {weekDayLabels.map((w, i) => (
                      <div key={i} style={{ fontSize: 10, color: '#94a3b8', textAlign: 'center', fontWeight: 600 }}>{w}</div>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 4 }}>
                    {cells.map((day, i) => {
                      if (day === null) return <div key={i} />;
                      const dateStr = monthStart.date(day).format('YYYY-MM-DD');
                      const value = dailyMap[dateStr] || 0;
                      const idx = stepIndex(value);
                      return (
                        <div
                          key={i}
                          title={`${dayjs(dateStr).format('DD/MM')}: R$ ${fmt(value)}`}
                          style={{
                            aspectRatio: '1', borderRadius: 6, background: HEATMAP_STEPS[idx],
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 10, fontWeight: 600,
                            color: idx >= 3 ? '#fff' : '#64748b',
                            border: dateStr === todayStr ? '1.5px solid #0f172a' : 'none',
                            boxSizing: 'border-box',
                          }}
                        >
                          {day}
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 12 }}>
                    <span style={{ fontSize: 10, color: '#94a3b8' }}>menos</span>
                    {HEATMAP_STEPS.map((c, i) => (
                      <div key={i} style={{ width: 12, height: 12, borderRadius: 3, background: c }} />
                    ))}
                    <span style={{ fontSize: 10, color: '#94a3b8' }}>mais</span>
                  </div>
                </div>
              );
            })()}
          </Card>
        </div>

        {/* ── Metas mensais ── */}
        {monthlyGoals.length > 0 && (
          <Card style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', margin: 0 }}>Metas mensais</h3>
              <button className="dash-btn" onClick={() => navigate('/metas')} style={{ fontSize: 12, padding: '6px 12px' }}>
                Ver todas <ArrowRight size={12} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
              {monthlyGoals.map(goal => {
                const pct = Math.min(Math.round(goal.percentageUsed || 0), 100);
                const over = (goal.percentageUsed || 0) > 100;
                return (
                  <div key={goal.id} style={{ background: '#f8fafc', borderRadius: 10, padding: '14px 16px', border: '1px solid #f1f5f9' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>{goal.Category?.name}</span>
                      <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, background: over ? '#fef2f2' : '#f0fdf4', color: over ? '#dc2626' : '#16a34a' }}>
                        {Math.round(goal.percentageUsed || 0)}%
                      </span>
                    </div>
                    <div style={{ height: 4, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginBottom: 6 }}>
                      <div style={{ height: '100%', borderRadius: 99, width: `${pct}%`, background: over ? '#ef4444' : pct > 80 ? '#f59e0b' : '#22c55e' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
                      <span>R$ {fmt(goal.usedAmount)}</span>
                      <span>R$ {fmt(goal.amount)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* ── Objetivos ── */}
        {goals.length > 0 && (
          <Card>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ fontSize: 15, fontWeight: 600, color: '#0f172a', margin: 0 }}>Objetivos financeiros</h3>
              <button className="dash-btn" onClick={() => navigate('/goals')} style={{ fontSize: 12, padding: '6px 12px' }}>
                Ver todos <ArrowRight size={12} />
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
              {goals.map((goal, i) => {
                const pct = Math.min(Math.round((goal.currentAmount / (goal.targetAmount || 1)) * 100), 100);
                const done = goal.currentAmount >= goal.targetAmount;
                return (
                  <div key={i} style={{ background: '#f8fafc', borderRadius: 10, padding: '14px 16px', border: '1px solid #f1f5f9' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <span style={{ fontSize: 13, fontWeight: 500, color: '#0f172a' }}>{goal.name}</span>
                      <span style={{ fontSize: 11, fontWeight: 600, padding: '2px 7px', borderRadius: 999, background: done ? '#f0fdf4' : '#eff6ff', color: done ? '#16a34a' : '#2563eb' }}>
                        {done ? 'Concluído' : `${pct}%`}
                      </span>
                    </div>
                    <div style={{ height: 4, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginBottom: 6 }}>
                      <div style={{ height: '100%', borderRadius: 99, width: `${pct}%`, background: done ? '#22c55e' : '#3b82f6' }} />
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#94a3b8' }}>
                      <span>R$ {fmt(goal.currentAmount)}</span>
                      <span>R$ {fmt(goal.targetAmount)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}
      </div>
    </>
  );
};

export default Dashboard;

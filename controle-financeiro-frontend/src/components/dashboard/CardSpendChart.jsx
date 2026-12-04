import React, { useMemo, useState, useEffect } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceArea, Cell,
} from 'recharts';
import dayjs from 'dayjs';
import 'dayjs/locale/pt-br';

/*
 * Gastos com cartões por mês (mês da fatura), empilhado por cartão.
 * - janela de 12 meses ao redor do mês do Dashboard (6 antes, 5 depois), sem rolagem
 * - meses futuros = só parcelas já lançadas → mais claros e marcados como previsão
 * - o mês selecionado mostra o valor exato de cada cartão acima do gráfico
 *   (também é o "alívio" exigido pelo contraste < 3:1 de alguns tons no modo claro)
 * Paleta categórica validada (dataviz, validate_palette.js: CVD ΔE ≥ 11, normal ≥ 20).
 */
const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'];
const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'];
const OTHER = 'Outros cartões';
const OTHER_COLOR = { light: '#8796ab', dark: '#6f849c' };

const brl = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlAxis = (v) => (v >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : `R$ ${Math.round(v)}`);
const monthShort = (key) => dayjs(key + '-01').locale('pt-br').format('MMM').replace('.', '');
const monthLong = (key) => dayjs(key + '-01').locale('pt-br').format('MMMM [de] YYYY');

const useIsDark = () => {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains('dark')));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);
  return dark;
};

const CardSpendChart = ({ data = [], anchorMonth }) => {
  const dark = useIsDark();
  const todayKey = dayjs().format('YYYY-MM');
  const anchor = anchorMonth || todayKey;
  const [selected, setSelected] = useState(anchor);
  useEffect(() => { setSelected(anchor); }, [anchor]);

  const { rows, series } = useMemo(() => {
    // cartões em ordem fixa (maior gasto total primeiro) — a cor segue o cartão, não o mês
    const totals = {};
    data.forEach((m) => (m.cardDetails || []).forEach((c) => { totals[c.name] = (totals[c.name] || 0) + c.value; }));
    const ordered = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
    const named = ordered.slice(0, SERIES_LIGHT.length);
    const folded = ordered.length > named.length;
    const palette = dark ? SERIES_DARK : SERIES_LIGHT;
    const seriesList = named.map((name, i) => ({ name, color: palette[i] }));
    if (folded) seriesList.push({ name: OTHER, color: dark ? OTHER_COLOR.dark : OTHER_COLOR.light });

    const byMonth = new Map(data.map((m) => [m.mes, m]));
    const start = dayjs(anchor + '-01').subtract(6, 'month');
    const out = [];
    for (let i = 0; i < 12; i++) {
      const key = start.add(i, 'month').format('YYYY-MM');
      const src = byMonth.get(key);
      const row = { mes: key, total: 0, future: key > todayKey };
      seriesList.forEach((s) => { row[s.name] = 0; });
      (src?.cardDetails || []).forEach((c) => {
        const k = named.includes(c.name) ? c.name : OTHER;
        row[k] = Number(((row[k] || 0) + c.value).toFixed(2));
      });
      row.total = Number(seriesList.reduce((sum, s) => sum + (row[s.name] || 0), 0).toFixed(2));
      out.push(row);
    }
    return { rows: out, series: seriesList };
  }, [data, anchor, todayKey, dark]);

  const sel = rows.find((r) => r.mes === selected) || rows[6];
  const prev = rows[rows.indexOf(sel) - 1];
  const delta = prev && prev.total > 0 ? Math.round(((sel.total - prev.total) / prev.total) * 100) : null;
  const surface = dark ? '#0f2238' : '#ffffff';
  const ink2 = dark ? '#9fb2c8' : '#5a6b82';
  const grid = dark ? '#1f3a5a' : '#edf2f7';

  if (!series.length) {
    return <p style={{ fontSize: 14, color: 'var(--text-muted)', margin: 0 }}>Nenhuma compra no cartão nesse período.</p>;
  }

  const TooltipBox = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const row = payload[0].payload;
    return (
      <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 10, padding: '10px 12px', fontSize: 13, boxShadow: '0 8px 24px rgba(12,45,82,.12)', minWidth: 200 }}>
        <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 6 }}>
          Fatura de {monthLong(label)}{row.future ? ' (previsão)' : ''}
        </div>
        {series.filter((s) => row[s.name] > 0).map((s) => (
          <div key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: s.color, flexShrink: 0 }} />
            <span style={{ flex: 1 }}>{s.name}</span>
            <span className="money" style={{ color: 'var(--text-primary)' }}>{brl(row[s.name])}</span>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--border-soft)', marginTop: 6, paddingTop: 6, fontWeight: 600, color: 'var(--text-primary)' }}>
          <span>Total</span><span className="money">{brl(row.total)}</span>
        </div>
      </div>
    );
  };

  return (
    <div>
      {/* Leitura do mês selecionado: valores exatos */}
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            Fatura de {monthLong(sel.mes)}{sel.future ? ', previsão com as parcelas já lançadas' : ''}
          </div>
          <div className="money-hero" style={{ fontSize: 30, color: 'var(--text-primary)' }}>{brl(sel.total)}</div>
        </div>
        {delta !== null && (
          <div className="money" style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {delta > 0 ? '+' : ''}{delta}% vs {monthShort(prev.mes)}
          </div>
        )}
      </div>

      <ul style={{ listStyle: 'none', margin: '0 0 14px', padding: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '6px 16px' }}>
        {series.map((s) => (
          <li key={s.name} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--text-secondary)', opacity: sel[s.name] > 0 ? 1 : 0.5 }}>
            <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 3, background: s.color, flexShrink: 0 }} />
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span className="money" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{brl(sel[s.name])}</span>
          </li>
        ))}
      </ul>

      <ResponsiveContainer width="100%" height={220}>
        <BarChart
          data={rows}
          margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
          barCategoryGap="22%"
          onClick={(e) => e?.activeLabel && setSelected(e.activeLabel)}
          style={{ cursor: 'pointer' }}
          accessibilityLayer
        >
          <CartesianGrid vertical={false} stroke={grid} />
          {sel && <ReferenceArea x1={sel.mes} x2={sel.mes} fill={dark ? '#17375c' : '#dceefb'} fillOpacity={0.6} ifOverflow="extendDomain" />}
          <XAxis
            dataKey="mes"
            tickLine={false}
            axisLine={{ stroke: grid }}
            interval={0}
            tick={({ x, y, payload }) => {
              const isSel = payload.value === sel.mes;
              const showYear = payload.value.endsWith('-01') || payload.index === 0;
              return (
                <g transform={`translate(${x},${y + 12})`}>
                  <text textAnchor="middle" fontSize={12} fill={isSel ? (dark ? '#e8f1fb' : '#0c2d52') : ink2} fontWeight={isSel ? 650 : 400}>
                    {monthShort(payload.value)}
                  </text>
                  {showYear && (
                    <text textAnchor="middle" y={14} fontSize={11} fill={ink2}>{payload.value.slice(0, 4)}</text>
                  )}
                </g>
              );
            }}
            height={40}
          />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: ink2 }} tickFormatter={brlAxis} width={64} />
          <Tooltip content={<TooltipBox />} cursor={{ fill: dark ? 'rgba(220,238,251,.06)' : 'rgba(12,45,82,.04)' }} />
          {series.map((s, i) => (
            <Bar
              key={s.name}
              dataKey={s.name}
              stackId="cards"
              fill={s.color}
              stroke={surface}
              strokeWidth={2}
              radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
              isAnimationActive={false}
            >
              {rows.map((r) => <Cell key={r.mes} fillOpacity={r.future ? 0.4 : 1} />)}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>

      <p style={{ margin: '8px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
        Por mês de vencimento da fatura. Barras claras são meses futuros, com as parcelas já lançadas. Clique num mês para ver o detalhe.
      </p>
    </div>
  );
};

export default CardSpendChart;

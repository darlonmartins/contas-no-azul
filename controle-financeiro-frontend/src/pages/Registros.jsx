import React, { useEffect, useState, useMemo } from "react";
import { useLocation } from "react-router-dom";
import { PlusCircle, Search, SlidersHorizontal, X } from "lucide-react";
import api from "../services/api";
import TransactionList from "../components/records/TransactionList";
import TransactionModal from "../components/records/TransactionModal";
import ResumoFinanceiro from "../components/records/ResumoFinanceiro";

const TABS = [
  { key: "ganho",         label: "Ganho",         action: "Registrar ganho",          color: "#12805a", bg: "#eaf7f1" },
  { key: "despesa",       label: "Despesa",       action: "Registrar despesa",         color: "#c43434", bg: "#fcefef" },
  { key: "despesa_cartao",label: "Cartão",        action: "Registrar compra no cartão",          color: "#7c3aed", bg: "#f5f3ff" },
  { key: "transferencia", label: "Transferência", action: "Registrar transferência",   color: "#1a5fb8", bg: "#e8f3fd" },
];

// Mapeia o "preset" (usado pelos botões +Despesa/+Ganho do Dashboard) para a tab de cadastro
const PRESET_TO_TAB = {
  income: "ganho",
  expense: "despesa",
  despesa_cartao: "despesa_cartao",
  transfer: "transferencia",
};

const Registros = () => {
  const location = useLocation();
  // Filtros vindos do Dashboard já no primeiro render: evita uma busca sem filtro
  // que, chegando depois da filtrada, sobrescrevia a lista e o resumo
  const initial = location.state || {};
  const [activeTab, setActiveTab]       = useState("ganho");
  const [isModalOpen, setIsModalOpen]   = useState(false);
  const [filterMode, setFilterMode]     = useState("month");
  const [monthFilter, setMonthFilter]   = useState(() => initial.month || new Date().toISOString().slice(0, 7));
  const [dayFilter, setDayFilter]       = useState(new Date().toISOString().slice(0, 10));
  const [filterType, setFilterType]     = useState(initial.type && initial.type !== "all" ? initial.type : "all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  // Quando chega via drill-down (clique numa categoria do Dashboard), o filtro cobre a
  // categoria pai + subcategorias — algo que o <select> de categoria (só 1 nome) não expressa
  const [categoryNamesFilter, setCategoryNamesFilter] = useState(initial.categoryIds || null); // ids vindos do clique no Dashboard
  const [categoryLabel, setCategoryLabel] = useState(initial.categoryIds ? (initial.categoryLabel || "") : "");
  const [categories, setCategories]     = useState([]);
  const [searchTerm, setSearchTerm]     = useState("");
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [showFilters, setShowFilters]   = useState(!!(initial.categoryIds || initial.month || initial.type));

  useEffect(() => {
    api.get("/categories").then(r => setCategories(r.data)).catch(() => {});
  }, []);

  // Chega aqui vindo do Dashboard: clique numa categoria (filtra a lista) ou nos
  // botões +Despesa/+Ganho (abre o modal de cadastro já na tab certa)
  useEffect(() => {
    const state = location.state;
    if (!state) return;

    if (state.categoryIds || state.month || state.type) {
      if (state.categoryIds) {
        setCategoryNamesFilter(state.categoryIds);
        setCategoryLabel(state.categoryLabel || "");
      }
      if (state.month) { setFilterMode("month"); setMonthFilter(state.month); }
      if (state.type && state.type !== "all") setFilterType(state.type);
      setShowFilters(true);
    }

    if (state.preset && PRESET_TO_TAB[state.preset]) {
      setActiveTab(PRESET_TO_TAB[state.preset]);
      setIsModalOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state]);

  // Filtro sempre por ids: nomes como "Outros" se repetem entre categorias-pai.
  // Escolher uma categoria-pai inclui as subcategorias dela.
  const selectedCategoryIds = useMemo(() => {
    if (categoryFilter === "all") return "all";
    const cat = categories.find(c => String(c.id) === String(categoryFilter));
    if (!cat) return "all";
    return [cat.id, ...(cat.children || []).map(ch => ch.id)];
  }, [categoryFilter, categories]);
  const activeCategoryFilter = categoryNamesFilter || selectedCategoryIds;
  const clearCategoryDrilldown = () => { setCategoryNamesFilter(null); setCategoryLabel(""); };

  const getTransactionType = () => {
    if (activeTab === "ganho") return "income";
    if (activeTab === "despesa") return "expense";
    if (activeTab === "transferencia") return "transfer";
    if (activeTab === "despesa_cartao") return "despesa_cartao";
    return "expense";
  };

  const activeTabConfig = TABS.find(t => t.key === activeTab);

  return (
    <>
      <style>{`
        .reg-page { font-family: inherit; }
        .reg-tabs { display: flex; gap: 6px; margin-bottom: 20px; flex-wrap: wrap; }
        .reg-tab {
          padding: 8px 16px; border-radius: 8px; border: 1.5px solid var(--border);
          font-size: 13px; font-weight: 500; font-family: inherit;
          cursor: pointer; background: var(--bg-card); color: var(--text-secondary); transition: all 0.15s;
        }
        .reg-tab:hover { border-color: #c6d2e0; background: var(--bg-hover); }
        .reg-tab.active { border-color: currentColor; }
        .reg-actions { display: flex; align-items: center; gap: 10px; margin-bottom: 20px; flex-wrap: wrap; }
        .reg-btn-add {
          display: inline-flex; align-items: center; gap: 7px;
          padding: 10px 18px; border-radius: 10px; border: none;
          font-size: 14px; font-weight: 500; font-family: inherit;
          cursor: pointer; transition: all 0.15s; color: #fff;
        }
        .reg-btn {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 9px 14px; border-radius: 8px; border: 1.5px solid var(--border);
          font-size: 13px; font-weight: 500; font-family: inherit;
          cursor: pointer; background: var(--bg-card); color: var(--text-primary); transition: all 0.15s;
        }
        .reg-btn:hover { background: var(--bg-hover); border-color: #c6d2e0; }
        .reg-btn.active { background: var(--tinta); color: #fff; border-color: #0c2d52; }
        .reg-search-wrap {
          flex: 1; position: relative; min-width: 200px;
        }
        .reg-search-icon { position: absolute; left: 12px; top: 50%; transform: translateY(-50%); color: var(--text-muted); }
        .reg-search {
          width: 100%; padding: 9px 12px 9px 36px;
          border: 1.5px solid var(--border); border-radius: 10px;
          font-size: 14px; font-family: inherit; color: var(--text-primary);
          background: var(--bg-card); outline: none; transition: border-color 0.15s, box-shadow 0.15s;
          box-sizing: border-box;
        }
        .reg-search:focus { border-color: #1f6fd1; box-shadow: 0 0 0 3px rgba(31,111,209,0.12); }
        .reg-search::placeholder { color: var(--text-muted); }
        .reg-filters {
          background: var(--bg-card); border: 1.5px solid var(--border-soft); border-radius: 14px;
          padding: 18px 20px; margin-bottom: 20px;
          display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 14px;
        }
        .reg-field label { font-size: 12px; font-weight: 500; color: var(--text-secondary); display: block; margin-bottom: 5px; }
        .reg-field select, .reg-field input {
          width: 100%; padding: 8px 12px; border: 1.5px solid var(--border); border-radius: 8px;
          font-size: 13px; font-family: inherit; color: var(--text-primary);
          background: var(--bg-card); outline: none; transition: border-color 0.15s; box-sizing: border-box;
        }
        .reg-field select:focus, .reg-field input:focus { border-color: #1f6fd1; }
        .reg-page-title { font-size: 22px; font-weight: 600; color: var(--text-primary); letter-spacing: -0.4px; margin: 0 0 6px; }
        .reg-page-sub { font-size: 13px; color: var(--text-muted); margin: 0 0 20px; }
      `}</style>

      <div className="reg-page">
        <h1 className="page-title">Registros</h1>
        <p className="page-sub" style={{ marginBottom: 20 }}>Gerencie suas transações financeiras</p>

        {/* Tabs */}
        <div className="reg-tabs">
          {TABS.map(tab => (
            <button
              key={tab.key}
              className={`reg-tab${activeTab === tab.key ? ' active' : ''}`}
              style={activeTab === tab.key ? { color: tab.color, background: tab.bg, borderColor: tab.color } : {}}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Ações */}
        <div className="reg-actions">
          <button
            className="reg-btn-add"
            style={{ background: activeTabConfig?.color }}
            onClick={() => setIsModalOpen(true)}
          >
            <PlusCircle size={16} />
            {activeTabConfig?.action}
          </button>

          <div className="reg-search-wrap">
            <Search size={15} className="reg-search-icon" />
            <input
              className="reg-search"
              type="text"
              placeholder="Buscar por título..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: '#8796ab', display: 'flex' }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <button
            className={`reg-btn${showFilters ? ' active' : ''}`}
            onClick={() => setShowFilters(f => !f)}
          >
            <SlidersHorizontal size={14} />
            Filtros
          </button>
        </div>

        {/* Filtros expandíveis */}
        {showFilters && (
          <div className="reg-filters">
            <div className="reg-field">
              <label>Período</label>
              <select value={filterMode} onChange={e => setFilterMode(e.target.value)}>
                <option value="month">Por mês</option>
                <option value="day">Por dia</option>
              </select>
            </div>
            <div className="reg-field">
              <label>{filterMode === 'month' ? 'Mês' : 'Dia'}</label>
              {filterMode === 'month'
                ? <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} />
                : <input type="date" value={dayFilter} onChange={e => setDayFilter(e.target.value)} />
              }
            </div>
            <div className="reg-field">
              <label>Tipo</label>
              <select value={filterType} onChange={e => setFilterType(e.target.value)}>
                <option value="all">Todos</option>
                <option value="income">Ganho</option>
                <option value="expense">Despesa</option>
                <option value="despesa_cartao">Cartão</option>
                <option value="transfer">Transferência</option>
              </select>
            </div>
            <div className="reg-field">
              <label>Categoria</label>
              {categoryNamesFilter ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, height: 38 }}>
                  <span style={{
                    display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 10px',
                    borderRadius: 8, background: '#e8f3fd', color: '#1a5fb8', fontSize: 13, fontWeight: 500,
                  }}>
                    {categoryLabel}
                    <X size={13} style={{ cursor: 'pointer' }} onClick={clearCategoryDrilldown} />
                  </span>
                </div>
              ) : (
                <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
                  <option value="all">Todas</option>
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>{cat.name}</option>
                  ))}
                </select>
              )}
            </div>
          </div>
        )}

        {/* Resumo */}
        <ResumoFinanceiro month={monthFilter} category={activeCategoryFilter} />

        {/* Lista */}
        <TransactionList
          mode={filterMode}
          month={monthFilter}
          day={dayFilter}
          type={filterType}
          category={activeCategoryFilter}
          search={searchTerm}
          refresh={refreshTrigger}
        />

        {/* Modal */}
        {isModalOpen && (
          <TransactionModal
            onClose={() => setIsModalOpen(false)}
            onSave={() => { setRefreshTrigger(p => p + 1); setIsModalOpen(false); }}
            transaction={null}
            initialType={getTransactionType()}
          />
        )}
      </div>
    </>
  );
};

export default Registros;

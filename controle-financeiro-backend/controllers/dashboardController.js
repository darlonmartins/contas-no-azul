const { Transaction, Objective, Category, Account, Card, MonthlyGoal } = require('../models');
const { Op } = require('sequelize');
const { format, parseISO } = require('date-fns');
const dayjs = require('dayjs');

const dashboardController = {
  async getDashboardData(req, res) {
    try {
      const userId = req.user.id;
      const { month, category, categoryId } = req.query;

      // -----------------------------
      // 🗓️ Intervalo do mês (YYYY-MM)
      // -----------------------------
      const monthKey = month || dayjs().format('YYYY-MM');
      const startOfMonth = dayjs(`${monthKey}-01`).startOf('month').format('YYYY-MM-DD');
      const endOfMonth = dayjs(`${monthKey}-01`).endOf('month').format('YYYY-MM-DD');

      // ------------------------------------------------
      // 🎯 Filtro de categoria (inclui subcategorias)
      // - Aceita categoryId direto OU category (nome)
      // ------------------------------------------------
      let categoryIdsFilter = null;

      if (categoryId || category) {
        let targetCategory = null;

        if (categoryId) {
          targetCategory = await Category.findOne({
            where: { id: categoryId, userId },
            attributes: ['id', 'name'],
          });
        } else if (category) {
          targetCategory = await Category.findOne({
            where: { name: category, userId },
            attributes: ['id', 'name'],
          });
        }

        if (targetCategory) {
          const subcats = await Category.findAll({
            where: {
              [Op.or]: [{ id: targetCategory.id }, { parentId: targetCategory.id }],
              userId,
            },
            attributes: ['id'],
          });
          categoryIdsFilter = subcats.map((c) => c.id);
        } else {
          // se não encontrou, usa um array vazio para não retornar nada
          categoryIdsFilter = [];
        }
      }

      // ----------------------------------------------------------------
      // 💸 WHERE base para despesas (expense + despesa_cartao) por mês
      // ----------------------------------------------------------------
      const whereExpense = {
        userId,
        type: { [Op.in]: ['expense', 'despesa_cartao'] },
        date: { [Op.between]: [startOfMonth, endOfMonth] },
        ...(categoryIdsFilter ? { categoryId: { [Op.in]: categoryIdsFilter } } : {}),
      };

      // ---------------------------
      // 📥 Despesas do mês filtrado
      // ---------------------------
      const expenses = await Transaction.findAll({
        where: whereExpense,
        include: [
          {
            model: Category,
            attributes: ['id', 'name', 'parentId', 'icon'],
            include: [{ model: Category, as: 'parent', attributes: ['id', 'name', 'icon'] }],
          },
        ],
      });

      const totalExpenses = expenses.reduce((sum, e) => sum + parseFloat(e.amount || 0), 0);

      // --------------------------------------------------------
      // 🎯 Metas Mensais do mês (com cálculo de uso real no mês)
      // --------------------------------------------------------
      const metasMensais = await MonthlyGoal.findAll({
        where: { userId, month: monthKey },
        include: {
          model: Category,
          attributes: ['id', 'name', 'icon', 'parentId'],
          include: [{ model: Category, as: 'parent', attributes: ['id', 'name'] }],
        },
      });

      // Batch: busca todas as categorias do usuário uma vez (para achar subcategorias
      // de cada meta) e todas as transações de despesa do mês uma vez (para somar por
      // categoria), evitando 2 queries por meta (N+1)
      const allUserCategories = await Category.findAll({
        where: { userId },
        attributes: ['id', 'parentId'],
      });
      const childrenByParent = {};
      allUserCategories.forEach((c) => {
        if (c.parentId) {
          childrenByParent[c.parentId] = childrenByParent[c.parentId] || [];
          childrenByParent[c.parentId].push(c.id);
        }
      });

      const monthExpenseTxsForGoals = await Transaction.findAll({
        where: {
          userId,
          type: { [Op.in]: ['expense', 'despesa_cartao'] },
          date: { [Op.between]: [startOfMonth, endOfMonth] },
        },
        attributes: ['categoryId', 'amount'],
      });
      const amountByCategoryId = {};
      monthExpenseTxsForGoals.forEach((tx) => {
        amountByCategoryId[tx.categoryId] =
          (amountByCategoryId[tx.categoryId] || 0) + parseFloat(tx.amount || 0);
      });

      const metasMensaisComProgresso = metasMensais.map((meta) => {
        const metaCategoryIds = [meta.categoryId, ...(childrenByParent[meta.categoryId] || [])];
        const usedAmount = metaCategoryIds.reduce(
          (sum, id) => sum + (amountByCategoryId[id] || 0),
          0,
        );

        return {
          id: meta.id,
          month: meta.month,
          amount: parseFloat(meta.amount),
          usedAmount: Number(usedAmount.toFixed(2)),
          percentageUsed:
            parseFloat(meta.amount) > 0 ? (usedAmount / parseFloat(meta.amount)) * 100 : 0,
          Category: meta.Category,
        };
      });

      // --------------------------------------------------------------------------------
      // 🧾 Metas "globais" (Objective) continuam disponíveis (para cards / vitrine geral)
      // --------------------------------------------------------------------------------
      const objectives = await Objective.findAll({
        where: { userId },
        include: [{ model: Category, attributes: ['id', 'name'] }],
      });

      const totalGoals = objectives.reduce(
        (sum, g) => sum + parseFloat(g.targetAmount || 0),
        0,
      );

      // --------------------------------
      // 🏦 Contas e saldo consolidado
      // --------------------------------
      const accounts = await Account.findAll({ where: { userId } });
      const accountBalance = accounts.reduce(
        (sum, acc) => sum + parseFloat(acc.saldoAtual || 0),
        0,
      );

      // ----------------------------------------
      // 💳 Cartões: uso com base no availableLimit
      // - usado = limit - availableLimit (mais fiel)
      // ----------------------------------------
      const cards = await Card.findAll({ where: { userId } });

      // Mapa cardId -> fechamento, com fallback (mesmo default do model) para
      // cartões legados sem o campo preenchido — evita excluir transações do total
      const cardFechaMap = {};
      cards.forEach((c) => { cardFechaMap[c.id] = c.fechamento || 10; });

      // Calcula fatura atual de cada cartão usando getInvoiceMonth
      // Busca única, reaproveitada por todos os blocos de cartão abaixo
      const getInvoiceMonth = require('../utils/getInvoiceMonth');
      const allCardTxs = await Transaction.findAll({
        where: {
          userId,
          type: 'despesa_cartao',
          ...(categoryIdsFilter ? { categoryId: { [Op.in]: categoryIdsFilter } } : {}),
        },
        attributes: ['cardId', 'categoryId', 'amount', 'date'],
      });

      const cardsWithUsage = cards.map((card) => {
        const limit = parseFloat(card.limit || 0);
        const availableLimit = parseFloat(card.availableLimit ?? limit);
        let used = limit - availableLimit;
        if (used < 0) used = 0;

        // Soma da fatura atual pelo mês da fatura
        const currentMonthSpent = allCardTxs
          .filter(tx => tx.cardId === card.id && getInvoiceMonth(tx.date, cardFechaMap[card.id]) === monthKey)
          .reduce((s, tx) => s + parseFloat(tx.amount || 0), 0);

        return {
          id: card.id,
          name: card.name,
          limit,
          used: Number(used.toFixed(2)),
          dueDate: card.dueDate,
          fechamento: card.fechamento,
          availableLimit: Number(availableLimit.toFixed(2)),
          currentMonthSpent: Number(currentMonthSpent.toFixed(2)),
        };
      });

      // Despesas do tipo despesa_cartao lançadas sem cartão vinculado (cardId nulo) —
      // ainda contam no total de "Cartão", mas ficam "invisíveis" na lista por cartão.
      // Expostas aqui como uma linha própria para o total sempre bater com a soma da lista.
      const unassignedCardSpent = allCardTxs
        .filter(tx => !tx.cardId && getInvoiceMonth(tx.date, cardFechaMap[tx.cardId]) === monthKey)
        .reduce((s, tx) => s + parseFloat(tx.amount || 0), 0);

      if (unassignedCardSpent > 0) {
        cardsWithUsage.push({
          id: 'unassigned',
          name: 'Sem cartão associado',
          limit: 0,
          used: 0,
          dueDate: null,
          fechamento: null,
          availableLimit: 0,
          currentMonthSpent: Number(unassignedCardSpent.toFixed(2)),
          unassigned: true,
        });
      }

      // ---------------------------------------------------
      // 📊 Despesas por categoria (pai > filha agregadas)
      // ---------------------------------------------------
      const expenseByCategoryMap = {};
      // Nomes de categoria (a própria + subcategorias) que compõem cada bucket "pai" acima —
      // usado para permitir filtrar/consultar as transações reais por trás de um total agregado
      const categoryNamesByBucket = {};
      const categoryIconByBucket = {};
      // Ids de categoria por bucket — usados no clique do dashboard para abrir as transações
      // certas (por nome não dá: "Outros" existe dentro de várias categorias-pai)
      const categoryIdsByBucket = {};
      // Quanto veio de cada subcategoria dentro do bucket "pai" (pra breakdown visual)
      const subcategoryAmounts = {};
      expenses.forEach((tx) => {
        const catName =
          tx.Category?.parent?.name || tx.Category?.name || 'Sem categoria';
        const ownName = tx.Category?.name || 'Sem categoria';
        const valor = parseFloat(tx.amount || 0);

        expenseByCategoryMap[catName] = (expenseByCategoryMap[catName] || 0) + valor;

        if (!categoryNamesByBucket[catName]) categoryNamesByBucket[catName] = new Set();
        categoryNamesByBucket[catName].add(ownName);

        if (!categoryIdsByBucket[catName]) categoryIdsByBucket[catName] = new Set();
        categoryIdsByBucket[catName].add(tx.categoryId ?? null);

        if (!categoryIconByBucket[catName]) {
          categoryIconByBucket[catName] = tx.Category?.parent?.icon || tx.Category?.icon || '🏷️';
        }

        if (!subcategoryAmounts[catName]) subcategoryAmounts[catName] = {};
        subcategoryAmounts[catName][ownName] = (subcategoryAmounts[catName][ownName] || 0) + valor;
      });

      // ------------------------------------------------
      // 🎯 Metas mensais agregadas por categoria (pai)
      // ------------------------------------------------
      const goalByCategoryMap = {};
      metasMensais.forEach((meta) => {
        const catName =
          meta.Category?.parent?.name || meta.Category?.name || 'Sem categoria';
        goalByCategoryMap[catName] =
          (goalByCategoryMap[catName] || 0) + parseFloat(meta.amount || 0);
      });

      // Gráfico comparando metas vs despesas por categoria
      const comparisonChart = Object.keys({
        ...expenseByCategoryMap,
        ...goalByCategoryMap,
      }).map((cat) => ({
        categoria: cat,
        despesas: expenseByCategoryMap[cat] || 0,
        metas: goalByCategoryMap[cat] || 0,
      }));

      // ---------------------------------------------
      // 📈 Tendência mensal de despesas (últimos N)
      // ---------------------------------------------
      const monthlyMap = {};
      expenses.forEach((exp) => {
        const date = parseISO(exp.date);
        const monthKey = format(date, 'yyyy-MM');
        monthlyMap[monthKey] = (monthlyMap[monthKey] || 0) + parseFloat(exp.amount || 0);
      });

      const monthlyTrend = Object.entries(monthlyMap)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([mes, despesas]) => ({ mes, despesas }));

      // ----------------------------------------------------
      // 💰 Saldo mensal (income - expense - despesa_cartao)
      // ----------------------------------------------------
      const allTransactions = await Transaction.findAll({ where: { userId } });

      const saldoMensalMap = {};
      allTransactions.forEach((tx) => {
        const key = format(parseISO(tx.date), 'yyyy-MM');
        const valor = parseFloat(tx.amount || 0);
        if (!saldoMensalMap[key]) saldoMensalMap[key] = 0;
        if (tx.type === 'income') saldoMensalMap[key] += valor;
        if (tx.type === 'expense' || tx.type === 'despesa_cartao') saldoMensalMap[key] -= valor;
      });

      const monthlyBalanceTrend = Object.entries(saldoMensalMap)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([mes, saldo]) => ({ mes, saldo: Number(saldo.toFixed(2)) }));

      // --------------------------------------------------
      // 🔔 Alertas: metas mensais ultrapassadas no mês
      // --------------------------------------------------
      const metasUltrapassadas = comparisonChart
        .filter((item) => item.metas > 0 && item.despesas > item.metas)
        .map((item) => ({
          type: 'danger',
          message: `Meta ultrapassada na categoria "${item.categoria}"`,
        }));

      // ------------------------------------------------------
      // 🏆 Top categorias (com % e cor para os gráficos)
      // Top 5 + "Outros" (soma do restante), percentual sobre o TOTAL de despesas
      // (antes era só sobre a soma do top 5, o que inflava os % quando havia mais categorias)
      // ------------------------------------------------------
      const allCategoriesSorted = Object.entries(expenseByCategoryMap)
        .map(([name, value]) => ({ name, value }))
        .sort((a, b) => b.value - a.value);

      const totalAllCategories = allCategoriesSorted.reduce((sum, cat) => sum + cat.value, 0) || 1;
      // Paleta categórica validada (CVD-safe, ΔE ≥ 8 em pares adjacentes) — ver dataviz skill
      const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4'];
      const OUTROS_COLOR = '#94a3b8'; // agregado, não é uma identidade própria

      const topCategories = allCategoriesSorted.slice(0, 5).map((cat, index) => ({
        ...cat,
        percentage: ((cat.value / totalAllCategories) * 100).toFixed(0),
        color: COLORS[index % COLORS.length],
        icon: categoryIconByBucket[cat.name] || '🏷️',
        // categoria + subcategorias que compõem esse total (para permitir consultar as transações)
        categoryNames: Array.from(categoryNamesByBucket[cat.name] || [cat.name]),
        categoryIds: Array.from(categoryIdsByBucket[cat.name] || []),
        // breakdown por subcategoria (magnitude, não identidade — sem cor própria)
        subcategories: Object.entries(subcategoryAmounts[cat.name] || {})
          .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
          .sort((a, b) => b.value - a.value),
      }));

      const outrosValue = allCategoriesSorted.slice(5).reduce((sum, cat) => sum + cat.value, 0);
      if (outrosValue > 0) {
        topCategories.push({
          name: 'Outros',
          value: Number(outrosValue.toFixed(2)),
          percentage: ((outrosValue / totalAllCategories) * 100).toFixed(0),
          color: OUTROS_COLOR,
          icon: '📦',
          categoryNames: allCategoriesSorted.slice(5).flatMap((c) => Array.from(categoryNamesByBucket[c.name] || [c.name])),
          categoryIds: allCategoriesSorted.slice(5).flatMap((c) => Array.from(categoryIdsByBucket[c.name] || [])),
          subcategories: allCategoriesSorted.slice(5)
            .map((c) => ({ name: c.name, value: Number(c.value.toFixed(2)) }))
            .sort((a, b) => b.value - a.value),
        });
      }

      // ------------------------------------------------------
      // 🏪 Top estabelecimentos (por título da transação) no mês filtrado
      // ------------------------------------------------------
      const merchantMap = {};
      expenses.forEach((tx) => {
        const key = (tx.title || 'Sem descrição').trim();
        if (!merchantMap[key]) merchantMap[key] = { value: 0, count: 0 };
        merchantMap[key].value += parseFloat(tx.amount || 0);
        merchantMap[key].count += 1;
      });
      const topMerchants = Object.entries(merchantMap)
        .map(([name, d]) => ({ name, value: Number(d.value.toFixed(2)), count: d.count }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 8);

      // ------------------------------------------------------
      // 📅 Gastos por dia no mês filtrado (para o calendário de intensidade)
      // ------------------------------------------------------
      const dailySpendingMap = {};
      expenses.forEach((tx) => {
        dailySpendingMap[tx.date] = (dailySpendingMap[tx.date] || 0) + parseFloat(tx.amount || 0);
      });
      const dailySpending = Object.entries(dailySpendingMap)
        .map(([date, value]) => ({ date, value: Number(value.toFixed(2)) }));

      // ------------------------------------------------------
      // 📊 CardSummary: gastos com cartões por mês da fatura
      // (mesmo critério de getInvoiceMonth usado nos demais totais de cartão)
      // ------------------------------------------------------
      const cardInvoiceMonthMap = new Map(
        allCardTxs.map((tx) => [tx, getInvoiceMonth(tx.date, cardFechaMap[tx.cardId])]),
      );

      const cardMonthlyMap = {};
      allCardTxs.forEach((tx) => {
        const m = cardInvoiceMonthMap.get(tx);
        cardMonthlyMap[m] = (cardMonthlyMap[m] || 0) + parseFloat(tx.amount || 0);
      });

      const allMonthsSorted = Object.keys(cardMonthlyMap).sort((a, b) =>
        a < b ? -1 : 1,
      );

      const cardSummaryChart = allMonthsSorted.map((m) => ({
        mes: m,
        total: Number((cardMonthlyMap[m] || 0).toFixed(2)),
        cardDetails: allCardTxs
          .filter((tx) => cardInvoiceMonthMap.get(tx) === m)
          .reduce((acc, tx) => {
            const name = cards.find((c) => c.id === tx.cardId)?.name || 'Cartão';
            const found = acc.find((a) => a.name === name);
            if (found) found.value += parseFloat(tx.amount || 0);
            else acc.push({ name, value: parseFloat(tx.amount || 0) });
            return acc;
          }, []),
      }));

      // ---------------------------------------------------------
      // 📈 Receita vs Despesa por mês (sem “preencher” meses)
      // ---------------------------------------------------------
      const incomeExpenseMonthlyMap = {};
      // despesas (já temos em 'expenses' do mês filtrado, mas aqui vamos geral)
      const expenseAll = await Transaction.findAll({
        where: { userId, type: { [Op.in]: ['expense', 'despesa_cartao'] } },
      });
      expenseAll.forEach((tx) => {
        const m = format(parseISO(tx.date), 'yyyy-MM');
        if (!incomeExpenseMonthlyMap[m]) incomeExpenseMonthlyMap[m] = { receitas: 0, despesas: 0 };
        incomeExpenseMonthlyMap[m].despesas += parseFloat(tx.amount || 0);
      });

      const incomeAll = await Transaction.findAll({
        where: { userId, type: 'income' },
      });
      incomeAll.forEach((tx) => {
        const m = format(parseISO(tx.date), 'yyyy-MM');
        if (!incomeExpenseMonthlyMap[m]) incomeExpenseMonthlyMap[m] = { receitas: 0, despesas: 0 };
        incomeExpenseMonthlyMap[m].receitas += parseFloat(tx.amount || 0);
      });

      const incomeExpenseTrend = Object.keys(incomeExpenseMonthlyMap)
        .sort((a, b) => (a < b ? -1 : 1))
        .slice(-12) // limita aos últimos 12
        .map((m) => ({
          mes: m,
          receitas: Number((incomeExpenseMonthlyMap[m]?.receitas || 0).toFixed(2)),
          despesas: Number((incomeExpenseMonthlyMap[m]?.despesas || 0).toFixed(2)),
        }));

      // ---------------------------------------------------------
      // 🔎 Resumo por tipo no mês selecionado (para cards rápidos)
      // ---------------------------------------------------------
      const monthTransactions = await Transaction.findAll({
        where: {
          userId,
          date: { [Op.between]: [startOfMonth, endOfMonth] },
          ...(categoryIdsFilter ? { categoryId: { [Op.in]: categoryIdsFilter } } : {}),
        },
      });

      // Para despesa_cartao: calcula pelo mês da fatura (getInvoiceMonth), reaproveitando
      // allCardTxs/cardFechaMap já carregados acima (todo cartão tem fechamento, com fallback)
      const cardTotalByInvoice = allCardTxs
        .filter(tx => getInvoiceMonth(tx.date, cardFechaMap[tx.cardId]) === monthKey)
        .reduce((s, tx) => s + parseFloat(tx.amount || 0), 0);

      const summaryByType = { income: 0, expense: 0, transfer: 0, despesa_cartao: 0 };
      monthTransactions.forEach((tx) => {
        if (tx.type === 'despesa_cartao') return; // calculado separadamente acima
        if (summaryByType[tx.type] !== undefined) {
          summaryByType[tx.type] += parseFloat(tx.amount || 0);
        }
      });
      summaryByType.despesa_cartao = Number(cardTotalByInvoice.toFixed(2));

      // ---------------------------------------------------------
      // 📊 Comparação com o mês anterior (deltas % dos StatCards)
      // Mesmo critério do mês atual: income/expense/transfer por data de
      // lançamento, despesa_cartao pelo mês da fatura (getInvoiceMonth)
      // ---------------------------------------------------------
      const prevMonthKey = dayjs(`${monthKey}-01`).subtract(1, 'month').format('YYYY-MM');
      const prevStartOfMonth = dayjs(`${prevMonthKey}-01`).startOf('month').format('YYYY-MM-DD');
      const prevEndOfMonth = dayjs(`${prevMonthKey}-01`).endOf('month').format('YYYY-MM-DD');

      const prevMonthTransactions = await Transaction.findAll({
        where: {
          userId,
          date: { [Op.between]: [prevStartOfMonth, prevEndOfMonth] },
          ...(categoryIdsFilter ? { categoryId: { [Op.in]: categoryIdsFilter } } : {}),
        },
      });

      const prevSummaryByType = { income: 0, expense: 0, transfer: 0, despesa_cartao: 0 };
      prevMonthTransactions.forEach((tx) => {
        if (tx.type === 'despesa_cartao') return;
        if (prevSummaryByType[tx.type] !== undefined) {
          prevSummaryByType[tx.type] += parseFloat(tx.amount || 0);
        }
      });
      prevSummaryByType.despesa_cartao = allCardTxs
        .filter(tx => getInvoiceMonth(tx.date, cardFechaMap[tx.cardId]) === prevMonthKey)
        .reduce((s, tx) => s + parseFloat(tx.amount || 0), 0);

      const computeDelta = (curr, prev) => {
        if (!prev) return null; // sem base de comparação (mês anterior zerado) — não mostra %
        return Number((((curr - prev) / Math.abs(prev)) * 100).toFixed(1));
      };

      const deltas = {
        income: computeDelta(summaryByType.income, prevSummaryByType.income),
        expense: computeDelta(summaryByType.expense, prevSummaryByType.expense),
        despesa_cartao: computeDelta(summaryByType.despesa_cartao, prevSummaryByType.despesa_cartao),
        transfer: computeDelta(summaryByType.transfer, prevSummaryByType.transfer),
      };

      // Objetivos “clássicos” expostos como goals de vitrine
      const goalsVitrine = objectives.map((g) => ({
        id: g.id,
        name: g.name,
        targetAmount: parseFloat(g.targetAmount || 0),
        currentAmount: parseFloat(g.currentAmount || 0),
      }));

      // -----------------
      // 📤 Resposta final
      // -----------------
      return res.json({
        summary: {
          totalExpenses,
          totalGoals,          // objetivos "clássicos" (vitrine)
          balance: accountBalance,
          ...summaryByType,    // income, expense, despesa_cartao, transfer (mês atual)
        },
        chart: comparisonChart,        // metas vs despesas por categoria
        trend: monthlyTrend,           // tendência de despesas
        monthlyBalanceTrend,           // evolução do saldo consolidado
        alerts: metasUltrapassadas,    // alertas de metas estouradas no mês
        accounts,                      // contas com saldo
        cards: cardsWithUsage,         // cartões com used/dueDate/availableLimit reais
        topCategories,                 // top 5 categorias com % e cor, ícone e subcategorias
        goals: goalsVitrine,           // objetivos (clássicos)
        cardSummaryChart,              // gastos com cartões por mês (detalhe por cartão no tooltip)
        incomeExpenseTrend,            // receitas vs despesas (últimos 12)
        monthlyGoals: metasMensaisComProgresso, // metas mensais do mês com progresso
        topMerchants,                  // top estabelecimentos do mês filtrado
        dailySpending,                 // gastos por dia do mês filtrado (calendário de intensidade)
        deltas,                        // % de variação vs mês anterior (income/expense/despesa_cartao/transfer)
        prevMonthKey,                  // mês usado como base de comparação
      });
    } catch (err) {
      console.error('Erro ao gerar dashboard:', err);
      res.status(500).json({ error: 'Erro ao gerar dados da dashboard' });
    }
  },
};

const dashboardController_extra = {

  async getCommitmentForecast(req, res) {
    try {
      const userId = req.user.id;
      const getInvoiceMonth = require('../utils/getInvoiceMonth');
      const { Bill } = require('../models');

      // Monta os próximos 6 meses
      const months = [];
      for (let i = 0; i < 6; i++) {
        const d = new Date();
        d.setDate(1);
        d.setMonth(d.getMonth() + i);
        months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }

      // 1) Busca Bills de todos os meses relevantes
      const bills = await Bill.findAll({
        where: { userId, month: { [Op.in]: months } },
        attributes: ['month', 'amount', 'category'],
      });

      // Agrupa Bills por mês
      const billsByMonth = {};
      bills.forEach(b => {
        if (!billsByMonth[b.month]) billsByMonth[b.month] = [];
        billsByMonth[b.month].push(b);
      });

      // 2) Busca cartões + transações para meses sem Bills
      const cards = await Card.findAll({ where: { userId } });
      const cardTxs = await Transaction.findAll({
        where: { userId, type: 'despesa_cartao' },
        attributes: ['cardId', 'amount', 'date'],
      });

      // 3) Despesas fixas tipo expense para meses sem Bills
      // Intervalo cobre do início do mês atual até o fim do último mês do forecast,
      // para não perder despesas fixas já lançadas no mês corrente (dia < hoje)
      const forecastRangeStart = `${months[0]}-01`;
      const forecastRangeEnd = dayjs(`${months[months.length - 1]}-01`).endOf('month').format('YYYY-MM-DD');
      const fixedTxs = await Transaction.findAll({
        where: {
          userId,
          type: 'expense',
          fixedGroupId: { [Op.ne]: null },
          date: { [Op.between]: [forecastRangeStart, forecastRangeEnd] },
        },
        attributes: ['amount', 'date'],
      });

      // Monta o forecast por mês
      const forecast = months.map(month => {
        const monthBills = billsByMonth[month] || [];

        if (monthBills.length > 0) {
          // Mês com Bills cadastradas — usa Bills como fonte de verdade
          const cardTotal = monthBills
            .filter(b => b.category === 'cartao')
            .reduce((s, b) => s + parseFloat(b.amount), 0);
          const fixedTotal = monthBills
            .filter(b => b.category !== 'cartao')
            .reduce((s, b) => s + parseFloat(b.amount), 0);
          return {
            month,
            cardTotal: Number(cardTotal.toFixed(2)),
            fixedTotal: Number(fixedTotal.toFixed(2)),
            total: Number((cardTotal + fixedTotal).toFixed(2)),
            source: 'bills',
          };
        }

        // Mês sem Bills — calcula de cartões + despesas fixas
        let cardTotal = 0;
        cardTxs.forEach(tx => {
          const card = cards.find(c => c.id === tx.cardId);
          if (!card) return;
          const invoiceMonth = getInvoiceMonth(tx.date, card.fechamento || 10);
          if (invoiceMonth === month) cardTotal += parseFloat(tx.amount);
        });

        let fixedTotal = 0;
        fixedTxs.forEach(tx => {
          if (tx.date.slice(0, 7) === month) fixedTotal += parseFloat(tx.amount);
        });

        return {
          month,
          cardTotal: Number(cardTotal.toFixed(2)),
          fixedTotal: Number(fixedTotal.toFixed(2)),
          total: Number((cardTotal + fixedTotal).toFixed(2)),
          source: 'calculated',
        };
      });

      res.json(forecast);
    } catch (err) {
      console.error('Erro ao gerar previsão de compromissos:', err);
      res.status(500).json({ error: 'Erro ao gerar previsão' });
    }
  },

  // ------------------------------------------------------
  // 📈 Tendência de gastos por categoria (mês a mês)
  // Top 5 categorias (pelo total no período) + "Outros", cada uma com sua
  // série de valores por mês — mesmo critério de agregação pai>filha do Dashboard.
  // ------------------------------------------------------
  async getCategoryTrend(req, res) {
    try {
      const userId = req.user.id;
      const monthsCount = Math.min(Math.max(parseInt(req.query.months) || 6, 2), 12);

      const monthKeys = [];
      for (let i = monthsCount - 1; i >= 0; i--) {
        monthKeys.push(dayjs().subtract(i, 'month').format('YYYY-MM'));
      }

      const startDate = dayjs(`${monthKeys[0]}-01`).startOf('month').format('YYYY-MM-DD');
      const endDate = dayjs(`${monthKeys[monthKeys.length - 1]}-01`).endOf('month').format('YYYY-MM-DD');

      const txs = await Transaction.findAll({
        where: {
          userId,
          type: { [Op.in]: ['expense', 'despesa_cartao'] },
          date: { [Op.between]: [startDate, endDate] },
        },
        include: [{
          model: Category,
          attributes: ['id', 'name', 'parentId'],
          include: [{ model: Category, as: 'parent', attributes: ['id', 'name'] }],
        }],
      });

      const totalsByCategoryMonth = {}; // catName -> { 'YYYY-MM': valor }
      const totalByCategory = {};       // catName -> total no período (pra ranquear)

      txs.forEach((tx) => {
        const catName = tx.Category?.parent?.name || tx.Category?.name || 'Sem categoria';
        const m = format(parseISO(tx.date), 'yyyy-MM');
        const valor = parseFloat(tx.amount || 0);

        if (!totalsByCategoryMonth[catName]) totalsByCategoryMonth[catName] = {};
        totalsByCategoryMonth[catName][m] = (totalsByCategoryMonth[catName][m] || 0) + valor;
        totalByCategory[catName] = (totalByCategory[catName] || 0) + valor;
      });

      const sortedCats = Object.entries(totalByCategory)
        .sort((a, b) => b[1] - a[1])
        .map(([name]) => name);

      const TOP_N = 5;
      const topCats = sortedCats.slice(0, TOP_N);
      const restCats = sortedCats.slice(TOP_N);
      // Mesma paleta categórica validada usada em topCategories, para as duas visões baterem
      const COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#94a3b8'];

      const series = topCats.map((name, i) => ({
        name,
        color: COLORS[i % COLORS.length],
        data: monthKeys.map((m) => Number((totalsByCategoryMonth[name]?.[m] || 0).toFixed(2))),
      }));

      if (restCats.length > 0) {
        const data = monthKeys.map((m) => Number(
          restCats.reduce((sum, name) => sum + (totalsByCategoryMonth[name]?.[m] || 0), 0).toFixed(2),
        ));
        if (data.some((v) => v > 0)) {
          series.push({ name: 'Outros', color: COLORS[5], data });
        }
      }

      res.json({ months: monthKeys, series });
    } catch (err) {
      console.error('Erro ao gerar tendência por categoria:', err);
      res.status(500).json({ error: 'Erro ao gerar tendência por categoria' });
    }
  },

};

Object.assign(dashboardController, dashboardController_extra);

module.exports = dashboardController;

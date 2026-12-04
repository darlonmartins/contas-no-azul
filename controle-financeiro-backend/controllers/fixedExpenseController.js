const { Transaction, Category, Account, Card, Bill, Invoice } = require('../models');
const { Op } = require('sequelize');
const dayjs = require('dayjs');
const getInvoiceMonth = require('../utils/getInvoiceMonth');
const invoiceController = require('./invoiceController');
const billController = require('./billController');

/**
 * Quais ocorrências de despesa fixa já foram pagas de fato:
 *  - despesa/ganho → existe conta paga em Contas a Pagar para ela (pelo vínculo da
 *    transação, ou pelo grupo + mês quando foi só "marcada como paga")
 *  - cartão        → a fatura do mês dela está paga
 * Retorna um Set com os ids das transações pagas.
 */
async function findPaidOccurrenceIds(userId, transactions) {
  const paid = new Set();
  if (!transactions.length) return paid;

  const bills = await Bill.findAll({
    where: {
      userId,
      paid: true,
      [Op.or]: [
        { transactionId: { [Op.in]: transactions.map((t) => t.id) } },
        { fixedGroupId: { [Op.in]: [...new Set(transactions.map((t) => t.fixedGroupId))] } },
      ],
    },
    attributes: ['transactionId', 'fixedGroupId', 'month'],
  });
  const byTx = new Set(bills.filter((b) => b.transactionId).map((b) => b.transactionId));
  const byGroupMonth = new Set(bills.filter((b) => b.fixedGroupId).map((b) => `${b.fixedGroupId}|${b.month}`));

  const cardIds = [...new Set(transactions.filter((t) => t.type === 'despesa_cartao' && t.cardId).map((t) => t.cardId))];
  const cards = cardIds.length ? await Card.findAll({ where: { id: cardIds, userId } }) : [];
  const fechamento = Object.fromEntries(cards.map((c) => [c.id, c.fechamento]));
  const paidInvoices = cardIds.length
    ? await Invoice.findAll({ where: { userId, cardId: cardIds, paid: true }, attributes: ['cardId', 'month'] })
    : [];
  const paidInvoiceKeys = new Set(paidInvoices.map((i) => `${i.cardId}|${i.month}`));

  for (const tx of transactions) {
    if (tx.type === 'despesa_cartao') {
      if (tx.cardId && fechamento[tx.cardId] != null) {
        const m = getInvoiceMonth(tx.date, fechamento[tx.cardId]);
        if (paidInvoiceKeys.has(`${tx.cardId}|${m}`)) paid.add(tx.id);
      }
    } else if (byTx.has(tx.id) || byGroupMonth.has(`${tx.fixedGroupId}|${String(tx.date).slice(0, 7)}`)) {
      paid.add(tx.id);
    }
  }
  return paid;
}

/**
 * Lista todas as despesas fixas agrupadas por fixedGroupId.
 * Retorna uma entrada por grupo com: título, valor, categoria, conta/cartão,
 * total de ocorrências, quantas já foram pagas, quantas já venceram sem pagamento,
 * próxima data e dia de vencimento.
 */
const listFixedExpenses = async (req, res) => {
  try {
    const userId = req.user.id;
    const today = dayjs().format('YYYY-MM-DD');

    const transactions = await Transaction.findAll({
      where: { userId, fixedGroupId: { [Op.ne]: null } },
      include: [
        { model: Category, attributes: ['id', 'name', 'icon', 'parentId'] },
        { model: Account, as: 'fromAccount', attributes: ['id', 'name'] },
      ],
      order: [['date', 'ASC']],
    });
    const paidIds = await findPaidOccurrenceIds(userId, transactions);
    const cards = await Card.findAll({ where: { userId }, attributes: ['id', 'name'] });
    const cardName = Object.fromEntries(cards.map((c) => [c.id, c.name]));

    const groups = {};
    for (const tx of transactions) {
      const gid = tx.fixedGroupId;
      if (!groups[gid]) groups[gid] = { all: [], future: [] };
      groups[gid].all.push(tx);
      if (tx.date >= today) groups[gid].future.push(tx);
    }

    const result = Object.entries(groups).map(([gid, g]) => {
      // dados atuais = próxima ocorrência (reflete a última edição); se acabou, a última
      const ref = g.future[0] || g.all[g.all.length - 1];
      const paidCount = g.all.filter((t) => paidIds.has(t.id)).length;
      const overdue = g.all.filter((t) => t.date < today && !paidIds.has(t.id)).length;
      return {
        fixedGroupId: gid,
        title: ref.title,
        amount: parseFloat(ref.amount),
        type: ref.type,
        category: ref.Category ? { id: ref.Category.id, name: ref.Category.name, icon: ref.Category.icon, parentId: ref.Category.parentId } : null,
        account: ref.fromAccount ? { id: ref.fromAccount.id, name: ref.fromAccount.name } : null,
        card: ref.cardId ? { id: ref.cardId, name: cardName[ref.cardId] || 'Cartão' } : null,
        dueDay: Number(String(ref.date).slice(8, 10)),
        totalInstallments: g.all.length,
        remainingInstallments: g.future.length,
        paidInstallments: paidCount,
        overdueInstallments: overdue,
        nextDate: g.future.length > 0 ? g.future[0].date : null,
        lastDate: g.all[g.all.length - 1]?.date || null,
        firstDate: g.all[0]?.date || null,
      };
    }).sort((a, b) => {
      if (a.remainingInstallments > 0 && b.remainingInstallments === 0) return -1;
      if (a.remainingInstallments === 0 && b.remainingInstallments > 0) return 1;
      return (a.nextDate || '').localeCompare(b.nextDate || '');
    });

    res.status(200).json(result);
  } catch (err) {
    console.error('Erro ao listar despesas fixas:', err);
    res.status(500).json({ message: err.message });
  }
};

/**
 * Edita uma despesa fixa: aplica nome, valor, categoria, conta e dia de vencimento
 * às ocorrências a partir do mês atual que ainda não foram pagas. As pagas e as de
 * meses anteriores ficam como estão. Ocorrências não pagas nunca mexeram no saldo,
 * então mudar o valor delas não mexe no saldo (no cartão, ajusta o limite reservado).
 */
const updateFixed = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fixedGroupId } = req.params;
    const { title, amount, categoryId, fromAccountId, dueDay } = req.body;

    const valor = amount !== undefined && amount !== '' ? Number(parseFloat(amount).toFixed(2)) : null;
    if (valor !== null && !(valor > 0)) return res.status(400).json({ message: 'Informe um valor maior que zero.' });
    const dia = dueDay !== undefined && dueDay !== '' ? parseInt(dueDay, 10) : null;
    if (dia !== null && !(dia >= 1 && dia <= 31)) return res.status(400).json({ message: 'O dia de vencimento deve ser de 1 a 31.' });
    if (title !== undefined && !String(title).trim()) return res.status(400).json({ message: 'Informe o nome.' });

    if (fromAccountId) {
      const acc = await Account.findOne({ where: { id: fromAccountId, userId } });
      if (!acc) return res.status(400).json({ message: 'Conta não encontrada.' });
    }

    if (categoryId) {
      const cat = await Category.findOne({ where: { id: categoryId, userId } });
      if (!cat) return res.status(400).json({ message: 'Categoria não encontrada.' });
    }

    const monthStart = dayjs().startOf('month').format('YYYY-MM-DD');
    const occurrences = await Transaction.findAll({
      where: { userId, fixedGroupId, date: { [Op.gte]: monthStart } },
      order: [['date', 'ASC']],
    });
    const all = await Transaction.count({ where: { userId, fixedGroupId } });
    if (!all) return res.status(404).json({ message: 'Despesa fixa não encontrada.' });

    const paidIds = await findPaidOccurrenceIds(userId, occurrences);
    const editable = occurrences.filter((t) => !paidIds.has(t.id));

    const touchedInvoices = new Set(); // `${cardId}|${month}` de faturas a recalcular
    const cardCache = {};
    const getCard = async (id) => (cardCache[id] ??= await Card.findOne({ where: { id, userId } }));

    for (const tx of editable) {
      const patch = {};
      if (title !== undefined) patch.title = String(title).trim();
      if (categoryId !== undefined) patch.categoryId = tx.type === 'transfer' ? null : (categoryId || null);
      if (fromAccountId !== undefined && ['income', 'expense'].includes(tx.type)) patch.fromAccountId = fromAccountId || null;
      if (dia !== null) {
        const d = dayjs(String(tx.date).slice(0, 10));
        patch.date = d.date(Math.min(dia, d.daysInMonth())).format('YYYY-MM-DD');
      }
      if (valor !== null) patch.amount = valor;

      if (tx.type === 'despesa_cartao' && tx.cardId) {
        const card = await getCard(tx.cardId);
        if (card) {
          touchedInvoices.add(`${card.id}|${getInvoiceMonth(tx.date, card.fechamento)}`);
          if (patch.date) touchedInvoices.add(`${card.id}|${getInvoiceMonth(patch.date, card.fechamento)}`);
          if (tx.limitReserved && valor !== null) {
            const diff = valor - parseFloat(tx.amount);
            if (diff) {
              card.availableLimit = Math.max(0, parseFloat(card.availableLimit) - diff);
              await card.save();
            }
          }
        }
      }
      await tx.update(patch);
    }

    // Recalcula só faturas que já existem e estão em aberto (não "ativa" meses futuros)
    for (const key of touchedInvoices) {
      const [cardId, month] = key.split('|');
      const inv = await Invoice.findOne({ where: { userId, cardId, month } });
      if (inv && !inv.paid) await invoiceController.createInvoiceIfNeeded(Number(cardId), month, userId);
    }

    // Contas a Pagar: contas em aberto desta despesa fixa, do mês atual em diante
    const billPatch = {};
    if (title !== undefined) billPatch.name = String(title).trim();
    if (valor !== null) billPatch.amount = valor;
    if (dia !== null) billPatch.dueDay = dia;
    if (categoryId !== undefined) billPatch.categoryId = categoryId || null;
    let billsUpdated = 0;
    if (Object.keys(billPatch).length) {
      [billsUpdated] = await Bill.update(billPatch, {
        where: { userId, fixedGroupId, paid: false, month: { [Op.gte]: dayjs().format('YYYY-MM') } },
      });
    }

    res.status(200).json({
      updated: editable.length,
      keptPaid: occurrences.length - editable.length,
      billsUpdated,
    });
  } catch (err) {
    console.error('Erro ao editar despesa fixa:', err);
    res.status(500).json({ message: err.message });
  }
};

/**
 * Cancela as ocorrências FUTURAS de um grupo fixo que ainda não foram pagas.
 * Mantém as passadas e as já pagas intactas.
 */
const cancelFutureFixed = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fixedGroupId } = req.params;
    const today = dayjs().format('YYYY-MM-DD');

    const future = await Transaction.findAll({ where: { userId, fixedGroupId, date: { [Op.gte]: today } } });
    const paidIds = await findPaidOccurrenceIds(userId, future);
    const ids = future.filter((t) => !paidIds.has(t.id)).map((t) => t.id);
    const deleted = ids.length ? await Transaction.destroy({ where: { userId, id: ids } }) : 0;

    res.status(200).json({ message: `${deleted} parcela(s) futura(s) cancelada(s).`, deleted });
  } catch (err) {
    console.error('Erro ao cancelar despesas fixas:', err);
    res.status(500).json({ message: err.message });
  }
};

/**
 * Remove TODAS as ocorrências de um grupo (passadas e futuras).
 * As que foram pagas com saída de carteira têm o pagamento desfeito antes
 * (o valor volta para a conta e a conta em Contas a Pagar é reaberta).
 */
const deleteAllFixed = async (req, res) => {
  try {
    const userId = req.user.id;
    const { fixedGroupId } = req.params;

    const txs = await Transaction.findAll({ where: { userId, fixedGroupId } });
    let refunded = 0;
    for (const tx of txs) {
      const bill = await billController.findPaidBillForTx(tx);
      if (bill) {
        await billController.unpayBillCore(bill, userId);
        refunded += 1;
      }
    }

    const deleted = await Transaction.destroy({ where: { userId, fixedGroupId } });
    res.status(200).json({ message: `${deleted} transação(ões) removida(s).`, deleted, refunded });
  } catch (err) {
    console.error('Erro ao excluir grupo fixo:', err);
    res.status(500).json({ message: err.message });
  }
};

module.exports = { listFixedExpenses, updateFixed, cancelFutureFixed, deleteAllFixed };

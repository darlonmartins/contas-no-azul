const { Op } = require('sequelize');
const dayjs = require('dayjs');
const { Bill, Card, Account, Invoice, Transaction, Category } = require('../models');
const invoiceController = require('./invoiceController');

/* ─── helpers de pagamento ─────────────────────────────────────────── */

const norm = (v) => String(v || '').trim().toLowerCase();

// Cartão cuja fatura a conta representa: pelo vínculo (cardId) ou, em contas antigas, pelo nome
async function findCardForBill(bill, userId) {
  if (bill.cardId) {
    const card = await Card.findOne({ where: { id: bill.cardId, userId } });
    if (card) return card;
  }
  const cards = await Card.findAll({ where: { userId } });
  return cards.find((c) => norm(c.name) === norm(bill.name)) || null;
}

// Ocorrência da despesa fixa no mês da conta — evita criar um segundo registro em Registros
async function findFixedOccurrence(bill, userId) {
  const start = `${bill.month}-01`;
  const end = dayjs(start).endOf('month').format('YYYY-MM-DD');
  const where = {
    userId,
    type: 'expense',
    date: { [Op.between]: [start, end] },
  };
  if (bill.fixedGroupId) {
    where.fixedGroupId = bill.fixedGroupId;
  } else {
    where.fixedGroupId = { [Op.ne]: null };
    where.title = { [Op.iLike]: bill.name.trim() };
  }
  const tx = await Transaction.findOne({ where, order: [['date', 'ASC']] });
  if (!tx) return null;
  // Já usada por outra conta paga?
  const other = await Bill.findOne({ where: { userId, transactionId: tx.id, id: { [Op.ne]: bill.id } } });
  return other ? null : tx;
}

async function changeBalance(accountId, userId, delta) {
  const account = await Account.findOne({ where: { id: accountId, userId } });
  if (!account) return;
  account.saldoAtual = parseFloat(account.saldoAtual || 0) + delta;
  await account.save();
}

/**
 * Paga (ou só marca como paga) uma conta.
 *  - accountId informado → registra a saída na carteira
 *  - conta de cartão     → paga também a fatura em Cartões (se já estiver paga, não cobra de novo)
 *  - demais contas       → cria a despesa em Registros (ou usa a ocorrência da despesa fixa)
 * Retorna { status, body }.
 */
async function payBill(bill, userId, { amount, paymentDate, accountId, categoryId }) {
  if (bill.paid) return { status: 400, body: { error: 'Esta conta já está paga.' } };

  const valor = amount !== undefined && amount !== null && amount !== ''
    ? parseFloat(amount)
    : parseFloat(bill.amount);
  if (isNaN(valor) || valor <= 0) return { status: 400, body: { error: 'Valor inválido.' } };

  const data = paymentDate || dayjs().format('YYYY-MM-DD');

  // Categoria escolhida no pagamento (só para contas que não são de cartão — compras
  // do cartão já têm categoria própria). undefined = não mexe; null/'' = sem categoria.
  let catId;
  if (categoryId !== undefined && bill.category !== 'cartao') {
    catId = categoryId === null || categoryId === '' ? null : Number(categoryId);
    if (catId !== null) {
      const cat = await Category.findOne({ where: { id: catId, userId } });
      if (!cat) return { status: 404, body: { error: 'Categoria não encontrada.' } };
    }
  }
  const catFields = catId !== undefined ? { categoryId: catId } : {};

  let account = null;
  if (accountId) {
    account = await Account.findOne({ where: { id: accountId, userId } });
    if (!account) return { status: 404, body: { error: 'Carteira não encontrada.' } };
  }

  // ── Conta de cartão: delega para a fatura ──
  if (bill.category === 'cartao') {
    const card = await findCardForBill(bill, userId);
    if (!card) {
      if (account) {
        return { status: 400, body: { error: `Não encontrei um cartão chamado "${bill.name}". Use "Só marcar como paga" ou ajuste o nome da conta.` } };
      }
      await bill.update({ paid: true, paymentDate: data, paidAmount: valor });
      return { status: 200, body: { bill } };
    }

    const invoice = await invoiceController.createInvoiceIfNeeded(card.id, bill.month, userId);

    if (invoice.paid) {
      // Fatura já paga na tela de Cartões: só sincroniza, sem cobrar de novo
      await bill.update({
        paid: true,
        cardId: card.id,
        paymentDate: invoice.paymentDate ? dayjs(invoice.paymentDate).format('YYYY-MM-DD') : data,
        paidAmount: invoice.amount,
        accountId: invoice.accountId || null,
      });
      return { status: 200, body: { bill, alreadyPaid: true, message: 'A fatura deste cartão já estava paga em Cartões — nada foi cobrado novamente.' } };
    }

    const result = await invoiceController.payInvoiceCore({
      invoice, card, amount: valor, paymentDate: data, accountId: account?.id, userId,
    });
    if (result.error) return { status: 400, body: { error: result.error } };

    await bill.update({
      paid: true,
      cardId: card.id,
      paymentDate: data,
      paidAmount: valor,
      accountId: account?.id || null,
    });
    return { status: 200, body: { bill, invoicePaid: true } };
  }

  // ── Só marcar como paga ──
  if (!account) {
    await bill.update({ paid: true, paymentDate: data, paidAmount: valor, accountId: null, ...catFields });
    return { status: 200, body: { bill } };
  }

  // ── Pagar: registra a despesa e debita a carteira ──
  if (parseFloat(account.saldoAtual || 0) < valor) {
    return { status: 400, body: { error: `Saldo insuficiente em ${account.name}.` } };
  }

  let tx = await findFixedOccurrence(bill, userId);
  let created = false;
  if (tx) {
    await tx.update({ fromAccountId: account.id, amount: valor, date: data, ...catFields });
  } else {
    tx = await Transaction.create({
      title: bill.name,
      amount: valor,
      type: 'expense',
      date: data,
      userId,
      fromAccountId: account.id,
      categoryId: catId !== undefined ? catId : (bill.categoryId || null),
    });
    created = true;
  }
  await changeBalance(account.id, userId, -valor);

  await bill.update({
    paid: true,
    paymentDate: data,
    paidAmount: valor,
    accountId: account.id,
    transactionId: tx.id,
    ...catFields,
    createdTransaction: created,
  });
  return { status: 200, body: { bill, transactionId: tx.id } };
}

/** Desfaz o pagamento: estorna a carteira, remove a despesa criada e reabre a fatura do cartão. */
async function unpayBill(bill, userId) {
  if (!bill.paid) return { status: 200, body: { bill } };

  if (bill.category === 'cartao') {
    const card = await findCardForBill(bill, userId);
    if (card) {
      const invoice = await Invoice.findOne({ where: { cardId: card.id, month: bill.month, userId } });
      // unpayInvoiceCore já estorna a carteira gravada na fatura
      if (invoice && invoice.paid) await invoiceController.unpayInvoiceCore({ invoice, card, userId });
    }
  } else if (bill.accountId) {
    await changeBalance(bill.accountId, userId, parseFloat(bill.paidAmount || bill.amount || 0));
    if (bill.transactionId) {
      const tx = await Transaction.findOne({ where: { id: bill.transactionId, userId } });
      if (tx) {
        if (bill.createdTransaction) await tx.destroy();
        else await tx.update({ fromAccountId: null });
      }
    }
  }

  await bill.update({
    paid: false,
    paymentDate: null,
    paidAmount: null,
    accountId: null,
    transactionId: null,
    createdTransaction: false,
  });
  return { status: 200, body: { bill } };
}

const billController = {
  // GET /api/bills?month=YYYY-MM
  async getAll(req, res) {
    try {
      const userId = req.user.id;
      const { month } = req.query; // "2025-06"

      const where = { userId };
      if (month) where.month = month;

      const bills = await Bill.findAll({ where, order: [['dueDay', 'ASC'], ['name', 'ASC']] });

      // Contas vindas de despesa fixa sem categoria (importadas antes de levar a categoria):
      // herdam a categoria da ocorrência do mês, para o pagamento já abrir com ela.
      for (const bill of bills) {
        if (bill.categoryId || bill.paid || !bill.fixedGroupId) continue;
        const tx = await findFixedOccurrence(bill, userId);
        if (tx?.categoryId) await bill.update({ categoryId: tx.categoryId });
      }

      res.json(bills);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao buscar contas.' });
    }
  },

  // POST /api/bills
  async create(req, res) {
    try {
      const userId = req.user.id;
      const { name, amount, dueDay, month, category, paid, notes, cardId, fixedGroupId, categoryId } = req.body;

      if (!name || !month || !dueDay) {
        return res.status(400).json({ error: 'name, month e dueDay são obrigatórios.' });
      }

      const bill = await Bill.create({
        userId,
        name,
        amount: amount || 0,
        dueDay,
        month,
        category: category || 'outros',
        paid: paid || false,
        notes: notes || '',
        cardId: cardId || null,
        fixedGroupId: fixedGroupId || null,
        categoryId: categoryId || null,
      });

      res.status(201).json(bill);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao criar conta.' });
    }
  },

  // PUT /api/bills/:id
  async update(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      const bill = await Bill.findOne({ where: { id, userId } });
      if (!bill) return res.status(404).json({ error: 'Conta não encontrada.' });

      await bill.update(req.body);
      res.json(bill);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao atualizar conta.' });
    }
  },

  // PATCH /api/bills/:id/toggle-paid
  async togglePaid(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      const bill = await Bill.findOne({ where: { id, userId } });
      if (!bill) return res.status(404).json({ error: 'Conta não encontrada.' });

      const result = bill.paid ? await unpayBill(bill, userId) : await payBill(bill, userId, {});
      if (result.status !== 200) return res.status(result.status).json(result.body);
      res.json(result.body.bill);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao atualizar status.' });
    }
  },

  // POST /api/bills/:id/pay  { amount?, paymentDate?, accountId? }
  async pay(req, res) {
    try {
      const userId = req.user.id;
      const bill = await Bill.findOne({ where: { id: req.params.id, userId } });
      if (!bill) return res.status(404).json({ error: 'Conta não encontrada.' });

      const { amount, paymentDate, accountId, categoryId } = req.body || {};
      const result = await payBill(bill, userId, { amount, paymentDate, accountId, categoryId });
      res.status(result.status).json(result.body);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao pagar conta.' });
    }
  },

  // POST /api/bills/:id/unpay
  async unpay(req, res) {
    try {
      const userId = req.user.id;
      const bill = await Bill.findOne({ where: { id: req.params.id, userId } });
      if (!bill) return res.status(404).json({ error: 'Conta não encontrada.' });

      const result = await unpayBill(bill, userId);
      res.status(result.status).json(result.body);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao desfazer pagamento.' });
    }
  },

  // DELETE /api/bills/:id
  async remove(req, res) {
    try {
      const userId = req.user.id;
      const { id } = req.params;

      const bill = await Bill.findOne({ where: { id, userId } });
      if (!bill) return res.status(404).json({ error: 'Conta não encontrada.' });

      await bill.destroy();
      res.json({ success: true });
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao excluir conta.' });
    }
  },

  // POST /api/bills/copy-month  —  copia contas de um mês para outro
  async copyMonth(req, res) {
    try {
      const userId = req.user.id;
      const { fromMonth, toMonth } = req.body;

      if (!fromMonth || !toMonth) {
        return res.status(400).json({ error: 'fromMonth e toMonth são obrigatórios.' });
      }

      const existing = await Bill.findAll({ where: { userId, month: fromMonth } });
      if (!existing.length) return res.status(404).json({ error: 'Nenhuma conta encontrada no mês de origem.' });

      // Remove as do mês destino antes de copiar
      await Bill.destroy({ where: { userId, month: toMonth } });

      const copies = existing.map(b => ({
        userId,
        name: b.name,
        amount: b.amount,
        dueDay: b.dueDay,
        month: toMonth,
        category: b.category,
        paid: false,
        notes: b.notes,
        cardId: b.cardId,
        categoryId: b.categoryId,
        fixedGroupId: b.fixedGroupId,
      }));

      const created = await Bill.bulkCreate(copies);
      res.json(created);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao copiar contas.' });
    }
  },
};

// Conta paga com saída de carteira ligada a esta transação (ocorrência de despesa fixa paga).
// Ocorrências de despesa fixa só mexem no saldo quando têm uma dessas.
billController.findPaidBillForTx = (tx) =>
  Bill.findOne({ where: { userId: tx.userId, transactionId: tx.id, paid: true, accountId: { [Op.ne]: null } } });
billController.unpayBillCore = unpayBill;

module.exports = billController;

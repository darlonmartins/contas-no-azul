const { Bill } = require('../models');

const billController = {
  // GET /api/bills?month=YYYY-MM
  async getAll(req, res) {
    try {
      const userId = req.user.id;
      const { month } = req.query; // "2025-06"

      const where = { userId };
      if (month) where.month = month;

      const bills = await Bill.findAll({ where, order: [['dueDay', 'ASC'], ['name', 'ASC']] });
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
      const { name, amount, dueDay, month, category, paid, notes } = req.body;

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

      await bill.update({ paid: !bill.paid });
      res.json(bill);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao atualizar status.' });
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
      }));

      const created = await Bill.bulkCreate(copies);
      res.json(created);
    } catch (err) {
      console.error(err);
      res.status(500).json({ error: 'Erro ao copiar contas.' });
    }
  },
};

module.exports = billController;

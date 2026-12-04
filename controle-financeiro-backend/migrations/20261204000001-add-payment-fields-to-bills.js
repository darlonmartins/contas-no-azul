'use strict';

// Campos de pagamento em Bills: permite "Pagar" uma conta a partir da tela Contas a Pagar,
// registrando de qual carteira saiu o dinheiro, e vincular contas de cartão à fatura (Invoice)
// correspondente pra manter as duas telas sincronizadas. Idempotente (db:migrate roda a cada boot).
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('Bills');
    const add = async (name, spec) => {
      if (!table[name]) await queryInterface.addColumn('Bills', name, spec);
    };

    await add('accountId', { type: Sequelize.INTEGER, allowNull: true });
    await add('paymentDate', { type: Sequelize.DATEONLY, allowNull: true });
    await add('paidAmount', { type: Sequelize.DECIMAL(10, 2), allowNull: true });
    await add('cardId', { type: Sequelize.INTEGER, allowNull: true });
    await add('fixedGroupId', { type: Sequelize.STRING(36), allowNull: true });
    await add('transactionId', { type: Sequelize.INTEGER, allowNull: true });
    await add('createdTransaction', { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false });

    // Carteira usada no pagamento da fatura — permite estornar ao desfazer o pagamento
    const invoices = await queryInterface.describeTable('invoices');
    if (!invoices.accountId) {
      await queryInterface.addColumn('invoices', 'accountId', { type: Sequelize.INTEGER, allowNull: true });
    }
  },

  async down(queryInterface) {
    for (const col of ['accountId', 'paymentDate', 'paidAmount', 'cardId', 'fixedGroupId', 'transactionId', 'createdTransaction']) {
      await queryInterface.removeColumn('Bills', col);
    }
    await queryInterface.removeColumn('invoices', 'accountId');
  },
};

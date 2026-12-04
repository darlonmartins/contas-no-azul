'use strict';

// Conciliação manual da fatura: o usuário confere cada compra da tela com a fatura física
// e vai "riscando". Idempotente (db:migrate roda a cada boot).
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('Transactions');
    if (!table.reconciled) {
      await queryInterface.addColumn('Transactions', 'reconciled', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Transactions', 'reconciled');
  },
};

'use strict';

// Categoria (de Registros) usada na despesa gerada ao pagar a conta. Fica gravada na conta
// para vir preenchida nos meses seguintes. Idempotente (db:migrate roda a cada boot).
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('Bills');
    if (!table.categoryId) {
      await queryInterface.addColumn('Bills', 'categoryId', { type: Sequelize.INTEGER, allowNull: true });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Bills', 'categoryId');
  },
};

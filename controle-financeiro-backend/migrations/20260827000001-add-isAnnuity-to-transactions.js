'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('Transactions');
    if (!tableInfo.isAnnuity) {
      await queryInterface.addColumn('Transactions', 'isAnnuity', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Transactions', 'isAnnuity');
  },
};

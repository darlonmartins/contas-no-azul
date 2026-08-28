'use strict';

// Adiciona limitReserved e faz o backfill dos dados existentes, reproduzindo exatamente
// o que o código antigo fazia (pra não corromper o availableLimit real dos cartões):
//   - despesa_cartao SEM fixedGroupId (compra normal ou parcelada) sempre reservou
//     limite na criação -> limitReserved = true
//   - despesa_cartao COM fixedGroupId (despesa fixa) só reservou limite na 1ª ocorrência
//     do grupo (a de data mais antiga) -> só essa fica true, as demais ficam false
//   - isAnnuity = true nunca reservou -> sempre false
module.exports = {
  async up(queryInterface, Sequelize) {
    const tableInfo = await queryInterface.describeTable('Transactions');
    if (!tableInfo.limitReserved) {
      await queryInterface.addColumn('Transactions', 'limitReserved', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    // Compras normais/parceladas (sem fixedGroupId) — já estavam 100% reservadas
    await queryInterface.sequelize.query(`
      UPDATE "Transactions"
      SET "limitReserved" = true
      WHERE type = 'despesa_cartao'
        AND "fixedGroupId" IS NULL
        AND "isAnnuity" = false
    `);

    // Despesas fixas — só a primeira ocorrência de cada grupo (data mais antiga,
    // desempate por id) foi de fato reservada na criação
    await queryInterface.sequelize.query(`
      UPDATE "Transactions" t
      SET "limitReserved" = true
      FROM (
        SELECT DISTINCT ON ("fixedGroupId") id
        FROM "Transactions"
        WHERE type = 'despesa_cartao'
          AND "fixedGroupId" IS NOT NULL
          AND "isAnnuity" = false
        ORDER BY "fixedGroupId", date ASC, id ASC
      ) AS primeira
      WHERE t.id = primeira.id
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('Transactions', 'limitReserved');
  },
};

/**
 * fix-fixed-group-ids.js
 * Atribui fixedGroupId às transações recorrentes que não têm.
 * Uso: node fix-fixed-group-ids.js
 */

require('dotenv').config();
const { Sequelize } = require('sequelize');
const { v4: uuidv4 } = require('uuid');

const sequelize = new Sequelize(process.env.DATABASE_URL, {
  dialect: 'postgres',
  dialectOptions: { ssl: { require: true, rejectUnauthorized: false } },
  logging: false,
});

// Lista de grupos a vincular: { title, amount, type }
const GRUPOS = [
  { title: 'Spotfy',          amount: 40.90,  type: 'despesa_cartao' },
  { title: 'Apple',           amount: 19.90,  type: 'despesa_cartao' },
  { title: 'Nubank+',         amount: 29.00,  type: 'despesa_cartao' },
  { title: 'Academia',        amount: 149.90, type: 'despesa_cartao' },
  { title: 'Amazon',          amount: 19.90,  type: 'despesa_cartao' },
  { title: 'Recarga celular', amount: 60.00,  type: 'despesa_cartao' },
  { title: 'Gol',             amount: 46.00,  type: 'despesa_cartao' },
  { title: 'Mercado Pago',    amount: 109.65, type: 'despesa_cartao' },
  { title: 'Anuidade',        amount: 17.25,  type: 'despesa_cartao' },
];

const USER_ID = 13;

async function run() {
  try {
    await sequelize.authenticate();
    console.log('✅ Conectado ao banco.\n');

    for (const grupo of GRUPOS) {
      const newGroupId = uuidv4();

      const [updated] = await sequelize.query(
        `UPDATE "Transactions"
         SET "fixedGroupId" = :groupId
         WHERE "userId" = :userId
           AND "title" = :title
           AND "amount" = :amount
           AND "type" = :type
           AND "fixedGroupId" IS NULL`,
        {
          replacements: {
            groupId: newGroupId,
            userId: USER_ID,
            title: grupo.title,
            amount: grupo.amount,
            type: grupo.type,
          },
          type: Sequelize.QueryTypes.UPDATE,
        }
      );

      console.log(`✅ "${grupo.title}" (R$${grupo.amount}) — ${updated} transações atualizadas | groupId: ${newGroupId}`);
    }

    console.log('\n✅ Concluído! Todas as transações foram vinculadas.');
    process.exit(0);
  } catch (err) {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  }
}

run();

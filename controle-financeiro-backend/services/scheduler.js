const cron = require('node-cron');
const { User } = require('../models');
const { generateAutoNotifications } = require('./notificationService');

// Roda 1x por dia (08:00, fuso de TZ no .env) para todos os usuários:
// gera alertas de vencimento de fatura/conta e fecha faturas do dia — sem
// depender de o usuário abrir a tela de Notificações para isso acontecer.
async function runDailyJob() {
  console.log('🔔 [scheduler] Gerando notificações automáticas diárias...');
  const users = await User.findAll({ attributes: ['id'] });

  for (const user of users) {
    try {
      await generateAutoNotifications(user.id);
    } catch (err) {
      console.error(`❌ [scheduler] Erro ao gerar notificações do usuário ${user.id}:`, err.message);
    }
  }

  console.log(`🔔 [scheduler] Concluído para ${users.length} usuário(s).`);
}

function start() {
  cron.schedule('0 8 * * *', runDailyJob, {
    timezone: process.env.TZ || 'America/Sao_Paulo',
  });
  console.log('🕐 Scheduler de notificações iniciado (diariamente às 08:00).');
}

module.exports = { start, runDailyJob };

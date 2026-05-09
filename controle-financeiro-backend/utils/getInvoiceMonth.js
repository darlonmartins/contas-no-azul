const getInvoiceMonth = (dateStr, fechamento) => {
  // Usa UTC para evitar problemas de fuso horário
  const str = typeof dateStr === 'string' ? dateStr : new Date(dateStr).toISOString();
  const [year, month, day] = str.slice(0, 10).split('-').map(Number);

  let y = year;
  let m = month; // 1-12

  // Se atingiu ou passou do fechamento, pertence ao próximo mês
  if (day >= fechamento) {
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }

  return `${y}-${String(m).padStart(2, '0')}`;
};

module.exports = getInvoiceMonth;

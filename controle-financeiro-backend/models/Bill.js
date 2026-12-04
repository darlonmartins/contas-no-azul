const { DataTypes } = require('sequelize');

module.exports = (sequelize) => {
  const Bill = sequelize.define('Bill', {
    name: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0,
    },
    dueDay: {
      type: DataTypes.INTEGER,
      allowNull: false,
      comment: 'Dia do mês em que vence (1–31)',
    },
    month: {
      type: DataTypes.STRING(7),
      allowNull: false,
      comment: 'Mês de referência no formato YYYY-MM',
    },
    category: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: 'outros',
      comment: 'cartao | moradia | energia | agua | internet | telefone | aluguel | emprestimo | assinatura | outros',
    },
    paid: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    notes: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    // ── Pagamento ──
    accountId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Carteira de onde saiu o pagamento (null = só marcada como paga)',
    },
    paymentDate: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    paidAmount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    },
    // ── Vínculos ──
    cardId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Cartão cuja fatura esta conta representa (category = cartao)',
    },
    fixedGroupId: {
      type: DataTypes.STRING(36),
      allowNull: true,
      comment: 'Grupo da despesa fixa de origem (importada)',
    },
    transactionId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Transação (Registros) que representa o pagamento',
    },
    categoryId: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Categoria (Registros) da despesa gerada ao pagar',
    },
    createdTransaction: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      comment: 'true = a transação foi criada pelo pagamento (é removida ao desfazer)',
    },
  }, {
    tableName: 'Bills',
    indexes: [
      { fields: ['userId', 'month'] },
    ],
  });

  Bill.associate = (models) => {
    Bill.belongsTo(models.User, { foreignKey: 'userId' });
  };

  return Bill;
};

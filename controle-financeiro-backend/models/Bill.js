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

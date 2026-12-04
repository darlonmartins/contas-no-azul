const { DataTypes } = require("sequelize");

module.exports = (sequelize) => {
  const Transaction = sequelize.define("Transaction", {
    title: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
    },
    type: {
      type: DataTypes.ENUM("income", "expense", "transfer", "despesa_cartao", "goal"),
      allowNull: false,
    },

    date: {
      type: DataTypes.DATEONLY,
      allowNull: false,
      comment: "Data da transação no formato YYYY-MM-DD",
    },
    isInstallment: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    totalInstallments: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    currentInstallment: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },

    installmentNumber: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },

    installmentGroupId: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    fixedGroupId: {
  type: DataTypes.STRING(36),
  allowNull: true,
},
    // Anuidade do cartão: cobrança recorrente que NÃO deve reservar/devolver limite
    // disponível (diferente de uma despesa fixa normal, ex: academia, que é tratada
    // como uma compra de verdade e reserva/devolve limite normalmente)
    isAnnuity: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    // Marca se essa transação de despesa_cartao JÁ decrementou availableLimit.
    // Compras normais e parceladas reservam tudo na hora (limitReserved=true já na criação).
    // Despesas fixas (ex: academia) só reservam quando a fatura daquele mês é criada
    // (ver createInvoiceIfNeeded) — evita travar 12 meses de limite de uma vez só.
    limitReserved: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },


    categoryId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    fromAccountId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    toAccountId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    cardId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    goalId: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },

    // Conferida pelo usuário contra a fatura física (conciliação manual)
    reconciled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },

        importHash: {
      type: DataTypes.STRING(32),
      allowNull: true,
    },
  });


  Transaction.associate = (models) => {
    Transaction.belongsTo(models.User, {
      foreignKey: "userId",
    });

    Transaction.belongsTo(models.Category, {
      foreignKey: "categoryId",
    });

    Transaction.belongsTo(models.Account, {
      foreignKey: "fromAccountId",
      as: "fromAccount",
    });

    Transaction.belongsTo(models.Account, {
      foreignKey: "toAccountId",
      as: "toAccount",
    });

    Transaction.belongsTo(models.Card, {
      foreignKey: "cardId",
      as: "card",
    });

    Transaction.belongsTo(models.Objective, {
      foreignKey: "goalId",
    });

  };

  return Transaction;
};

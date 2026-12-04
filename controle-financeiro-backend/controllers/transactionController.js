
const { Transaction, Category, Account, Card, Objective } = require("../models");
const { Op, fn, col, literal } = require('sequelize');
const { getCurrentMonthRange } = require("../utils/getCurrentMonthRange");
const { getCardBillingPeriod } = require("../utils/getCardBillingPeriod");
const { getExactMonthRange } = require("../utils/getExactMonthRange");
const parseInstallments = require("../utils/parseInstallments");
const { v4: uuidv4 } = require('uuid');
const dayjs = require('dayjs');
const getInvoiceMonth = require("../utils/getInvoiceMonth");
const invoiceController = require("./invoiceController");
const billController = require("./billController"); // se ainda não estiver importado



// Atualiza saldo de uma conta
const updateAccountBalance = async (accountId, value, type, isRevert = false) => {
  if (!accountId) return;
  const account = await Account.findByPk(accountId);
  if (!account) return;

  const saldoAtual = parseFloat(account.saldoAtual);
  const valor = parseFloat(value);

  let novoSaldo;

  if (type === "income") {
    novoSaldo = isRevert ? saldoAtual - valor : saldoAtual + valor;
  } else if (["expense", "despesa_cartao", "goal"].includes(type)) {
    novoSaldo = isRevert ? saldoAtual + valor : saldoAtual - valor;
  } else {
    return;
  }

  await account.update({ saldoAtual: novoSaldo });
};


// Atualiza saldos em transferência
const updateTransferBalance = async (fromId, toId, value, isRevert = false) => {
  if (!fromId || !toId) return;
  const valor = parseFloat(value);

  const fromAccount = await Account.findByPk(fromId);
  const toAccount = await Account.findByPk(toId);
  if (!fromAccount || !toAccount) return;

  const saldoOrigem = parseFloat(fromAccount.saldoAtual);
  const saldoDestino = parseFloat(toAccount.saldoAtual);

  await fromAccount.update({ saldoAtual: isRevert ? saldoOrigem + valor : saldoOrigem - valor });
  await toAccount.update({ saldoAtual: isRevert ? saldoDestino - valor : saldoDestino + valor });
};

// Criar nova transação


const createTransaction = async (req, res) => {
  try {
    const {
      title,
      amount,
      type,
      date,
      isInstallment,
      totalInstallments,
      categoryId,
      fromAccountId,
      toAccountId,
      cardId,
      isFixedExpense,
      isAnnuity,
      goalId
    } = req.body;

    const userId = req.user.id;
    console.log('📦 isFixedExpense recebido:', isFixedExpense, '| type:', type);

    const typeMap = {
      ganho: "income",
      despesa: "expense",
      transferencia: "transfer",
      despesa_cartao: "despesa_cartao",
      objetivo: "goal"
    };

    const translatedType = typeMap[type] || type;
    const validTypes = ["income", "expense", "transfer", "despesa_cartao", "goal"];
    if (!validTypes.includes(translatedType)) {
      return res.status(400).json({ error: "Tipo de transação inválido." });
    }

    if (translatedType === "despesa_cartao" && !cardId) {
      return res.status(400).json({ error: "Selecione um cartão para despesas do tipo cartão." });
    }

    // ➡️ Parcelado com cartão
    if (translatedType === "despesa_cartao" && isInstallment && totalInstallments > 1) {
      const installmentGroupId = uuidv4();

      const parcelasGeradas = parseInstallments({
        title,
        amount,
        type: translatedType,
        date,
        userId,
        totalInstallments,
        categoryId,
        fromAccountId,
        toAccountId,
        cardId,
      }, totalInstallments);

      const parcelas = parcelasGeradas.map((p, index) => ({
        ...p,
        isInstallment: true,
        installmentNumber: index + 1,
        totalInstallments,
        installmentGroupId,
        originalTotalAmount: index === 0 ? parseFloat(amount) : null,
        // Parcelamento reserva o valor TOTAL de uma vez na compra — todas as parcelas
        // já nascem "reservadas" pra createInvoiceIfNeeded nunca tentar reservar de novo
        limitReserved: true,
      }));

      const card = await Card.findByPk(cardId);
      if (card) {
        const valorTotal = parseFloat(amount);
        card.availableLimit = Math.max(0, parseFloat(card.availableLimit) - valorTotal);
        await card.save();

        // ✅ Garante criação da fatura com base na data da 1ª parcela
        const faturaMonth = getInvoiceMonth(date, card.fechamento);
        await invoiceController.createInvoiceIfNeeded(cardId, faturaMonth, userId);

      }

      const result = await Transaction.bulkCreate(parcelas);
      return res.status(201).json(result);
    }

    // ➡️ Despesa fixa
if (isFixedExpense) {
  console.log('✅ Entrou no bloco fixedExpense');
  const baseDate = new Date(date);
  const fixedGroupId = uuidv4();
  console.log('🔑 fixedGroupId gerado:', fixedGroupId);
      const fixedExpenses = [];

      for (let i = 0; i < 12; i++) {
        const futureDate = new Date(baseDate.getFullYear(), baseDate.getMonth() + i, baseDate.getDate());

        fixedExpenses.push({
          title,
          amount,
          type: translatedType,
          date: futureDate.toISOString().split("T")[0],
          isInstallment: false,
          totalInstallments: null,
          currentInstallment: null,
          fixedGroupId,
          userId,
          categoryId: translatedType === "transfer" ? null : categoryId || null,
          fromAccountId: ["income", "expense", "transfer", "despesa_cartao"].includes(translatedType)
            ? fromAccountId
            : null,
          toAccountId: translatedType === "transfer" ? toAccountId : null,
          cardId: translatedType === "despesa_cartao" ? cardId : null,
          isAnnuity: translatedType === "despesa_cartao" ? !!isAnnuity : false,
        });
      }

      const result = await Transaction.bulkCreate(fixedExpenses);
      console.log('💾 Salvo:', result.length, 'transações | primeiro fixedGroupId:', result[0]?.fixedGroupId);

      // Despesa fixa de cartão: cada ocorrência nasce com limitReserved=false (nenhuma
      // reserva antecipada de 12 meses de limite). O mês 1 é reservado agora mesmo, pelo
      // próprio createInvoiceIfNeeded (que já reserva qualquer transação não-reservada do
      // período); os meses seguintes só reservam quando a fatura deles for criada (no dia
      // do fechamento, via cron, ou quando outra transação do cartão disparar o cálculo).
      // Anuidade nunca reserva (isAnnuity=true é ignorado pelo createInvoiceIfNeeded).
      if (translatedType === 'despesa_cartao' && cardId) {
        const card = await Card.findByPk(cardId);
        if (card) {
          const faturaMonth = getInvoiceMonth(date, card.fechamento);
          await invoiceController.createInvoiceIfNeeded(cardId, faturaMonth, userId);
        }
      }

      return res.status(201).json(result);
    }

    // ➡️ Depósito em objetivo
    if (translatedType === "goal") {
      if (!goalId) {
        return res.status(400).json({ error: "goalId é obrigatório para transações do tipo objetivo." });
      }

      const goal = await Objective.findByPk(goalId);
      if (!goal) return res.status(404).json({ error: "Objetivo não encontrado." });

      const payload = {
        title: title || `Depósito para objetivo: ${goal.name}`,
        amount,
        type: translatedType,
        date,
        userId,
        fromAccountId,
        goalId,
      };

      const transaction = await Transaction.create(payload);
      await updateAccountBalance(fromAccountId, amount, "goal");
      goal.currentAmount += parseFloat(amount);
      await goal.save();

      return res.status(201).json(transaction);
    }

    // ➡️ Cadastro normal
    const transaction = await Transaction.create({
      title,
      amount,
      type: translatedType,
      date,
      isInstallment,
      totalInstallments: isInstallment ? totalInstallments : null,
      currentInstallment: isInstallment ? 1 : null,
      userId,
      categoryId: translatedType === "transfer" ? null : categoryId || null,
      fromAccountId: ["income", "expense", "transfer", "despesa_cartao"].includes(translatedType)
        ? fromAccountId
        : null,
      toAccountId: translatedType === "transfer" ? toAccountId : null,
      cardId: translatedType === "despesa_cartao" ? cardId : null,
      isAnnuity: translatedType === "despesa_cartao" ? !!isAnnuity : false,
      // Compra avulsa de cartão reserva limite na hora (exceto anuidade)
      limitReserved: translatedType === "despesa_cartao" ? !isAnnuity : false,
    });

    // 🔄 Garante criação da fatura e decrementa limite para despesa avulsa
    // (anuidade não decrementa — não é uma compra, ver bloco de despesa fixa acima)
    if (translatedType === "despesa_cartao") {
      const card = await Card.findByPk(cardId);
      if (card) {
        const faturaMonth = getInvoiceMonth(date, card.fechamento);
        await invoiceController.createInvoiceIfNeeded(cardId, faturaMonth, userId);

        if (!isAnnuity) {
          card.availableLimit = Math.max(0, parseFloat(card.availableLimit) - parseFloat(amount));
          await card.save();
        }
      }
    }


    if (["income", "expense", "despesa_cartao"].includes(translatedType)) {
      await updateAccountBalance(fromAccountId, amount, translatedType);
    } else if (translatedType === "transfer") {
      await updateTransferBalance(fromAccountId, toAccountId, amount);
    }

    res.status(201).json(transaction);

  } catch (error) {
    console.error("Erro ao criar transação:", error);
    res.status(500).json({ error: "Erro ao criar transação" });
  }
};



// Atualizar transação (agora com suporte a alterar todas as parcelas)
const updateTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      title,
      amount,
      type,
      date,
      isInstallment,
      totalInstallments,
      currentInstallment,
      categoryId,
      fromAccountId,
      toAccountId,
      cardId,
      isAnnuity,
      updateAllInstallments,
      updateFixedExpense,
    } = req.body;

    const typeMap = {
      ganho: "income",
      despesa: "expense",
      transferencia: "transfer",
      despesa_cartao: "despesa_cartao",
      meta: "goal"
    };

    const translatedType = typeMap[type] || type;

    if (translatedType === "despesa_cartao" && !cardId) {
      return res.status(400).json({ error: "Selecione um cartão para despesas do tipo cartão." });
    }

    const transaction = await Transaction.findByPk(id);
    if (!transaction) return res.status(404).json({ error: "Transação não encontrada" });

    // 🔁 Atualizar todas as parcelas da compra
    // Antes: apagava o grupo inteiro e recriava a partir da parcela editada — o valor da
    // parcela virava o total da compra (dividido de novo), as datas recomeçavam na parcela
    // editada e o limite do cartão era descontado de novo. Agora as parcelas existentes são
    // atualizadas no lugar (mantém ids, conciliação e a sequência de datas).
    if (updateAllInstallments && transaction.isInstallment && transaction.installmentGroupId) {
      const group = await Transaction.findAll({
        where: { installmentGroupId: transaction.installmentGroupId, userId: transaction.userId },
        order: [["installmentNumber", "ASC"], ["date", "ASC"]],
      });

      const valorParcela = Number(parseFloat(amount).toFixed(2));
      const novoTotal = parseInt(totalInstallments, 10) || transaction.totalInstallments;
      if (!(valorParcela > 0) || !(novoTotal >= 1)) {
        return res.status(400).json({ error: "Valor ou número de parcelas inválido." });
      }

      const valorMudou = Math.abs(valorParcela - parseFloat(transaction.amount)) > 0.009;
      const totalMudou = novoTotal !== transaction.totalInstallments;
      const dataMudou = String(date).slice(0, 10) !== String(transaction.date).slice(0, 10);
      const novoCardId = translatedType === "despesa_cartao" ? Number(cardId) : null;
      const cartaoMudou = novoCardId !== null && novoCardId !== transaction.cardId;

      const camposComuns = {
        title,
        categoryId: categoryId || null,
        ...(novoCardId !== null ? { cardId: novoCardId } : {}),
      };

      // Só título / categoria (e nada que mexa em valores ou datas): aplica e pronto
      if (!valorMudou && !totalMudou && !dataMudou && !cartaoMudou) {
        await Transaction.update(camposComuns, {
          where: { installmentGroupId: transaction.installmentGroupId, userId: transaction.userId },
        });
        return res.json({ message: "Parcelas atualizadas.", updated: group.length });
      }

      // Mudou valor, quantidade, data ou cartão: refaz a sequência a partir da 1ª parcela
      // (data da parcela editada recuada pelo número dela), sem duplicar parcelas
      const numEditada = transaction.installmentNumber || 1;
      const dataBase = dayjs(String(date).slice(0, 10)).subtract(numEditada - 1, "month");
      const reservadoAntes = group
        .filter((p) => p.limitReserved)
        .reduce((sum, p) => sum + parseFloat(p.amount || 0), 0);

      const porNumero = new Map(group.map((p) => [p.installmentNumber, p]));
      for (let n = 1; n <= novoTotal; n++) {
        const dados = {
          ...camposComuns,
          amount: valorParcela,
          date: dataBase.add(n - 1, "month").format("YYYY-MM-DD"),
          totalInstallments: novoTotal,
          installmentNumber: n,
          isInstallment: true,
          limitReserved: true,
        };
        const existente = porNumero.get(n);
        if (existente) {
          await existente.update(dados);
        } else {
          await Transaction.create({
            ...dados,
            type: transaction.type,
            userId: transaction.userId,
            cardId: novoCardId ?? transaction.cardId,
            installmentGroupId: transaction.installmentGroupId,
          });
        }
      }
      // parcelas além do novo total (ex: de 6x para 4x)
      const sobrando = group.filter((p) => p.installmentNumber > novoTotal);
      for (const p of sobrando) await p.destroy();

      // Limite: devolve o que estava reservado e reserva o novo total
      const reservadoDepois = Number((valorParcela * novoTotal).toFixed(2));
      const ajustarLimite = async (id, delta) => {
        const card = await Card.findByPk(id);
        if (!card) return;
        card.availableLimit = Math.min(
          Math.max(0, parseFloat(card.availableLimit) + delta),
          parseFloat(card.limit ?? Infinity)
        );
        await card.save();
      };
      if (transaction.type === "despesa_cartao") {
        if (cartaoMudou) {
          await ajustarLimite(transaction.cardId, reservadoAntes);
          await ajustarLimite(novoCardId, -reservadoDepois);
        } else {
          await ajustarLimite(transaction.cardId, reservadoAntes - reservadoDepois);
        }
      }

      const atualizadas = await Transaction.findAll({
        where: { installmentGroupId: transaction.installmentGroupId, userId: transaction.userId },
        order: [["installmentNumber", "ASC"]],
      });
      return res.json({ message: "Parcelas atualizadas.", data: atualizadas });
    }

    // 🔁 Atualizar despesas fixas
    if (updateFixedExpense) {
      const futureDates = [];
      const baseDate = new Date(date);

      for (let i = 1; i <= 12; i++) {
        const future = new Date(baseDate.getFullYear(), baseDate.getMonth() + i, baseDate.getDate());
        futureDates.push(future.toISOString().split('T')[0]);
      }

      const fixedExpenses = futureDates.map(d => ({
        title,
        amount,
        type: translatedType,
        date: d,
        isInstallment: false,
        totalInstallments: null,
        currentInstallment: null,
        userId: transaction.userId,
        categoryId: translatedType === "transfer" ? null : categoryId || null,
        fromAccountId: ["income", "expense"].includes(translatedType) ? fromAccountId : translatedType === "transfer" ? fromAccountId : null,
        toAccountId: translatedType === "transfer" ? toAccountId : null,
        cardId: translatedType === "despesa_cartao" ? cardId : null,
        isAnnuity: translatedType === "despesa_cartao" ? !!isAnnuity : false,
        // limitReserved fica false (default) — só ativa quando a fatura daquele mês
        // for criada (ver createInvoiceIfNeeded)
      }));

      await Transaction.bulkCreate(fixedExpenses);
      return res.json({ message: "Despesas fixas futuras criadas com sucesso." });
    }

    // 🔁 Atualização individual
    // Base: limitReserved (essa transação já reservou limite de fato?), não isAnnuity —
    // uma ocorrência futura de despesa fixa ainda não "ativada" também não reservou nada,
    // mesmo sem ser anuidade (ver createInvoiceIfNeeded).
    let newLimitReserved = !!transaction.limitReserved;
    // Ocorrência de despesa fixa ainda não paga nunca mexeu no saldo: editar não estorna nem debita.
    const isFixedOcc = !!transaction.fixedGroupId && ["income", "expense"].includes(transaction.type);
    const fixedPaidBill = isFixedOcc ? await billController.findPaidBillForTx(transaction) : null;
    const skipBalance = isFixedOcc && !fixedPaidBill;
    if (transaction.type === "despesa_cartao") {
      const card = await Card.findByPk(transaction.cardId);
      if (card) {
        const wasReserved = !!transaction.limitReserved;
        const willBeAnnuity = !!isAnnuity;
        const valorAntigo = parseFloat(transaction.amount);
        const valorNovo = parseFloat(amount);

        if (wasReserved && willBeAnnuity) {
          // estava reservado e virou anuidade: devolve o que tinha sido reservado
          card.availableLimit += valorAntigo;
          newLimitReserved = false;
        } else if (wasReserved && !willBeAnnuity) {
          // continua reservado (não é anuidade): ajusta só a diferença de valor
          const diferenca = valorNovo - valorAntigo;
          if (diferenca !== 0) card.availableLimit -= diferenca;
        }
        // !wasReserved: nunca reservou (anuidade, ou despesa fixa futura ainda não
        // ativada) — nada a fazer agora; se não virar anuidade, reserva sozinha (já com
        // o valor novo) quando a fatura daquele mês for criada

        card.availableLimit = Math.max(0, card.availableLimit);
        await card.save();
      }
    } else if (["income", "expense"].includes(transaction.type)) {
      if (!skipBalance) await updateAccountBalance(transaction.fromAccountId, transaction.amount, transaction.type, true);
    } else if (transaction.type === "transfer") {
      await updateTransferBalance(transaction.fromAccountId, transaction.toAccountId, transaction.amount, true);
    }

    await transaction.update({
      title,
      amount,
      type: translatedType,
      date,
      isInstallment,
      totalInstallments,
      currentInstallment,
      categoryId: translatedType === "transfer" ? null : categoryId || null,
      fromAccountId: ["income", "expense", "transfer", "despesa_cartao"].includes(translatedType) ? fromAccountId : null,
      toAccountId: translatedType === "transfer" ? toAccountId : null,
      cardId: translatedType === "despesa_cartao" ? cardId : null,
      isAnnuity: translatedType === "despesa_cartao" ? !!isAnnuity : false,
      limitReserved: translatedType === "despesa_cartao" ? newLimitReserved : false,
    });

    if (skipBalance) {
      // não paga: só os dados mudam
    } else if (["income", "expense", "despesa_cartao"].includes(translatedType)) {
      await updateAccountBalance(fromAccountId, amount, translatedType);
    } else if (translatedType === "transfer") {
      await updateTransferBalance(fromAccountId, toAccountId, amount);
    }

    // paga em Contas a Pagar: mantém a conta paga em sincronia com o novo valor/carteira
    if (fixedPaidBill) {
      await fixedPaidBill.update({ paidAmount: amount, accountId: fromAccountId || null });
    }

    res.json(transaction);
  } catch (err) {
    console.error("Erro ao atualizar transação:", err);
    res.status(500).json({ error: "Erro ao atualizar transação" });
  }
};



// Excluir transação
// Excluir transação
const deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const transaction = await Transaction.findByPk(id);
    if (!transaction) return res.status(404).json({ error: "Transação não encontrada" });

    const Card = require("../models").Card;

    if (transaction.type === "despesa_cartao") {
      const card = await Card.findByPk(transaction.cardId);

      if (card) {
        let valorEstorno = 0;

        if (transaction.isInstallment) {
          if (transaction.installmentNumber === 1) {
            // ✅ Usa o valor original da primeira parcela
            valorEstorno = transaction.originalTotalAmount || (
              await Transaction.findAll({
                where: { installmentGroupId: transaction.installmentGroupId }
              })
            ).reduce((sum, p) => sum + parseFloat(p.amount), 0);

            await Transaction.destroy({
              where: { installmentGroupId: transaction.installmentGroupId }
            });

            console.log(`🔁 Excluindo todas as parcelas do grupo ${transaction.installmentGroupId}`);
          } else {
            // Parcela intermediária: excluir só ela
            valorEstorno = parseFloat(transaction.amount);
            await transaction.destroy();
            console.log(`🧩 Excluindo parcela ${transaction.installmentNumber} de ${transaction.totalInstallments}`);
          }
        } else {
          valorEstorno = parseFloat(transaction.amount);
          await transaction.destroy();
          console.log(`🧾 Excluindo transação avulsa do cartão ${card.name}`);
        }

        // Só estorna se essa transação de fato reservou limite (limitReserved) — cobre
        // anuidade (nunca reserva) E ocorrências futuras de despesa fixa que ainda não
        // "ativaram" (a fatura delas nunca foi criada, ver createInvoiceIfNeeded).
        if (!transaction.limitReserved) {
          console.log(`🧾 Excluindo transação sem estorno de limite, nunca foi reservada (${card.name})`);
        } else {
          const antes = card.availableLimit;
          card.availableLimit += valorEstorno;
          await card.save();

          console.log(`↩️ Estornando R$${valorEstorno.toFixed(2)} ao limite de ${card.name}`);
          console.log(`💳 Limite antes: ${antes} | depois: ${card.availableLimit}`);
        }
      }
    } else {
      // Estorno para contas
      // Ocorrência de despesa fixa só tirou dinheiro da conta se foi paga em Contas a Pagar:
      // nesse caso desfaz o pagamento (estorna e reabre a conta); se não foi paga, não há o que estornar.
      if (transaction.fixedGroupId && ["income", "expense"].includes(transaction.type)) {
        const bill = await billController.findPaidBillForTx(transaction);
        if (bill) await billController.unpayBillCore(bill, transaction.userId);
      } else if (["income", "expense"].includes(transaction.type)) {
        await updateAccountBalance(transaction.fromAccountId, transaction.amount, transaction.type, true);
      } else if (transaction.type === "transfer") {
        await updateTransferBalance(transaction.fromAccountId, transaction.toAccountId, transaction.amount, true);
      }

      await transaction.destroy();
    }

    res.status(204).send();
  } catch (err) {
    console.error("Erro ao excluir transação:", err);
    res.status(500).json({ error: "Erro ao excluir transação" });
  }
};


// Todas as transações
const getAllTransactions = async (req, res) => {
  try {
    const transactions = await Transaction.findAll({
      where: { userId: req.user.id },
      include: [
        {
          model: Category,
          attributes: ["id", "name", "icon", "parentId"],
          include: [
            {
              model: Category,
              as: "parent",
              attributes: ["id", "name", "icon"] // ✅ adicionar o campo "icon"
            }
          ]
        },

        { model: Account, as: "fromAccount", attributes: ["name"] },
        { model: Account, as: "toAccount", attributes: ["name"] },
        { model: Card, as: "card", attributes: ["name", "brand"] },
      ],
      order: [["date", "DESC"]],
    });

    res.json(transactions);
  } catch (error) {
    console.error("Erro ao buscar transações:", error);
    res.status(500).json({ error: "Erro ao buscar transações" });
  }
};


// Transações por mês
const getTransactionsByMonth = async (req, res) => {
  try {
    const { month } = req.params;
    const userId = req.user.id;

    const [startDate, endDate] = getExactMonthRange(month);

    const transactions = await Transaction.findAll({
      where: {
        userId,
        date: { [Op.between]: [startDate, endDate] },
      },
      include: [
        { model: Category, attributes: ["name"] },
        { model: Account, as: "fromAccount", attributes: ["name"] },
        { model: Account, as: "toAccount", attributes: ["name"] },
        { model: Card, as: "card", attributes: ["name", "brand"] },
      ],
      order: [["date", "DESC"]],
    });

    res.json(transactions);
  } catch (error) {
    console.error("Erro ao buscar transações por mês:", error);
    res.status(500).json({ error: "Erro ao buscar transações do mês" });
  }
};

// Transações por dia
const getTransactionsByDay = async (req, res) => {
  try {
    const { date } = req.params;
    const userId = req.user.id;

    const startDate = new Date(`${date}T00:00:00`);
    const endDate = new Date(`${date}T23:59:59`);

    const transactions = await Transaction.findAll({
      where: {
        userId,
        date: { [Op.between]: [startDate, endDate] },
      },
      include: [
        { model: Category, attributes: ["name"] },
        { model: Account, as: "fromAccount", attributes: ["name"] },
        { model: Account, as: "toAccount", attributes: ["name"] },
        { model: Card, as: "card", attributes: ["name", "brand"] },
      ],
      order: [["date", "DESC"]],
    });

    res.json(transactions);
  } catch (error) {
    console.error("Erro ao buscar transações por dia:", error);
    res.status(500).json({ error: "Erro ao buscar transações por dia" });
  }
};

// Resumo financeiro

const getTransactionSummary = async (req, res) => {
  try {
    const userId = req.user.id;
    const { month, category, categoryIds } = req.query;
    const where = { userId };

    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const [startDate, endDate] = getExactMonthRange(month); // ✅ Usa o mês exato
      where.date = { [Op.between]: [startDate, endDate] };
    }

    // categoryIds: "12,15,none" — filtra por id (nomes como "Outros" se repetem entre
    // categorias-pai, então filtrar por nome misturava subcategorias de pais diferentes).
    // "none" = transações sem categoria.
    if (categoryIds) {
      const parts = String(categoryIds).split(",").map((p) => p.trim()).filter(Boolean);
      const ids = parts.filter((p) => p !== "none").map(Number).filter(Number.isFinite);
      const or = [];
      if (ids.length) or.push({ categoryId: { [Op.in]: ids } });
      if (parts.includes("none")) or.push({ categoryId: null });
      if (or.length) where[Op.and] = [{ [Op.or]: or }];
    } else if (category) {
      where["$Category.name$"] = category;
    }

    const transactions = await Transaction.findAll({
      where,
      include: [
        { model: Category, attributes: ["name"] },
        { model: Account, as: "fromAccount", attributes: ["name"] },
        { model: Account, as: "toAccount", attributes: ["name"] },
        { model: Card, as: "card", attributes: ["name", "brand"] },
      ],
    });

    const summary = { income: 0, expense: 0, transfer: 0, despesa_cartao: 0 };

    transactions.forEach((t) => {
      if (summary[t.type] !== undefined) {
        summary[t.type] += parseFloat(t.amount);
      }
    });

    const balance = summary.income - summary.expense - summary.despesa_cartao;
    res.json({ ...summary, balance });
  } catch (error) {
    console.error("Erro ao gerar resumo:", error);
    res.status(500).json({ error: "Erro ao gerar resumo de transações" });
  }
};


// Previsão futura para cartão (gráfico de 6 meses)
const getFutureForecastByCard = async (req, res) => {
  try {
    const { cardId } = req.params;
    const userId = req.user.id;
    console.log("🔎 Buscando cartão com ID:", cardId);
    const card = await Card.findByPk(cardId);
    if (!card) {
      console.warn("⚠️ Cartão não encontrado com ID:", cardId);
    }
    if (!card || card.userId !== userId) {
      return res.status(404).json({ message: "Cartão não encontrado ou não pertence ao usuário." });
    }

    const today = new Date();
    const forecast = [];

    for (let i = 0; i < 6; i++) {
      const future = new Date(today.getFullYear(), today.getMonth() + i, 1);
      const monthStr = future.toISOString().slice(0, 7); // formato YYYY-MM

      const [startDate, endDate] = getCardBillingPeriod(monthStr, card.fechamento);

      const transactions = await Transaction.findAll({
        where: {
          userId,
          cardId,
          type: "despesa_cartao",
          date: { [Op.between]: [startDate, endDate] }
        }
      });

      const total = transactions.reduce((sum, t) => sum + parseFloat(t.amount), 0);
      forecast.push({ month: monthStr, total: Number(total.toFixed(2)) });
    }

    res.json(forecast);
  } catch (err) {
    console.error("Erro ao gerar previsão futura de fatura:", err);
    res.status(500).json({ message: "Erro ao gerar previsão de fatura" });
  }
};


// Transações por cartão e mês (com base no fechamento da fatura)
const getTransactionsByCardAndMonth = async (req, res) => {
  try {
    const { cardId } = req.params;
    const { month } = req.query;
    const userId = req.user.id;

    if (!month || !/^\d{4}-\d{2}$/.test(month)) {
      return res.status(400).json({ message: 'Mês inválido. Use o formato YYYY-MM.' });
    }

    const card = await Card.findByPk(cardId);
    if (!card || card.userId !== userId) {
      return res.status(404).json({ message: "Cartão não encontrado ou não pertence ao usuário." });
    }

    const [startDate, endDate] = getCardBillingPeriod(month, card.fechamento);

    const transactions = await Transaction.findAll({
      where: {
        cardId,
        userId,
        type: 'despesa_cartao',
        date: {
          [Op.between]: [startDate, endDate]
        }
      },
      include: [
        {
          model: Category,
          include: [
            { model: Category, as: "parent", attributes: ["name"] } // ✅ Aqui inclui a categoria pai
          ]
        },
        { model: Card, as: "card" }
      ],
      order: [['date', 'ASC']]
    });

    res.json({
      startDate,
      endDate,
      transactions
    });
  } catch (err) {
    console.error("💥 Erro ao buscar transações por cartão e mês:", err);
    res.status(500).json({ message: err.message || 'Erro interno do servidor.' });
  }
};

const getForecastByCard = async (req, res) => {
  const { cardId } = req.params;
  const userId = req.user.id;
  const getInvoiceMonth = require("../utils/getInvoiceMonth");
  const selectedMonth = req.query.month; // Ex: "2025-05"

  try {
    const card = await Card.findByPk(cardId);
    if (!card || card.userId !== userId) {
      return res.status(404).json({ message: "Cartão não encontrado ou não pertence ao usuário." });
    }

    if (!selectedMonth || !/^\d{4}-\d{2}$/.test(selectedMonth)) {
      return res.status(400).json({ message: "Parâmetro 'month' inválido ou ausente." });
    }

    const baseInvoiceMonth = getInvoiceMonth(`${selectedMonth}-01`, card.fechamento);
    console.log(`📆 Mês base selecionado: ${selectedMonth} | Fatura base: ${baseInvoiceMonth}`);

    const allTransactions = await Transaction.findAll({
      where: {
        userId,
        cardId,
        type: "despesa_cartao"
      }
    });

    const futureInstallments = allTransactions.filter(tx => {
      const txInvoiceMonth = getInvoiceMonth(tx.date, card.fechamento);
      return txInvoiceMonth > baseInvoiceMonth;
    });

    const total = futureInstallments.reduce((sum, tx) => sum + parseFloat(tx.amount || 0), 0);

    console.log(`📦 Parcelas futuras detectadas: ${futureInstallments.length}`);
    console.log(`💰 Valor total das futuras: ${total.toFixed(2)}`);

    return res.json({ total, forecast: futureInstallments });
  } catch (err) {
    console.error("❌ Erro ao buscar parcelas futuras do cartão:", err);
    return res.status(500).json({ message: "Erro ao buscar parcelas futuras do cartão." });
  }
};



// ➡️ NOVO: Previsão mensal (gráfico de próximos meses)
// ➡️ Ajustado: Previsão mensal (gráfico de próximos meses)
const getMonthlyForecastByCard = async (req, res) => {
  try {
    const { cardId } = req.params;
    const userId = req.user.id;

    const card = await Card.findByPk(cardId);
    if (!card || card.userId !== userId) {
      return res.status(404).json({ message: "Cartão não encontrado ou não pertence ao usuário." });
    }

    const today = new Date();
    const forecastTransactions = await Transaction.findAll({
      where: {
        cardId,
        userId,
        type: "despesa_cartao",
      }
    });

    const futureMonths = new Map();

    for (const t of forecastTransactions) {
      const faturaMonth = getInvoiceMonth(t.date, card.fechamento); // ✅ calcula o mês da fatura
      const currentTotal = futureMonths.get(faturaMonth) || 0;
      futureMonths.set(faturaMonth, currentTotal + parseFloat(t.amount));
    }

    const months = [];
    const currentMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    for (let i = 0; i < 6; i++) {
      const future = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + i, 1);
      const monthStr = future.toISOString().slice(0, 7);
      months.push({
        month: monthStr,
        total: Number((futureMonths.get(monthStr) || 0).toFixed(2)),
      });
    }

    res.json(months);
  } catch (error) {
    console.error('Erro ao buscar previsão mensal:', error);
    res.status(500).json({ message: 'Erro ao buscar previsão mensal' });
  }
};


// PATCH /api/transactions/reconcile  { ids: number[], reconciled: boolean }
// Marca/desmarca transações como conferidas na fatura (conciliação manual)
const setReconciled = async (req, res) => {
  try {
    const userId = req.user.id;
    const { ids, reconciled } = req.body || {};
    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: "Informe as transações (ids)." });
    }
    const [count] = await Transaction.update(
      { reconciled: !!reconciled },
      { where: { id: { [Op.in]: ids.map(Number) }, userId } }
    );
    res.json({ updated: count });
  } catch (error) {
    console.error("Erro ao conciliar transações:", error);
    res.status(500).json({ error: "Erro ao conciliar transações" });
  }
};

module.exports = {
  setReconciled,
  // CRUD de transações
  createTransaction,
  updateTransaction,
  deleteTransaction,

  // Listagens gerais
  getAllTransactions,
  getTransactionsByMonth,
  getTransactionsByDay,

  // Resumos e previsões
  getTransactionSummary,
  getTransactionsByCardAndMonth,
  getFutureForecastByCard,
  getForecastByCard,
  getMonthlyForecastByCard, // ✅ inclui despesa fixa e parcelas no futuro
};

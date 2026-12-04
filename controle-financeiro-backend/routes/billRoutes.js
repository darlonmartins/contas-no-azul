const express = require('express');
const router = express.Router();
const billController = require('../controllers/billController');

router.get('/',                   billController.getAll);
router.post('/',                  billController.create);
router.post('/copy-month',        billController.copyMonth);
router.put('/:id',                billController.update);
router.patch('/:id/toggle-paid',  billController.togglePaid);
router.post('/:id/pay',           billController.pay);
router.post('/:id/unpay',         billController.unpay);
router.delete('/:id',             billController.remove);

module.exports = router;

import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.js';
import { recordTransactionWithStockDeduction } from '../services/transaction.service.js';

const parsePositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

// POST /api/v1/transactions
export const createTransaction = async (req, res, next) => {
  try {
    const result = await recordTransactionWithStockDeduction(req.body);

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Transaksi berhasil dicatat dan sisa stok barang telah diperbarui.',
      data: result,
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/v1/transactions?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD&payment_method=&limit=20&offset=0
export const getTransactions = async (req, res, next) => {
  try {
    const { start_date, end_date, payment_method } = req.query;
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);

    const conditions = [];
    const params = [];

    if (start_date) {
      params.push(start_date);
      conditions.push(`(t.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $${params.length}::date`);
    }

    if (end_date) {
      params.push(end_date);
      conditions.push(`(t.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $${params.length}::date`);
    }

    if (payment_method) {
      params.push(payment_method);
      conditions.push(`t.payment_method = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM transactions t ${whereClause}`,
      params
    );

    const dataParams = [...params, limit, offset];
    const listQuery = `
      SELECT
        t.id, t.invoice_number, t.total_amount, t.payment_method,
        t.amount_paid, t.change_amount, t.input_source, t.notes, t.created_at,
        COUNT(ti.id)::int AS item_count,
        COALESCE(SUM(ti.quantity), 0)::int AS total_quantity
      FROM transactions t
      LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
      ${whereClause}
      GROUP BY t.id
      ORDER BY t.created_at DESC
      LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}
    `;

    const result = await pool.query(listQuery, dataParams);

    return sendSuccess(res, {
      message: 'Riwayat transaksi berhasil diambil.',
      data: {
        total_records: countResult.rows[0].total,
        limit,
        offset,
        transactions: result.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/v1/transactions/:id
export const getTransactionById = async (req, res, next) => {
  try {
    const transactionId = parsePositiveInt(req.params.id);
    if (!transactionId) {
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INVALID_TRANSACTION_ID',
        message: 'ID transaksi harus berupa bilangan bulat positif.',
      });
    }

    const txResult = await pool.query('SELECT * FROM transactions WHERE id = $1', [transactionId]);

    if (txResult.rowCount === 0) {
      return sendError(res, {
        statusCode: 404,
        errorCode: 'TRANSACTION_NOT_FOUND',
        message: `Transaksi dengan ID ${transactionId} tidak ditemukan.`,
      });
    }

    const itemsResult = await pool.query(
      `SELECT ti.id, ti.product_id, p.sku, ti.product_name, ti.unit_price, ti.quantity, ti.subtotal
       FROM transaction_items ti
       LEFT JOIN products p ON p.id = ti.product_id
       WHERE ti.transaction_id = $1
       ORDER BY ti.id ASC`,
      [transactionId]
    );

    return sendSuccess(res, {
      message: 'Detail transaksi berhasil diambil.',
      data: {
        ...txResult.rows[0],
        items: itemsResult.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};
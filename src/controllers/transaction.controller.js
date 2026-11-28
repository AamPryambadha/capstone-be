import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.js';

const parsePositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const generateInvoiceNumber = () => {
  const wibNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const datePart = wibNow.toISOString().slice(0, 10).replace(/-/g, '');
  const uniquePart = `${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 90)}`;
  return `INV-${datePart}-${uniquePart}`;
};

// POST /api/v1/transactions
export const createTransaction = async (req, res, next) => {
  const { payment_method, input_source, amount_paid, notes, items } = req.body;

  // Gabungkan kuantitas jika ada product_id yang dikirim lebih dari sekali
  const mergedItemsMap = new Map();
  for (const item of items) {
    mergedItemsMap.set(
      item.product_id,
      (mergedItemsMap.get(item.product_id) || 0) + item.quantity
    );
  }

  // Urutkan ID secara ascending saat locking untuk mencegah deadlock
  const sortedProductIds = [...mergedItemsMap.keys()].sort((a, b) => a - b);

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // 1. Kunci baris produk terkait & ambil data harga/stok terbaru
    const productsResult = await client.query(
      `SELECT id, sku, name, unit, buy_price, sell_price, stock
       FROM products
       WHERE id = ANY($1::int[])
       ORDER BY id ASC
       FOR UPDATE`,
      [sortedProductIds]
    );

    const productMap = new Map(productsResult.rows.map((p) => [p.id, p]));

    // 2. Pastikan seluruh product_id ditemukan
    const missingIds = sortedProductIds.filter((id) => !productMap.has(id));
    if (missingIds.length > 0) {
      await client.query('ROLLBACK');
      return sendError(res, {
        statusCode: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: 'Sebagian produk dalam transaksi tidak ditemukan.',
        details: missingIds.map((id) => ({
          field: 'items',
          message: `Produk dengan ID ${id} tidak terdaftar.`,
        })),
      });
    }

    // 3. Cek kecukupan stok dan hitung subtotal di server
    const stockErrors = [];
    const preparedItems = [];
    let totalAmount = 0;

    for (const productId of sortedProductIds) {
      const product = productMap.get(productId);
      const quantity = mergedItemsMap.get(productId);

      if (product.stock < quantity) {
        stockErrors.push({
          field: 'items',
          product_id: product.id,
          product_name: product.name,
          requested_quantity: quantity,
          available_stock: product.stock,
          message: `Stok '${product.name}' tidak mencukupi (tersedia: ${product.stock}, diminta: ${quantity}).`,
        });
        continue;
      }

      const subtotal = product.sell_price * quantity;
      totalAmount += subtotal;

      preparedItems.push({
        product,
        quantity,
        subtotal,
      });
    }

    if (stockErrors.length > 0) {
      await client.query('ROLLBACK');
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INSUFFICIENT_STOCK',
        message: 'Transaksi dibatalkan karena stok produk tidak mencukupi.',
        details: stockErrors,
      });
    }

    // 4. Validasi nominal pembayaran
    const finalAmountPaid = payment_method === 'cash' ? amount_paid : totalAmount;
    if (finalAmountPaid < totalAmount) {
      await client.query('ROLLBACK');
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INSUFFICIENT_PAYMENT',
        message: 'Nominal pembayaran kurang dari total belanja.',
        details: [
          {
            field: 'amount_paid',
            total_amount: totalAmount,
            amount_paid: finalAmountPaid,
            shortfall: totalAmount - finalAmountPaid,
            message: `Total belanja Rp ${totalAmount.toLocaleString('id-ID')}, nominal dibayar hanya Rp ${finalAmountPaid.toLocaleString('id-ID')}.`,
          },
        ],
      });
    }

    const changeAmount = finalAmountPaid - totalAmount;
    const invoiceNumber = generateInvoiceNumber();

    // 5. Simpan header transaksi
    const txResult = await client.query(
      `INSERT INTO transactions
         (invoice_number, total_amount, payment_method, amount_paid, change_amount, input_source, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [invoiceNumber, totalAmount, payment_method, finalAmountPaid, changeAmount, input_source, notes || null]
    );

    const transaction = txResult.rows[0];
    const savedItems = [];

    // 6. Simpan detail item, potong stok, dan catat ke inventory_logs
    for (const entry of preparedItems) {
      const { product, quantity, subtotal } = entry;
      const newStock = product.stock - quantity;

      const itemResult = await client.query(
        `INSERT INTO transaction_items
           (transaction_id, product_id, product_name, buy_price, unit_price, quantity, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, product_id, product_name, unit_price, quantity, subtotal`,
        [transaction.id, product.id, product.name, product.buy_price, product.sell_price, quantity, subtotal]
      );

      await client.query(
        'UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2',
        [newStock, product.id]
      );

      await client.query(
        `INSERT INTO inventory_logs
           (product_id, change_type, quantity_change, previous_stock, new_stock, notes)
         VALUES ($1, 'sale', $2, $3, $4, $5)`,
        [product.id, -quantity, product.stock, newStock, `Penjualan ${invoiceNumber}`]
      );

      savedItems.push({
        ...itemResult.rows[0],
        remaining_stock: newStock,
      });
    }

    await client.query('COMMIT');

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Transaksi kasir berhasil dicatat dan stok telah diperbarui.',
      data: {
        ...transaction,
        items: savedItems,
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    return next(error);
  } finally {
    client.release();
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
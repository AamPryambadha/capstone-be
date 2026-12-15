import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.js';

const parsePositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const PRODUCT_WITH_PREDICTION_SELECT = `
  SELECT
    p.id, p.sku, p.name, p.category, p.unit, p.buy_price, p.sell_price, p.stock, p.min_stock,
    (p.stock <= p.min_stock) AS is_low_stock,
    rr.predicted_units_7d,
    rr.recommended_restock_qty_7d,
    rr.suggested_min_stock,
    rr.restock_priority,
    rr.updated_at AS prediction_updated_at,
    p.created_at, p.updated_at
  FROM products p
  LEFT JOIN restock_recommendations rr ON rr.sku = p.sku
`;

// GET /api/v1/products?search=&category=&low_stock=true
export const getProducts = async (req, res, next) => {
  try {
    const { search, category, low_stock } = req.query;
    const conditions = [];
    const params = [];

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(p.name ILIKE $${params.length} OR p.sku ILIKE $${params.length})`);
    }

    if (category && category.trim()) {
      params.push(category.trim());
      conditions.push(`LOWER(p.category) = LOWER($${params.length})`);
    }

    if (low_stock === 'true') {
      conditions.push('p.stock <= p.min_stock');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      ${PRODUCT_WITH_PREDICTION_SELECT}
      ${whereClause}
      ORDER BY p.name ASC
    `;

    const result = await pool.query(query, params);

    return sendSuccess(res, {
      message: 'Daftar produk berhasil diambil.',
      data: {
        total_items: result.rowCount,
        products: result.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/v1/products/:id
export const getProductById = async (req, res, next) => {
  try {
    const productId = parsePositiveInt(req.params.id);
    if (!productId) {
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INVALID_PRODUCT_ID',
        message: 'ID produk harus berupa bilangan bulat positif.',
      });
    }

    const result = await pool.query(
      `${PRODUCT_WITH_PREDICTION_SELECT}
       WHERE p.id = $1`,
      [productId]
    );

    if (result.rowCount === 0) {
      return sendError(res, {
        statusCode: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: `Produk dengan ID ${productId} tidak ditemukan.`,
      });
    }

    return sendSuccess(res, {
      message: 'Detail produk berhasil diambil.',
      data: result.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

// GET /api/v1/products/:id/stock-logs
export const getProductStockLogs = async (req, res, next) => {
  try {
    const productId = parsePositiveInt(req.params.id);
    if (!productId) {
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INVALID_PRODUCT_ID',
        message: 'ID produk harus berupa bilangan bulat positif.',
      });
    }

    const productCheck = await pool.query(
      'SELECT id, sku, name, stock, min_stock FROM products WHERE id = $1',
      [productId]
    );

    if (productCheck.rowCount === 0) {
      return sendError(res, {
        statusCode: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: `Produk dengan ID ${productId} tidak ditemukan.`,
      });
    }

    const logsResult = await pool.query(
      `SELECT id, change_type, quantity_change, previous_stock, new_stock, notes, created_at
       FROM inventory_logs
       WHERE product_id = $1
       ORDER BY created_at DESC, id DESC
       LIMIT 50`,
      [productId]
    );

    return sendSuccess(res, {
      message: 'Riwayat mutasi stok produk berhasil diambil.',
      data: {
        product: productCheck.rows[0],
        logs: logsResult.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// POST /api/v1/products
export const createProduct = async (req, res, next) => {
  try {
    const { sku, name, category, unit, buy_price, sell_price, stock, min_stock } = req.body;

    const result = await pool.query(
      `INSERT INTO products (sku, name, category, unit, buy_price, sell_price, stock, min_stock)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, sku, name, category, unit, buy_price, sell_price, stock, min_stock,
                 (stock <= min_stock) AS is_low_stock,
                 NULL::INTEGER AS predicted_units_7d,
                 NULL::INTEGER AS recommended_restock_qty_7d,
                 NULL::INTEGER AS suggested_min_stock,
                 NULL::VARCHAR AS restock_priority,
                 NULL::TIMESTAMPTZ AS prediction_updated_at,
                 created_at, updated_at`,
      [sku, name, category, unit, buy_price, sell_price, stock, min_stock]
    );

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Produk baru berhasil ditambahkan.',
      data: result.rows[0],
    });
  } catch (error) {
    if (error.code === '23505') {
      return sendError(res, {
        statusCode: 409,
        errorCode: 'DUPLICATE_SKU',
        message: `SKU '${req.body.sku}' sudah terdaftar di sistem.`,
      });
    }
    return next(error);
  }
};

// PUT /api/v1/products/:id
export const updateProduct = async (req, res, next) => {
  try {
    const productId = parsePositiveInt(req.params.id);
    if (!productId) {
      return sendError(res, {
        statusCode: 400,
        errorCode: 'INVALID_PRODUCT_ID',
        message: 'ID produk harus berupa bilangan bulat positif.',
      });
    }

    const entries = Object.entries(req.body);
    const setClauses = entries.map(([key], idx) => `${key} = $${idx + 1}`);
    const values = entries.map(([, val]) => val);

    setClauses.push('updated_at = NOW()');
    values.push(productId);

    const updateResult = await pool.query(
      `UPDATE products
       SET ${setClauses.join(', ')}
       WHERE id = $${values.length}
       RETURNING id`,
      values
    );

    if (updateResult.rowCount === 0) {
      return sendError(res, {
        statusCode: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: `Produk dengan ID ${productId} tidak ditemukan.`,
      });
    }

    const enriched = await pool.query(
      `${PRODUCT_WITH_PREDICTION_SELECT}
       WHERE p.id = $1`,
      [productId]
    );

    return sendSuccess(res, {
      message: 'Data produk berhasil diperbarui.',
      data: enriched.rows[0],
    });
  } catch (error) {
    if (error.code === '23505') {
      return sendError(res, {
        statusCode: 409,
        errorCode: 'DUPLICATE_SKU',
        message: `SKU '${req.body.sku}' sudah digunakan produk lain.`,
      });
    }
    return next(error);
  }
};

// PATCH /api/v1/products/:id/restock
export const restockProduct = async (req, res, next) => {
  const productId = parsePositiveInt(req.params.id);
  if (!productId) {
    return sendError(res, {
      statusCode: 400,
      errorCode: 'INVALID_PRODUCT_ID',
      message: 'ID produk harus berupa bilangan bulat positif.',
    });
  }

  const { quantity_added, notes } = req.body;
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const existing = await client.query(
      'SELECT id, sku, name, stock FROM products WHERE id = $1 FOR UPDATE',
      [productId]
    );

    if (existing.rowCount === 0) {
      await client.query('ROLLBACK');
      return sendError(res, {
        statusCode: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: `Produk dengan ID ${productId} tidak ditemukan.`,
      });
    }

    const previousStock = existing.rows[0].stock;
    const newStock = previousStock + quantity_added;

    await client.query(
      `UPDATE products
       SET stock = $1, updated_at = NOW()
       WHERE id = $2`,
      [newStock, productId]
    );

    await client.query(
      `INSERT INTO inventory_logs (product_id, change_type, quantity_change, previous_stock, new_stock, notes)
       VALUES ($1, 'restock', $2, $3, $4, $5)`,
      [productId, quantity_added, previousStock, newStock, notes || null]
    );

    const enriched = await client.query(
      `${PRODUCT_WITH_PREDICTION_SELECT}
       WHERE p.id = $1`,
      [productId]
    );

    await client.query('COMMIT');

    return sendSuccess(res, {
      message: `Stok '${enriched.rows[0].name}' berhasil ditambah sebanyak ${quantity_added}.`,
      data: {
        product: enriched.rows[0],
        restock_summary: {
          previous_stock: previousStock,
          quantity_added,
          new_stock: newStock,
          notes: notes || null,
        },
      },
    });
  } catch (error) {
    await client.query('ROLLBACK');
    return next(error);
  } finally {
    client.release();
  }
};
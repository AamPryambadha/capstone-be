import pool from '../config/database.js';
import { sendSuccess, sendError } from '../utils/response.js';

const parsePositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

// GET /api/v1/products?search=&category=&low_stock=true
export const getProducts = async (req, res, next) => {
  try {
    const { search, category, low_stock } = req.query;
    const conditions = [];
    const params = [];

    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      conditions.push(`(name ILIKE $${params.length} OR sku ILIKE $${params.length})`);
    }

    if (category && category.trim()) {
      params.push(category.trim());
      conditions.push(`LOWER(category) = LOWER($${params.length})`);
    }

    if (low_stock === 'true') {
      conditions.push('stock <= min_stock');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `
      SELECT
        id, sku, name, category, unit, buy_price, sell_price, stock, min_stock,
        (stock <= min_stock) AS is_low_stock,
        created_at, updated_at
      FROM products
      ${whereClause}
      ORDER BY name ASC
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
      `SELECT
        id, sku, name, category, unit, buy_price, sell_price, stock, min_stock,
        (stock <= min_stock) AS is_low_stock,
        created_at, updated_at
      FROM products
      WHERE id = $1`,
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
                 (stock <= min_stock) AS is_low_stock, created_at, updated_at`,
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

    const query = `
      UPDATE products
      SET ${setClauses.join(', ')}
      WHERE id = $${values.length}
      RETURNING id, sku, name, category, unit, buy_price, sell_price, stock, min_stock,
                (stock <= min_stock) AS is_low_stock, created_at, updated_at
    `;

    const result = await pool.query(query, values);

    if (result.rowCount === 0) {
      return sendError(res, {
        statusCode: 404,
        errorCode: 'PRODUCT_NOT_FOUND',
        message: `Produk dengan ID ${productId} tidak ditemukan.`,
      });
    }

    return sendSuccess(res, {
      message: 'Data produk berhasil diperbarui.',
      data: result.rows[0],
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

    const updated = await client.query(
      `UPDATE products
       SET stock = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, sku, name, category, unit, buy_price, sell_price, stock, min_stock,
                 (stock <= min_stock) AS is_low_stock, updated_at`,
      [newStock, productId]
    );

    await client.query(
      `INSERT INTO inventory_logs (product_id, change_type, quantity_change, previous_stock, new_stock, notes)
       VALUES ($1, 'restock', $2, $3, $4, $5)`,
      [productId, quantity_added, previousStock, newStock, notes || null]
    );

    await client.query('COMMIT');

    return sendSuccess(res, {
      message: `Stok '${updated.rows[0].name}' berhasil ditambah sebanyak ${quantity_added}.`,
      data: {
        product: updated.rows[0],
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
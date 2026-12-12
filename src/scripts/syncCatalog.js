import 'dotenv/config';
import pool from '../config/database.js';

const MASTER_PRODUCTS = [
  { sku: 'P0001', name: 'Philip LED 3W', category: 'Lampu', unit: 'pcs', buy_price: 22150, sell_price: 32500, stock: 223, min_stock: 80 },
  { sku: 'P0002', name: 'Philip ESSENTIAL 14W', category: 'Lampu', unit: 'pcs', buy_price: 42200, sell_price: 65000, stock: 217, min_stock: 80 },
  { sku: 'P0003', name: 'SMD T LED 5W', category: 'Lampu', unit: 'pcs', buy_price: 3400, sell_price: 7000, stock: 69, min_stock: 80 },
  { sku: 'P0004', name: 'Elektra Clear 5W', category: 'Lampu', unit: 'pcs', buy_price: 3400, sell_price: 6000, stock: 338, min_stock: 80 },
  { sku: 'P0005', name: 'LUBY LED 30W', category: 'Lampu', unit: 'pcs', buy_price: 63000, sell_price: 85000, stock: 471, min_stock: 80 },
  { sku: 'P0006', name: 'GA 2 x 0.75', category: 'Kabel', unit: 'meter', buy_price: 2700, sell_price: 5000, stock: 305, min_stock: 80 },
  { sku: 'P0007', name: 'SUPREME 2 x 1.5', category: 'Kabel', unit: 'meter', buy_price: 12800, sell_price: 16500, stock: 256, min_stock: 80 },
  { sku: 'P0008', name: 'Bright-G Saklar Tanam 1', category: 'Saklar', unit: 'pcs', buy_price: 6500, sell_price: 10000, stock: 315, min_stock: 80 },
  { sku: 'P0009', name: 'Meiko Saklar Gantung', category: 'Saklar', unit: 'pcs', buy_price: 4500, sell_price: 8000, stock: 167, min_stock: 80 },
  { sku: 'P0010', name: 'Bright-G MCB 2A', category: 'MCB', unit: 'pcs', buy_price: 20000, sell_price: 25000, stock: 167, min_stock: 80 },
  { sku: 'P0011', name: 'Solder Kenmaster', category: 'Solder', unit: 'pcs', buy_price: 12500, sell_price: 18000, stock: 449, min_stock: 80 },
  { sku: 'P0012', name: 'ABC Baterai A2', category: 'Baterai', unit: 'pcs', buy_price: 2000, sell_price: 3500, stock: 213, min_stock: 80 },
  { sku: 'P0013', name: 'Alkaline Baterai A2', category: 'Baterai', unit: 'pcs', buy_price: 5000, sell_price: 7500, stock: 356, min_stock: 80 },
  { sku: 'P0014', name: 'Cahaya 2L + Kabel', category: 'Stop Kontak', unit: 'pcs', buy_price: 20000, sell_price: 25000, stock: 293, min_stock: 80 },
  { sku: 'P0015', name: 'Morgen Terninal 1L', category: 'Stop Kontak', unit: 'pcs', buy_price: 9000, sell_price: 12500, stock: 356, min_stock: 80 },
  { sku: 'P0016', name: 'Broco Bulat (Arde)', category: 'Steker', unit: 'pcs', buy_price: 10000, sell_price: 15000, stock: 74, min_stock: 80 },
  { sku: 'P0017', name: 'Morgen Arde', category: 'Steker', unit: 'pcs', buy_price: 5000, sell_price: 8000, stock: 282, min_stock: 80 },
  { sku: 'P0018', name: 'Aoki Antenna Digital', category: 'Antenna', unit: 'pcs', buy_price: 125000, sell_price: 150000, stock: 191, min_stock: 80 },
  { sku: 'P0019', name: 'Broco Plafon', category: 'Fitting Lampu', unit: 'pcs', buy_price: 10000, sell_price: 15000, stock: 149, min_stock: 80 },
  { sku: 'P0020', name: 'Remote Joker Multi', category: 'Remote', unit: 'pcs', buy_price: 25000, sell_price: 35000, stock: 242, min_stock: 80 },
];

const syncCatalog = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const item of MASTER_PRODUCTS) {
      await client.query(
        `INSERT INTO products (sku, name, category, unit, buy_price, sell_price, stock, min_stock)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (sku) DO UPDATE SET
           name = EXCLUDED.name,
           category = EXCLUDED.category,
           unit = EXCLUDED.unit,
           buy_price = EXCLUDED.buy_price,
           sell_price = EXCLUDED.sell_price,
           stock = EXCLUDED.stock,
           min_stock = EXCLUDED.min_stock`,
        [
          item.sku,
          item.name,
          item.category,
          item.unit,
          item.buy_price,
          item.sell_price,
          item.stock,
          item.min_stock,
        ]
      );
    }
    await client.query('COMMIT');
    console.log(`[SYNC] Berhasil menyinkronkan ${MASTER_PRODUCTS.length} produk katalog resmi.`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[SYNC ERROR]', err.message);
  } finally {
    client.release();
    await pool.end();
  }
};

syncCatalog();
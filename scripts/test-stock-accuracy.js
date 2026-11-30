const BASE_URL = 'http://localhost:5000/api/v1';

const request = async (path, options = {}) => {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json();
  return { status: res.status, body };
};

const runTests = async () => {
  const testSku = `TEST-STOK-${Date.now()}`;
  console.log('1. Membuat produk uji dengan stok awal 10...');

  const created = await request('/products', {
    method: 'POST',
    body: JSON.stringify({
      sku: testSku,
      name: 'Saklar Broco Uji Otomatis',
      category: 'Saklar',
      unit: 'pcs',
      buy_price: 12000,
      sell_price: 18000,
      stock: 10,
      min_stock: 5,
    }),
  });

  if (created.status !== 201) {
    throw new Error(`Gagal membuat produk uji: ${JSON.stringify(created.body)}`);
  }

  const productId = created.body.data.id;
  console.log(`   OK -> ID Produk: ${productId}, Stok awal: ${created.body.data.stock}`);

  console.log('\n2. Menjalankan transaksi normal (beli 3 pcs)...');
  const tx1 = await request('/transactions', {
    method: 'POST',
    body: JSON.stringify({
      payment_method: 'cash',
      amount_paid: 60000,
      items: [{ product_id: productId, quantity: 3 }],
    }),
  });

  if (tx1.status !== 201 || tx1.body.data.items[0].remaining_stock !== 7) {
    throw new Error(`Pengurangan stok transaksi 1 tidak akurat: ${JSON.stringify(tx1.body)}`);
  }
  console.log(`   OK -> Invoice: ${tx1.body.data.invoice_number}, Sisa stok: 7`);

  console.log('\n3. Simulasi 2 transaksi bersamaan (masing-masing beli 5 pcs saat sisa stok 7)...');
  const [concurrentA, concurrentB] = await Promise.all([
    request('/transactions', {
      method: 'POST',
      body: JSON.stringify({
        payment_method: 'qris',
        items: [{ product_id: productId, quantity: 5 }],
      }),
    }),
    request('/transactions', {
      method: 'POST',
      body: JSON.stringify({
        payment_method: 'qris',
        items: [{ product_id: productId, quantity: 5 }],
      }),
    }),
  ]);

  const statuses = [concurrentA.status, concurrentB.status].sort();
  if (statuses[0] !== 201 || statuses[1] !== 400) {
    throw new Error(`Race condition terdeteksi! Status hasil: ${JSON.stringify(statuses)}`);
  }
  console.log('   OK -> Tepat 1 transaksi berhasil (201) dan 1 ditolak karena stok kurang (400)');

  console.log('\n4. Memverifikasi sisa stok aktual dan log mutasi di database...');
  const finalProduct = await request(`/products/${productId}`);
  const logs = await request(`/products/${productId}/stock-logs`);

  const actualStock = finalProduct.body.data.stock;
  const isLowStock = finalProduct.body.data.is_low_stock;
  const logCount = logs.body.data.logs.length;

  if (actualStock !== 2 || !isLowStock || logCount !== 2) {
    throw new Error(
      `Verifikasi gagal -> stock: ${actualStock}, is_low_stock: ${isLowStock}, logs: ${logCount}`
    );
  }

  console.log(`   OK -> Sisa stok persisten: ${actualStock} (is_low_stock: ${isLowStock})`);
  console.log(`   OK -> Jumlah riwayat mutasi tercatat: ${logCount} entri`);
  console.log('\nSEMUA PENGUJIAN AKURASI STOK LULUS 100%.');
};

runTests().catch((err) => {
  console.error('\nPENGUJIAN GAGAL:', err.message);
  process.exit(1);
});
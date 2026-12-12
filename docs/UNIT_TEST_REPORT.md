# Laporan Uji Unit Backend — Toko Listrik Bina Harja (A26-CS300)

## 1. Informasi Umum & Lingkungan Pengujian

| Parameter | Keterangan |
|---|---|
| **Repositori** | `capstone-be` (POS Backend — Toko Listrik Bina Harja) |
| **Tech Stack** | Node.js (ESM), Express.js v5, PostgreSQL (`pg`), Joi, Axios |
| **Framework Pengujian** | Vitest `v5.1.2` + Supertest |
| **Strategi Isolasi** | *Mocking* terisolasi untuk koneksi PostgreSQL (`pg`) dan jaringan HTTP eksternal (`axios`) |
| **Tanggal Eksekusi** | 13 Desember 2026 (00:40 WIB) |
| **Perintah Eksekusi** | `npm test` (`vitest run`) |
| **Hasil Akhir** | **7/7 File Lulus — 40/40 Kasus Uji Lulus (100% PASS)** |
| **Total Durasi** | `541ms` |

---

## 2. Ringkasan Hasil Pengujian

| No | File Uji | Lapisan / Modul | Jumlah Kasus | Durasi | Status |
|---|---|---|---|---|---|
| 1 | `tests/unit/ai.validation.test.js` | Validasi Joi — Endpoint AI | 4 | 8ms | PASS |
| 2 | `tests/unit/pos.validation.test.js` | Validasi Joi — Produk & Transaksi POS | 6 | 8ms | PASS |
| 3 | `tests/unit/ds.service.test.js` | Service Integrasi Data Science (Streamlit) | 5 | 10ms | PASS |
| 4 | `tests/unit/ai.service.test.js` | Service Integrasi Gen AI (FastAPI) | 5 | 11ms | PASS |
| 5 | `tests/unit/product.controller.test.js` | Controller Produk & Restok ACID | 7 | 67ms | PASS |
| 6 | `tests/unit/transaction.controller.test.js` | Controller Transaksi Kasir ACID | 7 | 83ms | PASS |
| 7 | `tests/unit/api.routes.test.js` | Kontrak HTTP Endpoint Terpadu (`/api/v1`) | 6 | 70ms | PASS |
| **Total** | **7 File Uji** | **Seluruh Lapisan Inti Backend** | **40** | **541ms** | **100% PASS** |

---

## 3. Rincian Skenario Pengujian per Modul

### A. Lapisan Validasi Input (`src/validations/`)
1. **`tests/unit/ai.validation.test.js` (4 Kasus — PASS)**
   - Menerima payload `parse-transaction` valid beserta `store_context`.
   - Menolak `parse-transaction` jika `raw_text` kosong atau tidak dikirim.
   - Menerima pertanyaan katalog valid dan menolak string kosong pada `ask-catalog`.
   - Menerima ulasan valid dan menolak teks kurang dari 2 karakter pada `analyze-sentiment`.

2. **`tests/unit/pos.validation.test.js` (6 Kasus — PASS)**
   - `createProductSchema`: menerima payload valid, menormalisasi SKU ke huruf kapital (*uppercase*), serta menerapkan nilai default (`unit: 'pcs'`, `min_stock: 5`).
   - `createProductSchema`: menolak SKU terlalu pendek (< 3 karakter), harga jual `0`, dan stok negatif.
   - `updateProductSchema`: menolak objek kosong dan menerima pembaruan parsial.
   - `restockProductSchema`: menolak `quantity_added < 1` dan menerima payload restok valid dengan catatan opsional.
   - `createTransactionSchema`: mewajibkan `amount_paid` khusus untuk metode `cash`, namun menjadikannya opsional untuk `qris`/`transfer` dengan default `input_source: 'manual'`.
   - `createTransactionSchema`: menolak metode pembayaran di luar daftar (`cash`, `qris`, `transfer`) dan daftar `items` kosong.

---

### B. Lapisan Service Integrasi (`src/services/`)
3. **`tests/unit/ds.service.test.js` (5 Kasus — PASS)**
   - Mengembalikan `configured: false` tanpa memanggil jaringan jika `DS_DASHBOARD_URL` belum dikonfigurasi.
   - Memverifikasi URL Streamlit Cloud publik (`HTTP 200`) dengan parameter `?embed=true` dan `requires_auth: false`.
   - Mendeteksi `requires_auth: true` beserta pesan peringatan (*warning*) saat Streamlit Cloud merespons redirect autentikasi (`HTTP 303`).
   - Mengarahkan pemeriksaan ke endpoint `/_stcore/health` khusus untuk URL Streamlit lokal (`localhost`/`127.0.0.1`).
   - Mengembalikan `connected: false` beserta pesan error saat server Streamlit *timeout* atau tidak dapat dijangkau.

4. **`tests/unit/ai.service.test.js` (5 Kasus — PASS)**
   - `checkAiServiceHealth`: memverifikasi status `connected: true` dan jumlah katalog termuat dari server FastAPI.
   - `parseTransactionWithAi`: menormalisasi metode pembayaran (`QRIS` → `qris`), menyinkronkan harga & ID produk dengan database lokal, menghitung ulang total, serta menyimpan log dan mengembalikan `meta.log_id`.
   - `parseTransactionWithAi`: menormalisasi pembayaran (`Tunai` → `cash`) dan memunculkan `warning_message` serta `stock_sufficient: false` jika stok lokal tidak mencukupi.
   - Penanganan kegagalan jaringan: melempar `AppError` (`503 AI_SERVICE_UNAVAILABLE`) dengan sinyal `fallback_to_manual: true` sambil tetap mencatat log error ke tabel `ai_extraction_logs`.
   - `askCatalogWithAi` & `analyzeSentimentWithAi`: menyimpan hasil interaksi ke database dan mengembalikan `meta.log_id`.

---

### C. Lapisan Controller Inti POS (`src/controllers/`)
5. **`tests/unit/product.controller.test.js` (7 Kasus — PASS)**
   - `GET /products`: menerapkan filter pencarian (`search`), kategori (`category`), dan stok menipis (`low_stock=true`).
   - `GET /products/:id`: menangani ID tidak valid (`400 INVALID_PRODUCT_ID`), tidak ditemukan (`404 PRODUCT_NOT_FOUND`), dan ditemukan (`200`).
   - `POST /products`: menambahkan produk baru (`201`) dan menangani pelanggaran *unique constraint* PostgreSQL `23505` (`409 DUPLICATE_SKU`).
   - `PUT /products/:id`: memperbarui data produk (`200`) dan mengembalikan `404` jika produk tidak ada.
   - `PATCH /products/:id/restock` (sukses): menjalankan transaksi ACID (`BEGIN` → `SELECT ... FOR UPDATE` → `UPDATE` → `INSERT inventory_logs` → `COMMIT`) dan melepaskan koneksi client.
   - `PATCH /products/:id/restock` (gagal): melakukan `ROLLBACK` dan melepaskan koneksi client jika produk tidak ditemukan (`404`).
   - `GET /products/:id/stock-logs`: mengembalikan detail produk beserta riwayat mutasi stoknya.

6. **`tests/unit/transaction.controller.test.js` (7 Kasus — PASS)**
   - `POST /transactions` (QRIS): menggabungkan `product_id` duplikat, mengunci baris produk secara terurut ascending (`FOR UPDATE`) untuk mencegah *deadlock*, memotong stok, mencatat `inventory_logs`, dan melakukan `COMMIT` (`201`).
   - `POST /transactions` (Cash): menghitung nominal kembalian (`change_amount`) secara akurat di sisi server.
   - `POST /transactions` (produk hilang): melakukan `ROLLBACK` dan mengembalikan `404 PRODUCT_NOT_FOUND`.
   - `POST /transactions` (stok kurang): melakukan `ROLLBACK` dan mengembalikan `400 INSUFFICIENT_STOCK` beserta rincian kuantitas gabungan vs stok tersedia.
   - `POST /transactions` (bayar kurang): melakukan `ROLLBACK` dan mengembalikan `400 INSUFFICIENT_PAYMENT` beserta selisih kekurangan (`shortfall`).
   - `GET /transactions`: menerapkan filter rentang tanggal, metode pembayaran, dan paginasi (`limit`, `offset`).
   - `GET /transactions/:id`: menangani ID tidak valid (`400`), tidak ditemukan (`404`), dan mengembalikan header beserta rincian item transaksi (`200`).

---

### D. Lapisan Routing & Kontrak HTTP (`src/routes/`)
7. **`tests/unit/api.routes.test.js` (6 Kasus — PASS)**
   - `GET /api/v1/health`: mengembalikan `200` saat PostgreSQL terhubung dan `503 DATABASE_CONNECTION_ERROR` saat gagal.
   - `GET /api/v1/health/integrations`: menggabungkan status konektivitas DB, AI Service, dan DS Dashboard dalam satu respons.
   - `POST /api/v1/ai/parse-transaction`: menolak payload kosong di middleware validasi (`400`) dan meneruskan payload valid (`200`).
   - `GET /api/v1/ai/logs`: mengembalikan daftar log terfilter (`status`, `limit`, `offset`).
   - `GET /api/v1/ai/logs/:id`: menangani ID tidak valid (`400`), tidak ditemukan (`404`), dan detail log lengkap dengan `response_payload` (`200`).
   - `GET /api/v1/dashboard/ds-embed`: mengembalikan konfigurasi `iframe_embed` (`200`) saat aktif dan `503 DS_SERVICE_UNAVAILABLE` saat down.

---

## 4. Bukti Eksekusi Terminal

```text
> capstone-be@1.0.0 test
> vitest run

 RUN  v5.1.2 D:/Asah/Capstone/test/capstone-be

 ✓ tests/unit/ds.service.test.js (5 tests) 10ms
 ✓ tests/unit/ai.service.test.js (5 tests) 11ms
 ✓ tests/unit/ai.validation.test.js (4 tests) 8ms
 ✓ tests/unit/pos.validation.test.js (6 tests) 8ms
 ✓ tests/unit/product.controller.test.js (7 tests) 67ms
 ✓ tests/unit/transaction.controller.test.js (7 tests) 83ms
 ✓ tests/unit/api.routes.test.js (6 tests) 70ms

 Test Files  7 passed (7)
      Tests  40 passed (40)
   Start at  00:40:02
   Duration  541ms (import 64%, tests 17%, transform 17%, worker 2%)
```

---

## 5. Kesimpulan

1. **Kualitas Logika Inti Terverifikasi:** Seluruh 40 kasus uji pada lapisan validasi, service integrasi (Gen AI & Data Science), controller POS (Produk & Transaksi ACID), serta routing API lulus 100% secara terisolasi tanpa ketergantungan pada server eksternal.
2. **Keamanan Data & Penanganan Error:** Skenario negatif (*invalid payload*, duplikat SKU, stok tidak mencukupi, pembayaran kurang, dan layanan eksternal *down*) telah ditangani dengan mekanisme `ROLLBACK` ACID, kode status HTTP yang konsisten, serta *fallback* ke input kasir manual.
3. **Kesiapan Integrasi:** Backend `capstone-be` siap dilanjutkan ke tahap *seeding* katalog kanonikal, pengembangan endpoint analitik lanjutan (`/api/v1/dashboard/*`), dan integrasi penuh dengan Frontend.
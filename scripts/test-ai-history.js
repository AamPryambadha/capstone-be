const BASE_URL = 'http://127.0.0.1:5000/api/v1';

const callApi = async (path, options = {}) => {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json();
  return { status: res.status, body };
};

const verifySavedLog = async (logId, expectedStatus, label) => {
  if (!logId) {
    throw new Error(`[${label}] Response tidak mengembalikan meta.log_id`);
  }

  const detail = await callApi(`/ai/logs/${logId}`);
  if (detail.status !== 200) {
    throw new Error(`[${label}] Gagal membaca log ID ${logId}: ${JSON.stringify(detail.body)}`);
  }

  const row = detail.body.data;
  if (row.ai_status !== expectedStatus) {
    throw new Error(`[${label}] ai_status mismatch: dapat '${row.ai_status}', harusnya '${expectedStatus}'`);
  }
  if (!row.response_payload || typeof row.response_payload !== 'object') {
    throw new Error(`[${label}] Kolom response_payload JSONB kosong pada log ID ${logId}`);
  }

  console.log(
    `   OK -> [${label}] Tersimpan di DB (id=${row.id}, status=${row.ai_status}, fallback=${row.fallback_to_manual}, ${row.response_time_ms}ms)`
  );
};

const run = async () => {
  const before = await callApi('/ai/logs?limit=1');
  const initialCount = before.body.data.total_records;
  console.log(`Jumlah log AI awal di PostgreSQL: ${initialCount}\n`);

  const scenarios = [
    {
      label: 'Parse Transaksi Lengkap',
      path: '/ai/parse-transaction',
      payload: { raw_text: 'jual 2 Philip LED 3W dan 5 Broco Plafon, bayar QRIS' },
      expectedStatus: 'parsed',
    },
    {
      label: 'Parse Transaksi Tidak Lengkap',
      path: '/ai/parse-transaction',
      payload: { raw_text: 'beli saklar tanam bayar tunai' },
      expectedStatus: 'incomplete',
    },
    {
      label: 'Parse Di Luar Konteks (Guardrail)',
      path: '/ai/parse-transaction',
      payload: { raw_text: 'bagaimana cara membuat nasi goreng spesial?' },
      expectedStatus: 'out_of_scope',
    },
    {
      label: 'Asisten Tanya Katalog',
      path: '/ai/ask-catalog',
      payload: { question: 'berapa harga lampu LED Philip?' },
      expectedStatus: 'answered',
    },
    {
      label: 'Analisis Sentimen Pelanggan',
      path: '/ai/analyze-sentiment',
      payload: { review_text: 'Lampu LED terang banget dan pelayanan kasir ramah' },
      expectedStatus: 'analyzed',
    },
  ];

  console.log('Menjalankan 5 skenario interaksi AI dan memverifikasi persistensi DB...');
  for (const s of scenarios) {
    const res = await callApi(s.path, {
      method: 'POST',
      body: JSON.stringify(s.payload),
    });

    if (res.status !== 200) {
      throw new Error(`[${s.label}] HTTP ${res.status}: ${JSON.stringify(res.body)}`);
    }

    const logId = res.body.data?.meta?.log_id;
    await verifySavedLog(logId, s.expectedStatus, s.label);
  }

  const after = await callApi('/ai/logs?limit=1');
  const finalCount = after.body.data.total_records;
  const added = finalCount - initialCount;

  if (added !== scenarios.length) {
    throw new Error(`Jumlah penambahan log tidak sesuai: bertambah ${added}, harusnya ${scenarios.length}`);
  }

  const oosFiltered = await callApi('/ai/logs?status=out_of_scope&limit=5');
  console.log(`\nFilter status=out_of_scope mengembalikan ${oosFiltered.body.data.total_records} record.`);
  console.log(`Total log bertambah tepat +${added} (dari ${initialCount} -> ${finalCount}).`);
  console.log('\nSEMUA PENGUJIAN PENYIMPANAN RIWAYAT AI LULUS 100%.');
};

run().catch((err) => {
  console.error('\nPENGUJIAN GAGAL:', err.message);
  process.exit(1);
});
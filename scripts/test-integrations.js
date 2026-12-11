const BASE_URL = 'http://127.0.0.1:5000/api/v1';

const callApi = async (path, options = {}) => {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json();
  return { status: res.status, body };
};

const run = async () => {
  console.log('1. Cek konektivitas terpadu (DB + AI + DS)...');
  const health = await callApi('/health/integrations');
  console.log(JSON.stringify(health.body.data, null, 2));

  console.log('\n2. Uji Networking Backend -> AI (parse-transaction)...');
  const parsed = await callApi('/ai/parse-transaction', {
    method: 'POST',
    body: JSON.stringify({
      raw_text: 'jual 2 Philip LED 3W dan 5 Broco Plafon, bayar QRIS',
    }),
  });
  console.log(`   Status HTTP: ${parsed.status} | AI Status: ${parsed.body.data?.status}`);
  console.log(`   Payment Normalized: ${parsed.body.data?.data?.payment_method}`);
  console.log(`   Total Amount: ${parsed.body.data?.data?.total_amount}`);

  console.log('\n3. Uji Networking Backend -> AI (ask-catalog)...');
  const qa = await callApi('/ai/ask-catalog', {
    method: 'POST',
    body: JSON.stringify({ question: 'Ada lampu LED apa saja dan berapa harganya?' }),
  });
  console.log(`   Status HTTP: ${qa.status} | Jawaban: ${qa.body.data?.answer}`);

  console.log('\n4. Uji Networking Backend -> DS (Streamlit embed config)...');
  const ds = await callApi('/dashboard/ds-embed');
  console.log(`   Status HTTP: ${ds.status} | Embed URL: ${ds.body.data?.embed_url || ds.body.message}`);

  console.log('\n5. Cek log AI tersimpan di PostgreSQL...');
  const logs = await callApi('/ai/logs?limit=5');
  console.log(`   Total log terbaru: ${logs.body.data?.total_records}`);
};

run().catch((err) => {
  console.error('Uji integrasi gagal:', err.message);
  process.exit(1);
});
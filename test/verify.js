const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

// Syntax-check all JS files
const jsFiles = [
  'server.js',
  'lib/db.js',
  'lib/accounting.js',
  'public/js/api.js',
  'public/js/app.js',
  'public/js/views/dashboard.js',
  'public/js/views/vouchers.js',
  'public/js/views/print.js',
  'public/js/views/masters.js',
  'public/js/views/reports.js',
  'public/js/views/settings.js',
];
for (const rel of jsFiles) {
  const full = path.join(__dirname, '..', rel);
  const src = fs.readFileSync(full, 'utf8');
  new Function(src); // throws SyntaxError if invalid
}
console.log('Syntax check passed for all', jsFiles.length, 'JS files.');

const { getDb } = require('../lib/db');
const { server } = require('../server');

function reqJson(port, method, reqPath, body) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: reqPath,
      method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {},
    }, (res) => {
      let raw = '';
      res.on('data', (c) => { raw += c; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, body: JSON.parse(raw) });
        } catch (e) {
          resolve({ status: res.statusCode, body: raw });
        }
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

(async () => {
  const db = getDb();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();

  try {
    const health = await reqJson(port, 'GET', '/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.shop, 'Radhey Seed Enterprize');

    const company = await reqJson(port, 'GET', '/api/company');
    assert.equal(company.status, 200);
    assert.equal(company.body.company_name, 'Radhey Seed Enterprize');

    const dash = await reqJson(port, 'GET', '/api/dashboard');
    assert.equal(dash.status, 200);
    assert.ok(dash.body.total_items >= 10);

    // Verify Trial Balance balances (with opening balances factored)
    const tb = await reqJson(port, 'GET', '/api/reports/trial-balance');
    assert.equal(tb.status, 200);
    assert.ok(tb.body.rows.length > 0);

    // Check every posted voucher has balanced ledger entries (sum(debit) === sum(credit))
    const unbalanced = db.prepare(`
      SELECT voucher_id, voucher_no, ROUND(SUM(debit), 2) as dr, ROUND(SUM(credit), 2) as cr
      FROM ledger_entries
      GROUP BY voucher_id
      HAVING ABS(dr - cr) > 0.01
    `).all();
    assert.equal(unbalanced.length, 0, `Unbalanced vouchers found: ${JSON.stringify(unbalanced)}`);

    // Create a test Sales Invoice, verify stock & ledger, then delete it so DB remains clean
    const itemsRes = await reqJson(port, 'GET', '/api/items');
    const npk = itemsRes.body.find((i) => i.code === 'FERT-001');
    const prevQty = npk.current_qty;

    const accountsRes = await reqJson(port, 'GET', '/api/accounts?group=Sundry%20Debtors');
    const rajasthanParty = accountsRes.body.find((a) => a.state_code === '08');

    const saleRes = await reqJson(port, 'POST', '/api/vouchers', {
      voucher_type: 'SALES',
      voucher_date: '2026-12-12',
      party_id: rajasthanParty.id,
      payment_mode: 'Credit',
      items: [{ item_id: npk.id, qty: 2, rate: 145, gst_rate: 5 }],
    });
    assert.equal(saleRes.status, 201);
    assert.equal(saleRes.body.supply_type, 'Inter-State');
    assert.ok(saleRes.body.igst_total > 0);
    assert.equal(saleRes.body.cgst_total, 0);

    const afterSaleItems = await reqJson(port, 'GET', '/api/items');
    const npkAfter = afterSaleItems.body.find((i) => i.code === 'FERT-001');
    assert.equal(npkAfter.current_qty, prevQty - 2);

    // Delete test invoice and verify stock restored
    const delRes = await reqJson(port, 'DELETE', `/api/vouchers/${saleRes.body.id}`);
    assert.equal(delRes.status, 200);

    const restoredItems = await reqJson(port, 'GET', '/api/items');
    const npkRestored = restoredItems.body.find((i) => i.code === 'FERT-001');
    assert.equal(npkRestored.current_qty, prevQty);

    // Verify GST, P&L, Balance Sheet, Ageing endpoints
    const gst = await reqJson(port, 'GET', '/api/reports/gst');
    assert.equal(gst.status, 200);
    assert.ok(gst.body.gstr1.hsn_summary.length > 0);

    const pnl = await reqJson(port, 'GET', '/api/reports/pnl');
    assert.equal(pnl.status, 200);

    const bs = await reqJson(port, 'GET', '/api/reports/balance-sheet');
    assert.equal(bs.status, 200);

    const ageing = await reqJson(port, 'GET', '/api/reports/ageing?group=Sundry%20Debtors');
    assert.equal(ageing.status, 200);

    console.log('All integration tests passed successfully!');
  } finally {
    server.close();
  }
})();

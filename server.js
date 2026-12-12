const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { getDb, seedSystemAccounts, seedIfEmpty } = require('./lib/db');
const acc = require('./lib/accounting');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');

function checkBasicAuth(req, res, pathname) {
  const expectedPass = process.env.APP_PASSWORD;
  if (!expectedPass || pathname === '/api/health') return true;
  const expectedUser = process.env.APP_USER || 'admin';
  const header = req.headers.authorization || '';
  if (header.startsWith('Basic ')) {
    const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
    const sep = decoded.indexOf(':');
    if (sep !== -1) {
      const user = decoded.slice(0, sep);
      const pass = decoded.slice(sep + 1);
      const uOk = user.length === expectedUser.length &&
        crypto.timingSafeEqual(Buffer.from(user), Buffer.from(expectedUser));
      const pOk = pass.length === expectedPass.length &&
        crypto.timingSafeEqual(Buffer.from(pass), Buffer.from(expectedPass));
      if (uOk && pOk) return true;
    }
  }
  res.writeHead(401, {
    'WWW-Authenticate': 'Basic realm="Radhey Seed Enterprize Billing"',
    'Content-Type': 'text/plain; charset=utf-8',
  });
  res.end('Authentication required');
  return false;
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const safePath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      // Fallback to index.html for SPA routes
      fs.readFile(path.join(PUBLIC_DIR, 'index.html'), (err2, html) => {
        if (err2) {
          res.writeHead(404);
          return res.end('Not Found');
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

function handleApi(req, res, urlObj) {
  const db = getDb();
  const pathname = urlObj.pathname;
  const method = req.method;

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, { ok: true, shop: 'Radhey Seed Enterprize' });
  }

  if (pathname === '/api/company' && method === 'GET') {
    const company = db.prepare('SELECT * FROM company_settings WHERE id = 1').get();
    return sendJson(res, 200, company);
  }

  if (pathname === '/api/company' && method === 'PUT') {
    return readJsonBody(req).then((body) => {
      const fields = [
        'company_name', 'tagline', 'gstin', 'pan', 'seed_license_no',
        'fertilizer_license_no', 'pesticide_license_no', 'state_name', 'state_code',
        'address', 'city', 'pincode', 'phone', 'email', 'bank_name', 'bank_account_no',
        'bank_ifsc', 'bank_branch', 'upi_id', 'invoice_prefix', 'next_invoice_no',
        'purchase_prefix', 'next_purchase_no', 'quotation_prefix', 'next_quotation_no',
        'receipt_prefix', 'next_receipt_no', 'payment_prefix', 'next_payment_no',
        'fy_start', 'fy_end', 'terms'
      ];
      const sets = [];
      const vals = [];
      for (const f of fields) {
        if (body[f] !== undefined) {
          sets.push(`${f} = ?`);
          vals.push(body[f]);
        }
      }
      if (sets.length > 0) {
        db.prepare(`UPDATE company_settings SET ${sets.join(', ')} WHERE id = 1`).run(...vals);
      }
      return sendJson(res, 200, db.prepare('SELECT * FROM company_settings WHERE id = 1').get());
    });
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    return sendJson(res, 200, acc.getDashboardData(db));
  }

  // Accounts / Parties
  if (pathname === '/api/accounts' && method === 'GET') {
    const balances = acc.getAccountBalances(db);
    const group = urlObj.searchParams.get('group');
    const filtered = group ? balances.filter((b) => b.group_name === group) : balances;
    return sendJson(res, 200, filtered);
  }

  if (pathname === '/api/accounts' && method === 'POST') {
    return readJsonBody(req).then((b) => {
      if (!b.name || !b.group_name) return sendJson(res, 400, { error: 'Name and Group are required' });
      const typeMap = {
        'Sundry Debtors': 'asset',
        'Sundry Creditors': 'liability',
        'Cash-in-Hand': 'asset',
        'Bank Accounts': 'asset',
        'Fixed Assets': 'asset',
        'Sales Accounts': 'income',
        'Indirect Incomes': 'income',
        'Purchase Accounts': 'expense',
        'Direct Expenses': 'expense',
        'Indirect Expenses': 'expense',
        'Duties & Taxes': 'liability',
        'Capital Account': 'equity',
      };
      const accountType = b.account_type || typeMap[b.group_name] || 'asset';
      const resInsert = db.prepare(`
        INSERT INTO accounts (
          name, alias, group_name, account_type, gstin, pan, phone, email,
          address, city, state_name, state_code, credit_limit, credit_days,
          opening_balance, opening_type, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        b.name.trim(), b.alias || '', b.group_name, accountType, b.gstin || '', b.pan || '',
        b.phone || '', b.email || '', b.address || '', b.city || '',
        b.state_name || 'Uttar Pradesh', b.state_code || '09',
        Number(b.credit_limit || 0), Number(b.credit_days || 30),
        Number(b.opening_balance || 0), b.opening_type || 'Dr', b.notes || ''
      );
      const created = db.prepare('SELECT * FROM accounts WHERE id = ?').get(resInsert.lastInsertRowid);
      return sendJson(res, 201, created);
    });
  }

  const accountMatch = pathname.match(/^\/api\/accounts\/(\d+)$/);
  if (accountMatch && method === 'PUT') {
    const id = Number(accountMatch[1]);
    return readJsonBody(req).then((b) => {
      db.prepare(`
        UPDATE accounts SET
          name = ?, alias = ?, group_name = ?, gstin = ?, pan = ?, phone = ?, email = ?,
          address = ?, city = ?, state_name = ?, state_code = ?, credit_limit = ?, credit_days = ?,
          opening_balance = ?, opening_type = ?, notes = ?
        WHERE id = ?
      `).run(
        b.name, b.alias || '', b.group_name, b.gstin || '', b.pan || '', b.phone || '', b.email || '',
        b.address || '', b.city || '', b.state_name || 'Uttar Pradesh', b.state_code || '09',
        Number(b.credit_limit || 0), Number(b.credit_days || 30),
        Number(b.opening_balance || 0), b.opening_type || 'Dr', b.notes || '', id
      );
      return sendJson(res, 200, db.prepare('SELECT * FROM accounts WHERE id = ?').get(id));
    });
  }

  if (accountMatch && method === 'DELETE') {
    const id = Number(accountMatch[1]);
    const acct = db.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
    if (!acct) return sendJson(res, 404, { error: 'Account not found' });
    if (acct.is_system) return sendJson(res, 400, { error: 'System accounts cannot be deleted' });
    const used = db.prepare('SELECT COUNT(*) as c FROM ledger_entries WHERE account_id = ?').get(id).c;
    if (used > 0) return sendJson(res, 400, { error: 'Cannot delete account with existing transactions' });
    db.prepare('DELETE FROM accounts WHERE id = ?').run(id);
    return sendJson(res, 200, { deleted: true });
  }

  // Items & Batches
  if (pathname === '/api/items' && method === 'GET') {
    const items = db.prepare(`
      SELECT i.*,
        COALESCE((SELECT SUM(b.qty) FROM batches b WHERE b.item_id = i.id), 0) as current_qty
      FROM items i
      ORDER BY i.name ASC
    `).all();
    const batches = db.prepare("SELECT * FROM batches ORDER BY CASE WHEN expiry_date = '' THEN '9999-12-31' ELSE expiry_date END ASC").all();
    const batchMap = {};
    for (const b of batches) {
      if (!batchMap[b.item_id]) batchMap[b.item_id] = [];
      batchMap[b.item_id].push(b);
    }
    const enriched = items.map((it) => ({ ...it, batches: batchMap[it.id] || [] }));
    return sendJson(res, 200, enriched);
  }

  if (pathname === '/api/items' && method === 'POST') {
    return readJsonBody(req).then((b) => {
      if (!b.name || !b.code) return sendJson(res, 400, { error: 'Item code and name are required' });
      const resInsert = db.prepare(`
        INSERT INTO items (
          code, barcode, name, category, hsn_code, unit, alt_unit, conversion_factor,
          gst_rate, tax_preference, purchase_rate, mrp, sale_rate, wholesale_rate,
          min_stock, opening_qty, opening_rate, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        b.code.trim(), b.barcode || '', b.name.trim(), b.category || 'Field Crop Seeds',
        b.hsn_code || '1209', b.unit || 'Pkt', b.alt_unit || '', Number(b.conversion_factor || 1),
        Number(b.gst_rate || 0), Number(b.gst_rate || 0) === 0 ? 'Exempt' : 'Taxable',
        Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.sale_rate || 0),
        Number(b.wholesale_rate || b.sale_rate || 0), Number(b.min_stock || 10),
        Number(b.opening_qty || 0), Number(b.opening_rate || b.purchase_rate || 0), b.notes || ''
      );
      const itemId = Number(resInsert.lastInsertRowid);
      if (Number(b.opening_qty || 0) > 0 || b.batch_no) {
        db.prepare(`
          INSERT INTO batches (item_id, batch_no, godown, mfg_date, expiry_date, germination_pct, purchase_rate, mrp, sale_rate, qty)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          itemId, b.batch_no || `LOT-${itemId}`, b.godown || 'Main Shop',
          b.mfg_date || '', b.expiry_date || '', Number(b.germination_pct || 90),
          Number(b.opening_rate || b.purchase_rate || 0), Number(b.mrp || 0),
          Number(b.sale_rate || 0), Number(b.opening_qty || 0)
        );
      }
      return sendJson(res, 201, db.prepare('SELECT * FROM items WHERE id = ?').get(itemId));
    });
  }

  const itemMatch = pathname.match(/^\/api\/items\/(\d+)$/);
  if (itemMatch && method === 'PUT') {
    const id = Number(itemMatch[1]);
    return readJsonBody(req).then((b) => {
      db.prepare(`
        UPDATE items SET
          code = ?, barcode = ?, name = ?, category = ?, hsn_code = ?, unit = ?,
          alt_unit = ?, conversion_factor = ?, gst_rate = ?, tax_preference = ?,
          purchase_rate = ?, mrp = ?, sale_rate = ?, wholesale_rate = ?, min_stock = ?, notes = ?
        WHERE id = ?
      `).run(
        b.code, b.barcode || '', b.name, b.category, b.hsn_code || '1209', b.unit || 'Pkt',
        b.alt_unit || '', Number(b.conversion_factor || 1), Number(b.gst_rate || 0),
        Number(b.gst_rate || 0) === 0 ? 'Exempt' : 'Taxable',
        Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.sale_rate || 0),
        Number(b.wholesale_rate || 0), Number(b.min_stock || 10), b.notes || '', id
      );
      return sendJson(res, 200, db.prepare('SELECT * FROM items WHERE id = ?').get(id));
    });
  }

  if (itemMatch && method === 'DELETE') {
    const id = Number(itemMatch[1]);
    const used = db.prepare('SELECT COUNT(*) as c FROM voucher_items WHERE item_id = ?').get(id).c;
    if (used > 0) return sendJson(res, 400, { error: 'Cannot delete item used in existing bills' });
    db.prepare('DELETE FROM items WHERE id = ?').run(id);
    return sendJson(res, 200, { deleted: true });
  }

  if (pathname === '/api/batches' && method === 'GET') {
    const rows = db.prepare(`
      SELECT b.*, i.name as item_name, i.code as item_code, i.unit, i.category, i.gst_rate
      FROM batches b
      JOIN items i ON i.id = b.item_id
      ORDER BY CASE WHEN b.expiry_date = '' THEN '9999-12-31' ELSE b.expiry_date END ASC, i.name ASC
    `).all();
    return sendJson(res, 200, rows);
  }

  if (pathname === '/api/batches' && method === 'POST') {
    return readJsonBody(req).then((b) => {
      if (!b.item_id || !b.batch_no) return sendJson(res, 400, { error: 'Item and Batch No are required' });
      const resInsert = db.prepare(`
        INSERT INTO batches (item_id, batch_no, godown, mfg_date, expiry_date, germination_pct, purchase_rate, mrp, sale_rate, qty)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        Number(b.item_id), b.batch_no.trim(), b.godown || 'Main Shop',
        b.mfg_date || '', b.expiry_date || '', Number(b.germination_pct || 90),
        Number(b.purchase_rate || 0), Number(b.mrp || 0), Number(b.sale_rate || 0), Number(b.qty || 0)
      );
      return sendJson(res, 201, db.prepare('SELECT * FROM batches WHERE id = ?').get(resInsert.lastInsertRowid));
    });
  }

  const batchMatch = pathname.match(/^\/api\/batches\/(\d+)$/);
  if (batchMatch && method === 'PUT') {
    const id = Number(batchMatch[1]);
    return readJsonBody(req).then((b) => {
      db.prepare(`
        UPDATE batches SET batch_no = ?, godown = ?, mfg_date = ?, expiry_date = ?,
          germination_pct = ?, purchase_rate = ?, mrp = ?, sale_rate = ?, qty = ?
        WHERE id = ?
      `).run(
        b.batch_no, b.godown || 'Main Shop', b.mfg_date || '', b.expiry_date || '',
        Number(b.germination_pct || 90), Number(b.purchase_rate || 0),
        Number(b.mrp || 0), Number(b.sale_rate || 0), Number(b.qty || 0), id
      );
      return sendJson(res, 200, db.prepare('SELECT * FROM batches WHERE id = ?').get(id));
    });
  }

  // Vouchers
  if (pathname === '/api/vouchers' && method === 'GET') {
    const type = urlObj.searchParams.get('type');
    const from = urlObj.searchParams.get('from');
    const to = urlObj.searchParams.get('to');
    const partyId = urlObj.searchParams.get('party_id');
    const q = urlObj.searchParams.get('q');

    const where = [];
    const params = [];
    if (type && type !== 'ALL') {
      where.push('voucher_type = ?');
      params.push(type);
    }
    if (from) {
      where.push('voucher_date >= ?');
      params.push(from);
    }
    if (to) {
      where.push('voucher_date <= ?');
      params.push(to);
    }
    if (partyId) {
      where.push('party_id = ?');
      params.push(Number(partyId));
    }
    if (q) {
      where.push('(voucher_no LIKE ? OR party_name LIKE ? OR notes LIKE ? OR ref_no LIKE ?)');
      const pat = `%${q}%`;
      params.push(pat, pat, pat, pat);
    }
    const sql = `SELECT * FROM vouchers ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY voucher_date DESC, id DESC LIMIT 500`;
    return sendJson(res, 200, db.prepare(sql).all(...params));
  }

  if (pathname === '/api/vouchers' && method === 'POST') {
    return readJsonBody(req).then((payload) => {
      const created = acc.createVoucher(db, payload);
      return sendJson(res, 201, created);
    });
  }

  const voucherMatch = pathname.match(/^\/api\/vouchers\/(\d+)$/);
  if (voucherMatch && method === 'GET') {
    const v = acc.getVoucherById(db, Number(voucherMatch[1]));
    if (!v) return sendJson(res, 404, { error: 'Voucher not found' });
    return sendJson(res, 200, v);
  }

  if (voucherMatch && method === 'DELETE') {
    return sendJson(res, 200, acc.deleteVoucher(db, Number(voucherMatch[1])));
  }

  // Reports
  if (pathname === '/api/reports/daybook' && method === 'GET') {
    const from = urlObj.searchParams.get('from') || '2026-04-01';
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    const type = urlObj.searchParams.get('type');
    const rows = type && type !== 'ALL'
      ? db.prepare('SELECT * FROM vouchers WHERE voucher_date >= ? AND voucher_date <= ? AND voucher_type = ? ORDER BY voucher_date DESC, id DESC').all(from, to, type)
      : db.prepare('SELECT * FROM vouchers WHERE voucher_date >= ? AND voucher_date <= ? ORDER BY voucher_date DESC, id DESC').all(from, to);
    return sendJson(res, 200, rows);
  }

  if (pathname === '/api/reports/ledger' && method === 'GET') {
    const accountId = urlObj.searchParams.get('account_id');
    if (!accountId) return sendJson(res, 400, { error: 'account_id is required' });
    const from = urlObj.searchParams.get('from') || '2026-04-01';
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    return sendJson(res, 200, acc.getPartyLedger(db, Number(accountId), from, to));
  }

  if (pathname === '/api/reports/trial-balance' && method === 'GET') {
    const from = urlObj.searchParams.get('from') || '2026-04-01';
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    return sendJson(res, 200, acc.getTrialBalance(db, from, to));
  }

  if (pathname === '/api/reports/pnl' && method === 'GET') {
    const from = urlObj.searchParams.get('from') || '2026-04-01';
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    return sendJson(res, 200, acc.getProfitAndLoss(db, from, to));
  }

  if (pathname === '/api/reports/balance-sheet' && method === 'GET') {
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    return sendJson(res, 200, acc.getBalanceSheet(db, to));
  }

  if (pathname === '/api/reports/gst' && method === 'GET') {
    const from = urlObj.searchParams.get('from') || '2026-04-01';
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    return sendJson(res, 200, acc.getGstReports(db, from, to));
  }

  if (pathname === '/api/reports/ageing' && method === 'GET') {
    const group = urlObj.searchParams.get('group') || 'Sundry Debtors';
    return sendJson(res, 200, acc.getAgeingReport(db, group));
  }

  if (pathname === '/api/reports/stock' && method === 'GET') {
    return sendJson(res, 200, acc.getStockValuation(db));
  }

  if (pathname === '/api/reports/item-sales' && method === 'GET') {
    const from = urlObj.searchParams.get('from') || '2026-04-01';
    const to = urlObj.searchParams.get('to') || '2027-03-31';
    const rows = db.prepare(`
      SELECT
        vi.item_id,
        vi.item_name,
        vi.hsn_code,
        vi.unit,
        SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.qty ELSE vi.qty END) as sold_qty,
        SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.taxable_amt ELSE vi.taxable_amt END) as sales_value,
        SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -(vi.qty * vi.cost_rate) ELSE (vi.qty * vi.cost_rate) END) as cost_value
      FROM voucher_items vi
      JOIN vouchers v ON v.id = vi.voucher_id
      WHERE v.voucher_type IN ('SALES', 'CREDIT_NOTE') AND v.status = 'Posted'
        AND v.voucher_date >= ? AND v.voucher_date <= ?
      GROUP BY vi.item_id, vi.item_name
      ORDER BY sales_value DESC
    `).all(from, to);
    return sendJson(res, 200, rows);
  }

  // Backup / Restore / Reset
  if (pathname === '/api/backup' && method === 'GET') {
    const data = {
      exported_at: new Date().toISOString(),
      company_settings: db.prepare('SELECT * FROM company_settings').all(),
      accounts: db.prepare('SELECT * FROM accounts').all(),
      items: db.prepare('SELECT * FROM items').all(),
      batches: db.prepare('SELECT * FROM batches').all(),
      vouchers: db.prepare('SELECT * FROM vouchers').all(),
      voucher_items: db.prepare('SELECT * FROM voucher_items').all(),
      ledger_entries: db.prepare('SELECT * FROM ledger_entries').all(),
    };
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="radhey-seed-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    });
    return res.end(JSON.stringify(data, null, 2));
  }

  if (pathname === '/api/reset-demo' && method === 'POST') {
    db.exec('BEGIN');
    try {
      db.exec(`
        DELETE FROM ledger_entries;
        DELETE FROM voucher_items;
        DELETE FROM vouchers;
        DELETE FROM batches;
        DELETE FROM items;
        DELETE FROM accounts;
        DELETE FROM company_settings;
      `);
      db.exec('COMMIT');
      seedIfEmpty(db);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  if (pathname === '/api/restore' && method === 'POST') {
    return readJsonBody(req).then((data) => {
      if (!data.accounts || !data.items) {
        return sendJson(res, 400, { error: 'Invalid backup file format' });
      }
      db.exec('BEGIN');
      try {
        db.exec(`
          DELETE FROM ledger_entries;
          DELETE FROM voucher_items;
          DELETE FROM vouchers;
          DELETE FROM batches;
          DELETE FROM items;
          DELETE FROM accounts;
          DELETE FROM company_settings;
        `);
        const insertTable = (table, rows) => {
          if (!Array.isArray(rows) || rows.length === 0) return;
          const cols = Object.keys(rows[0]);
          const placeholders = cols.map(() => '?').join(',');
          const stmt = db.prepare(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${placeholders})`);
          for (const r of rows) {
            stmt.run(...cols.map((c) => r[c]));
          }
        };
        insertTable('company_settings', data.company_settings);
        insertTable('accounts', data.accounts);
        insertTable('items', data.items);
        insertTable('batches', data.batches);
        insertTable('vouchers', data.vouchers);
        insertTable('voucher_items', data.voucher_items);
        insertTable('ledger_entries', data.ledger_entries);
        db.exec('COMMIT');
        return sendJson(res, 200, { ok: true });
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    });
  }

  return sendJson(res, 404, { error: 'API endpoint not found' });
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (!checkBasicAuth(req, res, urlObj.pathname)) return;
  if (urlObj.pathname.startsWith('/api/')) {
    Promise.resolve(handleApi(req, res, urlObj)).catch((err) => {
      console.error('API Error:', err);
      sendJson(res, 400, { error: err.message || 'Server error' });
    });
    return;
  }
  serveStatic(urlObj.pathname, res);
});

if (require.main === module) {
  getDb(); // Initialize DB on startup
  server.listen(PORT, HOST, () => {
    console.log(`Radhey Seed Enterprize Billing Server running at http://${HOST}:${PORT}`);
  });
}

module.exports = { server };

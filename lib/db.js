const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DATA_DIR, 'radhey_seed_billing.db');

let dbInstance = null;

function getDb() {
  if (dbInstance) return dbInstance;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  dbInstance = new DatabaseSync(DB_PATH);
  dbInstance.exec('PRAGMA foreign_keys = ON;');
  dbInstance.exec('PRAGMA journal_mode = WAL;');
  initSchema(dbInstance);
  seedIfEmpty(dbInstance);
  return dbInstance;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS company_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      company_name TEXT NOT NULL DEFAULT 'Radhey Seed Enterprize',
      tagline TEXT NOT NULL DEFAULT 'Certified Seeds, Fertilizers, Pesticides & Agro Inputs',
      gstin TEXT NOT NULL DEFAULT '09AABCR4821M1Z5',
      pan TEXT NOT NULL DEFAULT 'AABCR4821M',
      seed_license_no TEXT NOT NULL DEFAULT 'UP-SEED-2026-04182',
      fertilizer_license_no TEXT NOT NULL DEFAULT 'UP-FERT-2026-01934',
      pesticide_license_no TEXT NOT NULL DEFAULT 'UP-PEST-2026-00871',
      state_name TEXT NOT NULL DEFAULT 'Uttar Pradesh',
      state_code TEXT NOT NULL DEFAULT '09',
      address TEXT NOT NULL DEFAULT 'Shop No. 14, Krishi Upaj Mandi Road, Near Bus Stand',
      city TEXT NOT NULL DEFAULT 'Agra',
      pincode TEXT NOT NULL DEFAULT '282001',
      phone TEXT NOT NULL DEFAULT '+91 98370 54120',
      email TEXT NOT NULL DEFAULT 'billing@radheyseed.in',
      bank_name TEXT NOT NULL DEFAULT 'State Bank of India',
      bank_account_no TEXT NOT NULL DEFAULT '30948219044',
      bank_ifsc TEXT NOT NULL DEFAULT 'SBIN0001428',
      bank_branch TEXT NOT NULL DEFAULT 'Mandi Samiti Branch, Agra',
      upi_id TEXT NOT NULL DEFAULT 'radheyseed@sbi',
      invoice_prefix TEXT NOT NULL DEFAULT 'RSE/26-27/',
      next_invoice_no INTEGER NOT NULL DEFAULT 1,
      purchase_prefix TEXT NOT NULL DEFAULT 'PUR/26-27/',
      next_purchase_no INTEGER NOT NULL DEFAULT 1,
      quotation_prefix TEXT NOT NULL DEFAULT 'QTN/26-27/',
      next_quotation_no INTEGER NOT NULL DEFAULT 1,
      receipt_prefix TEXT NOT NULL DEFAULT 'RCP/26-27/',
      next_receipt_no INTEGER NOT NULL DEFAULT 1,
      payment_prefix TEXT NOT NULL DEFAULT 'PAY/26-27/',
      next_payment_no INTEGER NOT NULL DEFAULT 1,
      other_prefix TEXT NOT NULL DEFAULT 'VCH/26-27/',
      next_other_no INTEGER NOT NULL DEFAULT 1,
      fy_start TEXT NOT NULL DEFAULT '2026-04-01',
      fy_end TEXT NOT NULL DEFAULT '2027-03-31',
      terms TEXT NOT NULL DEFAULT '1. Goods once sold will not be taken back without original bill.\n2. Seed germination depends on soil, climate & standard agronomic practices.\n3. Check batch no. & expiry date before use.\n4. Subject to local jurisdiction only.'
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      alias TEXT DEFAULT '',
      group_name TEXT NOT NULL,
      account_type TEXT NOT NULL,
      gstin TEXT DEFAULT '',
      pan TEXT DEFAULT '',
      phone TEXT DEFAULT '',
      email TEXT DEFAULT '',
      address TEXT DEFAULT '',
      city TEXT DEFAULT '',
      state_name TEXT DEFAULT 'Uttar Pradesh',
      state_code TEXT DEFAULT '09',
      credit_limit REAL NOT NULL DEFAULT 0,
      credit_days INTEGER NOT NULL DEFAULT 30,
      opening_balance REAL NOT NULL DEFAULT 0,
      opening_type TEXT NOT NULL DEFAULT 'Dr',
      is_system INTEGER NOT NULL DEFAULT 0,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      barcode TEXT DEFAULT '',
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Field Crop Seeds',
      hsn_code TEXT NOT NULL DEFAULT '1209',
      unit TEXT NOT NULL DEFAULT 'Pkt',
      alt_unit TEXT DEFAULT '',
      conversion_factor REAL NOT NULL DEFAULT 1,
      gst_rate REAL NOT NULL DEFAULT 0,
      tax_preference TEXT NOT NULL DEFAULT 'Exempt',
      purchase_rate REAL NOT NULL DEFAULT 0,
      mrp REAL NOT NULL DEFAULT 0,
      sale_rate REAL NOT NULL DEFAULT 0,
      wholesale_rate REAL NOT NULL DEFAULT 0,
      min_stock REAL NOT NULL DEFAULT 10,
      opening_qty REAL NOT NULL DEFAULT 0,
      opening_rate REAL NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
      batch_no TEXT NOT NULL,
      godown TEXT NOT NULL DEFAULT 'Main Shop',
      mfg_date TEXT DEFAULT '',
      expiry_date TEXT DEFAULT '',
      germination_pct REAL DEFAULT 90,
      purchase_rate REAL NOT NULL DEFAULT 0,
      mrp REAL NOT NULL DEFAULT 0,
      sale_rate REAL NOT NULL DEFAULT 0,
      qty REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(item_id, batch_no, godown)
    );

    CREATE TABLE IF NOT EXISTS vouchers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_type TEXT NOT NULL,
      voucher_no TEXT NOT NULL UNIQUE,
      voucher_date TEXT NOT NULL,
      invoice_subtype TEXT DEFAULT '',
      party_id INTEGER REFERENCES accounts(id),
      party_name TEXT DEFAULT '',
      party_gstin TEXT DEFAULT '',
      party_state_code TEXT DEFAULT '09',
      party_state_name TEXT DEFAULT 'Uttar Pradesh',
      party_phone TEXT DEFAULT '',
      party_address TEXT DEFAULT '',
      place_of_supply TEXT DEFAULT '09 - Uttar Pradesh',
      supply_type TEXT DEFAULT 'Intra-State',
      ref_no TEXT DEFAULT '',
      ref_date TEXT DEFAULT '',
      payment_mode TEXT DEFAULT 'Cash',
      cash_account_id INTEGER REFERENCES accounts(id),
      paid_amount REAL NOT NULL DEFAULT 0,
      credit_amount REAL NOT NULL DEFAULT 0,
      subtotal REAL NOT NULL DEFAULT 0,
      discount_total REAL NOT NULL DEFAULT 0,
      taxable_total REAL NOT NULL DEFAULT 0,
      cgst_total REAL NOT NULL DEFAULT 0,
      sgst_total REAL NOT NULL DEFAULT 0,
      igst_total REAL NOT NULL DEFAULT 0,
      other_charges REAL NOT NULL DEFAULT 0,
      other_charges_label TEXT DEFAULT 'Freight / Hamali',
      round_off REAL NOT NULL DEFAULT 0,
      grand_total REAL NOT NULL DEFAULT 0,
      transport_name TEXT DEFAULT '',
      vehicle_no TEXT DEFAULT '',
      lr_no TEXT DEFAULT '',
      eway_bill_no TEXT DEFAULT '',
      irn_no TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Posted',
      converted_to_id INTEGER DEFAULT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS voucher_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_id INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
      item_id INTEGER REFERENCES items(id),
      item_name TEXT NOT NULL,
      hsn_code TEXT DEFAULT '',
      batch_id INTEGER REFERENCES batches(id) ON DELETE SET NULL,
      batch_no TEXT DEFAULT '',
      godown TEXT DEFAULT 'Main Shop',
      expiry_date TEXT DEFAULT '',
      qty REAL NOT NULL DEFAULT 0,
      unit TEXT DEFAULT 'Pkt',
      rate REAL NOT NULL DEFAULT 0,
      mrp REAL NOT NULL DEFAULT 0,
      discount_pct REAL NOT NULL DEFAULT 0,
      discount_amt REAL NOT NULL DEFAULT 0,
      taxable_amt REAL NOT NULL DEFAULT 0,
      gst_rate REAL NOT NULL DEFAULT 0,
      cgst_amt REAL NOT NULL DEFAULT 0,
      sgst_amt REAL NOT NULL DEFAULT 0,
      igst_amt REAL NOT NULL DEFAULT 0,
      line_total REAL NOT NULL DEFAULT 0,
      cost_rate REAL NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      voucher_id INTEGER NOT NULL REFERENCES vouchers(id) ON DELETE CASCADE,
      voucher_type TEXT NOT NULL,
      voucher_no TEXT NOT NULL,
      entry_date TEXT NOT NULL,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      debit REAL NOT NULL DEFAULT 0,
      credit REAL NOT NULL DEFAULT 0,
      narration TEXT DEFAULT ''
    );

    CREATE INDEX IF NOT EXISTS idx_vouchers_date ON vouchers(voucher_date);
    CREATE INDEX IF NOT EXISTS idx_vouchers_type ON vouchers(voucher_type);
    CREATE INDEX IF NOT EXISTS idx_vouchers_party ON vouchers(party_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_account ON ledger_entries(account_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_date ON ledger_entries(entry_date);
    CREATE INDEX IF NOT EXISTS idx_batches_item ON batches(item_id);
  `);
}

function seedSystemAccounts(db) {
  const sysAccounts = [
    ['Cash-in-Hand', 'Cash', 'Cash-in-Hand', 'asset', 125000, 'Dr', 1],
    ['State Bank of India (Current A/c)', 'SBI Bank', 'Bank Accounts', 'asset', 485000, 'Dr', 1],
    ['UPI / PhonePe Wallet', 'UPI', 'Bank Accounts', 'asset', 28500, 'Dr', 1],
    ['Sales Account (GST)', 'Sales GST', 'Sales Accounts', 'income', 0, 'Cr', 1],
    ['Sales Account (Exempt Seeds)', 'Sales Exempt', 'Sales Accounts', 'income', 0, 'Cr', 1],
    ['Purchase Account (GST)', 'Purchase GST', 'Purchase Accounts', 'expense', 0, 'Dr', 1],
    ['Purchase Account (Exempt Seeds)', 'Purchase Exempt', 'Purchase Accounts', 'expense', 0, 'Dr', 1],
    ['CGST Output', 'CGST Out', 'Duties & Taxes', 'liability', 0, 'Cr', 1],
    ['SGST Output', 'SGST Out', 'Duties & Taxes', 'liability', 0, 'Cr', 1],
    ['IGST Output', 'IGST Out', 'Duties & Taxes', 'liability', 0, 'Cr', 1],
    ['CGST Input (ITC)', 'CGST In', 'Duties & Taxes', 'asset', 0, 'Dr', 1],
    ['SGST Input (ITC)', 'SGST In', 'Duties & Taxes', 'asset', 0, 'Dr', 1],
    ['IGST Input (ITC)', 'IGST In', 'Duties & Taxes', 'asset', 0, 'Dr', 1],
    ['Discount Allowed', 'Disc Allowed', 'Indirect Expenses', 'expense', 0, 'Dr', 1],
    ['Freight & Hamali Charges', 'Freight', 'Direct Expenses', 'expense', 0, 'Cr', 1],
    ['Round Off', 'Round Off', 'Indirect Expenses', 'expense', 0, 'Dr', 1],
    ['Shop Rent & Electricity', 'Rent & Power', 'Indirect Expenses', 'expense', 0, 'Dr', 1],
    ['Staff Salary', 'Salary', 'Indirect Expenses', 'expense', 0, 'Dr', 1],
    ['Proprietor Capital A/c', 'Capital', 'Capital Account', 'equity', 1250000, 'Cr', 1],
    ['Cash Customer (Walk-in)', 'Walk-in', 'Sundry Debtors', 'asset', 0, 'Dr', 1],
  ];

  const stmt = db.prepare(`
    INSERT OR IGNORE INTO accounts (name, alias, group_name, account_type, opening_balance, opening_type, is_system)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const row of sysAccounts) {
    stmt.run(...row);
  }
}

function seedIfEmpty(db) {
  const existingCompany = db.prepare('SELECT id FROM company_settings WHERE id = 1').get();
  if (!existingCompany) {
    db.prepare('INSERT INTO company_settings (id) VALUES (1)').run();
  }

  const count = db.prepare('SELECT COUNT(*) as c FROM accounts').get().c;
  if (count > 0) return;

  seedSystemAccounts(db);

  // Sample Parties (Farmers, Retail Dealers, Agro Suppliers)
  const insertParty = db.prepare(`
    INSERT INTO accounts (name, alias, group_name, account_type, gstin, phone, address, city, state_name, state_code, credit_limit, credit_days, opening_balance, opening_type)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const kisanId = insertParty.run('Kisan Krishi Kendra, Fatehabad', 'KKK', 'Sundry Debtors', 'asset', '09AAKFK3120B1Z8', '9837122334', 'Main Bazar, Fatehabad', 'Agra', 'Uttar Pradesh', '09', 150000, 30, 24500, 'Dr').lastInsertRowid;
  const rameshId = insertParty.run('Rameshwar Singh (Farmer)', 'Rameshwar', 'Sundry Debtors', 'asset', '', '9758411290', 'Village Bamrauli Katara', 'Agra', 'Uttar Pradesh', '09', 50000, 45, 8200, 'Dr').lastInsertRowid;
  const bharatId = insertParty.run('Bharat Agro Traders, Dholpur', 'BAT', 'Sundry Debtors', 'asset', '08AABCB7741D1Z2', '9414288100', 'Station Road, Dholpur', 'Dholpur', 'Rajasthan', '08', 200000, 30, 0, 'Dr').lastInsertRowid;

  const mahycoId = insertParty.run('Mahyco Seeds Pvt. Ltd.', 'Mahyco', 'Sundry Creditors', 'liability', '27AAACM3912H1Z1', '9820144500', 'Resham Bhavan, Churchgate', 'Mumbai', 'Maharashtra', '27', 500000, 45, 65000, 'Cr').lastInsertRowid;
  const pioneerId = insertParty.run('Corteva / Pioneer Seeds Depot', 'Pioneer', 'Sundry Creditors', 'liability', '09AABCP5521L1Z9', '9911033442', 'Transport Nagar, Phase II', 'Lucknow', 'Uttar Pradesh', '09', 400000, 30, 42000, 'Cr').lastInsertRowid;
  const iffcoId = insertParty.run('IFFCO & Agro Chemicals Dist.', 'IFFCO Dist', 'Sundry Creditors', 'liability', '09AAACI1190A1Z3', '9412255601', 'Industrial Area Sikandra', 'Agra', 'Uttar Pradesh', '09', 300000, 30, 18500, 'Cr').lastInsertRowid;

  // Sample Items for Radhey Seed Enterprize
  const insertItem = db.prepare(`
    INSERT INTO items (code, barcode, name, category, hsn_code, unit, alt_unit, conversion_factor, gst_rate, tax_preference, purchase_rate, mrp, sale_rate, wholesale_rate, min_stock, opening_qty, opening_rate)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const itemDefs = [
    ['SEED-001', '8901001001', 'Wheat Seed HD-2967 (Certified 40 Kg)', 'Field Crop Seeds', '1001', 'Bag', 'Kg', 40, 0, 'Exempt', 1280, 1600, 1450, 1380, 15, 60, 1280],
    ['SEED-002', '8901001002', 'Mustard Pioneer 45S46 Hybrid (1 Kg)', 'Hybrid Seeds', '1205', 'Pkt', 'Box', 10, 0, 'Exempt', 640, 820, 750, 710, 20, 85, 640],
    ['SEED-003', '8901001003', 'Paddy Hybrid Arize 6444 Gold (3 Kg)', 'Hybrid Seeds', '1006', 'Pkt', 'Bag', 10, 0, 'Exempt', 920, 1180, 1080, 1020, 12, 40, 920],
    ['SEED-004', '8901001004', 'Bhindi / Okra Mahyco No. 10 (250g)', 'Vegetable Seeds', '1209', 'Pkt', 'Box', 20, 0, 'Exempt', 410, 560, 490, 460, 15, 50, 410],
    ['SEED-005', '8901001005', 'Bajra Proagro 9444 Hybrid (1.5 Kg)', 'Hybrid Seeds', '1008', 'Pkt', 'Bag', 10, 0, 'Exempt', 460, 590, 540, 505, 10, 35, 460],
    ['FERT-001', '8902001001', 'NPK 19:19:19 Water Soluble (1 Kg)', 'Fertilizers', '3105', 'Pkt', 'Bag', 25, 5, 'Taxable', 115, 165, 145, 132, 25, 120, 115],
    ['FERT-002', '8902001002', 'IFFCO Nano Urea Liquid (500 ml)', 'Fertilizers', '3102', 'Btl', 'Case', 24, 5, 'Taxable', 205, 240, 225, 215, 24, 72, 205],
    ['FERT-003', '8902001003', 'Zinc Sulphate Monohydrate 33% (5 Kg)', 'Bio-Stimulants', '2833', 'Bag', 'Kg', 5, 12, 'Taxable', 360, 480, 430, 400, 10, 30, 360],
    ['PEST-001', '8903001001', 'Imidacloprid 17.8% SL Insecticide (250 ml)', 'Pesticides', '3808', 'Btl', 'Box', 20, 18, 'Taxable', 290, 410, 360, 335, 12, 45, 290],
    ['PEST-002', '8903001002', 'Glyphosate 41% SL Herbicide (1 Ltr)', 'Pesticides', '3808', 'Btl', 'Case', 12, 18, 'Taxable', 340, 475, 420, 390, 10, 36, 340],
    ['TOOL-001', '8904001001', 'Battery Knapsack Sprayer 16 Ltr (12V)', 'Farm Tools', '8424', 'Pcs', '', 1, 18, 'Taxable', 2150, 3100, 2750, 2550, 4, 8, 2150],
  ];

  const insertBatch = db.prepare(`
    INSERT INTO batches (item_id, batch_no, godown, mfg_date, expiry_date, germination_pct, purchase_rate, mrp, sale_rate, qty)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const batchesData = [
    ['LOT-W26A', 'Godown-1', '2026-09-10', '2027-06-30', 94, 60],
    ['LOT-M45B', 'Main Shop', '2026-08-15', '2027-05-15', 92, 85],
    ['LOT-P64C', 'Main Shop', '2026-05-01', '2027-02-28', 90, 40],
    ['LOT-OK10', 'Cold Storage', '2026-10-01', '2027-09-30', 88, 50],
    ['LOT-BJ94', 'Main Shop', '2026-04-20', '2027-01-20', 89, 35],
    ['NPK-2609', 'Godown-1', '2026-09-01', '2028-08-31', 100, 120],
    ['NANO-082', 'Main Shop', '2026-08-01', '2028-07-31', 100, 72],
    ['ZN33-104', 'Main Shop', '2026-07-12', '2028-07-11', 100, 30],
    ['IMD-2611', 'Main Shop', '2026-06-15', '2028-06-14', 100, 45],
    ['GLY-2605', 'Godown-1', '2026-05-10', '2028-05-09', 100, 36],
    ['SPR-16L1', 'Main Shop', '2026-09-01', '', 100, 8],
  ];

  const itemIds = [];
  const batchIds = [];
  itemDefs.forEach((def, idx) => {
    const itemId = insertItem.run(...def).lastInsertRowid;
    itemIds.push(itemId);
    const b = batchesData[idx];
    const bId = insertBatch.run(itemId, b[0], b[1], b[2], b[3], b[4], def[10], def[11], def[12], b[5]).lastInsertRowid;
    batchIds.push(bId);
  });

  // Insert realistic initial transactions via accounting helper?
  // Wait: let's insert a couple of clean sample invoices & vouchers directly so dashboard & GST reports look rich immediately
  const { createVoucher } = require('./accounting');

  // 1. Purchase Voucher from Pioneer Seeds
  createVoucher(db, {
    voucher_type: 'PURCHASE',
    voucher_date: '2026-11-18',
    party_id: Number(pioneerId),
    ref_no: 'PIO/INV/8812',
    ref_date: '2026-11-18',
    payment_mode: 'Credit',
    notes: 'Rabi season mustard seed stock inward',
    items: [
      { item_id: Number(itemIds[1]), batch_no: 'LOT-M45C', godown: 'Main Shop', mfg_date: '2026-10-15', expiry_date: '2027-07-15', germination_pct: 93, qty: 25, unit: 'Pkt', rate: 640, discount_pct: 0 }
    ]
  });

  // 2. Purchase Voucher from IFFCO Dist (Taxable GST 5% & 18%)
  createVoucher(db, {
    voucher_type: 'PURCHASE',
    voucher_date: '2026-11-25',
    party_id: Number(iffcoId),
    ref_no: 'IFF/26/4029',
    ref_date: '2026-11-25',
    payment_mode: 'Credit',
    notes: 'Fertilizer & insecticide restock',
    items: [
      { item_id: Number(itemIds[5]), batch_no: 'NPK-2609', godown: 'Godown-1', qty: 40, unit: 'Pkt', rate: 115, discount_pct: 0 },
      { item_id: Number(itemIds[8]), batch_no: 'IMD-2611', godown: 'Main Shop', qty: 15, unit: 'Btl', rate: 290, discount_pct: 2 }
    ]
  });

  // 3. B2B Intra-State Sales Invoice to Kisan Krishi Kendra
  createVoucher(db, {
    voucher_type: 'SALES',
    voucher_date: '2026-12-03',
    invoice_subtype: 'Tax Invoice',
    party_id: Number(kisanId),
    payment_mode: 'Split',
    paid_amount: 15000,
    cash_account_id: 2, // SBI Bank
    other_charges: 150,
    other_charges_label: 'Transport / Hamali',
    notes: 'Rabi Wheat & NPK supply',
    items: [
      { item_id: Number(itemIds[0]), batch_id: Number(batchIds[0]), qty: 10, unit: 'Bag', rate: 1380, discount_pct: 0 },
      { item_id: Number(itemIds[5]), batch_id: Number(batchIds[5]), qty: 30, unit: 'Pkt', rate: 132, discount_pct: 0 },
      { item_id: Number(itemIds[8]), batch_id: Number(batchIds[8]), qty: 6, unit: 'Btl', rate: 335, discount_pct: 0 }
    ]
  });

  // 4. B2B Inter-State Sales Invoice to Bharat Agro Traders (Rajasthan - IGST!)
  createVoucher(db, {
    voucher_type: 'SALES',
    voucher_date: '2026-12-08',
    invoice_subtype: 'Tax Invoice',
    party_id: Number(bharatId),
    payment_mode: 'Credit',
    transport_name: 'Shree Balaji Roadways',
    vehicle_no: 'UP-80-BT-4921',
    notes: 'Inter-state dispatch to Dholpur',
    items: [
      { item_id: Number(itemIds[1]), batch_id: Number(batchIds[1]), qty: 20, unit: 'Pkt', rate: 710, discount_pct: 0 },
      { item_id: Number(itemIds[9]), batch_id: Number(batchIds[9]), qty: 12, unit: 'Btl', rate: 390, discount_pct: 2 },
      { item_id: Number(itemIds[10]), batch_id: Number(batchIds[10]), qty: 2, unit: 'Pcs', rate: 2550, discount_pct: 0 }
    ]
  });

  // 5. Retail Farmer Cash/UPI Sale (Exempt + Taxable)
  createVoucher(db, {
    voucher_type: 'SALES',
    voucher_date: '2026-12-11',
    invoice_subtype: 'Tax Invoice',
    party_id: Number(rameshId),
    payment_mode: 'Cash',
    cash_account_id: 1, // Cash-in-Hand
    notes: 'Counter sale - Rabi sowing',
    items: [
      { item_id: Number(itemIds[0]), batch_id: Number(batchIds[0]), qty: 3, unit: 'Bag', rate: 1450, discount_pct: 0 },
      { item_id: Number(itemIds[6]), batch_id: Number(batchIds[6]), qty: 4, unit: 'Btl', rate: 225, discount_pct: 0 }
    ]
  });

  // 6. Receipt Voucher from Kisan Krishi Kendra
  createVoucher(db, {
    voucher_type: 'RECEIPT',
    voucher_date: '2026-12-10',
    party_id: Number(kisanId),
    cash_account_id: 3, // UPI
    paid_amount: 10000,
    ref_no: 'UPI-634910283',
    notes: 'Part payment received via PhonePe UPI'
  });

  // 7. Payment Voucher for Shop Rent
  createVoucher(db, {
    voucher_type: 'PAYMENT',
    voucher_date: '2026-12-05',
    party_id: 17, // Shop Rent & Electricity
    cash_account_id: 1, // Cash-in-Hand
    paid_amount: 12000,
    notes: 'December shop rent & electricity bill'
  });
}

module.exports = { getDb, DB_PATH, DATA_DIR, seedSystemAccounts, seedIfEmpty };

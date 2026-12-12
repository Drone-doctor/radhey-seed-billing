function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

function getSystemAccountId(db, name) {
  const row = db.prepare('SELECT id FROM accounts WHERE name = ?').get(name);
  if (!row) throw new Error(`System account missing: ${name}`);
  return row.id;
}

function generateVoucherNo(db, voucherType, company) {
  const map = {
    SALES: { prefixCol: 'invoice_prefix', seqCol: 'next_invoice_no', defPrefix: 'RSE/26-27/' },
    PURCHASE: { prefixCol: 'purchase_prefix', seqCol: 'next_purchase_no', defPrefix: 'PUR/26-27/' },
    QUOTATION: { prefixCol: 'quotation_prefix', seqCol: 'next_quotation_no', defPrefix: 'QTN/26-27/' },
    RECEIPT: { prefixCol: 'receipt_prefix', seqCol: 'next_receipt_no', defPrefix: 'RCP/26-27/' },
    PAYMENT: { prefixCol: 'payment_prefix', seqCol: 'next_payment_no', defPrefix: 'PAY/26-27/' },
  };
  const cfg = map[voucherType];
  if (cfg) {
    const seq = Number(company[cfg.seqCol] || 1);
    const prefix = company[cfg.prefixCol] || cfg.defPrefix;
    db.prepare(`UPDATE company_settings SET ${cfg.seqCol} = ? WHERE id = 1`).run(seq + 1);
    return `${prefix}${String(seq).padStart(4, '0')}`;
  }
  const shortTag = {
    CHALLAN: 'DC/',
    CREDIT_NOTE: 'CN/',
    DEBIT_NOTE: 'DN/',
    CONTRA: 'CNT/',
    JOURNAL: 'JRN/',
    STOCK_TRANSFER: 'STK/',
  }[voucherType] || 'VCH/';
  const seq = Number(company.next_other_no || 1);
  db.prepare('UPDATE company_settings SET next_other_no = ? WHERE id = 1').run(seq + 1);
  return `${shortTag}26-27/${String(seq).padStart(4, '0')}`;
}

function createVoucher(db, payload) {
  const voucherType = String(payload.voucher_type || 'SALES').toUpperCase();
  const voucherDate = payload.voucher_date || new Date().toISOString().slice(0, 10);
  const company = db.prepare('SELECT * FROM company_settings WHERE id = 1').get();

  let party = null;
  if (payload.party_id) {
    party = db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(payload.party_id));
    if (!party) throw new Error('Selected party/account not found');
  }

  // Determine supply type (Intra-State vs Inter-State)
  const partyStateCode = payload.party_state_code || (party && party.state_code) || company.state_code || '09';
  const partyStateName = payload.party_state_name || (party && party.state_name) || company.state_name || 'Uttar Pradesh';
  const isInterState = String(partyStateCode).padStart(2, '0') !== String(company.state_code || '09').padStart(2, '0');
  const supplyType = isInterState ? 'Inter-State' : 'Intra-State';
  const placeOfSupply = `${String(partyStateCode).padStart(2, '0')} - ${partyStateName}`;

  const runTx = () => {
    const voucherNo = payload.voucher_no && String(payload.voucher_no).trim()
      ? String(payload.voucher_no).trim()
      : generateVoucherNo(db, voucherType, company);

    const isItemVoucher = ['SALES', 'PURCHASE', 'QUOTATION', 'CHALLAN', 'CREDIT_NOTE', 'DEBIT_NOTE', 'STOCK_TRANSFER'].includes(voucherType);
    const items = Array.isArray(payload.items) ? payload.items : [];

    let subtotal = 0;
    let discountTotal = 0;
    let taxableTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    let exemptTaxable = 0;
    let gstTaxable = 0;

    const computedLines = [];

    if (isItemVoucher) {
      if (items.length === 0) throw new Error('At least one line item is required');

      for (const raw of items) {
        const item = db.prepare('SELECT * FROM items WHERE id = ?').get(Number(raw.item_id));
        if (!item) throw new Error(`Item ID ${raw.item_id} not found`);

        const qty = Number(raw.qty || 0);
        if (qty <= 0) throw new Error(`Quantity must be greater than 0 for ${item.name}`);

        const rate = round2(raw.rate !== undefined ? raw.rate : (voucherType === 'PURCHASE' || voucherType === 'DEBIT_NOTE' ? item.purchase_rate : item.sale_rate));
        const discPct = Number(raw.discount_pct || 0);
        const lineGross = round2(qty * rate);
        const discAmt = round2(raw.discount_amt !== undefined ? raw.discount_amt : (lineGross * discPct / 100));
        const taxableAmt = round2(lineGross - discAmt);

        const gstRate = Number(raw.gst_rate !== undefined ? raw.gst_rate : item.gst_rate);
        let cgstAmt = 0, sgstAmt = 0, igstAmt = 0;
        if (gstRate > 0 && voucherType !== 'STOCK_TRANSFER') {
          if (isInterState) {
            igstAmt = round2(taxableAmt * gstRate / 100);
          } else {
            cgstAmt = round2(taxableAmt * (gstRate / 2) / 100);
            sgstAmt = round2(taxableAmt * (gstRate / 2) / 100);
          }
          gstTaxable = round2(gstTaxable + taxableAmt);
        } else {
          exemptTaxable = round2(exemptTaxable + taxableAmt);
        }

        const lineTotal = round2(taxableAmt + cgstAmt + sgstAmt + igstAmt);

        subtotal = round2(subtotal + lineGross);
        discountTotal = round2(discountTotal + discAmt);
        taxableTotal = round2(taxableTotal + taxableAmt);
        cgstTotal = round2(cgstTotal + cgstAmt);
        sgstTotal = round2(sgstTotal + sgstAmt);
        igstTotal = round2(igstTotal + igstAmt);

        // Resolve batch
        let batchId = raw.batch_id ? Number(raw.batch_id) : null;
        let batchNo = raw.batch_no || '';
        let godown = raw.godown || 'Main Shop';
        let expiryDate = raw.expiry_date || '';
        let costRate = item.purchase_rate;

        if (batchId) {
          const b = db.prepare('SELECT * FROM batches WHERE id = ?').get(batchId);
          if (b) {
            batchNo = b.batch_no;
            godown = raw.godown || b.godown;
            expiryDate = b.expiry_date;
            costRate = b.purchase_rate || item.purchase_rate;
          }
        }

        computedLines.push({
          item,
          item_id: item.id,
          item_name: raw.item_name || item.name,
          hsn_code: raw.hsn_code || item.hsn_code,
          batch_id: batchId,
          batch_no: batchNo,
          godown,
          target_godown: raw.target_godown || 'Main Shop',
          mfg_date: raw.mfg_date || '',
          expiry_date: expiryDate,
          germination_pct: Number(raw.germination_pct || 90),
          qty,
          unit: raw.unit || item.unit,
          rate,
          mrp: Number(raw.mrp !== undefined ? raw.mrp : item.mrp),
          discount_pct: discPct,
          discount_amt: discAmt,
          taxable_amt: taxableAmt,
          gst_rate: gstRate,
          cgst_amt: cgstAmt,
          sgst_amt: sgstAmt,
          igst_amt: igstAmt,
          line_total: lineTotal,
          cost_rate: costRate,
        });
      }
    }

    const otherCharges = round2(payload.other_charges || 0);
    const rawTotal = isItemVoucher
      ? round2(taxableTotal + cgstTotal + sgstTotal + igstTotal + otherCharges)
      : round2(payload.grand_total || payload.paid_amount || 0);

    const autoRound = payload.auto_round !== false && isItemVoucher && voucherType !== 'STOCK_TRANSFER';
    const grandTotal = autoRound ? Math.round(rawTotal) : rawTotal;
    const roundOff = autoRound ? round2(grandTotal - rawTotal) : round2(payload.round_off || 0);

    const paymentMode = payload.payment_mode || 'Cash';
    let paidAmount = 0;
    let creditAmount = 0;

    if (['SALES', 'PURCHASE'].includes(voucherType)) {
      if (paymentMode === 'Credit') {
        paidAmount = 0;
        creditAmount = grandTotal;
      } else if (paymentMode === 'Split') {
        paidAmount = round2(Math.min(grandTotal, Number(payload.paid_amount || 0)));
        creditAmount = round2(grandTotal - paidAmount);
      } else {
        paidAmount = grandTotal;
        creditAmount = 0;
      }
    } else if (['RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL'].includes(voucherType)) {
      paidAmount = round2(payload.paid_amount || payload.grand_total || 0);
      if (paidAmount <= 0) throw new Error('Voucher amount must be greater than 0');
    }

    const finalGrandTotal = ['RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL'].includes(voucherType) ? paidAmount : grandTotal;

    const invoiceSubtype = payload.invoice_subtype || (
      voucherType === 'SALES'
        ? (cgstTotal + sgstTotal + igstTotal > 0 ? 'Tax Invoice' : 'Bill of Supply')
        : ''
    );

    const insertVoucher = db.prepare(`
      INSERT INTO vouchers (
        voucher_type, voucher_no, voucher_date, invoice_subtype,
        party_id, party_name, party_gstin, party_state_code, party_state_name, party_phone, party_address,
        place_of_supply, supply_type, ref_no, ref_date, payment_mode, cash_account_id,
        paid_amount, credit_amount, subtotal, discount_total, taxable_total,
        cgst_total, sgst_total, igst_total, other_charges, other_charges_label,
        round_off, grand_total, transport_name, vehicle_no, lr_no, eway_bill_no, irn_no, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const vRes = insertVoucher.run(
      voucherType,
      voucherNo,
      voucherDate,
      invoiceSubtype,
      party ? party.id : null,
      payload.party_name || (party ? party.name : ''),
      payload.party_gstin || (party ? party.gstin : ''),
      partyStateCode,
      partyStateName,
      payload.party_phone || (party ? party.phone : ''),
      payload.party_address || (party ? party.address : ''),
      placeOfSupply,
      supplyType,
      payload.ref_no || '',
      payload.ref_date || '',
      paymentMode,
      payload.cash_account_id ? Number(payload.cash_account_id) : null,
      paidAmount,
      creditAmount,
      subtotal,
      discountTotal,
      taxableTotal,
      cgstTotal,
      sgstTotal,
      igstTotal,
      otherCharges,
      payload.other_charges_label || 'Freight / Hamali',
      roundOff,
      finalGrandTotal,
      payload.transport_name || '',
      payload.vehicle_no || '',
      payload.lr_no || '',
      payload.eway_bill_no || '',
      payload.irn_no || '',
      'Posted',
      payload.notes || ''
    );

    const voucherId = Number(vRes.lastInsertRowid);

    // Insert voucher items & adjust batch stock
    const insertLine = db.prepare(`
      INSERT INTO voucher_items (
        voucher_id, item_id, item_name, hsn_code, batch_id, batch_no, godown, expiry_date,
        qty, unit, rate, mrp, discount_pct, discount_amt, taxable_amt, gst_rate,
        cgst_amt, sgst_amt, igst_amt, line_total, cost_rate
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const line of computedLines) {
      let resolvedBatchId = line.batch_id;
      let resolvedBatchNo = line.batch_no;
      let resolvedExpiry = line.expiry_date;

      if (voucherType === 'SALES' || voucherType === 'DEBIT_NOTE') {
        // Deduct from selected batch or FEFO batch
        let targetBatch = resolvedBatchId
          ? db.prepare('SELECT * FROM batches WHERE id = ?').get(resolvedBatchId)
          : db.prepare("SELECT * FROM batches WHERE item_id = ? AND qty > 0 ORDER BY CASE WHEN expiry_date = '' THEN '9999-12-31' ELSE expiry_date END ASC, id ASC LIMIT 1").get(line.item_id);

        if (!targetBatch) {
          // Fallback: take any batch of the item or create negative tracking batch
          targetBatch = db.prepare('SELECT * FROM batches WHERE item_id = ? ORDER BY id ASC LIMIT 1').get(line.item_id);
        }
        if (targetBatch) {
          resolvedBatchId = targetBatch.id;
          resolvedBatchNo = targetBatch.batch_no;
          resolvedExpiry = targetBatch.expiry_date;
          db.prepare('UPDATE batches SET qty = qty - ? WHERE id = ?').run(line.qty, targetBatch.id);
        } else {
          const nb = db.prepare(`
            INSERT INTO batches (item_id, batch_no, godown, mfg_date, expiry_date, purchase_rate, mrp, sale_rate, qty)
            VALUES (?, ?, ?, '', '', ?, ?, ?, ?)
          `).run(line.item_id, resolvedBatchNo || 'DEFAULT', line.godown, line.item.purchase_rate, line.mrp, line.rate, -line.qty);
          resolvedBatchId = Number(nb.lastInsertRowid);
          resolvedBatchNo = resolvedBatchNo || 'DEFAULT';
        }
      } else if (voucherType === 'PURCHASE' || voucherType === 'CREDIT_NOTE') {
        const bNo = resolvedBatchNo || `LOT-${voucherDate.replace(/-/g, '').slice(2)}`;
        const existingBatch = resolvedBatchId
          ? db.prepare('SELECT * FROM batches WHERE id = ?').get(resolvedBatchId)
          : db.prepare('SELECT * FROM batches WHERE item_id = ? AND batch_no = ? AND godown = ?').get(line.item_id, bNo, line.godown);

        if (existingBatch) {
          db.prepare('UPDATE batches SET qty = qty + ?, purchase_rate = ? WHERE id = ?').run(
            line.qty,
            voucherType === 'PURCHASE' ? line.rate : existingBatch.purchase_rate,
            existingBatch.id
          );
          resolvedBatchId = existingBatch.id;
          resolvedBatchNo = existingBatch.batch_no;
          resolvedExpiry = existingBatch.expiry_date;
        } else {
          const nb = db.prepare(`
            INSERT INTO batches (item_id, batch_no, godown, mfg_date, expiry_date, germination_pct, purchase_rate, mrp, sale_rate, qty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            line.item_id,
            bNo,
            line.godown,
            line.mfg_date,
            line.expiry_date,
            line.germination_pct,
            line.rate,
            line.mrp || line.item.mrp,
            line.item.sale_rate,
            line.qty
          );
          resolvedBatchId = Number(nb.lastInsertRowid);
          resolvedBatchNo = bNo;
        }
        if (voucherType === 'PURCHASE') {
          db.prepare('UPDATE items SET purchase_rate = ? WHERE id = ?').run(line.rate, line.item_id);
        }
      } else if (voucherType === 'STOCK_TRANSFER') {
        if (!resolvedBatchId) throw new Error(`Batch is required for stock transfer of ${line.item_name}`);
        const src = db.prepare('SELECT * FROM batches WHERE id = ?').get(resolvedBatchId);
        if (!src) throw new Error('Source batch not found');
        db.prepare('UPDATE batches SET qty = qty - ? WHERE id = ?').run(line.qty, src.id);
        const dest = db.prepare('SELECT * FROM batches WHERE item_id = ? AND batch_no = ? AND godown = ?').get(src.item_id, src.batch_no, line.target_godown);
        if (dest) {
          db.prepare('UPDATE batches SET qty = qty + ? WHERE id = ?').run(line.qty, dest.id);
        } else {
          db.prepare(`
            INSERT INTO batches (item_id, batch_no, godown, mfg_date, expiry_date, germination_pct, purchase_rate, mrp, sale_rate, qty)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(src.item_id, src.batch_no, line.target_godown, src.mfg_date, src.expiry_date, src.germination_pct, src.purchase_rate, src.mrp, src.sale_rate, line.qty);
        }
      }

      insertLine.run(
        voucherId,
        line.item_id,
        line.item_name,
        line.hsn_code,
        resolvedBatchId,
        resolvedBatchNo,
        line.godown,
        resolvedExpiry,
        line.qty,
        line.unit,
        line.rate,
        line.mrp,
        line.discount_pct,
        line.discount_amt,
        line.taxable_amt,
        line.gst_rate,
        line.cgst_amt,
        line.sgst_amt,
        line.igst_amt,
        line.line_total,
        line.cost_rate
      );
    }

    // Post Double-Entry Ledger Entries
    const insertLedger = db.prepare(`
      INSERT INTO ledger_entries (voucher_id, voucher_type, voucher_no, entry_date, account_id, debit, credit, narration)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const post = (accountId, dr, cr, narration) => {
      const d = round2(dr);
      const c = round2(cr);
      if (d === 0 && c === 0) return;
      insertLedger.run(voucherId, voucherType, voucherNo, voucherDate, accountId, d, c, narration || '');
    };

    const cashDefaultId = getSystemAccountId(db, 'Cash-in-Hand');
    const cashAccId = payload.cash_account_id ? Number(payload.cash_account_id) : cashDefaultId;
    const partyAccId = party ? party.id : getSystemAccountId(db, 'Cash Customer (Walk-in)');

    if (voucherType === 'SALES') {
      // Party Debit for full bill, then Credit if immediate payment received, Cash/Bank Debit for paid
      post(partyAccId, finalGrandTotal, 0, `Sales Invoice ${voucherNo}`);
      if (paidAmount > 0) {
        post(cashAccId, paidAmount, 0, `Received against ${voucherNo} (${paymentMode})`);
        post(partyAccId, 0, paidAmount, `Paid against ${voucherNo} (${paymentMode})`);
      }
      if (gstTaxable > 0) post(getSystemAccountId(db, 'Sales Account (GST)'), 0, gstTaxable, `Taxable Sales ${voucherNo}`);
      if (exemptTaxable > 0) post(getSystemAccountId(db, 'Sales Account (Exempt Seeds)'), 0, exemptTaxable, `Exempt Seed Sales ${voucherNo}`);
      if (cgstTotal > 0) post(getSystemAccountId(db, 'CGST Output'), 0, cgstTotal, `CGST on ${voucherNo}`);
      if (sgstTotal > 0) post(getSystemAccountId(db, 'SGST Output'), 0, sgstTotal, `SGST on ${voucherNo}`);
      if (igstTotal > 0) post(getSystemAccountId(db, 'IGST Output'), 0, igstTotal, `IGST on ${voucherNo}`);
      if (otherCharges !== 0) {
        const freightId = getSystemAccountId(db, 'Freight & Hamali Charges');
        if (otherCharges > 0) post(freightId, 0, otherCharges, payload.other_charges_label || 'Freight/Hamali');
        else post(freightId, Math.abs(otherCharges), 0, payload.other_charges_label || 'Freight/Hamali');
      }
      if (roundOff !== 0) {
        const roId = getSystemAccountId(db, 'Round Off');
        if (roundOff > 0) post(roId, 0, roundOff, `Round off ${voucherNo}`);
        else post(roId, Math.abs(roundOff), 0, `Round off ${voucherNo}`);
      }
    } else if (voucherType === 'PURCHASE') {
      post(partyAccId, 0, finalGrandTotal, `Purchase Bill ${voucherNo} (${payload.ref_no || ''})`);
      if (paidAmount > 0) {
        post(partyAccId, paidAmount, 0, `Paid against ${voucherNo}`);
        post(cashAccId, 0, paidAmount, `Payment for ${voucherNo}`);
      }
      if (gstTaxable > 0) post(getSystemAccountId(db, 'Purchase Account (GST)'), gstTaxable, 0, `Taxable Purchase ${voucherNo}`);
      if (exemptTaxable > 0) post(getSystemAccountId(db, 'Purchase Account (Exempt Seeds)'), exemptTaxable, 0, `Exempt Seed Purchase ${voucherNo}`);
      if (cgstTotal > 0) post(getSystemAccountId(db, 'CGST Input (ITC)'), cgstTotal, 0, `CGST ITC ${voucherNo}`);
      if (sgstTotal > 0) post(getSystemAccountId(db, 'SGST Input (ITC)'), sgstTotal, 0, `SGST ITC ${voucherNo}`);
      if (igstTotal > 0) post(getSystemAccountId(db, 'IGST Input (ITC)'), igstTotal, 0, `IGST ITC ${voucherNo}`);
      if (otherCharges !== 0) {
        const freightId = getSystemAccountId(db, 'Freight & Hamali Charges');
        if (otherCharges > 0) post(freightId, otherCharges, 0, payload.other_charges_label || 'Freight/Hamali');
        else post(freightId, 0, Math.abs(otherCharges), payload.other_charges_label || 'Freight/Hamali');
      }
      if (roundOff !== 0) {
        const roId = getSystemAccountId(db, 'Round Off');
        if (roundOff > 0) post(roId, roundOff, 0, `Round off ${voucherNo}`);
        else post(roId, 0, Math.abs(roundOff), `Round off ${voucherNo}`);
      }
    } else if (voucherType === 'CREDIT_NOTE') {
      // Sales Return
      post(partyAccId, 0, finalGrandTotal, `Sales Return / Credit Note ${voucherNo}`);
      if (gstTaxable > 0) post(getSystemAccountId(db, 'Sales Account (GST)'), gstTaxable, 0, `Sales Return ${voucherNo}`);
      if (exemptTaxable > 0) post(getSystemAccountId(db, 'Sales Account (Exempt Seeds)'), exemptTaxable, 0, `Exempt Sales Return ${voucherNo}`);
      if (cgstTotal > 0) post(getSystemAccountId(db, 'CGST Output'), cgstTotal, 0, `CGST Reversal ${voucherNo}`);
      if (sgstTotal > 0) post(getSystemAccountId(db, 'SGST Output'), sgstTotal, 0, `SGST Reversal ${voucherNo}`);
      if (igstTotal > 0) post(getSystemAccountId(db, 'IGST Output'), igstTotal, 0, `IGST Reversal ${voucherNo}`);
      if (roundOff !== 0) {
        const roId = getSystemAccountId(db, 'Round Off');
        if (roundOff > 0) post(roId, roundOff, 0, `Round off ${voucherNo}`);
        else post(roId, 0, Math.abs(roundOff), `Round off ${voucherNo}`);
      }
    } else if (voucherType === 'DEBIT_NOTE') {
      // Purchase Return
      post(partyAccId, finalGrandTotal, 0, `Purchase Return / Debit Note ${voucherNo}`);
      if (gstTaxable > 0) post(getSystemAccountId(db, 'Purchase Account (GST)'), 0, gstTaxable, `Purchase Return ${voucherNo}`);
      if (exemptTaxable > 0) post(getSystemAccountId(db, 'Purchase Account (Exempt Seeds)'), 0, exemptTaxable, `Exempt Purchase Return ${voucherNo}`);
      if (cgstTotal > 0) post(getSystemAccountId(db, 'CGST Input (ITC)'), 0, cgstTotal, `CGST ITC Reversal ${voucherNo}`);
      if (sgstTotal > 0) post(getSystemAccountId(db, 'SGST Input (ITC)'), 0, sgstTotal, `SGST ITC Reversal ${voucherNo}`);
      if (igstTotal > 0) post(getSystemAccountId(db, 'IGST Input (ITC)'), 0, igstTotal, `IGST ITC Reversal ${voucherNo}`);
      if (roundOff !== 0) {
        const roId = getSystemAccountId(db, 'Round Off');
        if (roundOff > 0) post(roId, 0, roundOff, `Round off ${voucherNo}`);
        else post(roId, Math.abs(roundOff), 0, `Round off ${voucherNo}`);
      }
    } else if (voucherType === 'RECEIPT') {
      if (!party) throw new Error('Party/Account is required for Receipt');
      post(cashAccId, paidAmount, 0, payload.notes || `Receipt from ${party.name}`);
      post(party.id, 0, paidAmount, payload.notes || `Receipt ${voucherNo}`);
    } else if (voucherType === 'PAYMENT') {
      if (!party) throw new Error('Party/Expense Account is required for Payment');
      post(party.id, paidAmount, 0, payload.notes || `Payment ${voucherNo}`);
      post(cashAccId, 0, paidAmount, payload.notes || `Paid to ${party.name}`);
    } else if (voucherType === 'CONTRA') {
      if (!party) throw new Error('Target Cash/Bank account is required for Contra');
      post(party.id, paidAmount, 0, payload.notes || `Contra transfer ${voucherNo}`);
      post(cashAccId, 0, paidAmount, payload.notes || `Contra transfer ${voucherNo}`);
    } else if (voucherType === 'JOURNAL') {
      if (!party) throw new Error('Debit Account is required for Journal');
      if (!payload.cash_account_id) throw new Error('Credit Account is required for Journal');
      post(party.id, paidAmount, 0, payload.notes || `Journal ${voucherNo}`);
      post(cashAccId, 0, paidAmount, payload.notes || `Journal ${voucherNo}`);
    }

    // If converting from Quotation/Challan, mark original as Converted
    if (payload.source_voucher_id) {
      db.prepare('UPDATE vouchers SET status = ?, converted_to_id = ? WHERE id = ?')
        .run('Converted', voucherId, Number(payload.source_voucher_id));
    }

    return getVoucherById(db, voucherId);
  };

  db.exec('BEGIN');
  try {
    const result = runTx();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function deleteVoucher(db, voucherId) {
  db.exec('BEGIN');
  try {
    const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(Number(voucherId));
    if (!v) throw new Error('Voucher not found');

    const lines = db.prepare('SELECT * FROM voucher_items WHERE voucher_id = ?').all(v.id);
    // Reverse stock changes
    for (const line of lines) {
      if (!line.batch_id) continue;
      if (v.voucher_type === 'SALES' || v.voucher_type === 'DEBIT_NOTE') {
        db.prepare('UPDATE batches SET qty = qty + ? WHERE id = ?').run(line.qty, line.batch_id);
      } else if (v.voucher_type === 'PURCHASE' || v.voucher_type === 'CREDIT_NOTE') {
        db.prepare('UPDATE batches SET qty = qty - ? WHERE id = ?').run(line.qty, line.batch_id);
      }
    }

    db.prepare('DELETE FROM ledger_entries WHERE voucher_id = ?').run(v.id);
    db.prepare('DELETE FROM voucher_items WHERE voucher_id = ?').run(v.id);
    db.prepare('DELETE FROM vouchers WHERE id = ?').run(v.id);
    db.exec('COMMIT');
    return { deleted: true, voucher_no: v.voucher_no };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

function getVoucherById(db, id) {
  const v = db.prepare('SELECT * FROM vouchers WHERE id = ?').get(Number(id));
  if (!v) return null;
  const items = db.prepare('SELECT * FROM voucher_items WHERE voucher_id = ? ORDER BY id ASC').all(v.id);
  const ledger = db.prepare(`
    SELECT l.*, a.name as account_name
    FROM ledger_entries l
    JOIN accounts a ON a.id = l.account_id
    WHERE l.voucher_id = ?
    ORDER BY l.id ASC
  `).all(v.id);
  const cashAccount = v.cash_account_id
    ? db.prepare('SELECT id, name FROM accounts WHERE id = ?').get(v.cash_account_id)
    : null;
  return { ...v, items, ledger, cash_account_name: cashAccount ? cashAccount.name : '' };
}

function getAccountBalances(db, asOfDate = null) {
  const dateFilter = asOfDate ? 'AND l.entry_date <= ?' : '';
  const params = asOfDate ? [asOfDate] : [];
  const rows = db.prepare(`
    SELECT
      a.*,
      COALESCE(SUM(l.debit), 0) as total_debit,
      COALESCE(SUM(l.credit), 0) as total_credit
    FROM accounts a
    LEFT JOIN ledger_entries l ON l.account_id = a.id ${dateFilter}
    GROUP BY a.id
    ORDER BY a.group_name, a.name
  `).all(...params);

  return rows.map((r) => {
    const openSigned = r.opening_type === 'Cr' ? -r.opening_balance : r.opening_balance;
    const closingSigned = round2(openSigned + r.total_debit - r.total_credit);
    return {
      ...r,
      closing_balance: Math.abs(closingSigned),
      closing_type: closingSigned >= 0 ? 'Dr' : 'Cr',
      closing_signed: closingSigned,
    };
  });
}

function getPartyLedger(db, accountId, fromDate, toDate) {
  const account = db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(accountId));
  if (!account) throw new Error('Account not found');

  const prior = db.prepare(`
    SELECT COALESCE(SUM(debit), 0) as dr, COALESCE(SUM(credit), 0) as cr
    FROM ledger_entries
    WHERE account_id = ? AND entry_date < ?
  `).get(account.id, fromDate || '1900-01-01');

  const openBase = account.opening_type === 'Cr' ? -account.opening_balance : account.opening_balance;
  const openingSigned = round2(openBase + prior.dr - prior.cr);

  const entries = db.prepare(`
    SELECT l.*, v.party_name, v.payment_mode, v.ref_no, v.notes
    FROM ledger_entries l
    JOIN vouchers v ON v.id = l.voucher_id
    WHERE l.account_id = ? AND l.entry_date >= ? AND l.entry_date <= ?
    ORDER BY l.entry_date ASC, l.id ASC
  `).all(account.id, fromDate || '1900-01-01', toDate || '2099-12-31');

  let running = openingSigned;
  const rows = entries.map((e) => {
    running = round2(running + e.debit - e.credit);
    return {
      ...e,
      balance: Math.abs(running),
      balance_type: running >= 0 ? 'Dr' : 'Cr',
    };
  });

  return {
    account,
    opening_balance: Math.abs(openingSigned),
    opening_type: openingSigned >= 0 ? 'Dr' : 'Cr',
    closing_balance: Math.abs(running),
    closing_type: running >= 0 ? 'Dr' : 'Cr',
    total_debit: round2(entries.reduce((s, e) => s + e.debit, 0)),
    total_credit: round2(entries.reduce((s, e) => s + e.credit, 0)),
    entries: rows,
  };
}

function getTrialBalance(db, fromDate, toDate) {
  const balances = getAccountBalances(db, toDate);
  const filtered = balances.filter((b) => b.closing_balance !== 0 || b.total_debit !== 0 || b.total_credit !== 0);
  let totalDr = 0;
  let totalCr = 0;
  for (const b of filtered) {
    if (b.closing_type === 'Dr') totalDr = round2(totalDr + b.closing_balance);
    else totalCr = round2(totalCr + b.closing_balance);
  }
  return { rows: filtered, total_debit: totalDr, total_credit: totalCr };
}

function getStockValuation(db) {
  const items = db.prepare(`
    SELECT i.*,
      COALESCE((SELECT SUM(b.qty) FROM batches b WHERE b.item_id = i.id), 0) as current_qty,
      COALESCE((SELECT SUM(b.qty * b.purchase_rate) FROM batches b WHERE b.item_id = i.id), 0) as stock_value
    FROM items i
    ORDER BY i.category, i.name
  `).all();
  const totalValue = round2(items.reduce((s, it) => s + Math.max(0, it.stock_value), 0));
  const openingStockValue = round2(items.reduce((s, it) => s + (it.opening_qty * it.opening_rate), 0));
  return { items, total_value: totalValue, opening_stock_value: openingStockValue };
}

function getProfitAndLoss(db, fromDate, toDate) {
  const rows = db.prepare(`
    SELECT a.id, a.name, a.group_name, a.account_type,
      COALESCE(SUM(l.debit), 0) as dr,
      COALESCE(SUM(l.credit), 0) as cr
    FROM accounts a
    LEFT JOIN ledger_entries l ON l.account_id = a.id
      AND l.entry_date >= ? AND l.entry_date <= ?
    WHERE a.group_name IN ('Sales Accounts', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Indirect Incomes')
    GROUP BY a.id
    ORDER BY a.group_name, a.name
  `).all(fromDate || '1900-01-01', toDate || '2099-12-31');

  const stock = getStockValuation(db);

  const sales = rows.filter((r) => r.group_name === 'Sales Accounts').map((r) => ({ ...r, amount: round2(r.cr - r.dr) }));
  const purchases = rows.filter((r) => r.group_name === 'Purchase Accounts').map((r) => ({ ...r, amount: round2(r.dr - r.cr) }));
  const directExp = rows.filter((r) => r.group_name === 'Direct Expenses').map((r) => ({ ...r, amount: round2(r.dr - r.cr) }));
  const indirectExp = rows.filter((r) => r.group_name === 'Indirect Expenses').map((r) => ({ ...r, amount: round2(r.dr - r.cr) }));
  const indirectInc = rows.filter((r) => r.group_name === 'Indirect Incomes').map((r) => ({ ...r, amount: round2(r.cr - r.dr) }));

  const totalSales = round2(sales.reduce((s, r) => s + r.amount, 0));
  const totalPurchases = round2(purchases.reduce((s, r) => s + r.amount, 0));
  const totalDirectExp = round2(directExp.reduce((s, r) => s + r.amount, 0));
  const totalIndirectExp = round2(indirectExp.reduce((s, r) => s + r.amount, 0));
  const totalIndirectInc = round2(indirectInc.reduce((s, r) => s + r.amount, 0));

  const openingStock = stock.opening_stock_value;
  const closingStock = stock.total_value;

  const grossProfit = round2((totalSales + closingStock) - (openingStock + totalPurchases + totalDirectExp));
  const netProfit = round2(grossProfit + totalIndirectInc - totalIndirectExp);

  return {
    opening_stock: openingStock,
    closing_stock: closingStock,
    sales,
    purchases,
    direct_expenses: directExp,
    indirect_expenses: indirectExp,
    indirect_incomes: indirectInc,
    total_sales: totalSales,
    total_purchases: totalPurchases,
    total_direct_expenses: totalDirectExp,
    total_indirect_expenses: totalIndirectExp,
    total_indirect_incomes: totalIndirectInc,
    gross_profit: grossProfit,
    net_profit: netProfit,
  };
}

function getBalanceSheet(db, asOfDate) {
  const balances = getAccountBalances(db, asOfDate);
  const pnl = getProfitAndLoss(db, '1900-01-01', asOfDate || '2099-12-31');

  const liabilities = [];
  const assets = [];

  for (const b of balances) {
    if (['Sales Accounts', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Indirect Incomes'].includes(b.group_name)) {
      continue;
    }
    if (b.closing_balance === 0) continue;
    if (b.group_name === 'Capital Account' || b.group_name === 'Sundry Creditors' || (b.group_name === 'Duties & Taxes' && b.closing_type === 'Cr')) {
      liabilities.push({ name: b.name, group_name: b.group_name, amount: b.closing_type === 'Cr' ? b.closing_balance : -b.closing_balance });
    } else if (b.group_name === 'Fixed Assets' || b.group_name === 'Sundry Debtors' || b.group_name === 'Cash-in-Hand' || b.group_name === 'Bank Accounts' || (b.group_name === 'Duties & Taxes' && b.closing_type === 'Dr')) {
      assets.push({ name: b.name, group_name: b.group_name, amount: b.closing_type === 'Dr' ? b.closing_balance : -b.closing_balance });
    }
  }

  liabilities.push({ name: 'Net Profit / (Loss) for Period', group_name: 'Profit & Loss A/c', amount: pnl.net_profit });
  assets.push({ name: 'Closing Stock (Seeds, Fertilizers & Agro)', group_name: 'Closing Stock', amount: pnl.closing_stock });

  const totalLiabilities = round2(liabilities.reduce((s, r) => s + r.amount, 0));
  const totalAssets = round2(assets.reduce((s, r) => s + r.amount, 0));

  return { liabilities, assets, total_liabilities: totalLiabilities, total_assets: totalAssets };
}

function getGstReports(db, fromDate, toDate) {
  const f = fromDate || '1900-01-01';
  const t = toDate || '2099-12-31';

  const salesVouchers = db.prepare(`
    SELECT * FROM vouchers
    WHERE voucher_type IN ('SALES', 'CREDIT_NOTE') AND status = 'Posted'
      AND voucher_date >= ? AND voucher_date <= ?
    ORDER BY voucher_date DESC, id DESC
  `).all(f, t);

  const purchaseVouchers = db.prepare(`
    SELECT * FROM vouchers
    WHERE voucher_type IN ('PURCHASE', 'DEBIT_NOTE') AND status = 'Posted'
      AND voucher_date >= ? AND voucher_date <= ?
    ORDER BY voucher_date DESC, id DESC
  `).all(f, t);

  const b2b = salesVouchers.filter((v) => v.voucher_type === 'SALES' && v.party_gstin && v.party_gstin.trim().length === 15);
  const b2cLarge = salesVouchers.filter((v) => v.voucher_type === 'SALES' && (!v.party_gstin || v.party_gstin.trim().length < 15) && v.supply_type === 'Inter-State' && v.grand_total > 250000);
  const b2cSmall = salesVouchers.filter((v) => v.voucher_type === 'SALES' && (!v.party_gstin || v.party_gstin.trim().length < 15) && !(v.supply_type === 'Inter-State' && v.grand_total > 250000));
  const creditNotes = salesVouchers.filter((v) => v.voucher_type === 'CREDIT_NOTE');

  // HSN Summary for Sales
  const hsnRows = db.prepare(`
    SELECT
      vi.hsn_code,
      vi.gst_rate,
      vi.unit,
      SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.qty ELSE vi.qty END) as total_qty,
      SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.taxable_amt ELSE vi.taxable_amt END) as taxable_value,
      SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.cgst_amt ELSE vi.cgst_amt END) as cgst,
      SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.sgst_amt ELSE vi.sgst_amt END) as sgst,
      SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.igst_amt ELSE vi.igst_amt END) as igst,
      SUM(CASE WHEN v.voucher_type = 'CREDIT_NOTE' THEN -vi.line_total ELSE vi.line_total END) as total_value
    FROM voucher_items vi
    JOIN vouchers v ON v.id = vi.voucher_id
    WHERE v.voucher_type IN ('SALES', 'CREDIT_NOTE') AND v.status = 'Posted'
      AND v.voucher_date >= ? AND v.voucher_date <= ?
    GROUP BY vi.hsn_code, vi.gst_rate, vi.unit
    ORDER BY vi.gst_rate ASC, vi.hsn_code ASC
  `).all(f, t);

  // Nil/Exempt Sales
  const exemptOutward = round2(hsnRows.filter((r) => Number(r.gst_rate) === 0).reduce((s, r) => s + r.taxable_value, 0));
  const taxableOutward = round2(hsnRows.filter((r) => Number(r.gst_rate) > 0).reduce((s, r) => s + r.taxable_value, 0));
  const outCgst = round2(hsnRows.reduce((s, r) => s + r.cgst, 0));
  const outSgst = round2(hsnRows.reduce((s, r) => s + r.sgst, 0));
  const outIgst = round2(hsnRows.reduce((s, r) => s + r.igst, 0));

  let inCgst = 0, inSgst = 0, inIgst = 0, taxableInward = 0;
  for (const pv of purchaseVouchers) {
    const sign = pv.voucher_type === 'DEBIT_NOTE' ? -1 : 1;
    taxableInward = round2(taxableInward + sign * pv.taxable_total);
    inCgst = round2(inCgst + sign * pv.cgst_total);
    inSgst = round2(inSgst + sign * pv.sgst_total);
    inIgst = round2(inIgst + sign * pv.igst_total);
  }

  return {
    gstr1: {
      b2b,
      b2c_large: b2cLarge,
      b2c_small: b2cSmall,
      credit_notes: creditNotes,
      hsn_summary: hsnRows,
      exempt_outward: exemptOutward,
      taxable_outward: taxableOutward,
    },
    gstr2b: {
      purchases: purchaseVouchers,
      taxable_inward: taxableInward,
      itc_cgst: inCgst,
      itc_sgst: inSgst,
      itc_igst: inIgst,
      total_itc: round2(inCgst + inSgst + inIgst),
    },
    gstr3b: {
      outward_taxable: taxableOutward,
      outward_exempt: exemptOutward,
      out_cgst: outCgst,
      out_sgst: outSgst,
      out_igst: outIgst,
      in_cgst: inCgst,
      in_sgst: inSgst,
      in_igst: inIgst,
      net_cgst: round2(outCgst - inCgst),
      net_sgst: round2(outSgst - inSgst),
      net_igst: round2(outIgst - inIgst),
      net_payable: round2((outCgst + outSgst + outIgst) - (inCgst + inSgst + inIgst)),
    },
  };
}

function getAgeingReport(db, groupName) {
  const parties = db.prepare('SELECT * FROM accounts WHERE group_name = ? ORDER BY name').all(groupName);
  const today = new Date();

  const results = [];
  for (const p of parties) {
    const ledger = getPartyLedger(db, p.id, '1900-01-01', '2099-12-31');
    const netBalance = p.group_name === 'Sundry Debtors'
      ? (ledger.closing_type === 'Dr' ? ledger.closing_balance : -ledger.closing_balance)
      : (ledger.closing_type === 'Cr' ? ledger.closing_balance : -ledger.closing_balance);

    if (netBalance <= 0.01) continue;

    // Allocate pending balance to latest bills (FIFO/LIFO ageing approximation)
    const billType = groupName === 'Sundry Debtors' ? 'SALES' : 'PURCHASE';
    const bills = db.prepare(`
      SELECT voucher_no, voucher_date, grand_total, credit_amount
      FROM vouchers
      WHERE party_id = ? AND voucher_type = ? AND status = 'Posted'
      ORDER BY voucher_date DESC, id DESC
    `).all(p.id, billType);

    let remaining = netBalance;
    let b0_30 = 0, b31_60 = 0, b61_90 = 0, b90_plus = 0;

    for (const bill of bills) {
      if (remaining <= 0) break;
      const alloc = Math.min(remaining, bill.grand_total);
      const diffDays = Math.max(0, Math.floor((today - new Date(bill.voucher_date)) / 86400000));
      if (diffDays <= 30) b0_30 = round2(b0_30 + alloc);
      else if (diffDays <= 60) b31_60 = round2(b31_60 + alloc);
      else if (diffDays <= 90) b61_90 = round2(b61_90 + alloc);
      else b90_plus = round2(b90_plus + alloc);
      remaining = round2(remaining - alloc);
    }

    if (remaining > 0) {
      b90_plus = round2(b90_plus + remaining); // Opening balance / older bills
    }

    results.push({
      account_id: p.id,
      name: p.name,
      phone: p.phone,
      credit_limit: p.credit_limit,
      credit_days: p.credit_days,
      total_due: round2(netBalance),
      bucket_0_30: b0_30,
      bucket_31_60: b31_60,
      bucket_61_90: b61_90,
      bucket_90_plus: b90_plus,
    });
  }
  return results;
}

function getDashboardData(db) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;

  const todaySales = db.prepare(`
    SELECT COALESCE(SUM(grand_total), 0) as total, COUNT(*) as count
    FROM vouchers WHERE voucher_type = 'SALES' AND status = 'Posted' AND voucher_date = ?
  `).get(today);

  const monthSales = db.prepare(`
    SELECT COALESCE(SUM(grand_total), 0) as total, COUNT(*) as count
    FROM vouchers WHERE voucher_type = 'SALES' AND status = 'Posted' AND voucher_date >= ?
  `).get(monthStart);

  const monthPurchase = db.prepare(`
    SELECT COALESCE(SUM(grand_total), 0) as total, COUNT(*) as count
    FROM vouchers WHERE voucher_type = 'PURCHASE' AND status = 'Posted' AND voucher_date >= ?
  `).get(monthStart);

  const balances = getAccountBalances(db);
  const totalReceivables = round2(balances.filter((b) => b.group_name === 'Sundry Debtors' && b.closing_type === 'Dr').reduce((s, b) => s + b.closing_balance, 0));
  const totalPayables = round2(balances.filter((b) => b.group_name === 'Sundry Creditors' && b.closing_type === 'Cr').reduce((s, b) => s + b.closing_balance, 0));
  const cashBankBalance = round2(balances.filter((b) => (b.group_name === 'Cash-in-Hand' || b.group_name === 'Bank Accounts')).reduce((s, b) => s + b.closing_signed, 0));

  const stock = getStockValuation(db);
  const lowStockItems = stock.items.filter((i) => i.current_qty <= i.min_stock);

  const expiringBatches = db.prepare(`
    SELECT b.*, i.name as item_name, i.unit, i.code
    FROM batches b
    JOIN items i ON i.id = b.item_id
    WHERE b.qty > 0 AND b.expiry_date != '' AND b.expiry_date <= date('now', '+90 days')
    ORDER BY b.expiry_date ASC
    LIMIT 10
  `).all();

  const recentVouchers = db.prepare(`
    SELECT id, voucher_type, voucher_no, voucher_date, party_name, payment_mode, grand_total, status
    FROM vouchers
    ORDER BY voucher_date DESC, id DESC
    LIMIT 10
  `).all();

  // Monthly trend (last 6 months)
  const monthlyTrend = db.prepare(`
    SELECT substr(voucher_date, 1, 7) as ym,
      SUM(CASE WHEN voucher_type = 'SALES' THEN grand_total ELSE 0 END) as sales,
      SUM(CASE WHEN voucher_type = 'PURCHASE' THEN grand_total ELSE 0 END) as purchase
    FROM vouchers
    WHERE status = 'Posted' AND voucher_type IN ('SALES', 'PURCHASE')
    GROUP BY ym
    ORDER BY ym ASC
    LIMIT 8
  `).all();

  return {
    today_sales: todaySales,
    month_sales: monthSales,
    month_purchase: monthPurchase,
    total_receivables: totalReceivables,
    total_payables: totalPayables,
    cash_bank_balance: cashBankBalance,
    stock_value: stock.total_value,
    total_items: stock.items.length,
    low_stock_items: lowStockItems,
    expiring_batches: expiringBatches,
    recent_vouchers: recentVouchers,
    monthly_trend: monthlyTrend,
  };
}

module.exports = {
  round2,
  createVoucher,
  deleteVoucher,
  getVoucherById,
  getAccountBalances,
  getPartyLedger,
  getTrialBalance,
  getStockValuation,
  getProfitAndLoss,
  getBalanceSheet,
  getGstReports,
  getAgeingReport,
  getDashboardData,
};

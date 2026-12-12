window.VouchersView = {
  state: {
    accounts: [],
    items: [],
    company: null,
    lines: [],
    voucherType: 'SALES',
    rateTier: 'sale_rate',
    sourceVoucherId: null,
  },

  async loadBaseData() {
    const [accounts, items, company] = await Promise.all([
      API.get('/api/accounts'),
      API.get('/api/items'),
      API.get('/api/company'),
    ]);
    this.state.accounts = accounts;
    this.state.items = items;
    this.state.company = company;
  },

  async renderItemVoucherForm(container, voucherType = 'SALES', prefill = null) {
    await this.loadBaseData();
    this.state.voucherType = voucherType;
    this.state.sourceVoucherId = prefill ? prefill.source_voucher_id || null : null;

    const isPurchase = voucherType === 'PURCHASE' || voucherType === 'DEBIT_NOTE';
    const isQuoteOrChallan = voucherType === 'QUOTATION' || voucherType === 'CHALLAN';

    const partyGroups = isPurchase
      ? ['Sundry Creditors', 'Sundry Debtors']
      : ['Sundry Debtors', 'Sundry Creditors'];

    const parties = this.state.accounts.filter((a) => partyGroups.includes(a.group_name));
    const cashBanks = this.state.accounts.filter((a) => ['Cash-in-Hand', 'Bank Accounts'].includes(a.group_name));

    const titles = {
      SALES: 'Sales Invoice (Tax Invoice / Bill of Supply)',
      PURCHASE: 'Purchase Voucher (Stock Inward & ITC)',
      QUOTATION: 'Estimate / Quotation',
      CHALLAN: 'Delivery Challan',
      CREDIT_NOTE: 'Credit Note (Sales Return)',
      DEBIT_NOTE: 'Debit Note (Purchase Return)',
    };

    const defaultParty = prefill?.party_id
      ? parties.find((p) => p.id === prefill.party_id)
      : (!isPurchase ? parties.find((p) => p.name.includes('Walk-in')) || parties[0] : parties[0]);

    this.state.lines = prefill?.items?.length
      ? prefill.items.map((l) => ({ ...l }))
      : [this.blankLine()];

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${titles[voucherType] || voucherType}</h2>
            <div style="font-size:12px;color:var(--text-muted)">
              Company State: <strong>${esc(this.state.company.state_code)} - ${esc(this.state.company.state_name)}</strong>
              • GST auto-switches between CGST+SGST &amp; IGST
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            ${voucherType === 'QUOTATION' || voucherType === 'CHALLAN' ? `
              <select id="vSubTypeSelect" class="inline-input" style="width:auto">
                <option value="QUOTATION" ${voucherType === 'QUOTATION' ? 'selected' : ''}>Quotation / Estimate</option>
                <option value="CHALLAN" ${voucherType === 'CHALLAN' ? 'selected' : ''}>Delivery Challan</option>
              </select>
            ` : ''}
            ${voucherType === 'CREDIT_NOTE' || voucherType === 'DEBIT_NOTE' ? `
              <select id="vSubTypeSelect" class="inline-input" style="width:auto">
                <option value="CREDIT_NOTE" ${voucherType === 'CREDIT_NOTE' ? 'selected' : ''}>Credit Note (Sales Return)</option>
                <option value="DEBIT_NOTE" ${voucherType === 'DEBIT_NOTE' ? 'selected' : ''}>Debit Note (Purchase Return)</option>
              </select>
            ` : ''}
            ${!isPurchase ? `
              <select id="rateTierSelect" class="inline-input" style="width:auto" title="Pricing Tier">
                <option value="sale_rate">Retail Rate</option>
                <option value="wholesale_rate">Wholesale / Dealer Rate</option>
              </select>
            ` : ''}
            <button class="btn btn-sm btn-outline" onclick="VouchersView.openQuickPartyModal()">+ New Party</button>
          </div>
        </div>

        <div class="form-grid" style="margin-bottom:12px">
          <div class="field">
            <label>Party / Customer / Supplier *</label>
            <select id="vPartyId">
              ${parties.map((p) => `<option value="${p.id}" ${defaultParty && p.id === defaultParty.id ? 'selected' : ''}>${esc(p.name)} (${fmtRs(p.closing_balance)} ${p.closing_type})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Voucher Date *</label>
            <input type="date" id="vDate" value="${prefill?.voucher_date || todayIso()}" />
          </div>
          <div class="field">
            <label>Place of Supply (State)</label>
            <select id="vStateCode">
              ${INDIAN_STATES.map(([code, name]) => `<option value="${code}">${code} - ${esc(name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>${isPurchase ? 'Supplier Bill No.' : 'Invoice / Ref No.'}</label>
            <input type="text" id="vRefNo" placeholder="${isPurchase ? 'e.g. SUP/26/104' : 'Optional PO / Ref No'}" value="${esc(prefill?.ref_no || '')}" />
          </div>
          <div class="field">
            <label>Party GSTIN</label>
            <input type="text" id="vPartyGstin" placeholder="15-digit GSTIN (optional)" />
          </div>
          <div class="field">
            <label>Supply Type</label>
            <input type="text" id="vSupplyType" readonly style="background:#f1f5f9;font-weight:700" />
          </div>
        </div>

        <div id="partyInfoStrip" style="font-size:12px;padding:6px 10px;background:var(--surface-alt);border:1px solid var(--border);border-radius:6px;margin-bottom:12px"></div>

        <!-- Line Items Grid -->
        <div class="table-wrap">
          <table id="linesTable">
            <thead>
              <tr>
                <th style="width:220px">Item / Seed / Agro Input</th>
                <th style="width:140px">${isPurchase ? 'Batch / Lot &amp; Exp' : 'Batch / Godown'}</th>
                <th style="width:72px" class="num">Qty</th>
                <th style="width:65px">Unit</th>
                <th style="width:90px" class="num">Rate (₹)</th>
                <th style="width:65px" class="num">Disc %</th>
                <th style="width:85px" class="num">Taxable</th>
                <th style="width:65px" class="num">GST %</th>
                <th style="width:95px" class="num">Total (₹)</th>
                <th style="width:40px"></th>
              </tr>
            </thead>
            <tbody id="linesTbody"></tbody>
          </table>
        </div>

        <div style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
          <button class="btn btn-sm btn-outline" id="addLineBtn">+ Add Item Row</button>
          <span style="font-size:12px;color:var(--text-muted)">Tip: Seeds (HSN 1001/1205/1209) carry 0% Exempt GST; Fertilizers 5%; Pesticides &amp; Sprayers 18%.</span>
        </div>

        <div class="invoice-footer-grid">
          <div class="card" style="margin:0;background:var(--surface-alt)">
            <div class="form-grid">
              ${!isQuoteOrChallan ? `
                <div class="field">
                  <label>Payment Mode</label>
                  <select id="vPayMode">
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI / PhonePe / GPay</option>
                    <option value="Bank">Bank / NEFT / Cheque</option>
                    <option value="Credit">Credit (Udhar)</option>
                    <option value="Split">Split (Part Paid + Udhar)</option>
                  </select>
                </div>
                <div class="field" id="cashAccField">
                  <label>Cash / Bank Ledger</label>
                  <select id="vCashAccId">
                    ${cashBanks.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}
                  </select>
                </div>
                <div class="field" id="paidAmtField" style="display:none">
                  <label>Paid Now (₹)</label>
                  <input type="number" step="0.01" id="vPaidAmount" value="0" />
                </div>
              ` : ''}
              <div class="field">
                <label>Transport / Vehicle No.</label>
                <input type="text" id="vVehicleNo" placeholder="e.g. UP-80-BT-4921" value="${esc(prefill?.vehicle_no || '')}" />
              </div>
              <div class="field">
                <label>e-Way Bill / LR No.</label>
                <input type="text" id="vEway" placeholder="Optional e-Way / LR No" value="${esc(prefill?.eway_bill_no || '')}" />
              </div>
            </div>
            <div class="field" style="margin-top:8px">
              <label>Remarks / Narration</label>
              <input type="text" id="vNotes" placeholder="Crop season notes, delivery remarks..." value="${esc(prefill?.notes || '')}" />
            </div>
          </div>

          <div class="totals-box">
            <div class="total-row"><span>Gross Subtotal:</span><strong id="tSubtotal">₹0.00</strong></div>
            <div class="total-row"><span>Item Discount:</span><strong id="tDiscount">₹0.00</strong></div>
            <div class="total-row"><span>Taxable Value:</span><strong id="tTaxable">₹0.00</strong></div>
            <div class="total-row" id="rowCgst"><span>CGST:</span><strong id="tCgst">₹0.00</strong></div>
            <div class="total-row" id="rowSgst"><span>SGST:</span><strong id="tSgst">₹0.00</strong></div>
            <div class="total-row" id="rowIgst" style="display:none"><span>IGST:</span><strong id="tIgst">₹0.00</strong></div>
            <div class="total-row" style="align-items:center">
              <span>Freight / Hamali (₹):</span>
              <input type="number" step="0.01" id="vOtherCharges" class="inline-input" style="width:100px;text-align:right" value="${Number(prefill?.other_charges || 0)}" />
            </div>
            <div class="total-row"><span>Round Off:</span><span id="tRoundOff">₹0.00</span></div>
            <div class="total-row grand"><span>Net Total:</span><span id="tGrandTotal">₹0.00</span></div>
            <div style="font-size:11px;color:var(--text-muted);margin-top:4px" id="tWords"></div>
          </div>
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap">
          <button class="btn btn-outline" onclick="App.navigate('voucher-list')">Cancel</button>
          <button class="btn btn-outline" id="saveOnlyBtn">Save Voucher</button>
          <button class="btn btn-primary" id="savePrintA4Btn">💾 Save &amp; Print A4</button>
          ${voucherType === 'SALES' ? `<button class="btn btn-primary" style="background:#0f766e" id="savePrintThermalBtn">🧾 Save &amp; Thermal Receipt</button>` : ''}
        </div>
      </div>
    `;

    // Bind events
    const subSel = document.getElementById('vSubTypeSelect');
    if (subSel) {
      subSel.addEventListener('change', (e) => {
        this.renderItemVoucherForm(container, e.target.value);
      });
    }

    const tierSel = document.getElementById('rateTierSelect');
    if (tierSel) {
      tierSel.value = this.state.rateTier;
      tierSel.addEventListener('change', (e) => {
        this.state.rateTier = e.target.value;
        this.state.lines.forEach((l) => {
          const item = this.state.items.find((it) => it.id === Number(l.item_id));
          if (item) l.rate = Number(item[this.state.rateTier] || item.sale_rate);
        });
        this.renderLines();
      });
    }

    document.getElementById('vPartyId').addEventListener('change', () => this.syncPartyDetails());
    document.getElementById('vStateCode').addEventListener('change', () => this.recalcTotals());
    document.getElementById('vOtherCharges').addEventListener('input', () => this.recalcTotals());
    document.getElementById('addLineBtn').addEventListener('click', () => {
      this.state.lines.push(this.blankLine());
      this.renderLines();
    });

    const payModeEl = document.getElementById('vPayMode');
    if (payModeEl) {
      payModeEl.addEventListener('change', () => {
        const mode = payModeEl.value;
        document.getElementById('cashAccField').style.display = mode === 'Credit' ? 'none' : 'flex';
        document.getElementById('paidAmtField').style.display = mode === 'Split' ? 'flex' : 'none';
        const cashSel = document.getElementById('vCashAccId');
        if (mode === 'UPI') {
          const upi = cashBanks.find((c) => c.name.includes('UPI'));
          if (upi) cashSel.value = upi.id;
        } else if (mode === 'Bank') {
          const bnk = cashBanks.find((c) => c.group_name === 'Bank Accounts' && !c.name.includes('UPI'));
          if (bnk) cashSel.value = bnk.id;
        } else if (mode === 'Cash') {
          const csh = cashBanks.find((c) => c.group_name === 'Cash-in-Hand');
          if (csh) cashSel.value = csh.id;
        }
      });
    }

    document.getElementById('saveOnlyBtn').addEventListener('click', () => this.submitVoucher(null));
    document.getElementById('savePrintA4Btn').addEventListener('click', () => this.submitVoucher('a4'));
    const thermalBtn = document.getElementById('savePrintThermalBtn');
    if (thermalBtn) thermalBtn.addEventListener('click', () => this.submitVoucher('thermal'));

    this.syncPartyDetails();
    this.renderLines();
  },

  blankLine() {
    return {
      item_id: '',
      batch_id: '',
      batch_no: '',
      godown: 'Main Shop',
      expiry_date: '',
      qty: 1,
      unit: 'Pkt',
      rate: 0,
      discount_pct: 0,
      gst_rate: 0,
    };
  },

  syncPartyDetails() {
    const partyId = Number(document.getElementById('vPartyId').value);
    const party = this.state.accounts.find((a) => a.id === partyId);
    if (!party) return;

    document.getElementById('vStateCode').value = String(party.state_code || this.state.company.state_code || '09').padStart(2, '0');
    document.getElementById('vPartyGstin').value = party.gstin || '';

    const warnLimit = party.credit_limit > 0 && party.closing_type === 'Dr' && party.closing_balance > party.credit_limit
      ? `<span class="badge badge-red">Credit Limit Exceeded (${fmtRs(party.credit_limit)})</span>`
      : '';

    document.getElementById('partyInfoStrip').innerHTML = `
      <strong>${esc(party.name)}</strong> • Ph: ${esc(party.phone || '-')} • Addr: ${esc(party.address || '-')}, ${esc(party.city || '')}
      • Current Balance: <strong>${fmtRs(party.closing_balance)} ${party.closing_type}</strong> ${warnLimit}
    `;
    this.recalcTotals();
  },

  isInterState() {
    const sc = document.getElementById('vStateCode')?.value || '09';
    const compSc = String(this.state.company?.state_code || '09').padStart(2, '0');
    return String(sc).padStart(2, '0') !== compSc;
  },

  renderLines() {
    const tbody = document.getElementById('linesTbody');
    const isPurchase = this.state.voucherType === 'PURCHASE' || this.state.voucherType === 'DEBIT_NOTE';

    tbody.innerHTML = this.state.lines.map((line, idx) => {
      const item = this.state.items.find((it) => it.id === Number(line.item_id));
      const batches = item ? item.batches : [];

      const batchHtml = isPurchase
        ? `<div style="display:flex;flex-direction:column;gap:3px">
             <input type="text" class="inline-input" placeholder="Batch/Lot No" value="${esc(line.batch_no || '')}" onchange="VouchersView.updateLineField(${idx}, 'batch_no', this.value)" />
             <input type="date" class="inline-input" title="Expiry Date" value="${esc(line.expiry_date || '')}" onchange="VouchersView.updateLineField(${idx}, 'expiry_date', this.value)" />
           </div>`
        : `<select class="inline-input" onchange="VouchersView.onBatchChange(${idx}, this.value)">
             <option value="">Auto (FEFO)</option>
             ${batches.map((b) => `<option value="${b.id}" ${Number(line.batch_id) === b.id ? 'selected' : ''}>${esc(b.batch_no)} (${b.qty} ${esc(item?.unit || '')}${b.expiry_date ? ' • Exp ' + fmtDate(b.expiry_date) : ''})</option>`).join('')}
           </select>`;

      return `
        <tr>
          <td>
            <select class="inline-input" onchange="VouchersView.onItemChange(${idx}, this.value)">
              <option value="">-- Select Seed / Item --</option>
              ${this.state.items.map((it) => `<option value="${it.id}" ${Number(line.item_id) === it.id ? 'selected' : ''}>${esc(it.name)} [Stock: ${it.current_qty} ${esc(it.unit)}]</option>`).join('')}
            </select>
          </td>
          <td>${batchHtml}</td>
          <td><input type="number" step="0.01" min="0.01" class="inline-input num" value="${line.qty}" oninput="VouchersView.updateLineField(${idx}, 'qty', this.value)" /></td>
          <td><input type="text" class="inline-input" value="${esc(line.unit || '')}" onchange="VouchersView.updateLineField(${idx}, 'unit', this.value)" /></td>
          <td><input type="number" step="0.01" class="inline-input num" value="${line.rate}" oninput="VouchersView.updateLineField(${idx}, 'rate', this.value)" /></td>
          <td><input type="number" step="0.1" class="inline-input num" value="${line.discount_pct || 0}" oninput="VouchersView.updateLineField(${idx}, 'discount_pct', this.value)" /></td>
          <td class="num" id="lineTaxable_${idx}">0.00</td>
          <td>
            <select class="inline-input num" onchange="VouchersView.updateLineField(${idx}, 'gst_rate', this.value)">
              ${[0, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(line.gst_rate) === r ? 'selected' : ''}>${r}%</option>`).join('')}
            </select>
          </td>
          <td class="num"><strong id="lineTotal_${idx}">0.00</strong></td>
          <td class="center"><button class="btn btn-xs btn-danger-outline" onclick="VouchersView.removeLine(${idx})">✕</button></td>
        </tr>
      `;
    }).join('');

    this.recalcTotals();
  },

  onItemChange(idx, itemId) {
    const item = this.state.items.find((it) => it.id === Number(itemId));
    const line = this.state.lines[idx];
    if (!item) {
      line.item_id = '';
      this.renderLines();
      return;
    }
    const isPurchase = this.state.voucherType === 'PURCHASE' || this.state.voucherType === 'DEBIT_NOTE';
    line.item_id = item.id;
    line.unit = item.unit;
    line.gst_rate = item.gst_rate;
    line.rate = isPurchase ? item.purchase_rate : (item[this.state.rateTier] || item.sale_rate);
    const firstBatch = item.batches && item.batches[0];
    if (firstBatch && !isPurchase) {
      line.batch_id = firstBatch.id;
      line.batch_no = firstBatch.batch_no;
    } else if (isPurchase) {
      line.batch_no = `LOT-${todayIso().replace(/-/g, '').slice(2)}`;
    }
    this.renderLines();
  },

  onBatchChange(idx, batchId) {
    const line = this.state.lines[idx];
    line.batch_id = batchId ? Number(batchId) : '';
    const item = this.state.items.find((it) => it.id === Number(line.item_id));
    const batch = item?.batches?.find((b) => b.id === Number(batchId));
    if (batch) {
      line.batch_no = batch.batch_no;
      line.godown = batch.godown;
    }
    this.recalcTotals();
  },

  updateLineField(idx, field, val) {
    const numFields = ['qty', 'rate', 'discount_pct', 'gst_rate'];
    this.state.lines[idx][field] = numFields.includes(field) ? Number(val || 0) : val;
    this.recalcTotals();
  },

  removeLine(idx) {
    if (this.state.lines.length <= 1) return;
    this.state.lines.splice(idx, 1);
    this.renderLines();
  },

  recalcTotals() {
    const inter = this.isInterState();
    const supplyEl = document.getElementById('vSupplyType');
    if (supplyEl) supplyEl.value = inter ? 'Inter-State (IGST)' : 'Intra-State (CGST + SGST)';

    document.getElementById('rowCgst').style.display = inter ? 'none' : 'flex';
    document.getElementById('rowSgst').style.display = inter ? 'none' : 'flex';
    document.getElementById('rowIgst').style.display = inter ? 'flex' : 'none';

    let sub = 0, disc = 0, taxVal = 0, cgst = 0, sgst = 0, igst = 0;

    this.state.lines.forEach((l, idx) => {
      const qty = Number(l.qty || 0);
      const rate = Number(l.rate || 0);
      const dp = Number(l.discount_pct || 0);
      const gross = qty * rate;
      const dAmt = gross * dp / 100;
      const taxable = gross - dAmt;
      const gst = Number(l.gst_rate || 0);
      const taxAmt = taxable * gst / 100;
      const lineTot = taxable + taxAmt;

      sub += gross;
      disc += dAmt;
      taxVal += taxable;
      if (inter) igst += taxAmt;
      else { cgst += taxAmt / 2; sgst += taxAmt / 2; }

      const taxCell = document.getElementById(`lineTaxable_${idx}`);
      const totCell = document.getElementById(`lineTotal_${idx}`);
      if (taxCell) taxCell.textContent = fmtNum(taxable);
      if (totCell) totCell.textContent = fmtNum(lineTot);
    });

    const other = Number(document.getElementById('vOtherCharges')?.value || 0);
    const raw = taxVal + cgst + sgst + igst + other;
    const grand = Math.round(raw);
    const roundOff = grand - raw;

    document.getElementById('tSubtotal').textContent = fmtRs(sub);
    document.getElementById('tDiscount').textContent = `-${fmtRs(disc)}`;
    document.getElementById('tTaxable').textContent = fmtRs(taxVal);
    document.getElementById('tCgst').textContent = fmtRs(cgst);
    document.getElementById('tSgst').textContent = fmtRs(sgst);
    document.getElementById('tIgst').textContent = fmtRs(igst);
    document.getElementById('tRoundOff').textContent = fmtRs(roundOff);
    document.getElementById('tGrandTotal').textContent = fmtRs(grand);
    document.getElementById('tWords').textContent = amountInWords(grand);
  },

  async submitVoucher(printMode) {
    try {
      const validLines = this.state.lines.filter((l) => l.item_id && Number(l.qty) > 0);
      if (validLines.length === 0) return toast('Please add at least one item', 'error');

      const stateCode = document.getElementById('vStateCode').value;
      const stTuple = INDIAN_STATES.find((s) => s[0] === stateCode);

      const payload = {
        voucher_type: this.state.voucherType,
        voucher_date: document.getElementById('vDate').value,
        party_id: Number(document.getElementById('vPartyId').value),
        party_gstin: document.getElementById('vPartyGstin').value.trim(),
        party_state_code: stateCode,
        party_state_name: stTuple ? stTuple[1] : 'Uttar Pradesh',
        ref_no: document.getElementById('vRefNo').value.trim(),
        payment_mode: document.getElementById('vPayMode')?.value || 'Credit',
        cash_account_id: document.getElementById('vCashAccId')?.value ? Number(document.getElementById('vCashAccId').value) : null,
        paid_amount: Number(document.getElementById('vPaidAmount')?.value || 0),
        other_charges: Number(document.getElementById('vOtherCharges')?.value || 0),
        vehicle_no: document.getElementById('vVehicleNo').value.trim(),
        eway_bill_no: document.getElementById('vEway').value.trim(),
        notes: document.getElementById('vNotes').value.trim(),
        source_voucher_id: this.state.sourceVoucherId,
        items: validLines,
      };

      const created = await API.post('/api/vouchers', payload);
      toast(`Saved ${created.voucher_no} (${fmtRs(created.grand_total)})`, 'success');
      if (printMode) {
        await PrintView.open(created.id, printMode);
      }
      App.navigate('voucher-list');
    } catch (err) {
      toast(err.message, 'error');
    }
  },

  openQuickPartyModal() {
    openModal('Quick Add Party / Farmer / Supplier', `
      <form id="quickPartyForm" class="form-grid">
        <div class="field"><label>Party Name *</label><input name="name" required /></div>
        <div class="field"><label>Group *</label>
          <select name="group_name">
            <option value="Sundry Debtors">Sundry Debtors (Customer / Farmer)</option>
            <option value="Sundry Creditors">Sundry Creditors (Supplier)</option>
          </select>
        </div>
        <div class="field"><label>Mobile</label><input name="phone" /></div>
        <div class="field"><label>GSTIN</label><input name="gstin" id="qpGstin" maxlength="15" /></div>
        <div class="field"><label>State</label>
          <select name="state_code" id="qpState">
            ${INDIAN_STATES.map(([c, n]) => `<option value="${c}" ${c === '09' ? 'selected' : ''}>${c} - ${esc(n)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Address / Village</label><input name="address" /></div>
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Party</button>
        </div>
      </form>
    `);
    document.getElementById('qpGstin').addEventListener('input', (e) => {
      const st = stateFromGstin(e.target.value.trim());
      if (st) document.getElementById('qpState').value = st.code;
    });
    document.getElementById('quickPartyForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const data = Object.fromEntries(fd.entries());
      const st = INDIAN_STATES.find((s) => s[0] === data.state_code);
      data.state_name = st ? st[1] : 'Uttar Pradesh';
      try {
        const created = await API.post('/api/accounts', data);
        toast(`Added ${created.name}`);
        closeModal();
        await this.loadBaseData();
        const sel = document.getElementById('vPartyId');
        if (sel) {
          const opt = document.createElement('option');
          opt.value = created.id;
          opt.textContent = `${created.name} (₹0.00 Dr)`;
          sel.appendChild(opt);
          sel.value = created.id;
          this.syncPartyDetails();
        }
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  },

  // Accounting Vouchers: Receipt, Payment, Contra, Journal
  async renderAccountingForm(container, defaultType = 'RECEIPT') {
    await this.loadBaseData();
    const accounts = this.state.accounts;
    const cashBanks = accounts.filter((a) => ['Cash-in-Hand', 'Bank Accounts'].includes(a.group_name));

    const renderBody = (vType) => {
      const isContra = vType === 'CONTRA';
      const isJournal = vType === 'JOURNAL';
      const leftLabel = isJournal ? 'Debit Account (Dr) *' : isContra ? 'Deposit To / Receiving A/c (Dr) *' : (vType === 'RECEIPT' ? 'Received From (Party / A/c) *' : 'Paid To (Party / Expense A/c) *');
      const rightLabel = isJournal ? 'Credit Account (Cr) *' : isContra ? 'Withdraw From A/c (Cr) *' : 'Cash / Bank Account *';

      const leftList = isContra ? cashBanks : accounts;
      const rightList = (isContra || !isJournal) ? cashBanks : accounts;

      container.innerHTML = `
        <div class="card" style="max-width:780px">
          <div class="card-header">
            <h2 class="card-title">Accounting Voucher Entry</h2>
            <div class="tabs" style="margin:0;border:none">
              ${['RECEIPT', 'PAYMENT', 'CONTRA', 'JOURNAL'].map((t) => `
                <button class="tab-btn ${vType === t ? 'active' : ''}" onclick="VouchersView.renderAccountingForm(document.getElementById('mainContent'), '${t}')">${t}</button>
              `).join('')}
            </div>
          </div>

          <form id="accVoucherForm" class="form-grid">
            <div class="field">
              <label>Voucher Date *</label>
              <input type="date" name="voucher_date" value="${todayIso()}" required />
            </div>
            <div class="field">
              <label>Reference / Cheque / UPI No.</label>
              <input type="text" name="ref_no" placeholder="e.g. UPI-993812 / Chq 1042" />
            </div>
            <div class="field" style="grid-column:1/-1">
              <label>${leftLabel}</label>
              <select name="party_id" required>
                <option value="">-- Select Account --</option>
                ${leftList.map((a) => `<option value="${a.id}">${esc(a.name)} [${esc(a.group_name)}] — Bal: ${fmtRs(a.closing_balance)} ${a.closing_type}</option>`).join('')}
              </select>
            </div>
            <div class="field" style="grid-column:1/-1">
              <label>${rightLabel}</label>
              <select name="cash_account_id" required>
                ${rightList.map((a) => `<option value="${a.id}">${esc(a.name)} [${esc(a.group_name)}] — Bal: ${fmtRs(a.closing_balance)} ${a.closing_type}</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Amount (₹) *</label>
              <input type="number" step="0.01" min="0.01" name="paid_amount" required style="font-size:16px;font-weight:700" />
            </div>
            <div class="field">
              <label>Payment Mode</label>
              <select name="payment_mode">
                <option value="Cash">Cash</option>
                <option value="UPI">UPI</option>
                <option value="Bank">Bank / NEFT / Cheque</option>
                <option value="Adjustment">Journal / Adjustment</option>
              </select>
            </div>
            <div class="field" style="grid-column:1/-1">
              <label>Narration / Remarks</label>
              <input type="text" name="notes" placeholder="e.g. Received against pending bill, Shop rent paid..." />
            </div>
            <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:10px;margin-top:8px">
              <button type="button" class="btn btn-outline" onclick="App.navigate('voucher-list')">View All Vouchers</button>
              <button type="submit" class="btn btn-primary">Post ${vType} Voucher</button>
            </div>
          </form>
        </div>
      `;

      document.getElementById('accVoucherForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const payload = Object.fromEntries(fd.entries());
        payload.voucher_type = vType;
        payload.party_id = Number(payload.party_id);
        payload.cash_account_id = Number(payload.cash_account_id);
        payload.paid_amount = Number(payload.paid_amount);
        try {
          const created = await API.post('/api/vouchers', payload);
          toast(`Posted ${created.voucher_no} (${fmtRs(created.grand_total)})`, 'success');
          e.target.reset();
          this.renderAccountingForm(container, vType);
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    };

    renderBody(defaultType);
  },

  async renderList(container) {
    const vouchers = await API.get('/api/vouchers');

    const draw = (rows) => {
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">All Vouchers &amp; Bills Register</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <select id="filterType" class="inline-input" style="width:auto">
                <option value="ALL">All Types</option>
                <option value="SALES">Sales Invoices</option>
                <option value="PURCHASE">Purchases</option>
                <option value="QUOTATION">Quotations</option>
                <option value="CHALLAN">Delivery Challans</option>
                <option value="CREDIT_NOTE">Credit Notes</option>
                <option value="DEBIT_NOTE">Debit Notes</option>
                <option value="RECEIPT">Receipts</option>
                <option value="PAYMENT">Payments</option>
                <option value="CONTRA">Contra</option>
                <option value="JOURNAL">Journal</option>
              </select>
              <input type="text" id="filterQ" class="inline-input" style="width:200px" placeholder="Search bill no / party..." />
              <button class="btn btn-sm btn-outline" id="applyFilterBtn">Filter</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Voucher No</th>
                  <th>Type</th>
                  <th>Party / Account</th>
                  <th>Supply / Mode</th>
                  <th class="num">Taxable</th>
                  <th class="num">GST</th>
                  <th class="num">Grand Total</th>
                  <th>Status</th>
                  <th class="center">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${rows.length === 0 ? '<tr><td colspan="10" class="center">No matching vouchers found.</td></tr>' : rows.map((v) => `
                  <tr>
                    <td>${fmtDate(v.voucher_date)}</td>
                    <td><strong>${esc(v.voucher_no)}</strong></td>
                    <td><span class="badge badge-blue">${esc(v.voucher_type)}</span></td>
                    <td>${esc(v.party_name || '-')}</td>
                    <td>${esc(v.payment_mode || '-')}</td>
                    <td class="num">${v.taxable_total ? fmtNum(v.taxable_total) : '-'}</td>
                    <td class="num">${(v.cgst_total + v.sgst_total + v.igst_total) > 0 ? fmtNum(v.cgst_total + v.sgst_total + v.igst_total) : '-'}</td>
                    <td class="num"><strong>${fmtRs(v.grand_total)}</strong></td>
                    <td><span class="badge ${v.status === 'Posted' ? 'badge-green' : 'badge-amber'}">${esc(v.status)}</span></td>
                    <td class="center" style="white-space:nowrap">
                      <button class="btn btn-xs btn-outline" onclick="PrintView.open(${v.id}, 'a4')">A4</button>
                      ${v.voucher_type === 'SALES' ? `<button class="btn btn-xs btn-outline" onclick="PrintView.open(${v.id}, 'thermal')">80mm</button>` : ''}
                      ${(v.voucher_type === 'QUOTATION' || v.voucher_type === 'CHALLAN') && v.status === 'Posted'
                        ? `<button class="btn btn-xs btn-primary" onclick="VouchersView.convertToSale(${v.id})">→ Bill</button>` : ''}
                      <button class="btn btn-xs btn-danger-outline" onclick="VouchersView.deleteVoucher(${v.id}, '${esc(v.voucher_no)}')">Del</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('applyFilterBtn').addEventListener('click', async () => {
        const t = document.getElementById('filterType').value;
        const q = document.getElementById('filterQ').value.trim();
        const filtered = await API.get(`/api/vouchers?type=${encodeURIComponent(t)}&q=${encodeURIComponent(q)}`);
        draw(filtered);
        document.getElementById('filterType').value = t;
        document.getElementById('filterQ').value = q;
      });
    };

    draw(vouchers);
  },

  async convertToSale(voucherId) {
    try {
      const src = await API.get(`/api/vouchers/${voucherId}`);
      await this.renderItemVoucherForm(document.getElementById('mainContent'), 'SALES', {
        ...src,
        source_voucher_id: src.id,
        voucher_date: todayIso(),
        ref_no: src.voucher_no,
      });
      toast(`Loaded ${src.voucher_no} into Sales Invoice`);
    } catch (err) {
      toast(err.message, 'error');
    }
  },

  async deleteVoucher(id, no) {
    if (!confirm(`Delete voucher ${no}? This will reverse stock and accounting ledger entries.`)) return;
    try {
      await API.del(`/api/vouchers/${id}`);
      toast(`Deleted ${no}`);
      this.renderList(document.getElementById('mainContent'));
    } catch (err) {
      toast(err.message, 'error');
    }
  },
};

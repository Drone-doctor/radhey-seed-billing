window.PrintView = {
  async open(voucherId, mode = 'a4') {
    try {
      const [voucher, company] = await Promise.all([
        API.get(`/api/vouchers/${voucherId}`),
        API.get('/api/company'),
      ]);
      const html = mode === 'thermal'
        ? this.renderThermal(voucher, company)
        : this.renderA4(voucher, company);

      openModal(`Print Preview — ${voucher.voucher_no}`, `
        <div style="display:flex;gap:8px;margin-bottom:12px;justify-content:space-between;flex-wrap:wrap">
          <div style="display:flex;gap:6px">
            <button class="btn btn-sm ${mode === 'a4' ? 'btn-primary' : 'btn-outline'}" onclick="PrintView.open(${voucherId}, 'a4')">A4 Tax Invoice</button>
            <button class="btn btn-sm ${mode === 'thermal' ? 'btn-primary' : 'btn-outline'}" onclick="PrintView.open(${voucherId}, 'thermal')">80mm Thermal Receipt</button>
          </div>
          <button class="btn btn-primary btn-sm" onclick="PrintView.printNow(${voucherId}, '${mode}')">🖨️ Print / Save PDF</button>
        </div>
        <div style="max-height:70vh;overflow:auto;background:#e5e7eb;padding:12px;border-radius:6px">
          ${html}
        </div>
      `);
    } catch (err) {
      toast(err.message, 'error');
    }
  },

  async printNow(voucherId, mode = 'a4') {
    const [voucher, company] = await Promise.all([
      API.get(`/api/vouchers/${voucherId}`),
      API.get('/api/company'),
    ]);
    const container = document.getElementById('printContainer');
    container.innerHTML = mode === 'thermal'
      ? this.renderThermal(voucher, company)
      : this.renderA4(voucher, company);
    window.print();
  },

  groupHsn(items, isInterState) {
    const map = {};
    for (const it of items || []) {
      const key = `${it.hsn_code || 'NA'}|${it.gst_rate}`;
      if (!map[key]) {
        map[key] = { hsn: it.hsn_code || '-', gst_rate: Number(it.gst_rate || 0), taxable: 0, cgst: 0, sgst: 0, igst: 0 };
      }
      map[key].taxable += Number(it.taxable_amt || 0);
      map[key].cgst += Number(it.cgst_amt || 0);
      map[key].sgst += Number(it.sgst_amt || 0);
      map[key].igst += Number(it.igst_amt || 0);
    }
    return Object.values(map);
  },

  renderA4(v, c) {
    const isInter = v.supply_type === 'Inter-State';
    const docTitle = {
      SALES: v.invoice_subtype || 'TAX INVOICE',
      PURCHASE: 'PURCHASE VOUCHER',
      QUOTATION: 'ESTIMATE / QUOTATION',
      CHALLAN: 'DELIVERY CHALLAN',
      CREDIT_NOTE: 'CREDIT NOTE (SALES RETURN)',
      DEBIT_NOTE: 'DEBIT NOTE (PURCHASE RETURN)',
      RECEIPT: 'PAYMENT RECEIPT',
      PAYMENT: 'PAYMENT VOUCHER',
    }[v.voucher_type] || v.voucher_type;

    const hsnRows = this.groupHsn(v.items, isInter);

    if (!v.items || v.items.length === 0) {
      return `
        <div class="a4-invoice">
          <div style="text-align:center;border-bottom:1.5px solid #222;padding-bottom:8px;margin-bottom:10px">
            <div style="font-size:18px;font-weight:800;text-transform:uppercase">${esc(c.company_name)}</div>
            <div>${esc(c.address)}, ${esc(c.city)} - ${esc(c.pincode)} | Ph: ${esc(c.phone)}</div>
            <div>GSTIN: <strong>${esc(c.gstin)}</strong> | Seed Lic: ${esc(c.seed_license_no)}</div>
            <div style="font-size:14px;font-weight:700;margin-top:6px;text-decoration:underline">${esc(docTitle)}</div>
          </div>
          <table>
            <tr><td><strong>Voucher No:</strong> ${esc(v.voucher_no)}</td><td><strong>Date:</strong> ${fmtDate(v.voucher_date)}</td></tr>
            <tr><td><strong>Party / Account:</strong> ${esc(v.party_name)}</td><td><strong>Mode / A/c:</strong> ${esc(v.cash_account_name || v.payment_mode)}</td></tr>
            <tr><td><strong>Reference:</strong> ${esc(v.ref_no || '-')}</td><td><strong>Amount:</strong> <strong style="font-size:14px">${fmtRs(v.grand_total)}</strong></td></tr>
            <tr><td colspan="2"><strong>Amount in Words:</strong> ${esc(amountInWords(v.grand_total))}</td></tr>
            <tr><td colspan="2"><strong>Narration / Notes:</strong> ${esc(v.notes || '-')}</td></tr>
          </table>
          <div style="display:flex;justify-content:space-between;margin-top:42px;padding:0 12px">
            <div>Receiver's Signature</div>
            <div>For <strong>${esc(c.company_name)}</strong><br/><br/>Authorised Signatory</div>
          </div>
        </div>
      `;
    }

    return `
      <div class="a4-invoice">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1.5px solid #222;padding-bottom:6px;margin-bottom:6px">
          <div>
            <div style="font-size:19px;font-weight:800;color:#146c43;text-transform:uppercase">${esc(c.company_name)}</div>
            <div style="font-size:11px;font-weight:600">${esc(c.tagline)}</div>
            <div>${esc(c.address)}, ${esc(c.city)} - ${esc(c.pincode)}, ${esc(c.state_name)}</div>
            <div>Mobile: ${esc(c.phone)} | Email: ${esc(c.email)}</div>
            <div><strong>GSTIN:</strong> ${esc(c.gstin)} | <strong>State Code:</strong> ${esc(c.state_code)}</div>
            <div style="font-size:10px;color:#333">Seed Lic: ${esc(c.seed_license_no)} | Fert Lic: ${esc(c.fertilizer_license_no)} | Pest Lic: ${esc(c.pesticide_license_no)}</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:14px;font-weight:800;border:1.5px solid #222;padding:4px 10px;display:inline-block;margin-bottom:6px">${esc(docTitle)}</div>
            <div><strong>Invoice No:</strong> ${esc(v.voucher_no)}</div>
            <div><strong>Date:</strong> ${fmtDate(v.voucher_date)}</div>
            <div><strong>Payment:</strong> ${esc(v.payment_mode)}</div>
            <div><strong>Supply:</strong> ${esc(v.supply_type)}</div>
          </div>
        </div>

        <table style="margin-bottom:6px">
          <tr>
            <td style="width:55%;vertical-align:top">
              <div style="font-weight:700;text-decoration:underline;margin-bottom:2px">Billed To / Party Details:</div>
              <div style="font-weight:700;font-size:12px">${esc(v.party_name || 'Cash Customer')}</div>
              <div>${esc(v.party_address || '')}</div>
              <div>Ph: ${esc(v.party_phone || '-')} | State: ${esc(v.place_of_supply)}</div>
              <div><strong>Party GSTIN:</strong> ${esc(v.party_gstin || 'Unregistered / Consumer')}</div>
            </td>
            <td style="width:45%;vertical-align:top">
              <div style="font-weight:700;text-decoration:underline;margin-bottom:2px">Dispatch / Transport Details:</div>
              <div>Transport: ${esc(v.transport_name || '-')} | Vehicle: ${esc(v.vehicle_no || '-')}</div>
              <div>LR / GR No: ${esc(v.lr_no || '-')} | Ref: ${esc(v.ref_no || '-')}</div>
              <div>e-Way Bill: ${esc(v.eway_bill_no || '-')}</div>
              ${v.irn_no ? `<div>IRN: ${esc(v.irn_no)}</div>` : ''}
            </td>
          </tr>
        </table>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Item Description</th>
              <th>HSN</th>
              <th>Batch / Exp</th>
              <th class="num">Qty</th>
              <th class="num">MRP</th>
              <th class="num">Rate</th>
              <th class="num">Disc</th>
              <th class="num">Taxable</th>
              <th class="num">GST%</th>
              <th class="num">Total</th>
            </tr>
          </thead>
          <tbody>
            ${v.items.map((it, idx) => `
              <tr>
                <td>${idx + 1}</td>
                <td><strong>${esc(it.item_name)}</strong></td>
                <td>${esc(it.hsn_code)}</td>
                <td>${esc(it.batch_no || '-')}${it.expiry_date ? `<br/><span style="font-size:9.5px">Exp:${fmtDate(it.expiry_date)}</span>` : ''}</td>
                <td class="num">${fmtNum(it.qty, 2)} ${esc(it.unit)}</td>
                <td class="num">${fmtNum(it.mrp)}</td>
                <td class="num">${fmtNum(it.rate)}</td>
                <td class="num">${it.discount_amt > 0 ? fmtNum(it.discount_amt) : '-'}</td>
                <td class="num">${fmtNum(it.taxable_amt)}</td>
                <td class="num">${Number(it.gst_rate)}%</td>
                <td class="num"><strong>${fmtNum(it.line_total)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>

        <div style="display:grid;grid-template-columns:1.35fr 0.85fr;gap:8px;margin-top:6px">
          <div>
            <table>
              <thead>
                <tr>
                  <th>HSN</th>
                  <th class="num">Taxable</th>
                  ${isInter
                    ? '<th class="num">IGST %</th><th class="num">IGST Amt</th>'
                    : '<th class="num">CGST</th><th class="num">SGST</th>'}
                  <th class="num">Total Tax</th>
                </tr>
              </thead>
              <tbody>
                ${hsnRows.map((h) => `
                  <tr>
                    <td>${esc(h.hsn)} (${h.gst_rate}%)</td>
                    <td class="num">${fmtNum(h.taxable)}</td>
                    ${isInter
                      ? `<td class="num">${h.gst_rate}%</td><td class="num">${fmtNum(h.igst)}</td>`
                      : `<td class="num">${fmtNum(h.cgst)}</td><td class="num">${fmtNum(h.sgst)}</td>`}
                    <td class="num">${fmtNum(h.cgst + h.sgst + h.igst)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            <div style="margin-top:6px;border:1px solid #444;padding:5px">
              <strong>Amount in Words:</strong> ${esc(amountInWords(v.grand_total))}
            </div>
            <div style="margin-top:6px;border:1px solid #444;padding:5px;font-size:10px">
              <strong>Bank Details:</strong> ${esc(c.bank_name)} (${esc(c.bank_branch)}) | A/c: <strong>${esc(c.bank_account_no)}</strong> | IFSC: <strong>${esc(c.bank_ifsc)}</strong> | UPI: <strong>${esc(c.upi_id)}</strong>
            </div>
          </div>

          <div>
            <table>
              <tr><td>Gross Amount</td><td class="num">${fmtRs(v.subtotal)}</td></tr>
              <tr><td>Discount</td><td class="num">-${fmtRs(v.discount_total)}</td></tr>
              <tr><td>Taxable Value</td><td class="num">${fmtRs(v.taxable_total)}</td></tr>
              ${!isInter ? `
                <tr><td>CGST Output</td><td class="num">${fmtRs(v.cgst_total)}</td></tr>
                <tr><td>SGST Output</td><td class="num">${fmtRs(v.sgst_total)}</td></tr>
              ` : `<tr><td>IGST Output</td><td class="num">${fmtRs(v.igst_total)}</td></tr>`}
              ${v.other_charges ? `<tr><td>${esc(v.other_charges_label)}</td><td class="num">${fmtRs(v.other_charges)}</td></tr>` : ''}
              <tr><td>Round Off</td><td class="num">${fmtRs(v.round_off)}</td></tr>
              <tr style="background:#e6f4ec;font-size:13px"><td><strong>GRAND TOTAL</strong></td><td class="num"><strong>${fmtRs(v.grand_total)}</strong></td></tr>
              <tr><td>Paid (${esc(v.payment_mode)})</td><td class="num">${fmtRs(v.paid_amount)}</td></tr>
              <tr><td>Balance / Credit Due</td><td class="num"><strong>${fmtRs(v.credit_amount)}</strong></td></tr>
            </table>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:8px;border-top:1px solid #444;padding-top:6px">
          <div style="font-size:9.5px;max-width:65%;white-space:pre-line">
            <strong>Terms &amp; Conditions:</strong><br/>${esc(c.terms)}
          </div>
          <div style="text-align:center;min-width:180px">
            <div style="font-weight:700">For ${esc(c.company_name)}</div>
            <div style="height:34px"></div>
            <div style="border-top:1px solid #444;padding-top:2px">Authorised Signatory</div>
          </div>
        </div>
      </div>
    `;
  },

  renderThermal(v, c) {
    return `
      <div class="thermal-receipt">
        <div style="text-align:center">
          <div style="font-size:14px;font-weight:800">${esc(c.company_name)}</div>
          <div>${esc(c.address)}, ${esc(c.city)}</div>
          <div>Ph: ${esc(c.phone)}</div>
          <div>GSTIN: ${esc(c.gstin)}</div>
          <div>Seed Lic: ${esc(c.seed_license_no)}</div>
        </div>
        <hr/>
        <div><strong>Bill:</strong> ${esc(v.voucher_no)} | <strong>Dt:</strong> ${fmtDate(v.voucher_date)}</div>
        <div><strong>Party:</strong> ${esc(v.party_name || 'Walk-in Cash')}</div>
        ${v.party_phone ? `<div><strong>Ph:</strong> ${esc(v.party_phone)}</div>` : ''}
        <hr/>
        <table>
          <thead>
            <tr><th style="text-align:left">Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amt</th></tr>
          </thead>
          <tbody>
            ${(v.items || []).map((it) => `
              <tr>
                <td>${esc(it.item_name)}<br/><span style="font-size:9px">HSN:${esc(it.hsn_code)} GST:${it.gst_rate}%</span></td>
                <td class="num">${Number(it.qty)}</td>
                <td class="num">${fmtNum(it.rate, 0)}</td>
                <td class="num">${fmtNum(it.line_total)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        <hr/>
        <div style="display:flex;justify-content:space-between"><span>Taxable:</span><span>${fmtRs(v.taxable_total)}</span></div>
        <div style="display:flex;justify-content:space-between"><span>GST (CGST+SGST+IGST):</span><span>${fmtRs(v.cgst_total + v.sgst_total + v.igst_total)}</span></div>
        ${v.other_charges ? `<div style="display:flex;justify-content:space-between"><span>${esc(v.other_charges_label)}:</span><span>${fmtRs(v.other_charges)}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;font-size:13px;font-weight:800;margin-top:3px"><span>NET TOTAL:</span><span>${fmtRs(v.grand_total)}</span></div>
        <div style="display:flex;justify-content:space-between"><span>Paid (${esc(v.payment_mode)}):</span><span>${fmtRs(v.paid_amount)}</span></div>
        ${v.credit_amount > 0 ? `<div style="display:flex;justify-content:space-between"><span>Balance Udhar:</span><span>${fmtRs(v.credit_amount)}</span></div>` : ''}
        <hr/>
        <div style="text-align:center;font-size:10px">
          UPI: ${esc(c.upi_id)}<br/>
          Thank you for farming with us!<br/>
          ${esc(c.company_name)}
        </div>
      </div>
    `;
  },
};

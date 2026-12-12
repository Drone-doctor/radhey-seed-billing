window.ReportsView = {
  defaultFy() {
    return { from: '2026-04-01', to: '2027-03-31' };
  },

  async renderDayBook(container) {
    const fy = this.defaultFy();
    const load = async (from, to, type) => {
      const rows = await API.get(`/api/reports/daybook?from=${from}&to=${to}&type=${type}`);
      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Day Book (Daily Transaction Register)</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <input type="date" id="dbFrom" class="inline-input" style="width:auto" value="${from}" />
              <span>to</span>
              <input type="date" id="dbTo" class="inline-input" style="width:auto" value="${to}" />
              <select id="dbType" class="inline-input" style="width:auto">
                <option value="ALL" ${type === 'ALL' ? 'selected' : ''}>All Vouchers</option>
                <option value="SALES" ${type === 'SALES' ? 'selected' : ''}>Sales</option>
                <option value="PURCHASE" ${type === 'PURCHASE' ? 'selected' : ''}>Purchase</option>
                <option value="RECEIPT" ${type === 'RECEIPT' ? 'selected' : ''}>Receipt</option>
                <option value="PAYMENT" ${type === 'PAYMENT' ? 'selected' : ''}>Payment</option>
                <option value="CREDIT_NOTE" ${type === 'CREDIT_NOTE' ? 'selected' : ''}>Credit Note</option>
                <option value="DEBIT_NOTE" ${type === 'DEBIT_NOTE' ? 'selected' : ''}>Debit Note</option>
              </select>
              <button class="btn btn-sm btn-primary" id="dbGoBtn">Show</button>
              <button class="btn btn-sm btn-outline" id="dbCsvBtn">Export CSV</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Voucher No</th><th>Type</th><th>Party / Account</th><th>Mode</th><th class="num">Amount (₹)</th><th>Notes</th><th class="center">Print</th></tr>
              </thead>
              <tbody>
                ${rows.map((r) => `
                  <tr>
                    <td>${fmtDate(r.voucher_date)}</td>
                    <td><strong>${esc(r.voucher_no)}</strong></td>
                    <td><span class="badge badge-blue">${esc(r.voucher_type)}</span></td>
                    <td>${esc(r.party_name || '-')}</td>
                    <td>${esc(r.payment_mode || '-')}</td>
                    <td class="num"><strong>${fmtRs(r.grand_total)}</strong></td>
                    <td>${esc(r.notes || '')}</td>
                    <td class="center"><button class="btn btn-xs btn-outline" onclick="PrintView.open(${r.id})">Print</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
      document.getElementById('dbGoBtn').addEventListener('click', () => {
        load(document.getElementById('dbFrom').value, document.getElementById('dbTo').value, document.getElementById('dbType').value);
      });
      document.getElementById('dbCsvBtn').addEventListener('click', () => {
        downloadCsv('daybook.csv', ['Date', 'Voucher No', 'Type', 'Party', 'Mode', 'Amount', 'Notes'],
          rows.map((r) => [r.voucher_date, r.voucher_no, r.voucher_type, r.party_name, r.payment_mode, r.grand_total, r.notes]));
      });
    };
    await load(fy.from, fy.to, 'ALL');
  },

  async renderLedger(container, params = {}) {
    const accounts = await API.get('/api/accounts');
    const fy = this.defaultFy();
    const initialId = params.accountId || (accounts.find((a) => a.group_name === 'Sundry Debtors' && !a.is_system) || accounts[0]).id;

    const load = async (accId, from, to) => {
      const data = await API.get(`/api/reports/ledger?account_id=${accId}&from=${from}&to=${to}`);
      const acc = data.account;
      const phoneDigits = String(acc.phone || '').replace(/\D/g, '').slice(-10);
      const reminderText = `Namaste ${acc.name}, Radhey Seed Enterprize ki taraf se yaad dilana hai ki aapka kul bakaya (Outstanding Balance) ${fmtRs(data.closing_balance)} (${data.closing_type}) hai. Kripya samay par bhugtan karein. Dhanyawad!`;

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Account Ledger Statement</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
              <select id="ledAccId" class="inline-input" style="width:240px">
                ${accounts.map((a) => `<option value="${a.id}" ${a.id === Number(accId) ? 'selected' : ''}>${esc(a.name)} [${esc(a.group_name)}]</option>`).join('')}
              </select>
              <input type="date" id="ledFrom" class="inline-input" style="width:auto" value="${from}" />
              <input type="date" id="ledTo" class="inline-input" style="width:auto" value="${to}" />
              <button class="btn btn-sm btn-primary" id="ledGoBtn">Show Ledger</button>
              <button class="btn btn-sm btn-outline" id="ledCsvBtn">Export CSV</button>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:var(--surface-alt);border:1px solid var(--border);border-radius:6px;margin-bottom:12px;flex-wrap:wrap;gap:10px">
            <div>
              <strong style="font-size:15px">${esc(acc.name)}</strong> (${esc(acc.group_name)})<br/>
              <span style="font-size:12px;color:var(--text-muted)">Ph: ${esc(acc.phone || '-')} • GSTIN: ${esc(acc.gstin || '-')} • Addr: ${esc(acc.address || '-')}</span>
            </div>
            <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">
              <div>Opening: <strong>${fmtRs(data.opening_balance)} ${data.opening_type}</strong></div>
              <div>Closing: <strong style="font-size:16px;color:var(--primary)">${fmtRs(data.closing_balance)} ${data.closing_type}</strong></div>
              ${data.closing_balance > 0 && data.closing_type === 'Dr' ? `
                <button class="btn btn-xs btn-outline" id="copyReminderBtn">📋 Copy Reminder</button>
                ${phoneDigits.length === 10 ? `<a class="btn btn-xs btn-primary" target="_blank" rel="noopener" href="https://wa.me/91${phoneDigits}?text=${encodeURIComponent(reminderText)}">💬 WhatsApp</a>` : ''}
              ` : ''}
            </div>
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Voucher No</th>
                  <th>Type</th>
                  <th>Particulars / Narration</th>
                  <th class="num">Debit (₹)</th>
                  <th class="num">Credit (₹)</th>
                  <th class="num">Balance (₹)</th>
                </tr>
              </thead>
              <tbody>
                <tr style="background:#f8fafc;font-weight:600">
                  <td>${fmtDate(from)}</td>
                  <td>-</td>
                  <td>OPEN</td>
                  <td>Opening Balance b/f</td>
                  <td class="num">${data.opening_type === 'Dr' ? fmtNum(data.opening_balance) : '-'}</td>
                  <td class="num">${data.opening_type === 'Cr' ? fmtNum(data.opening_balance) : '-'}</td>
                  <td class="num">${fmtRs(data.opening_balance)} ${data.opening_type}</td>
                </tr>
                ${data.entries.map((e) => `
                  <tr>
                    <td>${fmtDate(e.entry_date)}</td>
                    <td><a href="#" onclick="PrintView.open(${e.voucher_id});return false;"><strong>${esc(e.voucher_no)}</strong></a></td>
                    <td><span class="badge badge-blue">${esc(e.voucher_type)}</span></td>
                    <td>${esc(e.narration || e.notes || '')}</td>
                    <td class="num">${e.debit ? fmtNum(e.debit) : '-'}</td>
                    <td class="num">${e.credit ? fmtNum(e.credit) : '-'}</td>
                    <td class="num"><strong>${fmtRs(e.balance)} ${e.balance_type}</strong></td>
                  </tr>
                `).join('')}
                <tr style="background:#edf3ef;font-weight:700">
                  <td colspan="4" class="num">Period Totals &amp; Closing Balance:</td>
                  <td class="num">${fmtNum(data.total_debit)}</td>
                  <td class="num">${fmtNum(data.total_credit)}</td>
                  <td class="num">${fmtRs(data.closing_balance)} ${data.closing_type}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('ledGoBtn').addEventListener('click', () => {
        load(document.getElementById('ledAccId').value, document.getElementById('ledFrom').value, document.getElementById('ledTo').value);
      });
      document.getElementById('ledAccId').addEventListener('change', () => {
        load(document.getElementById('ledAccId').value, document.getElementById('ledFrom').value, document.getElementById('ledTo').value);
      });
      document.getElementById('ledCsvBtn').addEventListener('click', () => {
        downloadCsv(`ledger-${acc.name}.csv`, ['Date', 'Voucher No', 'Type', 'Narration', 'Debit', 'Credit', 'Balance', 'Dr/Cr'],
          data.entries.map((e) => [e.entry_date, e.voucher_no, e.voucher_type, e.narration, e.debit, e.credit, e.balance, e.balance_type]));
      });
      const copyBtn = document.getElementById('copyReminderBtn');
      if (copyBtn) {
        copyBtn.addEventListener('click', () => {
          navigator.clipboard?.writeText(reminderText);
          toast('Payment reminder text copied');
        });
      }
    };

    await load(initialId, fy.from, fy.to);
  },

  async renderAgeing(container) {
    let group = 'Sundry Debtors';
    const load = async () => {
      const rows = await API.get(`/api/reports/ageing?group=${encodeURIComponent(group)}`);
      const totals = rows.reduce((s, r) => ({
        due: s.due + r.total_due,
        b0: s.b0 + r.bucket_0_30,
        b31: s.b31 + r.bucket_31_60,
        b61: s.b61 + r.bucket_61_90,
        b90: s.b90 + r.bucket_90_plus,
      }), { due: 0, b0: 0, b31: 0, b61: 0, b90: 0 });

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Outstanding Ageing Analysis</h2>
            <div class="tabs" style="margin:0;border:none">
              <button class="tab-btn ${group === 'Sundry Debtors' ? 'active' : ''}" id="ageDebBtn">Receivables (Customers)</button>
              <button class="tab-btn ${group === 'Sundry Creditors' ? 'active' : ''}" id="ageCredBtn">Payables (Suppliers)</button>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Party Name</th>
                  <th>Mobile</th>
                  <th class="num">0-30 Days</th>
                  <th class="num">31-60 Days</th>
                  <th class="num">61-90 Days</th>
                  <th class="num">90+ Days</th>
                  <th class="num">Total Due</th>
                  <th class="center">Ledger</th>
                </tr>
              </thead>
              <tbody>
                ${rows.length === 0 ? '<tr><td colspan="8" class="center">No outstanding balances.</td></tr>' : rows.map((r) => `
                  <tr>
                    <td><strong>${esc(r.name)}</strong></td>
                    <td>${esc(r.phone || '-')}</td>
                    <td class="num">${fmtNum(r.bucket_0_30)}</td>
                    <td class="num">${fmtNum(r.bucket_31_60)}</td>
                    <td class="num">${fmtNum(r.bucket_61_90)}</td>
                    <td class="num" style="color:var(--danger)">${fmtNum(r.bucket_90_plus)}</td>
                    <td class="num"><strong>${fmtRs(r.total_due)}</strong></td>
                    <td class="center"><button class="btn btn-xs btn-outline" onclick="App.navigate('ledger', { accountId: ${r.account_id} })">View</button></td>
                  </tr>
                `).join('')}
                <tr style="background:#edf3ef;font-weight:700">
                  <td colspan="2">Grand Total</td>
                  <td class="num">${fmtNum(totals.b0)}</td>
                  <td class="num">${fmtNum(totals.b31)}</td>
                  <td class="num">${fmtNum(totals.b61)}</td>
                  <td class="num">${fmtNum(totals.b90)}</td>
                  <td class="num">${fmtRs(totals.due)}</td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;
      document.getElementById('ageDebBtn').addEventListener('click', () => { group = 'Sundry Debtors'; load(); });
      document.getElementById('ageCredBtn').addEventListener('click', () => { group = 'Sundry Creditors'; load(); });
    };
    await load();
  },

  async renderStockReport(container) {
    const fy = this.defaultFy();
    const [stock, itemSales] = await Promise.all([
      API.get('/api/reports/stock'),
      API.get(`/api/reports/item-sales?from=${fy.from}&to=${fy.to}`),
    ]);

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Stock Valuation Summary (Closing Stock: ${fmtRs(stock.total_value)})</h2>
          <button class="btn btn-sm btn-outline" onclick="downloadCsv('stock-valuation.csv', ['Code','Item','Category','Qty','Unit','Purchase Rate','Stock Value'], ${JSON.stringify(stock.items.map((i) => [i.code, i.name, i.category, i.current_qty, i.unit, i.purchase_rate, i.stock_value])).replace(/"/g, '&quot;')})">Export CSV</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Code</th><th>Item Name</th><th>Category</th><th class="num">Current Qty</th><th class="num">Avg Cost</th><th class="num">Sale Rate</th><th class="num">Stock Value (₹)</th></tr>
            </thead>
            <tbody>
              ${stock.items.map((it) => `
                <tr>
                  <td><code>${esc(it.code)}</code></td>
                  <td><strong>${esc(it.name)}</strong></td>
                  <td>${esc(it.category)}</td>
                  <td class="num">${fmtNum(it.current_qty, 0)} ${esc(it.unit)}</td>
                  <td class="num">${fmtRs(it.purchase_rate)}</td>
                  <td class="num">${fmtRs(it.sale_rate)}</td>
                  <td class="num"><strong>${fmtRs(it.stock_value)}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">Item-wise Sales &amp; Gross Margin Analysis</h2></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Item Name</th><th>HSN</th><th class="num">Sold Qty</th><th class="num">Sales Value (₹)</th><th class="num">Est. Cost (₹)</th><th class="num">Gross Margin (₹)</th></tr>
            </thead>
            <tbody>
              ${itemSales.length === 0 ? '<tr><td colspan="6" class="center">No sales data yet.</td></tr>' : itemSales.map((r) => {
                const margin = Number(r.sales_value) - Number(r.cost_value);
                return `
                  <tr>
                    <td><strong>${esc(r.item_name)}</strong></td>
                    <td>${esc(r.hsn_code)}</td>
                    <td class="num">${fmtNum(r.sold_qty, 0)} ${esc(r.unit)}</td>
                    <td class="num">${fmtRs(r.sales_value)}</td>
                    <td class="num">${fmtRs(r.cost_value)}</td>
                    <td class="num" style="color:${margin >= 0 ? 'var(--primary)' : 'var(--danger)'}"><strong>${fmtRs(margin)}</strong></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  async renderGstReports(container) {
    const fy = this.defaultFy();
    let activeTab = 'gstr1';

    const load = async (from, to) => {
      const gst = await API.get(`/api/reports/gst?from=${from}&to=${to}`);

      const renderTabBody = () => {
        if (activeTab === 'gstr1') {
          const g1 = gst.gstr1;
          return `
            <div class="kpi-grid">
              <div class="kpi-card"><div class="kpi-label">B2B Invoices</div><div class="kpi-value">${g1.b2b.length}</div><div class="kpi-sub">${fmtRs(g1.b2b.reduce((s, v) => s + v.grand_total, 0))}</div></div>
              <div class="kpi-card"><div class="kpi-label">B2C Invoices</div><div class="kpi-value">${g1.b2c_small.length + g1.b2c_large.length}</div><div class="kpi-sub">${fmtRs([...g1.b2c_small, ...g1.b2c_large].reduce((s, v) => s + v.grand_total, 0))}</div></div>
              <div class="kpi-card"><div class="kpi-label">Taxable Outward</div><div class="kpi-value">${fmtRs(g1.taxable_outward)}</div><div class="kpi-sub">Fertilizers / Pesticides / Tools</div></div>
              <div class="kpi-card"><div class="kpi-label">Exempt / Nil Seeds</div><div class="kpi-value" style="color:var(--primary)">${fmtRs(g1.exempt_outward)}</div><div class="kpi-sub">0% GST Certified Seeds</div></div>
            </div>

            <h4 style="margin:10px 0 6px">B2B Invoices (Registered GSTIN Dealers)</h4>
            <div class="table-wrap" style="margin-bottom:14px">
              <table>
                <thead><tr><th>Date</th><th>Invoice No</th><th>Party Name</th><th>Party GSTIN</th><th>Place of Supply</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Invoice Total</th></tr></thead>
                <tbody>
                  ${g1.b2b.length === 0 ? '<tr><td colspan="10" class="center">No B2B invoices in period.</td></tr>' : g1.b2b.map((v) => `
                    <tr>
                      <td>${fmtDate(v.voucher_date)}</td><td><strong>${esc(v.voucher_no)}</strong></td><td>${esc(v.party_name)}</td>
                      <td><code>${esc(v.party_gstin)}</code></td><td>${esc(v.place_of_supply)}</td>
                      <td class="num">${fmtNum(v.taxable_total)}</td><td class="num">${fmtNum(v.cgst_total)}</td>
                      <td class="num">${fmtNum(v.sgst_total)}</td><td class="num">${fmtNum(v.igst_total)}</td>
                      <td class="num"><strong>${fmtRs(v.grand_total)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>

            <h4 style="margin:10px 0 6px">HSN-Wise Outward Supply Summary</h4>
            <div class="table-wrap">
              <table>
                <thead><tr><th>HSN Code</th><th class="num">GST %</th><th>UQC / Unit</th><th class="num">Total Qty</th><th class="num">Taxable Value</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">IGST</th><th class="num">Total Value</th></tr></thead>
                <tbody>
                  ${g1.hsn_summary.map((h) => `
                    <tr>
                      <td><strong>${esc(h.hsn_code)}</strong></td>
                      <td class="num">${h.gst_rate}%</td>
                      <td>${esc(h.unit)}</td>
                      <td class="num">${fmtNum(h.total_qty, 0)}</td>
                      <td class="num">${fmtRs(h.taxable_value)}</td>
                      <td class="num">${fmtRs(h.cgst)}</td>
                      <td class="num">${fmtRs(h.sgst)}</td>
                      <td class="num">${fmtRs(h.igst)}</td>
                      <td class="num"><strong>${fmtRs(h.total_value)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }

        if (activeTab === 'gstr2b') {
          const g2 = gst.gstr2b;
          return `
            <div class="kpi-grid">
              <div class="kpi-card"><div class="kpi-label">Eligible Taxable Inward</div><div class="kpi-value">${fmtRs(g2.taxable_inward)}</div></div>
              <div class="kpi-card"><div class="kpi-label">ITC CGST</div><div class="kpi-value">${fmtRs(g2.itc_cgst)}</div></div>
              <div class="kpi-card"><div class="kpi-label">ITC SGST</div><div class="kpi-value">${fmtRs(g2.itc_sgst)}</div></div>
              <div class="kpi-card"><div class="kpi-label">ITC IGST</div><div class="kpi-value">${fmtRs(g2.itc_igst)}</div></div>
              <div class="kpi-card"><div class="kpi-label">Total Input Tax Credit</div><div class="kpi-value" style="color:var(--primary)">${fmtRs(g2.total_itc)}</div></div>
            </div>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Date</th><th>Voucher No</th><th>Supplier Bill</th><th>Supplier Name</th><th>GSTIN</th><th class="num">Taxable</th><th class="num">CGST ITC</th><th class="num">SGST ITC</th><th class="num">IGST ITC</th><th class="num">Total</th></tr></thead>
                <tbody>
                  ${g2.purchases.map((p) => `
                    <tr>
                      <td>${fmtDate(p.voucher_date)}</td><td><strong>${esc(p.voucher_no)}</strong></td><td>${esc(p.ref_no || '-')}</td>
                      <td>${esc(p.party_name)}</td><td><code>${esc(p.party_gstin || '-')}</code></td>
                      <td class="num">${fmtNum(p.taxable_total)}</td><td class="num">${fmtNum(p.cgst_total)}</td>
                      <td class="num">${fmtNum(p.sgst_total)}</td><td class="num">${fmtNum(p.igst_total)}</td>
                      <td class="num"><strong>${fmtRs(p.grand_total)}</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `;
        }

        const g3 = gst.gstr3b;
        return `
          <div class="table-wrap">
            <table>
              <thead>
                <tr><th>GSTR-3B Section / Tax Head</th><th class="num">Taxable / Exempt Value</th><th class="num">IGST (₹)</th><th class="num">CGST (₹)</th><th class="num">SGST (₹)</th><th class="num">Total Tax (₹)</th></tr>
              </thead>
              <tbody>
                <tr><td>3.1(a) Outward Taxable Supplies</td><td class="num">${fmtRs(g3.outward_taxable)}</td><td class="num">${fmtRs(g3.out_igst)}</td><td class="num">${fmtRs(g3.out_cgst)}</td><td class="num">${fmtRs(g3.out_sgst)}</td><td class="num"><strong>${fmtRs(g3.out_igst + g3.out_cgst + g3.out_sgst)}</strong></td></tr>
                <tr><td>3.1(c) Outward Nil-Rated / Exempt (Seeds)</td><td class="num">${fmtRs(g3.outward_exempt)}</td><td class="num">0.00</td><td class="num">0.00</td><td class="num">0.00</td><td class="num">₹0.00</td></tr>
                <tr><td>4. Eligible Input Tax Credit (ITC)</td><td class="num">-</td><td class="num">${fmtRs(g3.in_igst)}</td><td class="num">${fmtRs(g3.in_cgst)}</td><td class="num">${fmtRs(g3.in_sgst)}</td><td class="num"><strong>${fmtRs(g3.in_igst + g3.in_cgst + g3.in_sgst)}</strong></td></tr>
                <tr style="background:#e6f4ec;font-weight:800">
                  <td>Net GST Payable / (Credit Carried Forward)</td>
                  <td class="num">-</td>
                  <td class="num">${fmtRs(g3.net_igst)}</td>
                  <td class="num">${fmtRs(g3.net_cgst)}</td>
                  <td class="num">${fmtRs(g3.net_sgst)}</td>
                  <td class="num">${fmtRs(g3.net_payable)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        `;
      };

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">GST Compliance Returns (GSTR-1 / GSTR-2B / GSTR-3B)</h2>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <input type="date" id="gstFrom" class="inline-input" style="width:auto" value="${from}" />
              <span>to</span>
              <input type="date" id="gstTo" class="inline-input" style="width:auto" value="${to}" />
              <button class="btn btn-sm btn-primary" id="gstGoBtn">Refresh</button>
              <button class="btn btn-sm btn-outline" id="gstExportBtn">Export HSN CSV</button>
            </div>
          </div>

          <div class="tabs">
            <button class="tab-btn ${activeTab === 'gstr1' ? 'active' : ''}" data-tab="gstr1">GSTR-1 (Outward Sales)</button>
            <button class="tab-btn ${activeTab === 'gstr2b' ? 'active' : ''}" data-tab="gstr2b">GSTR-2B (Purchase ITC)</button>
            <button class="tab-btn ${activeTab === 'gstr3b' ? 'active' : ''}" data-tab="gstr3b">GSTR-3B (Monthly Summary)</button>
          </div>

          <div id="gstTabContent">${renderTabBody()}</div>
        </div>
      `;

      container.querySelectorAll('.tab-btn[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.dataset.tab;
          load(document.getElementById('gstFrom').value, document.getElementById('gstTo').value);
        });
      });
      document.getElementById('gstGoBtn').addEventListener('click', () => {
        load(document.getElementById('gstFrom').value, document.getElementById('gstTo').value);
      });
      document.getElementById('gstExportBtn').addEventListener('click', () => {
        downloadCsv('gstr1-hsn-summary.csv', ['HSN', 'GST%', 'Unit', 'Qty', 'Taxable', 'CGST', 'SGST', 'IGST', 'Total'],
          gst.gstr1.hsn_summary.map((h) => [h.hsn_code, h.gst_rate, h.unit, h.total_qty, h.taxable_value, h.cgst, h.sgst, h.igst, h.total_value]));
      });
    };

    await load(fy.from, fy.to);
  },

  async renderTrialBalance(container) {
    const fy = this.defaultFy();
    const tb = await API.get(`/api/reports/trial-balance?from=${fy.from}&to=${fy.to}`);
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Trial Balance (As of ${fmtDate(fy.to)})</h2>
          <button class="btn btn-sm btn-outline" onclick="downloadCsv('trial-balance.csv', ['Account','Group','Debit','Credit'], ${JSON.stringify(tb.rows.map((r) => [r.name, r.group_name, r.closing_type === 'Dr' ? r.closing_balance : 0, r.closing_type === 'Cr' ? r.closing_balance : 0])).replace(/"/g, '&quot;')})">Export CSV</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Account / Ledger Name</th><th>Group</th><th class="num">Debit (₹)</th><th class="num">Credit (₹)</th></tr></thead>
            <tbody>
              ${tb.rows.map((r) => `
                <tr>
                  <td><a href="#" onclick="App.navigate('ledger', { accountId: ${r.id} });return false;"><strong>${esc(r.name)}</strong></a></td>
                  <td>${esc(r.group_name)}</td>
                  <td class="num">${r.closing_type === 'Dr' ? fmtNum(r.closing_balance) : '-'}</td>
                  <td class="num">${r.closing_type === 'Cr' ? fmtNum(r.closing_balance) : '-'}</td>
                </tr>
              `).join('')}
              <tr style="background:#edf3ef;font-weight:800">
                <td colspan="2" class="num">Total Trial Balance</td>
                <td class="num">${fmtRs(tb.total_debit)}</td>
                <td class="num">${fmtRs(tb.total_credit)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  async renderPnl(container) {
    const fy = this.defaultFy();
    const p = await API.get(`/api/reports/pnl?from=${fy.from}&to=${fy.to}`);
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Trading &amp; Profit &amp; Loss Account (FY 2026-27)</h2>
          <span class="badge ${p.net_profit >= 0 ? 'badge-green' : 'badge-red'}" style="font-size:13px">
            Net ${p.net_profit >= 0 ? 'Profit' : 'Loss'}: ${fmtRs(Math.abs(p.net_profit))}
          </span>
        </div>

        <div class="grid-2">
          <div class="table-wrap">
            <table>
              <thead><tr><th colspan="2">Expenses / Debit Side</th></tr></thead>
              <tbody>
                <tr><td>Opening Stock</td><td class="num">${fmtRs(p.opening_stock)}</td></tr>
                ${p.purchases.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${fmtRs(r.amount)}</td></tr>`).join('')}
                ${p.direct_expenses.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${fmtRs(r.amount)}</td></tr>`).join('')}
                <tr style="background:#f8fafc;font-weight:700"><td>Gross Profit c/d</td><td class="num">${fmtRs(p.gross_profit)}</td></tr>
                ${p.indirect_expenses.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${fmtRs(r.amount)}</td></tr>`).join('')}
                <tr style="background:#e6f4ec;font-weight:800"><td>Net Profit</td><td class="num">${fmtRs(p.net_profit)}</td></tr>
              </tbody>
            </table>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th colspan="2">Income / Credit Side</th></tr></thead>
              <tbody>
                ${p.sales.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${fmtRs(r.amount)}</td></tr>`).join('')}
                <tr><td>Closing Stock</td><td class="num">${fmtRs(p.closing_stock)}</td></tr>
                <tr style="background:#f8fafc;font-weight:700"><td>Gross Profit b/d</td><td class="num">${fmtRs(p.gross_profit)}</td></tr>
                ${p.indirect_incomes.map((r) => `<tr><td>${esc(r.name)}</td><td class="num">${fmtRs(r.amount)}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },

  async renderBalanceSheet(container) {
    const fy = this.defaultFy();
    const bs = await API.get(`/api/reports/balance-sheet?to=${fy.to}`);
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Balance Sheet (As on ${fmtDate(fy.to)})</h2>
        </div>
        <div class="grid-2">
          <div class="table-wrap">
            <table>
              <thead><tr><th>Capital &amp; Liabilities</th><th>Group</th><th class="num">Amount (₹)</th></tr></thead>
              <tbody>
                ${bs.liabilities.map((l) => `<tr><td><strong>${esc(l.name)}</strong></td><td>${esc(l.group_name)}</td><td class="num">${fmtRs(l.amount)}</td></tr>`).join('')}
                <tr style="background:#edf3ef;font-weight:800"><td colspan="2">Total Liabilities</td><td class="num">${fmtRs(bs.total_liabilities)}</td></tr>
              </tbody>
            </table>
          </div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Assets &amp; Closing Stock</th><th>Group</th><th class="num">Amount (₹)</th></tr></thead>
              <tbody>
                ${bs.assets.map((a) => `<tr><td><strong>${esc(a.name)}</strong></td><td>${esc(a.group_name)}</td><td class="num">${fmtRs(a.amount)}</td></tr>`).join('')}
                <tr style="background:#edf3ef;font-weight:800"><td colspan="2">Total Assets</td><td class="num">${fmtRs(bs.total_assets)}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  },
};

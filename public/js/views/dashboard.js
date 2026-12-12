window.DashboardView = {
  async render(container) {
    const d = await API.get('/api/dashboard');

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Today's Sales</div>
          <div class="kpi-value" style="color:var(--primary)">${fmtRs(d.today_sales.total)}</div>
          <div class="kpi-sub">${d.today_sales.count} bill(s) today</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">This Month Sales</div>
          <div class="kpi-value">${fmtRs(d.month_sales.total)}</div>
          <div class="kpi-sub">${d.month_sales.count} invoice(s) • Purchase: ${fmtRs(d.month_purchase.total)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Receivables (Udhar)</div>
          <div class="kpi-value" style="color:var(--accent)">${fmtRs(d.total_receivables)}</div>
          <div class="kpi-sub"><a href="#" onclick="App.navigate('ageing');return false;">View Ageing →</a></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Payables (Suppliers)</div>
          <div class="kpi-value" style="color:var(--danger)">${fmtRs(d.total_payables)}</div>
          <div class="kpi-sub"><a href="#" onclick="App.navigate('parties');return false;">View Creditors →</a></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Cash &amp; Bank Balance</div>
          <div class="kpi-value" style="color:var(--info)">${fmtRs(d.cash_bank_balance)}</div>
          <div class="kpi-sub">Cash, SBI Bank &amp; UPI</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Closing Stock Value</div>
          <div class="kpi-value">${fmtRs(d.stock_value)}</div>
          <div class="kpi-sub">${d.total_items} items • ${d.low_stock_items.length} low stock</div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Monthly Sales vs Purchase Trend</h3>
            <span class="badge badge-green">Live SQLite</span>
          </div>
          ${this.renderChart(d.monthly_trend)}
        </div>

        <div class="card">
          <div class="card-header">
            <h3 class="card-title">Seed Batch Expiry &amp; Low Stock Alerts</h3>
            <button class="btn btn-xs btn-outline" onclick="App.navigate('batches')">Manage Batches</button>
          </div>
          ${this.renderAlerts(d.expiring_batches, d.low_stock_items)}
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Recent Vouchers &amp; Invoices</h3>
          <div style="display:flex;gap:6px">
            <button class="btn btn-sm btn-primary" onclick="App.navigate('sales-new')">+ New Sales Bill</button>
            <button class="btn btn-sm btn-outline" onclick="App.navigate('voucher-list')">View All →</button>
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
                <th>Mode</th>
                <th class="num">Amount</th>
                <th>Status</th>
                <th class="center">Actions</th>
              </tr>
            </thead>
            <tbody>
              ${d.recent_vouchers.length === 0 ? '<tr><td colspan="8" class="center">No vouchers recorded yet.</td></tr>' : d.recent_vouchers.map((v) => `
                <tr>
                  <td>${fmtDate(v.voucher_date)}</td>
                  <td><strong>${esc(v.voucher_no)}</strong></td>
                  <td><span class="badge badge-blue">${esc(v.voucher_type)}</span></td>
                  <td>${esc(v.party_name || '-')}</td>
                  <td>${esc(v.payment_mode || '-')}</td>
                  <td class="num"><strong>${fmtRs(v.grand_total)}</strong></td>
                  <td><span class="badge ${v.status === 'Posted' ? 'badge-green' : 'badge-amber'}">${esc(v.status)}</span></td>
                  <td class="center">
                    <button class="btn btn-xs btn-outline" onclick="PrintView.open(${v.id})">Print</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  },

  renderChart(trend) {
    if (!trend || trend.length === 0) {
      return '<div style="padding:30px;text-align:center;color:var(--text-muted)">No monthly data yet.</div>';
    }
    const maxVal = Math.max(1000, ...trend.flatMap((t) => [Number(t.sales || 0), Number(t.purchase || 0)]));
    const barW = 24;
    const groupW = 78;
    const svgW = Math.max(360, trend.length * groupW + 40);
    const svgH = 190;
    const plotH = 135;

    const bars = trend.map((t, i) => {
      const x = 30 + i * groupW;
      const sh = Math.round((Number(t.sales || 0) / maxVal) * plotH);
      const ph = Math.round((Number(t.purchase || 0) / maxVal) * plotH);
      return `
        <rect x="${x}" y="${150 - sh}" width="${barW}" height="${sh}" rx="3" fill="#146c43">
          <title>Sales ${t.ym}: ${fmtRs(t.sales)}</title>
        </rect>
        <rect x="${x + barW + 4}" y="${150 - ph}" width="${barW}" height="${ph}" rx="3" fill="#d97706">
          <title>Purchase ${t.ym}: ${fmtRs(t.purchase)}</title>
        </rect>
        <text x="${x + barW}" y="170" text-anchor="middle" font-size="10.5" fill="#475569">${esc(t.ym)}</text>
      `;
    }).join('');

    return `
      <div style="overflow-x:auto">
        <svg viewBox="0 0 ${svgW} ${svgH}" style="width:100%;max-height:200px">
          <line x1="20" y1="150" x2="${svgW - 10}" y2="150" stroke="#cbd5e1" stroke-width="1"/>
          ${bars}
        </svg>
      </div>
      <div style="display:flex;gap:16px;font-size:12px;margin-top:4px">
        <span><span style="display:inline-block;width:10px;height:10px;background:#146c43;border-radius:2px"></span> Sales</span>
        <span><span style="display:inline-block;width:10px;height:10px;background:#d97706;border-radius:2px"></span> Purchase</span>
      </div>
    `;
  },

  renderAlerts(expiring, lowStock) {
    const rows = [];
    for (const b of expiring.slice(0, 5)) {
      rows.push(`
        <tr>
          <td><span class="badge badge-amber">Expiring</span></td>
          <td><strong>${esc(b.item_name)}</strong> (${esc(b.batch_no)})</td>
          <td class="num">${fmtNum(b.qty, 0)} ${esc(b.unit)}</td>
          <td>Exp: ${fmtDate(b.expiry_date)}</td>
        </tr>
      `);
    }
    for (const it of lowStock.slice(0, 5)) {
      rows.push(`
        <tr>
          <td><span class="badge badge-red">Low Stock</span></td>
          <td><strong>${esc(it.name)}</strong></td>
          <td class="num">${fmtNum(it.current_qty, 0)} ${esc(it.unit)}</td>
          <td>Min: ${fmtNum(it.min_stock, 0)}</td>
        </tr>
      `);
    }
    if (rows.length === 0) {
      return '<div style="padding:20px;color:var(--primary);font-weight:600">All seed batches and stock levels are healthy.</div>';
    }
    return `
      <div class="table-wrap">
        <table>
          <thead><tr><th>Alert</th><th>Item / Batch</th><th class="num">Qty</th><th>Detail</th></tr></thead>
          <tbody>${rows.join('')}</tbody>
        </table>
      </div>
    `;
  },
};

window.App = {
  currentRoute: 'dashboard',

  routes: {
    'dashboard': { title: 'Dashboard', render: (el) => DashboardView.render(el) },
    'sales-new': { title: 'Sales Invoice (F8)', render: (el) => VouchersView.renderItemVoucherForm(el, 'SALES') },
    'purchase-new': { title: 'Purchase Voucher (F9)', render: (el) => VouchersView.renderItemVoucherForm(el, 'PURCHASE') },
    'quotation-new': { title: 'Quotation / Delivery Challan', render: (el) => VouchersView.renderItemVoucherForm(el, 'QUOTATION') },
    'returns-new': { title: 'Credit / Debit Note', render: (el) => VouchersView.renderItemVoucherForm(el, 'CREDIT_NOTE') },
    'accounting-vouchers': { title: 'Accounting Vouchers', render: (el, p) => VouchersView.renderAccountingForm(el, p?.type || 'RECEIPT') },
    'voucher-list': { title: 'All Vouchers & Bills', render: (el) => VouchersView.renderList(el) },
    'parties': { title: 'Accounts & Party Master', render: (el) => MastersView.renderParties(el) },
    'items': { title: 'Items & Seed Catalog', render: (el) => MastersView.renderItems(el) },
    'batches': { title: 'Batches, Expiry & Godowns', render: (el) => MastersView.renderBatches(el) },
    'daybook': { title: 'Day Book', render: (el) => ReportsView.renderDayBook(el) },
    'ledger': { title: 'Party Account Ledger', render: (el, p) => ReportsView.renderLedger(el, p) },
    'ageing': { title: 'Outstanding Ageing', render: (el) => ReportsView.renderAgeing(el) },
    'stock-report': { title: 'Stock Valuation & Analysis', render: (el) => ReportsView.renderStockReport(el) },
    'gst-reports': { title: 'GST Compliance (GSTR-1/2B/3B)', render: (el) => ReportsView.renderGstReports(el) },
    'trial-balance': { title: 'Trial Balance', render: (el) => ReportsView.renderTrialBalance(el) },
    'pnl': { title: 'Trading & Profit & Loss A/c', render: (el) => ReportsView.renderPnl(el) },
    'balance-sheet': { title: 'Balance Sheet', render: (el) => ReportsView.renderBalanceSheet(el) },
    'settings': { title: 'Company & Backup Settings', render: (el) => SettingsView.render(el) },
  },

  async init() {
    document.getElementById('modalCloseBtn').addEventListener('click', closeModal);
    document.getElementById('modalBackdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modalBackdrop') closeModal();
    });
    document.getElementById('menuToggleBtn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
    });

    document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('sidebar').classList.remove('open');
        this.navigate(btn.dataset.route);
      });
    });

    // BUSY-style global keyboard shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
      if (e.key === 'F8') { e.preventDefault(); this.navigate('sales-new'); }
      if (e.key === 'F9') { e.preventDefault(); this.navigate('purchase-new'); }
      if (e.key === 'F6') { e.preventDefault(); this.navigate('accounting-vouchers', { type: 'RECEIPT' }); }
      if (e.key === 'F5') { e.preventDefault(); this.navigate('accounting-vouchers', { type: 'PAYMENT' }); }
      if (e.key === 'F4') { e.preventDefault(); this.navigate('accounting-vouchers', { type: 'CONTRA' }); }
      if (e.key === 'F7') { e.preventDefault(); this.navigate('accounting-vouchers', { type: 'JOURNAL' }); }
      if (e.altKey && e.key.toLowerCase() === 'l') { e.preventDefault(); this.navigate('ledger'); }
      if (e.altKey && e.key.toLowerCase() === 'g') { e.preventDefault(); this.navigate('gst-reports'); }
    });

    try {
      const c = await API.get('/api/company');
      document.getElementById('sidebarCompanyName').textContent = c.company_name;
      document.getElementById('topbarGstin').textContent = `GSTIN: ${c.gstin}`;
    } catch (_) {}

    this.navigate('dashboard');
  },

  async navigate(route, params = {}) {
    const def = this.routes[route] || this.routes.dashboard;
    this.currentRoute = route;
    document.getElementById('pageTitle').textContent = def.title;

    document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.route === route);
    });

    const content = document.getElementById('mainContent');
    content.innerHTML = '<div class="loading-box">Loading...</div>';
    try {
      await def.render(content, params);
    } catch (err) {
      content.innerHTML = `<div class="card" style="color:var(--danger)"><strong>Error:</strong> ${esc(err.message)}</div>`;
    }
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());

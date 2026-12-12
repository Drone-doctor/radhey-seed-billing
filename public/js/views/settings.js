window.SettingsView = {
  async render(container) {
    const c = await API.get('/api/company');
    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Company Profile &amp; GST / License Settings</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <a class="btn btn-sm btn-outline" href="/api/backup" download>⬇️ Download Full Backup (JSON)</a>
            <label class="btn btn-sm btn-outline" style="cursor:pointer">
              ⬆️ Restore Backup
              <input type="file" id="restoreFileInput" accept=".json" style="display:none" />
            </label>
            <button class="btn btn-sm btn-danger-outline" id="resetDemoBtn">🔄 Reset Demo Data</button>
          </div>
        </div>

        <form id="companyForm" class="form-grid">
          <div class="field"><label>Shop / Company Name *</label><input name="company_name" value="${esc(c.company_name)}" required /></div>
          <div class="field"><label>Tagline</label><input name="tagline" value="${esc(c.tagline)}" /></div>
          <div class="field"><label>GSTIN</label><input name="gstin" value="${esc(c.gstin)}" maxlength="15" /></div>
          <div class="field"><label>PAN</label><input name="pan" value="${esc(c.pan)}" maxlength="10" /></div>
          <div class="field"><label>State</label>
            <select name="state_code">
              ${INDIAN_STATES.map(([code, name]) => `<option value="${code}" ${c.state_code === code ? 'selected' : ''}>${code} - ${esc(name)}</option>`).join('')}
            </select>
          </div>
          <div class="field"><label>Seed License No.</label><input name="seed_license_no" value="${esc(c.seed_license_no)}" /></div>
          <div class="field"><label>Fertilizer License No.</label><input name="fertilizer_license_no" value="${esc(c.fertilizer_license_no)}" /></div>
          <div class="field"><label>Pesticide License No.</label><input name="pesticide_license_no" value="${esc(c.pesticide_license_no)}" /></div>
          <div class="field" style="grid-column:1/-1"><label>Shop Address</label><input name="address" value="${esc(c.address)}" /></div>
          <div class="field"><label>City</label><input name="city" value="${esc(c.city)}" /></div>
          <div class="field"><label>Pincode</label><input name="pincode" value="${esc(c.pincode)}" /></div>
          <div class="field"><label>Phone</label><input name="phone" value="${esc(c.phone)}" /></div>
          <div class="field"><label>Email</label><input name="email" value="${esc(c.email)}" /></div>

          <div class="field"><label>Bank Name</label><input name="bank_name" value="${esc(c.bank_name)}" /></div>
          <div class="field"><label>Bank A/c No.</label><input name="bank_account_no" value="${esc(c.bank_account_no)}" /></div>
          <div class="field"><label>IFSC Code</label><input name="bank_ifsc" value="${esc(c.bank_ifsc)}" /></div>
          <div class="field"><label>Branch</label><input name="bank_branch" value="${esc(c.bank_branch)}" /></div>
          <div class="field"><label>UPI ID (for Invoices)</label><input name="upi_id" value="${esc(c.upi_id)}" /></div>

          <div class="field"><label>Sales Invoice Prefix</label><input name="invoice_prefix" value="${esc(c.invoice_prefix)}" /></div>
          <div class="field"><label>Next Invoice No.</label><input type="number" name="next_invoice_no" value="${c.next_invoice_no}" /></div>
          <div class="field"><label>Purchase Prefix</label><input name="purchase_prefix" value="${esc(c.purchase_prefix)}" /></div>
          <div class="field" style="grid-column:1/-1"><label>Invoice Terms &amp; Conditions</label><textarea name="terms" rows="4">${esc(c.terms)}</textarea></div>

          <div style="grid-column:1/-1;display:flex;justify-content:flex-end;margin-top:8px">
            <button type="submit" class="btn btn-primary">Save Company Settings</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById('companyForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      const st = INDIAN_STATES.find((s) => s[0] === data.state_code);
      data.state_name = st ? st[1] : 'Uttar Pradesh';
      data.next_invoice_no = Number(data.next_invoice_no || 1);
      try {
        const updated = await API.put('/api/company', data);
        document.getElementById('sidebarCompanyName').textContent = updated.company_name;
        document.getElementById('topbarGstin').textContent = `GSTIN: ${updated.gstin}`;
        toast('Company settings saved');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('restoreFileInput').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (!confirm('Restore database from this JSON backup? Current data will be replaced.')) return;
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        await API.post('/api/restore', json);
        toast('Backup restored successfully');
        App.navigate('dashboard');
      } catch (err) {
        toast(err.message, 'error');
      }
    });

    document.getElementById('resetDemoBtn').addEventListener('click', async () => {
      if (!confirm('Reset all bills, parties, and stock back to Radhey Seed Enterprize sample data?')) return;
      try {
        await API.post('/api/reset-demo', {});
        toast('Sample data restored');
        App.navigate('dashboard');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  },
};

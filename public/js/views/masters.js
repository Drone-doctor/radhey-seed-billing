window.MastersView = {
  async renderParties(container) {
    const accounts = await API.get('/api/accounts');
    let activeGroup = 'ALL';

    const draw = () => {
      const q = (document.getElementById('partySearch')?.value || '').toLowerCase();
      const filtered = accounts.filter((a) => {
        if (activeGroup === 'CASH_BANK' && !['Cash-in-Hand', 'Bank Accounts'].includes(a.group_name)) return false;
        if (activeGroup !== 'ALL' && activeGroup !== 'CASH_BANK' && a.group_name !== activeGroup) return false;
        if (q && !a.name.toLowerCase().includes(q) && !(a.phone || '').includes(q) && !(a.gstin || '').toLowerCase().includes(q)) return false;
        return true;
      });

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Accounts &amp; Party Master (Farmers, Dealers, Suppliers &amp; Ledgers)</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input type="text" id="partySearch" class="inline-input" style="width:210px" placeholder="Search name / phone / GSTIN..." value="${esc(q)}" />
              <button class="btn btn-primary btn-sm" onclick="MastersView.openPartyModal()">+ New Account / Party</button>
            </div>
          </div>

          <div class="tabs">
            ${[
              ['ALL', 'All Accounts'],
              ['Sundry Debtors', 'Customers / Farmers (Debtors)'],
              ['Sundry Creditors', 'Suppliers (Creditors)'],
              ['CASH_BANK', 'Cash & Bank'],
              ['Indirect Expenses', 'Expenses'],
            ].map(([g, label]) => `<button class="tab-btn ${activeGroup === g ? 'active' : ''}" data-grp="${g}">${label}</button>`).join('')}
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Account / Party Name</th>
                  <th>Group</th>
                  <th>GSTIN / State</th>
                  <th>Mobile</th>
                  <th class="num">Credit Limit</th>
                  <th class="num">Closing Balance</th>
                  <th class="center">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((a) => `
                  <tr>
                    <td><strong>${esc(a.name)}</strong>${a.city ? `<div style="font-size:11px;color:var(--text-muted)">${esc(a.city)}</div>` : ''}</td>
                    <td><span class="badge badge-gray">${esc(a.group_name)}</span></td>
                    <td>${esc(a.gstin || 'Unregistered')}<div style="font-size:11px;color:var(--text-muted)">${esc(a.state_code)} - ${esc(a.state_name)}</div></td>
                    <td>${esc(a.phone || '-')}</td>
                    <td class="num">${a.credit_limit ? fmtRs(a.credit_limit) : '-'}</td>
                    <td class="num">
                      <strong style="color:${a.closing_type === 'Dr' ? 'var(--primary)' : 'var(--danger)'}">
                        ${fmtRs(a.closing_balance)} ${a.closing_type}
                      </strong>
                    </td>
                    <td class="center" style="white-space:nowrap">
                      <button class="btn btn-xs btn-outline" onclick="App.navigate('ledger', { accountId: ${a.id} })">Ledger</button>
                      <button class="btn btn-xs btn-outline" onclick='MastersView.openPartyModal(${JSON.stringify(a).replace(/'/g, '&#39;')})'>Edit</button>
                      ${!a.is_system ? `<button class="btn btn-xs btn-danger-outline" onclick="MastersView.deleteParty(${a.id}, '${esc(a.name)}')">Del</button>` : ''}
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      container.querySelectorAll('.tab-btn[data-grp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeGroup = btn.dataset.grp;
          draw();
        });
      });
      document.getElementById('partySearch').addEventListener('input', draw);
    };

    draw();
  },

  openPartyModal(existing = null) {
    const p = existing || {
      name: '', alias: '', group_name: 'Sundry Debtors', gstin: '', phone: '',
      email: '', address: '', city: '', state_code: '09', state_name: 'Uttar Pradesh',
      credit_limit: 0, credit_days: 30, opening_balance: 0, opening_type: 'Dr', notes: '',
    };

    openModal(existing ? `Edit Account — ${p.name}` : 'New Account / Party Master', `
      <form id="partyForm" class="form-grid">
        <div class="field"><label>Account / Party Name *</label><input name="name" value="${esc(p.name)}" required /></div>
        <div class="field"><label>Alias / Short Code</label><input name="alias" value="${esc(p.alias)}" /></div>
        <div class="field"><label>Account Group *</label>
          <select name="group_name">
            ${['Sundry Debtors', 'Sundry Creditors', 'Cash-in-Hand', 'Bank Accounts', 'Direct Expenses', 'Indirect Expenses', 'Indirect Incomes', 'Fixed Assets', 'Capital Account']
              .map((g) => `<option value="${g}" ${p.group_name === g ? 'selected' : ''}>${g}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>GSTIN (15-digit)</label><input name="gstin" id="pfGstin" maxlength="15" value="${esc(p.gstin)}" /></div>
        <div class="field"><label>State</label>
          <select name="state_code" id="pfState">
            ${INDIAN_STATES.map(([c, n]) => `<option value="${c}" ${p.state_code === c ? 'selected' : ''}>${c} - ${esc(n)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Mobile / Phone</label><input name="phone" value="${esc(p.phone)}" /></div>
        <div class="field"><label>City / Village</label><input name="city" value="${esc(p.city)}" /></div>
        <div class="field"><label>Address</label><input name="address" value="${esc(p.address)}" /></div>
        <div class="field"><label>Credit Limit (₹)</label><input type="number" step="0.01" name="credit_limit" value="${p.credit_limit}" /></div>
        <div class="field"><label>Credit Days</label><input type="number" name="credit_days" value="${p.credit_days}" /></div>
        <div class="field"><label>Opening Balance (₹)</label><input type="number" step="0.01" name="opening_balance" value="${p.opening_balance}" /></div>
        <div class="field"><label>Opening Dr / Cr</label>
          <select name="opening_type">
            <option value="Dr" ${p.opening_type === 'Dr' ? 'selected' : ''}>Dr (Receivable / Asset)</option>
            <option value="Cr" ${p.opening_type === 'Cr' ? 'selected' : ''}>Cr (Payable / Liability)</option>
          </select>
        </div>
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">${existing ? 'Update Account' : 'Create Account'}</button>
        </div>
      </form>
    `);

    document.getElementById('pfGstin').addEventListener('input', (e) => {
      const st = stateFromGstin(e.target.value.trim());
      if (st) document.getElementById('pfState').value = st.code;
    });

    document.getElementById('partyForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      const st = INDIAN_STATES.find((s) => s[0] === data.state_code);
      data.state_name = st ? st[1] : 'Uttar Pradesh';
      try {
        if (existing) await API.put(`/api/accounts/${p.id}`, data);
        else await API.post('/api/accounts', data);
        toast(existing ? 'Account updated' : 'Account created');
        closeModal();
        this.renderParties(document.getElementById('mainContent'));
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  },

  async deleteParty(id, name) {
    if (!confirm(`Delete account "${name}"?`)) return;
    try {
      await API.del(`/api/accounts/${id}`);
      toast('Account deleted');
      this.renderParties(document.getElementById('mainContent'));
    } catch (err) {
      toast(err.message, 'error');
    }
  },

  async renderItems(container) {
    const items = await API.get('/api/items');

    const draw = (q = '', cat = 'ALL') => {
      const filtered = items.filter((it) => {
        if (cat !== 'ALL' && it.category !== cat) return false;
        if (q && !it.name.toLowerCase().includes(q) && !it.code.toLowerCase().includes(q) && !(it.hsn_code || '').includes(q)) return false;
        return true;
      });

      container.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">Item Master — Seeds, Fertilizers, Pesticides &amp; Farm Inputs</h2>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <input type="text" id="itemSearch" class="inline-input" style="width:210px" placeholder="Search item / code / HSN..." value="${esc(q)}" />
              <select id="itemCat" class="inline-input" style="width:auto">
                <option value="ALL">All Categories</option>
                ${['Field Crop Seeds', 'Hybrid Seeds', 'Vegetable Seeds', 'Fertilizers', 'Pesticides', 'Bio-Stimulants', 'Farm Tools']
                  .map((c) => `<option value="${c}" ${cat === c ? 'selected' : ''}>${c}</option>`).join('')}
              </select>
              <button class="btn btn-primary btn-sm" onclick="MastersView.openItemModal()">+ Add New Item</button>
            </div>
          </div>

          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Item Name &amp; Category</th>
                  <th>HSN</th>
                  <th class="num">GST %</th>
                  <th class="num">Purchase</th>
                  <th class="num">MRP</th>
                  <th class="num">Retail</th>
                  <th class="num">Dealer</th>
                  <th class="num">Stock</th>
                  <th class="center">Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((it) => `
                  <tr>
                    <td><code>${esc(it.code)}</code></td>
                    <td><strong>${esc(it.name)}</strong><div style="font-size:11px;color:var(--text-muted)">${esc(it.category)} • Unit: ${esc(it.unit)}</div></td>
                    <td>${esc(it.hsn_code)}</td>
                    <td class="num"><span class="badge ${it.gst_rate === 0 ? 'badge-green' : 'badge-blue'}">${it.gst_rate}%</span></td>
                    <td class="num">${fmtRs(it.purchase_rate)}</td>
                    <td class="num">${fmtRs(it.mrp)}</td>
                    <td class="num"><strong>${fmtRs(it.sale_rate)}</strong></td>
                    <td class="num">${fmtRs(it.wholesale_rate)}</td>
                    <td class="num">
                      <span class="badge ${it.current_qty <= it.min_stock ? 'badge-red' : 'badge-green'}">
                        ${fmtNum(it.current_qty, 0)} ${esc(it.unit)}
                      </span>
                    </td>
                    <td class="center" style="white-space:nowrap">
                      <button class="btn btn-xs btn-outline" onclick='MastersView.openItemModal(${JSON.stringify(it).replace(/'/g, '&#39;')})'>Edit</button>
                      <button class="btn btn-xs btn-danger-outline" onclick="MastersView.deleteItem(${it.id}, '${esc(it.name)}')">Del</button>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('itemSearch').addEventListener('input', (e) => draw(e.target.value.toLowerCase(), document.getElementById('itemCat').value));
      document.getElementById('itemCat').addEventListener('change', (e) => draw(document.getElementById('itemSearch').value.toLowerCase(), e.target.value));
    };

    draw();
  },

  openItemModal(existing = null) {
    const it = existing || {
      code: '', barcode: '', name: '', category: 'Field Crop Seeds', hsn_code: '1209',
      unit: 'Pkt', alt_unit: 'Kg', conversion_factor: 1, gst_rate: 0,
      purchase_rate: 0, mrp: 0, sale_rate: 0, wholesale_rate: 0, min_stock: 10, opening_qty: 0,
    };

    openModal(existing ? `Edit Item — ${it.name}` : 'New Item Master', `
      <form id="itemForm" class="form-grid">
        <div class="field"><label>Item Code *</label><input name="code" value="${esc(it.code)}" placeholder="e.g. SEED-010" required /></div>
        <div class="field"><label>Barcode</label><input name="barcode" value="${esc(it.barcode)}" /></div>
        <div class="field" style="grid-column:1/-1"><label>Item Name *</label><input name="name" value="${esc(it.name)}" required /></div>
        <div class="field"><label>Category</label>
          <select name="category">
            ${['Field Crop Seeds', 'Hybrid Seeds', 'Vegetable Seeds', 'Fertilizers', 'Pesticides', 'Bio-Stimulants', 'Farm Tools']
              .map((c) => `<option value="${c}" ${it.category === c ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>HSN Code *</label><input name="hsn_code" value="${esc(it.hsn_code)}" required /></div>
        <div class="field"><label>GST Slab (%)</label>
          <select name="gst_rate">
            ${[0, 5, 12, 18, 28].map((r) => `<option value="${r}" ${Number(it.gst_rate) === r ? 'selected' : ''}>${r}% ${r === 0 ? '(Exempt Seeds)' : ''}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Primary Unit</label><input name="unit" value="${esc(it.unit)}" placeholder="Bag / Pkt / Btl / Kg" /></div>
        <div class="field"><label>Alt Unit</label><input name="alt_unit" value="${esc(it.alt_unit)}" placeholder="Kg / Box" /></div>
        <div class="field"><label>Conversion Factor</label><input type="number" step="0.01" name="conversion_factor" value="${it.conversion_factor}" /></div>
        <div class="field"><label>Purchase Rate (₹)</label><input type="number" step="0.01" name="purchase_rate" value="${it.purchase_rate}" /></div>
        <div class="field"><label>MRP (₹)</label><input type="number" step="0.01" name="mrp" value="${it.mrp}" /></div>
        <div class="field"><label>Retail Sale Rate (₹)</label><input type="number" step="0.01" name="sale_rate" value="${it.sale_rate}" /></div>
        <div class="field"><label>Wholesale / Dealer Rate (₹)</label><input type="number" step="0.01" name="wholesale_rate" value="${it.wholesale_rate}" /></div>
        <div class="field"><label>Min Reorder Stock</label><input type="number" step="0.01" name="min_stock" value="${it.min_stock}" /></div>
        ${!existing ? `
          <div class="field"><label>Opening Stock Qty</label><input type="number" step="0.01" name="opening_qty" value="0" /></div>
          <div class="field"><label>Initial Batch / Lot No</label><input name="batch_no" placeholder="LOT-2026" /></div>
          <div class="field"><label>Batch Expiry Date</label><input type="date" name="expiry_date" /></div>
        ` : ''}
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">${existing ? 'Update Item' : 'Save Item'}</button>
        </div>
      </form>
    `);

    document.getElementById('itemForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      try {
        if (existing) await API.put(`/api/items/${it.id}`, data);
        else await API.post('/api/items', data);
        toast(existing ? 'Item updated' : 'Item created');
        closeModal();
        this.renderItems(document.getElementById('mainContent'));
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  },

  async deleteItem(id, name) {
    if (!confirm(`Delete item "${name}"?`)) return;
    try {
      await API.del(`/api/items/${id}`);
      toast('Item deleted');
      this.renderItems(document.getElementById('mainContent'));
    } catch (err) {
      toast(err.message, 'error');
    }
  },

  async renderBatches(container) {
    const [batches, items] = await Promise.all([
      API.get('/api/batches'),
      API.get('/api/items'),
    ]);

    const today = todayIso();
    const soon = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">Batch / Seed Lot, Expiry &amp; Godown Stock</h2>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-sm btn-outline" onclick="MastersView.openTransferModal()">⇄ Godown Transfer</button>
            <button class="btn btn-sm btn-primary" onclick="MastersView.openBatchModal()">+ Add Batch / Lot</button>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Item Name</th>
                <th>Batch / Lot No</th>
                <th>Godown</th>
                <th>Mfg Date</th>
                <th>Expiry Date</th>
                <th class="num">Germ %</th>
                <th class="num">Avail Qty</th>
                <th class="num">Sale Rate</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${batches.map((b) => {
                let badge = '<span class="badge badge-green">Healthy</span>';
                if (b.qty <= 0) badge = '<span class="badge badge-gray">Empty</span>';
                else if (b.expiry_date && b.expiry_date < today) badge = '<span class="badge badge-red">Expired</span>';
                else if (b.expiry_date && b.expiry_date <= soon) badge = '<span class="badge badge-amber">Expiring &le;90d</span>';
                return `
                  <tr>
                    <td><strong>${esc(b.item_name)}</strong> <span style="font-size:11px;color:var(--text-muted)">(${esc(b.item_code)})</span></td>
                    <td><code>${esc(b.batch_no)}</code></td>
                    <td>${esc(b.godown)}</td>
                    <td>${fmtDate(b.mfg_date) || '-'}</td>
                    <td>${fmtDate(b.expiry_date) || 'N/A'}</td>
                    <td class="num">${b.germination_pct}%</td>
                    <td class="num"><strong>${fmtNum(b.qty, 0)} ${esc(b.unit)}</strong></td>
                    <td class="num">${fmtRs(b.sale_rate)}</td>
                    <td>${badge}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
    this._cachedItems = items;
    this._cachedBatches = batches;
  },

  openBatchModal() {
    const items = this._cachedItems || [];
    openModal('Add New Seed Batch / Lot', `
      <form id="batchForm" class="form-grid">
        <div class="field" style="grid-column:1/-1"><label>Item *</label>
          <select name="item_id" required>
            ${items.map((it) => `<option value="${it.id}">${esc(it.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Batch / Lot No *</label><input name="batch_no" required placeholder="LOT-2026-X" /></div>
        <div class="field"><label>Godown</label>
          <select name="godown">
            <option>Main Shop</option>
            <option>Godown-1</option>
            <option>Cold Storage</option>
          </select>
        </div>
        <div class="field"><label>Mfg Date</label><input type="date" name="mfg_date" /></div>
        <div class="field"><label>Expiry Date</label><input type="date" name="expiry_date" /></div>
        <div class="field"><label>Germination %</label><input type="number" name="germination_pct" value="92" /></div>
        <div class="field"><label>Qty *</label><input type="number" step="0.01" name="qty" required value="10" /></div>
        <div class="field"><label>Purchase Rate</label><input type="number" step="0.01" name="purchase_rate" value="0" /></div>
        <div class="field"><label>Sale Rate</label><input type="number" step="0.01" name="sale_rate" value="0" /></div>
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Batch</button>
        </div>
      </form>
    `);
    document.getElementById('batchForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      try {
        await API.post('/api/batches', data);
        toast('Batch added');
        closeModal();
        this.renderBatches(document.getElementById('mainContent'));
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  },

  openTransferModal() {
    const batches = (this._cachedBatches || []).filter((b) => b.qty > 0);
    openModal('Godown Stock Transfer', `
      <form id="transferForm" class="form-grid">
        <div class="field" style="grid-column:1/-1"><label>Source Batch &amp; Godown *</label>
          <select name="batch_id" required>
            ${batches.map((b) => `<option value="${b.id}">${esc(b.item_name)} — ${esc(b.batch_no)} [${esc(b.godown)}: ${b.qty} ${esc(b.unit)}]</option>`).join('')}
          </select>
        </div>
        <div class="field"><label>Destination Godown *</label>
          <select name="target_godown">
            <option>Main Shop</option>
            <option>Godown-1</option>
            <option>Cold Storage</option>
          </select>
        </div>
        <div class="field"><label>Quantity to Transfer *</label><input type="number" step="0.01" min="0.01" name="qty" required value="1" /></div>
        <div class="field" style="grid-column:1/-1"><label>Notes</label><input name="notes" placeholder="Moved to shop counter for sale" /></div>
        <div style="grid-column:1/-1;display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
          <button type="button" class="btn btn-outline" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Transfer Stock</button>
        </div>
      </form>
    `);
    document.getElementById('transferForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(e.target).entries());
      const batch = batches.find((b) => b.id === Number(data.batch_id));
      if (!batch) return;
      try {
        await API.post('/api/vouchers', {
          voucher_type: 'STOCK_TRANSFER',
          voucher_date: todayIso(),
          notes: data.notes || `Transfer to ${data.target_godown}`,
          items: [{
            item_id: batch.item_id,
            batch_id: batch.id,
            godown: batch.godown,
            target_godown: data.target_godown,
            qty: Number(data.qty),
            unit: batch.unit,
            rate: 0,
            gst_rate: 0,
          }],
        });
        toast('Stock transferred');
        closeModal();
        this.renderBatches(document.getElementById('mainContent'));
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  },
};

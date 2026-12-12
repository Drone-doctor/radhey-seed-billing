# Radhey Seed Enterprize — GST Billing, Inventory & Accounting Web App

A BUSY-inspired GST Billing, Seed Batch/Inventory, and Double-Entry Accounting web application tailored for **Radhey Seed Enterprize**.

## Key Features
- **GST Invoicing (`F8`) & Purchase (`F9`)**: Auto CGST+SGST (Intra-State) / IGST (Inter-State), Retail & Dealer price tiers, Freight/Hamali, Split Cash/UPI/Bank/Credit settlement, e-Way Bill & Vehicle fields.
- **Seed & Agro Inventory**: HSN codes, 0% Exempt Seeds & 5%/12%/18%/28% GST items, Batch/Lot No., Mfg & Expiry tracking, Germination %, Godown transfer (`Main Shop`, `Godown-1`, `Cold Storage`).
- **Quotations, Delivery Challans & Returns**: 1-click conversion from Quotation/Challan to Tax Invoice; Credit Notes & Debit Notes with stock & tax reversal.
- **Accounting Vouchers**: Receipt (`F6`), Payment (`F5`), Contra (`F4`), Journal (`F7`) with balanced double-entry SQLite ledger.
- **Prints**: A4 GST Tax Invoice (HSN tax summary, amount in words, Bank/UPI details, Seed/Fertilizer/Pesticide license numbers) & 80mm Thermal POS Receipt.
- **GST & Financial Reports**: Day Book, Party Ledger Statement (with WhatsApp reminder), Receivable/Payable Ageing, Stock Valuation, GSTR-1 / GSTR-2B / GSTR-3B, Trial Balance, Trading & P&L Account, Balance Sheet, JSON Backup/Restore.

## Run Locally
Double-click `start.bat` or run:
```bash
node server.js
```
Then open `http://localhost:3000`.

## Deploy on Render
1. Push the `radhey-seed-billing` folder to a GitHub repository.
2. In **Render Dashboard**, choose **New + -> Web Service** (or **New + -> Blueprint** to use `render.yaml`).
3. Configure settings (if creating manually):
   - **Runtime**: `Node`
   - **Build Command**: `npm test` (or leave blank)
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
   - **Environment Variables**:
     - `NODE_VERSION` = `24`
     - `APP_USER` = `admin` (optional)
     - `APP_PASSWORD` = `<your-shop-password>` (recommended on public URLs; enables HTTP Basic Auth login)
4. **Important — SQLite Data Persistence on Render**:
   - On Render's **Free** tier, the local filesystem resets when the service sleeps or redeploys. Use **Company & Backup -> Download Full Backup (JSON)** regularly and **Restore Backup** after a redeploy.
   - For permanent database storage across restarts/deploys, upgrade to a **Starter** web service, add a **Render Persistent Disk** mounted at `/var/data`, and set environment variable `DATA_DIR=/var/data`.

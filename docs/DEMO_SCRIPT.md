# SolarGrid Ledger — 5-Minute University Demonstration Script

**Course:** CSE 384 Database Design Lab  
**Mode:** `DATA_SOURCE=mock` (set `DEMO_MODE=true` and `SESSION_SECRET` in `backend/.env` for classroom Quick Demo Access)  
**Currency & Time:** Bangladesh taka (`৳`, demo money) · `Asia/Dhaka` (`UTC+06:00`, labelled "Dhaka time")  
**Disclaimer:** All zones, smart meters, weather curves, balances, and P2P trades are course simulation data, not a live Bangladesh utility integration.

---

## Preparation (Before Presenting)
1. Start backend (`cd backend; npm run dev` → `http://localhost:5000`).
2. Start frontend (`cd frontend; npm run dev` → `http://localhost:5173`).
3. Open `/login` in a clean browser tab (Day theme is great for projectors).

---

## Step 1 (0:00–0:45) — Three Separate Microgrids
- Sign in as **Grid Operator (`Kamal Sarker`, `#10`)** using `DEMO_MODE=true` Quick Demo Access (or email + `SG-XXXXXX` code).
- Open **Overview (`/admin/overview`)**.
- Point out:
  - **Three independent sample microgrids:** `Mirpur (Dhaka)`, `Dhanmondi (Dhaka)`, and `Agrabad (Chattogram)`.
  - Scroll to **Interconnections (electrical boundaries)** — show all 3 corridors are **`Isolated (disabled)`**.
  - Explain why: electricity on one distribution feeder cannot magically flow across cities without an explicit, capacity-limited interconnection.

## Step 2 (0:45–1:30) — Local Rooftop Solar Generation & Energy Balance
- Scroll up to **Separate microgrid energy balances**.
- Point out the conserved equation for each zone (in `kWh`, distinct from power in `kW`):
  - **Sources:** `Local solar generation + Main grid import + Battery discharge`
  - **Sinks:** `Served local consumption + Battery charge + Simulated export + Distribution losses + Curtailed energy`
  - Show the green **`Balanced (0.000 residual)`** badge and battery usable capacity (`kWh`) / SoC (`%`).
- Mention the physics model: `rated_capacity_kw × interval_hours` hard cap (`floor3` rounding), Dhaka seasonal sunrise/sunset (0 kWh at night), monsoon (Jun–Sep) and winter fog attenuation, summer temperature derating, and inverter efficiency.

## Step 3 (1:30–2:15) — Same-Zone Resident-to-Resident Trade
- Sign out and sign in as **Selina Begum (`#3`, Mirpur, prosumer/buyer)**.
- Open **Market (`/user/marketplace`)**.
- Show **Listing #1** (Amina Rahman, `Mirpur`, `৳8.50/kWh`).
- Click **Preview Trade**, enter `2` kWh:
  - Point out the **server-derived quote** (`৳17.00` in integer paisa), current balance, projected balance, and `Idempotency-Key` safety note.
- Click **Confirm Atomic Trade**.
- Show the updated wallet balance and remaining listing kWh refreshing immediately.

## Step 4 (2:15–3:00) — Rejected Cross-Microgrid Trade
- Still signed in as **Selina Begum (`Mirpur`)**, inspect a listing from **Dhanmondi** or **Agrabad** on `/user/marketplace`.
- Point out the UI blocks the button with **`Other microgrid (local trade only)`**.
- Explain (or optionally send via Postman/`curl` using Selina's Bearer token) that even a manipulated `POST /api/trades` request targeting Listing #4 (`Agrabad`) is rejected server-side with **`409 CROSS_ZONE_TRADE_NOT_ALLOWED`**.

## Step 5 (3:00–3:45) — Wallet & Immutable Energy-Ledger Separation
- Open **My Wallet (`/user/ledger`)**.
- Compare the three tabs:
  - **Energy Ledger (`energy_ledger`):** energy traded in `kWh` + linked append-only `REVERSAL` rows (no Edit/Delete buttons).
  - **Wallet Statement (`wallet_transactions`):** money in `BDT` (`৳`, demo money) reconciling strictly with `opening_balance + transactions = current_balance`.
  - **Unified Activity:** paginated chronological merge across both sources without truncation caps.
- Note that wallet balance (`৳`) is **never** used as a substitute for sellable electricity (`kWh`), and rolling 7-day surplus subtracts **all** unexpired open listings to prevent double-selling.

## Step 6 (3:45–4:25) — Operator Monitoring & Supply/Demand Controls
- Sign back in as **Kamal Sarker (`#10`, Operator)**.
- Visit:
  - **Verifications (`/admin/verifications`):** approve an unverified auto-telemetry reading to show how verified-only surplus updates.
  - **Operations (`/admin/operations?tab=tariffs` & `?tab=certificates`):** show `৳4.63–৳17.35/kWh` price bounds, `0.620 kg/kWh` CO₂ factor (demo assumption), and non-overlapping Dhaka-time carbon certificates disclosing `eligibleDisplacedGridKwh` while preserving historical `0.450` certificates.
  - **Analytics (`/admin/analytics`):** show Dhaka-time daily/weekly/monthly charts and hashed aliases (`P-XXXXXX`).

## Step 7 (4:25–5:00) — Microgrid Outage / Degraded Scenario
- Open **Directory (`/admin/directory`)**.
- Change **Agrabad** (or **Dhanmondi**) to **`degraded`** or **`offline`**, confirm the dialog.
- Return to **Overview (`/admin/overview`)** and inspect that zone's energy balance card:
  - **`degraded`:** transfer cap drops to `55%` of normal import/export limit.
  - **`offline` (islanded):** main grid import/export drops to `0.000 kW`; islanding-capable local solar & battery serve local loads, and any shortfall appears honestly as **`Unmet demand (load shedding)`**.
- Restore the zone back to **`online`** after demonstrating.

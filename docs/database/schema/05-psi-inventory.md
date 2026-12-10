# 03. 進銷存模組 (`PSI` — 03_進銷存)

- **試算表鍵值**：`APP_CONFIG.SHEETS.PSI`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.PSI`（已部署）
- **ERD 關聯圖**：[erd-05-psi.md](../diagrams/erd-05-psi.md)

本模組負責管理多據點倉儲、批號效期庫存、進貨／銷貨單據與明細、盤點調撥，以及效期／低庫存預警與安全門檻。效期警戒參數定義於 `APP_CONFIG.PSI.EXPIRY_RADAR_DAYS`（預警 `90` 天、極危 `30` 天）。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.PSI`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `WAREHOUSES` | `據點倉儲` | `psi_warehouses` | 倉庫／據點主檔（台灣／大馬等）。 |
| `STOCKS` | `庫存主檔` | `psi_stocks` | 依據點、產品與批號／效期追蹤之現有庫存。 |
| `INBOUND_ORDERS` | `進貨主檔` | `psi_inbound_orders` | 進貨／入庫單主檔（含出資人／掛點夥伴）。 |
| `INBOUND_ITEMS` | `進貨明細` | `psi_inbound_items` | 進貨單產品品項、批號、效期與數量明細。 |
| `OUTBOUND_ORDERS` | `銷貨主檔` | `psi_outbound_orders` | 出庫／銷貨單主檔（含提貨夥伴／零售客戶）。 |
| `OUTBOUND_ITEMS` | `銷貨明細` | `psi_outbound_items` | 銷貨單產品品項與 FIFO 批號扣減明細。 |
| `ADJUSTMENTS` | `盤點調撥` | `psi_adjustments` | 盤點盈虧、試用領用與跨倉調撥紀錄。 |
| `ALERTS` | `庫存預警` | `psi_alerts` | 效期警戒與低庫存告警紀錄與處置狀態。 |
| `SAFETY_THRESHOLDS` | `安全門檻` | `psi_safety_thresholds` | 各據點與產品之安全庫存下限設定。 |

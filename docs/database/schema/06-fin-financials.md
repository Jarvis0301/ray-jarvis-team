# 06. 財務模組 (`FIN` — 06_財務)

- **試算表鍵值**：`APP_CONFIG.SHEETS.FIN`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.FIN`（待部署）
- **ERD 關聯圖**：[erd-06-fin.md](../diagrams/erd-06-fin.md)

本模組負責管理雙國（台灣／馬來西亞）團隊對帳、日常財務收支、公款儲備流水、實收獎金水單、跨境對沖平帳與湊單代墊沖銷。預設結算幣別定義於 `APP_CONFIG.FIN.DEFAULT_CURRENCY`（`TWD`）。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.FIN`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `RECONCILIATIONS` | `對帳主檔` | `fin_reconciliations` | 月度總結算單、雙國實收營收與可分配淨利潤平帳。 |
| `TRANSACTIONS` | `財務收支` | `fin_transactions` | 團隊日常收入、支出與夥伴代墊款明細流水。 |
| `OPERATING_FUNDS` | `公款主檔` | `fin_operating_funds` | 團隊公款儲備提撥與動支餘額變動紀錄。 |
| `BONUS_PAYOUTS` | `實收獎金` | `fin_bonus_payouts` | 台灣／馬來西亞官方獎金撥款水單與實收折算台幣紀錄。 |
| `TAX_CONFIGS` | `稅務健保` | `fin_tax_configs` | 稅率與二代健保參數表（若已改由官方水單實收倒推，可評估停用）。 |
| `CROSS_BORDER_SWAPS` | `跨境對沖` | `fin_cross_border_swaps` | 台灣交付與馬來西亞下單之跨境貨款與 SV 差額對沖。 |
| `SV_ASSISTANCES` | `湊單借點` | `fin_sv_assistances` | 主管出資代墊湊單之現金沖銷紀錄（建議以 `loan_id` 關聯 `ORG.SV_LOANS`）。 |

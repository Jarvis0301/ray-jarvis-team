# 08. 馬來西亞模組 (`MY` — 08_馬來西亞)

- **試算表鍵值**：`APP_CONFIG.SHEETS.MY`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.MY`（已部署）
- **ERD 關聯圖**：[erd-08-my.md](../diagrams/erd-08-my.md)

本模組負責管理馬來西亞市場拓荒與跨境出差任務，涵蓋行前準備、航班機票、旅店住宿、每日行程、差旅費用、試用備品清單、考察筆記與當地交通路線。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.MY`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `TRIPS` | `出差任務` | `my_trips` | 出差專案主檔、起訖日期、預算（TWD／MYR）與同行人員。 |
| `PREPARATIONS` | `行前準備` | `my_preparations` | 簽證、漫遊、文件與出差前待辦檢核清單。 |
| `FLIGHTS` | `航班機票` | `my_flights` | 航段、航班號、PNR 訂位代號與搭乘人資訊。 |
| `ACCOMMODATIONS` | `旅店住宿` | `my_accommodations` | 住宿飯店、入住／退房時間與訂房費用。 |
| `ITINERARIES` | `行程排程` | `my_itineraries` | 每日拜訪行程、會面夥伴（`ORG`）與客戶（`CRM`）。 |
| `EXPENSES` | `差旅費用` | `my_expenses` | 當地交通、餐飲與交際費用明細，可關聯 `FIN.RECONCILIATIONS`。 |
| `SUPPLIES_CHECKLIST` | `試用備品` | `my_supplies_checklist` | 隨身攜帶之試飲包、輔銷品與樣品數量清單。 |
| `FIELD_NOTES` | `考察筆記` | `my_field_notes` | 市場觀察、會談重點與後續商機追蹤。 |
| `TRANSITS` | `交通路線` | `my_transits` | 當地機場、MRT／LRT、據點間常用交通路線與車資參考。 |

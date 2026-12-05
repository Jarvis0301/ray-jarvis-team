# 榮祥團隊三軌數位陣地 - 雲端試算表資料庫系統藍圖

本目錄為「榮祥團隊（Ray's Team）」專屬網站控制台之資料庫設計規格，完全對齊 [assets/js/common.js](../../assets/js/common.js) 中 `APP_CONFIG.SHEETS` 與 `APP_CONFIG.SHEET_NAMES` 所定義的 **9 大雲端試算表（共 81 張工作表）**。

---

## 1. 全站核心實體關聯圖 (System ERD)

> **📱 手機端瀏覽提示**：若 GitHub App 無法渲染下方 Mermaid 動態圖，請直接參閱 [erd-00-total.md](./diagrams/erd-00-total.md) 與各模組明細。

```mermaid
erDiagram
    psn_persons ||--o| org_partners : "事業夥伴身分 (1:0..1)"
    psn_persons ||--o| crm_customers : "客戶身分 (1:0..1)"
    psn_persons ||--o{ psn_person_contacts : "通訊資料"
    psn_persons ||--o{ psn_person_languages : "使用語言"
    psn_persons ||--o{ psn_family_relations : "家庭關係"

    org_partners ||--o{ org_relations : "推薦/輔導血緣"
    org_partners ||--o{ org_sv_loans : "積分借貸"
    org_partners ||--o{ org_manager_monitors : "門檻調度"
    org_partners ||--o{ crm_customers : "直轄關懷服務"
    crm_customers ||--o{ crm_schedules : "採購協調單"

    psi_warehouses ||--o{ psi_outbound_orders : "出貨據點"
    org_partners ||--o{ psi_outbound_orders : "提貨出庫"
    prd_items ||--o{ psi_outbound_items : "出庫產品"
```

---

## 2. 9 大試算表模組規格索引 (對齊 `APP_CONFIG`)

| 編號 | 試算表 (`APP_CONFIG.SHEETS`) | 工作表數 | GAS 部署狀態 | ERD 關聯圖 | Schema 規格書 |
| :---: | :--- | :---: | :---: | :--- | :--- |
| 01 | `PRD` — 01_產品 | 14 | 已部署 | [erd-01-prd.md](./diagrams/erd-01-prd.md) | [01-prd-product.md](./schema/01-prd-product.md) |
| 02 | `TRN` — 02_培訓 | 8 | 待部署 | [erd-02-trn.md](./diagrams/erd-02-trn.md) | [02-trn-training.md](./schema/02-trn-training.md) |
| 03 | `PSI` — 03_進銷存 | 9 | 已部署 | [erd-03-psi.md](./diagrams/erd-03-psi.md) | [03-psi-inventory.md](./schema/03-psi-inventory.md) |
| 04 | `ORG` — 04_組織 | 12 | 已部署 | [erd-04-org.md](./diagrams/erd-04-org.md) | [04-org-partners.md](./schema/04-org-partners.md) |
| 05 | `CRM` — 05_客戶 | 9 | 已部署 | [erd-05-crm.md](./diagrams/erd-05-crm.md) | [05-crm-customers.md](./schema/05-crm-customers.md) |
| 06 | `FIN` — 06_財務 | 7 | 待部署 | [erd-06-fin.md](./diagrams/erd-06-fin.md) | [06-fin-financials.md](./schema/06-fin-financials.md) |
| 07 | `SYS` — 07_系統 | 9 | 已部署 | [erd-07-sys.md](./diagrams/erd-07-sys.md) | [07-sys-system.md](./schema/07-sys-system.md) |
| 08 | `MY` — 08_馬來西亞 | 9 | 已部署 | [erd-08-my.md](./diagrams/erd-08-my.md) | [08-my-malaysia.md](./schema/08-my-malaysia.md) |
| 09 | `PSN` — 09_人員 | 4 | 已部署 | [erd-09-psn.md](./diagrams/erd-09-psn.md) | [09-psn-persons.md](./schema/09-psn-persons.md) |

# 榮祥團隊三軌數位陣地 - 雲端試算表資料庫系統藍圖

本目錄為「榮祥團隊（Ray's Team）」專屬網站控制台之資料庫設計規格，完全對齊 [assets/js/common.js](../../assets/js/common.js) 中 `APP_CONFIG.SHEETS` 與 `APP_CONFIG.SHEET_NAMES` 所定義的 **9 大雲端試算表（共 83 張工作表）**。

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
    psn_persons ||--o{ psn_follow_logs : "跟進談話"

    org_partners ||--o{ org_relations : "推薦/輔導血緣"
    org_partners ||--o{ org_training_progress : "培訓進度"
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
| 01 | `PSN` — 01_人員 | 5 | 已部署 | [erd-01-psn.md](./diagrams/erd-01-psn.md) | [01-psn-persons.md](./schema/01-psn-persons.md) |
| 02 | `ORG` — 02_組織 | 13 | 已部署 | [erd-02-org.md](./diagrams/erd-02-org.md) | [02-org-partners.md](./schema/02-org-partners.md) |
| 03 | `CRM` — 03_客戶 | 9 | 已部署 | [erd-03-crm.md](./diagrams/erd-03-crm.md) | [03-crm-customers.md](./schema/03-crm-customers.md) |
| 04 | `PRD` — 04_產品 | 14 | 已部署 | [erd-04-prd.md](./diagrams/erd-04-prd.md) | [04-prd-product.md](./schema/04-prd-product.md) |
| 05 | `PSI` — 05_進銷存 | 9 | 已部署 | [erd-05-psi.md](./diagrams/erd-05-psi.md) | [05-psi-inventory.md](./schema/05-psi-inventory.md) |
| 06 | `FIN` — 06_財務 | 7 | 待部署 | [erd-06-fin.md](./diagrams/erd-06-fin.md) | [06-fin-financials.md](./schema/06-fin-financials.md) |
| 07 | `RES` — 07_資源 | 8 | 待部署 | [erd-07-res.md](./diagrams/erd-07-res.md) | [07-res-resources.md](./schema/07-res-resources.md) |
| 08 | `SYS` — 08_系統 | 9 | 已部署 | [erd-08-sys.md](./diagrams/erd-08-sys.md) | [08-sys-system.md](./schema/08-sys-system.md) |
| MY | `MY` — MY_馬來西亞 | 9 | 已部署 | [erd-my.md](./diagrams/erd-my.md) | [my-malaysia.md](./schema/my-malaysia.md) |

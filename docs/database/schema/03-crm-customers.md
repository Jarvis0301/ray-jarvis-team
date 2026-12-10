# 05. 客戶模組 (`CRM` — 05_客戶)

- **試算表鍵值**：`APP_CONFIG.SHEETS.CRM`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.CRM`（已部署）
- **ERD 關聯圖**：[erd-03-crm.md](../diagrams/erd-03-crm.md)

本模組負責管理消費者與潛在客戶（關聯 `PSN.PERSON`）、客戶轉化為事業夥伴的稽核歷程、關懷互動、產品耗盡推算、採購時間協調、復購預警、沉睡客戶與健康問卷評估。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.CRM`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `CUSTOMERS` | `客戶主檔` | `crm_customers` | 客戶編號、關聯 `person_id`、生命週期階段與負責夥伴。 |
| `CONVERSIONS` | `轉化歷程` | `crm_conversions` | 客戶簽約入會轉為 `ORG.PARTNERS` 之完整繼承紀錄。 |
| `INTERACTIONS` | `關懷紀錄` | `crm_interactions` | 電話、LINE、體驗會等互動摘要與下次跟進日。 |
| `CONSUMPTION_ESTIMATES` | `耗盡推算` | `crm_purchases` | 零售消費品項與預計食用完畢日期推算。 |
| `SCHEDULES` | `採購協調` | `crm_schedules` | 配合團隊戰術月份之提前／延後下單協調單。 |
| `REORDER_ALERTS` | `復購預警` | `crm_reorder_alerts` | 產品預計用盡前自動觸發之回購關懷提醒。 |
| `DORMANT_CUSTOMERS` | `沉睡客戶` | `crm_dormant_customers` | 久未復購或失聯客戶名單與再激活追蹤。 |
| `HEALTH_ASSESSMENTS` | `健康問卷` | `crm_health_assessments` | 公開版／核心版健康評估問卷填答結果。 |
| `ASSESSMENT_RULES` | `問卷規則` | `crm_assessment_rules` | 問卷題庫、計分權重與推薦產品／組合規則。 |

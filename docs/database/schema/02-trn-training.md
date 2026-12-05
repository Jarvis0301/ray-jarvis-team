# 02. 培訓模組 (`TRN` — 02_培訓)

- **試算表鍵值**：`APP_CONFIG.SHEETS.TRN`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.TRN`（待部署）
- **ERD 關聯圖**：[erd-02-trn.md](../diagrams/erd-02-trn.md)

本模組負責管理公司品牌里程碑、榮譽獎項、官方／團隊公告、活動講座、通用問答、營運守則、法規報備與雲端培訓資源。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.TRN`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `ANNOUNCEMENTS` | `公告主檔` | `TRN_ANNOUNCEMENTS` | 公司與團隊公告、置頂狀態與發布區間。 |
| `GENERAL_FAQS` | `通用問答` | `TRN_GENERAL_FAQS` | 跨產品／制度／入會之通用常見問答。 |
| `POLICY_DOCS` | `營運守則` | `TRN_POLICY_DOCS` | 團隊營運規範與最低查閱職級門檻。 |
| `COMPLIANCE_REPORTS` | `法規報備` | `TRN_COMPLIANCE_REPORTS` | 產品與宣導法規報備文號與狀態。 |
| `MILESTONES` | `公司大事記` | `TRN_MILESTONES` | 品牌發展時間軸與重要里程碑。 |
| `AWARDS` | `榮譽獎項` | `TRN_AWARDS` | SNQ、ESG 等國內外品質獎項與標章。 |
| `EVENTS` | `活動講座` | `TRN_EVENTS` | 說明會、健康講座、團隊聚會時程與地點。 |
| `RESOURCES` | `雲端資源` | `TRN_RESOURCES` | 簡報、海報、講稿等雲端軍備庫下載連結與職級權限。 |

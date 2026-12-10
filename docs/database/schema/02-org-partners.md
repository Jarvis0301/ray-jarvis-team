# 04. 組織模組 (`ORG` — 04_組織)

- **試算表鍵值**：`APP_CONFIG.SHEETS.ORG`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.ORG`（已部署）
- **ERD 關聯圖**：[erd-02-org.md](../diagrams/erd-02-org.md)

本模組負責管理事業夥伴（關聯 `PSN.PERSON`）、推薦／輔導血緣、職級定義與歷程、月度業績、合格經理門檻監控、積分借貸與落點調度、資格預警及團隊會議紀錄。核心考核常數定義於 `APP_CONFIG.ORG`。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.ORG`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `PARTNERS` | `夥伴主檔` | `org_partners` | 夥伴編號、會員編號、關聯 `person_id` 與所屬團隊標記。 |
| `RELATIONS` | `組織關係` | `org_relations` | 推薦／輔導上下線血緣閉包關係。 |
| `RANKS` | `職級主檔` | `org_ranks` | 各職級名稱、晉升條件與獎金係數定義。 |
| `RANK_HISTORY` | `職級歷程` | `org_rank_history` | 夥伴晉升與聘階異動歷史紀錄。 |
| `MONTHLY_PERFS` | `月度業績` | `org_monthly_perfs` | 夥伴各月份個人／小組 SV 與達標狀態。 |
| `MANAGER_MONITORS` | `門檻調度` | `org_manager_monitors` | 合格經理門檻（`3,200 SV`）進度監控。 |
| `SV_LOANS` | `積分借貸` | `org_sv_loans` | 團隊代轉積分借貸對帳主檔（金額流水建議關聯 `FIN`）。 |
| `SV_ALLOCATIONS` | `積分落點` | `org_sv_allocations` | 月底衝聘或補單之積分最佳化落點規劃。 |
| `QUALIFICATION_ALERTS` | `資格預警` | `org_qualification_alerts` | 活躍責任額（`160 SV`）與不掉聘／衝聘預警。 |
| `DORMANT_PARTNERS` | `沉睡夥伴` | `org_dormant_partners` | 長期未活躍夥伴追蹤與喚醒名單。 |
| `COMPRESSION_LOGS` | `緊縮日誌` | `org_compression_logs` | 組織考核緊縮試算與變動紀錄。 |
| `MEETINGS` | `會議紀錄` | `org_meetings` | 團隊核心會議、1 對 1 輔導與決議追蹤。 |
| `TRAINING_PROGRESS` | `培訓進度` | `org_training_progress` | 夥伴參與線上講座、團隊上線課程與核心培訓完成矩陣。 |

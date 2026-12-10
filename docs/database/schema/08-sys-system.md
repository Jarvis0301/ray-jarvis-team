# 07. 系統模組 (`SYS` — 07_系統)

- **試算表鍵值**：`APP_CONFIG.SHEETS.SYS`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.SYS`（已部署）
- **ERD 關聯圖**：[erd-08-sys.md](../diagrams/erd-08-sys.md)

本模組負責管理三軌網站（公開版／團隊版／核心版）的動態選單架構、權限控管、存取稽核日誌、動態短連結、Google Sheet 欄位轉接字典、流量統計、合規詞庫審查與業績日曆。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.SYS`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `PERMISSIONS` | `權限主檔` | `sys_permissions` | 登入帳號（Email）、角色層級與功能模組存取授權。 |
| `ACCESS_LOGS` | `存取日誌` | `sys_access_logs` | 系統登入、資料異動與異常存取稽核紀錄。 |
| `MENUS` | `選單架構` | `sys_menus` | 三軌網站共用動態側邊欄選單、圖示、排序與 `dev_status` 狀態。 |
| `DYNAMIC_LINKS` | `連結主檔` | `sys_dynamic_links` | 團隊常用外部連結、表單與短網址管理。 |
| `API_CONFIGS` | `轉接字典` | `sys_api_configs` | 試算表／GAS 端點與欄位解耦映射設定。 |
| `DAILY_STATS` | `流量統計` | `sys_daily_stats` | 各頁面每日瀏覽與轉換統計數據。 |
| `COMPLIANCE_KEYWORDS` | `合規詞庫` | `sys_compliance_keywords` | 保健食品與傳直銷法規禁用詞／建議替換詞庫（供合規檢查工具共用）。 |
| `COPY_AUDITS` | `文案審查` | `sys_copy_audits` | 團隊文案合規檢測紀錄與風險標記。 |
| `PERFORMANCE_CALENDARS` | `業績日曆` | `sys_performance_calendars` | 官方業績結算日、關帳日與團隊重要行事曆。 |

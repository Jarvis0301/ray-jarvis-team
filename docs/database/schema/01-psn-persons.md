# 09. 人員模組 (`PSN` — 09_人員)

- **試算表鍵值**：`APP_CONFIG.SHEETS.PSN`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.PSN`（已部署）
- **ERD 關聯圖**：[erd-01-psn.md](../diagrams/erd-01-psn.md)

本模組為全站共用的「自然人身分中樞」，統一管理人員基本資料、多平台通訊方式、語言能力與家庭關係，避免同一人同時身兼「客戶 (`CRM`)」與「夥伴 (`ORG`)」時產生重複建檔與名稱不一致（由 [entity-resolver.js](../../../assets/js/entity-resolver.js) 統一解析顯示權重：`display_name` > `name_zh` > `name_en` > `preferred_name`）。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.PSN`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `PERSON` | `個人主檔` | `psn_persons` | 人員唯一識別碼（`PSN-000001`）、中英文姓名、暱稱、性別、國籍、電話、Email、背景與狀態評估。 |
| `PERSON_CONTACTS` | `通訊資料` | `psn_person_contacts` | 1:N 多平台聯繫帳號（LINE、WhatsApp、FB、IG 等）與主要聯繫標記。 |
| `PERSON_LANGUAGES` | `使用語言` | `psn_person_languages` | 1:N 語言能力（中文、英文、馬來文等）之聽說讀寫程度。 |
| `FAMILY_RELATIONS` | `家庭關係` | `psn_family_relations` | 人員之間之親屬／家庭關聯網絡（單筆儲存、雙向檢視與雙向編輯）。 |
| `FOLLOW_LOGS` | `跟進談話` | `psn_follow_logs` | 跨階段對象（觀察／潛在／客戶／夥伴／已拒絕／無回應）之線上線下談話紀錄與下次跟進計畫。 |

---

## 2. `家庭關係` (`psn_family_relations`) 欄位規格（對齊雲端試算表）

| 欄位順序 | 試算表欄位名稱 | 程式屬性鍵名 | 說明與值域 |
| :---: | :--- | :--- | :--- |
| 0 | `關係唯一識別代碼` | `relation_id` | 主鍵，格式 `FAM-0001` |
| 1 | `主要對象 Person ID` | `person_id` | 外鍵，關聯 `psn_persons` |
| 2 | `關聯親友 Person ID` | `related_person_id` | 外鍵，關聯 `psn_persons` |
| 3 | `關係類型` | `relation_type` | 雙向關係詞（如 `配偶`、`母子`、`姊弟`、`姊妹`、`兄弟` 等） |
| 4 | `家庭戶長 / 主決策者` | `household_head_person_id` | 指定決策對象之 `PSN-xxxxxx` 或 `雙方共同`（留空表示未指定） |
| 5 | `家庭保健品購買決策人` | `health_decision_person_id` | 指定決策對象之 `PSN-xxxxxx` 或 `雙方共同`（留空表示未指定） |
| 6 | `是否同住` | `is_cohabiting` | `Y` / `N` / 留空 |
| 7 | `家庭互動與健康偏好備忘` | `notes` | 互動紀錄與健康偏好備忘 |
| 8 | `資料建立人員 / Partner ID` | `created_by` | 建立者 `PTN-xxxx` |
| 9 | `資料建立時間戳記` | `created_at` | 建立時間 |
| 10 | `最後異動人員 / Partner ID` | `modified_by` | 最後異動者 `PTN-xxxx` |
| 11 | `最後異動時間戳記` | `modified_at` | 最後異動時間 |

---

## 3. `跟進談話` (`psn_follow_logs`) 欄位規格（對齊雲端試算表）

| 欄位順序 | 試算表欄位名稱 | 程式屬性鍵名 | 說明與值域 |
| :---: | :--- | :--- | :--- |
| 0 | `log_id` | `log_id` | 主鍵，格式 `FLW-YYYYMMDD-0001` |
| 1 | `person_id` | `person_id` | 外鍵，關聯 `psn_persons`（`PSN-xxxxxx`） |
| 2 | `market_code` | `market_code` | 市場別（`TW` / `MY`） |
| 3 | `stage_snapshot` | `stage_snapshot` | 當時對象階段快照（`夥伴`／`夥伴_其他`／`客戶`／`潛在對象`／`觀察對象`／`已拒絕`／`無回應`，預設 `觀察對象`） |
| 4 | `follow_date` | `follow_date` | 跟進／談話日期（`YYYY-MM-DD`） |
| 5 | `contact_mode` | `contact_mode` | 互動形式（`線上`／`線下`，預設 `線上`） |
| 6 | `channel_or_location` | `channel_or_location` | 聯繫管道或實體地點（如 `Discord`、`LINE`、`WhatsApp`、`Grab`、`大城堡`、`台中創說會`） |
| 7 | `topic_type` | `topic_type` | 談話主題類型（`初識`／`初談`／`入會`／`創說會`／`解釋制度`／`湊單`／`晉級攻略`／`課程安排`／`日常聊天`／`其他`，預設 `日常聊天`） |
| 8 | `summary` | `summary` | 談話重點與對象反應摘要 |
| 9 | `samples_given` | `samples_given` | 現場提供之試用／體驗品項紀錄（如 `牙膏`、`口噴`、`蘆薈膠`、`益生菌`） |
| 10 | `next_follow_date` | `next_follow_date` | 預計下次跟進日期 |
| 11 | `next_action_plan` | `next_action_plan` | 下一步跟進行動計畫 |
| 12 | `owner_partner_id` | `owner_partner_id` | 主導跟進負責人 `PTN-xxxx`（必填，關聯 `org_partners`） |
| 13 | `created_by` | `created_by` | 建立者 |
| 14 | `created_at` | `created_at` | 建立時間 |
| 15 | `modified_by` | `modified_by` | 最後異動者 |
| 16 | `modified_at` | `modified_at` | 最後異動時間 |

---

## 4. `個人主檔` 生日欄位多階精度紀錄標準（`birthday`）

> 本標準採**單一欄位約定格式（不動 `09_人員` 試算表結構）**，由 `assets/js/date.js`（`AppDate`）統一解析、驗證、寫入與顯示；**未來須同步收錄至團隊使用手冊**。

| 已知資訊情境 | 表單可輸入寫法（自動相容） | 試算表標準儲存格式 (`AppDate.toSheet`) | 精度標記 | 畫面顯示 (`AppDate.toDisplay`) | 年齡顯示 (`AppDate.toAgeDisplay`) |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **完整年月日** | `1988/06/15`、`1988-6-5`、`1988年6月15日`、`19880615` | `1988/06/15` | `D` | `1988/06/15` | 精準實歲（例：`38 歲`） |
| **僅知年月** | `1988/06`、`1988-6`、`1988年6月`、`198806` | `1988/06` | `M` | `1988/06` | 依月份判定實歲（例：`38 歲`） |
| **僅知出生年** | `1988` | `1988` | `Y` | `1988` | 依年份相減（例：`38 歲`） |
| **僅知今年幾歲（推估出生年）** | `~1991`、`～1991`（或點表單「歲數換算」自動填入） | `~1991` | `Y` + `estimated: true` | `~1991` | 前綴加「約」（例：`約 35 歲`；身故為 `享年約 X 歲`） |
| **僅知幾月幾日（缺年份）** | `--06/15`、`--06-15`、`06/15`、`6月15日`、`0000/06/15`、`XXXX/06/15` | `--06/15` | `MD` | `06/15`（詳情加註 `出生年不詳`） | 不計算（留空；圖表歸類 `未填寫` 灰色） |

### 實作與維護鐵律
1. **禁止直接在 Google 試算表輸入 `06/15`**：試算表會自動補上當年年份（如 `2026/06/15`），導致誤判為 0 歲嬰兒；手動維護試算表時須填寫 **`--06/15`**（並建議將欄位格式設為「純文字」），或統一透過系統後台表單儲存（前端會自動轉為 `--06/15`）。
2. **禁止直接把「歲數」數字存進 `birthday` 欄**：如得知 2026 年對方 35 歲，須換算為 **`~1991`**（`當年 - 歲數`），明年系統才會自動隨年份增長為 `約 36 歲`。
3. **未來壽星提醒擴充**：呼叫 `AppDate.getMonthDay(person.birthday)` 即可同時取出完整日期（`1988/06/15`）與無年份生日（`--06/15`）的 `{ month, day }`。
4. **共用元件**：`hub/psn-persons`、`hub/crm-customers`、`hub/org-partners` 三頁均須統一使用 `AppDate.isValidBirthday()` 驗證、`AppDate.bindBirthdayHelper()` 綁定「歲數換算」輔助與 `AppDate.toAgeDisplay()` 顯示年齡。

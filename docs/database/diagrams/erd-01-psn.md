```mermaid
erDiagram
    %% 外部模組依賴 (跨界連結人員與產品)
    psn_persons ||--o{ psn_person_contacts : "1:N 通訊資料 (表902)"
    psn_persons ||--o{ psn_person_languages : "1:N 使用語言 (表903)"
    psn_persons ||--o{ psn_family_relations : "1:N 家庭關係 (表904)"
    psn_persons ||--o{ psn_follow_logs : "1:N 跟進談話 (表905)"
    psn_persons ||--o| org_partners : "1:0..1 事業夥伴身分"
    psn_persons ||--o| crm_customers : "1:0..1 客戶身分"

    psn_persons {
        varchar person_id PK "PSN-000001"
        varchar name_zh "中文姓名"
        varchar name_en "英文姓名"
        varchar display_name "前端顯示名稱"
        varchar preferred_name "暱稱/常用稱呼"
        varchar gender "性別"
        date birth_date "出生年月日"
        varchar nationality "國籍"
        varchar phone "主要電話"
        varchar email "電子郵件"
        varchar health_status "健康狀態"
        varchar financial_status "經濟狀態"
    }

    psn_person_contacts {
        varchar contact_id PK "CON-000001"
        varchar person_id FK "關聯個人主檔"
        varchar platform_name "LINE / WhatsApp / FB / IG"
        varchar category "ID / 電話 / 網址"
        varchar contact_value "帳號或聯絡值"
        char is_primary "是否主要聯繫方式 (Y/N)"
    }

    psn_person_languages {
        varchar lang_id PK "LNG-000001"
        varchar person_id FK "關聯個人主檔"
        varchar language_name "語言名稱 (中文/英文/馬來文)"
        varchar listening_level "聽力程度"
        varchar speaking_level "口說程度"
        varchar reading_level "閱讀程度"
        varchar writing_level "書寫程度"
    }

    psn_family_relations {
        varchar relation_id PK "FAM-0001 (關係唯一識別代碼)"
        varchar person_id FK "主要對象 Person ID"
        varchar related_person_id FK "關聯親友 Person ID"
        varchar relation_type "關係類型 (配偶/母子/父子/兄弟/姊妹等)"
        varchar household_head_person_id "家庭戶長 / 主決策者 (PSN-ID 或 雙方共同)"
        varchar health_decision_person_id "家庭保健品購買決策人 (PSN-ID 或 雙方共同)"
        char is_cohabiting "是否同住 (Y/N)"
        varchar notes "家庭互動與健康偏好備忘"
        varchar created_by "資料建立人員 / Partner ID"
        datetime created_at "資料建立時間戳記"
        varchar modified_by "最後異動人員 / Partner ID"
        datetime modified_at "最後異動時間戳記"
    }

    psn_follow_logs {
        varchar log_id PK "FLW-YYYYMMDD-0001"
        varchar person_id FK "關聯個人主檔"
        varchar market_code "TW / MY"
        varchar stage_snapshot "當時對象階段"
        date follow_date "跟進日期"
        varchar contact_mode "線上 / 線下"
        varchar topic_type "談話主題類型"
        text summary "談話重點摘要"
    }
```

```mermaid
erDiagram
    %% 外部模組依賴 (跨界連結人員與產品)
    psn_persons ||--o{ psn_person_contacts : "1:N 通訊資料 (表902)"
    psn_persons ||--o{ psn_person_languages : "1:N 使用語言 (表903)"
    psn_persons ||--o{ psn_family_relations : "1:N 家庭關係 (表904)"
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
        varchar relation_id PK "FAM-000001"
        varchar person_id FK "主體人員"
        varchar related_person_id FK "關聯親屬人員"
        varchar relation_type "配偶 / 子女 / 父母 / 兄弟姊妹"
        varchar notes "備註"
    }
```

```mermaid
erDiagram
    %% 人員身分中樞 (PSN) -> 夥伴 (ORG) 與 客戶 (CRM)
    psn_persons ||--o| org_partners : "1:0..1 事業夥伴身分"
    psn_persons ||--o| crm_customers : "1:0..1 客戶身分"
    psn_persons ||--o{ psn_person_contacts : "1:N 通訊資料"
    psn_persons ||--o{ psn_person_languages : "1:N 使用語言"
    psn_persons ||--o{ psn_family_relations : "1:N 家庭關係"

    %% 夥伴與團隊組織鏈 (ORG)
    org_ranks ||--o{ org_partners : "當前職級"
    org_partners ||--o{ org_relations : "推薦/輔導血緣關係"
    org_partners ||--o{ org_sv_loans : "積分借貸 (1:N)"
    org_partners ||--o{ org_manager_monitors : "門檻調度監控 (1:N)"

    %% 客戶與採購調配鏈 (CRM)
    org_partners ||--o{ crm_customers : "直轄關懷服務 (1:N)"
    crm_customers ||--o{ crm_schedules : "採購協調單 (1:N)"
    crm_customers ||--o{ crm_interactions : "關懷紀錄 (1:N)"
    crm_customers ||--o| crm_conversions : "轉化夥伴歷程"

    %% 進銷存與提貨鏈 (PSI & PRD)
    psi_warehouses ||--o{ psi_stocks : "據點庫存"
    psi_warehouses ||--o{ psi_outbound_orders : "出貨據點"
    org_partners ||--o{ psi_outbound_orders : "夥伴提貨出庫"
    psi_outbound_orders ||--|{ psi_outbound_items : "銷貨明細"
    prd_items ||--o{ psi_outbound_items : "出庫產品"
```

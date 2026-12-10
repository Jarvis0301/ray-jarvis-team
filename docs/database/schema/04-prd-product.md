# 01. 產品模組 (`PRD` — 01_產品)

- **試算表鍵值**：`APP_CONFIG.SHEETS.PRD`
- **GAS 部署鍵值**：`APP_CONFIG.GAS.PRD`（已部署）
- **ERD 關聯圖**：[erd-04-prd.md](../diagrams/erd-04-prd.md)

本模組負責管理全站產品目錄、多國 SKU 定價、高低頻載入資料分離、行銷文案、產品問答、見證與專利關聯，以及組合套裝規格。

---

## 1. 工作表清單 (`APP_CONFIG.SHEET_NAMES.PRD`)

| `APP_CONFIG` 鍵名 | 工作表名稱 | 實體代稱 | 核心職責說明 |
| :--- | :--- | :--- | :--- |
| `PRODUCTS` | `產品主檔` | `prd_items` | 售價、全球 SV、市場代碼、縮圖與上架狀態（高頻讀取）。 |
| `DETAILS` | `產品詳細資料` | `prd_details` | 1:1 垂直分割，存放成分、營養標示、認證與高解析圖。 |
| `CATEGORIES` | `產品主系列` | `prd_categories` | 主分類（保健食品、健康生活、個人保養等）。 |
| `SUBCATEGORIES` | `產品次系列` | `prd_subcategories` | 次級分類、圖示與標籤色彩。 |
| `TYPES` | `產品型態` | `prd_types` | 劑型與物理型態（膠囊、益生菌粉、液態飲、清潔用品等）。 |
| `COPYWRITINGS` | `行銷文案` | `prd_copywritings` | 1:N 針對不同族群（媽媽族、銀髮族、上班族等）之文案。 |
| `FAQS` | `產品問答` | `prd_faqs` | 單一產品食用／使用方式與常見問題。 |
| `TESTIMONIALS` | `見證主檔` | `prd_testimonials` | 顧客體感見證與見證人資訊。 |
| `TESTIMONIAL_RELS` | `見證關連` | `prd_testimonial_rels` | N:M 樞紐表，連結見證與多款產品。 |
| `TESTIMONIAL_IMAGES` | `見證圖片` | `prd_testimonial_images` | 見證前後對比或實拍圖片。 |
| `PATENTS` | `專利主檔` | `prd_patents` | 專利證號、國別、摘要與證書圖。 |
| `PATENT_RELS` | `專利關連` | `prd_patent_rels` | N:M 樞紐表，連結產品與國際專利。 |
| `BUNDLES` | `產品組合` | `prd_bundles` | 套裝組合主檔（如健康／保養組合方案）。 |
| `BUNDLE_ITEMS` | `產品組合明細` | `prd_bundle_items` | 組合內含產品 SKU 與數量配比。 |

> **備註**：原舊版規格書列於此處的「公司大事記」與「榮譽獎項」，已正式歸屬至 [02. 培訓模組 (RES)](./07-res-resources.md)。

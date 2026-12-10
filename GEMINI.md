# 榮祥團隊網站開發與 UI 規範 (`ray-jarvis-team`)

## 基本操作、資料安全與開發總則

### 1. 資料安全、雲端硬碟與測試鐵律
- **禁止擅動檔案與資料**：禁止隨意刪除、修改 Google 雲端硬碟或電腦中的資料與檔案。
- **異動前必先抓取最新狀態**：異動任何試算表或程式碼之前，**必須先抓取該試算表、程式碼檔案的最新資料與檔案**。
- **雲端與本機同步詢問**：日後異動 Google 雲端硬碟的試算表等資料庫內容時，須同步詢問使用者是否同步異動本機端的資料。
- **雲端硬碟範圍界定**：雲端硬碟的資料夾除非有特別指明是電腦、筆電的備份資料，否則皆指「我的雲端硬碟」或「與我共用」中的資料。
- **測試操作邊界**：測試過程中，除非確認為測試資料，否則一律只能測試「查詢」，不能測試「新增」、「刪除」、「修改」。

### 2. 語言與設計基準文件
- **語言規範**：除非有指定，否則全站文案、註解與回覆皆以**繁體中文（台灣商業繁體 `zh-TW`）**為主，嚴禁中國大陸軟體工程與互聯網黑話。
- **基準規範文件**：開發與設計本網站專案時，須嚴格依據 `D:\資料庫\生活\工作\葡眾\網站\設計資料\` 內的以下文件作為最高準則（除非有需要提出討論或修正）：
  - `設計規範.docx`
  - `資料庫架構.xlsx`
  - `選單架構.xlsx`
  - `code_artifact.md`（系統架構與開發準則）
  - `BUSINESS_LOGIC_GUIDE.md`（全域業務邏輯指引與規則）

### 3. 共用元件、樣式與客製化準則
- **共用 CSS / JS 優先**：以 `assets/js/common.js` 與 `assets/css/scss/common.scss` 所定義的共用 CSS、JS 為設計準則（除非特別指定）。若單一頁面有客製化 CSS（包含 `badge`）或 JS 需求，可先撰寫，並主動提出討論是否需要抽取成共用元件標準。
- **共用核心元件與按需選用**：優先共用 `AppDialog`、`AppToast`、`AppLoading`、`AppChart`、`AppDate`、`EntityResolver`、`UIBadges` 等 CSS 與 JS；但部分工具元件須依實際業務情況使用（例如 `AppCalc` 僅用在需要高精度運算的情境）。
- **Badge 樣式共用**：除非特別指定，否則全站 `badge` 樣式均使用共用 CSS（並優先搭配 `UIBadges`）。
- **DataTables 與表格設計共用規範**：
  - HTML 表格一律套用 `.table.table-dark-custom`（子表格搭配 `table-sm`），嚴守 `_tables.scss` 規範（`thead th` 與 `tbody td` 左右 `padding` 一致、強制 `white-space: nowrap`、圖片固定尺寸）。
  - `.dataTable` 均套用共用 CSS 樣式（除非特別指定）。
  - `.DataTable({})` 的設定（包含繁體中文語系、`pageLength: 10`、`scrollX: true`、`autoWidth: true`、`responsive: false`、`deferRender: true` 等已於 `assets/js/common.js` 定義之全域預設值），除非確實有特殊需求（如 `order` 預設排序或 `columns` 定義），否則皆直接沿用共用 JS 設定。
  - 表格繪製一律採用「**物件資料直接載入（`data` + `columns`）**」模式；重新整理資料時呼叫 `instance.clear().rows.add(formatted).draw()`，並在頁籤（Tab）切換顯示表格時呼叫 `instance.columns.adjust().draw(false)` 防錯位。
- **小 Icon 操作按鈕設計規範**（比照 `hub/org-persons.html`、`hub/psi-outbound.html`）：
  - 表格最右側操作欄或卡片操作區統一包在 `<div class="d-flex align-items-center justify-content-end gap-1">` 中，且該欄 DataTables 設定 `orderable: false`。
  - 統一使用 `btn btn-sm btn-outline-*`（可搭配 `py-1 px-2`；子明細刪除列如需要可用 `py-0 px-2`），**僅放圖示、不加 `me-1` 與文字**，並必須加上清楚的 `title` 屬性說明。
  - **語意配色與圖示對應**：
    - 檢視詳情：`btn-outline-info` + `fa-solid fa-magnifying-glass`（細項清單可用 `fa-solid fa-list-ul`）
    - 編輯：`btn-outline-secondary` 或 `btn-outline-primary` + `fa-solid fa-pen-to-square` / `fa-solid fa-pen`
    - 刪除／移除：`btn-outline-danger` + `fa-solid fa-trash-can`（破壞性動作前須搭配 `AppDialog` 二次確認）
    - 已結案／鎖定狀態之按鈕須加上 `disabled` 與說明性 `title`。
- **彈出視窗與按鈕樣式一致**：全站彈出視窗（Modal）與按鈕（`btn-sm rounded-pill` 等）的樣式規則須維持一致，實作時比照現有已完成頁面（如 `hub/org-persons.html`、`hub/psi-outbound.html`、`hub/prd-basic.html`）。

---

## 權限與功能邊界

- **團隊版（`team/`）沒有新增／編輯／刪除資料的權限**：團隊版頁面僅供檢視與日常工具輔助，**不可**加入「新增」按鈕（如 `#btn-open-create-modal`）、新增／編輯 Modal 或 `SheetAdapter.createRow` 等寫入試算表功能；資料異動統一由核心版（`hub/`）負責。

## 頁面頂部標題與右上角操作按鈕標準（比照「人員管理」`hub/org-persons.html`）

各頁面頂部 `<header class="row align-items-center g-3 mb-3">` 須採用以下標準排版：

- **左側標題區**：`col-12 col-md-9 col-xl-9`
- **右側操作按鈕區**：`col-12 col-md-3 col-xl-3 text-md-end`
  - **團隊版（無新增權限）**：僅保留「同步資料庫」按鈕（`class="btn btn-outline-info btn-sm rounded-pill px-3"` 或 `w-100`）
  - **核心版（具管理權限）**：內層使用 `<div class="row align-items-center g-3">`，每個按鈕包在 `<div class="col">` 內並加上 `btn-sm rounded-pill w-100`
    - 「同步資料庫」按鈕：`class="btn btn-outline-info btn-sm rounded-pill w-100"`
    - 主要操作按鈕（如「新增人員」、「同步日曆」等）：`class="btn btn-secondary btn-sm rounded-pill w-100"`

```html
<header class="row align-items-center g-3 mb-3">
    <div class="col-12 col-md-9 col-xl-9">
        <h4 class="fw-bold text-light mb-0">
            <i class="fa-solid fa-address-book text-primary me-1"></i>頁面標題
        </h4>
    </div>
    <div class="col-12 col-md-3 col-xl-3 text-md-end">
        <div class="row align-items-center g-3">
            <div class="col">
                <button type="button" class="btn btn-outline-info btn-sm rounded-pill w-100" id="btn-manual-sync">
                    <i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫
                </button>
            </div>
            <div class="col">
                <button type="button" class="btn btn-secondary btn-sm rounded-pill w-100" id="btn-open-create-modal">
                    <i class="fa-solid fa-plus me-1"></i>新增
                </button>
            </div>
        </div>
    </div>
</header>
```

## 篩選區標準規範（篩選條件較多時統一比照「人員管理」`hub/org-persons.html`）

當頁面篩選條件較多時，篩選導航塢（`#filter-controls-dock`）須統一採用「人員管理」（`hub/org-persons.html` + `assets/js/ui.js`）的響應式篩選樣式作為標準：

- **進階篩選折疊容器**：`<div class="collapse d-lg-block order-3 order-lg-1 mt-3 mt-lg-0 mb-lg-3" id="filter-advanced-collapse">`
  - 內部欄位格線：`<div class="row align-items-center g-3">`
  - 一般篩選條件欄位：`col-6 col-md-4 col-lg-3 col-xl-2`（手機 1 行 2 個、平板 1 行 3～4 個、電腦 1 行 6 個），下拉選單加上 `form-select form-select-sm form-filter-control`
- **關鍵字搜尋、進階篩選按鈕與重設篩選**：置於 `<div class="order-1 order-lg-2">`
  - **關鍵字搜尋欄**：`col-12 col-md-9`（平板與電腦版固定佔 `3/4`），使用 `.filter-keyword-wrap` 包裹輸入框（`.form-control.form-control-sm.form-filter-control`）與一鍵清除按鈕（`#btnClearKeyword.btn-clear-keyword.d-none`）
  - **行動端進階篩選開關**：`col-6 col-md-12 d-lg-none`（`#btnToggleAdvancedFilters`），內含已套用數量徽章 `#advancedFilterCountBadge` 與 `.toggle-chevron`
  - **重設篩選按鈕**：`col-6 col-md-3 d-flex align-items-end`（平板與電腦版固定佔 `1/4`），使用 `btn btn-sm btn-outline-secondary w-100`
- **已套用條件膠囊（Badges / Chips）**：`<div class="filter-active-chips order-2 d-lg-none mt-2 d-none" id="activeFilterChips"></div>`
  - 顯示目前正在套用的篩選條件與關鍵字，點擊單一膠囊即可取消該條件並觸發重新篩選
- **JS 初始化標準**：統一呼叫共用模組 `assets/js/ui.js` 的 `UI.initResponsiveFilterDock({ keywordSelector: '#...' })`，並在「重設篩選」或資料重繪後呼叫回傳控制器的 `.refresh()`

### 參考範例

```html
<div class="d-flex flex-column mt-2 border-top border-primary pt-3" id="filter-controls-dock">
    <div class="collapse d-lg-block order-3 order-lg-1 mt-3 mt-lg-0 mb-lg-3" id="filter-advanced-collapse">
        <div class="row align-items-center g-3">
            <div class="col-6 col-md-4 col-lg-3 col-xl-2">
                <label class="form-label">篩選條件</label>
                <select class="form-select form-select-sm form-filter-control" id="filter-example">
                    <option value="ALL">全部</option>
                </select>
            </div>
        </div>
    </div>

    <div class="order-1 order-lg-2">
        <div class="row align-items-end g-2 g-lg-3">
            <div class="col-12 col-md-9 order-1">
                <label class="form-label d-none d-lg-block">關鍵字搜尋</label>
                <div class="filter-keyword-wrap">
                    <input type="text" class="form-control form-control-sm form-filter-control" id="filter-keyword" placeholder="輸入關鍵字搜尋（不限欄位）...">
                    <button type="button" class="btn-clear-keyword d-none" id="btnClearKeyword" aria-label="清除關鍵字">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>
            <div class="col-6 col-md-12 d-lg-none order-2 order-md-3">
                <button type="button" class="btn btn-sm btn-outline-secondary w-100 d-flex align-items-center justify-content-center gap-1" id="btnToggleAdvancedFilters" data-bs-toggle="collapse" data-bs-target="#filter-advanced-collapse" aria-expanded="false" aria-controls="filter-advanced-collapse">
                    <i class="fa-solid fa-sliders"></i>
                    <span>進階篩選</span>
                    <span class="badge rounded-pill text-bg-info d-none" id="advancedFilterCountBadge">0</span>
                    <i class="fa-solid fa-chevron-down toggle-chevron small ms-1"></i>
                </button>
            </div>
            <div class="col-6 col-md-3 order-3 order-md-2 d-flex align-items-end">
                <button type="button" class="btn btn-sm btn-outline-secondary w-100" id="btnResetFilters">
                    <i class="fa-solid fa-rotate-left me-1"></i>重設篩選
                </button>
            </div>
        </div>
    </div>

    <div class="filter-active-chips order-2 d-lg-none mt-2 d-none" id="activeFilterChips"></div>
</div>
```


## 頁面頂部「同步資料庫」與「新增」按鈕標準排版（對齊 `hub/org-persons.html`）

各資料頁面的 `<header>` 右上角操作區須統一採用以下結構：

- **標題欄**：`col-12 col-md-9 col-xl-9`，使用 `<h4 class="fw-bold text-light mb-0">`
- **按鈕欄**：`col-12 col-md-3 col-xl-3 text-md-end`，內部使用 `<div class="row align-items-center justify-content-end g-3">`
  - **同步資料庫**：`btn btn-outline-info btn-sm rounded-pill w-100`，固定 `id="btn-manual-sync"`、`onclick="manualSyncSheetsData(this)"`，文字統一為「同步資料庫」（英文版為 `Sync Database`）
  - **新增按鈕**（管理／可寫入頁面）：`btn btn-secondary btn-sm rounded-pill w-100`，與「同步資料庫」各自包在 `<div class="col">` 中並排；若為唯讀頁面僅需「同步資料庫」時，包在 `<div class="col-12 col-sm-6">` 中並靠右對齊（`justify-content-end`）

### 參考範例

```html
<header class="row align-items-center g-3 mb-3">
    <div class="col-12 col-md-9 col-xl-9">
        <h4 class="fw-bold text-light mb-0">
            <i class="fa-solid fa-address-book text-primary me-1"></i>人員管理
        </h4>
    </div>

    <div class="col-12 col-md-3 col-xl-3 text-md-end">
        <div class="row align-items-center g-3">
            <div class="col">
                <button class="btn btn-outline-info btn-sm rounded-pill w-100" id="btn-manual-sync" onclick="manualSyncSheetsData(this)">
                    <i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫
                </button>
            </div>
            <div class="col">
                <button type="button" class="btn btn-secondary btn-sm rounded-pill w-100" id="btn-open-create-modal" onclick="openPersonModalForCreate()">
                    <i class="fa-solid fa-user-plus me-1"></i>新增人員
                </button>
            </div>
        </div>
    </div>
</header>
```


---

## 資料庫與試算表異動規範（Schema / 前端同步原則）

### 1. 前端只保留最新欄位結構（不留舊結構相容分支）
- 調整試算表欄位或 Schema 後，前端讀取（`parse*`）與寫入（`createRow` / `updateRow`）邏輯須同步更新至最新欄位定義，**全數刪除舊欄位數、位移（`offset`）或舊命名（如 `'root'`/`'hide'`）等相容／過渡程式碼**，只保留單一最新結構。

### 2. 異動「01_產品」～「09_人員」須修改「原始來源試算表」（`=IMPORTRANGE` 原則）
- `APP_CONFIG.SHEETS.*` 所指向的執行期試算表資料係透過 `=IMPORTRANGE()` 自原始來源試算表同步而來。
- **嚴禁直接覆寫執行期試算表內的 `=IMPORTRANGE()` 儲存格或在其展開範圍內寫入表頭**（會導致 `#REF!` 無法展開）。
- 異動前須先以公式模式（`FORMULA`）確認來源試算表 ID，並直接更新**原始來源試算表**（以下為已驗證之來源對照）：
  - **01_產品**：來源 `1RyB9HGqbBxiYaNpJLjf5yIOx5w5J6C0NGKQlnPcckA4` → 執行期 `18KTIC_dG1KIGdwmaUqzuJzeYnpGyTxCJqbF9DJuCQ3I`
  - **04_組織**：來源 `1o11HzlRiVEfVbpaGfMT5gLGlM_25P-WMrF0FrbcswhA` → 執行期 `1N-HniBDo7wJHidfsKyG-dr7kh0-UTNtFpM7nyFDL3eg`
  - **06_財務**：來源 `1j_0Ok4fFdtWM5CN32uB2mSuWURlttChLjZUG6Ub2CW8` → 執行期 `1UvCd-xcIbwgK5bK_WR3g-yIofkFs0OfPT8F0Fv5GTcU`
  - **07_系統（選單架構）**：來源 `11yONIoKD3OW81H9oEYgF-ss4n40WDWJFGs5dHjkFEqw` → 執行期 `1TofIohkI-arOGmgRzm0rFm3sXBWvfYyThmm9pp1IGqw`
  - **07_系統（業績日曆）**：來源 `1L5v3Azrhbt2yZ-lRvRtEi8NtvyzDDSYyBu57KU790IA` → 執行期 `1TofIohkI-arOGmgRzm0rFm3sXBWvfYyThmm9pp1IGqw`
  - **07_系統（全域參數）**：來源 `1L5v3Azrhbt2yZ-lRvRtEi8NtvyzDDSYyBu57KU790IA` → 執行期 `1TofIohkI-arOGmgRzm0rFm3sXBWvfYyThmm9pp1IGqw`
  - **08_馬來西亞**：來源 `10tYT-Ix_O4KFfjFr_SOFBubp1t6-e_vi1xh-N4DfKWA` → 執行期 `1ggHPMcA3OFTnN62LPl3khTckpaOtHlwnjHKmOHRyTnM`
  - **09_人員**：來源 `1qaW2-dWtiPCATP_Bji3Lj2pO_c2Ev1hG0ph2ywG65DY` → 執行期 `1RB0czTwlWP1021OUVYHc__-0vtqOcE9ltSPxrY8jH_4`

### 3. 資料表新增欄位須放在適當順序，不可堆在最後面
- 新增欄位應依業務語意放入對應區塊（例如：主鍵／外鍵置於識別碼與關聯鍵區、地區／分類置於基本屬性區、顯示／環境／權限等控制屬性置於狀態欄位之後），**不可直接追加在稽核欄位（`created_by`、`created_at`、`modified_by`、`modified_at`）之後**；Schema 文件、主定義清單與前端索引須同步對齊。

### 4. 本地測試環境判斷與異動回報
- **測試環境判斷**：統一僅以 `http://127.0.0.1:5500/` 判斷（`window.location.origin === 'http://127.0.0.1:5500' || window.location.href.startsWith('http://127.0.0.1:5500/')`）。
- **異動回報**：每次修改完成後，簡要列出實際修改／新增的頁面清單，以及異動的試算表與欄位位置說明。

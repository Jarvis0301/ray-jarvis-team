# 榮祥團隊網站開發與 UI 規範 (`ray-jarvis-team`)

## 基本操作、資料安全與開發總則

### 1. 資料安全、雲端硬碟與測試鐵律
- **禁止擅動檔案與資料**：禁止隨意刪除、修改 Google 雲端硬碟或電腦中的資料與檔案。
- **異動前必先抓取最新狀態並比對**：異動任何試算表或程式碼之前，**必須先抓取該試算表、程式碼檔案的最新資料與檔案，並比對原本預計修改的位置是否已經修正或已有其他變更**；若發現已修正或與預期不同，須先暫停並確認／回報差異後再執行異動。
- **雲端與本機同步詢問**：日後異動 Google 雲端硬碟的試算表等資料庫內容時，須同步詢問使用者是否同步異動本機端的資料。
- **雲端硬碟範圍界定**：雲端硬碟的資料夾除非有特別指明是電腦、筆電的備份資料，否則皆指「我的雲端硬碟」或「與我共用」中的資料。
- **測試操作邊界**：測試過程中，除非確認為測試資料，否則一律只能測試「查詢」，不能測試「新增」、「刪除」、「修改」。

### 2. 語言與設計基準文件
- **語言規範**：除非有指定，否則全站文案、註解與回覆皆以**繁體中文（台灣商業繁體 `zh-TW`）**為主，嚴禁中國大陸軟體工程與互聯網黑話。
- **英文版同步套用與翻譯標準**：在進行統一設計或套用全站規範時，除非屬於文字語系問題，否則一律將相同設計與規則同步套用在英文版（`en/`）上；若為文字語系問題，則自動將中文呈現文字翻譯為自然、貼合情境的英文，並統一英文版標準（含按鈕、標題、提示、DataTables 語系、表單標籤與空狀態等）。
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
- **元件 ID 統一命名規範（`camelCase` + `<元件名><Name>`）**：
  - 全站 HTML 元件 ID 一律採用 **`camelCase`**，並使用 **`<元件名><Name>`** 前綴格式（禁用 `kebab-case`、`snake_case` 及 `*Modal`、`*Form`、`*-tab`、`*DataTable` 等後綴式寫法；第三方套件強制規定之 ID 如 Google 登入 `g_id_onload` 除外）。
  - 常見元件前綴：`table<Name>`（表格）、`btn<Action><Target>`（按鈕）、`tab<Name>`（頁籤）、`modal<Name>`（彈窗）、`form<Name>`（表單）、`filter<Name>`（篩選欄）、`chart<Name>`（圖表）、`badge<Name>`（徽章）、`container<Name>`（容器）、`pane<Name>`（分頁內容區）、`input<Name>` / `select<Name>` / `view<Name>` 等。
- **JS 變數與 DataTable 實例命名規範**：
  - **JS 變數**：全站 JS 變數一律採用 **`camelCase`**（唯全域常數可維持 `SCREAMING_SNAKE_CASE`），禁用小寫 `snake_case`（如 `copywriting_id`、`contact_phone`）。
  - **DataTable 實例變數**：統一採用 **`dataTable<Name>`**，且 `<Name>` 須與對應表格 `#table<Name>` 的 `<Name>` 完全一致（例如 `#tablePersons` 對應 `dataTablePersons`、`#tableRankDictionary` 對應 `dataTableRankDictionary`）；禁用 `dataTableInstance`、`*Dt`、`dTi`、`*DataTableInstance` 等混雜命名。
- **CSS / SCSS 變數**：維持現狀（全站 CSS 自訂屬性 `--*` 採 `kebab-case`）。
- **DataTables 與表格設計共用規範**：
  - HTML 表格 `id` 統一採用 **`table` + 大駝峰命名（`#table<PascalCase>`）**，例如 `#tablePersons`、`#tableRankDictionary`、`#tableCustomer`（禁用 `*-datatable`、`*DataTable`、`tbl*` 等混雜格式）。
  - HTML 表格一律套用 `.table.table-dark-custom`（子表格搭配 `table-sm`），嚴守 `_tables.scss` 規範（`thead th` 與 `tbody td` 左右 `padding` 一致、表頭／表身／表尾統一 `vertical-align: middle !important`、強制 `white-space: nowrap`、圖片固定尺寸）。
  - `.dataTable` 均套用共用 CSS 樣式（除非特別指定）。
  - `.DataTable({})` 的設定（包含繁體中文語系、`pageLength: 10`、`scrollX: true`、`autoWidth: true`、`responsive: false`、`deferRender: true` 等已於 `assets/js/common.js` 定義之全域預設值），除非確實有特殊需求（如 `order` 預設排序或 `columns` 定義），否則皆直接沿用共用 JS 設定。
  - 表格繪製一律採用「**物件資料直接載入（`data` + `columns`）**」模式；重新整理資料時呼叫 `instance.clear().rows.add(formatted).draw()`，並在頁籤（Tab）切換顯示表格時呼叫 `instance.columns.adjust().draw(false)` 防錯位。
  - 若表格含有長文字欄位（如摘要、備註、說明、話術、標題、地址等），統一採用「**固定欄寬＋內層換行標準**」：`<table>` 加上 `.table-fixed-layout`（`table-layout: fixed`）並於頁面 CSS 設定 `min-width`，DataTables 設定 `autoWidth: false` 與各欄 `columns[].width`，長文字欄位內層包入 `<div class="cell-wrap">...</div>`；若表格位於預設隱藏分頁（`tab-pane`），須延遲至分頁顯示時才初始化 DataTable（並於 `shown.bs.tab` 透過 `requestAnimationFrame` 執行 `columns.adjust().draw(false)`）。
- **小 Icon 操作按鈕設計規範**（比照 `hub/psn-persons.html`、`hub/psi-outbound.html`）：
  - 表格最右側操作欄或卡片操作區統一包在 `<div class="d-flex align-items-center justify-content-end gap-1">` 中，且該欄 DataTables 設定 `orderable: false`。
  - 統一使用 `btn btn-sm btn-outline-*`（可搭配 `py-1 px-2`；子明細刪除列如需要可用 `py-0 px-2`），**僅放圖示、不加 `me-1` 與文字**，並必須加上清楚的 `title` 屬性說明。
  - **語意配色與圖示對應**：
    - 檢視詳情：`btn-outline-info` + `fa-solid fa-magnifying-glass`（細項清單可用 `fa-solid fa-list-ul`）
    - 編輯：`btn-outline-secondary` + `fa-solid fa-pen`
    - 刪除／移除：`btn-outline-danger` + `fa-solid fa-trash-can`（破壞性動作前須搭配 `AppDialog` 二次確認）
    - 已結案／鎖定狀態之按鈕須加上 `disabled` 與說明性 `title`。
- **Icon 使用規範**：全站 Icon 一律僅使用 **Font Awesome 免費版（Free）**（如 `fa-solid`、`fa-regular`、`fa-brands` 免費圖示），嚴禁使用需付費 Pro 授權的圖示類別或付費專屬圖示（國旗類 `flag-icon` / `fi-*` 依套件規範使用除外）。
- **彈出視窗與按鈕樣式一致**：全站彈出視窗（Modal）與按鈕（`btn-sm rounded-pill` 等）的樣式規則須維持一致，實作時比照現有已完成頁面（如 `hub/psn-persons.html`、`hub/psi-outbound.html`、`hub/prd-basic.html`）。
- **站內連結跳轉與左側選單同步切換**：凡網站內連結（包含卡片、按鈕、表格單號、快捷導覽或跨頁流程）跳轉至對應頁面時，**左側選單必須同步切換並更新為對應頁面的啟用狀態**（包含目標項目 `active` 高亮與所屬父層選單展開狀態）。

---

## 權限與功能邊界

- **團隊版（`team/`）沒有新增／編輯／刪除資料的權限**：團隊版頁面僅供檢視與日常工具輔助，**不可**加入「新增」按鈕（如 `#btnOpenCreateModal`）、新增／編輯 Modal 或 `SheetAdapter.createRow` 等寫入試算表功能；資料異動統一由核心版（`hub/`）負責。

## 頁面頂部標題與右上角操作按鈕標準（比照「人員管理」`hub/psn-persons.html`）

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
                <button type="button" class="btn btn-outline-info btn-sm rounded-pill w-100" id="btnManualSync">
                    <i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫
                </button>
            </div>
            <div class="col">
                <button type="button" class="btn btn-secondary btn-sm rounded-pill w-100" id="btnOpenCreateModal">
                    <i class="fa-solid fa-plus me-1"></i>新增
                </button>
            </div>
        </div>
    </div>
</header>
```

### 頁面頂部統計指標（`.hud-bar` / `.stat-chip`）標準
- 頁面頂部 `.hud-bar` 內的 `.stat-chip` 指標卡**純粹作為數據顯示用途，不作為按鈕或超連結**（禁止用 `<a>` 包裹 `.stat-chip` 或綁定點擊跳轉事件），導覽與跳轉統一由頁面右上角操作區、快捷導覽區塊或表格操作欄負責。

## 篩選區標準規範（篩選條件較多時統一比照「人員管理」`hub/psn-persons.html`）

當頁面篩選條件較多時，篩選導航塢（`#filterControlsDock`）須統一採用「人員管理」（`hub/psn-persons.html` + `assets/js/ui.js`）的響應式篩選樣式作為標準：

- **進階篩選折疊容器**：`<div class="collapse d-lg-block order-3 order-lg-1 mt-3 mt-lg-0 mb-lg-3" id="filterAdvancedCollapse">`
  - 內部欄位格線：`<div class="row align-items-center g-3">`
  - 一般篩選條件欄位：`col-6 col-md-4 col-lg-3 col-xl-2`（手機 1 行 2 個、平板 1 行 3～4 個、電腦 1 行 6 個），下拉選單加上 `form-select form-select-sm form-filter-control`
- **關鍵字搜尋、進階篩選按鈕與重設篩選**：置於 `<div class="order-1 order-lg-2">`
  - **關鍵字搜尋欄**：`col-12 col-md-9`（平板與電腦版固定佔 `3/4`），使用 `.filter-keyword-wrap` 包裹輸入框（`.form-control.form-control-sm.form-filter-control`）與一鍵清除按鈕（`#btnClearKeyword.btn-clear-keyword.d-none`）
  - **行動端進階篩選開關**：`col-6 col-md-12 d-lg-none`（`#btnToggleAdvancedFilters`），內含已套用數量徽章 `#badgeAdvancedFilterCount` 與 `.toggle-chevron`
  - **重設篩選按鈕**：`col-6 col-md-3 d-flex align-items-end`（平板與電腦版固定佔 `1/4`），使用 `btn btn-sm btn-outline-secondary w-100`
- **已套用條件膠囊（Badges / Chips）**：`<div class="filter-active-chips order-2 d-lg-none mt-2 d-none" id="activeFilterChips"></div>`
  - 顯示目前正在套用的篩選條件與關鍵字，點擊單一膠囊即可取消該條件並觸發重新篩選
- **JS 初始化標準**：統一呼叫共用模組 `assets/js/ui.js` 的 `UI.initResponsiveFilterDock({ keywordSelector: '#...' })`，並在「重設篩選」或資料重繪後呼叫回傳控制器的 `.refresh()`

### 參考範例

```html
<div class="d-flex flex-column mt-2 border-top border-primary pt-3" id="filterControlsDock">
    <div class="collapse d-lg-block order-3 order-lg-1 mt-3 mt-lg-0 mb-lg-3" id="filterAdvancedCollapse">
        <div class="row align-items-center g-3">
            <div class="col-6 col-md-4 col-lg-3 col-xl-2">
                <label class="form-label">篩選條件</label>
                <select class="form-select form-select-sm form-filter-control" id="filterExample">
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
                    <input type="text" class="form-control form-control-sm form-filter-control" id="filterKeyword" placeholder="輸入關鍵字搜尋（不限欄位）...">
                    <button type="button" class="btn-clear-keyword d-none" id="btnClearKeyword" aria-label="清除關鍵字">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>
            </div>
            <div class="col-6 col-md-12 d-lg-none order-2 order-md-3">
                <button type="button" class="btn btn-sm btn-outline-secondary w-100 d-flex align-items-center justify-content-center gap-1" id="btnToggleAdvancedFilters" data-bs-toggle="collapse" data-bs-target="#filterAdvancedCollapse" aria-expanded="false" aria-controls="filterAdvancedCollapse">
                    <i class="fa-solid fa-sliders"></i>
                    <span>進階篩選</span>
                    <span class="badge rounded-pill text-bg-info d-none" id="badgeAdvancedFilterCount">0</span>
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


## 頁面頂部「同步資料庫」與「新增」按鈕標準排版（對齊 `hub/psn-persons.html`）

各資料頁面的 `<header>` 右上角操作區須統一採用以下結構：

- **標題欄**：`col-12 col-md-9 col-xl-9`，使用 `<h4 class="fw-bold text-light mb-0">`
- **按鈕欄**：`col-12 col-md-3 col-xl-3 text-md-end`，內部使用 `<div class="row align-items-center justify-content-end g-3">`
  - **同步資料庫**：`btn btn-outline-info btn-sm rounded-pill w-100`，固定 `id="btnManualSync"`、`onclick="manualSyncSheetsData(this)"`，文字統一為「同步資料庫」（英文版為 `Sync Database`）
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
                <button class="btn btn-outline-info btn-sm rounded-pill w-100" id="btnManualSync" onclick="manualSyncSheetsData(this)">
                    <i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫
                </button>
            </div>
            <div class="col">
                <button type="button" class="btn btn-secondary btn-sm rounded-pill w-100" id="btnOpenCreateModal" onclick="openPersonModalForCreate()">
                    <i class="fa-solid fa-user-plus me-1"></i>新增人員
                </button>
            </div>
        </div>
    </div>
</header>
```

### 頁面頂部統計指標（`.hud-bar` / `.stat-chip`）標準
- 頁面頂部 `.hud-bar` 內的 `.stat-chip` 指標卡**純粹作為數據顯示用途，不作為按鈕或超連結**（禁止用 `<a>` 包裹 `.stat-chip` 或綁定點擊跳轉事件），導覽與跳轉統一由頁面右上角操作區、快捷導覽區塊或表格操作欄負責。

---

## 彈出視窗底部按鈕標準排版（Modal Footer，對齊 `hub/psn-persons.html`、`hub/crm-customers.html`）

當彈出視窗底部同時包含「左側輔助／轉換操作鈕」與「右側主要操作鈕（關閉／編輯／儲存）」時，須採用手機上下滿寬均分、平板／電腦左右對齊的 Flex 結構（已於 `assets/css/common.css` 統一將 `.modal-footer > *` 的 `margin` 歸零並改由 `.modal-footer` 的 `gap` 控制，且於 `@media (max-width: 575.98px)` 全站自動將所有 `.modal-footer` 群組設為滿寬、按鈕設為 `flex: 1 1 auto`）：

- **外層 `<footer class="modal-footer ...">`**: `d-flex flex-column flex-sm-row flex-sm-wrap align-items-stretch align-items-sm-center justify-content-sm-between gap-2 p-3`
- **左側群組**（輔助／轉換／補建按鈕）：`d-flex flex-wrap gap-2`，內部按鈕加上 `flex-fill flex-sm-grow-0`（手機時置於上側滿寬；平板／電腦恢復膠囊原寬並靠左）
- **右側群組**（關閉／取消／編輯／儲存）：`d-flex gap-2 ms-sm-auto`，內部按鈕加上 `flex-fill flex-sm-grow-0`（手機時置於下側 50/50 滿寬均分；平板／電腦恢復膠囊原寬並固定靠右對齊）

### 參考範例

```html
<footer class="modal-footer border-top border-secondary border-opacity-25 d-flex flex-column flex-sm-row flex-sm-wrap align-items-stretch align-items-sm-center justify-content-sm-between gap-2 p-3">
    <div class="d-flex flex-wrap gap-2">
        <button type="button" class="btn btn-outline-info btn-sm rounded-pill px-3 flex-fill flex-sm-grow-0">
            <i class="fa-solid fa-handshake me-1"></i>左側轉換／輔助鈕
        </button>
    </div>
    <div class="d-flex gap-2 ms-sm-auto">
        <button type="button" class="btn btn-muted btn-sm rounded-pill px-3 flex-fill flex-sm-grow-0" data-bs-dismiss="modal">
            <i class="fa-solid fa-xmark me-1"></i>關閉
        </button>
        <button type="button" class="btn btn-secondary btn-sm rounded-pill px-3 flex-fill flex-sm-grow-0">
            <i class="fa-solid fa-pen me-1"></i>編輯
        </button>
    </div>
</footer>
```

---

## 資料庫與試算表異動規範（Schema / 前端同步原則）

### 1. 前端只保留最新欄位結構（不留舊結構相容分支）
- 調整試算表欄位或 Schema 後，前端讀取（`parse*`）與寫入（`createRow` / `updateRow`）邏輯須同步更新至最新欄位定義，**全數刪除舊欄位數、位移（`offset`）或舊命名（如 `'root'`/`'hide'`）等相容／過渡程式碼**，只保留單一最新結構。

### 2. 異動「01_人員」～「MY_馬來西亞」須修改「原始來源試算表」（`=IMPORTRANGE` 原則）
- `APP_CONFIG.SHEETS.*` 所指向的執行期試算表資料係透過 `=IMPORTRANGE()` 自原始來源試算表同步而來。
- **嚴禁直接覆寫執行期試算表內的 `=IMPORTRANGE()` 儲存格或在其展開範圍內寫入表頭**（會導致 `#REF!` 無法展開）。
- 異動前須先以公式模式（`FORMULA`）確認來源試算表 ID，並直接更新**原始來源試算表**（以下為已驗證之來源對照）：
  - **01_人員**：來源 `1qaW2-dWtiPCATP_Bji3Lj2pO_c2Ev1hG0ph2ywG65DY` → 執行期 `1RB0czTwlWP1021OUVYHc__-0vtqOcE9ltSPxrY8jH_4`
  - **02_組織**：來源 `1o11HzlRiVEfVbpaGfMT5gLGlM_25P-WMrF0FrbcswhA` → 執行期 `1N-HniBDo7wJHidfsKyG-dr7kh0-UTNtFpM7nyFDL3eg`
  - **03_客戶**：來源 `1i5mGwGarOQq6a82x41MHFn3g-2uALHhk6PY4RQwq65I` → 執行期 `1AWPJNZd3d8MstqtwG8OI5RaDWku5a1wK3XV3GORhRyk`
  - **04_產品**：來源 `1RyB9HGqbBxiYaNpJLjf5yIOx5w5J6C0NGKQlnPcckA4` → 執行期 `18KTIC_dG1KIGdwmaUqzuJzeYnpGyTxCJqbF9DJuCQ3I`
  - **05_進銷存**：來源 `1__sC_6mIXRQuvZ-53j4RcIQNKk61y4aHhWFUwXS-PBY` → 執行期 `1_plHUdfzIublSv1apN5qQ5reO6YxqBkI1MdnQeDbAxo`
  - **06_財務**：來源 `1j_0Ok4fFdtWM5CN32uB2mSuWURlttChLjZUG6Ub2CW8` → 執行期 `1UvCd-xcIbwgK5bK_WR3g-yIofkFs0OfPT8F0Fv5GTcU`
  - **07_資源**：來源 `1qFqTkpzIYYVn3wW1edVQvy_H_pPO5ElQJYOoTgCPnkg` → 執行期 `1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc`
  - **08_系統（選單架構）**：來源 `11yONIoKD3OW81H9oEYgF-ss4n40WDWJFGs5dHjkFEqw` → 執行期 `1TofIohkI-arOGmgRzm0rFm3sXBWvfYyThmm9pp1IGqw`
  - **08_系統（業績日曆）**：來源 `1L5v3Azrhbt2yZ-lRvRtEi8NtvyzDDSYyBu57KU790IA` → 執行期 `1TofIohkI-arOGmgRzm0rFm3sXBWvfYyThmm9pp1IGqw`
  - **08_系統（全域參數）**：來源 `1L5v3Azrhbt2yZ-lRvRtEi8NtvyzDDSYyBu57KU790IA` → 執行期 `1TofIohkI-arOGmgRzm0rFm3sXBWvfYyThmm9pp1IGqw`
  - **MY_馬來西亞**：來源 `10tYT-Ix_O4KFfjFr_SOFBubp1t6-e_vi1xh-N4DfKWA` → 執行期 `1ggHPMcA3OFTnN62LPl3khTckpaOtHlwnjHKmOHRyTnM`

### 3. 資料表新增欄位須放在適當順序，不可堆在最後面
- 新增欄位應依業務語意放入對應區塊（例如：主鍵／外鍵置於識別碼與關聯鍵區、地區／分類置於基本屬性區、顯示／環境／權限等控制屬性置於狀態欄位之後），**不可直接追加在稽核欄位（`created_by`、`created_at`、`modified_by`、`modified_at`）之後**；Schema 文件、主定義清單與前端索引須同步對齊。

### 4. 本地測試環境判斷與異動回報
- **測試環境判斷**：統一僅以 `http://127.0.0.1:5500/` 判斷（`window.location.origin === 'http://127.0.0.1:5500' || window.location.href.startsWith('http://127.0.0.1:5500/')`）。
- **異動回報**：每次修改完成後，簡要列出實際修改／新增的頁面清單，以及異動的試算表與欄位位置說明。

### 5. 原始資料表表頭全中文化原則
- 雲端硬碟資料庫中所有「原始資料表」的表頭欄位均須使用**中文**。
- 待同步檢查清單：`01_人員`（`葡眾人員`）的「跟進進度／跟進談話」、`02_組織`（`葡眾夥伴`）的「培訓進度」。

---

## Table Schema 撰寫、值域與 Select2 統一規範

### 1. Schema 試算表欄位結構
- **維持 `PK | FK | UK` 分開**（不合併成單一「鍵值」欄，亦不新增序號欄 `#`），以利篩選、稽核與程式解析。
- 除原有 `欄位名稱`～`業務/技術說明` 外，統一新增 **`值域性質`** 與 **`程式碼抓取/處理方式`** 兩欄：
  - 9 份 `*_schema` 試算表（`設計資料 / Table schema`）：位於 **`I`、`J` 欄**。
  - `資料庫主定義清單` → `欄位主定義明細`：位於 **`N`、`O` 欄**（對應 `L` 預設值、`M` 業務/技術說明）。

### 2. 「業務/技術說明」與「預設值」統一格式
- **引號規範**：除非會造成語法或公式錯誤（如英文專有名詞 `Touch 'n Go`），否則單引號 `'` 一律改用雙引號 `"`，以方便輸入。
- **布林／旗標**：`Y/N（Y說明/N說明）`
- **列舉清單**：
  - 封閉窮舉：`選單：A、B、C；特殊說明`
  - 可自訂擴充：`選單（可自訂擴充）：A、B、C；特殊說明`
- **舉例前綴**：`例：A、B、C`
- **市場／國家代碼**：`TW/MY（台灣/馬來西亞）`、`TW/MY/JP/CN（台灣/馬來西亞/日本/中國）`、`TW/MY（台灣/馬來西亞）；可自訂擴充`
- **幣別**：`TWD/MYR（新台幣/馬來幣）`、`TWD/MYR/USD/CNY（新台幣/馬來幣/美金/人民幣）`、`TWD/MYR（新台幣/馬來幣）；可自訂擴充`
- **日期格式**：`DATE` 欄位面向人類閱讀與試算表填寫統一標示 **`YYYY/MM/DD`**（`TIMESTAMP` 視情境保留 `YYYY-MM-DD HH:mm`）；程式內部與 `<input type="date">` 所需之 `/` ↔ `-` 轉換統一交由 `AppDate` 處理。
- **稽核四欄說明**：統一為 `建立者`、`建立時間`、`最後異動者`、`最後異動時間`。
- **「預設值」欄**：
  - 空值依該列 `Null` 欄判定：允許（`Y`）統一填 **`NULL`**；不允許（`N`）統一填 **`-`**（停用空白、`無` 混寫）。
  - 移除試算表吃字殘留的單引號（如 `TW'`、`Y'`、`SYSTEM'`），字串預設值統一改用雙引號 `"`（如 `"TW"`、`"Y"`、`"SYSTEM"`）。

### 3. 程式碼抓取／處理方式標準分類（完整保留 6 種，可依業務需求組合）
- **`[1]`** HTML 靜態寫死 `<option>`
- **`[2]`** 前端共用常數／對照表（`APP_CONFIG`、`UIBadges`、`UISelectOptions` 內建）
- **`[3]`** 預設白名單 ＋ 動態掃描試算表既有資料聯集去重（`new Set`）
- **`[4]`** 純從試算表既有資料動態萃取（無預設清單，`new Set`）
- **`[5]`** `Select2` 即時鍵入新增（`creatable: true` / `tags: true`）
- **`[6]`** 從雲端試算表「主檔／參數表」動態讀取（如 `RANKS`、`CATEGORIES`、`TAX_CONFIGS`、`GLOBAL_CONFIGS`）

### 4. 共用 Select2 標準清單（`UISelectOptions.person`，對齊 `geo.populateRegionsDropdown` 模式）
- 人員模組以下 5 類欄位統一採用 **`[3] + [5]`**（標準清單 ＋ 掃描既有資料去重 ＋ `Select2` 可搜尋／可自訂新增；各頁面禁止重複寫死不同清單，且動態卡片移除與 Modal 重置前須呼叫 `.select2('destroy')`）：
  - `populateNationality`（國籍）：`中華民國、馬來西亞、新加坡、中國、日本、美國`（**不放「其他」**）
  - `populateEthnicity`（種族）：`華人、馬來人、印度人、原住民`（**不放「其他」**）
  - `populatePlatform`（通訊軟體名稱）：`LINE、WhatsApp、Discord、Facebook、Instagram、WeChat、Telegram`
  - `populateLanguage`（使用語言）：`中文、英文、馬來文、台語、粵語、客家話`
  - `populateRelationship`（關係類型）：`配偶、伴侶、兒子、女兒、父親、母親、兄弟、姊妹、親戚、朋友`
- **已定案之 `01_人員` 特殊分類**：`使用語言` 的聽說讀寫程度為「窮舉」；`跟進談話` 的 `stage_snapshot`、`contact_mode` 為「窮舉」；`topic_type` 為「一般說明」（表單採純 `<input type="text">`，篩選器採 `[4]` 純動態萃取）。


---

## 全站按鈕文字、顏色、Icon 與 ID 統一規範

全站按鈕須遵守台灣商業繁體（`zh-TW`）用語習慣，**禁用中國大陸軟體工程與互聯網黑話**（如「窗口」、「刷新」、「保存」、「數據」、「渠道」、「在線」），並維持簡潔一致的動詞結構（以 2 字動詞或「動詞＋對象」為主，移除「一鍵」、「立即」、「即刻」、「正式」、「嘗試」、「此筆」等冗詞；中文與英文格式縮寫間保留半形空格，如 `下載 CSV`、`下載 PNG`）。

- **語意化與共用色系優先**：一律使用系統標準語意 `btn-*` Class 或**共用 SCSS 中已定義之自定義顏色 Class**（如 `btn-purple` 等），**嚴禁在個別頁面 CSS 中重複定義或各自新增一次性顏色 Class**。
- **ID 命名規範（`camelCase`）**：全站按鈕 ID 一律採用 `btn<Action><Target>` 的 **camelCase** 格式（例如 `#btnManualSync`、`#btnOpenCreateModal`、`#btnResetFilters`、`#btnExportSummary`、`#btnSaveRule`），禁用 `kebab-case`（如 `#btn-manual-sync`）或 `...Btn` 後綴（如 `#confirmLogoutBtn`）。
- **圖示規範（FontAwesome 6 Free）**：帶文字按鈕之圖示統一加 `me-1`；禁用 FA5 舊命名（如 `fa-check-circle`、`fa-info-circle`、`fa-trash`、`fa-external-link-alt`）；表格最右側操作欄與卡片純圖示按鈕**不放文字與 `me-1`**，僅設定 `title` 屬性。`AppLoading.show` 維持使用 `fa-solid fa-cloud-arrow-down`。
- **英文版（`en/`）對應標準**：顏色、Icon 與 ID 規範與中文版完全一致；英文版標準文字分別為 `Sync Database`、`Reset Filters`、`Reset`、`Clear`、`Close`、`Cancel`、`Save`、`Edit`、`Delete`、`View Details`、`Cards`、`Download <Format>`（如 `Download PDF`、`Download Receipt HTML`）、`Copy Invitation`。

### 全站標準按鈕對照總表（文字 × 顏色 × Icon）

| 動作類別 | 標準按鈕文字 | 標準顏色 Class | 標準 Icon Class | 禁止／須取代之寫法 | 適用情境說明 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **資料同步** | `同步資料庫` | `btn-outline-info` | `fa-solid fa-arrows-rotate` | 文字：`同步試算表`、`試算表同步`、`刷新試算表數據`等<br>Icon：`fa-rotate`<br>顏色：`btn-neon-ghost`、`btn-purple` 等 | 頁面頂部 `#btnManualSync` 主同步按鈕 |
| **局部重整** | `重新整理` | `btn-outline-info` | `fa-solid fa-arrows-rotate` | 文字：`刷新戰情快取`、`重新載入` | 非同步試算表、僅重整畫面快取或圖表時 |
| **新增項目** | `新增` / `新增<對象>` | `btn-secondary` | `fa-solid fa-plus` | 文字：`建立...`、`立即建立...` | 頁面頂部主新增鈕或區塊新增鈕（特定實體可如 `fa-user-plus`） |
| **表單儲存** | `儲存` | `btn-secondary` | `fa-solid fa-floppy-disk` | 文字：`儲存紀錄`、`儲存至雲端試算表`等<br>Icon：`fa-cloud-arrow-up` | Modal 表單僅有一個主送出鈕時 |
| **多表單／連動儲存** | `儲存<對象>` / `儲存並<動作>` | `btn-secondary` | `fa-solid fa-floppy-disk` | 文字：`確認並保存...`、`正式儲存並...` | 同頁有多組獨立表單時加對象；避免「保存」「鑄造」 |
| **狀態確認** | `確認<動作>` | `btn-secondary`（一般）<br>`btn-danger`（登出／不可逆） | `fa-solid fa-check`（一般）<br>`fa-solid fa-right-from-bracket`（登出） | 文字：`確定登出` | 需二次確認的狀態切換；登出統一用 `確認登出` |
| **編輯** | `編輯` | `btn-secondary`（主要按鈕）<br>`btn-outline-secondary`（表格小 Icon） | `fa-solid fa-pen` | 文字：`編輯此筆`、`編輯此人員`、`編輯單據`<br>Icon：`fa-pen-to-square`<br>顏色：表格小 Icon 禁用 `btn-outline-primary` | 進入編輯模式（表格內僅放 Icon + `title="編輯"`） |
| **檢視／預覽** | `檢視詳情` / `查看明細` / `預覽` | `btn-outline-info` | `fa-solid fa-magnifying-glass`（詳情）<br>`fa-solid fa-list-ul`（明細）<br>`fa-solid fa-eye`（預覽） | 文字：`詳情`、`查看`、`實境預覽`、`渠道預覽` | 表格內僅放 Icon + `title`；卡片／列表文字鈕依情境統一 |
| **刪除** | `刪除` | `btn-outline-danger` | `fa-solid fa-trash-can` | 文字：`刪除此白名單`<br>Icon：`fa-trash`、`fa-trash-alt`<br>顏色：`btn-cyber-danger` | 永久刪除資料庫紀錄（須搭配 `AppDialog` 二次確認） |
| **移除** | `移除` | `btn-outline-danger` | `fa-solid fa-xmark` | — | 僅從清單、關聯或畫面列抽離，不銷毀主檔 |
| **重設篩選** | `重設篩選` | `btn-outline-secondary` | `fa-solid fa-rotate-left` | 文字：`重置條件` | 篩選區固定標準 |
| **重設／清空** | `重設` / `清空` | `btn-outline-secondary` | `fa-solid fa-rotate-left`（重設）<br>`fa-solid fa-eraser`（清空） | 文字：`重置`、`重置清空`、`重設配方`<br>Icon：`fa-arrow-rotate-left`、`fa-rotate-right`、`fa-broom` | 禁用「重置」；工具／計算機／畫布歸零或清空 |
| **取消／關閉** | `取消` / `關閉` | `btn-muted` | `fa-solid fa-xmark` | 文字：`關閉視窗`、`關閉鑑識視窗`、`關閉窗口`<br>顏色：`btn-outline-secondary`、`btn-neon-ghost` 等 | 放棄表單操作用 `取消`；純瀏覽視窗用 `關閉`（嚴禁「窗口」） |
| **下載（含原匯出／列印）** | `下載` / `下載 <格式>` | `btn-outline-success` | 依檔案類型異動：<br>CSV：`fa-solid fa-file-csv`<br>PDF／列印：`fa-solid fa-file-pdf`<br>JSON：`fa-solid fa-file-code`<br>圖片：`fa-solid fa-file-image`<br>一般／未指定：`fa-solid fa-download` | 文字：`匯出...`、`列印 / 另存 PDF`、`即刻下載`、`下載PNG`<br>Icon：`fa-cloud-arrow-down`、`fa-print`、`fa-arrow-right` | 格式統一大寫不加點，如 `下載 CSV`、`下載 PDF`、`下載 PNG` |
| **複製** | `複製` / `複製<對象>` | `btn-outline-secondary` | `fa-regular fa-copy` | 文字：`一鍵複製`、`一鍵複製文案`、`複製話術文字`<br>Icon：`fa-solid fa-copy` | 移除「一鍵」；如 `複製話術`、`複製文案` |
| **社群分享** | `分享至 <平台>` | `btn-outline-success`（LINE） | `fa-brands fa-line`（LINE） | 文字：`LINE 分享`、`複製並開啟 LINE` | 格式統一為 `分享至 LINE` 等 |

### 常用延伸 Icon 標準（導覽、視圖切換與通訊品牌）

- **開啟外部連結**：`fa-solid fa-arrow-up-right-from-square`
- **進階篩選**：`fa-solid fa-sliders`
- **視圖切換**：表格／清單 `fa-solid fa-table-list`、卡片 `fa-solid fa-grip`、圓餅／統計 `fa-solid fa-chart-pie`、趨勢折線 `fa-solid fa-chart-line`
- **展開／收合**：`fa-solid fa-chevron-down` / `fa-solid fa-chevron-up`（全部展開／收合：`fa-solid fa-angles-down` / `fa-solid fa-angles-up`）
- **放大／縮小**：`fa-solid fa-magnifying-glass-plus` / `fa-solid fa-magnifying-glass-minus`
- **AI／自動優化／智慧替換**：`fa-solid fa-wand-magic-sparkles`
- **設定**：`fa-solid fa-gear`
- **啟用／停用切換**：`fa-solid fa-power-off`
- **封鎖／禁用／無貨**：`fa-solid fa-ban`
- **置頂**：`fa-solid fa-thumbtack`
- **歷史／往期／里程碑**：`fa-solid fa-clock-rotate-left`
- **導覽**：返回首頁 `fa-solid fa-house`、上一步 `fa-solid fa-arrow-left`、下一步 `fa-solid fa-arrow-right`
- **警告／風險**：`fa-solid fa-triangle-exclamation`
- **諮詢／對話／社群品牌**：一般諮詢用 `fa-solid fa-comments`；若指向特定通訊軟體或社群平台，則使用該品牌官方 Logo Icon（如 LINE `fa-brands fa-line`、Facebook `fa-brands fa-facebook-f`、Instagram `fa-brands fa-instagram`、Discord `fa-brands fa-discord`、WhatsApp `fa-brands fa-whatsapp` 等）

### 全站 Icon 風格統一標準（`fa-solid` / `fa-regular` 與 FA6 命名）

- **預設原則**：按鈕與主要操作預設使用 `fa-solid`（深色背景與小尺寸辨識度較佳）；僅在輕量輔助且線條清晰的圖示固定使用 `fa-regular`；`AppLoading.show` 維持 `fa-solid fa-cloud-arrow-down`；**禁用 FA5 舊命名**（如 `fa-check-circle`、`fa-info-circle`、`fa-trash`、`fa-external-link-alt`）。
- **固定使用 `fa-regular`**：複製 `fa-copy`、時間／時鐘 `fa-clock`、圖片 `fa-image`、日曆（空）`fa-calendar`。
- **固定使用 `fa-solid`**：
  - 狀態／提示：`fa-circle-check`、`fa-circle-info`
  - 日曆（狀態／多日）：`fa-calendar-check`、`fa-calendar-days`、`fa-calendar-xmark`
  - 檔案／資料夾：`fa-folder-open`、`fa-file-pdf`、`fa-file-lines`、`fa-file-powerpoint`
  - 介面與語意：`fa-comment-dots`、`fa-star`、`fa-lightbulb`、`fa-user`、`fa-note-sticky`、`fa-mobile-screen`、`fa-chart-line`

---

## 統計圖表統一規範（`AppChart`）

- **統一透過 `AppChart` 渲染（禁止裸寫 `new Chart(...)`）**：全站所有頁面（包含 `hub/`、`team/`、`team/en/`、`health-free-daily/`、`health-free-daily/en/`）之 Chart.js 圖表一律使用 [assets/js/chart.js](assets/js/chart.js) 提供的 `AppChart`（優先使用 `AppChart.createDoughnut`、`AppChart.createBar`、`AppChart.createLine`、`AppChart.createRadar`、`AppChart.createBarLineMixed`、`AppChart.createMultiLine` 等工廠方法搭配 `AppChart.render(...)`；遇特殊多軸／客製圖表亦須經 `AppChart.render(canvas, config)` 納管實例並引用 `AppChart.tokens`），**嚴禁**在業務頁面或 JS 中直接呼叫 `new Chart(...)`。
- **占比圖表一律採用甜甜圈圖（Doughnut），中央預設顯示該表統計總數**：全站比例／結構分布圖表統一採用 `AppChart.createDoughnut(...)`（預設 `cutout: '65%'`），且圓心預設顯示該表統計總數（中文預設 `總計`、英文預設 `Total`）；若有特殊需求需自訂或隱藏，可傳入 `centerKpi: { label, value }` 或 `centerKpi: false`，不使用實心圓餅圖（`pie`）。
- **「未填」、「未知」、「未紀錄」等缺漏分類一律使用灰色（Muted）**：統計圖表中凡屬 `未填`、`未填寫`、`未知`、`未設定`、`未分類`、`未紀錄`、`未記錄`、`不詳`、`無資料`、`暫無資料`、`個資未知`、`中間未知` 或英文版 `Unfilled`、`Unknown`、`Unset`、`Unspecified`、`Unrecorded`、`N/A`、`None` 等缺漏／不明項目，**一律以灰色（`AppChart.tokens.muted`，即 `#64748b`）** 呈現，不得分配調色盤彩色色塊；`AppChart` 已於底層自動攔截對應標籤並套用灰色。

---

## 生日欄位多階精度紀錄標準（`AppDate`）

- 單一 `birthday` 欄位（`01_人員` 個人主檔）統一支援五種情境，**不拆欄、不異動試算表結構**（完整規格見 [01-psn-persons.md](docs/database/schema/01-psn-persons.md)）：
  - 完整年月日：`1988/06/15`；僅知年月：`1988/06`；僅知出生年：`1988`。
  - 只知今年幾歲（推估出生年）：**`~YYYY`**（例：`~1991`，顯示 `約 35 歲`；嚴禁直接存歲數數字），表單可透過 `AppDate.bindBirthdayHelper()` 搭配 `#btnEstimateBirthYear` 換算填入。
  - 只知幾月幾日（出生年不詳）：試算表統一儲存 **`--MM/DD`**（例：`--06/15`，防範 Google 試算表將 `06/15` 自動誤轉為當年日期）；畫面顯示 `06/15`（詳情加註 `出生年不詳`），年齡不計算且歸入圖表 `未填寫`（灰色）。
- 凡涉及生日驗證、顯示、年齡計算與未來壽星提醒，統一呼叫 `AppDate.isValidBirthday()`、`AppDate.toSheet()`、`AppDate.toDisplay()`、`AppDate.toAgeDisplay()`、`AppDate.getMonthDay()`。
- **使用手冊待辦**：未來編修《榮祥葡眾團隊系統 使用者手冊》時，須同步納入本標準與「歲數換算／防誤轉日期」操作說明。

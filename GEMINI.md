# 榮祥團隊網站開發與 UI 規範 (`ray-jarvis-team`)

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

## 篩選區「關鍵字搜尋」與「重設篩選」標準排版

在各頁面的篩選控制列（`#filter-controls-dock`）中：

- **一般篩選條件欄位**：`col-6 col-md-3 col-xl-2`（手機 1 行 2 個、平板 1 行 4 個、電腦 1 行 6 個）
- **「關鍵字搜尋」與「重設篩選」**：須獨立成一列並靠右對齊（`justify-content-end`），在平板與電腦版固定分別佔 `3/4` 與 `1/4`：
  - **外層容器**：`<div class="col-12"><div class="row align-items-end justify-content-end g-3">...</div></div>`
  - **關鍵字搜尋欄**：`col-12 col-md-9`
    - 標籤：`<label class="form-label">關鍵字搜尋</label>`（可視頁面需求決定是否於前方加入放大鏡圖示 `<i class="fa-solid fa-magnifying-glass me-1"></i>` 或使用 `input-group` 搭配放大鏡）
    - 輸入框：`class="form-control form-control-sm form-filter-control"`
  - **重設篩選按鈕**：`col-12 col-md-3 d-flex align-items-end`
    - 按鈕：`class="btn btn-sm btn-outline-secondary w-100"`，圖示使用 `<i class="fa-solid fa-rotate-left me-1"></i>重設篩選`

### 參考範例

```html
<div class="col-12">
    <div class="row align-items-end justify-content-end g-3">
        <div class="col-12 col-md-9">
            <label class="form-label">關鍵字搜尋</label>
            <input type="text" class="form-control form-control-sm form-filter-control" id="filter-keyword" placeholder="輸入關鍵字...">
        </div>
        <div class="col-12 col-md-3 d-flex align-items-end">
            <button type="button" class="btn btn-sm btn-outline-secondary w-100" id="btnResetFilters">
                <i class="fa-solid fa-rotate-left me-1"></i>重設篩選
            </button>
        </div>
    </div>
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

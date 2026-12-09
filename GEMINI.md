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
  - **08_馬來西亞**：來源 `10tYT-Ix_O4KFfjFr_SOFBubp1t6-e_vi1xh-N4DfKWA` → 執行期 `1ggHPMcA3OFTnN62LPl3khTckpaOtHlwnjHKmOHRyTnM`
  - **09_人員**：來源 `1qaW2-dWtiPCATP_Bji3Lj2pO_c2Ev1hG0ph2ywG65DY` → 執行期 `1RB0czTwlWP1021OUVYHc__-0vtqOcE9ltSPxrY8jH_4`

### 3. 資料表新增欄位須放在適當順序，不可堆在最後面
- 新增欄位應依業務語意放入對應區塊（例如：主鍵／外鍵置於識別碼與關聯鍵區、地區／分類置於基本屬性區、顯示／環境／權限等控制屬性置於狀態欄位之後），**不可直接追加在稽核欄位（`created_by`、`created_at`、`modified_by`、`modified_at`）之後**；Schema 文件、主定義清單與前端索引須同步對齊。

### 4. 本地測試環境判斷與異動回報
- **測試環境判斷**：統一僅以 `http://127.0.0.1:5500/` 判斷（`window.location.origin === 'http://127.0.0.1:5500' || window.location.href.startsWith('http://127.0.0.1:5500/')`）。
- **異動回報**：每次修改完成後，簡要列出實際修改／新增的頁面清單，以及異動的試算表與欄位位置說明。

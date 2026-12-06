# 榮祥團隊網站開發與 UI 規範 (`ray-jarvis-team`)

## 篩選區「關鍵字搜尋」與「重設篩選」標準排版

在各頁面的篩選控制列（`#filter-controls-dock`）中，「關鍵字搜尋」與「重設篩選」須獨立成一列並靠右對齊（`justify-content-end`）：

- **外層容器**：`<div class="col-12"><div class="row align-items-end justify-content-end g-3">...</div></div>`
- **關鍵字搜尋欄**：`col-12 col-md-8 col-lg-6 col-xl-4`
  - 標籤：`<label class="form-label">關鍵字搜尋</label>`（可視頁面需求決定是否於前方加入放大鏡圖示 `<i class="fa-solid fa-magnifying-glass me-1"></i>` 或使用 `input-group` 搭配放大鏡）
  - 輸入框：`class="form-control form-control-sm form-filter-control"`
- **重設篩選按鈕**：`col-12 col-lg-3 col-xl-2 d-flex align-items-end`
  - 按鈕：`class="btn btn-sm btn-outline-secondary w-100"`，圖示使用 `<i class="fa-solid fa-rotate-left me-1"></i>重設篩選`

### 參考範例

```html
<div class="col-12">
    <div class="row align-items-end justify-content-end g-3">
        <div class="col-12 col-md-8 col-lg-6 col-xl-4">
            <label class="form-label">關鍵字搜尋</label>
            <input type="text" class="form-control form-control-sm form-filter-control" id="filter-keyword" placeholder="輸入關鍵字...">
        </div>
        <div class="col-12 col-lg-3 col-xl-2 d-flex align-items-end">
            <button type="button" class="btn btn-sm btn-outline-secondary w-100" id="btnResetFilters">
                <i class="fa-solid fa-rotate-left me-1"></i>重設篩選
            </button>
        </div>
    </div>
</div>
```

## Google 試算表資料讀取標準

所有新增或改寫之 Google 試算表讀取功能，一律採用 **GViz CSV + `Papa.parse`** 作為專案標準（禁止新增 `tqx=out:json` 或 `$.ajax` 擷取 JSONP 的寫法）：

- **優先使用共用函式**：直接呼叫 `assets/js/utils.js` 提供的 `fetchGoogleSheetCsv(spreadsheetId, sheetName)`，統一透過 `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}&_=${Date.now()}` 搭配 `fetch(..., { cache: 'no-store' })` 與 `Papa.parse(text, { header: false, skipEmptyLines: true })` 讀取並自動略過標題列（`slice(1)`）。
- **環境設定來源**：`spreadsheetId` 與 `sheetName` 應優先取自 `assets/js/common.js` 的 `APP_CONFIG.SHEETS` 與 `APP_CONFIG.SHEET_NAMES`。
- **獨立頁面的例外情境**：若頁面載入時尚未載入 `utils.js`（例如全站導覽選單初始化），仍須採用相同的 GViz CSV 端點（`tqx=out:csv`）搭配 `fetch` 與 `Papa.parse({ header: false, skipEmptyLines: true })` 解析。
- **寫入與異動**：新增、修改、刪除（C/U/D）維持透過 `assets/js/sheet-adapter.js` 的 `SheetAdapter` 呼叫對應的 `APP_CONFIG.GAS` Web App 部署端點。

### 參考範例

```javascript
const SPREADSHEET_ID = APP_CONFIG.SHEETS.TRN;
const SHEET_NAME = APP_CONFIG.SHEET_NAMES.TRN.ANNOUNCEMENTS;

async function fetchGoogleSheetsData() {
    const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
    // 依 0-based 欄位索引轉換資料...
}
```

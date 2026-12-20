// ==========================================================================
// 1. Google 雲端試算表設定與常數定義
// ==========================================================================
const SPREADSHEET_ID = {
    PSI: APP_CONFIG.SHEETS.PSI,
    PRD: APP_CONFIG.SHEETS.PRD
};

const GAS_DEPLOY_ID = {
    PSI: APP_CONFIG.GAS.PSI
};

const SHEET_NAMES = {
    STOCKS: APP_CONFIG.SHEET_NAMES.PSI.STOCKS,
    WAREHOUSES: APP_CONFIG.SHEET_NAMES.PSI.WAREHOUSES,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS
};

/**
 * 依據 Schema 規格生成自然單號庫存主鍵 (格式: STK-YYYYMMDD-流水4碼)
 */
function generateStockId() {
    const todayStr = AppDate.toClean8();
    const prefix = `STK-${todayStr}-`;
    return generateNextSeqId(appState.stocks, prefix, 'id', 4);
}

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    stocks: [],            // 表 302: psi_stocks (20 欄雙軌庫存主檔)
    warehouses: {},        // 表 301: psi_warehouses 映射字典
    products: {},          // 表 101: prd_items 映射字典
    currentWhFilter: 'ALL',
    currentPrdFilter: 'ALL',
    currentExpiryFilter: 'ALL',
    currentStatusFilter: 'ALL',
    keywordFilter: ''
};

let dataTableStockMaster = null;
let filterDock = null;
let isInitialized = false;

/**
 * 取得符合當前 4 維度篩選條件的庫存資料集
 */
function getFilteredStocks() {
    return appState.stocks.filter(row => {
        // 1. 據點倉儲
        if (appState.currentWhFilter && appState.currentWhFilter !== 'ALL' && row.warehouse_id !== appState.currentWhFilter) {
            return false;
        }
        // 2. 產品品項
        if (appState.currentPrdFilter && appState.currentPrdFilter !== 'ALL' && row.product_id !== appState.currentPrdFilter) {
            return false;
        }
        // 3. 時效區間
        if (appState.currentExpiryFilter && appState.currentExpiryFilter !== 'ALL') {
            const days = getDaysToExpiry(row.expiry_date);
            if (!row.expiry_date) return false;
            if (appState.currentExpiryFilter === 'NORMAL' && days <= 90) return false;
            if (appState.currentExpiryFilter === 'WARNING' && (days > 90 || days <= 0)) return false;
            if (appState.currentExpiryFilter === 'DANGER' && (days > 30 || days <= 0)) return false;
            if (appState.currentExpiryFilter === 'EXPIRED' && days > 0) return false;
        }
        // 4. 庫存管制狀態
        if (appState.currentStatusFilter && appState.currentStatusFilter !== 'ALL') {
            if (appState.currentStatusFilter === 'NORMAL' && row.is_locked === 'Y') return false;
            if (appState.currentStatusFilter === 'LOCKED' && row.is_locked !== 'Y') return false;
        }
        // 5. 關鍵字搜尋
        if (appState.keywordFilter) {
            const kw = appState.keywordFilter;
            const hay = `${row.id} ${row.warehouse_id} ${getWarehouseName(row.warehouse_id)} ${row.product_id} ${getProductShortName(row.product_id)} ${row.batch_no || ''} ${row.remarks || ''}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });
}

// ==========================================================================
// 3. 生命週期與初始化中樞
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.PSI);
    }
    await initStockApp();
});

async function initStockApp() {
    if (isInitialized) return;
    isInitialized = true;

    bindUIEvents();
    await fetchGoogleSheetsData();
}

// ==========================================================================
// 4. 資料讀取引擎：PapaParse 0-Based 順序解析，無假資料注入
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端庫存資料庫...', '載入中...');

    try {
        const [rawStockRows, rawWhRows, rawPrdRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSI, SHEET_NAMES.STOCKS).catch(err => { console.warn('[psi-stock] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSI, SHEET_NAMES.WAREHOUSES).catch(err => { console.warn('[psi-stock] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[psi-stock] 雲端資料讀取失敗:', err); return []; })
        ]);

        // 1. 解析據點倉儲主檔 (表 301)
        appState.warehouses = {};
        (rawWhRows || []).forEach(r => {
            const id = getVal(r, 0);
            const name = getVal(r, 1);
            const type = getVal(r, 2, '官方營運中心');
            const country = getVal(r, 3, 'TW');
            if (id) {
                appState.warehouses[id] = { id, name: name || id, type, country };
            }
        });

        // 2. 解析產品主檔 (表 101)
        appState.products = {};
        (rawPrdRows || []).forEach(r => {
            const code = getVal(r, 0);
            const region = getVal(r, 1, 'TW').toUpperCase();
            const name = getVal(r, 3);
            const shortName = getVal(r, 4);
            const price = parseFloat(getVal(r, 16, '0')) || 0;
            const currency = getVal(r, 17, region === 'MY' ? 'MYR' : 'TWD');
            const svPoint = parseFloat(getVal(r, 18, '0')) || 0;
            if (code) {
                appState.products[code] = {
                    code,
                    region,
                    name: name || code,
                    short_name: shortName || name || code,
                    price: price,
                    currency: currency,
                    sv_point: svPoint
                };
            }
        });

        // 3. 解析庫存主檔 (表 302，嚴格對齊 20 欄實體物理順序)
        appState.stocks = (rawStockRows && rawStockRows.length > 0)
            ? parseStocksTable(rawStockRows)
            : [];

        populateStockSelectOptions();
        refreshView();

        AppToast.success(`已自雲端同步 ${appState.stocks.length} 筆批號庫存主檔`);
    } catch (err) {
        console.error("Google Sheets 庫存同步異常:", err);
        AppToast.error(`雲端連線異常：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

/**
 * 依據表 302 (psi_stocks) 全 20 欄實體物理順序解析 (Index 0 ~ 19)
 */
function parseStocksTable(rows) {
    return rows.map((r, idx) => {
        const qty = parseInt(getVal(r, 5, '0'), 10) || 0;
        const pieces = parseInt(getVal(r, 6, '0'), 10) || 0;
        const reserved = parseInt(getVal(r, 7, '0'), 10) || 0;
        const reservedPieces = parseInt(getVal(r, 8, '0'), 10) || 0; // Col 8: reserved_pieces_qty
        const calcAvail = parseInt(getVal(r, 9, String(Math.max(0, qty - reserved))), 10) || Math.max(0, qty - reserved); // Col 9: available_qty
        const calcAvailPieces = parseInt(getVal(r, 10, String(Math.max(0, pieces - reservedPieces))), 10) || Math.max(0, pieces - reservedPieces); // Col 10: available_pieces_qty

        return {
            id: getVal(r, 0, `STK-${String(idx + 1).padStart(4, '0')}`),      // Col 0: id (PK)
            warehouse_id: getVal(r, 1, 'WH-TW-TP'),                           // Col 1: warehouse_id
            product_id: getVal(r, 2, 'PRD-0101-01'),                          // Col 2: product_id
            batch_no: getVal(r, 3, ''),                                       // Col 3: batch_no
            expiry_date: getVal(r, 4, ''),                                    // Col 4: expiry_date
            quantity: qty,                                                    // Col 5: quantity (現有整盒)
            pieces_qty: pieces,                                               // Col 6: pieces_qty (現有散裝)
            reserved_qty: reserved,                                           // Col 7: reserved_qty (整盒預扣)
            reserved_pieces_qty: reservedPieces,                               // Col 8: reserved_pieces_qty (散裝預扣)
            available_qty: calcAvail,                                         // Col 9: available_qty (可用整盒)
            available_pieces_qty: calcAvailPieces,                             // Col 10: available_pieces_qty (可用散件)
            currency_code: getVal(r, 11, 'TWD'),                              // Col 11: currency_code
            cost_price: parseFloat(getVal(r, 12, '0')) || 0,                 // Col 12: cost_price
            sv_point: parseFloat(getVal(r, 13, '0')) || 0,                   // Col 13: sv_point
            is_locked: getVal(r, 14, 'N').toUpperCase(),                      // Col 14: is_locked ('Y'/'N')
            remarks: getVal(r, 15, ''),                                       // Col 15: remarks
            created_by: getVal(r, 16, 'SYSTEM'),                              // Col 16: created_by
            created_at: getVal(r, 17, AppDate.now('full')),                     // Col 17: created_at
            modified_by: getVal(r, 18, 'SYSTEM'),                             // Col 18: modified_by
            modified_at: getVal(r, 19, AppDate.now('full'))                     // Col 19: modified_at
        };
    });
}

// ==========================================================================
// 5. 下拉選單中樞介接 (UISelectOptions)
// ==========================================================================
function getWarehouseName(whId, displayMode = 1) {
    return EntityResolver.warehouse(whId, appState.warehouses, displayMode);
}

function getProductShortName(prdId, displayMode = 1) {
    return EntityResolver.product(prdId, appState.products, displayMode);
}

function populateStockSelectOptions() {
    // 1. 頂部篩選列 - 據點倉儲（做法一：value="ALL" + allowClear）
    const rawWhs = Array.isArray(appState.warehouses) ? appState.warehouses : Object.values(appState.warehouses || {});
    const whOptions = [
        { id: 'ALL', name: '全部據點倉儲' },
        ...rawWhs.map(w => ({
            id: w.id,
            name: `${w.warehouse_name || w.name || w.id} [${w.id}]`
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterWarehouse',
        data: whOptions,
        valueKey: 'id',
        textKey: 'name',
        placeholder: '全部據點倉儲',
        selectedValue: appState.currentWhFilter || 'ALL',
        searchable: true,
        creatable: false,
        grouped: false
    });

    // 2. 頂部篩選列 - 產品品項（做法一：value="ALL" + allowClear）
    const rawPrds = Array.isArray(appState.products) ? appState.products : Object.values(appState.products || {});
    const prdOptions = [
        { code: 'ALL', name: '全部產品品項' },
        ...rawPrds.map(p => ({
            code: p.product_code || p.code || p.id,
            name: `${p.short_name || p.name} [${p.product_code || p.code || p.id}]`
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterProduct',
        data: prdOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部產品品項',
        selectedValue: appState.currentPrdFilter || 'ALL',
        searchable: true,
        creatable: false,
        grouped: false
    });

    // 3. Modal 編輯表單維持做法二（占位符 value="" + placeholder）
    UISelectOptions.warehouse.populate({
        target: '#fieldWarehouseId',
        warehouses: appState.warehouses,
        placeholder: '-- 請選擇存放據點倉儲 --',
        selectedValue: $('#fieldWarehouseId').val() || '',
        dropdownParent: '#modalStock'
    });

    UISelectOptions.product.populate({
        target: '#fieldProductId',
        products: appState.products,
        placeholder: '-- 請選擇產品品項 --',
        selectedValue: $('#fieldProductId').val() || '',
        dropdownParent: '#modalStock'
    });
}

// ==========================================================================
// 6. 介面事件綁定與視圖渲染中樞
// ==========================================================================
function getDaysToExpiry(expiryDateStr) {
    if (!expiryDateStr) return 0;
    const todayTs = AppDate.toTimestamp(AppDate.now('input'));
    const expTs = AppDate.toTimestamp(expiryDateStr);
    if (!expTs) return 0;
    const diffTime = expTs - todayTs;
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

/**
 * 計算入庫累積天數 (由 created_at 計算至今日)
 */
function getDaysInStock(createdAtStr) {
    if (!createdAtStr) return 0;
    const createdTs = AppDate.toTimestamp(createdAtStr);
    if (!createdTs) return 0;
    const todayTs = AppDate.toTimestamp(AppDate.now('input'));
    const diffTime = todayTs - createdTs;
    return Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));
}

/**
 * 選擇產品品項時，自動帶出幣別、成本單價與 SV 考核點數
 */
function onStockProductChange(productId) {
    if (!productId) return;
    const prod = appState.products[productId];
    if (!prod) return;

    const currency = prod.currency || ((prod.region === 'MY' || String(prod.code).startsWith('MY')) ? 'MYR' : 'TWD');
    $('#fieldCurrencyCode').val(currency);
    $('#fieldCurrencyCodeText').text(currency);

    if (prod.price !== undefined) {
        $('#fieldCostPrice').val(prod.price);
    }
    if (prod.sv_point !== undefined) {
        $('#fieldSvPoint').val(prod.sv_point);
    }
}

function bindUIEvents() {
    // 整盒可用量動態計算
    $('#fieldQuantity, #fieldReservedQty').on('input', function () {
        const q = parseInt($('#fieldQuantity').val(), 10) || 0;
        const r = parseInt($('#fieldReservedQty').val(), 10) || 0;
        $('#fieldAvailableQty').val(Math.max(0, AppCalc.sub(q, r)));
    });

    // 散裝可用量動態計算
    $('#fieldPiecesQty, #fieldReservedPiecesQty').on('input', function () {
        const p = parseInt($('#fieldPiecesQty').val(), 10) || 0;
        const rp = parseInt($('#fieldReservedPiecesQty').val(), 10) || 0;
        $('#fieldAvailablePiecesQty').val(Math.max(0, AppCalc.sub(p, rp)));
    });

    // 監聽 Modal 產品下拉選取：主動選取時自動同步幣別、單價與 SV
    $('#fieldProductId').off('select2:select.stockProd change.stockProd').on('select2:select.stockProd change.stockProd', function (e) {
        if (e.originalEvent || e.type === 'select2:select') {
            onStockProductChange($(this).val());
        }
    });

    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDock = UI.initResponsiveFilterDock({ keywordSelector: '#filterKeyword' });
    }

    // 4 個篩選選單變更事件：支援清除重設為 ALL
    $('#filterWarehouse, #filterProduct')
        .off('change select2:clear')
        .on('change', function () {
            appState.currentWhFilter = $('#filterWarehouse').val() || 'ALL';
            appState.currentPrdFilter = $('#filterProduct').val() || 'ALL';
            renderStockDataTable();
            if ($('#containerChartsView').hasClass('active')) {
                renderTacticalCharts();
            }
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    $('#filterExpiry, #filterStatus').on('change', function () {
        appState.currentExpiryFilter = $('#filterExpiry').val() || 'ALL';
        appState.currentStatusFilter = $('#filterStatus').val() || 'ALL';

        renderStockDataTable();
        if ($('#containerChartsView').hasClass('active')) {
            renderTacticalCharts();
        }
    });

    $('#filterKeyword').on('input', function () {
        appState.keywordFilter = ($(this).val() || '').toLowerCase().trim();
        renderStockDataTable();
        if ($('#containerChartsView').hasClass('active')) {
            renderTacticalCharts();
        }
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterWarehouse').val('ALL').trigger('change.select2');
        $('#filterProduct').val('ALL').trigger('change.select2');
        $('#filterExpiry').val('ALL');
        $('#filterStatus').val('ALL');
        $('#filterKeyword').val('');
        appState.currentWhFilter = 'ALL';
        appState.currentPrdFilter = 'ALL';
        appState.currentExpiryFilter = 'ALL';
        appState.currentStatusFilter = 'ALL';
        appState.keywordFilter = '';
        renderStockDataTable();
        if ($('#containerChartsView').hasClass('active')) {
            renderTacticalCharts();
        }
        if (filterDock) filterDock.refresh();
    });

    // 頁籤切換監聽
    $('#stockViewTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const targetId = $(e.target).attr('data-bs-target');
        if (targetId === '#containerTableView') {
            if (dataTableStockMaster) {
                requestAnimationFrame(() => dataTableStockMaster.columns.adjust().draw(false));
            }
        } else if (targetId === '#containerChartsView') {
            renderTacticalCharts();
        }
    });
}

function refreshView() {
    renderHudMetrics();
    renderStockDataTable();
    renderTacticalCharts();
    if (filterDock) filterDock.refresh();
}

function renderHudMetrics() {
    let totalQty = 0;
    let totalPieces = 0;
    let totalAvailable = 0;
    let totalAvailablePieces = 0;
    let totalReserved = 0;
    let totalReservedPieces = 0;

    appState.stocks.forEach(s => {
        totalQty = AppCalc.add(totalQty, s.quantity || 0);
        totalPieces = AppCalc.add(totalPieces, s.pieces_qty || 0);
        totalAvailable = AppCalc.add(totalAvailable, s.available_qty || 0);
        totalAvailablePieces = AppCalc.add(totalAvailablePieces, s.available_pieces_qty || 0);
        totalReserved = AppCalc.add(totalReserved, s.reserved_qty || 0);
        totalReservedPieces = AppCalc.add(totalReservedPieces, s.reserved_pieces_qty || 0);
    });

    $('#hudTotalQty').text(totalQty.toLocaleString());
    $('#hudAvailableQty').text(totalAvailable.toLocaleString());
    $('#hudReservedQty').text(totalReserved.toLocaleString());
    $('#hudTotalPieces').text(totalPieces.toLocaleString());
    $('#hudAvailablePieces').text(totalAvailablePieces.toLocaleString());
    $('#hudReservedPieces').text(totalReservedPieces.toLocaleString());
}

// ==========================================================================
// 7. DataTables 渲染：批號庫存表
// ==========================================================================
function renderStockDataTable() {
    const filtered = getFilteredStocks();
    const formatted = filtered.map(s => formatStockRow(s));

    if (dataTableStockMaster) {
        dataTableStockMaster.clear().rows.add(formatted).draw();
    } else {
        dataTableStockMaster = $('#tableStockMaster').DataTable({
            data: formatted,
            autoWidth: false,
            columns: [
                { data: 'id', width: '130px' },
                { data: 'warehouse', width: '140px' },
                { data: 'product', width: '170px' },
                { data: 'batch', width: '125px' },
                { data: 'expiry', width: '115px' },
                { data: 'quantity', className: 'text-end', width: '90px' },
                { data: 'reserved', className: 'text-end', width: '90px' },
                { data: 'available', className: 'text-end', width: '90px' },
                { data: 'cost_sv', className: 'text-end', width: '105px' },
                { data: 'status', className: 'text-center', width: '90px' },
                { data: 'actions', className: 'text-end', width: '115px', orderable: false }
            ]
        });
    }
}

function formatStockRow(s) {
    const days = getDaysToExpiry(s.expiry_date);

    let expiryColor = "bg-success text-success";
    if (days <= 30) expiryColor = "bg-danger text-danger";
    else if (days <= 90) expiryColor = "bg-warning text-warning";

    const isLocked = s.is_locked === 'Y';
    const statusBadge = UIBadges.psi.stockLock(s.is_locked);
    const currSym = (s.currency_code === 'MYR') ? 'RM ' : 'NT$ ';

    const actionButtons = `
        <div class="d-flex align-items-center justify-content-end gap-1">
            <button class="btn btn-sm btn-outline-secondary" onclick="openEditStockModal('${s.id}')" title="編輯批號">
                <i class="fa-solid fa-pen"></i>
            </button>
            <button class="btn btn-sm ${isLocked ? 'btn-outline-success' : 'btn-outline-warning'}" onclick="toggleStockLock('${s.id}')" title="${isLocked ? '解凍批號' : '凍結出庫'}">
                <i class="fa-solid ${isLocked ? 'fa-lock-open' : 'fa-lock'}"></i>
            </button>
            <button class="btn btn-sm btn-outline-danger" onclick="deleteStockItem('${s.id}')" title="刪除庫存項目">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>
    `;

    return {
        id: `<span class="text-key-monospace">${s.id}</span>`,
        warehouse: `<div class="cell-wrap"><div class="text-white">${getWarehouseName(s.warehouse_id)}</div><span class="badge badge-outline-secondary-subtle small">${s.warehouse_id}</span></div>`,
        product: `<div class="cell-wrap"><div class="fw-bold text-white">${getProductShortName(s.product_id)}</div><span class="small text-secondary">${s.product_id}</span></div>`,
        batch: `<span class="fw-bold text-primary-emphasis text-key-monospace-transparent">${s.batch_no || '--'}</span>`,
        expiry: `
            <div>
                <div>
                    <span class="fw-bold ${expiryColor.split(' ')[1]}">${days.toLocaleString()} 天</span>
                </div>
                <div>
                    <span class="text-light small">${s.expiry_date || '--'}</span>
                </div>
            </div>
        `,
        quantity: `
            <div>
                <span class="fw-bold text-white tabular-nums">${s.quantity.toLocaleString()}</span> 盒
                ${s.pieces_qty > 0 ? `<div class="text-secondary small">${s.pieces_qty.toLocaleString()} 支/條</div>` : ''}
            </div>
        `,
        reserved: `
            <div>
                <span class=" fw-bold text-warning tabular-nums">${s.reserved_qty.toLocaleString()}</span> 盒
                ${s.reserved_pieces_qty > 0 ? `<div class="text-orange small">${s.reserved_pieces_qty.toLocaleString()} 支/條</div>` : ''}
            </div>
        `,
        available: `
            <div>
                <span class="fw-bold text-success tabular-nums">${s.available_qty.toLocaleString()}</span> 盒
                ${s.available_pieces_qty > 0 ? `<div class="text-teal small">${s.available_pieces_qty.toLocaleString()} 支/條</div>` : ''}
            </div>
        `,
        cost_sv: `
            <div>
                <div class="text-price-unit">${currSym}${s.cost_price.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</div>
                <div class="text-sv-unit">${formatSV(s.sv_point, 'INTERNAL')} SV</div>
            </div>
        `,
        status: statusBadge,
        actions: actionButtons
    };
}

// ==========================================================================
// 8. 視覺化圖表渲染 (8 張戰術圖表，懸浮皆顯示精準資料與百分比)
// ==========================================================================
function renderTacticalCharts() {
    const filtered = getFilteredStocks();

    // ======================================================================
    // 區塊 A：庫存分佈與狀態結構分析 (4 張甜甜圈環形圖)
    // ======================================================================
    // 1. 據點容積佔比 (甜甜圈環形圖 + 中央 KPI 注入)
    const whTotals = {};
    let totalStockBoxes = 0;
    filtered.forEach(s => {
        const name = getWarehouseName(s.warehouse_id);
        whTotals[name] = AppCalc.add(whTotals[name] || 0, s.quantity);
        totalStockBoxes = AppCalc.add(totalStockBoxes, s.quantity);
    });

    AppChart.render('chartWarehouseShare', AppChart.createDoughnut({
        labels: Object.keys(whTotals),
        data: Object.values(whTotals),
        colors: AppChart.tokens.palette,
        unit: '盒',
        centerKpi: { label: '在庫總盒數', value: `${totalStockBoxes.toLocaleString()} 盒` }
    }));

    // 2. 產品品項分佈佔比 (甜甜圈環形圖)
    const prdTotals = {};
    filtered.forEach(s => {
        const name = getProductShortName(s.product_id);
        prdTotals[name] = AppCalc.add(prdTotals[name] || 0, s.quantity);
    });

    AppChart.render('chartProductShare', AppChart.createDoughnut({
        labels: Object.keys(prdTotals),
        data: Object.values(prdTotals),
        colors: AppChart.tokens.palette,
        unit: '盒'
    }));

    // 3. 效期狀態佔比 (甜甜圈環形圖：嚴格對齊語意色彩)
    const expTotals = { '效期充裕 (>90天)': 0, '近效期 (31-90天)': 0, '極限警示 (1-30天)': 0, '已逾期 (≤0天)': 0 };
    filtered.forEach(s => {
        if (!s.expiry_date) return;
        const days = getDaysToExpiry(s.expiry_date);
        if (days <= 0) expTotals['已逾期 (≤0天)'] = AppCalc.add(expTotals['已逾期 (≤0天)'], s.quantity);
        else if (days <= 30) expTotals['極限警示 (1-30天)'] = AppCalc.add(expTotals['極限警示 (1-30天)'], s.quantity);
        else if (days <= 90) expTotals['近效期 (31-90天)'] = AppCalc.add(expTotals['近效期 (31-90天)'], s.quantity);
        else expTotals['效期充裕 (>90天)'] = AppCalc.add(expTotals['效期充裕 (>90天)'], s.quantity);
    });

    AppChart.render('chartExpiryShare', AppChart.createDoughnut({
        labels: Object.keys(expTotals),
        data: Object.values(expTotals),
        colors: [AppChart.tokens.palette[2], AppChart.tokens.palette[3], AppChart.tokens.palette[4], AppChart.tokens.muted],
        unit: '盒'
    }));

    // 4. 管制狀態佔比 (甜甜圈環形圖 + 中央 KPI 注入)
    let normalQty = 0;
    let lockedQty = 0;
    filtered.forEach(s => {
        if (s.is_locked === 'Y') lockedQty = AppCalc.add(lockedQty, s.quantity);
        else normalQty = AppCalc.add(normalQty, s.quantity);
    });
    const totalLockCheck = AppCalc.add(normalQty, lockedQty);
    const freeRatio = totalLockCheck > 0 ? String(Math.round((normalQty / totalLockCheck) * 100)) : '100';

    AppChart.render('chartStatusShare', AppChart.createDoughnut({
        labels: ['自由流通', '凍結禁出'],
        data: [normalQty, lockedQty],
        colors: [AppChart.tokens.palette[2], AppChart.tokens.palette[4]],
        unit: '盒',
        centerKpi: { label: '自由流通率', value: `${freeRatio}%` }
    }));

    // ======================================================================
    // 區塊 B：資金水位、SV 排行與到期排程 (長條圖 / 橫條圖)
    // ======================================================================
    // 5. 據點庫存資金水位 (垂直柱狀圖)
    const whCost = {};
    filtered.forEach(s => {
        const name = getWarehouseName(s.warehouse_id);
        const itemTotalCost = AppCalc.multiply(s.quantity, s.cost_price || 0, 2);
        whCost[name] = AppCalc.add(whCost[name] || 0, itemTotalCost);
    });

    AppChart.render('chartWarehouseCost', AppChart.createBar({
        labels: Object.keys(whCost),
        data: Object.values(whCost),
        datasetLabel: '成本總值',
        colors: AppChart.tokens.palette[2],
        isHorizontal: false,
        unit: 'NT$',
        yStepInteger: false
    }));

    // 6. 現有 SV 點數池 Top 5 (水平長條圖)
    const prdSv = {};
    filtered.forEach(s => {
        const name = getProductShortName(s.product_id);
        const itemTotalSv = AppCalc.multiply(s.quantity, s.sv_point || 0, 0);
        prdSv[name] = AppCalc.add(prdSv[name] || 0, itemTotalSv);
    });
    const sortedPrd = Object.entries(prdSv).sort((a, b) => b[1] - a[1]).slice(0, 5);

    AppChart.render('chartProductSv', AppChart.createBar({
        labels: sortedPrd.map(item => item[0]),
        data: sortedPrd.map(item => item[1]),
        datasetLabel: '現有 SV',
        colors: AppChart.tokens.palette[1],
        isHorizontal: true,
        unit: 'SV',
        yStepInteger: true
    }));

    // 7. 各據點流動性：自由可用 vs. 預扣鎖定 (雙色堆疊柱狀圖)
    const whLabels = [...new Set(filtered.map(s => getWarehouseName(s.warehouse_id)))];
    const availData = whLabels.map(wh => filtered.filter(s => getWarehouseName(s.warehouse_id) === wh).reduce((sum, s) => AppCalc.add(sum, s.available_qty), 0));
    const reservedData = whLabels.map(wh => filtered.filter(s => getWarehouseName(s.warehouse_id) === wh).reduce((sum, s) => AppCalc.add(sum, s.reserved_qty), 0));

    AppChart.render('chartLiquidityStack', {
        type: 'bar',
        data: {
            labels: whLabels.length ? whLabels : ['無資料'],
            datasets: [
                {
                    label: '自由可用現貨',
                    data: availData.length ? availData : [0],
                    backgroundColor: AppChart.tokens.palette[2],
                    borderRadius: 4
                },
                {
                    label: '代領預扣鎖定',
                    data: reservedData.length ? reservedData : [0],
                    backgroundColor: AppChart.tokens.palette[3],
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                x: {
                    stacked: true,
                    ticks: { color: AppChart.tokens.text, font: { size: 12 } },
                    grid: { display: false }
                },
                y: {
                    stacked: true,
                    beginAtZero: true,
                    ticks: {
                        stepSize: 1,
                        precision: 0,
                        color: AppChart.tokens.text,
                        font: { size: 12 },
                        callback: v => `${Number(v).toLocaleString()} 盒`
                    },
                    grid: { color: AppChart.tokens.grid }
                }
            },
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { color: AppChart.tokens.text, font: { size: 12 }, boxWidth: 10 }
                },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${ctx.dataset.label}：${Number(ctx.parsed.y || 0).toLocaleString()} 盒`
                    }
                }
            }
        }
    });

    // 8. 未來月份到期排程 (垂直柱狀圖)
    const monthTotals = {};
    filtered.forEach(s => {
        if (!s.expiry_date) return;
        const ym = s.expiry_date.substring(0, 7);
        monthTotals[ym] = AppCalc.add(monthTotals[ym] || 0, s.quantity);
    });
    const sortedMonths = Object.keys(monthTotals).sort().slice(0, 6);

    AppChart.render('chartMonthlyExpiry', AppChart.createBar({
        labels: sortedMonths.length ? sortedMonths : ['無到期資料'],
        data: sortedMonths.length ? sortedMonths.map(m => monthTotals[m]) : [0],
        datasetLabel: '到期盒數',
        colors: AppChart.tokens.palette[4],
        isHorizontal: false,
        unit: '盒',
        yStepInteger: true
    }));

    // ======================================================================
    // 區塊 C：在庫天數 vs. 剩餘效期倒數分佈 (笛卡爾坐標散佈圖)
    // ======================================================================
    const scatterPoints = filtered.map(s => {
        const daysInStock = getDaysInStock(s.created_at);
        const daysToExpiry = getDaysToExpiry(s.expiry_date);
        const prdName = getProductShortName(s.product_id);
        const whName = getWarehouseName(s.warehouse_id);

        // 戰術判定：落入右下高危象限 (在庫 >= 60 天且剩餘效期 <= 90 天) 或極危 (效期 <= 30 天)
        const isDangerZone = (daysInStock >= 60 && daysToExpiry <= 90) || daysToExpiry <= 30;
        const isWarningZone = daysToExpiry <= 90 && !isDangerZone;

        let pointColor = AppChart.tokens.palette[1]; // 常態：天藍色
        if (isDangerZone) {
            pointColor = AppChart.tokens.palette[4]; // 高危出清標的：緋紅色
        } else if (isWarningZone) {
            pointColor = AppChart.tokens.palette[3]; // 警戒標的：琥珀黃
        }

        return {
            x: daysInStock,
            y: daysToExpiry,
            name: `${prdName} [${s.batch_no || s.id}] (${whName} 存量: ${s.quantity} 盒)`,
            color: pointColor
        };
    });

    AppChart.render('chartStockAgingScatter', AppChart.createScatter({
        datasets: [{
            label: '批號效期分佈',
            data: scatterPoints,
            color: AppChart.tokens.palette[1]
        }],
        xTitle: '在庫累積天數',
        yTitle: '距離過期剩餘天數',
        xUnit: '天',
        yUnit: '天'
    }));
}

// ==========================================================================
// 9. 表單 CRUD 操作 (嚴格依據表 302 欄位順序 0～19 封裝)
// ==========================================================================
function openAddStockModal() {
    $('#modalStockLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增庫存批號');
    $('#formMode').val('add');
    $('#formStock')[0].reset();

    $('#fieldId').prop('readonly', true).val(generateStockId());
    populateStockSelectOptions();

    $('#fieldBatchNo').val('');
    $('#fieldExpiryDate').val('');
    $('#fieldQuantity').val(0);
    $('#fieldPiecesQty').val(0);
    $('#fieldReservedQty').val(0);
    $('#fieldReservedPiecesQty').val(0);
    $('#fieldAvailableQty').val(0);
    $('#fieldAvailablePiecesQty').val(0);
    $('#fieldCurrencyCode').val('TWD');
    $('#fieldCurrencyCodeText').text('TWD');
    $('#fieldCostPrice').val(0);
    $('#fieldSvPoint').val(0);
    $('#fieldRemarks').val('');
    $('#fieldIsLocked').prop('checked', false);
    $('#fieldCreatedAt').val('');
    $('#fieldCreatedBy').val('');

    new bootstrap.Modal(document.getElementById('modalStock')).show();
}

function openEditStockModal(stockId) {
    const s = appState.stocks.find(item => item.id === stockId);
    if (!s) return;

    $('#modalStockLabel').html('<i class="fa-solid fa-pen text-primary me-1"></i>編輯庫存批號');
    $('#formMode').val('edit');
    $('#fieldId').prop('readonly', true).val(s.id);
    $('#fieldBatchNo').val(s.batch_no);
    $('#fieldExpiryDate').val(AppDate.toInput(s.expiry_date));
    $('#fieldQuantity').val(s.quantity);
    $('#fieldPiecesQty').val(s.pieces_qty || 0);
    $('#fieldReservedQty').val(s.reserved_qty);
    $('#fieldReservedPiecesQty').val(s.reserved_pieces_qty || 0);
    $('#fieldAvailableQty').val(s.available_qty);
    $('#fieldAvailablePiecesQty').val(s.available_pieces_qty || 0);

    const curr = s.currency_code || 'TWD';
    $('#fieldCurrencyCode').val(curr);
    $('#fieldCurrencyCodeText').text(curr);
    $('#fieldCostPrice').val(s.cost_price);
    $('#fieldSvPoint').val(s.sv_point);
    $('#fieldRemarks').val(s.remarks);
    $('#fieldIsLocked').prop('checked', s.is_locked === 'Y');
    $('#fieldCreatedAt').val(s.created_at);
    $('#fieldCreatedBy').val(s.created_by);

    populateStockSelectOptions();
    $('#fieldWarehouseId').val(s.warehouse_id).trigger('change');
    $('#fieldProductId').val(s.product_id).trigger('change');

    new bootstrap.Modal(document.getElementById('modalStock')).show();
}

async function saveStockItem() {
    const mode = $('#formMode').val();
    const id = $('#fieldId').val().trim();
    const wh = $('#fieldWarehouseId').val();
    const prd = $('#fieldProductId').val();
    const batch = $('#fieldBatchNo').val().trim();
    const exp = $('#fieldExpiryDate').val();
    const qty = parseInt($('#fieldQuantity').val(), 10) || 0;
    const pieces = parseInt($('#fieldPiecesQty').val(), 10) || 0;
    const reserved = parseInt($('#fieldReservedQty').val(), 10) || 0;
    const reservedPieces = parseInt($('#fieldReservedPiecesQty').val(), 10) || 0;
    const avail = Math.max(0, qty - reserved);
    const availPieces = Math.max(0, pieces - reservedPieces);
    const curr = $('#fieldCurrencyCode').val() || 'TWD';
    const cost = parseFloat($('#fieldCostPrice').val()) || 0;
    const sv = parseFloat($('#fieldSvPoint').val()) || 0;
    const isLocked = $('#fieldIsLocked').is(':checked') ? 'Y' : 'N';
    const remarks = $('#fieldRemarks').val().trim();

    if (!id) return AppToast.warning("庫存唯一代號不可為空！");
    if (!wh) {
        AppToast.warning("請選擇「存放據點倉儲」！");
        $('#fieldWarehouseId').select2('open');
        return;
    }
    if (!prd) {
        AppToast.warning("請選擇「產品品項 SKU」！");
        $('#fieldProductId').select2('open');
        return;
    }
    if (!batch) {
        AppToast.warning("請填寫「官方生產批號」！");
        $('#fieldBatchNo').focus();
        return;
    }
    if (!exp) {
        AppToast.warning("請選擇「有效截止日期」！");
        $('#fieldExpiryDate').focus();
        return;
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.stocks.find(item => item.id === id);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;
    const expVal = AppDate.toSheet($('#fieldExpiryDate').val());

    // 表 302: psi_stocks 嚴格 20 欄實體物理順序 (Index 0 ~ 19)
    const rowDataArray = [
        id,                  // Col 0: id
        wh,                  // Col 1: warehouse_id
        prd,                 // Col 2: product_id
        batch,               // Col 3: batch_no
        expVal,              // Col 4: expiry_date
        qty,                 // Col 5: quantity
        pieces,              // Col 6: pieces_qty
        reserved,            // Col 7: reserved_qty
        reservedPieces,      // Col 8: reserved_pieces_qty
        avail,               // Col 9: available_qty
        availPieces,         // Col 10: available_pieces_qty
        curr,                // Col 11: currency_code
        cost,                // Col 12: cost_price
        sv,                  // Col 13: sv_point
        isLocked,            // Col 14: is_locked
        remarks,             // Col 15: remarks
        createdBy,           // Col 16: created_by
        createdAt,           // Col 17: created_at
        currentUser,         // Col 18: modified_by
        nowStr               // Col 19: modified_at
    ];

    const updatedObj = {
        id, warehouse_id: wh, product_id: prd, batch_no: batch, expiry_date: expVal,
        quantity: qty, pieces_qty: pieces, reserved_qty: reserved, reserved_pieces_qty: reservedPieces,
        available_qty: avail, available_pieces_qty: availPieces, currency_code: curr,
        cost_price: cost, sv_point: sv, is_locked: isLocked, remarks,
        created_by: createdBy, created_at: createdAt, modified_by: currentUser, modified_at: nowStr
    };

    const $btn =$('button[onclick="saveStockItem()"]');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.STOCKS, id, rowDataArray, GAS_DEPLOY_ID.PSI);
            appState.stocks.unshift(updatedObj);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, id, rowDataArray, GAS_DEPLOY_ID.PSI);
            const idx = appState.stocks.findIndex(item => item.id === id);
            if (idx !== -1) appState.stocks[idx] = updatedObj;
        }

        const modalEl = document.getElementById('modalStock');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        refreshView();
        AppToast.success(`庫存批號【${id}】雙軌資料儲存成功！`);
    } catch (err) {
        AppToast.error("庫存批號儲存失敗: " + err.message);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

async function toggleStockLock(stockId) {
    const s = appState.stocks.find(item => item.id === stockId);
    if (!s) return;

    const newLock = s.is_locked === 'Y' ? 'N' : 'Y';
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');

    const rowDataArray = [
        s.id, s.warehouse_id, s.product_id, s.batch_no, s.expiry_date,
        s.quantity, s.pieces_qty || 0, s.reserved_qty || 0, s.reserved_pieces_qty || 0,
        s.available_qty || 0, s.available_pieces_qty || 0, s.currency_code || 'TWD',
        s.cost_price || 0, s.sv_point || 0, newLock, s.remarks || '',
        s.created_by, s.created_at, currentUser, nowStr
    ];

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, stockId, rowDataArray, GAS_DEPLOY_ID.PSI);
        s.is_locked = newLock;
        s.modified_by = currentUser;
        s.modified_at = nowStr;

        refreshView();
        AppToast.success(`批號【${stockId}】已變更為【${newLock === 'Y' ? '凍結出庫' : '自由流通'}】`);
    } catch (err) {
        AppToast.error("鎖定狀態更新失敗: " + err.message);
    }
}

async function deleteStockItem(stockId) {
    const confirmed = await AppDialog.confirm(`確定要自 Google 試算表中永久刪除批號庫存【${stockId}】嗎？`, {
        title: '刪除庫存批號確認',
        confirmText: '確定刪除',
        confirmClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.STOCKS, stockId, GAS_DEPLOY_ID.PSI);
        appState.stocks = appState.stocks.filter(item => item.id !== stockId);

        refreshView();
        AppToast.success(`批號【${stockId}】已自雲端試算表刪除！`);
    } catch (err) {
        AppToast.error("刪除失敗: " + err.message);
    }
}
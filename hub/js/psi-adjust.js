// ==========================================================================
// 1. 系統組態與 4 大試算表來源定義
// ==========================================================================
const SPREADSHEET_ID = {
    PSI: APP_CONFIG.SHEETS.PSI,
    ORG: APP_CONFIG.SHEETS.ORG,
    PSN: APP_CONFIG.SHEETS.PSN,
    PRD: APP_CONFIG.SHEETS.PRD,
    CRM: APP_CONFIG.SHEETS.CRM
};

const GAS_DEPLOY_ID = {
    PSI: APP_CONFIG.GAS.PSI
};

const SHEET_NAMES = {
    WAREHOUSES: APP_CONFIG.SHEET_NAMES.PSI.WAREHOUSES,
    ADJUSTMENTS: APP_CONFIG.SHEET_NAMES.PSI.ADJUSTMENTS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS,
    STOCKS: APP_CONFIG.SHEET_NAMES.PSI.STOCKS
};

// 系統資料狀態庫
let appState = {
    adjustments: [],
    warehouses: [],
    persons: [],
    partners: [],
    products: [],
    customers: [],
    stocks: [],
    filters: {
        startDate: '',
        endDate: '',
        fromWh: 'ALL',
        toWh: 'ALL',
        productId: 'ALL',
        operatorId: 'ALL',
        keyword: ''
    }
};

let dataTableAdjustments = null;
let dataTableTransfers = null;
let filterDock = null;
let isInitialized = false;

// ==========================================================================
// 2. 輔助工具函式與原裝/散裝判定
// ==========================================================================
/**
 * 原裝/整件計量單位動態判定引擎
 */
function isMasterPackUnit(salesUnit, productId, officialProductCode) {
    if (!salesUnit) return true;
    const targetCode = productId || officialProductCode;
    const prod = appState.products.find(p => p.product_code === targetCode || p.official_product_code === targetCode);

    if (prod && prod.base_unit) {
        return salesUnit.trim() === prod.base_unit.trim();
    }
    return ['盒', '組', '箱', '罐', '袋', '套', '包'].includes(salesUnit.trim());
}

/**
 * 自動生成定長 17 碼標準庫存主鍵 (STK-YYYYMMDD-XXXX)
 */
function generateNextStockId(targetDateStr) {
    const cleanDate = targetDateStr ? AppDate.toClean8(targetDateStr) : AppDate.toClean8();
    const prefix = `STK-${cleanDate}-`;
    const todayMatches = appState.stocks.filter(s => s.id && s.id.startsWith(prefix));

    let maxSeq = 0;
    todayMatches.forEach(s => {
        const parts = s.id.split('-');
        if (parts.length === 3) {
            const seq = parseInt(parts[2], 10);
            if (!isNaN(seq) && seq > maxSeq) {
                maxSeq = seq;
            }
        }
    });

    const nextSeq = String(maxSeq + 1).padStart(4, '0');
    return `${prefix}${nextSeq}`;
}

/**
 * 依據表 302 (psi_stocks) 全 20 欄實體結構格式化陣列
 */
function formatStockRowData(s) {
    return [
        s.id,
        s.warehouse_id,
        s.product_id,
        s.batch_no,
        s.expiry_date,
        parseInt(s.quantity, 10) || 0,
        parseInt(s.pieces_qty, 10) || 0,
        parseInt(s.reserved_qty, 10) || 0,
        parseInt(s.reserved_pieces_qty, 10) || 0,
        parseInt(s.available_qty, 10) || 0,
        parseInt(s.available_pieces_qty, 10) || 0,
        s.currency_code || 'TWD',
        parseFloat(s.cost_price) || 0,
        parseFloat(s.sv_point) || 0,
        s.is_locked || 'N',
        s.remarks || '',
        s.created_by || 'SYSTEM',
        s.created_at || AppDate.now('full'),
        s.modified_by || 'SYSTEM',
        s.modified_at || AppDate.now('full')
    ];
}

/**
 * 取得符合當前 6 大全域篩選條件之單據資料集
 */
function getFilteredAdjustments() {
    return appState.adjustments.filter(item => {
        const f = appState.filters;

        const itemDateIso = AppDate.toInput(item.adj_date);
        if (f.startDate && itemDateIso && itemDateIso < f.startDate) return false;
        if (f.endDate && itemDateIso && itemDateIso > f.endDate) return false;
        if (f.fromWh && f.fromWh !== 'ALL' && item.from_warehouse_id !== f.fromWh) return false;
        if (f.toWh && f.toWh !== 'ALL' && item.to_warehouse_id !== f.toWh) return false;
        if (f.productId && f.productId !== 'ALL') {
            const isMatch = (item.product_id === f.productId) || (item.official_product_code === f.productId);
            if (!isMatch) return false;
        }
        if (f.operatorId && f.operatorId !== 'ALL' && item.operator_partner_id !== f.operatorId) return false;
        if (f.keyword) {
            const fromWhName = EntityResolver.warehouse(item.from_warehouse_id, appState.warehouses, 1);
            const toWhName = item.to_warehouse_id ? EntityResolver.warehouse(item.to_warehouse_id, appState.warehouses, 1) : '';
            const operatorName = EntityResolver.partner(item.operator_partner_id, appState.partners, appState.persons, 1);
            const hay = `${item.id} ${item.adj_type || ''} ${item.product_name_snaps || ''} ${item.official_product_code || ''} ${item.batch_no || ''} ${fromWhName} ${toWhName} ${operatorName} ${item.reason_desc || ''}`.toLowerCase();
            if (!hay.includes(f.keyword)) return false;
        }

        return true;
    });
}

// ==========================================================================
// 3. 盤點調撥 7 大異動業務提示與在庫即時反饋
// ==========================================================================
function renderAdjTypeHint(type) {
    const $container = $('#adjTypeRuleFeedback').empty();

    const ruleConfigs = {
        '跨倉調撥': {
            icon: 'fa-solid fa-truck-ramp-box',
            badgeClass: 'alert-info',
            text: '來源倉扣庫、目的倉增庫。<br>雙倉不可相同且數量不可超過現有可用存量。'
        },
        '盤盈': {
            icon: 'fa-solid fa-chart-line',
            badgeClass: 'alert-success',
            text: '實盤多於帳面，調增庫存現貨。<br>調整數量必須大於 0。'
        },
        '盤虧': {
            icon: 'fa-solid fa-arrow-trend-down',
            badgeClass: 'alert-danger',
            text: '實盤短少除帳，自庫存扣減。<br>扣減數量不可超過現有存量。'
        },
        '破損過期': {
            icon: 'fa-solid fa-triangle-exclamation',
            badgeClass: 'alert-accent',
            text: '包裝破損滲漏或過期除帳。<br>數量不可超過現有存量。'
        },
        '自用消耗': {
            icon: 'fa-solid fa-mug-hot',
            badgeClass: 'alert-warning',
            text: '雙領導核心自用免稅除帳。<br>數量不可超過現有存量。'
        },
        '試用發放': {
            icon: 'fa-solid fa-gift',
            badgeClass: 'alert-primary',
            text: '試用品體驗發放（必須指派 CRM 客戶追蹤轉化）。<br>數量不可超過現有存量。'
        },
        '拆盒解封': {
            icon: 'fa-solid fa-boxes-packing',
            badgeClass: 'alert-secondary',
            text: '整盒解封為散件現貨（整盒 -N，散件 +N*規格）。<br>必須以官方密封原裝盒為對象。'
        }
    };

    const config = ruleConfigs[type] || ruleConfigs['自用消耗'];
    $container.html(`
        <div class="alert ${config.badgeClass} py-1 px-2 mb-0 small d-flex align-items-center gap-1">
            <i class="${config.icon} me-1"></i>
            <div>${config.text}</div>
        </div>
    `);
}

/**
 * 調出倉在庫可用量即時動態比對反饋 (雙軌計量)
 */
function updateAdjustStockFeedback() {
    const prodCode = $('#fieldProductId').val();
    const whId = $('#fieldFromWarehouseId').val();
    const adjType = $('#fieldAdjType').val();
    const packMode = $('input[name="modalPackMode"]:checked').val() || 'BOX';
    const qty = parseInt($('#fieldQuantity').val(), 10) || 0;
    const reqQty = Math.abs(qty);

    let $fb = $('#adjStockFeedback');
    if (!$fb.length) {
        $fb = $('<div id="adjStockFeedback" class="small mt-1"></div>');
        $('#fieldProductId').closest('.col-12').append($fb);
    }
    $fb.empty();

    if (!prodCode || !whId) return;

    const prod = appState.products.find(p => p.product_code === prodCode || p.official_product_code === prodCode);
    const baseUnit = prod ? (prod.base_unit || '盒') : '盒';
    const subUnit = prod ? (prod.sub_unit || '件') : '件';

    // 依據表 302 最新 20 欄架構提取可用存量
    const matchedStocks = appState.stocks.filter(s => s.product_id === prodCode && s.warehouse_id === whId);
    const availBoxes = matchedStocks.reduce((sum, s) => sum + (s.available_qty !== undefined ? (parseInt(s.available_qty, 10) || 0) : (parseInt(s.quantity, 10) || 0)), 0);
    const availPieces = matchedStocks.reduce((sum, s) => sum + (s.available_pieces_qty !== undefined ? (parseInt(s.available_pieces_qty, 10) || 0) : (parseInt(s.pieces_qty, 10) || 0)), 0);

    $('#fieldProductId').data('avail-boxes', availBoxes).data('avail-pieces', availPieces);

    if (adjType === '盤盈') {
        $fb.html(`<span class="text-info"><i class="fa-solid fa-circle-info me-1"></i>目前來源倉在庫：${availBoxes} ${baseUnit} / ${availPieces} ${subUnit}（盤盈將調增現貨）</span>`);
        return;
    }

    if (packMode === 'BOX') {
        if (availBoxes <= 0) {
            $fb.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-circle-xmark me-1"></i>來源倉無整${baseUnit}現貨 (可用: 0 ${baseUnit})！</span>`);
        } else if (reqQty > availBoxes) {
            $fb.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-triangle-exclamation me-1"></i>異動量 (${reqQty} ${baseUnit}) 超出可用量 (${availBoxes} ${baseUnit})！</span>`);
        } else {
            $fb.html(`<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i>來源倉現貨充裕 (可用: ${availBoxes} ${baseUnit})</span>`);
        }
    } else {
        if (availPieces <= 0) {
            $fb.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-circle-xmark me-1"></i>來源倉無散裝現貨 (可用: 0 ${subUnit})！</span>`);
        } else if (reqQty > availPieces) {
            $fb.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-triangle-exclamation me-1"></i>散件扣減量 (${reqQty} ${subUnit}) 超出可用散件 (${availPieces} ${subUnit})！</span>`);
        } else {
            $fb.html(`<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i>散裝現貨充足 (可用: ${availPieces} ${subUnit})</span>`);
        }
    }
}

// ==========================================================================
// 4. 生命週期與多表資料讀取引擎
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.PSI);
    }
    await initAdjustApp();
});

async function initAdjustApp() {
    if (isInitialized) return;
    isInitialized = true;

    bindUIEvents();
    await fetchGoogleSheetsData();
}

async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');

    try {
        const [rawWarehouses, rawAdjustments, rawPersons, rawPartners, rawProducts, rawCustomers, rawStocks] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSI, SHEET_NAMES.WAREHOUSES).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSI, SHEET_NAMES.ADJUSTMENTS).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSI, SHEET_NAMES.STOCKS).catch(err => { console.warn('[psi-adjust] 雲端資料讀取失敗:', err); return []; })
        ]);

        parseAllData({
            rawWarehouses,
            rawAdjustments,
            rawPersons,
            rawPartners,
            rawProducts,
            rawCustomers,
            rawStocks
        });
        refreshAllViews();
        $('#hudSyncTime').text(AppDate.now('full'));

        AppToast.success(`4 大試算表連動同步完成 (${appState.adjustments.length} 筆盤點調撥紀錄，${appState.stocks.length} 筆在庫存量)`);
    } catch (err) {
        console.error("試算表同步異常:", err);
        AppToast.error("部分試算表連線失敗，請檢查 4 大試算表共用設定");
    } finally {
        AppLoading.hide();
    }
}

function parseAllData(data) {
    // 1. 據點倉儲 (表 301)
    appState.warehouses = (data.rawWarehouses || []).map(r => ({
        id: getVal(r, 0),
        warehouse_name: getVal(r, 1),
        warehouse_type: getVal(r, 2, 'OFFICIAL_CENTER')
    })).filter(w => w.id !== '');

    // 2. 個人主檔 (表 201)
    appState.persons = (data.rawPersons || []).map(r => ({
        person_id: getVal(r, 0),
        name_zh: getVal(r, 1),
        name_en: getVal(r, 2),
        preferred_name: getVal(r, 3),
        display_name: getVal(r, 4)
    })).filter(p => p.person_id !== '');

    // 3. 夥伴主檔 (表 202)
    appState.partners = (data.rawPartners || []).map(r => ({
        partner_id: getVal(r, 0),
        person_id: getVal(r, 1),
        member_no: getVal(r, 2),
        leader_title: getVal(r, 3)
    })).filter(p => p.partner_id !== '');

    // 4. 客戶主檔 (表 401)
    appState.customers = (data.rawCustomers || []).map(r => ({
        customer_id: getVal(r, 0),
        person_id: getVal(r, 1),
        customer_type: getVal(r, 2, 'RETAIL')
    })).filter(c => c.customer_id !== '');

    // 5. 產品主檔 (表 101)
    appState.products = (data.rawProducts || []).map(r => {
        const isNewSchema = r.length >= 19;
        return {
            product_code: getVal(r, 0),
            region_code: getVal(r, 1, 'TW'),
            base_code: getVal(r, 2, ''),
            official_product_code: getVal(r, 0),
            name: getVal(r, 3, '未命名產品'),
            short_name: getVal(r, 4, ''),
            package_spec: getVal(r, 9, ''),
            piece_spec: getVal(r, 10, ''),
            base_unit: getVal(r, 12, '盒'),
            sub_unit: getVal(r, 13, ''),
            pieces_per_box: parseInt(getVal(r, 14, '1'), 10) || 1,
            allow_decant: getVal(r, 15, 'Y').toUpperCase() === 'N' ? 'N' : 'Y',
            price: isNewSchema ? (parseFloat(getVal(r, 16, '0')) || 0) : (parseFloat(getVal(r, 11, '0')) || 0),
            currency: isNewSchema ? getVal(r, 17, 'TWD') : getVal(r, 12, 'TWD'),
            sv_point: isNewSchema ? (parseFloat(getVal(r, 18, '0')) || 0) : (parseFloat(getVal(r, 13, '0')) || 0)
        };
    }).filter(p => p.product_code !== '');

    // 6. 庫存主檔 (表 302: psi_stocks，升級對齊最新 20 欄物理結構)
    appState.stocks = (data.rawStocks || []).map(r => {
        const qty = parseInt(getVal(r, 5, '0'), 10) || 0;
        const pieces = parseInt(getVal(r, 6, '0'), 10) || 0;
        const resQty = parseInt(getVal(r, 7, '0'), 10) || 0;
        const resPieces = parseInt(getVal(r, 8, '0'), 10) || 0;
        const availQty = parseInt(getVal(r, 9, String(Math.max(0, qty - resQty))), 10) || Math.max(0, qty - resQty);
        const availPieces = parseInt(getVal(r, 10, String(Math.max(0, pieces - resPieces))), 10) || Math.max(0, pieces - resPieces);

        return {
            id: getVal(r, 0),
            warehouse_id: getVal(r, 1),
            product_id: getVal(r, 2),
            batch_no: getVal(r, 3),
            expiry_date: getVal(r, 4),
            quantity: qty,
            pieces_qty: pieces,
            reserved_qty: resQty,
            reserved_pieces_qty: resPieces,
            available_qty: availQty,
            available_pieces_qty: availPieces,
            currency_code: getVal(r, 11, 'TWD'),
            cost_price: parseFloat(getVal(r, 12, '0')) || 0,
            sv_point: parseFloat(getVal(r, 13, '0')) || 0,
            is_locked: getVal(r, 14, 'N'),
            remarks: getVal(r, 15, ''),
            created_by: getVal(r, 16, 'SYSTEM'),
            created_at: getVal(r, 17, ''),
            modified_by: getVal(r, 18, 'SYSTEM'),
            modified_at: getVal(r, 19, '')
        };
    }).filter(s => s.id !== '');

    // 7. 盤點調撥 (表 307: psi_adjustments, 0~24 實體欄位順序)
    appState.adjustments = (data.rawAdjustments || []).map(r => {
        const qty = parseInt(getVal(r, 11, '0'), 10) || 0;
        const unitCost = parseFloat(getVal(r, 13, '0')) || 0;
        const rawTotalCost = getVal(r, 14);
        const totalCost = (rawTotalCost !== '') ? (parseFloat(rawTotalCost) || 0) : AppCalc.multiply(Math.abs(qty), unitCost, 2);

        const unitSv = parseFloat(getVal(r, 15, '0')) || 0;
        const rawTotalSv = getVal(r, 16);
        const totalSv = (rawTotalSv !== '') ? (parseFloat(rawTotalSv) || 0) : AppCalc.multiply(Math.abs(qty), unitSv, 2);

        return {
            id: getVal(r, 0),
            adj_type: getVal(r, 1, '跨倉調撥'),
            from_warehouse_id: getVal(r, 2),
            to_warehouse_id: getVal(r, 3),
            official_product_code: getVal(r, 4),
            product_name_snaps: getVal(r, 5),
            product_id: getVal(r, 6),
            stock_id: getVal(r, 7),
            batch_no: getVal(r, 8),
            expiry_date: getVal(r, 9),
            adj_unit: getVal(r, 10, '盒'),
            quantity: qty,
            currency_code: getVal(r, 12, 'TWD'),
            unit_cost: unitCost,
            total_cost: totalCost,
            unit_sv: unitSv,
            total_sv: totalSv,
            target_prospect_id: getVal(r, 17),
            operator_partner_id: getVal(r, 18),
            adj_date: getVal(r, 19),
            reason_desc: getVal(r, 20),
            created_by: getVal(r, 21, 'SYSTEM'),
            created_at: getVal(r, 22),
            modified_by: getVal(r, 23, 'SYSTEM'),
            modified_at: getVal(r, 24)
        };
    }).filter(a => a.id !== '');
}

// ==========================================================================
// 5. 核心庫存連動寫入引擎 (表 302 psi_stocks 即時同步)
// ==========================================================================
/**
 * 將盤點調撥單據實體套用至庫存主檔 (支援逆向回復 isReversal)
 */
async function syncAdjustmentToStocks(adj, isReversal = false) {
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const isBox = isMasterPackUnit(adj.adj_unit, adj.product_id, adj.official_product_code);
    const absQty = Math.abs(adj.quantity);
    const prod = appState.products.find(p => p.product_code === adj.product_id || p.official_product_code === adj.product_id);
    const piecesPerBox = prod ? (parseInt(prod.pieces_per_box, 10) || 1) : 1;

    // === 業務場景 1：拆盒解封 ===
    if (adj.adj_type === '拆盒解封') {
        let stock = appState.stocks.find(s => s.id === adj.stock_id);
        if (!stock) {
            stock = appState.stocks.find(s => s.warehouse_id === adj.from_warehouse_id && s.product_id === adj.product_id && s.batch_no === adj.batch_no);
        }
        if (!stock) throw new Error(`找不到欲拆盒解封之庫存批號實體【${adj.stock_id || adj.product_id}】！`);

        const piecesGained = AppCalc.multiply(absQty, piecesPerBox, 0);

        if (!isReversal) {
            const availBoxes = Math.max(0, AppCalc.sub(stock.quantity, stock.reserved_qty || 0));
            if (availBoxes < absQty) {
                throw new Error(`可用整盒不足：批號【${stock.batch_no}】僅剩 ${availBoxes} 盒可用，無法拆盒 ${absQty} 盒！`);
            }
            stock.quantity = AppCalc.sub(stock.quantity, absQty);
            stock.pieces_qty = AppCalc.add(stock.pieces_qty, piecesGained);
        } else {
            const availPieces = Math.max(0, AppCalc.sub(stock.pieces_qty, stock.reserved_pieces_qty || 0));
            if (availPieces < piecesGained) {
                throw new Error(`散裝庫存不足：批號【${stock.batch_no}】僅剩 ${availPieces} 散件可用，無法回復拆盒 ${piecesGained} 散件！`);
            }
            stock.quantity = AppCalc.add(stock.quantity, absQty);
            stock.pieces_qty = AppCalc.sub(stock.pieces_qty, piecesGained);
        }

        stock.available_qty = Math.max(0, stock.quantity - (stock.reserved_qty || 0));
        stock.available_pieces_qty = Math.max(0, stock.pieces_qty - (stock.reserved_pieces_qty || 0));
        stock.modified_by = currentUser;
        stock.modified_at = nowStr;

        await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, stock.id, formatStockRowData(stock), GAS_DEPLOY_ID.PSI);
        return;
    }

    // === 業務場景 2：跨倉調撥 ===
    if (adj.adj_type === '跨倉調撥') {
        // 1. 調出倉扣減 (From Warehouse)
        let fromStock = appState.stocks.find(s => s.id === adj.stock_id) ||
                        appState.stocks.find(s => s.warehouse_id === adj.from_warehouse_id && s.product_id === adj.product_id && s.batch_no === adj.batch_no);

        if (fromStock) {
            if (!isReversal) {
                const availBoxes = Math.max(0, AppCalc.sub(fromStock.quantity, fromStock.reserved_qty || 0));
                const availPieces = Math.max(0, AppCalc.sub(fromStock.pieces_qty, fromStock.reserved_pieces_qty || 0));
                if (isBox && availBoxes < absQty) {
                    throw new Error(`調出倉可用整盒不足：批號【${fromStock.batch_no}】僅剩 ${availBoxes} 盒可用，無法調撥 ${absQty} 盒！`);
                }
                if (!isBox && availPieces < absQty) {
                    throw new Error(`調出倉可用散裝不足：批號【${fromStock.batch_no}】僅剩 ${availPieces} 散件可用，無法調撥 ${absQty} 散件！`);
                }
            }
            if (isBox) {
                fromStock.quantity = !isReversal ? AppCalc.sub(fromStock.quantity, absQty) : AppCalc.add(fromStock.quantity, absQty);
            } else {
                fromStock.pieces_qty = !isReversal ? AppCalc.sub(fromStock.pieces_qty, absQty) : AppCalc.add(fromStock.pieces_qty, absQty);
            }
            fromStock.available_qty = Math.max(0, fromStock.quantity - (fromStock.reserved_qty || 0));
            fromStock.available_pieces_qty = Math.max(0, fromStock.pieces_qty - (fromStock.reserved_pieces_qty || 0));
            fromStock.modified_by = currentUser;
            fromStock.modified_at = nowStr;

            await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, fromStock.id, formatStockRowData(fromStock), GAS_DEPLOY_ID.PSI);
        }

        // 2. 調入倉增補 (To Warehouse)
        let toStock = appState.stocks.find(s => s.warehouse_id === adj.to_warehouse_id && s.product_id === adj.product_id && s.batch_no === adj.batch_no);

        if (toStock) {
            if (isBox) {
                toStock.quantity = !isReversal ? AppCalc.add(toStock.quantity, absQty) : AppCalc.sub(toStock.quantity, absQty);
            } else {
                toStock.pieces_qty = !isReversal ? AppCalc.add(toStock.pieces_qty, absQty) : AppCalc.sub(toStock.pieces_qty, absQty);
            }
            toStock.available_qty = Math.max(0, toStock.quantity - (toStock.reserved_qty || 0));
            toStock.available_pieces_qty = Math.max(0, toStock.pieces_qty - (toStock.reserved_pieces_qty || 0));
            toStock.modified_by = currentUser;
            toStock.modified_at = nowStr;

            await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, toStock.id, formatStockRowData(toStock), GAS_DEPLOY_ID.PSI);
        } else if (!isReversal) {
            const boxEquivalentCost = (!isBox && piecesPerBox > 1)
                ? AppCalc.multiply(adj.unit_cost, piecesPerBox, 2)
                : (adj.unit_cost || 0);
            const boxEquivalentSv = (!isBox && piecesPerBox > 1)
                ? AppCalc.multiply(adj.unit_sv, piecesPerBox, 2)
                : (adj.unit_sv || 0);
            const newStockId = generateNextStockId(adj.adj_date);
            const newStockObj = {
                id: newStockId,
                warehouse_id: adj.to_warehouse_id,
                product_id: adj.product_id,
                batch_no: adj.batch_no || `LOT${AppDate.toClean6(adj.adj_date)}A`,
                expiry_date: adj.expiry_date || AppDate.toSheet(AppDate.addYears(new Date(), 2)),
                quantity: isBox ? absQty : 0,
                pieces_qty: !isBox ? absQty : 0,
                reserved_qty: 0,
                reserved_pieces_qty: 0,
                available_qty: isBox ? absQty : 0,
                available_pieces_qty: !isBox ? absQty : 0,
                currency_code: adj.currency_code || 'TWD',
                cost_price: boxEquivalentCost, // ★ 確保寫入表 302 的 cost_price 永遠對齊整盒成本
                sv_point: boxEquivalentSv,     // ★ 確保寫入表 302 的 sv_point 永遠對齊整盒 SV
                is_locked: 'N',
                remarks: `源自調撥單【${adj.id}】調入據點`,
                created_by: currentUser,
                created_at: nowStr,
                modified_by: currentUser,
                modified_at: nowStr
            };

            await SheetAdapter.createRow(SHEET_NAMES.STOCKS, newStockId, formatStockRowData(newStockObj), GAS_DEPLOY_ID.PSI);
            appState.stocks.unshift(newStockObj);
        }
        return;
    }

    // === 業務場景 3：盤盈 ===
    if (adj.adj_type === '盤盈') {
        let stock = appState.stocks.find(s => s.id === adj.stock_id) ||
                    appState.stocks.find(s => s.warehouse_id === adj.from_warehouse_id && s.product_id === adj.product_id && s.batch_no === adj.batch_no);

        if (stock) {
            if (isBox) {
                stock.quantity = !isReversal ? AppCalc.add(stock.quantity, absQty) : AppCalc.sub(stock.quantity, absQty);
            } else {
                stock.pieces_qty = !isReversal ? AppCalc.add(stock.pieces_qty, absQty) : AppCalc.sub(stock.pieces_qty, absQty);
            }
            stock.available_qty = Math.max(0, stock.quantity - (stock.reserved_qty || 0));
            stock.available_pieces_qty = Math.max(0, stock.pieces_qty - (stock.reserved_pieces_qty || 0));
            stock.modified_by = currentUser;
            stock.modified_at = nowStr;

            await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, stock.id, formatStockRowData(stock), GAS_DEPLOY_ID.PSI);
        } else if (!isReversal) {
            const boxEquivalentCost = (!isBox && piecesPerBox > 1)
                ? AppCalc.multiply(adj.unit_cost, piecesPerBox, 2)
                : (adj.unit_cost || 0);
            const boxEquivalentSv = (!isBox && piecesPerBox > 1)
                ? AppCalc.multiply(adj.unit_sv, piecesPerBox, 2)
                : (adj.unit_sv || 0);
            const newStockId = generateNextStockId(adj.adj_date);
            const newStockObj = {
                id: newStockId,
                warehouse_id: adj.from_warehouse_id,
                product_id: adj.product_id,
                batch_no: adj.batch_no || `LOT${AppDate.toClean6(adj.adj_date)}A`,
                expiry_date: adj.expiry_date || AppDate.toSheet(AppDate.addYears(new Date(), 2)),
                quantity: isBox ? absQty : 0,
                pieces_qty: !isBox ? absQty : 0,
                reserved_qty: 0,
                reserved_pieces_qty: 0,
                available_qty: isBox ? absQty : 0,
                available_pieces_qty: !isBox ? absQty : 0,
                currency_code: adj.currency_code || 'TWD',
                cost_price: boxEquivalentCost,
                sv_point: boxEquivalentSv,
                is_locked: 'N',
                remarks: `源自盤盈單【${adj.id}】建立現貨`,
                created_by: currentUser,
                created_at: nowStr,
                modified_by: currentUser,
                modified_at: nowStr
            };

            await SheetAdapter.createRow(SHEET_NAMES.STOCKS, newStockId, formatStockRowData(newStockObj), GAS_DEPLOY_ID.PSI);
            appState.stocks.unshift(newStockObj);
        }
        return;
    }

    // === 業務場景 4：盤虧、破損過期、自用消耗、試用發放 ===
    let stock = appState.stocks.find(s => s.id === adj.stock_id) ||
                appState.stocks.find(s => s.warehouse_id === adj.from_warehouse_id && s.product_id === adj.product_id && s.batch_no === adj.batch_no);

    if (stock) {
        if (!isReversal) {
            if (isBox && stock.quantity < absQty) {
                throw new Error(`庫存不足：批號【${stock.batch_no}】僅剩 ${stock.quantity} 盒，無法扣除 ${absQty} 盒！`);
            }
            if (!isBox && stock.pieces_qty < absQty) {
                throw new Error(`散裝庫存不足：批號【${stock.batch_no}】僅剩 ${stock.pieces_qty} 散件，無法扣除 ${absQty} 散件！`);
            }
        }
        if (isBox) {
            stock.quantity = !isReversal ? AppCalc.sub(stock.quantity, absQty) : AppCalc.add(stock.quantity, absQty);
        } else {
            stock.pieces_qty = !isReversal ? AppCalc.sub(stock.pieces_qty, absQty) : AppCalc.add(stock.pieces_qty, absQty);
        }
        stock.available_qty = Math.max(0, stock.quantity - (stock.reserved_qty || 0));
        stock.available_pieces_qty = Math.max(0, stock.pieces_qty - (stock.reserved_pieces_qty || 0));
        stock.modified_by = currentUser;
        stock.modified_at = nowStr;

        await SheetAdapter.updateRow(SHEET_NAMES.STOCKS, stock.id, formatStockRowData(stock), GAS_DEPLOY_ID.PSI);
    }
}

// ==========================================================================
// 6. 畫面渲染中樞
// ==========================================================================
function refreshAllViews() {
    populateSelectOptions();
    renderMetrics();
    renderAdjustmentsTable();
    if (dataTableTransfers || $('#containerTransferView').hasClass('active')) {
        renderTransfersTable();
    }
    if ($('#containerChartsView').hasClass('active')) {
        renderCharts();
    }
    loadProductStockForAudit();
    updateTransferCostCalc();
    if (filterDock) filterDock.refresh();
}

function populateSelectOptions() {
    const nonOfficialWarehouseFilter = w => {
        const type = String(w.warehouse_type || '').toUpperCase();
        return !type.includes('官方') && !type.includes('OFFICIAL') && w.id !== 'WH-TW-TP' && w.id !== 'WH-TW-KH';
    };

    // 1. 調出倉庫
    const fromWhOptions = [
        { id: 'ALL', name: '全部調出倉' },
        ...appState.warehouses.filter(nonOfficialWarehouseFilter).map(w => ({
            id: w.id,
            name: `${w.warehouse_name || w.name || w.id} [${w.id}]`
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterFromWarehouse',
        data: fromWhOptions,
        valueKey: 'id',
        textKey: 'name',
        placeholder: '全部調出倉',
        selectedValue: appState.filters.fromWh || 'ALL',
        searchable: true
    });

    // 2. 調入倉庫
    const toWhOptions = [
        { id: 'ALL', name: '全部調入倉' },
        ...appState.warehouses.filter(nonOfficialWarehouseFilter).map(w => ({
            id: w.id,
            name: `${w.warehouse_name || w.name || w.id} [${w.id}]`
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterToWarehouse',
        data: toWhOptions,
        valueKey: 'id',
        textKey: 'name',
        placeholder: '全部調入倉',
        selectedValue: appState.filters.toWh || 'ALL',
        searchable: true
    });

    // 3. 產品品項
    const prdOptions = [
        { code: 'ALL', name: '全部產品品項' },
        ...appState.products.map(p => ({
            code: p.product_code || p.official_product_code,
            name: `${p.name} [${p.product_code || p.official_product_code}]`
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterProduct',
        data: prdOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部產品品項',
        selectedValue: appState.filters.productId || 'ALL',
        searchable: true
    });

    // 4. 經手夥伴
    const operatorOptions = [
        { id: 'ALL', name: '全部經手夥伴' },
        ...appState.partners.map(p => ({
            id: p.partner_id,
            name: `${EntityResolver.partner(p.partner_id, appState.partners, appState.persons, 1)} [${p.partner_id}]`
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterOperator',
        data: operatorOptions,
        valueKey: 'id',
        textKey: 'name',
        placeholder: '全部經手夥伴',
        selectedValue: appState.filters.operatorId || 'ALL',
        searchable: true
    });

    UISelectOptions.warehouse.populate({
        target: '#selectAuditWarehouse',
        warehouses: appState.warehouses,
        placeholder: '-- 請選擇盤點自營倉儲 --',
        displayMode: 1,
        searchable: true,
        dropdownParent: '#modalAuditWorkbench',
        filterFn: nonOfficialWarehouseFilter
    });

    UISelectOptions.product.populate({
        target: '#selectAuditProduct',
        products: appState.products,
        dropdownParent: '#modalAuditWorkbench'
    });

    UISelectOptions.partner.populate({
        target: '#selectAuditOperator',
        partners: appState.partners,
        persons: appState.persons,
        dropdownParent: '#modalAuditWorkbench'
    });

    UISelectOptions.customer.populate({
        target: '#selectAuditProspect',
        customers: appState.customers,
        persons: appState.persons,
        placeholder: '-- 非試用體驗無須選擇 --',
        dropdownParent: '#modalAuditWorkbench'
    });

    ['#selectTrFromWarehouse', '#selectTrToWarehouse'].forEach(target => {
        UISelectOptions.warehouse.populate({
            target,
            warehouses: appState.warehouses,
            placeholder: target.includes('From') ? '-- 請選擇調出來源倉 --' : '-- 請選擇調入目的倉 --',
            displayMode: 1,
            searchable: true,
            dropdownParent: '#modalTransferWorkbench',
            filterFn: nonOfficialWarehouseFilter
        });
    });

    UISelectOptions.product.populate({
        target: '#selectTrProduct',
        products: appState.products,
        dropdownParent: '#modalTransferWorkbench'
    });

    UISelectOptions.partner.populate({
        target: '#selectTrOperator',
        partners: appState.partners,
        persons: appState.persons,
        dropdownParent: '#modalTransferWorkbench'
    });

    UISelectOptions.partner.populate({
        target: '#fieldOperatorPartnerId',
        partners: appState.partners,
        persons: appState.persons,
        placeholder: '-- 請選擇經手夥伴 --',
        dropdownParent: '#modalAdjust'
    });

    UISelectOptions.warehouse.populate({
        target: '#fieldFromWarehouseId',
        warehouses: appState.warehouses,
        placeholder: '-- 請選擇調出/發生倉儲 --',
        displayMode: 1,
        searchable: true,
        dropdownParent: '#modalAdjust',
        filterFn: nonOfficialWarehouseFilter
    });

    UISelectOptions.warehouse.populate({
        target: '#fieldToWarehouseId',
        warehouses: appState.warehouses,
        placeholder: '-- 單倉異動無須填寫 --',
        displayMode: 1,
        searchable: true,
        dropdownParent: '#modalAdjust'
    });

    UISelectOptions.product.populate({
        target: '#fieldProductId',
        products: appState.products,
        placeholder: '-- 請選擇產品品項 --',
        dropdownParent: '#modalAdjust'
    });

    UISelectOptions.customer.populate({
        target: '#fieldTargetProspectId',
        customers: appState.customers,
        persons: appState.persons,
        placeholder: '-- 非試用發放無須選擇 --',
        dropdownParent: '#modalAdjust'
    });
}

function renderMetrics() {
    const filtered = getFilteredAdjustments();
    let transferQty = 0;
    let transferBatches = 0;
    let lossAmount = 0;
    let lossBoxes = 0;
    let demoQty = 0;
    let demoCost = 0;
    let unboxingQty = 0;

    filtered.forEach(item => {
        const absQty = Math.abs(item.quantity);
        const itemCost = parseFloat(item.total_cost) || 0;

        if (item.adj_type === '跨倉調撥') {
            transferQty += absQty;
            transferBatches++;
        } else if (item.adj_type === '盤虧' || item.adj_type === '破損過期') {
            lossAmount += itemCost;
            lossBoxes += absQty;
        } else if (item.adj_type === '試用發放' || item.adj_type === '自用消耗') {
            demoQty += absQty;
            demoCost += itemCost;
        } else if (item.adj_type === '拆盒解封') {
            unboxingQty += absQty;
        }
    });

    $('#statTransferQty').text(`${transferQty.toLocaleString()} 盒`);
    $('#statTransferBatches').text(transferBatches.toLocaleString());
    $('#statLossAmount').text(`NT$ ${lossAmount.toLocaleString()}`);
    $('#statLossBoxes').text(lossBoxes.toLocaleString());
    $('#statDemoCost').text(`NT$ ${demoCost.toLocaleString()}`);
    $('#statDemoQty').text(`${demoQty.toLocaleString()}`);
    $('#statUnboxingQty').text(`${unboxingQty.toLocaleString()} 盒解封`);
}

function renderAdjustmentsTable() {
    const filtered = getFilteredAdjustments();
    const formatted = filtered.map(a => {
        const typeBadge = UIBadges.psi.adjustType(a.adj_type);
        const operatorResolved = escapeHtml(EntityResolver.partner(a.operator_partner_id, appState.partners, appState.persons, 1));
        const prospectResolved = a.target_prospect_id ? escapeHtml(EntityResolver.customer(a.target_prospect_id, appState.customers, appState.persons, 1)) : '';
        const svDisplay = `${formatSV(a.total_sv, 'INTERNAL')} SV`;
        const safeId = escapeHtml(a.id);

        const qtyTag = a.quantity > 0 
            ? `<span class="fw-bold text-success">+${a.quantity}</span>` 
            : (a.quantity < 0 ? `<span class="fw-bold text-danger">${a.quantity}</span>` : `<span class="fw-bold text-info">0</span>`);

        const actionButtons = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-outline-info" title="查看詳細資料" onclick="openAdjustmentDetailModal('${safeId}')">
                    <i class="fa-solid fa-magnifying-glass"></i>
                </button>
                <button class="btn btn-sm btn-outline-secondary" title="編輯" onclick="openEditAdjustmentModal('${safeId}')">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button class="btn btn-sm btn-outline-danger" title="刪除單據" onclick="deleteAdjustmentRecord('${safeId}')">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;

        return {
            id_and_type: `
                <div>
                    <div class="text-key-monospace">${safeId}</div>
                    ${typeBadge}
                </div>
            `,
            warehouses: `
                <div class="cell-wrap">
                    <span class="text-white">${escapeHtml(EntityResolver.warehouse(a.from_warehouse_id, appState.warehouses, 1))}</span>
                    ${a.to_warehouse_id ? `<div class="text-info small mt-1"><i class="fa-solid fa-arrow-down-long me-1"></i>${escapeHtml(EntityResolver.warehouse(a.to_warehouse_id, appState.warehouses, 1))}</div>` : ''}
                </div>
            `,
            product_batch: `
                <div class="cell-wrap">
                    <div class="fw-bold text-white">${escapeHtml(a.product_name_snaps || '-')}</div>
                    <span class="text-primary-emphasis small">批號：${escapeHtml(a.batch_no || '-')}</span>
                </div>
            `,
            quantity_unit: `
                <div>
                    ${qtyTag} <span class="text-muted-emphasis">${escapeHtml(a.adj_unit)}</span>
                </div>
            `,
            cost_breakdown: `
                <div>
                    <div class="text-price-total">${formatCurrency(a.total_cost, a.currency_code)}</div>
                </div>
            `,
            sv_breakdown: `<span class="text-sv-total">${svDisplay}</span>`,
            parties: `
                <div class="cell-wrap">
                    <div class="text-white fw-bold"><i class="fa-solid fa-user-shield text-primary me-1"></i>${operatorResolved}</div>
                    ${prospectResolved ? `<div class="small text-info"><i class="fa-solid fa-user text-warning me-1"></i>對象：${prospectResolved}</div>` : ''}
                </div>
            `,
            date_info: `<span class="text-light">${escapeHtml(a.adj_date)}</span>`,
            actions: actionButtons
        };
    });

    if (dataTableAdjustments) {
        dataTableAdjustments.clear();
        dataTableAdjustments.rows.add(formatted);
        dataTableAdjustments.draw();
    } else {
        dataTableAdjustments = $('#tableAdjustments').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[7, 'desc']],
            columns: [
                { data: 'id_and_type', width: '150px' },
                { data: 'warehouses', width: '150px' },
                { data: 'product_batch', width: '185px' },
                { data: 'quantity_unit', className: 'text-end', width: '95px' },
                { data: 'cost_breakdown', className: 'text-end', width: '115px' },
                { data: 'sv_breakdown', className: 'text-end', width: '95px' },
                { data: 'parties', width: '155px' },
                { data: 'date_info', width: '105px' },
                { data: 'actions', className: 'text-end', width: '130px', orderable: false }
            ]
        });
    }
}

function renderTransfersTable() {
    const filtered = getFilteredAdjustments();
    const transfersOnly = filtered.filter(a => a.adj_type === '跨倉調撥');
    const formatted = transfersOnly.map(t => {
        const operatorResolved = escapeHtml(EntityResolver.partner(t.operator_partner_id, appState.partners, appState.persons, 1));
        const safeId = escapeHtml(t.id);

        const actionButtons = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-outline-info" title="查看詳細資料" onclick="openAdjustmentDetailModal('${safeId}')">
                    <i class="fa-solid fa-magnifying-glass"></i>
                </button>
                <button class="btn btn-sm btn-outline-secondary" title="編輯調撥單" onclick="openEditAdjustmentModal('${safeId}')">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button class="btn btn-sm btn-outline-danger" title="刪除單據" onclick="deleteAdjustmentRecord('${safeId}')">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;

        return {
            id_and_date: `
                <div>
                    <div class="text-key-monospace">${safeId}</div>
                    <div class="text-secondary small">${escapeHtml(t.adj_date)}</div>
                </div>
            `,
            route: `
                <div class="cell-wrap">
                    <span class="text-white">${escapeHtml(EntityResolver.warehouse(t.from_warehouse_id, appState.warehouses, 1))}</span>
                    <div class="text-info small mt-1"><i class="fa-solid fa-arrow-down-long me-1"></i>${escapeHtml(EntityResolver.warehouse(t.to_warehouse_id, appState.warehouses, 1) || '未指定')}</div>
                </div>
            `,
            product: `
                <div class="cell-wrap">
                    <div class="fw-bold text-white">${escapeHtml(t.product_name_snaps || '-')}</div>
                    <span class="text-primary-emphasis small">批號：${escapeHtml(t.batch_no || '-')}</span>
                </div>
            `,
            quantity: `<span class="text-info tabular-nums">${Math.abs(t.quantity)} ${escapeHtml(t.adj_unit)}</span>`,
            cost: `<span class="text-price-total">${formatCurrency(t.total_cost, t.currency_code)}</span>`,
            sv: `<span class="text-sv-total">${formatSV(t.total_sv, 'INTERNAL')} SV</span>`,
            operator: `<span class="text-light">${operatorResolved}</span>`,
            actions: actionButtons
        };
    });

    if (dataTableTransfers) {
        dataTableTransfers.clear();
        dataTableTransfers.rows.add(formatted);
        dataTableTransfers.draw();
    } else {
        dataTableTransfers = $('#tableTransfers').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[0, 'desc']],
            columns: [
                { data: 'id_and_date', width: '150px' },
                { data: 'route', width: '175px' },
                { data: 'product', width: '195px' },
                { data: 'quantity', className: 'text-end', width: '95px' },
                { data: 'cost', className: 'text-end', width: '115px' },
                { data: 'sv', className: 'text-end', width: '95px' },
                { data: 'operator', width: '125px' },
                { data: 'actions', className: 'text-end', width: '130px', orderable: false }
            ]
        });
    }
}

function openAdjustmentDetailModal(adjId) {
    const item = appState.adjustments.find(a => a.id === adjId);
    if (!item) {
        AppToast.warning("找不到該筆單據資料！");
        return;
    }

    const typeBadge = UIBadges.psi.adjustType(item.adj_type);
    const operatorName = escapeHtml(EntityResolver.partner(item.operator_partner_id, appState.partners, appState.persons, 1));
    const prospectName = item.target_prospect_id ? escapeHtml(EntityResolver.customer(item.target_prospect_id, appState.customers, appState.persons, 1)) : '無';
    const fromWh = escapeHtml(EntityResolver.warehouse(item.from_warehouse_id, appState.warehouses, 1));
    const toWh = item.to_warehouse_id ? escapeHtml(EntityResolver.warehouse(item.to_warehouse_id, appState.warehouses, 1)) : '無 (單倉異動)';

    const qtyDisplay = escapeHtml((item.quantity > 0 ? `+${item.quantity.toLocaleString()}` : item.quantity.toLocaleString()) + ` ${item.adj_unit}`);
    const costDisplay = formatCurrency(item.total_cost, item.currency_code);
    const unitCostDisplay = formatCurrency(item.unit_cost, item.currency_code);
    const svDisplay = `${formatSV(item.total_sv, 'INTERNAL')} SV`;
    const unitSvDisplay = `${formatSV(item.unit_sv, 'INTERNAL')} SV`;

    const html = `
        <article class="card p-3 mb-3 border-secondary border-opacity-25">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="text-secondary small">單據編號 (PK)</span>
                <span class="text-key-monospace">${escapeHtml(item.id)}</span>
            </div>
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="text-secondary small">異動類型</span>
                <div>${typeBadge}</div>
            </div>
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="text-secondary small">調整發生日期</span>
                <span class="text-light">${escapeHtml(item.adj_date || '-')}</span>
            </div>
            <div class="d-flex justify-content-between align-items-center">
                <span class="text-secondary small">扣庫庫存編號</span>
                <span class="text-key-monospace">${escapeHtml(item.stock_id || '-')}</span>
            </div>
        </article>

        <article class="card p-3 mb-3 border-secondary border-opacity-25">
            <h6 class="fw-bold text-white mb-3 d-flex align-items-center gap-2 border-bottom border-secondary border-opacity-25 pb-2">
                <i class="fa-solid fa-boxes-stacked text-primary me-1"></i>異動物資品項明細
            </h6>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">產品名稱快照</div>
                <div class="col-7 text-white fw-bold text-end">${escapeHtml(item.product_name_snaps || '-')}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">官方產品編號</div>
                <div class="col-7 text-end text-key-monospace">${escapeHtml(item.official_product_code || item.product_id || '-')}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">異動批號</div>
                <div class="col-7 text-end text-primary-emphasis">${escapeHtml(item.batch_no || '-')}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">效期截止日</div>
                <div class="col-7 text-light text-end">${escapeHtml(item.expiry_date || '-')}</div>
            </div>
            <div class="row g-2">
                <div class="col-5 text-secondary small">異動數量</div>
                <div class="col-7 text-end fw-bold fs-6 tabular-nums ${item.quantity >= 0 ? 'text-success' : 'text-danger'}">${qtyDisplay}</div>
            </div>
        </article>

        <article class="card p-3 mb-3 border-secondary border-opacity-25">
            <h6 class="fw-bold text-white mb-3 d-flex align-items-center gap-2 border-bottom border-secondary border-opacity-25 pb-2">
                <i class="fa-solid fa-warehouse text-info me-1"></i>倉儲流轉與經手資訊
            </h6>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">調出/發生倉儲</div>
                <div class="col-7 text-white text-end">${fromWh}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">調入目的倉儲</div>
                <div class="col-7 text-info text-end">${toWh}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">執行經手夥伴</div>
                <div class="col-7 text-white text-end fw-bold">${operatorName}</div>
            </div>
            <div class="row g-2">
                <div class="col-5 text-secondary small">試用體驗對象</div>
                <div class="col-7 text-warning text-end">${prospectName}</div>
            </div>
        </article>

        <article class="card p-3 mb-3 border-secondary border-opacity-25">
            <h6 class="fw-bold text-white mb-3 d-flex align-items-center gap-2 border-bottom border-secondary border-opacity-25 pb-2">
                <i class="fa-solid fa-calculator text-warning me-1"></i>成本損益與 SV 結算
            </h6>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">成本單價</div>
                <div class="col-7 text-price-unit text-end">${unitCostDisplay}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">成本總損益 / 額度</div>
                <div class="col-7 text-price-total text-end">${costDisplay}</div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-5 text-secondary small">單件 SV</div>
                <div class="col-7 text-sv-unit text-end">${unitSvDisplay}</div>
            </div>
            <div class="row g-2">
                <div class="col-5 text-secondary small">影響總 SV</div>
                <div class="col-7 text-sv-total text-end">${svDisplay}</div>
            </div>
        </article>

        <article class="card p-3 border-secondary border-opacity-25">
            <h6 class="fw-bold text-white mb-2 d-flex align-items-center gap-2">
                <i class="fa-solid fa-comment-dots text-secondary me-1"></i>詳細事由與物流說明
            </h6>
            <div class="text-light small p-2 rounded bg-dark-subtle">
                ${escapeHtml(item.reason_desc || '未填寫詳細說明')}
            </div>
            <div class="text-secondary small mt-2 pt-2 border-top border-secondary border-opacity-10 d-flex justify-content-between">
                <span>建立：${escapeHtml(item.created_by || 'SYSTEM')} @ ${escapeHtml(item.created_at || item.adj_date || '-')}</span>
                <span>異動：${escapeHtml(item.modified_by || 'SYSTEM')} @ ${escapeHtml(item.modified_at || '-')}</span>
            </div>
        </article>
    `;

    $('#modalAdjustDetailBody').html(html);

    $('#btnDetailEdit').off('click').on('click', function () {
        const detailModalEl = document.getElementById('modalAdjustDetail');
        const detailModalInst = bootstrap.Modal.getInstance(detailModalEl);
        if (detailModalInst) detailModalInst.hide();
        openEditAdjustmentModal(item.id);
    });

    new bootstrap.Modal(document.getElementById('modalAdjustDetail')).show();
}

function renderCharts() {
    const adjustments = getFilteredAdjustments();

    // ======================================================================
    // 1. 跨倉調撥流通與損耗月度趨勢 (雙軸硬派折線圖：無曲率、不填色、5 的倍數上限)
    // ======================================================================
    const transferMonthMap = {};
    const lossCostMonthMap = {};

    adjustments.filter(a => a.adj_type === '跨倉調撥').forEach(t => {
        const m = (t.adj_date || '').slice(0, 7) || '未分類';
        transferMonthMap[m] = AppCalc.add(transferMonthMap[m] || 0, Math.abs(t.quantity));
    });

    adjustments.filter(a => a.adj_type === '盤虧' || a.adj_type === '破損過期').forEach(l => {
        const m = (l.adj_date || '').slice(0, 7) || '未分類';
        lossCostMonthMap[m] = AppCalc.add(lossCostMonthMap[m] || 0, parseFloat(l.total_cost) || 0);
    });

    const allMonths = Array.from(new Set([...Object.keys(transferMonthMap), ...Object.keys(lossCostMonthMap)])).sort();

    AppChart.render('chartTransferFlow', AppChart.createMultiLine({
        labels: allMonths.length ? allMonths : ['無紀錄'],
        lines: [
            {
                label: '跨倉調撥流通總量 (盒)',
                data: allMonths.map(m => transferMonthMap[m] || 0),
                color: AppChart.tokens.palette[1],
                yAxisID: 'y',
                tension: 0,
                fill: false
            },
            {
                label: '盤損與報廢成本 (NT$)',
                data: allMonths.map(m => lossCostMonthMap[m] || 0),
                color: AppChart.tokens.palette[4],
                yAxisID: 'y1',
                tension: 0,
                fill: false
            }
        ],
        unit: '',
        useDualAxis: true,
        yLeftTitle: '流通總量 (盒)',
        yRightTitle: '損耗成本 (NT$)'
    }));

    // ======================================================================
    // 2. 各據點調度與損耗熱度 (雙色柱狀圖：調出扣減 vs. 調入增補)
    // ======================================================================
    const whOutMap = {};
    const whInMap = {};

    adjustments.forEach(a => {
        const qty = Math.abs(a.quantity);
        if (a.from_warehouse_id) {
            const fromName = EntityResolver.warehouse(a.from_warehouse_id, appState.warehouses, 1) || a.from_warehouse_id;
            whOutMap[fromName] = AppCalc.add(whOutMap[fromName] || 0, qty);
        }
        if (a.to_warehouse_id) {
            const toName = EntityResolver.warehouse(a.to_warehouse_id, appState.warehouses, 1) || a.to_warehouse_id;
            whInMap[toName] = AppCalc.add(whInMap[toName] || 0, qty);
        }
    });

    const allWhNames = Array.from(new Set([...Object.keys(whOutMap), ...Object.keys(whInMap)]));
    const labels = allWhNames.length ? allWhNames : ['無據點資料'];

    AppChart.render('chartWarehouseActivity', {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                {
                    label: '調出 / 損耗扣減 (盒)',
                    data: allWhNames.length ? allWhNames.map(name => whOutMap[name] || 0) : [0],
                    backgroundColor: AppChart.tokens.palette[4],
                    borderRadius: 4
                },
                {
                    label: '調入 / 增補庫存 (盒)',
                    data: allWhNames.length ? allWhNames.map(name => whInMap[name] || 0) : [0],
                    backgroundColor: AppChart.tokens.palette[1],
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: {
                    position: 'top',
                    labels: { color: AppChart.tokens.text, font: { size: 12 }, boxWidth: 10 }
                },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${ctx.dataset.label}：${Number(ctx.parsed.y || 0).toLocaleString()} 盒`
                    }
                }
            },
            scales: {
                x: {
                    ticks: { color: AppChart.tokens.text, font: { size: 12 } },
                    grid: { display: false }
                },
                y: {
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
            }
        }
    });

    // ======================================================================
    // 3. 7 大異動類型佔比分佈 (甜甜圈環形圖 + 中央 KPI 注入)
    // ======================================================================
    const types = ['跨倉調撥', '盤盈', '盤虧', '破損過期', '自用消耗', '試用發放', '拆盒解封'];
    const typeCounts = types.map(t => adjustments.filter(a => a.adj_type === t).length);
    const totalAdjCount = typeCounts.reduce((acc, c) => AppCalc.add(acc, c), 0);

    AppChart.render('chartVariancePareto', AppChart.createDoughnut({
        labels: types,
        data: typeCounts,
        colors: AppChart.tokens.palette,
        unit: '筆',
        centerKpi: { label: '異動總單數', value: `${totalAdjCount.toLocaleString()} 筆` }
    }));

    // ======================================================================
    // 4. 損耗品項成本佔比分佈 (甜甜圈環形圖)
    // ======================================================================
    const lossMap = {};
    adjustments
        .filter(a => a.adj_type === '盤虧' || a.adj_type === '破損過期')
        .forEach(a => {
            const name = a.product_name_snaps || a.official_product_code || a.product_id || '未命名品項';
            lossMap[name] = AppCalc.add(lossMap[name] || 0, parseFloat(a.total_cost) || 0);
        });

    AppChart.render('chartLossPrd', AppChart.createDoughnut({
        labels: Object.keys(lossMap),
        data: Object.values(lossMap),
        colors: [AppChart.tokens.palette[4], AppChart.tokens.palette[8], AppChart.tokens.palette[7], AppChart.tokens.palette[3], AppChart.tokens.palette[5], AppChart.tokens.palette[0]],
        unit: 'NT$'
    }));

    // ======================================================================
    // 5. 試用發放 vs. 自用消耗成本對比 (甜甜圈環形圖)
    // ======================================================================
    let demoCost = 0;
    let personalCost = 0;

    adjustments.forEach(a => {
        const cost = parseFloat(a.total_cost) || 0;
        if (a.adj_type === '試用發放') {
            demoCost = AppCalc.add(demoCost, cost);
        } else if (a.adj_type === '自用消耗') {
            personalCost = AppCalc.add(personalCost, cost);
        }
    });

    AppChart.render('chartCostDistribution', AppChart.createDoughnut({
        labels: ['試用發放 (推廣轉化)', '自用消耗 (團隊免稅)'],
        data: [demoCost, personalCost],
        colors: [AppChart.tokens.palette[3], AppChart.tokens.palette[5]],
        unit: 'NT$'
    }));

    // ======================================================================
    // 6. 跨倉調撥品項流通佔比 (甜甜圈環形圖)
    // ======================================================================
    const transferMap = {};
    adjustments
        .filter(a => a.adj_type === '跨倉調撥')
        .forEach(a => {
            const name = a.product_name_snaps || a.official_product_code || a.product_id || '未命名品項';
            transferMap[name] = AppCalc.add(transferMap[name] || 0, Math.abs(a.quantity));
        });

    AppChart.render('chartTransferPrd', AppChart.createDoughnut({
        labels: Object.keys(transferMap),
        data: Object.values(transferMap),
        colors: AppChart.tokens.palette,
        unit: '盒'
    }));
}

// ==========================================================================
// 7. 互動事件管理與計算
// ==========================================================================
function bindUIEvents() {
    $('input[name="modalPackMode"]').on('change', function () {
        const selectedMode = $(this).val();
        const adjType = $('#fieldAdjType').val();

        if (adjType === '拆盒解封' && selectedMode === 'PIECE') {
            AppToast.warning("「拆盒解封」必須以密封整盒為對象，不可選擇「散裝拆零」！");
            $('#modalPackModeBox').prop('checked', true);
            return;
        }

        handleModalProductChange();
        updateAdjustStockFeedback();
    });

    $('#fieldFromWarehouseId').on('change', function () {
        const whId = $(this).val();
        const currentProd = $('#fieldProductId').val();
        populateAdjustProductSelectWithStock('#fieldProductId', whId, currentProd, '#modalAdjust');
        updateAdjustStockFeedback();
    });

    $('#fieldQuantity').on('input change', function () {
        calculateModalTotals();
        updateAdjustStockFeedback();
    });

    $('input[name="auditPackMode"]').on('change', function () {
        loadProductStockForAudit();
    });

    $('input[name="trPackMode"]').on('change', function () {
        loadProductStockForTransfer();
    });

    $('#selectAuditWarehouse').on('change', function () {
        const whId = $(this).val();
        populateAdjustProductSelectWithStock('#selectAuditProduct', whId, '', '#modalAuditWorkbench');
        loadProductStockForAudit();
    });

    $('#selectTrFromWarehouse').on('change', function () {
        const whId = $(this).val();
        populateAdjustProductSelectWithStock('#selectTrProduct', whId, '', '#modalTransferWorkbench');
        loadProductStockForTransfer();
    });

    $('#inputTrQty').on('change input', function () {
        updateTransferCostCalc();
    });

    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDock = UI.initResponsiveFilterDock({ keywordSelector: '#filterKeyword' });
    }

    $('#adjustViewTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const targetId = $(e.target).attr('data-bs-target');
        if (targetId === '#containerAuditView') {
            if (dataTableAdjustments) requestAnimationFrame(() => dataTableAdjustments.columns.adjust().draw(false));
        } else if (targetId === '#containerTransferView') {
            if (!dataTableTransfers) {
                renderTransfersTable();
            } else {
                requestAnimationFrame(() => dataTableTransfers.columns.adjust().draw(false));
            }
        } else if (targetId === '#containerChartsView') {
            renderCharts();
        }
    });

    $('#filterStartDate, #filterEndDate').on('change input', function () {
        appState.filters.startDate = $('#filterStartDate').val() || '';
        appState.filters.endDate = $('#filterEndDate').val() || '';
        renderMetrics();
        renderAdjustmentsTable();
        if (dataTableTransfers) renderTransfersTable();
        if ($('#containerChartsView').hasClass('active')) {
            renderCharts();
        }
        if (filterDock) filterDock.refresh();
    });

    $('#filterFromWarehouse, #filterToWarehouse, #filterProduct, #filterOperator')
        .off('change select2:clear')
        .on('change', function () {
            appState.filters.fromWh = $('#filterFromWarehouse').val() || 'ALL';
            appState.filters.toWh = $('#filterToWarehouse').val() || 'ALL';
            appState.filters.productId = $('#filterProduct').val() || 'ALL';
            appState.filters.operatorId = $('#filterOperator').val() || 'ALL';

            renderMetrics();
            renderAdjustmentsTable();
            if (dataTableTransfers) renderTransfersTable();
            if ($('#containerChartsView').hasClass('active')) {
                renderCharts();
            }
            if (filterDock) filterDock.refresh();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    $('#filterKeyword').on('input', function () {
        appState.filters.keyword = ($(this).val() || '').toLowerCase().trim();
        renderMetrics();
        renderAdjustmentsTable();
        if (dataTableTransfers) renderTransfersTable();
        if ($('#containerChartsView').hasClass('active')) {
            renderCharts();
        }
        if (filterDock) filterDock.refresh();
    });

    $('#btnResetFilters').on('click', function () {
        appState.filters = {
            startDate: '',
            endDate: '',
            fromWh: 'ALL',
            toWh: 'ALL',
            productId: 'ALL',
            operatorId: 'ALL',
            keyword: ''
        };
        $('#filterStartDate, #filterEndDate, #filterKeyword').val('');
        $('#filterFromWarehouse, #filterToWarehouse, #filterProduct, #filterOperator').val('ALL').trigger('change.select2');
        renderMetrics();
        renderAdjustmentsTable();
        if (dataTableTransfers) renderTransfersTable();
        if ($('#containerChartsView').hasClass('active')) {
            renderCharts();
        }
        if (filterDock) filterDock.refresh();
    });
}

function calculateAuditVariance() {
    const bookQty = parseInt($('#auditValBookQty').text(), 10) || 0;
    const physicalQty = parseInt($('#auditInputPhysicalQty').val(), 10) || 0;
    const diff = AppCalc.sub(physicalQty, bookQty);

    const unitCost = parseFloat($('#auditInputUnitCost').val()) || 0;
    const unitSv = parseFloat($('#auditInputUnitSv').val()) || 0;
    const currency = $('#auditInputCurrency').val() || 'TWD';

    const totalCost = AppCalc.multiply(Math.abs(diff), unitCost, 2);
    const totalSv = AppCalc.multiply(Math.abs(diff), unitSv, 2);

    const $tag = $('#auditTagVarianceStatus');
    const $lblCost = $('#auditLblVarianceCost');
    const $lblSv = $('#auditLblVarianceSv');
    const $reasonBox = $('#containerAuditReason');

    if (diff === 0) {
        $tag.attr('class', 'fw-bold text-info').html('<i class="fa-solid fa-check me-1"></i>帳實相符 (0)');
        $lblCost.text(formatCurrency(0, currency));
        $lblSv.text('0 SV');
        $reasonBox.addClass('d-none');
    } else if (diff < 0) {
        $tag.attr('class', 'fw-bold text-danger').html(`<i class="fa-solid fa-triangle-exclamation me-1"></i>盤虧短少 (${diff})`);
        $lblCost.text(`-${formatCurrency(totalCost, currency)}`);
        $lblSv.text(`-${formatSV(totalSv, 'INTERNAL')} SV`);
        $reasonBox.removeClass('d-none');
        $('#auditSelAdjType').val('盤虧');
    } else {
        $tag.attr('class', 'fw-bold text-success').html(`<i class="fa-solid fa-plus me-1"></i>盤盈溢出 (+${diff})`);
        $lblCost.text(`+${formatCurrency(totalCost, currency)}`);
        $lblSv.text(`+${formatSV(totalSv, 'INTERNAL')} SV`);
        $reasonBox.removeClass('d-none');
        $('#auditSelAdjType').val('盤盈');
    }
}

function loadProductStockForAudit() {
    const prodCode = $('#selectAuditProduct').val();
    const currentWh = $('#selectAuditWarehouse').val();

    if (!prodCode) {
        $('#auditInputProductName').val('');
        $('#auditInputBatchNo').val('-');
        $('#auditInputCurrency').val('TWD');
        $('#auditInputCurrencyText').text('TWD');
        $('#auditInputUnitCost').val(0);
        $('#auditInputUnitSv').val(0);
        $('#auditValBookQty').html('0 <span class="fs-6" id="auditLblBookUnit">盒</span>');
        $('#auditAdjUnit').val('盒');
        $('#auditAdjUnitText').text('盒');
        $('#auditLblProductCode').text('-');
        $('#auditInputPhysicalQty').val(0);
        calculateAuditVariance();
        return;
    }

    const prod = appState.products.find(p => p.product_code === prodCode || p.official_product_code === prodCode);
    const packMode = $('input[name="auditPackMode"]:checked').val() || 'BOX';
    const targetUnit = (packMode === 'PIECE') ? (prod ? prod.sub_unit || '支' : '支') : (prod ? prod.base_unit || '盒' : '盒');

    const spec = AppCalc.deriveLooseSpec(prod, targetUnit);
    const prodName = prod ? prod.name : '-';
    const officialCode = prod ? prod.product_code : prodCode;
    const currency = (prod && (prod.region_code === 'MY' || String(prod.product_code).startsWith('MY'))) ? 'MYR' : 'TWD';

    const matchedStock = appState.stocks
        .filter(s => s.product_id === prodCode && s.warehouse_id === currentWh && s.available_qty > 0)
        .sort((a, b) => (a.expiry_date || '9999').localeCompare(b.expiry_date || '9999'))[0]
        || appState.stocks.find(s => s.product_id === prodCode && s.warehouse_id === currentWh)
        || appState.stocks.find(s => s.product_id === prodCode);

    const batchNo = matchedStock ? matchedStock.batch_no : `LOT${AppDate.toClean6()}A`;
    const bookQty = matchedStock ? (packMode === 'PIECE' ? (matchedStock.pieces_qty || 0) : matchedStock.quantity) : 0;

    $('#selectAuditProduct')
        .data('stock-id', matchedStock ? matchedStock.id : '')
        .data('expiry-date', matchedStock ? matchedStock.expiry_date : '');

    $('#auditInputProductName').val(prodName);
    $('#auditInputBatchNo').val(batchNo);
    $('#auditLblProductCode').text(officialCode);

    $('#auditAdjUnit').val(targetUnit);
    $('#auditAdjUnitText').text(targetUnit);
    $('#auditInputCurrency').val(currency);
    $('#auditInputCurrencyText').text(currency);

    $('#auditInputUnitCost').val(spec.unitPrice || spec.unitCost || (prod ? prod.price : 0));
    $('#auditInputUnitSv').val(spec.unitSV || (prod ? prod.sv_point : 0));

    $('#auditValBookQty').html(`${bookQty} <span class="fs-6" id="auditLblBookUnit">${targetUnit}</span>`);
    $('#auditInputPhysicalQty').val(bookQty);

    calculateAuditVariance();
}

function updateTransferStockFeedback() {
    const prodCode = $('#selectTrProduct').val();
    const fromWh = $('#selectTrFromWarehouse').val();
    const $feedback = $('#trStockFeedback').empty();
    if (!prodCode || !fromWh) return;

    const prod = appState.products.find(p => p.product_code === prodCode || p.official_product_code === prodCode);
    const baseUnit = prod ? (prod.base_unit || '盒') : '盒';

    const matchedStocks = appState.stocks.filter(s => s.product_id === prodCode && s.warehouse_id === fromWh);
    const availQty = matchedStocks.reduce((sum, s) => sum + (s.available_qty !== undefined ? s.available_qty : (s.quantity || 0)), 0);
    const reqQty = parseInt($('#inputTrQty').val(), 10) || 0;

    $('#selectTrProduct').data('from-avail-qty', availQty);

    if (availQty <= 0) {
        $feedback.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-circle-xmark me-1"></i>調出來源倉目前無現貨儲備 (可用: 0 ${baseUnit})，禁止調撥！</span>`);
    } else if (reqQty > availQty) {
        $feedback.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-triangle-exclamation me-1"></i>調撥數量 (${reqQty} ${baseUnit}) 超出調出倉可用庫存 (${availQty} ${baseUnit})！</span>`);
    } else {
        $feedback.html(`<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i>來源倉現貨充足 (可用庫存: ${availQty} ${baseUnit})</span>`);
    }
}

function loadProductStockForTransfer() {
    const prodCode = $('#selectTrProduct').val();
    const fromWh = $('#selectTrFromWarehouse').val();

    if (!prodCode) {
        $('#trInputProductName').val('');
        $('#trInputBatchNo').val('-');
        $('#trInputCurrency').val('TWD');
        $('#trInputCurrencyText').text('TWD');
        $('#trInputUnitCost').val(0);
        $('#trInputUnitSv').val(0);
        $('#trInputTotalCost').val(formatCurrency(0, 'TWD'));
        $('#trInputTotalSv').val('0 SV');
        $('#trAdjUnit').val('盒');
        $('#trAdjUnitText').text('盒');
        return;
    }

    const prod = appState.products.find(p => p.product_code === prodCode || p.official_product_code === prodCode);
    const packMode = $('input[name="trPackMode"]:checked').val() || 'BOX';
    const targetUnit = (packMode === 'PIECE') ? (prod ? prod.sub_unit || '支' : '支') : (prod ? prod.base_unit || '盒' : '盒');

    const spec = AppCalc.deriveLooseSpec(prod, targetUnit);
    const prodName = prod ? prod.name : '-';
    const currency = (prod && (prod.region_code === 'MY' || String(prod.product_code).startsWith('MY'))) ? 'MYR' : 'TWD';

    const matchedStock = appState.stocks
        .filter(s => s.product_id === prodCode && s.warehouse_id === fromWh && s.available_qty > 0)
        .sort((a, b) => (a.expiry_date || '9999').localeCompare(b.expiry_date || '9999'))[0]
        || appState.stocks.find(s => s.product_id === prodCode && s.warehouse_id === fromWh)
        || appState.stocks.find(s => s.product_id === prodCode);

    const batchNo = matchedStock ? matchedStock.batch_no : `LOT${AppDate.toClean6()}A`;

    $('#trInputProductName').val(prodName);
    $('#trInputBatchNo').val(batchNo);
    $('#selectTrProduct').data('stock-id', matchedStock ? matchedStock.id : '');

    $('#trAdjUnit').val(targetUnit);
    $('#trAdjUnitText').text(targetUnit);
    $('#trInputCurrency').val(currency);
    $('#trInputCurrencyText').text(currency);

    $('#trInputUnitCost').val(spec.unitPrice || spec.unitCost || (prod ? prod.price : 0));
    $('#trInputUnitSv').val(spec.unitSV || (prod ? prod.sv_point : 0));

    updateTransferStockFeedback();
    updateTransferCostCalc();
}

function updateTransferCostCalc() {
    const qty = parseInt($('#inputTrQty').val(), 10) || 0;
    const unitCost = parseFloat($('#trInputUnitCost').val()) || 0;
    const unitSv = parseFloat($('#trInputUnitSv').val()) || 0;
    const currency = $('#trInputCurrency').val() || 'TWD';

    const totalCost = AppCalc.multiply(Math.abs(qty), unitCost, 2);
    const totalSv = AppCalc.multiply(Math.abs(qty), unitSv, 2);

    $('#trInputTotalCost').val(formatCurrency(totalCost, currency));
    $('#trInputTotalSv').val(`${formatSV(totalSv, 'INTERNAL')} SV`);

    updateTransferStockFeedback();
}

function populateAdjustProductSelectWithStock(targetSelector, warehouseId, selectedProductId = '', dropdownParent = null) {
    const $select = $(targetSelector);
    if (!$select.length) return;

    $select.empty().append('<option value="">-- 請選擇產品品項 --</option>');

    const twProducts = appState.products.filter(p => (p.region_code || 'TW').toUpperCase() === 'TW');
    const myProducts = appState.products.filter(p => (p.region_code || 'TW').toUpperCase() === 'MY');

    const appendGroup = (groupLabel, productList) => {
        if (!productList.length) return;
        const $group = $(`<optgroup label="${groupLabel}"></optgroup>`);

        productList.forEach(p => {
            const prodCode = p.product_code || p.official_product_code;
            const baseUnit = p.base_unit || '盒';
            const subUnit = p.sub_unit || '';

            const matchedStocks = appState.stocks.filter(s => s.product_id === prodCode && s.warehouse_id === warehouseId);
            const availBoxes = matchedStocks.reduce((sum, s) => sum + (s.available_qty !== undefined ? (parseInt(s.available_qty, 10) || 0) : (parseInt(s.quantity, 10) || 0)), 0);
            const availPieces = matchedStocks.reduce((sum, s) => sum + (s.available_pieces_qty !== undefined ? (parseInt(s.available_pieces_qty, 10) || 0) : (parseInt(s.pieces_qty, 10) || 0)), 0);

            const isOutOfStock = (availBoxes <= 0 && availPieces <= 0);

            let stockLabel = '';
            if (isOutOfStock) {
                stockLabel = subUnit ? `[缺貨: 0${baseUnit}/0${subUnit}]` : `[缺貨: 0${baseUnit}]`;
            } else {
                stockLabel = subUnit ? `[可用: ${availBoxes}${baseUnit} / ${availPieces}${subUnit}]` : `[可用: ${availBoxes}${baseUnit}]`;
            }

            const optionText = `📦 ${p.name} [${prodCode}] ${stockLabel}`;
            const $opt = $('<option></option>')
                .val(prodCode)
                .text(optionText)
                .attr('data-base-unit', baseUnit)
                .attr('data-sub-unit', subUnit)
                .attr('data-avail-boxes', availBoxes)
                .attr('data-avail-pieces', availPieces)
                .attr('data-out-of-stock', isOutOfStock ? 'Y' : 'N');

            if (selectedProductId && selectedProductId === prodCode) {
                $opt.prop('selected', true);
            }

            $group.append($opt);
        });

        $select.append($group);
    };

    appendGroup('🇹🇼 台灣市場實體產品', twProducts);
    appendGroup('🇲🇾 馬來西亞市場實體產品', myProducts);

    if ($.fn.select2) {
        if ($select.hasClass('select2-hidden-accessible')) {
            $select.select2('destroy');
        }
        $select.select2({
            width: '100%',
            dropdownParent: dropdownParent ? $(dropdownParent) : null,
            placeholder: '-- 請選擇產品品項 --',
            allowClear: true
        });
    }
}

// ==========================================================================
// 8. 單據儲存與實體庫存寫入 (工作台與 Modal 提交)
// ==========================================================================
function resetAuditForm() {
    $('#selectAuditWarehouse').val('').trigger('change.select2');
    $('#selectAuditProduct').empty().append('<option value="">-- 請先選擇盤點倉儲 --</option>').trigger('change.select2');
    $('#selectAuditOperator').val('').trigger('change.select2');
    $('#selectAuditProspect').val('').trigger('change.select2');
    $('#auditValBookQty').text('0');
    $('#auditInputPhysicalQty').val('');
    $('#auditInputBatchNo').val('');
    $('#auditInputUnitCost').val('');
    $('#auditInputUnitSv').val('');
    $('#auditInputCurrency').val('TWD');
    $('#auditInputCurrencyText').text('TWD');
    $('#auditTxtReason').val('');
}

async function commitAuditRecord() {
    const whId = $('#selectAuditWarehouse').val();
    const prodId = $('#selectAuditProduct').val();
    const operatorId = $('#selectAuditOperator').val();

    if (!whId) return AppToast.warning("請先選擇「盤點倉儲據點」！");
    if (!prodId) return AppToast.warning("請先選擇「盤點品項」！");
    if (!operatorId) return AppToast.warning("請選擇「執行經手人」！");

    const bookQty = parseInt($('#auditValBookQty').text(), 10) || 0;
    const physicalQty = parseInt($('#auditInputPhysicalQty').val(), 10) || 0;
    const diff = AppCalc.sub(physicalQty, bookQty);

    const prod = appState.products.find(p => p.product_code === prodId || p.official_product_code === prodId);
    const officialCode = prod ? prod.product_code : prodId;
    const prodName = prod ? prod.name : '';

    const unitCost = parseFloat($('#auditInputUnitCost').val()) || 0;
    const unitSv = parseFloat($('#auditInputUnitSv').val()) || 0;
    const totalCost = AppCalc.multiply(Math.abs(diff), unitCost, 2);
    const totalSv = AppCalc.multiply(Math.abs(diff), unitSv, 2);

    const adjType = diff >= 0 ? '盤盈' : $('#auditSelAdjType').val();
    const reason = diff === 0 ? '帳實相符例行備忘' : ($('#auditTxtReason').val().trim() || '現場實物盤點差異調整');

    const adjNo = generateNextSeqId(appState.adjustments, `ADJ-${AppDate.toClean8()}-`, 'id', 4);
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const todaySheetDate = AppDate.now('sheet');
    const currency = $('#auditInputCurrency').val() || ((prod && (prod.region_code === 'MY' || String(prod.product_code).startsWith('MY'))) ? 'MYR' : 'TWD');

    const stockIdVal = $('#selectAuditProduct option:selected').data('stock-id') || '';
    const batchNoVal = $('#auditInputBatchNo').val().trim();
    const expiryDateVal = $('#selectAuditProduct option:selected').data('expiry-date') 
        ? AppDate.toSheet($('#selectAuditProduct option:selected').data('expiry-date')) 
        : todaySheetDate;

    const rowDataArray = [
        adjNo, adjType, whId, '', officialCode, prodName, prodId,
        stockIdVal, batchNoVal, expiryDateVal, $('#auditAdjUnit').val(),
        diff, currency, unitCost, totalCost, unitSv, totalSv,
        $('#selectAuditProspect').val() || '', operatorId, todaySheetDate,
        reason, currentUser, nowStr, currentUser, nowStr
    ];

    const newObj = {
        id: adjNo, adj_type: adjType, from_warehouse_id: whId, to_warehouse_id: '',
        official_product_code: officialCode, product_name_snaps: prodName,
        product_id: prodId, stock_id: stockIdVal, batch_no: batchNoVal,
        expiry_date: expiryDateVal, adj_unit: $('#auditAdjUnit').val(), quantity: diff,
        currency_code: currency, unit_cost: unitCost, total_cost: totalCost,
        unit_sv: unitSv, total_sv: totalSv, target_prospect_id: $('#selectAuditProspect').val() || '',
        operator_partner_id: operatorId, adj_date: todaySheetDate, reason_desc: reason,
        created_by: currentUser, created_at: nowStr, modified_by: currentUser, modified_at: nowStr
    };

    const $btn =$('#btnSubmitAudit');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        // 1. 寫入盤點調撥主檔 (表 307)
        await SheetAdapter.createRow(SHEET_NAMES.ADJUSTMENTS, adjNo, rowDataArray, GAS_DEPLOY_ID.PSI);
        appState.adjustments.unshift(newObj);

        // 2. 實質同步寫入庫存主檔 (表 302)
        if (diff !== 0) {
            await syncAdjustmentToStocks(newObj, false);
        }

        const auditModalEl = document.getElementById('modalAuditWorkbench');
        if (auditModalEl) {
            const auditModal = bootstrap.Modal.getInstance(auditModalEl);
            if (auditModal) auditModal.hide();
        }

        refreshAllViews();
        AppToast.success(`盤點單據【${adjNo}】已成功建立，庫存主檔現貨同步更新！`);
    } catch (err) {
        AppToast.error("寫入失敗: " + err.message);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>寫入盤點覆核單據');
    }
}

async function commitTransferOrder() {
    const fromWh = $('#selectTrFromWarehouse').val();
    const toWh = $('#selectTrToWarehouse').val();
    const prodId = $('#selectTrProduct').val();
    const qty = parseInt($('#inputTrQty').val(), 10) || 0;
    const operatorId = $('#selectTrOperator').val();
    const adjDate = $('#trAdjDate').val();
    const reason = $('#inputTrReason').val().trim();

    if (!fromWh) return AppToast.warning("請選擇「調出來源倉」！");
    if (!toWh) return AppToast.warning("請選擇「調入目的倉」！");
    if (fromWh === toWh) return AppToast.warning("調出來源倉與調入目的倉不可相同！");
    if (!prodId) return AppToast.warning("請選擇「調撥品項」！");
    if (qty <= 0) return AppToast.warning("請填寫大於 0 的調撥數量！");
    if (!operatorId) return AppToast.warning("請選擇「執行經手夥伴」！");
    if (!adjDate) return AppToast.warning("請選擇「調撥日期」！");
    if (!reason) return AppToast.warning("請輸入「調撥事由與物流追蹤說明」！");

    const matchedStocks = appState.stocks.filter(s => s.product_id === prodId && s.warehouse_id === fromWh);
    const prod = appState.products.find(p => p.product_code === prodId || p.official_product_code === prodId);
    const trUnit = $('#trAdjUnit').val() || (prod ? (prod.base_unit || '盒') : '盒');
    const isTransferBox = isMasterPackUnit(trUnit, prodId, prod ? prod.product_code : prodId);
    const availQty = matchedStocks.reduce((sum, s) => {
        const val = isTransferBox
            ? (s.available_qty !== undefined ? s.available_qty : Math.max(0, (s.quantity || 0) - (s.reserved_qty || 0)))
            : (s.available_pieces_qty !== undefined ? s.available_pieces_qty : Math.max(0, (s.pieces_qty || 0) - (s.reserved_pieces_qty || 0)));
        return sum + val;
    }, 0);

    if (qty > availQty) {
        AppToast.error(`【ERR_INSUFFICIENT_STOCK 調撥超額阻斷】調撥數量 (${qty} ${trUnit}) 超出來源倉可用量 (${availQty} ${trUnit})！禁止負數移轉。`);
        return;
    }

    const officialCode = prod ? prod.product_code : prodId;
    const prodName = prod ? prod.name : '';
    const unitCost = parseFloat($('#trInputUnitCost').val()) || 0;
    const unitSv = parseFloat($('#trInputUnitSv').val()) || 0;
    const currency = $('#trInputCurrency').val() || 'TWD';
    const totalCost = AppCalc.multiply(qty, unitCost, 2);
    const totalSv = AppCalc.multiply(qty, unitSv, 2);

    const adjNo = generateNextSeqId(appState.adjustments, `ADJ-${AppDate.toClean8()}-`, 'id', 4);
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const todaySheetDate = AppDate.now('sheet');
    const transferDateVal = $('#trAdjDate').val() ? AppDate.toSheet($('#trAdjDate').val()) : todaySheetDate;

    const matchedStock = matchedStocks[0];
    const stockIdVal = $('#selectTrProduct').data('stock-id') || (matchedStock ? matchedStock.id : '');
    const batchNoVal = $('#trInputBatchNo').val().trim() || (matchedStock ? matchedStock.batch_no : '');
    const expiryDateVal = matchedStock ? matchedStock.expiry_date : todaySheetDate;

    const rowDataArray = [
        adjNo, '跨倉調撥', fromWh, toWh, officialCode, prodName, prodId,
        stockIdVal, batchNoVal, expiryDateVal, $('#trAdjUnit').val(),
        -qty, currency, unitCost, totalCost, unitSv, totalSv,
        '', operatorId, transferDateVal, reason, currentUser, nowStr, currentUser, nowStr
    ];

    const newObj = {
        id: adjNo, adj_type: '跨倉調撥', from_warehouse_id: fromWh, to_warehouse_id: toWh,
        official_product_code: officialCode, product_name_snaps: prodName,
        product_id: prodId, stock_id: stockIdVal, batch_no: batchNoVal,
        expiry_date: expiryDateVal, adj_unit: $('#trAdjUnit').val(), quantity: -qty,
        currency_code: currency, unit_cost: unitCost, total_cost: totalCost,
        unit_sv: unitSv, total_sv: totalSv, target_prospect_id: '',
        operator_partner_id: operatorId, adj_date: transferDateVal, reason_desc: reason,
        created_by: currentUser, created_at: nowStr, modified_by: currentUser, modified_at: nowStr
    };

    try {
        // 1. 寫入調撥單據
        await SheetAdapter.createRow(SHEET_NAMES.ADJUSTMENTS, adjNo, rowDataArray, GAS_DEPLOY_ID.PSI);
        appState.adjustments.unshift(newObj);

        // 2. 實質執行雙向調撥扣減與增補
        await syncAdjustmentToStocks(newObj, false);

        const transferModalEl = document.getElementById('modalTransferWorkbench');
        if (transferModalEl) {
            const transferModal = bootstrap.Modal.getInstance(transferModalEl);
            if (transferModal) transferModal.hide();
        }

        refreshAllViews();
        AppToast.success(`跨倉調撥單【${adjNo}】已成功建立，來源倉與目的倉現貨已完成移轉！`);
    } catch (err) {
        AppToast.error("調撥單建立失敗: " + err.message);
    }
}

function handleModalAdjTypeChange() {
    const type = $('#fieldAdjType').val();
    const $toWh =$('#fieldToWarehouseId');
    const $targetProspect =$('#fieldTargetProspectId');
    const $packBox =$('#modalPackModeBox');
    const $packPiece =$('#modalPackModePiece');
    const $lblPiece =$('label[for="modalPackModePiece"]');

    if (type === '拆盒解封') {
        if ($packPiece.is(':checked')) {$packBox.prop('checked', true);
            AppToast.info("「拆盒解封」係將密封整裝拆解為散件，已自動為您切換為「官方原裝」！");
        }
        $packPiece.prop('disabled', true);$lblPiece.addClass('opacity-50 text-muted disabled').attr('title', '拆盒解封對象必須為密封原裝，禁止選擇散裝');
    } else {
        $packPiece.prop('disabled', false);$lblPiece.removeClass('opacity-50 text-muted disabled').removeAttr('title');
    }

    if (type === '跨倉調撥') {
        $toWh.prop('disabled', false);$('label[for="fieldToWarehouseId"]').html('調入倉儲 <span class="text-danger">*</span>');
    } else {
        $toWh.val('').trigger('change.select2').prop('disabled', true);$('label[for="fieldToWarehouseId"]').html('調入倉儲 <span class="text-secondary small">(單倉異動無須填寫)</span>');
    }

    if (type === '試用發放') {
        $targetProspect.prop('disabled', false);$('label[for="fieldTargetProspectId"]').html('試用對象客戶 <span class="text-danger">* (CRM 追蹤)</span>');
    } else {
        $targetProspect.prop('disabled', true);$('label[for="fieldTargetProspectId"]').html('試用對象客戶 <span class="text-secondary small">(非試用發放無須選擇)</span>');
    }

    updateQuantitySignUI(type);
    renderAdjTypeHint(type);
    handleModalProductChange();
    updateAdjustStockFeedback();
}

function handleModalProductChange() {
    const prodId = $('#fieldProductId').val();
    if (!prodId) return;

    const prod = appState.products.find(p => p.product_code === prodId || p.official_product_code === prodId);
    if (!prod) return;

    const packMode = $('input[name="modalPackMode"]:checked').val() || 'BOX';
    const targetUnit = (packMode === 'PIECE') ? (prod.sub_unit || '支') : (prod.base_unit || '盒');

    const spec = AppCalc.deriveLooseSpec(prod, targetUnit);
    const currency = prod.currency || ((prod.region_code === 'MY' || String(prod.product_code).startsWith('MY')) ? 'MYR' : 'TWD');

    $('#fieldOfficialProductCode').val(prod.product_code);
    $('#fieldProductNameSnaps').val(prod.name);

    const fromWh = $('#fieldFromWarehouseId').val();
    const matchedStock = appState.stocks
        .filter(s => s.product_id === prodId && s.warehouse_id === fromWh && s.available_qty > 0)
        .sort((a, b) => (a.expiry_date || '9999').localeCompare(b.expiry_date || '9999'))[0];

    $('#fieldStockId').val(matchedStock ? matchedStock.id : '');
    $('#fieldBatchNo').val(matchedStock ? matchedStock.batch_no : `LOT${AppDate.toClean8()}`);
    $('#fieldExpiryDate').val(matchedStock && matchedStock.expiry_date ? AppDate.toInput(matchedStock.expiry_date) : AppDate.now('input'));

    $('#fieldAdjUnit').val(targetUnit);
    $('#fieldAdjUnitText').text(targetUnit);
    $('#fieldCurrencyCode').val(currency);
    $('#fieldCurrencyCodeText').text(currency);

    $('#fieldUnitCost').val(spec.unitPrice || spec.unitCost || prod.price);
    $('#fieldUnitSv').val(spec.unitSV || prod.sv_point);

    updateAdjustStockFeedback();
    calculateModalTotals();
}

function calculateModalTotals() {
    const rawInput = parseInt($('#fieldQuantity').val(), 10);
    const cost = parseFloat($('#fieldUnitCost').val()) || 0;
    const sv = parseFloat($('#fieldUnitSv').val()) || 0;
    const curr = $('#fieldCurrencyCode').val() || 'TWD';

    const reqQty = (isNaN(rawInput) || rawInput === 0) ? 0 : Math.abs(rawInput);
    const totalCost = AppCalc.multiply(reqQty, cost, 2);
    const totalSv = AppCalc.multiply(reqQty, sv, 2);

    $('#fieldTotalCost').val(formatCurrency(totalCost, curr));
    $('#fieldTotalSv').val(`${formatSV(totalSv, 'INTERNAL')} SV`);
}

function updateQuantitySignUI(adjType) {
    const $prefix =$('#fieldQuantitySignPrefix');
    if (adjType === '盤盈') {
        $prefix.text('+').removeClass('text-danger').addClass('text-success');
    } else {
        $prefix.text('-').removeClass('text-success').addClass('text-danger');
    }
}

function openAddAdjustmentModal() {
    $('#modalAdjustTitle').html('<i class="fa-solid fa-file-circle-plus text-primary me-1"></i>發起盤點調撥單據');
    $('#formMode').val('add');
    $('#formAdjust')[0].reset();

    const todayIso = AppDate.now('input');
    const dateCode = todayIso.replace(/-/g, '');
    const adjNo = generateNextSeqId(appState.adjustments, `ADJ-${dateCode}-`, 'id', 4);

    $('#fieldId').val(adjNo);
    $('#fieldAdjDate').val(todayIso);
    $('#fieldQuantity').val(1);
    $('#fieldAdjType').val('自用消耗');
    updateQuantitySignUI('自用消耗');
    $('#modalPackModeBox').prop('checked', true);

    const currentUserName = getCurrentUser();
    const matchedPartner = appState.partners.find(p => {
        const pName = EntityResolver.partner(p.partner_id, appState.partners, appState.persons, 1);
        return pName.includes(currentUserName) || (currentUserName === 'RAY' && pName.includes('翁榮祥')) || (currentUserName === 'JARVIS' && pName.includes('林承志'));
    });
    if (matchedPartner) {
        $('#fieldOperatorPartnerId').val(matchedPartner.partner_id).trigger('change.select2');
    }

    handleModalAdjTypeChange();
    new bootstrap.Modal(document.getElementById('modalAdjust')).show();
}

function openEditAdjustmentModal(id) {
    const adj = appState.adjustments.find(a => a.id === id);
    if (!adj) return;

    $('#modalAdjustTitle').html('<i class="fa-solid fa-pen text-primary me-1"></i>編輯盤點調撥單據');
    $('#formMode').val('edit');

    $('#fieldId').val(adj.id);
    $('#fieldAdjType').val(adj.adj_type);
    handleModalAdjTypeChange();

    $('#fieldAdjDate').val(AppDate.toInput(adj.adj_date));
    $('#fieldOperatorPartnerId').val(adj.operator_partner_id).trigger('change.select2');
    $('#fieldFromWarehouseId').val(adj.from_warehouse_id).trigger('change.select2');
    $('#fieldToWarehouseId').val(adj.to_warehouse_id).trigger('change.select2');

    populateAdjustProductSelectWithStock('#fieldProductId', adj.from_warehouse_id, adj.product_id, '#modalAdjust');
    const isEditBox = isMasterPackUnit(adj.adj_unit, adj.product_id, adj.official_product_code);
    $(`input[name="modalPackMode"][value="${isEditBox ? 'BOX' : 'PIECE'}"]`).prop('checked', true);

    $('#fieldOfficialProductCode').val(adj.official_product_code);
    $('#fieldProductNameSnaps').val(adj.product_name_snaps);
    $('#fieldStockId').val(adj.stock_id);
    $('#fieldBatchNo').val(adj.batch_no);
    $('#fieldExpiryDate').val(adj.expiry_date ? AppDate.toInput(adj.expiry_date) : '');

    $('#fieldAdjUnit').val(adj.adj_unit);
    $('#fieldAdjUnitText').text(adj.adj_unit);
    $('#fieldCurrencyCode').val(adj.currency_code);
    $('#fieldCurrencyCodeText').text(adj.currency_code);

    $('#fieldQuantity').val(Math.abs(adj.quantity));
    $('#fieldUnitCost').val(adj.unit_cost);
    $('#fieldUnitSv').val(adj.unit_sv);

    $('#fieldTargetProspectId').val(adj.target_prospect_id).trigger('change.select2');
    $('#fieldReasonDesc').val(adj.reason_desc);

    calculateModalTotals();
    new bootstrap.Modal(document.getElementById('modalAdjust')).show();
}

async function saveAdjustmentRecord() {
    const mode = $('#formMode').val();
    const id = $('#fieldId').val().trim();
    const adjType = $('#fieldAdjType').val();
    const adjDate = $('#fieldAdjDate').val();
    const operatorId = $('#fieldOperatorPartnerId').val();
    const fromWh = $('#fieldFromWarehouseId').val();
    const toWh = $('#fieldToWarehouseId').val();
    const prodId = $('#fieldProductId').val();
    const adjUnit = $('#fieldAdjUnit').val();
    const rawQtyInput = parseInt($('#fieldQuantity').val(), 10);
    const curr = $('#fieldCurrencyCode').val();
    const cost = parseFloat($('#fieldUnitCost').val()) || 0;
    const sv = parseFloat($('#fieldUnitSv').val()) || 0;
    const reason = $('#fieldReasonDesc').val().trim();
    const targetProspectId = $('#fieldTargetProspectId').val();
    const packMode = $('input[name="modalPackMode"]:checked').val() || 'BOX';

    if (!id) return AppToast.warning("調撥單號主鍵不可為空！");
    if (!adjDate) return AppToast.warning("請選擇「調整發生日期」！");
    if (!operatorId) return AppToast.warning("請選擇「經手夥伴」！");
    if (!fromWh) return AppToast.warning("請選擇「調出/發生倉儲」！");
    if (!prodId) return AppToast.warning("請選擇「產品品項」！");

    if (isNaN(rawQtyInput) || rawQtyInput === 0) {
        AppToast.error("【數量無效阻斷】調整數量不可為 0、負數符號單獨存在或空白！");
        $('#fieldQuantity').focus();
        return;
    }

    const reqQty = Math.abs(rawQtyInput);
    const existing = appState.adjustments.find(a => a.id === id);
    let availBoxes = parseInt($('#fieldProductId').data('avail-boxes'), 10) || 0;
    let availPieces = parseInt($('#fieldProductId').data('avail-pieces'), 10) || 0;

    // 編輯模式下若同倉同品項，預先加回原單據扣減量再檢核，避免誤判存量不足
    if (mode === 'edit' && existing && existing.from_warehouse_id === fromWh && existing.product_id === prodId && existing.quantity < 0) {
        const oldIsBox = isMasterPackUnit(existing.adj_unit, existing.product_id, existing.official_product_code);
        if (oldIsBox) availBoxes = AppCalc.add(availBoxes, Math.abs(existing.quantity));
        else availPieces = AppCalc.add(availPieces, Math.abs(existing.quantity));
    }

    const currentStockAvail = (packMode === 'BOX') ? availBoxes : availPieces;

    const prod = appState.products.find(p => p.product_code === prodId || p.official_product_code === prodId);
    const baseUnit = prod ? (prod.base_unit || '盒') : '盒';

    // 業務規則硬檢核
    if (adjType === '跨倉調撥') {
        if (!toWh) return AppToast.error("【跨倉調撥阻斷】跨倉調撥必須選擇「調入目的倉儲」！");
        if (fromWh === toWh) return AppToast.error("【跨倉調撥阻斷】調出來源倉與調入目的倉不可相同！");
        if (reqQty > currentStockAvail) return AppToast.error(`【跨倉調撥超額阻斷】調撥數量 (${reqQty} ${adjUnit}) 超出來源倉可用庫存 (${currentStockAvail} ${adjUnit})！`);
    } else if (adjType === '盤虧' || adjType === '破損過期' || adjType === '自用消耗') {
        if (reqQty > currentStockAvail) return AppToast.error(`【存量不足阻斷】扣減數量 (${reqQty} ${adjUnit}) 超出調出倉可用存量 (${currentStockAvail} ${adjUnit})！`);
    } else if (adjType === '試用發放') {
        if (!targetProspectId) return AppToast.error("【試用發放阻斷】試用發放必須指派「試用對象客戶」，以利後續 CRM 體驗轉化追蹤！");
        if (reqQty > currentStockAvail) return AppToast.error(`【試用發放阻斷】發放數量 (${reqQty} ${adjUnit}) 超出可用存量 (${currentStockAvail} ${adjUnit})！`);
    } else if (adjType === '拆盒解封') {
        if (packMode === 'PIECE') return AppToast.error("【拆盒解封阻斷】拆盒解封對象必須為密封原裝整盒！");
        if (prod && (prod.allow_decant === 'N' || prod.pieces_per_box <= 1)) return AppToast.error(`【拆盒解封阻斷】品項【${prod.name}】官方規格不可拆售！`);
        if (reqQty > availBoxes) return AppToast.error(`【拆盒解封阻斷】拆解盒數 (${reqQty} ${baseUnit}) 超出現有可用整盒 (${availBoxes} ${baseUnit})！`);
    }

    const finalQuantity = (adjType === '盤盈') ? reqQty : -reqQty;
    const totalCost = AppCalc.multiply(reqQty, cost, 2);
    const totalSv = AppCalc.multiply(reqQty, sv, 2);

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const adjDateVal = AppDate.toSheet($('#fieldAdjDate').val());
    const expiryDateVal = $('#fieldExpiryDate').val() ? AppDate.toSheet($('#fieldExpiryDate').val()) : '';

    const rowDataArray = [
        id, adjType, fromWh, (adjType === '跨倉調撥') ? toWh : '',
        $('#fieldOfficialProductCode').val().trim(), $('#fieldProductNameSnaps').val().trim(),
        prodId, $('#fieldStockId').val().trim(), $('#fieldBatchNo').val().trim(),
        expiryDateVal, adjUnit, finalQuantity, curr, cost, totalCost, sv, totalSv,
        targetProspectId || '', operatorId, adjDateVal, reason, createdBy, createdAt, currentUser, nowStr
    ];

    const updatedObj = {
        id, adj_type: adjType, from_warehouse_id: fromWh,
        to_warehouse_id: (adjType === '跨倉調撥') ? toWh : '',
        official_product_code: $('#fieldOfficialProductCode').val().trim(),
        product_name_snaps: $('#fieldProductNameSnaps').val().trim(),
        product_id: prodId, stock_id: $('#fieldStockId').val().trim(),
        batch_no: $('#fieldBatchNo').val().trim(), expiry_date: expiryDateVal,
        adj_unit: adjUnit, quantity: finalQuantity, currency_code: curr,
        unit_cost: cost, total_cost: totalCost, unit_sv: sv, total_sv: totalSv,
        target_prospect_id: targetProspectId || '', operator_partner_id: operatorId,
        adj_date: adjDateVal, reason_desc: reason,
        created_by: createdBy, created_at: createdAt,
        modified_by: currentUser, modified_at: nowStr
    };

    const $btn = $('#btnSaveAdjust');
    const stocksBackup = JSON.parse(JSON.stringify(appState.stocks));
    const adjustmentsBackup = JSON.parse(JSON.stringify(appState.adjustments));
    let reversedOld = false;
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        // 1. 若為編輯模式，先逆向回復舊單據的庫存
        if (mode === 'edit' && existing) {
            await syncAdjustmentToStocks(existing, true);
            reversedOld = true;
        }

        // 2. 寫入單據主檔 (表 307)
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.ADJUSTMENTS, id, rowDataArray, GAS_DEPLOY_ID.PSI);
            appState.adjustments.unshift(updatedObj);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.ADJUSTMENTS, id, rowDataArray, GAS_DEPLOY_ID.PSI);
            const idx = appState.adjustments.findIndex(a => a.id === id);
            if (idx !== -1) appState.adjustments[idx] = updatedObj;
        }

        // 3. 實質同步寫入庫存主檔 (表 302)
        await syncAdjustmentToStocks(updatedObj, false);

        bootstrap.Modal.getInstance(document.getElementById('modalAdjust')).hide();
        refreshAllViews();
        AppToast.success(`單據【${id}】（${adjType}）已儲存，庫存主檔已同步更新！`);
    } catch (err) {
        appState.stocks = stocksBackup;
        appState.adjustments = adjustmentsBackup;
        if (reversedOld && existing) {
            try { await syncAdjustmentToStocks(existing, false); } catch (_) {}
        }
        AppToast.error("寫入失敗：" + err.message);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

async function deleteAdjustmentRecord(id) {
    const item = appState.adjustments.find(a => a.id === id);
    if (!item) return;

    const confirmed = await AppDialog.confirm(`確定要自 Google 試算表中永久撤銷/刪除單據【${id}】嗎？系統將自動反向回復庫存現貨！`, {
        title: '刪除單據與庫存回復確認',
        confirmText: '確定刪除並回復',
        confirmClass: 'btn-danger'
    });

    if (!confirmed) return;

    try {
        // 1. 先反向回復對應的庫存現貨
        await syncAdjustmentToStocks(item, true);

        // 2. 刪除調撥記錄
        await SheetAdapter.deleteRow(SHEET_NAMES.ADJUSTMENTS, id, GAS_DEPLOY_ID.PSI);
        appState.adjustments = appState.adjustments.filter(a => a.id !== id);

        refreshAllViews();
        AppToast.success(`單據【${id}】已刪除，庫存存量已自動回復校準！`);
    } catch (err) {
        AppToast.error("刪除失敗: " + err.message);
    }
}

// ==========================================================================
// 9. 下載 CSV 報表
// ==========================================================================
function exportAdjustmentsCsv() {
    const csv = Papa.unparse(appState.adjustments);
    const blob = new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `psi_adjustments_${AppDate.toClean8()}.csv`;
    a.click();
    AppToast.info("已下載盤點調撥 CSV 總檔");
}
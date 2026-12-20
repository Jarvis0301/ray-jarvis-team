// ==========================================================================
// 1. Google 雲端試算表設定與核心常數
// ==========================================================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const GAS_DEPLOY_ID = {
    PRD: APP_CONFIG.GAS.PRD
};

const SHEET_NAMES = {
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    DETAILS: APP_CONFIG.SHEET_NAMES.PRD.DETAILS,
    CATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES,
    SUBCATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.SUBCATEGORIES,
    TYPES: APP_CONFIG.SHEET_NAMES.PRD.TYPES
};

/**
 * 依據「上市日期」與「下市日期」計算產品上市狀態
 * 全面整合 AppDate 多階精度時間戳轉換，支援 YYYY / YYYY-MM / YYYY-MM-DD
 */
function getLaunchStatus(launchDateStr, discontinueDateStr) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTs = today.getTime();

    // 透過 AppDate 取得毫秒時間戳記 (解析失敗回傳 0)
    const lTs = AppDate.toTimestamp(launchDateStr);
    const dTs = AppDate.toTimestamp(discontinueDateStr);

    // 1. 若上市日期大於今日零時 -> 即將上市
    if (lTs > 0 && lTs > todayTs) {
        return { 
            code: 'COMING_SOON', 
            text: '即將上市', 
            badge: UIBadges.product.launchStatus('COMING_SOON') 
        };
    }

    // 2. 若下市日期小於等於今日零時 -> 已下市
    if (dTs > 0 && dTs <= todayTs) {
        return { 
            code: 'DISCONTINUED', 
            text: '已下市', 
            badge: UIBadges.product.launchStatus('DISCONTINUED') 
        };
    }

    // 3. 其餘情況皆為正常販售中
    return { 
        code: 'ACTIVE', 
        text: '販售中', 
        badge: UIBadges.product.launchStatus('ACTIVE') 
    };
}

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    products: [],          // prd_items (主檔) + prd_item_details (詳情) 聯合資料
    categories: [],        // prd_categories (產品主系列)
    subcategories: [],     // prd_subcategories (產品次系列)
    types: []              // prd_types (產品型態)
};

let dataTableMasterProducts = null;
let isInitialized = false;
let currentFxRate = APP_CONFIG.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00;           // 基準結算匯率狀態變數 (預設 1 MYR = 8.00 TWD)
let dataTableCrossBorderMatrix = null;
let filterDockController = null;

// ==========================================================================
// 3. 系統生命週期與事件初始化
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.PRD);
    }
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    $('#crossBorderFxRateInput').val(currentFxRate.toFixed(2));

    bindUIEvents();

    if (SPREADSHEET_ID) {
        await fetchGoogleSheetsData();
    } else {
        AppToast.error("未設定 Google 試算表 ID，無法讀取產品資料！");
        refreshView();
    }
}

// ==========================================================================
// 4. 資料讀取與 5 表解析引擎 (依欄位順序解析)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');

    try {
        const [rawItems, rawDetails, rawCats, rawSubcats, rawTypes] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[prd-basic] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.DETAILS).catch(err => { console.warn('[prd-basic] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.CATEGORIES).catch(err => { console.warn('[prd-basic] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.SUBCATEGORIES).catch(err => { console.warn('[prd-basic] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TYPES).catch(err => { console.warn('[prd-basic] 雲端資料讀取失敗:', err); return []; })
        ]);

        appState.categories = parseCategoriesTable(rawCats);
        appState.subcategories = parseSubcategoriesTable(rawSubcats);
        appState.types = parseTypesTable(rawTypes);

        const items = parseItemsTable(rawItems);
        const details = parseDetailsTable(rawDetails);

        appState.products = items.map(item => {
            const detail = details.find(d => String(d.product_id) === String(item.product_code)) || {};
            return {
                ...item,
                ...detail,
                product_code: item.product_code
            };
        });

        refreshView();
        AppToast.success(`已成功同步 ${appState.products.length} 筆產品資料`);
    } catch (err) {
        console.warn("Google Sheets 資料讀取異常:", err);
        AppToast.error("Google 試算表連線異常，無法讀取完整產品資料！");
        refreshView();
    } finally {
        AppLoading.hide();
    }
}

function parseItemsTable(rows) {
    const defaultCurr = APP_CONFIG.FIN?.DEFAULT_CURRENCY || 'TWD';
    return rows.map((r, idx) => ({
        product_code: getVal(r, 0, `SKU_${idx + 1}`),
        region_code: getVal(r, 1, 'TW'),
        base_code: getVal(r, 2, ''),
        name: getVal(r, 3, '未命名產品'),
        short_name: getVal(r, 4, ''),
        short_summary: getVal(r, 5, ''),
        category_code: getVal(r, 6, ''),
        subcategory_code: getVal(r, 7, ''),
        type_code: getVal(r, 8, ''),
        package_spec: getVal(r, 9, ''),
        piece_spec: getVal(r, 10, ''),             // Index 10: 最小受控單位規格
        product_weight: parseInt(getVal(r, 11, '0'), 10) || 0, // Index 11: 產品重量(g)
        base_unit: getVal(r, 12, '盒'),             // Index 12: 官方原裝標準計量單位
        sub_unit: getVal(r, 13, ''),               // Index 13: 散裝出貨最小受控單位
        pieces_per_box: parseInt(getVal(r, 14, '1'), 10) || 1, // Index 14: 單盒(箱)散件總量 N
        allow_decant: getVal(r, 15, 'Y').toUpperCase() === 'N' ? 'N' : 'Y', // Index 15: 是否開放拆盒散賣
        price: parseFloat(getVal(r, 16, '0')) || 0,
        currency: getVal(r, 17, defaultCurr),
        sv_point: parseInt(getVal(r, 18, '0'), 10) || 0,
        primary_image_url: getVal(r, 19, 'https://via.placeholder.com/150/1a122d/c084fc?text=No+Image'),
        is_featured: ['TRUE', 'Y', '1'].includes(getVal(r, 20, 'FALSE').toUpperCase()),
        stock_status: getVal(r, 21, '現貨'),
        remarks: getVal(r, 22, ''),
        is_valid: getVal(r, 23, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
        launch_date: getVal(r, 24, ''),
        discontinue_date: getVal(r, 25, ''),       // Index 25: 停售/下市日期
        official_update_date: getVal(r, 26, ''),
        created_by: getVal(r, 27, 'SYSTEM'),
        created_at: getVal(r, 28, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 29, 'SYSTEM'),
        modified_at: getVal(r, 30, '2026-01-01 00:00:00')
    })).filter(item => item.product_code && item.name !== '未命名產品');
}

function parseDetailsTable(rows) {
    return rows.map((r, idx) => ({
        product_id: getVal(r, 0, `SKU_${idx + 1}`),
        hd_image_url: getVal(r, 1, ''),
        certifications: getVal(r, 2, ''),
        detailed_description: getVal(r, 3, ''),
        usage_scenarios: getVal(r, 4, ''),
        phrase_tags: getVal(r, 5, ''),
        features_and_functions: getVal(r, 6, ''),
        ingredients: getVal(r, 7, ''),
        official_site_url: getVal(r, 8, ''),
        detail_created_by: getVal(r, 9, 'SYSTEM'),
        detail_created_at: getVal(r, 10, '2026-01-01 00:00:00'),
        detail_modified_by: getVal(r, 11, 'SYSTEM'),
        detail_modified_at: getVal(r, 12, '2026-01-01 00:00:00')
    }));
}

function parseCategoriesTable(rows) {
    return rows.map((r, idx) => ({
        category_code: getVal(r, 0, `0${idx + 1}`),
        name_zh: getVal(r, 1, '未命名主系列'),
        name_en: getVal(r, 2, ''),
        icon_class: getVal(r, 3, 'fa-solid fa-folder'),
        text_color: getVal(r, 4, '#8b5cf6'),
        bg_color: getVal(r, 5, '#1a122d'),
        sort_order: parseInt(getVal(r, 6, '0'), 10) || 0,
        is_valid: getVal(r, 7, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
        created_by: getVal(r, 8, 'SYSTEM'),
        created_at: getVal(r, 9, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 10, 'SYSTEM'),
        modified_at: getVal(r, 11, '2026-01-01 00:00:00')
    })).filter(c => c.category_code && c.name_zh !== '未命名主系列');
}

function parseSubcategoriesTable(rows) {
    return rows.map((r, idx) => ({
        subcategory_code: getVal(r, 0, `0${idx + 1}01`),
        category_code: getVal(r, 1, '01'),
        name_zh: getVal(r, 2, '未命名次系列'),
        name_en: getVal(r, 3, ''),
        icon_class: getVal(r, 4, 'fa-solid fa-tag'),
        text_color: getVal(r, 5, '#c084fc'),
        bg_color: getVal(r, 6, '#1a122d'),
        sort_order: parseInt(getVal(r, 7, '0'), 10) || 0,
        is_valid: getVal(r, 8, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
        created_by: getVal(r, 9, 'SYSTEM'),
        created_at: getVal(r, 10, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 11, 'SYSTEM'),
        modified_at: getVal(r, 12, '2026-01-01 00:00:00')
    })).filter(s => s.subcategory_code && s.name_zh !== '未命名次系列');
}

function parseTypesTable(rows) {
    return rows.map((r, idx) => ({
        type_code: getVal(r, 0, `0${idx + 1}01`),
        name_zh: getVal(r, 1, '未命名型態'),
        name_en: getVal(r, 2, ''),
        icon_class: getVal(r, 3, 'fa-solid fa-cubes'),
        text_color: getVal(r, 4, '#38bdf8'),
        bg_color: getVal(r, 5, '#1a122d'),
        sort_order: parseInt(getVal(r, 6, '0'), 10) || 0,
        is_valid: getVal(r, 7, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
        created_by: getVal(r, 8, 'SYSTEM'),
        created_at: getVal(r, 9, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 10, 'SYSTEM'),
        modified_at: getVal(r, 11, '2026-01-01 00:00:00')
    })).filter(t => t.type_code && t.name_zh !== '未命名型態');
}

// ==========================================================================
// 5. 外鍵關聯與多語系名稱解析
// ==========================================================================
function getCategoryByCode(code) {
    if (!code) return { category_code: '', name_zh: '未分類主系列', name_en: 'Uncategorized', icon_class: 'fa-solid fa-folder', text_color: '#8b5cf6', bg_color: '#1a122d' };
    const found = appState.categories.find(c => String(c.category_code).trim() === String(code).trim());
    return found || { category_code: code, name_zh: '未分類主系列', name_en: 'Uncategorized', icon_class: 'fa-solid fa-folder', text_color: '#8b5cf6', bg_color: '#1a122d' };
}

function getSubcategoryByCode(code) {
    if (!code) return { subcategory_code: '', category_code: '', name_zh: '未分類次系列', name_en: 'General Subcategory', icon_class: 'fa-solid fa-tag', text_color: '#f5f3ff', bg_color: '#1a122d' };
    const found = appState.subcategories.find(s => String(s.subcategory_code).trim() === String(code).trim());
    return found || { subcategory_code: code, category_code: '', name_zh: '未分類次系列', name_en: 'General Subcategory', icon_class: 'fa-solid fa-tag', text_color: '#f5f3ff', bg_color: '#1a122d' };
}

function getTypeByCode(code) {
    if (!code) return { type_code: '', name_zh: '未指定型態', name_en: 'General Type', icon_class: 'fa-solid fa-cubes', text_color: '#38bdf8', bg_color: '#1a122d' };
    const found = appState.types.find(t => String(t.type_code).trim() === String(code).trim());
    return found || { type_code: code, name_zh: '未指定型態', name_en: 'General Type', icon_class: 'fa-solid fa-cubes', text_color: '#38bdf8', bg_color: '#1a122d' };
}

function getLocalizedName(entity) {
    if (!entity) return '';
    return entity.name_zh || entity.name_en || '';
}

// ==========================================================================
// 6. 介面事件綁定與視圖渲染中樞
// ==========================================================================
function bindUIEvents() {
    $('#btnOpenNewProductModal').on('click', () => openAddProductModal());
    $('#btnSaveFullProduct').on('click', () => saveProductItem());
    $('#btnSaveTaxonomy').on('click', () => saveTaxonomyItem());

    // 原生/其他篩選條件變更
    $('#filterMasterRegion, #filterMasterLaunchStatus, #filterMasterStock, #filterMasterCertification, #filterMasterFeatured, #filterMasterValid, #filterMasterAllowDecant, #filterMasterPriceRange, #filterMasterSvRange').on('change', () => {
        applyMasterFilters();
    });

    // 響應式篩選導航塢（同步進階篩選數量徽章、已套用條件 Chips 與關鍵字一鍵清除）
    filterDockController = UI.initResponsiveFilterDock({
        keywordSelector: '#filterMasterSearch'
    });

    // 關鍵字即時搜尋
    $('#filterMasterSearch').on('input', () => {
        applyMasterFilters();
    });

    // 重設所有篩選條件
    $('#btnResetFilters').on('click', () => {
        resetMasterFilters();
    });

    // 主系列變更、次系列聯動更新與清除叉叉重設為 ALL
    $('#filterMasterCategory')
        .off('change select2:clear')
        .on('change', function () {
            const catVal = $(this).val() || 'ALL';
            updateFilterSubcategorySelect(catVal);
            applyMasterFilters();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    // 次系列變更與清除叉叉重設為 ALL
    $('#filterMasterSubcategory')
        .off('change select2:clear')
        .on('change', function () {
            applyMasterFilters();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    // 產品型態變更與清除叉叉重設為 ALL
    $('#filterMasterType')
        .off('change select2:clear')
        .on('change', function () {
            applyMasterFilters();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    // 產品 Modal 地區切換時同步更新幣別
    $('select[name="region_code"]').on('change', function () {
        const reg = $(this).val();
        updateModalCurrency(reg);
    });

    // 次系列變更時自動同步主系列下拉值
    $('#modalSelectSubcategory, select[name="subcategory_code"]').on('change', function () {
        const subcatCode = $(this).val();
        const subcat = getSubcategoryByCode(subcatCode);
        if (subcat && subcat.category_code) {
            $('#modalSelectCategory, select[name="category_code"]').val(subcat.category_code);
        }
    });

    // 跨國產品對照表：動態匯率變動監聽
    $('#crossBorderFxRateInput').off('input change').on('input change', function () {
        let rate = parseFloat($(this).val());
        if (isNaN(rate) || rate <= 0) {
            rate = APP_CONFIG.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00;
        }
        currentFxRate = rate;
        renderCrossBorderMatrix();
    });

    // 頁籤切換時重新校正圖表或 DataTable 欄寬
    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', (e) => {
        if (e.target.id === 'tabAnalyticsLink') {
            renderAnalyticsCharts();
        } else if (e.target.id === 'tabCrossborderLink') {
            if (dataTableCrossBorderMatrix) {
                requestAnimationFrame(() => dataTableCrossBorderMatrix.columns.adjust().draw(false));
            }
        } else if (e.target.id === 'tabListLink') {
            if (dataTableMasterProducts) {
                requestAnimationFrame(() => dataTableMasterProducts.columns.adjust().draw(false));
            }
        }
    });
}

function refreshView() {
    populateSelects();
    updateMasterHudStats();
    renderMasterTable();
    renderTaxonomyTables();
    renderCrossBorderMatrix();
    renderAnalyticsCharts();
    if (filterDockController) filterDockController.refresh();

    setTimeout(() => {
        $(window).trigger('resize');
    }, 200);
}

function formatFilterOptionText(nameZh, nameEn) {
    const zh = (nameZh || '').trim();
    const en = (nameEn || '').trim();
    return en ? `${zh} (${en})` : zh;
}

function populateSelects() {
    // 1. 產品主系列（做法一：value="ALL" + allowClear）
    const catOptions = [
        { code: 'ALL', name: '全部主系列' },
        ...appState.categories.map(c => ({
            code: c.category_code,
            name: formatFilterOptionText(c.name_zh, c.name_en)
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterMasterCategory',
        data: catOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部主系列',
        selectedValue: $('#filterMasterCategory').val() || 'ALL',
        searchable: false,
        creatable: false,
        grouped: false,
        allowClear: true
    });

    // 2. 產品次系列（做法一：依主系列聯動渲染，預設 ALL）
    updateFilterSubcategorySelect($('#filterMasterCategory').val() || 'ALL');

    // 3. 產品型態（做法一：value="ALL" + allowClear）
    const typeOptions = [
        { code: 'ALL', name: '全部產品型態' },
        ...appState.types.map(t => ({
            code: t.type_code,
            name: formatFilterOptionText(t.name_zh, t.name_en)
        }))
    ];
    UISelectOptions.core.render({
        target: '#filterMasterType',
        data: typeOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部產品型態',
        selectedValue: $('#filterMasterType').val() || 'ALL',
        searchable: false,
        creatable: false,
        grouped: false,
        allowClear: true
    });

    // 彈窗表單維持做法二（占位符 value="" + placeholder）
    populateModalTaxonomySelects('TW');
}

/**
 * 依據選定之主系列動態更新次系列篩選下拉選單
 */
function updateFilterSubcategorySelect(categoryCode = 'ALL') {
    let subList = appState.subcategories;
    if (categoryCode && categoryCode !== 'ALL') {
        subList = subList.filter(s => s.category_code === categoryCode);
    }

    const subOptions = [
        { code: 'ALL', name: '全部次系列' },
        ...subList.map(s => ({
            code: s.subcategory_code,
            name: formatFilterOptionText(s.name_zh, s.name_en)
        }))
    ];

    UISelectOptions.core.render({
        target: '#filterMasterSubcategory',
        data: subOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部次系列',
        selectedValue: 'ALL',
        searchable: false,
        creatable: false,
        grouped: false,
        allowClear: true
    });
}

function populateModalTaxonomySelects(regionCode = 'TW') {
    const $modalCat = $('#modalSelectCategory, select[name="category_code"]');
    const $modalSubcat = $('#modalSelectSubcategory, select[name="subcategory_code"]');
    const $modalType = $('#modalSelectType, select[name="type_code"]');

    $modalCat.empty().append('<option value="">請選擇產品主系列</option>');
    appState.categories.forEach(c => {
        const name = getLocalizedName(c, regionCode);
        $modalCat.append(`<option value="${c.category_code}">${name} (${c.category_code})</option>`);
    });

    $modalSubcat.empty().append('<option value="">請選擇產品次系列</option>');
    appState.subcategories.forEach(s => {
        const name = getLocalizedName(s, regionCode);
        const parentCat = getCategoryByCode(s.category_code);
        const catName = getLocalizedName(parentCat, regionCode);
        $modalSubcat.append(`<option value="${s.subcategory_code}">[${catName}] ${name} (${s.subcategory_code})</option>`);
    });

    $modalType.empty().append('<option value="">請選擇產品型態</option>');
    appState.types.forEach(t => {
        const name = getLocalizedName(t, regionCode);
        $modalType.append(`<option value="${t.type_code}">${name} (${t.type_code})</option>`);
    });
}

function getCurrencyByRegion(regionCode) {
    return String(regionCode).toUpperCase() === 'MY' ? 'MYR' : (APP_CONFIG.FIN?.DEFAULT_CURRENCY || 'TWD');
}

function updateModalCurrency(regionCode, forcedCurrency = null) {
    const currency = forcedCurrency || getCurrencyByRegion(regionCode);
    $('#modalCurrencyText').text(currency);
    $('input[name="currency"]').val(currency);
}

// ==========================================================================
// 7. Tab 1：HUD 戰況指標、篩選中樞與雙視圖（卡片 / 表格）渲染
// ==========================================================================
function updateMasterHudStats() {
    const products = appState.products || [];
    const total = products.length;
    const twCount = products.filter(p => p.region_code === 'TW').length;
    const myCount = products.filter(p => p.region_code === 'MY').length;
    const activeCount = products.filter(p => getLaunchStatus(p.launch_date, p.discontinue_date).code === 'ACTIVE').length;
    const outOfStockCount = products.filter(p => p.stock_status === '缺貨').length;
    const comingSoonCount = products.filter(p => getLaunchStatus(p.launch_date, p.discontinue_date).code === 'COMING_SOON').length;

    $('#hudTotalSku').text(total.toLocaleString());
    $('#hudTwSku').text(twCount.toLocaleString());
    $('#hudMySku').text(myCount.toLocaleString());
    $('#hudActiveSku').text(activeCount.toLocaleString());
    $('#hudOutOfStockSku').text(outOfStockCount.toLocaleString());
    $('#hudComingSoonSku').text(comingSoonCount.toLocaleString());
}

function resetMasterFilters() {
    $('#filterMasterSearch').val('');
    $('#filterMasterRegion').val('ALL');
    $('#filterMasterCategory').val('ALL').trigger('change.select2');
    updateFilterSubcategorySelect('ALL');
    $('#filterMasterType').val('ALL').trigger('change.select2');
    $('#filterMasterLaunchStatus').val('ALL');
    $('#filterMasterStock').val('ALL');
    $('#filterMasterCertification').val('ALL');
    $('#filterMasterFeatured').val('ALL');
    $('#filterMasterValid').val('ALL');
    $('#filterMasterAllowDecant').val('ALL');
    $('#filterMasterPriceRange').val('ALL');
    $('#filterMasterSvRange').val('ALL');

    if (filterDockController) filterDockController.refresh();
    applyMasterFilters();
}

function getFilteredMasterProducts() {
    const reg = $('#filterMasterRegion').val();
    const cat = $('#filterMasterCategory').val() || 'ALL';
    const subcat = $('#filterMasterSubcategory').val() || 'ALL';
    const type = $('#filterMasterType').val() || 'ALL';
    const launch = $('#filterMasterLaunchStatus').val();
    const stock = $('#filterMasterStock').val();
    const cert = $('#filterMasterCertification').val() || 'ALL';
    const featured = $('#filterMasterFeatured').val() || 'ALL';
    const valid = $('#filterMasterValid').val() || 'ALL';
    const allowDecant = $('#filterMasterAllowDecant').val() || 'ALL';
    const priceRange = $('#filterMasterPriceRange').val() || 'ALL';
    const svRange = $('#filterMasterSvRange').val() || 'ALL';
    const keyword = ($('#filterMasterSearch').val() || '').trim().toLowerCase();

    return appState.products.filter(p => {
        let currentCatCode = p.category_code;
        if (!currentCatCode && p.subcategory_code) {
            currentCatCode = getSubcategoryByCode(p.subcategory_code).category_code;
        }

        const matchReg = !reg || reg === 'ALL' || p.region_code === reg;
        const matchCat = !cat || cat === 'ALL' || String(currentCatCode) === String(cat);
        const matchSubcat = !subcat || subcat === 'ALL' || String(p.subcategory_code) === String(subcat);
        const matchType = !type || type === 'ALL' || String(p.type_code) === String(type);
        const matchStock = !stock || stock === 'ALL' || p.stock_status === stock;

        const launchStatusObj = getLaunchStatus(p.launch_date, p.discontinue_date);
        const matchLaunch = !launch || launch === 'ALL' || launchStatusObj.code === launch;

        const certText = (p.certifications || '').toLowerCase();
        const matchCert = cert === 'ALL' || certText.includes(cert.toLowerCase());

        const matchFeatured = featured === 'ALL'
            || (featured === 'Y' && Boolean(p.is_featured))
            || (featured === 'N' && !p.is_featured);

        const matchValid = valid === 'ALL' || p.is_valid === valid;
        const matchDecant = allowDecant === 'ALL' || (p.allow_decant || 'Y') === allowDecant;

        const priceNum = Number(p.price) || 0;
        let matchPrice = true;
        if (priceRange === 'LOW') matchPrice = priceNum < 1000;
        else if (priceRange === 'MID') matchPrice = priceNum >= 1000 && priceNum < 3000;
        else if (priceRange === 'HIGH') matchPrice = priceNum >= 3000;

        const svNum = Number(p.sv_point) || 0;
        let matchSv = true;
        if (svRange === 'LOW') matchSv = svNum < 50;
        else if (svRange === 'MID') matchSv = svNum >= 50 && svNum <= 100;
        else if (svRange === 'HIGH') matchSv = svNum > 100;

        let matchKeyword = true;
        if (keyword) {
            const catEntity = getCategoryByCode(currentCatCode);
            const subcatEntity = getSubcategoryByCode(p.subcategory_code);
            const typeEntity = getTypeByCode(p.type_code);
            const allFieldValues = [
                ...Object.values(p),
                catEntity.name_zh,
                catEntity.name_en,
                subcatEntity.name_zh,
                subcatEntity.name_en,
                typeEntity.name_zh,
                typeEntity.name_en,
                launchStatusObj.text
            ]
                .filter(v => v !== null && v !== undefined && v !== '')
                .map(v => String(v))
                .join(' ')
                .toLowerCase();
            matchKeyword = allFieldValues.includes(keyword);
        }

        return matchReg && matchCat && matchSubcat && matchType && matchStock && matchLaunch
            && matchCert && matchFeatured && matchValid && matchDecant && matchPrice && matchSv && matchKeyword;
    });
}

function renderMasterCards(products) {
    const $grid = $('#masterCardsGrid');
    const $empty = $('#masterCardsEmpty');
    if (!$grid.length) return;

    $('#masterCardsCount').text(products.length.toLocaleString());

    if (!products.length) {
        $grid.empty();
        $empty.removeClass('d-none');
        return;
    }

    $empty.addClass('d-none');

    const html = products.map(p => {
        let categoryCode = p.category_code;
        if (!categoryCode && p.subcategory_code) {
            categoryCode = getSubcategoryByCode(p.subcategory_code).category_code;
        }

        const launchStatus = getLaunchStatus(p.launch_date, p.discontinue_date);
        const stockBadge = UIBadges.product.stockStatus(p.stock_status);
        const formattedPrice = (p.currency === 'MYR' || p.region_code === 'MY')
            ? `RM ${Number(p.price).toLocaleString()}`
            : `NT$ ${Number(p.price).toLocaleString()}`;

        let statusClass = 'is-active';
        if (p.stock_status === '缺貨') statusClass = 'is-out-of-stock';
        else if (launchStatus.code === 'COMING_SOON') statusClass = 'is-coming-soon';
        else if (launchStatus.code === 'DISCONTINUED') statusClass = 'is-discontinued';

        const subTitle = escapeHtml(p.short_summary || p.short_name || '');
        const safeCode = escapeHtml(p.product_code);
        const safeName = escapeHtml(p.name);
        const safeImg = escapeHtml(p.primary_image_url || '');
        const safeSpec = escapeHtml(p.package_spec || '-');
        const featuredPill = p.is_featured
            ? `<span class="prd-featured-pill"><i class="fa-solid fa-star me-1"></i>明星</span>`
            : '';

        return `
            <div class="col">
                <article class="prd-card ${statusClass}">
                    <div class="prd-card-media" onclick="openDetailModal('${safeCode}')" title="點擊查看完整資訊">
                        <div class="prd-card-top-left">
                            ${UIBadges.common.country(p.region_code)}
                            <span class="prd-code-pill tabular-nums">${safeCode}</span>
                        </div>
                        <div class="prd-card-top-right">
                            ${featuredPill}
                        </div>
                        <img src="${safeImg}" alt="${safeName}" class="prd-card-img" onerror="window.imgError(this, 'product', 96, 96)">
                    </div>

                    <div class="prd-card-body">
                        <div class="d-flex flex-wrap gap-1 mb-2">
                            ${UIBadges.product.category(getCategoryByCode(categoryCode))}
                            ${UIBadges.product.type(getTypeByCode(p.type_code))}
                        </div>

                        <h6 class="prd-card-title mb-1" onclick="openDetailModal('${safeCode}')">${safeName}</h6>
                        ${subTitle ? `<p class="text-muted small prd-line-clamp-2 mb-2">${subTitle}</p>` : '<div class="mb-2"></div>'}

                        <div class="text-info small mb-2 text-truncate">
                            <i class="fa-solid fa-box me-1 opacity-75"></i>${safeSpec}
                        </div>

                        <div class="prd-metric-strip mt-auto">
                            <div>
                                <div class="text-muted" style="font-size: 0.7rem;">售價</div>
                                <div class="text-price-unit fw-bold tabular-nums">${formattedPrice}</div>
                            </div>
                            <div class="text-end">
                                <div class="text-muted" style="font-size: 0.7rem;">全球 SV</div>
                                <div class="text-sv-unit fw-bold tabular-nums">${Number(p.sv_point).toLocaleString()} SV</div>
                            </div>
                        </div>
                    </div>

                    <footer class="prd-card-footer">
                        <div class="d-flex flex-wrap gap-1">
                            ${launchStatus.badge}
                            ${stockBadge}
                        </div>
                        <div class="d-flex align-items-center gap-1">
                            <button type="button" class="btn btn-outline-info btn-sm" onclick="openDetailModal('${safeCode}')" title="查看完整產品詳情">
                                <i class="fa-solid fa-magnifying-glass"></i>
                            </button>
                            <button type="button" class="btn btn-outline-secondary btn-sm" onclick="openEditModal('${safeCode}')" title="完整維護主檔與詳細資料">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button type="button" class="btn btn-outline-danger btn-sm" onclick="deleteProductItem('${safeCode}')" title="刪除產品">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </footer>
                </article>
            </div>
        `;
    }).join('');

    $grid.html(html);
}

function renderMasterTable() {
    const filtered = getFilteredMasterProducts();
    renderMasterCards(filtered);

    const formatted = filtered.map(p => formatMasterTableRow(p));

    if (dataTableMasterProducts) {
        dataTableMasterProducts.clear();
        dataTableMasterProducts.rows.add(formatted);
        dataTableMasterProducts.draw();
    } else {
        dataTableMasterProducts = $('#tableMasterProducts').DataTable({
            data: formatted,
            order: [[1, 'asc']],
            drawCallback: function () {
                $(window).trigger('resize');
            },
            columns: [
                { data: 'thumb', className: 'text-center', orderable: false },
                { data: 'code' },
                { data: 'name' },
                { data: 'category' },
                { data: 'type_spec' },
                { data: 'price_sv', className: 'text-end' },
                { data: 'status', className: 'text-center' },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

function formatMasterTableRow(p) {
    const star = p.is_featured ? ' <i class="fa-solid fa-star text-warning" title="明星熱銷商品"></i>' : '';

    let categoryCode = p.category_code;
    if (!categoryCode && p.subcategory_code) {
        const sub = getSubcategoryByCode(p.subcategory_code);
        categoryCode = sub.category_code;
    }

    let stockBadge = UIBadges.product.stockStatus(p.stock_status);

    const launchStatus = getLaunchStatus(p.launch_date, p.discontinue_date);

    const formattedPrice = (p.currency === 'MYR' || p.region_code === 'MY')
        ? `RM ${Number(p.price).toLocaleString()}`
        : `NT$ ${Number(p.price).toLocaleString()}`;

    const subTitle = escapeHtml(p.short_name || p.short_summary || '');
    const safeCode = escapeHtml(p.product_code);
    const safeName = escapeHtml(p.name);
    const safeImg = escapeHtml(p.primary_image_url || '');

    // 組合格格與散裝受控單位標籤
    let specHtml = `<div class="text-light">${escapeHtml(p.package_spec || '-')}</div>`;
    if (p.piece_spec) {
        specHtml += `<div class="small text-info"><i class="fa-solid fa-cube me-1"></i>${escapeHtml(p.piece_spec)}</div>`;
    }
    if (p.allow_decant === 'Y' && p.sub_unit && p.pieces_per_box > 1) {
        specHtml += `<span class="badge badge-secondary-subtle small mt-1">1${escapeHtml(p.base_unit || '盒')} = ${p.pieces_per_box}${escapeHtml(p.sub_unit)}</span>`;
    }

    return {
        thumb: `<img src="${safeImg}" alt="${safeName}" class="img-thumb-preview" onerror="window.imgError(this, 'product', 42, 42)">`,
        code: `
            <div>
                <div>${UIBadges.common.country(p.region_code)}</div>
                <div class="fw-bold text-light mt-1">${safeCode}</div>
            </div>
        `,
        name: `<div class="fw-bold text-light">${safeName}${star}</div>
               ${subTitle ? `<div class="text-primary-emphasis small">${subTitle}</div>` : ''}`,
        category: `
            <div>
                <div>${UIBadges.product.category(getCategoryByCode(categoryCode))}</div>
                <div>${UIBadges.product.subcategory(getSubcategoryByCode(p.subcategory_code))}</div>
            </div>
        `,
        type_spec: `
            <div>
                <div>${UIBadges.product.type(getTypeByCode(p.type_code))}</div>
                ${specHtml}
            </div>
        `,
        price_sv: `
            <div>
                <div class="text-price-unit">${formattedPrice}</div>
                <div class="text-sv-unit">${Number(p.sv_point).toLocaleString()} SV</div>
            </div>
        `,
        status: `
            <div>
                <div>${launchStatus.badge}</div>
                <div>${stockBadge}</div>
            </div>
        `,
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-outline-info btn-sm" onclick="openDetailModal('${safeCode}')" title="查看完整產品詳情">
                    <i class="fa-solid fa-magnifying-glass"></i>
                </button>
                <button class="btn btn-outline-secondary btn-sm" onclick="openEditModal('${safeCode}')" title="完整維護主檔與詳細資料">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button class="btn btn-outline-danger btn-sm" onclick="deleteProductItem('${safeCode}')" title="刪除產品">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `
    };
}

function applyMasterFilters() {
    if (filterDockController) filterDockController.refresh();
    const filtered = getFilteredMasterProducts();
    renderMasterCards(filtered);

    if (dataTableMasterProducts) {
        const formatted = filtered.map(p => formatMasterTableRow(p));
        dataTableMasterProducts.clear().rows.add(formatted).draw();
    }

    if ($('#paneAnalytics').hasClass('active')) {
        renderAnalyticsCharts();
    }
}

// ==========================================================================
// 8. 產品完整資訊檢視彈窗 (Detail Modal)
// ==========================================================================
function openDetailModal(productCode) {
    const item = appState.products.find(p => p.product_code === String(productCode));
    if (!item) {
        AppToast.warning("找不到該產品資料！");
        return;
    }

    let categoryCode = item.category_code;
    if (!categoryCode && item.subcategory_code) {
        categoryCode = getSubcategoryByCode(item.subcategory_code).category_code;
    }

    const priceText = (item.currency === 'MYR' || item.region_code === 'MY')
        ? `RM ${Number(item.price).toLocaleString()}`
        : `NT$ ${Number(item.price).toLocaleString()}`;

    const stockBadge = UIBadges.product.stockStatus(item.stock_status);
    const launchStatus = getLaunchStatus(item.launch_date, item.discontinue_date);

    const imgSrc = item.hd_image_url || item.primary_image_url || 'https://via.placeholder.com/300x300/1a122d/c084fc?text=No+Image';
    $('#viewPrdImage').attr('src', imgSrc).attr('alt', item.name);

    $('#viewPrdName').text(item.name || '-');
    $('#viewPrdShortName').text(item.short_name ? `(${item.short_name})` : '');
    $('#viewPrdCode').text(item.product_code || '-');
    $('#viewPrdRegion').text(item.region_code || 'TW');
    $('#viewPrdBaseCode').text(item.base_code || '-');
    $('#viewPrdSummary').text(item.short_summary || '暫無簡介');

    // 主系列、次系列、型態套用彩色 Badge 標籤函式
    $('#viewPrdCategory').html(UIBadges.product.category(getCategoryByCode(categoryCode)));
    $('#viewPrdSubcategory').html(UIBadges.product.subcategory(getSubcategoryByCode(item.subcategory_code)));
    $('#viewPrdType').html(UIBadges.product.type(getTypeByCode(item.type_code)));

    $('#viewPrdSpec').text(item.package_spec || '-');
    $('#viewPrdPieceSpec').text(item.piece_spec || '未設定');
    $('#viewPrdWeight').text(item.product_weight ? `${item.product_weight.toLocaleString()} g` : '-');

    // 拆盒規則徽章
    if (item.allow_decant === 'Y') {
        const decantText = (item.sub_unit && item.pieces_per_box > 1)
            ? `可拆賣 (1 ${escapeHtml(item.base_unit || '盒')} = ${item.pieces_per_box} ${escapeHtml(item.sub_unit)})`
            : `可拆賣 (原裝單位: ${escapeHtml(item.base_unit || '盒')})`;
        $('#viewPrdDecantRule').html(`<span class="badge badge-success-subtle"><i class="fa-solid fa-check me-1"></i>${decantText}</span>`);
    } else {
        $('#viewPrdDecantRule').html(`<span class="badge badge-secondary-subtle"><i class="fa-solid fa-lock me-1"></i>僅限原裝 (${escapeHtml(item.base_unit || '盒')})</span>`);
    }

    $('#viewPrdPrice').text(priceText);
    $('#viewPrdSv').text(`${Number(item.sv_point).toLocaleString()} SV`);

    $('#viewPrdFeatured').html(UIBadges.product.featured(item.is_featured));
    $('#viewPrdStock').html(`${stockBadge}`);
    $('#viewPrdIsValid').html(`<div>${launchStatus.badge}</div>`);

    // 日期欄位透過 AppDate.toDisplay 統一呈現 (YYYY/MM/DD 或 YYYY/MM)
    $('#viewPrdLaunchDate').text(AppDate.toDisplay(item.launch_date, '-'));
    $('#viewPrdDiscontinueDate').text(AppDate.toDisplay(item.discontinue_date, '-'));
    $('#viewPrdOfficialUpdateDate').text(AppDate.toDisplay(item.official_update_date, '-'));
    if (item.certifications) {
        const certBadges = item.certifications.split(',')
            .map(c => c.trim())
            .filter(Boolean)
            .map(c => `<span class="badge badge-info me-1 mb-1">${escapeHtml(c)}</span>`)
            .join('');
        $('#viewPrdCertifications').html(certBadges || '<span class="text-muted">無特別標註</span>');
    } else {
        $('#viewPrdCertifications').html('<span class="text-muted">無特別標註</span>');
    }

    $('#viewPrdRemarks').text(item.remarks || '-');

    if (item.phrase_tags) {
        const tagBadges = item.phrase_tags.split(',').map(t => `<span class="badge badge-dark me-1 mb-1"># ${escapeHtml(t.trim())}</span>`).join('');
        $('#viewPrdPhraseTags').html(tagBadges);
    } else {
        $('#viewPrdPhraseTags').html('<span class="text-muted">暫無短語標籤</span>');
    }

    // 重設深入介紹折疊狀態（預設展開「產品介紹」，其餘收合）
    $('#collapsePrdDescription').addClass('show');
    $('#collapsePrdFeatures, #collapsePrdUsageScenarios, #collapsePrdIngredients').removeClass('show');
    $('#detailCollapseGroup .detail-collapse-trigger').each(function () {
        const isDesc = $(this).data('bs-target') === '#collapsePrdDescription';
        $(this).toggleClass('collapsed', !isDesc).attr('aria-expanded', isDesc ? 'true' : 'false');
    });

    $('#viewPrdDescription').html(item.detailed_description ? escapeHtml(item.detailed_description).replace(/\n/g, '<br>') : '<span class="text-muted">暫無詳細介紹</span>');
    $('#viewPrdUsageScenarios').html(item.usage_scenarios ? escapeHtml(item.usage_scenarios).replace(/\n/g, '<br>') : '<span class="text-muted">請參照專業建議或包裝指示</span>');
    $('#viewPrdFeatures').html(item.features_and_functions ? escapeHtml(item.features_and_functions).replace(/\n/g, '<br>') : '<span class="text-muted">暫無特色與功能資料</span>');
    $('#viewPrdIngredients').html(item.ingredients ? escapeHtml(item.ingredients).replace(/\n/g, '<br>') : '<span class="text-muted">請參閱產品外包裝標示</span>');

    if (item.official_site_url && item.official_site_url.startsWith('http')) {
        $('#btnViewPrdOfficial').attr('href', item.official_site_url).removeClass('d-none');
    } else {
        $('#btnViewPrdOfficial').attr('href', '#').addClass('d-none');
    }

    // 綁定「編輯」按鈕
    $('#btnDetailToEdit').off('click').on('click', function () {
        const detailModalEl = document.getElementById('modalProductDetailView');
        const modalInstance = bootstrap.Modal.getInstance(detailModalEl);
        if (modalInstance) {
            modalInstance.hide();
        }
        setTimeout(() => {
            openEditModal(item.product_code);
        }, 250);
    });

    new bootstrap.Modal(document.getElementById('modalProductDetailView')).show();
}

// ==========================================================================
// 9. Tab 2：系列與型態體系維護
// ==========================================================================
function renderTaxonomyTables() {
    $('#countCategories').text((appState.categories || []).length);
    $('#countSubcategories').text((appState.subcategories || []).length);
    $('#countTypes').text((appState.types || []).length);

    const $catTbody = $('#tableCategories tbody').empty();
    appState.categories.forEach(c => {
        $catTbody.append(`
            <tr>
                <td><span class="text-key">${c.category_code}</span></td>
                <td>
                    <div class="fw-bold text-light"><i class="${c.icon_class} text-primary me-1"></i>${c.name_zh}</div>
                    <div class="text-muted small">${c.name_en || '-'}</div>
                </td>
                <td>
                    <span class="badge" style="color: ${c.text_color}; background-color: ${c.bg_color || c.text_color + '20'}; border: 1px solid ${c.text_color};">
                        <i class="${c.icon_class} me-1"></i>${c.text_color}
                    </span>
                </td>
                <td class="text-center">
                    <button class="btn btn-outline-secondary btn-sm py-1 px-2" onclick="openTaxonomyModal('category', '${c.category_code}')" title="編輯主系列">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="btn btn-outline-danger btn-sm py-1 px-2 ms-1" onclick="deleteTaxonomyItem('category', '${c.category_code}')" title="刪除主系列">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `);
    });

    const $subcatTbody = $('#tableSubcategories tbody').empty();
    appState.subcategories.forEach(s => {
        $subcatTbody.append(`
            <tr>
                <td><span class="text-key">${s.subcategory_code}</span></td>
                <td>
                    <div class="fw-bold text-light"><i class="${s.icon_class} text-secondary me-1"></i>${s.name_zh}</div>
                    <div class="text-muted small">${s.name_en || '-'}</div>
                </td>
                <td>
                    <span class="badge" style="color: ${s.text_color}; background-color: ${s.bg_color || s.text_color + '20'}; border: 1px solid ${s.text_color};">
                        <i class="${s.icon_class} me-1"></i>${s.text_color}
                    </span>
                </td>
                <td class="text-center">
                    <button class="btn btn-outline-secondary btn-sm py-1 px-2" onclick="openTaxonomyModal('subcategory', '${s.subcategory_code}')" title="編輯次系列">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="btn btn-outline-danger btn-sm py-1 px-2 ms-1" onclick="deleteTaxonomyItem('subcategory', '${s.subcategory_code}')" title="刪除次系列">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `);
    });

    const $typeTbody = $('#tableTypes tbody').empty();
    appState.types.forEach(t => {
        $typeTbody.append(`
            <tr>
                <td><span class="text-key">${t.type_code}</span></td>
                <td>
                    <div class="fw-bold text-light"><i class="${t.icon_class} text-info me-1"></i>${t.name_zh}</div>
                    <div class="text-muted small">${t.name_en || '-'}</div>
                </td>
                <td>
                    <span class="badge" style="color: ${t.text_color}; background-color: ${t.bg_color || t.text_color + '20'}; border: 1px solid ${t.text_color};">
                        <i class="${t.icon_class} me-1"></i>${t.text_color}
                    </span>
                </td>
                <td class="text-center">
                    <button class="btn btn-outline-secondary btn-sm py-1 px-2" onclick="openTaxonomyModal('type', '${t.type_code}')" title="編輯型態">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button class="btn btn-outline-danger btn-sm py-1 px-2 ms-1" onclick="deleteTaxonomyItem('type', '${t.type_code}')" title="刪除型態">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `);
    });
}

function openTaxonomyModal(type, code = null) {
    const form = document.getElementById('formTaxonomy');
    form.reset();
    $('#taxType').val(type);
    $('#taxCode').prop('readonly', !!code);

    const $parentGroup = $('#taxParentCategoryGroup');
    const $parentSelect = $('#taxParentCategory').empty();

    if (type === 'subcategory') {
        $parentGroup.show();
        appState.categories.forEach(c => {
            $parentSelect.append(`<option value="${c.category_code}">${formatFilterOptionText(c.name_zh, c.name_en)}</option>`);
        });
    } else {
        $parentGroup.hide();
    }

    const typeTitle = type === 'category' ? '產品主系列' : (type === 'subcategory' ? '產品次系列' : '產品型態');
    const headingText = code ? `<i class="fa-solid fa-pen text-primary me-1"></i>編輯${typeTitle}` : `<i class="fa-solid fa-plus text-primary me-1"></i>新增${typeTitle}`;
    $('#modalTaxonomyHeading').html(headingText);

    if (code) {
        let item = null;
        if (type === 'category') item = appState.categories.find(c => c.category_code === code);
        else if (type === 'subcategory') item = appState.subcategories.find(s => s.subcategory_code === code);
        else item = appState.types.find(t => t.type_code === code);

        if (item) {
            $('#taxCode').val(code);
            $('#taxNameZh').val(item.name_zh || '');
            $('#taxNameEn').val(item.name_en || '');
            $('#taxIconClass').val(item.icon_class || '');
            $('#taxTextColor').val(item.text_color || '#8b5cf6');
            $('#taxBgColor').val(item.bg_color || '');
            $('#taxSortOrder').val(item.sort_order || 0);
            if (type === 'subcategory' && item.category_code) {
                $('#taxParentCategory').val(item.category_code);
            }
        }
    } else {
        $('#taxSortOrder').val(0);
        $('#taxTextColor').val(type === 'category' ? '#8b5cf6' : (type === 'subcategory' ? '#c084fc' : '#38bdf8'));
    }

    new bootstrap.Modal(document.getElementById('modalTaxonomyEdit')).show();
}

async function saveTaxonomyItem() {
    const type = $('#taxType').val();
    const code = $('#taxCode').val().trim();
    const nameZh = $('#taxNameZh').val().trim();
    const nameEn = $('#taxNameEn').val().trim();
    const iconClass = $('#taxIconClass').val().trim() || 'fa-solid fa-tag';
    const textColor = $('#taxTextColor').val().trim() || '#8b5cf6';
    const bgColor = $('#taxBgColor').val().trim() || '';
    const sortOrder = parseInt($('#taxSortOrder').val(), 10) || 0;

    if (!code) {
        AppToast.warning("請輸入「唯一代號」！");
        $('#taxCode').focus();
        return;
    }
    if (!nameZh) {
        AppToast.warning("請輸入「中文名稱」！");
        $('#taxNameZh').focus();
        return;
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const $btnSave = $('#btnSaveTaxonomy');

    try {
        $btnSave.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>儲存中...');

        let targetTable = '';
        let rowArray = [];

        if (type === 'category') {
            targetTable = SHEET_NAMES.CATEGORIES;
            const existing = appState.categories.find(c => c.category_code === code);
            rowArray = [
                code, nameZh, nameEn, iconClass, textColor, bgColor, sortOrder, 'Y',
                existing ? existing.created_by : currentUser,
                existing ? existing.created_at : nowStr,
                currentUser, nowStr
            ];
        } else if (type === 'subcategory') {
            targetTable = SHEET_NAMES.SUBCATEGORIES;
            const categoryCode = $('#taxParentCategory').val() || '01';
            const existing = appState.subcategories.find(s => s.subcategory_code === code);
            rowArray = [
                code, categoryCode, nameZh, nameEn, iconClass, textColor, bgColor, sortOrder, 'Y',
                existing ? existing.created_by : currentUser,
                existing ? existing.created_at : nowStr,
                currentUser, nowStr
            ];
        } else if (type === 'type') {
            targetTable = SHEET_NAMES.TYPES;
            const existing = appState.types.find(t => t.type_code === code);
            rowArray = [
                code, nameZh, nameEn, iconClass, textColor, bgColor, sortOrder, 'Y',
                existing ? existing.created_by : currentUser,
                existing ? existing.created_at : nowStr,
                currentUser, nowStr
            ];
        }

        const isExisting = (type === 'category') 
            ? appState.categories.some(c => c.category_code === code)
            : ((type === 'subcategory') ? appState.subcategories.some(s => s.subcategory_code === code) : appState.types.some(t => t.type_code === code));

        if (isExisting) {
            await SheetAdapter.updateRow(targetTable, code, rowArray, GAS_DEPLOY_ID.PRD);
        } else {
            await SheetAdapter.createRow(targetTable, code, rowArray, GAS_DEPLOY_ID.PRD);
        }

        // 記憶體就地更新分類/型態陣列
        if (type === 'category') {
            const catObj = parseCategoriesTable([rowArray])[0];
            const idx = appState.categories.findIndex(c => c.category_code === code);
            if (idx !== -1) appState.categories[idx] = catObj; else appState.categories.push(catObj);
        } else if (type === 'subcategory') {
            const subcatObj = parseSubcategoriesTable([rowArray])[0];
            const idx = appState.subcategories.findIndex(s => s.subcategory_code === code);
            if (idx !== -1) appState.subcategories[idx] = subcatObj; else appState.subcategories.push(subcatObj);
        } else if (type === 'type') {
            const typeObj = parseTypesTable([rowArray])[0];
            const idx = appState.types.findIndex(t => t.type_code === code);
            if (idx !== -1) appState.types[idx] = typeObj; else appState.types.push(typeObj);
        }

        const modalEl = document.getElementById('modalTaxonomyEdit');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        // 移除 await fetchGoogleSheetsData(); 改為直接重繪畫面
        refreshView();
        AppToast.success(`項目【${nameZh}】已成功儲存！`);
    } catch (err) {
        AppToast.error("儲存失敗：" + err.message);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

function deleteTaxonomyItem(type, code) {
    let targetTable = '';
    if (type === 'category') targetTable = SHEET_NAMES.CATEGORIES;
    else if (type === 'subcategory') targetTable = SHEET_NAMES.SUBCATEGORIES;
    else if (type === 'type') targetTable = SHEET_NAMES.TYPES;

    const title = type === 'category' ? '主系列' : (type === 'subcategory' ? '次系列' : '產品型態');

    AppDialog.confirm(
        `確定要自 Google 試算表中永久刪除【${title}：${code}】嗎？`,
        async function () {
            try {
                await SheetAdapter.deleteRow(targetTable, code, GAS_DEPLOY_ID.PRD);
                if (type === 'category') {
                    appState.categories = appState.categories.filter(c => c.category_code !== code);
                } else if (type === 'subcategory') {
                    appState.subcategories = appState.subcategories.filter(s => s.subcategory_code !== code);
                } else if (type === 'type') {
                    appState.types = appState.types.filter(t => t.type_code !== code);
                }
                refreshView();
                AppToast.success(`【${title}：${code}】已成功刪除！`);
            } catch (err) {
                AppToast.error("刪除失敗：" + err.message);
            }
        },
        { title: `確認刪除${title}`, confirmText: "確認刪除", btnClass: "btn-danger" }
    );
}

// ==========================================================================
// 10. Tab 3：葡眾全系列產品台馬對照庫渲染
// ==========================================================================
/**
 * 格式化跨國產品對照表單列資料物件
 */
function formatCrossBorderMatrixRow(code, twProducts, myProducts) {
    const twProd = twProducts.find(p => p.base_code === code);
    const myProd = myProducts.find(p => p.base_code === code);

    const getStatusBadge = (prod) => {
        if (!prod) return '';
        const st = getLaunchStatus(prod.launch_date, prod.discontinue_date);
        return (st.code === 'COMING_SOON' || st.code === 'DISCONTINUED')
            ? ` ${UIBadges.product.launchStatus(st.code)}`
            : '';
    };

    const twInfo = twProd
        ? `<div class="fw-bold text-secondary">${twProd.name}${getStatusBadge(twProd)} <span class="text-muted small">(${twProd.product_code})</span></div><div class="text-secondary-emphasis small">${twProd.package_spec || '-'}</div>`
        : `<span class="badge badge-danger-subtle">台灣未上市</span>`;

    const twPrice = twProd
        ? `<span class="text-price-unit">NT$ ${Number(twProd.price).toLocaleString()}</span> / <span class="text-sv-unit">${Number(twProd.sv_point).toLocaleString()} SV</span>`
        : `-`;

    const myInfo = myProd
        ? `<div class="fw-bold text-secondary">${myProd.name}${getStatusBadge(myProd)} <span class="text-muted small">(${myProd.product_code})</span></div><div class="text-secondary-emphasis small">${myProd.package_spec || '-'}</div>`
        : `<span class="badge badge-danger-subtle">大馬未上市</span>`;

    const myPrice = myProd
        ? `<span class="text-price-unit">RM ${Number(myProd.price).toLocaleString()}</span> / <span class="text-sv-unit">${Number(myProd.sv_point).toLocaleString()} SV</span>`
        : `-`;

    const twCostPerSv = twProd && twProd.sv_point > 0 ? AppCalc.divide(twProd.price, twProd.sv_point, 2) : null;
    const myCostPerSv = myProd && myProd.sv_point > 0 ? AppCalc.divide(myProd.price, myProd.sv_point, 2) : null;

    let costCompare = `-`;
    if (twCostPerSv && myCostPerSv) {
        costCompare = `<span class="text-light small tabular-nums">${Number(twCostPerSv).toLocaleString()} NT$/SV</span> <span class="text-muted">vs</span> <span class="text-light small tabular-nums">${Number(myCostPerSv).toLocaleString()} RM/SV</span>`;
    } else if (twCostPerSv) {
        costCompare = `<span class="text-light small tabular-nums">${Number(twCostPerSv).toLocaleString()} NT$/SV</span>`;
    } else if (myCostPerSv) {
        costCompare = `<span class="text-light small tabular-nums">${Number(myCostPerSv).toLocaleString()} RM/SV</span>`;
    }

    let diffText = `<span class="text-muted">-</span>`;
    if (twProd && myProd) {
        const myConvertedTwd = AppCalc.multiply(myProd.price, currentFxRate, 2);
        const diff = AppCalc.sub(myConvertedTwd, twProd.price);
        diffText = diff >= 0
            ? `<span class="text-profit-positive">+NT$ ${Math.round(diff).toLocaleString()}</span>`
            : `<span class="text-profit-negative">-NT$ ${Math.abs(Math.round(diff)).toLocaleString()}</span>`;
    }

    const targetCode = twProd ? twProd.product_code : (myProd ? myProd.product_code : '');
    const actionBtn = targetCode
        ? `<button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="openDetailModal('${targetCode}')" title="查看產品詳情"><i class="fa-solid fa-magnifying-glass"></i></button>`
        : `<button type="button" class="btn btn-sm btn-outline-secondary" disabled><i class="fa-solid fa-ban me-1"></i> 無貨</button>`;

    return {
        base_code: `<span class="text-key">${code}</span>`,
        tw_info: twInfo,
        tw_price: twPrice,
        my_info: myInfo,
        my_price: myPrice,
        cost_compare: costCompare,
        diff: diffText,
        actions: actionBtn
    };
}

function renderCrossBorderMatrix() {
    if (!$('#tableCrossBorderMatrix').length) return;

    const twProducts = appState.products.filter(p => p.region_code === 'TW');
    const myProducts = appState.products.filter(p => p.region_code === 'MY');
    const baseCodes = Array.from(new Set(appState.products.map(p => p.base_code).filter(Boolean))).sort();

    const formatted = baseCodes.map(code => formatCrossBorderMatrixRow(code, twProducts, myProducts));

    if (dataTableCrossBorderMatrix) {
        dataTableCrossBorderMatrix.clear().rows.add(formatted).draw();
    } else {
        dataTableCrossBorderMatrix = $('#tableCrossBorderMatrix').DataTable({
            data: formatted,
            columns: [
                { data: 'base_code', className: 'text-center' },
                { data: 'tw_info' },
                { data: 'tw_price', className: 'text-end' },
                { data: 'my_info' },
                { data: 'my_price', className: 'text-end' },
                { data: 'cost_compare', className: 'text-end' },
                { data: 'diff', className: 'text-end' },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 11. Tab 4：統計分析與視覺化圖表
// ==========================================================================
function renderAnalyticsCharts() {
    const activeRegion = $('#filterMasterRegion').val() || 'ALL';
    const dataset = getFilteredMasterProducts();

    const total = dataset.length;
    const totalSv = dataset.reduce((sum, p) => sum + (Number(p.sv_point) || 0), 0);
    const avgSv = total > 0 ? AppCalc.divide(totalSv, total, 1) : 0;

    const twProducts = dataset.filter(p => p.region_code === 'TW');
    const myProducts = dataset.filter(p => p.region_code === 'MY');

    const twAvgPrice = twProducts.length > 0 ? Math.round(twProducts.reduce((sum, p) => sum + (Number(p.price) || 0), 0) / twProducts.length) : 0;
    const myAvgPrice = myProducts.length > 0 ? Math.round(myProducts.reduce((sum, p) => sum + (Number(p.price) || 0), 0) / myProducts.length) : 0;

    const validCount = dataset.filter(p => p.is_valid === 'Y').length;
    const validRate = total > 0 ? Math.round(AppCalc.multiply(AppCalc.divide(validCount, total, 4), 100)) : 0;

    // 1. 最新上市產品識別
    const sortedByLaunch = [...dataset]
        .filter(p => p.launch_date && String(p.launch_date).trim() !== '')
        .sort((a, b) => AppDate.toTimestamp(b.launch_date) - AppDate.toTimestamp(a.launch_date));
    const latestItem = sortedByLaunch[0] || null;

    $('#statTotalSku').text(total.toLocaleString());
    $('#statRegionBreakdown').text(`台灣：${twProducts.length} / 馬來西亞：${myProducts.length}`);

    if (activeRegion === 'MY') {
        $('#statAvgPrice').text(`RM ${myAvgPrice.toLocaleString()}`);
        $('#statAvgPriceSub').text(`(僅顯示馬來西亞品項)`);
    } else if (activeRegion === 'TW') {
        $('#statAvgPrice').text(`NT$ ${twAvgPrice.toLocaleString()}`);
        $('#statAvgPriceSub').text(`(僅顯示台灣品項)`);
    } else {
        $('#statAvgPrice').text(`NT$ ${twAvgPrice.toLocaleString()}`);
        $('#statAvgPriceSub').text(`馬幣均價: RM ${myAvgPrice.toLocaleString()}`);
    }

    $('#statAvgSv').text(`${avgSv} SV`);
    $('#statValidRatio').text(`有效上架率：${validRate}%`);

    if (latestItem) {
        $('#statLatestProduct').text(latestItem.name);
        $('#statLatestProductDate').html(`<i class="fa-solid fa-calendar-check text-accent me-1"></i>上市日期：${AppDate.toDisplay(latestItem.launch_date)}`);
    } else {
        $('#statLatestProduct').text('暫無資料');
        $('#statLatestProductDate').text('-');
    }

    // ======================================================================
    // 區塊 A：分類與狀態結構分析 (5 張甜甜圈環形圖)
    // ======================================================================
    // 1. 主系列分佈
    const catMap = {};
    appState.categories.forEach(c => {
        catMap[c.name_zh] = { count: 0, color: c.text_color || '#8b5cf6' };
    });
    dataset.forEach(p => {
        let catCode = p.category_code;
        if (!catCode && p.subcategory_code) {
            catCode = getSubcategoryByCode(p.subcategory_code).category_code;
        }
        const cat = getCategoryByCode(catCode);
        if (catMap[cat.name_zh]) catMap[cat.name_zh].count++;
    });

    AppChart.render('chartCategoryDist', AppChart.createDoughnut({
        labels: Object.keys(catMap),
        data: Object.values(catMap).map(v => v.count),
        colors: Object.values(catMap).map(v => v.color),
        unit: '項',
        centerKpi: { label: '產品總數', value: `${total.toLocaleString()} 項` }
    }));

    // 2. 次系列分佈
    const subcatMap = {};
    appState.subcategories.forEach(s => {
        subcatMap[s.name_zh] = { count: 0, color: s.text_color || '#c084fc' };
    });
    dataset.forEach(p => {
        const s = getSubcategoryByCode(p.subcategory_code);
        if (subcatMap[s.name_zh]) subcatMap[s.name_zh].count++;
    });

    AppChart.render('chartSubcategoryDist', AppChart.createDoughnut({
        labels: Object.keys(subcatMap),
        data: Object.values(subcatMap).map(v => v.count),
        colors: Object.values(subcatMap).map(v => v.color),
        unit: '項'
    }));

    // 3. 物理型態分佈
    const typeMap = {};
    appState.types.forEach(t => {
        typeMap[t.name_zh] = { count: 0, color: t.text_color || '#38bdf8' };
    });
    dataset.forEach(p => {
        const t = getTypeByCode(p.type_code);
        if (typeMap[t.name_zh]) typeMap[t.name_zh].count++;
    });

    AppChart.render('chartTypeDist', AppChart.createDoughnut({
        labels: Object.keys(typeMap),
        data: Object.values(typeMap).map(v => v.count),
        colors: Object.values(typeMap).map(v => v.color),
        unit: '項'
    }));

    // 4. 上市流通狀態分佈
    const launchStatusMap = { '販售中': 0, '即將上市': 0, '已下市': 0 };
    dataset.forEach(p => {
        const st = getLaunchStatus(p.launch_date, p.discontinue_date);
        launchStatusMap[st.text] = (launchStatusMap[st.text] || 0) + 1;
    });

    AppChart.render('chartLaunchStatusDist', AppChart.createDoughnut({
        labels: Object.keys(launchStatusMap),
        data: Object.values(launchStatusMap),
        colors: ['#10b981', '#38bdf8', '#64748b'],
        unit: '項'
    }));

    // 5. 供貨現貨狀態分佈
    const statusCounts = { '現貨': 0, '缺貨': 0, '預購': 0, '未設定': 0 };
    dataset.forEach(p => {
        if (p.stock_status === '現貨') statusCounts['現貨']++;
        else if (p.stock_status === '缺貨') statusCounts['缺貨']++;
        else if (p.stock_status === '預購') statusCounts['預購']++;
        else statusCounts['未設定']++;
    });

    AppChart.render('chartStatusDist', AppChart.createDoughnut({
        labels: Object.keys(statusCounts),
        data: Object.values(statusCounts),
        colors: ['#10b981', '#ef4444', '#f59e0b', '#64748b'],
        unit: '項'
    }));

    // ======================================================================
    // 區塊 B：戰術指標排行 (4 張水平橫條圖)
    // ======================================================================
    // 6. 產品售價排行 Top 5
    const topPriceProducts = [...dataset].sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0)).slice(0, 5);
    const priceCurrencyUnit = (activeRegion === 'MY') ? 'RM' : 'NT$';
    AppChart.render('chartPriceRank', AppChart.createBar({
        labels: topPriceProducts.map(p => p.short_name || p.name),
        data: topPriceProducts.map(p => Number(p.price) || 0),
        datasetLabel: '售價',
        colors: activeRegion === 'MY' ? '#f97316' : '#ef4444',
        isHorizontal: true,
        unit: priceCurrencyUnit,
        yStepInteger: false
    }));

    // 7. 考核 SV 點數排行 Top 5
    const topSvProducts = [...dataset].sort((a, b) => (Number(b.sv_point) || 0) - (Number(a.sv_point) || 0)).slice(0, 5);
    AppChart.render('chartTopSvRank', AppChart.createBar({
        labels: topSvProducts.map(p => p.short_name || p.name),
        data: topSvProducts.map(p => Number(p.sv_point) || 0),
        datasetLabel: '考核 SV',
        colors: '#ec4899',
        isHorizontal: true,
        unit: 'SV',
        yStepInteger: true
    }));

    // 8. 每千元換點效率排行 Top 5
    const isMyr = (activeRegion === 'MY');
    const multiplier = isMyr ? 100 : 1000;
    const unitText = isMyr ? 'SV / 百元 (MYR)' : 'SV / 千元 (TWD)';
    $('#titleSvEfficiencyRank').html(`<i class="fa-solid fa-bolt text-warning me-1"></i>每${isMyr ? '百' : '千'}元 SV 貢獻率排行 (Top 5)`);

    const svEfficiencyList = dataset
        .filter(p => Number(p.price) > 0 && Number(p.sv_point) > 0)
        .map(p => ({
            name: p.short_name || p.name,
            ratio: Number(((p.sv_point / p.price) * multiplier).toFixed(1))
        }))
        .sort((a, b) => b.ratio - a.ratio)
        .slice(0, 5);

    AppChart.render('chartSvEfficiencyRank', AppChart.createBar({
        labels: svEfficiencyList.map(item => item.name),
        data: svEfficiencyList.map(item => item.ratio),
        datasetLabel: '點數貢獻',
        colors: '#eab308',
        isHorizontal: true,
        unit: unitText,
        yStepInteger: false
    }));

    // 9. 產品實體重量排行 Top 5
    const weightList = dataset
        .map(p => {
            const weightVal = parseInt(p.product_weight, 10) || 0;
            return {
                name: p.short_name || p.name,
                weight: weightVal
            };
        })
        .filter(p => p.weight > 0)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 5);

    AppChart.render('chartWeightRank', AppChart.createBar({
        labels: weightList.map(item => item.name),
        data: weightList.map(item => item.weight),
        datasetLabel: '產品重量',
        colors: '#06b6d4',
        isHorizontal: true,
        unit: 'g',
        yStepInteger: true
    }));

    // ======================================================================
    // 區塊 C：時序趨勢與性價比散佈圖
    // ======================================================================
    // 10. 歷年上市趨勢圖 (硬派折線圖：無曲率、不填色、5 的倍數上限)
    const yearCounts = {};
    dataset.forEach(p => {
        const year = AppDate.toYear(p.launch_date);
        if (year) {
            yearCounts[year] = (yearCounts[year] || 0) + 1;
        }
    });

    const sortedYears = Object.keys(yearCounts).sort();
    AppChart.render('chartLaunchTrend', AppChart.createLine({
        labels: sortedYears.length > 0 ? sortedYears : ['無年份資料'],
        data: sortedYears.length > 0 ? sortedYears.map(y => yearCounts[y]) : [0],
        datasetLabel: '上市品項數',
        color: '#10b981',
        tension: 0,
        fill: false,
        unit: '項',
        yAxisTitle: '品項數'
    }));

    // 11. 產品換點效率散佈圖 (Scatter: 進貨經理價 vs. 考核 SV)
    const validProducts = dataset
        .filter(p => (p.region_code === 'TW' || !p.region_code) && Number(p.price) > 0 && Number(p.sv_point) > 0);

    const scatterPoints = validProducts.map(p => {
        const price = Number(p.price);
        const sv = Number(p.sv_point);
        const managerPrice = Math.round(price - (sv * 0.20));
        const efficiencyPerThousand = managerPrice > 0 ? Number(((sv / managerPrice) * 1000).toFixed(1)) : 0;
        const cat = typeof getCategoryByCode === 'function' ? getCategoryByCode(p.category_code) : null;

        return {
            x: managerPrice,
            y: sv,
            name: `${p.name} (${p.product_code})`,
            categoryName: cat?.name_zh || '未分類',
            efficiency: efficiencyPerThousand
        };
    });

    const topItem = [...scatterPoints].sort((a, b) => b.efficiency - a.efficiency)[0];
    if (topItem) {
        $('#scatterSummaryStats').html(`性價比之王：<span class="text-warning fw-bold">${topItem.name}</span> (${topItem.efficiency.toLocaleString()} SV / 千元)`);
    }

    AppChart.render('chartProductSvEfficiencyScatter', AppChart.createScatter({
        datasets: [{
            label: '單品點數與經理價分佈',
            data: scatterPoints,
            color: '#8b5cf6'
        }],
        xTitle: '進貨經理價',
        yTitle: '官方考核 SV 積分',
        xUnit: 'NT$',
        yUnit: 'SV'
    }));
}

// ==========================================================================
// 12. Modal 產品主檔與規格彈窗維護
// ==========================================================================
function openAddProductModal() {
    $('#modalProductModalHeading').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增產品資料與規格詳情');
    const form = document.getElementById('formFullProduct');
    form.reset();
    $(form).data('mode', 'add').data('code', '');
    $('input[name="product_code"]').prop('readonly', false);

    // 預設拆盒參數
    form.elements['pieces_per_box'].value = 1;
    form.elements['allow_decant'].value = 'Y';

    // 動態綁定特化單位 Select2 (依據現存產品資料動態提取可選單位，並允許即時新增)
    UISelectOptions.unit.populateBaseUnit({
        target: '#modalBaseUnit',
        products: appState.products,
        selectedValue: '盒',
        dropdownParent: '#modalProductFullEdit'
    });

    UISelectOptions.unit.populateSubUnit({
        target: '#modalSubUnit',
        products: appState.products,
        selectedValue: '',
        dropdownParent: '#modalProductFullEdit'
    });

    // 預設營運地區為台灣，並同步綁定 TWD 幣別
    form.elements['region_code'].value = 'TW';
    updateModalCurrency('TW');

    populateModalTaxonomySelects('TW');

    $('#productEditTabs button:first').tab('show');
    new bootstrap.Modal(document.getElementById('modalProductFullEdit')).show();
}

function openEditModal(productCode) {
    const item = appState.products.find(p => p.product_code === String(productCode));
    if (!item) return;

    $('#modalProductModalHeading').html(`<i class="fa-solid fa-pen text-primary me-1"></i>編輯產品：${item.name} (${item.product_code})`);
    const form = document.getElementById('formFullProduct');
    form.reset();
    $(form).data('mode', 'edit').data('code', item.product_code);

    populateModalTaxonomySelects(item.region_code);

    form.elements['region_code'].value = item.region_code;
    form.elements['product_code'].value = item.product_code;
    $('input[name="product_code"]').prop('readonly', true);
    form.elements['base_code'].value = item.base_code;

    // ★ 依據產品實體營運地區與現存幣別，精準更新不可修改之幣別徽章與隱藏欄位
    updateModalCurrency(item.region_code, item.currency);

    if (form.elements['type_code']) form.elements['type_code'].value = item.type_code;
    form.elements['name'].value = item.name;
    form.elements['short_name'].value = item.short_name || '';
    if (form.elements['short_summary']) form.elements['short_summary'].value = item.short_summary || '';

    let catCode = item.category_code;
    if (!catCode && item.subcategory_code) {
        catCode = getSubcategoryByCode(item.subcategory_code).category_code;
    }
    if (form.elements['category_code']) form.elements['category_code'].value = catCode || '';
    if (form.elements['subcategory_code']) form.elements['subcategory_code'].value = item.subcategory_code || '';

    // 【新增與擴充之規格與拆盒欄位反顯】
    form.elements['package_spec'].value = item.package_spec || '';
    form.elements['piece_spec'].value = item.piece_spec || '';
    form.elements['product_weight'].value = item.product_weight || '';
    form.elements['pieces_per_box'].value = item.pieces_per_box || 1;
    form.elements['allow_decant'].value = item.allow_decant || 'Y';

    // 動態綁定特化單位 Select2 並帶入儲存值
    UISelectOptions.unit.populateBaseUnit({
        target: '#modalBaseUnit',
        products: appState.products,
        selectedValue: item.base_unit || '盒',
        dropdownParent: '#modalProductFullEdit'
    });

    UISelectOptions.unit.populateSubUnit({
        target: '#modalSubUnit',
        products: appState.products,
        selectedValue: item.sub_unit || '',
        dropdownParent: '#modalProductFullEdit'
    });

    form.elements['price'].value = item.price;
    form.elements['currency'].value = item.currency || 'TWD';
    form.elements['sv_point'].value = item.sv_point;
    form.elements['primary_image_url'].value = item.primary_image_url || '';
    form.elements['stock_status'].value = item.stock_status || '現貨';
    if (form.elements['remarks']) form.elements['remarks'].value = item.remarks || '';
    form.elements['is_featured'].checked = item.is_featured;

    const activeCheckbox = form.elements['is_valid'] || form.elements['is_active'];
    if (activeCheckbox) activeCheckbox.checked = item.is_valid === 'Y';

    if (form.elements['launch_date']) form.elements['launch_date'].value = AppDate.toInput(item.launch_date);
    if (form.elements['discontinue_date']) form.elements['discontinue_date'].value = AppDate.toInput(item.discontinue_date);
    if (form.elements['official_update_date']) form.elements['official_update_date'].value = AppDate.toInput(item.official_update_date);

    // 詳細資料
    form.elements['hd_image_url'].value = item.hd_image_url || '';
    form.elements['official_site_url'].value = item.official_site_url || '';
    form.elements['certifications'].value = item.certifications || '';
    form.elements['phrase_tags'].value = item.phrase_tags || '';
    form.elements['usage_scenarios'].value = item.usage_scenarios || '';
    form.elements['features_and_functions'].value = item.features_and_functions || '';
    form.elements['ingredients'].value = item.ingredients || '';
    form.elements['detailed_description'].value = item.detailed_description || '';

    $('#productEditTabs button:first').tab('show');
    new bootstrap.Modal(document.getElementById('modalProductFullEdit')).show();
}

async function saveProductItem() {
    const form = document.getElementById('formFullProduct');
    const mode = $(form).data('mode') || 'add';

    const productCode = form.elements['product_code'].value.trim();
    const baseCode = form.elements['base_code'].value.trim();
    const name = form.elements['name'].value.trim();
    const typeCode = (form.elements['type_code'] ? form.elements['type_code'].value : '').trim();
    const subcategoryCode = (form.elements['subcategory_code'] ? form.elements['subcategory_code'].value : '').trim();
    const price = form.elements['price'].value.trim();
    const svPoint = form.elements['sv_point'].value.trim();
    const baseUnit = ($('#modalBaseUnit').val() || form.elements['base_unit'].value || '盒').trim();
    const subUnit = ($('#modalSubUnit').val() || form.elements['sub_unit']?.value || '').trim();
    const piecesPerBox = parseInt(form.elements['pieces_per_box'].value, 10) || 1;
    const allowDecant = form.elements['allow_decant'].value || 'Y';

    const warnMasterField = (msg, inputElem) => {
        AppToast.warning(msg);
        $('#tabPrdMaster').tab('show');
        if (inputElem) inputElem.focus();
    };

    if (!productCode) return warnMasterField("請輸入「完整產品編號」！", form.elements['product_code']);
    if (!baseCode) return warnMasterField("請輸入「跨國基本編號」！", form.elements['base_code']);
    if (!typeCode) return warnMasterField("請選擇「產品型態」！", form.elements['type_code']);
    if (!name) return warnMasterField("請輸入「官方完整品名」！", form.elements['name']);
    if (!subcategoryCode) return warnMasterField("請選擇「次系列歸屬」！", form.elements['subcategory_code']);
    if (!baseUnit) return warnMasterField("請設定「官方原裝標準計量單位」！", form.elements['base_unit']);
    if (price === '') return warnMasterField("請輸入「售價」！", form.elements['price']);
    if (svPoint === '') return warnMasterField("請輸入「全球統一 SV」！", form.elements['sv_point']);

    // 防呆：若指定散裝出貨單位且開放拆盒，散件總量必須 >= 1
    if (subUnit && piecesPerBox < 1) {
        return warnMasterField("設定散裝單位時，「單盒(箱)散件總量」必須大於或等於 1！", form.elements['pieces_per_box']);
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existingNode = appState.products.find(p => p.product_code === productCode);

    const createdBy = (mode === 'edit' && existingNode) ? (existingNode.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existingNode) ? (existingNode.created_at || nowStr) : nowStr;

    let categoryCode = (form.elements['category_code'] ? form.elements['category_code'].value : '').trim();
    if (!categoryCode && subcategoryCode) {
        categoryCode = getSubcategoryByCode(subcategoryCode).category_code || '';
    }

    const isActive = form.elements['is_valid'] ? form.elements['is_valid'].checked : true;
    const remarksVal = form.elements['remarks'] ? form.elements['remarks'].value.trim() : (existingNode?.remarks || '');
    const launchDateVal = form.elements['launch_date'] ? AppDate.toSheet(form.elements['launch_date'].value) : '';
    const discontinueDateVal = form.elements['discontinue_date'] ? AppDate.toSheet(form.elements['discontinue_date'].value) : '';
    
    let officialUpdateDateVal = form.elements['official_update_date'] ? AppDate.toSheet(form.elements['official_update_date'].value) : '';
    if (!officialUpdateDateVal && existingNode?.official_update_date) {
        officialUpdateDateVal = AppDate.toSheet(existingNode.official_update_date);
    }

    // 1. prd_items 主檔陣列 (精準對齊最新 31 欄 Schema)
    const itemsRowArray = [
        productCode,                                                // 0: product_code
        form.elements['region_code'].value.trim() || 'TW',          // 1: region_code
        baseCode,                                                   // 2: base_code
        name,                                                       // 3: name
        form.elements['short_name'].value.trim(),                   // 4: short_name
        form.elements['short_summary'] ? form.elements['short_summary'].value.trim() : '', // 5: short_summary
        categoryCode,                                               // 6: category_code
        subcategoryCode,                                            // 7: subcategory_code
        typeCode,                                                   // 8: type_code
        form.elements['package_spec'].value.trim(),                 // 9: package_spec
        form.elements['piece_spec'] ? form.elements['piece_spec'].value.trim() : '', // 10: piece_spec (最小受控單位規格)
        parseInt(form.elements['product_weight'] ? form.elements['product_weight'].value : '0', 10) || 0, // 11: product_weight (g)
        baseUnit,                                                   // 12: base_unit (官方原裝計量單位)
        subUnit,                                                    // 13: sub_unit (散裝出貨最小單位)
        piecesPerBox,                                               // 14: pieces_per_box (單盒散件數 N)
        allowDecant,                                                // 15: allow_decant (是否開放拆盒散賣 Y/N)
        parseFloat(price) || 0,                                     // 16: price
        form.elements['currency'].value.trim() || 'TWD',            // 17: currency
        parseInt(svPoint, 10) || 0,                                 // 18: sv_point
        form.elements['primary_image_url'].value.trim(),            // 19: primary_image_url
        form.elements['is_featured'].checked ? 'TRUE' : 'FALSE',    // 20: is_featured
        form.elements['stock_status'].value,                       // 21: stock_status
        remarksVal,                                                 // 22: remarks
        isActive ? 'Y' : 'N',                                       // 23: is_valid
        launchDateVal,                                              // 24: launch_date
        discontinueDateVal,                                         // 25: discontinue_date
        officialUpdateDateVal,                                      // 26: official_update_date
        createdBy,                                                  // 27: created_by
        createdAt,                                                  // 28: created_at
        currentUser,                                                // 29: modified_by
        nowStr                                                      // 30: modified_at
    ];

    // 2. prd_item_details 規格陣列 (13 欄位，獨立保留明細表原建立者與建立時間)
    const detailCreatedBy = (mode === 'edit' && existingNode?.detail_created_by) ? existingNode.detail_created_by : createdBy;
    const detailCreatedAt = (mode === 'edit' && existingNode?.detail_created_at) ? existingNode.detail_created_at : createdAt;
    const detailsRowArray = [
        productCode,
        form.elements['hd_image_url'].value.trim(),
        form.elements['certifications'].value.trim(),
        form.elements['detailed_description'] ? form.elements['detailed_description'].value.trim() : '',
        form.elements['usage_scenarios'].value.trim(),
        form.elements['phrase_tags'].value.trim(),
        form.elements['features_and_functions'] ? form.elements['features_and_functions'].value.trim() : '',
        form.elements['ingredients'].value.trim(),
        form.elements['official_site_url'].value.trim(),
        detailCreatedBy,
        detailCreatedAt,
        currentUser,
        nowStr
    ];

    const $btnSave = $('#btnSaveFullProduct');
    try {
        $btnSave.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入雲端中...');

        if (mode === 'add') {
            await Promise.all([
                SheetAdapter.createRow(SHEET_NAMES.PRODUCTS, productCode, itemsRowArray, GAS_DEPLOY_ID.PRD),
                SheetAdapter.createRow(SHEET_NAMES.DETAILS, productCode, detailsRowArray, GAS_DEPLOY_ID.PRD)
            ]);
            // 組裝新物件推入本地陣列置頂
            const newProd = parseItemsTable([itemsRowArray])[0];
            const newDetail = parseDetailsTable([detailsRowArray])[0];
            appState.products.unshift({ ...newProd, ...newDetail, product_code: productCode });
        } else {
            await Promise.all([
                SheetAdapter.updateRow(SHEET_NAMES.PRODUCTS, productCode, itemsRowArray, GAS_DEPLOY_ID.PRD),
                SheetAdapter.updateRow(SHEET_NAMES.DETAILS, productCode, detailsRowArray, GAS_DEPLOY_ID.PRD)
            ]);
            const pIdx = appState.products.findIndex(p => p.product_code === productCode);
            if (pIdx !== -1) {
                const updatedProd = parseItemsTable([itemsRowArray])[0];
                const updatedDetail = parseDetailsTable([detailsRowArray])[0];
                appState.products[pIdx] = { ...updatedProd, ...updatedDetail, product_code: productCode };
            }
        }

        const modalEl = document.getElementById('modalProductFullEdit');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        // 移除 await fetchGoogleSheetsData(); 改為直接重繪畫面
        refreshView();
        AppToast.success(`產品【${productCode}】規格主檔已成功更新儲存！`);
    } catch (err) {
        AppToast.error("寫入失敗：" + err.message);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

function deleteProductItem(productCode) {
    const item = appState.products.find(p => p.product_code === String(productCode));
    if (!item) return;

    AppDialog.confirm(
        `確定要自 Google 試算表中永久刪除產品【${item.name} (${item.product_code})】及其規格資料嗎？`,
        async function () {
            try {
                await Promise.all([
                    SheetAdapter.deleteRow(SHEET_NAMES.PRODUCTS, item.product_code, GAS_DEPLOY_ID.PRD),
                    SheetAdapter.deleteRow(SHEET_NAMES.DETAILS, item.product_code, GAS_DEPLOY_ID.PRD)
                ]);
                // 記憶體過濾移除該項目
                appState.products = appState.products.filter(p => p.product_code !== item.product_code);
                // 移除 await fetchGoogleSheetsData(); 改為直接重繪畫面
                refreshView();
                AppToast.success(`產品【${item.product_code}】已成功刪除！`);
            } catch (err) {
                AppToast.error("刪除失敗：" + err.message);
            }
        },
        { title: "確認刪除產品", confirmText: "確認刪除", btnClass: "btn-danger" }
    );
}

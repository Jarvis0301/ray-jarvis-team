/**
 * ============================================================================
 * 訂購試算與戰情資料控制台 (tool-order.js)
 * 專為榮祥團隊 (Ray's Team) 量身打造之商品採購、雙國配送運費與點數速算引擎
 * ============================================================================
 */

// ==========================================
// 1. Google 雲端硬碟試算表設定與解耦合輔助工具
// ==========================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG?.SHEETS?.PRD || ''
};

const SHEET_NAMES = {
    PRODUCTS: APP_CONFIG?.SHEET_NAMES?.PRD?.PRODUCTS || '產品主檔',
    DETAILS: APP_CONFIG?.SHEET_NAMES?.PRD?.DETAILS || '產品詳細',
    CATEGORIES: APP_CONFIG?.SHEET_NAMES?.PRD?.CATEGORIES || '產品主系列',
    SUBCATEGORIES: APP_CONFIG?.SHEET_NAMES?.PRD?.SUBCATEGORIES || '產品次系列',
    TYPES: APP_CONFIG?.SHEET_NAMES?.PRD?.TYPES || '產品型態'
};

// ==========================================
// 2. 系統狀態管理 (State Management)
// ==========================================
let appState = {
    country: 'TW',
    twRegion: 'PICKUP', // 'PICKUP' | 'DELIVERY'
    myRegion: 'PICKUP', // 'PICKUP' | 'WEST' | 'EAST'
    displayCurrency: APP_CONFIG?.FIN?.DEFAULT_CURRENCY || 'TWD',
    exchangeRate: APP_CONFIG?.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00,
    mainSeries: 'ALL',
    subSeries: 'ALL',
    productType: 'ALL',
    certification: 'ALL',
    searchKeyword: '',
    products: { TW: [], MY: [] },
    details: {},
    categories: {},
    subcategories: {},
    types: {},
    categoryList: [],
    subcategoryList: [],
    typeList: []
};

let cartState = {}; // { product_code: qty }
let currentView = "card";
let dataTableProduct = null;
let isInitialized = false;

// 圖表指標切換度量全域變數
let chart1Metric = 'TWD';
let chartBarMetric = 'TWD';
let chart4Metric = 'TWD';
let chart5Metric = 'TWD';

// 圖表實例全域變數 (修復報表導出參照未宣告問題)
let chartMainCategoryPieInstance = null;
let chartSeriesCombinedBarInstance = null;
let chartTypeQtyInstance = null;
let chartTopItemsInstance = null;
let chartTypeSvRadarInstance = null;

// ==========================================
// 3. 頁面生命週期初始化
// ==========================================
window.addEventListener('AppReady', async () => {
    initAllCharts();
    await initApp();
    setupIframeFloatingPositionEngine();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    // 同步介面預設匯率與幣別
    $('#exchangeRateInput').val(appState.exchangeRate.toFixed(2));
    $('#displayCurrencySelect').val(appState.displayCurrency);

    bindEvents();

    if (SPREADSHEET_ID.PRD) {
        await fetchGoogleSheetsData();
    } else {
        AppToast.error("未設定 Google 試算表 ID，無法讀取產品資料！");
    }

    renderProducts();
    updateCartSummary();
}

// ==========================================
// 4. 解析 Google Sheets 資料 (解耦合載入)
// ==========================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i> 正在讀取雲端資料庫...', '載入中...');
    
    try {
        const [productsData, detailsData, mainCategoriesData, subcategoriesData, productTypesData] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.DETAILS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.CATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.SUBCATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TYPES)
        ]);

        // 0. 解析產品詳細資料 (以商品代號/基本代號索引)
        appState.details = {};
        (detailsData || []).forEach(row => {
            const id = getVal(row, 0).toUpperCase().trim();
            if (id) {
                appState.details[id] = {
                    certifications: getVal(row, 2),
                    ingredients: getVal(row, 7)
                };
            }
        });

        // 1. 解析產品主系列
        appState.categories = {};
        appState.categoryList = [];
        (mainCategoriesData || []).forEach(row => {
            const code = getVal(row, 0);
            const isValid = getVal(row, 7, 'Y');
            if (code && isValid !== 'N') {
                const item = {
                    category_code: code,
                    name_zh: getVal(row, 1),
                    name_en: getVal(row, 2),
                    icon_class: getVal(row, 3, 'fa-solid fa-layer-group'),
                    text_color: getVal(row, 4, '#38bdf8'),
                    bg_color: getVal(row, 5, 'rgba(10, 25, 19, 0.88)'),
                    sort_order: parseInt(getVal(row, 6, '0'), 10) || 0
                };
                appState.categories[code] = item;
                appState.categoryList.push(item);
            }
        });
        appState.categoryList.sort((a, b) => a.sort_order - b.sort_order);

        // 2. 解析產品次系列
        appState.subcategories = {};
        appState.subcategoryList = [];
        (subcategoriesData || []).forEach(row => {
            const subCode = getVal(row, 0);
            const isValid = getVal(row, 8, 'Y');
            if (subCode && isValid !== 'N') {
                const item = {
                    subcategory_code: subCode,
                    category_code: getVal(row, 1),
                    name_zh: getVal(row, 2),
                    name_en: getVal(row, 3),
                    icon_class: getVal(row, 4, 'fa-solid fa-tag'),
                    text_color: getVal(row, 5, '#52b788'),
                    bg_color: getVal(row, 6, 'rgba(10, 25, 19, 0.88)'),
                    sort_order: parseInt(getVal(row, 7, '0'), 10) || 0
                };
                appState.subcategories[subCode] = item;
                appState.subcategoryList.push(item);
            }
        });
        appState.subcategoryList.sort((a, b) => a.sort_order - b.sort_order);

        // 3. 解析產品型態
        appState.types = {};
        appState.typeList = [];
        (productTypesData || []).forEach(row => {
            const typeCode = getVal(row, 0);
            const isValid = getVal(row, 7, 'Y');
            if (typeCode && isValid !== 'N') {
                const item = {
                    type_code: typeCode,
                    name_zh: getVal(row, 1),
                    name_en: getVal(row, 2),
                    icon_class: getVal(row, 3, 'fa-solid fa-box'),
                    text_color: getVal(row, 4, '#34d399'),
                    bg_color: getVal(row, 5, 'rgba(10, 25, 19, 0.88)'),
                    sort_order: parseInt(getVal(row, 6, '0'), 10) || 0
                };
                appState.types[typeCode] = item;
                appState.typeList.push(item);
            }
        });
        appState.typeList.sort((a, b) => a.sort_order - b.sort_order);

        // 4. 解析產品主檔
        let parsedAll = [];
        (productsData || []).forEach(row => {
            const productCode = getVal(row, 0);
            const isValid = getVal(row, 23, 'Y');
            const launchDate = getVal(row, 24);
            const discontinueDate = getVal(row, 25);
            const status = getProductStatus(launchDate, discontinueDate);

            if (productCode && isValid !== 'N' && status !== 'DISCONTINUED') {
                let regionCode = getVal(row, 1, 'TW').toUpperCase();
                if (!regionCode || (regionCode !== 'TW' && regionCode !== 'MY')) {
                    regionCode = productCode.startsWith('MY') ? 'MY' : 'TW';
                }

                parsedAll.push({
                    product_code: productCode,
                    region_code: regionCode,
                    base_code: getVal(row, 2),
                    name: getVal(row, 3),
                    short_name: getVal(row, 4),
                    short_summary: getVal(row, 5),
                    category_code: getVal(row, 6),
                    subcategory_code: getVal(row, 7),
                    type_code: getVal(row, 8),
                    package_spec: getVal(row, 9),
                    product_weight: getVal(row, 11),
                    price: parseFloat(getVal(row, 16, '0')) || 0,
                    currency: getVal(row, 17, regionCode === 'MY' ? 'MYR' : 'TWD'),
                    sv_point: parseFloat(getVal(row, 18, '0')) || 0,
                    primary_image_url: getVal(row, 19),
                    is_featured: ['TRUE', 'Y', '1'].includes(getVal(row, 20, 'FALSE').toUpperCase()),
                    stock_status: getVal(row, 21),
                    launch_date: launchDate,
                    discontinue_date: discontinueDate,
                    status: status
                });
            }
        });

        appState.products.TW = parsedAll.filter(p => p.region_code === 'TW');
        appState.products.MY = parsedAll.filter(p => p.region_code === 'MY');

        updateSeriesDropdowns();
        renderTypeFilterButtons();
        renderSubSeriesChartCards();

        AppToast.success(`產品資料庫同步完成 (共 ${parsedAll.length} 筆商品)`);
    } catch (err) {
        console.error("無法連線至 Google 試算表或讀取失敗:", err);
        AppDialog.alert("無法連線至雲端試算表或讀取資料，請檢查網路連線或試算表共用設定！", {
            title: "資料同步失敗",
            icon: "fa-solid fa-triangle-exclamation text-danger"
        });
    } finally {
        AppLoading.hide();
    }
}

function getProductStatus(launchDateVal, discontinueDateVal) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTs = today.getTime();

    const launchDate = AppDate.toTimestamp(launchDateVal);
    const discontinueDate = AppDate.toTimestamp(discontinueDateVal);

    if (launchDate > 0 && launchDate > todayTs) return 'COMING_SOON';
    if (discontinueDate > 0 && discontinueDate <= todayTs) return 'DISCONTINUED';
    return 'ACTIVE';
}

// ==========================================
// 5. 外鍵名稱與樣式關聯取值函式 (支援 UIBadges 相容結構)
// ==========================================
function getCategoryInfo(categoryCode) {
    const cat = appState.categories[categoryCode];
    if (cat) {
        const name = cat.name_zh || cat.name_en || categoryCode;
        return {
            code: cat.category_code,
            name: name,
            name_zh: cat.name_zh,
            name_en: cat.name_en,
            icon: cat.icon_class || 'fa-solid fa-layer-group',
            icon_class: cat.icon_class || 'fa-solid fa-layer-group',
            color: cat.text_color || '#38bdf8',
            text_color: cat.text_color || '#38bdf8',
            bg: cat.bg_color || 'rgba(10, 25, 19, 0.88)',
            bg_color: cat.bg_color || 'rgba(10, 25, 19, 0.88)'
        };
    }
    return {
        code: categoryCode || 'OTHER',
        name: categoryCode || '其他主系列',
        name_zh: categoryCode || '其他主系列',
        name_en: categoryCode || 'Other Category',
        icon: 'fa-solid fa-layer-group',
        icon_class: 'fa-solid fa-layer-group',
        color: '#38bdf8',
        text_color: '#38bdf8',
        bg: 'rgba(10, 25, 19, 0.88)',
        bg_color: 'rgba(10, 25, 19, 0.88)'
    };
}

function getSubcategoryInfo(subcategoryCode) {
    const sub = appState.subcategories[subcategoryCode];
    if (sub) {
        const name = sub.name_zh || sub.name_en || subcategoryCode;
        return {
            code: sub.subcategory_code,
            category_code: sub.category_code,
            name: name,
            name_zh: sub.name_zh,
            name_en: sub.name_en,
            icon: sub.icon_class || 'fa-solid fa-tag',
            icon_class: sub.icon_class || 'fa-solid fa-tag',
            color: sub.text_color || '#52b788',
            text_color: sub.text_color || '#52b788',
            bg: sub.bg_color || 'rgba(10, 25, 19, 0.88)',
            bg_color: sub.bg_color || 'rgba(10, 25, 19, 0.88)'
        };
    }
    return {
        code: subcategoryCode || 'OTHER',
        category_code: '',
        name: subcategoryCode || '一般系列',
        name_zh: subcategoryCode || '一般系列',
        name_en: subcategoryCode || 'General Subcategory',
        icon: 'fa-solid fa-tag',
        icon_class: 'fa-solid fa-tag',
        color: '#52b788',
        text_color: '#52b788',
        bg: 'rgba(10, 25, 19, 0.88)',
        bg_color: 'rgba(10, 25, 19, 0.88)'
    };
}

function getTypeInfo(typeCode) {
    const typeObj = appState.types[typeCode];
    if (typeObj) {
        const name = typeObj.name_zh || typeObj.name_en || typeCode;
        return {
            code: typeObj.type_code,
            name: name,
            name_zh: typeObj.name_zh,
            name_en: typeObj.name_en,
            icon: typeObj.icon_class || 'fa-solid fa-box',
            icon_class: typeObj.icon_class || 'fa-solid fa-box',
            color: typeObj.text_color || '#34d399',
            text_color: typeObj.text_color || '#34d399',
            bg: typeObj.bg_color || 'rgba(10, 25, 19, 0.88)',
            bg_color: typeObj.bg_color || 'rgba(10, 25, 19, 0.88)'
        };
    }
    return {
        code: typeCode || 'OTHER',
        name: typeCode || '一般型態',
        name_zh: typeCode || '一般型態',
        name_en: typeCode || 'General Type',
        icon: 'fa-solid fa-box',
        icon_class: 'fa-solid fa-box',
        color: '#34d399',
        text_color: '#34d399',
        bg: 'rgba(10, 25, 19, 0.88)',
        bg_color: 'rgba(10, 25, 19, 0.88)'
    };
}

// ==========================================
// 6. 下拉選單與型態篩選器
// ==========================================
function updateSeriesDropdowns() {
    const mainOptions = [
        { code: 'ALL', name: '全部主系列' },
        ...appState.categoryList.map(cat => {
            const catInfo = getCategoryInfo(cat.category_code, appState.country);
            return {
                code: cat.category_code,
                name: `${cat.category_code} ${catInfo.name}`
            };
        })
    ];

    UISelectOptions.core.render({
        target: '#mainSeriesSelect',
        data: mainOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部主系列',
        selectedValue: appState.mainSeries || 'ALL',
        searchable: false,
        creatable: false,
        grouped: false,
        allowClear: true
    });

    updateSubSeriesDropdown(appState.mainSeries || 'ALL');
}

function updateSubSeriesDropdown(mainCode) {
    const $subSelect = $('#subSeriesSelect');
    if (!$subSelect.length) return;

    if (!mainCode || mainCode === 'ALL') {
        $subSelect.prop('disabled', true);
        UISelectOptions.core.render({
            target: '#subSeriesSelect',
            data: [{ code: 'ALL', name: '請先選擇主系列' }],
            valueKey: 'code',
            textKey: 'name',
            placeholder: '請先選擇主系列',
            selectedValue: 'ALL',
            searchable: false,
            creatable: false,
            grouped: false,
            allowClear: false
        });
        return;
    }

    $subSelect.prop('disabled', false);
    const filteredSubs = appState.subcategoryList.filter(s => s.category_code === mainCode);
    const subOptions = [
        { code: 'ALL', name: '全部次系列' },
        ...filteredSubs.map(sub => {
            const subInfo = getSubcategoryInfo(sub.subcategory_code, appState.country);
            return {
                code: sub.subcategory_code,
                name: `${sub.subcategory_code} ${subInfo.name}`
            };
        })
    ];

    UISelectOptions.core.render({
        target: '#subSeriesSelect',
        data: subOptions,
        valueKey: 'code',
        textKey: 'name',
        placeholder: '全部次系列',
        selectedValue: appState.subSeries || 'ALL',
        searchable: false,
        creatable: false,
        grouped: false,
        allowClear: true
    });
}

function renderTypeFilterButtons() {
    let html = `
        <div class="col col-12 col-md-auto">
            <button class="filter-pill-btn ${appState.productType === 'ALL' ? 'active' : ''}" data-type="ALL">
                <i class="fa-solid fa-border-all me-1"></i>全部
            </button>
        </div>
    `;

    appState.typeList.forEach(t => {
        const typeInfo = getTypeInfo(t.type_code, appState.country);
        const isActive = appState.productType === t.type_code ? 'active' : '';
        html += `
            <div class="col">
                <button class="filter-pill-btn ${isActive}" data-type="${t.type_code}">
                    <i class="${typeInfo.icon} me-1"></i>${typeInfo.name}
                </button>
            </div>
        `;
    });

    const $container = $('#typeFilterContainer');
    if ($container.length > 0) {
        $container.html(html);
        if (typeof UI !== 'undefined' && UI.syncFilterPillWidths) {
            UI.syncFilterPillWidths('#typeFilterContainer .filter-pill-btn');
        }
    }
}

// ==========================================
// 7. UI 事件綁定
// ==========================================
function bindEvents() {
    $("#countrySelect").on("change", function () {
        appState.country = $(this).val();
        appState.mainSeries = 'ALL';
        appState.subSeries = 'ALL';
        appState.productType = 'ALL';

        if (appState.country === 'MY') {
            appState.displayCurrency = 'MYR';
            $("#displayCurrencySelect").val('MYR');
            $("#myRegionBlock").removeClass('d-none');
            $("#twRegionBlock").addClass('d-none');
        } else {
            appState.displayCurrency = 'TWD';
            $("#displayCurrencySelect").val('TWD');
            $("#myRegionBlock").addClass('d-none');
            $("#twRegionBlock").removeClass('d-none');
        }

        updateSeriesDropdowns();
        renderTypeFilterButtons();
        renderSubSeriesChartCards();
        renderProducts();
        updateCartSummary();
        const regionLabel = appState.country === 'ALL' ? '全部營運地區' : (appState.country === 'MY' ? '馬來西亞' : '台灣');
        AppToast.info(`已切換銷售地區至【${regionLabel}】`);
    });

    $('input[name="twRegion"]').on("change", function () {
        appState.twRegion = $(this).val();
        updateCartSummary();
    });

    $('input[name="myRegion"]').on("change", function () {
        appState.myRegion = $(this).val();
        updateCartSummary();
    });

    $("#displayCurrencySelect").on("change", function () {
        appState.displayCurrency = $(this).val();
        updateCartSummary();
    });

    $("#exchangeRateInput").on("input change", function () {
        let rate = parseFloat($(this).val());
        if (isNaN(rate) || rate <= 0) rate = APP_CONFIG?.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00;
        appState.exchangeRate = rate;
        updateCartSummary();
    });

    $("#mainSeriesSelect")
        .off("change select2:clear")
        .on("change", function () {
            const val = $(this).val() || 'ALL';
            appState.mainSeries = val;
            appState.subSeries = 'ALL';
            updateSubSeriesDropdown(appState.mainSeries);
            renderProducts();
        })
        .on("select2:clear", function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    $("#subSeriesSelect")
        .off("change select2:clear")
        .on("change", function () {
            const val = $(this).val() || 'ALL';
            appState.subSeries = val;
            renderProducts();
        })
        .on("select2:clear", function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    $("#certificationSelect").on("change", function () {
        appState.certification = $(this).val() || 'ALL';
        renderProducts();
    });

    $("#searchInput").on("input", function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        renderProducts();
    });

    $("#btnResetFilters").on("click", function () {
        appState.country = 'ALL';
        appState.mainSeries = 'ALL';
        appState.subSeries = 'ALL';
        appState.productType = 'ALL';
        appState.certification = 'ALL';
        appState.searchKeyword = '';
        appState.displayCurrency = 'TWD';

        $("#countrySelect").val('ALL').trigger('change.select2');
        $("#certificationSelect").val('ALL').trigger('change.select2');
        $("#displayCurrencySelect").val('TWD');
        $("#myRegionBlock").addClass('d-none');
        $("#twRegionBlock").removeClass('d-none');
        $("#searchInput").val('');

        updateSeriesDropdowns();
        renderTypeFilterButtons();
        renderSubSeriesChartCards();
        renderProducts();
        updateCartSummary();
        AppToast.info('已重設所有篩選條件');
    });

    $("#typeFilterContainer").on("click", ".filter-pill-btn", function () {
        $("#typeFilterContainer .filter-pill-btn").removeClass("active");
        $(this).addClass("active");
        appState.productType = $(this).data("type");
        renderProducts();
    });

    $("#rankSelect").on("change", function () {
        updateCartSummary();
    });

    $("#orderSettingsCollapse")
        .on("show.bs.collapse", function () {
            $("#orderSettingsChevron").removeClass("fa-chevron-down").addClass("fa-chevron-up");
        })
        .on("hide.bs.collapse", function () {
            $("#orderSettingsChevron").removeClass("fa-chevron-up").addClass("fa-chevron-down");
        });

    $("#btnViewCard").on("click", function () {
        if (currentView !== "card") {
            currentView = "card";
            $("#btnViewTable").removeClass("active");
            $(this).addClass("active");
            $("#productGrid").removeClass("d-none");
            $("#productTableCard").addClass("d-none");
            renderProducts();
        }
    });

    $("#btnViewTable").on("click", function () {
        if (currentView !== "table") {
            currentView = "table";
            $("#btnViewCard").removeClass("active");
            $(this).addClass("active");
            $("#productGrid").addClass("d-none");
            $("#productTableCard").removeClass("d-none");
            renderProducts();
        }
    });

    $("#btnHideFloatingBar").on("click", function () {
        $("#floatingIslandBar").addClass("is-hidden");
        $("#btnShowFloatingBar").fadeIn(100);
    });

    $("#btnShowFloatingBar").on("click", function () {
        $("#floatingIslandBar").removeClass("is-hidden");
        $(this).fadeOut(100);
        setupIframeFloatingPositionEngine();
    });

    $("#btnExportExcel").on("click", exportOrderToExcel);
    $("#btnExportPdf").on("click", exportOrderToPDF);

    $("#btnClearAll").on("click", function () {
        if (Object.keys(cartState).length === 0) {
            AppToast.warning("購物車目前為空！");
            return;
        }

        AppDialog.confirm(
            "您確定要清空目前已選擇的所有商品與訂購數量嗎？",
            function () {
                cartState = {};
                renderProducts();
                updateCartSummary();
                AppToast.success("已清空所有選購商品");
            },
            { title: "確認清空購物車", confirmText: "確認清空" }
        );
    });
}

// ==========================================
// 8. 產品資料篩選與畫面渲染
// ==========================================
function getProductDetail(item) {
    if (!item) return {};
    const codeKey = (item.product_code || '').toUpperCase().trim();
    const baseKey = (item.base_code || '').toUpperCase().trim();
    return appState.details[codeKey] || appState.details[baseKey] || {};
}

function getFilteredProducts() {
    let currentDataset = [];
    if (appState.country === 'ALL') {
        currentDataset = [...(appState.products.TW || []), ...(appState.products.MY || [])];
    } else {
        currentDataset = appState.products[appState.country] || [];
    }

    return currentDataset.filter(item => {
        if (appState.mainSeries !== 'ALL') {
            const itemCatCode = item.category_code || (item.subcategory_code ? item.subcategory_code.slice(0, 2) : '');
            if (itemCatCode !== appState.mainSeries) return false;
        }

        if (appState.subSeries !== 'ALL') {
            if (item.subcategory_code !== appState.subSeries) return false;
        }

        if (appState.productType !== 'ALL') {
            if (item.type_code !== appState.productType) return false;
        }

        const detail = getProductDetail(item);

        if (appState.certification !== 'ALL') {
            const certText = (detail.certifications || '').toLowerCase();
            if (!certText.includes(appState.certification.toLowerCase())) return false;
        }

        if (appState.searchKeyword !== '') {
            const k = appState.searchKeyword;
            const mName = (item.name || '').toLowerCase().includes(k);
            const mShort = (item.short_name || '').toLowerCase().includes(k);
            const mCode = (item.product_code || '').toLowerCase().includes(k);
            const mSummary = (item.short_summary || '').toLowerCase().includes(k);
            const mCert = (detail.certifications || '').toLowerCase().includes(k);
            const mIngredients = (detail.ingredients || '').toLowerCase().includes(k);
            if (!mName && !mShort && !mCode && !mSummary && !mCert && !mIngredients) return false;
        }

        return true;
    });
}

function renderProducts() {
    const filtered = getFilteredProducts();

    if (currentView === "card") {
        const $grid = $("#productGrid");
        $grid.empty();

        if (filtered.length === 0) {
            $grid.append(`
                <div class="col-12 text-center text-muted py-5 card">
                    <i class="fa-solid fa-magnifying-glass-minus fa-3x mb-3 opacity-50"></i>
                    <p class="mb-0">未找到符合條件的產品，請調整篩選條件或搜尋關鍵字。</p>
                </div>
            `);
            return;
        }

        filtered.forEach(item => {
            const qty = cartState[item.product_code] || 0;
            const price = item.price || 0;
            const sv = item.sv_point || 0;
            const currencySymbol = item.currency === 'MYR' ? 'RM ' : 'NT$ ';

            const subInfo = getSubcategoryInfo(item.subcategory_code, item.region_code);
            const typeInfo = getTypeInfo(item.type_code, item.region_code);

            const productCodeBadgeHtml = `<span class="badge badge-outline-secondary-subtle">${item.product_code}</span>`;
            const subBadgeHtml = UIBadges.product.subcategory(subInfo);
            const typeBadgeHtml = UIBadges.product.type(typeInfo);

            let tagHtml = '';
            if (item.status === 'COMING_SOON') {
                tagHtml = UIBadges.product.launchStatus('COMING_SOON');
            } else if (item.is_featured) {
                tagHtml = UIBadges.product.featured(true);
            }

            const cardHtml = `
                <div class="col-12 col-sm-6 col-md-4">
                    <div class="product-item-card">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-3">
                                ${productCodeBadgeHtml}
                                ${tagHtml}
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-3">
                                ${subBadgeHtml}
                                ${typeBadgeHtml}
                            </div>
                            <h6>${item.name}</h6>
                            <p class="small text-muted mb-2 text-truncate-2">${item.short_summary || "暫無產品簡介"}</p>
                        </div>
                        <div>
                            <div class="d-flex justify-content-between align-items-center">
                                <span class="text-price-unit">${currencySymbol}${price.toLocaleString()}</span>
                                <span class="text-sv-unit">${sv.toLocaleString()} SV</span>
                                <div class="qty-control">
                                    <button class="btn-qty btn-minus" data-id="${item.product_code}">
                                        <i class="fa-solid fa-minus"></i>
                                    </button>
                                    <input type="number" class="qty-input no-spin text-center" value="${qty}" min="0" data-id="${item.product_code}">
                                    <button class="btn-qty btn-plus" data-id="${item.product_code}">
                                        <i class="fa-solid fa-plus"></i>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            $grid.append(cardHtml);
        });
    } else {
        const $tbody = $("#tableProduct tbody");
        
        if (filtered.length === 0) {
            if (dataTableProduct) {
                dataTableProduct.clear().draw();
            } else {
                $tbody.html(`
                    <tr>
                        <td colspan="6" class="text-center text-muted py-4">
                            <i class="fa-solid fa-magnifying-glass-minus fa-2x mb-2 opacity-50 d-block"></i> 未找到符合條件的產品，請調整篩選條件或搜尋關鍵字。
                        </td>
                    </tr>
                `);
            }
        } else {
            const formatted = filtered.map(item => {
                const qty = cartState[item.product_code] || 0;
                const price = Number(item.price) || 0;
                const sv = Number(item.sv_point) || 0;
                const currencySymbol = item.currency === 'MYR' ? 'RM ' : 'NT$ ';

                const subInfo = getSubcategoryInfo(item.subcategory_code, item.region_code);
                const typeInfo = getTypeInfo(item.type_code, item.region_code);

                const productCodeBadgeHtml = `<span class="badge badge-outline-secondary-subtle">${item.product_code}</span>`;
                const subBadgeHtml = UIBadges.product.subcategory(subInfo);
                const typeBadgeHtml = UIBadges.product.type(typeInfo);

                let nameTagHtml = '';
                if (item.status === 'COMING_SOON') {
                    nameTagHtml = ' ' + UIBadges.product.launchStatus('COMING_SOON');
                } else if (item.is_featured) {
                    nameTagHtml = ' ' + UIBadges.product.featured(true);
                }

                return {
                    actions: `
                        <div class="qty-control justify-content-center">
                            <button class="btn-qty btn-minus" data-id="${item.product_code}"><i class="fa-solid fa-minus"></i></button>
                            <input type="number" class="qty-input no-spin text-center" value="${qty}" min="0" data-id="${item.product_code}">
                            <button class="btn-qty btn-plus" data-id="${item.product_code}"><i class="fa-solid fa-plus"></i></button>
                        </div>
                    `,
                    name: `
                        <div class="align-items-center">
                            <div>${productCodeBadgeHtml}${nameTagHtml}</div>
                            <div class="fw-bold text-white">${item.name}</div>
                        </div>
                    `,
                    sub: `${subBadgeHtml}`,
                    type: `${typeBadgeHtml}`,
                    price: `${currencySymbol}${price.toLocaleString()}`,
                    sv: `${sv.toLocaleString()} SV`
                };
            });

            // 複用既有實例，不再反覆銷毀重建
            if (dataTableProduct) {
                dataTableProduct.clear().rows.add(formatted).draw();
            } else {
                dataTableProduct = $('#tableProduct').DataTable({
                    data: formatted,
                    order: [[1, 'asc']],
                    columns: [
                        { data: 'actions', className: 'text-center', orderable: false },
                        { data: 'name' },
                        { data: 'sub', className: 'text-center' },
                        { data: 'type', className: 'text-center' },
                        { data: 'price', className: 'text-end text-price-unit' },
                        { data: 'sv', className: 'text-end text-sv-unit' }
                    ]
                });

                dataTableProduct.on('draw', function () {
                    Object.keys(cartState).forEach(id => {
                        updateQtyInputsUI(id);
                    });
                });
            }
        }
    }

    bindQtyEvents();
}

function bindQtyEvents() {
    $(document).off("click", ".btn-plus").on("click", ".btn-plus", function () {
        const id = String($(this).attr("data-id") || $(this).data("id")).trim();
        cartState[id] = (cartState[id] || 0) + 1;
        updateQtyInputsUI(id);
        updateCartSummary();
    });

    $(document).off("click", ".btn-minus").on("click", ".btn-minus", function () {
        const id = String($(this).attr("data-id") || $(this).data("id")).trim();
        if (cartState[id] && cartState[id] > 0) {
            cartState[id] -= 1;
            if (cartState[id] === 0) delete cartState[id];
            updateQtyInputsUI(id);
            updateCartSummary();
        }
    });

    $(document).off("input", ".qty-input").on("input", ".qty-input", function () {
        const id = String($(this).attr("data-id") || $(this).data("id")).trim();
        const rawVal = $(this).val();

        if (rawVal === '') return;

        let val = parseInt(rawVal, 10);
        if (isNaN(val) || val < 0) val = 0;

        if (val === 0) {
            delete cartState[id];
        } else {
            cartState[id] = val;
        }

        updateQtyInputsUI(id, this);

        if ($(this).hasClass('cart-qty-input')) {
            if (val === 0) {
                updateCartSummary();
            } else {
                updateCartSummaryTotalsOnly();
            }
        } else {
            updateCartSummary();
        }
    });

    $(document).off("change blur", ".qty-input").on("change blur", ".qty-input", function () {
        const id = String($(this).attr("data-id") || $(this).data("id")).trim();
        const rawVal = $(this).val().trim();
        let val = parseInt(rawVal, 10);

        if (isNaN(val) || val <= 0) {
            delete cartState[id];
            $(this).val(0);
        } else {
            cartState[id] = val;
            $(this).val(val);
        }

        updateQtyInputsUI(id);
        updateCartSummary();
    });

    $(document).off("click", ".btn-cart-plus").on("click", ".btn-cart-plus", function () {
        const id = String($(this).attr("data-id")).trim();
        cartState[id] = (cartState[id] || 0) + 1;
        updateQtyInputsUI(id);
        updateCartSummary();
    });

    $(document).off("click", ".btn-cart-minus").on("click", ".btn-cart-minus", function () {
        const id = String($(this).attr("data-id")).trim();
        if (cartState[id] && cartState[id] > 0) {
            cartState[id] -= 1;
            if (cartState[id] === 0) delete cartState[id];
            updateQtyInputsUI(id);
            updateCartSummary();
        }
    });

    $(document).off("click", ".btn-remove-cart-item").on("click", ".btn-remove-cart-item", function () {
        const id = String($(this).attr("data-id")).trim();
        delete cartState[id];
        updateQtyInputsUI(id);
        updateCartSummary();
        AppToast.info("已從訂購清單移除該品項");
    });
}

function findProductByCode(code) {
    if (!code) return null;
    const targetCode = String(code).trim();
    const all = [...(appState.products.TW || []), ...(appState.products.MY || [])];
    return all.find(p => String(p.product_code).trim() === targetCode);
}

function updateQtyInputsUI(id, activeInput = null) {
    const safeId = String(id).trim();
    const qty = cartState[safeId] !== undefined ? cartState[safeId] : 0;
    $('.qty-input').each(function () {
        if (this === activeInput) return;
        if (String($(this).attr('data-id')).trim() === safeId) {
            $(this).val(qty);
        }
    });
}

// ==========================================
// 9. 訂購試算摘要與運費/回饋金計算 (修復重複累加 Bug 3)
// ==========================================
function updateCartSummary() {
    const $container = $("#cartItemsContainer");
    $container.empty();

    let totalItemsCount = 0;
    let totalSV = 0;
    let subtotalDisplay = 0;

    const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
    const targetCurr = appState.displayCurrency;
    const isTargetMYR = targetCurr === 'MYR';
    const currSymbol = isTargetMYR ? 'RM ' : 'NT$ ';

    const isDelivery = (appState.country === 'MY')
        ? (appState.myRegion === 'WEST' || appState.myRegion === 'EAST')
        : (appState.twRegion === 'DELIVERY');

    if (isDelivery) {
        $("#shippingProgressContainer").removeClass("d-none");
    } else {
        $("#shippingProgressContainer").addClass("d-none");
    }

    const selectedKeys = Object.keys(cartState);

    if (selectedKeys.length === 0) {
        $container.html(`
            <div class="text-center text-muted d-flex flex-column align-items-center justify-content-center" style="min-height: 150px;" id="emptyCartMsg">
                <i class="fa-solid fa-basket-shopping fa-2x mb-2 opacity-50 me-1"></i> 尚未選擇任何商品，請點擊數量增減選擇。
            </div>
        `);

        if (appState.country === 'MY') {
            $("#shippingProgressText").text(`0 / 800 RM`);
        } else {
            $("#shippingProgressText").text(`0 / 400 SV`);
        }

        $("#shippingProgressBar").css("width", `0%`);
        $("#totalQtyBadge").text(`0 件商品`);
        $("#summarySubtotal").text(`${currSymbol}0`);
        $("#summaryShipping").text("-");
        $("#summaryGrandTotal").text(`${currSymbol}0`);
        $("#summaryTotalSv").text(`0 SV`);
        $("#summaryRebateCash").text(`${currSymbol}0`);

        $("#stickyGrandTotal").text(`${currSymbol}0`);
        $("#stickyTotalSv").text(`0 SV`);
        $("#stickyRebateCash").text(`${currSymbol}0`);

        $("#rebateSvWarning, #stickyRebateWarning").addClass("d-none");

        updateAllChartsData();
        return;
    }

    selectedKeys.forEach(code => {
        const qty = cartState[code];
        const product = findProductByCode(code);
        if (product && qty > 0) {
            const itemPriceOrig = product.price || 0;
            const itemCurr = product.currency || (product.region_code === 'MY' ? 'MYR' : 'TWD');
            const sv = product.sv_point || 0;

            let itemPriceInDisplay = itemPriceOrig;
            if (itemCurr === 'TWD' && targetCurr === 'MYR') {
                itemPriceInDisplay = AppCalc.divide(itemPriceOrig, rate, 2);
            } else if (itemCurr === 'MYR' && targetCurr === 'TWD') {
                itemPriceInDisplay = AppCalc.multiply(itemPriceOrig, rate, 2);
            }

            const itemTotalPrice = AppCalc.multiply(itemPriceInDisplay, qty, 2);
            const itemTotalSV = AppCalc.multiply(sv, qty, 2);

            // 單次精準累加 (修復 Bug 3)
            subtotalDisplay = AppCalc.add(subtotalDisplay, itemTotalPrice);
            totalSV = AppCalc.add(totalSV, itemTotalSV);
            totalItemsCount += qty;

            const displayName = product.short_name || product.name;

            $container.append(`
                <div class="cart-item-row" data-row-id="${product.product_code}">
                    <div class="cart-item-title" title="${product.name} (${product.product_code})">
                        <i class="fa-solid fa-box text-info me-1"></i> ${displayName}
                    </div>
                    <div class="qty-control">
                        <button type="button" class="btn-qty btn-cart-minus" data-id="${product.product_code}">
                            <i class="fa-solid fa-minus"></i>
                        </button>
                        <input type="number" class="qty-input cart-qty-input no-spin text-center" value="${qty}" min="0" data-id="${product.product_code}">
                        <button type="button" class="btn-qty btn-cart-plus" data-id="${product.product_code}">
                            <i class="fa-solid fa-plus"></i>
                        </button>
                    </div>
                    <div class="cart-item-price-block">
                        <div class="text-price-total" data-field="price">${currSymbol}${Math.round(itemTotalPrice).toLocaleString()}</div>
                        <div class="text-sv-total" data-field="sv" style="font-size: 0.72rem;">${itemTotalSV.toLocaleString()} SV</div>
                    </div>
                    <button type="button" class="btn-remove-cart-item" data-id="${product.product_code}" title="刪除品項">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `);
        }
    });

    let shippingFeeInDisplay = 0;
    let shippingPercent = 0;

    if (appState.country === 'MY') {
        const subtotalMYR = isTargetMYR ? subtotalDisplay : AppCalc.divide(subtotalDisplay, rate, 2);
        const thresholdMYR = 800;
        let baseShippingMYR = 0;

        if (appState.myRegion === 'EAST') {
            baseShippingMYR = 35;
        } else if (appState.myRegion === 'WEST') {
            baseShippingMYR = 15;
        } else {
            baseShippingMYR = 0;
        }

        if (subtotalMYR >= thresholdMYR || appState.myRegion === 'PICKUP') {
            shippingFeeInDisplay = 0;
        } else {
            shippingFeeInDisplay = isTargetMYR ? baseShippingMYR : AppCalc.multiply(baseShippingMYR, rate, 2);
        }

        const progressRatio = AppCalc.divide(subtotalMYR, thresholdMYR, 4);
        shippingPercent = Math.min(100, AppCalc.multiply(progressRatio, 100, 1));
        $("#shippingProgressText").text(`${Math.round(subtotalMYR).toLocaleString()} / 800 RM`);
    } else {
        const thresholdSV = 400;
        const baseShippingTWD = appState.twRegion === 'PICKUP' ? 0 : 150;

        if (totalSV >= thresholdSV || appState.twRegion === 'PICKUP') {
            shippingFeeInDisplay = 0;
        } else {
            shippingFeeInDisplay = isTargetMYR ? AppCalc.divide(baseShippingTWD, rate, 2) : baseShippingTWD;
        }

        const progressRatio = AppCalc.divide(totalSV, thresholdSV, 4);
        shippingPercent = Math.min(100, AppCalc.multiply(progressRatio, 100, 1));
        $("#shippingProgressText").text(`${totalSV.toLocaleString()} / 400 SV`);
    }

    $("#shippingProgressBar").css("width", `${shippingPercent}%`);

    const grandTotal = AppCalc.add(subtotalDisplay, shippingFeeInDisplay);
    const rankRatio = parseFloat($("#rankSelect").val()) || 0.20;
    const pvTw = APP_CONFIG?.ORG?.PV_RATE?.TW || 25;
    const pvMy = APP_CONFIG?.ORG?.PV_RATE?.MY || 3.5;
    const pvMultiplier = (appState.country === 'MY' || isTargetMYR) ? pvMy : pvTw;

    const baseRebateScore = AppCalc.multiply(totalSV, rankRatio, 4);
    let estimatedRebateDisplay = AppCalc.multiply(baseRebateScore, pvMultiplier, 2);

    if (appState.country === 'TW' && isTargetMYR) {
        const rawTwdRebate = AppCalc.multiply(baseRebateScore, pvTw, 2);
        estimatedRebateDisplay = AppCalc.divide(rawTwdRebate, rate, 2);
    } else if (appState.country === 'MY' && !isTargetMYR) {
        const rawMyrRebate = AppCalc.multiply(baseRebateScore, pvMy, 2);
        estimatedRebateDisplay = AppCalc.multiply(rawMyrRebate, rate, 2);
    }

    $("#totalQtyBadge").text(`${totalItemsCount} 件商品`);
    $("#summarySubtotal").text(`${currSymbol}${Math.round(subtotalDisplay).toLocaleString()}`);
    $("#summaryShipping").text(getShippingDisplayText(shippingFeeInDisplay, currSymbol));
    $("#summaryGrandTotal").text(`${currSymbol}${Math.round(grandTotal).toLocaleString()}`);
    $("#summaryTotalSv").text(`${totalSV.toLocaleString()} SV`);
    $("#summaryRebateCash").text(`${currSymbol}${Math.round(estimatedRebateDisplay).toLocaleString()}`);

    $("#stickyGrandTotal").text(`${currSymbol}${Math.round(grandTotal).toLocaleString()}`);
    $("#stickyTotalSv").text(`${totalSV.toLocaleString()} SV`);
    $("#stickyRebateCash").text(`${currSymbol}${Math.round(estimatedRebateDisplay).toLocaleString()}`);

    const svActiveThreshold = APP_CONFIG?.ORG?.SV_LINE_ACTIVE || 160;
    if (totalSV < svActiveThreshold) {
        $("#rebateSvWarning, #stickyRebateWarning").removeClass("d-none");
    } else {
        $("#rebateSvWarning, #stickyRebateWarning").addClass("d-none");
    }

    updateAllChartsData();
}

function updateCartSummaryTotalsOnly() {
    let totalItemsCount = 0;
    let totalSV = 0;
    let subtotalDisplay = 0;

    const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
    const targetCurr = appState.displayCurrency;
    const isTargetMYR = targetCurr === 'MYR';
    const currSymbol = isTargetMYR ? 'RM ' : 'NT$ ';

    Object.keys(cartState).forEach(code => {
        const qty = cartState[code];
        const product = findProductByCode(code);
        if (product && qty > 0) {
            const itemPriceOrig = product.price || 0;
            const itemCurr = product.currency || (product.region_code === 'MY' ? 'MYR' : 'TWD');
            const sv = product.sv_point || 0;

            let itemPriceInDisplay = itemPriceOrig;
            if (itemCurr === 'TWD' && targetCurr === 'MYR') {
                itemPriceInDisplay = AppCalc.divide(itemPriceOrig, rate, 2);
            } else if (itemCurr === 'MYR' && targetCurr === 'TWD') {
                itemPriceInDisplay = AppCalc.multiply(itemPriceOrig, rate, 2);
            }

            const itemTotalPrice = AppCalc.multiply(itemPriceInDisplay, qty, 2);
            const itemTotalSV = AppCalc.multiply(sv, qty, 2);

            subtotalDisplay = AppCalc.add(subtotalDisplay, itemTotalPrice);
            totalSV = AppCalc.add(totalSV, itemTotalSV);
            totalItemsCount += qty;

            const $row = $(`.cart-item-row[data-row-id="${code}"]`);
            if ($row.length) {
                $row.find('[data-field="price"]').text(`${currSymbol}${Math.round(itemTotalPrice).toLocaleString()}`);
                $row.find('[data-field="sv"]').text(`${itemTotalSV.toLocaleString()} SV`);
            }
        }
    });

    let shippingFeeInDisplay = 0;
    let shippingPercent = 0;

    if (appState.country === 'MY') {
        const subtotalMYR = isTargetMYR ? subtotalDisplay : AppCalc.divide(subtotalDisplay, rate, 2);
        const thresholdMYR = 800;
        let baseShippingMYR = 0;

        if (appState.myRegion === 'EAST') {
            baseShippingMYR = 35;
        } else if (appState.myRegion === 'WEST') {
            baseShippingMYR = 15;
        } else {
            baseShippingMYR = 0;
        }

        if (subtotalMYR >= thresholdMYR || appState.myRegion === 'PICKUP') {
            shippingFeeInDisplay = 0;
        } else {
            shippingFeeInDisplay = isTargetMYR ? baseShippingMYR : AppCalc.multiply(baseShippingMYR, rate, 2);
        }

        const progressRatio = AppCalc.divide(subtotalMYR, thresholdMYR, 4);
        shippingPercent = Math.min(100, AppCalc.multiply(progressRatio, 100, 1));
        $("#shippingProgressText").text(`${Math.round(subtotalMYR).toLocaleString()} / 800 RM`);
    } else {
        const thresholdSV = 400;
        const baseShippingTWD = appState.twRegion === 'PICKUP' ? 0 : 150;

        if (totalSV >= thresholdSV || appState.twRegion === 'PICKUP') {
            shippingFeeInDisplay = 0;
        } else {
            shippingFeeInDisplay = isTargetMYR ? AppCalc.divide(baseShippingTWD, rate, 2) : baseShippingTWD;
        }

        const progressRatio = AppCalc.divide(totalSV, thresholdSV, 4);
        shippingPercent = Math.min(100, AppCalc.multiply(progressRatio, 100, 1));
        $("#shippingProgressText").text(`${totalSV.toLocaleString()} / 400 SV`);
    }

    $("#shippingProgressBar").css("width", `${shippingPercent}%`);

    const grandTotal = AppCalc.add(subtotalDisplay, shippingFeeInDisplay);
    const rankRatio = parseFloat($("#rankSelect").val()) || 0.20;
    const pvTw = APP_CONFIG?.ORG?.PV_RATE?.TW || 25;
    const pvMy = APP_CONFIG?.ORG?.PV_RATE?.MY || 3.5;
    const pvMultiplier = (appState.country === 'MY' || isTargetMYR) ? pvMy : pvTw;

    const baseRebateScore = AppCalc.multiply(totalSV, rankRatio, 4);
    let estimatedRebateDisplay = AppCalc.multiply(baseRebateScore, pvMultiplier, 2);

    if (appState.country === 'TW' && isTargetMYR) {
        const rawTwdRebate = AppCalc.multiply(baseRebateScore, pvTw, 2);
        estimatedRebateDisplay = AppCalc.divide(rawTwdRebate, rate, 2);
    } else if (appState.country === 'MY' && !isTargetMYR) {
        const rawMyrRebate = AppCalc.multiply(baseRebateScore, pvMy, 2);
        estimatedRebateDisplay = AppCalc.multiply(rawMyrRebate, rate, 2);
    }

    $("#totalQtyBadge").text(`${totalItemsCount} 件商品`);
    $("#summarySubtotal").text(`${currSymbol}${Math.round(subtotalDisplay).toLocaleString()}`);
    $("#summaryShipping").text(getShippingDisplayText(shippingFeeInDisplay, currSymbol));
    $("#summaryGrandTotal").text(`${currSymbol}${Math.round(grandTotal).toLocaleString()}`);
    $("#summaryTotalSv").text(`${totalSV.toLocaleString()} SV`);
    $("#summaryRebateCash").text(`${currSymbol}${Math.round(estimatedRebateDisplay).toLocaleString()}`);

    $("#stickyGrandTotal").text(`${currSymbol}${Math.round(grandTotal).toLocaleString()}`);
    $("#stickyTotalSv").text(`${totalSV.toLocaleString()} SV`);
    $("#stickyRebateCash").text(`${currSymbol}${Math.round(estimatedRebateDisplay).toLocaleString()}`);

    const svActiveThreshold = APP_CONFIG?.ORG?.SV_LINE_ACTIVE || 160;
    if (totalSV < svActiveThreshold) {
        $("#rebateSvWarning, #stickyRebateWarning").removeClass("d-none");
    } else {
        $("#rebateSvWarning, #stickyRebateWarning").addClass("d-none");
    }

    updateAllChartsData();
}

// ==========================================
// 10. Chart.js 初始化與外鍵關聯動態統計 (接收實例避免死鎖)
// ==========================================
function initAllCharts() {
    bindChartControls();
    renderSubSeriesChartCards();
}

function updateAllChartsData() {
    const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
    const mainCats = appState.categoryList.map(c => getCategoryInfo(c.category_code, appState.country));
    const allTypes = appState.typeList.map(t => getTypeInfo(t.type_code, appState.country));

    let mainCatData = {};
    mainCats.forEach(c => {
        mainCatData[c.code] = { TWD: 0, MYR: 0, SV: 0 };
    });

    let subCatDataMap = {};
    let typeQtyMap = {};
    let typeMetricMap5 = {};
    allTypes.forEach(t => { 
        typeQtyMap[t.code] = 0; 
        typeMetricMap5[t.code] = 0; 
    });

    Object.keys(cartState).forEach(code => {
        const qty = cartState[code];
        const p = findProductByCode(code);
        if (p && qty > 0) {
            const priceOrig = p.price || 0;
            const itemCurr = p.currency || (p.region_code === 'MY' ? 'MYR' : 'TWD');
            const sv = p.sv_point || 0;

            let priceTWD = itemCurr === 'MYR' ? priceOrig * rate : priceOrig;
            let priceMYR = itemCurr === 'TWD' ? priceOrig / rate : priceOrig;

            let itemTWD = priceTWD * qty;
            let itemMYR = priceMYR * qty;
            let itemSV = sv * qty;

            let mainCode = p.category_code || (p.subcategory_code ? p.subcategory_code.slice(0, 2) : '01');
            if (!mainCatData[mainCode] && mainCats[0]) mainCode = mainCats[0].code;

            if (mainCatData[mainCode]) {
                mainCatData[mainCode].TWD += itemTWD;
                mainCatData[mainCode].MYR += itemMYR;
                mainCatData[mainCode].SV += itemSV;
            }

            const subCode = p.subcategory_code;
            if (subCode) {
                const subInfo = getSubcategoryInfo(subCode, appState.country);
                if (!subCatDataMap[subCode]) {
                    subCatDataMap[subCode] = {
                        code: subCode,
                        mainCode: mainCode,
                        name: subInfo.name,
                        TWD: 0, MYR: 0, SV: 0
                    };
                }
                subCatDataMap[subCode].TWD += itemTWD;
                subCatDataMap[subCode].MYR += itemMYR;
                subCatDataMap[subCode].SV += itemSV;
            }

            const typeCode = p.type_code;
            if (typeQtyMap[typeCode] !== undefined) {
                typeQtyMap[typeCode] += qty;
                typeMetricMap5[typeCode] += (chart5Metric === 'SV' ? itemSV : (chart5Metric === 'MYR' ? itemMYR : itemTWD));
            }
        }
    });

    const getUnitString = (metric) => metric === 'SV' ? 'SV' : (metric === 'MYR' ? 'RM' : 'NT$');

    // 圖表 1：主系列佔比
    const chart1Data = mainCats.map(c => mainCatData[c.code] ? mainCatData[c.code][chart1Metric] : 0);
    const chart1Total = chart1Data.reduce((a, b) => a + b, 0);
    const chart1Unit = getUnitString(chart1Metric);

    chartMainCategoryPieInstance = AppChart.render('chartMainCategoryPie', AppChart.createDoughnut({
        labels: mainCats.map(c => `${c.code} ${c.name}`),
        data: chart1Data,
        colors: ['#38bdf8', '#fb923c', '#34d399', '#f43f5e', '#a855f7', '#facc15', '#22d3ee'],
        unit: chart1Unit,
        centerKpi: {
            label: `選購${chart1Metric}總量`,
            value: AppChart.formatValue(Math.round(chart1Total), { unit: chart1Unit })
        }
    }));

    // 圖表 2：各系列採購資料
    const chartBarUnit = getUnitString(chartBarMetric);
    chartSeriesCombinedBarInstance = AppChart.render('chartSeriesCombinedBar', AppChart.createBar({
        labels: mainCats.map(c => `${c.code} ${c.name}`),
        data: mainCats.map(c => mainCatData[c.code] ? Math.round(mainCatData[c.code][chartBarMetric]) : 0),
        datasetLabel: `採購數值 (${chartBarMetric})`,
        colors: '#38bdf8',
        isHorizontal: false,
        unit: chartBarUnit
    }));

    // 圖表 3：型態訂購數量統計
    chartTypeQtyInstance = AppChart.render('chartTypeQty', AppChart.createBar({
        labels: allTypes.map(t => t.name),
        data: allTypes.map(t => typeQtyMap[t.code] || 0),
        datasetLabel: '訂購數量',
        colors: '#34d399',
        isHorizontal: false,
        unit: '件',
        yStepInteger: true
    }));

    // 圖表 4：單品採購 Top 5 (品名 Fallback 機制修復)
    let topList = [];
    Object.keys(cartState).forEach(code => {
        const qty = cartState[code];
        const p = findProductByCode(code);
        if (p && qty > 0) {
            const priceOrig = p.price || 0;
            const itemCurr = p.currency || (p.region_code === 'MY' ? 'MYR' : 'TWD');
            const sv = p.sv_point || 0;

            let val = 0;
            if (chart4Metric === 'SV') val = sv * qty;
            else if (chart4Metric === 'MYR') val = (itemCurr === 'TWD' ? priceOrig / rate : priceOrig) * qty;
            else val = (itemCurr === 'MYR' ? priceOrig * rate : priceOrig) * qty;

            topList.push({ name: p.short_name || p.name, val: Math.round(val) });
        }
    });
    topList.sort((a, b) => b.val - a.val);
    const top5 = topList.slice(0, 5);
    const chart4Unit = getUnitString(chart4Metric);

    chartTopItemsInstance = AppChart.render('chartTopItems', AppChart.createBar({
        labels: top5.map(i => i.name),
        data: top5.map(i => i.val),
        datasetLabel: `採購數值 (${chart4Metric})`,
        colors: '#fbbf24',
        isHorizontal: true,
        unit: chart4Unit
    }));

    // 圖表 5：型態貢獻雷達圖
    const chart5Unit = getUnitString(chart5Metric);
    chartTypeSvRadarInstance = AppChart.render('chartTypeSvRadar', AppChart.createRadar({
        labels: allTypes.map(t => t.name),
        datasets: [{
            label: `貢獻度 (${chart5Metric})`,
            data: allTypes.map(t => Math.round(typeMetricMap5[t.code] || 0)),
            color: '#f43f5e',
            fill: true
        }],
        unit: chart5Unit
    }));

    // 彈窗子圖表：各主系列之次系列分佈
    mainCats.forEach(cat => {
        const canvasId = `chartSub_${cat.code}`;
        const subList = Object.values(subCatDataMap)
            .filter(s => s.mainCode === cat.code && s[chart1Metric] > 0)
            .sort((a, b) => a.code.localeCompare(b.code));

        AppChart.render(canvasId, AppChart.createDoughnut({
            labels: subList.length ? subList.map(s => `${s.code} ${s.name}`) : ['無選購項目'],
            data: subList.length ? subList.map(s => Math.round(s[chart1Metric])) : [0],
            colors: subList.length ? ['#38bdf8', '#fb923c', '#34d399', '#f43f5e', '#a855f7'] : ['#334155'],
            unit: chart1Unit
        }));
    });
}

function bindChartControls() {
    $('#btnGroupShowData button').off('click').on('click', function () {
        $('#btnGroupShowData button').removeClass('active');
        $(this).addClass('active');
    });

    $('.chart1-metric-btn').off('click').on('click', function () {
        $('.chart1-metric-btn').removeClass('active');
        $(this).addClass('active');
        chart1Metric = $(this).data('metric');
        updateCartSummary();
    });

    $('.chartBar-metric-btn').off('click').on('click', function () {
        $('.chartBar-metric-btn').removeClass('active');
        $(this).addClass('active');
        chartBarMetric = $(this).data('metric');
        updateCartSummary();
    });

    $('.chart4-metric-btn').off('click').on('click', function () {
        $('.chart4-metric-btn').removeClass('active');
        $(this).addClass('active');
        chart4Metric = $(this).data('metric');
        updateCartSummary();
    });

    $('.chart5-metric-btn').off('click').on('click', function () {
        $('.chart5-metric-btn').removeClass('active');
        $(this).addClass('active');
        chart5Metric = $(this).data('metric');
        updateCartSummary();
    });

    $('#btnPrintAnalytics').off('click').on('click', function () {
        exportAnalyticsReport();
    });

    $('#btnOpenSubSeriesModal').off('click').on('click', function () {
        const modalElem = document.getElementById('modalSubSeriesCharts');
        if (modalElem) {
            const bsModal = bootstrap.Modal.getOrCreateInstance(modalElem);
            bsModal.show();
        }
    });

    $('#modalSubSeriesCharts').off('shown.bs.modal').on('shown.bs.modal', function () {
        updateCartSummary();
    });
}

function renderSubSeriesChartCards() {
    const $container = $('#subSeriesChartsContainer');
    if (!$container.length) return;
    $container.empty();

    const mainCats = appState.categoryList.map(c => getCategoryInfo(c.category_code, appState.country));
    if (!mainCats || mainCats.length === 0) return;

    mainCats.forEach(cat => {
        const canvasId = `chartSub_${cat.code}`;
        const html = `
            <div class="col-12 col-md-6 mb-3">
                <div class="p-3 rounded bg-dark-subtle border border-secondary border-opacity-50 h-100">
                    <div class="fw-bold mb-2" style="color: ${cat.color};">
                        <i class="${cat.icon} me-1"></i> ${cat.code} ${cat.name}
                    </div>
                    <div style="height: 180px; position: relative;">
                        <canvas id="${canvasId}"></canvas>
                    </div>
                </div>
            </div>
        `;
        $container.append(html);
    });
}

// ==========================================
// 11. Excel 匯出與 PDF 列印模組 (變數與動態 PV 修復)
// ==========================================
function getOrderSettingsSummary() {
    const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
    const currencyText = $("#displayCurrencySelect option:selected").text().trim() || appState.displayCurrency;
    const exchangeRateText = `1 MYR = ${rate.toFixed(2)} TWD`;
    const isMY = appState.country === 'MY';
    const shippingRegionLabel = isMY ? '馬來西亞運費' : '台灣運費';
    const checkedRegionId = isMY
        ? $('input[name="myRegion"]:checked').attr('id')
        : $('input[name="twRegion"]:checked').attr('id');
    const shippingRegionText = checkedRegionId ? $(`label[for="${checkedRegionId}"]`).text().trim() : '-';
    const rankText = $("#rankSelect option:selected").text().trim() || '-';

    return {
        currencyText,
        exchangeRateText,
        shippingRegionLabel,
        shippingRegionText,
        rankText
    };
}

function getShippingDisplayText(shippingFee, currSymbol) {
    if (shippingFee > 0) {
        return `${currSymbol}${Math.round(shippingFee).toLocaleString()}`;
    }
    const isPickup = appState.country === 'MY'
        ? appState.myRegion === 'PICKUP'
        : appState.twRegion === 'PICKUP';
    return isPickup ? "-" : "免運費";
}

function exportOrderToExcel() {
    const selectedKeys = Object.keys(cartState);
    if (selectedKeys.length === 0) {
        AppToast.warning("請先選擇至少一項商品後再下載 Excel！");
        return;
    }

    const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
    const targetCurr = appState.displayCurrency;
    const isTargetMYR = targetCurr === 'MYR';
    const settings = getOrderSettingsSummary();

    let excelData = [];
    excelData.push(["結算幣別", settings.currencyText, "", "匯率", settings.exchangeRateText]);
    excelData.push([settings.shippingRegionLabel, settings.shippingRegionText, "", "回饋職級", settings.rankText]);
    excelData.push([]);
    excelData.push(["產品編號", "產品名稱", "主系列", "次系列", "型態", "規格", `單價(${targetCurr})`, "單項SV", "數量", `小計金額(${targetCurr})`, "小計SV"]);

    let subtotal = 0;
    let totalSV = 0;

    selectedKeys.forEach(code => {
        const qty = cartState[code];
        const p = findProductByCode(code);
        if (p && qty > 0) {
            const itemPriceOrig = p.price || 0;
            const itemCurr = p.currency || (p.region_code === 'MY' ? 'MYR' : 'TWD');
            const sv = p.sv_point || 0;

            let priceInDisplay = itemPriceOrig;
            if (itemCurr === 'TWD' && targetCurr === 'MYR') {
                priceInDisplay = AppCalc.divide(itemPriceOrig, rate, 2);
            } else if (itemCurr === 'MYR' && targetCurr === 'TWD') {
                priceInDisplay = AppCalc.multiply(itemPriceOrig, rate, 2);
            }

            const itemPrice = AppCalc.multiply(priceInDisplay, qty, 2);
            const itemSv = AppCalc.multiply(sv, qty, 2);
            subtotal = AppCalc.add(subtotal, itemPrice);
            totalSV = AppCalc.add(totalSV, itemSv);

            const catInfo = getCategoryInfo(p.category_code, appState.country);
            const subInfo = getSubcategoryInfo(p.subcategory_code, appState.country);
            const typeInfo = getTypeInfo(p.type_code, appState.country);

            // 正確引用局部變數 itemPrice 與 itemSv (修復 Bug 1)
            excelData.push([
                p.product_code,
                p.name,
                catInfo.name,
                subInfo.name,
                typeInfo.name,
                p.package_spec || '-',
                Math.round(priceInDisplay),
                sv,
                qty,
                Math.round(itemPrice),
                itemSv
            ]);
        }
    });

    let shipping = 0;
    if (appState.country === 'MY') {
        const subtotalMYR = isTargetMYR ? subtotal : AppCalc.divide(subtotal, rate, 2);
        if (subtotalMYR < 800 && appState.myRegion !== 'PICKUP') {
            const baseMYR = appState.myRegion === 'EAST' ? 35 : 15;
            shipping = isTargetMYR ? baseMYR : AppCalc.multiply(baseMYR, rate, 2);
        }
    } else {
        if (totalSV < 400 && appState.twRegion !== 'PICKUP') {
            shipping = isTargetMYR ? AppCalc.divide(150, rate, 2) : 150;
        }
    }

    const grandTotal = AppCalc.add(subtotal, shipping);
    const rankRatio = parseFloat($("#rankSelect").val()) || 0.20;
    
    // 動態讀取全域 PV 係數 (修復 Bug 5)
    const pvTw = APP_CONFIG?.ORG?.PV_RATE?.TW || 25;
    const pvMy = APP_CONFIG?.ORG?.PV_RATE?.MY || 3.5;
    const pvMultiplier = (appState.country === 'MY' || isTargetMYR) ? pvMy : pvTw;

    const baseRebateScore = AppCalc.multiply(totalSV, rankRatio, 4);
    let rebate = AppCalc.multiply(baseRebateScore, pvMultiplier, 2);

    if (appState.country === 'TW' && isTargetMYR) {
        const rawTwdRebate = AppCalc.multiply(baseRebateScore, pvTw, 2);
        rebate = AppCalc.divide(rawTwdRebate, rate, 2);
    } else if (appState.country === 'MY' && !isTargetMYR) {
        const rawMyrRebate = AppCalc.multiply(baseRebateScore, pvMy, 2);
        rebate = AppCalc.multiply(rawMyrRebate, rate, 2);
    }

    excelData.push([]);
    excelData.push(["", "", "", "", "", "", "", "", "產品金額小計：", Math.round(subtotal), totalSV]);
    excelData.push(["", "", "", "", "", "", "", "", "物流運費：", Math.round(shipping), ""]);
    excelData.push(["", "", "", "", "", "", "", "", "應付總金額：", Math.round(grandTotal), ""]);
    excelData.push(["", "", "", "", "", "", "", "", "預估現金回饋：", Math.round(rebate), ""]);

    const svActiveLine = APP_CONFIG?.ORG?.SV_LINE_ACTIVE || 160;
    if (totalSV < svActiveLine) {
        excelData.push(["", "", "", "", "", "", "", "", "※ 備註：", `當月累積須達 ${svActiveLine} SV 方可領取階差獎金`, ""]);
    }

    const ws = XLSX.utils.aoa_to_sheet(excelData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "訂購試算明細");

    XLSX.writeFile(wb, `葡眾團隊訂購試算單_${AppDate.toClean8(new Date())}.xlsx`);
    AppToast.success("訂購試算 Excel 檔案下載成功！");
}

function exportOrderToPDF() {
    const selectedKeys = Object.keys(cartState);
    if (selectedKeys.length === 0) {
        AppToast.warning("請先選擇至少一項商品後再進行列印 / 匯出！");
        return;
    }

    const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
    const targetCurr = appState.displayCurrency;
    const isTargetMYR = targetCurr === 'MYR';
    const currSymbol = isTargetMYR ? 'RM ' : 'NT$ ';

    let subtotal = 0;
    let totalSV = 0;
    let itemsList = [];

    selectedKeys.forEach(code => {
        const qty = cartState[code];
        const p = findProductByCode(code);
        if (p && qty > 0) {
            const itemPriceOrig = p.price || 0;
            const itemCurr = p.currency || (p.region_code === 'MY' ? 'MYR' : 'TWD');
            const sv = p.sv_point || 0;

            let priceInDisplay = itemPriceOrig;
            if (itemCurr === 'TWD' && targetCurr === 'MYR') {
                priceInDisplay = AppCalc.divide(itemPriceOrig, rate, 2);
            } else if (itemCurr === 'MYR' && targetCurr === 'TWD') {
                priceInDisplay = AppCalc.multiply(itemPriceOrig, rate, 2);
            }

            const itemPrice = AppCalc.multiply(priceInDisplay, qty, 2);
            const itemSv = AppCalc.multiply(sv, qty, 2);
            subtotal = AppCalc.add(subtotal, itemPrice);
            totalSV = AppCalc.add(totalSV, itemSv);

            itemsList.push({
                code: p.product_code,
                name: p.name,
                qty: qty,
                price: itemPrice,
                sv: itemSv
            });
        }
    });

    let shipping = 0;
    if (appState.country === 'MY') {
        const subtotalMYR = isTargetMYR ? subtotal : AppCalc.divide(subtotal, rate, 2);
        if (subtotalMYR < 800 && appState.myRegion !== 'PICKUP') {
            const baseMYR = appState.myRegion === 'EAST' ? 35 : 15;
            shipping = isTargetMYR ? baseMYR : AppCalc.multiply(baseMYR, rate, 2);
        }
    } else {
        if (totalSV < 400 && appState.twRegion !== 'PICKUP') {
            shipping = isTargetMYR ? AppCalc.divide(150, rate, 2) : 150;
        }
    }

    const grandTotal = AppCalc.add(subtotal, shipping);
    const rankRatio = parseFloat($("#rankSelect").val()) || 0.20;
    const pvTw = APP_CONFIG?.ORG?.PV_RATE?.TW || 25;
    const pvMy = APP_CONFIG?.ORG?.PV_RATE?.MY || 3.5;
    const pvMultiplier = (appState.country === 'MY' || isTargetMYR) ? pvMy : pvTw;

    const baseRebateScore = AppCalc.multiply(totalSV, rankRatio, 4);
    let rebate = AppCalc.multiply(baseRebateScore, pvMultiplier, 2);

    if (appState.country === 'TW' && isTargetMYR) {
        const rawTwdRebate = AppCalc.multiply(baseRebateScore, pvTw, 2);
        rebate = AppCalc.divide(rawTwdRebate, rate, 2);
    } else if (appState.country === 'MY' && !isTargetMYR) {
        const rawMyrRebate = AppCalc.multiply(baseRebateScore, pvMy, 2);
        rebate = AppCalc.multiply(rawMyrRebate, rate, 2);
    }

    if (typeof printOrderReceipt === 'function') {
        printOrderReceipt({
            items: itemsList,
            subtotal: subtotal,
            shipping: shipping,
            shippingText: getShippingDisplayText(shipping, currSymbol),
            grandTotal: grandTotal,
            totalSV: totalSV,
            rebate: rebate,
            currencySymbol: currSymbol,
            settings: getOrderSettingsSummary(),
            dateStr: AppDate.toClean8(new Date())
        });
    } else {
        AppToast.error("未找到 order-printer.js 列印模組！");
    }
}

// ==========================================
// 12. 戰情資料報表列印 (防禦型 Canvas 萃取)
// ==========================================
function exportAnalyticsReport() {
    const $btn =$('#btnPrintAnalytics');
    const originalHtml = $btn.html();

    $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i> 報表產生中...');

    setTimeout(() => {
        try {
            const rate = appState.exchangeRate > 0 ? appState.exchangeRate : 8.0;
            const mainCats = appState.categoryList.map(c => getCategoryInfo(c.category_code, appState.country));
            const allTypes = appState.typeList.map(t => getTypeInfo(t.type_code, appState.country));
            const showDataLabels = $('#btnGroupShowData button.active').data('value') === true;

            let mainCatData = {};
            mainCats.forEach(c => { mainCatData[c.code] = { TWD: 0, MYR: 0, SV: 0 }; });

            let typeQtyMap = {};
            let typeMetricMap5 = {};
            allTypes.forEach(t => { typeQtyMap[t.code] = 0; typeMetricMap5[t.code] = 0; });

            let totalChart1Val = 0;

            Object.keys(cartState).forEach(code => {
                const qty = cartState[code];
                const p = findProductByCode(code);
                if (p && qty > 0) {
                    const priceOrig = p.price || 0;
                    const itemCurr = p.currency || (p.region_code === 'MY' ? 'MYR' : 'TWD');
                    const sv = p.sv_point || 0;

                    let priceTWD = itemCurr === 'MYR' ? priceOrig * rate : priceOrig;
                    let priceMYR = itemCurr === 'TWD' ? priceOrig / rate : priceOrig;

                    let itemTWD = priceTWD * qty;
                    let itemMYR = priceMYR * qty;
                    let itemSV = sv * qty;

                    let mainCode = p.category_code || (p.subcategory_code ? p.subcategory_code.slice(0, 2) : '01');
                    if (!mainCatData[mainCode] && mainCats[0]) mainCode = mainCats[0].code;

                    if (mainCatData[mainCode]) {
                        mainCatData[mainCode].TWD += itemTWD;
                        mainCatData[mainCode].MYR += itemMYR;
                        mainCatData[mainCode].SV += itemSV;
                    }

                    const typeCode = p.type_code;
                    if (typeQtyMap[typeCode] !== undefined) {
                        typeQtyMap[typeCode] += qty;
                        typeMetricMap5[typeCode] += (chart5Metric === 'SV' ? itemSV : (chart5Metric === 'MYR' ? itemMYR : itemTWD));
                    }
                }
            });

            mainCats.forEach(c => {
                totalChart1Val += mainCatData[c.code][chart1Metric];
            });

            const chart1Rows = mainCats.map(c => {
                const val = mainCatData[c.code][chart1Metric];
                const pct = totalChart1Val > 0 ? ((val / totalChart1Val) * 100).toFixed(1) : '0.0';
                return { name: `${c.code} ${c.name}`, val: Math.round(val), pct: pct };
            });

            let topList = [];
            Object.keys(cartState).forEach(code => {
                const qty = cartState[code];
                const p = findProductByCode(code);
                if (p && qty > 0) {
                    const priceOrig = p.price || 0;
                    const itemCurr = p.currency || (p.region_code === 'MY' ? 'MYR' : 'TWD');
                    const sv = p.sv_point || 0;

                    let val = 0;
                    if (chart4Metric === 'SV') val = sv * qty;
                    else if (chart4Metric === 'MYR') val = (itemCurr === 'TWD' ? priceOrig / rate : priceOrig) * qty;
                    else val = (itemCurr === 'MYR' ? priceOrig * rate : priceOrig) * qty;

                    topList.push({ name: p.name, val: Math.round(val) });
                }
            });
            topList.sort((a, b) => b.val - a.val);
            const top5List = topList.slice(0, 5);

            const generatePrintChartImg = (sourceChart, chartType, metricUnit = '', showData = true) => {
                if (!sourceChart || !sourceChart.canvas) return '';

                const srcCanvas = sourceChart.canvas;
                if (srcCanvas.width === 0 || srcCanvas.height === 0) return '';

                const tempCanvas = document.createElement('canvas');
                tempCanvas.width = srcCanvas.width;
                tempCanvas.height = srcCanvas.height;
                const ctx = tempCanvas.getContext('2d');

                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
                ctx.drawImage(srcCanvas, 0, 0);

                if (showData) {
                    ctx.save();
                    ctx.font = 'bold 12px sans-serif';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';

                    sourceChart.data.datasets.forEach((dataset, datasetIndex) => {
                        const meta = sourceChart.getDatasetMeta(datasetIndex);
                        if (!meta || meta.hidden) return;

                        const total = dataset.data.reduce((a, b) => a + (Number(b) || 0), 0);

                        meta.data.forEach((element, index) => {
                            const val = dataset.data[index];
                            if (val === undefined || val === null || val === 0) return;

                            const formattedVal = Math.round(val).toLocaleString();
                            const pct = total > 0 ? ((val / total) * 100).toFixed(1) + '%' : '';

                            if (chartType === 'pie' || chartType === 'doughnut') {
                                const { x, y, startAngle, endAngle, innerRadius, outerRadius } = element;
                                const midAngle = startAngle + (endAngle - startAngle) / 2;
                                const radius = (innerRadius !== undefined && outerRadius !== undefined)
                                    ? innerRadius + (outerRadius - innerRadius) * 0.55
                                    : (element.outerRadius || 80) * 0.55;
                                const labelX = x + Math.cos(midAngle) * radius;
                                const labelY = y + Math.sin(midAngle) * radius;

                                ctx.fillStyle = '#ffffff';
                                ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
                                ctx.shadowBlur = 4;
                                ctx.fillText(`${formattedVal}`, labelX, labelY - 7);
                                ctx.fillText(`(${pct})`, labelX, labelY + 7);
                            } else if (chartType === 'bar') {
                                const { x, y } = element;
                                ctx.fillStyle = '#0f172a';
                                ctx.shadowBlur = 0;
                                if (meta.indexAxis === 'y') {
                                    ctx.textAlign = 'left';
                                    ctx.fillText(` ${formattedVal} ${metricUnit}`, x + 5, y);
                                } else {
                                    ctx.textAlign = 'center';
                                    ctx.fillText(`${formattedVal}`, x, y - 10);
                                }
                            } else if (chartType === 'radar') {
                                const { x, y } = element;
                                ctx.fillStyle = '#0f172a';
                                ctx.shadowBlur = 0;
                                ctx.fillText(`${formattedVal}`, x, y - 10);
                            }
                        });
                    });
                    ctx.restore();
                }

                return tempCanvas.toDataURL('image/png');
            };

            const reportData = {
                dateStr: AppDate.toDisplay(new Date()),
                chart1: {
                    metric: chart1Metric,
                    img: generatePrintChartImg(chartMainCategoryPieInstance, 'pie', chart1Metric, showDataLabels),
                    rows: chart1Rows,
                    total: Math.round(totalChart1Val)
                },
                chart2: {
                    metric: chartBarMetric,
                    img: generatePrintChartImg(chartSeriesCombinedBarInstance, 'bar', chartBarMetric, showDataLabels)
                },
                chart3: {
                    img: generatePrintChartImg(chartTypeQtyInstance, 'bar', '件', showDataLabels),
                    rows: allTypes.map(t => ({ name: t.name, qty: typeQtyMap[t.code] }))
                },
                chart4: {
                    metric: chart4Metric,
                    img: generatePrintChartImg(chartTopItemsInstance, 'bar', chart4Metric, showDataLabels),
                    rows: top5List
                },
                chart5: {
                    metric: chart5Metric,
                    img: generatePrintChartImg(chartTypeSvRadarInstance, 'radar', chart5Metric, showDataLabels),
                    rows: allTypes.map(t => ({ name: t.name, val: Math.round(typeMetricMap5[t.code]) }))
                }
            };

            if (typeof printAnalyticsReport === 'function') {
                printAnalyticsReport(reportData);
            } else {
                AppToast.error("未找到 printAnalyticsReport 列印模組！");
            }
        } catch (err) {
            console.error("產生戰報時發生錯誤:", err);
            AppToast.error("產生戰報失敗");
        } finally {
            $btn.prop('disabled', false).html(originalHtml);
        }
    }, 50);
}

// ==========================================
// 13. iframe 視窗動態追蹤與定位引擎
// ==========================================
function setupIframeFloatingPositionEngine() {
    function updatePosition() {
        try {
            const isInsideIframe = (window.self !== window.top);
            const isDesktop = window.innerWidth >= 1200;

            if (isInsideIframe) {
                const parentWin = window.parent;
                const frameEl = window.frameElement;
                if (!parentWin || !frameEl) return;

                const parentScrollY = parentWin.scrollY || parentWin.pageYOffset || 0;
                const parentInnerHeight = parentWin.innerHeight || document.documentElement.clientHeight;
                
                const frameRect = frameEl.getBoundingClientRect();
                const iframeTopInParent = frameRect.top + parentScrollY;
                const iframeHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);

                const $cart =$('.cart-summary-card');
                if ($cart.length && isDesktop) {
                    const cartHeight = $cart.outerHeight() || 400;
                    const viewportTopInIframe = parentScrollY - iframeTopInParent;
                    
                    let targetTop = viewportTopInIframe + 70;
                    const offset = $('#analyticsSection').offset();
                    const absoluteTop = offset ? offset.top : iframeHeight;

                    const maxAllowedTop = absoluteTop - cartHeight - 50;
                    targetTop = Math.max(0, Math.min(targetTop, maxAllowedTop));

                    $cart.css({
                        'position': 'relative',
                        'top': targetTop + 'px'
                    });
                } else if ($cart.length && !isDesktop) {$cart.css({ 'position': '', 'top': '' });
                }

                const $bar =$('#floatingIslandBar');
                if ($bar.length && !$bar.hasClass('is-hidden')) {
                    const barHeight = $bar.outerHeight() || 65;
                    const viewportBottomInIframe = (parentScrollY + parentInnerHeight) - iframeTopInParent;

                    let targetTop = viewportBottomInIframe - barHeight - 20;
                    const maxAllowedTop = iframeHeight - barHeight - 20;
                    targetTop = Math.max(20, Math.min(targetTop, maxAllowedTop));

                    $bar.css({
                        'position': 'absolute',
                        'top': targetTop + 'px',
                        'bottom': 'auto',
                        'transform': 'translateX(-50%)'
                    });
                }

                const $wakeBtn =$('#btnShowFloatingBar');
                if ($wakeBtn.length) {
                    const btnHeight = $wakeBtn.outerHeight() || 40;
                    const viewportBottomInIframe = (parentScrollY + parentInnerHeight) - iframeTopInParent;

                    let btnTargetTop = viewportBottomInIframe - btnHeight - 25;
                    const maxAllowedBtnTop = iframeHeight - btnHeight - 20;
                    btnTargetTop = Math.max(25, Math.min(btnTargetTop, maxAllowedBtnTop));

                    $wakeBtn.css({
                        'position': 'absolute',
                        'top': btnTargetTop + 'px',
                        'bottom': 'auto',
                        'left': '25px',
                        'right': 'auto'
                    });
                }
            }
        } catch (e) {
            console.warn("Cross-origin iframe tracking notice:", e);
        }
    }

    try {
        if (window.self !== window.top && window.parent) {
            window.parent.addEventListener('scroll', updatePosition, { passive: true });
            window.parent.addEventListener('resize', updatePosition, { passive: true });
        }
    } catch (e) {}

    window.addEventListener('scroll', updatePosition, { passive: true });
    window.addEventListener('resize', updatePosition, { passive: true });

    updatePosition();
    setTimeout(updatePosition, 300);
    setTimeout(updatePosition, 800);
}

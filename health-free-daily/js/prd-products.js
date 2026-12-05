// ==========================================
// 1. Google 雲端硬碟試算表設定與核心轉接器
// ==========================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const SHEET_NAMES = {
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    CATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES,
    SUBCATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.SUBCATEGORIES,
    TYPES: APP_CONFIG.SHEET_NAMES.PRD.TYPES
};

// ==========================================
// 2. 系統狀態管理
// ==========================================
let appState = {
    country: 'TW',
    mainSeries: 'ALL',      // category_code
    subSeries: 'ALL',       // subcategory_code
    productType: 'ALL',     // type_code
    searchKeyword: '',
    viewMode: 'card',       // 'card' | 'table'
    products: { TW: [], MY: [] },
    categories: {},         // category_code -> Category Object
    subcategories: {},      // subcategory_code -> Subcategory Object
    types: {},              // type_code -> Type Object
    categoryList: [],
    subcategoryList: [],
    typeList: []
};

let isInitialized = false;
let dataTableInstance = null;

// ==========================================
// 3. 頁面初始化生命週期
// ==========================================
window.addEventListener('AppReady', async () => {
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    restoreFiltersFromUrl();
    bindEvents();

    if (SPREADSHEET_ID) {
        await fetchGoogleSheetsData();
    } else {
        AppToast.error("未設定 Google 試算表 ID，無法讀取產品資料！");
    }
}

function restoreFiltersFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const region = (params.get('region') || '').toUpperCase();
    if (region === 'TW' || region === 'MY') {
        appState.country = region;
        $('#countrySelect').val(region);
    }

    const main = params.get('main');
    if (main) appState.mainSeries = main;

    const sub = params.get('sub');
    if (sub && appState.mainSeries !== 'ALL') appState.subSeries = sub;

    const type = params.get('type');
    if (type) appState.productType = type;

    const q = params.get('q');
    if (q) {
        appState.searchKeyword = q.trim().toLowerCase();
        $('#searchInput').val(q);
    }

    const view = (params.get('view') || '').toLowerCase();
    if (view === 'table' || view === 'list') {
        appState.viewMode = 'table';
    } else if (view === 'card') {
        appState.viewMode = 'card';
    }
    applyViewModeUI();
}

function applyViewModeUI() {
    if (appState.viewMode === 'table') {
        $('#btn-view-card').removeClass('active');
        $('#btn-view-table').addClass('active');
        $('#productGrid').addClass('d-none');
        $('#productTableCard').removeClass('d-none');
    } else {
        $('#btn-view-table').removeClass('active');
        $('#btn-view-card').addClass('active');
        $('#productGrid').removeClass('d-none');
        $('#productTableCard').addClass('d-none');
    }
}

function syncFiltersToUrl() {
    const params = new URLSearchParams();
    if (appState.country !== 'TW') params.set('region', appState.country);
    if (appState.mainSeries !== 'ALL') params.set('main', appState.mainSeries);
    if (appState.subSeries !== 'ALL') params.set('sub', appState.subSeries);
    if (appState.productType !== 'ALL') params.set('type', appState.productType);
    if (appState.viewMode !== 'card') params.set('view', appState.viewMode);

    const rawSearch = ($('#searchInput').val() || '').trim();
    if (rawSearch) params.set('q', rawSearch);

    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', newUrl);
}

// ==========================================
// 4. 解析 Google Sheets 數據 (依 Schema 索引順序讀取)
// ==========================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');

    try {
        const [productsData, mainCategoriesData, subcategoriesData, productTypesData] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.CATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.SUBCATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TYPES)
        ]);

        // 1. 解析產品主系列 (0:category_code, 1:name_zh, 2:name_en, 3:icon_class, 4:text_color, 5:bg_color, 6:sort_order, 7:is_valid)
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

        // 2. 解析產品次系列 (0:subcategory_code, 1:category_code, 2:name_zh, 3:name_en, 4:icon_class, 5:text_color, 6:bg_color, 7:sort_order, 8:is_valid)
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

        // 3. 解析產品型態 (0:type_code, 1:name_zh, 2:name_en, 3:icon_class, 4:text_color, 5:bg_color, 6:sort_order, 7:is_valid)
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
        appState.products.TW = [];
        appState.products.MY = [];
        let totalValidProducts = 0;

        (productsData || []).forEach(row => {
            const productCode = getVal(row, 0);
            const isValid = getVal(row, 23, 'Y');
            const launchDate = getVal(row, 24);
            const discontinueDate = getVal(row, 25);
            const status = getProductStatus(launchDate, discontinueDate);

            if (productCode && isValid !== 'N' && status !== 'DISCONTINUED') {
                let regionCode = getVal(row, 1, 'TW').toUpperCase();
                if (regionCode !== 'TW' && regionCode !== 'MY') {
                    regionCode = productCode.startsWith('MY') ? 'MY' : 'TW';
                }

                appState.products[regionCode].push({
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
                totalValidProducts++;
            }
        });

        updateSeriesDropdowns();
        renderTypeFilterButtons();
        renderProducts();
        AppToast.success(`產品目錄同步完成 (共 ${totalValidProducts} 筆商品)`);
    } catch (err) {
        console.error('無法連線 Google 試算表:', err);
        AppDialog.alert("無法載入產品資料，請確認網路連線或試算表讀取權限！", {
            title: "連線失敗",
            icon: "fa-solid fa-circle-exclamation text-danger"
        });
    } finally {
        AppLoading.hide();
    }
}

// 依據上市日期與下市日期判定狀態：'COMING_SOON' (即將上市)、'ACTIVE' (販售中)、'DISCONTINUED' (已下市)
function getProductStatus(launchDateVal, discontinueDateVal) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTs = today.getTime();

    const lTs = AppDate.toTimestamp(launchDateVal);
    const dTs = AppDate.toTimestamp(discontinueDateVal);

    if (lTs > 0 && lTs > todayTs) return 'COMING_SOON';
    if (dTs > 0 && dTs <= todayTs) return 'DISCONTINUED';
    return 'ACTIVE';
}

// ==========================================
// 5. 外鍵名稱與樣式關聯 (中文版一律顯示中文)
// ==========================================
function getCategoryInfo(categoryCode) {
    const cat = appState.categories[categoryCode];
    if (cat) {
        const name = cat.name_zh || cat.name_en || categoryCode;
        return {
            code: cat.category_code,
            name: name,
            icon: cat.icon_class || 'fa-solid fa-layer-group',
            color: cat.text_color || '#38bdf8',
            bg: cat.bg_color || 'rgba(10, 25, 19, 0.88)'
        };
    }
    return {
        code: categoryCode || 'OTHER',
        name: categoryCode || '其他系列',
        icon: 'fa-solid fa-layer-group',
        color: '#38bdf8',
        bg: 'rgba(10, 25, 19, 0.88)'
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
            icon: sub.icon_class || 'fa-solid fa-tag',
            color: sub.text_color || '#52b788',
            bg: sub.bg_color || 'rgba(10, 25, 19, 0.88)'
        };
    }
    return {
        code: subcategoryCode || 'OTHER',
        category_code: '',
        name: subcategoryCode || '一般系列',
        icon: 'fa-solid fa-tag',
        color: '#52b788',
        bg: 'rgba(10, 25, 19, 0.88)'
    };
}

function getTypeInfo(typeCode) {
    const typeObj = appState.types[typeCode];
    if (typeObj) {
        const name = typeObj.name_zh || typeObj.name_en || typeCode;
        return {
            code: typeObj.type_code,
            name: name,
            icon: typeObj.icon_class || 'fa-solid fa-box',
            color: typeObj.text_color || '#34d399',
            bg: typeObj.bg_color || 'rgba(10, 25, 19, 0.88)'
        };
    }
    return {
        code: typeCode || 'OTHER',
        name: typeCode || '一般型態',
        icon: 'fa-solid fa-box',
        color: '#34d399',
        bg: 'rgba(10, 25, 19, 0.88)'
    };
}

// ==========================================
// 6. 篩選控制與選單維護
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
    const $subSelect =$('#subSeriesSelect');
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
        <div class="col col-12">
            <button class="filter-pill-btn w-100 ${appState.productType === 'ALL' ? 'active' : ''}" data-type="ALL">
                <i class="fa-solid fa-border-all me-1"></i>全部
            </button>
        </div>
    `;

    appState.typeList.forEach(t => {
        const typeInfo = getTypeInfo(t.type_code, appState.country);
        const isActive = appState.productType === t.type_code ? 'active' : '';
        html += `
            <div class="col">
                <button class="filter-pill-btn w-100 ${isActive}" data-type="${t.type_code}">
                    <i class="${typeInfo.icon} me-1"></i>${typeInfo.name}
                </button>
            </div>
        `;
    });

    const $container =$('#typeFilterContainer');
    if ($container.length > 0) {$container.html(html);
    }
}

// ==========================================
// 7. UI 事件綁定
// ==========================================
function bindEvents() {
    $('#countrySelect').on('change', function () {
        appState.country = $(this).val();
        appState.mainSeries = 'ALL';
        appState.subSeries = 'ALL';
        appState.productType = 'ALL';

        updateSeriesDropdowns();
        renderTypeFilterButtons();
        renderProducts();
        AppToast.info(`已切換至【${appState.country === 'MY' ? '馬來西亞' : '台灣'}】地區目錄`);
    });

    // 主系列變更與清除監聽
    $('#mainSeriesSelect')
        .off('change select2:clear')
        .on('change', function () {
            const val = $(this).val() || 'ALL';
            appState.mainSeries = val;
            appState.subSeries = 'ALL';
            updateSubSeriesDropdown(appState.mainSeries);
            renderProducts();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    // 次系列變更與清除監聽
    $('#subSeriesSelect')
        .off('change select2:clear')
        .on('change', function () {
            const val = $(this).val() || 'ALL';
            appState.subSeries = val;
            renderProducts();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    $('#searchInput').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        renderProducts();
    });

    $('#typeFilterContainer').off('click', '.filter-pill-btn').on('click', '.filter-pill-btn', function () {
        $('#typeFilterContainer .filter-pill-btn').removeClass('active');
        $(this).addClass('active');
        appState.productType = $(this).data('type');
        renderProducts();
    });

    $('#btn-view-card').off('click').on('click', function () {
        if (appState.viewMode !== 'card') {
            appState.viewMode = 'card';
            applyViewModeUI();
            renderProducts();
        }
    });

    $('#btn-view-table').off('click').on('click', function () {
        if (appState.viewMode !== 'table') {
            appState.viewMode = 'table';
            applyViewModeUI();
            renderProducts();
        }
    });
}

// ==========================================
// 8. 產品列表渲染 (卡片 / DataTable 清單雙模式)
// ==========================================
function renderProducts() {
    syncFiltersToUrl();

    const grid = document.getElementById('productGrid');
    if (!grid) return;

    const currentDataset = appState.products[appState.country] || [];

    const filtered = currentDataset.filter(item => {
        if (appState.mainSeries !== 'ALL') {
            const itemCat = item.category_code || (item.subcategory_code ? item.subcategory_code.slice(0, 2) : '');
            if (itemCat !== appState.mainSeries) return false;
        }

        if (appState.subSeries !== 'ALL') {
            if (item.subcategory_code !== appState.subSeries) return false;
        }

        if (appState.productType !== 'ALL') {
            if (item.type_code !== appState.productType) return false;
        }

        if (appState.searchKeyword !== '') {
            const k = appState.searchKeyword;
            const mName = (item.name || '').toLowerCase().includes(k);
            const mShort = (item.short_name || '').toLowerCase().includes(k);
            const mCode = (item.product_code || '').toLowerCase().includes(k);
            const mSummary = (item.short_summary || '').toLowerCase().includes(k);
            if (!mName && !mShort && !mCode && !mSummary) return false;
        }

        return true;
    });

    const returnUrl = `${window.location.pathname}${window.location.search}`;

    if (appState.viewMode === 'card') {
        grid.innerHTML = '';

        if (filtered.length === 0) {
            grid.innerHTML = `
                <div class="col-12">
                    <div class="rounded p-4 text-center text-muted border border-secondary-subtle">
                        <i class="fa-solid fa-box-open fs-2 mb-2"></i>
                        <p class="mb-0">未找到符合條件的產品，請調整篩選條件或搜尋關鍵字。</p>
                    </div>
                </div>
            `;
            return;
        }

        filtered.forEach(item => {
            const subInfo = getSubcategoryInfo(item.subcategory_code, item.region_code);
            const typeInfo = getTypeInfo(item.type_code, item.region_code);

            const detailUrl = `./prd-detail.html?code=${encodeURIComponent(item.product_code)}&region=${encodeURIComponent(item.region_code)}&return=${encodeURIComponent(returnUrl)}`;
            const formattedPrice = formatCurrency(item.price, item.currency);
            const formattedSv = `${Number(item.sv_point).toLocaleString()} SV`;

            let topRightTag = '';
            if (item.status === 'COMING_SOON') {
                topRightTag = `${UIBadges.product.launchStatus('COMING_SOON')}`;
            } else if (item.is_featured) {
                topRightTag = `${UIBadges.product.featured(true)}`;
            }

            const subcategoryBadge = UIBadges.product.subcategory(subInfo);
            const typeBadge = UIBadges.product.type(typeInfo);

            const col = document.createElement('div');
            col.className = 'col col-12 col-sm-6 col-lg-3 mb-4';
            col.innerHTML = `
                <div class="card h-100 product-card text-light shadow-sm">
                    <div class="product-badge-bar p-2 d-flex flex-wrap gap-1 align-items-start z-2">
                        ${subcategoryBadge}
                        ${typeBadge}
                        ${topRightTag}
                    </div>
                    <div class="img-container" style="height: 220px;">
                        <img src="${item.primary_image_url}" class="img-detail" alt="${item.name}" loading="lazy" onerror="window.imgError(this, 'fa-solid fa-boxes-stacked', 220, 220)">
                    </div>
                    <div class="card-body d-flex flex-column p-3">
                        <h5 class="fw-bold text-light mb-2">${item.name}</h5>
                        <p class="small text-muted mb-3 product-summary-clamp">${item.short_summary || '暫無產品簡介'}</p>
                        <div class="mt-auto">
                            <div class="product-metrics mb-3 rounded-3 p-2">
                                <div class="row g-0 align-items-center text-center">
                                    <div class="col-6 border-end border-secondary border-opacity-25 pe-2">
                                        <div class="metric-label text-muted">建議售價</div>
                                        <div class="text-price-unit fw-bold fs-6">${formattedPrice}</div>
                                    </div>
                                    <div class="col-6 ps-2">
                                        <div class="metric-label text-muted">全球積分</div>
                                        <div class="text-sv-unit fw-bold fs-6">${formattedSv}</div>
                                    </div>
                                </div>
                            </div>
                            <a href="${detailUrl}" class="btn btn-outline-primary w-100 text-center fw-bold">
                                <i class="fa-solid fa-arrow-up-right-from-square me-1"></i>查看產品詳情
                            </a>
                        </div>
                    </div>
                </div>
            `;
            grid.appendChild(col);
        });
    } else {
        const formatted = filtered.map(item => {
            const categoryCode = item.category_code || (item.subcategory_code ? item.subcategory_code.slice(0, 2) : '');
            const catInfo = getCategoryInfo(categoryCode);
            const subInfo = getSubcategoryInfo(item.subcategory_code);
            const typeInfo = getTypeInfo(item.type_code);

            const detailUrl = `./prd-detail.html?code=${encodeURIComponent(item.product_code)}&region=${encodeURIComponent(item.region_code)}&return=${encodeURIComponent(returnUrl)}`;
            const formattedPrice = formatCurrency(item.price, item.currency);
            const formattedSv = `${Number(item.sv_point).toLocaleString()} SV`;
            const star = item.is_featured ? ' <i class="fa-solid fa-star text-warning" title="明星熱銷商品"></i>' : '';
            const subTitle = item.short_name || item.short_summary || '';

            return {
                thumb: `<img src="${item.primary_image_url}" alt="${item.name}" class="img-thumb-preview" loading="lazy" onerror="window.imgError(this, 'product', 42, 42)">`,
                code: `
                    <div>
                        <div>${UIBadges.common.country(item.region_code)}</div>
                        <div class="fw-bold text-light mt-1">${item.product_code}</div>
                    </div>
                `,
                name: `
                    <div class="fw-bold text-light">${item.name}${star}</div>
                    ${subTitle ? `<div class="text-primary-emphasis small">${subTitle}</div>` : ''}
                `,
                category: `
                    <div>
                        <div>${UIBadges.product.category(catInfo)}</div>
                        <div>${UIBadges.product.subcategory(subInfo)}</div>
                    </div>
                `,
                type_spec: `
                    <div>
                        <div>${UIBadges.product.type(typeInfo)}</div>
                        <div class="text-info">${item.package_spec || '-'}</div>
                    </div>
                `,
                price_sv: `
                    <div>
                        <div class="text-price-unit">${formattedPrice}</div>
                        <div class="text-sv-unit">${formattedSv}</div>
                    </div>
                `,
                actions: `
                    <a href="${detailUrl}" class="btn btn-outline-info btn-sm text-nowrap" title="查看完整產品詳情">
                        <i class="fa-solid fa-eye me-1"></i>詳情
                    </a>
                `
            };
        });

        if (dataTableInstance) {
            dataTableInstance.clear().rows.add(formatted).draw();
            dataTableInstance.columns.adjust();
        } else {
            dataTableInstance = $('#productTable').DataTable({
                data: formatted,
                autoWidth: false,
                order: [[1, 'asc']],
                drawCallback: function () {
                    $(window).trigger('resize');
                },
                columns: [
                    { data: 'thumb', className: 'text-center', orderable: false, width: '56px' },
                    { data: 'code', width: '110px' },
                    { data: 'name' },
                    { data: 'category' },
                    { data: 'type_spec' },
                    { data: 'price_sv', className: 'text-end text-nowrap' },
                    { data: 'actions', className: 'text-center', orderable: false, width: '80px' }
                ]
            });
            dataTableInstance.columns.adjust();
        }
    }
}
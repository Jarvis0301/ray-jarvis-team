// ==========================================
// 1. Google Sheets Config & Core Adapter
// ==========================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const SHEET_NAMES = {
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    DETAILS: APP_CONFIG.SHEET_NAMES.PRD.DETAILS,
    CATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES,
    SUBCATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.SUBCATEGORIES,
    TYPES: APP_CONFIG.SHEET_NAMES.PRD.TYPES,
    COPYWRITING: APP_CONFIG.SHEET_NAMES.PRD.COPYWRITINGS,
    FAQ: APP_CONFIG.SHEET_NAMES.PRD.FAQS
};

// ==========================================
// 2. Application State
// ==========================================
let appState = {
    country: 'ALL',
    mainSeries: 'ALL',      // category_code
    subSeries: 'ALL',       // subcategory_code
    productType: 'ALL',     // type_code
    certification: 'ALL',   // certification keyword
    searchKeyword: '',
    viewMode: 'card',       // 'card' | 'table'
    products: { TW: [], MY: [] },
    details: {},            // code -> Detail Object
    copywritings: [],
    faqs: [],
    categories: {},         // category_code -> Category Object
    subcategories: {},      // subcategory_code -> Subcategory Object
    types: {},              // type_code -> Type Object
    categoryList: [],
    subcategoryList: [],
    typeList: []
};

let isInitialized = false;
let dataTableProduct = null;

// ==========================================
// 3. Page Lifecycle Initialization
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
        AppToast.error("Google Sheet ID is not configured. Unable to load product data.");
    }
}

function restoreFiltersFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const region = (params.get('region') || '').toUpperCase();
    if (region === 'ALL' || region === 'TW' || region === 'MY') {
        appState.country = region;
        $('#countrySelect').val(region);
    }

    const main = params.get('main');
    if (main) appState.mainSeries = main;

    const sub = params.get('sub');
    if (sub && appState.mainSeries !== 'ALL') appState.subSeries = sub;

    const type = params.get('type');
    if (type) appState.productType = type;

    const cert = params.get('cert');
    if (cert) {
        appState.certification = cert;
        $('#certificationSelect').val(cert);
    }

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
        $('#btnViewCard').removeClass('active');
        $('#btnViewTable').addClass('active');
        $('#productGrid').addClass('d-none');
        $('#productTableCard').removeClass('d-none');
        if (dataTableProduct) {
            dataTableProduct.columns.adjust().draw(false);
        }
    } else {
        $('#btnViewTable').removeClass('active');
        $('#btnViewCard').addClass('active');
        $('#productGrid').removeClass('d-none');
        $('#productTableCard').addClass('d-none');
    }
}

function syncFiltersToUrl() {
    const params = new URLSearchParams();
    if (appState.country !== 'ALL') params.set('region', appState.country);
    if (appState.mainSeries !== 'ALL') params.set('main', appState.mainSeries);
    if (appState.subSeries !== 'ALL') params.set('sub', appState.subSeries);
    if (appState.productType !== 'ALL') params.set('type', appState.productType);
    if (appState.certification !== 'ALL') params.set('cert', appState.certification);
    if (appState.viewMode !== 'card') params.set('view', appState.viewMode);

    const rawSearch = ($('#searchInput').val() || '').trim();
    if (rawSearch) params.set('q', rawSearch);

    const qs = params.toString();
    const newUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', newUrl);
}

// ==========================================
// 4. Fetch & Parse Google Sheets Data
// ==========================================
function sanitizeAssetUrl(url) {
    const raw = String(url ?? '').trim();
    if (!raw) return '';
    if (/^(?:\.\.?\/|\/(?!\/)|assets\/)/.test(raw) && !/[\u0000-\u001F\u007F\\]/.test(raw)) {
        return raw;
    }
    return sanitizeUrl(raw, '');
}

function escapeJsSingleQuoted(val) {
    return escapeHtml(String(val ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
}

function parseImageUrl(url) {
    const raw = String(url ?? '').trim();
    if (!raw) return '';
    const fileIdMatch = raw.match(/\/d\/([a-zA-Z0-9_-]+)/) || raw.match(/id=([a-zA-Z0-9_-]+)/);
    if (fileIdMatch && fileIdMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${fileIdMatch[1]}`;
    }
    return sanitizeAssetUrl(raw);
}

async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>Syncing cloud database...', 'Loading...');

    try {
        const [productsData, detailsData, mainCategoriesData, subcategoriesData, productTypesData, copywritingData, faqData] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.DETAILS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.CATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.SUBCATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TYPES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.COPYWRITING),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.FAQ)
        ]);

        // 0. Product Details (indexed by product_code / base_code)
        appState.details = {};
        (detailsData || []).forEach(row => {
            const id = getVal(row, 0).toUpperCase().trim();
            if (id) {
                appState.details[id] = {
                    hd_image_url: parseImageUrl(getVal(row, 1)),
                    certifications: getVal(row, 2),
                    detailed_description: getVal(row, 3),
                    usage_scenarios: getVal(row, 4),
                    phrase_tags: getVal(row, 5),
                    features_and_functions: getVal(row, 6),
                    ingredients: getVal(row, 7),
                    official_site_url: getVal(row, 8)
                };
            }
        });

        // Copywriting & FAQ
        appState.copywritings = (copywritingData || [])
            .filter(r => getVal(r, 8, 'Y').toUpperCase().trim() !== 'N')
            .map(r => ({
                id: getVal(r, 0),
                product_id: getVal(r, 1).toUpperCase().trim(),
                title: getVal(r, 2),
                content: getVal(r, 3),
                image_url: parseImageUrl(getVal(r, 4)),
                copy_type: getVal(r, 5, 'General Copy')
            }));

        appState.faqs = (faqData || [])
            .filter(r => getVal(r, 5, 'Y').toUpperCase().trim() !== 'N')
            .map(r => ({
                id: getVal(r, 0),
                product_id: getVal(r, 1).toUpperCase().trim(),
                question: getVal(r, 2),
                answer: getVal(r, 3)
            }));

        // 1. Main Categories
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

        // 2. Subcategories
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

        // 3. Product Types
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

        // 4. Master Products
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
        AppToast.success(`Product catalog synced (${totalValidProducts} items)`);
    } catch (err) {
        console.error('Failed to connect to Google Sheets:', err);
        AppDialog.alert("Unable to load product data. Please check your network connection or spreadsheet permissions.", {
            title: "Connection Failed",
            icon: "fa-solid fa-circle-exclamation text-danger"
        });
    } finally {
        AppLoading.hide();
    }
}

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

function getLaunchStatusBadgeEn(statusCode) {
    switch (statusCode) {
        case 'ACTIVE':
            return '<span class="badge badge-success"><i class="fa-solid fa-circle-check me-1"></i>On Sale</span>';
        case 'COMING_SOON':
            return '<span class="badge badge-warning"><i class="fa-regular fa-clock me-1"></i>Coming Soon</span>';
        case 'DISCONTINUED':
            return '<span class="badge badge-danger"><i class="fa-solid fa-ban me-1"></i>Discontinued</span>';
        default:
            return '<span class="badge badge-gray"><i class="fa-solid fa-question me-1"></i>N/A</span>';
    }
}

// ==========================================
// 5. Foreign Key Taxonomy Helpers (English)
// ==========================================
function getCategoryInfo(categoryCode) {
    const cat = appState.categories[categoryCode];
    if (cat) {
        const name = cat.name_en || cat.name_zh || categoryCode;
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
        name: categoryCode || 'Other Series',
        icon: 'fa-solid fa-layer-group',
        color: '#38bdf8',
        bg: 'rgba(10, 25, 19, 0.88)'
    };
}

function getSubcategoryInfo(subcategoryCode) {
    const sub = appState.subcategories[subcategoryCode];
    if (sub) {
        const name = sub.name_en || sub.name_zh || subcategoryCode;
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
        name: subcategoryCode || 'General Series',
        icon: 'fa-solid fa-tag',
        color: '#52b788',
        bg: 'rgba(10, 25, 19, 0.88)'
    };
}

function getTypeInfo(typeCode) {
    const typeObj = appState.types[typeCode];
    if (typeObj) {
        const name = typeObj.name_en || typeObj.name_zh || typeCode;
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
        name: typeCode || 'General Type',
        icon: 'fa-solid fa-box',
        color: '#34d399',
        bg: 'rgba(10, 25, 19, 0.88)'
    };
}

// ==========================================
// 6. Filter Controls & Dropdowns
// ==========================================
function updateSeriesDropdowns() {
    const mainOptions = [
        { code: 'ALL', name: 'All Main Series' },
        ...appState.categoryList.map(cat => {
            const catInfo = getCategoryInfo(cat.category_code);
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
        placeholder: 'All Main Series',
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
            data: [{ code: 'ALL', name: 'Select main series first' }],
            valueKey: 'code',
            textKey: 'name',
            placeholder: 'Select main series first',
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
        { code: 'ALL', name: 'All Sub-series' },
        ...filteredSubs.map(sub => {
            const subInfo = getSubcategoryInfo(sub.subcategory_code);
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
        placeholder: 'All Sub-series',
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
                <i class="fa-solid fa-border-all me-1"></i>All
            </button>
        </div>
    `;

    appState.typeList.forEach(t => {
        const typeInfo = getTypeInfo(t.type_code);
        const isActive = appState.productType === t.type_code ? 'active' : '';
        html += `
            <div class="col">
                <button class="filter-pill-btn ${isActive}" data-type="${escapeHtml(t.type_code)}">
                    <i class="${escapeHtml(typeInfo.icon)} me-1"></i>${escapeHtml(typeInfo.name)}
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
// 7. UI Event Bindings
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
        const regionLabel = appState.country === 'ALL' ? 'All Regions' : (appState.country === 'MY' ? 'Malaysia' : 'Taiwan');
        AppToast.info(`Switched to [${regionLabel}] catalog`);
    });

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

    $('#certificationSelect').on('change', function () {
        appState.certification = $(this).val() || 'ALL';
        renderProducts();
    });

    $('#searchInput').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        renderProducts();
    });

    $('#btnResetFilters').on('click', function () {
        appState.country = 'ALL';
        appState.mainSeries = 'ALL';
        appState.subSeries = 'ALL';
        appState.productType = 'ALL';
        appState.certification = 'ALL';
        appState.searchKeyword = '';

        $('#countrySelect').val('ALL');
        $('#certificationSelect').val('ALL');
        $('#searchInput').val('');

        updateSeriesDropdowns();
        renderTypeFilterButtons();
        renderProducts();
        AppToast.info('All filters have been reset');
    });

    $('#typeFilterContainer').off('click', '.filter-pill-btn').on('click', '.filter-pill-btn', function () {
        $('#typeFilterContainer .filter-pill-btn').removeClass('active');
        $(this).addClass('active');
        appState.productType = $(this).data('type');
        renderProducts();
    });

    $('#btnViewCard').off('click').on('click', function () {
        if (appState.viewMode !== 'card') {
            appState.viewMode = 'card';
            applyViewModeUI();
            renderProducts();
        }
    });

    $('#btnViewTable').off('click').on('click', function () {
        if (appState.viewMode !== 'table') {
            appState.viewMode = 'table';
            applyViewModeUI();
            renderProducts();
        }
    });
}

// ==========================================
// 8. Product Rendering (Cards / DataTable List)
// ==========================================
function getProductDetail(item) {
    if (!item) return {};
    const codeKey = (item.product_code || '').toUpperCase().trim();
    const baseKey = (item.base_code || '').toUpperCase().trim();
    return appState.details[codeKey] || appState.details[baseKey] || {};
}

function renderProducts() {
    syncFiltersToUrl();

    const grid = document.getElementById('productGrid');
    if (!grid) return;

    const currentDataset = appState.country === 'ALL'
        ? [...(appState.products.TW || []), ...(appState.products.MY || [])]
        : (appState.products[appState.country] || []);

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

    if (appState.viewMode === 'card') {
        grid.innerHTML = '';

        if (filtered.length === 0) {
            grid.innerHTML = `
                <div class="col-12">
                    <div class="rounded p-4 text-center text-muted border border-secondary-subtle">
                        <i class="fa-solid fa-box-open fs-2 mb-2"></i>
                        <p class="mb-0">No matching products found. Please adjust your filters or search keywords.</p>
                    </div>
                </div>
            `;
            return;
        }

        filtered.forEach(item => {
            const subInfo = getSubcategoryInfo(item.subcategory_code);
            const typeInfo = getTypeInfo(item.type_code);
            const detail = getProductDetail(item);

            const formattedPrice = formatCurrency(item.price, item.currency);
            const formattedSv = `${Number(item.sv_point).toLocaleString()} SV`;

            let topRightTag = '';
            if (item.status === 'COMING_SOON') {
                topRightTag = getLaunchStatusBadgeEn('COMING_SOON');
            } else if (item.is_featured) {
                topRightTag = UIBadges.product.featured(true, 'en');
            }

            const regionBadge = UIBadges.common.country(item.region_code);
            const subcategoryBadge = UIBadges.product.subcategory(subInfo, 'en');
            const typeBadge = UIBadges.product.type(typeInfo, 'en');

            const certBadges = (detail.certifications || '')
                .split(/[,，、]+/)
                .map(c => c.trim())
                .filter(Boolean)
                .map(c => `<span class="badge badge-info">${escapeHtml(c)}</span>`)
                .join('');
            const certSectionHtml = certBadges
                ? `<div class="d-flex flex-wrap gap-1 mb-3">${certBadges}</div>`
                : '';

            const safeCardImgUrl = sanitizeAssetUrl(parseImageUrl(item.primary_image_url));
            const col = document.createElement('div');
            col.className = 'col col-12 col-sm-6 col-md-4 col-xl-3 mb-4';
            col.innerHTML = `
                <div class="card h-100 product-card text-light shadow-sm">
                    <div class="product-badge-bar p-2 d-flex flex-wrap gap-1 align-items-start z-2">
                        ${regionBadge}
                        ${subcategoryBadge}
                        ${typeBadge}
                        ${topRightTag}
                    </div>
                    <div class="img-container" style="height: 220px;">
                        <img src="${escapeHtml(safeCardImgUrl)}" class="img-detail" alt="${escapeHtml(item.name)}" loading="lazy" onerror="window.imgError(this, 'fa-solid fa-boxes-stacked', 220, 220)">
                    </div>
                    <div class="card-body d-flex flex-column p-3">
                        <h5 class="fw-bold text-light mb-2">${escapeHtml(item.name)}</h5>
                        <p class="small text-muted mb-2 product-summary-clamp">${escapeHtml(item.short_summary || 'No summary available')}</p>
                        ${certSectionHtml}
                        <div class="mt-auto">
                            <div class="product-metrics mb-3 rounded-3 p-2">
                                <div class="row g-0 align-items-center text-center">
                                    <div class="col-6 border-end border-secondary border-opacity-25 pe-2">
                                        <div class="metric-label text-muted">Retail Price</div>
                                        <div class="text-price-unit fw-bold fs-6">${escapeHtml(formattedPrice)}</div>
                                    </div>
                                    <div class="col-6 ps-2">
                                        <div class="metric-label text-muted">Global SV</div>
                                        <div class="text-sv-unit fw-bold fs-6">${escapeHtml(formattedSv)}</div>
                                    </div>
                                </div>
                            </div>
                            <button type="button" class="btn btn-outline-primary w-100 text-center fw-bold" onclick="openProductDetailModal('${escapeJsSingleQuoted(item.product_code)}', '${escapeJsSingleQuoted(item.region_code)}')">
                                <i class="fa-solid fa-magnifying-glass me-1"></i>View Details
                            </button>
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
            const detail = getProductDetail(item);

            const formattedPrice = formatCurrency(item.price, item.currency);
            const formattedSv = `${Number(item.sv_point).toLocaleString()} SV`;
            const star = item.is_featured ? ' <i class="fa-solid fa-star text-warning" title="Best-seller"></i>' : '';
            const subTitle = item.short_name || item.short_summary || '';

            const certBadges = (detail.certifications || '')
                .split(/[,，、]+/)
                .map(c => c.trim())
                .filter(Boolean)
                .map(c => `<span class="badge badge-info">${escapeHtml(c)}</span>`)
                .join('');
            const safeThumbImgUrl = sanitizeAssetUrl(parseImageUrl(item.primary_image_url));

            return {
                thumb: `<img src="${escapeHtml(safeThumbImgUrl)}" alt="${escapeHtml(item.name)}" class="img-thumb-preview" loading="lazy" onerror="window.imgError(this, 'product', 42, 42)">`,
                code: `
                    <div>
                        <div>${UIBadges.common.country(item.region_code)}</div>
                        <div class="fw-bold text-light mt-1">${escapeHtml(item.product_code)}</div>
                    </div>
                `,
                name: `
                    <div class="fw-bold text-light">${escapeHtml(item.name)}${star}</div>
                    ${subTitle ? `<div class="text-primary-emphasis small">${escapeHtml(subTitle)}</div>` : ''}
                `,
                category: `
                    <div>
                        <div>${UIBadges.product.category(catInfo, 'en')}</div>
                        <div>${UIBadges.product.subcategory(subInfo, 'en')}</div>
                    </div>
                `,
                type_spec: `
                    <div>
                        <div>${UIBadges.product.type(typeInfo, 'en')}</div>
                        <div class="text-info">${escapeHtml(item.package_spec || '-')}</div>
                    </div>
                `,
                price_sv: `
                    <div>
                        <div class="text-price-unit">${escapeHtml(formattedPrice)}</div>
                        <div class="text-sv-unit">${escapeHtml(formattedSv)}</div>
                    </div>
                `,
                certifications: certBadges
                    ? `<div class="d-flex flex-column align-items-start gap-1">${certBadges}</div>`
                    : '<span class="text-muted small">-</span>',
                actions: `
                    <button type="button" class="btn btn-outline-info btn-sm text-nowrap" onclick="openProductDetailModal('${escapeJsSingleQuoted(item.product_code)}', '${escapeJsSingleQuoted(item.region_code)}')" title="View Product Details">
                        <i class="fa-solid fa-magnifying-glass me-1"></i>View Details
                    </button>
                `
            };
        });

        if (dataTableProduct) {
            dataTableProduct.clear().rows.add(formatted).draw();
        } else {
            dataTableProduct = $('#tableProduct').DataTable({
                data: formatted,
                order: [],
                columns: [
                    { data: 'thumb', className: 'text-center', orderable: false },
                    { data: 'code' },
                    { data: 'name' },
                    { data: 'category' },
                    { data: 'type_spec' },
                    { data: 'price_sv', className: 'text-end text-nowrap' },
                    { data: 'certifications' },
                    { data: 'actions', className: 'text-center', orderable: false }
                ]
            });
        }
    }
}

// ==========================================
// 9. Product Detail Modal
// ==========================================
function openProductDetailModal(productCode, regionCode) {
    const dataset = appState.products[regionCode] || [];
    const item = dataset.find(p => p.product_code === productCode);
    if (!item) return;

    const detail = getProductDetail(item);
    const categoryCode = item.category_code || (item.subcategory_code ? item.subcategory_code.slice(0, 2) : '');
    const catInfo = getCategoryInfo(categoryCode);
    const subInfo = getSubcategoryInfo(item.subcategory_code);
    const typeInfo = getTypeInfo(item.type_code);

    const hdImg = sanitizeAssetUrl(detail.hd_image_url);
    const primaryImg = sanitizeAssetUrl(parseImageUrl(item.primary_image_url));
    const targetImgSrc = hdImg || primaryImg || '';

    const $imgWrapper = $('#viewPrdImageWrapper');
    $imgWrapper.html(`<img id="viewPrdImage" src="" alt="${escapeHtml(item.name)}" class="img-fluid rounded" style="max-height: 240px; object-fit: contain;">`);
    const $img = $('#viewPrdImage');
    if (targetImgSrc) {
        $img.off('error').on('error', function () {
            if (hdImg && this.src === hdImg && primaryImg && hdImg !== primaryImg) {
                this.src = primaryImg;
            } else {
                window.imgError(this, 'product', 180, 180);
            }
        });
        $img.attr('src', targetImgSrc);
    } else {
        window.imgError($img[0], 'product', 180, 180);
    }

    $('#viewPrdRegion').html(UIBadges.common.country(item.region_code));
    $('#viewPrdCode').text(item.product_code);
    $('#viewPrdName').text(item.name);
    $('#viewPrdShortName').text(item.short_name ? `(${item.short_name})` : '');
    $('#viewPrdSummary').text(item.short_summary || '-');

    if (detail.phrase_tags) {
        const tagsHtml = detail.phrase_tags
            .split(/[,，、;；#＃\n]+/)
            .map(tag => tag.trim())
            .filter(Boolean)
            .map(tag => `<span class="badge badge-info">${escapeHtml(tag)}</span>`)
            .join('');
        if (tagsHtml) {
            $('#viewPrdPhraseTags').html(tagsHtml).removeClass('d-none');
        } else {
            $('#viewPrdPhraseTags').addClass('d-none');
        }
    } else {
        $('#viewPrdPhraseTags').addClass('d-none');
    }

    $('#viewPrdCategory').html(UIBadges.product.category(catInfo, 'en'));
    $('#viewPrdSubcategory').html(UIBadges.product.subcategory(subInfo, 'en'));
    $('#viewPrdType').html(UIBadges.product.type(typeInfo, 'en'));

    if (item.product_weight) {
        const wStr = String(item.product_weight).trim();
        $('#viewPrdWeight').text(/[a-zA-Z]$/.test(wStr) ? wStr : `${wStr} g`);
    } else {
        $('#viewPrdWeight').text('-');
    }

    $('#viewPrdPrice').text(formatCurrency(item.price, item.currency));
    $('#viewPrdSv').text(`${Number(item.sv_point).toLocaleString()} SV`);
    $('#viewPrdSpec').text(item.package_spec || '-');
    $('#viewPrdFeatured').html(item.is_featured ? UIBadges.product.featured(true, 'en') : '<span class="text-muted">-</span>');

    $('#viewPrdLaunchStatus').html(getLaunchStatusBadgeEn(item.status));
    $('#viewPrdLaunchDate').text(AppDate.toDisplay(item.launch_date, '-'));
    if (item.discontinue_date) {
        $('#viewPrdDelistDate').text(AppDate.toDisplay(item.discontinue_date, '-'));
        $('#viewPrdDelistCol').removeClass('d-none');
    } else {
        $('#viewPrdDelistCol').addClass('d-none');
    }

    if (detail.certifications) {
        const certBadges = detail.certifications.split(/[,，、]+/)
            .map(c => c.trim())
            .filter(Boolean)
            .map(c => `<span class="badge badge-info me-1 mb-1">${escapeHtml(c)}</span>`)
            .join('');
        $('#viewPrdCertifications').html(certBadges || '<span class="text-muted">None listed</span>');
    } else {
        $('#viewPrdCertifications').html('<span class="text-muted">None listed</span>');
    }

    const firstTabBtn = document.getElementById('tabDescription');
    if (firstTabBtn) {
        bootstrap.Tab.getOrCreateInstance(firstTabBtn).show();
    }

    const descText = detail.detailed_description || item.short_summary;
    $('#viewPrdDescription').html(descText ? escapeHtml(descText) : '<span class="text-muted">No detailed description available.</span>');
    $('#viewPrdFeatures').html(detail.features_and_functions ? escapeHtml(detail.features_and_functions) : '<span class="text-muted">No features & benefits listed.</span>');
    $('#viewPrdIngredients').html(detail.ingredients ? escapeHtml(detail.ingredients) : '<span class="text-muted">Please refer to the product packaging label.</span>');
    $('#viewPrdUsageScenarios').html(detail.usage_scenarios ? escapeHtml(detail.usage_scenarios) : '<span class="text-muted">Please follow the usage instructions on the package or consult a specialist.</span>');

    const codeUpper = (item.product_code || '').toUpperCase().trim();
    const baseUpper = (item.base_code || '').toUpperCase().trim();

    const relatedCopywriting = appState.copywritings.filter(c => c.product_id === codeUpper || c.product_id === baseUpper);
    if (relatedCopywriting.length > 0) {
        let tabsHtml = '';
        let contentHtml = '';
        relatedCopywriting.forEach((c, idx) => {
            const isActive = idx === 0 ? 'active' : '';
            const tabId = `modalCopyTab_${idx}`;
            tabsHtml += `
                <li class="nav-item" role="presentation">
                    <button class="nav-link ${isActive} btn-sm py-1 px-3 me-2" id="${tabId}-tab" data-bs-toggle="pill" data-bs-target="#${tabId}" type="button">
                        <i class="fa-solid fa-bullhorn me-1"></i>${escapeHtml(c.copy_type || c.title)}
                    </button>
                </li>
            `;
            contentHtml += `
                <div class="tab-pane fade ${idx === 0 ? 'show active' : ''}" id="${tabId}">
                    <h6 class="fw-bold text-warning mb-2">${escapeHtml(c.title)}</h6>
                    <div class="text-light-subtle small lh-lg" style="white-space: pre-wrap;">${escapeHtml(c.content)}</div>
                </div>
            `;
        });
        $('#viewPrdCopywritingTabs').html(tabsHtml);
        $('#viewPrdCopywritingContent').html(contentHtml);
        $('#viewPrdCopywritingContainer').removeClass('d-none');
    } else {
        $('#viewPrdCopywritingContainer').addClass('d-none');
    }

    const relatedFAQ = appState.faqs.filter(f => f.product_id === codeUpper || f.product_id === baseUpper);
    if (relatedFAQ.length > 0) {
        let faqHtml = '';
        relatedFAQ.forEach((f, idx) => {
            const collapseId = `modalFaqCollapse_${idx}`;
            faqHtml += `
                <div class="accordion-item bg-dark border border-secondary border-opacity-50 mb-2 rounded overflow-hidden">
                    <h2 class="accordion-header">
                        <button class="accordion-button collapsed bg-dark text-light small py-2" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}">
                            <i class="fa-solid fa-circle-question text-info me-1"></i>${escapeHtml(f.question)}
                        </button>
                    </h2>
                    <div id="${collapseId}" class="accordion-collapse collapse" data-bs-parent="#viewPrdFaqAccordion">
                        <div class="accordion-body small text-white lh-base">
                            ${escapeHtml(f.answer)}
                        </div>
                    </div>
                </div>
            `;
        });
        $('#viewPrdFaqAccordion').html(faqHtml);
        $('#viewPrdFaqContainer').removeClass('d-none');
    } else {
        $('#viewPrdFaqContainer').addClass('d-none');
    }

    const safeOfficialUrl = sanitizeUrl(detail.official_site_url, '');
    if (safeOfficialUrl) {
        $('#btnViewPrdOfficial').attr('href', safeOfficialUrl).removeClass('d-none');
    } else {
        $('#btnViewPrdOfficial').addClass('d-none');
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalProductDetailView')).show();
}

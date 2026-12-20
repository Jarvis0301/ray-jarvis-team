// ==========================================================================
// 核心版：產品組合中台 (hub/js/prd-bundles.js)
// 對接 Google Sheets: 01_產品 (產品組合 / 產品組合明細 / 產品主檔)
// ==========================================================================

// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const GAS_DEPLOY_ID = {
    PRD: APP_CONFIG.GAS.PRD
};

const SHEET_NAMES = {
    BUNDLES: APP_CONFIG.SHEET_NAMES.PRD.BUNDLES,
    BUNDLE_ITEMS: APP_CONFIG.SHEET_NAMES.PRD.BUNDLE_ITEMS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    CATEGORIES: (APP_CONFIG.SHEET_NAMES.PRD && APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES) || '產品主系列'
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    bundles: [],
    bundleItems: [],
    products: [],
    categories: [],
    activeDimension: 'ALL',
    searchKeyword: '',
    viewMode: 'cards',
    sandbox: []
};

let dataTableBundles = null;
let filterDockController = null;
let isInitialized = false;

// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter && GAS_DEPLOY_ID.PRD) {
        SheetAdapter.init(GAS_DEPLOY_ID.PRD);
    }
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;
    bindEvents();
    await fetchGoogleSheetsData();
}

function bindEvents() {
    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDockController = UI.initResponsiveFilterDock({
            keywordSelector: '#filterKeyword'
        });
    }

    $('#filterDimension').on('change', function () {
        appState.activeDimension = $(this).val() || 'ALL';
        refreshView();
    });

    $('#filterKeyword').on('input', function () {
        appState.searchKeyword = $(this).val().trim();
        refreshView();
    });

    $('#btnClearKeyword').on('click', function () {
        $('#filterKeyword').val('');
        appState.searchKeyword = '';
        if (filterDockController) filterDockController.refresh();
        refreshView();
    });

    $('#btnResetFilters').on('click', function () {
        appState.activeDimension = 'ALL';
        appState.searchKeyword = '';
        $('#filterDimension').val('ALL');
        $('#filterKeyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshView();
    });

    $('#btnViewCards').on('click', function () {
        $(this).addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#bundleCardsSection').removeClass('d-none');
        $('#bundleTableSection').addClass('d-none');
    });

    $('#btnViewTable').on('click', function () {
        $(this).addClass('active');
        $('#btnViewCards').removeClass('active');
        $('#bundleTableSection').removeClass('d-none');
        $('#bundleCardsSection').addClass('d-none');
        if (dataTableBundles) {
            requestAnimationFrame(() => dataTableBundles.columns.adjust().draw(false));
        }
    });

    $('#btnOpenNewBundleModal').on('click', () => openBundleModal());
    $('#btnAddBundleItemRow').on('click', () => addBundleItemRow());
    $('#bundleItemsEditorList').on('click', '.btn-remove-item-row', function () {
        $(this).closest('.bundle-item-editor-row').remove();
    });
    $('#formBundle').on('submit', handleSaveBundle);

    $('#sandboxProductFilter').on('input', renderSandboxPool);
    $('#btnResetSandbox').on('click', () => {
        appState.sandbox = [];
        renderSandboxSummary();
    });
    $('#btnApplySandboxToModal').on('click', () => {
        if (!appState.sandbox.length) {
            AppToast.warning('請先在沙盒挑選至少一項單品');
            return;
        }
        openBundleModal(null, appState.sandbox);
    });
}

// ==========================================================================
// 4. 資料讀取與解析 (Data Fetch & Parse)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步產品組合資料庫...', '讀取產品組合、組合明細與產品主檔...');
    try {
        const [rawBundles, rawBundleItems, rawProducts, rawCategories] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLES).catch(err => { console.warn('[PRD-Bundles] 讀取產品組合失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLE_ITEMS).catch(err => { console.warn('[PRD-Bundles] 讀取產品組合明細失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[PRD-Bundles] 讀取產品主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.CATEGORIES).catch(err => { console.warn('[PRD-Bundles] 讀取產品主系列失敗:', err); return []; })
        ]);

        appState.categories = parseCategoriesTable(rawCategories);
        populateCategoryDropdown();
        appState.products = parseProductsTable(rawProducts);
        appState.bundleItems = parseBundleItemsTable(rawBundleItems);
        appState.bundles = parseBundlesTable(rawBundles, appState.bundleItems, appState.products);

        refreshView();
        renderSandboxPool();
        AppToast.success(`已同步 ${appState.bundles.length} 組產品組合、${appState.products.length} 項單品`);
    } catch (err) {
        console.error('讀取產品組合資料失敗:', err);
        AppToast.error('無法讀取雲端試算表，請檢查網路或權限設定');
    } finally {
        AppLoading.hide();
    }
}

function parseProductsTable(rows) {
    return rows.map((r, idx) => ({
        product_code: getVal(r, 0, `SKU_${idx + 1}`),
        region_code: getVal(r, 1, 'TW'),
        name: getVal(r, 3, ''),
        short_name: getVal(r, 4, ''),
        package_spec: getVal(r, 9, ''),
        base_unit: getVal(r, 12, '盒'),
        price: parseFloat(getVal(r, 16, '0')) || 0,
        currency: getVal(r, 17, 'TWD'),
        sv_point: parseInt(getVal(r, 18, '0'), 10) || 0,
        is_valid: getVal(r, 23, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N'
    })).filter(p => p.product_code && p.name);
}

function parseCategoriesTable(rows) {
    return rows.map(r => ({
        category_id: getVal(r, 0, ''),
        name_zh: getVal(r, 1, ''),
        name_en: getVal(r, 2, '')
    })).filter(c => c.category_id && c.name_zh);
}


function parseBundleItemsTable(rows) {
    return rows.map(r => ({
        bundle_item_id: getVal(r, 0, ''),
        bundle_id: getVal(r, 1, ''),
        product_id: getVal(r, 2, ''),
        quantity: parseInt(getVal(r, 3, '1'), 10) || 1,
        usage_days: parseInt(getVal(r, 4, '30'), 10) || 30,
        sort_order: parseInt(getVal(r, 5, '0'), 10) || 0,
        created_by: getVal(r, 6, 'SYSTEM'),
        created_at: getVal(r, 7, ''),
        modified_by: getVal(r, 8, 'SYSTEM'),
        modified_at: getVal(r, 9, '')
    })).filter(i => i.bundle_id && i.product_id);
}

function parseBundlesTable(rows, allItems, allProducts) {
    return rows.map(r => {
        const bundleId = getVal(r, 0, '');
        const bundleCode = getVal(r, 1, '');
        const items = allItems
            .filter(it => String(it.bundle_id) === String(bundleId))
            .sort((a, b) => a.sort_order - b.sort_order)
            .map(it => {
                const prd = allProducts.find(p => p.product_code === it.product_id);
                return {
                    ...it,
                    product_code: it.product_id,
                    qty: it.quantity,
                    suggested_days: it.usage_days,
                    product_name: prd ? (prd.short_name || prd.name) : it.product_id,
                    package_spec: prd ? prd.package_spec : '',
                    unit_price: prd ? prd.price : 0,
                    unit_sv: prd ? prd.sv_point : 0
                };
            });

        return {
            bundle_id: bundleId,
            bundle_code: bundleCode,
            category_id: getVal(r, 2, 'ALL') || 'ALL',
            region_code: getVal(r, 3, 'TW') || 'TW',
            name_zh: getVal(r, 4, '未命名組合'),
            name_en: getVal(r, 5, ''),
            summary: getVal(r, 6, ''),
            target_health_tag: getVal(r, 7, ''),
            bundle_price: parseFloat(getVal(r, 8, '0')) || 0,
            currency: getVal(r, 9, 'TWD'),
            bundle_sv: parseInt(getVal(r, 10, '0'), 10) || 0,
            image_url: getVal(r, 11, ''),
            sort_order: parseInt(getVal(r, 12, '0'), 10) || 0,
            is_valid: getVal(r, 13, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
            created_by: getVal(r, 14, 'SYSTEM'),
            created_at: getVal(r, 15, ''),
            modified_by: getVal(r, 16, 'SYSTEM'),
            modified_at: getVal(r, 17, ''),
            items
        };
    })
    .filter(b => b.bundle_id)
    .sort((a, b) => a.sort_order - b.sort_order);
}


// ==========================================================================
// 5. 篩選、下拉選單與輔助工具 (Filters & Utilities)
// ==========================================================================
function populateCategoryDropdown() {
    const $sel = $('#formCategoryId');
    if (!$sel.length) return;
    $sel.empty().append('<option value="ALL">ALL（跨系列組合）</option>');
    appState.categories.forEach(c => {
        if (c.category_id === 'ALL') return;
        $sel.append(`<option value="${escapeHtml(c.category_id)}">${escapeHtml(c.category_id)} - ${escapeHtml(c.name_zh)}</option>`);
    });
}

function getFilteredBundles() {
    return appState.bundles.filter(b => {
        if (appState.activeDimension !== 'ALL') {
            const dims = (b.target_health_tag || '').split(/[,、\s]+/).filter(Boolean);
            if (!dims.includes(appState.activeDimension)) return false;
        }
        if (appState.searchKeyword) {
            const kw = appState.searchKeyword.toLowerCase();
            const itemText = b.items.map(i => `${i.product_id} ${i.product_name}`).join(' ').toLowerCase();
            const hay = `${b.bundle_id} ${b.bundle_code} ${b.name_zh} ${b.name_en} ${b.summary} ${b.target_health_tag} ${itemText}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });
}

function generateNextBundleId() {
    const nums = appState.bundles.map(b => parseInt(b.bundle_id, 10) || 0);
    return String((nums.length ? Math.max(...nums) : 0) + 1);
}

// ==========================================================================
// 6. 視圖渲染 (Rendering)
// ==========================================================================
function refreshView() {
    $('#countALL').text(appState.bundles.length);
    const list = getFilteredBundles();
    renderBundleCards(list);
    renderBundleTable(list);
}

function renderDimensionBadges(tagStr) {
    if (!tagStr) return '<span class="badge bg-secondary bg-opacity-25 text-secondary">通用調理</span>';
    return tagStr.split(/[,、\s]+/).filter(Boolean).map(tag => {
        return `<span class="badge bg-primary bg-opacity-25 text-info border border-info border-opacity-25 me-1">${escapeHtml(tag)}</span>`;
    }).join('');
}

function renderBundleCards(list) {
    const $grid = $('#bundleCardsGrid').empty();
    if (!list.length) {
        $grid.html(`
            <div class="col-12 text-center py-5 glass-panel">
                <i class="fa-solid fa-box-open fs-1 text-muted mb-3"></i>
                <h6 class="text-light">目前尚無符合條件的產品組合</h6>
                <p class="text-muted small mb-3">您可以點擊右上角「新增組合」建立第一筆組合，並自動寫入 Google 試算表《產品組合》與《產品組合明細》。</p>
                <button type="button" class="btn btn-secondary btn-sm rounded-pill px-3" onclick="openBundleModal()">
                    <i class="fa-solid fa-plus me-1"></i>新增產品組合
                </button>
            </div>
        `);
        return;
    }

    list.forEach(b => {
        const itemsHtml = b.items.length
            ? b.items.map(it => `
                <div class="bundle-item-chip d-flex justify-content-between align-items-center mb-1">
                    <span class="text-light">${escapeHtml(it.product_name)}</span>
                    <span class="badge bg-secondary bg-opacity-25 text-info">${escapeHtml(it.qty)} 份 / ${escapeHtml(it.suggested_days)} 天</span>
                </div>
            `).join('')
            : '<div class="text-muted small fst-italic">尚未綁定單品明細</div>';

        const statusBadge = b.is_valid === 'Y'
            ? '<span class="badge bg-success bg-opacity-25 text-success">啟用中</span>'
            : '<span class="badge bg-secondary bg-opacity-25 text-secondary">已停用</span>';

        $grid.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <article class="card bundle-card h-100">
                    <div class="card-body d-flex flex-column justify-content-between">
                        <div>
                            <div class="d-flex justify-content-between align-items-start mb-2">
                                <div class="d-flex align-items-center gap-1 flex-wrap">
                                    <span class="badge bg-secondary bg-opacity-25 text-muted">${escapeHtml(b.bundle_code || b.bundle_id)}</span>
                                    <span class="badge bg-secondary bg-opacity-25 border border-secondary border-opacity-25 text-info">${escapeHtml(b.region_code || 'TW')}</span>
                                </div>
                                ${statusBadge}
                            </div>
                            <h5 class="fw-bold text-light mb-1">${escapeHtml(b.name_zh)}</h5>
                            ${b.name_en ? `<div class="text-muted small mb-2">${escapeHtml(b.name_en)}</div>` : ''}
                            <div class="mb-2">${renderDimensionBadges(b.target_health_tag)}</div>
                            <p class="text-muted small mb-3">${escapeHtml(b.summary || '尚未填寫調理訴求簡介')}</p>
                            <div class="mb-3">
                                <div class="small text-muted mb-1"><i class="fa-solid fa-cubes me-1"></i>組合內容 (${b.items.length} 項)</div>
                                ${itemsHtml}
                            </div>
                        </div>
                        <div class="border-top border-secondary border-opacity-25 pt-3">
                            <div class="d-flex justify-content-between align-items-center mb-3">
                                <div>
                                    <div class="text-muted small">專案優惠價</div>
                                    <div class="h5 fw-bold text-warning mb-0">${escapeHtml(formatCurrency(b.bundle_price, b.currency))}</div>
                                </div>
                                <div class="text-end">
                                    <div class="text-muted small">累積積分</div>
                                    <span class="badge bg-primary fs-6">${escapeHtml(formatSV(b.bundle_sv))} SV</span>
                                </div>
                            </div>
                            <div class="d-flex gap-2">
                                <button type="button" class="btn btn-outline-info btn-sm flex-grow-1 rounded-pill" onclick="viewBundleDetail('${escapeHtml(b.bundle_id)}')">
                                    <i class="fa-solid fa-magnifying-glass me-1"></i>檢視詳情
                                </button>
                                <button type="button" class="btn btn-outline-secondary btn-sm rounded-pill px-3" onclick="openBundleModal('${escapeHtml(b.bundle_id)}')" title="編輯">
                                    <i class="fa-solid fa-pen"></i>
                                </button>
                                <button type="button" class="btn btn-outline-danger btn-sm rounded-pill px-3" onclick="deleteBundle('${escapeHtml(b.bundle_id)}')" title="刪除">
                                    <i class="fa-solid fa-trash-can"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                </article>
            </div>
        `);
    });
}

function renderBundleTable(list) {
    if (!dataTableBundles) {
        dataTableBundles = $('#tableBundles').DataTable({
            data: [],
            autoWidth: false,
            order: [[6, 'asc']],
            columns: [
                {
                    data: null,
                    width: '110px',
                    render: (row) => `<span class="text-key text-info">${escapeHtml(row.bundle_code || row.bundle_id)}</span>`
                },
                {
                    data: null,
                    width: '210px',
                    render: (row) => `<div class="cell-wrap"><div class="fw-bold text-light">${escapeHtml(row.name_zh)}</div><div class="small text-muted">${escapeHtml(row.summary || '')}</div></div>`
                },
                {
                    data: 'target_health_tag',
                    width: '140px',
                    render: (data) => renderDimensionBadges(data)
                },
                {
                    data: 'items',
                    width: '240px',
                    render: (items) => {
                        const itemsSummary = (items || []).map(i => `${escapeHtml(i.product_name)} × ${escapeHtml(i.qty)}`).join('<br>') || '-';
                        return `<div class="small cell-wrap">${itemsSummary}</div>`;
                    }
                },
                {
                    data: null,
                    width: '110px',
                    className: 'fw-bold text-warning',
                    render: (row) => escapeHtml(formatCurrency(row.bundle_price, row.currency))
                },
                {
                    data: 'bundle_sv',
                    width: '100px',
                    render: (data) => `<span class="badge bg-primary">${escapeHtml(formatSV(data))} SV</span>`
                },
                {
                    data: 'sort_order',
                    width: '75px',
                    render: (data) => escapeHtml(data)
                },
                {
                    data: 'is_valid',
                    width: '85px',
                    render: (data) => data === 'Y'
                        ? '<span class="badge bg-success">有效</span>'
                        : '<span class="badge bg-secondary">停用</span>'
                },
                {
                    data: null,
                    width: '110px',
                    orderable: false,
                    className: 'text-end text-nowrap',
                    render: (row) => {
                        const safeId = escapeHtml(row.bundle_id);
                        return `
                            <div class="d-flex align-items-center justify-content-end gap-1">
                                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="viewBundleDetail('${safeId}')" title="檢視詳情"><i class="fa-solid fa-magnifying-glass"></i></button>
                                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openBundleModal('${safeId}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
                                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteBundle('${safeId}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        `;
                    }
                }
            ]
        });
    }

    dataTableBundles.clear().rows.add(list || []).draw();
    if (filterDockController) filterDockController.refresh();
}

// ==========================================================================
// 7. 互動操作、沙盒與 Modal CRUD (Actions & Modals)
// ==========================================================================
function viewBundleDetail(bundleId) {
    const b = appState.bundles.find(x => x.bundle_id === bundleId);
    if (!b) return;
    $('#modalDetailModalTitle').text(`${b.name_zh} (${b.bundle_code || b.bundle_id})`);
    const itemsHtml = b.items.length
        ? b.items.map(it => `
            <tr>
                <td class="text-key text-info">${escapeHtml(it.product_code)}</td>
                <td class="fw-bold text-light">${escapeHtml(it.product_name)}</td>
                <td>${escapeHtml(it.package_spec || '-')}</td>
                <td>${escapeHtml(it.qty)}</td>
                <td>${escapeHtml(it.suggested_days)} 天</td>
            </tr>
        `).join('')
        : '<tr><td colspan="5" class="text-center text-muted">無明細資料</td></tr>';

    $('#modalDetailModalBody').html(`
        <p class="text-muted">${escapeHtml(b.summary || '')}</p>
        <div class="d-flex gap-3 mb-3">
            <div>售價：<strong class="text-warning">${escapeHtml(formatCurrency(b.bundle_price, b.currency))}</strong></div>
            <div>積分：<strong class="text-info">${escapeHtml(formatSV(b.bundle_sv))} SV</strong></div>
        </div>
        <div class="table-responsive">
            <table class="table table-sm table-bordered align-middle">
                <thead><tr><th>產品代號</th><th>產品名稱</th><th>規格</th><th>數量</th><th>建議天數</th></tr></thead>
                <tbody>${itemsHtml}</tbody>
            </table>
        </div>
    `);
    new bootstrap.Modal(document.getElementById('modalBundleDetail')).show();
}


function openBundleModal(bundleId = null, prefillItems = null) {
    const isEdit = Boolean(bundleId);
    const b = isEdit ? appState.bundles.find(x => String(x.bundle_id) === String(bundleId)) : null;

    $('#formBundleMode').val(isEdit ? 'UPDATE' : 'CREATE');
    $('#modalBundleFormModalTitle').text(isEdit ? `編輯產品組合 - ${b.name_zh}` : '新增產品組合');
    $('#formBundleId').val(isEdit ? b.bundle_id : generateNextBundleId());
    $('#formBundleCode').val(isEdit ? b.bundle_code : '');
    $('#formCategoryId').val(isEdit ? (b.category_id || 'ALL') : 'ALL');
    $('#formRegionCode').val(isEdit ? (b.region_code || 'TW') : 'TW');
    $('#formTargetHealthTag').val(isEdit ? b.target_health_tag : '腸道機能');
    $('#formNameZh').val(isEdit ? b.name_zh : '');
    $('#formNameEn').val(isEdit ? b.name_en : '');
    $('#formSummary').val(isEdit ? b.summary : '');
    $('#formBundlePrice').val(isEdit ? b.bundle_price : 0);
    $('#formCurrency').val(isEdit ? b.currency : 'TWD');
    $('#formTotalSv').val(isEdit ? b.bundle_sv : 0);
    $('#formSortOrder').val(isEdit ? b.sort_order : (appState.bundles.length + 1) * 10);
    $('#formIsValid').val(isEdit ? b.is_valid : 'Y');
    $('#formImageUrl').val(isEdit ? b.image_url : '');

    const $editor = $('#bundleItemsEditorList').empty();
    const itemsToLoad = prefillItems || (b ? b.items : []);
    if (itemsToLoad.length) {
        itemsToLoad.forEach(it => addBundleItemRow(it));
    } else {
        addBundleItemRow();
    }

    if (prefillItems) {
        const totalP = prefillItems.reduce((s, i) => s + (i.price || 0) * (i.qty || 1), 0);
        const totalS = prefillItems.reduce((s, i) => s + (i.sv_point || 0) * (i.qty || 1), 0);
        $('#formBundlePrice').val(totalP);
        $('#formTotalSv').val(totalS);
    }

    new bootstrap.Modal(document.getElementById('modalBundleForm')).show();
}

function addBundleItemRow(item = {}) {
    const optionsHtml = appState.products.map(p => {
        const selected = p.product_code === item.product_code ? 'selected' : '';
        return `<option value="${escapeHtml(p.product_code)}" ${selected}>${escapeHtml(p.short_name || p.name)} (${escapeHtml(p.product_code)}) - ${escapeHtml(formatCurrency(p.price, p.currency))}</option>`;
    }).join('');

    const $row = $(`
        <div class="row g-2 align-items-center bundle-item-editor-row p-2 rounded border border-secondary border-opacity-25">
            <div class="col-md-5">
                <select class="form-select form-select-sm item-product-select" required>
                    <option value="">請選擇產品單品...</option>
                    ${optionsHtml}
                </select>
            </div>
            <div class="col-md-2">
                <input type="number" class="form-control form-control-sm item-qty-input" value="${escapeHtml(item.qty || 1)}" min="1" placeholder="數量" required>
            </div>
            <div class="col-md-2">
                <input type="number" class="form-control form-control-sm item-days-input" value="${escapeHtml(item.suggested_days || 30)}" min="1" placeholder="天數" required>
            </div>
            <div class="col-md-2">
                <input type="number" class="form-control form-control-sm item-sort-input" value="${escapeHtml(item.sort_order || 1)}" min="1" placeholder="順序">
            </div>
            <div class="col-md-1 text-end">
                <button type="button" class="btn btn-outline-danger btn-sm btn-remove-item-row"><i class="fa-solid fa-xmark"></i></button>
            </div>
        </div>
    `);
    $('#bundleItemsEditorList').append($row);
}

async function handleSaveBundle(e) {
    e.preventDefault();
    const mode = $('#formBundleMode').val();
    const bundleId = $('#formBundleId').val().trim();
    const now = AppDate.now('full');
    const user = getCurrentUser();
    const existing = appState.bundles.find(b => b.bundle_id === bundleId);

    const categoryId = ($('#formCategoryId').val() || 'ALL').trim();
    const regionCode = ($('#formRegionCode').val() || 'TW').trim();
    const bundleRow = [
        Number(bundleId) || bundleId,
        $('#formBundleCode').val().trim() || `BD-${bundleId}`,
        categoryId,
        regionCode,
        $('#formNameZh').val().trim(),
        $('#formNameEn').val().trim(),
        $('#formSummary').val().trim(),
        $('#formTargetHealthTag').val().trim(),
        Number($('#formBundlePrice').val()) || 0,
        $('#formCurrency').val(),
        parseInt($('#formTotalSv').val(), 10) || 0,
        $('#formImageUrl').val().trim(),
        Number($('#formSortOrder').val()) || 0,
        $('#formIsValid').val(),
        existing ? existing.created_by : user,
        existing ? existing.created_at : now,
        user,
        now
    ];

    const itemRows = [];
    $('#bundleItemsEditorList .bundle-item-editor-row').each(function (idx) {
        const prodCode = $(this).find('.item-product-select').val();
        if (!prodCode) return;
        const itemId = `BDI-${bundleId}-${String(idx + 1).padStart(2, '0')}`;
        itemRows.push([
            itemId,
            bundleId,
            prodCode,
            Number($(this).find('.item-qty-input').val()) || 1,
            Number($(this).find('.item-days-input').val()) || 30,
            Number($(this).find('.item-sort-input').val()) || (idx + 1),
            user,
            now,
            user,
            now
        ]);
    });

    try {
        AppLoading.show('儲存中...', '正在寫入《產品組合》與《產品組合明細》...');
        if (mode === 'UPDATE') {
            await SheetAdapter.updateRow(SHEET_NAMES.BUNDLES, bundleId, bundleRow, GAS_DEPLOY_ID.PRD, { silent: true });
            // 清除舊明細後重建
            await SheetAdapter.deleteRow(SHEET_NAMES.BUNDLE_ITEMS, bundleId, GAS_DEPLOY_ID.PRD, { silent: true }).catch(err => { console.warn('[PRD-Bundles] 清除舊組合明細失敗:', err); });
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.BUNDLES, bundleId, bundleRow, GAS_DEPLOY_ID.PRD, { silent: true });
        }

        for (const row of itemRows) {
            await SheetAdapter.createRow(SHEET_NAMES.BUNDLE_ITEMS, bundleId, row, GAS_DEPLOY_ID.PRD, { silent: true });
        }

        const newItems = itemRows.map(r => {
            const prd = appState.products.find(p => p.product_code === r[2]);
            return {
                bundle_item_id: r[0],
                bundle_id: r[1],
                product_id: r[2],
                quantity: r[3],
                usage_days: r[4],
                sort_order: r[5],
                created_by: r[6],
                created_at: r[7],
                modified_by: r[8],
                modified_at: r[9],
                product_code: r[2],
                qty: r[3],
                suggested_days: r[4],
                product_name: prd ? (prd.short_name || prd.name) : r[2],
                package_spec: prd ? prd.package_spec : '',
                unit_price: prd ? prd.price : 0,
                unit_sv: prd ? prd.sv_point : 0
            };
        });

        const updatedBundle = {
            bundle_id: String(bundleId),
            bundle_code: bundleRow[1],
            category_id: categoryId,
            region_code: regionCode,
            name_zh: bundleRow[4] || '未命名組合',
            name_en: bundleRow[5],
            summary: bundleRow[6],
            target_health_tag: bundleRow[7],
            bundle_price: bundleRow[8],
            currency: bundleRow[9],
            bundle_sv: bundleRow[10],
            image_url: bundleRow[11],
            sort_order: bundleRow[12],
            is_valid: bundleRow[13],
            created_by: bundleRow[14],
            created_at: bundleRow[15],
            modified_by: bundleRow[16],
            modified_at: bundleRow[17],
            items: newItems
        };

        if (Array.isArray(appState.bundleItems)) {
            appState.bundleItems = appState.bundleItems.filter(it => String(it.bundle_id) !== String(bundleId)).concat(newItems);
        }
        if (mode === 'UPDATE') {
            const idx = appState.bundles.findIndex(b => String(b.bundle_id) === String(bundleId));
            if (idx !== -1) appState.bundles[idx] = updatedBundle;
        } else {
            appState.bundles.push(updatedBundle);
        }
        appState.bundles.sort((a, b) => a.sort_order - b.sort_order);

        bootstrap.Modal.getInstance(document.getElementById('modalBundleForm')).hide();
        AppToast.success('產品組合已成功儲存至雲端試算表');
        refreshView();
    } catch (err) {
        AppToast.error(err.message || '儲存產品組合失敗');
    } finally {
        AppLoading.hide();
    }
}

function deleteBundle(bundleId) {
    AppDialog.confirm(
        `確定要自 Google 試算表中刪除產品組合【${escapeHtml(bundleId)}】嗎？`,
        async function () {
            try {
                AppLoading.show('刪除中...', `正在移除 ${bundleId}`);
                await SheetAdapter.deleteRow(SHEET_NAMES.BUNDLES, bundleId, GAS_DEPLOY_ID.PRD, { silent: true });
                await SheetAdapter.deleteRow(SHEET_NAMES.BUNDLE_ITEMS, bundleId, GAS_DEPLOY_ID.PRD, { silent: true }).catch(err => { console.warn('[PRD-Bundles] 刪除組合明細失敗:', err); });
                appState.bundles = appState.bundles.filter(b => String(b.bundle_id) !== String(bundleId));
                if (Array.isArray(appState.bundleItems)) {
                    appState.bundleItems = appState.bundleItems.filter(it => String(it.bundle_id) !== String(bundleId));
                }
                AppToast.success('已刪除該產品組合');
                refreshView();
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            } finally {
                AppLoading.hide();
            }
        },
        { title: '確認刪除產品組合', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

// ==========================================================================
// 7.1 沙盒試算器
// ==========================================================================
function renderSandboxPool() {
    const kw = ($('#sandboxProductFilter').val() || '').trim().toLowerCase();
    const $pool = $('#sandboxProductPool').empty();
    const filtered = appState.products.filter(p => {
        if (p.region_code !== 'TW' && p.region_code !== '') return false;
        if (!kw) return true;
        return `${p.product_code} ${p.name} ${p.short_name}`.toLowerCase().includes(kw);
    });

    if (!filtered.length) {
        $pool.html('<div class="col-12 text-muted small py-3 text-center">無符合條件的產品主檔單品</div>');
        return;
    }

    filtered.forEach(p => {
        $pool.append(`
            <div class="col-12 col-sm-6">
                <button type="button" class="sandbox-prod-btn" onclick="addSandboxProduct('${escapeHtml(p.product_code)}')">
                    <div class="d-flex justify-content-between align-items-center">
                        <span class="fw-bold text-light small">${escapeHtml(p.short_name || p.name)}</span>
                        <span class="badge bg-primary bg-opacity-25 text-info">${escapeHtml(formatSV(p.sv_point))} SV</span>
                    </div>
                    <div class="d-flex justify-content-between text-muted mt-1" style="font-size:0.75rem;">
                        <span>${escapeHtml(p.product_code)}</span>
                        <span>${escapeHtml(formatCurrency(p.price, p.currency))}</span>
                    </div>
                </button>
            </div>
        `);
    });
}

function addSandboxProduct(productCode) {
    const prd = appState.products.find(p => p.product_code === productCode);
    if (!prd) return;
    const existing = appState.sandbox.find(s => s.product_code === productCode);
    if (existing) {
        existing.qty += 1;
    } else {
        appState.sandbox.push({ ...prd, qty: 1, suggested_days: 30 });
    }
    renderSandboxSummary();
}

function removeSandboxProduct(idx) {
    appState.sandbox.splice(idx, 1);
    renderSandboxSummary();
}

function renderSandboxSummary() {
    const $list = $('#sandboxSelectedList').empty();
    if (!appState.sandbox.length) {
        $list.html('<div class="text-muted small text-center py-4">尚未挑選任何單品，請點擊左側單品加入</div>');
        $('#sandboxTotalPrice').text('NT$ 0');
        $('#sandboxTotalSv').text('0 SV');
        return;
    }

    let totalPrice = 0;
    let totalSv = 0;
    appState.sandbox.forEach((item, idx) => {
        totalPrice += item.price * item.qty;
        totalSv += item.sv_point * item.qty;
        $list.append(`
            <div class="d-flex justify-content-between align-items-center py-2 border-bottom border-secondary border-opacity-10">
                <div>
                    <div class="text-light small fw-bold">${escapeHtml(item.short_name || item.name)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(formatCurrency(item.price, item.currency))} × ${escapeHtml(item.qty)}</div>
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" onclick="removeSandboxProduct(${idx})">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `);
    });
    $('#sandboxTotalPrice').text(formatCurrency(totalPrice, 'TWD'));
    $('#sandboxTotalSv').text(`${formatSV(totalSv)} SV`);
}

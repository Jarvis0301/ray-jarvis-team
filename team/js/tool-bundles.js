// ==========================================================================
// 團隊版：組合推薦與客製配盤 (team/js/tool-bundles.js)
// 對接 Google Sheets: 01_產品 (產品組合 / 產品組合明細 / 產品主檔)
// ==========================================================================

// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const SHEET_NAMES = {
    BUNDLES: APP_CONFIG.SHEET_NAMES.PRD.BUNDLES,
    BUNDLE_ITEMS: APP_CONFIG.SHEET_NAMES.PRD.BUNDLE_ITEMS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS
};

const DIMENSION_LABELS = {
    DIGEST: '腸道機能',
    IMMUNE: '免疫調節',
    ENERGY: '精神活力',
    SLEEP: '睡眠舒壓',
    METABOLISM: '新陳代謝',
    CIRCULATION: '循環健康'
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    bundles: [],
    products: [],
    activeDimension: 'ALL',
    searchKeyword: '',
    mode: 'classic',
    selectedBundle: null,
    customItems: []
};

let isInitialized = false;

// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;
    bindEvents();
    await fetchGoogleSheetsData();
}

function bindEvents() {
    $('#teamDimensionTags').on('click', '.filter-pill-btn', function () {
        $('#teamDimensionTags .filter-pill-btn').removeClass('active');
        $(this).addClass('active');
        appState.activeDimension = $(this).data('dimension');
        renderBundlesGrid();
    });

    $('#teamBundleSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim();
        renderBundlesGrid();
    });

    $('#customProdSearch').on('input', renderCustomPool);

    $('#btnModeClassic').on('click', function () {
        appState.mode = 'classic';
        $(this).addClass('active btn-secondary').removeClass('btn-outline-secondary');
        $('#btnModeCustom').removeClass('active btn-secondary').addClass('btn-outline-secondary');
        $('#viewClassicMode').removeClass('d-none');
        $('#viewCustomMode').addClass('d-none');
        updateTacticalBar();
    });

    $('#btnModeCustom').on('click', function () {
        appState.mode = 'custom';
        $(this).addClass('active btn-secondary').removeClass('btn-outline-secondary');
        $('#btnModeClassic').removeClass('active btn-secondary').addClass('btn-outline-secondary');
        $('#viewCustomMode').removeClass('d-none');
        $('#viewClassicMode').addClass('d-none');
        updateTacticalBar();
    });

    $('#btnClearCustomItems').on('click', () => {
        appState.customItems = [];
        renderCustomWorkingList();
        updateTacticalBar();
    });

    $('#btnOpenPrescription').on('click', openPrescriptionModal);
    $('#btnCopyLineScript').on('click', copyLineScript);
}

// ==========================================================================
// 4. 資料讀取與解析 (Data Fetch & Parse)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>同步組合推薦資料庫...', '讀取產品組合與產品主檔...');
    try {
        const [rawBundles, rawBundleItems, rawProducts] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLES).catch(err => { console.warn('[TOOL-BUNDLES] 讀取產品組合失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLE_ITEMS).catch(err => { console.warn('[TOOL-BUNDLES] 讀取產品組合明細失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[TOOL-BUNDLES] 讀取產品主檔失敗:', err); return []; })
        ]);

        appState.products = rawProducts.map(r => ({
            product_code: getVal(r, 0, ''),
            region_code: getVal(r, 1, 'TW'),
            name: getVal(r, 3, ''),
            short_name: getVal(r, 4, ''),
            package_spec: getVal(r, 9, ''),
            price: parseFloat(getVal(r, 16, '0')) || 0,
            currency: getVal(r, 17, 'TWD'),
            sv_point: parseInt(getVal(r, 18, '0'), 10) || 0,
            is_valid: getVal(r, 23, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N'
        })).filter(p => p.product_code && p.name);

        const bundleItems = rawBundleItems.map(r => ({
            bundle_item_id: getVal(r, 0, ''),
            bundle_id: getVal(r, 1, ''),
            product_id: getVal(r, 2, ''),
            quantity: parseInt(getVal(r, 3, '1'), 10) || 1,
            usage_days: parseInt(getVal(r, 4, '30'), 10) || 30,
            sort_order: parseInt(getVal(r, 5, '0'), 10) || 0
        })).filter(i => i.bundle_id && i.product_id);

        appState.bundles = rawBundles.map(r => {
            const bundleId = getVal(r, 0, '');
            const bundleCode = getVal(r, 1, '');
            const items = bundleItems
                .filter(it => String(it.bundle_id) === String(bundleId))
                .sort((a, b) => a.sort_order - b.sort_order)
                .map(it => {
                    const prd = appState.products.find(p => p.product_code === it.product_id);
                    return {
                        ...it,
                        product_code: it.product_id,
                        qty: it.quantity,
                        suggested_days: it.usage_days,
                        product_name: prd ? (prd.short_name || prd.name) : it.product_id,
                        price: prd ? prd.price : 0,
                        sv_point: prd ? prd.sv_point : 0,
                        currency: prd ? prd.currency : 'TWD'
                    };
                });

            return {
                bundle_id: bundleId,
                bundle_code: bundleCode,
                category_id: getVal(r, 2, 'ALL') || 'ALL',
                region_code: getVal(r, 3, 'TW') || 'TW',
                name_zh: getVal(r, 4, '未命名組合'),
                summary: getVal(r, 6, ''),
                target_health_tag: getVal(r, 7, ''),
                bundle_price: parseFloat(getVal(r, 8, '0')) || 0,
                currency: getVal(r, 9, 'TWD'),
                bundle_sv: parseInt(getVal(r, 10, '0'), 10) || 0,
                sort_order: parseInt(getVal(r, 12, '0'), 10) || 0,
                is_valid: getVal(r, 13, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
                items
            };
        }).filter(b => b.bundle_id && b.is_valid === 'Y').sort((a, b) => a.sort_order - b.sort_order);

        if (appState.bundles.length && !appState.selectedBundle) {
            selectBundle(appState.bundles[0].bundle_id);
        } else {
            updateTacticalBar();
        }

        renderBundlesGrid();
        renderCustomPool();
        renderCustomWorkingList();
    } catch (err) {
        console.error('團隊版組合推薦載入失敗:', err);
        AppToast.error('無法讀取雲端試算表資料');
    } finally {
        AppLoading.hide();
    }
}


// ==========================================================================
// 5. 輔助運算與統計 (Utilities & Summary)
// ==========================================================================
function getCurrentSummary() {
    if (appState.mode === 'classic' && appState.selectedBundle) {
        const b = appState.selectedBundle;
        const maxDays = b.items.length ? Math.max(...b.items.map(i => i.suggested_days || 30)) : 30;
        return {
            title: b.name_zh,
            items: b.items,
            totalPrice: b.bundle_price,
            totalSV: b.bundle_sv,
            currency: b.currency,
            days: maxDays
        };
    }

    const totalPrice = appState.customItems.reduce((s, i) => s + (i.price || 0) * i.qty, 0);
    const totalSV = appState.customItems.reduce((s, i) => s + (i.sv_point || 0) * i.qty, 0);
    return {
        title: '客製化調配方案',
        items: appState.customItems,
        totalPrice,
        totalSV,
        currency: 'TWD',
        days: 30
    };
}

// ==========================================================================
// 6. 視圖渲染 (Rendering)
// ==========================================================================
function renderBundlesGrid() {
    const $grid = $('#teamBundlesGrid').empty();
    const filtered = appState.bundles.filter(b => {
        if (appState.activeDimension !== 'ALL') {
            const dims = (b.target_health_tag || '').split(/[,、\s]+/).filter(Boolean);
            if (!dims.includes(appState.activeDimension)) return false;
        }
        if (appState.searchKeyword) {
            const kw = appState.searchKeyword.toLowerCase();
            const itemText = b.items.map(i => i.product_name).join(' ').toLowerCase();
            if (!`${b.bundle_code} ${b.name_zh} ${b.summary} ${itemText}`.toLowerCase().includes(kw)) return false;
        }
        return true;
    });

    $('#bundlesCountText').text(`共 ${filtered.length} 組配方`);

    if (!filtered.length) {
        $grid.html(`
            <div class="col-12 text-center py-5 card">
                <i class="fa-solid fa-boxes-stacked fs-1 text-muted mb-3"></i>
                <h6 class="text-light">目前尚無符合條件的推薦組合</h6>
                <p class="text-muted small mb-2">請先於核心版《產品組合》建立套裝，或切換至右上角「客製配盤」自由搭配單品。</p>
            </div>
        `);
        return;
    }

    filtered.forEach(b => {
        const isSelected = appState.selectedBundle && appState.selectedBundle.bundle_id === b.bundle_id;
        const dimsHtml = (b.target_health_tag || '').split(/[,、\s]+/).filter(Boolean).map(d =>
            `<span class="badge bg-info bg-opacity-25 text-info me-1">${escapeHtml(DIMENSION_LABELS[d.toUpperCase()] || d)}</span>`
        ).join('');

        const itemsHtml = b.items.map(it => `
            <div class="d-flex justify-content-between small py-1 border-bottom border-secondary border-opacity-10">
                <span class="text-light">${escapeHtml(it.product_name)}</span>
                <span class="text-info">× ${escapeHtml(it.qty)}</span>
            </div>
        `).join('') || '<div class="text-muted small">無明細</div>';

        $grid.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <article class="card team-bundle-card h-100 ${isSelected ? 'selected' : ''}">
                    <div class="card-body d-flex flex-column justify-content-between">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <span class="text-key small">${escapeHtml(b.bundle_code || b.bundle_id)}</span>
                                <div>${dimsHtml}</div>
                            </div>
                            <h5 class="fw-bold text-light mb-1">${escapeHtml(b.name_zh)}</h5>
                            <p class="text-muted small mb-3">${escapeHtml(b.summary || '')}</p>
                            <div class="mb-3">${itemsHtml}</div>
                        </div>
                        <div class="border-top border-secondary border-opacity-25 pt-3">
                            <div class="d-flex justify-content-between align-items-center mb-3">
                                <span class="h5 fw-bold text-price-total mb-0">${escapeHtml(formatCurrency(b.bundle_price, b.currency))}</span>
                                <span class="badge bg-primary">${escapeHtml(formatSV(b.bundle_sv))} SV</span>
                            </div>
                            <button type="button" class="btn ${isSelected ? 'btn-info text-dark fw-bold' : 'btn-outline-info'} btn-sm w-100 rounded-pill" onclick="selectBundle('${escapeHtml(b.bundle_id)}')">
                                ${isSelected ? '<i class="fa-solid fa-check me-1"></i> 已選用此方案' : '選用並試算'}
                            </button>
                        </div>
                    </div>
                </article>
            </div>
        `);
    });
}

function renderCustomPool() {
    const kw = ($('#customProdSearch').val() || '').trim().toLowerCase();
    const $pool = $('#customProdPool').empty();
    const list = appState.products.filter(p => {
        if (p.region_code && p.region_code !== 'TW') return false;
        if (!kw) return true;
        return `${p.product_code} ${p.name} ${p.short_name}`.toLowerCase().includes(kw);
    });

    list.forEach(p => {
        $pool.append(`
            <div class="col-12 col-sm-6">
                <button type="button" class="btn btn-outline-secondary btn-sm w-100 text-start p-2" onclick="addCustomProduct('${escapeHtml(p.product_code)}')">
                    <div class="d-flex justify-content-between">
                        <span class="fw-bold text-light">${escapeHtml(p.short_name || p.name)}</span>
                        <span class="text-sv-unit">${escapeHtml(formatSV(p.sv_point))} SV</span>
                    </div>
                    <div class="small text-muted">${escapeHtml(p.product_code)} ・ ${escapeHtml(formatCurrency(p.price, p.currency))}</div>
                </button>
            </div>
        `);
    });
}



function renderCustomWorkingList() {
    const $list = $('#customWorkingList').empty();
    if (!appState.customItems.length) {
        $list.html('<div class="text-muted small text-center py-4">尚未加入任何單品</div>');
        return;
    }
    appState.customItems.forEach((it, idx) => {
        $list.append(`
            <div class="d-flex justify-content-between align-items-center p-2 rounded border border-secondary border-opacity-25">
                <div>
                    <div class="fw-bold text-light small">${escapeHtml(it.product_name)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(formatCurrency(it.price, it.currency))} / ${escapeHtml(formatSV(it.sv_point))} SV</div>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <button type="button" class="btn btn-outline-secondary btn-sm py-0 px-2" onclick="adjustCustomQty(${idx}, -1)">-</button>
                    <span class="fw-bold text-warning">${escapeHtml(it.qty)}</span>
                    <button type="button" class="btn btn-outline-secondary btn-sm py-0 px-2" onclick="adjustCustomQty(${idx}, 1)">+</button>
                </div>
            </div>
        `);
    });
}


function updateTacticalBar() {
    const s = getCurrentSummary();
    $('#barBundleTitle').text(s.title);
    $('#barTotalPrice').text(formatCurrency(s.totalPrice, s.currency));
    $('#barTotalSV').text(`${formatSV(s.totalSV)} SV`);
}

// ==========================================================================
// 7. 互動操作與處方 Modal (Actions & Modals)
// ==========================================================================
function selectBundle(bundleId) {
    const b = appState.bundles.find(x => x.bundle_id === bundleId);
    if (!b) return;
    appState.selectedBundle = b;
    appState.customItems = b.items.map(it => ({ ...it }));
    renderBundlesGrid();
    renderCustomWorkingList();
    updateTacticalBar();
}

function addCustomProduct(productCode) {
    const prd = appState.products.find(p => p.product_code === productCode);
    if (!prd) return;
    const existing = appState.customItems.find(i => i.product_code === productCode);
    if (existing) {
        existing.qty += 1;
    } else {
        appState.customItems.push({
            product_code: prd.product_code,
            product_name: prd.short_name || prd.name,
            price: prd.price,
            sv_point: prd.sv_point,
            currency: prd.currency,
            qty: 1,
            suggested_days: 30
        });
    }
    renderCustomWorkingList();
    updateTacticalBar();
}

function adjustCustomQty(idx, delta) {
    const item = appState.customItems[idx];
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) {
        appState.customItems.splice(idx, 1);
    }
    renderCustomWorkingList();
    updateTacticalBar();
}

function openPrescriptionModal() {
    const s = getCurrentSummary();
    $('#modalPlanTitle').text(`推薦方案 - ${s.title}`);
    const $tbody = $('#tableModalItems tbody').empty();
    s.items.forEach(it => {
        $tbody.append(`
            <tr>
                <td class="fw-bold text-light">${escapeHtml(it.product_name)}</td>
                <td class="text-end">${escapeHtml(it.qty)}</td>
                <td class="text-end">${escapeHtml(it.suggested_days || 30)} 天</td>
                <td class="text-end text-price-unit">${escapeHtml(formatCurrency((it.price || 0) * it.qty, s.currency))}</td>
            </tr>
        `);
    });
    const dailyCost = s.days > 0 ? Math.round(s.totalPrice / s.days) : 0;
    $('#modalTotalPrice').text(formatCurrency(s.totalPrice, s.currency));
    $('#modalCostDay').text(`${formatCurrency(dailyCost, s.currency)} / 天`);
    $('#modalTotalSV').text(`${formatSV(s.totalSV)} SV`);
    new bootstrap.Modal(document.getElementById('modalPrescription')).show();
}

function copyLineScript() {
    const s = getCurrentSummary();
    const lines = s.items.map(it => `▪ ${it.product_name} × ${it.qty}（建議 ${it.suggested_days || 30} 天）`).join('\n');
    const dailyCost = s.days > 0 ? Math.round(s.totalPrice / s.days) : 0;
    const script = `親愛的朋友您好 😊！\n\n根據您的需求，為您規劃這套【${s.title}】：\n\n${lines}\n\n💡 專案優惠價：${formatCurrency(s.totalPrice, s.currency)}\n🌿 平均每天只要：${formatCurrency(dailyCost, s.currency)}\n\n有任何食用方式或搭配細節，隨時都可以問我唷！`;

    navigator.clipboard.writeText(script).then(() => {
        AppToast.success('已複製 LINE 推薦話術至剪貼簿');
    }).catch(err => {
        console.warn('[TOOL-BUNDLES] 複製 LINE 話術至剪貼簿失敗:', err);
        AppToast.warning('複製失敗，請手動複製');
    });
}

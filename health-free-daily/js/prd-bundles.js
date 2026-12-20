// ==========================================================================
// 公開版：產品組合 (health-free-daily/js/prd-bundles.js)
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

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    bundles: [],
    activeDimension: 'ALL',
    highlightBundleId: '',
    searchKeyword: ''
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
    restoreFromUrl();
    bindEvents();
    await fetchGoogleSheetsData();
}


function bindEvents() {
    $('#publicDimensionPills').on('click', '.filter-pill-btn', function () {
        $('#publicDimensionPills .filter-pill-btn').removeClass('active');
        $(this).addClass('active');
        appState.activeDimension = $(this).data('dimension');
        renderBundles();
    });

    $('#publicBundleSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim();
        renderBundles();
    });
}

// ==========================================================================
// 4. 資料讀取與解析 (Data Fetch & Parse)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-leaf text-success me-1"></i>載入精選調理方案...', '正在同步最新產品組合...');
    try {
        const [rawBundles, rawBundleItems, rawProducts] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLES).catch(err => { console.warn('[PORTAL] 載入產品組合失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLE_ITEMS).catch(err => { console.warn('[PORTAL] 載入產品組合明細失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[PORTAL] 載入產品主檔失敗:', err); return []; })
        ]);

        const products = rawProducts.map(r => ({
            product_code: getVal(r, 0, ''),
            name: getVal(r, 3, ''),
            short_name: getVal(r, 4, ''),
            package_spec: getVal(r, 9, ''),
            price: parseFloat(getVal(r, 16, '0')) || 0,
            currency: getVal(r, 17, 'TWD')
        })).filter(p => p.product_code);

        const bundleItems = rawBundleItems.map(r => ({
            bundle_id: getVal(r, 0, ''),
            product_id: getVal(r, 1, ''),
            quantity: parseInt(getVal(r, 2, '1'), 10) || 1,
            usage_days: parseInt(getVal(r, 3, '30'), 10) || 30,
            sort_order: parseInt(getVal(r, 4, '0'), 10) || 0
        })).filter(i => i.bundle_id && i.product_id);

        appState.bundles = rawBundles.map(r => {
            const bundleId = getVal(r, 0, '');
            const bundleCode = getVal(r, 1, '');
            const items = bundleItems
                .filter(it => String(it.bundle_id) === String(bundleId))
                .sort((a, b) => a.sort_order - b.sort_order)
                .map(it => {
                    const prd = products.find(p => p.product_code === it.product_id);
                    return {
                        ...it,
                        qty: it.quantity,
                        suggested_days: it.usage_days,
                        product_name: prd ? (prd.short_name || prd.name) : it.product_id,
                        package_spec: prd ? prd.package_spec : ''
                    };
                });

            const maxDays = items.length ? Math.max(...items.map(i => i.usage_days || 30)) : 30;
            return {
                bundle_id: bundleId,
                bundle_code: bundleCode,
                name_zh: getVal(r, 2, '精選調理組合'),
                name_en: getVal(r, 3, ''),
                summary: getVal(r, 4, ''),
                target_health_tag: getVal(r, 5, ''),
                bundle_price: parseFloat(getVal(r, 6, '0')) || 0,
                currency: getVal(r, 7, 'TWD'),
                bundle_sv: parseInt(getVal(r, 8, '0'), 10) || 0,
                image_url: getVal(r, 9, ''),
                sort_order: parseInt(getVal(r, 10, '0'), 10) || 0,
                is_valid: getVal(r, 11, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
                days_supply: maxDays,
                items
            };
        })
        .filter(b => b.bundle_id && b.is_valid === 'Y')
        .sort((a, b) => a.sort_order - b.sort_order);

        renderBundles();
    } catch (err) {
        console.error('載入公開版產品組合失敗:', err);
        AppToast.error('無法載入產品組合資料');
    } finally {
        AppLoading.hide();
    }
}

// ==========================================================================
// 5. 參數解析與輔助工具 (Utilities)
// ==========================================================================
function restoreFromUrl() {
    const params = new URLSearchParams(window.location.search);
    const dim = params.get('dim') || '';
    if (dim) {
        appState.activeDimension = dim;
        $('#publicDimensionPills .filter-pill-btn')
            .removeClass('active')
            .filter((_, el) => $(el).attr('data-dimension') === dim)
            .addClass('active');
    }
    const bundle = params.get('bundle');
    if (bundle) {
        appState.highlightBundleId = bundle;
    }
}

// ==========================================================================
// 6. 視圖渲染 (Rendering)
// ==========================================================================
function renderBundles() {
    const $grid = $('#publicBundlesGrid').empty();
    const filtered = appState.bundles.filter(b => {
        if (appState.activeDimension !== 'ALL') {
            const dims = (b.target_health_tag || '').split(/[,、\s]+/).filter(Boolean);
            if (!dims.includes(appState.activeDimension)) return false;
        }
        if (appState.searchKeyword) {
            const kw = appState.searchKeyword.toLowerCase();
            const itemText = b.items.map(i => i.product_name).join(' ').toLowerCase();
            if (!`${b.name_zh} ${b.summary} ${itemText}`.toLowerCase().includes(kw)) return false;
        }
        return true;
    });

    if (!filtered.length) {
        $grid.html(`
            <div class="col-12 text-center py-5 glass-panel">
                <i class="fa-solid fa-seedling fs-1 text-success opacity-50 mb-3"></i>
                <h5 class="text-light">目前尚無上架的調理組合</h5>
                <p class="text-muted small mb-3">建議先透過健康問卷了解您的體質需求，或直接預約一對一諮詢。</p>
                <a href="./ctc-quiz.html" class="btn btn-success btn-sm rounded-pill px-4">前往填寫健康問卷</a>
            </div>
        `);
        return;
    }

    filtered.forEach(b => {
        const isHighlighted = appState.highlightBundleId && (String(b.bundle_id) === String(appState.highlightBundleId) || b.bundle_code === appState.highlightBundleId);
        const dailyCost = b.days_supply > 0 ? Math.round(b.bundle_price / b.days_supply) : 0;
        const dimsHtml = (b.target_health_tag || '').split(/[,、\s]+/).filter(Boolean).map(d =>
            `<span class="badge bg-success bg-opacity-25 text-success border border-success border-opacity-25 me-1">${escapeHtml(d)}</span>`
        ).join('');

        const itemsHtml = b.items.map(it => `
            <div class="public-item-row d-flex justify-content-between align-items-center mb-2">
                <div>
                    <div class="text-light small fw-bold">${escapeHtml(it.product_name)}</div>
                    <div class="text-muted" style="font-size:0.75rem;">${escapeHtml(it.package_spec || '標準規格')} ・ 建議 ${escapeHtml(it.suggested_days)} 天</div>
                </div>
                <span class="badge bg-success bg-opacity-25 text-success border border-success border-opacity-25">× ${escapeHtml(it.qty)}</span>
            </div>
        `).join('') || '<div class="text-muted small">請洽健康顧問取得搭配明細</div>';

        const safeBundleIdJs = escapeHtml(String(b.bundle_id || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
        $grid.append(`
            <div class="col-12 col-lg-6">
                <article class="card public-bundle-card h-100 ${isHighlighted ? 'highlighted' : ''}">
                    <div class="card-body d-flex flex-column justify-content-between">
                        <div>
                            <div class="d-flex justify-content-between align-items-start mb-2">
                                <div>${dimsHtml}</div>
                                ${isHighlighted ? '<span class="badge bg-warning text-dark">問卷推薦方案</span>' : ''}
                            </div>
                            <h4 class="fw-bold text-light mb-1">${escapeHtml(b.name_zh)}</h4>
                            <p class="text-muted small mb-3">${escapeHtml(b.summary || '專為日常健康保養調配之協同配方。')}</p>
                            <div class="mb-3">${itemsHtml}</div>
                        </div>
                        <div class="border-top border-secondary border-opacity-25 pt-3">
                            <div class="d-flex justify-content-between align-items-end mb-3">
                                <div>
                                    <div class="text-muted small">組合優惠價</div>
                                    <div class="h4 fw-bold text-warning mb-0">${escapeHtml(formatCurrency(b.bundle_price, b.currency))}</div>
                                </div>
                                <div class="text-end">
                                    <div class="text-muted small">平均每日</div>
                                    <div class="fw-bold text-success">${escapeHtml(formatCurrency(dailyCost, b.currency))} / 天</div>
                                </div>
                            </div>
                            <div class="d-flex gap-2">
                                <button class="btn btn-outline-success btn-sm flex-grow-1 rounded-pill" onclick="openPublicBundleDetail('${safeBundleIdJs}')">
                                    <i class="fa-solid fa-magnifying-glass me-1"></i>查看搭配詳情
                                </button>
                                <a href="./ctc-consultation.html?bundle=${escapeHtml(encodeURIComponent(b.bundle_id))}" class="btn btn-success btn-sm flex-grow-1 rounded-pill">
                                    <i class="fa-solid fa-comments me-1"></i>諮詢此方案
                                </a>
                            </div>
                        </div>
                    </div>
                </article>
            </div>
        `);
    });
}

// ==========================================================================
// 7. 互動操作與 Modal (Actions & Modals)
// ==========================================================================
function openPublicBundleDetail(bundleId) {
    const b = appState.bundles.find(x => x.bundle_id === bundleId);
    if (!b) return;
    $('#modalPublicModalTitle').text(b.name_zh);
    const itemsRows = b.items.map(it => `
        <tr>
            <td class="fw-bold text-light">${escapeHtml(it.product_name)}</td>
            <td>${escapeHtml(it.package_spec || '-')}</td>
            <td>${escapeHtml(it.qty)}</td>
            <td>${escapeHtml(it.suggested_days)} 天</td>
        </tr>
    `).join('');

    $('#modalPublicModalBody').html(`
        <p class="text-muted">${escapeHtml(b.summary || '')}</p>
        <div class="table-responsive mb-3">
            <table class="table table-sm table-bordered align-middle">
                <thead><tr><th>產品名稱</th><th>規格</th><th>數量</th><th>建議食用天數</th></tr></thead>
                <tbody>${itemsRows}</tbody>
            </table>
        </div>
        <div class="alert alert-success bg-success bg-opacity-10 border-success border-opacity-25 small mb-0">
            <i class="fa-solid fa-lightbulb me-1"></i>保健食品非藥品，建議維持 30～90 天規律補充並搭配每日足夠飲水。
        </div>
    `);
    new bootstrap.Modal(document.getElementById('modalPublicBundle')).show();
}

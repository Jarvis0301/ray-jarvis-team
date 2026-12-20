// ==========================================================================
// 核心版：見證管理中台 (hub/js/prd-testimonials.js)
// 對接 Google Sheets:
//   - 04_產品 (prd_testimonials / prd_testimonial_rels / prd_testimonial_images / prd_products)
//   - 08_系統 (sys_compliance_keywords)
// ==========================================================================

const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD,
    SYS: APP_CONFIG.SHEETS.SYS
};

const GAS_DEPLOY_ID = {
    PRD: APP_CONFIG.GAS.PRD
};

const SHEET_NAMES = {
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    TESTIMONIALS: APP_CONFIG.SHEET_NAMES.PRD.TESTIMONIALS,
    TESTIMONIAL_RELS: APP_CONFIG.SHEET_NAMES.PRD.TESTIMONIAL_RELS,
    TESTIMONIAL_IMAGES: APP_CONFIG.SHEET_NAMES.PRD.TESTIMONIAL_IMAGES,
    COMPLIANCE_KEYWORDS: APP_CONFIG.SHEET_NAMES.SYS.COMPLIANCE_KEYWORDS
};

const FALLBACK_COMPLIANCE_KEYWORDS = [
    { kw_id: 'KW-DEF-01', keyword: '治療', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '調理體質', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-02', keyword: '根治', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '健康維持', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-03', keyword: '痊癒', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '調節生理機能', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-04', keyword: '消炎', risk_level: '高度', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '舒適順暢', suggested_action: '建議替換', is_active: true },
    { kw_id: 'KW-DEF-05', keyword: '發炎', risk_level: '高度', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '不適感', suggested_action: '建議替換', is_active: true },
    { kw_id: 'KW-DEF-06', keyword: '降血糖', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '促進新陳代謝', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-07', keyword: '降血脂', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '維持循環健康', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-08', keyword: '降血壓', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '滋補強身', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-09', keyword: '抗癌', risk_level: '極高', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '增強體力', suggested_action: '強制阻擋', is_active: true },
    { kw_id: 'KW-DEF-10', keyword: '減肥', risk_level: '高度', category_type: '療效宣稱', target_region: '全部', legal_basis: '食安法第28條', recommended_replacement: '促進腸道蠕動', suggested_action: '建議替換', is_active: true }
];

let appState = {
    testimonials: [],
    rels: [],
    images: [],
    products: [],
    complianceKeywords: [],
    viewMode: 'cards'
};

let dataTableTestimonials = null;
let isInitialized = false;

// ==========================================================================
// 1. 生命週期與初始化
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

// ==========================================================================
// 2. 共用工具函式
// ==========================================================================
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseBoolYN(raw, defaultVal = false) {
    const val = String(raw ?? '').trim().toUpperCase();
    if (val === 'Y' || val === 'TRUE' || val === '1' || val === '是') return true;
    if (val === 'N' || val === 'FALSE' || val === '0' || val === '否') return false;
    return defaultVal;
}

function resolveImageUrl(url) {
    const clean = String(url ?? '').trim();
    if (!clean) return '';
    const driveMatch = clean.match(/\/d\/([a-zA-Z0-9_-]+)/) || clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return clean;
}

function getSafeUser() {
    if (typeof getCurrentUser === 'function') {
        return getCurrentUser() || 'SYSTEM';
    }
    return 'SYSTEM';
}

function getNowTimestamp() {
    if (window.AppDate && typeof AppDate.now === 'function') {
        return AppDate.now('full');
    }
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// ==========================================================================
// 3. Google Sheets 讀取與資料組裝
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步見證資料庫...', '讀取見證主檔、關連產品、見證圖片與合規詞庫...');
    try {
        const [rawTestimonials, rawRels, rawImages, rawProducts, rawKeywords] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TESTIMONIALS).catch(err => { console.warn('[prd-testimonials] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TESTIMONIAL_RELS).catch(err => { console.warn('[prd-testimonials] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TESTIMONIAL_IMAGES).catch(err => { console.warn('[prd-testimonials] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[prd-testimonials] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.COMPLIANCE_KEYWORDS).catch(err => { console.warn('[prd-testimonials] 雲端資料讀取失敗:', err); return []; })
        ]);

        appState.products = parseProductsTable(rawProducts);
        appState.rels = parseTestimonialRelsTable(rawRels);
        appState.images = parseTestimonialImagesTable(rawImages);
        appState.complianceKeywords = parseComplianceKeywordsTable(rawKeywords);
        appState.testimonials = parseTestimonialsTable(rawTestimonials, appState.rels, appState.images, appState.products);

        populateProductFiltersAndCheckboxes();
        renderComplianceDictTable();
        refreshView();

        AppToast.success(`已同步 ${appState.testimonials.length} 筆見證、${appState.complianceKeywords.length} 條合規詞庫`);
    } catch (err) {
        console.error('[prd-testimonials] 資料讀取失敗:', err);
        AppToast.error('無法讀取雲端試算表，請檢查網路或權限設定');
    } finally {
        AppLoading.hide();
    }
}

function parseProductsTable(rows) {
    const seen = new Set();
    const list = [];
    rows.forEach((r, idx) => {
        const code = getVal(r, 0, `SKU_${idx + 1}`);
        const region = getVal(r, 1, 'TW').toUpperCase();
        const name = getVal(r, 3, '');
        const shortName = getVal(r, 4, '');
        const isValid = getVal(r, 23, 'Y').toUpperCase() === 'Y';
        if (!code || !name || seen.has(code)) return;
        seen.add(code);
        list.push({
            product_id: code,
            region_code: region,
            name: name,
            short_name: shortName || name,
            is_valid: isValid
        });
    });
    return list;
}

function parseTestimonialRelsTable(rows) {
    return rows.map(r => ({
        testimonial_rel_id: getVal(r, 0, ''),
        product_id: getVal(r, 1, ''),
        testimonial_id: getVal(r, 2, ''),
        sort_order: parseInt(getVal(r, 3, '0'), 10) || 0,
        created_by: getVal(r, 4, 'SYSTEM'),
        created_at: getVal(r, 5, ''),
        modified_by: getVal(r, 6, 'SYSTEM'),
        modified_at: getVal(r, 7, '')
    })).filter(rel => rel.testimonial_id && rel.product_id);
}

function parseTestimonialImagesTable(rows) {
    return rows.map(r => ({
        testimonial_image_id: getVal(r, 0, ''),
        testimonial_id: getVal(r, 1, ''),
        image_url: getVal(r, 2, ''),
        caption: getVal(r, 3, ''),
        sort_order: parseInt(getVal(r, 4, '0'), 10) || 0,
        created_by: getVal(r, 5, 'SYSTEM'),
        created_at: getVal(r, 6, ''),
        modified_by: getVal(r, 7, 'SYSTEM'),
        modified_at: getVal(r, 8, '')
    })).filter(img => img.testimonial_id && img.image_url);
}

function parseComplianceKeywordsTable(rows) {
    const parsed = rows.map(r => ({
        kw_id: getVal(r, 0, ''),
        keyword: getVal(r, 1, ''),
        risk_level: getVal(r, 2, '高度'),
        category_type: getVal(r, 3, '療效宣稱'),
        target_region: getVal(r, 4, '全部'),
        legal_basis: getVal(r, 5, ''),
        recommended_replacement: getVal(r, 6, ''),
        suggested_action: getVal(r, 7, '建議替換'),
        is_active: parseBoolYN(getVal(r, 8, 'Y'), true)
    })).filter(k => k.keyword && k.is_active);

    return parsed.length > 0 ? parsed : FALLBACK_COMPLIANCE_KEYWORDS;
}

function parseTestimonialsTable(rows, rels, images, products) {
    const productMap = new Map(products.map(p => [p.product_id, p]));

    return rows.map((r, idx) => {
        const id = getVal(r, 0, `TST-${idx + 1}`);
        const relatedRels = rels
            .filter(rel => rel.testimonial_id === id)
            .sort((a, b) => a.sort_order - b.sort_order);

        const relatedProducts = relatedRels.map(rel => {
            const p = productMap.get(rel.product_id);
            return {
                product_id: rel.product_id,
                name: p ? p.short_name : rel.product_id
            };
        });

        const itemImages = images
            .filter(img => img.testimonial_id === id)
            .sort((a, b) => a.sort_order - b.sort_order);

        const rawStatus = getVal(r, 8, 'PENDING').toUpperCase();
        const status = ['APPROVED', 'PENDING', 'REJECTED'].includes(rawStatus) ? rawStatus : 'PENDING';

        return {
            testimonial_id: id,
            title: getVal(r, 1, ''),
            content: getVal(r, 2, ''),
            rating: Math.min(5, Math.max(1, parseInt(getVal(r, 3, '5'), 10) || 5)),
            author_name: getVal(r, 4, ''),
            author_avatar: getVal(r, 5, ''),
            author_identity: getVal(r, 6, ''),
            is_verified: parseBoolYN(getVal(r, 7, 'N'), false),
            status: status,
            created_by: getVal(r, 9, 'SYSTEM'),
            created_at: getVal(r, 10, ''),
            modified_by: getVal(r, 11, 'SYSTEM'),
            modified_at: getVal(r, 12, ''),
            related_products: relatedProducts,
            images: itemImages
        };
    }).filter(t => t.testimonial_id && (t.title || t.content || t.author_name));
}

// ==========================================================================
// 4. 下拉選單、詞典與合規檢測引擎
// ==========================================================================
function populateProductFiltersAndCheckboxes() {
    const $filterProd = $('#filterProduct');
    const prevVal = $filterProd.val() || 'ALL';
    $filterProd.empty().append('<option value="ALL">全部關聯產品</option>');

    const $chkPool = $('#editProductCheckboxes').empty();

    if (!appState.products.length) {
        $chkPool.html('<span class="text-muted small">尚無產品主檔資料</span>');
        return;
    }

    appState.products.forEach((p, idx) => {
        const label = `${p.short_name} (${p.product_id})`;
        $filterProd.append(`<option value="${escapeHtml(p.product_id)}">${escapeHtml(label)}</option>`);
        $chkPool.append(`
            <div class="form-check form-check-inline m-0">
                <input class="form-check-input edit-prod-checkbox" type="checkbox" value="${escapeHtml(p.product_id)}" id="prod-chk-${idx}">
                <label class="form-check-label text-light small" for="prod-chk-${idx}">${escapeHtml(p.short_name)}</label>
            </div>
        `);
    });

    if ($filterProd.find(`option[value="${CSS.escape(prevVal)}"]`).length) {
        $filterProd.val(prevVal);
    }
}

function scanCompliance(text) {
    const source = String(text || '');
    const matched = [];
    appState.complianceKeywords.forEach(item => {
        if (item.keyword && source.includes(item.keyword)) {
            matched.push(item);
        }
    });
    return {
        isCompliant: matched.length === 0,
        matchedItems: matched
    };
}

function renderComplianceDictTable() {
    $('#txtBannedCount').text(appState.complianceKeywords.length);
    const $tbody = $('#complianceDictTbody').empty();

    if (!appState.complianceKeywords.length) {
        $tbody.html('<tr><td colspan="5" class="text-center text-muted py-3">尚無啟用中的合規詞彙</td></tr>');
        return;
    }

    appState.complianceKeywords.forEach(item => {
        const riskCls = item.risk_level === '極高'
            ? 'badge-danger-subtle'
            : (item.risk_level === '高度' ? 'badge-warning-subtle' : 'badge-info-subtle');

        $tbody.append(`
            <tr>
                <td><span class="fw-bold text-danger">${escapeHtml(item.keyword)}</span></td>
                <td><span class="badge ${riskCls}">${escapeHtml(item.risk_level)}</span></td>
                <td class="small text-muted">${escapeHtml(item.category_type)}</td>
                <td class="small text-success fw-semibold">${escapeHtml(item.recommended_replacement || '—')}</td>
                <td class="small text-muted">${escapeHtml(item.legal_basis || '—')}</td>
            </tr>
        `);
    });
}

// ==========================================================================
// 5. 篩選、KPI 與雙視圖渲染
// ==========================================================================
function getFilteredTestimonials() {
    const prodId = $('#filterProduct').val() || 'ALL';
    const status = $('#filterStatus').val() || 'ALL';
    const verified = $('#filterVerified').val() || 'ALL';
    const rating = $('#filterRating').val() || 'ALL';
    const kw = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return appState.testimonials.filter(item => {
        if (prodId !== 'ALL' && !item.related_products.some(p => p.product_id === prodId)) return false;
        if (status !== 'ALL' && item.status !== status) return false;
        if (verified === 'Y' && !item.is_verified) return false;
        if (verified === 'N' && item.is_verified) return false;
        if (rating === '5' && item.rating !== 5) return false;
        if (rating === '4' && item.rating < 4) return false;
        if (rating === '3' && item.rating > 3) return false;

        if (kw) {
            const prodText = item.related_products.map(p => `${p.product_id} ${p.name}`).join(' ');
            const haystack = `${item.testimonial_id} ${item.title} ${item.content} ${item.author_name} ${item.author_identity} ${prodText}`.toLowerCase();
            if (!haystack.includes(kw)) return false;
        }
        return true;
    });
}

function updateKPIs() {
    const list = appState.testimonials;
    $('#kpiTotalCount').text(list.length);
    $('#kpiApprovedCount').text(list.filter(d => d.status === 'APPROVED').length);
    $('#kpiPendingCount').text(list.filter(d => d.status === 'PENDING').length);
    $('#kpiRejectedCount').text(list.filter(d => d.status === 'REJECTED').length);
    $('#kpiVerifiedCount').text(list.filter(d => d.is_verified).length);
    $('#kpiWithImagesCount').text(list.filter(d => d.images.length > 0).length);
}

function getStatusBadgeHtml(status) {
    if (status === 'APPROVED') {
        return '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>已核准</span>';
    }
    if (status === 'REJECTED') {
        return '<span class="badge badge-danger-subtle"><i class="fa-solid fa-triangle-exclamation me-1"></i>違規駁回</span>';
    }
    return '<span class="badge badge-warning-subtle"><i class="fa-regular fa-clock me-1"></i>待審核</span>';
}

function getStarsHtml(rating) {
    let html = '';
    for (let i = 1; i <= 5; i++) {
        html += i <= rating
            ? '<i class="fa-solid fa-star text-warning"></i>'
            : '<i class="fa-solid fa-star text-muted"></i>';
    }
    return html;
}

function refreshView() {
    updateKPIs();
    const filtered = getFilteredTestimonials();
    renderCards(filtered);
    renderTable(filtered);
}

function renderCards(dataList) {
    const $container = $('#containerTestimonialCards').empty();

    if (!dataList.length) {
        $container.html(`
            <div class="col-12 text-center py-5 glass-panel">
                <i class="fa-solid fa-box-open text-muted fs-1 mb-3"></i>
                <p class="text-muted mb-0">查無符合條件之見證案例</p>
            </div>
        `);
        return;
    }

    dataList.forEach(item => {
        const avatarSrc = resolveImageUrl(item.author_avatar);
        const initial = escapeHtml((item.author_name || '客').slice(0, 1));
        const avatarHtml = avatarSrc
            ? `<img src="${escapeHtml(avatarSrc)}" alt="${escapeHtml(item.author_name)}" class="testimonial-avatar" onerror="this.style.display='none'">`
            : `<span class="testimonial-avatar-fallback">${initial}</span>`;

        const verifiedBadge = item.is_verified
            ? '<span class="badge badge-primary-subtle ms-1" title="已核對真實食用"><i class="fa-solid fa-shield-halved me-1"></i>真實核對</span>'
            : '';

        const productBadges = item.related_products.length
            ? item.related_products.map(p => `<span class="badge badge-primary-subtle me-1 mb-1"><i class="fa-solid fa-tag me-1"></i>${escapeHtml(p.name)}</span>`).join('')
            : '<span class="badge badge-gray-subtle mb-1">未關聯產品</span>';

        let imagesHtml = '';
        if (item.images.length === 1) {
            const img = item.images[0];
            imagesHtml = `
                <div class="ba-compare-box mb-2">
                    <img src="${escapeHtml(resolveImageUrl(img.image_url))}" alt="${escapeHtml(img.caption || '見證圖片')}" loading="lazy">
                    ${img.caption ? `<span class="ba-tag">${escapeHtml(img.caption)}</span>` : ''}
                </div>
            `;
        } else if (item.images.length >= 2) {
            const firstTwo = item.images.slice(0, 2);
            const extraCount = item.images.length - 2;
            imagesHtml = `
                <div class="row g-2 mb-2">
                    ${firstTwo.map((img, i) => `
                        <div class="col-6">
                            <div class="ba-compare-box">
                                <img src="${escapeHtml(resolveImageUrl(img.image_url))}" alt="${escapeHtml(img.caption || `見證圖 ${i + 1}`)}" loading="lazy">
                                <span class="ba-tag">${escapeHtml(img.caption || (i === 0 ? '圖 1' : '圖 2'))}${i === 1 && extraCount > 0 ? ` (+${extraCount})` : ''}</span>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        }

        const safeId = escapeHtml(item.testimonial_id);
        $container.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <div class="testimonial-card h-100 p-3 d-flex flex-column justify-content-between">
                    <div>
                        <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div class="d-flex align-items-center gap-2 min-w-0">
                                ${avatarHtml}
                                <div class="min-w-0">
                                    <div class="fw-bold text-light text-truncate">${escapeHtml(item.author_name || '匿名見證人')}</div>
                                    <div class="text-muted small text-truncate">${escapeHtml(item.author_identity || item.testimonial_id)}</div>
                                </div>
                            </div>
                            <div class="text-end flex-shrink-0">
                                ${getStatusBadgeHtml(item.status)}
                                ${verifiedBadge}
                            </div>
                        </div>

                        <h6 class="fw-bold text-light mb-2">${escapeHtml(item.title || '（無標題）')}</h6>
                        <div class="mb-2">${productBadges}</div>
                        ${imagesHtml}
                        <p class="text-light text-opacity-75 small mb-2 testimonial-content-preview">${escapeHtml(item.content)}</p>
                    </div>

                    <div class="border-top border-secondary border-opacity-25 pt-2 mt-2 d-flex justify-content-between align-items-center">
                        <div class="small">${getStarsHtml(item.rating)}</div>
                        <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-outline-info py-1 px-2 btn-share-modal" data-id="${safeId}" title="分享至 LINE">
                                <i class="fa-solid fa-share-nodes"></i>
                            </button>
                            <button type="button" class="btn btn-outline-secondary py-1 px-2 btn-edit-item" data-id="${safeId}" title="編輯與審核">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button type="button" class="btn btn-outline-danger py-1 px-2 btn-delete-item" data-id="${safeId}" title="刪除見證">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `);
    });
}

function renderTable(dataList) {
    $('#chkSelectAll').prop('checked', false);

    if (dataTableTestimonials) {
        dataTableTestimonials.clear().rows.add(dataList).draw();
        return;
    }

    dataTableTestimonials = $('#tableTestimonials').DataTable({
        data: dataList,
        autoWidth: false,
        order: [[1, 'desc']],
        drawCallback: function () {
            $(window).trigger('resize');
        },
        columns: [
            {
                data: 'testimonial_id',
                width: '48px',
                className: 'text-center',
                orderable: false,
                render: (id) => `<input type="checkbox" class="form-check-input chk-row" value="${escapeHtml(id)}">`
            },
            {
                data: 'testimonial_id',
                width: '120px',
                render: (id) => `<span class="badge badge-gray-subtle">${escapeHtml(id)}</span>`
            },
            {
                data: null,
                width: '150px',
                render: (row) => `
                    <div>
                        <strong class="text-light">${escapeHtml(row.author_name || '匿名')}</strong>
                        <div class="small text-muted">${escapeHtml(row.author_identity || '—')}</div>
                    </div>
                `
            },
            {
                data: 'title',
                width: '240px',
                render: (title) => `<div class="small text-light cell-wrap">${escapeHtml(title || '—')}</div>`
            },
            {
                data: 'related_products',
                width: '180px',
                render: (prods) => prods.length
                    ? `<div class="cell-wrap">${prods.map(p => `<span class="badge badge-primary-subtle me-1">${escapeHtml(p.name)}</span>`).join('')}</div>`
                    : '<span class="text-muted small">—</span>'
            },
            {
                data: 'rating',
                width: '85px',
                className: 'text-center',
                render: (val) => `<span class="text-warning fw-bold tabular-nums"><i class="fa-solid fa-star me-1"></i>${val}.0</span>`
            },
            {
                data: 'is_verified',
                width: '95px',
                className: 'text-center',
                render: (v) => v
                    ? '<span class="badge badge-primary-subtle">已核對</span>'
                    : '<span class="badge badge-gray-subtle">未核對</span>'
            },
            {
                data: 'status',
                width: '100px',
                className: 'text-center',
                render: (status) => getStatusBadgeHtml(status)
            },
            {
                data: 'testimonial_id',
                width: '140px',
                orderable: false,
                className: 'text-center text-nowrap',
                render: (id) => {
                    const safeId = escapeHtml(id);
                    return `
                        <div class="d-flex align-items-center justify-content-end gap-1">
                            <button type="button" class="btn btn-sm btn-outline-info py-1 px-2 btn-share-modal" data-id="${safeId}" title="分享至 LINE"><i class="fa-solid fa-share-nodes"></i></button>
                            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2 btn-edit-item" data-id="${safeId}" title="編輯與審核"><i class="fa-solid fa-pen"></i></button>
                            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2 btn-delete-item" data-id="${safeId}" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
                        </div>
                    `;
                }
            }
        ]
    });
}

// ==========================================================================
// 6. 編輯 Modal、1:N 圖片列與合規即時檢測
// ==========================================================================
function generateNextTestimonialId() {
    const year = new Date().getFullYear();
    const prefix = `TST-${year}-`;
    const nums = appState.testimonials
        .map(t => String(t.testimonial_id))
        .filter(id => id.startsWith(prefix))
        .map(id => parseInt(id.replace(prefix, ''), 10))
        .filter(n => !isNaN(n));
    const nextNum = (nums.length ? Math.max(...nums) : 0) + 1;
    return `${prefix}${String(nextNum).padStart(3, '0')}`;
}

function addImageEditorRow(img = {}) {
    const resolved = resolveImageUrl(img.image_url || '');
    const sortVal = img.sort_order ?? ($('#editImagesList .image-editor-row').length + 1);
    const $row = $(`
        <div class="row g-2 align-items-center image-editor-row p-2 rounded border border-secondary border-opacity-25">
            <div class="col-auto">
                <img src="${escapeHtml(resolved)}" class="img-editor-thumb ${resolved ? '' : 'd-none'}" alt="預覽">
            </div>
            <div class="col-md-5">
                <input type="url" class="form-control form-control-sm img-url-input" value="${escapeHtml(img.image_url || '')}" placeholder="圖片 URL 或 Google Drive 連結">
            </div>
            <div class="col-md-3">
                <input type="text" class="form-control form-control-sm img-caption-input" value="${escapeHtml(img.caption || '')}" placeholder="說明 (如: Before / After)">
            </div>
            <div class="col-md-2">
                <input type="number" class="form-control form-control-sm img-sort-input" value="${sortVal}" min="0" placeholder="排序">
            </div>
            <div class="col-auto ms-auto">
                <button type="button" class="btn btn-outline-danger btn-sm btn-remove-image-row" title="移除圖片">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        </div>
    `);
    $('#editImagesList').append($row);
}

function openEditModal(testimonialId = null) {
    const isEdit = Boolean(testimonialId);
    const item = isEdit ? appState.testimonials.find(d => d.testimonial_id === testimonialId) : null;
    if (isEdit && !item) return;

    $('#editMode').val(isEdit ? 'UPDATE' : 'CREATE');
    $('#modalTestimonialEditTitle').html(
        isEdit
            ? `<i class="fa-solid fa-pen text-primary me-2"></i>編輯見證案例 - ${escapeHtml(item.testimonial_id)}`
            : '<i class="fa-solid fa-plus text-primary me-2"></i>新增見證案例'
    );

    $('#editId').val(isEdit ? item.testimonial_id : generateNextTestimonialId()).prop('readonly', isEdit);
    $('#editTitle').val(isEdit ? item.title : '');
    $('#editAuthorName').val(isEdit ? item.author_name : '');
    $('#editAuthorIdentity').val(isEdit ? item.author_identity : '');
    $('#editAuthorAvatar').val(isEdit ? item.author_avatar : '');
    $('#editRating').val(isEdit ? String(item.rating) : '5');
    $('#editStatus').val(isEdit ? item.status : 'PENDING');
    $('#editIsVerified').prop('checked', isEdit ? item.is_verified : false);
    $('#editContentText').val(isEdit ? item.content : '');

    // 回填 N:M 產品複選
    const selectedProdIds = new Set(isEdit ? item.related_products.map(p => p.product_id) : []);
    $('.edit-prod-checkbox').each(function () {
        $(this).prop('checked', selectedProdIds.has($(this).val()));
    });

    // 回填 1:N 見證圖片
    $('#editImagesList').empty();
    if (isEdit && item.images.length) {
        item.images.forEach(img => addImageEditorRow(img));
    }

    triggerComplianceCheck();

    new bootstrap.Modal(document.getElementById('modalTestimonialEdit')).show();
}

function triggerComplianceCheck() {
    const title = $('#editTitle').val() || '';
    const content = $('#editContentText').val() || '';
    const result = scanCompliance(`${title}\n${content}`);
    const $badge = $('#badgeComplianceStatus');
    const $alertBox = $('#boxComplianceAlerts');
    const $wordContainer = $('#containerDetectedWords').empty();

    if (result.isCompliant) {
        $badge.removeClass('bg-danger bg-warning text-dark').addClass('bg-success')
            .html('<i class="fa-solid fa-circle-check me-1"></i>符合食安與法規規範');
        $alertBox.addClass('d-none');
    } else {
        $badge.removeClass('bg-success bg-warning text-dark').addClass('bg-danger')
            .html(`<i class="fa-solid fa-circle-exclamation me-1"></i>偵測到 ${result.matchedItems.length} 項敏感詞`);

        result.matchedItems.forEach(item => {
            const replaceBtn = item.recommended_replacement
                ? `<button type="button" class="compliance-replace-btn" data-kw="${escapeHtml(item.keyword)}" data-rep="${escapeHtml(item.recommended_replacement)}">改為「${escapeHtml(item.recommended_replacement)}」</button>`
                : '';
            $wordContainer.append(`
                <span class="compliance-warning-pill">
                    <i class="fa-solid fa-xmark"></i>
                    <span>${escapeHtml(item.keyword)} (${escapeHtml(item.risk_level)})</span>
                    ${replaceBtn}
                </span>
            `);
        });
        $alertBox.removeClass('d-none');
    }
}

// ==========================================================================
// 7. GAS 寫入 (CREATE / UPDATE / DELETE / 批次審核)
// ==========================================================================
async function handleSaveTestimonial(e) {
    e.preventDefault();

    const mode = $('#editMode').val();
    const testimonialId = $('#editId').val().trim();
    const title = $('#editTitle').val().trim();
    const content = $('#editContentText').val().trim();
    const authorName = $('#editAuthorName').val().trim();
    let status = $('#editStatus').val();

    if (!testimonialId || !title || !content || !authorName) {
        AppToast.warning('請填寫必填欄位（編號、標題、見證人、心得內文）');
        return;
    }

    const compResult = scanCompliance(`${title}\n${content}`);
    if (!compResult.isCompliant && status === 'APPROVED') {
        AppDialog.confirm(
            `內文或標題包含法規敏感詞（${compResult.matchedItems.map(m => m.keyword).join('、')}），不得直接設為「已核准」。是否改以「駁回／需修改 (REJECTED)」儲存？`,
            async function () {
                $('#editStatus').val('REJECTED');
                await executeSaveTestimonial(mode, testimonialId, 'REJECTED');
            },
            { title: '法規合規防護攔截', confirmText: '改為 REJECTED 並儲存', btnClass: 'btn-warning' }
        );
        return;
    }

    await executeSaveTestimonial(mode, testimonialId, status);
}

async function executeSaveTestimonial(mode, testimonialId, status) {
    const now = getNowTimestamp();
    const user = getSafeUser();
    const existing = appState.testimonials.find(t => t.testimonial_id === testimonialId);

    const rowData = [
        testimonialId,
        $('#editTitle').val().trim(),
        $('#editContentText').val().trim(),
        parseInt($('#editRating').val(), 10) || 5,
        $('#editAuthorName').val().trim(),
        $('#editAuthorAvatar').val().trim(),
        $('#editAuthorIdentity').val().trim(),
        $('#editIsVerified').is(':checked') ? 'Y' : 'N',
        status,
        existing ? existing.created_by : user,
        existing ? existing.created_at : now,
        user,
        now
    ];

    const selectedProducts = [];
    $('.edit-prod-checkbox:checked').each(function (idx) {
        const prodId = $(this).val();
        selectedProducts.push([
            `TREL-${testimonialId}-${String(idx + 1).padStart(2, '0')}`,
            prodId,
            testimonialId,
            idx + 1,
            user,
            now,
            user,
            now
        ]);
    });

    const imageRows = [];
    $('#editImagesList .image-editor-row').each(function (idx) {
        const url = $(this).find('.img-url-input').val().trim();
        if (!url) return;
        const caption = $(this).find('.img-caption-input').val().trim();
        const sortOrder = parseInt($(this).find('.img-sort-input').val(), 10) || (idx + 1);
        imageRows.push([
            `TIMG-${testimonialId}-${String(idx + 1).padStart(2, '0')}`,
            testimonialId,
            url,
            caption,
            sortOrder,
            user,
            now,
            user,
            now
        ]);
    });

    try {
        AppLoading.show('儲存中...', '正在寫入《見證主檔》、《見證關連》與《見證圖片》...');
        if (mode === 'UPDATE') {
            await SheetAdapter.updateRow(SHEET_NAMES.TESTIMONIALS, testimonialId, rowData, GAS_DEPLOY_ID.PRD, { silent: true });
            await SheetAdapter.deleteRow(SHEET_NAMES.TESTIMONIAL_RELS, testimonialId, GAS_DEPLOY_ID.PRD, { silent: true }).catch(err => { console.warn('[prd-testimonials] 雲端同步異常:', err); });
            await SheetAdapter.deleteRow(SHEET_NAMES.TESTIMONIAL_IMAGES, testimonialId, GAS_DEPLOY_ID.PRD, { silent: true }).catch(err => { console.warn('[prd-testimonials] 雲端同步異常:', err); });
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.TESTIMONIALS, testimonialId, rowData, GAS_DEPLOY_ID.PRD, { silent: true });
        }

        for (const relRow of selectedProducts) {
            await SheetAdapter.createRow(SHEET_NAMES.TESTIMONIAL_RELS, testimonialId, relRow, GAS_DEPLOY_ID.PRD, { silent: true });
        }
        for (const imgRow of imageRows) {
            await SheetAdapter.createRow(SHEET_NAMES.TESTIMONIAL_IMAGES, testimonialId, imgRow, GAS_DEPLOY_ID.PRD, { silent: true });
        }

        const updatedTestimonial = {
            testimonial_id: testimonialId,
            title: rowData[1],
            content: rowData[2],
            rating: rowData[3],
            author_name: rowData[4],
            author_avatar: rowData[5],
            author_identity: rowData[6],
            is_verified: rowData[7] === 'Y',
            status: rowData[8],
            created_by: rowData[9],
            created_at: rowData[10],
            modified_by: rowData[11],
            modified_at: rowData[12]
        };
        if (mode === 'UPDATE') {
            const idx = appState.testimonials.findIndex(t => t.testimonial_id === testimonialId);
            if (idx !== -1) appState.testimonials[idx] = updatedTestimonial;
        } else {
            appState.testimonials.unshift(updatedTestimonial);
        }
        appState.testimonialRels = appState.testimonialRels
            .filter(r => r.testimonial_id !== testimonialId)
            .concat(selectedProducts.map(r => ({
                rel_id: r[0],
                product_id: r[1],
                testimonial_id: r[2],
                sort_order: r[3],
                created_by: r[4],
                created_at: r[5],
                modified_by: r[6],
                modified_at: r[7]
            })));
        appState.testimonialImages = appState.testimonialImages
            .filter(img => img.testimonial_id !== testimonialId)
            .concat(imageRows.map(r => ({
                image_id: r[0],
                testimonial_id: r[1],
                image_url: r[2],
                caption: r[3],
                sort_order: r[4],
                created_by: r[5],
                created_at: r[6],
                modified_by: r[7],
                modified_at: r[8]
            })));

        bootstrap.Modal.getInstance(document.getElementById('modalTestimonialEdit')).hide();
        AppToast.success('見證案例已成功儲存至雲端試算表');
        refreshView();
    } catch (err) {
        AppToast.error(err.message || '儲存見證資料失敗');
    } finally {
        AppLoading.hide();
    }
}

function deleteTestimonial(testimonialId) {
    AppDialog.confirm(
        `確定要自 Google 試算表中刪除見證【${escapeHtml(testimonialId)}】及其關連產品與圖片嗎？`,
        async function () {
            try {
                AppLoading.show('刪除中...', `正在移除 ${testimonialId}`);
                await SheetAdapter.deleteRow(SHEET_NAMES.TESTIMONIALS, testimonialId, GAS_DEPLOY_ID.PRD, { silent: true });
                await SheetAdapter.deleteRow(SHEET_NAMES.TESTIMONIAL_RELS, testimonialId, GAS_DEPLOY_ID.PRD, { silent: true }).catch(err => { console.warn('[prd-testimonials] 雲端同步異常:', err); });
                await SheetAdapter.deleteRow(SHEET_NAMES.TESTIMONIAL_IMAGES, testimonialId, GAS_DEPLOY_ID.PRD, { silent: true }).catch(err => { console.warn('[prd-testimonials] 雲端同步異常:', err); });
                appState.testimonials = appState.testimonials.filter(t => t.testimonial_id !== testimonialId);
                appState.testimonialRels = appState.testimonialRels.filter(r => r.testimonial_id !== testimonialId);
                appState.testimonialImages = appState.testimonialImages.filter(img => img.testimonial_id !== testimonialId);
                AppToast.success('已刪除該筆見證案例');
                refreshView();
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            } finally {
                AppLoading.hide();
            }
        },
        { title: '確認刪除見證案例', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

async function batchUpdateTestimonials(actionType) {
    const selectedIds = [];
    $('#tableTestimonials tbody .chk-row:checked').each(function () {
        selectedIds.push($(this).val());
    });

    if (!selectedIds.length) {
        AppToast.warning('請先勾選至少一筆見證資料');
        return;
    }

    const now = getNowTimestamp();
    const user = getSafeUser();

    try {
        AppLoading.show('批次處理中...', `正在更新 ${selectedIds.length} 筆見證資料...`);
        let updatedCount = 0;
        let skippedCount = 0;

        for (const id of selectedIds) {
            const item = appState.testimonials.find(t => t.testimonial_id === id);
            if (!item) continue;

            let nextStatus = item.status;
            let nextVerified = item.is_verified;

            if (actionType === 'APPROVE') {
                const comp = scanCompliance(`${item.title}\n${item.content}`);
                if (!comp.isCompliant) {
                    skippedCount++;
                    continue;
                }
                nextStatus = 'APPROVED';
            } else if (actionType === 'VERIFY') {
                nextVerified = true;
            }

            const rowData = [
                item.testimonial_id,
                item.title,
                item.content,
                item.rating,
                item.author_name,
                item.author_avatar,
                item.author_identity,
                nextVerified ? 'Y' : 'N',
                nextStatus,
                item.created_by,
                item.created_at,
                user,
                now
            ];

            await SheetAdapter.updateRow(SHEET_NAMES.TESTIMONIALS, item.testimonial_id, rowData, GAS_DEPLOY_ID.PRD, { silent: true });
            item.status = nextStatus;
            item.is_verified = nextVerified;
            item.modified_by = user;
            item.modified_at = now;
            updatedCount++;
        }

        if (skippedCount > 0) {
            AppToast.warning(`已更新 ${updatedCount} 筆，另有 ${skippedCount} 筆因含法規敏感詞已略過核准`);
        } else {
            AppToast.success(`已成功批次更新 ${updatedCount} 筆見證`);
        }
        refreshView();
    } catch (err) {
        AppToast.error(err.message || '批次更新失敗');
    } finally {
        AppLoading.hide();
    }
}

// ==========================================================================
// 8. 事件綁定
// ==========================================================================
function bindEvents() {
    let filterDockController = null;
    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDockController = UI.initResponsiveFilterDock({
            keywordSelector: '#filterKeyword'
        });
    }

    // 篩選器連動
    $('.form-filter-control').on('change input', () => refreshView());

    $('#btnClearKeyword').on('click', () => {
        $('#filterKeyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshView();
    });

    $('#btnResetFilters').on('click', () => {
        $('#filterProduct').val('ALL');
        $('#filterStatus').val('ALL');
        $('#filterVerified').val('ALL');
        $('#filterRating').val('ALL');
        $('#filterKeyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshView();
    });

    // 頁籤切換時重新校正 DataTable 欄寬
    $('#testimonialTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', (e) => {
        if (e.target.id === 'tabListLink' && dataTableTestimonials) {
            requestAnimationFrame(() => dataTableTestimonials.columns.adjust().draw(false));
        }
    });

    // 全選與批次操作
    $('#chkSelectAll').on('change', function () {
        const checked = $(this).is(':checked');
        $('#tableTestimonials tbody .chk-row').prop('checked', checked);
    });

    $('#btnBatchApprove').on('click', () => batchUpdateTestimonials('APPROVE'));
    $('#btnBatchVerify').on('click', () => batchUpdateTestimonials('VERIFY'));

    // 新增與編輯
    $('#btnOpenCreateModal').on('click', () => openEditModal(null));
    $(document).on('click', '.btn-edit-item', function () {
        openEditModal($(this).data('id'));
    });
    $(document).on('click', '.btn-delete-item', function () {
        deleteTestimonial($(this).data('id'));
    });

    // 標題與內文即時合規檢測
    $('#editTitle, #editContentText').on('input', () => triggerComplianceCheck());

    // 一鍵替換敏感詞
    $(document).on('click', '.compliance-replace-btn', function () {
        const kw = String($(this).data('kw') || '');
        const rep = String($(this).data('rep') || '');
        if (!kw || !rep) return;

        $('#editTitle').val(($('#editTitle').val() || '').split(kw).join(rep));
        $('#editContentText').val(($('#editContentText').val() || '').split(kw).join(rep));
        triggerComplianceCheck();
        AppToast.success(`已將「${kw}」替換為「${rep}」`);
    });

    // 圖片列管理
    $('#btnAddImageRow').on('click', () => addImageEditorRow());
    $('#editImagesList').on('click', '.btn-remove-image-row', function () {
        $(this).closest('.image-editor-row').remove();
    });
    $('#editImagesList').on('input', '.img-url-input', function () {
        const resolved = resolveImageUrl($(this).val());
        const $thumb = $(this).closest('.image-editor-row').find('.img-editor-thumb');
        if (resolved) {
            $thumb.attr('src', resolved).removeClass('d-none');
        } else {
            $thumb.addClass('d-none');
        }
    });

    // 儲存表單
    $('#formTestimonialEdit').on('submit', handleSaveTestimonial);

    // 打開法規詞庫
    $('#btnOpenComplianceModal').on('click', () => {
        new bootstrap.Modal(document.getElementById('modalComplianceDict')).show();
    });

    // 分享話術
    $(document).on('click', '.btn-share-modal', function () {
        const id = $(this).data('id');
        const item = appState.testimonials.find(d => d.testimonial_id === id);
        if (!item) return;

        const prodNames = item.related_products.length
            ? item.related_products.map(p => p.name).join(' + ')
            : '葡眾精選產品';
        const meta = item.author_identity ? ` (${item.author_identity})` : '';
        const shareTemplate = `【🌟 葡眾夥伴真實體感見證分享】\n\n📌 主題：${item.title}\n👤 見證者：${item.author_name}${meta}\n🌿 搭配產品：${prodNames}\n\n💬 真實體感回饋：\n「${item.content}」\n\n⚠️ 免責聲明：本心得為個人真實食用感受分享，保健食品非藥品，不具醫療效能，實際效果因個人體質而異。維持健康請配合均衡飲食與作息。`;

        $('#txtSharePayload').val(shareTemplate);
        new bootstrap.Modal(document.getElementById('modalShareCopy')).show();
    });

    $('#btnCopyShareText').on('click', async () => {
        const text = $('#txtSharePayload').val() || '';
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                const el = document.getElementById('txtSharePayload');
                el.select();
                document.execCommand('copy');
            }
            AppToast.success('已成功複製合格分享文案至剪貼簿');
        } catch (err) {
            AppToast.error('複製失敗，請手動選取文字複製');
        }
    });
}

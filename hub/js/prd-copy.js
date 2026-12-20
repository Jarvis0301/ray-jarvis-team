/**
 * ============================================================================
 * 榮祥團隊核心版戰情室 - 行銷文案模組 (hub/js/prd-copy.js)
 * 對應資料表：01_產品 -> 行銷文案 (prd_copywritings, 13 欄)
 * 關聯主檔：產品主檔 (prd_items)、合規詞庫 (sys_compliance_keywords)
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與資料庫設定
// ============================================================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD,
    SYS: APP_CONFIG.SHEETS.SYS
};

const GAS_DEPLOY_ID = {
    PRD: APP_CONFIG.GAS.PRD
};

const SHEET_NAMES = {
    COPYWRITINGS: APP_CONFIG.SHEET_NAMES.PRD.COPYWRITINGS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    COMPLIANCE_KEYWORDS: APP_CONFIG.SHEET_NAMES.SYS.COMPLIANCE_KEYWORDS
};

const COPY_TYPE_META = {
    '貼文': { label: '貼文', icon: 'fa-solid fa-share-nodes', className: 'badge-primary-subtle' },
    '15秒短語': { label: '15秒短語', icon: 'fa-solid fa-bolt', className: 'badge-accent-subtle' },
    '痛點剖析': { label: '痛點剖析', icon: 'fa-solid fa-magnifying-glass-chart', className: 'badge-info-subtle' }
};

const DEFAULT_COMPLIANCE_FALLBACK = [
    { keyword: '治療', severity: 'CRITICAL', category: '醫療效能', replacement: '調理體質、營養補給、促進健康', is_active: 'Y' },
    { keyword: '消炎', severity: 'CRITICAL', category: '醫療效能', replacement: '減輕身體負擔、維持舒適狀態', is_active: 'Y' },
    { keyword: '抗癌', severity: 'CRITICAL', category: '醫療效能', replacement: '維持活力充沛、增強體力', is_active: 'Y' },
    { keyword: '降血糖', severity: 'CRITICAL', category: '醫療效能', replacement: '調節生理機能、促進新陳代謝', is_active: 'Y' },
    { keyword: '排毒', severity: 'HIGH', category: '誇大宣稱', replacement: '促進新陳代謝、使排便順暢', is_active: 'Y' },
    { keyword: '根治', severity: 'CRITICAL', category: '醫療效能', replacement: '長期保養、健康維持', is_active: 'Y' },
    { keyword: '保證月入', severity: 'CRITICAL', category: '公平法風險', replacement: '依努力獲得相應獎勵', is_active: 'Y' }
];

// ============================================================================
// 2. 全域狀態管理
// ============================================================================
let copywritingList = [];
let productsList = [];
let complianceKeywords = [];

let dataTableCopy = null;
let filterDockController = null;
let currentPreviewCopyId = null;
let activeDetailCopyId = null;
let isInitialized = false;

// ============================================================================
// 3. 生命週期與事件綁定
// ============================================================================
window.addEventListener('AppReady', async () => {
    if (isInitialized) return;
    isInitialized = true;

    if (window.SheetAdapter && GAS_DEPLOY_ID.PRD) {
        SheetAdapter.init(GAS_DEPLOY_ID.PRD);
    }

    filterDockController = UI.initResponsiveFilterDock({
        keywordSelector: '#filterKeyword'
    });

    bindUIEvents();
    await fetchGoogleSheetsData();
});

function bindUIEvents() {
    $('.form-filter-control').on('change', function () {
        refreshAllViews();
    });

    $('#filterKeyword').on('input', function () {
        refreshAllViews();
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterProductId').val('ALL');
        $('#filterCopyType').val('ALL');
        $('#filterTargetAudience').val('ALL');
        $('#filterIsActive').val('ALL');
        $('#filterCompliance').val('ALL');
        $('#filterKeyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshAllViews();
    });

    // 專屬引流參數即時更新卡片與預覽
    $('.token-param-input').on('input', function () {
        renderCardsView(getFilteredRecords());
        if (currentPreviewCopyId) {
            const target = copywritingList.find(c => c.copywriting_id === currentPreviewCopyId);
            if (target) updateSimulatorPreview(target);
        }
    });

    // 頁籤切換時重整 DataTable 欄寬或重繪圖表
    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#paneTableView' && dataTableCopy) {
            dataTableCopy.columns.adjust().draw(false);
        } else if (target === '#paneStatsView') {
            requestAnimationFrame(() => {
                renderStatsCharts(getFilteredRecords());
            });
        }
    });

    // 右側預覽區：複製與 LINE 分享
    $('#btnCopyPreviewText').on('click', function () {
        if (!currentPreviewCopyId) {
            AppToast.warning('請先點選任一文案的「實境預覽」');
            return;
        }
        copyTextById(currentPreviewCopyId);
    });

    $('#btnShareToLineDirect').on('click', function () {
        if (!currentPreviewCopyId) {
            AppToast.warning('請先點選任一文案的「實境預覽」');
            return;
        }
        const item = copywritingList.find(c => c.copywriting_id === currentPreviewCopyId);
        if (!item) return;
        const text = injectPartnerTokens(item.content);
        const lineUrl = `https://line.me/R/msg/text/?${encodeURIComponent(text)}`;
        window.open(lineUrl, '_blank', 'noopener,noreferrer');
    });

    // 表單：插入 Token 按鈕
    $('.btn-insert-token').on('click', function () {
        const token = $(this).data('token');
        const textarea = document.getElementById('formContent');
        if (!textarea) return;
        const start = textarea.selectionStart || 0;
        const end = textarea.selectionEnd || 0;
        const val = textarea.value;
        textarea.value = val.slice(0, start) + token + val.slice(end);
        textarea.focus();
        textarea.selectionStart = textarea.selectionEnd = start + token.length;
        $(textarea).trigger('input');
    });

    // 表單：即時字數與法遵安檢
    $('#formTitle, #formContent').on('input', function () {
        updateFormComplianceAndCount();
    });

    // 表單：配圖 URL 即時預覽
    $('#formImageUrl').on('input', function () {
        updateFormImagePreview($(this).val());
    });

    // 表單送出
    $('#formCopy').on('submit', handleCopyFormSubmit);

    // 詳情 Modal 快捷按鈕
    $('#btnDetailCopy').on('click', function () {
        if (activeDetailCopyId) copyTextById(activeDetailCopyId);
    });

    $('#btnDetailEdit').on('click', function () {
        if (!activeDetailCopyId) return;
        const modalEl = document.getElementById('modalCopyDetail');
        const modalInst = bootstrap.Modal.getInstance(modalEl);
        if (modalInst) modalInst.hide();
        openCopyModalForEdit(activeDetailCopyId);
    });
}

// ============================================================================
// 4. 資料讀取與解析引擎
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步行銷文案資料庫...', '讀取行銷文案、產品主檔與合規詞庫...');

    try {
        const [rawCopy, rawProducts, rawCompliance] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.COPYWRITINGS).catch(err => { console.warn('[prd-copy] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[prd-copy] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.COMPLIANCE_KEYWORDS).catch(err => { console.warn('[prd-copy] 雲端資料讀取失敗:', err); return []; })
        ]);

        productsList = parseProductsTable(rawProducts);
        complianceKeywords = parseComplianceTable(rawCompliance);
        copywritingList = parseCopywritingsTable(rawCopy);

        populateFilterOptions();
        populateFormProductDropdown();
        if (filterDockController) filterDockController.refresh();
        refreshAllViews();

        AppToast.success(`已同步 ${copywritingList.length} 則行銷文案`);
    } catch (err) {
        console.error('讀取行銷文案資料失敗:', err);
        AppToast.error('讀取 Google 試算表失敗，請確認網路或權限設定');
        refreshAllViews();
    } finally {
        AppLoading.hide();
    }
}

async function manualSyncSheetsData(btn) {
    const $btn = $(btn);
    const originHtml = $btn.html();
    $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...');
    try {
        await fetchGoogleSheetsData();
    } finally {
        $btn.prop('disabled', false).html(originHtml);
    }
}

function parseProductsTable(rows) {
    return rows.map((r, idx) => ({
        product_id: getVal(r, 0, `SKU-${idx + 1}`),
        region_code: getVal(r, 1, 'TW').toUpperCase(),
        name: getVal(r, 3, ''),
        short_name: getVal(r, 4, ''),
        is_valid: getVal(r, 23, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N'
    })).filter(p => p.product_id && p.name);
}

function parseComplianceTable(rows) {
    if (!Array.isArray(rows) || rows.length === 0) {
        return DEFAULT_COMPLIANCE_FALLBACK;
    }
    const parsed = rows.map(r => {
        const keyword = getVal(r, 1, '');
        const severity = getVal(r, 2, 'HIGH').toUpperCase();
        const category = getVal(r, 3, '法規敏感詞');
        const replacement = getVal(r, 4, '');
        const lawReference = getVal(r, 5, '');
        const isActive = getVal(r, 7, 'Y').toUpperCase();
        return { keyword, severity, category, replacement, lawReference, is_active: isActive };
    }).filter(k => k.keyword && k.is_active === 'Y');

    return parsed.length > 0 ? parsed : DEFAULT_COMPLIANCE_FALLBACK;
}

/**
 * 解析「行銷文案」工作表（13 欄）
 * 0:copywriting_id | 1:product_id | 2:title | 3:content | 4:image_url
 * 5:copy_type | 6:target_audience | 7:sort_order | 8:is_active
 * 9:created_by | 10:created_at | 11:modified_by | 12:modified_at
 */
function parseCopywritingsTable(rows) {
    return rows.map((r, idx) => {
        const copywritingId = getVal(r, 0, `CPY-${String(idx + 1).padStart(4, '0')}`);
        const productId = getVal(r, 1, '');
        const title = getVal(r, 2, '');
        const content = getVal(r, 3, '');
        const imageUrl = getVal(r, 4, '');
        const copyType = getVal(r, 5, '貼文') || '貼文';
        const targetAudience = getVal(r, 6, '');
        const sortOrder = parseInt(getVal(r, 7, '0'), 10) || 0;
        const isActive = getVal(r, 8, 'Y').toUpperCase() === 'N' ? 'N' : 'Y';
        const createdBy = getVal(r, 9, 'SYSTEM');
        const createdAt = getVal(r, 10, '');
        const modifiedBy = getVal(r, 11, 'SYSTEM');
        const modifiedAt = getVal(r, 12, '');

        const compliance = checkCompliance(`${title}\n${content}`);

        return {
            copywriting_id: copywritingId,
            product_id: productId,
            title,
            content,
            image_url: imageUrl,
            copy_type: copyType,
            target_audience: targetAudience,
            sort_order: sortOrder,
            is_active: isActive,
            created_by: createdBy,
            created_at: createdAt,
            modified_by: modifiedBy,
            modified_at: modifiedAt,
            compliance
        };
    })
    .filter(item => item.copywriting_id && (item.title || item.content))
    .sort((a, b) => a.sort_order - b.sort_order || a.copywriting_id.localeCompare(b.copywriting_id));
}

// ============================================================================
// 5. 篩選、檢索與合規引擎
// ============================================================================
function populateFilterOptions() {
    // 1. 關聯產品
    const $prodFilter = $('#filterProductId');
    const prevProd = $prodFilter.val() || 'ALL';
    $prodFilter.empty().append('<option value="ALL">全部產品</option>');
    const usedProdIds = new Set(copywritingList.map(c => c.product_id).filter(Boolean));
    const sortedProds = [...productsList].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
    sortedProds.forEach(p => {
        if (usedProdIds.has(p.product_id) || usedProdIds.size === 0) {
            $prodFilter.append(`<option value="${escapeHtml(p.product_id)}">[${escapeHtml(p.region_code)}] ${escapeHtml(p.name)}</option>`);
        }
    });
    if ($prodFilter.find(`option[value="${CSS.escape(prevProd)}"]`).length) {
        $prodFilter.val(prevProd);
    }

    // 2. 文案類型（保留預設三種並補入資料表內出現的其他類型）
    const $typeFilter = $('#filterCopyType');
    const prevType = $typeFilter.val() || 'ALL';
    const baseTypes = ['貼文', '15秒短語', '痛點剖析'];
    const extraTypes = [...new Set(copywritingList.map(c => c.copy_type).filter(t => t && !baseTypes.includes(t)))];
    $typeFilter.empty().append('<option value="ALL">全部類型</option>');
    [...baseTypes, ...extraTypes].forEach(t => {
        $typeFilter.append(`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`);
    });
    if ($typeFilter.find(`option[value="${CSS.escape(prevType)}"]`).length) {
        $typeFilter.val(prevType);
    }

    // 3. 目標受眾
    const $audFilter = $('#filterTargetAudience');
    const prevAud = $audFilter.val() || 'ALL';
    const audiences = [...new Set(copywritingList.map(c => c.target_audience).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'zh-Hant'));
    $audFilter.empty().append('<option value="ALL">全部受眾</option>');
    audiences.forEach(aud => {
        $audFilter.append(`<option value="${escapeHtml(aud)}">${escapeHtml(aud)}</option>`);
    });
    if ($audFilter.find(`option[value="${CSS.escape(prevAud)}"]`).length) {
        $audFilter.val(prevAud);
    }
}

function populateFormProductDropdown() {
    const $sel = $('#formProductId');
    if (!$sel.length) return;
    const prevVal = $sel.val();
    $sel.empty().append('<option value="">請選擇關聯產品...</option>');
    $sel.append('<option value="ALL">[ALL] 全系列 / 綜合調理</option>');
    const sorted = [...productsList].sort((a, b) => a.region_code.localeCompare(b.region_code) || a.name.localeCompare(b.name, 'zh-Hant'));
    sorted.forEach(p => {
        $sel.append(`<option value="${escapeHtml(p.product_id)}">[${escapeHtml(p.region_code)}] ${escapeHtml(p.name)} (${escapeHtml(p.product_id)})</option>`);
    });
    if (prevVal) $sel.val(prevVal);
}

function getFilteredRecords() {
    const productId = $('#filterProductId').val() || 'ALL';
    const copyType = $('#filterCopyType').val() || 'ALL';
    const audience = $('#filterTargetAudience').val() || 'ALL';
    const isActive = $('#filterIsActive').val() || 'ALL';
    const compliance = $('#filterCompliance').val() || 'ALL';
    const keyword = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return copywritingList.filter(item => {
        if (productId !== 'ALL' && item.product_id !== productId) return false;
        if (copyType !== 'ALL' && item.copy_type !== copyType) return false;
        if (audience !== 'ALL' && item.target_audience !== audience) return false;
        if (isActive !== 'ALL' && item.is_active !== isActive) return false;
        if (compliance === 'PASS' && !item.compliance.passed) return false;
        if (compliance === 'RISK' && item.compliance.passed) return false;

        if (keyword) {
            const prodName = getProductDisplayName(item.product_id).toLowerCase();
            const haystack = [
                item.copywriting_id,
                item.product_id,
                prodName,
                item.title,
                item.content,
                item.copy_type,
                item.target_audience
            ].join(' ').toLowerCase();
            if (!haystack.includes(keyword)) return false;
        }
        return true;
    });
}

function checkCompliance(text) {
    const source = String(text || '');
    if (!source) return { passed: true, hits: [] };

    const hits = [];
    complianceKeywords.forEach(rule => {
        if (rule.keyword && source.includes(rule.keyword)) {
            hits.push(rule);
        }
    });

    return {
        passed: hits.length === 0,
        hits
    };
}

// ============================================================================
// 6. 視圖渲染（HUD + 卡片牆 + DataTable + 圖表）
// ============================================================================
function refreshAllViews() {
    const filtered = getFilteredRecords();
    updateHudMetrics(filtered);
    renderCardsView(filtered);
    renderDataTableView(filtered);

    if ($('#paneStatsView').hasClass('active')) {
        renderStatsCharts(filtered);
    }
}

function updateHudMetrics(records) {
    const total = records.length;
    const activeCount = records.filter(r => r.is_active === 'Y').length;
    const inactiveCount = total - activeCount;
    const productCount = new Set(records.map(r => r.product_id).filter(Boolean)).size;
    const audienceCount = new Set(records.map(r => r.target_audience).filter(Boolean)).size;
    const riskCount = records.filter(r => !r.compliance.passed).length;

    $('#hudTotalCount').text(total);
    $('#hudActiveCount').text(activeCount);
    $('#hudInactiveCount').text(inactiveCount);
    $('#hudProductCount').text(productCount);
    $('#hudAudienceCount').text(audienceCount);
    $('#hudRiskCount').text(riskCount);
}

function renderCardsView(records) {
    const $container = $('#containerCopyCards');
    $('#countCards').text(records.length);

    if (!records.length) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-muted">
                    <i class="fa-solid fa-folder-open fa-2x mb-2 text-primary opacity-75"></i>
                    <p class="mb-0">查無符合條件的行銷文案，請放寬篩選條件或新增文案。</p>
                </div>
            </div>
        `);
        return;
    }

    const html = records.map(item => {
        const prodBadge = renderProductBadge(item.product_id);
        const typeBadge = renderCopyTypeBadge(item.copy_type);
        const audBadge = item.target_audience
            ? UIBadges.common.custom({ text: item.target_audience, icon: 'fa-solid fa-users', className: 'badge-warning-subtle' })
            : '';
        const statusBadge = item.is_active === 'Y'
            ? UIBadges.common.boolean('Y', '啟用中', '已停用')
            : UIBadges.common.boolean('N', '啟用中', '已停用');
        const complianceBadge = item.compliance.passed
            ? '<span class="badge badge-success-subtle"><i class="fa-solid fa-shield-check me-1"></i>合規通過</span>'
            : `<span class="badge badge-danger-subtle" title="命中：${escapeHtml(item.compliance.hits.map(h => h.keyword).join('、'))}"><i class="fa-solid fa-triangle-exclamation me-1"></i>含 ${item.compliance.hits.length} 敏感詞</span>`;

        const thumbHtml = item.image_url
            ? `<img src="${escapeHtml(item.image_url)}" alt="文案配圖" class="copy-card-thumb" loading="lazy" onerror="this.classList.add('d-none')">`
            : '';

        const renderedHtml = highlightInjectedTokens(item.content);

        return `
            <div class="col-12 col-md-6">
                <div class="glass-panel p-3 h-100 d-flex flex-column ${item.is_active === 'N' ? 'opacity-75' : ''}">
                    <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <div class="d-flex flex-wrap gap-1 align-items-center">
                            ${prodBadge}
                            ${typeBadge}
                            ${audBadge}
                        </div>
                        <div class="d-flex flex-wrap gap-1 justify-content-end flex-shrink-0">
                            ${complianceBadge}
                            ${statusBadge}
                        </div>
                    </div>

                    <div class="d-flex align-items-start gap-2 mb-2">
                        <div class="flex-grow-1">
                            <h6 class="fw-bold text-light mb-1">${escapeHtml(item.title)}</h6>
                            <div class="text-muted small">
                                ${escapeHtml(item.copywriting_id)} · 排序 ${item.sort_order}
                            </div>
                        </div>
                        ${thumbHtml}
                    </div>

                    <div class="copy-card-content text-light-emphasis mb-3 flex-grow-1">${renderedHtml}</div>

                    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top border-secondary border-opacity-25">
                        <div class="d-flex align-items-center gap-1">
                            <button type="button" class="btn btn-outline-info btn-sm" onclick="previewCopyInSimulator('${escapeJs(item.copywriting_id)}')" title="預覽">
                                <i class="fa-solid fa-mobile-screen me-1"></i>預覽
                            </button>
                            <button type="button" class="btn btn-outline-secondary btn-sm" onclick="copyTextById('${escapeJs(item.copywriting_id)}')" title="複製">
                                <i class="fa-regular fa-copy me-1"></i>複製
                            </button>
                        </div>
                        <div class="d-flex align-items-center gap-1">
                            <button type="button" class="btn btn-outline-info btn-sm" onclick="openCopyDetailModal('${escapeJs(item.copywriting_id)}')" title="檢視詳情">
                                <i class="fa-solid fa-magnifying-glass"></i>
                            </button>
                            <button type="button" class="btn btn-outline-secondary btn-sm" onclick="openCopyModalForEdit('${escapeJs(item.copywriting_id)}')" title="編輯">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button type="button" class="btn btn-outline-danger btn-sm" onclick="deleteCopywriting('${escapeJs(item.copywriting_id)}')" title="刪除文案">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    $container.html(html);
}

function renderDataTableView(records) {
    const formatted = records.map(item => {
        const complianceHtml = item.compliance.passed
            ? '<span class="badge badge-success-subtle"><i class="fa-solid fa-shield-check me-1"></i>通過</span>'
            : `<span class="badge badge-danger-subtle" title="${escapeHtml(item.compliance.hits.map(h => h.keyword).join('、'))}"><i class="fa-solid fa-triangle-exclamation me-1"></i>${item.compliance.hits.length} 項風險</span>`;

        const statusHtml = item.is_active === 'Y'
            ? UIBadges.common.boolean('Y', '啟用', '停用')
            : UIBadges.common.boolean('N', '啟用', '停用');

        const plainSummary = escapeHtml(item.content).slice(0, 55) + (item.content.length > 55 ? '...' : '');

        return {
            sort_order: `<span class="tabular-nums text-muted">${item.sort_order}</span>`,
            title: `<div class="cell-wrap"><div class="fw-semibold text-light">${escapeHtml(item.title)}</div><div class="small text-muted text-key">${escapeHtml(item.copywriting_id)}</div></div>`,
            product: renderProductBadge(item.product_id),
            audience: item.target_audience ? `<span class="badge badge-warning-subtle">${escapeHtml(item.target_audience)}</span>` : '<span class="text-muted small">-</span>',
            copy_type: renderCopyTypeBadge(item.copy_type),
            summary: `<div class="small text-muted cell-wrap">${plainSummary}</div>`,
            compliance: complianceHtml,
            status: statusHtml,
            actions: `
                <div class="d-flex align-items-center justify-content-end gap-1">
                    <button type="button" class="btn btn-outline-info btn-sm" onclick="openCopyDetailModal('${escapeJs(item.copywriting_id)}')" title="檢視詳情">
                        <i class="fa-solid fa-magnifying-glass"></i>
                    </button>
                    <button type="button" class="btn btn-outline-secondary btn-sm" onclick="copyTextById('${escapeJs(item.copywriting_id)}')" title="複製">
                        <i class="fa-regular fa-copy"></i>
                    </button>
                    <button type="button" class="btn btn-outline-secondary btn-sm" onclick="openCopyModalForEdit('${escapeJs(item.copywriting_id)}')" title="編輯">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button type="button" class="btn btn-outline-danger btn-sm" onclick="deleteCopywriting('${escapeJs(item.copywriting_id)}')" title="刪除文案">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            `
        };
    });

    if (dataTableCopy) {
        dataTableCopy.clear().rows.add(formatted).draw();
    } else {
        dataTableCopy = $('#tableCopy').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[0, 'asc']],
            columns: [
                { data: 'sort_order', className: 'text-center', width: '70px' },
                { data: 'title', width: '220px' },
                { data: 'product', width: '130px' },
                { data: 'audience', className: 'text-center', width: '115px' },
                { data: 'copy_type', className: 'text-center', width: '110px' },
                { data: 'summary', width: '250px' },
                { data: 'compliance', className: 'text-center', width: '105px' },
                { data: 'status', className: 'text-center', width: '85px' },
                { data: 'actions', className: 'text-end', width: '155px', orderable: false }
            ]
        });
    }

    setTimeout(() => {
        if (dataTableCopy) dataTableCopy.columns.adjust();
    }, 50);
}

function renderStatsCharts(records) {
    if (typeof AppChart === 'undefined') return;
    const dataset = Array.isArray(records) ? records : [];

    // 1. 文案類型分佈
    const typeCounts = {};
    dataset.forEach(r => {
        const t = r.copy_type || '未分類';
        typeCounts[t] = (typeCounts[t] || 0) + 1;
    });
    const typeLabels = Object.keys(typeCounts);
    const typeData = typeLabels.map(l => typeCounts[l]);

    AppChart.render('chartTypeDist', AppChart.createDoughnut({
        labels: typeLabels.length ? typeLabels : ['無資料'],
        data: typeData.length ? typeData : [0],
        colors: ['#8b5cf6', '#ec4899', '#38bdf8', '#10b981', '#fbbf24'],
        unit: '則',
        centerKpi: {
            label: '總文案',
            value: `${dataset.length} 則`
        }
    }));

    // 2. 各產品文案覆蓋數 Top 10
    const prodCounts = {};
    dataset.forEach(r => {
        const name = getProductDisplayName(r.product_id);
        prodCounts[name] = (prodCounts[name] || 0) + 1;
    });
    const sortedEntries = Object.entries(prodCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);

    AppChart.render('chartProductDist', AppChart.createBar({
        labels: sortedEntries.length ? sortedEntries.map(e => e[0]) : ['無資料'],
        datasets: [{
            label: '文案數量',
            data: sortedEntries.length ? sortedEntries.map(e => e[1]) : [0],
            color: '#38bdf8'
        }],
        unit: '則',
        horizontal: true
    }));
}

// ============================================================================
// 7. 參數注入、實境預覽與一鍵複製
// ============================================================================
function getPartnerTokens() {
    return {
        name: ($('#tokenPartnerName').val() || '').trim() || '{PARTNER_NAME}',
        line: ($('#tokenPartnerLine').val() || '').trim() || '{PARTNER_LINE}',
        link: ($('#tokenPartnerLink').val() || '').trim() || '{RECOMMEND_LINK}'
    };
}

function injectPartnerTokens(rawText) {
    const tokens = getPartnerTokens();
    return String(rawText || '')
        .replace(/\{PARTNER_NAME\}/g, tokens.name)
        .replace(/\{PARTNER_LINE\}/g, tokens.line)
        .replace(/\{RECOMMEND_LINK\}/g, tokens.link);
}

function highlightInjectedTokens(rawText) {
    const tokens = getPartnerTokens();
    return escapeHtml(rawText)
        .replace(/\{PARTNER_NAME\}/g, `<span class="copy-token-highlight">${escapeHtml(tokens.name)}</span>`)
        .replace(/\{PARTNER_LINE\}/g, `<span class="copy-token-highlight">${escapeHtml(tokens.line)}</span>`)
        .replace(/\{RECOMMEND_LINK\}/g, `<span class="copy-token-highlight">${escapeHtml(tokens.link)}</span>`);
}

function previewCopyInSimulator(copyId) {
    const item = copywritingList.find(c => c.copywriting_id === copyId);
    if (!item) return;
    currentPreviewCopyId = copyId;
    updateSimulatorPreview(item);
    AppToast.info(`已載入「${item.title}」至右側實境預覽`);
}

function updateSimulatorPreview(item) {
    $('#simulatorTypeBadge').text(item.copy_type || '貼文');
    $('#simulatorBubbleText').text(injectPartnerTokens(item.content));

    if (item.image_url) {
        $('#simulatorPreviewImg').attr('src', item.image_url);
        $('#simulatorImageWrap').removeClass('d-none');
    } else {
        $('#simulatorPreviewImg').attr('src', '');
        $('#simulatorImageWrap').addClass('d-none');
    }
}

async function copyTextById(copyId) {
    const item = copywritingList.find(c => c.copywriting_id === copyId);
    if (!item) return;

    const finalText = injectPartnerTokens(item.content);
    try {
        await navigator.clipboard.writeText(finalText);
        AppToast.success(`已複製「${item.title}」（已自動帶入引流參數）`);
    } catch (err) {
        console.warn('Clipboard API 失敗，改用備援複製:', err);
        const temp = document.createElement('textarea');
        temp.value = finalText;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
        AppToast.success(`已複製「${item.title}」`);
    }
}

// ============================================================================
// 8. CRUD 表單、詳情 Modal 與試算表寫入
// ============================================================================
function openCopyModalForCreate() {
    $('#formCopy')[0].reset();
    $('#formMode').val('add');
    $('#formCopyId').val(generateNextCopyId());
    $('#formCopyType').val('貼文');
    $('#formSortOrder').val((copywritingList.length + 1) * 10);
    $('#formIsActive').val('Y');
    $('#formAuditMetaWrap').addClass('d-none');
    $('#modalCopyFormModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增行銷文案');

    updateFormComplianceAndCount();
    updateFormImagePreview('');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCopyForm')).show();
}

function openCopyModalForEdit(copyId) {
    const item = copywritingList.find(c => c.copywriting_id === copyId);
    if (!item) return;

    $('#formMode').val('edit');
    $('#formCopyId').val(item.copywriting_id);
    $('#formProductId').val(item.product_id);
    $('#formTitle').val(item.title);
    $('#formCopyType').val(item.copy_type);
    $('#formTargetAudience').val(item.target_audience);
    $('#formContent').val(item.content);
    $('#formImageUrl').val(item.image_url);
    $('#formSortOrder').val(item.sort_order);
    $('#formIsActive').val(item.is_active);

    $('#formAuditMeta').text(`建立：${item.created_by} (${item.created_at || '-'}) ｜ 最後異動：${item.modified_by} (${item.modified_at || '-'})`);
    $('#formAuditMetaWrap').removeClass('d-none');
    $('#modalCopyFormModalLabel').html(`<i class="fa-solid fa-file-pen text-warning me-1"></i>編輯行銷文案 (${escapeHtml(item.copywriting_id)})`);

    updateFormComplianceAndCount();
    updateFormImagePreview(item.image_url);

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCopyForm')).show();
}

function openCopyDetailModal(copyId) {
    const item = copywritingList.find(c => c.copywriting_id === copyId);
    if (!item) return;
    activeDetailCopyId = copyId;

    const complianceAlert = item.compliance.passed
        ? '<div class="alert alert-success py-2 px-3 small mb-3"><i class="fa-solid fa-shield-check me-1"></i>法遵安檢通過：未偵測到台馬敏感詞彙。</div>'
        : `<div class="alert alert-danger py-2 px-3 small mb-3">
                <i class="fa-solid fa-triangle-exclamation me-1"></i><strong>偵測到 ${item.compliance.hits.length} 項敏感詞彙：</strong>
                ${item.compliance.hits.map(h => `<div class="mt-1">• <code>${escapeHtml(h.keyword)}</code>（${escapeHtml(h.category)}）${h.replacement ? `→ 建議改用：${escapeHtml(h.replacement)}` : ''}</div>`).join('')}
           </div>`;

    const imgHtml = item.image_url
        ? `<div class="mb-3 text-center">
                <img src="${escapeHtml(item.image_url)}" alt="文案情境配圖" class="img-fluid rounded border border-secondary border-opacity-25" style="max-height: 240px;">
           </div>`
        : '';

    const html = `
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div class="d-flex flex-wrap gap-2 align-items-center">
                ${renderProductBadge(item.product_id)}
                ${renderCopyTypeBadge(item.copy_type)}
                ${item.target_audience ? `<span class="badge badge-warning-subtle"><i class="fa-solid fa-users me-1"></i>${escapeHtml(item.target_audience)}</span>` : ''}
            </div>
            ${UIBadges.common.boolean(item.is_active, '啟用中', '已停用')}
        </div>
        <h5 class="fw-bold text-light mb-2">${escapeHtml(item.title)}</h5>
        <div class="text-muted small mb-3">
            ${escapeHtml(item.copywriting_id)} ｜ 排序：${item.sort_order} ｜ 異動：${escapeHtml(item.modified_by)} (${escapeHtml(item.modified_at || '-')})
        </div>
        ${complianceAlert}
        ${imgHtml}
        <label class="form-label text-info small fw-bold">已套用引流參數之完整內文</label>
        <div class="p-3 rounded border border-secondary border-opacity-25 bg-dark bg-opacity-50" style="white-space: pre-wrap; line-height: 1.65;">${escapeHtml(injectPartnerTokens(item.content))}</div>
    `;

    $('#modalCopyDetailBody').html(html);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCopyDetail')).show();
}

async function handleCopyFormSubmit(e) {
    e.preventDefault();

    const mode = $('#formMode').val();
    const copyId = ($('#formCopyId').val() || '').trim() || generateNextCopyId();
    const productId = ($('#formProductId').val() || '').trim();
    const title = ($('#formTitle').val() || '').trim();
    const copyType = ($('#formCopyType').val() || '貼文').trim();
    const audience = ($('#formTargetAudience').val() || '').trim();
    const content = ($('#formContent').val() || '').trim();
    const imageUrl = ($('#formImageUrl').val() || '').trim();
    const sortOrder = parseInt($('#formSortOrder').val(), 10) || 0;
    const isActive = $('#formIsActive').val() === 'N' ? 'N' : 'Y';

    if (!productId || !title || !content) {
        AppToast.warning('請填寫關聯產品、文案標題與內文！');
        return;
    }

    const compliance = checkCompliance(`${title}\n${content}`);
    if (!compliance.passed) {
        const hitWords = compliance.hits.map(h => h.keyword).join('、');
        const proceed = await AppDialog.confirm(
            `系統偵測到敏感詞彙【${hitWords}】，可能違反台馬廣告法規。確定仍要儲存嗎？`,
            { title: '法遵安檢提醒', confirmText: '仍要儲存', cancelText: '返回修改' }
        );
        if (!proceed) return;
    }

    const nowStr = formatTimestampNow();
    const operator = getCurrentOperatorEmail();
    const existing = copywritingList.find(c => c.copywriting_id === copyId);

    // 嚴格對齊「行銷文案」13 欄 Schema 順序
    const rowDataArray = [
        copyId,
        productId,
        title,
        content,
        imageUrl,
        copyType,
        audience,
        sortOrder,
        isActive,
        mode === 'edit' && existing ? existing.created_by : operator,
        mode === 'edit' && existing && existing.created_at ? existing.created_at : nowStr,
        operator,
        nowStr
    ];

    const updatedCopy = {
        copywriting_id: copyId,
        product_id: productId,
        title,
        content,
        image_url: imageUrl,
        copy_type: copyType,
        target_audience: audience,
        sort_order: sortOrder,
        is_active: isActive,
        created_by: rowDataArray[9],
        created_at: rowDataArray[10],
        modified_by: operator,
        modified_at: nowStr,
        compliance
    };

    try {
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.COPYWRITINGS, copyId, rowDataArray, GAS_DEPLOY_ID.PRD);
            copywritingList.push(updatedCopy);
            AppToast.success(`已新增行銷文案「${title}」`);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.COPYWRITINGS, copyId, rowDataArray, GAS_DEPLOY_ID.PRD);
            const idx = copywritingList.findIndex(c => c.copywriting_id === copyId);
            if (idx !== -1) copywritingList[idx] = updatedCopy;
            AppToast.success(`已更新行銷文案「${title}」`);
        }
        copywritingList.sort((a, b) => a.sort_order - b.sort_order || a.copywriting_id.localeCompare(b.copywriting_id));

        const modalEl = document.getElementById('modalCopyForm');
        const modalInst = bootstrap.Modal.getInstance(modalEl);
        if (modalInst) modalInst.hide();

        refreshAllViews();
    } catch (err) {
        console.error('儲存行銷文案失敗:', err);
        AppToast.error(err.message || '寫入 Google 試算表失敗，請稍後再試');
    }
}

async function deleteCopywriting(copyId) {
    const item = copywritingList.find(c => c.copywriting_id === copyId);
    if (!item) return;

    const confirmed = await AppDialog.confirm(
        `確定要刪除行銷文案【${item.title}】(${copyId}) 嗎？此操作無法復原。`,
        { title: '確認刪除文案', confirmText: '確認刪除', cancelText: '取消' }
    );
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.COPYWRITINGS, copyId, GAS_DEPLOY_ID.PRD);
        copywritingList = copywritingList.filter(c => c.copywriting_id !== copyId);
        AppToast.success(`已刪除行銷文案「${item.title}」`);
        if (currentPreviewCopyId === copyId) currentPreviewCopyId = null;
        refreshAllViews();
    } catch (err) {
        console.error('刪除行銷文案失敗:', err);
        AppToast.error(err.message || '刪除失敗，請稍後再試');
    }
}

// ============================================================================
// 9. UI 輔助工具函式
// ============================================================================
function updateFormComplianceAndCount() {
    const title = $('#formTitle').val() || '';
    const content = $('#formContent').val() || '';
    $('#formCharCount').text(content.length);

    const result = checkCompliance(`${title}\n${content}`);
    const $status = $('#formComplianceStatus');
    const $alert = $('#formComplianceAlert');

    if (result.passed) {
        $status.html('<span class="text-success"><i class="fa-solid fa-shield-check me-1"></i>法遵安檢：未偵測到敏感詞彙</span>');
        $alert.addClass('d-none').empty();
    } else {
        $status.html(`<span class="text-danger fw-bold"><i class="fa-solid fa-triangle-exclamation me-1"></i>偵測到 ${result.hits.length} 項敏感詞彙</span>`);
        const details = result.hits.map(h =>
            `<div>• <strong>${escapeHtml(h.keyword)}</strong>（${escapeHtml(h.category)}）${h.replacement ? `：建議改為「${escapeHtml(h.replacement)}」` : ''}</div>`
        ).join('');
        $alert.html(`<div class="fw-bold mb-1"><i class="fa-solid fa-scale-balanced me-1"></i>台馬法遵敏感詞提醒</div>${details}`).removeClass('d-none');
    }
}

function updateFormImagePreview(url) {
    const trimmed = String(url || '').trim();
    if (trimmed && /^https?:\/\//i.test(trimmed)) {
        $('#formImagePreview').attr('src', trimmed);
        $('#formImagePreviewWrap').removeClass('d-none');
    } else {
        $('#formImagePreview').attr('src', '');
        $('#formImagePreviewWrap').addClass('d-none');
    }
}

function getProductDisplayName(productId) {
    if (!productId) return '未指定產品';
    if (productId === 'ALL') return '全系列 / 綜合調理';
    const prod = productsList.find(p => p.product_id === productId);
    return prod ? (prod.short_name || prod.name) : productId;
}

function renderProductBadge(productId) {
    if (!productId || productId === 'ALL') {
        return '<span class="badge badge-gray-subtle"><i class="fa-solid fa-cubes me-1"></i>全系列</span>';
    }
    const prod = productsList.find(p => p.product_id === productId);
    if (!prod) {
        return `<span class="badge badge-gray-subtle">${escapeHtml(productId)}</span>`;
    }
    const flag = prod.region_code === 'MY' ? '🇲🇾' : '🇹🇼';
    return `<span class="badge badge-cyan-subtle">${flag} ${escapeHtml(prod.short_name || prod.name)}</span>`;
}

function renderCopyTypeBadge(copyType) {
    const meta = COPY_TYPE_META[copyType];
    if (meta) {
        return UIBadges.common.custom({ text: meta.label, icon: meta.icon, className: meta.className });
    }
    return UIBadges.common.custom({ text: copyType || '貼文', icon: 'fa-solid fa-tag', className: 'badge-gray-subtle' });
}

function generateNextCopyId() {
    let maxNum = 0;
    copywritingList.forEach(item => {
        const m = String(item.copywriting_id || '').match(/(\d+)$/);
        if (m) {
            const num = parseInt(m[1], 10);
            if (num > maxNum) maxNum = num;
        }
    });
    return `CPY-${String(maxNum + 1).padStart(4, '0')}`;
}

function getCurrentOperatorEmail() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return 'SYSTEM';
        return JSON.parse(raw).user || 'SYSTEM';
    } catch (e) {
        return 'SYSTEM';
    }
}

function formatTimestampNow() {
    if (window.AppDate && typeof AppDate.formatDateTime === 'function') {
        return AppDate.formatDateTime(new Date());
    }
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeJs(str) {
    return String(str ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// ==========================================================================
// hub/js/prd-faqs.js
// 核心版產品常見問答管理：對齊 01_產品 -> 產品問答 (10 欄)
// 讀取：fetchGoogleSheetCsv() | 寫入：SheetAdapter (APP_CONFIG.GAS.PRD)
// ==========================================================================

const SPREADSHEET_ID = APP_CONFIG.SHEETS.PRD;
const GAS_DEPLOY_ID = APP_CONFIG.GAS.PRD;

const SHEET_NAMES = {
    FAQS: APP_CONFIG.SHEET_NAMES.PRD.FAQS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    CATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES
};

const appState = {
    faqs: [],
    products: [],
    categories: []
};

let dataTableFaq = null;
let filterDockController = null;
let isInitialized = false;

// ==========================================================================
// 1. 生命週期與事件初始化
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter && GAS_DEPLOY_ID) {
        SheetAdapter.init(GAS_DEPLOY_ID);
    }
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    bindUIEvents();
    filterDockController = window.UI && typeof UI.initResponsiveFilterDock === 'function'
        ? UI.initResponsiveFilterDock({ keywordSelector: '#filterKeyword' })
        : null;

    await fetchGoogleSheetsData();
}

function bindUIEvents() {
    $('#btnOpenCreateModal').on('click', openFaqModalForCreate);
    $('#btnSaveFaq').on('click', saveFaqRecord);

    $('#filterCategory').on('change', () => {
        populateProductFilterOptions();
        applyFiltersAndRender();
        filterDockController?.refresh?.();
    });

    $('#filterProduct, #filterActive').on('change', () => {
        applyFiltersAndRender();
        filterDockController?.refresh?.();
    });

    $('#filterKeyword').on('input', () => {
        applyFiltersAndRender();
        filterDockController?.refresh?.();
    });

    $('#btnClearKeyword').on('click', () => {
        $('#filterKeyword').val('');
        applyFiltersAndRender();
        filterDockController?.refresh?.();
    });

    $('#btnResetFilters').on('click', () => {
        $('#filterCategory').val('ALL');
        populateProductFilterOptions();
        $('#filterProduct').val('ALL');
        $('#filterActive').val('ALL');
        $('#filterKeyword').val('');
        applyFiltersAndRender();
        filterDockController?.refresh?.();
    });

    $('#previewProductSelect').on('change', renderAccordionPreview);

    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', (e) => {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#paneTableView' && dataTableFaq) {
            requestAnimationFrame(() => dataTableFaq.columns.adjust().draw(false));
        } else if (target === '#panePreviewView') {
            renderAccordionPreview();
        } else if (target === '#paneChartView') {
            renderCharts();
        }
    });

    $(document).on('click', '.btn-copy-line', function () {
        copyLineScript($(this).data('faq-id'));
    });

    $(document).on('click', '.btn-edit-faq', function () {
        openFaqModalForEdit($(this).data('faq-id'));
    });

    $(document).on('click', '.btn-delete-faq', function () {
        deleteFaqRecord($(this).data('faq-id'));
    });
}

// ==========================================================================
// 2. 資料讀取與解析 (單一最新欄位結構)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show(
        '<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步產品問答資料庫...',
        '讀取產品問答、產品主檔與產品主系列...'
    );

    try {
        const [rawFaqs, rawProducts, rawCategories] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAMES.FAQS).catch(err => { console.warn('[prd-faqs] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[prd-faqs] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAMES.CATEGORIES).catch(err => { console.warn('[prd-faqs] 雲端資料讀取失敗:', err); return []; })
        ]);

        appState.categories = parseCategoriesTable(rawCategories);
        appState.products = parseProductsTable(rawProducts);
        appState.faqs = parseFaqsTable(rawFaqs);

        populateFilterDropdowns();
        populateModalProductSelect();
        updateHudStats();
        applyFiltersAndRender();
        renderAccordionPreview();
        filterDockController?.refresh?.();

        AppToast.success(`已同步 ${appState.faqs.length} 筆產品問答、${appState.products.length} 項產品`);
    } catch (err) {
        console.error('讀取產品問答失敗:', err);
        AppToast.error(`讀取產品問答失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseCategoriesTable(rows) {
    return (rows || []).map((r, idx) => ({
        category_code: getVal(r, 0, `0${idx + 1}`),
        name_zh: getVal(r, 1, ''),
        name_en: getVal(r, 2, ''),
        icon_class: getVal(r, 3, 'fa-solid fa-folder'),
        text_color: getVal(r, 4, '#8b5cf6'),
        bg_color: getVal(r, 5, '#1a122d'),
        sort_order: parseInt(getVal(r, 6, '0'), 10) || 0,
        is_valid: getVal(r, 7, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N'
    })).filter(c => c.category_code && c.name_zh);
}

function parseProductsTable(rows) {
    return (rows || []).map((r, idx) => ({
        product_code: getVal(r, 0, `SKU_${idx + 1}`),
        region_code: getVal(r, 1, 'TW'),
        name: getVal(r, 3, ''),
        short_name: getVal(r, 4, ''),
        category_code: getVal(r, 6, ''),
        is_valid: getVal(r, 23, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N'
    })).filter(p => p.product_code && p.name);
}

function parseFaqsTable(rows) {
    return (rows || []).map((r, idx) => {
        const faqId = getVal(r, 0, '');
        const productId = getVal(r, 1, '');
        const question = getVal(r, 2, '');
        if (!faqId && !question) return null;

        const rawActive = getVal(r, 5, 'Y').toUpperCase();
        const isActive = (rawActive === 'N' || rawActive === 'FALSE' || rawActive === '0') ? 'N' : 'Y';

        return {
            faq_id: faqId || `FAQ${String(idx + 1).padStart(4, '0')}`,
            product_id: productId,
            question: question,
            answer: getVal(r, 3, ''),
            sort_order: parseInt(getVal(r, 4, '1'), 10) || 1,
            is_active: isActive,
            created_by: getVal(r, 6, ''),
            created_at: getVal(r, 7, ''),
            modified_by: getVal(r, 8, ''),
            modified_at: getVal(r, 9, '')
        };
    }).filter(Boolean);
}

// ==========================================================================
// 3. 關聯解析與下拉選單填充
// ==========================================================================
function getProductById(productId) {
    return appState.products.find(p => String(p.product_code) === String(productId)) || null;
}

function getCategoryByCode(categoryCode) {
    return appState.categories.find(c => String(c.category_code) === String(categoryCode)) || null;
}

function populateFilterDropdowns() {
    const $cat = $('#filterCategory');
    const prevCat = $cat.val() || 'ALL';
    $cat.empty().append('<option value="ALL">全部主系列</option>');
    appState.categories
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order)
        .forEach(c => {
            $cat.append(`<option value="${escapeHtml(c.category_code)}">${escapeHtml(c.name_zh)}</option>`);
        });
    if ($cat.find(`option[value="${prevCat}"]`).length) $cat.val(prevCat);

    populateProductFilterOptions();

    const $previewProd = $('#previewProductSelect');
    const prevPreview = $previewProd.val() || 'ALL';
    $previewProd.empty().append('<option value="ALL">全部產品問答</option>');
    appState.products.forEach(p => {
        $previewProd.append(`<option value="${escapeHtml(p.product_code)}">[${escapeHtml(p.region_code)}] ${escapeHtml(p.name)} (${escapeHtml(p.product_code)})</option>`);
    });
    if ($previewProd.find(`option[value="${prevPreview}"]`).length) $previewProd.val(prevPreview);
}

function populateProductFilterOptions() {
    const selectedCat = $('#filterCategory').val() || 'ALL';
    const $prod = $('#filterProduct');
    const prevProd = $prod.val() || 'ALL';

    $prod.empty().append('<option value="ALL">全部產品</option>');
    appState.products
        .filter(p => selectedCat === 'ALL' || String(p.category_code) === String(selectedCat))
        .forEach(p => {
            $prod.append(`<option value="${escapeHtml(p.product_code)}">[${escapeHtml(p.region_code)}] ${escapeHtml(p.name)}</option>`);
        });

    if ($prod.find(`option[value="${prevProd}"]`).length) {
        $prod.val(prevProd);
    } else {
        $prod.val('ALL');
    }
}

function populateModalProductSelect() {
    const $sel = $('#formProductId');
    $sel.empty().append('<option value="">請選擇關聯產品...</option>');
    appState.products.forEach(p => {
        $sel.append(`<option value="${escapeHtml(p.product_code)}">[${escapeHtml(p.region_code)}] ${escapeHtml(p.name)} (${escapeHtml(p.product_code)})</option>`);
    });
}

// ==========================================================================
// 4. HUD 指標與篩選渲染
// ==========================================================================
function updateHudStats() {
    const total = appState.faqs.length;
    const active = appState.faqs.filter(f => f.is_active === 'Y').length;
    const inactive = total - active;

    const validProducts = appState.products.filter(p => p.is_valid === 'Y');
    const totalSkus = validProducts.length;
    const coveredSet = new Set(appState.faqs.map(f => String(f.product_id)));
    const coveredSkus = validProducts.filter(p => coveredSet.has(String(p.product_code))).length;
    const missingSkus = Math.max(0, totalSkus - coveredSkus);
    const coverageRate = totalSkus > 0 ? Math.round((coveredSkus / totalSkus) * 100) : 0;

    $('#hudTotalFaqs').text(total);
    $('#hudActiveFaqs').text(active);
    $('#hudInactiveFaqs').text(inactive);
    $('#hudCoveredSkus').text(coveredSkus);
    $('#hudMissingSkus').text(missingSkus);
    $('#hudCoverageRate').text(`${coverageRate}%`);
}

function getFilteredFaqs() {
    const cat = $('#filterCategory').val() || 'ALL';
    const prod = $('#filterProduct').val() || 'ALL';
    const active = $('#filterActive').val() || 'ALL';
    const kw = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return appState.faqs.filter(item => {
        const product = getProductById(item.product_id);
        if (cat !== 'ALL' && (!product || String(product.category_code) !== String(cat))) return false;
        if (prod !== 'ALL' && String(item.product_id) !== String(prod)) return false;
        if (active !== 'ALL' && item.is_active !== active) return false;

        if (kw) {
            const haystack = [
                item.faq_id,
                item.product_id,
                product ? product.name : '',
                product ? product.short_name : '',
                item.question,
                item.answer
            ].join(' ').toLowerCase();
            if (!haystack.includes(kw)) return false;
        }
        return true;
    });
}

function applyFiltersAndRender() {
    const filtered = getFilteredFaqs();
    renderDataTable(filtered);
    if ($('#panePreviewView').hasClass('active')) {
        renderAccordionPreview();
    }
    if ($('#paneChartView').hasClass('active')) {
        renderCharts();
    }
}

function formatFaqTableRow(item) {
    const prod = getProductById(item.product_id);
    const cat = prod ? getCategoryByCode(prod.category_code) : null;
    const countryBadge = prod ? UIBadges.common.country(prod.region_code) : '';
    const catBadge = cat ? UIBadges.product.category(cat, 'zh-TW') : '';
    const statusHtml = UIBadges.common.boolean(item.is_active, '啟用', '隱藏');
    const plainAnswer = String(item.answer || '').replace(/<[^>]*>?/gm, '');
    const idEsc = escapeHtml(item.faq_id);

    return {
        faq_id: `<span class="text-key fw-semibold text-info">${idEsc}</span>`,
        sort_order: `<span class="fw-bold text-primary">${item.sort_order}</span>`,
        product: `
            <div class="fw-semibold text-white">${countryBadge}${escapeHtml(prod ? prod.name : '未關聯產品')}</div>
            <div class="mt-1 d-flex flex-wrap align-items-center gap-1">
                <small class="text-secondary text-key">${escapeHtml(item.product_id)}</small>
                ${catBadge}
            </div>
        `,
        question: `<div class="faq-question-text">${escapeHtml(item.question)}</div>`,
        answer: `<div class="text-secondary faq-answer-snippet cell-wrap" title="${escapeHtml(plainAnswer)}">${escapeHtml(plainAnswer)}</div>`,
        status: statusHtml,
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-outline-success btn-sm btn-copy-line" data-faq-id="${idEsc}" title="複製 LINE 應答話術">
                    <i class="fa-brands fa-line"></i>
                </button>
                <button type="button" class="btn btn-outline-secondary btn-sm btn-edit-faq" data-faq-id="${idEsc}" title="編輯問答">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button type="button" class="btn btn-outline-danger btn-sm btn-delete-faq" data-faq-id="${idEsc}" title="刪除問答">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `
    };
}

function renderDataTable(data) {
    const formatted = data.map(item => formatFaqTableRow(item));

    if (dataTableFaq) {
        dataTableFaq.clear().rows.add(formatted).draw();
    } else {
        dataTableFaq = $('#tableFaq').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[2, 'asc'], [1, 'asc']],
            columns: [
                { data: 'faq_id', width: '120px' },
                { data: 'sort_order', className: 'text-center', width: '70px' },
                { data: 'product', width: '140px' },
                { data: 'question', width: '240px' },
                { data: 'answer', width: '280px' },
                { data: 'status', className: 'text-center', width: '90px' },
                { data: 'actions', className: 'text-end', width: '130px', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 5. 顧客端折疊預覽與話術複製
// ==========================================================================
function renderAccordionPreview() {
    const selectedProd = $('#previewProductSelect').val() || 'ALL';
    const $accordion = $('#customerFaqAccordion');
    $accordion.empty();

    const activeList = appState.faqs
        .filter(f => f.is_active === 'Y')
        .filter(f => selectedProd === 'ALL' || String(f.product_id) === String(selectedProd))
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order || a.faq_id.localeCompare(b.faq_id));

    if (!activeList.length) {
        $accordion.html(`
            <div class="text-center py-5 text-secondary">
                <i class="fa-solid fa-comment-dots fa-2x mb-2 d-block"></i>
                目前沒有可預覽的前台啟用問答。
            </div>
        `);
        return;
    }

    activeList.forEach((item, idx) => {
        const prod = getProductById(item.product_id);
        const collapseId = `faqCollapse_${idx}`;
        const isFirst = idx === 0;

        $accordion.append(`
            <div class="accordion-item">
                <h2 class="accordion-header">
                    <button class="accordion-button ${isFirst ? '' : 'collapsed'}" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}" aria-expanded="${isFirst ? 'true' : 'false'}" aria-controls="${collapseId}">
                        <span class="badge badge-primary-subtle me-2">Q${item.sort_order}</span>
                        <span class="me-2 text-info small">[${escapeHtml(prod ? prod.name : item.product_id)}]</span>
                        <span>${escapeHtml(item.question)}</span>
                    </button>
                </h2>
                <div id="${collapseId}" class="accordion-collapse collapse ${isFirst ? 'show' : ''}" data-bs-parent="#customerFaqAccordion">
                    <div class="accordion-body">
                        <div>${escapeHtml(item.answer)}</div>
                        <div class="mt-3 pt-2 border-top border-secondary border-opacity-25 d-flex justify-content-end">
                            <button type="button" class="btn btn-outline-success btn-sm rounded-pill btn-copy-line" data-faq-id="${escapeHtml(item.faq_id)}">
                                <i class="fa-brands fa-line me-1"></i>複製應答話術
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `);
    });
}

async function copyLineScript(faqId) {
    const item = appState.faqs.find(f => String(f.faq_id) === String(faqId));
    if (!item) return;

    const prod = getProductById(item.product_id);
    const prodLabel = prod ? `【${prod.name}】` : '';
    const plainAnswer = String(item.answer || '').replace(/<[^>]*>?/gm, '');
    const text = `${prodLabel}常見問題\nQ：${item.question}\nA：${plainAnswer}`;

    try {
        await navigator.clipboard.writeText(text);
        AppToast.success('已複製應答話術至剪貼簿！');
    } catch {
        AppToast.warning('無法自動存取剪貼簿，請手動複製內容。');
    }
}

// ==========================================================================
// 6. 知識分佈診斷圖表 (AppChart)
// ==========================================================================
function renderCharts() {
    if (!window.AppChart) return;

    const catCountMap = new Map();
    appState.categories.forEach(c => catCountMap.set(c.category_code, { name: c.name_zh, count: 0 }));

    appState.faqs.forEach(f => {
        const prod = getProductById(f.product_id);
        const code = prod?.category_code;
        if (code && catCountMap.has(code)) {
            catCountMap.get(code).count += 1;
        }
    });

    const catEntries = Array.from(catCountMap.values());
    AppChart.render('chartCategoryFaqs', AppChart.createBar({
        labels: catEntries.map(e => e.name),
        data: catEntries.map(e => e.count),
        datasetLabel: '問答題數',
        unit: '題'
    }));

    const activeCount = appState.faqs.filter(f => f.is_active === 'Y').length;
    const inactiveCount = appState.faqs.length - activeCount;

    AppChart.render('chartStatusFaqs', AppChart.createDoughnut({
        labels: ['前台啟用 (Y)', '暫時隱藏 (N)'],
        data: [activeCount, inactiveCount],
        colors: ['#10b981', '#64748b'],
        unit: '題',
        centerKpi: { value: appState.faqs.length, label: '總問答' }
    }));
}

// ==========================================================================
// 7. 新增 / 編輯 / 刪除 CRUD (SheetAdapter)
// ==========================================================================
function generateNextFaqId() {
    let maxNum = 0;
    appState.faqs.forEach(f => {
        const match = String(f.faq_id).match(/(\d+)$/);
        if (match) {
            const num = parseInt(match[1], 10);
            if (num > maxNum) maxNum = num;
        }
    });
    return `FAQ${String(maxNum + 1).padStart(4, '0')}`;
}

function openFaqModalForCreate() {
    $('#formFaq')[0].reset();
    $('#formMode').val('create');
    $('#formCreatedBy').val('');
    $('#formCreatedAt').val('');
    $('#formFaqId').val(generateNextFaqId()).prop('readonly', false);
    $('#formSortOrder').val(1);
    $('#formIsActive').prop('checked', true);
    $('#formAuditInfoWrap').addClass('d-none');

    $('#modalFaqFormModalLabel').html('<i class="fa-solid fa-circle-plus text-primary me-1"></i>新增產品常見問答');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalFaqForm')).show();
}

function openFaqModalForEdit(faqId) {
    const item = appState.faqs.find(f => String(f.faq_id) === String(faqId));
    if (!item) return;

    $('#formMode').val('edit');
    $('#formFaqId').val(item.faq_id).prop('readonly', true);
    $('#formProductId').val(item.product_id);
    $('#formSortOrder').val(item.sort_order);
    $('#formQuestion').val(item.question);
    $('#formAnswer').val(item.answer);
    $('#formIsActive').prop('checked', item.is_active === 'Y');
    $('#formCreatedBy').val(item.created_by);
    $('#formCreatedAt').val(item.created_at);

    if (item.modified_by || item.modified_at) {
        $('#formAuditInfo').text(`最後異動：${item.modified_by || '-'} (${item.modified_at || '-'})`);
        $('#formAuditInfoWrap').removeClass('d-none');
    } else {
        $('#formAuditInfoWrap').addClass('d-none');
    }

    $('#modalFaqFormModalLabel').html('<i class="fa-solid fa-pen text-warning me-1"></i>編輯產品常見問答');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalFaqForm')).show();
}

async function saveFaqRecord() {
    const isEdit = $('#formMode').val() === 'edit';
    const faqId = $('#formFaqId').val().trim();
    const productId = $('#formProductId').val().trim();
    const sortOrder = parseInt($('#formSortOrder').val(), 10) || 1;
    const question = $('#formQuestion').val().trim();
    const answer = $('#formAnswer').val().trim();
    const isActive = $('#formIsActive').is(':checked') ? 'Y' : 'N';

    if (!faqId || !productId || !question || !answer) {
        AppToast.warning('請完整填寫 FAQ 主鍵識別碼、關聯產品、常見問題與解答內文！');
        return;
    }

    if (!isEdit && appState.faqs.some(f => String(f.faq_id) === faqId)) {
        AppToast.warning(`FAQ 編號【${faqId}】已存在，請更換其他編號！`);
        return;
    }

    const currentUser = (typeof getCurrentUser === 'function' ? getCurrentUser() : '') || 'SYSTEM';
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);

    const record = {
        faq_id: faqId,
        product_id: productId,
        question: question,
        answer: answer,
        sort_order: sortOrder,
        is_active: isActive,
        created_by: isEdit ? ($('#formCreatedBy').val().trim() || currentUser) : currentUser,
        created_at: isEdit ? ($('#formCreatedAt').val().trim() || nowStr) : nowStr,
        modified_by: currentUser,
        modified_at: nowStr
    };

    const rowArray = [
        record.faq_id,
        record.product_id,
        record.question,
        record.answer,
        record.sort_order,
        record.is_active,
        record.created_by,
        record.created_at,
        record.modified_by,
        record.modified_at
    ];

    try {
        if (isEdit) {
            await SheetAdapter.updateRow(SHEET_NAMES.FAQS, faqId, rowArray, GAS_DEPLOY_ID);
            const idx = appState.faqs.findIndex(f => String(f.faq_id) === faqId);
            if (idx !== -1) appState.faqs[idx] = record;
            AppToast.success(`問答【${faqId}】已更新！`);
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.FAQS, faqId, rowArray, GAS_DEPLOY_ID);
            appState.faqs.unshift(record);
            AppToast.success(`問答【${faqId}】已新增！`);
        }

        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalFaqForm')).hide();
        updateHudStats();
        applyFiltersAndRender();
    } catch (err) {
        AppToast.error(`儲存失敗：${err.message}`);
    }
}

function deleteFaqRecord(faqId) {
    const item = appState.faqs.find(f => String(f.faq_id) === String(faqId));
    if (!item || !window.AppDialog) return;

    AppDialog.confirm(
        `確定要刪除問答【${item.faq_id}】嗎？此操作將同步自雲端試算表移除。`,
        async () => {
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.FAQS, faqId, GAS_DEPLOY_ID);
                appState.faqs = appState.faqs.filter(f => String(f.faq_id) !== String(faqId));
                updateHudStats();
                applyFiltersAndRender();
                AppToast.success(`問答【${item.faq_id}】已刪除`);
            } catch (err) {
                AppToast.error(`刪除失敗：${err.message}`);
            }
        },
        { title: '確認刪除常見問答', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

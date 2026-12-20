// ==========================================================================
// 核心版：健康問卷與推薦規則中台 (hub/js/crm-quiz.js)
// 對接 Google Sheets: 05_客戶 (健康問卷 / 問卷規則) & 01_產品 (產品組合)
// ==========================================================================

// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const SPREADSHEET_ID = {
    CRM: APP_CONFIG.SHEETS.CRM,
    PRD: APP_CONFIG.SHEETS.PRD,
    ORG: APP_CONFIG.SHEETS.ORG,
    PSN: APP_CONFIG.SHEETS.PSN
};

const GAS_DEPLOY_ID = {
    CRM: APP_CONFIG.GAS.CRM
};

const SHEET_NAMES = {
    HEALTH_ASSESSMENTS: APP_CONFIG.SHEET_NAMES.CRM.HEALTH_ASSESSMENTS,
    ASSESSMENT_RULES: APP_CONFIG.SHEET_NAMES.CRM.ASSESSMENT_RULES,
    BUNDLES: APP_CONFIG.SHEET_NAMES.PRD.BUNDLES,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    assessments: [],
    rules: [],
    bundles: [],
    partners: [],
    persons: [],
    activeStatus: 'ALL',
    searchKeyword: ''
};

let dataTableAssessments = null;
let dataTableRules = null;
let isInitialized = false;

// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter && GAS_DEPLOY_ID.CRM) {
        SheetAdapter.init(GAS_DEPLOY_ID.CRM);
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
    $('#statusFilterPills').on('click', '.filter-pill-btn', function () {
        $('#statusFilterPills .filter-pill-btn').removeClass('active');
        $(this).addClass('active');
        appState.activeStatus = $(this).data('status');
        refreshView();
    });

    $('#quizSearchInput').on('input', function () {
        appState.searchKeyword = $(this).val().trim();
        refreshView();
    });

    $('#btnViewTiles').on('click', function () {
        $(this).addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#assessmentTilesContainer').removeClass('d-none');
        $('#assessmentTableContainer').addClass('d-none');
    });

    $('#btnViewTable').on('click', function () {
        $(this).addClass('active');
        $('#btnViewTiles').removeClass('active');
        $('#assessmentTableContainer').removeClass('d-none');
        $('#assessmentTilesContainer').addClass('d-none');
        if (dataTableAssessments) dataTableAssessments.columns.adjust();
    });

    $('#btnOpenCreateAssessment').on('click', () => openAssessmentModal());
    $('#btnOpenCreateRule').on('click', () => openRuleModal());
    $('#formAssessment').on('submit', handleSaveAssessment);
    $('#formRule').on('submit', handleSaveRule);
}

// ==========================================================================
// 4. 資料讀取與解析 (Data Fetch & Parse)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步健康問卷與推薦規則...', '載入健康問卷、問卷規則與產品組合...');
    try {
        const [rawAssessments, rawRules, rawBundles, rawPartners, rawPersons] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.HEALTH_ASSESSMENTS).catch(err => { console.warn('[CRM-Quiz] 讀取健康問卷失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.ASSESSMENT_RULES).catch(err => { console.warn('[CRM-Quiz] 讀取問卷規則失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLES).catch(err => { console.warn('[CRM-Quiz] 讀取產品組合失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[CRM-Quiz] 讀取夥伴主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[CRM-Quiz] 讀取個人主檔失敗:', err); return []; })
        ]);

        appState.bundles = rawBundles.map(r => ({
            bundle_id: getVal(r, 0, ''),
            bundle_code: getVal(r, 1, ''),
            name_zh: getVal(r, 2, ''),
            bundle_price: parseFloat(getVal(r, 6, '0')) || 0,
            bundle_sv: parseInt(getVal(r, 8, '0'), 10) || 0
        })).filter(b => b.bundle_id);

        appState.persons = rawPersons.map(r => ({
            person_id: getVal(r, 0, ''),
            name_zh: getVal(r, 1, ''),
            name_en: getVal(r, 2, ''),
            display_name: getVal(r, 4, '')
        })).filter(p => p.person_id);

        appState.partners = rawPartners.map(r => ({
            partner_id: getVal(r, 0, ''),
            person_id: getVal(r, 1, ''),
            member_no: getVal(r, 2, '')
        })).filter(p => p.partner_id);

        appState.rules = parseRulesTable(rawRules);
        appState.assessments = parseAssessmentsTable(rawAssessments);

        populateDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.assessments.length} 筆問卷、${appState.rules.length} 條推薦規則`);
    } catch (err) {
        console.error('讀取健康問卷失敗:', err);
        AppToast.error('無法讀取雲端試算表資料');
    } finally {
        AppLoading.hide();
    }
}

function parseAssessmentsTable(rows) {
    return rows.map(r => ({
        assessment_id: getVal(r, 0, ''),
        customer_id: getVal(r, 1, ''),
        respondent_name: getVal(r, 2, '匿名訪客'),
        phone: getVal(r, 3, ''),
        line_id: getVal(r, 4, ''),
        ref_partner_id: getVal(r, 5, ''),
        score_gut: parseFloat(getVal(r, 6, '0')) || 0,
        score_immunity: parseFloat(getVal(r, 7, '0')) || 0,
        score_vitality: parseFloat(getVal(r, 8, '0')) || 0,
        score_sleep: parseFloat(getVal(r, 9, '0')) || 0,
        score_metabolism: parseFloat(getVal(r, 10, '0')) || 0,
        score_circulatory: parseFloat(getVal(r, 11, '0')) || 0,
        total_score: parseFloat(getVal(r, 12, '0')) || 0,
        concern_tags: getVal(r, 13, ''),
        raw_answers_json: getVal(r, 14, '{}'),
        matched_rule_id: getVal(r, 15, ''),
        recommended_bundle_code: getVal(r, 16, ''),
        lead_status: getVal(r, 17, '未聯繫'),
        assessment_channel: getVal(r, 18, '官網自測'),
        created_by: getVal(r, 19, 'ANONYMOUS'),
        created_at: getVal(r, 20, ''),
        modified_by: getVal(r, 21, 'SYSTEM'),
        modified_at: getVal(r, 22, '')
    })).filter(a => a.assessment_id);
}

function parseRulesTable(rows) {
    return rows.map(r => ({
        rule_id: getVal(r, 0, ''),
        rule_code: getVal(r, 1, ''),
        rule_name: getVal(r, 2, ''),
        dimension: getVal(r, 3, '腸道機能'),
        min_score: parseFloat(getVal(r, 4, '0')) || 0,
        max_score: parseFloat(getVal(r, 5, '59.99')) || 59.99,
        required_tags: getVal(r, 6, ''),
        target_bundle_code: getVal(r, 7, ''),
        priority: parseInt(getVal(r, 8, '10'), 10) || 10,
        analysis_template: getVal(r, 9, ''),
        is_valid: getVal(r, 10, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
        created_by: getVal(r, 11, 'SYSTEM'),
        created_at: getVal(r, 12, ''),
        modified_by: getVal(r, 13, 'SYSTEM'),
        modified_at: getVal(r, 14, '')
    })).filter(rule => rule.rule_id).sort((a, b) => a.priority - b.priority);
}

// ==========================================================================
// 5. 篩選、下拉選單與輔助工具 (Filters & Utilities)
// ==========================================================================
function resolveBundleName(bundleCode) {
    if (!bundleCode) return '尚未指定';
    const b = appState.bundles.find(x => x.bundle_code === bundleCode || String(x.bundle_id) === String(bundleCode));
    return b ? `${b.name_zh} [${b.bundle_code}]` : bundleCode;
}

function resolvePartnerName(partnerId) {
    if (!partnerId) return '公開自然流量';
    return window.EntityResolver ? EntityResolver.partner(partnerId, appState.partners, appState.persons, 1) : partnerId;
}

function populateDropdowns() {
    const bundleOptions = appState.bundles.map(b =>
        `<option value="${escapeHtml(b.bundle_code)}">${escapeHtml(b.name_zh)} (${escapeHtml(b.bundle_code)})</option>`
    ).join('');

    $('#formRecommendedBundleCode').html(`<option value="">尚未指定組合</option>${bundleOptions}`);
    $('#formRuleTargetBundleCode').html(`<option value="">請選擇產品組合...</option>${bundleOptions}`);

    const partnerOptions = appState.partners.map(p => {
        const name = resolvePartnerName(p.partner_id);
        return `<option value="${escapeHtml(p.partner_id)}">${escapeHtml(name)} (${escapeHtml(p.partner_id)})</option>`;
    }).join('');
    $('#formReferrerPartnerId').html(`<option value="">無指定 / 公開自然流量</option>${partnerOptions}`);
}

function getFilteredAssessments() {
    return appState.assessments.filter(a => {
        if (appState.activeStatus !== 'ALL' && a.lead_status !== appState.activeStatus) return false;
        if (appState.searchKeyword) {
            const kw = appState.searchKeyword.toLowerCase();
            const bundleName = resolveBundleName(a.recommended_bundle_code).toLowerCase();
            const partnerName = resolvePartnerName(a.ref_partner_id).toLowerCase();
            const hay = `${a.assessment_id} ${a.respondent_name} ${a.phone} ${a.line_id} ${a.concern_tags} ${bundleName} ${partnerName}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });
}

function getStatusBadge(status) {
    const map = {
        '未聯繫': '<span class="badge bg-info bg-opacity-25 text-info">未聯繫</span>',
        '已電聯': '<span class="badge bg-warning bg-opacity-25 text-warning">已電聯</span>',
        '已轉客戶主檔': '<span class="badge bg-success bg-opacity-25 text-success">已轉客戶主檔</span>',
        '無效名單': '<span class="badge bg-secondary bg-opacity-25 text-secondary">無效名單</span>'
    };
    return map[status] || `<span class="badge bg-secondary">${escapeHtml(status)}</span>`;
}

// ==========================================================================
// 6. 視圖渲染 (Rendering)
// ==========================================================================
function refreshView() {
    $('#kpiTotalCount').text(appState.assessments.length);
    $('#kpiNewCount').text(appState.assessments.filter(a => a.lead_status === '未聯繫').length);
    $('#kpiContactedCount').text(appState.assessments.filter(a => a.lead_status === '已電聯').length);
    $('#kpiConvertedCount').text(appState.assessments.filter(a => a.lead_status === '已轉客戶主檔').length);
    $('#rulesCountBadge').text(appState.rules.length);

    const list = getFilteredAssessments();
    renderAssessmentTiles(list);
    renderAssessmentsTable(list);
    renderRulesTable();
}

function renderAssessmentTiles(list) {
    const $container = $('#assessmentTilesContainer').empty();
    if (!list.length) {
        $container.html(`
            <div class="col-12 text-center py-5 glass-panel">
                <i class="fa-solid fa-clipboard-list fs-1 text-muted mb-3"></i>
                <h6 class="text-light">目前尚無符合條件的健康問卷紀錄</h6>
                <p class="text-muted small mb-0">公開版訪客填答送出後將自動匯入此處，您也可以手動「登錄線下測評」。</p>
            </div>
        `);
        return;
    }

    list.forEach(a => {
        const bundleLabel = resolveBundleName(a.recommended_bundle_code);
        const partnerLabel = resolvePartnerName(a.ref_partner_id);
        const scoreClass = a.total_score >= 85 ? 'bg-success bg-opacity-25 text-success' : a.total_score >= 60 ? 'bg-warning bg-opacity-25 text-warning' : 'bg-danger bg-opacity-25 text-danger';

        $container.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <article class="card assessment-card h-100">
                    <div class="card-body d-flex flex-column justify-content-between">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <span class="text-key small text-muted">${escapeHtml(a.assessment_id)}</span>
                                ${getStatusBadge(a.lead_status)}
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <h5 class="fw-bold text-light mb-0">${escapeHtml(a.respondent_name)}</h5>
                                <span class="badge ${scoreClass}">${escapeHtml(a.total_score)} 分</span>
                            </div>
                            <div class="small text-muted mb-2">
                                <i class="fa-solid fa-phone me-1"></i>${escapeHtml(a.phone || '-')}
                                <span class="ms-2"><i class="fa-brands fa-line me-1"></i>${escapeHtml(a.line_id || '-')}</span>
                            </div>
                            <div class="mb-2">
                                <span class="small text-muted">困擾標籤：</span>
                                <span class="small text-warning">${escapeHtml(a.concern_tags || '無特定標籤')}</span>
                            </div>
                            <div class="assessment-bundle-box p-2 mb-3">
                                <div class="small text-muted">推薦產品組合</div>
                                <div class="small fw-bold text-info">${escapeHtml(bundleLabel)}</div>
                            </div>
                        </div>
                        <div class="d-flex justify-content-between align-items-center border-top border-secondary border-opacity-25 pt-2">
                            <span class="small text-muted"><i class="fa-solid fa-user-tie me-1"></i>${escapeHtml(partnerLabel)}</span>
                            <div class="d-flex gap-1">
                                <button type="button" class="btn btn-outline-secondary btn-sm py-0 px-2" onclick="openAssessmentModal('${escapeHtml(a.assessment_id)}')" title="編輯">
                                    <i class="fa-solid fa-pen"></i>
                                </button>
                                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2" onclick="deleteAssessment('${escapeHtml(a.assessment_id)}')" title="刪除">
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

function renderAssessmentsTable(list) {
    const formatted = list.map(a => ({
        assessment_id: `<span class="text-key text-info">${escapeHtml(a.assessment_id)}</span>`,
        visitor: `<div class="fw-bold text-light">${escapeHtml(a.respondent_name)}</div><div class="small text-muted">${escapeHtml(a.phone || '-')} / ${escapeHtml(a.line_id || '-')}</div>`,
        total_score: `<span class="fw-bold">${escapeHtml(a.total_score)}</span>`,
        concern_tags: `<div class="small text-warning cell-wrap">${escapeHtml(a.concern_tags || '-')}</div>`,
        bundle: `<div class="small text-info cell-wrap">${escapeHtml(resolveBundleName(a.recommended_bundle_code))}</div>`,
        partner: `<span class="small">${escapeHtml(resolvePartnerName(a.ref_partner_id))}</span>`,
        lead_status: getStatusBadge(a.lead_status),
        created_at: `<span class="small text-muted">${escapeHtml(a.created_at || '-')}</span>`,
        actions: `<div class="d-flex align-items-center justify-content-end gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openAssessmentModal('${escapeHtml(a.assessment_id)}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteAssessment('${escapeHtml(a.assessment_id)}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
        </div>`
    }));

    if (dataTableAssessments) {
        dataTableAssessments.clear().rows.add(formatted).draw();
        return;
    }

    dataTableAssessments = $('#tableAssessments').DataTable({
        data: formatted,
        autoWidth: false,
        order: [[7, 'desc']],
        columns: [
            { data: 'assessment_id', width: '120px' },
            { data: 'visitor', width: '160px' },
            { data: 'total_score', width: '90px' },
            { data: 'concern_tags', width: '200px' },
            { data: 'bundle', width: '180px' },
            { data: 'partner', width: '110px' },
            { data: 'lead_status', width: '100px' },
            { data: 'created_at', width: '140px' },
            { data: 'actions', width: '110px', orderable: false, className: 'text-end text-nowrap' }
        ]
    });
}

function renderRulesTable() {
    const formatted = appState.rules.map(r => ({
        priority: `<span class="badge bg-secondary bg-opacity-25 border border-secondary border-opacity-25">${escapeHtml(r.priority)}</span>`,
        rule_name: `<div class="fw-bold text-light">${escapeHtml(r.rule_name)}</div><div class="small text-key text-muted">${escapeHtml(r.rule_code || r.rule_id)}</div>`,
        dimension: `<span class="badge bg-primary bg-opacity-25 text-info">${escapeHtml(r.dimension)}</span>`,
        score_range: `${escapeHtml(r.min_score)} ～ ${escapeHtml(r.max_score)}`,
        required_tags: `<div class="small text-warning cell-wrap">${escapeHtml(r.required_tags || '不限')}</div>`,
        target_bundle: `<div class="small text-info fw-bold cell-wrap">${escapeHtml(resolveBundleName(r.target_bundle_code))}</div>`,
        is_valid: r.is_valid === 'Y' ? '<span class="badge bg-success">啟用</span>' : '<span class="badge bg-secondary">停用</span>',
        actions: `<div class="d-flex align-items-center justify-content-end gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openRuleModal('${escapeHtml(r.rule_id)}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteRule('${escapeHtml(r.rule_id)}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
        </div>`
    }));

    if (dataTableRules) {
        dataTableRules.clear().rows.add(formatted).draw();
        return;
    }

    dataTableRules = $('#tableRules').DataTable({
        data: formatted,
        autoWidth: false,
        order: [[0, 'asc']],
        columns: [
            { data: 'priority', width: '80px' },
            { data: 'rule_name', width: '180px' },
            { data: 'dimension', width: '120px' },
            { data: 'score_range', width: '100px' },
            { data: 'required_tags', width: '200px' },
            { data: 'target_bundle', width: '200px' },
            { data: 'is_valid', width: '90px' },
            { data: 'actions', width: '110px', orderable: false, className: 'text-end text-nowrap' }
        ]
    });
}

// ==========================================================================
// 7. Modal 與 CRUD 操作 (Modals & CRUD)
// ==========================================================================
function nextDatedId(list, key, prefix) {
    const today = AppDate.now('input').replace(/-/g, '');
    const nums = list
        .filter(x => String(x[key]).startsWith(`${prefix}-${today}-`))
        .map(x => {
            const m = String(x[key]).match(/(\d{4})$/);
            return m ? parseInt(m[1], 10) : 0;
        });
    const next = (nums.length ? Math.max(...nums) : 0) + 1;
    return `${prefix}-${today}-${String(next).padStart(4, '0')}`;
}

function openAssessmentModal(id = null) {
    const isEdit = Boolean(id);
    const a = isEdit ? appState.assessments.find(x => x.assessment_id === id) : null;
    $('#formAssessmentMode').val(isEdit ? 'UPDATE' : 'CREATE');
    $('#modalAssessmentTitle').text(isEdit ? `編輯測評 - ${a.respondent_name}` : '登錄線下測評');
    $('#formAssessmentId').val(isEdit ? a.assessment_id : nextDatedId(appState.assessments, 'assessment_id', 'HLT'));
    $('#formVisitorName').val(isEdit ? a.respondent_name : '');
    $('#formPhone').val(isEdit ? a.phone : '');
    $('#formLineId').val(isEdit ? a.line_id : '');
    $('#formReferrerPartnerId').val(isEdit ? a.ref_partner_id : '');
    $('#formLeadStatus').val(isEdit ? a.lead_status : '未聯繫');
    $('#formRecommendedBundleCode').val(isEdit ? a.recommended_bundle_code : '');
    $('#formTotalScore').val(isEdit ? a.total_score : 75);
    $('#formAssessmentChannel').val(isEdit ? a.assessment_channel : '夥伴代填');
    $('#formConcernTags').val(isEdit ? a.concern_tags : '');
    new bootstrap.Modal(document.getElementById('modalAssessment')).show();
}

async function handleSaveAssessment(e) {
    e.preventDefault();
    const mode = $('#formAssessmentMode').val();
    const id = $('#formAssessmentId').val();
    const existing = appState.assessments.find(x => x.assessment_id === id);
    const now = AppDate.now('full');
    const user = getCurrentUser();

    const row = [
        id,
        existing ? existing.customer_id : '',
        $('#formVisitorName').val().trim(),
        $('#formPhone').val().trim(),
        $('#formLineId').val().trim(),
        $('#formReferrerPartnerId').val(),
        existing ? existing.score_gut : 0,
        existing ? existing.score_immunity : 0,
        existing ? existing.score_vitality : 0,
        existing ? existing.score_sleep : 0,
        existing ? existing.score_metabolism : 0,
        existing ? existing.score_circulatory : 0,
        parseFloat($('#formTotalScore').val()) || 0,
        $('#formConcernTags').val().trim(),
        existing ? existing.raw_answers_json : '{}',
        existing ? existing.matched_rule_id : '',
        $('#formRecommendedBundleCode').val(),
        $('#formLeadStatus').val(),
        $('#formAssessmentChannel').val() || '夥伴代填',
        existing ? existing.created_by : user,
        existing ? existing.created_at : now,
        user,
        now
    ];

    const updatedAssessment = {
        assessment_id: id,
        customer_id: existing ? existing.customer_id : '',
        respondent_name: $('#formVisitorName').val().trim() || '匿名訪客',
        phone: $('#formPhone').val().trim(),
        line_id: $('#formLineId').val().trim(),
        ref_partner_id: $('#formReferrerPartnerId').val(),
        score_gut: existing ? existing.score_gut : 0,
        score_immunity: existing ? existing.score_immunity : 0,
        score_vitality: existing ? existing.score_vitality : 0,
        score_sleep: existing ? existing.score_sleep : 0,
        score_metabolism: existing ? existing.score_metabolism : 0,
        score_circulatory: existing ? existing.score_circulatory : 0,
        total_score: parseFloat($('#formTotalScore').val()) || 0,
        concern_tags: $('#formConcernTags').val().trim(),
        raw_answers_json: existing ? existing.raw_answers_json : '{}',
        matched_rule_id: existing ? existing.matched_rule_id : '',
        recommended_bundle_code: $('#formRecommendedBundleCode').val(),
        lead_status: $('#formLeadStatus').val(),
        assessment_channel: $('#formAssessmentChannel').val() || '夥伴代填',
        created_by: existing ? existing.created_by : user,
        created_at: existing ? existing.created_at : now,
        modified_by: user,
        modified_at: now
    };

    try {
        if (mode === 'UPDATE') {
            await SheetAdapter.updateRow(SHEET_NAMES.HEALTH_ASSESSMENTS, id, row, GAS_DEPLOY_ID.CRM);
            const idx = appState.assessments.findIndex(x => x.assessment_id === id);
            if (idx !== -1) appState.assessments[idx] = updatedAssessment;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.HEALTH_ASSESSMENTS, id, row, GAS_DEPLOY_ID.CRM);
            appState.assessments.unshift(updatedAssessment);
        }
        bootstrap.Modal.getInstance(document.getElementById('modalAssessment')).hide();
        AppToast.success('問卷測評紀錄已儲存');
        refreshView();
    } catch (err) {
        AppToast.error(err.message || '儲存問卷失敗');
    }
}

function deleteAssessment(id) {
    AppDialog.confirm(
        `確定要刪除健康問卷【${escapeHtml(id)}】嗎？`,
        async function () {
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.HEALTH_ASSESSMENTS, id, GAS_DEPLOY_ID.CRM);
                appState.assessments = appState.assessments.filter(x => x.assessment_id !== id);
                AppToast.success('已刪除問卷紀錄');
                refreshView();
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            }
        },
        { title: '確認刪除問卷紀錄', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

function openRuleModal(id = null) {
    const isEdit = Boolean(id);
    const r = isEdit ? appState.rules.find(x => x.rule_id === id) : null;
    $('#formRuleMode').val(isEdit ? 'UPDATE' : 'CREATE');
    $('#modalRuleTitle').text(isEdit ? `編輯推薦規則 - ${r.rule_name}` : '新增問卷推薦規則');
    $('#formRuleId').val(isEdit ? r.rule_id : nextDatedId(appState.rules, 'rule_id', 'RUL'));
    $('#formRuleCode').val(isEdit ? r.rule_code : '');
    $('#formRuleName').val(isEdit ? r.rule_name : '');
    $('#formRuleDimension').val(isEdit ? r.dimension : '腸道機能');
    $('#formRuleMinScore').val(isEdit ? r.min_score : 0);
    $('#formRuleMaxScore').val(isEdit ? r.max_score : 59.99);
    $('#formRulePriority').val(isEdit ? r.priority : 10);
    $('#formRuleActive').val(isEdit ? r.is_valid : 'Y');
    $('#formRuleTargetBundleCode').val(isEdit ? r.target_bundle_code : '');
    $('#formRuleRequiredTags').val(isEdit ? r.required_tags : '');
    $('#formRuleEducationPhrase').val(isEdit ? r.analysis_template : '');
    new bootstrap.Modal(document.getElementById('modalRule')).show();
}

async function handleSaveRule(e) {
    e.preventDefault();
    const mode = $('#formRuleMode').val();
    const id = $('#formRuleId').val();
    const existing = appState.rules.find(x => x.rule_id === id);
    const now = AppDate.now('full');
    const user = getCurrentUser();

    const row = [
        id,
        $('#formRuleCode').val().trim() || id,
        $('#formRuleName').val().trim(),
        $('#formRuleDimension').val(),
        parseFloat($('#formRuleMinScore').val()) || 0,
        parseFloat($('#formRuleMaxScore').val()) || 59.99,
        $('#formRuleRequiredTags').val().trim(),
        $('#formRuleTargetBundleCode').val(),
        parseInt($('#formRulePriority').val(), 10) || 10,
        $('#formRuleEducationPhrase').val().trim(),
        $('#formRuleActive').val(),
        existing ? existing.created_by : user,
        existing ? existing.created_at : now,
        user,
        now
    ];

    const updatedRule = {
        rule_id: id,
        rule_code: $('#formRuleCode').val().trim() || id,
        rule_name: $('#formRuleName').val().trim(),
        dimension: $('#formRuleDimension').val(),
        min_score: parseFloat($('#formRuleMinScore').val()) || 0,
        max_score: parseFloat($('#formRuleMaxScore').val()) || 59.99,
        required_tags: $('#formRuleRequiredTags').val().trim(),
        target_bundle_code: $('#formRuleTargetBundleCode').val(),
        priority: parseInt($('#formRulePriority').val(), 10) || 10,
        analysis_template: $('#formRuleEducationPhrase').val().trim(),
        is_valid: $('#formRuleActive').val(),
        created_by: existing ? existing.created_by : user,
        created_at: existing ? existing.created_at : now,
        modified_by: user,
        modified_at: now
    };

    try {
        if (mode === 'UPDATE') {
            await SheetAdapter.updateRow(SHEET_NAMES.ASSESSMENT_RULES, id, row, GAS_DEPLOY_ID.CRM);
            const idx = appState.rules.findIndex(x => x.rule_id === id);
            if (idx !== -1) appState.rules[idx] = updatedRule;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.ASSESSMENT_RULES, id, row, GAS_DEPLOY_ID.CRM);
            appState.rules.push(updatedRule);
        }
        bootstrap.Modal.getInstance(document.getElementById('modalRule')).hide();
        AppToast.success('問卷推薦規則已儲存');
        refreshView();
    } catch (err) {
        AppToast.error(err.message || '儲存規則失敗');
    }
}

function deleteRule(id) {
    AppDialog.confirm(
        `確定要刪除推薦規則【${escapeHtml(id)}】嗎？`,
        async function () {
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.ASSESSMENT_RULES, id, GAS_DEPLOY_ID.CRM);
                appState.rules = appState.rules.filter(x => x.rule_id !== id);
                AppToast.success('已刪除推薦規則');
                refreshView();
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            }
        },
        { title: '確認刪除推薦規則', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

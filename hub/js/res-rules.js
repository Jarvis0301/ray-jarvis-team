// ==========================================================================
// hub/js/res-rules.js
// 核心版營運守則管理：對齊 02_培訓_schema.xlsx -> 營運守則 (14 欄)
// 讀取：fetchGoogleSheetCsv() | 寫入：SheetAdapter (APP_CONFIG.GAS.RES)
// ==========================================================================

// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const SPREADSHEET_ID = APP_CONFIG.SHEETS.RES;
const SHEET_NAME = APP_CONFIG.SHEET_NAMES.RES.POLICY_DOCS;
const GAS_DEPLOY_ID = APP_CONFIG.GAS.RES;

const CATEGORY_MAP = {
    '營業守則': { badgeClass: 'badge-cyan-subtle', icon: 'fa-book-bookmark' },
    '制度條文': { badgeClass: 'badge-blue-subtle', icon: 'fa-file-lines' },
    '官方函文': { badgeClass: 'badge-warning-subtle', icon: 'fa-bullhorn' },
    '處分規範': { badgeClass: 'badge-danger-subtle', icon: 'fa-triangle-exclamation' },
    'RULES': { label: '營業守則', badgeClass: 'badge-cyan-subtle', icon: 'fa-book-bookmark' },
    'CLAUSE': { label: '制度條文', badgeClass: 'badge-blue-subtle', icon: 'fa-file-lines' },
    'NOTICE': { label: '官方函文', badgeClass: 'badge-warning-subtle', icon: 'fa-bullhorn' },
    'PENALTY': { label: '處分規範', badgeClass: 'badge-danger-subtle', icon: 'fa-triangle-exclamation' }
};

const RANK_MAP = {
    MEM: { name: '會員 (MEM)', colorClass: 'text-light', borderClass: 'border-secondary' },
    MGR: { name: '經理 (MGR)', colorClass: 'text-warning', borderClass: 'border-warning' },
    DIR: { name: '總監 (DIR)', colorClass: 'text-info', borderClass: 'border-info' },
    DIA: { name: '藍鑽 (DIA)', colorClass: 'text-danger', borderClass: 'border-danger' }
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let policyDocsList = [];
let dataTablePolicyDocs = null;

// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID);
    }
    bindEvents();
    await fetchGoogleSheetsData();
});

function bindEvents() {
    $('#filterCategory, #filterRank, #filterActive').on('change', () => {
        applyFiltersAndRender();
    });

    $('#filterKeyword').on('input', function () {
        if (dataTablePolicyDocs) {
            dataTablePolicyDocs.search(this.value.trim()).draw();
        }
    });

    $('#btnResetFilters').on('click', () => {
        $('#filterCategory').val('ALL');
        $('#filterRank').val('ALL');
        $('#filterActive').val('ALL');
        $('#filterKeyword').val('');
        applyFiltersAndRender();
    });

    $('#btnSaveRule').on('click', savePolicyDoc);

    $(document).on('click', '.btn-preview-rule', function () {
        openPreviewDrawer($(this).data('doc-id'));
    });

    $(document).on('click', '.btn-edit-rule', function () {
        openRuleModalForEdit($(this).data('doc-id'));
    });

    $(document).on('click', '.btn-delete-rule', function () {
        deletePolicyDoc($(this).data('doc-id'));
    });
}

// ==========================================================================
// 4. 資料讀取與解析 (Data Fetch & Parse)
// ==========================================================================
async function fetchGoogleSheetsData() {
    try {
        const rows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
        policyDocsList = parsePolicyRows(rows);
        updateHudStats(policyDocsList);
        applyFiltersAndRender();
    } catch (err) {
        console.error('讀取營運守則失敗:', err);
        if (window.AppToast) {
            AppToast.error(`讀取營運守則失敗：${err.message}`);
        }
    }
}

function parsePolicyRows(rows) {
    const getCell = (row, idx) => String(row[idx] ?? '').trim();
    const list = [];

    (rows || []).forEach((row, index) => {
        if (!Array.isArray(row) || row.every(v => !String(v ?? '').trim())) return;

        const docId = getCell(row, 0) || `DOC-${index + 1}`;
        const docCode = getCell(row, 1);
        const title = getCell(row, 2);
        if (!docCode && !title) return;

        const rawCategory = getCell(row, 4) || '營業守則';
        const catInfo = CATEGORY_MAP[rawCategory.toUpperCase()] || CATEGORY_MAP[rawCategory];
        const category = catInfo?.label || rawCategory;

        const rawActive = getCell(row, 9).toUpperCase();
        const isActive = (rawActive === 'N' || rawActive === 'FALSE' || rawActive === '0') ? 'N' : 'Y';

        list.push({
            doc_id: docId,
            doc_code: docCode || docId,
            title: title,
            version: getCell(row, 3) || 'v1.0',
            category: category,
            file_url: getCell(row, 5),
            file_size_kb: parseInt(getCell(row, 6), 10) || 0,
            effective_date: getCell(row, 7).split(' ')[0] || '',
            min_required_rank: getCell(row, 8).toUpperCase() || 'MEM',
            is_active: isActive,
            created_by: getCell(row, 10) || 'SYSTEM',
            created_at: getCell(row, 11) || '',
            modified_by: getCell(row, 12) || 'SYSTEM',
            modified_at: getCell(row, 13) || ''
        });
    });

    return list;
}

// ==========================================================================
// 5. 篩選、輔助工具與統計 (Filters & Utilities)
// ==========================================================================
function getCurrentUserEmail() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        return raw ? (JSON.parse(raw).user || '') : '';
    } catch {
        return '';
    }
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function updateHudStats(list) {
    $('#hudTotalRules').text(list.length);
    $('#hudActiveRules').text(list.filter(d => d.is_active === 'Y').length);
    $('#hudCatRules').text(list.filter(d => d.category === '營業守則').length);
    $('#hudCatClause').text(list.filter(d => d.category === '制度條文').length);
    $('#hudCatNotice').text(list.filter(d => d.category === '官方函文').length);
    $('#hudCatPenalty').text(list.filter(d => d.category === '處分規範').length);
}

function applyFiltersAndRender() {
    const cat = $('#filterCategory').val();
    const rank = $('#filterRank').val();
    const active = $('#filterActive').val();

    const filtered = policyDocsList.filter(item => {
        if (cat !== 'ALL' && item.category !== cat) return false;
        if (rank !== 'ALL' && item.min_required_rank !== rank) return false;
        if (active !== 'ALL' && item.is_active !== active) return false;
        return true;
    });

    renderDataTable(filtered);
}

// ==========================================================================
// 6. 視圖渲染 (Rendering)
// ==========================================================================
function renderDataTable(data) {
    if (dataTablePolicyDocs) {
        dataTablePolicyDocs.destroy();
        dataTablePolicyDocs = null;
    }

    const $tbody = $('#policyTableBody');
    $tbody.empty();

    data.forEach(item => {
        const catCfg = CATEGORY_MAP[item.category] || CATEGORY_MAP['營業守則'];
        const rankCfg = RANK_MAP[item.min_required_rank] || { name: item.min_required_rank, colorClass: 'text-light', borderClass: 'border-secondary' };
        const statusHtml = item.is_active === 'Y'
            ? '<span class="badge badge-success-subtle">Y 生效</span>'
            : '<span class="badge badge-secondary-subtle">N 作廢</span>';

        const rowHtml = `
            <tr>
                <td><span class="font-monospace fw-semibold text-info">${escapeHtml(item.doc_code)}</span></td>
                <td><span class="badge ${catCfg.badgeClass}"><i class="fa-solid ${catCfg.icon} me-1"></i>${escapeHtml(item.category)}</span></td>
                <td>
                    <div class="cell-wrap">
                        <div class="fw-semibold text-white">${escapeHtml(item.title)}</div>
                        <small class="text-secondary">${item.file_size_kb > 0 ? `${(item.file_size_kb / 1024).toFixed(2)} MB` : '雲端檔案'}</small>
                    </div>
                </td>
                <td><span class="badge badge-info-subtle">${escapeHtml(item.version)}</span></td>
                <td><span class="rank-pill ${rankCfg.borderClass} ${rankCfg.colorClass}">${escapeHtml(rankCfg.name)}</span></td>
                <td><small class="text-secondary">${escapeHtml(item.effective_date || '-')}</small></td>
                <td>${statusHtml}</td>
                <td class="text-center">
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <button type="button" class="btn btn-sm btn-outline-info py-1 px-2 btn-preview-rule" data-doc-id="${escapeHtml(item.doc_id)}" title="詳情">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-light py-1 px-2 btn-edit-rule" data-doc-id="${escapeHtml(item.doc_id)}" title="編輯">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2 btn-delete-rule" data-doc-id="${escapeHtml(item.doc_id)}" title="刪除">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
        $tbody.append(rowHtml);
    });

    dataTablePolicyDocs = $('#tablePolicyDocs').DataTable({
        scrollX: true,
        autoWidth: false,
        responsive: false,
        columns: [
            { width: '115px' },
            { width: '115px' },
            { width: '280px' },
            { width: '85px' },
            { width: '120px' },
            { width: '115px' },
            { width: '100px' },
            { width: '140px', orderable: false }
        ],
        pageLength: 10,
        order: [[5, 'desc']],
        dom: '<"row"<"col-12"tr>><"row align-items-center mt-3"<"col-sm-6 text-secondary small"i><"col-sm-6 d-flex justify-content-end"p>>',
        language: {
            zeroRecords: '查無符合條件的營運守則紀錄',
            info: '顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆',
            infoEmpty: '無可用紀錄',
            paginate: {
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        }
    });

    const kw = $('#filterKeyword').val().trim();
    if (kw) dataTablePolicyDocs.search(kw).draw();
}

// ==========================================================================
// 7. Modal 與 CRUD 操作 (Modals & CRUD)
// ==========================================================================
function openRuleModalForCreate() {
    $('#formPolicyDoc')[0].reset();
    $('#formDocId').val('');
    $('#formCreatedBy').val('');
    $('#formCreatedAt').val('');
    $('#formVersion').val('v1.0');
    $('#formMinRank').val('MEM');
    $('#formIsActive').prop('checked', true);
    $('#modalRuleFormModalLabel').html('<i class="fa-solid fa-file-circle-plus text-primary me-1"></i>新增營運守則');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRuleForm')).show();
}

function openRuleModalForEdit(docId) {
    const doc = policyDocsList.find(d => d.doc_id === docId);
    if (!doc) return;

    $('#formDocId').val(doc.doc_id);
    $('#formCreatedBy').val(doc.created_by);
    $('#formCreatedAt').val(doc.created_at);
    $('#formDocCode').val(doc.doc_code);
    $('#formCategory').val(doc.category);
    $('#formTitle').val(doc.title);
    $('#formVersion').val(doc.version);
    $('#formEffectiveDate').val(doc.effective_date);
    $('#formMinRank').val(doc.min_required_rank);
    $('#formFileUrl').val(doc.file_url);
    $('#formFileSize').val(doc.file_size_kb);
    $('#formIsActive').prop('checked', doc.is_active === 'Y');

    $('#modalRuleFormModalLabel').html('<i class="fa-solid fa-file-pen text-warning me-1"></i>編輯營運守則');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRuleForm')).show();
}

async function savePolicyDoc() {
    const existingId = $('#formDocId').val().trim();
    const isEdit = Boolean(existingId);
    const docId = existingId || `DOC-${Date.now()}`;
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 19);
    const currentUser = getCurrentUserEmail() || 'SYSTEM';

    const item = {
        doc_id: docId,
        doc_code: $('#formDocCode').val().trim(),
        title: $('#formTitle').val().trim(),
        version: $('#formVersion').val().trim() || 'v1.0',
        category: $('#formCategory').val() || '營業守則',
        file_url: $('#formFileUrl').val().trim(),
        file_size_kb: parseInt($('#formFileSize').val(), 10) || 0,
        effective_date: $('#formEffectiveDate').val().trim(),
        min_required_rank: $('#formMinRank').val() || 'MEM',
        is_active: $('#formIsActive').is(':checked') ? 'Y' : 'N',
        created_by: isEdit ? ($('#formCreatedBy').val().trim() || currentUser) : currentUser,
        created_at: isEdit ? ($('#formCreatedAt').val().trim() || nowStr) : nowStr,
        modified_by: currentUser,
        modified_at: nowStr
    };

    if (!item.doc_code || !item.title || !item.file_url) {
        if (window.AppToast) AppToast.warning('請填寫公文編號、規章全銜與 PDF 雲端連結！');
        return;
    }

    const rowArray = [
        item.doc_id,
        item.doc_code,
        item.title,
        item.version,
        item.category,
        item.file_url,
        item.file_size_kb,
        item.effective_date,
        item.min_required_rank,
        item.is_active,
        item.created_by,
        item.created_at,
        item.modified_by,
        item.modified_at
    ];

    try {
        if (isEdit) {
            await SheetAdapter.updateRow(SHEET_NAME, docId, rowArray, GAS_DEPLOY_ID);
            const idx = policyDocsList.findIndex(d => d.doc_id === docId);
            if (idx !== -1) policyDocsList[idx] = item;
            if (window.AppToast) AppToast.success(`規章【${item.doc_code}】已更新！`);
        } else {
            await SheetAdapter.createRow(SHEET_NAME, docId, rowArray, GAS_DEPLOY_ID);
            policyDocsList.unshift(item);
            if (window.AppToast) AppToast.success(`規章【${item.doc_code}】已新增！`);
        }

        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRuleForm')).hide();
        updateHudStats(policyDocsList);
        applyFiltersAndRender();
    } catch (err) {
        if (window.AppToast) AppToast.error(`儲存失敗：${err.message}`);
    }
}

function deletePolicyDoc(docId) {
    const doc = policyDocsList.find(d => d.doc_id === docId);
    if (!doc || !window.AppDialog) return;

    AppDialog.confirm(
        `確定要刪除規章【${doc.doc_code}】嗎？此操作將同步自雲端試算表移除。`,
        async () => {
            try {
                await SheetAdapter.deleteRow(SHEET_NAME, docId, GAS_DEPLOY_ID);
                policyDocsList = policyDocsList.filter(d => d.doc_id !== docId);
                updateHudStats(policyDocsList);
                applyFiltersAndRender();
                if (window.AppToast) AppToast.success(`規章【${doc.doc_code}】已刪除`);
            } catch (err) {
                if (window.AppToast) AppToast.error(`刪除失敗：${err.message}`);
            }
        },
        { title: '確認刪除規章', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

function openPreviewDrawer(docId) {
    const doc = policyDocsList.find(d => d.doc_id === docId);
    if (!doc) return;

    const catCfg = CATEGORY_MAP[doc.category] || CATEGORY_MAP['營業守則'];
    const rankCfg = RANK_MAP[doc.min_required_rank] || { name: doc.min_required_rank, colorClass: 'text-light', borderClass: 'border-secondary' };

    $('#rulePreviewBody').html(`
        <div class="p-3 mb-3 rounded-3" style="background: rgba(139, 92, 246, 0.1); border: 1px solid rgba(139, 92, 246, 0.3);">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="font-monospace text-info fw-semibold">${escapeHtml(doc.doc_code)}</span>
                <span class="badge badge-info-subtle">${escapeHtml(doc.version)}</span>
            </div>
            <h6 class="text-white fw-bold mb-0">${escapeHtml(doc.title)}</h6>
        </div>
        <div class="list-group list-group-flush mb-4 rounded-3 border border-secondary border-opacity-50 overflow-hidden">
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between">
                <span class="text-secondary">規章類別</span>
                <span class="badge ${catCfg.badgeClass}">${escapeHtml(doc.category)}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between">
                <span class="text-secondary">最低查閱職級</span>
                <span class="rank-pill ${rankCfg.borderClass} ${rankCfg.colorClass}">${escapeHtml(rankCfg.name)}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between">
                <span class="text-secondary">生效日期</span>
                <span>${escapeHtml(doc.effective_date || '-')}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between">
                <span class="text-secondary">最後異動者 / 時間</span>
                <span class="small">${escapeHtml(doc.modified_by)} / ${escapeHtml(doc.modified_at || '-')}</span>
            </div>
        </div>
        <div class="d-grid gap-2">
            <a href="${escapeHtml(doc.file_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-info">
                <i class="fa-solid fa-arrow-up-right-from-square me-1"></i>開啟雲端文件
            </a>
        </div>
    `);

    bootstrap.Offcanvas.getOrCreateInstance(document.getElementById('rulePreviewOffcanvas')).show();
}

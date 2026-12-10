/**
 * ============================================================================
 * 榮祥團隊核心版戰情室 - 培訓進度模組 (org-training.js)
 * 對應選單：H23000 培訓進度
 * 對應資料表：04_組織 -> 培訓進度 (org_training_progress, 15 欄)
 * 關聯主檔：夥伴主檔 (org_partners)、個人主檔 (psn_person)、職級主檔 (org_ranks)、
 *          活動講座 (res_events)、雲端資源 (res_resources)
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與資料庫設定
// ============================================================================
const SPREADSHEET_ID = {
    ORG: APP_CONFIG.SHEETS.ORG,
    PSN: APP_CONFIG.SHEETS.PSN,
    RES: APP_CONFIG.SHEETS.RES
};

const GAS_DEPLOY_ID = {
    ORG: APP_CONFIG.GAS.ORG
};

const SHEET_NAMES = {
    TRAINING_PROGRESS: APP_CONFIG.SHEET_NAMES.ORG.TRAINING_PROGRESS,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    RANKS: APP_CONFIG.SHEET_NAMES.ORG.RANKS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,
    EVENTS: APP_CONFIG.SHEET_NAMES.RES.EVENTS,
    RESOURCES: APP_CONFIG.SHEET_NAMES.RES.RESOURCES
};

const DEFAULT_CORE_COURSES = [
    '菲姐上線時間',
    '益生菌、磐石計畫',
    '我和榮祥的開發實例',
    '為什麼要做葡眾',
    '榮祥葡眾故事分享',
    '健康密碼'
];

const STATUS_META = {
    '已完成': { label: '已完成', icon: 'fa-circle-check', className: 'badge-success-subtle' },
    '進行中': { label: '進行中', icon: 'fa-spinner', className: 'badge-info-subtle' },
    '待補課': { label: '待補課', icon: 'fa-clock-rotate-left', className: 'badge-warning-subtle' },
    '未開始': { label: '未開始', icon: 'fa-circle-minus', className: 'badge-muted-subtle' }
};

const FORMAT_META = {
    '線上': { label: '線上', icon: 'fa-video', className: 'badge-info-subtle' },
    '線上講座': { label: '線上講座', icon: 'fa-laptop', className: 'badge-cyan-subtle' },
    '線下': { label: '線下', icon: 'fa-location-dot', className: 'badge-warning-subtle' }
};

// ============================================================================
// 2. 全域狀態管理
// ============================================================================
let trainingList = [];
let partnersList = [];
let personMasterList = [];
let ranksList = [];
let eventsList = [];
let resourcesList = [];

let dataTableInstance = null;
let filterDockController = null;
let activeDetailId = null;

// ============================================================================
// 3. 生命週期與事件綁定
// ============================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.ORG);
    }

    filterDockController = UI.initResponsiveFilterDock({
        keywordSelector: '#filter-keyword'
    });

    bindUIEvents();
    await fetchGoogleSheetsData();
});

function bindUIEvents() {
    $('.form-filter-control').on('change', function () {
        refreshAllViews();
    });

    $('#filter-keyword').on('input', function () {
        refreshAllViews();
    });

    $('#btnResetFilters').on('click', function () {
        $('#filter-completion-status').val('ALL');
        $('#filter-instructor-source').val('ALL');
        $('#filter-course-title').val('ALL');
        $('#filter-attendance-format').val('ALL');
        $('#filter-country-code').val('ALL');
        $('#filter-partner-id').val('ALL');
        $('#filter-attended-month').val('ALL');
        $('#filter-keyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshAllViews();
    });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#tab-table-view' && dataTableInstance) {
            dataTableInstance.columns.adjust().draw(false);
        } else if (target === '#tab-stats-view') {
            requestAnimationFrame(() => {
                renderStatsCharts(getFilteredRecords());
            });
        }
    });

    $('#form-partner-id').on('change', function () {
        const partnerId = $(this).val();
        const partner = partnersList.find(p => p.partner_id === partnerId);
        $('#form-person-hint').text(`關聯自然人代碼：${partner ? (partner.person_id || '-') : '-'}`);
    });

    $('#trainingForm').on('submit', async function (e) {
        e.preventDefault();
        await saveTrainingRecord();
    });

    $('#btn-detail-edit').on('click', function () {
        if (!activeDetailId) return;
        const modalEl = document.getElementById('trainingDetailModal');
        const detailModal = bootstrap.Modal.getInstance(modalEl);
        if (detailModal) detailModal.hide();
        openTrainingModalForEdit(activeDetailId);
    });
}

// ============================================================================
// 4. 雲端資料讀取與解析
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入培訓進度與組織主檔...');

    try {
        const [trainingRows, partnerRows, personRows, rankRows, eventRows, resourceRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.TRAINING_PROGRESS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RANKS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.EVENTS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.RESOURCES).catch(() => [])
        ]);

        personMasterList = parsePersonsTable(personRows);
        partnersList = parsePartnersTable(partnerRows);
        ranksList = parseRanksTable(rankRows);
        eventsList = parseEventsTable(eventRows);
        resourcesList = parseResourcesTable(resourceRows);
        trainingList = parseTrainingTable(trainingRows);

        populateFilterDropdowns();
        populateModalSelects();
        refreshAllViews();
        AppToast.success(`已同步 ${trainingList.length} 筆培訓進度紀錄`);
    } catch (err) {
        console.warn('培訓進度讀取異常:', err);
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

function parsePersonsTable(rows) {
    return rows.map((r, idx) => ({
        person_id: getVal(r, 0, `PSN-${String(idx + 1).padStart(6, '0')}`),
        name_zh: getVal(r, 1, ''),
        name_en: getVal(r, 2, ''),
        preferred_name: getVal(r, 3, ''),
        display_name: getVal(r, 4, '')
    }));
}

function parsePartnersTable(rows) {
    return rows.map((r, idx) => ({
        partner_id: getVal(r, 0, `PTN-${String(idx + 1).padStart(4, '0')}`),
        person_id: getVal(r, 1, ''),
        member_no: getVal(r, 2, ''),
        current_rank_id: getVal(r, 13, 'RANK_01_MEMBER'),
        highest_rank_id: getVal(r, 14, 'RANK_01_MEMBER'),
        country_code: getVal(r, 17, 'TW'),
        is_our_team: getVal(r, 18, 'Y'),
        member_status: getVal(r, 21, '有效')
    }));
}

function parseRanksTable(rows) {
    return rows.map(r => ({
        rank_id: getVal(r, 0, ''),
        rank_code: getVal(r, 1, ''),
        rank_name_zh: getVal(r, 3, '')
    }));
}

function parseEventsTable(rows) {
    return rows
        .map(r => ({
            event_id: getVal(r, 0, ''),
            title: getVal(r, 1, '')
        }))
        .filter(e => e.event_id);
}

function parseResourcesTable(rows) {
    return rows
        .map(r => ({
            resource_id: getVal(r, 0, ''),
            title: getVal(r, 1, '')
        }))
        .filter(r => r.resource_id);
}

function parseTrainingTable(rows) {
    return rows
        .map((r, idx) => ({
            progress_id: getVal(r, 0, `PRG-${String(idx + 1).padStart(4, '0')}`),
            person_id: getVal(r, 1, ''),
            partner_id: getVal(r, 2, ''),
            attended_date: normalizeDateToDash(getVal(r, 3, '')),
            instructor_source: getVal(r, 4, ''),
            course_title: getVal(r, 5, ''),
            attendance_format: getVal(r, 6, '線上'),
            related_event_id: getVal(r, 7, ''),
            related_resource_id: getVal(r, 8, ''),
            completion_status: getVal(r, 9, '未開始'),
            notes: getVal(r, 10, ''),
            created_by: getVal(r, 11, ''),
            created_at: getVal(r, 12, ''),
            modified_by: getVal(r, 13, ''),
            modified_at: getVal(r, 14, '')
        }))
        .filter(rec => rec.progress_id && (rec.partner_id || rec.course_title));
}

// ============================================================================
// 5. 輔助解析與下拉選單填充
// ============================================================================
function normalizeDateToDash(val) {
    if (!val || val === '-') return '';
    if (window.AppDate && typeof AppDate.parse === 'function') {
        const parsed = AppDate.parse(val);
        if (parsed && parsed.year && parsed.month && parsed.day) {
            return `${parsed.year}-${parsed.month}-${parsed.day}`;
        }
    }
    return String(val).trim().replace(/\//g, '-').slice(0, 10);
}

function formatDateToSlash(val) {
    if (!val) return '';
    return String(val).trim().replace(/-/g, '/');
}

function getPartnerDisplayName(partnerId, personId) {
    if (window.EntityResolver) {
        if (partnerId) {
            const resolved = EntityResolver.partner(partnerId, partnersList, personMasterList, 1);
            if (resolved) return resolved;
        }
        if (personId) {
            const resolvedPerson = EntityResolver.person(personId, personMasterList, 1);
            if (resolvedPerson) return resolvedPerson;
        }
    }
    return partnerId || personId || '未指定夥伴';
}

function getPartnerMeta(partnerId) {
    return partnersList.find(p => p.partner_id === partnerId) || null;
}

function getRankBadgeHtml(rankId) {
    if (!rankId) return '<span class="text-muted small">-</span>';
    const rankObj = ranksList.find(r => r.rank_id === rankId || r.rank_code === rankId) || { rank_id: rankId, rank_code: rankId, rank_name_zh: rankId };
    if (window.UIBadges && UIBadges.rank && typeof UIBadges.rank.badge === 'function') {
        return UIBadges.rank.badge(rankObj);
    }
    return `<span class="badge badge-primary-subtle">${escapeHtml(rankObj.rank_name_zh || rankId)}</span>`;
}

function renderStatusBadge(status) {
    const meta = STATUS_META[status] || STATUS_META['未開始'];
    return `<span class="badge ${meta.className}"><i class="fa-solid ${meta.icon} me-1"></i>${escapeHtml(meta.label)}</span>`;
}

function renderFormatBadge(format) {
    if (!format) return '<span class="text-muted small">-</span>';
    const meta = FORMAT_META[format] || { label: format, icon: 'fa-tag', className: 'badge-gray-subtle' };
    return `<span class="badge ${meta.className}"><i class="fa-solid ${meta.icon} me-1"></i>${escapeHtml(meta.label)}</span>`;
}

function renderInstructorBadge(source) {
    const label = source || '未指定';
    return `<span class="badge badge-primary-subtle">${escapeHtml(label)}</span>`;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function populateFilterDropdowns() {
    const instructors = [...new Set(trainingList.map(r => r.instructor_source).filter(Boolean))];
    const courses = [...new Set(trainingList.map(r => r.course_title).filter(Boolean))];
    const months = [...new Set(trainingList.map(r => (r.attended_date || '').slice(0, 7)).filter(m => /^\d{4}-\d{2}$/.test(m)))].sort().reverse();

    fillSelectOptions('#filter-instructor-source', 'ALL', '全部來源', instructors.map(v => ({ value: v, label: v })));
    fillSelectOptions('#filter-course-title', 'ALL', '全部課程', courses.map(v => ({ value: v, label: v })));
    fillSelectOptions('#filter-attended-month', 'ALL', '全部月份', months.map(v => ({ value: v, label: v })));

    const partnerOptions = partnersList
        .map(p => ({
            value: p.partner_id,
            label: `${getPartnerDisplayName(p.partner_id, p.person_id)} (${p.member_no || p.partner_id})`
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hant'));
    fillSelectOptions('#filter-partner-id', 'ALL', '全部夥伴', partnerOptions);
}

function populateModalSelects() {
    const partnerOptions = partnersList
        .map(p => ({
            value: p.partner_id,
            label: `${getPartnerDisplayName(p.partner_id, p.person_id)} (${p.member_no || p.partner_id})`
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hant'));
    fillSelectOptions('#form-partner-id', '', '請選擇夥伴...', partnerOptions);

    fillSelectOptions('#form-related-event-id', '', '無關聯活動', eventsList.map(e => ({
        value: e.event_id,
        label: `${e.event_id}${e.title ? ` - ${e.title}` : ''}`
    })));

    fillSelectOptions('#form-related-resource-id', '', '無關聯資源', resourcesList.map(r => ({
        value: r.resource_id,
        label: `${r.resource_id}${r.title ? ` - ${r.title}` : ''}`
    })));

    const existingCourses = [...new Set([...DEFAULT_CORE_COURSES, ...trainingList.map(r => r.course_title).filter(Boolean)])];
    $('#courseTitleSuggestions').html(existingCourses.map(c => `<option value="${escapeHtml(c)}">`).join(''));

    const existingInstructors = [...new Set(['翁榮祥', '菲姐（廖櫻妃）', '葡眾官方', '團隊線上培訓', ...trainingList.map(r => r.instructor_source).filter(Boolean)])];
    $('#instructorSourceSuggestions').html(existingInstructors.map(i => `<option value="${escapeHtml(i)}">`).join(''));
}

function fillSelectOptions(selector, defaultVal, defaultLabel, items) {
    const $el = $(selector);
    const prevVal = $el.val();
    $el.empty().append(`<option value="${defaultVal}">${defaultLabel}</option>`);
    items.forEach(item => {
        $el.append(`<option value="${escapeHtml(item.value)}">${escapeHtml(item.label)}</option>`);
    });
    if (prevVal && $el.find(`option[value="${CSS.escape(prevVal)}"]`).length > 0) {
        $el.val(prevVal);
    }
}

// ============================================================================
// 6. 篩選與視圖更新引擎
// ============================================================================
function getFilteredRecords() {
    const status = $('#filter-completion-status').val() || 'ALL';
    const instructor = $('#filter-instructor-source').val() || 'ALL';
    const course = $('#filter-course-title').val() || 'ALL';
    const format = $('#filter-attendance-format').val() || 'ALL';
    const country = $('#filter-country-code').val() || 'ALL';
    const partnerId = $('#filter-partner-id').val() || 'ALL';
    const month = $('#filter-attended-month').val() || 'ALL';
    const keyword = ($('#filter-keyword').val() || '').trim().toLowerCase();

    return trainingList.filter(rec => {
        const partner = getPartnerMeta(rec.partner_id);
        if (status !== 'ALL' && rec.completion_status !== status) return false;
        if (instructor !== 'ALL' && rec.instructor_source !== instructor) return false;
        if (course !== 'ALL' && rec.course_title !== course) return false;
        if (format !== 'ALL' && rec.attendance_format !== format) return false;
        if (partnerId !== 'ALL' && rec.partner_id !== partnerId) return false;
        if (country !== 'ALL' && (partner?.country_code || '') !== country) return false;
        if (month !== 'ALL' && !(rec.attended_date || '').startsWith(month)) return false;

        if (keyword) {
            const dispName = getPartnerDisplayName(rec.partner_id, rec.person_id).toLowerCase();
            const memberNo = (partner?.member_no || '').toLowerCase();
            const haystack = [
                rec.progress_id,
                rec.partner_id,
                rec.person_id,
                dispName,
                memberNo,
                rec.course_title,
                rec.instructor_source,
                rec.attendance_format,
                rec.completion_status,
                rec.attended_date,
                rec.notes
            ].join(' ').toLowerCase();
            if (!haystack.includes(keyword)) return false;
        }
        return true;
    });
}

function refreshAllViews() {
    const filtered = getFilteredRecords();
    updateHudSummary(filtered);
    renderDataTableView(filtered);
    renderMatrixView(filtered);
    if ($('#tab-stats-view').hasClass('active')) {
        renderStatsCharts(filtered);
    }
    if (filterDockController) {
        filterDockController.refresh();
    }
}

function updateHudSummary(records) {
    const total = records.length;
    const completed = records.filter(r => r.completion_status === '已完成').length;
    const inProgress = records.filter(r => r.completion_status === '進行中').length;
    const pending = records.filter(r => r.completion_status === '未開始' || r.completion_status === '待補課').length;
    const uniquePartners = new Set(records.map(r => r.partner_id).filter(Boolean)).size;
    const rate = total > 0 ? Math.round((completed / total) * 100) : 0;

    $('#hud-total-records').text(total.toLocaleString());
    $('#hud-completed-count').text(completed.toLocaleString());
    $('#hud-inprogress-count').text(inProgress.toLocaleString());
    $('#hud-pending-count').text(pending.toLocaleString());
    $('#hud-covered-partners').text(uniquePartners.toLocaleString());
    $('#hud-completion-rate').text(`${rate}%`);
}

// ============================================================================
// 7. DataTable 清單渲染
// ============================================================================
function formatTableRow(rec) {
    const partner = getPartnerMeta(rec.partner_id);
    const dispName = getPartnerDisplayName(rec.partner_id, rec.person_id);
    const countryHtml = window.UIBadges && UIBadges.common ? UIBadges.common.country(partner?.country_code || 'TW') : '';
    const memberNoHtml = partner?.member_no ? `<span class="text-muted small ms-1">#${escapeHtml(partner.member_no)}</span>` : '';

    return {
        partner: `
            <div class="d-flex flex-column">
                <div class="fw-bold text-light">${countryHtml} ${escapeHtml(dispName)}${memberNoHtml}</div>
                <small class="text-muted">${escapeHtml(rec.progress_id)}</small>
            </div>
        `,
        rank: getRankBadgeHtml(partner?.current_rank_id || ''),
        course: `
            <div class="d-flex flex-column">
                <span class="fw-semibold text-light">${escapeHtml(rec.course_title || '-')}</span>
                ${rec.notes ? `<small class="text-muted text-truncate" style="max-width: 240px;">${escapeHtml(rec.notes)}</small>` : ''}
            </div>
        `,
        instructor: renderInstructorBadge(rec.instructor_source),
        format: renderFormatBadge(rec.attendance_format),
        attended_date: rec.attended_date ? `<span class="text-light">${escapeHtml(rec.attended_date)}</span>` : '<span class="text-muted">-</span>',
        status: renderStatusBadge(rec.completion_status),
        actions: `
            <div class="btn-group btn-group-sm" role="group">
                <button type="button" class="btn btn-outline-info" title="檢視詳情" onclick="openTrainingDetailModal('${escapeHtml(rec.progress_id)}')">
                    <i class="fa-solid fa-eye"></i>
                </button>
                <button type="button" class="btn btn-outline-primary" title="編輯" onclick="openTrainingModalForEdit('${escapeHtml(rec.progress_id)}')">
                    <i class="fa-solid fa-pen-to-square"></i>
                </button>
                <button type="button" class="btn btn-outline-danger" title="刪除" onclick="deleteTrainingRecord('${escapeHtml(rec.progress_id)}')">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `
    };
}

function renderDataTableView(records) {
    const formatted = records.map(formatTableRow);

    if (dataTableInstance) {
        dataTableInstance.clear().rows.add(formatted).draw();
        return;
    }

    dataTableInstance = $('#training-datatable').DataTable({
        data: formatted,
        order: [[5, 'desc']],
        columns: [
            { data: 'partner' },
            { data: 'rank', className: 'text-center' },
            { data: 'course' },
            { data: 'instructor', className: 'text-center' },
            { data: 'format', className: 'text-center' },
            { data: 'attended_date', className: 'text-center' },
            { data: 'status', className: 'text-center' },
            { data: 'actions', className: 'text-end', orderable: false }
        ]
    });
}

// ============================================================================
// 8. 夥伴培訓矩陣渲染
// ============================================================================
function renderMatrixView(records) {
    const $container = $('#training-matrix-container');
    const dataCourses = [...new Set(records.map(r => r.course_title).filter(Boolean))];
    const courses = dataCourses.length > 0 ? dataCourses : DEFAULT_CORE_COURSES;

    const partnerFilter = $('#filter-partner-id').val() || 'ALL';
    const countryFilter = $('#filter-country-code').val() || 'ALL';

    const targetPartners = partnersList.filter(p => {
        if (partnerFilter !== 'ALL' && p.partner_id !== partnerFilter) return false;
        if (countryFilter !== 'ALL' && p.country_code !== countryFilter) return false;
        return p.is_our_team === 'Y' || records.some(r => r.partner_id === p.partner_id);
    });

    if (targetPartners.length === 0) {
        $container.html('<div class="text-center text-muted py-5"><i class="fa-solid fa-inbox fa-2x mb-2 d-block"></i>尚無符合條件的夥伴培訓資料</div>');
        return;
    }

    const recordMap = new Map();
    records.forEach(r => {
        recordMap.set(`${r.partner_id}__${r.course_title}`, r);
    });

    const headerCols = courses.map(c => `<th class="text-center">${escapeHtml(c)}</th>`).join('');
    const bodyRows = targetPartners.map(p => {
        const dispName = getPartnerDisplayName(p.partner_id, p.person_id);
        let doneCount = 0;

        const cells = courses.map(courseTitle => {
            const rec = recordMap.get(`${p.partner_id}__${courseTitle}`);
            if (!rec) {
                return `
                    <td class="text-center">
                        <button type="button" class="matrix-cell-btn text-muted" title="點擊新增培訓紀錄"
                            onclick="openTrainingModalForPreset('${escapeHtml(p.partner_id)}', '${escapeHtml(courseTitle)}')">
                            <i class="fa-solid fa-minus"></i>
                        </button>
                    </td>
                `;
            }

            if (rec.completion_status === '已完成') doneCount++;
            const meta = STATUS_META[rec.completion_status] || STATUS_META['未開始'];
            const iconColor = rec.completion_status === '已完成'
                ? 'text-success'
                : rec.completion_status === '進行中'
                    ? 'text-info'
                    : rec.completion_status === '待補課'
                        ? 'text-warning'
                        : 'text-muted';

            return `
                <td class="text-center">
                    <button type="button" class="matrix-cell-btn ${iconColor}" title="${escapeHtml(rec.completion_status)}（${escapeHtml(rec.attended_date || '未填日期')}）"
                        onclick="openTrainingModalForEdit('${escapeHtml(rec.progress_id)}')">
                        <i class="fa-solid ${meta.icon}"></i>
                    </button>
                </td>
            `;
        }).join('');

        const pct = courses.length > 0 ? Math.round((doneCount / courses.length) * 100) : 0;

        return `
            <tr>
                <td class="matrix-sticky-col">
                    <div class="fw-bold text-light">${escapeHtml(dispName)}</div>
                    <small class="text-muted">${escapeHtml(p.member_no || p.partner_id)}</small>
                </td>
                <td class="matrix-progress-wrap">
                    <div class="d-flex justify-content-between small mb-1">
                        <span class="text-muted">${doneCount}/${courses.length}</span>
                        <span class="fw-bold text-accent">${pct}%</span>
                    </div>
                    <div class="progress">
                        <div class="progress-bar bg-primary" style="width: ${pct}%"></div>
                    </div>
                </td>
                ${cells}
            </tr>
        `;
    }).join('');

    $container.html(`
        <table class="table table-hover align-middle training-matrix-table mb-0">
            <thead>
                <tr>
                    <th class="matrix-sticky-col">夥伴</th>
                    <th class="text-center">完成度</th>
                    ${headerCols}
                </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
        </table>
    `);
}

// ============================================================================
// 9. 統計圖表 (AppChart)
// ============================================================================
function renderStatsCharts(records) {
    if (!window.AppChart) return;

    const statusLabels = ['已完成', '進行中', '待補課', '未開始'];
    const statusData = statusLabels.map(l => records.filter(r => r.completion_status === l).length);

    AppChart.render('chart-status-dist', AppChart.createDoughnut({
        labels: statusLabels,
        data: statusData,
        colors: ['#10b981', '#38bdf8', '#fbbf24', '#64748b'],
        unit: '筆',
        centerKpi: {
            label: '總紀錄',
            value: String(records.length)
        }
    }));

    const sourceCounts = {};
    records.forEach(r => {
        const key = r.instructor_source || '未指定';
        sourceCounts[key] = (sourceCounts[key] || 0) + 1;
    });

    const sourceLabels = Object.keys(sourceCounts);
    const sourceData = sourceLabels.map(k => sourceCounts[k]);

    AppChart.render('chart-instructor-dist', AppChart.createBar({
        labels: sourceLabels.length > 0 ? sourceLabels : ['尚無資料'],
        data: sourceData.length > 0 ? sourceData : [0],
        datasetLabel: '培訓場次',
        unit: '筆'
    }));
}

// ============================================================================
// 10. 新增 / 編輯 / 檢視 / 刪除 (C/R/U/D)
// ============================================================================
function generateNextProgressId() {
    const seqs = trainingList
        .map(r => {
            const match = String(r.progress_id).match(/(\d+)$/);
            return match ? parseInt(match[1], 10) : 0;
        })
        .filter(n => !isNaN(n));
    const maxSeq = seqs.length > 0 ? Math.max(...seqs) : 0;
    return `PRG-${String(maxSeq + 1).padStart(4, '0')}`;
}

function getCurrentOperatorName() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return 'SYSTEM';
        const parsed = JSON.parse(raw);
        return parsed.name || parsed.user || 'SYSTEM';
    } catch (e) {
        return 'SYSTEM';
    }
}

function formatNowTimestamp() {
    const d = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function openTrainingModalForCreate() {
    $('#form-mode').val('add');
    $('#trainingFormModalLabel').html('<i class="fa-solid fa-graduation-cap text-primary me-1"></i>新增培訓紀錄');
    $('#form-progress-id').val(generateNextProgressId());
    $('#form-partner-id').val('');
    $('#form-person-hint').text('關聯自然人代碼：-');
    $('#form-course-title').val('');
    $('#form-instructor-source').val('');
    $('#form-attendance-format').val('線上');
    $('#form-attended-date').val(new Date().toISOString().slice(0, 10));
    $('#form-completion-status').val('已完成');
    $('#form-related-event-id').val('');
    $('#form-related-resource-id').val('');
    $('#form-notes').val('');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('trainingFormModal')).show();
}

function openTrainingModalForPreset(partnerId, courseTitle) {
    openTrainingModalForCreate();
    $('#form-partner-id').val(partnerId).trigger('change');
    $('#form-course-title').val(courseTitle);
}

function openTrainingModalForEdit(progressId) {
    const rec = trainingList.find(r => r.progress_id === progressId);
    if (!rec) {
        AppToast.error('找不到指定的培訓紀錄');
        return;
    }

    $('#form-mode').val('edit');
    $('#trainingFormModalLabel').html(`<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯培訓紀錄 - ${escapeHtml(progressId)}`);
    $('#form-progress-id').val(rec.progress_id);
    $('#form-partner-id').val(rec.partner_id).trigger('change');
    $('#form-course-title').val(rec.course_title);
    $('#form-instructor-source').val(rec.instructor_source || '');
    $('#form-attendance-format').val(rec.attendance_format || '線上');
    $('#form-attended-date').val(normalizeDateToDash(rec.attended_date));
    $('#form-completion-status').val(rec.completion_status || '未開始');
    $('#form-related-event-id').val(rec.related_event_id || '');
    $('#form-related-resource-id').val(rec.related_resource_id || '');
    $('#form-notes').val(rec.notes || '');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('trainingFormModal')).show();
}

function openTrainingDetailModal(progressId) {
    const rec = trainingList.find(r => r.progress_id === progressId);
    if (!rec) return;

    activeDetailId = progressId;
    const partner = getPartnerMeta(rec.partner_id);
    const dispName = getPartnerDisplayName(rec.partner_id, rec.person_id);
    const countryHtml = window.UIBadges && UIBadges.common ? UIBadges.common.country(partner?.country_code || 'TW') : '';
    const eventObj = eventsList.find(e => e.event_id === rec.related_event_id);
    const resObj = resourcesList.find(r => r.resource_id === rec.related_resource_id);

    $('#detail-progress-id').text(rec.progress_id);
    $('#detail-partner-name').text(dispName);
    $('#detail-status-badge').html(renderStatusBadge(rec.completion_status));
    $('#detail-partner-badges').html(`${countryHtml} ${getRankBadgeHtml(partner?.current_rank_id || '')}`);
    $('#detail-course-title').text(rec.course_title || '-');
    $('#detail-instructor-source').html(renderInstructorBadge(rec.instructor_source));
    $('#detail-attendance-format').html(renderFormatBadge(rec.attendance_format));
    $('#detail-attended-date').text(rec.attended_date || '未填寫');
    $('#detail-related-event').text(rec.related_event_id ? `${rec.related_event_id}${eventObj?.title ? ` (${eventObj.title})` : ''}` : '無');
    $('#detail-related-resource').text(rec.related_resource_id ? `${rec.related_resource_id}${resObj?.title ? ` (${resObj.title})` : ''}` : '無');
    $('#detail-notes').text(rec.notes || '無備註');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('trainingDetailModal')).show();
}

async function saveTrainingRecord() {
    const mode = $('#form-mode').val();
    const progressId = ($('#form-progress-id').val() || '').trim();
    const partnerId = ($('#form-partner-id').val() || '').trim();
    const courseTitle = ($('#form-course-title').val() || '').trim();
    const instructorSource = ($('#form-instructor-source').val() || '').trim();
    const attendanceFormat = ($('#form-attendance-format').val() || '線上').trim();
    const attendedDateDash = ($('#form-attended-date').val() || '').trim();
    const completionStatus = ($('#form-completion-status').val() || '').trim();
    const relatedEventId = ($('#form-related-event-id').val() || '').trim();
    const relatedResourceId = ($('#form-related-resource-id').val() || '').trim();
    const notes = ($('#form-notes').val() || '').trim();

    if (!partnerId || !courseTitle || !instructorSource) {
        AppToast.warning('請填寫事業夥伴、課程主題與講師來源');
        return;
    }

    const partner = getPartnerMeta(partnerId);
    const existing = trainingList.find(r => r.progress_id === progressId);
    const operator = getCurrentOperatorName();
    const nowStr = formatNowTimestamp();

    const recordObj = {
        progress_id: progressId,
        person_id: partner?.person_id || existing?.person_id || '',
        partner_id: partnerId,
        attended_date: attendedDateDash,
        instructor_source: instructorSource,
        course_title: courseTitle,
        attendance_format: attendanceFormat,
        related_event_id: relatedEventId,
        related_resource_id: relatedResourceId,
        completion_status: completionStatus,
        notes: notes,
        created_by: mode === 'add' ? operator : (existing?.created_by || operator),
        created_at: mode === 'add' ? nowStr : (existing?.created_at || nowStr),
        modified_by: operator,
        modified_at: nowStr
    };

    const rowDataArray = [
        recordObj.progress_id,
        recordObj.person_id,
        recordObj.partner_id,
        formatDateToSlash(recordObj.attended_date),
        recordObj.instructor_source,
        recordObj.course_title,
        recordObj.attendance_format,
        recordObj.related_event_id,
        recordObj.related_resource_id,
        recordObj.completion_status,
        recordObj.notes,
        recordObj.created_by,
        recordObj.created_at,
        recordObj.modified_by,
        recordObj.modified_at
    ];

    const $btn = $('#btn-save-training');
    $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>儲存中...');

    try {
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.TRAINING_PROGRESS, progressId, rowDataArray, GAS_DEPLOY_ID.ORG);
            trainingList.unshift(recordObj);
            AppToast.success(`培訓紀錄【${progressId}】已成功新增！`);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.TRAINING_PROGRESS, progressId, rowDataArray, GAS_DEPLOY_ID.ORG);
            const idx = trainingList.findIndex(r => r.progress_id === progressId);
            if (idx !== -1) {
                trainingList[idx] = recordObj;
            }
            AppToast.success(`培訓紀錄【${progressId}】已成功更新！`);
        }

        bootstrap.Modal.getOrCreateInstance(document.getElementById('trainingFormModal')).hide();
        populateFilterDropdowns();
        populateModalSelects();
        refreshAllViews();
    } catch (err) {
        console.error('儲存培訓紀錄失敗:', err);
        AppToast.error(err.message || '儲存失敗，請確認試算表工作表與權限');
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存紀錄');
    }
}

async function deleteTrainingRecord(progressId) {
    const rec = trainingList.find(r => r.progress_id === progressId);
    const label = rec ? `${getPartnerDisplayName(rec.partner_id, rec.person_id)} - ${rec.course_title}` : progressId;

    const confirmed = await AppDialog.confirm(`確定要刪除培訓紀錄【${label}】嗎？`, {
        title: '刪除確認',
        confirmText: '確定刪除',
        confirmClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.TRAINING_PROGRESS, progressId, GAS_DEPLOY_ID.ORG);
        trainingList = trainingList.filter(r => r.progress_id !== progressId);
        populateFilterDropdowns();
        populateModalSelects();
        refreshAllViews();
        AppToast.success(`培訓紀錄【${progressId}】已成功刪除！`);
    } catch (err) {
        console.error('刪除培訓紀錄失敗:', err);
        AppToast.error(err.message || '刪除失敗，請稍後再試');
    }
}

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

let dataTableTraining = null;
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
        $('#filterCompletionStatus').val('ALL');
        $('#filterInstructorSource').val('ALL');
        $('#filterCourseTitle').val('ALL');
        $('#filterAttendanceFormat').val('ALL');
        $('#filterCountryCode').val('ALL');
        $('#filterPartnerId').val('ALL');
        $('#filterAttendedMonth').val('ALL');
        $('#filterKeyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshAllViews();
    });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#paneTableView' && dataTableTraining) {
            dataTableTraining.columns.adjust().draw(false);
        } else if (target === '#paneStatsView') {
            requestAnimationFrame(() => {
                setTimeout(() => {
                    renderStatsCharts(getFilteredRecords());
                    $(window).trigger('resize');
                }, 60);
            });
        }
    });

    $('#formPartnerId').on('change', function () {
        const partnerId = $(this).val();
        const partner = partnersList.find(p => p.partner_id === partnerId);
        $('#formPersonHint').text(`關聯自然人代碼：${partner ? (partner.person_id || '-') : '-'}`);
    });

    $('#formTraining').on('submit', async function (e) {
        e.preventDefault();
        await saveTrainingRecord();
    });

    $('#btnDetailEdit').on('click', function () {
        if (!activeDetailId) return;
        const modalEl = document.getElementById('modalTrainingDetail');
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
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.TRAINING_PROGRESS).catch(err => { console.warn('[org-training] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[org-training] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[org-training] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RANKS).catch(err => { console.warn('[org-training] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.EVENTS).catch(err => { console.warn('[org-training] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.RESOURCES).catch(err => { console.warn('[org-training] 雲端資料讀取失敗:', err); return []; })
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

    fillSelectOptions('#filterInstructorSource', 'ALL', '全部來源', instructors.map(v => ({ value: v, label: v })));
    fillSelectOptions('#filterCourseTitle', 'ALL', '全部課程', courses.map(v => ({ value: v, label: v })));
    fillSelectOptions('#filterAttendedMonth', 'ALL', '全部月份', months.map(v => ({ value: v, label: v })));

    const partnerOptions = partnersList
        .map(p => ({
            value: p.partner_id,
            label: `${getPartnerDisplayName(p.partner_id, p.person_id)} (${p.member_no || p.partner_id})`
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hant'));
    fillSelectOptions('#filterPartnerId', 'ALL', '全部夥伴', partnerOptions);
}

function populateModalSelects() {
    const partnerOptions = partnersList
        .map(p => ({
            value: p.partner_id,
            label: `${getPartnerDisplayName(p.partner_id, p.person_id)} (${p.member_no || p.partner_id})`
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-Hant'));
    fillSelectOptions('#formPartnerId', '', '請選擇夥伴...', partnerOptions);

    fillSelectOptions('#formRelatedEventId', '', '無關聯活動', eventsList.map(e => ({
        value: e.event_id,
        label: `${e.event_id}${e.title ? ` - ${e.title}` : ''}`
    })));

    fillSelectOptions('#formRelatedResourceId', '', '無關聯資源', resourcesList.map(r => ({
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
    const status = $('#filterCompletionStatus').val() || 'ALL';
    const instructor = $('#filterInstructorSource').val() || 'ALL';
    const course = $('#filterCourseTitle').val() || 'ALL';
    const format = $('#filterAttendanceFormat').val() || 'ALL';
    const country = $('#filterCountryCode').val() || 'ALL';
    const partnerId = $('#filterPartnerId').val() || 'ALL';
    const month = $('#filterAttendedMonth').val() || 'ALL';
    const keyword = ($('#filterKeyword').val() || '').trim().toLowerCase();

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
    renderStatsCharts(filtered);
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

    $('#hudTotalRecords').text(total.toLocaleString());
    $('#hudCompletedCount').text(completed.toLocaleString());
    $('#hudInprogressCount').text(inProgress.toLocaleString());
    $('#hudPendingCount').text(pending.toLocaleString());
    $('#hudCoveredPartners').text(uniquePartners.toLocaleString());
    $('#hudCompletionRate').text(`${rate}%`);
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
            <div class="d-flex flex-column cell-wrap">
                <span class="fw-semibold text-light">${escapeHtml(rec.course_title || '-')}</span>
                ${rec.notes ? `<small class="text-muted">${escapeHtml(rec.notes)}</small>` : ''}
            </div>
        `,
        instructor: renderInstructorBadge(rec.instructor_source),
        format: renderFormatBadge(rec.attendance_format),
        attended_date: rec.attended_date ? `<span class="text-light">${escapeHtml(rec.attended_date)}</span>` : '<span class="text-muted">-</span>',
        status: renderStatusBadge(rec.completion_status),
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="檢視詳情" onclick="openTrainingDetailModal('${escapeHtml(rec.progress_id)}')">
                    <i class="fa-solid fa-eye"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-primary py-1 px-2" title="編輯" onclick="openTrainingModalForEdit('${escapeHtml(rec.progress_id)}')">
                    <i class="fa-solid fa-pen-to-square"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteTrainingRecord('${escapeHtml(rec.progress_id)}')">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `
    };
}

function renderDataTableView(records) {
    const formatted = records.map(formatTableRow);

    if (dataTableTraining) {
        dataTableTraining.clear().rows.add(formatted).draw();
    } else {
        dataTableTraining = $('#tableTraining').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[5, 'desc']],
            columns: [
                { data: 'partner', width: '140px' },
                { data: 'rank', className: 'text-center', width: '110px' },
                { data: 'course', width: '250px' },
                { data: 'instructor', className: 'text-center', width: '110px' },
                { data: 'format', className: 'text-center', width: '105px' },
                { data: 'attended_date', className: 'text-center', width: '110px' },
                { data: 'status', className: 'text-center', width: '100px' },
                { data: 'actions', className: 'text-end', width: '125px', orderable: false }
            ]
        });
    }

    setTimeout(() => {
        if (dataTableTraining) {
            dataTableTraining.columns.adjust();
        }
    }, 50);
}

// ============================================================================
// 8. 統計圖表 (AppChart)
// ============================================================================
function renderStatsCharts(records) {
    if (typeof AppChart === 'undefined') return;
    const dataset = Array.isArray(records) ? records : [];

    // 1. 學習狀態分佈
    const statusLabels = ['已完成', '進行中', '待補課', '未開始'];
    const statusData = statusLabels.map(l => dataset.filter(r => r.completion_status === l).length);

    AppChart.render('chartStatusDist', AppChart.createDoughnut({
        labels: statusLabels,
        data: statusData,
        colors: ['#10b981', '#38bdf8', '#fbbf24', '#64748b'],
        unit: '筆',
        centerKpi: {
            label: '總紀錄',
            value: `${dataset.length} 筆`
        }
    }));

    // 2. 上課形式佔比
    const formatLabels = ['線上', '線上講座', '線下'];
    const formatCounts = formatLabels.map(l => dataset.filter(r => r.attendance_format === l).length);
    const otherFormatCount = dataset.filter(r => r.attendance_format && !formatLabels.includes(r.attendance_format)).length;
    if (otherFormatCount > 0) {
        formatLabels.push('其他');
        formatCounts.push(otherFormatCount);
    }

    AppChart.render('chartFormatDist', AppChart.createDoughnut({
        labels: formatLabels,
        data: formatCounts,
        colors: ['#38bdf8', '#06b6d4', '#fbbf24', '#64748b'],
        unit: '筆',
        centerKpi: {
            label: '完課率',
            value: dataset.length > 0 ? `${Math.round((statusData[0] / dataset.length) * 100)}%` : '0%'
        }
    }));

    // 3. 講師來源場次統計
    const sourceCounts = {};
    dataset.forEach(r => {
        const key = r.instructor_source || '未指定';
        sourceCounts[key] = (sourceCounts[key] || 0) + 1;
    });

    const sourceLabels = Object.keys(sourceCounts);
    const sourceData = sourceLabels.map(k => sourceCounts[k]);

    AppChart.render('chartInstructorDist', AppChart.createBar({
        labels: sourceLabels.length > 0 ? sourceLabels : ['尚無資料'],
        data: sourceData.length > 0 ? sourceData : [0],
        datasetLabel: '培訓場次',
        unit: '筆'
    }));
}

// ============================================================================
// 9. 新增 / 編輯 / 檢視 / 刪除 (C/R/U/D)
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
    $('#formMode').val('add');
    $('#modalTrainingFormModalLabel').html('<i class="fa-solid fa-graduation-cap text-primary me-1"></i>新增培訓紀錄');
    $('#formProgressId').val(generateNextProgressId());
    $('#formPartnerId').val('');
    $('#formPersonHint').text('關聯自然人代碼：-');
    $('#formCourseTitle').val('');
    $('#formInstructorSource').val('');
    $('#formAttendanceFormat').val('線上');
    $('#formAttendedDate').val(new Date().toISOString().slice(0, 10));
    $('#formCompletionStatus').val('已完成');
    $('#formRelatedEventId').val('');
    $('#formRelatedResourceId').val('');
    $('#formNotes').val('');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalTrainingForm')).show();
}

function openTrainingModalForEdit(progressId) {
    const rec = trainingList.find(r => r.progress_id === progressId);
    if (!rec) {
        AppToast.error('找不到指定的培訓紀錄');
        return;
    }

    $('#formMode').val('edit');
    $('#modalTrainingFormModalLabel').html(`<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯培訓紀錄 - ${escapeHtml(progressId)}`);
    $('#formProgressId').val(rec.progress_id);
    $('#formPartnerId').val(rec.partner_id).trigger('change');
    $('#formCourseTitle').val(rec.course_title);
    $('#formInstructorSource').val(rec.instructor_source || '');
    $('#formAttendanceFormat').val(rec.attendance_format || '線上');
    $('#formAttendedDate').val(normalizeDateToDash(rec.attended_date));
    $('#formCompletionStatus').val(rec.completion_status || '未開始');
    $('#formRelatedEventId').val(rec.related_event_id || '');
    $('#formRelatedResourceId').val(rec.related_resource_id || '');
    $('#formNotes').val(rec.notes || '');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalTrainingForm')).show();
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

    $('#detailProgressId').text(rec.progress_id);
    $('#detailPartnerName').text(dispName);
    $('#detailStatusBadge').html(renderStatusBadge(rec.completion_status));
    $('#detailPartnerBadges').html(`${countryHtml} ${getRankBadgeHtml(partner?.current_rank_id || '')}`);
    $('#detailCourseTitle').text(rec.course_title || '-');
    $('#detailInstructorSource').html(renderInstructorBadge(rec.instructor_source));
    $('#detailAttendanceFormat').html(renderFormatBadge(rec.attendance_format));
    $('#detailAttendedDate').text(rec.attended_date || '未填寫');
    $('#detailRelatedEvent').text(rec.related_event_id ? `${rec.related_event_id}${eventObj?.title ? ` (${eventObj.title})` : ''}` : '無');
    $('#detailRelatedResource').text(rec.related_resource_id ? `${rec.related_resource_id}${resObj?.title ? ` (${resObj.title})` : ''}` : '無');
    $('#detailNotes').text(rec.notes || '無備註');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalTrainingDetail')).show();
}

async function saveTrainingRecord() {
    const mode = $('#formMode').val();
    const progressId = ($('#formProgressId').val() || '').trim();
    const partnerId = ($('#formPartnerId').val() || '').trim();
    const courseTitle = ($('#formCourseTitle').val() || '').trim();
    const instructorSource = ($('#formInstructorSource').val() || '').trim();
    const attendanceFormat = ($('#formAttendanceFormat').val() || '線上').trim();
    const attendedDateDash = ($('#formAttendedDate').val() || '').trim();
    const completionStatus = ($('#formCompletionStatus').val() || '').trim();
    const relatedEventId = ($('#formRelatedEventId').val() || '').trim();
    const relatedResourceId = ($('#formRelatedResourceId').val() || '').trim();
    const notes = ($('#formNotes').val() || '').trim();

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

    const $btn = $('#btnSaveTraining');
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

        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalTrainingForm')).hide();
        populateFilterDropdowns();
        populateModalSelects();
        refreshAllViews();
    } catch (err) {
        console.error('儲存培訓紀錄失敗:', err);
        AppToast.error(err.message || '儲存失敗，請確認試算表工作表與權限');
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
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

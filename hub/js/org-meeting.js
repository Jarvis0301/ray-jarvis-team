/**
 * ============================================================================
 * 榮祥團隊核心版戰情室 - 會議紀錄模組 (org-meeting.js)
 * 對應資料表：04_組織 -> 會議紀錄 (org_meetings, 19 欄)
 * 關聯主檔：夥伴主檔 (org_partners)、個人主檔 (psn_person)、職級主檔 (org_ranks)
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與資料庫設定
// ============================================================================
const SPREADSHEET_ID = {
    ORG: APP_CONFIG.SHEETS.ORG,
    PSN: APP_CONFIG.SHEETS.PSN
};

const GAS_DEPLOY_ID = {
    ORG: APP_CONFIG.GAS.ORG
};

const SHEET_NAMES = {
    MEETINGS: APP_CONFIG.SHEET_NAMES.ORG.MEETINGS,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    RANKS: APP_CONFIG.SHEET_NAMES.ORG.RANKS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON
};

const TYPE_META = {
    '團隊營運會議': { className: 'badge-primary-subtle', icon: 'fa-sitemap' },
    '團隊線上培訓': { className: 'badge-info-subtle', icon: 'fa-laptop' },
    '體系線下交流': { className: 'badge-cyan-subtle', icon: 'fa-people-group' },
    '個人一對一談話': { className: 'badge-success-subtle', icon: 'fa-comments' },
    '雙創始人': { className: 'badge-danger-subtle', icon: 'fa-chess-king' },
    '核心領導': { className: 'badge-warning-subtle', icon: 'fa-crown' },
    '月度檢討': { className: 'badge-secondary-subtle', icon: 'fa-chart-column' },
    '緊急調度': { className: 'badge-danger-subtle', icon: 'fa-bolt' }
};

const STATUS_META = {
    '已排程': { className: 'badge-info-subtle', icon: 'fa-calendar-plus' },
    '進行中': { className: 'badge-warning-subtle', icon: 'fa-spinner' },
    '已完成': { className: 'badge-success-subtle', icon: 'fa-circle-check' },
    '待辦全結案': { className: 'badge-primary-subtle', icon: 'fa-check-double' },
    '已結束': { className: 'badge-muted-subtle', icon: 'fa-flag-checkered' }
};

const PRIORITY_META = {
    HIGH: { label: '高', className: 'badge-danger-subtle' },
    MEDIUM: { label: '中', className: 'badge-warning-subtle' },
    LOW: { label: '低', className: 'badge-info-subtle' }
};

// ============================================================================
// 2. 全域狀態管理
// ============================================================================
let meetingsList = [];
let partnersList = [];
let personMasterList = [];
let ranksList = [];

let selectedMeetingId = '';
let activeModalMeetingId = '';
let actionTrackerScope = 'PENDING';
let dataTableMeeting = null;
let filterDockController = null;
let isInitialized = false;

// ============================================================================
// 3. 生命週期與事件綁定
// ============================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter && GAS_DEPLOY_ID.ORG) {
        SheetAdapter.init(GAS_DEPLOY_ID.ORG);
    }
    if (isInitialized) return;
    isInitialized = true;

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

    let keywordTimer = null;
    $('#filterKeyword').on('input', function () {
        clearTimeout(keywordTimer);
        keywordTimer = setTimeout(() => refreshAllViews(), 180);
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterMeetingType').val('ALL');
        $('#filterMeetingStatus').val('ALL');
        $('#filterHostPartner').val('ALL');
        $('#filterRecorderPartner').val('ALL');
        $('#filterMeetingMonth').val('ALL');
        $('#filterActionState').val('ALL');
        $('#filterKeyword').val('');
        $('#btnClearKeyword').addClass('d-none');
        if (filterDockController) filterDockController.refresh();
        refreshAllViews();
    });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#paneTableView' && dataTableMeeting) {
            dataTableMeeting.columns.adjust().draw(false);
        }
    });

    // 時間軸點擊切換會議
    $(document).on('click', '.timeline-item', function () {
        const meetingId = $(this).data('id');
        if (!meetingId) return;
        selectedMeetingId = meetingId;
        $('.timeline-item').removeClass('active');
        $(this).addClass('active');
        renderDetailWorkspace(getFilteredRecords());
    });

    // 跨會議待辦追蹤範圍切換
    $(document).on('click', '.action-scope-btn', function () {
        $('.action-scope-btn').removeClass('active');
        $(this).addClass('active');
        actionTrackerScope = $(this).data('scope') || 'PENDING';
        renderCrossActionView(getFilteredRecords());
    });

    // 工作台／跨會議追蹤待辦核取方塊即時切換
    $(document).on('change', '.action-toggle-checkbox', async function () {
        const meetingId = $(this).data('meeting-id');
        const actionId = $(this).data('action-id');
        const isChecked = $(this).is(':checked');
        await toggleActionItemStatus(meetingId, actionId, isChecked);
    });

    // 跨會議待辦點擊跳轉至該場會議工作台
    $(document).on('click', '.btn-jump-meeting', function () {
        const meetingId = $(this).data('meeting-id');
        if (!meetingId) return;
        selectedMeetingId = meetingId;
        const tabBtn = document.getElementById('tabTimelineLink');
        if (tabBtn) bootstrap.Tab.getOrCreateInstance(tabBtn).show();
        refreshAllViews();
    });

    // 新增待辦輸入列（表單內）
    $('#btnAddActionRow').on('click', function () {
        appendFormActionRow();
    });

    $(document).on('click', '.btn-remove-form-action', function () {
        $(this).closest('.form-action-row').remove();
        if ($('#formActionList .form-action-row').length === 0) {
            $('#formActionList').html('<div class="text-muted small py-1 empty-action-hint">尚未新增待辦事項，可點擊右上方「新增待辦」建立。</div>');
        }
    });

    // 會議日期變更時，新增模式自動更新會議編號建議值
    $('#formMeetingDate').on('change', function () {
        if ($('#formMode').val() === 'add') {
            $('#formMeetingNo').val(generateNextMeetingNo($(this).val()));
        }
    });

    // 表單送出（原生 form 已設 novalidate，統一由 AppToast 驗證提示）
    $('#formMeeting').on('submit', async function (e) {
        e.preventDefault();
        await saveMeetingRecord();
    });

    // 詳情 Modal 按鈕
    $('#btnModalEdit').on('click', function () {
        if (!activeModalMeetingId) return;
        const modalEl = document.getElementById('modalMeetingDetail');
        const inst = bootstrap.Modal.getInstance(modalEl);
        if (inst) inst.hide();
        openMeetingModalForEdit(activeModalMeetingId);
    });

    $('#btnModalDelete').on('click', async function () {
        if (!activeModalMeetingId) return;
        const targetId = activeModalMeetingId;
        const modalEl = document.getElementById('modalMeetingDetail');
        const inst = bootstrap.Modal.getInstance(modalEl);
        if (inst) inst.hide();
        await deleteMeetingRecord(targetId);
    });
}

// ============================================================================
// 4. 雲端資料讀取與解析
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入會議紀錄與夥伴主檔...');

    try {
        const [meetingRows, partnerRows, personRows, rankRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.MEETINGS).catch(err => { console.warn('[org-meeting] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[org-meeting] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[org-meeting] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RANKS).catch(err => { console.warn('[org-meeting] 雲端資料讀取失敗:', err); return []; })
        ]);

        personMasterList = parsePersonsTable(personRows);
        partnersList = parsePartnersTable(partnerRows);
        ranksList = parseRanksTable(rankRows);
        meetingsList = parseMeetingsTable(meetingRows);

        populateFilterDropdowns();
        populatePartnerSelectsInModal();
        refreshAllViews();
        AppToast.success(`已同步 ${meetingsList.length} 筆會議紀錄`);
    } catch (err) {
        console.warn('會議紀錄讀取異常:', err);
        AppToast.error('讀取 Google 試算表失敗，請確認網路或權限設定');
        refreshAllViews();
    } finally {
        AppLoading.hide();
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
        country_code: getVal(r, 3, 'TW'),
        is_our_team: getVal(r, 4, 'Y'),
        current_rank_id: getVal(r, 12, 'MEM'),
        highest_rank_id: getVal(r, 13, 'MEM'),
        member_status: getVal(r, 19, '有效')
    }));
}

function parseRanksTable(rows) {
    return rows.map(r => ({
        rank_id: getVal(r, 0, ''),
        rank_code: getVal(r, 1, ''),
        rank_name_zh: getVal(r, 2, '')
    }));
}

function parseMeetingsTable(rows) {
    return rows
        .map((r, idx) => {
            const meetingId = getVal(r, 0, `MTG-${String(idx + 1).padStart(4, '0')}`);
            const actionItems = parseActionItemsJson(getVal(r, 11, '[]'));
            const rawRate = getVal(r, 12, '');
            const executionRate = computeExecutionRate(actionItems, rawRate);

            return {
                meeting_id: meetingId,
                meeting_no: getVal(r, 1, ''),
                meeting_title: getVal(r, 2, ''),
                meeting_type: getVal(r, 3, '團隊營運會議'),
                meeting_date: getVal(r, 4, ''),
                host_partner_id: getVal(r, 5, ''),
                recorder_partner_id: getVal(r, 6, ''),
                meeting_venue: getVal(r, 7, 'Google Meet'),
                attendees_summary: getVal(r, 8, ''),
                agenda_topics: getVal(r, 9, ''),
                decisions_summary: getVal(r, 10, ''),
                action_items: actionItems,
                execution_rate: executionRate,
                meeting_status: getVal(r, 13, '已完成'),
                attachment_url: getVal(r, 14, ''),
                created_by: getVal(r, 15, ''),
                created_at: getVal(r, 16, ''),
                modified_by: getVal(r, 17, ''),
                modified_at: getVal(r, 18, '')
            };
        })
        .filter(rec => rec.meeting_id && (rec.meeting_title || rec.meeting_no))
        .sort((a, b) => String(b.meeting_date).localeCompare(String(a.meeting_date)));
}

function parseActionItemsJson(raw) {
    if (!raw || raw === '-') return [];
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (!Array.isArray(parsed)) return [];
        return parsed.map((item, i) => ({
            id: item.id || item.action_id || `ACT-${String(i + 1).padStart(2, '0')}`,
            title: String(item.title || item.task || '').trim(),
            assignee: String(item.assignee || item.owner || '').trim(),
            deadline: String(item.deadline || item.due_date || '').trim(),
            priority: String(item.priority || 'MEDIUM').toUpperCase(),
            status: String(item.status || 'TODO').toUpperCase()
        })).filter(a => a.title);
    } catch (e) {
        return [];
    }
}

function computeExecutionRate(actions, fallbackRaw = '') {
    if (Array.isArray(actions) && actions.length > 0) {
        const doneCount = actions.filter(a => a.status === 'DONE').length;
        return Math.round((doneCount / actions.length) * 100);
    }
    const num = parseFloat(String(fallbackRaw || '').replace('%', '').trim());
    return Number.isFinite(num) ? Math.min(100, Math.max(0, Math.round(num))) : 0;
}

// ============================================================================
// 5. 輔助解析與下拉選單填充
// ============================================================================
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function sanitizeUrl(url) {
    const trimmed = String(url || '').trim();
    if (/^https?:\/\//i.test(trimmed)) return trimmed;
    return '';
}

function getPartnerDisplayName(partnerId) {
    if (!partnerId) return '未指定';
    if (window.EntityResolver) {
        const resolved = EntityResolver.partner(partnerId, partnersList, personMasterList, 1);
        if (resolved && resolved !== '-') return resolved;
    }
    return partnerId;
}

function extractMonthKey(dateStr) {
    if (!dateStr) return '';
    if (window.AppDate && typeof AppDate.parse === 'function') {
        const parsed = AppDate.parse(dateStr);
        if (parsed && parsed.year && parsed.month) {
            return `${parsed.year}-${parsed.month}`;
        }
    }
    const match = String(dateStr).trim().replace(/\//g, '-').match(/^(\d{4}-\d{2})/);
    return match ? match[1] : '';
}

function renderTypeBadge(type) {
    const label = type || '未分類';
    const meta = TYPE_META[label] || { className: 'badge-gray-subtle', icon: 'fa-tag' };
    return `<span class="badge ${meta.className}"><i class="fa-solid ${meta.icon} me-1"></i>${escapeHtml(label)}</span>`;
}

function renderStatusBadge(status) {
    const label = status || '已完成';
    const meta = STATUS_META[label] || { className: 'badge-gray-subtle', icon: 'fa-circle-info' };
    return `<span class="badge ${meta.className}"><i class="fa-solid ${meta.icon} me-1"></i>${escapeHtml(label)}</span>`;
}

function renderPriorityBadge(priority) {
    const key = String(priority || 'MEDIUM').toUpperCase();
    const meta = PRIORITY_META[key] || PRIORITY_META.MEDIUM;
    return `<span class="badge ${meta.className}">${meta.label}</span>`;
}

function populateFilterDropdowns() {
    const types = [...new Set(meetingsList.map(r => r.meeting_type).filter(Boolean))];
    fillSelectOptions('#filterMeetingType', 'ALL', '全部類型', types.map(v => ({ value: v, label: v })));

    const hostIds = [...new Set(meetingsList.map(r => r.host_partner_id).filter(Boolean))];
    fillSelectOptions(
        '#filterHostPartner',
        'ALL',
        '全部主持人',
        hostIds.map(id => ({ value: id, label: getPartnerDisplayName(id) }))
            .sort((a, b) => a.label.localeCompare(b.label, 'zh-TW'))
    );

    const recorderIds = [...new Set(meetingsList.map(r => r.recorder_partner_id).filter(Boolean))];
    fillSelectOptions(
        '#filterRecorderPartner',
        'ALL',
        '全部記錄人',
        recorderIds.map(id => ({ value: id, label: getPartnerDisplayName(id) }))
            .sort((a, b) => a.label.localeCompare(b.label, 'zh-TW'))
    );

    const months = [...new Set(meetingsList.map(r => extractMonthKey(r.meeting_date)).filter(Boolean))].sort().reverse();
    fillSelectOptions('#filterMeetingMonth', 'ALL', '全部月份', months.map(m => ({ value: m, label: m })));
}

function populatePartnerSelectsInModal() {
    if (window.UISelectOptions && UISelectOptions.partner) {
        UISelectOptions.partner.populate({
            target: '#formHostPartnerId',
            partners: partnersList,
            persons: personMasterList,
            displayMode: 2,
            placeholder: '（未指定／外部顧問）',
            searchable: true,
            dropdownParent: '#modalMeetingForm'
        });
        UISelectOptions.partner.populate({
            target: '#formRecorderPartnerId',
            partners: partnersList,
            persons: personMasterList,
            displayMode: 2,
            placeholder: '（未指定）',
            searchable: true,
            dropdownParent: '#modalMeetingForm'
        });
        return;
    }

    const partnerOptions = partnersList
        .map(p => ({
            value: p.partner_id,
            label: `${getPartnerDisplayName(p.partner_id)} (${p.member_no || p.partner_id})`
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'zh-TW'));

    fillSelectOptions('#formHostPartnerId', '', '（未指定／外部顧問）', partnerOptions);
    fillSelectOptions('#formRecorderPartnerId', '', '（未指定）', partnerOptions);
}

function fillSelectOptions(selector, defaultVal, defaultLabel, items) {
    const $el = $(selector);
    const prevVal = $el.val();
    $el.empty().append(`<option value="${escapeHtml(defaultVal)}">${escapeHtml(defaultLabel)}</option>`);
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
    const type = $('#filterMeetingType').val() || 'ALL';
    const status = $('#filterMeetingStatus').val() || 'ALL';
    const hostId = $('#filterHostPartner').val() || 'ALL';
    const recorderId = $('#filterRecorderPartner').val() || 'ALL';
    const month = $('#filterMeetingMonth').val() || 'ALL';
    const actionState = $('#filterActionState').val() || 'ALL';
    const keyword = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return meetingsList.filter(rec => {
        if (type !== 'ALL' && rec.meeting_type !== type) return false;
        if (status !== 'ALL' && rec.meeting_status !== status) return false;
        if (hostId !== 'ALL' && rec.host_partner_id !== hostId) return false;
        if (recorderId !== 'ALL' && rec.recorder_partner_id !== recorderId) return false;
        if (month !== 'ALL' && extractMonthKey(rec.meeting_date) !== month) return false;

        const totalActions = rec.action_items.length;
        const pendingActions = rec.action_items.filter(a => a.status !== 'DONE').length;
        if (actionState === 'PENDING' && pendingActions === 0) return false;
        if (actionState === 'DONE' && (totalActions === 0 || pendingActions > 0)) return false;
        if (actionState === 'NONE' && totalActions > 0) return false;

        if (keyword) {
            const haystack = [
                rec.meeting_id,
                rec.meeting_no,
                rec.meeting_title,
                rec.meeting_type,
                rec.meeting_venue,
                getPartnerDisplayName(rec.host_partner_id),
                getPartnerDisplayName(rec.recorder_partner_id),
                rec.attendees_summary,
                rec.agenda_topics,
                rec.decisions_summary
            ].join(' ').toLowerCase();
            if (!haystack.includes(keyword)) return false;
        }
        return true;
    });
}

function refreshAllViews() {
    const filtered = getFilteredRecords();

    if (filtered.length > 0 && !filtered.some(r => r.meeting_id === selectedMeetingId)) {
        selectedMeetingId = filtered[0].meeting_id;
    } else if (filtered.length === 0) {
        selectedMeetingId = '';
    }

    updateHudSummary(filtered);
    renderTimelineView(filtered);
    renderDetailWorkspace(filtered);
    renderDataTableView(filtered);
    renderCrossActionView(filtered);

    if (filterDockController) {
        filterDockController.refresh();
    }
}

function updateHudSummary(records) {
    const nowMonth = new Date().toISOString().slice(0, 7);
    const totalMeetings = records.length;
    const monthMeetings = records.filter(r => extractMonthKey(r.meeting_date) === nowMonth).length;

    let totalActions = 0;
    let pendingActions = 0;
    records.forEach(r => {
        totalActions += r.action_items.length;
        pendingActions += r.action_items.filter(a => a.status !== 'DONE').length;
    });

    const avgRate = totalMeetings > 0
        ? Math.round(records.reduce((sum, r) => sum + (r.execution_rate || 0), 0) / totalMeetings)
        : 0;

    const closedMeetings = records.filter(r =>
        r.meeting_status === '已結束' || r.meeting_status === '待辦全結案' || r.meeting_status === '已完成'
    ).length;

    $('#hudTotalMeetings').text(totalMeetings.toLocaleString('zh-TW'));
    $('#hudMonthMeetings').text(monthMeetings.toLocaleString('zh-TW'));
    $('#hudTotalActions').text(totalActions.toLocaleString('zh-TW'));
    $('#hudPendingActions').text(pendingActions.toLocaleString('zh-TW'));
    $('#hudAvgExecutionRate').text(`${avgRate}%`);
    $('#hudClosedMeetings').text(closedMeetings.toLocaleString('zh-TW'));
}

// ============================================================================
// 7. 視圖渲染：時間軸與決議工作台 (Tab 1)
// ============================================================================
function renderTimelineView(records) {
    const $container = $('#timelineContainer');
    $('#timelineCountBadge').text(`${records.length} 場`);

    if (records.length === 0) {
        $container.html('<div class="text-muted text-center py-5 small"><i class="fa-regular fa-folder-open fs-4 d-block mb-2"></i>目前篩選條件下無符合的會議紀錄</div>');
        return;
    }

    const html = records.map(rec => {
        const isActive = rec.meeting_id === selectedMeetingId ? 'active' : '';
        const hostName = getPartnerDisplayName(rec.host_partner_id);
        const actionCount = rec.action_items.length;
        const rateBadge = actionCount > 0
            ? `<span class="badge ${rec.execution_rate === 100 ? 'badge-success-subtle' : 'badge-warning-subtle'}">待辦 ${rec.execution_rate}%</span>`
            : `<span class="badge badge-muted-subtle">無待辦</span>`;

        return `
            <div class="timeline-item ${isActive}" data-id="${escapeHtml(rec.meeting_id)}">
                <div class="timeline-card">
                    <div class="d-flex justify-content-between align-items-center gap-2 mb-1">
                        ${renderTypeBadge(rec.meeting_type)}
                        <span class="text-muted small tabular-nums">${escapeHtml(rec.meeting_date || '-')}</span>
                    </div>
                    <div class="fw-bold text-light text-truncate mb-2" title="${escapeHtml(rec.meeting_title)}">
                        ${escapeHtml(rec.meeting_title)}
                    </div>
                    <div class="d-flex justify-content-between align-items-center small text-muted">
                        <span class="text-truncate me-2"><i class="fa-solid fa-user-tie me-1"></i>${escapeHtml(hostName)}</span>
                        ${rateBadge}
                    </div>
                </div>
            </div>
        `;
    }).join('');

    $container.html(html);
}

function renderDetailWorkspace(records) {
    const $canvas = $('#meetingDetailCanvas');
    const rec = records.find(r => r.meeting_id === selectedMeetingId);

    if (!rec) {
        $canvas.html('<div class="text-muted text-center py-5"><i class="fa-solid fa-book-open-reader fs-2 d-block mb-2 opacity-50"></i>請從左側時間軸選擇一場會議紀錄，或點擊右上角「新增會議」。</div>');
        return;
    }

    $canvas.html(buildMeetingDetailHtml(rec, true));
}

function buildMeetingDetailHtml(rec, showWorkspaceActions) {
    const hostName = getPartnerDisplayName(rec.host_partner_id);
    const recorderName = getPartnerDisplayName(rec.recorder_partner_id);
    const safeUrl = sanitizeUrl(rec.attachment_url);

    const actionsHtml = rec.action_items.length > 0
        ? rec.action_items.map(act => {
            const isDone = act.status === 'DONE';
            return `
                <div class="action-item-card d-flex justify-content-between align-items-center flex-wrap gap-2">
                    <div class="d-flex align-items-center gap-2">
                        <input type="checkbox" class="form-check-input mt-0 action-toggle-checkbox"
                            data-meeting-id="${escapeHtml(rec.meeting_id)}"
                            data-action-id="${escapeHtml(act.id)}"
                            ${isDone ? 'checked' : ''}>
                        <span class="${isDone ? 'text-decoration-line-through text-muted' : 'text-light'} fw-medium">${escapeHtml(act.title)}</span>
                    </div>
                    <div class="d-flex align-items-center gap-2 small">
                        ${renderPriorityBadge(act.priority)}
                        ${act.assignee ? `<span class="text-secondary"><i class="fa-solid fa-user-check me-1"></i>${escapeHtml(act.assignee)}</span>` : ''}
                        ${act.deadline ? `<span class="text-muted tabular-nums"><i class="fa-regular fa-calendar me-1"></i>${escapeHtml(act.deadline)}</span>` : ''}
                    </div>
                </div>
            `;
        }).join('')
        : '<div class="text-muted small py-2">本次會議尚無登錄待辦事項。</div>';

    const doneCount = rec.action_items.filter(a => a.status === 'DONE').length;
    const actionSummary = rec.action_items.length > 0
        ? `${rec.action_items.length} 項待辦 · ${doneCount} 項已結案 (${rec.execution_rate}%)`
        : '0 項待辦';

    const topButtons = showWorkspaceActions
        ? `
            <div class="d-flex gap-2 align-items-center">
                <button type="button" class="btn btn-outline-primary btn-sm rounded-pill px-3" onclick="openMeetingModalForEdit('${escapeHtml(rec.meeting_id)}')">
                    <i class="fa-solid fa-pen-to-square me-1"></i>編輯
                </button>
                <button type="button" class="btn btn-outline-danger btn-sm rounded-pill px-3" onclick="deleteMeetingRecord('${escapeHtml(rec.meeting_id)}')">
                    <i class="fa-solid fa-trash-can me-1"></i>刪除
                </button>
            </div>
        `
        : '';

    return `
        <div class="d-flex flex-wrap justify-content-between align-items-start gap-3 pb-3 mb-3 border-bottom border-secondary">
            <div>
                <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                    <span class="text-key small">${escapeHtml(rec.meeting_no || rec.meeting_id)}</span>
                    ${renderTypeBadge(rec.meeting_type)}
                    ${renderStatusBadge(rec.meeting_status)}
                </div>
                <h5 class="fw-bold text-light mb-1">${escapeHtml(rec.meeting_title)}</h5>
                <div class="text-muted small d-flex flex-wrap gap-3">
                    <span><i class="fa-regular fa-clock me-1"></i>${escapeHtml(rec.meeting_date || '-')}</span>
                    <span><i class="fa-solid fa-location-dot me-1"></i>${escapeHtml(rec.meeting_venue || '-')}</span>
                </div>
            </div>
            ${topButtons}
        </div>

        <div class="row g-2 mb-3 small">
            <div class="col-12 col-md-6">
                <div class="dossier-sub-card h-100">
                    <div class="text-muted mb-1"><i class="fa-solid fa-user-tie me-1"></i>主持 / 記錄</div>
                    <div class="fw-bold text-light">${escapeHtml(hostName)} / ${escapeHtml(recorderName)}</div>
                </div>
            </div>
            <div class="col-12 col-md-6">
                <div class="dossier-sub-card h-100">
                    <div class="text-muted mb-1"><i class="fa-solid fa-users me-1"></i>與會核心名單</div>
                    <div class="text-light">${escapeHtml(rec.attendees_summary || '未填寫')}</div>
                </div>
            </div>
        </div>

        <div class="row g-3 mb-3">
            <div class="col-12 col-xl-6">
                <div class="decision-quote-box h-100">
                    <div class="small fw-bold text-primary mb-1"><i class="fa-solid fa-list-ul me-1"></i>會議議程與討論重點</div>
                    <div class="small text-light">${escapeHtml(rec.agenda_topics || '（無議程紀錄）')}</div>
                </div>
            </div>
            <div class="col-12 col-xl-6">
                <div class="decision-quote-box is-decisions h-100">
                    <div class="small fw-bold text-info mb-1"><i class="fa-solid fa-anchor me-1"></i>核心決策與決議備忘</div>
                    <div class="small text-light">${escapeHtml(rec.decisions_summary || '（無決議備忘）')}</div>
                </div>
            </div>
        </div>

        <div class="mb-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <h6 class="text-warning fw-bold mb-0 small"><i class="fa-solid fa-bars-progress me-1"></i>會後待辦行動清單</h6>
                <span class="badge badge-warning-subtle">${actionSummary}</span>
            </div>
            <div class="d-flex flex-column gap-2">${actionsHtml}</div>
        </div>

        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 pt-2 border-top border-secondary small">
            <div>
                ${safeUrl
                    ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-info btn-sm rounded-pill px-3"><i class="fa-solid fa-paperclip me-1"></i>開啟雲端附件 / 錄音檔</a>`
                    : '<span class="text-muted"><i class="fa-solid fa-paperclip me-1"></i>無雲端附件連結</span>'}
            </div>
            <div class="text-muted">
                最後異動：${escapeHtml(rec.modified_at || rec.created_at || '-')}
            </div>
        </div>
    `;
}

// ============================================================================
// 8. 視圖渲染：會議紀錄總表 (Tab 2 DataTable - 物件資料 + columns 模式)
// ============================================================================
function renderDataTableView(records) {
    if (dataTableMeeting) {
        dataTableMeeting.clear().rows.add(records).draw(false);
        return;
    }

    dataTableMeeting = $('#tableMeeting').DataTable({
        data: records,
        autoWidth: false,
        order: [[3, 'desc']],
        columns: [
            {
                data: 'meeting_no',
                width: '120px',
                render: (data, type, row) => `<span class="text-key fw-semibold">${escapeHtml(data || row.meeting_id)}</span>`
            },
            {
                data: 'meeting_type',
                width: '105px',
                render: data => renderTypeBadge(data)
            },
            {
                data: 'meeting_title',
                width: '250px',
                render: (data, type, row) => `
                    <div class="cell-wrap">
                        <div class="fw-semibold text-light">${escapeHtml(data)}</div>
                        <div class="text-muted small">${escapeHtml(row.meeting_venue || '')}</div>
                    </div>
                `
            },
            {
                data: 'meeting_date',
                width: '115px',
                render: data => `<span class="tabular-nums text-muted">${escapeHtml(data || '-')}</span>`
            },
            {
                data: 'host_partner_id',
                width: '110px',
                render: data => escapeHtml(getPartnerDisplayName(data))
            },
            {
                data: 'action_items',
                width: '85px',
                className: 'text-center',
                render: data => `<span class="badge badge-gray-subtle tabular-nums">${Array.isArray(data) ? data.length : 0}</span>`
            },
            {
                data: 'execution_rate',
                width: '130px',
                render: data => {
                    const rate = Number(data) || 0;
                    return `
                        <div class="meeting-progress-wrap d-flex align-items-center gap-2">
                            <div class="progress flex-grow-1"><div class="progress-bar bg-primary" style="width: ${rate}%"></div></div>
                            <span class="small text-muted tabular-nums">${rate}%</span>
                        </div>
                    `;
                }
            },
            {
                data: 'meeting_status',
                width: '95px',
                className: 'text-center',
                render: data => renderStatusBadge(data)
            },
            {
                data: 'meeting_id',
                width: '110px',
                orderable: false,
                searchable: false,
                className: 'text-end',
                render: id => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="檢視詳情" onclick="openMeetingDetailModal('${escapeHtml(id)}')">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-primary py-1 px-2" title="編輯" onclick="openMeetingModalForEdit('${escapeHtml(id)}')">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteMeetingRecord('${escapeHtml(id)}')">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                `
            }
        ]
    });

    setTimeout(() => {
        if (dataTableMeeting) {
            dataTableMeeting.columns.adjust();
        }
    }, 50);
}

// ============================================================================
// 9. 視圖渲染：跨會議待辦追蹤 (Tab 3)
// ============================================================================
function renderCrossActionView(records) {
    const $container = $('#crossActionList');
    const items = [];

    records.forEach(rec => {
        rec.action_items.forEach(act => {
            const isDone = act.status === 'DONE';
            if (actionTrackerScope === 'PENDING' && isDone) return;
            if (actionTrackerScope === 'DONE' && !isDone) return;
            items.push({ meeting: rec, action: act });
        });
    });

    if (items.length === 0) {
        $container.html('<div class="text-muted text-center py-4 small"><i class="fa-solid fa-circle-check text-success me-1"></i>目前此分類下沒有待辦事項。</div>');
        return;
    }

    const html = items.map(({ meeting, action }) => {
        const isDone = action.status === 'DONE';
        return `
            <div class="action-item-card d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                <div class="d-flex align-items-start gap-2">
                    <input type="checkbox" class="form-check-input mt-1 action-toggle-checkbox"
                        data-meeting-id="${escapeHtml(meeting.meeting_id)}"
                        data-action-id="${escapeHtml(action.id)}"
                        ${isDone ? 'checked' : ''}>
                    <div>
                        <div class="${isDone ? 'text-decoration-line-through text-muted' : 'text-light'} fw-medium">${escapeHtml(action.title)}</div>
                        <div class="small text-muted">
                            來源會議：<span class="text-info">${escapeHtml(meeting.meeting_title)}</span>（${escapeHtml(meeting.meeting_date || '-')}）
                        </div>
                    </div>
                </div>
                <div class="d-flex align-items-center gap-2 small">
                    ${renderPriorityBadge(action.priority)}
                    ${action.assignee ? `<span class="text-secondary"><i class="fa-solid fa-user-check me-1"></i>${escapeHtml(action.assignee)}</span>` : ''}
                    ${action.deadline ? `<span class="text-muted tabular-nums"><i class="fa-regular fa-calendar me-1"></i>${escapeHtml(action.deadline)}</span>` : ''}
                    <button type="button" class="btn btn-sm btn-outline-info btn-jump-meeting" title="前往該場會議" data-meeting-id="${escapeHtml(meeting.meeting_id)}">
                        <i class="fa-solid fa-arrow-up-right-from-square"></i>
                    </button>
                </div>
            </div>
        `;
    }).join('');

    $container.html(html);
}

// ============================================================================
// 10. 新增 / 編輯 / 檢視 / 刪除 (C/R/U/D)
// ============================================================================
function generateNextMeetingId() {
    const seqs = meetingsList
        .map(r => {
            const match = String(r.meeting_id).match(/(\d+)$/);
            return match ? parseInt(match[1], 10) : 0;
        })
        .filter(n => !isNaN(n));
    const maxSeq = seqs.length > 0 ? Math.max(...seqs) : 0;
    return `MTG-${String(maxSeq + 1).padStart(4, '0')}`;
}

function generateNextMeetingNo(dateStr) {
    const cleanDate = String(dateStr || new Date().toISOString().slice(0, 10)).replace(/[^0-9]/g, '').slice(0, 8);
    const prefix = `MTG-${cleanDate || new Date().toISOString().slice(0, 10).replace(/-/g, '')}-`;
    const sameDayCount = meetingsList.filter(r => String(r.meeting_no).startsWith(prefix)).length;
    return `${prefix}${String(sameDayCount + 1).padStart(2, '0')}`;
}

function appendFormActionRow(item = null) {
    const $list = $('#formActionList');
    $list.find('.empty-action-hint').remove();

    const idx = $list.find('.form-action-row').length + 1;
    const actionId = item?.id || `ACT-${String(idx).padStart(2, '0')}`;
    const title = item?.title || '';
    const assignee = item?.assignee || '';
    const deadline = item?.deadline || '';
    const priority = item?.priority || 'MEDIUM';
    const status = item?.status || 'TODO';

    const rowHtml = `
        <div class="form-action-row row g-2 align-items-center border border-secondary border-opacity-25 rounded p-2" data-action-id="${escapeHtml(actionId)}">
            <div class="col-12 col-md-4">
                <input type="text" class="form-control form-control-sm action-input-title" placeholder="待辦任務內容..." value="${escapeHtml(title)}">
            </div>
            <div class="col-6 col-md-2">
                <input type="text" class="form-control form-control-sm action-input-assignee" placeholder="負責人" value="${escapeHtml(assignee)}">
            </div>
            <div class="col-6 col-md-2">
                <input type="date" class="form-control form-control-sm action-input-deadline" value="${escapeHtml(deadline)}">
            </div>
            <div class="col-5 col-md-2">
                <select class="form-select form-select-sm action-input-priority">
                    <option value="HIGH" ${priority === 'HIGH' ? 'selected' : ''}>高優先</option>
                    <option value="MEDIUM" ${priority === 'MEDIUM' ? 'selected' : ''}>中優先</option>
                    <option value="LOW" ${priority === 'LOW' ? 'selected' : ''}>低優先</option>
                </select>
            </div>
            <div class="col-5 col-md-1">
                <select class="form-select form-select-sm action-input-status">
                    <option value="TODO" ${status !== 'DONE' ? 'selected' : ''}>未完成</option>
                    <option value="DONE" ${status === 'DONE' ? 'selected' : ''}>已完成</option>
                </select>
            </div>
            <div class="col-2 col-md-1 text-end">
                <button type="button" class="btn btn-outline-danger btn-sm btn-remove-form-action" title="移除此待辦">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        </div>
    `;
    $list.append(rowHtml);
}

function collectFormActionItems() {
    const items = [];
    $('#formActionList .form-action-row').each(function (idx) {
        const title = ($(this).find('.action-input-title').val() || '').trim();
        if (!title) return;
        items.push({
            id: $(this).data('action-id') || `ACT-${String(idx + 1).padStart(2, '0')}`,
            title,
            assignee: ($(this).find('.action-input-assignee').val() || '').trim(),
            deadline: ($(this).find('.action-input-deadline').val() || '').trim(),
            priority: $(this).find('.action-input-priority').val() || 'MEDIUM',
            status: $(this).find('.action-input-status').val() || 'TODO'
        });
    });
    return items;
}

function openMeetingModalForCreate() {
    const todayStr = new Date().toISOString().slice(0, 10);
    $('#formMode').val('add');
    $('#formMeetingId').val(generateNextMeetingId());
    $('#modalMeetingFormModalLabel').html('<i class="fa-solid fa-book-journal-whills text-primary me-1"></i>新增會議紀錄');
    $('#formMeetingNo').val(generateNextMeetingNo(todayStr));
    $('#formMeetingType').val('團隊營運會議');
    $('#formMeetingStatus').val('已完成');
    $('#formMeetingTitle').val('');
    $('#formMeetingDate').val(`${todayStr} 20:00`);
    $('#formHostPartnerId').val('PTN-0001').trigger('change');
    $('#formRecorderPartnerId').val('PTN-0002').trigger('change');
    $('#formMeetingVenue').val('Google Meet');
    $('#formAttendeesSummary').val('');
    $('#formAgendaTopics').val('');
    $('#formDecisionsSummary').val('');
    $('#formAttachmentUrl').val('');
    $('#formActionList').html('<div class="text-muted small py-1 empty-action-hint">尚未新增待辦事項，可點擊右上方「新增待辦」建立。</div>');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMeetingForm')).show();
}

function openMeetingModalForEdit(meetingId) {
    const rec = meetingsList.find(r => r.meeting_id === meetingId);
    if (!rec) {
        AppToast.error('找不到指定的會議紀錄');
        return;
    }

    $('#formMode').val('edit');
    $('#formMeetingId').val(rec.meeting_id);
    $('#modalMeetingFormModalLabel').html(`<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯會議紀錄 - ${escapeHtml(rec.meeting_no || rec.meeting_id)}`);
    $('#formMeetingNo').val(rec.meeting_no);
    $('#formMeetingType').val(rec.meeting_type);
    $('#formMeetingStatus').val(rec.meeting_status || '已完成');
    $('#formMeetingTitle').val(rec.meeting_title);
    $('#formMeetingDate').val(rec.meeting_date);
    $('#formHostPartnerId').val(rec.host_partner_id || '').trigger('change');
    $('#formRecorderPartnerId').val(rec.recorder_partner_id || '').trigger('change');
    $('#formMeetingVenue').val(rec.meeting_venue || '');
    $('#formAttendeesSummary').val(rec.attendees_summary || '');
    $('#formAgendaTopics').val(rec.agenda_topics || '');
    $('#formDecisionsSummary').val(rec.decisions_summary || '');
    $('#formAttachmentUrl').val(rec.attachment_url || '');

    const $actionList = $('#formActionList').empty();
    if (rec.action_items.length > 0) {
        rec.action_items.forEach(item => appendFormActionRow(item));
    } else {
        $actionList.html('<div class="text-muted small py-1 empty-action-hint">尚未新增待辦事項，可點擊右上方「新增待辦」建立。</div>');
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMeetingForm')).show();
}

function openMeetingDetailModal(meetingId) {
    const rec = meetingsList.find(r => r.meeting_id === meetingId);
    if (!rec) return;
    activeModalMeetingId = meetingId;
    $('#modalMeetingDetailModalBody').html(buildMeetingDetailHtml(rec, false));
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMeetingDetail')).show();
}

function buildMeetingRowArray(rec) {
    return [
        rec.meeting_id,
        rec.meeting_no,
        rec.meeting_title,
        rec.meeting_type,
        rec.meeting_date,
        rec.host_partner_id,
        rec.recorder_partner_id,
        rec.meeting_venue,
        rec.attendees_summary,
        rec.agenda_topics,
        rec.decisions_summary,
        JSON.stringify(rec.action_items || []),
        `${rec.execution_rate}%`,
        rec.meeting_status,
        rec.attachment_url,
        rec.created_by,
        rec.created_at,
        rec.modified_by,
        rec.modified_at
    ];
}

function formatNowTimestamp() {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

async function saveMeetingRecord() {
    const mode = $('#formMode').val();
    const meetingId = ($('#formMeetingId').val() || '').trim();
    const meetingNo = ($('#formMeetingNo').val() || '').trim();
    const meetingTitle = ($('#formMeetingTitle').val() || '').trim();
    const meetingType = ($('#formMeetingType').val() || '').trim();
    const meetingDate = ($('#formMeetingDate').val() || '').trim();
    const meetingVenue = ($('#formMeetingVenue').val() || '').trim();
    const agendaTopics = ($('#formAgendaTopics').val() || '').trim();

    if (!meetingNo) {
        AppToast.warning('請填寫會議編號');
        return;
    }
    if (!meetingType) {
        AppToast.warning('請選擇或輸入會議類型');
        return;
    }
    if (!meetingTitle) {
        AppToast.warning('請填寫會議主題名稱');
        return;
    }
    if (!meetingDate) {
        AppToast.warning('請填寫召開日期與時間');
        return;
    }
    if (!meetingVenue) {
        AppToast.warning('請填寫會議地點');
        return;
    }
    if (!agendaTopics) {
        AppToast.warning('請填寫會議核心議程與討論重點');
        return;
    }

    const existing = meetingsList.find(r => r.meeting_id === meetingId);
    const actionItems = collectFormActionItems();
    const executionRate = computeExecutionRate(actionItems, existing ? existing.execution_rate : 0);
    const nowTs = formatNowTimestamp();
    const actor = (typeof getCurrentUser === 'function' ? getCurrentUser() : '') || 'SYSTEM';

    const recordObj = {
        meeting_id: meetingId,
        meeting_no: meetingNo,
        meeting_title: meetingTitle,
        meeting_type: meetingType,
        meeting_date: meetingDate,
        host_partner_id: $('#formHostPartnerId').val() || '',
        recorder_partner_id: $('#formRecorderPartnerId').val() || '',
        meeting_venue: meetingVenue,
        attendees_summary: ($('#formAttendeesSummary').val() || '').trim(),
        agenda_topics: agendaTopics,
        decisions_summary: ($('#formDecisionsSummary').val() || '').trim(),
        action_items: actionItems,
        execution_rate: executionRate,
        meeting_status: $('#formMeetingStatus').val() || '已完成',
        attachment_url: ($('#formAttachmentUrl').val() || '').trim(),
        created_by: existing ? existing.created_by : actor,
        created_at: existing ? existing.created_at : nowTs,
        modified_by: actor,
        modified_at: nowTs
    };

    const rowDataArray = buildMeetingRowArray(recordObj);
    const $btn = $('#btnSaveMeeting');
    $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>儲存中...');

    try {
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.MEETINGS, meetingId, rowDataArray, GAS_DEPLOY_ID.ORG);
            meetingsList.unshift(recordObj);
            selectedMeetingId = meetingId;
            AppToast.success(`會議紀錄【${meetingNo}】已成功新增！`);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.MEETINGS, meetingId, rowDataArray, GAS_DEPLOY_ID.ORG);
            const idx = meetingsList.findIndex(r => r.meeting_id === meetingId);
            if (idx !== -1) meetingsList[idx] = recordObj;
            selectedMeetingId = meetingId;
            AppToast.success(`會議紀錄【${meetingNo}】已成功更新！`);
        }

        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMeetingForm')).hide();
        populateFilterDropdowns();
        refreshAllViews();
    } catch (err) {
        console.error('儲存會議紀錄失敗:', err);
        AppToast.error(err.message || '儲存失敗，請確認試算表工作表與權限');
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

async function toggleActionItemStatus(meetingId, actionId, isDone) {
    const rec = meetingsList.find(r => r.meeting_id === meetingId);
    if (!rec) return;

    const act = rec.action_items.find(a => a.id === actionId);
    if (!act) return;

    const prevStatus = act.status;
    const prevRate = rec.execution_rate;
    act.status = isDone ? 'DONE' : 'TODO';
    rec.execution_rate = computeExecutionRate(rec.action_items);
    rec.modified_at = formatNowTimestamp();
    rec.modified_by = (typeof getCurrentUser === 'function' ? getCurrentUser() : '') || rec.modified_by || 'SYSTEM';

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.MEETINGS, rec.meeting_id, buildMeetingRowArray(rec), GAS_DEPLOY_ID.ORG, { silent: true });
        refreshAllViews();
        AppToast.success(`待辦【${act.title}】已更新為${isDone ? '已完成' : '未完成'}`);
    } catch (err) {
        act.status = prevStatus;
        rec.execution_rate = prevRate;
        refreshAllViews();
        AppToast.error(err.message || '更新待辦狀態失敗');
    }
}

async function deleteMeetingRecord(meetingId) {
    const rec = meetingsList.find(r => r.meeting_id === meetingId);
    const label = rec ? `${rec.meeting_no || rec.meeting_id} - ${rec.meeting_title}` : meetingId;

    const confirmed = await AppDialog.confirm(`確定要刪除會議紀錄【${label}】嗎？`, {
        title: '刪除確認',
        confirmText: '確定刪除',
        confirmClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.MEETINGS, meetingId, GAS_DEPLOY_ID.ORG);
        meetingsList = meetingsList.filter(r => r.meeting_id !== meetingId);
        populateFilterDropdowns();
        refreshAllViews();
        AppToast.success(`會議紀錄【${meetingId}】已成功刪除！`);
    } catch (err) {
        console.error('刪除會議紀錄失敗:', err);
        AppToast.error(err.message || '刪除失敗，請稍後再試');
    }
}

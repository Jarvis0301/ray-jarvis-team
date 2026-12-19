/**
 * ============================================================================
 * 榮祥團隊戰術控制台 - 關懷紀錄中樞 (crm-interactions.js)
 * 對應資料表：03_客戶 -> 關懷紀錄 (crm_interactions, 16 欄)
 * 關聯資料表：客戶主檔 (crm_customers)、個人主檔 (psn_persons)、夥伴主檔 (org_partners)
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與全域狀態 (Constants & State)
// ============================================================================
const SPREADSHEET_ID = {
    CRM: APP_CONFIG.SHEETS.CRM,
    PSN: APP_CONFIG.SHEETS.PSN,
    ORG: APP_CONFIG.SHEETS.ORG
};

const GAS_DEPLOY_ID = {
    CRM: APP_CONFIG.GAS.CRM
};

const SHEET_NAMES = {
    INTERACTIONS: APP_CONFIG.SHEET_NAMES.CRM.INTERACTIONS,
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS
};

const DEFAULT_TYPES = ['線下', '文字訊息', '電話通話', '實體拜訪', '茶會聚會', '線上會議', '未紀錄'];
const DEFAULT_PURPOSES = [
    '初識破冰', '產品試用', '產品銷售', '後續跟進', '制度說明',
    '產品與制度說明', '初識與制度說明', '觀察追蹤',
    '常規關懷', '試用3日回訪', '好轉反應解答', '耗盡回購提醒', '沉睡喚醒', '事業招商'
];
const DEFAULT_MOODS = ['正向', '中性', '觀望', '滿意正面', '平淡普通', '產生疑慮', '抱怨客訴'];

let interactionsList = [];
let customersList = [];
let personMasterList = [];
let partnerMasterList = [];

let dataTableInteraction = null;
let filterDockController = null;
let presetCustomerId = '';
let isInitialized = false;

// ============================================================================
// 2. 系統生命週期與初始化 (Lifecycle & Init)
// ============================================================================
window.addEventListener('AppReady', async function () {
    if (window.SheetAdapter && GAS_DEPLOY_ID.CRM) {
        SheetAdapter.init(GAS_DEPLOY_ID.CRM);
    }
    if (isInitialized) return;
    isInitialized = true;

    const urlParams = new URLSearchParams(window.location.search);
    presetCustomerId = (urlParams.get('customer_id') || '').trim();

    bindEvents();
    await fetchGoogleSheetsData();
});

function bindEvents() {
    filterDockController = UI.initResponsiveFilterDock({
        keywordSelector: '#filterKeyword'
    });

    let keywordTimer = null;
    $('#filterKeyword').on('input', function () {
        clearTimeout(keywordTimer);
        keywordTimer = setTimeout(() => refreshView(), 200);
    });

    $('#filterCustomer, #filterPartner, #filterType, #filterPurpose, #filterMood, #filterFollowupState')
        .on('change', function () {
            refreshView();
        });

    $('#btnResetFilters').on('click', function () {
        presetCustomerId = '';
        $('#filterCustomer').val('ALL');
        $('#filterPartner').val('ALL');
        $('#filterType').val('ALL');
        $('#filterPurpose').val('ALL');
        $('#filterMood').val('ALL');
        $('#filterFollowupState').val('ALL');
        $('#filterKeyword').val('');
        $('#btnClearKeyword').addClass('d-none');
        if (filterDockController) filterDockController.refresh();
        refreshView();
    });

    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#containerTableView' && dataTableInteraction) {
            dataTableInteraction.columns.adjust().draw(false);
        } else if (target === '#containerChartsView') {
            renderChartsView();
        }
    });
}

// ============================================================================
// 3. 雲端資料庫同步讀取 (GVIZ CSV)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i> 正在讀取雲端資料庫...', '載入中...');
    try {
        const [interRows, custRows, personRows, partnerRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.INTERACTIONS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS).catch(err => { console.warn('[CRM-Interactions] 讀取客戶主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[CRM-Interactions] 讀取個人主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[CRM-Interactions] 讀取夥伴主檔失敗:', err); return []; })
        ]);

        interactionsList = parseInteractionsTable(interRows);
        customersList = parseCustomersTable(custRows);
        personMasterList = parsePersonMasterTable(personRows);
        partnerMasterList = parsePartnerMasterTable(partnerRows);

        populateFilterDropdowns();
        populateModalSelects();
        refreshView();
    } catch (err) {
        console.error('[CRM-Interactions] 讀取雲端資料庫失敗:', err);
        AppToast.error('讀取雲端資料庫失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

function parseInteractionsTable(rows) {
    return (rows || []).map(r => ({
        interaction_id: getVal(r, 0),
        customer_id: getVal(r, 1),
        partner_id: getVal(r, 2),
        interaction_type: getVal(r, 3, '線下'),
        interaction_purpose: getVal(r, 4, '後續跟進'),
        interaction_time: getVal(r, 5, ''),
        summary: getVal(r, 6, ''),
        details: getVal(r, 7, ''),
        customer_mood: getVal(r, 8, '中性'),
        next_followup_date: getVal(r, 9, ''),
        next_followup_topic: getVal(r, 10, ''),
        is_pinned: getVal(r, 11, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
        created_by: getVal(r, 12, ''),
        created_at: getVal(r, 13, ''),
        modified_by: getVal(r, 14, ''),
        modified_at: getVal(r, 15, '')
    })).filter(item => item.interaction_id);
}

function parseCustomersTable(rows) {
    return (rows || []).map(r => ({
        customer_id: getVal(r, 0),
        person_id: getVal(r, 1),
        customer_type: getVal(r, 2, '潛在對象'),
        pipeline_stage: getVal(r, 3, '新線索'),
        assigned_partner_id: getVal(r, 6, ''),
        status: getVal(r, 7, '活躍跟進')
    })).filter(c => c.customer_id);
}

function parsePersonMasterTable(rows) {
    return (rows || []).map((r, idx) => ({
        person_id: getVal(r, 0, `PSN-${String(idx + 1).padStart(6, '0')}`),
        name_zh: getVal(r, 1, ''),
        name_en: getVal(r, 2, ''),
        preferred_name: getVal(r, 3, ''),
        display_name: getVal(r, 4, '')
    })).filter(p => p.person_id);
}

function parsePartnerMasterTable(rows) {
    return (rows || []).map(r => ({
        partner_id: getVal(r, 0),
        person_id: getVal(r, 1),
        member_no: getVal(r, 2, ''),
        leader_title: getVal(r, 3, '')
    })).filter(pt => pt.partner_id);
}

// ============================================================================
// 4. 下拉選單與輔助工具
// ============================================================================
function populateFilterDropdowns() {
    // 1. 關懷對象篩選
    const $custFilter = $('#filterCustomer');
    const prevCust = $custFilter.val() || 'ALL';
    $custFilter.empty().append('<option value="ALL">全部對象</option>');
    const custIds = Array.from(new Set(interactionsList.map(x => x.customer_id).filter(Boolean)));
    custIds.forEach(cid => {
        $custFilter.append(`<option value="${escapeHtml(cid)}">${escapeHtml(resolveCustomerDisplay(cid))}</option>`);
    });
    if ($custFilter.find(`option[value="${CSS.escape(prevCust)}"]`).length) {
        $custFilter.val(prevCust);
    }

    // 2. 執行夥伴篩選
    const $partnerFilter = $('#filterPartner');
    const prevPartner = $partnerFilter.val() || 'ALL';
    $partnerFilter.empty().append('<option value="ALL">全部夥伴</option>');
    const partnerIds = Array.from(new Set(interactionsList.map(x => x.partner_id).filter(Boolean)));
    partnerIds.forEach(ptnId => {
        $partnerFilter.append(`<option value="${escapeHtml(ptnId)}">${escapeHtml(resolvePartnerDisplay(ptnId))}</option>`);
    });
    if ($partnerFilter.find(`option[value="${CSS.escape(prevPartner)}"]`).length) {
        $partnerFilter.val(prevPartner);
    }

    // 3. 溝通管道、關懷目的、顧客情緒（預設 + 實際資料不重複彙整）
    syncChoiceFilter('#filterType', '全部管道', DEFAULT_TYPES, interactionsList.map(x => x.interaction_type));
    syncChoiceFilter('#filterPurpose', '全部目的', DEFAULT_PURPOSES, interactionsList.map(x => x.interaction_purpose));
    syncChoiceFilter('#filterMood', '全部情緒', DEFAULT_MOODS, interactionsList.map(x => x.customer_mood));
}

function syncChoiceFilter(selector, allLabel, baseList, actualList) {
    const set = new Set(baseList);
    actualList.forEach(v => {
        const clean = String(v || '').trim();
        if (clean) set.add(clean);
    });
    const $el = $(selector);
    const prev = $el.val() || 'ALL';
    $el.empty().append(`<option value="ALL">${escapeHtml(allLabel)}</option>`);
    Array.from(set).forEach(v => {
        $el.append(`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`);
    });
    if ($el.find(`option[value="${CSS.escape(prev)}"]`).length) {
        $el.val(prev);
    }
}

function populateModalSelects() {
    if (window.UISelectOptions) {
        UISelectOptions.customer.populate({
            target: '#formCustomerId',
            customers: customersList,
            persons: personMasterList,
            displayMode: 2,
            placeholder: '-- 請選擇關懷對象 --',
            dropdownParent: '#modalInteractionEdit',
            searchable: true
        });
        UISelectOptions.partner.populate({
            target: '#formPartnerId',
            partners: partnerMasterList,
            persons: personMasterList,
            displayMode: 2,
            placeholder: '-- 請選擇執行夥伴 --',
            dropdownParent: '#modalInteractionEdit',
            searchable: true
        });
    }

    populateTagSelect('#formInteractionType', DEFAULT_TYPES, interactionsList.map(x => x.interaction_type));
    populateTagSelect('#formInteractionPurpose', DEFAULT_PURPOSES, interactionsList.map(x => x.interaction_purpose));
    populateTagSelect('#formCustomerMood', DEFAULT_MOODS, interactionsList.map(x => x.customer_mood));
}

function populateTagSelect(selector, baseList, actualList) {
    const merged = Array.from(new Set([
        ...baseList,
        ...actualList.map(v => String(v || '').trim()).filter(Boolean)
    ]));
    const $el = $(selector);
    if ($el.hasClass('select2-hidden-accessible')) {
        $el.select2('destroy');
    }
    $el.empty();
    merged.forEach(v => {
        $el.append(`<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`);
    });
    $el.select2({
        theme: 'bootstrap-5',
        tags: true,
        width: '100%',
        dropdownParent: $('#modalInteractionEdit')
    });
}

function resolveCustomerDisplay(customerId) {
    if (!customerId) return '未指定對象';
    if (window.EntityResolver && typeof EntityResolver.customer === 'function') {
        return EntityResolver.customer(customerId, customersList, personMasterList, 1);
    }
    return customerId;
}

function resolvePartnerDisplay(partnerId) {
    if (!partnerId) return '未指派';
    if (window.EntityResolver && typeof EntityResolver.partner === 'function') {
        return EntityResolver.partner(partnerId, partnerMasterList, personMasterList, 1);
    }
    return partnerId;
}

function getTodayIso() {
    return AppDate.now('date').replace(/\//g, '-');
}

function getNowDateTimeLocal() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}`;
}

function toDateTimeLocalValue(rawStr) {
    if (!rawStr) return '';
    const iso = AppDate.toInput(rawStr);
    if (!iso) return '';
    const timeMatch = String(rawStr).match(/(\d{1,2}):(\d{2})/);
    const hh = timeMatch ? String(timeMatch[1]).padStart(2, '0') : '09';
    const mm = timeMatch ? String(timeMatch[2]).padStart(2, '0') : '00';
    return `${iso}T${hh}:${mm}`;
}

function toSheetTimestamp(localVal) {
    if (!localVal) return '';
    const [datePart, timePart] = String(localVal).split('T');
    const sheetDate = AppDate.toSheet(datePart, '');
    if (!sheetDate) return '';
    const hhmm = timePart ? `${timePart}:00` : '00:00:00';
    return `${sheetDate} ${hhmm}`;
}

function formatInteractionTimeDisp(rawStr) {
    if (!rawStr) return '未填時間';
    const dateDisp = AppDate.toDisplay(rawStr, '');
    if (!dateDisp) return rawStr;
    const timeMatch = String(rawStr).match(/(\d{1,2}:\d{2})/);
    return timeMatch ? `${dateDisp} ${timeMatch[1]}` : dateDisp;
}

function getScheduleStatus(nextFollowupDate) {
    const iso = AppDate.toInput(nextFollowupDate);
    if (!iso) return 'NONE';
    return iso < getTodayIso() ? 'OVERDUE' : 'UPCOMING';
}

function generateNextInteractionId() {
    const prefix = 'CARE-';
    let maxSeq = 0;
    interactionsList.forEach(item => {
        const id = String(item.interaction_id || '').trim().toUpperCase();
        if (id.startsWith(prefix)) {
            const seq = parseInt(id.slice(prefix.length), 10);
            if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
    });
    return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

// ============================================================================
// 5. 標籤樣式渲染 (Badges)
// ============================================================================
function getTypeBadge(type) {
    const val = String(type || '').trim();
    if (val.includes('文字')) return `<span class="badge badge-info-subtle"><i class="fa-solid fa-comment-dots me-1"></i> ${escapeHtml(val)}</span>`;
    if (val.includes('電話')) return `<span class="badge badge-primary-subtle"><i class="fa-solid fa-phone me-1"></i> ${escapeHtml(val)}</span>`;
    if (val.includes('線下') || val.includes('拜訪')) return `<span class="badge badge-success-subtle"><i class="fa-solid fa-location-dot me-1"></i> ${escapeHtml(val)}</span>`;
    if (val.includes('茶會')) return `<span class="badge badge-warning-subtle"><i class="fa-solid fa-mug-hot me-1"></i> ${escapeHtml(val)}</span>`;
    if (val.includes('線上')) return `<span class="badge badge-secondary-subtle"><i class="fa-solid fa-video me-1"></i> ${escapeHtml(val)}</span>`;
    return `<span class="badge badge-gray-subtle">${escapeHtml(val || '未設定')}</span>`;
}

function getPurposeBadge(purpose) {
    const val = String(purpose || '').trim();
    let cls = 'badge-secondary-subtle';
    if (val.includes('制度') || val.includes('招商')) cls = 'badge-danger-subtle';
    else if (val.includes('銷售') || val.includes('回購')) cls = 'badge-success-subtle';
    else if (val.includes('試用') || val.includes('回訪')) cls = 'badge-info-subtle';
    else if (val.includes('好轉')) cls = 'badge-warning-subtle';
    else if (val.includes('破冰') || val.includes('常規')) cls = 'badge-primary-subtle';
    return `<span class="badge ${cls}">${escapeHtml(val || '未設定')}</span>`;
}

function getMoodBadge(mood) {
    const val = String(mood || '').trim();
    if (val === '正向' || val === '滿意正面') {
        return `<span class="badge badge-success-subtle"><i class="fa-solid fa-face-laugh-beam me-1"></i> ${escapeHtml(val)}</span>`;
    }
    if (val === '觀望' || val === '產生疑慮') {
        return `<span class="badge badge-warning-subtle"><i class="fa-solid fa-circle-question me-1"></i> ${escapeHtml(val)}</span>`;
    }
    if (val === '抱怨客訴' || val === '負面') {
        return `<span class="badge badge-danger-subtle"><i class="fa-solid fa-triangle-exclamation me-1"></i> ${escapeHtml(val)}</span>`;
    }
    return `<span class="badge badge-secondary-subtle"><i class="fa-solid fa-face-meh me-1"></i> ${escapeHtml(val || '中性')}</span>`;
}

function getScheduleBadge(nextDate) {
    const status = getScheduleStatus(nextDate);
    if (status === 'NONE') return '<span class="text-muted small">無排程</span>';
    const disp = AppDate.toDisplay(nextDate, '-');
    if (status === 'OVERDUE') {
        return `<span class="badge badge-danger-subtle"><i class="fa-solid fa-triangle-exclamation me-1"></i> 逾期 ${escapeHtml(disp)}</span>`;
    }
    return `<span class="badge badge-warning-subtle"><i class="fa-regular fa-clock me-1"></i> ${escapeHtml(disp)}</span>`;
}

// ============================================================================
// 6. 篩選、HUD 統計與視圖重繪
// ============================================================================
function getFilteredInteractions() {
    const fCustomer = $('#filterCustomer').val() || 'ALL';
    const fPartner = $('#filterPartner').val() || 'ALL';
    const fType = $('#filterType').val() || 'ALL';
    const fPurpose = $('#filterPurpose').val() || 'ALL';
    const fMood = $('#filterMood').val() || 'ALL';
    const fState = $('#filterFollowupState').val() || 'ALL';
    const kw = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return interactionsList
        .filter(item => {
            if (presetCustomerId && item.customer_id !== presetCustomerId) return false;
            if (fCustomer !== 'ALL' && item.customer_id !== fCustomer) return false;
            if (fPartner !== 'ALL' && item.partner_id !== fPartner) return false;
            if (fType !== 'ALL' && item.interaction_type !== fType) return false;
            if (fPurpose !== 'ALL' && item.interaction_purpose !== fPurpose) return false;
            if (fMood !== 'ALL' && item.customer_mood !== fMood) return false;

            if (fState === 'PINNED' && item.is_pinned !== 'Y') return false;
            if ((fState === 'UPCOMING' || fState === 'OVERDUE' || fState === 'NONE') && getScheduleStatus(item.next_followup_date) !== fState) {
                return false;
            }

            if (kw) {
                const custName = resolveCustomerDisplay(item.customer_id).toLowerCase();
                const partName = resolvePartnerDisplay(item.partner_id).toLowerCase();
                const haystack = [
                    item.interaction_id,
                    item.customer_id,
                    custName,
                    partName,
                    item.interaction_type,
                    item.interaction_purpose,
                    item.customer_mood,
                    item.summary,
                    item.details,
                    item.next_followup_topic
                ].join(' ').toLowerCase();
                if (!haystack.includes(kw)) return false;
            }
            return true;
        })
        .sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) return a.is_pinned === 'Y' ? -1 : 1;
            const da = AppDate.toInput(a.interaction_time) || '';
            const db = AppDate.toInput(b.interaction_time) || '';
            if (db !== da) return db.localeCompare(da);
            return (b.interaction_id || '').localeCompare(a.interaction_id || '');
        });
}

function updateHudStats() {
    const monthPrefix = getTodayIso().slice(0, 7);
    let pinnedCount = 0;
    let upcomingCount = 0;
    let alertMoodCount = 0;
    let monthCount = 0;
    let focusCount = 0;

    interactionsList.forEach(item => {
        if (item.is_pinned === 'Y') pinnedCount++;
        if (getScheduleStatus(item.next_followup_date) === 'UPCOMING') upcomingCount++;
        if (['觀望', '產生疑慮', '抱怨客訴', '負面'].includes(item.customer_mood)) alertMoodCount++;

        const iso = AppDate.toInput(item.interaction_time);
        if (iso && iso.startsWith(monthPrefix)) monthCount++;

        const purpose = String(item.interaction_purpose || '');
        if (purpose.includes('制度') || purpose.includes('招商')) focusCount++;
    });

    $('#hudTotalInteractions').text(interactionsList.length.toLocaleString());
    $('#hudPinnedInteractions').text(pinnedCount.toLocaleString());
    $('#hudUpcomingFollowups').text(upcomingCount.toLocaleString());
    $('#hudMoodAlerts').text(alertMoodCount.toLocaleString());
    $('#hudMonthInteractions').text(monthCount.toLocaleString());
    $('#hudCareFocus').text(focusCount.toLocaleString());
}

function refreshView() {
    updateHudStats();
    const list = getFilteredInteractions();

    const $banner = $('#activeCustomerFilterBanner');
    if (presetCustomerId) {
        const cName = resolveCustomerDisplay(presetCustomerId);
        $banner.removeClass('d-none').html(
            `已鎖定對象：<strong class="text-info">${escapeHtml(cName)}</strong> <button type="button" class="btn btn-link btn-sm p-0 ms-1 text-warning" onclick="clearPresetCustomerFilter()">顯示全部</button>`
        );
    } else {
        $banner.addClass('d-none').empty();
    }

    renderCardsView(list);
    renderDataTableView(list);
    if ($('#containerChartsView').hasClass('active')) {
        renderChartsView(list);
    }
    if (filterDockController) filterDockController.refresh();
}

function clearPresetCustomerFilter() {
    presetCustomerId = '';
    refreshView();
}

function renderCardsView(list) {
    $('#interactionCardsCount').text(list.length.toLocaleString());
    const $grid = $('#interactionCardsGrid');
    $grid.empty();

    if (list.length === 0) {
        $grid.html(`
            <div class="col-12 text-center text-muted py-5">
                <i class="fa-regular fa-comment-dots fa-2x mb-2 opacity-50"></i>
                <div>目前沒有符合篩選條件的關懷紀錄</div>
            </div>
        `);
        return;
    }

    list.forEach(item => {
        const custName = resolveCustomerDisplay(item.customer_id);
        const partName = resolvePartnerDisplay(item.partner_id);
        const timeDisp = formatInteractionTimeDisp(item.interaction_time);
        const isPinned = item.is_pinned === 'Y';
        const notePreview = item.details || item.summary || '（無詳細紀錄）';

        $grid.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <article class="interaction-card ${isPinned ? 'is-pinned' : ''}">
                    <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <div class="overflow-hidden">
                            <div class="d-flex align-items-center gap-2 flex-wrap">
                                <h5 class="fw-bold text-white mb-0 text-truncate">${escapeHtml(custName)}</h5>
                                ${isPinned ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i> 置頂</span>' : ''}
                            </div>
                            <div class="small text-secondary mt-1">
                                <span class="text-key">${escapeHtml(item.interaction_id)}</span>
                                <span class="mx-1">·</span>
                                <span>${escapeHtml(timeDisp)}</span>
                            </div>
                        </div>
                        <div class="btn-group btn-group-sm flex-shrink-0">
                            <button type="button" class="btn ${isPinned ? 'btn-warning' : 'btn-outline-warning'} py-1 px-2" title="${isPinned ? '取消置頂' : '設為置頂'}" onclick="togglePinInteraction('${escapeHtml(item.interaction_id)}')"><i class="fa-solid fa-thumbtack"></i></button>
                            <button type="button" class="btn btn-outline-info py-1 px-2" title="檢視詳情" onclick="openInteractionDetailModal('${escapeHtml(item.interaction_id)}')"><i class="fa-solid fa-magnifying-glass"></i></button>
                            <button type="button" class="btn btn-outline-secondary py-1 px-2" title="編輯" onclick="openInteractionModalForEdit('${escapeHtml(item.interaction_id)}')"><i class="fa-solid fa-pen-to-square"></i></button>
                            <button type="button" class="btn btn-outline-danger py-1 px-2" title="刪除" onclick="deleteInteractionRecord('${escapeHtml(item.interaction_id)}')"><i class="fa-solid fa-trash-can"></i></button>
                        </div>
                    </div>

                    <div class="d-flex flex-wrap gap-1 mb-2">
                        ${getTypeBadge(item.interaction_type)}
                        ${getPurposeBadge(item.interaction_purpose)}
                        ${getMoodBadge(item.customer_mood)}
                    </div>

                    <div class="small fw-semibold text-light mb-2 text-truncate" title="${escapeHtml(item.summary || '')}">${escapeHtml(item.summary || '（無主旨）')}</div>

                    <div class="interaction-summary-box mb-2">${escapeHtml(notePreview)}</div>

                    <div class="small mb-2 mt-auto pt-1">
                        <div class="d-flex flex-wrap align-items-center gap-2">
                            ${getScheduleBadge(item.next_followup_date)}
                            ${item.next_followup_topic ? `<span class="text-info text-truncate">${escapeHtml(item.next_followup_topic)}</span>` : ''}
                        </div>
                    </div>

                    <div class="pt-2 border-top border-primary border-opacity-25 d-flex justify-content-between align-items-center">
                        <span class="small text-secondary"><i class="fa-solid fa-user-tie me-1"></i> ${escapeHtml(partName)}</span>
                        <span class="small text-muted">${escapeHtml(item.customer_id)}</span>
                    </div>
                </article>
            </div>
        `);
    });
}

function renderDataTableView(list) {
    const formatted = list.map(item => ({
        interaction_id: `<span class="text-key">${escapeHtml(item.interaction_id)}</span>`,
        customer: `<strong class="text-white">${escapeHtml(resolveCustomerDisplay(item.customer_id))}</strong>`,
        type: getTypeBadge(item.interaction_type),
        purpose: getPurposeBadge(item.interaction_purpose),
        mood: getMoodBadge(item.customer_mood),
        interaction_time: `${escapeHtml(formatInteractionTimeDisp(item.interaction_time))}`,
        summary: `<div class="small cell-wrap">${escapeHtml(item.summary || '-')}</div>`,
        next_followup_date: getScheduleBadge(item.next_followup_date),
        partner: `<span class="text-info fw-bold">${escapeHtml(resolvePartnerDisplay(item.partner_id))}</span>`,
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="openInteractionDetailModal('${escapeHtml(item.interaction_id)}')" title="檢視"><i class="fa-solid fa-magnifying-glass"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openInteractionModalForEdit('${escapeHtml(item.interaction_id)}')" title="編輯"><i class="fa-solid fa-pen-to-square"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteInteractionRecord('${escapeHtml(item.interaction_id)}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    }));

    if (dataTableInteraction) {
        dataTableInteraction.clear().rows.add(formatted).draw();
    } else {
        dataTableInteraction = $('#tableInteraction').DataTable({
            data: formatted,
            autoWidth: false,
            columns: [
                { data: 'interaction_id', width: '125px' },
                { data: 'customer', width: '120px' },
                { data: 'type', className: 'text-center', width: '95px' },
                { data: 'purpose', className: 'text-center', width: '100px' },
                { data: 'mood', className: 'text-center', width: '95px' },
                { data: 'interaction_time', className: 'text-center', width: '135px' },
                { data: 'summary', width: '220px' },
                { data: 'next_followup_date', className: 'text-center', width: '115px' },
                { data: 'partner', width: '110px' },
                { data: 'actions', className: 'text-end', width: '135px', orderable: false }
            ]
        });
    }
}

function renderChartsView(filteredDataset = null) {
    if (!window.AppChart) return;
    const dataset = filteredDataset || getFilteredInteractions();

    const buildCountMap = (getter) => {
        const map = {};
        dataset.forEach(item => {
            const val = String(getter(item) || '').trim() || '未設定';
            map[val] = (map[val] || 0) + 1;
        });
        return map;
    };

    const typeMap = buildCountMap(i => i.interaction_type);
    AppChart.render('chartInteractionType', AppChart.createDoughnut({
        labels: Object.keys(typeMap),
        data: Object.values(typeMap),
        unit: '筆'
    }));

    const purposeMap = buildCountMap(i => i.interaction_purpose);
    AppChart.render('chartInteractionPurpose', AppChart.createDoughnut({
        labels: Object.keys(purposeMap),
        data: Object.values(purposeMap),
        unit: '筆'
    }));

    const moodMap = buildCountMap(i => i.customer_mood);
    const moodColors = Object.keys(moodMap).map(k => {
        if (k === '正向' || k === '滿意正面') return '#10b981';
        if (k === '觀望' || k === '產生疑慮') return '#f59e0b';
        if (k === '抱怨客訴' || k === '負面') return '#f43f5e';
        return '#64748b';
    });
    AppChart.render('chartCustomerMood', AppChart.createDoughnut({
        labels: Object.keys(moodMap),
        data: Object.values(moodMap),
        colors: moodColors,
        unit: '筆',
        centerKpi: { label: '總紀錄', value: dataset.length.toLocaleString() }
    }));

    const partnerMap = buildCountMap(i => resolvePartnerDisplay(i.partner_id));
    AppChart.render('chartPartnerVolume', AppChart.createBar({
        labels: Object.keys(partnerMap),
        data: Object.values(partnerMap),
        datasetLabel: '關懷筆數',
        isHorizontal: true,
        unit: '筆'
    }));
}

// ============================================================================
// 7. 新增 / 編輯 / 檢視 / 刪除 (CRUD)
// ============================================================================
function ensureSelectOption(selector, value) {
    if (!value) return;
    const $el = $(selector);
    if ($el.find(`option[value="${CSS.escape(value)}"]`).length === 0) {
        $el.append(new Option(value, value, true, true));
    }
    $el.val(value).trigger('change');
}

function openInteractionModalForCreate(prefillCustomerId = '') {
    $('#formMode').val('CREATE');
    $('#modalInteractionEditModalLabel').html('<i class="fa-solid fa-heart-pulse text-primary me-1"></i> 登錄關懷紀錄');

    $('#formInteractionId').val(generateNextInteractionId());
    $('#formInteractionTime').val(getNowDateTimeLocal());
    $('#formIsPinned').prop('checked', false);
    $('#formSummary').val('');
    $('#formDetails').val('');
    $('#formNextFollowupDate').val('');
    $('#formNextFollowupTopic').val('');

    const targetCustomer = prefillCustomerId || presetCustomerId || '';
    $('#formCustomerId').val(targetCustomer).trigger('change');
    $('#formPartnerId').val('').trigger('change');
    ensureSelectOption('#formInteractionType', '線下');
    ensureSelectOption('#formInteractionPurpose', '初識破冰');
    ensureSelectOption('#formCustomerMood', '正向');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalInteractionEdit')).show();
}

function openInteractionModalForEdit(interactionId) {
    const item = interactionsList.find(x => x.interaction_id === interactionId);
    if (!item) {
        AppToast.warning(`找不到關懷紀錄【${interactionId}】`);
        return;
    }

    $('#formMode').val('UPDATE');
    $('#modalInteractionEditModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i> 編輯關懷紀錄');

    $('#formInteractionId').val(item.interaction_id);
    $('#formInteractionTime').val(toDateTimeLocalValue(item.interaction_time));
    $('#formIsPinned').prop('checked', item.is_pinned === 'Y');
    $('#formSummary').val(item.summary || '');
    $('#formDetails').val(item.details || '');
    $('#formNextFollowupDate').val(AppDate.toInput(item.next_followup_date));
    $('#formNextFollowupTopic').val(item.next_followup_topic || '');

    $('#formCustomerId').val(item.customer_id || '').trigger('change');
    $('#formPartnerId').val(item.partner_id || '').trigger('change');
    ensureSelectOption('#formInteractionType', item.interaction_type || '線下');
    ensureSelectOption('#formInteractionPurpose', item.interaction_purpose || '後續跟進');
    ensureSelectOption('#formCustomerMood', item.customer_mood || '中性');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalInteractionEdit')).show();
}

function openInteractionDetailModal(interactionId) {
    const item = interactionsList.find(x => x.interaction_id === interactionId);
    if (!item) {
        AppToast.warning(`找不到關懷紀錄【${interactionId}】`);
        return;
    }

    $('#viewInteractionId').text(item.interaction_id);
    $('#viewCustomerName').text(resolveCustomerDisplay(item.customer_id));
    $('#viewCustomerMeta').text(`客戶編號：${item.customer_id || '-'}`);
    $('#viewBadges').html(`
        ${getTypeBadge(item.interaction_type)}
        ${getPurposeBadge(item.interaction_purpose)}
        ${getMoodBadge(item.customer_mood)}
        ${item.is_pinned === 'Y' ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i> 置頂重點</span>' : ''}
    `);
    $('#viewInteractionTime').text(formatInteractionTimeDisp(item.interaction_time));
    $('#viewInteractionType').text(item.interaction_type || '-');
    $('#viewPartnerName').text(resolvePartnerDisplay(item.partner_id));
    $('#viewSummary').text(item.summary || '（無）');
    $('#viewDetails').text(item.details || '（無）');
    $('#viewNextDate').text(item.next_followup_date ? `預計日期：${AppDate.toDisplay(item.next_followup_date, '-')}` : '無指定下次跟進日');
    $('#viewNextTopic').text(item.next_followup_topic || '（無預計追蹤事項）');

    $('#viewCreatedMeta').text(`${item.created_by || '-'} @ ${item.created_at || '-'}`);
    $('#viewModifiedMeta').text(`${item.modified_by || '-'} @ ${item.modified_at || '-'}`);

    const detailModal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalInteractionDetail'));

    $('#btnDetailEdit').off('click').on('click', function () {
        detailModal.hide();
        openInteractionModalForEdit(item.interaction_id);
    });
    $('#btnDetailCareAgain').off('click').on('click', function () {
        detailModal.hide();
        openInteractionModalForCreate(item.customer_id);
    });
    $('#btnDetailDelete').off('click').on('click', function () {
        detailModal.hide();
        deleteInteractionRecord(item.interaction_id);
    });

    detailModal.show();
}

function buildInteractionRowArray(record) {
    return [
        record.interaction_id,
        record.customer_id,
        record.partner_id,
        record.interaction_type,
        record.interaction_purpose,
        record.interaction_time,
        record.summary,
        record.details,
        record.customer_mood,
        record.next_followup_date,
        record.next_followup_topic,
        record.is_pinned,
        record.created_by,
        record.created_at,
        record.modified_by,
        record.modified_at
    ];
}

async function saveInteractionRecord() {
    const mode = $('#formMode').val();
    const interactionId = ($('#formInteractionId').val() || '').trim();
    const customerId = ($('#formCustomerId').val() || '').trim();
    const partnerId = ($('#formPartnerId').val() || '').trim();
    const summary = ($('#formSummary').val() || '').trim();

    if (!customerId) {
        AppToast.warning('請選擇「關懷對象」！');
        return;
    }
    if (!partnerId) {
        AppToast.warning('請選擇「執行夥伴」！');
        return;
    }
    if (!summary) {
        AppToast.warning('請輸入「溝通主旨與對話摘要」！');
        return;
    }

    const $btn = $('#btnSaveInteraction');
    $btn.prop('disabled', true);

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('datetime');
    const existing = interactionsList.find(x => x.interaction_id === interactionId);

    const record = {
        interaction_id: interactionId,
        customer_id: customerId,
        partner_id: partnerId,
        interaction_type: ($('#formInteractionType').val() || '線下').trim(),
        interaction_purpose: ($('#formInteractionPurpose').val() || '後續跟進').trim(),
        interaction_time: toSheetTimestamp($('#formInteractionTime').val()),
        summary: summary,
        details: ($('#formDetails').val() || '').trim(),
        customer_mood: ($('#formCustomerMood').val() || '中性').trim(),
        next_followup_date: AppDate.toSheet($('#formNextFollowupDate').val(), ''),
        next_followup_topic: ($('#formNextFollowupTopic').val() || '').trim(),
        is_pinned: $('#formIsPinned').is(':checked') ? 'Y' : 'N',
        created_by: (mode === 'UPDATE' && existing) ? existing.created_by : currentUser,
        created_at: (mode === 'UPDATE' && existing) ? existing.created_at : nowStr,
        modified_by: currentUser,
        modified_at: nowStr
    };

    const rowData = buildInteractionRowArray(record);

    try {
        if (mode === 'CREATE') {
            await SheetAdapter.createRow(SHEET_NAMES.INTERACTIONS, interactionId, rowData, GAS_DEPLOY_ID.CRM);
            interactionsList.push(record);
            AppToast.success(`已新增關懷紀錄【${interactionId}】`);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.INTERACTIONS, interactionId, rowData, GAS_DEPLOY_ID.CRM);
            const idx = interactionsList.findIndex(x => x.interaction_id === interactionId);
            if (idx !== -1) interactionsList[idx] = record;
            AppToast.success(`已更新關懷紀錄【${interactionId}】`);
        }

        bootstrap.Modal.getInstance(document.getElementById('modalInteractionEdit'))?.hide();
        populateFilterDropdowns();
        refreshView();
    } catch (err) {
        console.error('[CRM-Interactions] 儲存關懷紀錄失敗:', err);
        AppToast.error('儲存關懷紀錄失敗：' + err.message);
    } finally {
        $btn.prop('disabled', false);
    }
}

async function togglePinInteraction(interactionId) {
    const idx = interactionsList.findIndex(x => x.interaction_id === interactionId);
    if (idx === -1) return;

    const target = { ...interactionsList[idx] };
    target.is_pinned = target.is_pinned === 'Y' ? 'N' : 'Y';
    target.modified_by = getCurrentUser();
    target.modified_at = AppDate.now('datetime');

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.INTERACTIONS, interactionId, buildInteractionRowArray(target), GAS_DEPLOY_ID.CRM);
        interactionsList[idx] = target;
        refreshView();
        AppToast.success(target.is_pinned === 'Y' ? '已設為置頂重點！' : '已取消置頂！');
    } catch (err) {
        console.error('[CRM-Interactions] 置頂切換失敗:', err);
        AppToast.error('更新置頂狀態失敗：' + err.message);
    }
}

async function deleteInteractionRecord(interactionId) {
    const item = interactionsList.find(x => x.interaction_id === interactionId);
    if (!item) return;

    const custName = resolveCustomerDisplay(item.customer_id);
    AppDialog.confirm(
        `確定要刪除【${escapeHtml(custName)}】的關懷紀錄（${escapeHtml(interactionId)}）嗎？此動作無法復原。`,
        async function () {
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.INTERACTIONS, interactionId, GAS_DEPLOY_ID.CRM);
                interactionsList = interactionsList.filter(x => x.interaction_id !== interactionId);
                populateFilterDropdowns();
                refreshView();
                AppToast.success(`已刪除關懷紀錄【${interactionId}】`);
            } catch (err) {
                console.error('[CRM-Interactions] 刪除關懷紀錄失敗:', err);
                AppToast.error('刪除關懷紀錄失敗：' + err.message);
            }
        },
        {
            title: '確認刪除關懷紀錄',
            confirmText: '確認刪除',
            confirmClass: 'btn-danger'
        }
    );
}

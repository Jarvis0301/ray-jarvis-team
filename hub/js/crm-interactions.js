/**
 * ============================================================================
 * 榮祥團隊戰術控制台 - 關懷紀錄管理中樞 (crm-interactions.js)
 * 對應資料表：05_客戶 / 關懷紀錄 (crm_interactions, 16 欄)
 * 核心功能：
 * 1. 串接 CRM / PSN / ORG 三表資料，透過 EntityResolver 解析客戶與夥伴名稱
 * 2. 系統主鍵自動生成：INT-YYYYMMDD-0001 唯讀鎖定
 * 3. 三大視圖：關懷時間軸卡片（置頂優先 + 跟進雷達）、DataTable 列表、5 大統計圖表
 * 4. 完整 CRUD 與快捷置頂切換 (SheetAdapter)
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
    CONTACTS: APP_CONFIG.SHEET_NAMES.PSN.PERSON_CONTACTS,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS
};

let interactionsList = [];
let customersList = [];
let personMasterList = [];
let personContactsList = [];
let partnerMasterList = [];

let interactionDataTable = null;
let filterDockController = null;
let activeViewingInteractionId = null;

// ============================================================================
// 2. 系統生命週期與初始化 (Lifecycle & Init)
// ============================================================================
window.addEventListener('AppReady', async function () {
    if (window.SheetAdapter && GAS_DEPLOY_ID.CRM) {
        SheetAdapter.init(GAS_DEPLOY_ID.CRM);
    }

    bindEvents();
    await fetchGoogleSheetsData();
});

function bindEvents() {
    filterDockController = UI.initResponsiveFilterDock({
        keywordSelector: '#filter-keyword'
    });

    let keywordTimer = null;
    $('.form-filter-control').on('change', function () {
        if (this.id === 'filter-keyword') return;
        refreshView();
    });

    $('#filter-keyword').on('input', function () {
        clearTimeout(keywordTimer);
        keywordTimer = setTimeout(() => refreshView(), 180);
    });

    $('#btnResetFilters').on('click', function () {
        $('#filter-customer').val('ALL').trigger('change.select2');
        $('#filter-partner').val('ALL').trigger('change.select2');
        $('#filter-type').val('ALL');
        $('#filter-purpose').val('ALL');
        $('#filter-mood').val('ALL');
        $('#filter-followup-state').val('ALL');
        $('#filter-keyword').val('');
        if (filterDockController) filterDockController.refresh();
        refreshView();
    });

    $('#filter-customer, #filter-partner')
        .off('select2:clear')
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => $this.val('ALL').trigger('change'), 0);
        });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#container-table-view' && interactionDataTable) {
            interactionDataTable.columns.adjust().draw();
        } else if (target === '#container-charts-view') {
            renderChartsView(getFilteredInteractions());
        }
    });

    $('#interactionForm').on('submit', submitInteractionForm);

    $('#btn-view-to-edit').on('click', function () {
        bootstrap.Modal.getInstance(document.getElementById('interactionViewModal'))?.hide();
        if (activeViewingInteractionId) {
            setTimeout(() => openInteractionModalForEdit(activeViewingInteractionId), 250);
        }
    });
}

// ============================================================================
// 3. 工具與日期輔助函式 (Helpers)
// ============================================================================
function escapeHtml(str) {
    if (str === undefined || str === null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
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

function getNowTimestampStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    return `${y}/${m}/${d} ${hh}:${mm}:${ss}`;
}

function toDateTimeLocalValue(rawStr) {
    if (!rawStr) return '';
    const clean = String(rawStr).trim();
    const dateIso = AppDate.toInput(clean);
    if (!dateIso) return '';

    const timeMatch = clean.match(/(\d{1,2}):(\d{2})/);
    const hh = timeMatch ? String(timeMatch[1]).padStart(2, '0') : '09';
    const mm = timeMatch ? String(timeMatch[2]).padStart(2, '0') : '00';
    return `${dateIso}T${hh}:${mm}`;
}

function toSheetTimestamp(localVal) {
    if (!localVal) return '';
    const [datePart, timePart] = String(localVal).split('T');
    const sheetDate = AppDate.toSheet(datePart, '');
    if (!sheetDate) return '';
    const hhmm = timePart ? `${timePart}:00` : '00:00:00';
    return `${sheetDate} ${hhmm}`;
}

function formatDisplayDateTime(rawStr) {
    if (!rawStr) return '-';
    const dateDisp = AppDate.toDisplay(rawStr, '');
    if (!dateDisp) return escapeHtml(rawStr);
    const timeMatch = String(rawStr).match(/(\d{1,2}:\d{2})/);
    return timeMatch ? `${dateDisp} ${timeMatch[1]}` : dateDisp;
}

function getFollowupStatus(nextFollowupDate) {
    const iso = AppDate.toInput(nextFollowupDate);
    if (!iso) return 'NONE';

    const todayIso = getTodayIso();
    if (iso < todayIso) return 'OVERDUE';
    if (iso === todayIso) return 'TODAY';

    const todayTime = new Date(todayIso + 'T00:00:00').getTime();
    const targetTime = new Date(iso + 'T00:00:00').getTime();
    const diffDays = Math.ceil((targetTime - todayTime) / (1000 * 60 * 60 * 24));
    if (diffDays <= 7) return 'DUE_SOON';
    return 'SCHEDULED';
}

function generateNextInteractionId() {
    if (!interactionsList || interactionsList.length === 0) return 'CARE-0001';
    const seqs = interactionsList
        .map(item => {
            const id = String(item.interaction_id || '').trim();
            const m = id.match(/^CARE-(\d+)$/i);
            return m ? parseInt(m[1], 10) : 0;
        })
        .filter(n => !isNaN(n));

    const nextSeq = (seqs.length > 0 ? Math.max(...seqs) : 0) + 1;
    return `CARE-${String(nextSeq).padStart(4, '0')}`;
}

// ============================================================================
// 4. 雲端資料庫讀取與解析引擎 (Data Fetch & Parse)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取關懷紀錄資料庫...', '載入中...');
    try {
        const [interRows, custRows, personRows, contactsRows, partnerRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.INTERACTIONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.CONTACTS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(() => [])
        ]);

        personMasterList = personRows.length > 0 ? parsePersonMasterTable(personRows) : [];
        personContactsList = contactsRows.length > 0 ? parseContactsTable(contactsRows) : [];
        partnerMasterList = partnerRows.length > 0 ? parsePartnerMasterTable(partnerRows) : [];
        customersList = custRows.length > 0 ? parseCustomersTable(custRows) : [];
        interactionsList = interRows.length > 0 ? parseInteractionsTable(interRows) : [];

        populateDynamicSelects();
        refreshView();
        AppToast.success(`成功同步 ${interactionsList.length} 筆關懷紀錄！`);
    } catch (err) {
        console.error('[CRM-Interactions] 載入資料庫失敗:', err);
        AppToast.error('讀取雲端資料庫失敗: ' + err.message);
    } finally {
        AppLoading.hide();
    }
}

function parsePersonMasterTable(rows) {
    return rows.map((r, idx) => ({
        person_id: getVal(r, 0, `PSN-${String(idx + 1).padStart(6, '0')}`),
        name_zh: getVal(r, 1, ''),
        name_en: getVal(r, 2, ''),
        preferred_name: getVal(r, 3, ''),
        display_name: getVal(r, 4, '')
    })).filter(p => p.person_id);
}

function parseContactsTable(rows) {
    return rows.map((r, idx) => ({
        contact_id: getVal(r, 0, `CNT-${idx + 1}`),
        person_id: getVal(r, 1, ''),
        platform_name: getVal(r, 2, 'LINE'),
        category: getVal(r, 3, 'ID'),
        contact_value: getVal(r, 4, ''),
        is_primary: getVal(r, 5, 'N')
    })).filter(c => c.person_id && c.contact_value);
}

function parsePartnerMasterTable(rows) {
    return rows.map(r => ({
        partner_id: getVal(r, 0),
        person_id: getVal(r, 1),
        member_no: getVal(r, 2, ''),
        leader_title: getVal(r, 3, '')
    })).filter(pt => pt.partner_id);
}

function parseCustomersTable(rows) {
    return rows.map(r => ({
        customer_id: getVal(r, 0),
        person_id: getVal(r, 1),
        customer_type: getVal(r, 2, '潛在對象'),
        pipeline_stage: getVal(r, 3, '新線索'),
        assigned_partner_id: getVal(r, 6, ''),
        status: getVal(r, 7, '活躍跟進')
    })).filter(c => c.customer_id);
}

function parseInteractionsTable(rows) {
    return rows.map(r => ({
        interaction_id: getVal(r, 0),
        customer_id: getVal(r, 1),
        partner_id: getVal(r, 2),
        interaction_type: getVal(r, 3, '文字訊息'),
        interaction_purpose: getVal(r, 4, '常規關懷'),
        interaction_time: getVal(r, 5, ''),
        summary: getVal(r, 6, ''),
        details: getVal(r, 7, ''),
        customer_mood: getVal(r, 8, '滿意正面'),
        next_followup_date: getVal(r, 9, ''),
        next_followup_topic: getVal(r, 10, ''),
        is_pinned: getVal(r, 11, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
        created_by: getVal(r, 12, 'SYSTEM'),
        created_at: getVal(r, 13, ''),
        modified_by: getVal(r, 14, 'SYSTEM'),
        modified_at: getVal(r, 15, '')
    })).filter(item => item.interaction_id);
}

// ============================================================================
// 5. 動態下拉選單初始化 (UISelectOptions / Select2)
// ============================================================================
function populateDynamicSelects() {
    // 1. 篩選區：關懷對象
    UISelectOptions.customer.populateFilter({
        target: '#filter-customer',
        customers: customersList,
        persons: personMasterList,
        placeholder: '全部對象',
        selectedValue: $('#filter-customer').val() || 'ALL'
    });

    // 2. 篩選區：執行夥伴
    UISelectOptions.partner.populateFilter({
        target: '#filter-partner',
        partners: partnerMasterList,
        persons: personMasterList,
        placeholder: '全體夥伴',
        selectedValue: $('#filter-partner').val() || 'ALL'
    });

    // 3. 表單：關懷對象
    UISelectOptions.customer.populate({
        target: '#form-customer-id',
        customers: customersList,
        persons: personMasterList,
        displayMode: 2,
        placeholder: '請選擇關懷對象...',
        searchable: true,
        dropdownParent: '#interactionDetailModal'
    });

    // 4. 表單：執行夥伴
    UISelectOptions.partner.populate({
        target: '#form-partner-id',
        partners: partnerMasterList,
        persons: personMasterList,
        displayMode: 2,
        placeholder: '請選擇執行夥伴...',
        searchable: true,
        dropdownParent: '#interactionDetailModal'
    });

    // 5. 動態合併實際資料中的溝通管道 / 關懷目的 / 顧客情緒選項
    syncDynamicChoiceOptions('#filter-type', '#form-interaction-type', '全部管道', [
        '線下', '文字訊息', '電話通話', '實體拜訪', '茶會聚會', '線上會議', '未紀錄'
    ], interactionsList.map(i => i.interaction_type));

    syncDynamicChoiceOptions('#filter-purpose', '#form-interaction-purpose', '全部目的', [
        '初識破冰', '產品試用', '產品銷售', '後續跟進', '制度說明', '產品與制度說明', '初識與制度說明', '觀察追蹤',
        '常規關懷', '試用3日回訪', '好轉反應解答', '耗盡回購提醒', '沉睡喚醒', '事業招商'
    ], interactionsList.map(i => i.interaction_purpose));

    syncDynamicChoiceOptions('#filter-mood', '#form-customer-mood', '全部情緒', [
        '正向', '中性', '觀望', '滿意正面', '平淡普通', '產生疑慮', '抱怨客訴'
    ], interactionsList.map(i => i.customer_mood));

    initTagSelect2('#form-interaction-type');
    initTagSelect2('#form-interaction-purpose');
    initTagSelect2('#form-customer-mood');
}

function syncDynamicChoiceOptions(filterSelector, formSelector, allLabel, baseOptions, actualValues) {
    const merged = Array.from(new Set([
        ...baseOptions,
        ...actualValues.map(v => String(v || '').trim()).filter(Boolean)
    ]));

    const currentFilterVal = $(filterSelector).val() || 'ALL';
    const filterHtml = [`<option value="ALL">${escapeHtml(allLabel)}</option>`]
        .concat(merged.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`))
        .join('');
    $(filterSelector).html(filterHtml);
    if (merged.includes(currentFilterVal)) {
        $(filterSelector).val(currentFilterVal);
    }

    const currentFormVal = $(formSelector).val();
    const formHtml = merged.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('');
    $(formSelector).html(formHtml);
    if (currentFormVal && merged.includes(currentFormVal)) {
        $(formSelector).val(currentFormVal);
    }
}

function initTagSelect2(selector) {
    const $el = $(selector);
    if ($el.hasClass('select2-hidden-accessible')) {
        $el.select2('destroy');
    }
    $el.select2({
        theme: 'bootstrap-5',
        tags: true,
        width: '100%',
        dropdownParent: $('#interactionDetailModal')
    });
}

// ============================================================================
// 6. 篩選與視圖重繪核心 (Filter & Refresh)
// ============================================================================
function getFilteredInteractions() {
    const fCustomer = $('#filter-customer').val() || 'ALL';
    const fPartner = $('#filter-partner').val() || 'ALL';
    const fType = $('#filter-type').val() || 'ALL';
    const fPurpose = $('#filter-purpose').val() || 'ALL';
    const fMood = $('#filter-mood').val() || 'ALL';
    const fFollowup = $('#filter-followup-state').val() || 'ALL';
    const keyword = ($('#filter-keyword').val() || '').trim().toLowerCase();

    return interactionsList
        .filter(item => {
            if (fCustomer !== 'ALL' && item.customer_id !== fCustomer) return false;
            if (fPartner !== 'ALL' && item.partner_id !== fPartner) return false;
            if (fType !== 'ALL' && item.interaction_type !== fType) return false;
            if (fPurpose !== 'ALL' && item.interaction_purpose !== fPurpose) return false;
            if (fMood !== 'ALL' && item.customer_mood !== fMood) return false;

            if (fFollowup !== 'ALL') {
                const status = getFollowupStatus(item.next_followup_date);
                if (fFollowup === 'PINNED' && item.is_pinned !== 'Y') return false;
                if (fFollowup === 'DUE_SOON' && status !== 'TODAY' && status !== 'DUE_SOON') return false;
                if (fFollowup === 'OVERDUE' && status !== 'OVERDUE') return false;
                if (fFollowup === 'HAS_FOLLOWUP' && status === 'NONE') return false;
            }

            if (keyword) {
                const custName = EntityResolver.customer(item.customer_id, customersList, personMasterList, 2).toLowerCase();
                const partName = EntityResolver.partner(item.partner_id, partnerMasterList, personMasterList, 2).toLowerCase();
                const haystack = [
                    item.interaction_id,
                    custName,
                    partName,
                    item.interaction_type,
                    item.interaction_purpose,
                    item.customer_mood,
                    item.summary,
                    item.details,
                    item.next_followup_topic
                ].join(' ').toLowerCase();
                if (!haystack.includes(keyword)) return false;
            }

            return true;
        })
        .sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) {
                return a.is_pinned === 'Y' ? -1 : 1;
            }
            const tA = String(a.interaction_time || '');
            const tB = String(b.interaction_time || '');
            return tB.localeCompare(tA);
        });
}

function refreshView() {
    const filtered = getFilteredInteractions();
    updateHudStats(interactionsList);
    renderFollowupRadar(interactionsList);
    renderInteractionCards(filtered);
    reloadInteractionDataTable(filtered);

    if ($('#container-charts-view').hasClass('active')) {
        renderChartsView(filtered);
    }

    if (filterDockController) {
        filterDockController.refresh();
    }
}

function updateHudStats(dataset) {
    const total = dataset.length;
    const pinned = dataset.filter(i => i.is_pinned === 'Y').length;
    const dueFollowups = dataset.filter(i => {
        const s = getFollowupStatus(i.next_followup_date);
        return s === 'OVERDUE' || s === 'TODAY' || s === 'DUE_SOON';
    }).length;
    const moodAlerts = dataset.filter(i =>
        ['觀望', '產生疑慮', '抱怨客訴', '負面'].includes(i.customer_mood)
    ).length;

    const currentMonthPrefix = getTodayIso().substring(0, 7); // YYYY-MM
    const monthCount = dataset.filter(i => AppDate.toInput(i.interaction_time).startsWith(currentMonthPrefix)).length;
    const careFocus = dataset.filter(i => {
        const p = String(i.interaction_purpose || '');
        return p.includes('制度') || p.includes('招商');
    }).length;

    $('#hud-total-interactions').text(total);
    $('#hud-pinned-interactions').text(pinned);
    $('#hud-due-followups').text(dueFollowups);
    $('#hud-mood-alerts').text(moodAlerts);
    $('#hud-month-interactions').text(monthCount);
    $('#hud-care-focus').text(careFocus);
}

// ============================================================================
// 7. 標籤樣式渲染 (Badges)
// ============================================================================
function renderTypeBadge(type) {
    const val = String(type || '').trim();
    let cfg = { icon: 'fa-solid fa-comments', cls: 'badge-gray-subtle' };
    if (val.includes('文字')) cfg = { icon: 'fa-solid fa-comment-dots', cls: 'badge-info-subtle' };
    else if (val.includes('電話')) cfg = { icon: 'fa-solid fa-phone', cls: 'badge-primary-subtle' };
    else if (val.includes('線下') || val.includes('拜訪')) cfg = { icon: 'fa-solid fa-location-dot', cls: 'badge-success-subtle' };
    else if (val.includes('茶會')) cfg = { icon: 'fa-solid fa-mug-hot', cls: 'badge-warning-subtle' };
    else if (val.includes('線上')) cfg = { icon: 'fa-solid fa-video', cls: 'badge-secondary-subtle' };
    return UIBadges.common.custom({ text: val || '未設定', icon: cfg.icon, className: cfg.cls });
}

function renderPurposeBadge(purpose) {
    const val = String(purpose || '').trim();
    let cls = 'badge-outline-gray';
    if (val.includes('制度') || val.includes('招商')) cls = 'badge-outline-danger';
    else if (val.includes('銷售') || val.includes('回購')) cls = 'badge-outline-success';
    else if (val.includes('試用') || val.includes('回訪')) cls = 'badge-outline-info';
    else if (val.includes('好轉')) cls = 'badge-outline-warning';
    else if (val.includes('破冰') || val.includes('常規')) cls = 'badge-outline-primary';
    else if (val.includes('跟進') || val.includes('追蹤') || val.includes('喚醒')) cls = 'badge-outline-secondary';
    return UIBadges.common.custom({ text: val || '未設定', className: cls });
}

function renderMoodBadge(mood) {
    const map = {
        '正向': { icon: 'fa-solid fa-face-laugh-beam', cls: 'badge-success-subtle' },
        '滿意正面': { icon: 'fa-solid fa-face-laugh-beam', cls: 'badge-success-subtle' },
        '中性': { icon: 'fa-solid fa-face-meh', cls: 'badge-secondary-subtle' },
        '平淡普通': { icon: 'fa-solid fa-face-meh', cls: 'badge-secondary-subtle' },
        '觀望': { icon: 'fa-solid fa-circle-question', cls: 'badge-warning-subtle' },
        '產生疑慮': { icon: 'fa-solid fa-circle-question', cls: 'badge-warning-subtle' },
        '抱怨客訴': { icon: 'fa-solid fa-triangle-exclamation', cls: 'badge-danger-subtle' },
        '負面': { icon: 'fa-solid fa-triangle-exclamation', cls: 'badge-danger-subtle' }
    };
    const cfg = map[mood] || { icon: 'fa-solid fa-face-meh', cls: 'badge-gray-subtle' };
    return UIBadges.common.custom({ text: mood || '未設定', icon: cfg.icon, className: cfg.cls });
}

function renderFollowupBadge(nextFollowupDate) {
    const status = getFollowupStatus(nextFollowupDate);
    const disp = AppDate.toDisplay(nextFollowupDate, '');
    if (status === 'NONE') return '<span class="text-muted small">-</span>';
    if (status === 'OVERDUE') {
        return `<span class="badge badge-danger-subtle"><i class="fa-solid fa-clock me-1"></i>逾期 ${disp}</span>`;
    }
    if (status === 'TODAY') {
        return `<span class="badge badge-warning-subtle"><i class="fa-solid fa-bell me-1"></i>今日 ${disp}</span>`;
    }
    if (status === 'DUE_SOON') {
        return `<span class="badge badge-info-subtle"><i class="fa-solid fa-calendar-day me-1"></i>近期 ${disp}</span>`;
    }
    return `<span class="badge badge-gray-subtle"><i class="fa-solid fa-calendar me-1"></i>${disp}</span>`;
}

// ============================================================================
// 8. 待跟進雷達 & 時間軸卡片視圖
// ============================================================================
function renderFollowupRadar(dataset) {
    const radarItems = dataset
        .filter(item => {
            const s = getFollowupStatus(item.next_followup_date);
            return s === 'OVERDUE' || s === 'TODAY' || s === 'DUE_SOON';
        })
        .sort((a, b) => AppDate.toInput(a.next_followup_date).localeCompare(AppDate.toInput(b.next_followup_date)))
        .slice(0, 6);

    const $panel = $('#followup-radar-panel');
    const $grid = $('#followup-radar-grid');

    if (radarItems.length === 0) {
        $panel.addClass('d-none');
        $grid.empty();
        return;
    }

    $panel.removeClass('d-none');
    $('#radar-count-badge').text(radarItems.length);

    const html = radarItems.map(item => {
        const custName = escapeHtml(EntityResolver.customer(item.customer_id, customersList, personMasterList, 1));
        const partName = escapeHtml(EntityResolver.partner(item.partner_id, partnerMasterList, personMasterList, 1));
        const status = getFollowupStatus(item.next_followup_date);
        const isOverdue = status === 'OVERDUE';
        const topic = escapeHtml(item.next_followup_topic || item.summary || '例行追蹤');

        return `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="followup-radar-item ${isOverdue ? 'is-overdue' : ''}">
                    <div class="d-flex justify-content-between align-items-start gap-2 mb-1">
                        <strong class="text-light">${custName}</strong>
                        ${renderFollowupBadge(item.next_followup_date)}
                    </div>
                    <p class="small text-secondary mb-2 text-truncate" title="${topic}">${topic}</p>
                    <div class="d-flex justify-content-between align-items-center">
                        <span class="small text-muted"><i class="fa-solid fa-user-check me-1"></i>${partName}</span>
                        <button type="button" class="btn btn-outline-info btn-xs rounded-pill" onclick="openInteractionViewModal('${escapeHtml(item.interaction_id)}')">
                            <i class="fa-solid fa-eye me-1"></i>查看
                        </button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    $grid.html(html);
}

function renderInteractionCards(list) {
    $('#interactionCardsCount').text(list.length);
    const $grid = $('#interaction-cards-grid');

    if (list.length === 0) {
        $grid.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-muted">
                    <i class="fa-regular fa-comment-dots fa-2x mb-2"></i>
                    <div>目前沒有符合條件的關懷紀錄</div>
                </div>
            </div>
        `);
        return;
    }

    const html = list.map(item => {
        const custName = escapeHtml(EntityResolver.customer(item.customer_id, customersList, personMasterList, 1));
        const partName = escapeHtml(EntityResolver.partner(item.partner_id, partnerMasterList, personMasterList, 1));
        const timeDisp = formatDisplayDateTime(item.interaction_time);
        const isPinned = item.is_pinned === 'Y';
        const isMoodAlert = ['觀望', '產生疑慮', '抱怨客訴', '負面'].includes(item.customer_mood);
        const followupStatus = getFollowupStatus(item.next_followup_date);
        const isDue = followupStatus === 'OVERDUE' || followupStatus === 'TODAY';

        let cardCls = 'interaction-card';
        if (isPinned) cardCls += ' is-pinned';
        else if (isMoodAlert) cardCls += ' is-mood-alert';
        else if (isDue) cardCls += ' is-followup-due';

        const detailsHtml = item.details
            ? `<div class="interaction-details-box text-secondary mt-2">${escapeHtml(item.details)}</div>`
            : '';

        const followupHtml = item.next_followup_date
            ? `
                <div class="interaction-followup-box ${followupStatus === 'OVERDUE' ? 'is-overdue' : ''} mt-2">
                    <div class="d-flex justify-content-between align-items-center gap-2 flex-wrap">
                        <span class="small fw-semibold text-light">
                            <i class="fa-solid fa-calendar-check text-info me-1"></i>下次跟進：${AppDate.toDisplay(item.next_followup_date)}
                        </span>
                        ${renderFollowupBadge(item.next_followup_date)}
                    </div>
                    ${item.next_followup_topic ? `<div class="small text-secondary mt-1">${escapeHtml(item.next_followup_topic)}</div>` : ''}
                </div>
            `
            : '';

        return `
            <div class="col-12 col-lg-6">
                <article class="${cardCls}">
                    <div>
                        <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div>
                                <div class="d-flex align-items-center gap-2 flex-wrap">
                                    <h6 class="fw-bold text-white mb-0">${custName}</h6>
                                    <span class="text-key small">${escapeHtml(item.interaction_id)}</span>
                                    ${isPinned ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>置頂</span>' : ''}
                                </div>
                                <div class="small text-muted mt-1">
                                    <i class="fa-regular fa-clock me-1"></i>${timeDisp}
                                    <span class="mx-1">·</span>
                                    <i class="fa-solid fa-user-tie me-1"></i>${partName}
                                </div>
                            </div>
                            <div class="d-flex gap-1">
                                <button type="button" class="btn btn-outline-warning btn-xs rounded-pill" title="${isPinned ? '取消置頂' : '設為置頂'}" onclick="togglePinInteraction('${escapeHtml(item.interaction_id)}')">
                                    <i class="fa-solid fa-thumbtack"></i>
                                </button>
                                <button type="button" class="btn btn-outline-info btn-xs rounded-pill" title="檢視詳情" onclick="openInteractionViewModal('${escapeHtml(item.interaction_id)}')">
                                    <i class="fa-solid fa-eye"></i>
                                </button>
                                <button type="button" class="btn btn-outline-secondary btn-xs rounded-pill" title="編輯" onclick="openInteractionModalForEdit('${escapeHtml(item.interaction_id)}')">
                                    <i class="fa-solid fa-pen"></i>
                                </button>
                                <button type="button" class="btn btn-outline-danger btn-xs rounded-pill" title="刪除" onclick="deleteInteractionRecord('${escapeHtml(item.interaction_id)}')">
                                    <i class="fa-solid fa-trash"></i>
                                </button>
                            </div>
                        </div>

                        <div class="d-flex flex-wrap gap-1 mb-2">
                            ${renderTypeBadge(item.interaction_type)}
                            ${renderPurposeBadge(item.interaction_purpose)}
                            ${renderMoodBadge(item.customer_mood)}
                        </div>

                        <div class="fw-semibold text-light">${escapeHtml(item.summary)}</div>
                        ${detailsHtml}
                    </div>

                    ${followupHtml}
                </article>
            </div>
        `;
    }).join('');

    $grid.html(html);
}

// ============================================================================
// 9. DataTable 列表視圖
// ============================================================================
function reloadInteractionDataTable(list) {
    const formatted = list.map(item => {
        const custName = escapeHtml(EntityResolver.customer(item.customer_id, customersList, personMasterList, 1));
        const partName = escapeHtml(EntityResolver.partner(item.partner_id, partnerMasterList, personMasterList, 1));
        const isPinned = item.is_pinned === 'Y';

        return {
            interaction_time: `<span class="small text-nowrap">${formatDisplayDateTime(item.interaction_time)}</span>`,
            customer: `<strong class="text-white">${custName}</strong><div class="text-key small">${escapeHtml(item.customer_id)}</div>`,
            partner: `<span class="text-info">${partName}</span>`,
            type: renderTypeBadge(item.interaction_type),
            purpose: renderPurposeBadge(item.interaction_purpose),
            mood: renderMoodBadge(item.customer_mood),
            summary: `<div class="text-light small">${escapeHtml(item.summary)}</div>`,
            next_followup: renderFollowupBadge(item.next_followup_date),
            pinned: isPinned
                ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack"></i></span>'
                : '<span class="text-muted small">-</span>',
            actions: `
                <div class="d-flex justify-content-end gap-1">
                    <button type="button" class="btn btn-outline-info btn-xs rounded-pill" onclick="openInteractionViewModal('${escapeHtml(item.interaction_id)}')" title="檢視">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                    <button type="button" class="btn btn-outline-secondary btn-xs rounded-pill" onclick="openInteractionModalForEdit('${escapeHtml(item.interaction_id)}')" title="編輯">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    <button type="button" class="btn btn-outline-danger btn-xs rounded-pill" onclick="deleteInteractionRecord('${escapeHtml(item.interaction_id)}')" title="刪除">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </div>
            `
        };
    });

    if (interactionDataTable) {
        interactionDataTable.clear().rows.add(formatted).draw();
    } else {
        interactionDataTable = $('#interaction-datatable').DataTable({
            data: formatted,
            order: [[0, 'desc']],
            columns: [
                { data: 'interaction_time' },
                { data: 'customer' },
                { data: 'partner' },
                { data: 'type', className: 'text-center' },
                { data: 'purpose', className: 'text-center' },
                { data: 'mood', className: 'text-center' },
                { data: 'summary' },
                { data: 'next_followup', className: 'text-center' },
                { data: 'pinned', className: 'text-center' },
                { data: 'actions', className: 'text-end', orderable: false }
            ]
        });
    }
}

// ============================================================================
// 10. 統計圖表視圖 (AppChart)
// ============================================================================
function buildCountMap(dataset, getter) {
    const counts = {};
    dataset.forEach(item => {
        const key = (getter(item) || '').trim() || '未設定';
        counts[key] = (counts[key] || 0) + 1;
    });
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    return {
        labels: entries.map(e => e[0]),
        data: entries.map(e => e[1])
    };
}

function renderChartsView(dataset) {
    // 1. 溝通管道分佈
    const typeStat = buildCountMap(dataset, i => i.interaction_type);
    AppChart.render('chart-interaction-type', AppChart.createDoughnut({
        labels: typeStat.labels,
        data: typeStat.data,
        unit: '筆',
        cutout: '58%'
    }));

    // 2. 關懷業務目的分佈
    const purposeStat = buildCountMap(dataset, i => i.interaction_purpose);
    AppChart.render('chart-interaction-purpose', AppChart.createBar({
        labels: purposeStat.labels,
        data: purposeStat.data,
        datasetLabel: '關懷次數',
        isHorizontal: true,
        unit: '筆'
    }));

    // 3. 顧客情緒反饋分佈
    const moodStat = buildCountMap(dataset, i => i.customer_mood);
    const moodColorMap = {
        '正向': '#10b981',
        '滿意正面': '#10b981',
        '中性': '#94a3b8',
        '平淡普通': '#94a3b8',
        '觀望': '#f59e0b',
        '產生疑慮': '#f59e0b',
        '抱怨客訴': '#f43f5e',
        '負面': '#f43f5e'
    };
    AppChart.render('chart-customer-mood', AppChart.createDoughnut({
        labels: moodStat.labels,
        data: moodStat.data,
        colors: moodStat.labels.map(l => moodColorMap[l] || '#8b5cf6'),
        unit: '筆',
        cutout: '58%'
    }));

    // 4. 近 6 個月關懷互動趨勢
    const monthLabels = [];
    const now = new Date();
    for (let offset = 5; offset >= 0; offset--) {
        const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        monthLabels.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    const monthCounts = monthLabels.map(ym =>
        dataset.filter(i => AppDate.toInput(i.interaction_time).startsWith(ym)).length
    );
    AppChart.render('chart-monthly-trend', AppChart.createLine({
        labels: monthLabels.map(ym => ym.replace('-', '/')),
        data: monthCounts,
        datasetLabel: '關懷筆數',
        unit: '筆'
    }));

    // 5. 各夥伴關懷執行量 (Top 8)
    const partnerStat = buildCountMap(dataset, i =>
        EntityResolver.partner(i.partner_id, partnerMasterList, personMasterList, 1)
    );
    AppChart.render('chart-partner-volume', AppChart.createBar({
        labels: partnerStat.labels.slice(0, 8),
        data: partnerStat.data.slice(0, 8),
        datasetLabel: '執行次數',
        unit: '筆'
    }));
}

// ============================================================================
// 11. 彈窗與 CRUD 控制器 (Modal & SheetAdapter)
// ============================================================================
function openInteractionModalForCreate(presetCustomerId = '') {
    $('#form-mode').val('CREATE');
    $('#interactionModalTitle').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>登錄關懷紀錄');
    $('#interactionForm')[0].reset();

    const nowLocal = getNowDateTimeLocal();
    $('#form-interaction-time').val(nowLocal);
    $('#form-interaction-id').val(generateNextInteractionId());
    $('#form-is-pinned').prop('checked', false);

    $('#form-customer-id').val(presetCustomerId || '').trigger('change');
    $('#form-partner-id').val('').trigger('change');
    $('#form-interaction-type').val('線下').trigger('change');
    $('#form-interaction-purpose').val('初識破冰').trigger('change');
    $('#form-customer-mood').val('正向').trigger('change');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('interactionDetailModal')).show();
}

function ensureSelectOption(selector, value) {
    if (!value) return;
    const $el = $(selector);
    if ($el.find(`option[value="${CSS.escape(value)}"]`).length === 0) {
        $el.append(new Option(value, value, true, true));
    }
    $el.val(value).trigger('change');
}

function openInteractionModalForEdit(interactionId) {
    const item = interactionsList.find(i => i.interaction_id === interactionId);
    if (!item) return;

    $('#form-mode').val('UPDATE');
    $('#interactionModalTitle').html('<i class="fa-solid fa-pen-to-square text-warning me-1"></i>編輯關懷紀錄');

    $('#form-interaction-id').val(item.interaction_id);
    $('#form-interaction-time').val(toDateTimeLocalValue(item.interaction_time));
    $('#form-is-pinned').prop('checked', item.is_pinned === 'Y');

    $('#form-customer-id').val(item.customer_id).trigger('change');
    $('#form-partner-id').val(item.partner_id).trigger('change');
    ensureSelectOption('#form-interaction-type', item.interaction_type || '線下');
    ensureSelectOption('#form-interaction-purpose', item.interaction_purpose || '後續跟進');
    ensureSelectOption('#form-customer-mood', item.customer_mood || '中性');

    $('#form-summary').val(item.summary || '');
    $('#form-details').val(item.details || '');
    $('#form-next-followup-date').val(AppDate.toInput(item.next_followup_date));
    $('#form-next-followup-topic').val(item.next_followup_topic || '');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('interactionDetailModal')).show();
}

function openInteractionViewModal(interactionId) {
    const item = interactionsList.find(i => i.interaction_id === interactionId);
    if (!item) return;

    activeViewingInteractionId = interactionId;
    const customer = customersList.find(c => c.customer_id === item.customer_id);
    const custDisp = escapeHtml(EntityResolver.customer(item.customer_id, customersList, personMasterList, 2));
    const partDisp = escapeHtml(EntityResolver.partner(item.partner_id, partnerMasterList, personMasterList, 2));

    let contactsHtml = '<span class="text-muted small">無通訊資料</span>';
    if (customer && customer.person_id) {
        const contacts = personContactsList.filter(c => c.person_id === customer.person_id);
        if (contacts.length > 0) {
            contactsHtml = contacts.map(c =>
                `<span class="badge badge-info-subtle me-1 mb-1">${escapeHtml(c.platform_name)}：${escapeHtml(c.contact_value)}</span>`
            ).join('');
        }
    }

    const html = `
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div>
                <span class="text-key me-2">${escapeHtml(item.interaction_id)}</span>
                ${item.is_pinned === 'Y' ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>置頂重點</span>' : ''}
            </div>
            <div class="d-flex flex-wrap gap-1">
                ${renderTypeBadge(item.interaction_type)}
                ${renderPurposeBadge(item.interaction_purpose)}
                ${renderMoodBadge(item.customer_mood)}
            </div>
        </div>

        <div class="row g-3 mb-3">
            <div class="col-12 col-md-6">
                <div class="dossier-sub-card h-100">
                    <div class="dossier-card-header"><i class="fa-solid fa-user text-primary me-1"></i>關懷對象與聯絡方式</div>
                    <div class="fw-bold text-light mb-2">${custDisp}</div>
                    <div>${contactsHtml}</div>
                </div>
            </div>
            <div class="col-12 col-md-6">
                <div class="dossier-sub-card h-100">
                    <div class="dossier-card-header"><i class="fa-solid fa-user-tie text-info me-1"></i>執行紀錄與時間</div>
                    <div class="small text-secondary mb-1">執行夥伴：<strong class="text-light">${partDisp}</strong></div>
                    <div class="small text-secondary mb-1">互動時間：<strong class="text-light">${formatDisplayDateTime(item.interaction_time)}</strong></div>
                    <div class="small text-secondary">最後異動：${escapeHtml(item.modified_by || '-')} (${escapeHtml(item.modified_at || '-')})</div>
                </div>
            </div>
        </div>

        <div class="dossier-sub-card mb-3">
            <div class="dossier-card-header"><i class="fa-solid fa-comment-medical text-accent me-1"></i>對話摘要與詳細筆記</div>
            <div class="fw-bold text-white mb-2">${escapeHtml(item.summary)}</div>
            <div class="interaction-details-box text-secondary">${item.details ? escapeHtml(item.details) : '（無詳細筆記）'}</div>
        </div>

        <div class="dossier-sub-card">
            <div class="dossier-card-header"><i class="fa-solid fa-calendar-check text-success me-1"></i>後續追蹤排程</div>
            <div class="d-flex align-items-center gap-2 mb-1">
                <span class="small text-secondary">約定跟進日期：</span>
                ${renderFollowupBadge(item.next_followup_date)}
            </div>
            <div class="small text-light">${item.next_followup_topic ? escapeHtml(item.next_followup_topic) : '（尚未填寫下次追蹤事項）'}</div>
        </div>
    `;

    $('#interactionViewBody').html(html);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('interactionViewModal')).show();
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

async function submitInteractionForm(e) {
    e.preventDefault();

    const mode = $('#form-mode').val();
    const interactionId = $('#form-interaction-id').val().trim();
    const customerId = $('#form-customer-id').val();
    const partnerId = $('#form-partner-id').val();
    const summary = $('#form-summary').val().trim();

    if (!customerId || !partnerId || !summary) {
        AppToast.warning('請填寫關懷對象、執行夥伴與溝通主旨！');
        return;
    }

    const $btn = $('#btn-save-interaction');
    $btn.prop('disabled', true);

    const currentUser = getCurrentUser();
    const nowStr = getNowTimestampStr();
    const existing = interactionsList.find(i => i.interaction_id === interactionId);

    const record = {
        interaction_id: interactionId,
        customer_id: customerId,
        partner_id: partnerId,
        interaction_type: $('#form-interaction-type').val() || '線下',
        interaction_purpose: $('#form-interaction-purpose').val() || '後續跟進',
        interaction_time: toSheetTimestamp($('#form-interaction-time').val()),
        summary: summary,
        details: $('#form-details').val().trim(),
        customer_mood: $('#form-customer-mood').val() || '中性',
        next_followup_date: AppDate.toSheet($('#form-next-followup-date').val(), ''),
        next_followup_topic: $('#form-next-followup-topic').val().trim(),
        is_pinned: $('#form-is-pinned').is(':checked') ? 'Y' : 'N',
        created_by: (mode === 'UPDATE' && existing) ? existing.created_by : currentUser,
        created_at: (mode === 'UPDATE' && existing) ? existing.created_at : nowStr,
        modified_by: currentUser,
        modified_at: nowStr
    };

    const rowArray = buildInteractionRowArray(record);

    try {
        if (mode === 'CREATE') {
            await SheetAdapter.createRow(SHEET_NAMES.INTERACTIONS, interactionId, rowArray, GAS_DEPLOY_ID.CRM);
            interactionsList.push(record);
            AppToast.success(`關懷紀錄 ${interactionId} 已成功登錄！`);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.INTERACTIONS, interactionId, rowArray, GAS_DEPLOY_ID.CRM);
            const idx = interactionsList.findIndex(i => i.interaction_id === interactionId);
            if (idx !== -1) interactionsList[idx] = record;
            AppToast.success(`關懷紀錄 ${interactionId} 已更新同步！`);
        }

        bootstrap.Modal.getInstance(document.getElementById('interactionDetailModal'))?.hide();
        refreshView();
    } catch (err) {
        console.error('[CRM-Interactions] 儲存失敗:', err);
        AppToast.error('儲存關懷紀錄失敗: ' + err.message);
    } finally {
        $btn.prop('disabled', false);
    }
}

async function togglePinInteraction(interactionId) {
    const idx = interactionsList.findIndex(i => i.interaction_id === interactionId);
    if (idx === -1) return;

    const target = { ...interactionsList[idx] };
    const nextPinned = target.is_pinned === 'Y' ? 'N' : 'Y';
    target.is_pinned = nextPinned;
    target.modified_by = getCurrentUser();
    target.modified_at = getNowTimestampStr();

    try {
        await SheetAdapter.updateRow(
            SHEET_NAMES.INTERACTIONS,
            interactionId,
            buildInteractionRowArray(target),
            GAS_DEPLOY_ID.CRM
        );
        interactionsList[idx] = target;
        refreshView();
        AppToast.success(nextPinned === 'Y' ? '已置頂該筆關懷紀錄！' : '已取消置頂！');
    } catch (err) {
        console.error('[CRM-Interactions] 置頂切換失敗:', err);
        AppToast.error('更新置頂狀態失敗: ' + err.message);
    }
}

async function deleteInteractionRecord(interactionId) {
    const item = interactionsList.find(i => i.interaction_id === interactionId);
    if (!item) return;

    const custName = EntityResolver.customer(item.customer_id, customersList, personMasterList, 1);

    AppDialog.confirm(
        `確定要自雲端試算表刪除【${custName}】的關懷紀錄（${interactionId}）嗎？`,
        async function () {
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.INTERACTIONS, interactionId, GAS_DEPLOY_ID.CRM);
                interactionsList = interactionsList.filter(i => i.interaction_id !== interactionId);
                refreshView();
                AppToast.success(`關懷紀錄 ${interactionId} 已刪除！`);
            } catch (err) {
                console.error('[CRM-Interactions] 刪除失敗:', err);
                AppToast.error('刪除關懷紀錄失敗: ' + err.message);
            }
        },
        {
            title: '確認刪除關懷紀錄',
            confirmText: '確認刪除',
            confirmClass: 'btn-danger'
        }
    );
}

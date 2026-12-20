/**
 * ============================================================================
 * 榮祥團隊戰術控制台 - 跟進談話中樞 (psn-followups.js)
 * 對應資料表：01_人員 -> 跟進談話 (psn_follow_logs)
 * 關聯資料表：個人主檔 (psn_persons)、夥伴主檔 (org_partners)
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與全域狀態 (Constants & State)
// ============================================================================
const SPREADSHEET_ID = {
    PSN: APP_CONFIG.SHEETS.PSN,
    ORG: APP_CONFIG.SHEETS.ORG
};

const GAS_DEPLOY_ID = {
    PSN: APP_CONFIG.GAS.PSN
};

const SHEET_NAMES = {
    FOLLOW_LOGS: APP_CONFIG.SHEET_NAMES.PSN.FOLLOW_LOGS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS
};

let followLogsList = [];
let personMasterList = [];
let partnerMasterList = [];

let dataTableFollowups = null;
let filterDockController = null;
let presetPersonId = '';
let isInitialized = false;

// ============================================================================
// 2. 系統生命週期與初始化 (Lifecycle & Init)
// ============================================================================
window.addEventListener('AppReady', async function () {
    if (typeof SheetAdapter !== 'undefined' && GAS_DEPLOY_ID.PSN) {
        SheetAdapter.init(GAS_DEPLOY_ID.PSN);
    }
    if (isInitialized) return;
    isInitialized = true;

    const urlParams = new URLSearchParams(window.location.search);
    presetPersonId = (urlParams.get('person_id') || '').trim();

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
        keywordTimer = setTimeout(() => renderAllViews(), 200);
    });

    $('#filterMarket, #filterStage, #filterContactMode, #filterTopicType, #filterOwnerPartner, #filterScheduleStatus')
        .on('change', function () {
            renderAllViews();
        });

    $('#btnResetFilters').on('click', function () {
        presetPersonId = '';
        $('#filterMarket').val('ALL');
        $('#filterStage').val('ALL');
        $('#filterContactMode').val('ALL');
        $('#filterTopicType').val('ALL');
        $('#filterOwnerPartner').val('ALL');
        $('#filterScheduleStatus').val('ALL');
        $('#filterKeyword').val('');
        $('#btnClearKeyword').addClass('d-none');
        if (filterDockController) filterDockController.refresh();
        renderAllViews();
    });

    // 跟進日期變動時，僅在新增模式下同步更新流水號前綴
    $('#formFollowDate').on('change', function () {
        if ($('#formMode').val() === 'CREATE') {
            $('#formLogId').val(generateNextFollowLogId($(this).val()));
        }
    });

    // 選擇對象時，自動依其國籍/現居地與身份推斷預設市場與階段（僅在新增模式）
    $('#formPersonId').on('change', function () {
        if ($('#formMode').val() !== 'CREATE') return;
        const pid = $(this).val();
        const person = personMasterList.find(p => p.person_id === pid);
        if (!person) return;

        if (person.nationality === '馬來西亞' || (person.current_residence || '').includes('馬來西亞')) {
            $('#formMarketCode').val('MY');
        } else {
            $('#formMarketCode').val('TW');
        }

        const stageMap = {
            '夥伴': '夥伴',
            '團隊成員': '夥伴',
            '客戶': '客戶',
            '潛在團隊成員': '潛在對象',
            '潛在客戶': '潛在對象',
            '親友家屬': '觀察對象'
        };
        if (stageMap[person.identity_type]) {
            $('#formStageSnapshot').val(stageMap[person.identity_type]);
        }
    });

    // 視圖 Tab 切換時重繪 DataTable 與圖表
    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#containerTableView') {
            if (!dataTableFollowups) {
                renderDataTableView(getFilteredFollowLogs());
            } else {
                requestAnimationFrame(() => {
                    dataTableFollowups.columns.adjust().draw(false);
                });
            }
        } else if (target === '#containerChartsView') {
            renderChartsView();
        }
    });
}

// ============================================================================
// 3. 雲端資料同步讀取 (GVIZ CSV)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取跟進談話與人員資料...', '載入中...');
    try {
        const [followRows, personRows, partnerRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.FOLLOW_LOGS).catch(err => { console.warn('[PSN-Followups] 讀取跟進談話失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[PSN-Followups] 讀取個人主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[PSN-Followups] 讀取夥伴主檔失敗:', err); return []; })
        ]);

        // 解析跟進談話 (17 欄，對齊 01_人員 -> 跟進談話)
        followLogsList = followRows.map(r => ({
            log_id: getVal(r, 0),
            person_id: getVal(r, 1),
            market_code: getVal(r, 2, 'TW'),
            stage_snapshot: getVal(r, 3, '觀察對象'),
            follow_date: getVal(r, 4),
            contact_mode: getVal(r, 5, '線上'),
            channel_or_location: getVal(r, 6),
            topic_type: getVal(r, 7, '日常聊天'),
            summary: getVal(r, 8),
            samples_given: getVal(r, 9),
            next_follow_date: getVal(r, 10),
            next_action_plan: getVal(r, 11),
            owner_partner_id: getVal(r, 12),
            created_by: getVal(r, 13),
            created_at: getVal(r, 14),
            modified_by: getVal(r, 15),
            modified_at: getVal(r, 16)
        })).filter(item => item.log_id);

        // 解析個人主檔 (供 EntityResolver 與 Select2 使用)
        personMasterList = personRows.map(r => ({
            person_id: getVal(r, 0),
            name_zh: getVal(r, 1),
            name_en: getVal(r, 2),
            preferred_name: getVal(r, 3),
            display_name: getVal(r, 4),
            identity_type: getVal(r, 5, '潛在客戶'),
            usage_identity: getVal(r, 6, '消費者'),
            gender: getVal(r, 7, '未填'),
            nationality: getVal(r, 12, '中華民國'),
            current_residence: getVal(r, 15),
            phone: getVal(r, 16),
            avatar_url: getVal(r, 27)
        })).filter(p => p.person_id);

        // 解析夥伴主檔 (供負責夥伴解析與 Select2 使用)
        partnerMasterList = partnerRows.map(r => ({
            partner_id: getVal(r, 0),
            person_id: getVal(r, 1),
            member_no: getVal(r, 2)
        })).filter(p => p.partner_id);

        populateFilterDropdowns();
        populateModalSelects();
        renderAllViews();
    } catch (err) {
        console.error('讀取跟進談話資料失敗:', err);
        AppToast.error('讀取跟進談話失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

// ============================================================================
// 4. 下拉選單與工具函式
// ============================================================================
function populateFilterDropdowns() {
    // 當時階段篩選（Schema 預設 + 現有資料不重複彙整）
    const stageSet = new Set(['夥伴', '夥伴_其他', '客戶', '潛在對象', '觀察對象', '已拒絕', '無回應']);
    followLogsList.forEach(item => {
        if (item.stage_snapshot) stageSet.add(item.stage_snapshot);
    });
    const $stageFilter = $('#filterStage');
    const prevStage = $stageFilter.val() || 'ALL';
    $stageFilter.empty().append('<option value="ALL">全部階段</option>');
    Array.from(stageSet).forEach(s => {
        $stageFilter.append(`<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`);
    });
    if ($stageFilter.find(`option[value="${CSS.escape(prevStage)}"]`).length) {
        $stageFilter.val(prevStage);
    }

    // 談話主題篩選（純從現有資料動態萃取，對應「一般說明」自由輸入）
    const topicSet = new Set();
    followLogsList.forEach(item => {
        if (item.topic_type) topicSet.add(item.topic_type);
    });
    const $topicFilter = $('#filterTopicType');
    const prevTopic = $topicFilter.val() || 'ALL';
    $topicFilter.empty().append('<option value="ALL">全部主題</option>');
    Array.from(topicSet).forEach(t => {
        $topicFilter.append(`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`);
    });
    if ($topicFilter.find(`option[value="${CSS.escape(prevTopic)}"]`).length) {
        $topicFilter.val(prevTopic);
    }

    // 負責夥伴篩選
    const $ownerFilter = $('#filterOwnerPartner');
    const prevOwner = $ownerFilter.val() || 'ALL';
    $ownerFilter.empty().append('<option value="ALL">全部夥伴</option>');
    const ownerIds = Array.from(new Set(followLogsList.map(x => x.owner_partner_id).filter(Boolean)));
    ownerIds.forEach(ptnId => {
        const label = resolvePartnerDisplay(ptnId);
        $ownerFilter.append(`<option value="${escapeHtml(ptnId)}">${escapeHtml(label)}</option>`);
    });
    if ($ownerFilter.find(`option[value="${CSS.escape(prevOwner)}"]`).length) {
        $ownerFilter.val(prevOwner);
    }
}

function populateModalSelects() {
    if (typeof UISelectOptions !== 'undefined') {
        UISelectOptions.person.populate({
            target: '#formPersonId',
            persons: personMasterList,
            displayMode: 2,
            placeholder: '-- 請選擇跟進對象 --',
            dropdownParent: '#modalFollowupEdit',
            searchable: true
        });
        UISelectOptions.partner.populate({
            target: '#formOwnerPartnerId',
            partners: partnerMasterList,
            persons: personMasterList,
            displayMode: 2,
            placeholder: '-- 請選擇負責夥伴 --',
            dropdownParent: '#modalFollowupEdit',
            searchable: true
        });
    }
}

function resolvePersonDisplay(personId) {
    if (!personId) return '未指定對象';
    if (typeof EntityResolver !== 'undefined' && typeof EntityResolver.person === 'function') {
        return EntityResolver.person(personId, personMasterList, 1);
    }
    const p = personMasterList.find(x => x.person_id === personId);
    return p ? (p.display_name || p.name_zh || p.name_en || p.preferred_name || personId) : personId;
}

function resolvePartnerDisplay(partnerId) {
    if (!partnerId) return '未指派';
    if (typeof EntityResolver !== 'undefined' && typeof EntityResolver.partner === 'function') {
        return EntityResolver.partner(partnerId, partnerMasterList, personMasterList, 1);
    }
    const ptn = partnerMasterList.find(x => x.partner_id === partnerId);
    if (!ptn) return partnerId;
    return resolvePersonDisplay(ptn.person_id);
}

function getTodayIso() {
    return AppDate.now('date').replace(/\//g, '-');
}

function normalizeIsoDate(dateVal) {
    const input = AppDate.toInput(dateVal);
    if (input) return input;
    const raw = String(dateVal || '').trim();
    if (/^\d{4}[\/\-]\d{1,2}$/.test(raw)) {
        const [y, m] = raw.split(/[\/\-]/);
        return `${y}-${m.padStart(2, '0')}`;
    }
    return '';
}

function getScheduleStatus(nextFollowDate) {
    const iso = normalizeIsoDate(nextFollowDate);
    if (!iso) return 'NONE';
    const today = getTodayIso();
    return iso < today ? 'OVERDUE' : 'UPCOMING';
}

function generateNextFollowLogId() {
    const prefix = 'LOG-';
    let maxSeq = 0;
    followLogsList.forEach(item => {
        const id = String(item.log_id || '').trim().toUpperCase();
        if (id.startsWith(prefix)) {
            const seq = parseInt(id.slice(prefix.length), 10);
            if (!Number.isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
    });
    return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

function getMarketBadge(market) {
    const m = String(market || '').trim().toUpperCase();
    if (m === 'MY') return '<span class="badge badge-accent-subtle">MY 馬來西亞</span>';
    return '<span class="badge badge-info-subtle">TW 台灣</span>';
}

function getStageBadge(stage) {
    const s = String(stage || '').trim();
    let cls = 'badge-secondary-subtle';
    if (s.includes('夥伴_其他')) cls = 'badge-accent-subtle';
    else if (s.includes('夥伴') || s.includes('團隊成員')) cls = 'badge-primary-subtle';
    else if (s.includes('已拒絕')) cls = 'badge-danger-subtle';
    else if (s.includes('無回應')) cls = 'badge-warning-subtle';
    else if (s.includes('潛在')) cls = 'badge-info-subtle';
    else if (s.includes('客戶')) cls = 'badge-success-subtle';
    else if (s.includes('觀察')) cls = 'badge-secondary-subtle';
    return `<span class="badge ${cls}">${escapeHtml(s || '未設定')}</span>`;
}

function getContactModeBadge(mode) {
    if (mode === '線下') {
        return '<span class="badge badge-warning-subtle"><i class="fa-solid fa-handshake me-1"></i>線下</span>';
    }
    return '<span class="badge badge-info-subtle"><i class="fa-solid fa-wifi me-1"></i>線上</span>';
}

function getScheduleBadge(nextDate) {
    const status = getScheduleStatus(nextDate);
    if (status === 'NONE') return '<span class="text-muted small">無排程</span>';
    const disp = AppDate.toDisplay(nextDate, '-');
    if (status === 'OVERDUE') {
        return `<span class="badge badge-danger-subtle"><i class="fa-solid fa-triangle-exclamation me-1"></i>逾期 ${escapeHtml(disp)}</span>`;
    }
    return `<span class="badge badge-warning-subtle"><i class="fa-regular fa-clock me-1"></i>${escapeHtml(disp)}</span>`;
}

// ============================================================================
// 5. 篩選與 HUD 計算
// ============================================================================
function getFilteredFollowLogs() {
    const market = $('#filterMarket').val() || 'ALL';
    const stage = $('#filterStage').val() || 'ALL';
    const mode = $('#filterContactMode').val() || 'ALL';
    const topic = $('#filterTopicType').val() || 'ALL';
    const owner = $('#filterOwnerPartner').val() || 'ALL';
    const sched = $('#filterScheduleStatus').val() || 'ALL';
    const kw = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return followLogsList
        .filter(item => {
            if (presetPersonId && item.person_id !== presetPersonId) return false;
            if (market !== 'ALL' && item.market_code !== market) return false;
            if (stage !== 'ALL' && item.stage_snapshot !== stage) return false;
            if (mode !== 'ALL' && item.contact_mode !== mode) return false;
            if (topic !== 'ALL' && item.topic_type !== topic) return false;
            if (owner !== 'ALL' && item.owner_partner_id !== owner) return false;
            if (sched !== 'ALL' && getScheduleStatus(item.next_follow_date) !== sched) return false;

            if (kw) {
                const personName = resolvePersonDisplay(item.person_id).toLowerCase();
                const ownerName = resolvePartnerDisplay(item.owner_partner_id).toLowerCase();
                const haystack = [
                    item.log_id,
                    item.person_id,
                    personName,
                    ownerName,
                    item.channel_or_location,
                    item.topic_type,
                    item.summary,
                    item.samples_given,
                    item.next_action_plan
                ].join(' ').toLowerCase();
                if (!haystack.includes(kw)) return false;
            }
            return true;
        })
        .sort((a, b) => {
            const da = normalizeIsoDate(a.follow_date) || '';
            const db = normalizeIsoDate(b.follow_date) || '';
            if (db !== da) return db.localeCompare(da);
            return (b.log_id || '').localeCompare(a.log_id || '');
        });
}

function updateHudStats() {
    const monthPrefix = getTodayIso().slice(0, 7);
    let monthCount = 0;
    let upcomingCount = 0;
    let overdueCount = 0;
    let twCount = 0;
    let myCount = 0;

    followLogsList.forEach(item => {
        const fIso = normalizeIsoDate(item.follow_date);
        if (fIso && fIso.startsWith(monthPrefix)) monthCount++;

        const sStatus = getScheduleStatus(item.next_follow_date);
        if (sStatus === 'UPCOMING') upcomingCount++;
        else if (sStatus === 'OVERDUE') overdueCount++;

        if ((item.market_code || '').toUpperCase() === 'MY') myCount++;
        else twCount++;
    });

    $('#hudTotalLogs').text(followLogsList.length.toLocaleString());
    $('#hudMonthLogs').text(monthCount.toLocaleString());
    $('#hudUpcomingLogs').text(upcomingCount.toLocaleString());
    $('#hudOverdueLogs').text(overdueCount.toLocaleString());
    $('#hudTwLogs').text(twCount.toLocaleString());
    $('#hudMyLogs').text(myCount.toLocaleString());
}

// ============================================================================
// 6. 視圖渲染 (時間軸卡片 / DataTable / 圖表)
// ============================================================================
function renderAllViews() {
    updateHudStats();
    const list = getFilteredFollowLogs();

    const $banner = $('#activePersonFilterBanner');
    if (presetPersonId) {
        const pName = resolvePersonDisplay(presetPersonId);
        $banner.removeClass('d-none').html(
            `已鎖定對象：<strong class="text-info">${escapeHtml(pName)}</strong> <button type="button" class="btn btn-link btn-sm p-0 ms-1 text-warning" onclick="clearPresetPersonFilter()">顯示全部</button>`
        );
    } else {
        $banner.addClass('d-none').empty();
    }

    renderCardsView(list);
    if (dataTableFollowups || $('#containerTableView').hasClass('active')) {
        renderDataTableView(list);
    }
    if ($('#containerChartsView').hasClass('active')) {
        renderChartsView(list);
    }
    if (filterDockController) filterDockController.refresh();
}

function clearPresetPersonFilter() {
    presetPersonId = '';
    renderAllViews();
}

function renderCardsView(list) {
    $('#followupCardsCount').text(list.length.toLocaleString());
    const $grid = $('#followupCardsGrid');
    $grid.empty();

    if (list.length === 0) {
        $grid.html(`
            <div class="col-12 text-center text-muted py-5">
                <i class="fa-solid fa-comment-dots fa-2x mb-2 opacity-50"></i>
                <div>目前沒有符合篩選條件的跟進談話紀錄</div>
            </div>
        `);
        return;
    }

    list.forEach(item => {
        const personName = resolvePersonDisplay(item.person_id);
        const ownerName = resolvePartnerDisplay(item.owner_partner_id);
        const followDateDisp = AppDate.toDisplay(item.follow_date, '未填日期');

        $grid.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <article class="followup-card">
                    <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                        <div class="d-flex flex-wrap gap-1">
                            ${getMarketBadge(item.market_code)}
                            ${getStageBadge(item.stage_snapshot)}
                            ${getContactModeBadge(item.contact_mode)}
                        </div>
                        <span class="small text-secondary">${escapeHtml(followDateDisp)}</span>
                    </div>

                    <div class="d-flex justify-content-between align-items-baseline gap-2 mb-2">
                        <h5 class="fw-bold text-white mb-0 text-truncate">${escapeHtml(personName)}</h5>
                        <span class="badge badge-secondary-subtle">${escapeHtml(item.topic_type || '未分類')}</span>
                    </div>

                    <div class="small text-secondary mb-2">
                        <i class="fa-solid fa-location-dot text-info me-1"></i>${escapeHtml(item.channel_or_location || '未填管道／地點')}
                        <span class="mx-1">·</span>
                        <span class="text-key text-muted">${escapeHtml(item.log_id)}</span>
                    </div>

                    <div class="followup-summary-box mb-2">${escapeHtml(item.summary || '（無談話摘要）')}</div>

                    ${item.samples_given ? `
                        <div class="small text-success mb-1">
                            <i class="fa-solid fa-box-open me-1"></i>試用體驗：${escapeHtml(item.samples_given)}
                        </div>
                    ` : ''}

                    <div class="small mb-3 mt-auto pt-1">
                        <div class="d-flex flex-wrap align-items-center gap-2">
                            ${getScheduleBadge(item.next_follow_date)}
                            ${item.next_action_plan ? `<span class="text-info text-truncate">${escapeHtml(item.next_action_plan)}</span>` : ''}
                        </div>
                    </div>

                    <div class="d-flex justify-content-between align-items-center pt-2 border-top border-primary border-opacity-25">
                        <span class="small text-secondary"><i class="fa-solid fa-user-tie me-1"></i>${escapeHtml(ownerName)}</span>
                        <div class="d-flex align-items-center gap-1">
                            <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="檢視詳情" onclick="openFollowupDetailModal('${escapeHtml(item.log_id)}')">
                                <i class="fa-solid fa-magnifying-glass"></i>
                            </button>
                            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openFollowupModalForEdit('${escapeHtml(item.log_id)}')">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteFollowupRecord('${escapeHtml(item.log_id)}')">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </div>
                </article>
            </div>
        `);
    });
}

function renderDataTableView(list) {
    const formatted = list.map(item => ({
        date_id: `
            <div class="text-light">${escapeHtml(AppDate.toDisplay(item.follow_date, '-'))}</div>
            <div class="small text-key text-secondary">${escapeHtml(item.log_id)}</div>
        `,
        person: `
            <div class="fw-bold text-white">${escapeHtml(resolvePersonDisplay(item.person_id))}</div>
            <div class="small text-key text-secondary">${escapeHtml(item.person_id)}</div>
        `,
        market_stage: `
            <div class="d-flex flex-wrap gap-1">
                ${getMarketBadge(item.market_code)}
                ${getStageBadge(item.stage_snapshot)}
            </div>
        `,
        channel_topic: `
            <div class="d-flex align-items-center gap-1 mb-1">
                ${getContactModeBadge(item.contact_mode)}
                <span class="badge badge-secondary-subtle">${escapeHtml(item.topic_type || '-')}</span>
            </div>
            <div class="small text-secondary">${escapeHtml(item.channel_or_location || '-')}</div>
        `,
        summary: `
            <div class="small text-light cell-wrap">${escapeHtml(item.summary || '-')}</div>
            ${item.samples_given ? `<div class="small text-success mt-1 cell-wrap"><i class="fa-solid fa-box-open me-1"></i>${escapeHtml(item.samples_given)}</div>` : ''}
        `,
        next_plan: `
            <div>${getScheduleBadge(item.next_follow_date)}</div>
            <div class="small text-info mt-1 cell-wrap">${escapeHtml(item.next_action_plan || '')}</div>
        `,
        owner: `<span class="small text-secondary">${escapeHtml(resolvePartnerDisplay(item.owner_partner_id))}</span>`,
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="檢視詳情" onclick="openFollowupDetailModal('${escapeHtml(item.log_id)}')"><i class="fa-solid fa-magnifying-glass"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openFollowupModalForEdit('${escapeHtml(item.log_id)}')"><i class="fa-solid fa-pen"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteFollowupRecord('${escapeHtml(item.log_id)}')"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    }));

    if (dataTableFollowups) {
        dataTableFollowups.clear().rows.add(formatted).draw();
    } else {
        dataTableFollowups = $('#tableFollowups').DataTable({
            data: formatted,
            autoWidth: false,
            columns: [
                { data: 'date_id', width: '130px' },
                { data: 'person', width: '125px' },
                { data: 'market_stage', width: '125px' },
                { data: 'channel_topic', width: '160px' },
                { data: 'summary', width: '250px' },
                { data: 'next_plan', width: '200px' },
                { data: 'owner', width: '105px' },
                { data: 'actions', className: 'text-end', width: '125px', orderable: false }
            ]
        });
    }
}

function renderChartsView(filteredDataset = null) {
    if (typeof AppChart === 'undefined') return;
    const dataset = filteredDataset || getFilteredFollowLogs();

    const buildCountMap = (key, defaultKeys = []) => {
        const map = {};
        defaultKeys.forEach(k => { map[k] = 0; });
        dataset.forEach(item => {
            const val = (item[key] && String(item[key]).trim() !== '') ? String(item[key]).trim() : '未設定';
            map[val] = (map[val] || 0) + 1;
        });
        return map;
    };

    const stageMap = buildCountMap('stage_snapshot');
    AppChart.render('chartStageSnapshot', AppChart.createDoughnut({
        labels: Object.keys(stageMap),
        data: Object.values(stageMap),
        colors: ['#8b5cf6', '#10b981', '#38bdf8', '#f59e0b', '#ec4899', '#f43f5e', '#64748b'],
        unit: '筆',
        centerKpi: { label: '總紀錄', value: dataset.length.toLocaleString() }
    }));

    const modeMap = buildCountMap('contact_mode', ['線上', '線下']);
    AppChart.render('chartContactMode', AppChart.createDoughnut({
        labels: Object.keys(modeMap),
        data: Object.values(modeMap),
        colors: ['#38bdf8', '#f59e0b'],
        unit: '筆'
    }));

    const marketMap = buildCountMap('market_code', ['TW', 'MY']);
    AppChart.render('chartMarketCode', AppChart.createDoughnut({
        labels: Object.keys(marketMap),
        data: Object.values(marketMap),
        colors: ['#10b981', '#ec4899'],
        unit: '筆'
    }));

    const topicMap = buildCountMap('topic_type');
    AppChart.render('chartTopicType', AppChart.createDoughnut({
        labels: Object.keys(topicMap),
        data: Object.values(topicMap),
        colors: ['#8b5cf6', '#38bdf8', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#64748b'],
        unit: '筆'
    }));
}

// ============================================================================
// 7. 新增 / 編輯 / 檢視 / 刪除 (CRUD)
// ============================================================================
function openFollowupModalForCreate(prefillPersonId = '') {
    $('#formMode').val('CREATE');
    $('#modalFollowupEditModalLabel').html('<i class="fa-solid fa-comment-medical text-primary me-2"></i>新增跟進談話');

    const todayIso = getTodayIso();
    $('#formFollowDate').val(todayIso);
    $('#formLogId').val(generateNextFollowLogId(todayIso));
    $('#formMarketCode').val('TW');
    $('#formStageSnapshot').val('觀察對象');
    $('#formContactMode').val('線上');
    $('#formChannelOrLocation').val('');
    $('#formTopicType').val('日常聊天');
    $('#formSummary').val('');
    $('#formSamplesGiven').val('');
    $('#formNextFollowDate').val('');
    $('#formNextActionPlan').val('');

    const targetPerson = prefillPersonId || presetPersonId || '';
    $('#formPersonId').val(targetPerson).trigger('change');
    $('#formOwnerPartnerId').val('').trigger('change');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalFollowupEdit')).show();
}

function openFollowupModalForEdit(logId) {
    const item = followLogsList.find(x => x.log_id === logId);
    if (!item) {
        AppToast.warning(`找不到跟進紀錄【${logId}】`);
        return;
    }

    $('#formMode').val('UPDATE');
    $('#modalFollowupEditModalLabel').html('<i class="fa-solid fa-pen text-primary me-2"></i>編輯跟進談話');

    $('#formLogId').val(item.log_id);
    $('#formFollowDate').val(normalizeIsoDate(item.follow_date));
    $('#formMarketCode').val(item.market_code || 'TW');
    $('#formStageSnapshot').val(item.stage_snapshot || '觀察對象');
    $('#formContactMode').val(item.contact_mode || '線上');
    $('#formChannelOrLocation').val(item.channel_or_location || '');
    $('#formTopicType').val(item.topic_type || '日常聊天');
    $('#formSummary').val(item.summary || '');
    $('#formSamplesGiven').val(item.samples_given || '');
    $('#formNextFollowDate').val(normalizeIsoDate(item.next_follow_date));
    $('#formNextActionPlan').val(item.next_action_plan || '');

    $('#formPersonId').val(item.person_id || '').trigger('change');
    $('#formOwnerPartnerId').val(item.owner_partner_id || '').trigger('change');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalFollowupEdit')).show();
}

function openFollowupDetailModal(logId) {
    const item = followLogsList.find(x => x.log_id === logId);
    if (!item) {
        AppToast.warning(`找不到跟進紀錄【${logId}】`);
        return;
    }

    $('#viewLogId').text(item.log_id);
    $('#viewPersonName').text(resolvePersonDisplay(item.person_id));
    $('#viewPersonMeta').text(`人員編號：${item.person_id || '-'}`);
    $('#viewBadges').html(`
        ${getMarketBadge(item.market_code)}
        ${getStageBadge(item.stage_snapshot)}
        ${getContactModeBadge(item.contact_mode)}
        <span class="badge badge-secondary-subtle">${escapeHtml(item.topic_type || '未分類')}</span>
    `);
    $('#viewFollowDate').text(AppDate.toDisplay(item.follow_date, '-'));
    $('#viewChannel').text(item.channel_or_location || '-');
    $('#viewOwnerPartner').text(resolvePartnerDisplay(item.owner_partner_id));
    $('#viewSummary').text(item.summary || '（無）');
    $('#viewSamples').text(item.samples_given || '（無）');
    $('#viewNextDate').text(item.next_follow_date ? `預計日期：${AppDate.toDisplay(item.next_follow_date, '-')}` : '無指定下次跟進日');
    $('#viewNextPlan').text(item.next_action_plan || '（無待辦計畫）');

    $('#viewCreatedMeta').text(`${item.created_by || '-'} @ ${item.created_at || '-'}`);
    $('#viewModifiedMeta').text(`${item.modified_by || '-'} @ ${item.modified_at || '-'}`);

    const detailModalEl = document.getElementById('modalFollowupDetail');
    const detailModal = bootstrap.Modal.getOrCreateInstance(detailModalEl);

    $('#btnDetailEdit').off('click').on('click', function () {
        detailModal.hide();
        openFollowupModalForEdit(item.log_id);
    });
    $('#btnDetailFollowupAgain').off('click').on('click', function () {
        detailModal.hide();
        openFollowupModalForCreate(item.person_id);
    });
    $('#btnDetailDelete').off('click').on('click', function () {
        detailModal.hide();
        deleteFollowupRecord(item.log_id);
    });

    detailModal.show();
}

async function saveFollowupRecord() {
    const mode = $('#formMode').val();
    const personId = ($('#formPersonId').val() || '').trim();
    const followDateRaw = ($('#formFollowDate').val() || '').trim();
    const ownerPartnerId = ($('#formOwnerPartnerId').val() || '').trim();
    const summary = ($('#formSummary').val() || '').trim();

    if (!personId) {
        AppToast.warning('請選擇「跟進對象」！');
        return;
    }
    if (!followDateRaw) {
        AppToast.warning('請填寫「跟進日期」！');
        return;
    }
    if (!ownerPartnerId) {
        AppToast.warning('請選擇「負責夥伴」！');
        return;
    }
    if (!summary) {
        AppToast.warning('請填寫「談話重點摘要」！');
        return;
    }

    const logId = mode === 'CREATE'
        ? (generateNextFollowLogId(followDateRaw))
        : ($('#formLogId').val() || '').trim();

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = followLogsList.find(x => x.log_id === logId);

    const createdBy = (mode === 'UPDATE' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'UPDATE' && existing) ? (existing.created_at || nowStr) : nowStr;

    const record = {
        log_id: logId,
        person_id: personId,
        market_code: $('#formMarketCode').val() || 'TW',
        stage_snapshot: $('#formStageSnapshot').val() || '觀察對象',
        follow_date: AppDate.toSheet(followDateRaw),
        contact_mode: $('#formContactMode').val() || '線上',
        channel_or_location: $('#formChannelOrLocation').val().trim(),
        topic_type: $('#formTopicType').val() || '日常聊天',
        summary: summary,
        samples_given: $('#formSamplesGiven').val().trim(),
        next_follow_date: AppDate.toSheet($('#formNextFollowDate').val().trim()),
        next_action_plan: $('#formNextActionPlan').val().trim(),
        owner_partner_id: ownerPartnerId,
        created_by: createdBy,
        created_at: createdAt,
        modified_by: currentUser,
        modified_at: nowStr
    };

    // 嚴格對齊 01_人員 -> 跟進談話 17 欄順序
    const rowArray = [
        record.log_id,
        record.person_id,
        record.market_code,
        record.stage_snapshot,
        record.follow_date,
        record.contact_mode,
        record.channel_or_location,
        record.topic_type,
        record.summary,
        record.samples_given,
        record.next_follow_date,
        record.next_action_plan,
        record.owner_partner_id,
        record.created_by,
        record.created_at,
        record.modified_by,
        record.modified_at
    ];

    try {
        AppLoading.show('<i class="fa-solid fa-floppy-disk text-primary me-1"></i>正在寫入跟進談話紀錄...', '儲存中...');
        const silentOpt = { silent: true };

        if (mode === 'CREATE') {
            await SheetAdapter.createRow(SHEET_NAMES.FOLLOW_LOGS, logId, rowArray, GAS_DEPLOY_ID.PSN, silentOpt);
            followLogsList.unshift(record);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.FOLLOW_LOGS, logId, rowArray, GAS_DEPLOY_ID.PSN, silentOpt);
            const idx = followLogsList.findIndex(x => x.log_id === logId);
            if (idx >= 0) followLogsList[idx] = record;
            else followLogsList.unshift(record);
        }

        bootstrap.Modal.getInstance(document.getElementById('modalFollowupEdit'))?.hide();
        populateFilterDropdowns();
        renderAllViews();
        AppToast.success(`跟進談話【${logId}】已成功儲存！`);
    } catch (err) {
        console.error('儲存跟進談話失敗:', err);
        AppToast.error('儲存跟進談話失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

function deleteFollowupRecord(logId) {
    const item = followLogsList.find(x => x.log_id === logId);
    if (!item) return;

    const personName = resolvePersonDisplay(item.person_id);
    AppDialog.confirm(
        `確定要刪除對象【${escapeHtml(personName)}】的跟進談話紀錄（<span>${escapeHtml(logId)}</span>）嗎？`,
        async function () {
            AppLoading.show('<i class="fa-solid fa-spinner fa-spin text-danger me-1"></i>正在刪除跟進紀錄...', '雲端同步處理');
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.FOLLOW_LOGS, logId, GAS_DEPLOY_ID.PSN, { silent: true });
                followLogsList = followLogsList.filter(x => x.log_id !== logId);
                populateFilterDropdowns();
                renderAllViews();
                AppToast.success(`跟進紀錄【${logId}】已刪除！`);
            } catch (err) {
                console.error('刪除跟進談話失敗:', err);
                AppToast.error('刪除失敗：' + err.message);
            } finally {
                AppLoading.hide();
            }
        }
    );
}

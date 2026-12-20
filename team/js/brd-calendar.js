/**
 * ============================================================================
 * 榮祥團隊版 - 團隊行事曆模組 (brd-calendar.js)
 * 對應資料表：07_資源 -> 活動講座 (RES_EVENTS, 22 欄)
 * 輔助連動：07_系統 -> 業績日曆 (透過 AppDate.getPerfCalendar)
 * ============================================================================
 */

// ============================================================================
// 1. Google 試算表設定與核心常數
// ============================================================================
const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.RES)
    ? APP_CONFIG.SHEETS.RES
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';

const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.RES?.EVENTS)
    ? APP_CONFIG.SHEET_NAMES.RES.EVENTS
    : '活動講座';

const ICAL_PUBLIC_URL = 'https://calendar.google.com/calendar/ical/f05b8ad09d9bf34cfe63c78b6d4b57f677036de772c76c59a41d440f1668dbb8%40group.calendar.google.com/public/basic.ics';

const EVENT_TYPE_META = {
    ONLINE_MEET: { label: '線上講座', icon: 'fa-video', badgeClass: 'badge-info-subtle', cardClass: 'is-online', calClass: 'badge-info-subtle' },
    OFFLINE_OP:  { label: '實體招商', icon: 'fa-briefcase', badgeClass: 'badge-primary-subtle', cardClass: 'is-offline', calClass: 'badge-primary-subtle' },
    RALLY:       { label: '表揚大會', icon: 'fa-crown', badgeClass: 'badge-accent-subtle', cardClass: 'is-rally', calClass: 'badge-accent-subtle' },
    TRAINING:    { label: '領袖內訓', icon: 'fa-graduation-cap', badgeClass: 'badge-warning-subtle', cardClass: 'is-training', calClass: 'badge-warning-subtle' }
};

const RANK_META = {
    MEM: { label: '全員開放', badgeClass: 'badge-gray-subtle' },
    MGR: { label: '主任以上', badgeClass: 'badge-info-subtle' },
    DIR: { label: '總監以上', badgeClass: 'badge-warning-subtle' },
    DIA: { label: '藍鑽限定', badgeClass: 'badge-danger-subtle' }
};

const STATUS_META = {
    UPCOMING: { label: '即將舉行', badgeClass: 'badge-primary-subtle' },
    ONGOING:  { label: '進行中',   badgeClass: 'badge-success-subtle' },
    ENDED:    { label: '已結束',   badgeClass: 'badge-muted-subtle' }
};

// ============================================================================
// 2. 系統狀態管理 (State Management)
// ============================================================================
let eventsList = [];
let dataTableEvents = null;
let distributionChart = null;
let tempCopyText = '';
let userMarketRegion = 'TW';

const nowInit = new Date();
let calendarCursor = {
    year: nowInit.getFullYear(),
    month: nowInit.getMonth() // 0-indexed
};

// ============================================================================
// 3. 系統生命週期與事件初始化
// ============================================================================
window.addEventListener('AppReady', async function () {
    await resolveUserMarketRegion();
    bindUIEvents();
    initCalendarThemeToggle();
    await fetchGoogleSheetsData();
});

async function resolveUserMarketRegion() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return 'TW';
        const session = JSON.parse(raw);
        const directRegion = String(session.region_code || session.region || session.market || '').toUpperCase().trim();
        if (directRegion === 'TW' || directRegion === 'MY') {
            userMarketRegion = directRegion;
            return userMarketRegion;
        }
        const partnerId = String(session.partner_id || '').trim();
        const orgSheetId = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.ORG) ? APP_CONFIG.SHEETS.ORG : '';
        const partnersSheet = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.ORG?.PARTNERS) ? APP_CONFIG.SHEET_NAMES.ORG.PARTNERS : '夥伴主檔';
        if (partnerId && orgSheetId && typeof fetchGoogleSheetCsv === 'function') {
            const rows = await fetchGoogleSheetCsv(orgSheetId, partnersSheet).catch(err => { console.warn('[brd-calendar] 雲端資料讀取失敗:', err); return []; });
            const matched = rows.find(r => String(r[0] || '').trim() === partnerId);
            if (matched) {
                const reg = String(matched[1] || '').toUpperCase().trim();
                if (reg === 'TW' || reg === 'MY') {
                    userMarketRegion = reg;
                }
            }
        }
    } catch (e) {}
    return userMarketRegion;
}

window.addEventListener('PerfCalendarReady', function () {
    renderCalendarView();
});

function bindUIEvents() {
    $('.form-filter-control').on('change', function () {
        refreshAllViews();
    });

    $('#filterEventKeyword').on('input', function () {
        refreshAllViews();
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterEventRegion').val('ALL');
        $('#filterEventType').val('ALL');
        $('#filterEventRank').val('ALL');
        $('#filterEventStatus').val('ALL');
        $('#filterEventKeyword').val('');
        refreshAllViews();
    });

    $('#btnManualSync').on('click', async function () {
        const $icon = $(this).find('i');
        $icon.addClass('fa-spin');
        await fetchGoogleSheetsData();
        $icon.removeClass('fa-spin');
        AppToast.success('團隊行事曆已同步最新資料！');
    });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#paneTableView' && dataTableEvents) {
            dataTableEvents.columns.adjust().draw(false);
        } else if (target === '#paneCalendarView') {
            renderCalendarView();
        }
    });

    $('#btnCalPrev').on('click', function () {
        calendarCursor.month -= 1;
        if (calendarCursor.month < 0) {
            calendarCursor.month = 11;
            calendarCursor.year -= 1;
        }
        refreshMonthScopedViews();
    });

    $('#btnCalNext').on('click', function () {
        calendarCursor.month += 1;
        if (calendarCursor.month > 11) {
            calendarCursor.month = 0;
            calendarCursor.year += 1;
        }
        refreshMonthScopedViews();
    });

    $('#btnCalToday').on('click', function () {
        const today = new Date();
        calendarCursor.year = today.getFullYear();
        calendarCursor.month = today.getMonth();
        refreshMonthScopedViews();
    });
}

// ============================================================================
// 4. 資料讀取與解析引擎 (07_資源 -> 活動講座 22 欄)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-info me-1"></i>正在同步團隊行事曆...', '載入中...');

    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
        eventsList = parseEventsTable(rawRows);
        populateDynamicRegionFilter();
        populateDynamicTypeFilter();
        refreshAllViews();
    } catch (err) {
        console.error('讀取團隊行事曆失敗:', err);
        eventsList = [];
        populateDynamicRegionFilter();
        populateDynamicTypeFilter();
        refreshAllViews();
        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('無法載入團隊行事曆資料，請確認網路連線或試算表讀取權限！', {
                title: '連線失敗',
                icon: 'fa-solid fa-circle-exclamation text-danger'
            });
        }
    } finally {
        AppLoading.hide();
    }
}

function parseEventsTable(rawRows) {
    if (!Array.isArray(rawRows)) return [];

    return rawRows
        .map(row => {
            const c = (idx) => String((row && row[idx]) ?? '').trim();
            const evtId = c(0);
            const evtTitle = c(4);
            if (!evtId && !evtTitle) return null;

            const rawStatus = normalizeEventStatus(c(21));
            // 團隊版排除草稿與已取消活動（對應 07_資源_schema: 已取消 / CANCELLED）
            if (rawStatus === 'DRAFT' || rawStatus === 'CANCELLED') return null;

            const rawType = normalizeEventType(c(5));
            const startStr = c(12);
            const endStr = c(13);

            return {
                evt_id: evtId || `EVT-${Date.now()}`,
                evt_region: c(1) || '其他',
                evt_org_name: c(2) || 'UVACO',
                evt_org_title: c(3),
                evt_title: evtTitle || '未命名活動',
                evt_type: rawType,
                evt_host: c(6),
                evt_host_title: c(7),
                evt_speaker: c(8),
                evt_speaker_title: c(9),
                evt_guests: c(10),
                evt_performers: c(11),
                evt_start: startStr,
                evt_end: endStr,
                evt_location: c(14),
                evt_addr: c(15),
                evt_reg_url: c(16),
                evt_max_pax: parseInt(c(17), 10) || 0,
                evt_deadline: c(18),
                evt_cover: c(19),
                evt_min_rank: (c(20) || 'MEM').toUpperCase(),
                evt_status: rawStatus,
                effective_status: resolveEffectiveStatus(rawStatus, startStr, endStr)
            };
        })
        .filter(Boolean)
        .sort((a, b) => parseDateTimeMs(b.evt_start) - parseDateTimeMs(a.evt_start));
}

function normalizeEventType(val) {
    const raw = String(val || '').trim();
    const upper = raw.toUpperCase();
    if (EVENT_TYPE_META[upper]) return upper;
    if (raw.includes('線上')) return 'ONLINE_MEET';
    if (raw.includes('表揚')) return 'RALLY';
    if (raw.includes('訓')) return 'TRAINING';
    if (raw.includes('線下') || raw.includes('聚會') || raw.includes('說明') || raw.includes('招商')) return 'OFFLINE_OP';
    return 'ONLINE_MEET';
}

function normalizeEventStatus(val) {
    const raw = String(val || '').trim();
    const upper = raw.toUpperCase();
    if (['UPCOMING', 'ONGOING', 'ENDED', 'CANCELLED', 'DRAFT'].includes(upper)) return upper;
    if (raw.includes('取消')) return 'CANCELLED';
    if (raw.includes('草稿')) return 'DRAFT';
    if (raw.includes('結束')) return 'ENDED';
    if (raw.includes('進行')) return 'ONGOING';
    return 'UPCOMING';
}

function resolveEffectiveStatus(rawStatus, startStr, endStr) {
    const nowMs = Date.now();
    const startMs = parseDateTimeMs(startStr);
    const endMs = parseDateTimeMs(endStr) || startMs;

    if (endMs > 0 && endMs < nowMs) return 'ENDED';
    if (startMs > 0 && startMs <= nowMs && endMs >= nowMs) return 'ONGOING';
    if (rawStatus === 'ENDED') return 'ENDED';
    return 'UPCOMING';
}

function populateDynamicRegionFilter() {
    const $select = $('#filterEventRegion');
    const currentVal = $select.val() || 'ALL';
    const preferredOrder = ['線上', '台北', '台中', '高雄', '吉隆坡', '其他'];
    const regionSet = new Set();

    eventsList.forEach(item => {
        if (item.evt_region) {
            regionSet.add(item.evt_region);
        }
    });

    const sortedRegions = Array.from(regionSet).sort((a, b) => {
        const idxA = preferredOrder.indexOf(a);
        const idxB = preferredOrder.indexOf(b);
        const weightA = idxA === -1 ? 999 : idxA;
        const weightB = idxB === -1 ? 999 : idxB;
        if (weightA !== weightB) return weightA - weightB;
        return a.localeCompare(b, 'zh-TW');
    });

    $select.empty();
    $select.append('<option value="ALL">全部地區</option>');
    sortedRegions.forEach(r => {
        const label = r === '線上' ? '線上 Meet' : (r === '吉隆坡' ? '吉隆坡 (MY)' : r);
        $select.append(`<option value="${escapeHtml(r)}">${escapeHtml(label)}</option>`);
    });

    $select.val($select.find(`option[value="${CSS.escape(currentVal)}"]`).length ? currentVal : 'ALL');
}

function populateDynamicTypeFilter() {
    const $select = $('#filterEventType');
    const currentVal = $select.val() || 'ALL';
    const preferredOrder = ['ONLINE_MEET', 'OFFLINE_OP', 'RALLY', 'TRAINING'];
    const typeSet = new Set();

    eventsList.forEach(item => {
        if (item.evt_type) {
            typeSet.add(item.evt_type);
        }
    });

    const sortedTypes = Array.from(typeSet).sort((a, b) => {
        const idxA = preferredOrder.indexOf(a);
        const idxB = preferredOrder.indexOf(b);
        const weightA = idxA === -1 ? 999 : idxA;
        const weightB = idxB === -1 ? 999 : idxB;
        return weightA - weightB;
    });

    $select.empty();
    $select.append('<option value="ALL">全部型態</option>');
    sortedTypes.forEach(t => {
        const meta = EVENT_TYPE_META[t];
        const label = meta ? meta.label : t;
        $select.append(`<option value="${escapeHtml(t)}">${escapeHtml(label)}</option>`);
    });

    $select.val($select.find(`option[value="${CSS.escape(currentVal)}"]`).length ? currentVal : 'ALL');
}

// ============================================================================
// 5. 篩選與統一重整引擎
// ============================================================================
function getFilteredEvents() {
    const region = $('#filterEventRegion').val() || 'ALL';
    const type = $('#filterEventType').val() || 'ALL';
    const rank = $('#filterEventRank').val() || 'ALL';
    const status = $('#filterEventStatus').val() || 'ALL';
    const keyword = ($('#filterEventKeyword').val() || '').trim().toLowerCase();

    return eventsList.filter(item => {
        if (region !== 'ALL' && item.evt_region !== region) return false;
        if (type !== 'ALL' && item.evt_type !== type) return false;
        if (rank !== 'ALL' && item.evt_min_rank !== rank) return false;
        if (status !== 'ALL' && item.effective_status !== status) return false;

        if (keyword) {
            const haystack = [
                item.evt_title,
                item.evt_speaker,
                item.evt_host,
                item.evt_performers,
                item.evt_location,
                item.evt_addr,
                item.evt_region
            ].join(' ').toLowerCase();
            if (!haystack.includes(keyword)) return false;
        }
        return true;
    });
}

function getMonthScopedEvents(filtered) {
    const ymPrefix = `${calendarCursor.year}-${String(calendarCursor.month + 1).padStart(2, '0')}`;
    return filtered.filter(item => extractDateOnly(item.evt_start).startsWith(ymPrefix));
}

function refreshAllViews() {
    const filtered = getFilteredEvents();
    const monthEvents = getMonthScopedEvents(filtered);

    updateHudStats();
    renderCalendarView(filtered);
    renderEventCards(filtered);
    renderEventsDataTable(filtered);
    renderDistributionChart(monthEvents);
}

function refreshMonthScopedViews() {
    const filtered = getFilteredEvents();
    const monthEvents = getMonthScopedEvents(filtered);

    renderCalendarView(filtered);
    renderDistributionChart(monthEvents);
}

function updateHudStats() {
    const total = eventsList.length;
    const upcoming = eventsList.filter(e => e.effective_status === 'UPCOMING' || e.effective_status === 'ONGOING').length;
    const online = eventsList.filter(e => e.evt_type === 'ONLINE_MEET').length;
    const offline = eventsList.filter(e => e.evt_type === 'OFFLINE_OP').length;
    const rally = eventsList.filter(e => e.evt_type === 'RALLY').length;
    const ended = eventsList.filter(e => e.effective_status === 'ENDED').length;

    $('#hudTotalEvents').text(total);
    $('#hudUpcomingEvents').text(upcoming);
    $('#hudOnlineEvents').text(online);
    $('#hudOfflineEvents').text(offline);
    $('#hudRallyEvents').text(rally);
    $('#hudEndedEvents').text(ended);
}

// ============================================================================
// 6. 視圖一：月曆排程視圖（整合 AppDate 業績日曆）
// ============================================================================
function renderCalendarView(filteredInput) {
    const filtered = filteredInput || getFilteredEvents();
    const { year, month } = calendarCursor;

    $('#calendarMonthLabel').text(`${year} 年 ${month + 1} 月`);

    const calcMonthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    const perfCal = (window.AppDate && typeof AppDate.getPerfCalendar === 'function')
        ? AppDate.getPerfCalendar(calcMonthStr, userMarketRegion)
        : null;
    const closingDayStr = perfCal ? AppDate.toInput(perfCal.closing_date) : '';
    const suppDayStr = perfCal ? AppDate.toInput(perfCal.supp_date) : '';

    renderPerfCalendarBanner(calcMonthStr, perfCal, closingDayStr, suppDayStr, userMarketRegion);

    const eventsByDate = {};
    filtered.forEach(item => {
        const dStr = extractDateOnly(item.evt_start);
        if (!dStr) return;
        if (!eventsByDate[dStr]) eventsByDate[dStr] = [];
        eventsByDate[dStr].push(item);
    });

    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const gridStartDate = new Date(year, month, 1 - startWeekday);

    const todayStr = formatDateYMD(new Date());
    const cellsHtml = [];

    for (let i = 0; i < 42; i++) {
        const cellDate = new Date(gridStartDate.getFullYear(), gridStartDate.getMonth(), gridStartDate.getDate() + i);
        const dateStr = formatDateYMD(cellDate);
        const isCurrentMonth = cellDate.getMonth() === month;
        const isToday = dateStr === todayStr;

        const dayEvents = eventsByDate[dateStr] || [];
        const eventPillsHtml = dayEvents.map(ev => {
            const typeMeta = EVENT_TYPE_META[ev.evt_type] || EVENT_TYPE_META.ONLINE_MEET;
            const timePart = extractTimeOnly(ev.evt_start);
            const label = timePart ? `${timePart} ${ev.evt_title}` : ev.evt_title;
            return `<button type="button" class="calendar-event-pill ${typeMeta.calClass}" title="${escapeHtml(ev.evt_title)}" onclick="openDetailModal('${escapeHtml(ev.evt_id)}')">${escapeHtml(label)}</button>`;
        }).join('');

        let perfTagHtml = '';
        if (closingDayStr && dateStr === closingDayStr) {
            perfTagHtml += '<div class="calendar-perf-tag badge-success-subtle"><i class="fa-solid fa-flag-checkered me-1"></i>業績結算日</div>';
        }
        if (suppDayStr && dateStr === suppDayStr) {
            perfTagHtml += '<div class="calendar-perf-tag badge-warning-subtle"><i class="fa-solid fa-file-circle-plus me-1"></i>補單截止日</div>';
        }

        cellsHtml.push(`
            <div class="calendar-day-cell ${isCurrentMonth ? '' : 'is-other-month'} ${isToday ? 'is-today' : ''}">
                <div class="calendar-day-header">
                    <span class="fw-bold ${isToday ? 'text-info' : 'text-light'}">${cellDate.getDate()}</span>
                    ${isToday ? '<span class="badge badge-info-subtle" style="font-size:0.65rem;">今天</span>' : ''}
                </div>
                ${perfTagHtml}
                ${eventPillsHtml}
            </div>
        `);
    }

    $('#calendarGridBody').html(cellsHtml.join(''));
}

function renderPerfCalendarBanner(calcMonthStr, perfCal, closingDayStr, suppDayStr, regionCode = 'TW') {
    const $banner = $('#perfCalendarBanner');
    const marketBadge = regionCode === 'MY'
        ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-earth-asia me-1"></i>馬來西亞市場 (MY)</span>'
        : '<span class="badge badge-info-subtle"><i class="fa-solid fa-location-dot me-1"></i>台灣市場 (TW)</span>';

    if (!perfCal || (!closingDayStr && !suppDayStr && !perfCal.holiday_notes)) {
        $banner
            .html(`${marketBadge}<span class="text-warning"><i class="fa-solid fa-triangle-exclamation me-1"></i>尚未設定 ${escapeHtml(calcMonthStr)} 該市場業績日曆，暫以自然月份顯示</span>`)
            .removeClass('d-none');
        return;
    }

    const parts = [
        marketBadge,
        `<span class="fw-bold text-info"><i class="fa-solid fa-calendar-check me-1"></i>${escapeHtml(calcMonthStr)} 業績節奏</span>`
    ];
    if (closingDayStr) {
        parts.push(`<span><i class="fa-solid fa-flag-checkered text-success me-1"></i>結業績日：<strong class="text-light">${escapeHtml(closingDayStr)}</strong></span>`);
    }
    if (suppDayStr) {
        parts.push(`<span><i class="fa-solid fa-file-circle-plus text-warning me-1"></i>補單截止日：<strong class="text-light">${escapeHtml(suppDayStr)}</strong></span>`);
    }
    if (perfCal.holiday_notes) {
        parts.push(`<span class="text-secondary"><i class="fa-solid fa-circle-info me-1"></i>${escapeHtml(perfCal.holiday_notes)}</span>`);
    }

    $banner.html(parts.join('')).removeClass('d-none');
}

// ============================================================================
// 6.5 視圖二：活動卡片總覽
// ============================================================================
function renderEventCards(filtered) {
    const $container = $('#eventCardContainer');
    $container.empty();

    if (!filtered || filtered.length === 0) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel text-center py-5">
                    <i class="fa-solid fa-calendar-xmark text-secondary fs-1 mb-3"></i>
                    <h5 class="text-light">尚無符合條件的活動講座</h5>
                    <p class="text-secondary small mb-0">請調整上方篩選條件或搜尋關鍵字。</p>
                </div>
            </div>
        `);
        return;
    }

    const htmlParts = filtered.map(item => {
        const typeMeta = EVENT_TYPE_META[item.evt_type] || EVENT_TYPE_META.ONLINE_MEET;
        const rankMeta = RANK_META[item.evt_min_rank] || RANK_META.MEM;
        const statusMeta = STATUS_META[item.effective_status] || STATUS_META.UPCOMING;
        const endedClass = item.effective_status === 'ENDED' ? 'is-ended' : '';
        const coverUrl = parseDriveImageUrl(item.evt_cover);
        const isMeet = item.evt_region === '線上';
        const actionHref = isMeet ? (item.evt_addr || item.evt_reg_url) : item.evt_reg_url;

        const coverHtml = coverUrl
            ? `<img src="${escapeHtml(coverUrl)}" class="event-card-cover" alt="${escapeHtml(item.evt_title)}" onerror="handleEventCoverError(this)">`
            : `<i class="fa-solid fa-calendar-days event-cover-placeholder-icon"></i>`;

        return `
            <div class="col-12 col-md-6 col-xl-4">
                <article class="event-card ${typeMeta.cardClass} ${endedClass}">
                    <div class="event-card-cover-wrap">${coverHtml}</div>
                    <div class="p-3 d-flex flex-column flex-grow-1">
                        <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div class="d-flex flex-wrap gap-1">
                                <span class="badge ${typeMeta.badgeClass}"><i class="fa-solid ${typeMeta.icon} me-1"></i>${typeMeta.label}</span>
                                <span class="badge badge-gray-subtle"><i class="fa-solid fa-location-dot me-1"></i>${escapeHtml(item.evt_region)}</span>
                                <span class="badge ${statusMeta.badgeClass}">${statusMeta.label}</span>
                            </div>
                            <button type="button" class="btn btn-sm btn-outline-info py-1 px-2 flex-shrink-0" title="查看詳情與文案" onclick="openDetailModal('${escapeHtml(item.evt_id)}')">
                                <i class="fa-solid fa-magnifying-glass"></i>
                            </button>
                        </div>

                        <h6 class="fw-bold text-light mb-2 line-clamp-2" style="min-height: 2.6rem;">
                            ${escapeHtml(item.evt_title)}
                        </h6>

                        <div class="small text-secondary mb-2">
                            <div class="mb-1">
                                <i class="fa-regular fa-clock text-info me-1"></i>${escapeHtml(formatDateRange(item.evt_start, item.evt_end))}
                            </div>
                            <div class="text-truncate" title="${escapeHtml(item.evt_location || item.evt_addr)}">
                                <i class="fa-solid fa-map-pin text-danger me-1"></i>${escapeHtml(item.evt_location || item.evt_addr || '待公布')}
                            </div>
                        </div>

                        <div class="event-meta-box mb-3 flex-grow-1 small">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-user-tie text-warning me-1"></i>主講：</span>
                                <span class="text-light fw-semibold text-truncate ms-2">${escapeHtml(item.evt_speaker || '主辦導師')}</span>
                            </div>
                            ${item.evt_host ? `
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-microphone text-info me-1"></i>司儀：</span>
                                <span class="text-light text-truncate ms-2">${escapeHtml(item.evt_host)}</span>
                            </div>` : ''}
                            ${item.evt_performers ? `
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-guitar text-accent me-1"></i>藝人：</span>
                                <span class="text-warning fw-semibold text-truncate ms-2">${escapeHtml(item.evt_performers)}</span>
                            </div>` : ''}
                            <div class="d-flex justify-content-between align-items-center pt-1 mt-1 border-top border-secondary border-opacity-25">
                                <span class="text-secondary">參與門檻</span>
                                <span class="badge ${rankMeta.badgeClass}">${rankMeta.label}</span>
                            </div>
                        </div>

                        <div class="d-flex gap-2">
                            <button type="button" class="btn btn-outline-info btn-sm flex-grow-1" onclick="copyInvitationText('${escapeHtml(item.evt_id)}')">
                                <i class="fa-regular fa-copy me-1"></i>複製邀請文案
                            </button>
                            ${actionHref ? `
                                <a href="${escapeHtml(actionHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
                                    <i class="fa-solid ${isMeet ? 'fa-video' : 'fa-ticket'} me-1"></i>${isMeet ? '進房' : '報名'}
                                </a>
                            ` : ''}
                        </div>
                    </div>
                </article>
            </div>
        `;
    });

    $container.html(htmlParts.join(''));
}

// ============================================================================
// 7. 視圖三：清單 (DataTables)
// ============================================================================
function renderEventsDataTable(filtered) {
    if (!$.fn.dataTable) return;

    const tableRows = filtered.map(item => {
        const typeMeta = EVENT_TYPE_META[item.evt_type] || EVENT_TYPE_META.ONLINE_MEET;
        const rankMeta = RANK_META[item.evt_min_rank] || RANK_META.MEM;
        const statusMeta = STATUS_META[item.effective_status] || STATUS_META.UPCOMING;

        return [
            `<span class="small text-nowrap">${escapeHtml(formatDateRange(item.evt_start, item.evt_end))}</span>`,
            escapeHtml(item.evt_region),
            `<span class="badge ${typeMeta.badgeClass}">${typeMeta.label}</span>`,
            `<div class="fw-semibold text-light cell-wrap">${escapeHtml(item.evt_title)}</div>`,
            escapeHtml(item.evt_speaker || '-'),
            `<div class="small text-secondary cell-wrap">${escapeHtml(item.evt_location || item.evt_addr || '-')}</div>`,
            `<span class="badge ${rankMeta.badgeClass}">${rankMeta.label}</span>`,
            `<span class="badge ${statusMeta.badgeClass}">${statusMeta.label}</span>`,
            `<div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="查看詳情" onclick="openDetailModal('${escapeHtml(item.evt_id)}')">
                    <i class="fa-solid fa-magnifying-glass"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="複製邀請文案" onclick="copyInvitationText('${escapeHtml(item.evt_id)}')">
                    <i class="fa-solid fa-share-nodes"></i>
                </button>
            </div>`
        ];
    });

    if (dataTableEvents) {
        dataTableEvents.clear().rows.add(tableRows).draw(false);
        return;
    }

    dataTableEvents = $('#tableEvents').DataTable({
        data: tableRows,
        autoWidth: false,
        order: [[0, 'desc']],
        columns: [
            { width: '150px' },
            { width: '85px' },
            { width: '110px' },
            { width: '240px' },
            { width: '105px' },
            { width: '210px' },
            { width: '90px' },
            { width: '95px' },
            { width: '115px', orderable: false, className: 'text-end' }
        ]
    });
}

// ============================================================================
// 8. 視圖三：Google 行事曆深色/淺色濾鏡切換
// ============================================================================
function initCalendarThemeToggle() {
    $('#btnToggleTheme').on('click', function () {
        const $wrapper = $('#calendarContainer');
        $wrapper.toggleClass('light-mode');

        if ($wrapper.hasClass('light-mode')) {
            $(this).html('<i class="fa-solid fa-moon me-1"></i>切換深色模式');
        } else {
            $(this).html('<i class="fa-solid fa-circle-half-stroke me-1"></i>切換深/淺模式');
        }
    });
}

// ============================================================================
// 9. 當月活動型態佔比圖表 (Chart.js)
// ============================================================================
function renderDistributionChart(monthEvents) {
    const canvas = document.getElementById('eventDistributionChart');
    if (!canvas || typeof Chart === 'undefined') return;

    const { year, month } = calendarCursor;
    $('#chartMonthBadge').text(`${year} 年 ${month + 1} 月`);

    const counts = {
        ONLINE_MEET: monthEvents.filter(e => e.evt_type === 'ONLINE_MEET').length,
        OFFLINE_OP: monthEvents.filter(e => e.evt_type === 'OFFLINE_OP').length,
        RALLY: monthEvents.filter(e => e.evt_type === 'RALLY').length,
        TRAINING: monthEvents.filter(e => e.evt_type === 'TRAINING').length
    };

    const dataArr = [counts.ONLINE_MEET, counts.OFFLINE_OP, counts.RALLY, counts.TRAINING];
    const hasData = dataArr.some(v => v > 0);

    distributionChart = AppChart.render(canvas, {
        type: 'doughnut',
        data: {
            labels: hasData
                ? ['線上講座', '實體招商', '表揚大會', '領袖內訓']
                : ['本月尚無排程'],
            datasets: [{
                data: hasData ? dataArr : [1],
                backgroundColor: hasData
                    ? ['#38bdf8', '#34d399', '#f472b6', '#facc15']
                    : ['#334155'],
                borderWidth: 2,
                borderColor: '#0f172a'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#cbd5e1',
                        padding: 14,
                        font: { size: 12 }
                    }
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#38bdf8',
                    bodyColor: '#f8fafc',
                    borderColor: '#334155',
                    borderWidth: 1
                }
            },
            cutout: '68%'
        }
    });
}

// ============================================================================
// 10. 詳情彈窗與邀請文案／iCal 複製
// ============================================================================
function buildInvitationText(item) {
    const isMeet = item.evt_region === '線上';
    const locationDisplay = isMeet
        ? `線上視訊 (${item.evt_addr || item.evt_location || '線上會議室'})`
        : `${item.evt_location || ''}${item.evt_addr ? ' (' + item.evt_addr + ')' : ''}`;

    const lines = [
        `🔥【${item.evt_title}】🔥`,
        `📅 時間：${formatDateRange(item.evt_start, item.evt_end)}`,
        `📍 地點：${locationDisplay || '待公布'}`
    ];

    if (item.evt_speaker) {
        lines.push(`🎤 主講：${item.evt_speaker}${item.evt_speaker_title ? ' (' + item.evt_speaker_title + ')' : ''}`);
    }
    if (item.evt_performers) {
        lines.push(`🌟 特邀演出：${item.evt_performers}`);
    }
    if (item.evt_reg_url || item.evt_addr) {
        lines.push(`🎟 報名 / 進房連結：${item.evt_reg_url || item.evt_addr}`);
    }
    lines.push('', '葡眾榮祥團隊 誠摯邀請您共襄盛舉！');
    return lines.join('\n');
}

function openDetailModal(evtId) {
    const item = eventsList.find(e => e.evt_id === evtId);
    if (!item) return;

    tempCopyText = buildInvitationText(item);

    const coverUrl = parseDriveImageUrl(item.evt_cover);
    const detailCoverHtml = coverUrl
        ? `<img src="${escapeHtml(coverUrl)}" class="event-card-cover" alt="活動海報" onerror="handleEventCoverError(this)">`
        : `<i class="fa-solid fa-calendar-days event-cover-placeholder-icon"></i>`;

    const isMeet = item.evt_region === '線上';
    const locationDisplay = isMeet
        ? `線上視訊 (${item.evt_addr || item.evt_location || '線上會議室'})`
        : `${item.evt_location || '-'}${item.evt_addr ? ' (' + item.evt_addr + ')' : ''}`;

    const regTarget = item.evt_reg_url || (isMeet && /^https?:\/\//i.test(item.evt_addr) ? item.evt_addr : '');
    const $regBtn = $('#btnModalRegLink');
    if (regTarget) {
        $regBtn.attr('href', regTarget).removeClass('d-none');
    } else {
        $regBtn.addClass('d-none').attr('href', '#');
    }

    const bodyHtml = `
        <div class="row g-3">
            <div class="col-12 col-md-5">
                <div class="event-card-cover-wrap rounded-3 border border-secondary border-opacity-50 mb-3">${detailCoverHtml}</div>
                <div class="event-meta-box">
                    <div class="mb-2">
                        <div class="text-secondary small">主辦單位</div>
                        <div class="text-light fw-semibold">${escapeHtml(item.evt_org_name || '榮祥團隊')} ${item.evt_org_title ? `<small class="text-secondary">(${escapeHtml(item.evt_org_title)})</small>` : ''}</div>
                    </div>
                    <div class="mb-2">
                        <div class="text-secondary small">席次上限</div>
                        <div class="text-light fw-semibold">${item.evt_max_pax > 0 ? item.evt_max_pax + ' 席' : '不限名額'}</div>
                    </div>
                    <div>
                        <div class="text-secondary small">最低職級門檻</div>
                        <div class="text-light fw-semibold">${escapeHtml((RANK_META[item.evt_min_rank] || RANK_META.MEM).label)} (${escapeHtml(item.evt_min_rank)})</div>
                    </div>
                </div>
            </div>
            <div class="col-12 col-md-7">
                <h5 class="fw-bold text-light mb-3">${escapeHtml(item.evt_title)}</h5>
                <div class="small text-secondary mb-3">
                    <p class="mb-1"><i class="fa-regular fa-clock text-info me-2"></i><strong class="text-light">活動時間：</strong>${escapeHtml(formatDateRange(item.evt_start, item.evt_end))}</p>
                    <p class="mb-1"><i class="fa-solid fa-location-dot text-danger me-2"></i><strong class="text-light">地點 / 房號：</strong>${escapeHtml(locationDisplay)}</p>
                    ${item.evt_speaker ? `<p class="mb-1"><i class="fa-solid fa-chalkboard-user text-success me-2"></i><strong class="text-light">主講人：</strong>${escapeHtml(item.evt_speaker)}${item.evt_speaker_title ? ' (' + escapeHtml(item.evt_speaker_title) + ')' : ''}</p>` : ''}
                    ${item.evt_host ? `<p class="mb-1"><i class="fa-solid fa-microphone text-info me-2"></i><strong class="text-light">司儀主持：</strong>${escapeHtml(item.evt_host)}</p>` : ''}
                    ${item.evt_guests ? `<p class="mb-1"><i class="fa-solid fa-users text-warning me-2"></i><strong class="text-light">特邀嘉賓：</strong>${escapeHtml(item.evt_guests)}</p>` : ''}
                </div>
                <div>
                    <label for="copyTextArea" class="form-label small fw-bold text-light">
                        <i class="fa-solid fa-share-nodes text-info me-1"></i>專屬 LINE / 社群邀約文案：
                    </label>
                    <textarea class="form-control form-control-sm" rows="7" readonly id="copyTextArea">${escapeHtml(tempCopyText)}</textarea>
                </div>
            </div>
        </div>
    `;

    $('#modalDetailModalBody').html(bodyHtml);
    $('#modalEventDetail').modal('show');
}

function executeCopyText() {
    if (!tempCopyText) return;
    navigator.clipboard.writeText(tempCopyText).then(() => {
        AppToast.success('已複製邀請文案至剪貼簿！');
    }).catch(() => {
        AppToast.error('複製失敗，請手動選取文字複製。');
    });
}

function copyInvitationText(evtId) {
    const item = eventsList.find(e => e.evt_id === evtId);
    if (!item) return;
    tempCopyText = buildInvitationText(item);
    executeCopyText();
}

function copyIcalLink() {
    navigator.clipboard.writeText(ICAL_PUBLIC_URL).then(() => {
        AppToast.success('已複製 iCal 訂閱網址！');
    }).catch(() => {
        AppToast.error('複製失敗，請稍後再試。');
    });
}

// ============================================================================
// 11. 輔助工具函式
// ============================================================================
function handleEventCoverError(imgEl) {
    $(imgEl).replaceWith('<i class="fa-solid fa-calendar-days event-cover-placeholder-icon"></i>');
}

function parseDriveImageUrl(url) {
    if (!url || !url.trim()) return '';
    const driveMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return url.trim();
}

function parseDateTimeMs(str) {
    if (!str) return 0;
    const normalized = String(str).trim().replace('T', ' ').replace(/-/g, '/');
    const ms = Date.parse(normalized);
    return isNaN(ms) ? 0 : ms;
}

function extractDateOnly(str) {
    if (!str) return '';
    if (window.AppDate && typeof AppDate.toInput === 'function') {
        const d = AppDate.toInput(str);
        if (d) return d;
    }
    const match = String(str).trim().match(/(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
    if (!match) return '';
    return `${match[1]}-${match[2].padStart(2, '0')}-${match[3].padStart(2, '0')}`;
}

function extractTimeOnly(str) {
    const match = String(str || '').match(/(\d{1,2}:\d{2})/);
    return match ? match[1] : '';
}

function formatDateYMD(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function formatDateRange(startStr, endStr) {
    if (!startStr) return '時間待定';
    if (!endStr) return startStr;
    const startDay = extractDateOnly(startStr);
    const endDay = extractDateOnly(endStr);
    const endTime = extractTimeOnly(endStr);
    if (startDay && startDay === endDay && endTime) {
        return `${startStr} ~ ${endTime}`;
    }
    return `${startStr} ~ ${endStr}`;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

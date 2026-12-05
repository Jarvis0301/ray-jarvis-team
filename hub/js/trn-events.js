/**
 * ============================================================================
 * 榮祥團隊核心版戰情室 - 活動日曆模組 (trn-events.js)
 * 對應資料表：02_培訓 -> 活動講座 (TRN_EVENTS, 22 欄)
 * 輔助連動：07_系統 -> 業績日曆 (透過 AppDate.getPerfCalendar)
 * ============================================================================
 */

// ============================================================================
// 1. Google 試算表設定與核心常數
// ============================================================================
const SPREADSHEET_ID = {
    TRN: APP_CONFIG.SHEETS.TRN
};

const GAS_DEPLOY_ID = {
    TRN: APP_CONFIG.GAS.TRN
};

const SHEET_NAMES = {
    EVENTS: APP_CONFIG.SHEET_NAMES.TRN.EVENTS
};

const DEFAULT_COVER_URL = 'https://images.unsplash.com/photo-1540575467063-178a50c2df87?auto=format&fit=crop&w=800&q=80';

const EVENT_TYPE_META = {
    ONLINE_MEET: { label: '線上講座', icon: 'fa-laptop', badgeClass: 'badge-info-subtle', cardClass: 'is-online', calClass: 'badge-info-subtle' },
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
    UPCOMING:  { label: '即將舉行', badgeClass: 'badge-primary-subtle' },
    ONGOING:   { label: '進行中',   badgeClass: 'badge-success-subtle' },
    ENDED:     { label: '已結束',   badgeClass: 'badge-muted-subtle' },
    DRAFT:     { label: '草稿排程', badgeClass: 'badge-warning-subtle' },
    CANCELLED: { label: '已取消',   badgeClass: 'badge-danger-subtle' }
};

// ============================================================================
// 2. 系統狀態管理 (State Management)
// ============================================================================
let eventsList = [];
let eventsDataTable = null;
let countdownTimer = null;
let activeDetailEventId = null;
let tempCopyText = '';

const nowInit = new Date();
let calendarCursor = {
    year: nowInit.getFullYear(),
    month: nowInit.getMonth() // 0-indexed
};

// ============================================================================
// 3. 系統生命週期與事件初始化
// ============================================================================
window.addEventListener('AppReady', async () => {
    if (typeof SheetAdapter !== 'undefined' && GAS_DEPLOY_ID.TRN) {
        SheetAdapter.init(GAS_DEPLOY_ID.TRN);
    }

    bindUIEvents();
    await fetchGoogleSheetsData();
});

function bindUIEvents() {
    $('.form-filter-control').on('change', function () {
        refreshAllViews();
    });

    $('#filter-event-keyword').on('input', function () {
        refreshAllViews();
    });

    $('#btn-reset-filters').on('click', function () {
        $('#filter-event-region').val('ALL');
        $('#filter-event-type').val('ALL');
        $('#filter-event-rank').val('ALL');
        $('#filter-event-status').val('ALL');
        $('#filter-event-keyword').val('');
        refreshAllViews();
    });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#tab-table-view' && eventsDataTable) {
            eventsDataTable.columns.adjust().draw(false);
        } else if (target === '#tab-calendar-view') {
            renderCalendarView();
        } else if (target === '#tab-stats-view') {
            requestAnimationFrame(() => {
                setTimeout(() => {
                    renderStatsCharts(getFilteredEvents());
                    $(window).trigger('resize');
                }, 60);
            });
        }
    });

    $('#toggleThemeBtn').on('click', function () {
        const $wrapper = $('#calendarContainer');
        $wrapper.toggleClass('light-mode');
        if ($wrapper.hasClass('light-mode')) {
            $(this).html('<i class="fa-solid fa-moon me-1"></i>切換深色模式');
        } else {
            $(this).html('<i class="fa-solid fa-circle-half-stroke me-1"></i>切換深/淺模式');
        }
    });

    $('#btn-cal-prev').on('click', function () {
        calendarCursor.month -= 1;
        if (calendarCursor.month < 0) {
            calendarCursor.month = 11;
            calendarCursor.year -= 1;
        }
        renderCalendarView();
    });

    $('#btn-cal-next').on('click', function () {
        calendarCursor.month += 1;
        if (calendarCursor.month > 11) {
            calendarCursor.month = 0;
            calendarCursor.year += 1;
        }
        renderCalendarView();
    });

    $('#btn-cal-today').on('click', function () {
        const today = new Date();
        calendarCursor.year = today.getFullYear();
        calendarCursor.month = today.getMonth();
        renderCalendarView();
    });

    $('#btn-detail-edit').on('click', function () {
        if (!activeDetailEventId) return;
        const targetId = activeDetailEventId;
        $('#eventDetailModal').modal('hide');
        openEventModalForEdit(targetId);
    });
}

// ============================================================================
// 4. 資料讀取與解析引擎 (02_培訓 -> 活動講座 22 欄)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取活動講座資料庫...', '載入中...');

    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID.TRN, SHEET_NAMES.EVENTS);
        eventsList = parseEventsTable(rawRows);
        populateDynamicRegionFilter();
        refreshAllViews();
    } catch (err) {
        console.error('讀取活動講座失敗:', err);
        AppToast.error('無法讀取雲端活動資料，請檢查試算表權限或網路連線。');
        eventsList = [];
        refreshAllViews();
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

            const rawType = normalizeEventType(c(5));
            const rawStatus = c(21).toUpperCase() || 'UPCOMING';
            const startStr = c(12);
            const endStr = c(13);

            return {
                evt_id: evtId || `EVT-${Date.now()}`,
                evt_region: c(1) || '其他',
                evt_org_name: c(2),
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
    const upper = String(val || '').trim().toUpperCase();
    if (EVENT_TYPE_META[upper]) return upper;
    if (val.includes('線上')) return 'ONLINE_MEET';
    if (val.includes('表揚')) return 'RALLY';
    if (val.includes('訓')) return 'TRAINING';
    if (val.includes('說明') || val.includes('招商')) return 'OFFLINE_OP';
    return 'ONLINE_MEET';
}

function resolveEffectiveStatus(rawStatus, startStr, endStr) {
    if (rawStatus === 'DRAFT' || rawStatus === 'CANCELLED') {
        return rawStatus;
    }
    const nowMs = Date.now();
    const startMs = parseDateTimeMs(startStr);
    const endMs = parseDateTimeMs(endStr) || startMs;

    if (endMs > 0 && endMs < nowMs) return 'ENDED';
    if (startMs > 0 && startMs <= nowMs && endMs >= nowMs) return 'ONGOING';
    if (rawStatus === 'ENDED') return 'ENDED';
    return 'UPCOMING';
}

function populateDynamicRegionFilter() {
    const $select = $('#filter-event-region');
    const currentVal = $select.val() || 'ALL';
    const baseRegions = ['線上', '台北', '台中', '高雄', '吉隆坡'];
    const extraRegions = new Set();

    eventsList.forEach(item => {
        if (item.evt_region && !baseRegions.includes(item.evt_region)) {
            extraRegions.add(item.evt_region);
        }
    });

    $select.empty();
    $select.append('<option value="ALL">全部地區</option>');
    baseRegions.forEach(r => {
        const label = r === '線上' ? '線上 Meet' : (r === '吉隆坡' ? '吉隆坡 (MY)' : r);
        $select.append(`<option value="${escapeHtml(r)}">${escapeHtml(label)}</option>`);
    });
    extraRegions.forEach(r => {
        $select.append(`<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`);
    });

    $select.val($select.find(`option[value="${CSS.escape(currentVal)}"]`).length ? currentVal : 'ALL');
}

// ============================================================================
// 5. 篩選與全局視圖重繪
// ============================================================================
function getFilteredEvents() {
    const region = $('#filter-event-region').val() || 'ALL';
    const type = $('#filter-event-type').val() || 'ALL';
    const rank = $('#filter-event-rank').val() || 'ALL';
    const status = $('#filter-event-status').val() || 'ALL';
    const keyword = ($('#filter-event-keyword').val() || '').trim().toLowerCase();

    return eventsList.filter(item => {
        if (region !== 'ALL' && item.evt_region !== region) return false;
        if (type !== 'ALL' && item.evt_type !== type) return false;
        if (rank !== 'ALL' && item.evt_min_rank !== rank) return false;
        if (status !== 'ALL' && item.effective_status !== status) return false;

        if (keyword) {
            const haystack = [
                item.evt_id,
                item.evt_title,
                item.evt_region,
                item.evt_org_name,
                item.evt_speaker,
                item.evt_host,
                item.evt_performers,
                item.evt_location,
                item.evt_addr
            ].join(' ').toLowerCase();
            if (!haystack.includes(keyword)) return false;
        }
        return true;
    });
}

function refreshAllViews() {
    const filtered = getFilteredEvents();
    updateHudStats();
    renderHeroSpotlight();
    renderEventCards(filtered);
    renderCalendarView(filtered);
    renderEventsDataTable(filtered);
    if ($('#tab-stats-view').hasClass('active')) {
        renderStatsCharts(filtered);
    }
}

function updateHudStats() {
    const total = eventsList.length;
    const upcoming = eventsList.filter(e => e.effective_status === 'UPCOMING' || e.effective_status === 'ONGOING').length;
    const online = eventsList.filter(e => e.evt_type === 'ONLINE_MEET' || e.evt_region === '線上').length;
    const offline = eventsList.filter(e => e.evt_region !== '線上').length;
    const rally = eventsList.filter(e => e.evt_type === 'RALLY').length;
    const ended = eventsList.filter(e => e.effective_status === 'ENDED').length;

    $('#hud-total-events').text(total);
    $('#hud-upcoming-events').text(upcoming);
    $('#hud-online-events').text(online);
    $('#hud-offline-events').text(offline);
    $('#hud-rally-events').text(rally);
    $('#hud-ended-events').text(ended);
}

// ============================================================================
// 6. 焦點活動倒數 Spotlight
// ============================================================================
function renderHeroSpotlight() {
    if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
    }

    const nowMs = Date.now();
    const upcomingEvents = eventsList
        .filter(e => (e.effective_status === 'UPCOMING' || e.effective_status === 'ONGOING') && parseDateTimeMs(e.evt_start) > nowMs)
        .sort((a, b) => parseDateTimeMs(b.evt_start) - parseDateTimeMs(a.evt_start));

    const hero = upcomingEvents.find(e => e.evt_type === 'RALLY') || upcomingEvents[0];
    const $section = $('#hero-spotlight-section');

    if (!hero) {
        $section.addClass('d-none');
        return;
    }

    $section.removeClass('d-none');
    const typeMeta = EVENT_TYPE_META[hero.evt_type] || EVENT_TYPE_META.ONLINE_MEET;

    $('#hero-type-badge').html(`<span class="badge ${typeMeta.badgeClass}"><i class="fa-solid ${typeMeta.icon} me-1"></i>${typeMeta.label}</span>`);
    $('#hero-region-badge').html(`<i class="fa-solid fa-location-dot me-1"></i>${escapeHtml(hero.evt_region)}`);
    $('#hero-event-title').text(hero.evt_title);

    const pills = [];
    if (hero.evt_org_name) pills.push(`<span class="cast-pill"><i class="fa-solid fa-sitemap text-primary"></i>主辦：${escapeHtml(hero.evt_org_name)}</span>`);
    if (hero.evt_speaker) pills.push(`<span class="cast-pill"><i class="fa-solid fa-user-tie text-warning"></i>主講：${escapeHtml(hero.evt_speaker)}</span>`);
    if (hero.evt_host) pills.push(`<span class="cast-pill"><i class="fa-solid fa-microphone text-info"></i>司儀：${escapeHtml(hero.evt_host)}</span>`);
    if (hero.evt_performers) pills.push(`<span class="cast-pill"><i class="fa-solid fa-guitar text-accent"></i>藝人：${escapeHtml(hero.evt_performers)}</span>`);
    $('#hero-cast-pills').html(pills.join(''));

    $('#hero-location-text').html(`<i class="fa-solid fa-map-pin text-danger me-1"></i>${escapeHtml(hero.evt_location || hero.evt_addr || '待公布')}`);
    $('#hero-datetime-text').text(`${hero.evt_start}${hero.evt_end ? ' ~ ' + hero.evt_end : ''}`);

    $('#btn-hero-detail').off('click').on('click', () => openDetailModal(hero.evt_id));
    $('#btn-hero-copy').off('click').on('click', () => copyInvitationText(hero.evt_id));

    const targetMs = parseDateTimeMs(hero.evt_start);
    const tick = () => {
        const diff = Math.max(0, targetMs - Date.now());
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);

        $('#cd-days').text(String(days).padStart(2, '0'));
        $('#cd-hours').text(String(hours).padStart(2, '0'));
        $('#cd-mins').text(String(mins).padStart(2, '0'));
        $('#cd-secs').text(String(secs).padStart(2, '0'));
    };

    tick();
    countdownTimer = setInterval(tick, 1000);
}

// ============================================================================
// 7. 視圖一：活動卡片總覽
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
                    <p class="text-secondary small mb-3">請調整上方篩選條件，或點擊右上角「發布活動」建立新場次。</p>
                    <button type="button" class="btn btn-outline-info btn-sm rounded-pill" onclick="openEventModalForCreate()">
                        <i class="fa-solid fa-plus me-1"></i>新增活動
                    </button>
                </div>
            </div>
        `);
        return;
    }

    const htmlParts = filtered.map(item => {
        const typeMeta = EVENT_TYPE_META[item.evt_type] || EVENT_TYPE_META.ONLINE_MEET;
        const rankMeta = RANK_META[item.evt_min_rank] || RANK_META.MEM;
        const statusMeta = STATUS_META[item.effective_status] || STATUS_META.UPCOMING;
        const endedClass = item.effective_status === 'ENDED' || item.effective_status === 'CANCELLED' ? 'is-ended' : '';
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
                            <div class="btn-group btn-group-sm flex-shrink-0">
                                <button type="button" class="btn btn-outline-info py-1 px-2" title="查看詳情與文案" onclick="openDetailModal('${escapeHtml(item.evt_id)}')"><i class="fa-solid fa-magnifying-glass"></i></button>
                                <button type="button" class="btn btn-outline-secondary py-1 px-2" title="編輯" onclick="openEventModalForEdit('${escapeHtml(item.evt_id)}')"><i class="fa-solid fa-pen-to-square"></i></button>
                                <button type="button" class="btn btn-outline-danger py-1 px-2" title="刪除" onclick="deleteEvent('${escapeHtml(item.evt_id)}')"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>

                        <h6 class="fw-bold text-light mb-2 line-clamp-2" style="min-height: 2.6rem;">
                            ${escapeHtml(item.evt_title)}
                        </h6>

                        <div class="small text-secondary mb-2">
                            <div class="mb-1">
                                <i class="fa-regular fa-clock text-primary me-1"></i>${escapeHtml(formatDateRange(item.evt_start, item.evt_end))}
                            </div>
                            <div class="text-truncate" title="${escapeHtml(item.evt_location || item.evt_addr)}">
                                <i class="fa-solid fa-map-pin text-danger me-1"></i>${escapeHtml(item.evt_location || item.evt_addr || '待公布')}
                            </div>
                        </div>

                        <div class="event-meta-box mb-3 flex-grow-1">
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
                                <i class="fa-solid fa-copy me-1"></i>複製邀請文案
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
// 8. 視圖二：月曆排程視圖（整合 AppDate 業績日曆）
// ============================================================================
function renderCalendarView(filteredInput) {
    const filtered = filteredInput || getFilteredEvents();
    const { year, month } = calendarCursor;

    $('#calendar-month-label').text(`${year} 年 ${month + 1} 月`);

    const calcMonthStr = `${year}-${String(month + 1).padStart(2, '0')}`;
    const perfCal = (window.AppDate && typeof AppDate.getPerfCalendar === 'function')
        ? AppDate.getPerfCalendar(calcMonthStr)
        : null;
    const closingDayStr = perfCal ? AppDate.toInput(perfCal.closing_date) : '';
    const suppDayStr = perfCal ? AppDate.toInput(perfCal.supp_date) : '';

    // 依日期分組活動 (YYYY-MM-DD)
    const eventsByDate = {};
    filtered.forEach(item => {
        const dStr = extractDateOnly(item.evt_start);
        if (!dStr) return;
        if (!eventsByDate[dStr]) eventsByDate[dStr] = [];
        eventsByDate[dStr].push(item);
    });

    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay(); // 0=Sun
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
                    <span class="fw-bold ${isToday ? 'text-primary' : 'text-light'}">${cellDate.getDate()}</span>
                    <button type="button" class="btn btn-outline-primary btn-sm calendar-day-add" title="於 ${dateStr} 新增活動" onclick="openEventModalForCreate('${dateStr}')">
                        <i class="fa-solid fa-plus"></i>
                    </button>
                </div>
                ${perfTagHtml}
                ${eventPillsHtml}
            </div>
        `);
    }

    $('#calendarGridBody').html(cellsHtml.join(''));
}

// ============================================================================
// 9. 視圖三：活動管理矩陣 (DataTables)
// ============================================================================
function renderEventsDataTable(filtered) {
    if (!$.fn.dataTable) return;

    const tableRows = filtered.map(item => {
        const typeMeta = EVENT_TYPE_META[item.evt_type] || EVENT_TYPE_META.ONLINE_MEET;
        const rankMeta = RANK_META[item.evt_min_rank] || RANK_META.MEM;
        const statusMeta = STATUS_META[item.effective_status] || STATUS_META.UPCOMING;

        return [
            `<span class="font-monospace small text-secondary">${escapeHtml(item.evt_id)}</span>`,
            escapeHtml(item.evt_region),
            `<span class="badge ${typeMeta.badgeClass}">${typeMeta.label}</span>`,
            `<div class="fw-semibold text-light">${escapeHtml(item.evt_title)}</div>`,
            `<span class="small">${escapeHtml(formatDateRange(item.evt_start, item.evt_end))}</span>`,
            `<span class="small text-secondary">${escapeHtml(item.evt_location || item.evt_addr || '-')}</span>`,
            escapeHtml(item.evt_speaker || '-'),
            `<span class="badge ${rankMeta.badgeClass}">${rankMeta.label}</span>`,
            `<span class="badge ${statusMeta.badgeClass}">${statusMeta.label}</span>`,
            `<div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="查看詳情與文案" onclick="openDetailModal('${escapeHtml(item.evt_id)}')">
                    <i class="fa-solid fa-magnifying-glass"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openEventModalForEdit('${escapeHtml(item.evt_id)}')">
                    <i class="fa-solid fa-pen-to-square"></i>
                </button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteEvent('${escapeHtml(item.evt_id)}')">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>`
        ];
    });

    if (eventsDataTable) {
        eventsDataTable.clear().rows.add(tableRows).draw(false);
        return;
    }

    eventsDataTable = $('#eventsDataTable').DataTable({
        data: tableRows,
        order: [[4, 'desc']],
        columnDefs: [
            { orderable: false, targets: [9] },
            { className: 'text-end', targets: [9] }
        ]
    });
}

// ============================================================================
// 9.5 視圖五：統計圖表 (AppChart)
// ============================================================================
function renderStatsCharts(filtered) {
    if (typeof AppChart === 'undefined') return;
    const dataset = Array.isArray(filtered) ? filtered : [];

    // 1. 活動型態佔比
    const typeCounts = {
        '線上講座': 0,
        '實體招商': 0,
        '表揚大會': 0,
        '領袖內訓': 0
    };
    dataset.forEach(e => {
        const label = (EVENT_TYPE_META[e.evt_type] || EVENT_TYPE_META.ONLINE_MEET).label;
        typeCounts[label] = (typeCounts[label] || 0) + 1;
    });
    AppChart.render('chartEventTypeDist', AppChart.createDoughnut({
        labels: Object.keys(typeCounts),
        data: Object.values(typeCounts),
        colors: ['#38bdf8', '#8b5cf6', '#ec4899', '#fbbf24'],
        unit: '場',
        centerKpi: { label: '活動總數', value: `${dataset.length} 場` }
    }));

    // 2. 活動狀態分佈
    const statusOrder = ['UPCOMING', 'ONGOING', 'ENDED', 'DRAFT', 'CANCELLED'];
    const statusCounts = {};
    statusOrder.forEach(code => {
        statusCounts[STATUS_META[code].label] = 0;
    });
    dataset.forEach(e => {
        const label = (STATUS_META[e.effective_status] || STATUS_META.UPCOMING).label;
        statusCounts[label] = (statusCounts[label] || 0) + 1;
    });
    AppChart.render('chartEventStatusDist', AppChart.createDoughnut({
        labels: Object.keys(statusCounts),
        data: Object.values(statusCounts),
        colors: ['#8b5cf6', '#10b981', '#64748b', '#f59e0b', '#ef4444'],
        unit: '場'
    }));

    // 3. 舉辦地區分佈
    const regionMap = {};
    dataset.forEach(e => {
        const reg = e.evt_region || '其他';
        regionMap[reg] = (regionMap[reg] || 0) + 1;
    });
    const regionEntries = Object.entries(regionMap).sort((a, b) => b[1] - a[1]);
    AppChart.render('chartEventRegionDist', AppChart.createBar({
        labels: regionEntries.length ? regionEntries.map(r => r[0]) : ['尚無資料'],
        data: regionEntries.length ? regionEntries.map(r => r[1]) : [0],
        datasetLabel: '活動場次',
        colors: '#38bdf8',
        isHorizontal: true,
        unit: '場',
        yStepInteger: true
    }));

    // 4. 各月份活動場次趨勢
    const monthMap = {};
    dataset.forEach(e => {
        const dStr = extractDateOnly(e.evt_start);
        if (!dStr) return;
        const ym = dStr.slice(0, 7);
        monthMap[ym] = (monthMap[ym] || 0) + 1;
    });
    const sortedMonths = Object.keys(monthMap).sort();
    AppChart.render('chartEventMonthTrend', AppChart.createLine({
        labels: sortedMonths.length ? sortedMonths : ['尚無月份資料'],
        data: sortedMonths.length ? sortedMonths.map(m => monthMap[m]) : [0],
        datasetLabel: '活動場次',
        color: '#c084fc',
        tension: 0.25,
        fill: true,
        unit: '場',
        yAxisTitle: '場次'
    }));
}

// ============================================================================
// 10. 詳情彈窗與邀請文案複製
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

    activeDetailEventId = evtId;
    tempCopyText = buildInvitationText(item);

    const coverUrl = parseDriveImageUrl(item.evt_cover);
    const detailCoverHtml = coverUrl
        ? `<img src="${escapeHtml(coverUrl)}" class="event-card-cover" alt="活動海報" onerror="handleEventCoverError(this)">`
        : `<i class="fa-solid fa-calendar-days event-cover-placeholder-icon"></i>`;
    const isMeet = item.evt_region === '線上';
    const locationDisplay = isMeet
        ? `線上視訊 (${item.evt_addr || item.evt_location || '線上會議室'})`
        : `${item.evt_location || '-'}${item.evt_addr ? ' (' + item.evt_addr + ')' : ''}`;

    const bodyHtml = `
        <div class="row g-3">
            <div class="col-12 col-md-5">
                <div class="event-card-cover-wrap rounded-3 border border-secondary border-opacity-50 mb-3" style="height: 200px;">${detailCoverHtml}</div>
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
                    <p class="mb-1"><i class="fa-regular fa-clock text-primary me-2"></i><strong class="text-light">活動時間：</strong>${escapeHtml(formatDateRange(item.evt_start, item.evt_end))}</p>
                    <p class="mb-1"><i class="fa-solid fa-location-dot text-danger me-2"></i><strong class="text-light">地點 / 房號：</strong>${escapeHtml(locationDisplay)}</p>
                    ${item.evt_host ? `<p class="mb-1"><i class="fa-solid fa-microphone text-info me-2"></i><strong class="text-light">司儀主持：</strong>${escapeHtml(item.evt_host)}</p>` : ''}
                    ${item.evt_guests ? `<p class="mb-1"><i class="fa-solid fa-users text-warning me-2"></i><strong class="text-light">特邀嘉賓：</strong>${escapeHtml(item.evt_guests)}</p>` : ''}
                </div>
                <div>
                    <label for="copyTextArea" class="form-label small fw-bold text-light">
                        <i class="fa-solid fa-share-nodes text-primary me-1"></i>專屬 LINE / 社群邀約文案：
                    </label>
                    <textarea class="form-control form-control-sm" rows="7" readonly id="copyTextArea">${escapeHtml(tempCopyText)}</textarea>
                </div>
            </div>
        </div>
    `;

    $('#detailModalBody').html(bodyHtml);
    $('#eventDetailModal').modal('show');
}

function executeCopyText() {
    if (!tempCopyText) return;
    navigator.clipboard.writeText(tempCopyText).then(() => {
        AppToast.success('已複製邀請文案到剪貼簿！');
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

// ============================================================================
// 11. 新增 / 編輯 / 刪除 CRUD 操作 (SheetAdapter -> GAS.TRN)
// ============================================================================
function generateNextEventId() {
    const todayCompact = formatDateYMD(new Date()).replace(/-/g, '');
    const prefix = `EVT-${todayCompact}-`;
    let maxSeq = 0;

    eventsList.forEach(item => {
        if (item.evt_id && item.evt_id.startsWith(prefix)) {
            const seq = parseInt(item.evt_id.slice(prefix.length), 10);
            if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
    });

    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

function openEventModalForCreate(presetDateStr = '') {
    $('#eventForm')[0].reset();
    $('#formMode').val('CREATE');
    $('#formEventId').val(generateNextEventId());
    $('#formOrgName').val('榮祥團隊');
    $('#formStatus').val('UPCOMING');
    $('#formMinRank').val('MEM');
    $('#formMaxPax').val(0);

    if (presetDateStr && /^\d{4}-\d{2}-\d{2}$/.test(presetDateStr)) {
        $('#formStart').val(`${presetDateStr}T19:30`);
        $('#formEnd').val(`${presetDateStr}T21:00`);
    }

    $('#eventEditModalTitle').html('<i class="fa-solid fa-calendar-plus text-primary me-1"></i>發布新活動講座');
    $('#eventEditModal').modal('show');
}

function openEventModalForEdit(evtId) {
    const item = eventsList.find(e => e.evt_id === evtId);
    if (!item) return;

    $('#eventForm')[0].reset();
    $('#formMode').val('EDIT');
    $('#formEventId').val(item.evt_id);
    $('#formTitle').val(item.evt_title);
    $('#formType').val(item.evt_type);
    $('#formRegion').val(item.evt_region);
    $('#formOrgName').val(item.evt_org_name);
    $('#formOrgTitle').val(item.evt_org_title);
    $('#formHost').val(item.evt_host);
    $('#formHostTitle').val(item.evt_host_title);
    $('#formSpeaker').val(item.evt_speaker);
    $('#formSpeakerTitle').val(item.evt_speaker_title);
    $('#formGuests').val(item.evt_guests);
    $('#formPerformers').val(item.evt_performers);
    $('#formStart').val(toDatetimeLocalValue(item.evt_start));
    $('#formEnd').val(toDatetimeLocalValue(item.evt_end));
    $('#formDeadline').val(toDatetimeLocalValue(item.evt_deadline));
    $('#formLocation').val(item.evt_location);
    $('#formAddr').val(item.evt_addr);
    $('#formRegUrl').val(item.evt_reg_url);
    $('#formMaxPax').val(item.evt_max_pax || 0);
    $('#formMinRank').val(item.evt_min_rank || 'MEM');
    $('#formStatus').val(item.evt_status || 'UPCOMING');
    $('#formCover').val(item.evt_cover);

    $('#eventEditModalTitle').html(`<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯活動：${escapeHtml(item.evt_id)}`);
    $('#eventEditModal').modal('show');
}

async function saveEventForm() {
    const form = document.getElementById('eventForm');
    if (form && !form.reportValidity()) return;

    const mode = $('#formMode').val();
    const evtId = $('#formEventId').val().trim();
    const evtTitle = $('#formTitle').val().trim();
    const startVal = $('#formStart').val().replace('T', ' ');
    const endVal = $('#formEnd').val().replace('T', ' ');
    const deadlineVal = ($('#formDeadline').val() || '').replace('T', ' ');

    if (!evtId || !evtTitle || !startVal || !endVal) {
        AppToast.warning('請填寫活動主題與開始／結束時間！');
        return;
    }

    // 嚴格對齊 02_培訓 -> 活動講座 22 欄順序 (Index 0 ~ 21)
    const rowData = [
        evtId,                                  // 0: 活動編號
        $('#formRegion').val() || '線上',        // 1: 地區
        $('#formOrgName').val().trim(),         // 2: 主辦人
        $('#formOrgTitle').val().trim(),        // 3: 主辦人頭銜
        evtTitle,                               // 4: 活動主題
        $('#formType').val() || 'ONLINE_MEET',  // 5: 活動型態
        $('#formHost').val().trim(),            // 6: 主持人
        $('#formHostTitle').val().trim(),       // 7: 主持人頭銜
        $('#formSpeaker').val().trim(),         // 8: 主講人
        $('#formSpeakerTitle').val().trim(),    // 9: 講師頭銜
        $('#formGuests').val().trim(),          // 10: 嘉賓
        $('#formPerformers').val().trim(),      // 11: 表演藝人
        startVal,                               // 12: 開始時間
        endVal,                                 // 13: 結束時間
        $('#formLocation').val().trim(),        // 14: 舉辦地點
        $('#formAddr').val().trim(),            // 15: 會議房號或地址
        $('#formRegUrl').val().trim(),          // 16: 報名網址
        String(parseInt($('#formMaxPax').val(), 10) || 0), // 17: 人數上限
        deadlineVal,                            // 18: 報名截止
        $('#formCover').val().trim(),           // 19: 主視覺海報URL
        $('#formMinRank').val() || 'MEM',       // 20: 最低職級門檻
        $('#formStatus').val() || 'UPCOMING'    // 21: 活動狀態
    ];

    try {
        if (mode === 'EDIT') {
            await SheetAdapter.updateRow(SHEET_NAMES.EVENTS, evtId, rowData, GAS_DEPLOY_ID.TRN);
            AppToast.success(`已更新活動「${evtTitle}」`);
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.EVENTS, evtId, rowData, GAS_DEPLOY_ID.TRN);
            AppToast.success(`已發布活動「${evtTitle}」`);
        }

        $('#eventEditModal').modal('hide');
        await fetchGoogleSheetsData();
    } catch (err) {
        console.error('儲存活動失敗:', err);
        AppDialog.alert(err.message || '儲存活動失敗，請確認權限或網路狀態。', {
            title: '儲存失敗',
            icon: 'fa-solid fa-circle-exclamation text-danger'
        });
    }
}

async function deleteEvent(evtId) {
    const item = eventsList.find(e => e.evt_id === evtId);
    if (!item) return;

    const confirmed = await AppDialog.confirm(`確定要刪除活動「${item.evt_title}」(${evtId}) 嗎？此操作將直接從雲端試算表移除該列資料。`, {
        title: '確認刪除活動',
        icon: 'fa-solid fa-triangle-exclamation text-danger'
    });
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.EVENTS, evtId, GAS_DEPLOY_ID.TRN);
        AppToast.success(`已刪除活動「${item.evt_title}」`);
        await fetchGoogleSheetsData();
    } catch (err) {
        console.error('刪除活動失敗:', err);
        AppDialog.alert(err.message || '刪除失敗，請稍後再試。', {
            title: '刪除失敗',
            icon: 'fa-solid fa-circle-exclamation text-danger'
        });
    }
}

// ============================================================================
// 12. 工具函式 (Helpers)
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

function toDatetimeLocalValue(str) {
    const datePart = extractDateOnly(str);
    if (!datePart) return '';
    const timePart = extractTimeOnly(str) || '00:00';
    return `${datePart}T${timePart.padStart(5, '0')}`;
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

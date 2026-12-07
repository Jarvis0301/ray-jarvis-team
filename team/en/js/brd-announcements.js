// ==========================================================================
// 1. Google Sheets Configuration (02_Training -> Announcements)
// ==========================================================================
const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.TRN)
    ? APP_CONFIG.SHEETS.TRN
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';

const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.TRN?.ANNOUNCEMENTS)
    ? APP_CONFIG.SHEET_NAMES.TRN.ANNOUNCEMENTS
    : '公告主檔';

// ==========================================================================
// 2. State Management
// ==========================================================================
const appState = {
    announcements: [],
    filterCountry: 'ALL',
    filterCategory: 'ALL',
    filterPublisher: 'ALL',
    filterTime: 'ALL',
    searchKeyword: '',
    viewMode: 'list'
};

// ==========================================================================
// 3. Category & Publisher Dictionaries
// ==========================================================================
const MARKET_CATEGORY_PRESETS = {
    TW: ['Important', 'Activity', 'Benefit', 'Product', 'Legal', 'Other', '重要', '活動', '權益', '產品', '法務', '其他'],
    MY: ['Important', 'Activity', 'Benefit', 'Product', 'Legal', 'Other'],
    ALL: ['Important', 'Activity', 'Benefit', 'Product', 'Legal', 'Other', '重要', '活動', '權益', '產品', '法務', '其他']
};

const CATEGORY_MAP = {
    '重要':     { label: 'Important',    badgeCls: 'badge-danger-subtle',    borderCls: 'cat-border-danger' },
    '活動':     { label: 'Activity',     badgeCls: 'badge-primary-subtle',   borderCls: 'cat-border-primary' },
    '權益':     { label: 'Benefit',      badgeCls: 'badge-info-subtle',      borderCls: 'cat-border-info' },
    '產品':     { label: 'Product',      badgeCls: 'badge-success-subtle',   borderCls: 'cat-border-success' },
    '法務':     { label: 'Legal',        badgeCls: 'badge-warning-subtle',   borderCls: 'cat-border-warning' },
    '其他':     { label: 'Other',        badgeCls: 'badge-secondary-subtle', borderCls: 'cat-border-secondary' },
    Important:  { label: 'Important',    badgeCls: 'badge-danger-subtle',    borderCls: 'cat-border-danger' },
    Activity:   { label: 'Activity',     badgeCls: 'badge-primary-subtle',   borderCls: 'cat-border-primary' },
    Benefit:    { label: 'Benefit',      badgeCls: 'badge-info-subtle',      borderCls: 'cat-border-info' },
    Product:    { label: 'Product',      badgeCls: 'badge-success-subtle',   borderCls: 'cat-border-success' },
    Legal:      { label: 'Legal',        badgeCls: 'badge-warning-subtle',   borderCls: 'cat-border-warning' },
    Other:      { label: 'Other',        badgeCls: 'badge-secondary-subtle', borderCls: 'cat-border-secondary' },
    PROMOTION:  { label: 'Promotion',    badgeCls: 'badge-primary-subtle',   borderCls: 'cat-border-primary' },
    TEAM:       { label: 'Team System',  badgeCls: 'badge-info-subtle',      borderCls: 'cat-border-info' },
    PRICE:      { label: 'Price Update', badgeCls: 'badge-danger-subtle',    borderCls: 'cat-border-danger' },
    POLICY:     { label: 'Policy',       badgeCls: 'badge-warning-subtle',   borderCls: 'cat-border-warning' }
};

const PUBLISHER_MAP = {
    COMPANY: { label: 'Official', icon: 'fa-solid fa-building', cls: 'badge-primary-subtle' },
    TEAM:    { label: 'Team',     icon: 'fa-solid fa-users-gear', cls: 'badge-info-subtle' }
};

// ==========================================================================
// 4. Lifecycle Initialization
// ==========================================================================
window.addEventListener('AppReady', async () => {
    initDefaultViewMode();
    bindUIEvents();
    syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);
    await fetchGoogleSheetsData();
});

function initDefaultViewMode() {
    const isMobile = window.matchMedia('(max-width: 767.98px)').matches;
    appState.viewMode = isMobile ? 'grid' : 'list';
    $('#view-grid-btn').toggleClass('active', appState.viewMode === 'grid');
    $('#view-list-btn').toggleClass('active', appState.viewMode === 'list');
}

// ==========================================================================
// 5. Data Fetch & Parse Engine
// ==========================================================================
async function fetchGoogleSheetsData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-secondary me-1"></i>Syncing latest announcements...', 'Loading...');
    }

    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
        appState.announcements = parseActiveAnnouncements(rawRows);
        syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);
        updateStatsBar();
        refreshView();

        if (typeof AppToast !== 'undefined') {
            AppToast.success(`Synced ${appState.announcements.length} active announcements`);
        }
    } catch (err) {
        console.error('Failed to connect to announcements sheet:', err);
        appState.announcements = [];
        updateStatsBar();
        renderErrorState();

        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('Unable to load announcements. Please check your network connection or spreadsheet permissions.', {
                title: 'Connection Failed',
                icon: 'fa-solid fa-circle-exclamation text-danger'
            });
        }
    } finally {
        if (typeof AppLoading !== 'undefined') {
            AppLoading.hide();
        }
    }
}

function normalizeNullable(val) {
    if (!val) return '';
    const trimmed = String(val).trim();
    return trimmed.toUpperCase() === 'NULL' ? '' : trimmed;
}

function normalizePublisherUnit(val) {
    const upper = String(val || '').trim().toUpperCase();
    if (upper === 'COMPANY' || upper === '葡眾官方') return 'COMPANY';
    return 'TEAM';
}

function isPublishedStatus(val) {
    const upper = String(val || '').trim().toUpperCase();
    return upper === 'PUBLISHED' || upper === '已發布';
}

function parseActiveAnnouncements(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return [];

    const now = Date.now();

    return rows.map((r, idx) => {
        const rawPinned = getVal(r, 10, 'N').toUpperCase();
        const isPinned = (rawPinned === 'Y' || rawPinned === 'TRUE' || rawPinned === '1' || rawPinned === '是');

        return {
            announcement_id:  getVal(r, 0, `ANN-ROW-${idx + 1}`),
            publisher_unit:   normalizePublisherUnit(getVal(r, 1, '葡眾官方')),
            country_code:     getVal(r, 2, 'TW').toUpperCase(),
            category:         getVal(r, 3, 'Important'),
            title:            getVal(r, 4, ''),
            summary:          normalizeNullable(getVal(r, 5, '')),
            content_html:     normalizeNullable(getVal(r, 6, '')),
            cover_image_url:  normalizeNullable(getVal(r, 7, '')),
            link_url:         normalizeNullable(getVal(r, 8, '#')) || '#',
            target_scope:     getVal(r, 9, '公開').toUpperCase(),
            is_pinned:        isPinned,
            status:           getVal(r, 11, '已發布'),
            publish_start_at: normalizeNullable(getVal(r, 12, '')),
            publish_end_at:   normalizeNullable(getVal(r, 13, '')),
            view_count:       parseInt(getVal(r, 14, '0'), 10) || 0,
            created_at:       normalizeNullable(getVal(r, 16, '')),
            modified_at:      normalizeNullable(getVal(r, 18, ''))
        };
    }).filter(item => {
        if (!item.title || !isPublishedStatus(item.status)) return false;

        if (item.publish_start_at) {
            const startMs = parseFlexibleDate(item.publish_start_at);
            if (!isNaN(startMs) && startMs > now) return false;
        }

        if (item.publish_end_at) {
            const endMs = parseFlexibleDate(item.publish_end_at);
            if (!isNaN(endMs) && endMs < now) return false;
        }

        return true;
    }).sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
        const timeA = getAnnouncementTimestamp(a);
        const timeB = getAnnouncementTimestamp(b);
        if (timeB !== timeA) return timeB - timeA;
        return String(b.announcement_id).localeCompare(String(a.announcement_id));
    });
}

// ==========================================================================
// 6. Utilities
// ==========================================================================
function parseFlexibleDate(str) {
    if (!str) return NaN;
    const raw = String(str).trim().replace(/\//g, '-');
    const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (match) {
        const [, y, m, d, hh = '00', mm = '00', ss = '00'] = match;
        const iso = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}`;
        return new Date(iso).getTime();
    }
    return new Date(raw.replace(' ', 'T')).getTime();
}

function getAnnouncementTimestamp(item) {
    const candidates = [item.publish_start_at, item.created_at, item.modified_at];
    for (const c of candidates) {
        const ms = parseFlexibleDate(c);
        if (!isNaN(ms)) return ms;
    }
    return 0;
}

function formatShortDate(str) {
    if (!str) return 'Latest';
    return String(str).trim().split(/[T ]/)[0];
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseDriveImageUrl(url) {
    if (!url || !url.trim()) return '';
    const driveMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return url.trim();
}

function isSafeExternalUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function getCategoryConfig(rawCat) {
    return CATEGORY_MAP[rawCat] || {
        label: rawCat || 'Other',
        badgeCls: 'badge-secondary-subtle',
        borderCls: 'cat-border-secondary'
    };
}

function getPublisherConfig(unit) {
    return PUBLISHER_MAP[unit] || PUBLISHER_MAP.TEAM;
}

function getMarketBadgeHtml(countryCode) {
    if (countryCode === 'TW') {
        return '<span class="badge badge-secondary-subtle"><i class="flag-icon flag-tw me-1"></i>TW</span>';
    }
    if (countryCode === 'MY') {
        return '<span class="badge badge-secondary-subtle"><i class="flag-icon flag-my me-1"></i>MY</span>';
    }
    return '<span class="badge badge-info-subtle"><i class="fa-solid fa-globe me-1"></i>Global</span>';
}

function getCategoriesForMarket(marketFilter) {
    const normalized = marketFilter === 'GLOBAL' ? 'ALL' : (marketFilter || 'ALL');
    const baseList = MARKET_CATEGORY_PRESETS[normalized] || MARKET_CATEGORY_PRESETS.ALL;
    const merged = [...baseList];

    appState.announcements.forEach(a => {
        if (!a.category) return;
        const matchesMarket = (normalized === 'ALL') || (a.country_code === normalized) || (a.country_code === 'ALL');
        if (matchesMarket && !merged.includes(a.category)) {
            merged.push(a.category);
        }
    });

    return merged;
}

function syncCategoryFilterOptions(marketFilter, desiredValue = 'ALL') {
    const categories = getCategoriesForMarket(marketFilter);
    const $select = $('#filter-category').empty();
    $select.append('<option value="ALL">All Categories</option>');

    categories.forEach(cat => {
        const cfg = getCategoryConfig(cat);
        const text = (cfg.label && cfg.label !== cat) ? `${cfg.label} (${cat})` : cat;
        $select.append(`<option value="${escapeHtml(cat)}">${escapeHtml(text)}</option>`);
    });

    if (desiredValue !== 'ALL' && categories.includes(desiredValue)) {
        $select.val(desiredValue);
        appState.filterCategory = desiredValue;
    } else {
        $select.val('ALL');
        appState.filterCategory = 'ALL';
    }
}

// ==========================================================================
// 7. UI Events & View Rendering
// ==========================================================================
function bindUIEvents() {
    $('#filter-country').on('change', function () {
        appState.filterCountry = $(this).val();
        syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);
        refreshView();
    });

    $('#filter-category').on('change', function () {
        appState.filterCategory = $(this).val();
        refreshView();
    });

    $('#filter-publisher').on('change', function () {
        appState.filterPublisher = $(this).val();
        refreshView();
    });

    $('#filter-time').on('change', function () {
        appState.filterTime = $(this).val();
        refreshView();
    });

    $('#announcement-search').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    $('#view-list-btn').on('click', function () {
        appState.viewMode = 'list';
        $('#view-list-btn').addClass('active');
        $('#view-grid-btn').removeClass('active');
        refreshView();
    });

    $('#view-grid-btn').on('click', function () {
        appState.viewMode = 'grid';
        $('#view-grid-btn').addClass('active');
        $('#view-list-btn').removeClass('active');
        refreshView();
    });
}

function updateStatsBar() {
    const list = appState.announcements;
    const twCount = list.filter(a => a.country_code === 'TW' || a.country_code === 'ALL').length;
    const myCount = list.filter(a => a.country_code === 'MY' || a.country_code === 'ALL').length;
    const allCount = list.filter(a => a.country_code === 'ALL').length;
    const pinnedCount = list.filter(a => a.is_pinned).length;
    const companyCount = list.filter(a => a.publisher_unit === 'COMPANY').length;

    $('#stat-tw-count').text(twCount);
    $('#stat-my-count').text(myCount);
    $('#stat-all-count').text(allCount);
    $('#stat-pinned-count').text(pinnedCount);
    $('#stat-company-count').text(companyCount);
    $('#stat-active-count').text(list.length);
}

function getFilteredAnnouncements() {
    return appState.announcements.filter(item => {
        if (appState.filterCountry === 'TW' && item.country_code !== 'TW' && item.country_code !== 'ALL') return false;
        if (appState.filterCountry === 'MY' && item.country_code !== 'MY' && item.country_code !== 'ALL') return false;
        if (appState.filterCountry === 'GLOBAL' && item.country_code !== 'ALL') return false;

        if (appState.filterCategory !== 'ALL' && item.category !== appState.filterCategory) return false;
        if (appState.filterPublisher !== 'ALL' && item.publisher_unit !== appState.filterPublisher) return false;

        if (appState.filterTime !== 'ALL') {
            const daysMap = { '7D': 7, '30D': 30, '90D': 90 };
            const days = daysMap[appState.filterTime];
            if (days) {
                const ts = getAnnouncementTimestamp(item);
                const cutoff = Date.now() - days * 86400000;
                if (!ts || ts < cutoff) return false;
            }
        }

        if (appState.searchKeyword) {
            const kw = appState.searchKeyword;
            const hay = `${item.title} ${item.summary} ${item.category} ${item.announcement_id}`.toLowerCase();
            if (!hay.includes(kw)) return false;
        }
        return true;
    });
}

function refreshView() {
    const filtered = getFilteredAnnouncements();
    const $list = $('#announcement-list-container').empty();
    const $grid = $('#announcement-grid-container').empty();
    const $empty = $('#announcement-empty-state');

    if (filtered.length === 0) {
        $list.addClass('d-none');
        $grid.addClass('d-none');
        $empty.removeClass('d-none').html(`
            <i class="fa-regular fa-folder-open fa-2x text-muted mb-2"></i>
            <div class="text-muted">No announcements match your filters. Try adjusting your search or filter criteria.</div>
        `);
        return;
    }

    $empty.addClass('d-none');

    if (appState.viewMode === 'list') {
        $grid.addClass('d-none');
        $list.removeClass('d-none');
        renderListView(filtered, $list);
    } else {
        $list.addClass('d-none');
        $grid.removeClass('d-none');
        renderGridView(filtered, $grid);
    }
}

function renderListView(items, $container) {
    items.forEach(item => {
        const catCfg = getCategoryConfig(item.category);
        const pubCfg = getPublisherConfig(item.publisher_unit);
        const pinnedBadge = item.is_pinned
            ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>Pinned</span>'
            : '';
        const summaryHtml = item.summary
            ? `<div class="text-muted small mt-1 text-truncate">${escapeHtml(item.summary)}</div>`
            : '';

        const html = `
            <article class="announcement-row-card ${catCfg.borderCls} ${item.is_pinned ? 'is-pinned' : ''}"
                     role="button" tabindex="0" onclick="handleAnnouncementClick('${escapeHtml(item.announcement_id)}')">
                <div class="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-2">
                    <div class="min-w-0 flex-grow-1">
                        <div class="d-flex align-items-center flex-wrap gap-2">
                            ${pinnedBadge}
                            <span class="badge ${catCfg.badgeCls}">${escapeHtml(catCfg.label)}</span>
                            <span class="badge ${pubCfg.cls}"><i class="${pubCfg.icon} me-1"></i>${escapeHtml(pubCfg.label)}</span>
                            ${getMarketBadgeHtml(item.country_code)}
                            <span class="fw-semibold text-light fs-6">${escapeHtml(item.title)}</span>
                        </div>
                        ${summaryHtml}
                    </div>
                    <div class="d-flex align-items-center gap-3 text-muted small text-nowrap">
                        <span><i class="fa-regular fa-calendar-days me-1"></i>${escapeHtml(formatShortDate(item.publish_start_at))}</span>
                        <span class="text-secondary"><i class="fa-solid fa-chevron-right"></i></span>
                    </div>
                </div>
            </article>
        `;
        $container.append(html);
    });
}

function renderGridView(items, $container) {
    items.forEach(item => {
        const catCfg = getCategoryConfig(item.category);
        const pubCfg = getPublisherConfig(item.publisher_unit);
        const coverUrl = parseDriveImageUrl(item.cover_image_url);
        const pinnedBadge = item.is_pinned
            ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>Pinned</span>'
            : '';
        const coverHtml = coverUrl
            ? `<img src="${escapeHtml(coverUrl)}" alt="${escapeHtml(item.title)}" class="announcement-cover-thumb" loading="lazy">`
            : '';

        const html = `
            <div class="col-12 col-md-6 col-xl-4">
                <article class="announcement-grid-card h-100 d-flex flex-column ${item.is_pinned ? 'is-pinned' : ''}"
                         role="button" tabindex="0" onclick="handleAnnouncementClick('${escapeHtml(item.announcement_id)}')">
                    ${coverHtml}
                    <div class="p-3 d-flex flex-column flex-grow-1 justify-content-between">
                        <div>
                            <div class="d-flex align-items-center flex-wrap gap-1 mb-2">
                                ${pinnedBadge}
                                <span class="badge ${catCfg.badgeCls}">${escapeHtml(catCfg.label)}</span>
                                <span class="badge ${pubCfg.cls}">${escapeHtml(pubCfg.label)}</span>
                                ${getMarketBadgeHtml(item.country_code)}
                            </div>
                            <h6 class="fw-bold text-light mb-2">${escapeHtml(item.title)}</h6>
                            ${item.summary ? `<p class="text-muted small mb-0 announcement-summary-clamp">${escapeHtml(item.summary)}</p>` : ''}
                        </div>
                        <div class="d-flex justify-content-between align-items-center pt-3 mt-3 border-top border-secondary border-opacity-25 text-muted small">
                            <span><i class="fa-regular fa-calendar-days me-1"></i>${escapeHtml(formatShortDate(item.publish_start_at))}</span>
                            <span class="text-secondary fw-medium">View Details <i class="fa-solid fa-arrow-right ms-1"></i></span>
                        </div>
                    </div>
                </article>
            </div>
        `;
        $container.append(html);
    });
}

function renderErrorState() {
    $('#announcement-list-container').addClass('d-none');
    $('#announcement-grid-container').addClass('d-none');
    $('#announcement-empty-state').removeClass('d-none').html(`
        <i class="fa-solid fa-circle-exclamation fa-2x text-danger mb-2"></i>
        <div class="text-danger">Unable to load announcements. Please check your network connection or spreadsheet permissions.</div>
    `);
}

// ==========================================================================
// 8. Announcement Detail Modal
// ==========================================================================
function handleAnnouncementClick(announcementId) {
    const item = appState.announcements.find(a => a.announcement_id === announcementId);
    if (!item) return;

    const hasBody = Boolean(item.content_html.trim() || item.summary.trim() || item.cover_image_url.trim());
    if (!hasBody && isSafeExternalUrl(item.link_url)) {
        window.open(item.link_url, '_blank', 'noopener,noreferrer');
        return;
    }

    const catCfg = getCategoryConfig(item.category);
    const pubCfg = getPublisherConfig(item.publisher_unit);
    const pinnedBadge = item.is_pinned
        ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>Pinned</span>'
        : '';

    $('#detailModalBadges').html(`
        ${pinnedBadge}
        <span class="badge ${catCfg.badgeCls}">${escapeHtml(catCfg.label)}</span>
        <span class="badge ${pubCfg.cls}"><i class="${pubCfg.icon} me-1"></i>${escapeHtml(pubCfg.label)}</span>
        ${getMarketBadgeHtml(item.country_code)}
    `);
    $('#detailModalTitle').text(item.title);
    $('#detailModalId').text(item.announcement_id);

    const coverUrl = parseDriveImageUrl(item.cover_image_url);
    if (coverUrl) {
        $('#detailModalCover').attr('src', coverUrl);
        $('#detailModalCoverWrap').removeClass('d-none');
    } else {
        $('#detailModalCover').attr('src', '');
        $('#detailModalCoverWrap').addClass('d-none');
    }

    const endText = item.publish_end_at ? ` ~ ${escapeHtml(formatShortDate(item.publish_end_at))}` : ' (No Expiry)';
    $('#detailModalMeta').html(`
        <span><i class="fa-regular fa-calendar-days me-1"></i>Effective: ${escapeHtml(formatShortDate(item.publish_start_at))}${endText}</span>
    `);

    if (item.summary) {
        $('#detailModalSummary').text(item.summary).removeClass('d-none');
    } else {
        $('#detailModalSummary').text('').addClass('d-none');
    }

    if (item.content_html && item.content_html.trim()) {
        $('#detailModalContent').html(item.content_html);
    } else {
        $('#detailModalContent').html('<p class="text-muted mb-0">No additional details. Please use the external link below if available.</p>');
    }

    const $extBtn = $('#detailModalExternalBtn');
    if (isSafeExternalUrl(item.link_url)) {
        $extBtn.attr('href', item.link_url).removeClass('d-none');
    } else {
        $extBtn.attr('href', '#').addClass('d-none');
    }

    const modalEl = document.getElementById('announcementDetailModal');
    if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

// ==========================================================================
// 1. Google 雲端試算表設定與核心常數
// ==========================================================================
const SPREADSHEET_ID = {
    RES: APP_CONFIG.SHEETS.RES
};

const GAS_DEPLOY_ID = {
    RES: APP_CONFIG.GAS.RES
};

const SHEET_NAMES = {
    ANNOUNCEMENTS: APP_CONFIG.SHEET_NAMES.RES.ANNOUNCEMENTS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    announcements: [],
    filterCountry: 'ALL',
    filterCategory: 'ALL',
    filterPublisher: 'ALL',
    filterExpired: 'ALL',
    searchKeyword: ''
};

let dataTableAnnouncement = null;

// ==========================================================================
// 3. 市場連動公告類型與標籤字典 (對齊試算表與 brd-announcements.js)
// ==========================================================================
const MARKET_CATEGORY_PRESETS = {
    TW: ['重要', '活動', '權益', '產品', '法務', '其他'],
    MY: ['Important', 'Activity', 'Benefit', 'Product', 'Legal', 'Other'],
    ALL: ['重要', '活動', '權益', '產品', '法務', '其他', 'Important', 'Activity', 'Benefit', 'Product', 'Legal', 'Other']
};

const CATEGORY_BADGE_MAP = {
    '重要':     { label: '重要', cls: 'badge-danger-subtle' },
    '活動':     { label: '活動', cls: 'badge-primary-subtle' },
    '權益':     { label: '權益', cls: 'badge-info-subtle' },
    '產品':     { label: '產品', cls: 'badge-success-subtle' },
    '法務':     { label: '法務', cls: 'badge-warning-subtle' },
    '其他':     { label: '其他', cls: 'badge-secondary-subtle' },
    Important:  { label: 'Important', cls: 'badge-danger-subtle' },
    Activity:   { label: 'Activity', cls: 'badge-primary-subtle' },
    Benefit:    { label: 'Benefit', cls: 'badge-info-subtle' },
    Product:    { label: 'Product', cls: 'badge-success-subtle' },
    Legal:      { label: 'Legal', cls: 'badge-warning-subtle' },
    Other:      { label: 'Other', cls: 'badge-secondary-subtle' },
    PROMOTION:  { label: '促銷活動', cls: 'badge-primary-subtle' },
    TEAM:       { label: '系統團隊', cls: 'badge-info-subtle' },
    PRICE:      { label: '調價異動', cls: 'badge-danger-subtle' },
    POLICY:     { label: '規章法務', cls: 'badge-warning-subtle' }
};

const STATUS_BADGE_MAP = {
    '已發布':   { label: '已發布', cls: 'badge-success-subtle' },
    '草稿':     { label: '草稿', cls: 'badge-secondary-subtle' },
    '已下架':   { label: '已下架', cls: 'badge-muted-subtle' },
    PUBLISHED:  { label: '已發布', cls: 'badge-success-subtle' },
    DRAFT:      { label: '草稿', cls: 'badge-secondary-subtle' },
    SCHEDULED:  { label: '排程中', cls: 'badge-info-subtle' },
    ARCHIVED:   { label: '已下架', cls: 'badge-muted-subtle' }
};

function normalizePublisherUnit(val) {
    const v = String(val || '').trim();
    if (v === 'COMPANY' || v === '葡眾官方') return '葡眾官方';
    if (v === 'TEAM' || v === '團隊自營') return '團隊自營';
    return v || '葡眾官方';
}

function normalizeTargetScope(val) {
    const v = String(val || '').trim();
    if (v === 'ALL' || v === 'PUBLIC' || v === '公開' || v === '全部') return '全部';
    if (v === 'TEAM' || v === '團隊夥伴') return '團隊夥伴';
    if (v === 'CORE' || v === '核心幹部') return '核心幹部';
    return v || '全部';
}

function normalizeStatus(val) {
    const v = String(val || '').trim();
    const upper = v.toUpperCase();
    if (upper === 'PUBLISHED' || upper === 'SCHEDULED' || v === '已發布') return '已發布';
    if (upper === 'DRAFT' || v === '草稿' || v === '草稿中') return '草稿';
    if (upper === 'ARCHIVED' || v === '已下架' || v === '已封存') return '已下架';
    return v || '已發布';
}

// ==========================================================================
// 4. 生命週期初始化 (對接共用 AppReady)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.RES);
    }

    bindUIEvents();
    syncCategoryFilterOptions('ALL', 'ALL');
    syncModalCategoryOptions('TW');
    await fetchGoogleSheetsData();
});

// ==========================================================================
// 5. 資料讀取引擎
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');

    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.ANNOUNCEMENTS);

        if (!rawRows || rawRows.length === 0) {
            appState.announcements = [];
            syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);
            refreshView();
            AppToast.info(`試算表『${SHEET_NAMES.ANNOUNCEMENTS}』目前無任何公告資料。`);
            return;
        }

        appState.announcements = parseAnnouncementsTable(rawRows);
        syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);
        refreshView();
        AppToast.success(`已成功自 Google 試算表同步 ${appState.announcements.length} 筆公告`);
    } catch (err) {
        console.error('Google Sheets 公告讀取失敗:', err);
        appState.announcements = [];
        refreshView();
        AppToast.error(`試算表同步中斷：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseAnnouncementsTable(rows) {
    return rows.map((r, idx) => {
        const rawPinned = getVal(r, 10, 'N').toUpperCase();
        const isPinned = (rawPinned === 'Y' || rawPinned === 'TRUE' || rawPinned === '1' || rawPinned === '是');

        return {
            announcement_id:  getVal(r, 0, `ANN-ROW-${idx + 1}`),
            publisher_unit:   normalizePublisherUnit(getVal(r, 1, '葡眾官方')),
            country_code:     getVal(r, 2, 'TW').toUpperCase(),
            category:         getVal(r, 3, '重要'),
            title:            getVal(r, 4, ''),
            summary:          getVal(r, 5, ''),
            content_html:     getVal(r, 6, ''),
            cover_image_url:  getVal(r, 7, ''),
            link_url:         getVal(r, 8, '#') || '#',
            target_scope:     normalizeTargetScope(getVal(r, 9, '全部')),
            is_pinned:        isPinned,
            status:           normalizeStatus(getVal(r, 11, '已發布')),
            publish_start_at: getVal(r, 12, ''),
            publish_end_at:   getVal(r, 13, ''),
            view_count:       parseInt(getVal(r, 14, '0'), 10) || 0,
            created_by:       getVal(r, 15, 'SYSTEM'),
            created_at:       getVal(r, 16, ''),
            modified_by:      getVal(r, 17, 'SYSTEM'),
            modified_at:      getVal(r, 18, '')
        };
    }).filter(a => a.announcement_id && a.title);
}

// ==========================================================================
// 6. 工具函式與市場連動邏輯
// ==========================================================================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getCurrentOperatorEmail() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return 'SYSTEM';
        return JSON.parse(raw).user || 'SYSTEM';
    } catch (e) {
        return 'SYSTEM';
    }
}

function getNowIsoMinute() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function formatDisplayDateTime(str) {
    if (!str) return '即時發布';
    return String(str).replace('T', ' ').slice(0, 16);
}

function formatInputDateTime(str) {
    if (!str) return '';
    const normalized = String(str).trim().replace(/\//g, '-').replace(' ', 'T');
    return normalized.length >= 16 ? normalized.slice(0, 16) : normalized;
}

function isAnnouncementExpired(item) {
    if (item.status === '已下架' || item.status === 'ARCHIVED') return true;
    if (!item.publish_end_at) return false;
    const endDate = new Date(String(item.publish_end_at).trim().replace(/\//g, '-').replace(' ', 'T'));
    if (isNaN(endDate.getTime())) return false;
    return endDate.getTime() < Date.now();
}

/**
 * 依據指定市場取得「預設選項 + 現有試算表實際出現的類型」聯集
 */
function getCategoriesForMarket(marketFilter) {
    const normalized = marketFilter === 'GLOBAL' ? 'ALL' : (marketFilter || 'ALL');
    const baseList = MARKET_CATEGORY_PRESETS[normalized] || MARKET_CATEGORY_PRESETS.ALL;
    const merged = [...baseList];

    appState.announcements.forEach(a => {
        if (!a.category) return;
        const matchesMarket = (normalized === 'ALL') || (a.country_code === normalized);
        if (matchesMarket && !merged.includes(a.category)) {
            merged.push(a.category);
        }
    });

    return merged;
}

function getCategoryOptionText(cat) {
    const cfg = CATEGORY_BADGE_MAP[cat];
    if (cfg && cfg.label !== cat) {
        return `${cfg.label} (${cat})`;
    }
    return cat;
}

/**
 * 連動更新上方篩選「公告類型」下拉選單
 */
function syncCategoryFilterOptions(marketFilter, desiredValue = 'ALL') {
    const categories = getCategoriesForMarket(marketFilter);
    const $select = $('#filterCategory').empty();
    $select.append('<option value="ALL">全部類型</option>');

    categories.forEach(cat => {
        $select.append(`<option value="${escapeHtml(cat)}">${escapeHtml(getCategoryOptionText(cat))}</option>`);
    });

    if (desiredValue !== 'ALL' && categories.includes(desiredValue)) {
        $select.val(desiredValue);
        appState.filterCategory = desiredValue;
    } else {
        $select.val('ALL');
        appState.filterCategory = 'ALL';
    }
}

/**
 * 連動更新編輯 Modal「公告類型」下拉選單
 */
function syncModalCategoryOptions(countryCode, desiredValue = null) {
    const categories = getCategoriesForMarket(countryCode);
    const $select = $('#fieldCategory').empty();

    categories.forEach(cat => {
        $select.append(`<option value="${escapeHtml(cat)}">${escapeHtml(getCategoryOptionText(cat))}</option>`);
    });

    if (desiredValue) {
        if (!categories.includes(desiredValue)) {
            $select.append(`<option value="${escapeHtml(desiredValue)}">${escapeHtml(getCategoryOptionText(desiredValue))}</option>`);
        }
        $select.val(desiredValue);
    } else if (categories.length > 0) {
        $select.val(categories[0]);
    }
}

function generateNextAnnouncementId() {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const datePrefix = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
    const pattern = new RegExp(`^ANN-${datePrefix}-(\\d+)$`);
    let maxSeq = 0;

    appState.announcements.forEach(item => {
        const m = String(item.announcement_id || '').match(pattern);
        if (m) {
            const seq = parseInt(m[1], 10);
            if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
    });

    return `ANN-${datePrefix}-${String(maxSeq + 1).padStart(3, '0')}`;
}

function buildAnnouncementRow(item) {
    return [
        item.announcement_id,
        item.publisher_unit,
        item.country_code,
        item.category,
        item.title,
        item.summary || '',
        item.content_html || '',
        item.cover_image_url || '',
        item.link_url || '#',
        item.target_scope,
        item.is_pinned ? 'Y' : 'N',
        item.status,
        item.publish_start_at || '',
        item.publish_end_at || '',
        String(item.view_count || 0),
        item.created_by || getCurrentOperatorEmail(),
        item.created_at || getNowIsoMinute(),
        item.modified_by || getCurrentOperatorEmail(),
        item.modified_at || getNowIsoMinute()
    ];
}

// ==========================================================================
// 7. 介面事件綁定與視圖渲染
// ==========================================================================
function bindUIEvents() {
    $('#filterCountry').on('change', function() {
        appState.filterCountry = $(this).val();
        syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);
        refreshView();
    });

    $('#filterCategory').on('change', function() {
        appState.filterCategory = $(this).val();
        refreshView();
    });

    $('#filterPublisher').on('change', function() {
        appState.filterPublisher = $(this).val();
        refreshView();
    });

    $('#filterExpired').on('change', function() {
        appState.filterExpired = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function() {
        appState.searchKeyword = $(this).val().toLowerCase().trim();
        refreshView();
    });

    // 編輯視窗：所屬市場連動公告類型
    $('#fieldCountry').on('change', function() {
        syncModalCategoryOptions($(this).val());
    });

    $('#btnResetFilters').on('click', function() {
        appState.filterCountry   = 'ALL';
        appState.filterCategory  = 'ALL';
        appState.filterPublisher = 'ALL';
        appState.filterExpired   = 'ALL';
        appState.searchKeyword   = '';

        $('#filterCountry').val('ALL');
        syncCategoryFilterOptions('ALL', 'ALL');
        $('#filterPublisher').val('ALL');
        $('#filterExpired').val('ALL');
        $('#quickSearch').val('');

        refreshView();
    });

    $('button[data-bs-target="#paneTableView"]').on('shown.bs.tab', function() {
        if (dataTableAnnouncement) {
            dataTableAnnouncement.columns.adjust();
        }
    });
}

function refreshView() {
    const filtered = getFilteredList();
    renderStats(appState.announcements);
    renderGridCards(filtered);
    renderAnnouncementDataTable(filtered);
}

function getFilteredList() {
    return appState.announcements
        .filter(a => {
            if (appState.filterCountry !== 'ALL') {
                const targetCountry = appState.filterCountry === 'GLOBAL' ? 'ALL' : appState.filterCountry;
                if (a.country_code !== targetCountry) return false;
            }
            if (appState.filterCategory !== 'ALL' && a.category !== appState.filterCategory) {
                return false;
            }
            if (appState.filterPublisher !== 'ALL' && a.publisher_unit !== appState.filterPublisher) {
                return false;
            }
            if (appState.filterExpired !== 'ALL') {
                const expired = isAnnouncementExpired(a);
                if (appState.filterExpired === 'EXPIRED' && !expired) return false;
                if (appState.filterExpired === 'VALID' && expired) return false;
            }
            if (appState.searchKeyword) {
                const haystack = `${a.announcement_id} ${a.title} ${a.summary} ${a.category}`.toLowerCase();
                if (!haystack.includes(appState.searchKeyword)) return false;
            }
            return true;
        })
        .sort((a, b) => {
            if (a.is_pinned !== b.is_pinned) return a.is_pinned ? -1 : 1;
            return String(b.publish_start_at || '').localeCompare(String(a.publish_start_at || ''));
        });
}

function renderStats(list) {
    const twCount        = list.filter(a => a.country_code === 'TW').length;
    const myCount        = list.filter(a => a.country_code === 'MY').length;
    const allCount       = list.filter(a => a.country_code === 'ALL').length;
    const pinnedCount    = list.filter(a => a.is_pinned).length;
    const draftCount     = list.filter(a => a.status === '草稿' || a.status === 'DRAFT' || a.status === 'SCHEDULED').length;
    const publishedCount = list.filter(a => a.status === '已發布' || a.status === 'PUBLISHED').length;

    $('#statTwCount').text(twCount);
    $('#statMyCount').text(myCount);
    $('#statAllCount').text(allCount);
    $('#statPinnedCount').text(pinnedCount);
    $('#statDraftCount').text(draftCount);
    $('#statPublishedCount').text(publishedCount);
}

function getCategoryBadge(category) {
    const cfg = CATEGORY_BADGE_MAP[category] || { label: category, cls: 'badge-secondary-subtle' };
    return `<span class="badge ${cfg.cls}">${escapeHtml(cfg.label)}</span>`;
}

function getStatusBadge(status, isExpired) {
    const cfg = STATUS_BADGE_MAP[status] || { label: status, cls: 'badge-secondary-subtle' };
    const expBadge = isExpired ? ' <span class="badge badge-danger-subtle">已失效</span>' : '';
    return `<span class="badge ${cfg.cls}">${escapeHtml(cfg.label)}</span>${expBadge}`;
}

function getCountryIconAndLabel(countryCode) {
    if (countryCode === 'MY') return '<span class="flag-icon flag-my"></span>';
    if (countryCode === 'ALL') return '<i class="fa-solid fa-globe text-primary"></i>';
    return '<span class="flag-icon flag-tw"></span>';
}

function renderGridCards(list) {
    const $container = $('#announcementGridContainer').empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12 text-center py-5 glass-panel">
                <i class="fa-solid fa-bullhorn fa-3x text-secondary mb-3"></i>
                <div class="text-secondary">查無符合條件之公告資料</div>
            </div>
        `);
        return;
    }

    list.forEach(a => {
        const idEsc       = escapeHtml(a.announcement_id);
        const titleEsc    = escapeHtml(a.title);
        const summaryText = a.summary ? escapeHtml(a.summary) : '<span class="text-muted">無摘要</span>';
        const countryIcon = getCountryIconAndLabel(a.country_code);
        const catBadge    = getCategoryBadge(a.category);
        const expired     = isAnnouncementExpired(a);
        const statusBadge = getStatusBadge(a.status, expired);
        const pubLabel    = normalizePublisherUnit(a.publisher_unit);
        const scopeLabel  = normalizeTargetScope(a.target_scope);
        const safeExtUrl  = sanitizeUrl(a.link_url, '');
        const hasExtLink  = Boolean(safeExtUrl);

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100">
                    <div class="card-body d-flex flex-column justify-content-between">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <div class="d-flex align-items-center gap-2">
                                    ${countryIcon}
                                    <span class="text-key">${idEsc}</span>
                                    ${a.is_pinned ? '<i class="fa-solid fa-thumbtack text-warning" title="置頂公告"></i>' : ''}
                                </div>
                                <div class="d-flex align-items-center gap-1">
                                    ${catBadge}
                                    ${statusBadge}
                                </div>
                            </div>

                            <h5 class="fw-bold text-white mb-2 text-truncate" title="${titleEsc}">
                                ${titleEsc}
                            </h5>

                            <div class="small text-secondary mb-2">
                                <i class="fa-solid fa-building me-1"></i>單位：${pubLabel} ｜ 對象：${scopeLabel}
                            </div>

                            <div class="small text-secondary mb-2">
                                <i class="fa-solid fa-clock me-1"></i>上架：${escapeHtml(formatDisplayDateTime(a.publish_start_at))}
                            </div>

                            <div class="small text-secondary mb-2 text-truncate" title="${escapeHtml(a.summary || '')}">
                                <i class="fa-solid fa-align-left me-1"></i>摘要：${summaryText}
                            </div>
                        </div>

                        <div class="d-flex justify-content-between align-items-center pt-2 border-top border-primary">
                            <div class="d-flex gap-1">
                                <button type="button" class="btn ${a.is_pinned ? 'btn-warning' : 'btn-outline-secondary'} btn-sm py-1 px-2" onclick="togglePinAnnouncement('${idEsc}')" title="${a.is_pinned ? '取消置頂' : '設為置頂'}">
                                    <i class="fa-solid fa-thumbtack me-1"></i>${a.is_pinned ? '已置頂' : '置頂'}
                                </button>
                                ${hasExtLink ? `
                                    <a href="${escapeHtml(safeExtUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary btn-sm py-1 px-2" title="開啟外部連結">
                                        <i class="fa-solid fa-arrow-up-right-from-square"></i>
                                    </a>
                                ` : ''}
                            </div>
                            <div class="d-flex gap-1">
                                <button type="button" class="btn btn-outline-secondary btn-sm py-1 px-2" onclick="openEditModal('${idEsc}')" title="編輯公告">
                                    <i class="fa-solid fa-pen"></i>
                                </button>
                                <button type="button" class="btn btn-outline-danger btn-sm py-1 px-2 ms-1" onclick="deleteAnnouncementItem('${idEsc}')" title="刪除公告">
                                    <i class="fa-solid fa-trash-can"></i>
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        $container.append(cardHtml);
    });
}

function renderAnnouncementDataTable(list) {
    const formatted = list.map(a => formatTableRow(a));

    if (dataTableAnnouncement) {
        dataTableAnnouncement.clear();
        dataTableAnnouncement.rows.add(formatted);
        dataTableAnnouncement.draw();
    } else {
        dataTableAnnouncement = $('#tableAnnouncement').DataTable({
            data: formatted,
            autoWidth: false,
            order: [],
            pageLength: -1,
            columns: [
                { data: 'title', width: '280px' },
                { data: 'category', className: 'text-center', width: '110px' },
                { data: 'country', className: 'text-center', width: '100px' },
                { data: 'publisher_scope', width: '170px' },
                { data: 'publish_time', width: '150px' },
                { data: 'status', className: 'text-center', width: '105px' },
                { data: 'actions', className: 'text-center', width: '115px', orderable: false }
            ]
        });
    }
}

function formatTableRow(a) {
    const idEsc      = escapeHtml(a.announcement_id);
    const titleEsc   = escapeHtml(a.title);
    const pinIcon    = a.is_pinned ? '<i class="fa-solid fa-thumbtack text-warning me-1" title="置頂"></i>' : '';
    const pubLabel   = normalizePublisherUnit(a.publisher_unit);
    const scopeLabel = normalizeTargetScope(a.target_scope);
    const expired    = isAnnouncementExpired(a);

    return {
        title: `
            <div class="cell-wrap">
                <div class="fw-bold text-white">${pinIcon}${titleEsc}</div>
                <div class="small text-key font-monospace">${idEsc}</div>
            </div>
        `,
        category: getCategoryBadge(a.category),
        country:  getCountryIconAndLabel(a.country_code),
        publisher_scope: `
            <div class="small text-white">${pubLabel}</div>
            <div class="small text-muted">${scopeLabel}</div>
        `,
        publish_time: `<span class="small">${escapeHtml(formatDisplayDateTime(a.publish_start_at))}</span>`,
        status: getStatusBadge(a.status, expired),
        actions: `
            <div class="d-flex justify-content-center gap-1">
                <button type="button" class="btn btn-outline-secondary btn-sm py-1 px-2" onclick="openEditModal('${idEsc}')" title="編輯">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button type="button" class="btn btn-outline-danger btn-sm py-1 px-2" onclick="deleteAnnouncementItem('${idEsc}')" title="刪除">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `
    };
}

// ==========================================================================
// 8. CRUD Modal 與操作函式
// ==========================================================================
function openAddAnnouncementModal() {
    $('#formAnnouncement')[0].reset();
    $('#formMode').val('add');
    $('#fieldCreatedAt').val('');
    $('#fieldCreatedBy').val('');

    $('#fieldId').val(generateNextAnnouncementId());
    $('#fieldPublisher').val('團隊自營');
    $('#fieldCountry').val('TW');
    syncModalCategoryOptions('TW');
    $('#fieldScope').val('全部');
    $('#fieldStatus').val('已發布');
    $('#fieldLinkUrl').val('#');
    $('#fieldViewCount').val('0');
    $('#fieldPublishStart').val(getNowIsoMinute());
    $('#fieldPublishEnd').val('');
    $('#fieldIsPinned').prop('checked', false);

    $('#modalAnnouncementModalLabel').html('<i class="fa-solid fa-bullhorn text-primary me-1"></i>發布新公告');
    new bootstrap.Modal(document.getElementById('modalAnnouncement')).show();
}

function openEditModal(annId) {
    const item = appState.announcements.find(a => a.announcement_id === annId);
    if (!item) return;

    $('#formMode').val('edit');
    $('#fieldCreatedAt').val(item.created_at || '');
    $('#fieldCreatedBy').val(item.created_by || '');

    const country = item.country_code || 'TW';
    $('#fieldId').val(item.announcement_id);
    $('#fieldPublisher').val(normalizePublisherUnit(item.publisher_unit));
    $('#fieldCountry').val(country);
    syncModalCategoryOptions(country, item.category || '');
    $('#fieldScope').val(normalizeTargetScope(item.target_scope));
    $('#fieldStatus').val(normalizeStatus(item.status));
    $('#fieldTitle').val(item.title || '');
    $('#fieldSummary').val(item.summary || '');
    $('#fieldCoverUrl').val(item.cover_image_url || '');
    $('#fieldLinkUrl').val(item.link_url || '#');
    $('#fieldContentHtml').val(item.content_html || '');
    $('#fieldPublishStart').val(formatInputDateTime(item.publish_start_at));
    $('#fieldPublishEnd').val(formatInputDateTime(item.publish_end_at));
    $('#fieldViewCount').val(item.view_count || 0);
    $('#fieldIsPinned').prop('checked', item.is_pinned === true);

    $('#modalAnnouncementModalLabel').html(`<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯公告 [${escapeHtml(item.announcement_id)}]`);
    new bootstrap.Modal(document.getElementById('modalAnnouncement')).show();
}

async function saveAnnouncementItem() {
    const title       = ($('#fieldTitle').val() || '').trim();
    const contentHtml = ($('#fieldContentHtml').val() || '').trim();

    if (!title) {
        AppToast.warning('請輸入公告主標題');
        $('#fieldTitle').focus();
        return;
    }
    if (!contentHtml) {
        AppToast.warning('請輸入公告詳細內容');
        $('#fieldContentHtml').focus();
        return;
    }

    const mode     = $('#formMode').val();
    const annId    = ($('#fieldId').val() || '').trim();
    const operator = getCurrentOperatorEmail();
    const nowIso   = getNowIsoMinute();

    const updatedItem = {
        announcement_id:  annId,
        publisher_unit:   $('#fieldPublisher').val(),
        country_code:     $('#fieldCountry').val(),
        category:         $('#fieldCategory').val(),
        title:            title,
        summary:          ($('#fieldSummary').val() || '').trim(),
        content_html:     contentHtml,
        cover_image_url:  ($('#fieldCoverUrl').val() || '').trim(),
        link_url:         ($('#fieldLinkUrl').val() || '#').trim() || '#',
        target_scope:     $('#fieldScope').val(),
        is_pinned:        $('#fieldIsPinned').is(':checked'),
        status:           $('#fieldStatus').val(),
        publish_start_at: $('#fieldPublishStart').val() || nowIso,
        publish_end_at:   $('#fieldPublishEnd').val() || '',
        view_count:       parseInt($('#fieldViewCount').val(), 10) || 0,
        created_by:       $('#fieldCreatedBy').val() || operator,
        created_at:       $('#fieldCreatedAt').val() || nowIso,
        modified_by:      operator,
        modified_at:      nowIso
    };

    const rowData = buildAnnouncementRow(updatedItem);

    try {
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.ANNOUNCEMENTS, annId, rowData, GAS_DEPLOY_ID.RES);
            appState.announcements.unshift(updatedItem);
            AppToast.success(`公告【${annId}】已成功發布！`);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.ANNOUNCEMENTS, annId, rowData, GAS_DEPLOY_ID.RES);
            const idx = appState.announcements.findIndex(a => a.announcement_id === annId);
            if (idx !== -1) {
                appState.announcements[idx] = updatedItem;
            }
            AppToast.success(`公告【${annId}】已更新儲存！`);
        }

        syncCategoryFilterOptions(appState.filterCountry, appState.filterCategory);

        const modalEl = document.getElementById('modalAnnouncement');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        refreshView();
    } catch (err) {
        AppToast.error(`儲存失敗：${err.message}`);
    }
}

async function togglePinAnnouncement(annId) {
    const idx = appState.announcements.findIndex(a => a.announcement_id === annId);
    if (idx === -1) return;

    const item = { ...appState.announcements[idx] };
    item.is_pinned   = !item.is_pinned;
    item.modified_by = getCurrentOperatorEmail();
    item.modified_at = getNowIsoMinute();

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.ANNOUNCEMENTS, annId, buildAnnouncementRow(item), GAS_DEPLOY_ID.RES);
        appState.announcements[idx] = item;
        refreshView();
        AppToast.success(item.is_pinned ? `已將【${annId}】設為置頂` : `已取消【${annId}】置頂`);
    } catch (err) {
        AppToast.error(`置頂切換失敗：${err.message}`);
    }
}

function deleteAnnouncementItem(annId) {
    const item = appState.announcements.find(a => a.announcement_id === annId);
    if (!item) return;

    AppDialog.confirm(
        `確定要刪除公告「${escapeHtml(item.title)}」(${escapeHtml(annId)}) 嗎？此操作將同步自雲端試算表移除。`,
        async () => {
            try {
                await SheetAdapter.deleteRow(SHEET_NAMES.ANNOUNCEMENTS, annId, GAS_DEPLOY_ID.RES);
                appState.announcements = appState.announcements.filter(a => a.announcement_id !== annId);
                refreshView();
                AppToast.success(`公告【${annId}】已刪除`);
            } catch (err) {
                AppToast.error(`刪除失敗：${err.message}`);
            }
        },
        { title: '確認刪除公告', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

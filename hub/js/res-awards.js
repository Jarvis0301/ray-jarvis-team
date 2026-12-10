// ==========================================================================
// 榮祥團隊核心版 - 大事榮譽管理中樞 (res-awards.js)
// 對接 RES 試算表 (公司大事記 + 榮譽獎項) 與 SheetAdapter / AppDialog / AppToast
// ==========================================================================

const SPREADSHEET_ID = {
    RES: APP_CONFIG.SHEETS.RES
};

const GAS_DEPLOY_ID = {
    RES: APP_CONFIG.GAS.RES
};

const SHEET_NAMES = {
    MILESTONES: APP_CONFIG.SHEET_NAMES.RES.MILESTONES,
    AWARDS: APP_CONFIG.SHEET_NAMES.RES.AWARDS
};

// ==========================================================================
// 1. 系統狀態與對照字典
// ==========================================================================
const AWARD_CAT_MAP = {
    SNQ: { label: 'SNQ 國家品質標章', cls: 'badge-warning-subtle' },
    ITEX: { label: 'ITEX 國際發明展', cls: 'badge-info-subtle' },
    ESG: { label: 'ESG 永續企業', cls: 'badge-success-subtle' },
    BRAND: { label: '標竿生技品牌', cls: 'badge-primary-subtle' }
};

let appState = {
    milestones: [],
    awards: [],
    matrixMode: 'AWARDS' // 'AWARDS' | 'MILESTONES'
};

let matrixTableInstance = null;
let isInitialized = false;

// ==========================================================================
// 2. 共用工具函式
// ==========================================================================
function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function parseBoolFlag(raw) {
    const val = String(raw ?? '').trim().toUpperCase();
    if (val === 'FALSE' || val === '0' || val === 'N' || val === '否') return false;
    return true;
}

function getNowTimestamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function formatDateForSheet(dateStr) {
    const clean = String(dateStr || '').trim();
    if (!clean) return '';
    return clean.replace(/-/g, '/');
}

function formatDateForInput(dateStr) {
    const clean = String(dateStr || '').trim();
    if (!clean) return '';
    return clean.replace(/\//g, '-');
}

function resolveImageUrl(url) {
    const clean = String(url ?? '').trim();
    if (!clean) return '';
    const driveMatch = clean.match(/\/d\/([a-zA-Z0-9_-]+)/) || clean.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return clean;
}

function getCountryBadge(countryCode) {
    const code = String(countryCode || 'TW').toUpperCase();
    if (code === 'GLOBAL') {
        return '<span class="badge badge-primary-subtle font-monospace me-1">GLOBAL</span>';
    }
    if (window.UIBadges?.common?.country) {
        return UIBadges.common.country(code);
    }
    switch (code) {
        case 'TW': return '<span class="badge badge-cyan-subtle font-monospace me-1">TW</span>';
        case 'MY': return '<span class="badge badge-yellow-subtle font-monospace me-1">MY</span>';
        default: return '<span class="badge badge-gray-subtle font-monospace me-1">未設定</span>';
    }
}

function getAwardCategoryBadge(catCode) {
    const code = String(catCode || 'BRAND').toUpperCase();
    const cfg = AWARD_CAT_MAP[code] || { label: code, cls: 'badge-secondary-subtle' };
    return `<span class="badge ${cfg.cls}">${escapeHtml(cfg.label)}</span>`;
}

function getActiveStatusBadge(isActive) {
    if (window.UIBadges?.common?.boolean) {
        return UIBadges.common.boolean(isActive, '啟用中', '已隱藏');
    }
    return isActive
        ? '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>啟用中</span>'
        : '<span class="badge badge-danger-subtle"><i class="fa-solid fa-ban me-1"></i>已隱藏</span>';
}

function generateNextMilestoneId(year) {
    const yr = String(year || new Date().getFullYear()).trim();
    const prefix = `MS_${yr}_`;
    const seqs = appState.milestones
        .filter(m => String(m.milestone_id).startsWith(prefix))
        .map(m => parseInt(String(m.milestone_id).replace(prefix, ''), 10))
        .filter(n => !isNaN(n));
    const nextSeq = seqs.length > 0 ? Math.max(...seqs) + 1 : 1;
    return `${prefix}${String(nextSeq).padStart(2, '0')}`;
}

function generateNextAwardId() {
    const seqs = appState.awards
        .map(a => {
            const m = String(a.award_id).match(/(\d+)$/);
            return m ? parseInt(m[1], 10) : 0;
        })
        .filter(n => !isNaN(n));
    const nextSeq = seqs.length > 0 ? Math.max(...seqs) + 1 : 1;
    return `AWD_${String(nextSeq).padStart(2, '0')}`;
}

// ==========================================================================
// 3. 系統生命週期與事件綁定
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.RES);
    }
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    bindUIEvents();
    await fetchGoogleSheetsData();
}

function bindUIEvents() {
    $('.form-filter-control').on('change input', () => {
        refreshView();
    });

    $('#btnResetFilters').on('click', () => {
        $('#filterCountry').val('ALL');
        $('#filterYear').val('ALL');
        $('#filterAwardCategory').val('ALL');
        $('#filterActiveStatus').val('ALL');
        $('#filterKeyword').val('');
        refreshView();
    });

    $('#btnShowAwardsTable').on('click', () => {
        appState.matrixMode = 'AWARDS';
        $('#btnShowAwardsTable').addClass('btn-primary active').removeClass('btn-outline-primary');
        $('#btnShowMilestonesTable').addClass('btn-outline-primary').removeClass('btn-primary active');
        renderMatrixTable();
    });

    $('#btnShowMilestonesTable').on('click', () => {
        appState.matrixMode = 'MILESTONES';
        $('#btnShowMilestonesTable').addClass('btn-primary active').removeClass('btn-outline-primary');
        $('#btnShowAwardsTable').addClass('btn-outline-primary').removeClass('btn-primary active');
        renderMatrixTable();
    });

    // 切換至稽核總表頁籤時校準 DataTables 欄寬
    $('#tab-matrix-link').on('shown.bs.tab', () => {
        if (matrixTableInstance) {
            matrixTableInstance.columns.adjust();
        }
    });

    // 新增模式變更年份時自動更新建議編號
    $('#ms_year').on('change', () => {
        if ($('#ms_mode').val() === 'add') {
            $('#ms_id').val(generateNextMilestoneId($('#ms_year').val()));
        }
    });
}

// ==========================================================================
// 4. Google Sheets 讀取與雙表解析引擎
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取大事榮譽雲端資料庫...', '載入中...');

    try {
        const [rawMilestones, rawAwards] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.MILESTONES).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.RES, SHEET_NAMES.AWARDS).catch(() => [])
        ]);

        appState.milestones = parseMilestonesTable(rawMilestones);
        appState.awards = parseAwardsTable(rawAwards);

        populateYearFilterOptions();
        refreshView();
        AppToast.success('大事榮譽資料庫同步完成');
    } catch (err) {
        console.error('[res-awards] 資料讀取失敗:', err);
        AppToast.error(`讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseMilestonesTable(rows) {
    return rows.map((r, idx) => ({
        milestone_id: getVal(r, 0, `MS_${idx + 1}`),
        country_code: getVal(r, 1, 'TW').toUpperCase(),
        event_year: parseInt(getVal(r, 2, '0'), 10) || 0,
        event_date: formatDateForSheet(getVal(r, 3, '')),
        title: getVal(r, 4, ''),
        description: getVal(r, 5, ''),
        image_url: getVal(r, 6, ''),
        highlight_tag: getVal(r, 7, ''),
        display_order: parseInt(getVal(r, 8, '999'), 10) || 999,
        is_active: parseBoolFlag(getVal(r, 9, 'Y')),
        created_by: getVal(r, 10, 'SYSTEM'),
        created_at: getVal(r, 11, ''),
        modified_by: getVal(r, 12, 'SYSTEM'),
        modified_at: getVal(r, 13, '')
    })).filter(m => m.milestone_id !== '' && (m.title !== '' || m.description !== ''));
}

function parseAwardsTable(rows) {
    return rows.map((r, idx) => ({
        award_id: getVal(r, 0, `AWD_${idx + 1}`),
        country_code: getVal(r, 1, 'TW').toUpperCase(),
        award_name: getVal(r, 2, ''),
        issuing_org: getVal(r, 3, ''),
        awarded_year: parseInt(getVal(r, 4, '0'), 10) || 0,
        awarded_date: formatDateForSheet(getVal(r, 5, '')),
        award_category: getVal(r, 6, 'SNQ').toUpperCase(),
        badge_img_url: getVal(r, 7, ''),
        description: getVal(r, 8, ''),
        display_order: parseInt(getVal(r, 9, '999'), 10) || 999,
        is_active: parseBoolFlag(getVal(r, 10, 'Y')),
        created_by: getVal(r, 11, 'SYSTEM'),
        created_at: getVal(r, 12, ''),
        modified_by: getVal(r, 13, 'SYSTEM'),
        modified_at: getVal(r, 14, '')
    })).filter(a => a.award_id !== '' && (a.award_name !== '' || a.issuing_org !== ''));
}

function buildMilestoneRowArray(item) {
    return [
        item.milestone_id,
        item.country_code,
        item.event_year,
        formatDateForSheet(item.event_date),
        item.title,
        item.description,
        item.image_url,
        item.highlight_tag,
        item.display_order,
        item.is_active ? 'Y' : 'N',
        item.created_by,
        item.created_at,
        item.modified_by,
        item.modified_at
    ];
}

function buildAwardRowArray(item) {
    return [
        item.award_id,
        item.country_code,
        item.award_name,
        item.issuing_org,
        item.awarded_year,
        formatDateForSheet(item.awarded_date),
        item.award_category,
        item.badge_img_url,
        item.description,
        item.display_order,
        item.is_active ? 'Y' : 'N',
        item.created_by,
        item.created_at,
        item.modified_by,
        item.modified_at
    ];
}

// ==========================================================================
// 5. 篩選與 HUD 指標更新
// ==========================================================================
function populateYearFilterOptions() {
    const $select = $('#filterYear');
    const prevVal = $select.val() || 'ALL';
    const yearSet = new Set();

    appState.milestones.forEach(m => { if (m.event_year) yearSet.add(String(m.event_year)); });
    appState.awards.forEach(a => { if (a.awarded_year) yearSet.add(String(a.awarded_year)); });

    const years = Array.from(yearSet).sort((a, b) => Number(b) - Number(a));
    let html = '<option value="ALL">全部年度</option>';
    years.forEach(yr => {
        html += `<option value="${escapeHtml(yr)}">${escapeHtml(yr)} 年</option>`;
    });
    $select.html(html);
    if (prevVal !== 'ALL' && years.includes(prevVal)) {
        $select.val(prevVal);
    }
}

function getFilterCriteria() {
    return {
        country: $('#filterCountry').val() || 'ALL',
        year: $('#filterYear').val() || 'ALL',
        awardCategory: $('#filterAwardCategory').val() || 'ALL',
        activeStatus: $('#filterActiveStatus').val() || 'ALL',
        keyword: ($('#filterKeyword').val() || '').trim().toLowerCase()
    };
}

function getSortableDateKey(dateStr, year) {
    const cleanDate = String(dateStr || '').trim().replace(/\//g, '-');
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return cleanDate;
    if (/^\d{4}-\d{2}$/.test(cleanDate)) return `${cleanDate}-00`;
    const yr = String(year || '0000').padStart(4, '0');
    return `${yr}-00-00`;
}

function getFilteredMilestones() {
    const f = getFilterCriteria();
    return appState.milestones
        .filter(m => {
            if (f.country !== 'ALL' && m.country_code !== f.country) return false;
            if (f.year !== 'ALL' && String(m.event_year) !== f.year) return false;
            if (f.activeStatus === 'ACTIVE' && !m.is_active) return false;
            if (f.activeStatus === 'INACTIVE' && m.is_active) return false;
            if (f.keyword) {
                const hay = `${m.milestone_id} ${m.event_year} ${m.event_date} ${m.title} ${m.highlight_tag} ${m.description}`.toLowerCase();
                if (!hay.includes(f.keyword)) return false;
            }
            return true;
        })
        .sort((a, b) => {
            const cmp = getSortableDateKey(b.event_date, b.event_year)
                .localeCompare(getSortableDateKey(a.event_date, a.event_year));
            return cmp !== 0 ? cmp : (a.display_order - b.display_order);
        });
}

function getFilteredAwards() {
    const f = getFilterCriteria();
    return appState.awards
        .filter(a => {
            if (f.country !== 'ALL' && a.country_code !== f.country) return false;
            if (f.year !== 'ALL' && String(a.awarded_year) !== f.year) return false;
            if (f.awardCategory !== 'ALL' && a.award_category !== f.awardCategory) return false;
            if (f.activeStatus === 'ACTIVE' && !a.is_active) return false;
            if (f.activeStatus === 'INACTIVE' && a.is_active) return false;
            if (f.keyword) {
                const hay = `${a.award_id} ${a.awarded_year} ${a.awarded_date} ${a.award_name} ${a.issuing_org} ${a.award_category} ${a.description}`.toLowerCase();
                if (!hay.includes(f.keyword)) return false;
            }
            return true;
        })
        .sort((a, b) => {
            const cmp = getSortableDateKey(b.awarded_date, b.awarded_year)
                .localeCompare(getSortableDateKey(a.awarded_date, a.awarded_year));
            return cmp !== 0 ? cmp : (a.display_order - b.display_order);
        });
}

function updateHudStats() {
    const allItems = [...appState.milestones, ...appState.awards];
    const twCount = allItems.filter(x => x.country_code === 'TW').length;
    const myCount = allItems.filter(x => x.country_code === 'MY').length;
    const globalCount = allItems.filter(x => x.country_code === 'GLOBAL').length;
    const activeCount = allItems.filter(x => x.is_active).length;

    $('#hud-total-milestones').text(appState.milestones.length);
    $('#hud-total-awards').text(appState.awards.length);
    $('#hud-tw-count').text(twCount);
    $('#hud-my-count').text(myCount);
    $('#hud-global-count').text(globalCount);
    $('#hud-active-count').text(activeCount);
}

// ==========================================================================
// 6. 主畫面渲染中樞 (時間軸 / 陳列館 / DataTables 矩陣)
// ==========================================================================
function refreshView() {
    updateHudStats();
    renderTimeline();
    renderVault();
    renderMatrixTable();
}

function renderTimeline() {
    const list = getFilteredMilestones();
    const $container = $('#milestoneTimelineContainer').empty();

    if (list.length === 0) {
        $container.html(`
            <div class="glass-panel p-5 text-center text-muted">
                <i class="fa-regular fa-folder-open fa-2x mb-2 d-block"></i>
                目前沒有符合篩選條件的企業大事記資料
            </div>
        `);
        return;
    }

    const html = list.map(m => {
        const imgSrc = resolveImageUrl(m.image_url);
        const imgBlock = imgSrc
            ? `<img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(m.title)}" class="timeline-thumb" onerror="this.style.display='none'">`
            : '';
        const statusBadge = getActiveStatusBadge(m.is_active);
        const tagBadge = m.highlight_tag
            ? `<span class="badge badge-primary-subtle">${escapeHtml(m.highlight_tag)}</span>`
            : '';

        return `
            <div class="timeline-node">
                <div class="timeline-dot">
                    <i class="fa-solid fa-star"></i>
                </div>
                <article class="timeline-card ${m.is_active ? '' : 'is-inactive'}">
                    <div class="d-flex flex-column flex-md-row gap-3 justify-content-between">
                        <div class="flex-grow-1">
                            <div class="d-flex flex-wrap align-items-center gap-2 mb-2">
                                <span class="badge badge-warning-subtle fw-bold">${escapeHtml(m.event_year || '----')}</span>
                                ${m.event_date ? `<span class="text-muted small"><i class="fa-regular fa-calendar me-1"></i>${escapeHtml(m.event_date)}</span>` : ''}
                                ${getCountryBadge(m.country_code)}
                                ${tagBadge}
                                ${statusBadge}
                            </div>
                            <h5 class="fw-bold text-light mb-2">${escapeHtml(m.title)}</h5>
                            <p class="text-secondary small mb-2">${escapeHtml(m.description)}</p>
                            <div class="d-flex flex-wrap align-items-center gap-2 pt-1">
                                <div class="btn-group btn-group-sm">
                                    <button type="button" class="btn btn-outline-info py-1 px-2" onclick="toggleMilestoneActive('${escapeHtml(m.milestone_id)}')" title="${m.is_active ? '隱藏' : '啟用'}">
                                        <i class="fa-solid ${m.is_active ? 'fa-eye-slash' : 'fa-eye'}"></i>
                                    </button>
                                    <button type="button" class="btn btn-outline-secondary py-1 px-2" onclick="openMilestoneModalForEdit('${escapeHtml(m.milestone_id)}')" title="編輯">
                                        <i class="fa-solid fa-pen-to-square"></i>
                                    </button>
                                    <button type="button" class="btn btn-outline-danger py-1 px-2" onclick="deleteMilestone('${escapeHtml(m.milestone_id)}')" title="刪除">
                                        <i class="fa-solid fa-trash-can"></i>
                                    </button>
                                </div>
                                <span class="text-muted small ms-auto font-monospace">${escapeHtml(m.milestone_id)} · 排序 ${m.display_order}</span>
                            </div>
                        </div>
                        ${imgBlock}
                    </div>
                </article>
            </div>
        `;
    }).join('');

    $container.html(html);
}

function renderVault() {
    const list = getFilteredAwards();
    const $container = $('#awardVaultContainer').empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-muted">
                    <i class="fa-solid fa-award fa-2x mb-2 d-block"></i>
                    目前沒有符合篩選條件的榮譽獎項資料
                </div>
            </div>
        `);
        return;
    }

    const html = list.map(a => {
        const badgeSrc = resolveImageUrl(a.badge_img_url);
        const badgeVisual = badgeSrc
            ? `<img src="${escapeHtml(badgeSrc)}" alt="${escapeHtml(a.award_name)}" class="award-badge-img" onerror="this.outerHTML='<i class=\\'fa-solid fa-award fa-2x text-warning\\'></i>'">`
            : `<i class="fa-solid fa-award fa-2x text-warning"></i>`;
        const statusBadge = getActiveStatusBadge(a.is_active);

        return `
            <div class="col-12 col-md-6 col-xl-4">
                <article class="award-vault-card ${a.is_active ? '' : 'is-inactive'}">
                    <div>
                        <div class="d-flex align-items-start gap-3 mb-3">
                            <div class="award-badge-box">${badgeVisual}</div>
                            <div class="flex-grow-1 min-w-0">
                                <div class="d-flex flex-wrap align-items-center gap-1 mb-1">
                                    <span class="badge badge-warning-subtle fw-bold">${escapeHtml(a.awarded_year || '----')}</span>
                                    ${getCountryBadge(a.country_code)}
                                    ${statusBadge}
                                </div>
                                <div class="mb-1">${getAwardCategoryBadge(a.award_category)}</div>
                            </div>
                        </div>
                        <h6 class="fw-bold text-light mb-1">${escapeHtml(a.award_name)}</h6>
                        <div class="text-info small mb-2">
                            <i class="fa-solid fa-building-columns me-1"></i>${escapeHtml(a.issuing_org || '未填寫頒獎單位')}
                        </div>
                        <p class="text-secondary small line-clamp-3 mb-3">${escapeHtml(a.description || '尚無獲獎技術摘要說明。')}</p>
                    </div>
                    <div class="d-flex flex-wrap align-items-center gap-2 pt-2 border-top border-secondary border-opacity-25">
                        <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-outline-info py-1 px-2" onclick="toggleAwardActive('${escapeHtml(a.award_id)}')" title="${a.is_active ? '隱藏' : '啟用'}">
                                <i class="fa-solid ${a.is_active ? 'fa-eye-slash' : 'fa-eye'}"></i>
                            </button>
                            <button type="button" class="btn btn-outline-secondary py-1 px-2" onclick="openAwardModalForEdit('${escapeHtml(a.award_id)}')" title="編輯">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button type="button" class="btn btn-outline-danger py-1 px-2" onclick="deleteAward('${escapeHtml(a.award_id)}')" title="刪除">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                        <span class="text-muted small ms-auto font-monospace">${escapeHtml(a.award_id)}</span>
                    </div>
                </article>
            </div>
        `;
    }).join('');

    $container.html(html);
}

function renderMatrixTable() {
    if ($.fn.DataTable.isDataTable('#matrixDataTable')) {
        $('#matrixDataTable').DataTable().destroy();
    }

    const $table = $('#matrixDataTable');
    $table.find('tbody').empty();

    if (appState.matrixMode === 'AWARDS') {
        $('#matrixTableHead').html(`
            <th>編號</th>
            <th>市場</th>
            <th>年份</th>
            <th>日期</th>
            <th>類別</th>
            <th>獎項名稱</th>
            <th>頒獎單位</th>
            <th>排序</th>
            <th>狀態</th>
            <th class="text-end">操作</th>
        `);

        const dataSet = getFilteredAwards().map(a => [
            `<span class="font-monospace small">${escapeHtml(a.award_id)}</span>`,
            getCountryBadge(a.country_code),
            `<span class="fw-bold text-warning">${escapeHtml(a.awarded_year)}</span>`,
            `<span class="small text-muted">${escapeHtml(a.awarded_date || '-')}</span>`,
            getAwardCategoryBadge(a.award_category),
            `<span class="fw-semibold text-light">${escapeHtml(a.award_name)}</span>`,
            `<span class="small text-secondary">${escapeHtml(a.issuing_org)}</span>`,
            a.display_order,
            getActiveStatusBadge(a.is_active),
            `<div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="${a.is_active ? '隱藏' : '啟用'}" onclick="toggleAwardActive('${escapeHtml(a.award_id)}')"><i class="fa-solid ${a.is_active ? 'fa-eye-slash' : 'fa-eye'}"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openAwardModalForEdit('${escapeHtml(a.award_id)}')"><i class="fa-solid fa-pen-to-square"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteAward('${escapeHtml(a.award_id)}')"><i class="fa-solid fa-trash-can"></i></button>
            </div>`
        ]);

        matrixTableInstance = $table.DataTable({
            data: dataSet,
            order: [],
            columnDefs: [
                { className: 'cell-wrap', targets: [5] },
                { orderable: false, targets: [9] }
            ]
        });
    } else {
        $('#matrixTableHead').html(`
            <th>編號</th>
            <th>市場</th>
            <th>年份</th>
            <th>日期</th>
            <th>事件標題</th>
            <th>高亮標籤</th>
            <th>排序</th>
            <th>狀態</th>
            <th class="text-end">操作</th>
        `);

        const dataSet = getFilteredMilestones().map(m => [
            `<span class="font-monospace small">${escapeHtml(m.milestone_id)}</span>`,
            getCountryBadge(m.country_code),
            `<span class="fw-bold text-warning">${escapeHtml(m.event_year)}</span>`,
            `<span class="small text-muted">${escapeHtml(m.event_date || '-')}</span>`,
            `<span class="fw-semibold text-light">${escapeHtml(m.title)}</span>`,
            m.highlight_tag ? `<span class="badge badge-primary-subtle">${escapeHtml(m.highlight_tag)}</span>` : '-',
            m.display_order,
            getActiveStatusBadge(m.is_active),
            `<div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" title="${m.is_active ? '隱藏' : '啟用'}" onclick="toggleMilestoneActive('${escapeHtml(m.milestone_id)}')"><i class="fa-solid ${m.is_active ? 'fa-eye-slash' : 'fa-eye'}"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openMilestoneModalForEdit('${escapeHtml(m.milestone_id)}')"><i class="fa-solid fa-pen-to-square"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteMilestone('${escapeHtml(m.milestone_id)}')"><i class="fa-solid fa-trash-can"></i></button>
            </div>`
        ]);

        matrixTableInstance = $table.DataTable({
            data: dataSet,
            order: [],
            columnDefs: [
                { className: 'cell-wrap', targets: [4] },
                { orderable: false, targets: [8] }
            ]
        });
    }
}

// ==========================================================================
// 7. 公司大事記 CRUD (RES_MILESTONES)
// ==========================================================================
function openMilestoneModalForCreate() {
    const defaultYear = new Date().getFullYear();
    $('#milestoneModalTitle').html('<i class="fa-solid fa-timeline text-primary me-1"></i>新增企業大事記');
    $('#ms_mode').val('add');
    $('#ms_id').val(generateNextMilestoneId(defaultYear));
    $('#ms_country').val('TW');
    $('#ms_year').val(defaultYear);
    $('#ms_date').val('');
    $('#ms_title').val('');
    $('#ms_tag').val('');
    $('#ms_order').val(999);
    $('#ms_active').val('Y');
    $('#ms_desc').val('');
    $('#ms_img').val('');
    $('#ms_audit_box').addClass('d-none');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('milestoneModal')).show();
}

function openMilestoneModalForEdit(milestoneId) {
    const item = appState.milestones.find(m => m.milestone_id === milestoneId);
    if (!item) return;

    $('#milestoneModalTitle').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯企業大事記');
    $('#ms_mode').val('edit');
    $('#ms_id').val(item.milestone_id);
    $('#ms_country').val(item.country_code);
    $('#ms_year').val(item.event_year || '');
    $('#ms_date').val(formatDateForInput(item.event_date));
    $('#ms_title').val(item.title);
    $('#ms_tag').val(item.highlight_tag);
    $('#ms_order').val(item.display_order);
    $('#ms_active').val(item.is_active ? 'Y' : 'N');
    $('#ms_desc').val(item.description);
    $('#ms_img').val(item.image_url);

    $('#ms_created_by_view').text(item.created_by || '-');
    $('#ms_created_at_view').text(item.created_at || '-');
    $('#ms_modified_by_view').text(item.modified_by || '-');
    $('#ms_modified_at_view').text(item.modified_at || '-');
    $('#ms_audit_box').removeClass('d-none');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('milestoneModal')).show();
}

async function saveMilestone() {
    const mode = $('#ms_mode').val();
    const id = $('#ms_id').val().trim();
    const country = $('#ms_country').val();
    const year = parseInt($('#ms_year').val(), 10);
    const eventDate = formatDateForSheet($('#ms_date').val());
    const title = $('#ms_title').val().trim();
    const tag = $('#ms_tag').val().trim();
    const order = parseInt($('#ms_order').val(), 10) || 999;
    const isActive = $('#ms_active').val() === 'Y';
    const desc = $('#ms_desc').val().trim();
    const imgUrl = $('#ms_img').val().trim();

    if (!year || year < 1980 || year > 2099) {
        AppToast.warning('請輸入正確的發生年份 (YYYY)');
        $('#ms_year').focus();
        return;
    }
    if (!title) {
        AppToast.warning('請輸入里程碑事件標題');
        $('#ms_title').focus();
        return;
    }
    if (!desc) {
        AppToast.warning('請輸入歷史意涵詳細說明');
        $('#ms_desc').focus();
        return;
    }

    const operator = getCurrentUser();
    const now = getNowTimestamp();
    const existing = appState.milestones.find(m => m.milestone_id === id);

    const item = {
        milestone_id: id,
        country_code: country,
        event_year: year,
        event_date: eventDate,
        title: title,
        description: desc,
        image_url: imgUrl,
        highlight_tag: tag,
        display_order: order,
        is_active: isActive,
        created_by: mode === 'edit' && existing ? existing.created_by : operator,
        created_at: mode === 'edit' && existing && existing.created_at ? existing.created_at : now,
        modified_by: operator,
        modified_at: now
    };

    const $btn = $('#btnSaveMilestone');
    $btn.prop('disabled', true);

    try {
        const rowData = buildMilestoneRowArray(item);
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.MILESTONES, id, rowData, GAS_DEPLOY_ID.RES);
            appState.milestones.unshift(item);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.MILESTONES, id, rowData, GAS_DEPLOY_ID.RES);
            const idx = appState.milestones.findIndex(m => m.milestone_id === id);
            if (idx !== -1) appState.milestones[idx] = item;
        }

        refreshView();
        bootstrap.Modal.getInstance(document.getElementById('milestoneModal'))?.hide();
        AppToast.success(`大事記【${title}】已成功儲存`);
    } catch (err) {
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false);
    }
}

async function toggleMilestoneActive(milestoneId) {
    const idx = appState.milestones.findIndex(m => m.milestone_id === milestoneId);
    if (idx === -1) return;

    const updated = {
        ...appState.milestones[idx],
        is_active: !appState.milestones[idx].is_active,
        modified_by: getCurrentUser(),
        modified_at: getNowTimestamp()
    };

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.MILESTONES, milestoneId, buildMilestoneRowArray(updated), GAS_DEPLOY_ID.RES);
        appState.milestones[idx] = updated;
        refreshView();
        AppToast.success(`大事記【${updated.title}】已${updated.is_active ? '啟用' : '隱藏'}`);
    } catch (err) {
        AppToast.error(`切換狀態失敗：${err.message}`);
    }
}

async function deleteMilestone(milestoneId) {
    const target = appState.milestones.find(m => m.milestone_id === milestoneId);
    if (!target) return;

    const confirmed = await AppDialog.confirm(`確定要刪除大事記【${target.title}】(${milestoneId}) 嗎？此動作無法復原。`, {
        title: '刪除確認',
        confirmText: '確定刪除',
        confirmClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.MILESTONES, milestoneId, GAS_DEPLOY_ID.RES);
        appState.milestones = appState.milestones.filter(m => m.milestone_id !== milestoneId);
        refreshView();
        AppToast.success(`已刪除大事記【${target.title}】`);
    } catch (err) {
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

// ==========================================================================
// 8. 榮譽獎項 CRUD (RES_AWARDS)
// ==========================================================================
function openAwardModalForCreate() {
    const defaultYear = new Date().getFullYear();
    $('#awardModalTitle').html('<i class="fa-solid fa-award text-warning me-1"></i>新增榮譽獎項');
    $('#awd_mode').val('add');
    $('#awd_id').val(generateNextAwardId());
    $('#awd_country').val('TW');
    $('#awd_cat').val('SNQ');
    $('#awd_year').val(defaultYear);
    $('#awd_date').val('');
    $('#awd_active').val('Y');
    $('#awd_name').val('');
    $('#awd_org').val('');
    $('#awd_badge').val('');
    $('#awd_order').val(999);
    $('#awd_desc').val('');
    $('#awd_audit_box').addClass('d-none');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('awardModal')).show();
}

function openAwardModalForEdit(awardId) {
    const item = appState.awards.find(a => a.award_id === awardId);
    if (!item) return;

    $('#awardModalTitle').html('<i class="fa-solid fa-pen-to-square text-warning me-1"></i>編輯榮譽獎項');
    $('#awd_mode').val('edit');
    $('#awd_id').val(item.award_id);
    $('#awd_country').val(item.country_code);
    $('#awd_cat').val(item.award_category);
    $('#awd_year').val(item.awarded_year || '');
    $('#awd_date').val(formatDateForInput(item.awarded_date));
    $('#awd_active').val(item.is_active ? 'Y' : 'N');
    $('#awd_name').val(item.award_name);
    $('#awd_org').val(item.issuing_org);
    $('#awd_badge').val(item.badge_img_url);
    $('#awd_order').val(item.display_order);
    $('#awd_desc').val(item.description);

    $('#awd_created_by_view').text(item.created_by || '-');
    $('#awd_created_at_view').text(item.created_at || '-');
    $('#awd_modified_by_view').text(item.modified_by || '-');
    $('#awd_modified_at_view').text(item.modified_at || '-');
    $('#awd_audit_box').removeClass('d-none');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('awardModal')).show();
}

async function saveAward() {
    const mode = $('#awd_mode').val();
    const id = $('#awd_id').val().trim();
    const country = $('#awd_country').val();
    const cat = $('#awd_cat').val();
    const year = parseInt($('#awd_year').val(), 10);
    const awardedDate = formatDateForSheet($('#awd_date').val());
    const isActive = $('#awd_active').val() === 'Y';
    const name = $('#awd_name').val().trim();
    const org = $('#awd_org').val().trim();
    const badgeImgUrl = $('#awd_badge').val().trim();
    const order = parseInt($('#awd_order').val(), 10) || 999;
    const desc = $('#awd_desc').val().trim();

    if (!year || year < 1980 || year > 2099) {
        AppToast.warning('請輸入正確的獲獎年份 (YYYY)');
        $('#awd_year').focus();
        return;
    }
    if (!name) {
        AppToast.warning('請輸入獎項全銜名稱');
        $('#awd_name').focus();
        return;
    }
    if (!org) {
        AppToast.warning('請輸入頒獎機構／評鑑單位');
        $('#awd_org').focus();
        return;
    }

    const operator = getCurrentUser();
    const now = getNowTimestamp();
    const existing = appState.awards.find(a => a.award_id === id);

    const item = {
        award_id: id,
        country_code: country,
        award_name: name,
        issuing_org: org,
        awarded_year: year,
        awarded_date: awardedDate,
        award_category: cat,
        badge_img_url: badgeImgUrl,
        description: desc,
        display_order: order,
        is_active: isActive,
        created_by: mode === 'edit' && existing ? existing.created_by : operator,
        created_at: mode === 'edit' && existing && existing.created_at ? existing.created_at : now,
        modified_by: operator,
        modified_at: now
    };

    const $btn = $('#btnSaveAward');
    $btn.prop('disabled', true);

    try {
        const rowData = buildAwardRowArray(item);
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.AWARDS, id, rowData, GAS_DEPLOY_ID.RES);
            appState.awards.unshift(item);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.AWARDS, id, rowData, GAS_DEPLOY_ID.RES);
            const idx = appState.awards.findIndex(a => a.award_id === id);
            if (idx !== -1) appState.awards[idx] = item;
        }

        refreshView();
        bootstrap.Modal.getInstance(document.getElementById('awardModal'))?.hide();
        AppToast.success(`榮譽獎項【${name}】已成功儲存`);
    } catch (err) {
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false);
    }
}

async function toggleAwardActive(awardId) {
    const idx = appState.awards.findIndex(a => a.award_id === awardId);
    if (idx === -1) return;

    const updated = {
        ...appState.awards[idx],
        is_active: !appState.awards[idx].is_active,
        modified_by: getCurrentUser(),
        modified_at: getNowTimestamp()
    };

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.AWARDS, awardId, buildAwardRowArray(updated), GAS_DEPLOY_ID.RES);
        appState.awards[idx] = updated;
        refreshView();
        AppToast.success(`榮譽獎項【${updated.award_name}】已${updated.is_active ? '啟用' : '隱藏'}`);
    } catch (err) {
        AppToast.error(`切換狀態失敗：${err.message}`);
    }
}

async function deleteAward(awardId) {
    const target = appState.awards.find(a => a.award_id === awardId);
    if (!target) return;

    const confirmed = await AppDialog.confirm(`確定要刪除榮譽獎項【${target.award_name}】(${awardId}) 嗎？此動作無法復原。`, {
        title: '刪除確認',
        confirmText: '確定刪除',
        confirmClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.AWARDS, awardId, GAS_DEPLOY_ID.RES);
        appState.awards = appState.awards.filter(a => a.award_id !== awardId);
        refreshView();
        AppToast.success(`已刪除榮譽獎項【${target.award_name}】`);
    } catch (err) {
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

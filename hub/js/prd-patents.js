// ==========================================================================
// 榮祥團隊核心版 - 專利認證管理中樞 (hub/js/prd-patents.js)
// 對接 01_產品試算表 (專利主檔 / 專利關連 / 產品主檔) 與 SheetAdapter / AppDialog / AppToast
// ==========================================================================

const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const GAS_DEPLOY_ID = {
    PRD: APP_CONFIG.GAS.PRD
};

const SHEET_NAMES = {
    PATENTS: APP_CONFIG.SHEET_NAMES.PRD.PATENTS,
    PATENT_RELS: APP_CONFIG.SHEET_NAMES.PRD.PATENT_RELS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS
};

// ==========================================================================
// 1. 全域狀態與分類樣式對照
// ==========================================================================
const appState = {
    patents: [],
    patentRels: [],
    products: [],
    productMap: new Map(),
    patentMap: new Map()
};

let dataTablePatents = null;
let dataTablePatentRels = null;
let filterDockCtrl = null;
let isInitialized = false;

const PATENT_TYPE_BADGES = {
    '發明專利': { cls: 'badge-primary-subtle', cardCls: 'type-invention', icon: 'fa-solid fa-microchip' },
    'SNQ 國家品質標章': { cls: 'badge-success-subtle', cardCls: 'type-snq', icon: 'fa-solid fa-medal' },
    '金牌': { cls: 'badge-warning-subtle', cardCls: 'type-gold', icon: 'fa-solid fa-trophy' },
    '其他': { cls: 'badge-secondary-subtle', cardCls: 'type-other', icon: 'fa-solid fa-certificate' }
};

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
    return clean ? clean.replace(/-/g, '/') : '';
}

function formatDateForInput(dateStr) {
    const clean = String(dateStr || '').trim();
    if (!clean) return '';
    return clean.replace(/\//g, '-').slice(0, 10);
}

function extractYear(dateStr) {
    const match = String(dateStr || '').match(/(\d{4})/);
    return match ? match[1] : '';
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

function normalizePatentType(rawType) {
    const val = String(rawType || '').trim();
    if (!val) return '發明專利';
    const upper = val.toUpperCase();
    if (upper === 'INVENTION' || val.includes('發明專利')) return '發明專利';
    if (upper === 'SNQ' || val.includes('SNQ')) return 'SNQ 國家品質標章';
    if (upper === 'GOLD_MEDAL' || val.includes('金牌')) return '金牌';
    return val;
}

function getPatentTypeMeta(typeStr) {
    const norm = normalizePatentType(typeStr);
    if (PATENT_TYPE_BADGES[norm]) return { label: norm, ...PATENT_TYPE_BADGES[norm] };
    return { label: norm, ...PATENT_TYPE_BADGES['其他'] };
}

function getPatentTypeBadge(typeStr) {
    const meta = getPatentTypeMeta(typeStr);
    return `<span class="badge ${meta.cls}"><i class="${meta.icon} me-1"></i>${escapeHtml(meta.label)}</span>`;
}

function getActiveStatusBadge(isActive) {
    if (window.UIBadges?.common?.boolean) {
        return UIBadges.common.boolean(isActive, '啟用中', '已隱藏');
    }
    return isActive
        ? '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>啟用中</span>'
        : '<span class="badge badge-danger-subtle"><i class="fa-solid fa-ban me-1"></i>已隱藏</span>';
}

function getOperatorName() {
    if (typeof getCurrentUser === 'function') {
        return getCurrentUser() || 'HUB_ADMIN';
    }
    return 'HUB_ADMIN';
}

function generateNextPatentId() {
    const prefix = 'PAT-';
    const seqs = appState.patents
        .map(p => {
            const m = String(p.patent_id).match(/(\d+)$/);
            return m ? parseInt(m[1], 10) : NaN;
        })
        .filter(n => !isNaN(n));
    const nextNum = (seqs.length ? Math.max(...seqs) : 0) + 1;
    return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

function generateNextPatentRelId() {
    const prefix = 'PAT-REL-';
    const seqs = appState.patentRels
        .map(r => {
            const m = String(r.patent_rel_id).match(/(\d+)$/);
            return m ? parseInt(m[1], 10) : NaN;
        })
        .filter(n => !isNaN(n));
    const nextNum = (seqs.length ? Math.max(...seqs) : 0) + 1;
    return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

// ==========================================================================
// 3. 生命週期與事件綁定
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter && GAS_DEPLOY_ID.PRD) {
        SheetAdapter.init(GAS_DEPLOY_ID.PRD);
    }
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDockCtrl = UI.initResponsiveFilterDock({
            keywordSelector: '#filterKeyword',
            resetBtnSelector: '#btnResetFilters'
        });
    }

    bindEvents();
    await fetchGoogleSheetsData();
}

function bindEvents() {
    $('#filterPatentType, #filterCountryOrOrg, #filterProductId, #filterYear, #filterActiveStatus').on('change', () => {
        refreshView();
    });

    $('#filterKeyword').on('input', () => {
        refreshView();
    });

    $('#btnResetFilters').on('click', () => {
        $('#filterPatentType').val('ALL');
        $('#filterCountryOrOrg').val('ALL');
        $('#filterProductId').val('ALL');
        $('#filterYear').val('ALL');
        $('#filterActiveStatus').val('ALL');
        $('#filterKeyword').val('');
        if (filterDockCtrl && typeof filterDockCtrl.refresh === 'function') {
            filterDockCtrl.refresh();
        }
        refreshView();
    });

    $('#modalRelProductSearch').on('input', function () {
        const kw = String($(this).val() || '').trim().toLowerCase();
        $('#modalRelProductChecklist .patent-rel-row').each(function () {
            const text = String($(this).attr('data-search') || '').toLowerCase();
            $(this).toggle(!kw || text.includes(kw));
        });
    });

    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', function () {
        requestAnimationFrame(() => {
            if (dataTablePatents) dataTablePatents.columns.adjust().draw(false);
            if (dataTablePatentRels) dataTablePatentRels.columns.adjust().draw(false);
        });
    });
}

// ==========================================================================
// 4. 資料同步與解析
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步專利認證資料庫...', '讀取專利主檔、專利關連與產品主檔...');
    try {
        const [rawPatents, rawPatentRels, rawProducts] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PATENTS).catch(err => { console.warn('[prd-patents] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PATENT_RELS).catch(err => { console.warn('[prd-patents] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[prd-patents] 雲端資料讀取失敗:', err); return []; })
        ]);

        appState.products = parseProductsTable(rawProducts);
        appState.productMap = new Map(appState.products.map(p => [p.product_id, p]));

        appState.patents = parsePatentsTable(rawPatents);
        appState.patentMap = new Map(appState.patents.map(p => [p.patent_id, p]));

        appState.patentRels = parsePatentRelsTable(rawPatentRels);

        populateFilterOptions();
        refreshView();
        AppToast.success(`已同步 ${appState.patents.length} 筆專利認證、${appState.patentRels.length} 筆產品關聯`);
    } catch (err) {
        console.error('[prd-patents] 資料讀取失敗:', err);
        AppToast.error(`讀取失敗：${err.message || '請檢查網路或試算表權限'}`);
    } finally {
        AppLoading.hide();
    }
}

function parseProductsTable(rows) {
    return rows.map((r, idx) => ({
        product_id: getVal(r, 0, `SKU_${idx + 1}`),
        region_code: getVal(r, 1, 'TW').toUpperCase(),
        name: getVal(r, 3, ''),
        short_name: getVal(r, 4, ''),
        is_valid: getVal(r, 23, 'Y').toUpperCase() === 'Y'
    })).filter(p => p.product_id && p.name);
}

function parsePatentsTable(rows) {
    return rows.map((r, idx) => ({
        patent_id: getVal(r, 0, `PAT-${String(idx + 1).padStart(4, '0')}`),
        patent_no: getVal(r, 1, ''),
        title_zh: getVal(r, 2, ''),
        title_en: getVal(r, 3, ''),
        country_or_org: getVal(r, 4, '台灣'),
        patent_type: normalizePatentType(getVal(r, 5, '發明專利')),
        badge_icon_url: getVal(r, 6, ''),
        certificate_url: getVal(r, 7, ''),
        issue_date: formatDateForSheet(getVal(r, 8, '')),
        sort_order: parseInt(getVal(r, 9, '0'), 10) || 0,
        is_active: parseBoolFlag(getVal(r, 10, 'Y')),
        created_by: getVal(r, 11, 'SYSTEM'),
        created_at: getVal(r, 12, ''),
        modified_by: getVal(r, 13, 'SYSTEM'),
        modified_at: getVal(r, 14, '')
    })).filter(p => p.patent_id && (p.patent_no || p.title_zh));
}

function parsePatentRelsTable(rows) {
    return rows.map((r, idx) => ({
        patent_rel_id: getVal(r, 0, `PAT-REL-${String(idx + 1).padStart(4, '0')}`),
        product_id: getVal(r, 1, ''),
        patent_id: getVal(r, 2, ''),
        sort_order: parseInt(getVal(r, 3, '0'), 10) || 0,
        created_by: getVal(r, 4, 'SYSTEM'),
        created_at: getVal(r, 5, ''),
        modified_by: getVal(r, 6, 'SYSTEM'),
        modified_at: getVal(r, 7, '')
    })).filter(rel => rel.patent_rel_id && rel.product_id && rel.patent_id);
}

function buildPatentRowArray(item) {
    return [
        item.patent_id,
        item.patent_no,
        item.title_zh,
        item.title_en,
        item.country_or_org,
        item.patent_type,
        item.badge_icon_url,
        item.certificate_url,
        formatDateForSheet(item.issue_date),
        item.sort_order,
        item.is_active ? 'Y' : 'N',
        item.created_by,
        item.created_at,
        item.modified_by,
        item.modified_at
    ];
}

function buildPatentRelRowArray(rel) {
    return [
        rel.patent_rel_id,
        rel.product_id,
        rel.patent_id,
        rel.sort_order,
        rel.created_by,
        rel.created_at,
        rel.modified_by,
        rel.modified_at
    ];
}

// ==========================================================================
// 5. 篩選選單與篩選邏輯
// ==========================================================================
function populateFilterOptions() {
    // 國別／機構
    const $orgSelect = $('#filterCountryOrOrg');
    const prevOrg = $orgSelect.val() || 'ALL';
    const orgSet = new Set(appState.patents.map(p => p.country_or_org).filter(Boolean));
    $orgSelect.empty().append('<option value="ALL">全部國別／機構</option>');
    [...orgSet].sort((a, b) => a.localeCompare(b, 'zh-Hant')).forEach(org => {
        $orgSelect.append(`<option value="${escapeHtml(org)}">${escapeHtml(org)}</option>`);
    });
    if ($orgSelect.find(`option[value="${CSS.escape(prevOrg)}"]`).length) $orgSelect.val(prevOrg);

    // 關聯產品
    const $prdSelect = $('#filterProductId');
    const prevPrd = $prdSelect.val() || 'ALL';
    $prdSelect.empty()
        .append('<option value="ALL">全部產品</option>')
        .append('<option value="__UNLINKED__">尚未關聯產品</option>');
    appState.products.forEach(p => {
        $prdSelect.append(`<option value="${escapeHtml(p.product_id)}">[${escapeHtml(p.region_code)}] ${escapeHtml(p.short_name || p.name)} (${escapeHtml(p.product_id)})</option>`);
    });
    if ($prdSelect.find(`option[value="${CSS.escape(prevPrd)}"]`).length) $prdSelect.val(prevPrd);

    // 頒發年份
    const $yearSelect = $('#filterYear');
    const prevYear = $yearSelect.val() || 'ALL';
    const yearSet = new Set(appState.patents.map(p => extractYear(p.issue_date)).filter(Boolean));
    $yearSelect.empty().append('<option value="ALL">全部年份</option>');
    [...yearSet].sort((a, b) => Number(b) - Number(a)).forEach(yr => {
        $yearSelect.append(`<option value="${escapeHtml(yr)}">${escapeHtml(yr)} 年</option>`);
    });
    if ($yearSelect.find(`option[value="${CSS.escape(prevYear)}"]`).length) $yearSelect.val(prevYear);
}

function getLinkedProductIdsByPatent(patentId) {
    return appState.patentRels
        .filter(r => r.patent_id === patentId)
        .sort((a, b) => a.sort_order - b.sort_order)
        .map(r => r.product_id);
}

function getFilteredPatents() {
    const typeFilter = $('#filterPatentType').val() || 'ALL';
    const orgFilter = $('#filterCountryOrOrg').val() || 'ALL';
    const productFilter = $('#filterProductId').val() || 'ALL';
    const yearFilter = $('#filterYear').val() || 'ALL';
    const activeFilter = $('#filterActiveStatus').val() || 'ALL';
    const keyword = String($('#filterKeyword').val() || '').trim().toLowerCase();

    return appState.patents.filter(p => {
        if (typeFilter !== 'ALL' && p.patent_type !== typeFilter) return false;
        if (orgFilter !== 'ALL' && p.country_or_org !== orgFilter) return false;
        if (yearFilter !== 'ALL' && extractYear(p.issue_date) !== yearFilter) return false;
        if (activeFilter === 'ACTIVE' && !p.is_active) return false;
        if (activeFilter === 'INACTIVE' && p.is_active) return false;

        const linkedPrdIds = getLinkedProductIdsByPatent(p.patent_id);
        if (productFilter === '__UNLINKED__' && linkedPrdIds.length > 0) return false;
        if (productFilter !== 'ALL' && productFilter !== '__UNLINKED__' && !linkedPrdIds.includes(productFilter)) return false;

        if (keyword) {
            const linkedPrdNames = linkedPrdIds
                .map(id => {
                    const prd = appState.productMap.get(id);
                    return prd ? `${prd.product_id} ${prd.name} ${prd.short_name}` : id;
                })
                .join(' ');
            const haystack = `${p.patent_id} ${p.patent_no} ${p.title_zh} ${p.title_en} ${p.country_or_org} ${p.patent_type} ${linkedPrdNames}`.toLowerCase();
            if (!haystack.includes(keyword)) return false;
        }
        return true;
    }).sort((a, b) => (a.sort_order - b.sort_order) || a.patent_id.localeCompare(b.patent_id));
}

function getFilteredPatentRels() {
    const filteredPatentIds = new Set(getFilteredPatents().map(p => p.patent_id));
    const productFilter = $('#filterProductId').val() || 'ALL';

    return appState.patentRels.filter(rel => {
        if (!filteredPatentIds.has(rel.patent_id)) return false;
        if (productFilter !== 'ALL' && productFilter !== '__UNLINKED__' && rel.product_id !== productFilter) return false;
        return true;
    }).sort((a, b) => (a.sort_order - b.sort_order) || a.patent_rel_id.localeCompare(b.patent_rel_id));
}

// ==========================================================================
// 6. 視圖渲染（HUD / 卡片 / 雙 DataTable）
// ==========================================================================
function refreshView() {
    updateHudMetrics();
    renderPatentCards();
    renderPatentsTable();
    renderPatentRelsTable();
    if (filterDockCtrl && typeof filterDockCtrl.refresh === 'function') {
        filterDockCtrl.refresh();
    }
}

function updateHudMetrics() {
    const patents = appState.patents;
    const total = patents.length;
    const invention = patents.filter(p => p.patent_type === '發明專利').length;
    const snq = patents.filter(p => p.patent_type === 'SNQ 國家品質標章').length;
    const gold = patents.filter(p => p.patent_type === '金牌').length;
    const active = patents.filter(p => p.is_active).length;
    const distinctProducts = new Set(appState.patentRels.map(r => r.product_id)).size;

    $('#hudTotalPatents').text(total);
    $('#hudInventionCount').text(invention);
    $('#hudSnqCount').text(snq);
    $('#hudGoldCount').text(gold);
    $('#hudActiveCount').text(active);
    $('#hudRelProductCount').text(distinctProducts);
}

function renderPatentCards() {
    const $container = $('#containerPatentCards');
    const items = getFilteredPatents();

    if (!items.length) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-muted">
                    <i class="fa-solid fa-folder-open fa-2x mb-2 opacity-50"></i>
                    <p class="mb-0">目前沒有符合篩選條件的專利認證資料</p>
                </div>
            </div>
        `);
        return;
    }

    const html = items.map(p => {
        const meta = getPatentTypeMeta(p.patent_type);
        const certImg = resolveImageUrl(p.certificate_url || p.badge_icon_url);
        const rels = appState.patentRels.filter(r => r.patent_id === p.patent_id).sort((a, b) => a.sort_order - b.sort_order);

        const relBadgesHtml = rels.length
            ? rels.map(r => {
                const prd = appState.productMap.get(r.product_id);
                const label = prd ? `[${prd.region_code}] ${prd.short_name || prd.name}` : r.product_id;
                return `<span class="badge badge-info-subtle me-1 mb-1">${escapeHtml(label)}</span>`;
            }).join('')
            : '<span class="text-muted small">尚未關聯產品</span>';

        const thumbHtml = certImg
            ? `<img src="${escapeHtml(certImg)}" alt="${escapeHtml(p.title_zh)}" class="patent-cert-thumb" onclick="openCertPreviewModal('${escapeHtml(p.patent_id)}')" title="點擊檢視證書大圖">`
            : `<div class="patent-cert-placeholder" title="未上傳證書圖檔"><i class="fa-solid fa-file-shield fa-lg"></i></div>`;

        return `
            <div class="col-12 col-md-6 col-xl-4">
                <article class="patent-card ${meta.cardCls} ${p.is_active ? '' : 'is-inactive'}">
                    <div>
                        <div class="d-flex justify-content-between align-items-start gap-2 mb-2">
                            <div class="d-flex flex-wrap align-items-center gap-1">
                                ${getPatentTypeBadge(p.patent_type)}
                                <span class="badge badge-outline-gray text-key">${escapeHtml(p.patent_no || p.patent_id)}</span>
                            </div>
                            ${getActiveStatusBadge(p.is_active)}
                        </div>

                        <div class="d-flex align-items-start gap-3 my-3">
                            ${thumbHtml}
                            <div class="min-w-0 flex-grow-1">
                                <h6 class="fw-bold text-light mb-1">${escapeHtml(p.title_zh)}</h6>
                                ${p.title_en ? `<p class="text-muted small mb-1 text-truncate" title="${escapeHtml(p.title_en)}">${escapeHtml(p.title_en)}</p>` : ''}
                                <div class="small text-secondary">
                                    <i class="fa-solid fa-landmark me-1"></i>${escapeHtml(p.country_or_org || '未指定')}
                                    ${p.issue_date ? `<span class="ms-2"><i class="fa-regular fa-calendar me-1"></i>${escapeHtml(p.issue_date)}</span>` : ''}
                                </div>
                            </div>
                        </div>

                        <div class="mb-3">
                            <div class="small text-secondary mb-1"><i class="fa-solid fa-link me-1"></i>關聯產品（${rels.length}）</div>
                            <div>${relBadgesHtml}</div>
                        </div>
                    </div>

                    <div class="d-flex justify-content-between align-items-center pt-2 border-top border-secondary border-opacity-25">
                        <span class="small text-muted">${escapeHtml(p.patent_id)} · 排序 ${p.sort_order}</span>
                        <div class="btn-group btn-group-sm">
                            ${certImg ? `<button type="button" class="btn btn-outline-info py-1 px-2" onclick="openCertPreviewModal('${escapeHtml(p.patent_id)}')" title="檢視證書"><i class="fa-solid fa-magnifying-glass"></i></button>` : ''}
                            <button type="button" class="btn btn-outline-secondary py-1 px-2" onclick="openPatentModalForEdit('${escapeHtml(p.patent_id)}')" title="編輯專利與關聯"><i class="fa-solid fa-pen"></i></button>
                            <button type="button" class="btn btn-outline-danger py-1 px-2" onclick="deletePatent('${escapeHtml(p.patent_id)}')" title="刪除專利"><i class="fa-solid fa-trash-can"></i></button>
                        </div>
                    </div>
                </article>
            </div>
        `;
    }).join('');

    $container.html(html);
}

function renderPatentsTable() {
    const $table = $('#tablePatents');
    if ($.fn.DataTable.isDataTable('#tablePatents')) {
        $table.DataTable().destroy();
    }
    $table.find('tbody').empty();

    const dataSet = getFilteredPatents().map(p => {
        const relCount = appState.patentRels.filter(r => r.patent_id === p.patent_id).length;
        const hasCert = Boolean(resolveImageUrl(p.certificate_url || p.badge_icon_url));

        return [
            `<span class="small">${p.sort_order}</span>`,
            `<div>
                <div class="fw-bold text-key text-light">${escapeHtml(p.patent_no || '-')}</div>
                <div class="small text-muted text-key">${escapeHtml(p.patent_id)}</div>
            </div>`,
            getPatentTypeBadge(p.patent_type),
            `<div>
                <div class="fw-semibold text-light">${escapeHtml(p.title_zh)}</div>
                ${p.title_en ? `<div class="small text-muted">${escapeHtml(p.title_en)}</div>` : ''}
            </div>`,
            `<span class="small">${escapeHtml(p.country_or_org || '-')}</span>`,
            `<span class="small text-muted">${escapeHtml(p.issue_date || '-')}</span>`,
            `<span class="badge badge-info-subtle">${relCount} 項產品</span>`,
            `<button type="button" class="btn btn-sm p-0 border-0 bg-transparent" onclick="togglePatentActive('${escapeHtml(p.patent_id)}')" title="點擊切換前台展示狀態">
                ${getActiveStatusBadge(p.is_active)}
            </button>`,
            `<div class="d-flex align-items-center justify-content-end gap-1">
                ${hasCert ? `<button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="openCertPreviewModal('${escapeHtml(p.patent_id)}')" title="檢視證書"><i class="fa-solid fa-magnifying-glass"></i></button>` : ''}
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openPatentModalForEdit('${escapeHtml(p.patent_id)}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deletePatent('${escapeHtml(p.patent_id)}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>`
        ];
    });

    dataTablePatents = $table.DataTable({
        data: dataSet,
        autoWidth: false,
        order: [],
        columns: [
            { width: '70px' },
            { width: '145px' },
            { width: '110px' },
            { width: '260px', className: 'cell-wrap' },
            { width: '175px', className: 'cell-wrap' },
            { width: '115px' },
            { width: '105px' },
            { width: '95px' },
            { width: '145px', orderable: false }
        ]
    });
}

function renderPatentRelsTable() {
    const $table = $('#tablePatentRels');
    if ($.fn.DataTable.isDataTable('#tablePatentRels')) {
        $table.DataTable().destroy();
    }
    $table.find('tbody').empty();

    const dataSet = getFilteredPatentRels().map(rel => {
        const prd = appState.productMap.get(rel.product_id);
        const pat = appState.patentMap.get(rel.patent_id);

        const prdHtml = prd
            ? `<div><span class="badge badge-cyan-subtle text-key me-1">${escapeHtml(prd.region_code)}</span><span class="fw-semibold text-light">${escapeHtml(prd.name)}</span></div>
               <div class="small text-muted text-key">${escapeHtml(rel.product_id)}</div>`
            : `<span class="text-key text-warning">${escapeHtml(rel.product_id)}（未在產品主檔）</span>`;

        const patHtml = pat
            ? `<div><span class="badge badge-outline-gray text-key me-1">${escapeHtml(pat.patent_no)}</span><span class="text-light">${escapeHtml(pat.title_zh)}</span></div>
               <div class="small text-muted text-key">${escapeHtml(rel.patent_id)}</div>`
            : `<span class="text-key text-warning">${escapeHtml(rel.patent_id)}</span>`;

        return [
            `<span class="text-key small">${escapeHtml(rel.patent_rel_id)}</span>`,
            prdHtml,
            patHtml,
            `<span>${rel.sort_order}</span>`,
            `<div class="small text-muted">${escapeHtml(rel.modified_at || '-')}</div>`,
            `<div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openPatentRelModalForEdit('${escapeHtml(rel.patent_rel_id)}')" title="編輯關聯"><i class="fa-solid fa-pen"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteSinglePatentRel('${escapeHtml(rel.patent_rel_id)}')" title="解除關聯"><i class="fa-solid fa-trash-can"></i></button>
            </div>`
        ];
    });

    dataTablePatentRels = $table.DataTable({
        data: dataSet,
        autoWidth: false,
        order: [],
        columns: [
            { width: '120px' },
            { width: '250px', className: 'cell-wrap' },
            { width: '280px', className: 'cell-wrap' },
            { width: '95px' },
            { width: '155px' },
            { width: '120px', orderable: false }
        ]
    });
}

// ==========================================================================
// 7. 專利主檔 + 關聯產品整合 CRUD
// ==========================================================================
function renderModalRelChecklist(patentId) {
    const $list = $('#modalRelProductChecklist');
    const existingRels = new Map(
        appState.patentRels
            .filter(r => r.patent_id === patentId)
            .map(r => [r.product_id, r])
    );

    if (!appState.products.length) {
        $list.html('<div class="p-3 text-center text-muted small">尚無產品主檔資料</div>');
        updateModalRelBadgeCount();
        return;
    }

    const html = appState.products.map(prd => {
        const rel = existingRels.get(prd.product_id);
        const checked = rel ? 'checked' : '';
        const sortVal = rel ? rel.sort_order : 10;
        const searchKey = `${prd.product_id} ${prd.region_code} ${prd.name} ${prd.short_name}`;

        return `
            <div class="patent-rel-row" data-search="${escapeHtml(searchKey)}">
                <div class="form-check mb-0 flex-grow-1 min-w-0">
                    <input class="form-check-input modal-rel-checkbox" type="checkbox" value="${escapeHtml(prd.product_id)}" id="relChk_${escapeHtml(prd.product_id)}" ${checked}>
                    <label class="form-check-label small text-light" for="relChk_${escapeHtml(prd.product_id)}">
                        <span class="badge badge-cyan-subtle text-key me-1">${escapeHtml(prd.region_code)}</span>
                        ${escapeHtml(prd.name)}
                        <span class="text-muted text-key ms-1">(${escapeHtml(prd.product_id)})</span>
                    </label>
                </div>
                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                    <span class="small text-muted">排序</span>
                    <input type="number" class="form-control form-control-sm text-center modal-rel-sort" style="width: 68px;" value="${sortVal}" min="0" data-product-id="${escapeHtml(prd.product_id)}">
                </div>
            </div>
        `;
    }).join('');

    $list.html(html);
    $('.modal-rel-checkbox').on('change', updateModalRelBadgeCount);
    updateModalRelBadgeCount();
}

function updateModalRelBadgeCount() {
    const count = $('.modal-rel-checkbox:checked').length;
    $('#modalRelCountBadge').text(count);
}

function openPatentModalForCreate() {
    const nextId = generateNextPatentId();
    $('#modalPatentModalTitle').html('<i class="fa-solid fa-award text-primary me-1"></i>新增專利認證');
    $('#patMode').val('add');
    $('#patId').val(nextId);
    $('#patNo').val('');
    $('#patType').val('發明專利');
    $('#patTitleZh').val('');
    $('#patTitleEn').val('');
    $('#patOrg').val('中華民國經濟部智慧財產局');
    $('#patIssueDate').val('');
    $('#patSortOrder').val((appState.patents.length + 1) * 10);
    $('#patIsActive').val('Y');
    $('#patBadgeUrl').val('');
    $('#patCertUrl').val('');
    $('#patAuditBox').addClass('d-none');

    $('#modalRelProductSearch').val('');
    renderModalRelChecklist('');

    bootstrap.Tab.getOrCreateInstance(document.getElementById('tabBtnModalTabBasic')).show();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPatent')).show();
}

function openPatentModalForEdit(patentId) {
    const item = appState.patentMap.get(patentId);
    if (!item) return;

    $('#modalPatentModalTitle').html(`<i class="fa-solid fa-pen text-warning me-1"></i>編輯專利認證（${escapeHtml(item.patent_no || item.patent_id)}）`);
    $('#patMode').val('edit');
    $('#patId').val(item.patent_id);
    $('#patNo').val(item.patent_no);
    $('#patType').val(item.patent_type);
    $('#patTitleZh').val(item.title_zh);
    $('#patTitleEn').val(item.title_en);
    $('#patOrg').val(item.country_or_org);
    $('#patIssueDate').val(formatDateForInput(item.issue_date));
    $('#patSortOrder').val(item.sort_order);
    $('#patIsActive').val(item.is_active ? 'Y' : 'N');
    $('#patBadgeUrl').val(item.badge_icon_url);
    $('#patCertUrl').val(item.certificate_url);

    $('#patCreatedByView').text(item.created_by || '-');
    $('#patCreatedAtView').text(item.created_at || '-');
    $('#patModifiedByView').text(item.modified_by || '-');
    $('#patModifiedAtView').text(item.modified_at || '-');
    $('#patAuditBox').removeClass('d-none');

    $('#modalRelProductSearch').val('');
    renderModalRelChecklist(item.patent_id);

    bootstrap.Tab.getOrCreateInstance(document.getElementById('tabBtnModalTabBasic')).show();
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPatent')).show();
}

async function savePatent() {
    const mode = $('#patMode').val();
    const patentId = String($('#patId').val() || '').trim();
    const patentNo = String($('#patNo').val() || '').trim();
    const titleZh = String($('#patTitleZh').val() || '').trim();

    if (!patentId || !patentNo || !titleZh) {
        AppToast.warning('請填寫必填欄位：專利／標章公號、專利中文名稱');
        bootstrap.Tab.getOrCreateInstance(document.getElementById('tabBtnModalTabBasic')).show();
        return;
    }

    const dupNo = appState.patents.find(p => p.patent_no.toUpperCase() === patentNo.toUpperCase() && p.patent_id !== patentId);
    if (dupNo) {
        AppToast.warning(`專利公號「${patentNo}」已存在於 ${dupNo.patent_id}`);
        return;
    }

    const existing = appState.patentMap.get(patentId);
    const operator = getOperatorName();
    const now = getNowTimestamp();

    const payload = {
        patent_id: patentId,
        patent_no: patentNo,
        title_zh: titleZh,
        title_en: String($('#patTitleEn').val() || '').trim(),
        country_or_org: String($('#patOrg').val() || '').trim(),
        patent_type: $('#patType').val() || '發明專利',
        badge_icon_url: String($('#patBadgeUrl').val() || '').trim(),
        certificate_url: String($('#patCertUrl').val() || '').trim(),
        issue_date: formatDateForSheet($('#patIssueDate').val()),
        sort_order: parseInt($('#patSortOrder').val(), 10) || 0,
        is_active: $('#patIsActive').val() === 'Y',
        created_by: mode === 'edit' && existing ? existing.created_by : operator,
        created_at: mode === 'edit' && existing && existing.created_at ? existing.created_at : now,
        modified_by: operator,
        modified_at: now
    };

    // 收集勾選的產品關聯
    const selectedRels = [];
    $('.modal-rel-checkbox:checked').each(function () {
        const prdId = $(this).val();
        const sortOrder = parseInt($(`.modal-rel-sort[data-product-id="${CSS.escape(prdId)}"]`).val(), 10) || 0;
        selectedRels.push({ product_id: prdId, sort_order: sortOrder });
    });

    AppLoading.show('正在寫入專利認證與產品關聯...', '同步更新雲端試算表...');
    try {
        const rowArr = buildPatentRowArray(payload);
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.PATENTS, patentId, rowArr, GAS_DEPLOY_ID.PRD);
            const idx = appState.patents.findIndex(p => p.patent_id === patentId);
            if (idx !== -1) appState.patents[idx] = payload;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.PATENTS, patentId, rowArr, GAS_DEPLOY_ID.PRD);
            appState.patents.push(payload);
        }
        appState.patents.sort((a, b) => a.sort_order - b.sort_order);
        appState.patentMap = new Map(appState.patents.map(p => [p.patent_id, p]));

        await syncPatentRelationsForPatent(patentId, selectedRels, operator, now);

        bootstrap.Modal.getInstance(document.getElementById('modalPatent'))?.hide();
        refreshView();
        AppToast.success(mode === 'edit' ? '專利認證已更新' : '已新增專利認證');
    } catch (err) {
        console.error('[prd-patents] 儲存失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

async function syncPatentRelationsForPatent(patentId, desiredList, operator, now) {
    const currentRels = appState.patentRels.filter(r => r.patent_id === patentId);
    const currentByProduct = new Map(currentRels.map(r => [r.product_id, r]));
    const desiredByProduct = new Map(desiredList.map(d => [d.product_id, d]));

    // 刪除取消勾選的關聯
    for (const rel of currentRels) {
        if (!desiredByProduct.has(rel.product_id)) {
            await SheetAdapter.deleteRow(SHEET_NAMES.PATENT_RELS, rel.patent_rel_id, GAS_DEPLOY_ID.PRD);
            appState.patentRels = appState.patentRels.filter(r => r.patent_rel_id !== rel.patent_rel_id);
        }
    }

    // 新增或更新勾選的關聯
    for (const desired of desiredList) {
        const prev = currentByProduct.get(desired.product_id);
        if (!prev) {
            const newRelId = generateNextPatentRelId();
            const newRel = {
                patent_rel_id: newRelId,
                product_id: desired.product_id,
                patent_id: patentId,
                sort_order: desired.sort_order,
                created_by: operator,
                created_at: now,
                modified_by: operator,
                modified_at: now
            };
            await SheetAdapter.createRow(SHEET_NAMES.PATENT_RELS, newRelId, buildPatentRelRowArray(newRel), GAS_DEPLOY_ID.PRD);
            appState.patentRels.push(newRel);
        } else if (prev.sort_order !== desired.sort_order) {
            const updatedRel = {
                ...prev,
                sort_order: desired.sort_order,
                modified_by: operator,
                modified_at: now
            };
            await SheetAdapter.updateRow(SHEET_NAMES.PATENT_RELS, prev.patent_rel_id, buildPatentRelRowArray(updatedRel), GAS_DEPLOY_ID.PRD);
            const rIdx = appState.patentRels.findIndex(r => r.patent_rel_id === prev.patent_rel_id);
            if (rIdx !== -1) appState.patentRels[rIdx] = updatedRel;
        }
    }
}

async function togglePatentActive(patentId) {
    const item = appState.patentMap.get(patentId);
    if (!item) return;

    const updated = {
        ...item,
        is_active: !item.is_active,
        modified_by: getOperatorName(),
        modified_at: getNowTimestamp()
    };

    AppLoading.show('更新展示狀態...');
    try {
        await SheetAdapter.updateRow(SHEET_NAMES.PATENTS, patentId, buildPatentRowArray(updated), GAS_DEPLOY_ID.PRD);
        const idx = appState.patents.findIndex(p => p.patent_id === patentId);
        if (idx !== -1) appState.patents[idx] = updated;
        appState.patentMap.set(patentId, updated);
        refreshView();
        AppToast.success(`已將「${item.patent_no}」設為${updated.is_active ? '啟用中' : '已隱藏'}`);
    } catch (err) {
        AppToast.error(`狀態更新失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

async function deletePatent(patentId) {
    const item = appState.patentMap.get(patentId);
    if (!item) return;

    const linkedRels = appState.patentRels.filter(r => r.patent_id === patentId);
    const relWarn = linkedRels.length ? `<br><span class="text-warning small">注意：將一併移除 ${linkedRels.length} 筆對應的產品關聯紀錄。</span>` : '';

    const confirmed = await AppDialog.confirm(
        `確定要刪除專利「<strong>${escapeHtml(item.patent_no)} — ${escapeHtml(item.title_zh)}</strong>」嗎？${relWarn}`,
        { title: '刪除專利認證', confirmText: '確認刪除', cancelText: '取消', type: 'danger' }
    );
    if (!confirmed) return;

    AppLoading.show('正在刪除專利認證...');
    try {
        for (const rel of linkedRels) {
            await SheetAdapter.deleteRow(SHEET_NAMES.PATENT_RELS, rel.patent_rel_id, GAS_DEPLOY_ID.PRD);
        }
        await SheetAdapter.deleteRow(SHEET_NAMES.PATENTS, patentId, GAS_DEPLOY_ID.PRD);
        appState.patentRels = appState.patentRels.filter(r => r.patent_id !== patentId);
        appState.patents = appState.patents.filter(p => p.patent_id !== patentId);
        appState.patentMap.delete(patentId);
        refreshView();
        AppToast.success('專利認證與相關聯結已刪除');
    } catch (err) {
        AppToast.error(`刪除失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

// ==========================================================================
// 8. 單筆產品關聯 CRUD (prd_patent_rels)
// ==========================================================================
function populateRelModalSelects() {
    const $patSel = $('#relPatentId');
    $patSel.empty();
    appState.patents.forEach(p => {
        $patSel.append(`<option value="${escapeHtml(p.patent_id)}">[${escapeHtml(p.patent_no)}] ${escapeHtml(p.title_zh)}</option>`);
    });

    const $prdSel = $('#relProductId');
    $prdSel.empty();
    appState.products.forEach(prd => {
        $prdSel.append(`<option value="${escapeHtml(prd.product_id)}">[${escapeHtml(prd.region_code)}] ${escapeHtml(prd.name)} (${escapeHtml(prd.product_id)})</option>`);
    });
}

function openPatentRelModalForCreate() {
    if (!appState.patents.length || !appState.products.length) {
        AppToast.warning('需先有專利主檔與產品主檔資料才能建立關聯');
        return;
    }
    populateRelModalSelects();
    $('#modalPatentRelModalTitle').html('<i class="fa-solid fa-link text-info me-1"></i>新增產品專利關聯');
    $('#relMode').val('add');
    $('#relId').val(generateNextPatentRelId());
    $('#relSortOrder').val(10);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPatentRel')).show();
}

function openPatentRelModalForEdit(relId) {
    const rel = appState.patentRels.find(r => r.patent_rel_id === relId);
    if (!rel) return;

    populateRelModalSelects();
    $('#modalPatentRelModalTitle').html('<i class="fa-solid fa-pen text-warning me-1"></i>編輯產品專利關聯');
    $('#relMode').val('edit');
    $('#relId').val(rel.patent_rel_id);
    $('#relPatentId').val(rel.patent_id);
    $('#relProductId').val(rel.product_id);
    $('#relSortOrder').val(rel.sort_order);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPatentRel')).show();
}

async function saveSinglePatentRel() {
    const mode = $('#relMode').val();
    const relId = String($('#relId').val() || '').trim();
    const patentId = $('#relPatentId').val();
    const productId = $('#relProductId').val();
    const sortOrder = parseInt($('#relSortOrder').val(), 10) || 0;

    if (!patentId || !productId) {
        AppToast.warning('請選擇專利項目與關聯產品');
        return;
    }

    const dup = appState.patentRels.find(r => r.patent_id === patentId && r.product_id === productId && r.patent_rel_id !== relId);
    if (dup) {
        AppToast.warning('該產品與專利已存在關聯紀錄');
        return;
    }

    const existing = appState.patentRels.find(r => r.patent_rel_id === relId);
    const operator = getOperatorName();
    const now = getNowTimestamp();

    const payload = {
        patent_rel_id: relId,
        product_id: productId,
        patent_id: patentId,
        sort_order: sortOrder,
        created_by: mode === 'edit' && existing ? existing.created_by : operator,
        created_at: mode === 'edit' && existing && existing.created_at ? existing.created_at : now,
        modified_by: operator,
        modified_at: now
    };

    AppLoading.show('正在寫入關聯紀錄...');
    try {
        const rowArr = buildPatentRelRowArray(payload);
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.PATENT_RELS, relId, rowArr, GAS_DEPLOY_ID.PRD);
            const idx = appState.patentRels.findIndex(r => r.patent_rel_id === relId);
            if (idx !== -1) appState.patentRels[idx] = payload;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.PATENT_RELS, relId, rowArr, GAS_DEPLOY_ID.PRD);
            appState.patentRels.push(payload);
        }
        bootstrap.Modal.getInstance(document.getElementById('modalPatentRel'))?.hide();
        refreshView();
        AppToast.success(mode === 'edit' ? '關聯設定已更新' : '已新增產品專利關聯');
    } catch (err) {
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

async function deleteSinglePatentRel(relId) {
    const rel = appState.patentRels.find(r => r.patent_rel_id === relId);
    if (!rel) return;

    const confirmed = await AppDialog.confirm(
        `確定要解除關聯「<span class="text-key">${escapeHtml(rel.patent_rel_id)}</span>」嗎？`,
        { title: '解除產品關聯', confirmText: '確認解除', cancelText: '取消', type: 'danger' }
    );
    if (!confirmed) return;

    AppLoading.show('正在解除產品關聯...');
    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.PATENT_RELS, relId, GAS_DEPLOY_ID.PRD);
        appState.patentRels = appState.patentRels.filter(r => r.patent_rel_id !== relId);
        refreshView();
        AppToast.success('已解除產品專利關聯');
    } catch (err) {
        AppToast.error(`解除失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

// ==========================================================================
// 9. 證書高清檢視 Lightbox
// ==========================================================================
function openCertPreviewModal(patentId) {
    const item = appState.patentMap.get(patentId);
    if (!item) return;

    const imgUrl = resolveImageUrl(item.certificate_url || item.badge_icon_url);
    const rawUrl = String(item.certificate_url || item.badge_icon_url || '').trim();

    $('#certPreviewPatentName').text(`${item.patent_no ? `[${item.patent_no}] ` : ''}${item.title_zh}`);
    $('#certPreviewMeta').text(`${item.country_or_org || '未指定機構'}${item.issue_date ? ` · 頒發日期：${item.issue_date}` : ''}`);

    const $extLink = $('#btnCertPreviewExternal');
    if (rawUrl) {
        $extLink.attr('href', rawUrl).removeClass('d-none');
    } else {
        $extLink.addClass('d-none');
    }

    if (imgUrl) {
        $('#certPreviewFrame').html(`<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(item.title_zh)}" onerror="this.outerHTML='<div class=\\'text-muted text-center p-4\\'><i class=\\'fa-solid fa-triangle-exclamation fa-2x mb-2 text-warning\\'></i><div>證書圖檔載入失敗，請確認連結權限</div></div>'">`);
    } else {
        $('#certPreviewFrame').html('<div class="text-muted text-center p-4"><i class="fa-solid fa-file-circle-xmark fa-2x mb-2 opacity-50"></i><div>尚未設定證書圖檔 URL</div></div>');
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCertPreview')).show();
}

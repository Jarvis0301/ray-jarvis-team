// ==========================================================================
// 1. Google 雲端試算表設定與資料庫核心轉接器
// ==========================================================================
const SPREADSHEET_ID = {
    SYS: APP_CONFIG.SHEETS.SYS
};

const GAS_DEPLOY_ID = {
    SYS: APP_CONFIG.GAS.SYS
};

const SHEET_NAMES = {
    MENUS: APP_CONFIG.SHEET_NAMES.SYS.MENUS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
const appState = {
    menus: [],
    currentPortal: '核心版',
    selectedMenuId: '',
    collapsedGroups: new Set()
};

let dataTableMenu = null;
let filterDockController = { refresh: () => {} };
let isInitialized = false;

// ==========================================================================
// 3. 系統生命週期與事件初始化
// ==========================================================================
window.addEventListener('AppReady', async () => {
    SheetAdapter.init(GAS_DEPLOY_ID.SYS);
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    bindUIEvents();

    if (SPREADSHEET_ID.SYS) {
        await fetchGoogleSheetsData();
    } else {
        appState.menus = [];
        refreshView();
    }
}

// ==========================================================================
// 4. 資料讀取引擎 (依 Schema 索引順序讀取選單架構)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');

    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.MENUS);

        if (!rawRows || rawRows.length === 0) {
            throw new Error('試算表『選單架構』工作表中未讀取到任何有效資料。');
        }

        const parsedMenus = parseMenusTable(rawRows);
        appState.menus = parsedMenus;

        if (!appState.selectedMenuId || !parsedMenus.some(m => m.menu_id === appState.selectedMenuId)) {
            const firstNode = parsedMenus.find(m => m.app_track === appState.currentPortal);
            appState.selectedMenuId = firstNode ? firstNode.menu_id : '';
        }

        refreshView();
        AppToast.success(`已成功自 Google 試算表同步 ${parsedMenus.length} 筆選單節點`);
    } catch (err) {
        console.warn('Google Sheets 選單架構讀取失敗:', err);
        appState.menus = [];
        appState.selectedMenuId = '';
        refreshView();
        AppToast.error('Google 試算表連線異常或無資料，無法載入選單！');
    } finally {
        AppLoading.hide();
    }
}

function parseMenusTable(rows) {
    return rows.map((r, idx) => {
        const menuId = getVal(r, 0, `M_${String(idx + 1).padStart(3, '0')}`);
        const menuLevel = parseInt(getVal(r, 4, '0'), 10) || 0;
        const parentId = getVal(r, 5, '').trim();
        const isVisibleInMenu = getVal(r, 11, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N';
        const envMode = getVal(r, 12, 'prod').toLowerCase().trim() || 'prod';
        const requiredRole = getVal(r, 13, '檢視').trim() || '檢視';

        return {
            menu_id: menuId,
            app_track: getVal(r, 1, '公開版'),
            menu_name_zh: getVal(r, 2, '未命名選單'),
            menu_name_en: getVal(r, 3, 'Menu Item'),
            menu_level: menuLevel,
            parent_id: parentId,
            sort_order: parseInt(getVal(r, 6, String((idx + 1) * 10)), 10) || ((idx + 1) * 10),
            route_url: getVal(r, 7, '#'),
            fa_icon: getVal(r, 8, 'fa-solid fa-circle'),
            is_active: getVal(r, 9, 'Y').toUpperCase(),
            dev_status: getVal(r, 10, '已完成'),
            is_visible_in_menu: isVisibleInMenu,
            env_mode: envMode,
            required_role: requiredRole,
            related_tables: getVal(r, 14, ''),
            function_desc: getVal(r, 15, ''),
            created_by: getVal(r, 16, 'ADMIN'),
            created_at: getVal(r, 17, '2026-01-01 00:00:00'),
            updated_by: getVal(r, 18, 'ADMIN'),
            updated_at: getVal(r, 19, '2026-01-01 00:00:00')
        };
    }).filter(item => item.menu_name_zh !== '未命名選單');
}

/**
 * 將節點物件轉為 20 欄試算表寫入陣列，確保新增、編輯與快速狀態切換共用單一結構。
 */
function buildRowDataArray(node) {
    return [
        node.menu_id,
        node.app_track,
        node.menu_name_zh,
        node.menu_name_en,
        node.menu_level,
        node.parent_id,
        node.sort_order,
        node.route_url,
        node.fa_icon,
        node.is_active,
        node.dev_status,
        node.is_visible_in_menu,
        node.env_mode,
        node.required_role,
        node.related_tables,
        node.function_desc,
        node.created_by,
        node.created_at,
        node.updated_by,
        node.updated_at
    ];
}

// ==========================================================================
// 5. 介面事件綁定與篩選引擎
// ==========================================================================
function bindUIEvents() {
    filterDockController = UI.initResponsiveFilterDock({
        keywordSelector: '#filterKeyword'
    });

    let keywordTimer = null;
    $('.form-filter-control').on('change', function () {
        if (this.id === 'filterKeyword') return;
        refreshFilteredViews();
    });

    $('#filterKeyword').on('input', function () {
        clearTimeout(keywordTimer);
        keywordTimer = setTimeout(() => refreshFilteredViews(), 180);
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterMenuLevel').val('ALL');
        $('#filterDevStatus').val('ALL');
        $('#filterIsActive').val('ALL');
        $('#filterIsVisible').val('ALL');
        $('#filterEnvMode').val('ALL');
        $('#filterRequiredRole').val('ALL');
        $('#filterKeyword').val('');
        filterDockController.refresh();
        refreshFilteredViews();
    });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        if ($(e.target).attr('data-bs-target') === '#containerTableView') {
            if (!dataTableMenu) {
                renderMenuDataTable();
            } else {
                requestAnimationFrame(() => {
                    dataTableMenu.columns.adjust().draw(false);
                });
            }
        }
    });

    $('#fieldFaIcon').on('input', function () {
        const icon = $(this).val().trim();
        $('#iconPreview').html(`<i class="${escapeHtml(icon || 'fa-solid fa-bars')}"></i>`);
    });

    $('#fieldAppTrack').on('change', function () {
        populateParentSelect($(this).val());
    });
}

function getFilterCriteria() {
    return {
        level: $('#filterMenuLevel').val() || 'ALL',
        devStatus: $('#filterDevStatus').val() || 'ALL',
        isActive: $('#filterIsActive').val() || 'ALL',
        isVisible: $('#filterIsVisible').val() || 'ALL',
        envMode: $('#filterEnvMode').val() || 'ALL',
        requiredRole: $('#filterRequiredRole').val() || 'ALL',
        keyword: ($('#filterKeyword').val() || '').trim().toLowerCase()
    };
}

function hasActiveFilters(criteria) {
    return criteria.level !== 'ALL'
        || criteria.devStatus !== 'ALL'
        || criteria.isActive !== 'ALL'
        || criteria.isVisible !== 'ALL'
        || criteria.envMode !== 'ALL'
        || criteria.requiredRole !== 'ALL'
        || Boolean(criteria.keyword);
}

function matchesFilter(node, criteria) {
    if (criteria.level !== 'ALL' && String(node.menu_level) !== criteria.level) return false;
    if (criteria.devStatus !== 'ALL' && node.dev_status !== criteria.devStatus) return false;
    if (criteria.isActive !== 'ALL' && node.is_active !== criteria.isActive) return false;
    if (criteria.isVisible !== 'ALL' && node.is_visible_in_menu !== criteria.isVisible) return false;
    if (criteria.envMode !== 'ALL' && node.env_mode !== criteria.envMode) return false;
    if (criteria.requiredRole !== 'ALL' && node.required_role !== criteria.requiredRole) return false;

    if (criteria.keyword) {
        const haystack = [
            node.menu_id,
            node.menu_name_zh,
            node.menu_name_en,
            node.route_url,
            node.parent_id,
            node.related_tables,
            node.function_desc
        ].join(' ').toLowerCase();
        if (!haystack.includes(criteria.keyword)) return false;
    }

    return true;
}

function getPortalMenus(portal = appState.currentPortal) {
    return appState.menus.filter(m => m.app_track === portal);
}

function getFilteredPortalMenus() {
    const criteria = getFilterCriteria();
    return getPortalMenus().filter(m => matchesFilter(m, criteria));
}

function switchPortal(portal) {
    appState.currentPortal = portal;
    $('.portal-btn').removeClass('active');
    $(`.portal-btn[data-portal="${portal}"]`).addClass('active');

    $('#treePortalBadge')
        .removeClass('badge-purple badge-blue badge-green badge-gray')
        .addClass(UIBadges.system.trackClass(portal))
        .text(portal);

    $('#tablePortalLabel').text(portal);

    const firstNode = getPortalMenus(portal)[0];
    appState.selectedMenuId = firstNode ? firstNode.menu_id : '';

    refreshView();
    AppToast.info(`已切換至【${portal}】`);
}

function refreshView() {
    renderPortalCounts();
    renderStats();
    refreshFilteredViews();
    renderNavbarSandbox();
    renderInspector();
    populateParentSelect();
}

function refreshFilteredViews() {
    renderTreeTopology();
    renderMenuDataTable();
}

// ==========================================================================
// 6. HUD 指標與各視圖渲染
// ==========================================================================
function renderPortalCounts() {
    const counts = { '核心版': 0, '團隊版': 0, '公開版': 0 };
    appState.menus.forEach(m => {
        if (Object.prototype.hasOwnProperty.call(counts, m.app_track)) {
            counts[m.app_track]++;
        }
    });
    $('#portalCountCore').text(counts['核心版']);
    $('#portalCountTeam').text(counts['團隊版']);
    $('#portalCountPublic').text(counts['公開版']);
}

function renderStats() {
    const list = getPortalMenus();
    let level0 = 0;
    let level1 = 0;
    let completed = 0;
    let inProgress = 0;
    let hidden = 0;

    list.forEach(m => {
        if (m.menu_level === 0) level0++;
        else if (m.menu_level === 1) level1++;

        if (m.menu_level === -1 || m.is_visible_in_menu === 'N') hidden++;

        if (m.dev_status === '已完成') completed++;
        else if (m.dev_status === '測試中' || m.dev_status === '修復中') inProgress++;
    });

    $('#statTotal').text(list.length);
    $('#statLevel0').text(level0);
    $('#statLevel1').text(level1);
    $('#statCompleted').text(completed);
    $('#statInProgress').text(inProgress);
    $('#statHiddenLanding').text(hidden);
}

function renderTreeTopology() {
    const $container = $('#treeContainer').empty();
    const portalList = getPortalMenus();
    const criteria = getFilterCriteria();
    const filtering = hasActiveFilters(criteria);
    const matchedIds = new Set(portalList.filter(m => matchesFilter(m, criteria)).map(m => m.menu_id));

    $('#treeMatchCount').text(`${matchedIds.size} / ${portalList.length} 筆`);

    const roots = portalList
        .filter(m => !m.parent_id && m.menu_level === 0)
        .sort((a, b) => a.sort_order - b.sort_order);

    const hiddenNodes = portalList
        .filter(m => (m.menu_level === -1 || m.is_visible_in_menu === 'N') && (!filtering || matchedIds.has(m.menu_id)))
        .sort((a, b) => a.sort_order - b.sort_order);

    let renderedCount = 0;

    roots.forEach(root => {
        const allChildren = portalList
            .filter(m => m.parent_id === root.menu_id)
            .sort((a, b) => a.sort_order - b.sort_order);

        const visibleChildren = filtering
            ? allChildren.filter(c => matchedIds.has(c.menu_id))
            : allChildren;

        const rootMatches = matchedIds.has(root.menu_id);
        if (filtering && !rootMatches && visibleChildren.length === 0) {
            return;
        }

        renderedCount++;
        const isCollapsed = !filtering && appState.collapsedGroups.has(root.menu_id);
        const $group = $('<div class="tree-group"></div>');

        $group.append(buildNodeHtml(root, 0, {
            childCount: visibleChildren.length,
            isCollapsed
        }));

        if (visibleChildren.length > 0) {
            const $childrenWrap = $(`<div class="tree-children-list ${isCollapsed ? 'd-none' : ''}" data-parent-group="${escapeHtml(root.menu_id)}"></div>`);
            visibleChildren.forEach(child => {
                $childrenWrap.append(buildNodeHtml(child, 1));
            });
            $group.append($childrenWrap);
        }

        $container.append($group);
    });

    if (hiddenNodes.length > 0) {
        renderedCount++;
        $container.append(`
            <div class="mt-3 mb-2 text-info small fw-bold d-flex align-items-center gap-1">
                <i class="fa-solid fa-route"></i>獨立隱藏落地頁 (Level -1 / hide)
                <span class="badge badge-info-subtle ms-1">${hiddenNodes.length}</span>
            </div>
        `);
        hiddenNodes.forEach(node => {
            $container.append(buildNodeHtml(node, 'hide'));
        });
    }

    if (renderedCount === 0) {
        $container.html(`
            <div class="text-center text-muted py-5">
                <i class="fa-solid fa-magnifying-glass fa-lg mb-2 d-block"></i>
                ${filtering ? '沒有符合目前篩選條件的選單節點' : '該版本尚無選單節點'}
            </div>
        `);
    }
}

function buildNodeHtml(node, levelType, meta = {}) {
    const isSelected = node.menu_id === appState.selectedMenuId ? 'selected' : '';
    const isActive = node.is_active === 'Y';
    const inactiveClass = isActive ? '' : 'is-inactive';
    const levelClass = levelType === 0 ? 'tree-node-level-0' : (levelType === 1 ? 'tree-node-level-1' : 'tree-node-level-hide');

    let devBadgeClass = 'badge-secondary';
    if (node.dev_status === '已完成') devBadgeClass = 'badge-success';
    else if (node.dev_status === '測試中') devBadgeClass = 'badge-warning';
    else if (node.dev_status === '修復中') devBadgeClass = 'badge-danger';

    const toggleBtn = (levelType === 0 && meta.childCount > 0)
        ? `<button type="button" class="tree-toggle-btn ${meta.isCollapsed ? 'collapsed' : ''}" onclick="toggleTreeGroup(event, '${escapeHtml(node.menu_id)}')" title="展開/收合子節點">
                <i class="fa-solid fa-chevron-down"></i>
           </button>`
        : '';

    const childBadge = (levelType === 0 && meta.childCount > 0)
        ? `<span class="badge badge-secondary-subtle" style="font-size: 0.65rem;">${meta.childCount}</span>`
        : '';

    return `
        <div class="tree-node-item ${levelClass} ${isSelected} ${inactiveClass}" data-menu-id="${escapeHtml(node.menu_id)}" onclick="selectNode('${escapeHtml(node.menu_id)}')">
            <div class="d-flex justify-content-between align-items-center gap-2">
                <div class="d-flex align-items-center gap-2 min-w-0">
                    ${toggleBtn}
                    <span class="text-primary flex-shrink-0"><i class="${escapeHtml(node.fa_icon || 'fa-solid fa-circle')}"></i></span>
                    <span class="fw-bold text-white text-truncate">${escapeHtml(node.menu_name_zh)}</span>
                    <span class="text-muted small flex-shrink-0 font-monospace">(${escapeHtml(node.menu_id)})</span>
                    ${childBadge}
                    <span class="badge ${devBadgeClass} flex-shrink-0" style="font-size: 0.65rem;">${escapeHtml(node.dev_status)}</span>
                </div>
                <div class="d-flex align-items-center gap-2 flex-shrink-0">
                    <span class="tree-sort-pill" title="排序權重">#${node.sort_order}</span>
                    <span class="badge badge-secondary-subtle d-none d-sm-inline-block font-monospace">${escapeHtml(node.route_url)}</span>
                    <span class="${isActive ? 'text-success' : 'text-danger'}" title="${isActive ? '啟用中' : '已停用'}">
                        <i class="fa-solid ${isActive ? 'fa-circle-check' : 'fa-ban'}"></i>
                    </span>
                </div>
            </div>
        </div>
    `;
}

function toggleTreeGroup(event, menuId) {
    event.stopPropagation();
    if (appState.collapsedGroups.has(menuId)) {
        appState.collapsedGroups.delete(menuId);
    } else {
        appState.collapsedGroups.add(menuId);
    }
    renderTreeTopology();
}

function expandAllTree() {
    appState.collapsedGroups.clear();
    renderTreeTopology();
}

function collapseAllTree() {
    getPortalMenus()
        .filter(m => !m.parent_id && m.menu_level === 0)
        .forEach(r => appState.collapsedGroups.add(r.menu_id));
    renderTreeTopology();
}

function selectNode(menuId) {
    appState.selectedMenuId = menuId;
    $('.tree-node-item').removeClass('selected');
    $(`.tree-node-item[data-menu-id="${menuId}"]`).addClass('selected');
    renderInspector();
}

function focusNodeFromTable(menuId) {
    const node = appState.menus.find(m => m.menu_id === menuId);
    if (!node) return;

    if (node.parent_id) {
        appState.collapsedGroups.delete(node.parent_id);
    }
    appState.selectedMenuId = menuId;

    const topologyTab = bootstrap.Tab.getOrCreateInstance(document.getElementById('tabTopology'));
    topologyTab.show();

    renderTreeTopology();
    renderInspector();

    const $target = $(`.tree-node-item[data-menu-id="${menuId}"]`);
    if ($target.length) {
        $target[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
}

function renderInspector() {
    const node = appState.menus.find(m => m.menu_id === appState.selectedMenuId);
    const hasNode = Boolean(node);

    $('#btnToggleActiveCurrent, #btnAddChildCurrent').prop('disabled', !hasNode);

    if (!node) {
        $('#inspectMenuId')
            .removeClass('badge-purple badge-blue badge-green')
            .addClass('badge-secondary')
            .text('-');
        $('#inspectSortBadge').text('排序 -');
        $('#inspectMenuNameZh').text('請選取節點');
        $('#inspectMenuNameEn').text('-');
        $('#inspectParentId').text('-');
        $('#inspectRouteUrl').text('-');
        $('#inspectFaIcon').html('-');
        $('#inspectMenuLevel').text('-');
        $('#inspectRelatedTables').text('-');
        $('#inspectFunctionDesc').text('-');
        $('#inspectVisibleMenu').text('-');
        $('#inspectEnvMode').text('-');
        $('#inspectRequiredRole').text('-');
        $('#inspectActiveBadge').attr('class', 'badge badge-secondary').html('<i class="fa-solid fa-circle-question me-1"></i>未選取');
        $('#inspectDevStatusBadge').attr('class', 'badge badge-secondary').text('-');
        $('#inspectCreatedTrail').text('建立紀錄：-');
        $('#inspectAuditTrail').text('最後異動：-');
        $('#btnToggleActiveLabel').text('切換狀態');
        return;
    }

    $('#inspectMenuId')
        .removeClass('badge-purple badge-blue badge-green badge-gray badge-secondary')
        .addClass(UIBadges.system.trackClass(node.app_track))
        .text(node.menu_id);

    $('#inspectSortBadge').text(`排序 ${node.sort_order}`);
    $('#inspectMenuNameZh').text(node.menu_name_zh);
    $('#inspectMenuNameEn').text(node.menu_name_en || 'None');
    $('#inspectParentId').text(node.parent_id || 'NULL (頂層/獨立頁)');
    $('#inspectRouteUrl').text(node.route_url);
    $('#inspectFaIcon').html(`<i class="${escapeHtml(node.fa_icon)} me-1"></i>${escapeHtml(node.fa_icon)}`);
    $('#inspectMenuLevel').text(`${node.menu_level} (${node.menu_level === 0 ? '頂層大類' : node.menu_level === 1 ? '二級子功能' : '隱藏落地頁'})`);
    $('#inspectRelatedTables').text(node.related_tables || '無對應資料表 (靜態)');
    $('#inspectFunctionDesc').text(node.function_desc || '無特定業務說明');
    $('#inspectVisibleMenu').text(node.is_visible_in_menu === 'N' ? 'N (隱藏)' : 'Y (顯示)');
    $('#inspectEnvMode').text(node.env_mode === 'dev' ? 'dev (測試)' : 'prod (正式)');
    $('#inspectRequiredRole').text(node.required_role || '檢視');

    if (node.is_active === 'Y') {
        $('#inspectActiveBadge')
            .attr('class', 'badge badge-success-subtle')
            .html('<i class="fa-solid fa-circle-check me-1"></i>啟用中');
        $('#btnToggleActiveLabel').text('停用');
    } else {
        $('#inspectActiveBadge')
            .attr('class', 'badge badge-danger-subtle')
            .html('<i class="fa-solid fa-ban me-1"></i>已停用');
        $('#btnToggleActiveLabel').text('啟用');
    }

    $('#btnAddChildCurrent').prop('disabled', node.menu_level !== 0);

    let devClass = 'badge-secondary';
    if (node.dev_status === '已完成') devClass = 'badge-success';
    else if (node.dev_status === '測試中') devClass = 'badge-warning';
    else if (node.dev_status === '修復中') devClass = 'badge-danger';

    $('#inspectDevStatusBadge').attr('class', `badge ${devClass}`).text(node.dev_status);
    $('#inspectCreatedTrail').text(`建立：${node.created_by || 'ADMIN'} ‧ ${node.created_at || '-'}`);
    $('#inspectAuditTrail').text(`最後異動：${node.updated_by || 'ADMIN'} ‧ ${node.updated_at || '-'}`);
}

function renderNavbarSandbox() {
    const $sandbox = $('#navbarSandbox').empty();
    const portalList = getPortalMenus();
    const visibleRoots = portalList
        .filter(m => m.menu_level === 0 && m.is_active === 'Y' && m.is_visible_in_menu !== 'N')
        .sort((a, b) => a.sort_order - b.sort_order);

    if (visibleRoots.length === 0) {
        $sandbox.html('<span class="text-muted small">此站點目前無任何啟用中的頂層選單項目</span>');
        return;
    }

    visibleRoots.forEach(root => {
        const children = portalList
            .filter(c => c.parent_id === root.menu_id && c.is_active === 'Y' && c.is_visible_in_menu !== 'N')
            .sort((a, b) => a.sort_order - b.sort_order);

        if (children.length === 0) {
            $sandbox.append(`
                <div class="sandbox-nav-group">
                    <button type="button" class="sandbox-nav-pill ${root.menu_id === appState.selectedMenuId ? 'active' : ''}" onclick="selectNode('${escapeHtml(root.menu_id)}')">
                        <i class="${escapeHtml(root.fa_icon)} text-primary"></i>
                        <span>${escapeHtml(root.menu_name_zh)}</span>
                    </button>
                </div>
            `);
            return;
        }

        const childItemsHtml = children.map(child => `
            <li>
                <button type="button" class="sandbox-dropdown-item" onclick="selectNode('${escapeHtml(child.menu_id)}')">
                    <span><i class="${escapeHtml(child.fa_icon)} text-info me-2"></i>${escapeHtml(child.menu_name_zh)}</span>
                    <span class="text-muted font-monospace" style="font-size: 0.7rem;">${escapeHtml(child.menu_id)}</span>
                </button>
            </li>
        `).join('');

        $sandbox.append(`
            <div class="sandbox-nav-group dropdown">
                <button type="button" class="sandbox-nav-pill dropdown-toggle ${root.menu_id === appState.selectedMenuId ? 'active' : ''}" data-bs-toggle="dropdown" aria-expanded="false" onclick="selectNode('${escapeHtml(root.menu_id)}')">
                    <i class="${escapeHtml(root.fa_icon)} text-primary"></i>
                    <span>${escapeHtml(root.menu_name_zh)}</span>
                </button>
                <ul class="dropdown-menu sandbox-dropdown-menu">
                    ${childItemsHtml}
                </ul>
            </div>
        `);
    });
}

function populateParentSelect(targetPortal = $('#fieldAppTrack').val() || appState.currentPortal) {
    const $select = $('#fieldParentId').empty();
    $select.append('<option value="">NULL (頂層根節點 / 獨立落地頁)</option>');

    const roots = getPortalMenus(targetPortal)
        .filter(m => m.menu_level === 0)
        .sort((a, b) => a.sort_order - b.sort_order);

    roots.forEach(r => {
        $select.append(`<option value="${escapeHtml(r.menu_id)}">${escapeHtml(r.menu_id)} - ${escapeHtml(r.menu_name_zh)}</option>`);
    });
}

function renderMenuDataTable() {
    const filteredList = getFilteredPortalMenus();
    const formatted = filteredList.map(m => formatTableRow(m));

    $('#tableCountBadge').text(filteredList.length);
    $('#tableFilteredCount').text(filteredList.length);

    if (!dataTableMenu && !$('#containerTableView').hasClass('active')) {
        return;
    }

    if (dataTableMenu) {
        dataTableMenu.clear();
        dataTableMenu.rows.add(formatted);
        dataTableMenu.draw();
    } else {
        dataTableMenu = $('#tableMenu').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[5, 'asc']],
            columns: [
                { data: 'menu_id', width: '95px' },
                { data: 'names', width: '200px' },
                { data: 'track', className: 'text-center', width: '95px' },
                { data: 'level', className: 'text-center', width: '75px' },
                { data: 'parent', width: '95px' },
                { data: 'sort', className: 'text-center', width: '75px' },
                { data: 'url', width: '170px' },
                { data: 'icon', className: 'text-center', width: '75px' },
                { data: 'status', className: 'text-center', width: '105px' },
                { data: 'active', className: 'text-center', width: '100px' },
                { data: 'actions', className: 'text-end', width: '135px', orderable: false }
            ]
        });
    }
}

function formatTableRow(m) {
    const idEsc = escapeHtml(m.menu_id);
    const actionButtons = `
        <div class="d-flex align-items-center justify-content-end gap-1">
            <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="focusNodeFromTable('${idEsc}')" title="在拓樸中檢視"><i class="fa-solid fa-crosshairs"></i></button>
            <button type="button" class="btn btn-sm btn-outline-primary py-1 px-2" onclick="openEditModal('${idEsc}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteMenuItem('${idEsc}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
        </div>
    `;

    return {
        menu_id: `<span class="fw-bold font-monospace">${idEsc}</span>`,
        names: `<div class="cell-wrap"><div>${escapeHtml(m.menu_name_zh)}</div><div class="text-muted small">${escapeHtml(m.menu_name_en || '')}</div></div>`,
        track: UIBadges.system.track(m.app_track),
        level: `<span class="badge badge-secondary-subtle">${m.menu_level}</span>`,
        parent: `<code class="text-info">${escapeHtml(m.parent_id || 'NULL')}</code>`,
        sort: m.sort_order,
        url: `<div class="cell-wrap"><span class="small font-monospace">${escapeHtml(m.route_url)}</span></div>`,
        icon: `<i class="${escapeHtml(m.fa_icon)}"></i>`,
        status: UIBadges.system.devStatus(m.dev_status),
        active: UIBadges.common.boolean(m.is_active === 'Y', '啟用', '停用'),
        actions: actionButtons
    };
}

// ==========================================================================
// 7. Modal 表單與快捷 CRUD 操作
// ==========================================================================
function openAddMenuModal() {
    $('#modalTitle').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增選單節點');
    $('#formMode').val('add');
    $('#formMenu')[0].reset();
    $('#fieldMenuId').prop('readonly', false).val('');
    $('#fieldAppTrack').val(appState.currentPortal);
    populateParentSelect(appState.currentPortal);
    $('#fieldMenuLevel').val('0');
    $('#fieldParentId').val('');
    $('#fieldSortOrder').val(10);
    $('#fieldDevStatus').val('已完成');
    $('#fieldIsActive').prop('checked', true);
    $('#fieldIsVisibleInMenu').prop('checked', true);
    $('#fieldEnvMode').val('prod');
    $('#fieldRequiredRole').val('檢視');
    $('#iconPreview').html('<i class="fa-solid fa-bars"></i>');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMenu')).show();
}

function openAddChildModal() {
    const parentNode = appState.menus.find(m => m.menu_id === appState.selectedMenuId);
    if (!parentNode || parentNode.menu_level !== 0) {
        AppToast.warning('請先選取一個頂層大類 (Level 0) 節點！');
        return;
    }

    openAddMenuModal();
    $('#modalTitle').html(`<i class="fa-solid fa-folder-plus text-info me-1"></i>新增子節點（隸屬 ${escapeHtml(parentNode.menu_name_zh)}）`);
    $('#fieldAppTrack').val(parentNode.app_track);
    populateParentSelect(parentNode.app_track);
    $('#fieldMenuLevel').val('1');
    $('#fieldParentId').val(parentNode.menu_id);

    const siblings = appState.menus.filter(m => m.app_track === parentNode.app_track && m.parent_id === parentNode.menu_id);
    const maxSort = siblings.reduce((max, item) => Math.max(max, item.sort_order || 0), 0);
    $('#fieldSortOrder').val(maxSort + 10);
}

function openEditCurrent() {
    if (!appState.selectedMenuId) {
        AppToast.warning('請先選取欲編輯的節點！');
        return;
    }
    openEditModal(appState.selectedMenuId);
}

function openEditModal(menuId) {
    const node = appState.menus.find(m => m.menu_id === menuId);
    if (!node) return;

    $('#modalTitle').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯選單節點');
    $('#formMode').val('edit');
    $('#fieldMenuId').prop('readonly', true).val(node.menu_id);
    $('#fieldAppTrack').val(node.app_track);
    populateParentSelect(node.app_track);
    $('#fieldMenuLevel').val(String(node.menu_level));
    $('#fieldParentId').val(node.parent_id || '');
    $('#fieldMenuNameZh').val(node.menu_name_zh);
    $('#fieldMenuNameEn').val(node.menu_name_en);
    $('#fieldRouteUrl').val(node.route_url);
    $('#fieldFaIcon').val(node.fa_icon);
    $('#fieldSortOrder').val(node.sort_order);
    $('#fieldDevStatus').val(node.dev_status);
    $('#fieldRelatedTables').val(node.related_tables || '');
    $('#fieldFunctionDesc').val(node.function_desc || '');
    $('#fieldIsActive').prop('checked', node.is_active === 'Y');
    $('#fieldIsVisibleInMenu').prop('checked', node.is_visible_in_menu !== 'N');
    $('#fieldEnvMode').val(node.env_mode || 'prod');
    $('#fieldRequiredRole').val(node.required_role || '檢視');
    $('#iconPreview').html(`<i class="${escapeHtml(node.fa_icon || 'fa-solid fa-bars')}"></i>`);

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalMenu')).show();
}

async function saveMenuItem() {
    const mode = $('#formMode').val();
    const menuId = $('#fieldMenuId').val().trim();
    const menuNameZh = $('#fieldMenuNameZh').val().trim();
    const appTrack = $('#fieldAppTrack').val();
    const routeUrl = $('#fieldRouteUrl').val().trim();

    if (!menuId) {
        AppToast.warning('請輸入「選單 ID」！');
        $('#fieldMenuId').focus();
        return;
    }
    if (!appTrack) {
        AppToast.warning('請選擇「所屬版本」！');
        $('#fieldAppTrack').focus();
        return;
    }
    if (!menuNameZh) {
        AppToast.warning('請輸入「中文名稱」！');
        $('#fieldMenuNameZh').focus();
        return;
    }
    if (!routeUrl) {
        AppToast.warning('請輸入「路由路徑」！');
        $('#fieldRouteUrl').focus();
        return;
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existingNode = appState.menus.find(m => m.menu_id === menuId);

    if (mode === 'add' && existingNode) {
        AppToast.warning(`選單 ID【${menuId}】已存在，請改用其他 ID！`);
        $('#fieldMenuId').focus();
        return;
    }

    const updatedNodeObj = {
        menu_id: menuId,
        app_track: appTrack,
        menu_name_zh: menuNameZh,
        menu_name_en: $('#fieldMenuNameEn').val().trim(),
        menu_level: parseInt($('#fieldMenuLevel').val(), 10) || 0,
        parent_id: ($('#fieldParentId').val() || '').trim(),
        sort_order: parseInt($('#fieldSortOrder').val(), 10) || 10,
        route_url: routeUrl || '#',
        fa_icon: $('#fieldFaIcon').val().trim() || 'fa-solid fa-circle',
        is_active: $('#fieldIsActive').is(':checked') ? 'Y' : 'N',
        dev_status: $('#fieldDevStatus').val(),
        is_visible_in_menu: $('#fieldIsVisibleInMenu').is(':checked') ? 'Y' : 'N',
        env_mode: $('#fieldEnvMode').val() || 'prod',
        required_role: $('#fieldRequiredRole').val() || '檢視',
        related_tables: $('#fieldRelatedTables').val().trim(),
        function_desc: $('#fieldFunctionDesc').val().trim(),
        created_by: (mode === 'edit' && existingNode) ? (existingNode.created_by || currentUser) : currentUser,
        created_at: (mode === 'edit' && existingNode) ? (existingNode.created_at || nowStr) : nowStr,
        updated_by: currentUser,
        updated_at: nowStr
    };

    const rowDataArray = buildRowDataArray(updatedNodeObj);
    const $btnSave = $('#btnSaveMenu');

    try {
        $btnSave.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.MENUS, menuId, rowDataArray, GAS_DEPLOY_ID.SYS);
            appState.menus.push(updatedNodeObj);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.MENUS, menuId, rowDataArray, GAS_DEPLOY_ID.SYS);
            const index = appState.menus.findIndex(m => m.menu_id === menuId);
            if (index !== -1) {
                appState.menus[index] = updatedNodeObj;
            }
        }

        appState.selectedMenuId = menuId;
        if (updatedNodeObj.app_track !== appState.currentPortal) {
            switchPortal(updatedNodeObj.app_track);
        } else {
            refreshView();
        }

        const modalInstance = bootstrap.Modal.getInstance(document.getElementById('modalMenu'));
        if (modalInstance) modalInstance.hide();

        AppToast.success(`節點【${menuId}】雲端儲存成功！`);
    } catch (err) {
        AppToast.error('寫入失敗：' + err.message);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

async function toggleActiveCurrent() {
    const node = appState.menus.find(m => m.menu_id === appState.selectedMenuId);
    if (!node) {
        AppToast.warning('請先選取節點！');
        return;
    }

    const nextActive = node.is_active === 'Y' ? 'N' : 'Y';
    const actionText = nextActive === 'Y' ? '啟用' : '停用';
    const updatedNode = {
        ...node,
        is_active: nextActive,
        updated_by: getCurrentUser(),
        updated_at: AppDate.now('full')
    };

    const $btn = $('#btnToggleActiveCurrent');
    try {
        $btn.prop('disabled', true);
        await SheetAdapter.updateRow(SHEET_NAMES.MENUS, node.menu_id, buildRowDataArray(updatedNode), GAS_DEPLOY_ID.SYS);
        const index = appState.menus.findIndex(m => m.menu_id === node.menu_id);
        if (index !== -1) {
            appState.menus[index] = updatedNode;
        }
        refreshView();
        AppToast.success(`已${actionText}節點【${node.menu_name_zh}】`);
    } catch (err) {
        AppToast.error(`${actionText}失敗：` + err.message);
    } finally {
        $btn.prop('disabled', false);
    }
}

function deleteCurrent() {
    if (!appState.selectedMenuId) {
        AppToast.warning('請先選取欲刪除的節點！');
        return;
    }
    deleteMenuItem(appState.selectedMenuId);
}

async function deleteMenuItem(menuId) {
    const ok = await AppDialog.confirm(`確定要自 Google 試算表中永久刪除節點【${menuId}】嗎？`, {
        title: '刪除節點確認',
        confirmText: '確認刪除',
        confirmClass: 'btn-danger'
    });
    if (!ok) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.MENUS, menuId, GAS_DEPLOY_ID.SYS);

        appState.menus = appState.menus.filter(m => m.menu_id !== menuId);
        if (appState.selectedMenuId === menuId) {
            const nextNode = getPortalMenus()[0];
            appState.selectedMenuId = nextNode ? nextNode.menu_id : '';
        }
        refreshView();

        AppToast.success(`節點【${menuId}】已自雲端試算表刪除！`);
    } catch (err) {
        AppToast.error('刪除失敗：' + err.message);
    }
}

// ==========================================================================
// 8. 匯出工具與輔助函式
// ==========================================================================
function exportJson() {
    const exportList = getFilteredPortalMenus();
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(exportList, null, 4));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute('href', dataStr);
    dlAnchor.setAttribute('download', `sys_menus_${appState.currentPortal}_${AppDate.toClean8(new Date())}.json`);
    dlAnchor.click();
    AppToast.info(`已匯出 ${exportList.length} 筆 JSON 選單檔案`);
}

function exportCsv() {
    const exportList = getFilteredPortalMenus();
    const csv = Papa.unparse(exportList);
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sys_menus_${appState.currentPortal}_${AppDate.toClean8(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    AppToast.info(`已匯出 ${exportList.length} 筆 CSV 選單主檔`);
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

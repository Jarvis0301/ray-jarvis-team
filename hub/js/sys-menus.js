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
let appState = {
    menus: [],
    activeMenuList: [],
    currentPortal: '核心版',
    selectedMenuId: ''
};

let menuDataTableInstance = null;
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

    if (SPREADSHEET_ID) {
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
            throw new Error("試算表『選單架構』工作表中未讀取到任何有效數據。");
        }

        const parsedMenus = parseMenusTable(rawRows);
        appState.menus = parsedMenus;

        if (!appState.selectedMenuId || !parsedMenus.some(m => m.menu_id === appState.selectedMenuId)) {
            const firstNode = parsedMenus.find(m => m.app_track === appState.currentPortal);
            if (firstNode) {
                appState.selectedMenuId = firstNode.menu_id;
            }
        }
        
        refreshView();
        AppToast.success(`已成功自 Google 試算表同步 ${parsedMenus.length} 筆選單節點`);
    } catch (err) {
        console.warn("Google Sheets 選單架構讀取失敗:", err);
        appState.menus = [];
        appState.selectedMenuId = '';
        refreshView();
        AppToast.error("Google 試算表連線異常或無資料，無法載入選單！");
    } finally {
        AppLoading.hide();
    }
}

function parseMenusTable(rows) {
    return rows.map((r, idx) => {
        const menuId = getVal(r, 0, `M_${String(idx + 1).padStart(3, '0')}`);
        const menuLevel = parseInt(getVal(r, 4, '0'), 10) || 0;
        const rawParent = getVal(r, 5, '').trim();
        const parentId = (rawParent === 'root' || rawParent === 'hide') ? '' : rawParent;
        const visibleRaw = getVal(r, 17, '').toUpperCase();
        const isVisibleInMenu = visibleRaw
            ? (visibleRaw === 'Y' ? 'Y' : 'N')
            : ((menuLevel === -1 || rawParent === 'hide') ? 'N' : 'Y');
        const envMode = getVal(r, 18, '').toLowerCase().trim() || (/^(PT|TT|HT)/.test(menuId) ? 'dev' : 'prod');
        const requiredRole = getVal(r, 19, '檢視').trim() || '檢視';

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
            related_tables: getVal(r, 11, ''),
            function_desc: getVal(r, 12, ''),
            created_by: getVal(r, 13, 'ADMIN'),
            created_at: getVal(r, 14, '2026-01-01 00:00:00'),
            updated_by: getVal(r, 15, 'ADMIN'),
            updated_at: getVal(r, 16, '2026-01-01 00:00:00'),
            is_visible_in_menu: isVisibleInMenu,
            env_mode: envMode,
            required_role: requiredRole
        };
    }).filter(item => item.menu_name_zh !== '未命名選單');
}

// ==========================================================================
// 5. 介面事件綁定與視圖渲染中樞
// ==========================================================================
function bindUIEvents() {
    $('#fieldFaIcon').on('input', function() {
        const icon = $(this).val().trim();
        $('#iconPreview').html(`<i class="${icon || 'fa-solid fa-bars'}"></i>`);
    });
}

function switchPortal(portal) {
    appState.currentPortal = portal;
    $('.portal-btn').removeClass('active');
    $(`.portal-btn[data-portal="${portal}"]`).addClass('active');

    $('#treePortalBadge')
        .removeClass('badge-purple badge-blue badge-green badge-gray')
        .addClass(UIBadges.system.trackClass(portal))
        .text(portal);

    const firstNode = appState.menus.find(m => m.app_track === portal);
    appState.selectedMenuId = firstNode ? firstNode.menu_id : '';

    refreshView();
    AppToast.info(`已切換至【${portal}】`);
}

function refreshView() {
    renderStats();
    renderTreeTopology();
    renderInspector();
    renderNavbarSandbox();
    populateParentSelect();
    renderMenuDataTable();
}

function renderStats() {
    const list = appState.menus.filter(m => m.app_track === appState.currentPortal);
    let completed = 0, testing = 0, fixing = 0, hidden = 0;

    list.forEach(m => {
        if (m.menu_level === -1 || m.is_visible_in_menu === 'N') hidden++;
        if (m.dev_status === '已完成') completed++;
        else if (m.dev_status === '測試中') testing++;
        else if (m.dev_status === '修復中') fixing++;
    });

    $('#statCompleted').text(completed);
    $('#statTesting').text(testing);
    $('#statFixing').text(fixing);
    $('#statHiddenLanding').text(hidden);
}

function renderTreeTopology() {
    const $container = $('#treeContainer').empty();
    const list = appState.menus.filter(m => m.app_track === appState.currentPortal);

    const roots = list.filter(m => !m.parent_id && m.menu_level === 0).sort((a, b) => a.sort_order - b.sort_order);
    const hiddenNodes = list.filter(m => m.menu_level === -1 || m.is_visible_in_menu === 'N').sort((a, b) => a.sort_order - b.sort_order);

    if (roots.length === 0 && hiddenNodes.length === 0) {
        $container.html('<div class="text-center text-muted p-4"><i class="fa-solid fa-circle-exclamation me-1"></i>該版本尚無選單節點</div>');
        return;
    }

    roots.forEach(root => {
        $container.append(buildNodeHtml(root, 0));
        const children = list.filter(m => m.parent_id === root.menu_id).sort((a, b) => a.sort_order - b.sort_order);
        children.forEach(child => {
            $container.append(buildNodeHtml(child, 1));
        });
    });

    if (hiddenNodes.length > 0) {
        $container.append(`
            <div class="mt-3 mb-2 text-info small fw-bold">
                <i class="fa-solid fa-route me-1"></i>獨立隱藏落地頁 (Level -1 / hide)
            </div>
        `);
        hiddenNodes.forEach(node => {
            $container.append(buildNodeHtml(node, 'hide'));
        });
    }
}

function buildNodeHtml(node, levelType) {
    const isSelected = node.menu_id === appState.selectedMenuId ? 'selected' : '';
    const isActive = node.is_active === 'Y';
    const levelClass = levelType === 0 ? 'tree-node-level-0' : (levelType === 1 ? 'tree-node-level-1' : 'tree-node-level-hide');

    let devBadgeClass = 'badge-secondary';
    if (node.dev_status === '已完成') devBadgeClass = 'badge-success';
    else if (node.dev_status === '測試中') devBadgeClass = 'badge-warning';
    else if (node.dev_status === '修復中') devBadgeClass = 'badge-danger';

    return `
        <div class="tree-node-item ${levelClass} ${isSelected}" data-menu-id="${node.menu_id}" onclick="selectNode('${node.menu_id}')">
            <div class="d-flex justify-content-between align-items-center">
                <div class="d-flex align-items-center">
                    <span class="text-secondary me-2"><i class="${node.fa_icon || 'fa-solid fa-circle'}"></i></span>
                    <span class="fw-bold me-2 text-white">${node.menu_name_zh}</span>
                    <span class="text-muted small">(${node.menu_id})</span>
                    <span class="badge ${devBadgeClass} ms-2" style="font-size: 0.65rem;">${node.dev_status}</span>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <span class="badge badge-secondary-subtle">${node.route_url}</span>
                    <span class="${isActive ? 'text-success' : 'text-danger'}" title="${isActive ? '啟用中' : '已停用'}">
                        <i class="fa-solid ${isActive ? 'fa-circle-check' : 'fa-ban'}"></i>
                    </span>
                </div>
            </div>
        </div>
    `;
}

function selectNode(menuId) {
    appState.selectedMenuId = menuId;
    $('.tree-node-item').removeClass('selected');
    $(`.tree-node-item[data-menu-id="${menuId}"]`).addClass('selected');
    renderInspector();
}

function renderInspector() {
    const node = appState.menus.find(m => m.menu_id === appState.selectedMenuId);
    if (!node) {
        $('#inspectMenuId')
            .removeClass('badge-purple badge-blue badge-green')
            .addClass('badge-secondary')
            .text('-');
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
        $('#inspectAuditTrail').text('最後異動：-');
        return;
    }

    $('#inspectMenuId')
        .removeClass('badge-purple badge-blue badge-green badge-gray')
        .addClass(UIBadges.system.trackClass(node.app_track))
        .text(node.menu_id);
    
    $('#inspectMenuNameZh').text(node.menu_name_zh);
    $('#inspectMenuNameEn').text(node.menu_name_en || 'None');
    $('#inspectParentId').text(node.parent_id || 'NULL (頂層/獨立頁)');
    $('#inspectRouteUrl').text(node.route_url);
    $('#inspectFaIcon').html(`<i class="${node.fa_icon} me-1"></i>${node.fa_icon}`);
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
    } else {
        $('#inspectActiveBadge')
            .attr('class', 'badge badge-danger-subtle')
            .html('<i class="fa-solid fa-ban me-1"></i>已停用');
    }

    let devClass = 'badge-secondary';
    if (node.dev_status === '已完成') devClass = 'badge-success';
    else if (node.dev_status === '測試中') devClass = 'badge-warning';
    else if (node.dev_status === '修復中') devClass = 'badge-danger';

    $('#inspectDevStatusBadge').attr('class', `badge ${devClass}`).text(node.dev_status);
    $('#inspectAuditTrail').text(`最後異動：${node.updated_by || 'ADMIN'} ‧ ${node.updated_at || '-'}`);
}

function renderNavbarSandbox() {
    const $sandbox = $('#navbarSandbox').empty();
    const visibleRoots = appState.menus.filter(m => m.app_track === appState.currentPortal && m.menu_level === 0 && m.is_active === 'Y' && m.is_visible_in_menu !== 'N').sort((a, b) => a.sort_order - b.sort_order);

    if (visibleRoots.length === 0) {
        $sandbox.html('<span class="text-muted small">此站點目前無任何 Level 0 啟用項目</span>');
        return;
    }

    visibleRoots.forEach(r => {
        $sandbox.append(`
            <div class="sandbox-nav-pill">
                <i class="${r.fa_icon} text-primary me-1"></i>${r.menu_name_zh}
            </div>
        `);
    });
}

function populateParentSelect() {
    const $select = $('#fieldParentId').empty();
    $select.append('<option value="">NULL (頂層根節點 / 獨立落地頁)</option>');

    const roots = appState.menus.filter(m => m.app_track === appState.currentPortal && m.menu_level === 0);
    roots.forEach(r => {
        $select.append(`<option value="${r.menu_id}">${r.menu_id} - ${r.menu_name_zh}</option>`);
    });
}

function renderMenuDataTable() {
    const currentList = appState.menus.filter(m => m.app_track === appState.currentPortal);
    const formatted = currentList.map(m => formatTableRow(m));

    if (menuDataTableInstance) {
        menuDataTableInstance.clear();
        menuDataTableInstance.rows.add(formatted);
        menuDataTableInstance.draw();
    } else {
        menuDataTableInstance = $('#menuDataTable').DataTable({
            data: formatted,
            columns: [
                { data: 'menu_id' },
                { data: 'names' },
                { data: 'track', className: 'text-center' },
                { data: 'level', className: 'text-center' },
                { data: 'parent' },
                { data: 'sort', className: 'text-center' },
                { data: 'url' },
                { data: 'icon', className: 'text-center' },
                { data: 'status', className: 'text-center' },
                { data: 'active', className: 'text-center' },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

function formatTableRow(m) {
    const actionButtons = `
        <button class="btn btn-sm btn-outline-primary" onclick="openEditModal('${m.menu_id}')"><i class="fa-solid fa-pen"></i></button>
        <button class="btn btn-sm btn-outline-danger" onclick="deleteMenuItem('${m.menu_id}')"><i class="fa-solid fa-trash-alt"></i></button>
    `;

    return {
        menu_id: `<span class="fw-bold">${m.menu_id}</span>`,
        names: `<div>${m.menu_name_zh}</div><div class="text-muted small">${m.menu_name_en || ''}</div>`,
        track: UIBadges.system.track(m.app_track),
        level: `<span class="badge badge-secondary-subtle">${m.menu_level}</span>`,
        parent: `<code class="text-info">${m.parent_id || 'NULL'}</code>`,
        sort: m.sort_order,
        url: `<span class="small">${m.route_url}</span>`,
        icon: `<i class="${m.fa_icon} me-1"></i>`,
        status: UIBadges.system.devStatus(m.dev_status),
        active: UIBadges.common.boolean(m.is_active === 'Y', '啟用', '停用'),
        actions: actionButtons
    };
}

// ==========================================================================
// 6. Modal 表單操作 (CRUD)
// ==========================================================================
function openAddMenuModal() {
    $('#modalTitle').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增選單節點');
    $('#formMode').val('add');
    $('#menuForm')[0].reset();
    $('#fieldMenuId').prop('readonly', false).val('');
    $('#fieldAppTrack').val(appState.currentPortal);
    $('#fieldMenuLevel').val('0');
    $('#fieldParentId').val('');
    $('#fieldSortOrder').val(10);
    $('#fieldDevStatus').val('已完成');
    $('#fieldIsActive').prop('checked', true);
    $('#fieldIsVisibleInMenu').prop('checked', true);
    $('#fieldEnvMode').val('prod');
    $('#fieldRequiredRole').val('檢視');
    $('#iconPreview').html('<i class="fa-solid fa-bars"></i>');
    populateParentSelect();
    new bootstrap.Modal(document.getElementById('menuModal')).show();
}

function openEditCurrent() {
    if (!appState.selectedMenuId) {
        AppToast.warning("請先選取欲編輯的節點！");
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
    populateParentSelect();
    $('#fieldMenuLevel').val(node.menu_level);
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
    $('#iconPreview').html(`<i class="${node.fa_icon || 'fa-solid fa-bars'}"></i>`);

    new bootstrap.Modal(document.getElementById('menuModal')).show();
}

async function saveMenuItem() {
    const mode = $('#formMode').val();
    const menuId = $('#fieldMenuId').val().trim();
    const menuNameZh = $('#fieldMenuNameZh').val().trim();
    const appTrack = $('#fieldAppTrack').val();
    const routeUrl = $('#fieldRouteUrl').val().trim();

    // AppToast 欄位檢核與自動聚焦
    if (!menuId) {
        AppToast.warning("請輸入「選單 ID」！");
        $('#fieldMenuId').focus();
        return;
    }
    if (!appTrack) {
        AppToast.warning("請選擇「所屬版本」！");
        $('#fieldAppTrack').focus();
        return;
    }
    if (!menuNameZh) {
        AppToast.warning("請輸入「中文名稱」！");
        $('#fieldMenuNameZh').focus();
        return;
    }
    if (!routeUrl) {
        AppToast.warning("請輸入「路由路徑」！");
        $('#fieldRouteUrl').focus();
        return;
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');

    const existingNode = appState.menus.find(m => m.menu_id === menuId);
    const createdBy = (mode === 'edit' && existingNode) ? (existingNode.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existingNode) ? (existingNode.created_at || nowStr) : nowStr;

    const isVisibleInMenu = $('#fieldIsVisibleInMenu').is(':checked') ? 'Y' : 'N';
    const envMode = $('#fieldEnvMode').val() || 'prod';
    const requiredRole = $('#fieldRequiredRole').val() || '檢視';
    const parentId = ($('#fieldParentId').val() || '').trim();

    const rowDataArray = [
        menuId,
        appTrack,
        menuNameZh,
        $('#fieldMenuNameEn').val().trim(),
        parseInt($('#fieldMenuLevel').val(), 10) || 0,
        parentId,
        parseInt($('#fieldSortOrder').val(), 10) || 10,
        $('#fieldRouteUrl').val().trim() || '#',
        $('#fieldFaIcon').val().trim() || 'fa-solid fa-circle',
        $('#fieldIsActive').is(':checked') ? 'Y' : 'N',
        $('#fieldDevStatus').val(),
        $('#fieldRelatedTables').val().trim(),
        $('#fieldFunctionDesc').val().trim(),
        createdBy,
        createdAt,
        currentUser,
        nowStr,
        isVisibleInMenu,
        envMode,
        requiredRole
    ];

    const updatedNodeObj = {
        menu_id: menuId,
        app_track: appTrack,
        menu_name_zh: menuNameZh,
        menu_name_en: $('#fieldMenuNameEn').val().trim(),
        menu_level: parseInt($('#fieldMenuLevel').val(), 10) || 0,
        parent_id: parentId,
        sort_order: parseInt($('#fieldSortOrder').val(), 10) || 10,
        route_url: routeUrl || '#',
        fa_icon: $('#fieldFaIcon').val().trim() || 'fa-solid fa-circle',
        is_active: $('#fieldIsActive').is(':checked') ? 'Y' : 'N',
        dev_status: $('#fieldDevStatus').val(),
        related_tables: $('#fieldRelatedTables').val().trim(),
        function_desc: $('#fieldFunctionDesc').val().trim(),
        created_by: createdBy,
        created_at: createdAt,
        updated_by: currentUser,
        updated_at: nowStr,
        is_visible_in_menu: isVisibleInMenu,
        env_mode: envMode,
        required_role: requiredRole
    };

    const $btnSave = $('button[onclick="saveMenuItem()"]');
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
        refreshView();

        const modalEl = document.getElementById('menuModal');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) {
            modalInstance.hide();
        }

        AppToast.success(`節點【${menuId}】雲端儲存成功！`);
    } catch (err) {
        AppToast.error("寫入失敗：" + err.message);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

function deleteCurrent() {
    if (!appState.selectedMenuId) {
        AppToast.warning("請先選取欲刪除的節點！");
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
            const nextNode = appState.menus.find(m => m.app_track === appState.currentPortal);
            appState.selectedMenuId = nextNode ? nextNode.menu_id : '';
        }
        refreshView();

        AppToast.success(`節點【${menuId}】已自雲端試算表刪除！`);
    } catch (err) {
        AppToast.error("刪除失敗：" + err.message);
    }
}

// ==========================================================================
// 7. 匯出工具與輔助函式
// ==========================================================================
function exportJson() {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(appState.menus, null, 4));
    const dlAnchor = document.createElement('a');
    dlAnchor.setAttribute("href", dataStr);
    dlAnchor.setAttribute("download", `sys_menus_${appState.currentPortal}_${AppDate.toClean8(new Date())}.json`);
    dlAnchor.click();
    AppToast.info('已匯出 JSON 選單檔案');
}

function exportCsv() {
    const csv = Papa.unparse(appState.menus);
    const blob = new Blob(["\ufeff" + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sys_menus_${appState.currentPortal}_${AppDate.toClean8(new Date())}.csv`;
    a.click();
    AppToast.info('已匯出 CSV 選單主檔');
}

function expandAllTree() {
    $('.tree-node-item').show();
}

function collapseAllTree() {
    $('.tree-node-level-1, .tree-node-level-hide').toggle();
}
// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 807: 試用備品 my_supplies_checklist)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY,
    PRD: APP_CONFIG.SHEETS.PRD
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    SUPPLIES: APP_CONFIG.SHEET_NAMES.MY.SUPPLIES_CHECKLIST,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    supplies: [],
    trips: [],
    products: [],
    tripFilter: 'ALL',
    categoryFilter: 'ALL',
    packedFilter: 'ALL',
    searchKeyword: ''
};

let suppliesDataTableInstance = null;
let isInitialized = false;

// ==========================================================================
// 3. 生命週期與初始化
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.MY);
    }
    if (isInitialized) return;
    isInitialized = true;

    const urlParams = new URLSearchParams(window.location.search);
    const paramTripId = urlParams.get('trip_id');
    if (paramTripId) {
        appState.tripFilter = paramTripId;
    }

    bindUIEvents();
    await fetchGoogleSheetsData();
});

function bindUIEvents() {
    $('#filterTrip').on('change', function () {
        appState.tripFilter = $(this).val();
        refreshView();
    });

    $('#filterCategory').on('change', function () {
        appState.categoryFilter = $(this).val();
        refreshView();
    });

    $('#filterPacked').on('change', function () {
        appState.packedFilter = $(this).val();
        refreshView();
    });

    $('#quick-search').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    // 選擇產品時自動帶入備品名稱
    $('#fieldProductId').on('change', function () {
        const code = $(this).val();
        if (code && !$('#fieldItemName').val().trim()) {
            const p = appState.products.find(item => item.product_code === code);
            if (p) {
                $('#fieldItemName').val(p.short_name || p.name);
            }
        }
    });
}

// ==========================================================================
// 4. 資料讀取與 0-Based 解析 (表 807 共 21 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步試用備品與產品資料...', '載入中...');

    try {
        const [rawSupplies, rawTrips, rawProducts] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.SUPPLIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS)
        ]);

        appState.trips = (rawTrips || []).map(r => ({
            trip_id: getVal(r, 0, ''),
            trip_code: getVal(r, 1, ''),
            trip_name: getVal(r, 2, ''),
            start_date: getVal(r, 5, '')
        })).filter(t => t.trip_id !== '').sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));

        appState.products = (rawProducts || []).map(r => ({
            product_code: getVal(r, 0, ''),
            region_code: getVal(r, 1, 'TW'),
            name: getVal(r, 3, '未命名產品'),
            short_name: getVal(r, 4, '')
        })).filter(p => p.product_code !== '');

        appState.supplies = parseSuppliesTable(rawSupplies || []);

        populateDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.supplies.length} 項試用備品`);
    } catch (err) {
        console.error('試用備品讀取失敗:', err);
        appState.supplies = [];
        refreshView();
        AppToast.error(`試算表讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseSuppliesTable(rows) {
    const hasPsiAdjCol = rows.some(r => Array.isArray(r) && r.length >= 22);
    if (!appState.supplySchemaCols) appState.supplySchemaCols = hasPsiAdjCol ? 22 : 21;
    return rows
        .map(r => {
            const isExt = Array.isArray(r) && r.length >= 22;
            const offset = isExt ? 1 : 0;
            return {
                item_id:           getVal(r, 0, ''),
                trip_id:           getVal(r, 1, ''),
                product_id:        getVal(r, 2, ''),
                item_category:     getVal(r, 3, '產品樣品'),
                item_name:         getVal(r, 4, ''),
                carry_method:      getVal(r, 5, '託運行李'),
                target_qty:        parseInt(getVal(r, 6, '0'), 10) || 0,
                packed_qty:        parseInt(getVal(r, 7, '0'), 10) || 0,
                consumed_qty:      parseInt(getVal(r, 8, '0'), 10) || 0,
                returned_qty:      parseInt(getVal(r, 9, '0'), 10) || 0,
                unit:              getVal(r, 10, '盒'),
                owner:             getVal(r, 11, ''),
                is_packed:         getVal(r, 12, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
                deduct_psi:        getVal(r, 13, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
                psi_adjustment_id: isExt ? getVal(r, 14, '') : '',
                storage_memo:      getVal(r, 14 + offset, ''),
                expiry_date:       getVal(r, 15 + offset, ''),
                customs_memo:      getVal(r, 16 + offset, ''),
                created_by:        getVal(r, 17 + offset, ''),
                created_at:        getVal(r, 18 + offset, ''),
                updated_by:        getVal(r, 19 + offset, ''),
                updated_at:        getVal(r, 20 + offset, '')
            };
        })
        .filter(s => s.item_id !== '');
}

// ==========================================================================
// 5. 下拉選單與篩選
// ==========================================================================
function populateDropdowns() {
    const $filterTrip = $('#filterTrip');
    const $modalTrip = $('#fieldTripId');
    $filterTrip.html('<option value="ALL">全部出差任務</option>');
    $modalTrip.empty();

    appState.trips.forEach(t => {
        const label = `${t.trip_name} [${t.trip_code || t.trip_id}]`;
        $filterTrip.append(`<option value="${t.trip_id}">${label}</option>`);
        $modalTrip.append(`<option value="${t.trip_id}">${label}</option>`);
    });

    if (appState.tripFilter !== 'ALL') {
        const exists = appState.trips.some(t => t.trip_id === appState.tripFilter);
        if (exists) $filterTrip.val(appState.tripFilter);
        else appState.tripFilter = 'ALL';
    }

    const $prd = $('#fieldProductId');
    $prd.html('<option value="">（非產品 / 輔銷品）</option>');
    appState.products.forEach(p => {
        $prd.append(`<option value="${p.product_code}">[${p.region_code}] ${EntityResolver.product(p.product_code, appState.products, 2)}</option>`);
    });
}

function normalizeDateForInput(dateStr) {
    if (!dateStr) return '';
    return dateStr.replace(/\//g, '-').slice(0, 10);
}

function formatDateDisplay(dateStr) {
    if (!dateStr) return '-';
    return dateStr.replace(/-/g, '/').slice(0, 10);
}

function getFilteredSupplies() {
    return appState.supplies.filter(s => {
        if (appState.tripFilter !== 'ALL' && s.trip_id !== appState.tripFilter) return false;
        if (appState.categoryFilter !== 'ALL' && s.item_category !== appState.categoryFilter) return false;
        if (appState.packedFilter !== 'ALL' && s.is_packed !== appState.packedFilter) return false;

        if (appState.searchKeyword) {
            const haystack = [
                s.item_id, s.product_id, s.item_name, s.owner,
                s.storage_memo, s.customs_memo
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function generateSupplyId() {
    const clean = AppDate.toClean8();
    const prefix = `SPL-${clean}-`;
    const count = appState.supplies.filter(s => s.item_id && s.item_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染
// ==========================================================================
function refreshView() {
    const filtered = getFilteredSupplies();
    renderHudStats(filtered);
    renderDataTable(filtered);
}

function renderHudStats(list) {
    const total = list.length;
    const packedCount = list.filter(s => s.is_packed === 'Y').length;
    const rate = total > 0 ? Math.round((packedCount / total) * 100) : 0;
    const targetQty = list.reduce((sum, s) => sum + (s.target_qty || 0), 0);
    const packedQty = list.reduce((sum, s) => sum + (s.packed_qty || 0), 0);
    const consumedQty = list.reduce((sum, s) => sum + (s.consumed_qty || 0), 0);

    $('#hud-total-items').text(total);
    $('#hud-packed-items').text(packedCount);
    $('#hud-pack-rate').text(`${rate}%`);
    $('#hud-target-qty').text(targetQty);
    $('#hud-packed-qty').text(packedQty);
    $('#hud-consumed-qty').text(consumedQty);
}

function renderDataTable(list) {
    const formatted = list.map(s => {
        const isPacked = s.is_packed === 'Y';
        const prdTag = s.product_id ? `<span class="badge badge-cyan-subtle font-monospace me-1">${s.product_id}</span>` : '';

        return {
            packed: `
                <input type="checkbox" class="form-check-input supply-toggle-check"
                    ${isPacked ? 'checked' : ''}
                    onchange="toggleSupplyPacked('${s.item_id}', this.checked)"
                    title="快速切換打包狀態">
            `,
            trip: `<span class="small text-secondary">${EntityResolver.trip(s.trip_id, appState.trips, 1)}</span>`,
            item: `
                <div>
                    <div><span class="badge badge-primary-subtle me-1">${s.item_category}</span>${prdTag}</div>
                    <div class="fw-bold ${isPacked ? 'text-success' : 'text-white'} mt-1">${s.item_name}</div>
                    ${s.customs_memo ? `<div class="small text-warning-emphasis">${s.customs_memo}</div>` : ''}
                </div>
            `,
            carry: `
                <div class="small">
                    <div>${s.carry_method || '-'}</div>
                    <div class="text-secondary">${s.owner || '-'}</div>
                </div>
            `,
            qty: `
                <div class="small font-monospace">
                    <span class="text-info">${s.target_qty}</span> /
                    <span class="text-warning">${s.packed_qty}</span> /
                    <span class="text-accent">${s.consumed_qty}</span> /
                    <span class="text-secondary">${s.returned_qty}</span>
                    <span class="ms-1 text-secondary">${s.unit}</span>
                </div>
            `,
            storage: `
                <div class="small">
                    <div>${s.storage_memo || '-'}</div>
                    ${s.expiry_date ? `<div class="font-monospace text-secondary">效期：${formatDateDisplay(s.expiry_date)}</div>` : ''}
                </div>
            `,
            actions: `
                <div class="d-flex gap-1 justify-content-center">
                    <button class="btn btn-sm btn-outline-primary" onclick="openEditSupplyModal('${s.item_id}')"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteSupplyItem('${s.item_id}')"><i class="fa-solid fa-trash-alt"></i></button>
                </div>
            `
        };
    });

    if (suppliesDataTableInstance) {
        suppliesDataTableInstance.clear();
        suppliesDataTableInstance.rows.add(formatted);
        suppliesDataTableInstance.draw();
    } else {
        suppliesDataTableInstance = $('#supplies-datatable').DataTable({
            data: formatted,
            order: [[2, 'asc']],
            pageLength: 20,
            columns: [
                { data: 'packed', className: 'text-center', orderable: false },
                { data: 'trip' },
                { data: 'item' },
                { data: 'carry' },
                { data: 'qty', className: 'text-center' },
                { data: 'storage' },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. 快速打包切換與 Modal CRUD (嚴格對齊表 807 Index 0 ~ 20)
// ==========================================================================
function buildSupplyRowArray(s) {
    const baseHead = [
        s.item_id,                                  // Col 0
        s.trip_id,                                  // Col 1
        s.product_id,                               // Col 2
        s.item_category,                            // Col 3
        s.item_name,                                // Col 4
        s.carry_method,                             // Col 5
        String(s.target_qty ?? ''),                 // Col 6
        String(s.packed_qty ?? ''),                 // Col 7
        String(s.consumed_qty ?? ''),               // Col 8
        String(s.returned_qty ?? ''),               // Col 9
        s.unit,                                     // Col 10
        s.owner,                                    // Col 11
        s.is_packed,                                // Col 12
        s.deduct_psi                                // Col 13
    ];
    const tail = [
        s.storage_memo,
        formatDateDisplay(s.expiry_date) === '-' ? '' : formatDateDisplay(s.expiry_date),
        s.customs_memo,
        s.created_by,
        s.created_at,
        s.updated_by,
        s.updated_at
    ];
    if ((appState.supplySchemaCols || 21) >= 22) {
        return [...baseHead, s.psi_adjustment_id || '', ...tail];
    }
    return [...baseHead, ...tail];
}

async function toggleSupplyPacked(itemId, checked) {
    const idx = appState.supplies.findIndex(s => s.item_id === itemId);
    if (idx === -1) return;

    const current = appState.supplies[idx];
    const nextPackedQty = (checked && (!current.packed_qty || current.packed_qty === 0)) ? current.target_qty : current.packed_qty;
    const updated = {
        ...current,
        is_packed: checked ? 'Y' : 'N',
        packed_qty: nextPackedQty,
        updated_by: getCurrentUser(),
        updated_at: AppDate.now('full')
    };

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.SUPPLIES, itemId, buildSupplyRowArray(updated), GAS_DEPLOY_ID.MY, { silent: true });
        appState.supplies[idx] = updated;
        refreshView();
        AppToast.success(checked ? '已標記為打包完成' : '已取消打包標記');
    } catch (err) {
        AppToast.error(`更新失敗：${err.message}`);
        refreshView();
    }
}

function openAddSupplyModal() {
    $('#supplyModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增試用備品');
    $('#formMode').val('add');
    $('#supplyForm')[0].reset();
    $('#fieldItemId').val('');
    if (appState.tripFilter !== 'ALL') $('#fieldTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#fieldTripId').val(appState.trips[0].trip_id);
    $('#fieldCategory').val('產品樣品');
    $('#fieldCarryMethod').val('託運行李');
    $('#fieldUnit').val('盒');
    $('#fieldIsPacked').prop('checked', false);
    $('#fieldDeductPsi').prop('checked', false);
    $('#fieldPsiAdjustmentId').val('');
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('supplyModal')).show();
}

function openEditSupplyModal(itemId) {
    const s = appState.supplies.find(item => item.item_id === itemId);
    if (!s) return;

    $('#supplyModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯試用備品');
    $('#formMode').val('edit');
    $('#fieldItemId').val(s.item_id);
    $('#fieldTripId').val(s.trip_id);
    $('#fieldProductId').val(s.product_id);
    $('#fieldCategory').val(s.item_category || '產品樣品');
    $('#fieldItemName').val(s.item_name);
    $('#fieldCarryMethod').val(s.carry_method || '託運行李');
    $('#fieldTargetQty').val(s.target_qty);
    $('#fieldPackedQty').val(s.packed_qty);
    $('#fieldConsumedQty').val(s.consumed_qty);
    $('#fieldReturnedQty').val(s.returned_qty);
    $('#fieldUnit').val(s.unit || '盒');
    $('#fieldOwner').val(s.owner);
    $('#fieldIsPacked').prop('checked', s.is_packed === 'Y');
    $('#fieldDeductPsi').prop('checked', s.deduct_psi === 'Y');
    $('#fieldPsiAdjustmentId').val(s.psi_adjustment_id || '');
    $('#fieldStorageMemo').val(s.storage_memo);
    $('#fieldExpiryDate').val(normalizeDateForInput(s.expiry_date));
    $('#fieldCustomsMemo').val(s.customs_memo);
    $('#fieldCreatedBy').val(s.created_by);
    $('#fieldCreatedAt').val(s.created_at);

    new bootstrap.Modal(document.getElementById('supplyModal')).show();
}

async function saveSupplyItem() {
    const mode = $('#formMode').val();
    const tripId = $('#fieldTripId').val();
    const itemName = $('#fieldItemName').val().trim();

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!itemName) { AppToast.warning('請輸入備品名稱'); $('#fieldItemName').focus(); return; }

    const itemId = mode === 'edit' ? $('#fieldItemId').val().trim() : generateSupplyId();
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.supplies.find(s => s.item_id === itemId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const updatedObj = {
        item_id: itemId,
        trip_id: tripId,
        product_id: $('#fieldProductId').val() || '',
        item_category: $('#fieldCategory').val() || '產品樣品',
        item_name: itemName,
        carry_method: $('#fieldCarryMethod').val() || '託運行李',
        target_qty: parseInt($('#fieldTargetQty').val(), 10) || 0,
        packed_qty: parseInt($('#fieldPackedQty').val(), 10) || 0,
        consumed_qty: parseInt($('#fieldConsumedQty').val(), 10) || 0,
        returned_qty: parseInt($('#fieldReturnedQty').val(), 10) || 0,
        unit: $('#fieldUnit').val() || '盒',
        owner: $('#fieldOwner').val().trim(),
        is_packed: $('#fieldIsPacked').is(':checked') ? 'Y' : 'N',
        deduct_psi: $('#fieldDeductPsi').is(':checked') ? 'Y' : 'N',
        psi_adjustment_id: $('#fieldPsiAdjustmentId').val().trim(),
        storage_memo: $('#fieldStorageMemo').val().trim(),
        expiry_date: formatDateDisplay($('#fieldExpiryDate').val()),
        customs_memo: $('#fieldCustomsMemo').val().trim(),
        created_by: createdBy,
        created_at: createdAt,
        updated_by: currentUser,
        updated_at: nowStr
    };

    if (updatedObj.expiry_date === '-') updatedObj.expiry_date = '';

    const $btn = $('#btnSaveSupply');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        const rowDataArray = buildSupplyRowArray(updatedObj);

        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.SUPPLIES, itemId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.supplies.unshift(updatedObj);
            AppToast.success('已新增試用備品');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.SUPPLIES, itemId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.supplies.findIndex(s => s.item_id === itemId);
            if (idx !== -1) appState.supplies[idx] = updatedObj;
            AppToast.success('已更新試用備品');
        }
        bootstrap.Modal.getInstance(document.getElementById('supplyModal')).hide();
        refreshView();
    } catch (err) {
        console.error('儲存備品失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存備品');
    }
}

async function deleteSupplyItem(itemId) {
    const s = appState.supplies.find(item => item.item_id === itemId);
    if (!s) return;
    const confirmed = await AppDialog.confirm(`確定要刪除試用備品「${s.item_name}」（${s.item_id}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.SUPPLIES, itemId, GAS_DEPLOY_ID.MY);
        appState.supplies = appState.supplies.filter(item => item.item_id !== itemId);
        refreshView();
        AppToast.success('已刪除試用備品');
    } catch (err) {
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

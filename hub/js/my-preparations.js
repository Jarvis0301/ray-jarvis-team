// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 802: 行前準備 my_preparations)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    PREPARATIONS: APP_CONFIG.SHEET_NAMES.MY.PREPARATIONS,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    preparations: [],
    trips: [],
    tripFilter: 'ALL',
    categoryFilter: 'ALL',
    statusFilter: 'ALL',
    searchKeyword: ''
};

let dataTablePrep = null;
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

    $('#filterStatus').on('change', function () {
        appState.statusFilter = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    // 狀態與完成確認連動
    $('#fieldStatus').on('change', function () {
        if ($(this).val() === '已完成') {
            $('#fieldIsConfirmed').prop('checked', true);
        }
    });
    $('#fieldIsConfirmed').on('change', function () {
        if ($(this).is(':checked') && $('#fieldStatus').val() !== '已完成') {
            $('#fieldStatus').val('已完成');
        }
    });
}

// ==========================================================================
// 4. 資料讀取與 0-Based 順序解析 (表 802 共 14 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取行前準備清單...', '載入中...');

    try {
        const [rawPreps, rawTrips] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.PREPARATIONS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS)
        ]);

        appState.trips = parseTripsRef(rawTrips || []);
        appState.preparations = parsePrepsTable(rawPreps || []);

        populateTripDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.preparations.length} 項行前準備`);
    } catch (err) {
        console.error('行前準備讀取失敗:', err);
        appState.preparations = [];
        refreshView();
        AppToast.error(`試算表讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseTripsRef(rows) {
    return rows
        .map(r => ({
            trip_id:    getVal(r, 0, ''),
            trip_code:  getVal(r, 1, ''),
            trip_name:  getVal(r, 2, ''),
            start_date: getVal(r, 5, ''),
            status:     getVal(r, 11, '')
        }))
        .filter(t => t.trip_id !== '')
        .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
}

function parsePrepsTable(rows) {
    return rows
        .map(r => ({
            prep_id:      getVal(r, 0, ''),
            trip_id:      getVal(r, 1, ''),
            category:     getVal(r, 2, '其他'),
            item_name:    getVal(r, 3, ''),
            owner:        getVal(r, 4, ''),
            due_date:     getVal(r, 5, ''),
            status:       getVal(r, 6, '未完成'),
            is_confirmed: getVal(r, 7, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
            ref_no:       getVal(r, 8, ''),
            memo:         getVal(r, 9, ''),
            created_by:   getVal(r, 10, ''),
            created_at:   getVal(r, 11, ''),
            updated_by:   getVal(r, 12, ''),
            updated_at:   getVal(r, 13, '')
        }))
        .filter(p => p.prep_id !== '');
}

// ==========================================================================
// 5. 輔助與篩選運算
// ==========================================================================
function populateTripDropdowns() {
    const $filter = $('#filterTrip');
    const $modal = $('#fieldTripId');

    $filter.html('<option value="ALL">全部出差任務</option>');
    $modal.empty();

    appState.trips.forEach(t => {
        const label = `${t.trip_name} [${t.trip_code || t.trip_id}]`;
        $filter.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
        $modal.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
    });

    if (appState.tripFilter !== 'ALL') {
        const exists = appState.trips.some(t => t.trip_id === appState.tripFilter);
        if (exists) {
            $filter.val(appState.tripFilter);
        } else {
            appState.tripFilter = 'ALL';
        }
    }
}

function normalizeDateForInput(dateStr) {
    if (!dateStr) return '';
    return dateStr.replace(/\//g, '-').slice(0, 10);
}

function formatDateDisplay(dateStr) {
    if (!dateStr) return '-';
    return dateStr.replace(/-/g, '/').slice(0, 10);
}

function isOverdue(p) {
    if (p.status === '已完成' || p.status === '免辦理' || p.status === '略過' || p.is_confirmed === 'Y') return false;
    const due = normalizeDateForInput(p.due_date);
    if (!due) return false;
    const today = AppDate.today();
    return due < today;
}

function getFilteredPreps() {
    return appState.preparations.filter(p => {
        if (appState.tripFilter !== 'ALL' && p.trip_id !== appState.tripFilter) return false;
        if (appState.categoryFilter !== 'ALL' && p.category !== appState.categoryFilter) return false;
        if (appState.statusFilter !== 'ALL' && p.status !== appState.statusFilter) return false;

        if (appState.searchKeyword) {
            const haystack = [
                p.prep_id,
                p.item_name,
                p.owner,
                p.ref_no,
                p.memo,
                p.category
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function generatePrepId() {
    const todayClean = AppDate.toClean8();
    const prefix = `PRP-${todayClean}-`;
    const count = appState.preparations.filter(p => p.prep_id && p.prep_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染 (HUD + DataTables)
// ==========================================================================
function refreshView() {
    const filtered = getFilteredPreps();
    renderHudStats(filtered);
    renderDataTable(filtered);
}

function renderHudStats(list) {
    const total = list.length;
    const done = list.filter(p => p.status === '已完成' || p.is_confirmed === 'Y').length;
    const pending = list.filter(p => p.status === '未完成' || p.status === '辦理中' || p.status === '待辦' || p.status === '進行中').length;
    const confirmed = list.filter(p => p.is_confirmed === 'Y').length;
    const overdue = list.filter(p => isOverdue(p)).length;
    const rate = total > 0 ? Math.round((done / total) * 100) : 0;

    $('#hudTotalPreps').text(total);
    $('#hudDonePreps').text(done);
    $('#hudPendingPreps').text(pending);
    $('#hudCompletionRate').text(`${rate}%`);
    $('#hudConfirmedPreps').text(confirmed);
    $('#hudOverduePreps').text(overdue);
}

function renderDataTable(list) {
    const formatted = list.map(p => {
        const isDone = (p.status === '已完成' || p.is_confirmed === 'Y');
        const overdueFlag = isOverdue(p);
        const tripDisplay = EntityResolver.trip(p.trip_id, appState.trips, 2);

        return {
            done: `
                <input type="checkbox" class="form-check-input prep-toggle-check"
                    ${isDone ? 'checked' : ''}
                    onchange="togglePrepConfirmed(${escapeHtml(JSON.stringify(p.prep_id))}, this.checked)"
                    title="快速切換完成狀態">
            `,
            trip: `<span class="small text-secondary">${escapeHtml(tripDisplay)}</span>`,
            category: `<span class="badge badge-primary-subtle">${escapeHtml(p.category || '其他')}</span>`,
            item: `
                <div class="cell-wrap">
                    <div class="fw-bold ${isDone ? 'prep-item-done text-secondary' : 'text-white'}">${escapeHtml(p.item_name)}</div>
                    ${p.memo ? `<div class="small text-secondary">${escapeHtml(p.memo)}</div>` : ''}
                    <div class="text-key small font-monospace">${escapeHtml(p.prep_id)}</div>
                </div>
            `,
            owner: `<span class="small">${escapeHtml(p.owner || '-')}</span>`,
            due_date: `
                <span class="font-monospace small ${overdueFlag ? 'text-danger fw-bold' : 'text-secondary'}">
                    ${escapeHtml(formatDateDisplay(p.due_date))}
                    ${overdueFlag ? '<i class="fa-solid fa-triangle-exclamation ms-1" title="已逾期"></i>' : ''}
                </span>
            `,
            status: UIBadges.my.prepStatus(p.status),
            ref_no: `<span class="font-monospace small text-info">${escapeHtml(p.ref_no || '-')}</span>`,
            actions: `
                <div class="d-flex gap-1 justify-content-center">
                    <button class="btn btn-sm btn-outline-primary" onclick="openEditPrepModal(${escapeHtml(JSON.stringify(p.prep_id))})"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deletePrepItem(${escapeHtml(JSON.stringify(p.prep_id))})"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            `
        };
    });

    if (dataTablePrep) {
        dataTablePrep.clear();
        dataTablePrep.rows.add(formatted);
        dataTablePrep.draw();
    } else {
        dataTablePrep = $('#tablePrep').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[5, 'asc']],
            pageLength: 20,
            columns: [
                { data: 'done', className: 'text-center', width: '70px', orderable: false },
                { data: 'trip', width: '130px' },
                { data: 'category', className: 'text-center', width: '100px' },
                { data: 'item', width: '260px' },
                { data: 'owner', className: 'text-center', width: '100px' },
                { data: 'due_date', className: 'text-center', width: '115px' },
                { data: 'status', className: 'text-center', width: '100px' },
                { data: 'ref_no', width: '110px' },
                { data: 'actions', className: 'text-center', width: '100px', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. 快速切換與 Modal CRUD (嚴格對齊表 802 Index 0 ~ 13)
// ==========================================================================
function buildPrepRowArray(p) {
    return [
        p.prep_id,                  // Col 0: 準備 ID
        p.trip_id,                  // Col 1: 專案 ID
        p.category,                 // Col 2: 準備類別
        p.item_name,                // Col 3: 檢核項目名稱
        p.owner,                    // Col 4: 檢核負責人
        formatDateDisplay(p.due_date) === '-' ? '' : formatDateDisplay(p.due_date), // Col 5: 預計完成期限
        p.status,                   // Col 6: 檢核狀態
        p.is_confirmed,             // Col 7: 是否完成檢核確認
        p.ref_no,                   // Col 8: 參考字號或編號
        p.memo,                     // Col 9: 檢核特別提醒或操作備忘
        p.created_by,               // Col 10: 建立者
        p.created_at,               // Col 11: 建立時間
        p.updated_by,               // Col 12: 異動者
        p.updated_at                // Col 13: 異動時間
    ];
}

async function togglePrepConfirmed(prepId, checked) {
    const idx = appState.preparations.findIndex(p => p.prep_id === prepId);
    if (idx === -1) return;

    const current = appState.preparations[idx];
    const updated = {
        ...current,
        status: checked ? '已完成' : '未完成',
        is_confirmed: checked ? 'Y' : 'N',
        updated_by: getCurrentUser(),
        updated_at: AppDate.now('full')
    };

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.PREPARATIONS, prepId, buildPrepRowArray(updated), GAS_DEPLOY_ID.MY, { silent: true });
        appState.preparations[idx] = updated;
        refreshView();
        AppToast.success(checked ? '已標記為完成' : '已恢復為未完成');
    } catch (err) {
        console.error('切換檢核狀態失敗:', err);
        AppToast.error(`更新失敗：${err.message}`);
        refreshView();
    }
}

function openAddPrepModal() {
    $('#modalPrepModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增行前準備項目');
    $('#formMode').val('add');
    $('#formPrep')[0].reset();
    $('#fieldPrepId').val('');

    if (appState.tripFilter !== 'ALL') {
        $('#fieldTripId').val(appState.tripFilter);
    } else if (appState.trips.length > 0) {
        $('#fieldTripId').val(appState.trips[0].trip_id);
    }

    $('#fieldCategory').val('簽證申報');
    $('#fieldStatus').val('未完成');
    $('#fieldIsConfirmed').prop('checked', false);
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalPrep')).show();
}

function openEditPrepModal(prepId) {
    const p = appState.preparations.find(item => item.prep_id === prepId);
    if (!p) return;

    $('#modalPrepModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯行前準備項目');
    $('#formMode').val('edit');
    $('#fieldPrepId').val(p.prep_id);
    $('#fieldTripId').val(p.trip_id);
    $('#fieldCategory').val(p.category || '其他');
    $('#fieldItemName').val(p.item_name);
    $('#fieldOwner').val(p.owner);
    $('#fieldDueDate').val(normalizeDateForInput(p.due_date));
    $('#fieldStatus').val(p.status || '未完成');
    $('#fieldIsConfirmed').prop('checked', p.is_confirmed === 'Y');
    $('#fieldRefNo').val(p.ref_no);
    $('#fieldMemo').val(p.memo);
    $('#fieldCreatedBy').val(p.created_by);
    $('#fieldCreatedAt').val(p.created_at);

    new bootstrap.Modal(document.getElementById('modalPrep')).show();
}

async function savePrepItem() {
    const mode = $('#formMode').val();
    const tripId = $('#fieldTripId').val();
    const itemName = $('#fieldItemName').val().trim();

    if (!tripId) {
        AppToast.warning('請選擇「所屬出差任務」');
        $('#fieldTripId').focus();
        return;
    }
    if (!itemName) {
        AppToast.warning('請輸入「檢核項目名稱」');
        $('#fieldItemName').focus();
        return;
    }

    const prepId = mode === 'edit' ? $('#fieldPrepId').val().trim() : generatePrepId();
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.preparations.find(p => p.prep_id === prepId);

    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const updatedObj = {
        prep_id: prepId,
        trip_id: tripId,
        category: $('#fieldCategory').val() || '其他',
        item_name: itemName,
        owner: $('#fieldOwner').val().trim(),
        due_date: formatDateDisplay($('#fieldDueDate').val()),
        status: $('#fieldStatus').val() || '未完成',
        is_confirmed: $('#fieldIsConfirmed').is(':checked') ? 'Y' : 'N',
        ref_no: $('#fieldRefNo').val().trim(),
        memo: $('#fieldMemo').val().trim(),
        created_by: createdBy,
        created_at: createdAt,
        updated_by: currentUser,
        updated_at: nowStr
    };

    if (updatedObj.due_date === '-') updatedObj.due_date = '';

    const $btnSave = $('#btnSavePrep');
    try {
        $btnSave.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        const rowDataArray = buildPrepRowArray(updatedObj);
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.PREPARATIONS, prepId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.preparations.unshift(updatedObj);
            AppToast.success('已新增行前準備項目');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.PREPARATIONS, prepId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.preparations.findIndex(p => p.prep_id === prepId);
            if (idx !== -1) appState.preparations[idx] = updatedObj;
            AppToast.success('已更新行前準備項目');
        }

        bootstrap.Modal.getInstance(document.getElementById('modalPrep')).hide();
        refreshView();
    } catch (err) {
        console.error('儲存行前準備失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存項目');
    }
}

async function deletePrepItem(prepId) {
    const p = appState.preparations.find(item => item.prep_id === prepId);
    if (!p) return;

    const confirmed = await AppDialog.confirm(
        `確定要刪除行前準備項目「${escapeHtml(p.item_name)}」（${escapeHtml(p.prep_id)}）嗎？`,
        '刪除確認'
    );
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.PREPARATIONS, prepId, GAS_DEPLOY_ID.MY);
        appState.preparations = appState.preparations.filter(item => item.prep_id !== prepId);
        refreshView();
        AppToast.success('已刪除行前準備項目');
    } catch (err) {
        console.error('刪除行前準備失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

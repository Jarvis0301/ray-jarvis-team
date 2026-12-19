// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 806: 差旅費用 my_expenses)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    EXPENSES: APP_CONFIG.SHEET_NAMES.MY.EXPENSES,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    expenses: [],
    trips: [],
    tripFilter: 'ALL',
    categoryFilter: 'ALL',
    payerFilter: 'ALL',
    reconciledFilter: 'ALL',
    searchKeyword: ''
};

let dataTableExpenses = null;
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

    $('#filterPayer').on('change', function () {
        appState.payerFilter = $(this).val();
        refreshView();
    });

    $('#filterReconciled').on('change', function () {
        appState.reconciledFilter = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    // 幣別、原幣金額、匯率與分攤規則即時連動試算
    $('#fieldCurrency').on('change', function () {
        if ($(this).val() === 'TWD') {
            $('#fieldRate').val('1');
        } else {
            const trip = appState.trips.find(t => t.trip_id === $('#fieldTripId').val());
            const rate = (trip && trip.exchange_rate) ? trip.exchange_rate : APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD;
            $('#fieldRate').val(rate);
        }
        recalcExpenseAmounts();
    });

    $('#fieldAmountOrig, #fieldRate').on('input', recalcExpenseAmounts);
    $('#fieldAmountTwd, #fieldSplitRule').on('input change', recalcSplitAmounts);
}

function recalcExpenseAmounts() {
    const orig = parseFloat($('#fieldAmountOrig').val()) || 0;
    const rate = parseFloat($('#fieldRate').val()) || 1;
    const twd = Math.round(orig * rate);
    $('#fieldAmountTwd').val(twd);
    recalcSplitAmounts();
}

function recalcSplitAmounts() {
    const twd = parseFloat($('#fieldAmountTwd').val()) || 0;
    const rule = $('#fieldSplitRule').val();
    if (rule === '雙人均攤' || rule === '50/50 均分') {
        const half = Math.round(twd / 2);
        $('#fieldSplitRay').val(half);
        $('#fieldSplitJarvis').val(twd - half);
    } else if (rule === 'Ray全額' || rule === 'Ray 全額') {
        $('#fieldSplitRay').val(twd);
        $('#fieldSplitJarvis').val(0);
    } else if (rule === 'Jarvis全額' || rule === 'Jarvis 全額') {
        $('#fieldSplitRay').val(0);
        $('#fieldSplitJarvis').val(twd);
    } else if (rule === '公款公費' || rule === '公款支付') {
        $('#fieldSplitRay').val(0);
        $('#fieldSplitJarvis').val(0);
    }
}

// ==========================================================================
// 4. 資料讀取與 0-Based 解析 (表 806 共 24 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取差旅費用明細...', '載入中...');

    try {
        const [rawExpenses, rawTrips] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.EXPENSES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS)
        ]);

        appState.trips = (rawTrips || []).map(r => ({
            trip_id: getVal(r, 0, ''),
            trip_code: getVal(r, 1, ''),
            trip_name: getVal(r, 2, ''),
            start_date: getVal(r, 5, ''),
            exchange_rate: parseFloat(getVal(r, 10, '')) || APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD
        })).filter(t => t.trip_id !== '').sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));

        appState.expenses = parseExpensesTable(rawExpenses || []);

        populateTripDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.expenses.length} 筆差旅費用`);
    } catch (err) {
        console.error('差旅費用讀取失敗:', err);
        appState.expenses = [];
        refreshView();
        AppToast.error(`試算表讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseExpensesTable(rows) {
    return rows
        .map(r => ({
            expense_id:      getVal(r, 0, ''),
            trip_id:         getVal(r, 1, ''),
            recon_id:        getVal(r, 2, ''),
            expense_date:    getVal(r, 3, ''),
            expense_time:    getVal(r, 4, ''),
            category:        getVal(r, 5, '餐飲'),
            description:     getVal(r, 6, ''),
            currency:        getVal(r, 7, 'MYR').toUpperCase(),
            amount_original: parseFloat(getVal(r, 8, '0').replace(/,/g, '')) || 0,
            exchange_rate:   parseFloat(getVal(r, 9, '')) || APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD,
            amount_twd:      parseFloat(getVal(r, 10, '0').replace(/,/g, '')) || 0,
            payer_name:      getVal(r, 11, ''),
            payment_method:  getVal(r, 12, ''),
            split_rule:      getVal(r, 13, '雙人均攤'),
            split_ray_twd:   parseFloat(getVal(r, 14, '0').replace(/,/g, '')) || 0,
            split_jarvis_twd:parseFloat(getVal(r, 15, '0').replace(/,/g, '')) || 0,
            is_reconciled:   getVal(r, 16, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
            receipt_url:     getVal(r, 17, ''),
            invoice_no:      getVal(r, 18, ''),
            memo:            getVal(r, 19, ''),
            created_by:      getVal(r, 20, ''),
            created_at:      getVal(r, 21, ''),
            updated_by:      getVal(r, 22, ''),
            updated_at:      getVal(r, 23, '')
        }))
        .filter(e => e.expense_id !== '')
        .sort((a, b) => (b.expense_date || '').localeCompare(a.expense_date || ''));
}

// ==========================================================================
// 5. 下拉選單與篩選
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
        if (exists) $filter.val(appState.tripFilter);
        else appState.tripFilter = 'ALL';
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

function getFilteredExpenses() {
    return appState.expenses.filter(e => {
        if (appState.tripFilter !== 'ALL' && e.trip_id !== appState.tripFilter) return false;
        if (appState.categoryFilter !== 'ALL' && e.category !== appState.categoryFilter) return false;
        if (appState.payerFilter !== 'ALL' && e.payer_name !== appState.payerFilter) return false;
        if (appState.reconciledFilter !== 'ALL' && e.is_reconciled !== appState.reconciledFilter) return false;

        if (appState.searchKeyword) {
            const haystack = [
                e.expense_id, e.description, e.invoice_no, e.memo, e.recon_id
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function generateExpenseId(dateStr) {
    const clean = normalizeDateForInput(dateStr).replace(/-/g, '') || AppDate.toClean8();
    const prefix = `EXP-${clean}-`;
    const count = appState.expenses.filter(e => e.expense_id && e.expense_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染
// ==========================================================================
function refreshView() {
    const filtered = getFilteredExpenses();
    renderHudStats(filtered);
    renderDataTable(filtered);
}

function renderHudStats(list) {
    const totalTwd = list.reduce((sum, e) => sum + (e.amount_twd || 0), 0);
    const totalMyr = list.filter(e => e.currency === 'MYR').reduce((sum, e) => sum + (e.amount_original || 0), 0);
    const rayTwd = list.reduce((sum, e) => sum + (e.split_ray_twd || 0), 0);
    const jarvisTwd = list.reduce((sum, e) => sum + (e.split_jarvis_twd || 0), 0);
    const reconciledCount = list.filter(e => e.is_reconciled === 'Y').length;

    $('#hudTotalCount').text(list.length);
    $('#hudTotalTwd').text(formatCurrency(totalTwd, 'TWD'));
    $('#hudTotalMyr').text(formatCurrency(totalMyr, 'MYR'));
    $('#hudRayTwd').text(formatCurrency(rayTwd, 'TWD'));
    $('#hudJarvisTwd').text(formatCurrency(jarvisTwd, 'TWD'));
    $('#hudReconciledCount').text(reconciledCount);
}

function renderDataTable(list) {
    const formatted = list.map(e => ({
        date: `
            <div class="small">
                <div class="font-monospace text-white">${escapeHtml(formatDateDisplay(e.expense_date))} ${escapeHtml(e.expense_time || '')}</div>
                <div class="text-secondary">${escapeHtml(EntityResolver.trip(e.trip_id, appState.trips, 1))}</div>
            </div>
        `,
        item: `
            <div class="cell-wrap">
                <span class="badge badge-primary-subtle me-1">${escapeHtml(e.category)}</span>
                <strong class="text-white">${escapeHtml(e.description)}</strong>
                ${e.memo ? `<div class="small text-secondary">${escapeHtml(e.memo)}</div>` : ''}
            </div>
        `,
        orig: `<span class="font-monospace text-yellow">${formatCurrency(e.amount_original, e.currency)}</span>`,
        twd: `<span class="font-monospace fw-bold text-cyan">${formatCurrency(e.amount_twd, 'TWD')}</span>`,
        payer: `
            <div class="small">
                <div class="text-light fw-bold">${escapeHtml(e.payer_name || '-')}</div>
                <div class="text-secondary">${escapeHtml(e.payment_method || '-')}</div>
            </div>
        `,
        split: `
            <div class="expense-split-pill">
                <div class="text-info">R: ${formatCurrency(e.split_ray_twd, 'TWD')}</div>
                <div class="text-accent">J: ${formatCurrency(e.split_jarvis_twd, 'TWD')}</div>
            </div>
        `,
        reconciled: `
            <span style="cursor:pointer;" onclick="toggleReconciled(${escapeHtml(JSON.stringify(e.expense_id))})">
                ${UIBadges.common.boolean(e.is_reconciled === 'Y', '已結清', '未結清')}
            </span>
        `,
        actions: `
            <div class="d-flex gap-1 justify-content-center">
                <button class="btn btn-sm btn-outline-primary" onclick="openEditExpenseModal(${escapeHtml(JSON.stringify(e.expense_id))})"><i class="fa-solid fa-pen"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteExpenseItem(${escapeHtml(JSON.stringify(e.expense_id))})"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    }));

    if (dataTableExpenses) {
        dataTableExpenses.clear();
        dataTableExpenses.rows.add(formatted);
        dataTableExpenses.draw();
    } else {
        dataTableExpenses = $('#tableExpenses').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[0, 'desc']],
            pageLength: 20,
            columns: [
                { data: 'date', width: '130px' },
                { data: 'item', width: '240px' },
                { data: 'orig', className: 'text-end', width: '110px' },
                { data: 'twd', className: 'text-end', width: '110px' },
                { data: 'payer', className: 'text-center', width: '115px' },
                { data: 'split', width: '140px' },
                { data: 'reconciled', className: 'text-center', width: '95px' },
                { data: 'actions', className: 'text-center', width: '110px', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. 快速切換與 Modal CRUD (嚴格對齊表 806 Index 0 ~ 23)
// ==========================================================================
function buildExpenseRowArray(e) {
    return [
        e.expense_id,                               // Col 0
        e.trip_id,                                  // Col 1
        e.recon_id,                                 // Col 2
        formatDateDisplay(e.expense_date) === '-' ? '' : formatDateDisplay(e.expense_date), // Col 3
        e.expense_time,                             // Col 4
        e.category,                                 // Col 5
        e.description,                              // Col 6
        e.currency,                                 // Col 7
        String(e.amount_original ?? ''),            // Col 8
        String(e.exchange_rate ?? ''),              // Col 9
        String(e.amount_twd ?? ''),                 // Col 10
        e.payer_name,                               // Col 11
        e.payment_method,                           // Col 12
        e.split_rule,                               // Col 13
        String(e.split_ray_twd ?? ''),              // Col 14
        String(e.split_jarvis_twd ?? ''),           // Col 15
        e.is_reconciled,                            // Col 16
        e.receipt_url,                              // Col 17
        e.invoice_no,                               // Col 18
        e.memo,                                     // Col 19
        e.created_by,                               // Col 20
        e.created_at,                               // Col 21
        e.updated_by,                               // Col 22
        e.updated_at                                // Col 23
    ];
}

async function toggleReconciled(expenseId) {
    const idx = appState.expenses.findIndex(e => e.expense_id === expenseId);
    if (idx === -1) return;

    const current = appState.expenses[idx];
    const nextVal = current.is_reconciled === 'Y' ? 'N' : 'Y';
    const updated = {
        ...current,
        is_reconciled: nextVal,
        updated_by: getCurrentUser(),
        updated_at: AppDate.now('full')
    };

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.EXPENSES, expenseId, buildExpenseRowArray(updated), GAS_DEPLOY_ID.MY, { silent: true });
        appState.expenses[idx] = updated;
        refreshView();
        AppToast.success(nextVal === 'Y' ? '已標記為對帳結清' : '已恢復為未結清');
    } catch (err) {
        console.warn('[MY] 切換對帳狀態失敗:', err);
        AppToast.error(`更新失敗：${err.message}`);
    }
}

function openAddExpenseModal() {
    $('#modalExpenseModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增差旅費用');
    $('#formMode').val('add');
    $('#formExpense')[0].reset();
    $('#fieldExpenseId').val('');
    if (appState.tripFilter !== 'ALL') $('#fieldTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#fieldTripId').val(appState.trips[0].trip_id);
    $('#fieldDate').val(AppDate.today());
    $('#fieldCategory').val('餐飲');
    $('#fieldCurrency').val('MYR');
    const trip = appState.trips.find(t => t.trip_id === $('#fieldTripId').val());
    $('#fieldRate').val((trip && trip.exchange_rate) ? trip.exchange_rate : APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD);
    $('#fieldSplitRule').val('雙人均攤');
    $('#fieldIsReconciled').prop('checked', false);
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalExpense')).show();
}

function openEditExpenseModal(expenseId) {
    const e = appState.expenses.find(item => item.expense_id === expenseId);
    if (!e) return;

    $('#modalExpenseModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯差旅費用');
    $('#formMode').val('edit');
    $('#fieldExpenseId').val(e.expense_id);
    $('#fieldTripId').val(e.trip_id);
    $('#fieldReconId').val(e.recon_id);
    $('#fieldDate').val(normalizeDateForInput(e.expense_date));
    $('#fieldTime').val(e.expense_time);
    $('#fieldCategory').val(e.category || '餐飲');
    $('#fieldDescription').val(e.description);
    $('#fieldCurrency').val(e.currency || 'MYR');
    $('#fieldAmountOrig').val(e.amount_original);
    $('#fieldRate').val(e.exchange_rate);
    $('#fieldAmountTwd').val(e.amount_twd);
    $('#fieldPayer').val(e.payer_name || 'Ray');
    $('#fieldPayMethod').val(e.payment_method || '現金');
    $('#fieldSplitRule').val(e.split_rule || '雙人均攤');
    $('#fieldSplitRay').val(e.split_ray_twd);
    $('#fieldSplitJarvis').val(e.split_jarvis_twd);
    $('#fieldIsReconciled').prop('checked', e.is_reconciled === 'Y');
    $('#fieldReceiptUrl').val(e.receipt_url);
    $('#fieldInvoiceNo').val(e.invoice_no);
    $('#fieldMemo').val(e.memo);
    $('#fieldCreatedBy').val(e.created_by);
    $('#fieldCreatedAt').val(e.created_at);

    new bootstrap.Modal(document.getElementById('modalExpense')).show();
}

async function saveExpenseItem() {
    const mode = $('#formMode').val();
    const tripId = $('#fieldTripId').val();
    const dateVal = $('#fieldDate').val();
    const desc = $('#fieldDescription').val().trim();
    const origAmt = parseFloat($('#fieldAmountOrig').val());

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!dateVal) { AppToast.warning('請選擇實際消費日期'); return; }
    if (!desc) { AppToast.warning('請輸入消費項目說明'); $('#fieldDescription').focus(); return; }
    if (isNaN(origAmt) || origAmt < 0) { AppToast.warning('請輸入有效的原幣金額'); $('#fieldAmountOrig').focus(); return; }

    const expenseId = mode === 'edit' ? $('#fieldExpenseId').val().trim() : generateExpenseId(dateVal);
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.expenses.find(e => e.expense_id === expenseId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const updatedObj = {
        expense_id: expenseId,
        trip_id: tripId,
        recon_id: $('#fieldReconId').val().trim(),
        expense_date: formatDateDisplay(dateVal),
        expense_time: $('#fieldTime').val(),
        category: $('#fieldCategory').val() || '餐飲',
        description: desc,
        currency: $('#fieldCurrency').val() || 'MYR',
        amount_original: origAmt,
        exchange_rate: parseFloat($('#fieldRate').val()) || APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD,
        amount_twd: parseFloat($('#fieldAmountTwd').val()) || 0,
        payer_name: $('#fieldPayer').val() || 'Ray',
        payment_method: $('#fieldPayMethod').val() || '現金',
        split_rule: $('#fieldSplitRule').val() || '雙人均攤',
        split_ray_twd: parseFloat($('#fieldSplitRay').val()) || 0,
        split_jarvis_twd: parseFloat($('#fieldSplitJarvis').val()) || 0,
        is_reconciled: $('#fieldIsReconciled').is(':checked') ? 'Y' : 'N',
        receipt_url: $('#fieldReceiptUrl').val().trim(),
        invoice_no: $('#fieldInvoiceNo').val().trim(),
        memo: $('#fieldMemo').val().trim(),
        created_by: createdBy,
        created_at: createdAt,
        updated_by: currentUser,
        updated_at: nowStr
    };

    const $btn = $('#btnSaveExpense');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        const rowDataArray = buildExpenseRowArray(updatedObj);

        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.EXPENSES, expenseId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.expenses.unshift(updatedObj);
            AppToast.success('已新增差旅費用');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.EXPENSES, expenseId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.expenses.findIndex(e => e.expense_id === expenseId);
            if (idx !== -1) appState.expenses[idx] = updatedObj;
            AppToast.success('已更新差旅費用');
        }
        bootstrap.Modal.getInstance(document.getElementById('modalExpense')).hide();
        refreshView();
    } catch (err) {
        console.error('儲存差旅費用失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存費用');
    }
}

async function deleteExpenseItem(expenseId) {
    const e = appState.expenses.find(item => item.expense_id === expenseId);
    if (!e) return;
    const confirmed = await AppDialog.confirm(`確定要刪除費用「${escapeHtml(e.description)}」（${escapeHtml(e.expense_id)}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.EXPENSES, expenseId, GAS_DEPLOY_ID.MY);
        appState.expenses = appState.expenses.filter(item => item.expense_id !== expenseId);
        refreshView();
        AppToast.success('已刪除差旅費用');
    } catch (err) {
        console.warn('[MY] 刪除差旅費用失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

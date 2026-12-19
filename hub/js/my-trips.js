// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 801: 出差任務 my_trips)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS
};

const SUB_MODULE_LINKS = [
    { href: 'my-preparations.html', icon: 'fa-list-check', label: '行前準備' },
    { href: 'my-transits.html',     icon: 'fa-plane-departure', label: '機票交通' },
    { href: 'my-hotels.html',       icon: 'fa-hotel', label: '旅店住宿' },
    { href: 'my-itinerary.html',    icon: 'fa-calendar-day', label: '行程排程' },
    { href: 'my-supplies.html',     icon: 'fa-boxes-packing', label: '試用備品' },
    { href: 'my-notes.html',        icon: 'fa-clipboard', label: '考察筆記' },
    { href: 'my-expenses.html',     icon: 'fa-receipt', label: '差旅費用' }
];

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    trips: [],
    statusFilter: 'ALL',
    yearFilter: 'ALL',
    searchKeyword: '',
    viewMode: 'grid'
};

let dataTableTrips = null;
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

    bindUIEvents();
    await fetchGoogleSheetsData();
});

function bindUIEvents() {
    $('#filterStatus').on('change', function () {
        appState.statusFilter = $(this).val();
        refreshView();
    });

    $('#filterYear').on('change', function () {
        appState.yearFilter = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    $('#btnViewGrid').on('click', function () {
        switchViewMode('grid');
    });

    $('#btnViewTable').on('click', function () {
        switchViewMode('table');
    });
}

function switchViewMode(mode) {
    appState.viewMode = mode;
    if (mode === 'grid') {
        $('#btnViewGrid').addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#tripsGridContainer').removeClass('d-none');
        $('#tripsTableContainer').addClass('d-none');
    } else {
        $('#btnViewTable').addClass('active');
        $('#btnViewGrid').removeClass('active');
        $('#tripsGridContainer').addClass('d-none');
        $('#tripsTableContainer').removeClass('d-none');
        if (dataTableTrips) {
            dataTableTrips.columns.adjust();
        }
    }
}

// ==========================================================================
// 4. 資料讀取與 0-Based 順序解析 (表 801 共 23 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取馬來西亞出差任務...', '載入中...');

    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS);
        appState.trips = parseTripsTable(rawRows || []);
        populateYearFilterOptions();
        refreshView();
        AppToast.success(`已同步 ${appState.trips.length} 筆出差任務`);
    } catch (err) {
        console.error('出差任務讀取失敗:', err);
        appState.trips = [];
        refreshView();
        AppToast.error(`試算表讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseTripsTable(rows) {
    return rows
        .map(r => ({
            trip_id:            getVal(r, 0, ''),
            trip_code:          getVal(r, 1, ''),
            trip_name:          getVal(r, 2, ''),
            country_code:       getVal(r, 3, 'MY').toUpperCase(),
            city:               getVal(r, 4, ''),
            start_date:         getVal(r, 5, ''),
            end_date:           getVal(r, 6, ''),
            objectives:         getVal(r, 7, ''),
            budget_twd:         parseFloat(getVal(r, 8, '0').replace(/,/g, '')) || 0,
            budget_myr:         parseFloat(getVal(r, 9, '0').replace(/,/g, '')) || 0,
            exchange_rate:      parseFloat(getVal(r, 10, '')) || APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD,
            status:             getVal(r, 11, '規劃中'),
            participants:       getVal(r, 12, ''),
            mdac_status:        getVal(r, 13, ''),
            insurance_info:     getVal(r, 14, ''),
            boca_status:        getVal(r, 15, ''),
            roaming_memo:       getVal(r, 16, ''),
            emergency_contacts: getVal(r, 17, ''),
            remarks:            getVal(r, 18, ''),
            created_by:         getVal(r, 19, ''),
            created_at:         getVal(r, 20, ''),
            updated_by:         getVal(r, 21, ''),
            updated_at:         getVal(r, 22, '')
        }))
        .filter(item => item.trip_id !== '')
        .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
}

// ==========================================================================
// 5. 輔助與篩選運算
// ==========================================================================
function normalizeDateForInput(dateStr) {
    if (!dateStr) return '';
    return dateStr.replace(/\//g, '-').slice(0, 10);
}

function formatDateDisplay(dateStr) {
    if (!dateStr) return '-';
    return dateStr.replace(/-/g, '/').slice(0, 10);
}

function calcTripDays(startStr, endStr) {
    if (!startStr || !endStr) return null;
    const s = new Date(normalizeDateForInput(startStr));
    const e = new Date(normalizeDateForInput(endStr));
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
    const diff = Math.round((e - s) / 86400000) + 1;
    return diff > 0 ? diff : null;
}

function populateYearFilterOptions() {
    const years = new Set();
    appState.trips.forEach(t => {
        const y = normalizeDateForInput(t.start_date).slice(0, 4);
        if (/^\d{4}$/.test(y)) years.add(y);
    });

    const $select = $('#filterYear');
    const prev = $select.val() || 'ALL';
    $select.html('<option value="ALL">全部年份</option>');
    Array.from(years).sort((a, b) => b.localeCompare(a)).forEach(y => {
        $select.append(`<option value="${escapeHtml(y)}">${escapeHtml(y)} 年</option>`);
    });
    if (prev !== 'ALL' && years.has(prev)) {
        $select.val(prev);
    }
}

function getFilteredTrips() {
    return appState.trips.filter(t => {
        if (appState.statusFilter !== 'ALL' && t.status !== appState.statusFilter) {
            return false;
        }
        if (appState.yearFilter !== 'ALL') {
            const y = normalizeDateForInput(t.start_date).slice(0, 4);
            if (y !== appState.yearFilter) return false;
        }
        if (appState.searchKeyword) {
            const haystack = [
                t.trip_id,
                t.trip_code,
                t.trip_name,
                t.city,
                t.participants,
                t.objectives
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function generateTripId(startDateStr) {
    const cleanDate = normalizeDateForInput(startDateStr).replace(/-/g, '') || AppDate.toClean8();
    const prefix = `TRP-${cleanDate}-`;
    const count = appState.trips.filter(t => t.trip_id && t.trip_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染 (HUD + 卡片視圖 + DataTables)
// ==========================================================================
function refreshView() {
    const filtered = getFilteredTrips();
    renderHudStats(filtered);
    renderGrid(filtered);
    renderDataTable(filtered);
}

function renderHudStats(list) {
    const total = list.length;
    const preparing = list.filter(t => t.status === '規劃中' || t.status === '行前準備' || t.status === '籌備中').length;
    const active = list.filter(t => t.status === '進行中' || t.status === '出差中').length;
    const closed = list.filter(t => t.status === '結案' || t.status === '已結案').length;
    const budgetTwd = list.reduce((sum, t) => sum + (t.budget_twd || 0), 0);
    const budgetMyr = list.reduce((sum, t) => sum + (t.budget_myr || 0), 0);

    $('#hudTotalTrips').text(total);
    $('#hudPreparingTrips').text(preparing);
    $('#hudActiveTrips').text(active);
    $('#hudClosedTrips').text(closed);
    $('#hudBudgetTwd').text(formatCurrency(budgetTwd, 'TWD'));
    $('#hudBudgetMyr').text(formatCurrency(budgetMyr, 'MYR'));
}

function renderGrid(list) {
    const $container = $('#tripsGridContainer');
    $container.empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-secondary">
                    <i class="fa-solid fa-suitcase-rolling fa-2x mb-2 opacity-50"></i>
                    <div>目前沒有符合篩選條件的出差任務</div>
                </div>
            </div>
        `);
        return;
    }

    list.forEach(t => {
        const statusBadge = UIBadges.my.tripStatus(t.status);
        const countryBadge = UIBadges.common.country(t.country_code);
        const days = calcTripDays(t.start_date, t.end_date);
        const daysText = days ? `（${days} 天）` : '';

        const subLinksHtml = SUB_MODULE_LINKS.map(link => `
            <a href="${escapeHtml(link.href)}?trip_id=${encodeURIComponent(t.trip_id)}" class="btn btn-outline-primary btn-sm rounded-pill">
                <i class="fa-solid ${link.icon} me-1"></i>${link.label}
            </a>
        `).join('');

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100">
                    <div class="card-body d-flex flex-column justify-content-between gap-2">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <div class="d-flex align-items-center gap-1">
                                    ${countryBadge}
                                    <span class="text-key font-monospace">${escapeHtml(t.trip_code || t.trip_id)}</span>
                                </div>
                                ${statusBadge}
                            </div>

                            <h5 class="fw-bold text-white mb-2">${escapeHtml(t.trip_name || t.trip_id)}</h5>

                            <div class="d-flex flex-wrap gap-2 mb-2">
                                <span class="trip-meta-pill">
                                    <i class="fa-solid fa-calendar-days text-info"></i>
                                    ${escapeHtml(formatDateDisplay(t.start_date))} ～ ${escapeHtml(formatDateDisplay(t.end_date))}${daysText}
                                </span>
                                ${t.city ? `
                                    <span class="trip-meta-pill">
                                        <i class="fa-solid fa-location-dot text-accent"></i>${escapeHtml(t.city)}
                                    </span>
                                ` : ''}
                            </div>

                            <div class="small text-secondary mb-1">
                                <i class="fa-solid fa-users text-primary me-1"></i>人員：${escapeHtml(t.participants || '未設定')}
                            </div>
                            <div class="small text-secondary mb-1">
                                <i class="fa-solid fa-wallet text-warning me-1"></i>預算：
                                <span class="text-cyan">${formatCurrency(t.budget_twd, 'TWD')}</span> /
                                <span class="text-yellow">${formatCurrency(t.budget_myr, 'MYR')}</span>
                            </div>
                            ${t.mdac_status ? `
                                <div class="small text-secondary mb-1">
                                    <i class="fa-solid fa-passport text-success me-1"></i>MDAC：${escapeHtml(t.mdac_status)}
                                </div>
                            ` : ''}
                            ${t.objectives ? `
                                <div class="small text-light opacity-75 mt-2">${escapeHtml(t.objectives)}</div>
                            ` : ''}
                        </div>

                        <div class="pt-2 border-top border-primary">
                            <div class="trip-card-links mb-2">
                                ${subLinksHtml}
                            </div>
                            <div class="d-flex justify-content-between align-items-center">
                                <span class="small text-secondary font-monospace">${escapeHtml(t.trip_id)}</span>
                                <div class="d-flex gap-1">
                                    <button class="btn btn-sm btn-outline-primary" onclick="openEditTripModal(${escapeHtml(JSON.stringify(t.trip_id))})" title="編輯任務">
                                        <i class="fa-solid fa-pen"></i>
                                    </button>
                                    <button class="btn btn-sm btn-outline-danger" onclick="deleteTripItem(${escapeHtml(JSON.stringify(t.trip_id))})" title="刪除任務">
                                        <i class="fa-solid fa-trash-can"></i>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        $container.append(cardHtml);
    });
}

function renderDataTable(list) {
    const formatted = list.map(t => {
        const days = calcTripDays(t.start_date, t.end_date);
        const quickLinks = `
            <div class="d-flex flex-wrap gap-1 justify-content-center">
                <a href="my-preparations.html?trip_id=${encodeURIComponent(t.trip_id)}" class="btn btn-xs btn-outline-info py-0 px-1" title="行前準備"><i class="fa-solid fa-list-check"></i></a>
                <a href="my-transits.html?trip_id=${encodeURIComponent(t.trip_id)}" class="btn btn-xs btn-outline-info py-0 px-1" title="機票交通"><i class="fa-solid fa-plane"></i></a>
                <a href="my-hotels.html?trip_id=${encodeURIComponent(t.trip_id)}" class="btn btn-xs btn-outline-info py-0 px-1" title="旅店住宿"><i class="fa-solid fa-hotel"></i></a>
                <a href="my-itinerary.html?trip_id=${encodeURIComponent(t.trip_id)}" class="btn btn-xs btn-outline-info py-0 px-1" title="行程排程"><i class="fa-solid fa-calendar-day"></i></a>
                <a href="my-expenses.html?trip_id=${encodeURIComponent(t.trip_id)}" class="btn btn-xs btn-outline-info py-0 px-1" title="差旅費用"><i class="fa-solid fa-receipt"></i></a>
            </div>
        `;

        return {
            name: `
                <div>
                    <div class="fw-bold text-white">${escapeHtml(t.trip_name)}</div>
                    <div class="text-key small font-monospace">${escapeHtml(t.trip_code)} · ${escapeHtml(t.trip_id)}</div>
                </div>
            `,
            location: `${UIBadges.common.country(t.country_code)}<span>${escapeHtml(t.city || '-')}</span>`,
            dates: `
                <div class="font-monospace small">
                    ${escapeHtml(formatDateDisplay(t.start_date))} ～ ${escapeHtml(formatDateDisplay(t.end_date))}
                    ${days ? `<span class="text-secondary">(${days}天)</span>` : ''}
                </div>
            `,
            status: UIBadges.my.tripStatus(t.status),
            budget: `
                <div class="small font-monospace">
                    <div class="text-cyan">${formatCurrency(t.budget_twd, 'TWD')}</div>
                    <div class="text-yellow">${formatCurrency(t.budget_myr, 'MYR')}</div>
                </div>
            `,
            participants: `<span class="small text-secondary">${escapeHtml(t.participants || '-')}</span>`,
            links: quickLinks,
            actions: `
                <div class="d-flex gap-1 justify-content-center">
                    <button class="btn btn-sm btn-outline-primary" onclick="openEditTripModal(${escapeHtml(JSON.stringify(t.trip_id))})"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteTripItem(${escapeHtml(JSON.stringify(t.trip_id))})"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            `
        };
    });

    if (dataTableTrips) {
        dataTableTrips.clear();
        dataTableTrips.rows.add(formatted);
        dataTableTrips.draw();
    } else {
        dataTableTrips = $('#tableTrips').DataTable({
            data: formatted,
            order: [[2, 'desc']],
            pageLength: 10,
            columns: [
                { data: 'name' },
                { data: 'location', className: 'text-center' },
                { data: 'dates' },
                { data: 'status', className: 'text-center' },
                { data: 'budget' },
                { data: 'participants' },
                { data: 'links', className: 'text-center', orderable: false },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. Modal 新增 / 編輯 / 刪除 (嚴格對齊表 801 Index 0 ~ 22)
// ==========================================================================
function openAddTripModal() {
    $('#modalTripModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增出差任務');
    $('#formMode').val('add');
    $('#formTrip')[0].reset();
    $('#fieldTripId').val('');
    $('#fieldCountryCode').val('MY');
    $('#fieldCity').val('Kuala Lumpur');
    $('#fieldStatus').val('規劃中');
    $('#fieldExchangeRate').val(APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD);
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalTrip')).show();
}

function openEditTripModal(tripId) {
    const t = appState.trips.find(item => item.trip_id === tripId);
    if (!t) return;

    $('#modalTripModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯出差任務');
    $('#formMode').val('edit');
    $('#fieldTripId').val(t.trip_id);
    $('#fieldTripCode').val(t.trip_code);
    $('#fieldTripName').val(t.trip_name);
    $('#fieldCountryCode').val(t.country_code || 'MY');
    $('#fieldCity').val(t.city);
    $('#fieldStartDate').val(normalizeDateForInput(t.start_date));
    $('#fieldEndDate').val(normalizeDateForInput(t.end_date));
    $('#fieldObjectives').val(t.objectives);
    $('#fieldBudgetTwd').val(t.budget_twd || '');
    $('#fieldBudgetMyr').val(t.budget_myr || '');
    $('#fieldExchangeRate').val(t.exchange_rate || APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD);
    $('#fieldStatus').val(t.status || '規劃中');
    $('#fieldParticipants').val(t.participants);
    $('#fieldMdacStatus').val(t.mdac_status);
    $('#fieldInsuranceInfo').val(t.insurance_info);
    $('#fieldBocaStatus').val(t.boca_status);
    $('#fieldRoamingMemo').val(t.roaming_memo);
    $('#fieldEmergencyContacts').val(t.emergency_contacts);
    $('#fieldRemarks').val(t.remarks);
    $('#fieldCreatedBy').val(t.created_by);
    $('#fieldCreatedAt').val(t.created_at);

    new bootstrap.Modal(document.getElementById('modalTrip')).show();
}

async function saveTripItem() {
    const mode = $('#formMode').val();
    const tripCode = $('#fieldTripCode').val().trim();
    const tripName = $('#fieldTripName').val().trim();
    const startDate = $('#fieldStartDate').val();
    const endDate = $('#fieldEndDate').val();

    if (!tripCode) {
        AppToast.warning('請輸入「專案代號」');
        $('#fieldTripCode').focus();
        return;
    }
    if (!tripName) {
        AppToast.warning('請輸入「專案名稱」');
        $('#fieldTripName').focus();
        return;
    }
    if (!startDate || !endDate) {
        AppToast.warning('請選擇「出發日期」與「返台日期」');
        return;
    }

    const tripId = mode === 'edit' ? $('#fieldTripId').val().trim() : generateTripId(startDate);
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.trips.find(t => t.trip_id === tripId);

    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const startFormatted = formatDateDisplay(startDate);
    const endFormatted = formatDateDisplay(endDate);
    const budgetTwd = $('#fieldBudgetTwd').val().trim();
    const budgetMyr = $('#fieldBudgetMyr').val().trim();
    const exchangeRate = $('#fieldExchangeRate').val().trim();

    // 嚴格對應表 801 物理欄位順序 (Index 0 ~ 22)
    const rowDataArray = [
        tripId,                                         // Col 0: 專案 ID
        tripCode,                                       // Col 1: 專案代號
        tripName,                                       // Col 2: 專案名稱
        $('#fieldCountryCode').val() || 'MY',           // Col 3: 目的地國家代碼
        $('#fieldCity').val().trim(),                   // Col 4: 目的地主要城市
        startFormatted,                                 // Col 5: 出發日期
        endFormatted,                                   // Col 6: 返台日期
        $('#fieldObjectives').val().trim(),             // Col 7: 主要目標與關鍵成果指標
        budgetTwd,                                      // Col 8: 總預算金額（新台幣 TWD）
        budgetMyr,                                      // Col 9: 總預算金額（馬幣 MYR）
        exchangeRate,                                   // Col 10: 專案基準折算匯率
        $('#fieldStatus').val() || '規劃中',            // Col 11: 任務狀態
        $('#fieldParticipants').val().trim(),           // Col 12: 共同出差人員名單
        $('#fieldMdacStatus').val().trim(),             // Col 13: MDAC / 簽證填報狀態
        $('#fieldInsuranceInfo').val().trim(),          // Col 14: 旅平險保單與急難救助資訊
        $('#fieldBocaStatus').val().trim(),             // Col 15: 外交部出國登錄狀態
        $('#fieldRoamingMemo').val().trim(),            // Col 16: 跨國通訊/網卡備忘
        $('#fieldEmergencyContacts').val().trim(),      // Col 17: 緊急連絡人、代表處與保險支援電話
        $('#fieldRemarks').val().trim(),                // Col 18: 專案備註與特殊注意事項
        createdBy,                                      // Col 19: 建立者
        createdAt,                                      // Col 20: 建立時間
        currentUser,                                    // Col 21: 異動者
        nowStr                                          // Col 22: 異動時間
    ];

    const updatedObj = {
        trip_id: tripId,
        trip_code: tripCode,
        trip_name: tripName,
        country_code: $('#fieldCountryCode').val() || 'MY',
        city: $('#fieldCity').val().trim(),
        start_date: startFormatted,
        end_date: endFormatted,
        objectives: $('#fieldObjectives').val().trim(),
        budget_twd: parseFloat(budgetTwd) || 0,
        budget_myr: parseFloat(budgetMyr) || 0,
        exchange_rate: parseFloat(exchangeRate) || APP_CONFIG.FIN.EXCHANGE_RATE.MYR_TWD,
        status: $('#fieldStatus').val() || '規劃中',
        participants: $('#fieldParticipants').val().trim(),
        mdac_status: $('#fieldMdacStatus').val().trim(),
        insurance_info: $('#fieldInsuranceInfo').val().trim(),
        boca_status: $('#fieldBocaStatus').val().trim(),
        roaming_memo: $('#fieldRoamingMemo').val().trim(),
        emergency_contacts: $('#fieldEmergencyContacts').val().trim(),
        remarks: $('#fieldRemarks').val().trim(),
        created_by: createdBy,
        created_at: createdAt,
        updated_by: currentUser,
        updated_at: nowStr
    };

    const $btnSave = $('#btnSaveTrip');
    try {
        $btnSave.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.TRIPS, tripId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.trips.unshift(updatedObj);
            AppToast.success('已新增出差任務');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.TRIPS, tripId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.trips.findIndex(t => t.trip_id === tripId);
            if (idx !== -1) appState.trips[idx] = updatedObj;
            AppToast.success('已更新出差任務');
        }

        bootstrap.Modal.getInstance(document.getElementById('modalTrip')).hide();
        populateYearFilterOptions();
        refreshView();
    } catch (err) {
        console.error('儲存出差任務失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存任務');
    }
}

async function deleteTripItem(tripId) {
    const t = appState.trips.find(item => item.trip_id === tripId);
    if (!t) return;

    const confirmed = await AppDialog.confirm(
        `確定要刪除出差任務「${escapeHtml(t.trip_name)}」（${escapeHtml(t.trip_id)}）嗎？此動作無法復原。`,
        '刪除確認'
    );
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.TRIPS, tripId, GAS_DEPLOY_ID.MY);
        appState.trips = appState.trips.filter(item => item.trip_id !== tripId);
        populateYearFilterOptions();
        refreshView();
        AppToast.success('已刪除出差任務');
    } catch (err) {
        console.error('刪除出差任務失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

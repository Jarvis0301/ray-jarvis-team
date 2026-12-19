// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 804: 旅店住宿 my_accommodations)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    ACCOMMODATIONS: APP_CONFIG.SHEET_NAMES.MY.ACCOMMODATIONS,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    hotels: [],
    trips: [],
    tripFilter: 'ALL',
    payStatusFilter: 'ALL',
    channelFilter: 'ALL',
    searchKeyword: '',
    viewMode: 'grid'
};

let dataTableHotels = null;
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

    $('#filterPayStatus').on('change', function () {
        appState.payStatusFilter = $(this).val();
        refreshView();
    });

    $('#filterChannel').on('change', function () {
        appState.channelFilter = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    $('#btnViewGrid').on('click', () => switchViewMode('grid'));
    $('#btnViewTable').on('click', () => switchViewMode('table'));

    // 入住與退房日期變更時自動試算夜數
    $('#fieldCheckIn, #fieldCheckOut').on('change', function () {
        const nights = calcNights($('#fieldCheckIn').val(), $('#fieldCheckOut').val());
        if (nights !== null && !$('#fieldNights').val()) {
            $('#fieldNights').val(nights);
        }
    });
}

function switchViewMode(mode) {
    appState.viewMode = mode;
    if (mode === 'grid') {
        $('#btnViewGrid').addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#hotelsGridContainer').removeClass('d-none');
        $('#hotelsTableContainer').addClass('d-none');
    } else {
        $('#btnViewTable').addClass('active');
        $('#btnViewGrid').removeClass('active');
        $('#hotelsGridContainer').addClass('d-none');
        $('#hotelsTableContainer').removeClass('d-none');
        if (dataTableHotels) dataTableHotels.columns.adjust();
    }
}

// ==========================================================================
// 4. 資料讀取與 0-Based 順序解析 (表 804 共 28 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取旅店住宿資料...', '載入中...');

    try {
        const [rawHotels, rawTrips] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.ACCOMMODATIONS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS)
        ]);

        appState.trips = parseTripsRef(rawTrips || []);
        appState.hotels = parseHotelsTable(rawHotels || []);

        populateDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.hotels.length} 筆旅店住宿`);
    } catch (err) {
        console.error('旅店住宿讀取失敗:', err);
        appState.hotels = [];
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
            start_date: getVal(r, 5, '')
        }))
        .filter(t => t.trip_id !== '')
        .sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));
}

function parseHotelsTable(rows) {
    return rows
        .map(r => ({
            hotel_id:         getVal(r, 0, ''),
            trip_id:          getVal(r, 1, ''),
            official_name:    getVal(r, 2, ''),
            custom_name:      getVal(r, 3, ''),
            booking_ref:      getVal(r, 4, ''),
            booking_channel:  getVal(r, 5, ''),
            check_in_date:    getVal(r, 6, ''),
            check_out_date:   getVal(r, 7, ''),
            room_type:        getVal(r, 8, ''),
            room_count:       parseInt(getVal(r, 9, '0'), 10) || 0,
            nights:           parseInt(getVal(r, 10, '0'), 10) || 0,
            cost_myr:         parseFloat(getVal(r, 11, '0').replace(/,/g, '')) || 0,
            cost_twd:         parseFloat(getVal(r, 12, '0').replace(/,/g, '')) || 0,
            payment_status:   getVal(r, 13, ''),
            tourism_tax_memo: getVal(r, 14, ''),
            address:          getVal(r, 15, ''),
            latitude:         getVal(r, 16, ''),
            longitude:        getVal(r, 17, ''),
            maps_url:         getVal(r, 18, ''),
            phone:            getVal(r, 19, ''),
            wifi_ssid:        getVal(r, 20, ''),
            wifi_password:    getVal(r, 21, ''),
            surroundings:     getVal(r, 22, ''),
            remarks:          getVal(r, 23, ''),
            created_by:       getVal(r, 24, ''),
            created_at:       getVal(r, 25, ''),
            updated_by:       getVal(r, 26, ''),
            updated_at:       getVal(r, 27, '')
        }))
        .filter(h => h.hotel_id !== '')
        .sort((a, b) => (b.check_in_date || '').localeCompare(a.check_in_date || ''));
}

// ==========================================================================
// 5. 輔助與篩選運算
// ==========================================================================
function populateDropdowns() {
    const $filterTrip = $('#filterTrip');
    const $modalTrip = $('#fieldTripId');

    $filterTrip.html('<option value="ALL">全部出差任務</option>');
    $modalTrip.empty();

    appState.trips.forEach(t => {
        const label = `${t.trip_name} [${t.trip_code || t.trip_id}]`;
        $filterTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
        $modalTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
    });

    if (appState.tripFilter !== 'ALL') {
        const exists = appState.trips.some(t => t.trip_id === appState.tripFilter);
        if (exists) $filterTrip.val(appState.tripFilter);
        else appState.tripFilter = 'ALL';
    }

    const channels = new Set();
    appState.hotels.forEach(h => {
        if (h.booking_channel) channels.add(h.booking_channel);
    });
    const $ch = $('#filterChannel');
    const prev = $ch.val() || 'ALL';
    $ch.html('<option value="ALL">全部渠道</option>');
    Array.from(channels).sort().forEach(c => $ch.append(`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`));
    if (prev !== 'ALL' && channels.has(prev)) $ch.val(prev);
}

function normalizeDateForInput(dateStr) {
    if (!dateStr) return '';
    return dateStr.replace(/\//g, '-').slice(0, 10);
}

function formatDateDisplay(dateStr) {
    if (!dateStr) return '-';
    return dateStr.replace(/-/g, '/').slice(0, 10);
}

function calcNights(inStr, outStr) {
    if (!inStr || !outStr) return null;
    const s = new Date(normalizeDateForInput(inStr));
    const e = new Date(normalizeDateForInput(outStr));
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return null;
    const diff = Math.round((e - s) / 86400000);
    return diff > 0 ? diff : null;
}

function getFilteredHotels() {
    return appState.hotels.filter(h => {
        if (appState.tripFilter !== 'ALL' && h.trip_id !== appState.tripFilter) return false;
        if (appState.payStatusFilter !== 'ALL' && h.payment_status !== appState.payStatusFilter) return false;
        if (appState.channelFilter !== 'ALL' && h.booking_channel !== appState.channelFilter) return false;

        if (appState.searchKeyword) {
            const haystack = [
                h.hotel_id, h.official_name, h.custom_name,
                h.booking_ref, h.address, h.surroundings, h.remarks
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function copyText(text, label = '內容') {
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
        AppToast.success(`已複製${label}：${text}`);
    }).catch(err => {
        console.warn('[MY] 剪貼簿複製失敗:', err);
        AppToast.info(`${label}：${text}`);
    });
}

function generateHotelId(checkInStr) {
    const clean = normalizeDateForInput(checkInStr).replace(/-/g, '') || AppDate.toClean8();
    const prefix = `HTL-${clean}-`;
    const count = appState.hotels.filter(h => h.hotel_id && h.hotel_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染
// ==========================================================================
function refreshView() {
    const filtered = getFilteredHotels();
    renderHudStats(filtered);
    renderGrid(filtered);
    renderDataTable(filtered);
}

function renderHudStats(list) {
    const total = list.length;
    const nights = list.reduce((sum, h) => sum + (h.nights || 0), 0);
    const paid = list.filter(h => h.payment_status === '已預付' || h.payment_status === '已付款' || h.payment_status === '已結清').length;
    const unpaid = total - paid;
    const costMyr = list.reduce((sum, h) => sum + (h.cost_myr || 0), 0);
    const costTwd = list.reduce((sum, h) => sum + (h.cost_twd || 0), 0);

    $('#hudTotalHotels').text(total);
    $('#hudTotalNights').text(`${nights} 晚`);
    $('#hudPaidHotels').text(paid);
    $('#hudUnpaidHotels').text(unpaid);
    $('#hudCostMyr').text(formatCurrency(costMyr, 'MYR'));
    $('#hudCostTwd').text(formatCurrency(costTwd, 'TWD'));
}

function renderGrid(list) {
    const $container = $('#hotelsGridContainer');
    $container.empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-secondary">
                    <i class="fa-solid fa-hotel fa-2x mb-2 opacity-50"></i>
                    <div>目前沒有符合篩選條件的旅店住宿</div>
                </div>
            </div>
        `);
        return;
    }

    list.forEach(h => {
        const title = h.custom_name || h.official_name || h.hotel_id;
        const subtitle = (h.custom_name && h.official_name) ? h.official_name : '';
        const payBadge = UIBadges.my.paymentStatus(h.payment_status);
        const tripDisplay = EntityResolver.trip(h.trip_id, appState.trips, 1);
        const rawNavUrl = h.maps_url || (h.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(h.address)}` : '');
        const navUrl = sanitizeUrl(rawNavUrl, '');

        $container.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100">
                    <div class="card-body d-flex flex-column justify-content-between gap-2">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <span class="badge badge-primary-subtle">${escapeHtml(h.booking_channel || '訂房')}</span>
                                ${payBadge}
                            </div>

                            <h5 class="fw-bold text-white mb-1">${escapeHtml(title)}</h5>
                            ${subtitle ? `<div class="small text-secondary mb-2">${escapeHtml(subtitle)}</div>` : ''}

                            <div class="small font-monospace text-cyan mb-2">
                                <i class="fa-solid fa-calendar-check me-1"></i>
                                ${escapeHtml(formatDateDisplay(h.check_in_date))} ～ ${escapeHtml(formatDateDisplay(h.check_out_date))}
                                ${h.nights ? `<span class="text-light">（${h.nights} 晚）</span>` : ''}
                            </div>

                            ${h.booking_ref ? `
                                <div class="small mb-1">
                                    <span class="text-secondary">單號：</span>
                                    <span class="text-info font-monospace copy-chip" onclick="copyText(${escapeHtml(JSON.stringify(h.booking_ref))}, '訂房單號')">
                                        ${escapeHtml(h.booking_ref)} <i class="fa-regular fa-copy"></i>
                                    </span>
                                </div>
                            ` : ''}

                            ${h.address ? `
                                <div class="small text-secondary mb-2">
                                    <i class="fa-solid fa-location-dot text-accent me-1"></i>${escapeHtml(h.address)}
                                </div>
                            ` : ''}

                            ${(h.wifi_ssid || h.wifi_password) ? `
                                <div class="hotel-wifi-box mb-2">
                                    <span><i class="fa-solid fa-wifi text-info me-1"></i>${escapeHtml(h.wifi_ssid || 'Wi-Fi')}</span>
                                    ${h.wifi_password ? `
                                        <span class="text-info font-monospace copy-chip" onclick="copyText(${escapeHtml(JSON.stringify(h.wifi_password))}, 'Wi-Fi 密碼')">
                                            密碼：${escapeHtml(h.wifi_password)} <i class="fa-regular fa-copy"></i>
                                        </span>
                                    ` : ''}
                                </div>
                            ` : ''}

                            ${(h.cost_myr || h.cost_twd) ? `
                                <div class="small font-monospace mb-1">
                                    <span class="text-yellow me-2">${formatCurrency(h.cost_myr, 'MYR')}</span>
                                    <span class="text-cyan">${formatCurrency(h.cost_twd, 'TWD')}</span>
                                </div>
                            ` : ''}

                            ${h.remarks ? `<div class="small text-warning-emphasis mt-1">${escapeHtml(h.remarks)}</div>` : ''}
                        </div>

                        <div class="d-flex justify-content-between align-items-center pt-2 border-top border-primary">
                            <div class="d-flex gap-1 align-items-center">
                                ${navUrl ? `
                                    <a href="${escapeHtml(navUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-info btn-sm py-1 px-2">
                                        <i class="fa-solid fa-location-arrow me-1"></i>導航
                                    </a>
                                ` : ''}
                                <span class="small text-secondary text-truncate" style="max-width: 140px;">${escapeHtml(tripDisplay)}</span>
                            </div>
                            <div class="d-flex gap-1">
                                <button class="btn btn-sm btn-outline-primary" onclick="openEditHotelModal(${escapeHtml(JSON.stringify(h.hotel_id))})"><i class="fa-solid fa-pen"></i></button>
                                <button class="btn btn-sm btn-outline-danger" onclick="deleteHotelItem(${escapeHtml(JSON.stringify(h.hotel_id))})"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `);
    });
}

function renderDataTable(list) {
    const formatted = list.map(h => ({
        name: `
            <div>
                <div class="fw-bold text-white">${escapeHtml(h.custom_name || h.official_name)}</div>
                <div class="small text-secondary">${escapeHtml(EntityResolver.trip(h.trip_id, appState.trips, 1))} · ${escapeHtml(h.hotel_id)}</div>
            </div>
        `,
        channel: `
            <div class="small">
                <div><span class="badge badge-primary-subtle">${escapeHtml(h.booking_channel || '-')}</span></div>
                <div class="font-monospace text-info mt-1">${escapeHtml(h.booking_ref || '-')}</div>
            </div>
        `,
        dates: `<span class="small font-monospace">${escapeHtml(formatDateDisplay(h.check_in_date))} ～ ${escapeHtml(formatDateDisplay(h.check_out_date))}</span>`,
        room: `<span class="small">${escapeHtml(h.room_type || '-')} / ${h.room_count || 1} 間 / ${h.nights || '-'} 晚</span>`,
        cost: `
            <div class="small font-monospace">
                <div class="text-yellow">${formatCurrency(h.cost_myr, 'MYR')}</div>
                <div class="text-cyan">${formatCurrency(h.cost_twd, 'TWD')}</div>
            </div>
        `,
        status: UIBadges.my.paymentStatus(h.payment_status),
        actions: `
            <div class="d-flex gap-1 justify-content-center">
                <button class="btn btn-sm btn-outline-primary" onclick="openEditHotelModal(${escapeHtml(JSON.stringify(h.hotel_id))})"><i class="fa-solid fa-pen"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteHotelItem(${escapeHtml(JSON.stringify(h.hotel_id))})"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    }));

    if (dataTableHotels) {
        dataTableHotels.clear();
        dataTableHotels.rows.add(formatted);
        dataTableHotels.draw();
    } else {
        dataTableHotels = $('#tableHotels').DataTable({
            data: formatted,
            order: [[2, 'desc']],
            pageLength: 10,
            columns: [
                { data: 'name' },
                { data: 'channel', className: 'text-center' },
                { data: 'dates', className: 'text-center' },
                { data: 'room' },
                { data: 'cost' },
                { data: 'status', className: 'text-center' },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. Modal CRUD (嚴格對齊表 804 Index 0 ~ 27)
// ==========================================================================
function openAddHotelModal() {
    $('#modalHotelModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增旅店住宿');
    $('#formMode').val('add');
    $('#formHotel')[0].reset();
    $('#fieldHotelId').val('');
    if (appState.tripFilter !== 'ALL') $('#fieldTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#fieldTripId').val(appState.trips[0].trip_id);
    $('#fieldPayStatus').val('已預付');
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalHotel')).show();
}

function openEditHotelModal(hotelId) {
    const h = appState.hotels.find(item => item.hotel_id === hotelId);
    if (!h) return;

    $('#modalHotelModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯旅店住宿');
    $('#formMode').val('edit');
    $('#fieldHotelId').val(h.hotel_id);
    $('#fieldTripId').val(h.trip_id);
    $('#fieldOfficialName').val(h.official_name);
    $('#fieldCustomName').val(h.custom_name);
    $('#fieldBookingRef').val(h.booking_ref);
    $('#fieldChannel').val(h.booking_channel);
    $('#fieldCheckIn').val(normalizeDateForInput(h.check_in_date));
    $('#fieldCheckOut').val(normalizeDateForInput(h.check_out_date));
    $('#fieldRoomType').val(h.room_type);
    $('#fieldRoomCount').val(h.room_count || '');
    $('#fieldNights').val(h.nights || '');
    $('#fieldCostMyr').val(h.cost_myr || '');
    $('#fieldCostTwd').val(h.cost_twd || '');
    $('#fieldPayStatus').val(h.payment_status || '已預付');
    $('#fieldTourismTax').val(h.tourism_tax_memo);
    $('#fieldAddress').val(h.address);
    $('#fieldLat').val(h.latitude);
    $('#fieldLng').val(h.longitude);
    $('#fieldMapsUrl').val(h.maps_url);
    $('#fieldPhone').val(h.phone);
    $('#fieldWifiSsid').val(h.wifi_ssid);
    $('#fieldWifiPwd').val(h.wifi_password);
    $('#fieldSurroundings').val(h.surroundings);
    $('#fieldRemarks').val(h.remarks);
    $('#fieldCreatedBy').val(h.created_by);
    $('#fieldCreatedAt').val(h.created_at);

    new bootstrap.Modal(document.getElementById('modalHotel')).show();
}

async function saveHotelItem() {
    const mode = $('#formMode').val();
    const tripId = $('#fieldTripId').val();
    const officialName = $('#fieldOfficialName').val().trim();
    const checkIn = $('#fieldCheckIn').val();
    const checkOut = $('#fieldCheckOut').val();

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!officialName) { AppToast.warning('請輸入住宿旅店官方名稱'); $('#fieldOfficialName').focus(); return; }
    if (!checkIn || !checkOut) { AppToast.warning('請選擇入住與退房日期'); return; }

    const hotelId = mode === 'edit' ? $('#fieldHotelId').val().trim() : generateHotelId(checkIn);
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.hotels.find(h => h.hotel_id === hotelId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const inFmt = formatDateDisplay(checkIn);
    const outFmt = formatDateDisplay(checkOut);
    const nightsVal = $('#fieldNights').val().trim() || (calcNights(checkIn, checkOut) || '');

    const rowDataArray = [
        hotelId,                                    // Col 0
        tripId,                                     // Col 1
        officialName,                               // Col 2
        $('#fieldCustomName').val().trim(),         // Col 3
        $('#fieldBookingRef').val().trim(),         // Col 4
        $('#fieldChannel').val().trim(),            // Col 5
        inFmt,                                      // Col 6
        outFmt,                                     // Col 7
        $('#fieldRoomType').val().trim(),           // Col 8
        $('#fieldRoomCount').val().trim(),          // Col 9
        String(nightsVal),                          // Col 10
        $('#fieldCostMyr').val().trim(),            // Col 11
        $('#fieldCostTwd').val().trim(),            // Col 12
        $('#fieldPayStatus').val() || '已預付',     // Col 13
        $('#fieldTourismTax').val().trim(),         // Col 14
        $('#fieldAddress').val().trim(),            // Col 15
        $('#fieldLat').val().trim(),                // Col 16
        $('#fieldLng').val().trim(),                // Col 17
        $('#fieldMapsUrl').val().trim(),            // Col 18
        $('#fieldPhone').val().trim(),              // Col 19
        $('#fieldWifiSsid').val().trim(),           // Col 20
        $('#fieldWifiPwd').val().trim(),            // Col 21
        $('#fieldSurroundings').val().trim(),       // Col 22
        $('#fieldRemarks').val().trim(),            // Col 23
        createdBy,                                  // Col 24
        createdAt,                                  // Col 25
        currentUser,                                // Col 26
        nowStr                                      // Col 27
    ];

    const updatedObj = {
        hotel_id: hotelId, trip_id: tripId, official_name: officialName,
        custom_name: rowDataArray[3], booking_ref: rowDataArray[4], booking_channel: rowDataArray[5],
        check_in_date: inFmt, check_out_date: outFmt, room_type: rowDataArray[8],
        room_count: parseInt(rowDataArray[9], 10) || 0, nights: parseInt(nightsVal, 10) || 0,
        cost_myr: parseFloat(rowDataArray[11]) || 0, cost_twd: parseFloat(rowDataArray[12]) || 0,
        payment_status: rowDataArray[13], tourism_tax_memo: rowDataArray[14],
        address: rowDataArray[15], latitude: rowDataArray[16], longitude: rowDataArray[17],
        maps_url: rowDataArray[18], phone: rowDataArray[19], wifi_ssid: rowDataArray[20],
        wifi_password: rowDataArray[21], surroundings: rowDataArray[22], remarks: rowDataArray[23],
        created_by: createdBy, created_at: createdAt, updated_by: currentUser, updated_at: nowStr
    };

    const $btn = $('#btnSaveHotel');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.ACCOMMODATIONS, hotelId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.hotels.unshift(updatedObj);
            AppToast.success('已新增旅店住宿');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.ACCOMMODATIONS, hotelId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.hotels.findIndex(h => h.hotel_id === hotelId);
            if (idx !== -1) appState.hotels[idx] = updatedObj;
            AppToast.success('已更新旅店住宿');
        }
        bootstrap.Modal.getInstance(document.getElementById('modalHotel')).hide();
        populateDropdowns();
        refreshView();
    } catch (err) {
        console.error('儲存住宿失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存住宿');
    }
}

async function deleteHotelItem(hotelId) {
    const h = appState.hotels.find(item => item.hotel_id === hotelId);
    if (!h) return;
    const confirmed = await AppDialog.confirm(`確定要刪除住宿「${escapeHtml(h.custom_name || h.official_name)}」（${escapeHtml(h.hotel_id)}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.ACCOMMODATIONS, hotelId, GAS_DEPLOY_ID.MY);
        appState.hotels = appState.hotels.filter(item => item.hotel_id !== hotelId);
        populateDropdowns();
        refreshView();
        AppToast.success('已刪除旅店住宿');
    } catch (err) {
        console.warn('[MY] 刪除旅店住宿失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

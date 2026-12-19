// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 803 航班機票 + 表 809 交通路線)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    FLIGHTS: APP_CONFIG.SHEET_NAMES.MY.FLIGHTS,
    TRANSITS: APP_CONFIG.SHEET_NAMES.MY.TRANSITS,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    flights: [],
    transits: [],
    trips: [],
    tripFilter: 'ALL',
    flightTypeFilter: 'ALL',
    passengerFilter: 'ALL',
    searchKeyword: ''
};

let dataTableFlights = null;
let dataTableTransits = null;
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

    $('#filterFlightType').on('change', function () {
        appState.flightTypeFilter = $(this).val();
        refreshView();
    });

    $('#filterPassenger').on('change', function () {
        appState.passengerFilter = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    $('button[data-bs-toggle="pill"]').on('shown.bs.tab', function () {
        if (dataTableFlights) dataTableFlights.columns.adjust();
        if (dataTableTransits) dataTableTransits.columns.adjust();
    });
}

// ==========================================================================
// 4. 資料讀取與 0-Based 順序解析
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取航班與交通路線...', '載入中...');

    try {
        const [rawFlights, rawTransits, rawTrips] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.FLIGHTS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRANSITS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS)
        ]);

        appState.trips = parseTripsRef(rawTrips || []);
        appState.flights = parseFlightsTable(rawFlights || []);
        appState.transits = parseTransitsTable(rawTransits || []);

        populateDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.flights.length} 筆航班、${appState.transits.length} 筆交通路線`);
    } catch (err) {
        console.error('航班與交通讀取失敗:', err);
        appState.flights = [];
        appState.transits = [];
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

// 表 803: 航班機票 (24 欄)
function parseFlightsTable(rows) {
    return rows
        .map(r => ({
            flight_id:        getVal(r, 0, ''),
            trip_id:          getVal(r, 1, ''),
            passenger_name:   getVal(r, 2, ''),
            flight_type:      getVal(r, 3, ''),
            airline_name:     getVal(r, 4, ''),
            airline_iata:     getVal(r, 5, ''),
            flight_no:        getVal(r, 6, ''),
            pnr_code:         getVal(r, 7, ''),
            ticket_no:        getVal(r, 8, ''),
            dep_airport:      getVal(r, 9, ''),
            dep_terminal:     getVal(r, 10, ''),
            dep_time:         getVal(r, 11, ''),
            arr_airport:      getVal(r, 12, ''),
            arr_terminal:     getVal(r, 13, ''),
            arr_time:         getVal(r, 14, ''),
            seat_no:          getVal(r, 15, ''),
            checked_baggage:  getVal(r, 16, ''),
            carryon_baggage:  getVal(r, 17, ''),
            ticket_price:     parseFloat(getVal(r, 18, '0').replace(/,/g, '')) || 0,
            remarks:          getVal(r, 19, ''),
            created_by:       getVal(r, 20, ''),
            created_at:       getVal(r, 21, ''),
            updated_by:       getVal(r, 22, ''),
            updated_at:       getVal(r, 23, '')
        }))
        .filter(f => f.flight_id !== '')
        .sort((a, b) => (b.dep_time || '').localeCompare(a.dep_time || ''));
}

// 表 809: 交通路線 (20 欄)
function parseTransitsTable(rows) {
    return rows
        .map(r => ({
            transit_id:       getVal(r, 0, ''),
            trip_id:          getVal(r, 1, ''),
            point_type:       getVal(r, 2, ''),
            point_name:       getVal(r, 3, ''),
            grab_keyword:     getVal(r, 4, ''),
            full_address:     getVal(r, 5, ''),
            latitude:         getVal(r, 6, ''),
            longitude:        getVal(r, 7, ''),
            route_guide:      getVal(r, 8, ''),
            estimated_fare:   parseFloat(getVal(r, 9, '0').replace(/,/g, '')) || 0,
            estimated_mins:   parseInt(getVal(r, 10, '0'), 10) || 0,
            tng_memo:         getVal(r, 11, ''),
            rental_ref:       getVal(r, 12, ''),
            rental_vendor:    getVal(r, 13, ''),
            is_favorite:      getVal(r, 14, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
            memo:             getVal(r, 15, ''),
            created_by:       getVal(r, 16, ''),
            created_at:       getVal(r, 17, ''),
            updated_by:       getVal(r, 18, ''),
            updated_at:       getVal(r, 19, '')
        }))
        .filter(t => t.transit_id !== '');
}

// ==========================================================================
// 5. 下拉選單與篩選
// ==========================================================================
function populateDropdowns() {
    const $filterTrip = $('#filterTrip');
    const $fltTrip = $('#fltTripId');
    const $trnTrip = $('#trnTripId');

    $filterTrip.html('<option value="ALL">全部出差任務</option>');
    $fltTrip.empty();
    $trnTrip.empty();

    appState.trips.forEach(t => {
        const label = `${t.trip_name} [${t.trip_code || t.trip_id}]`;
        $filterTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
        $fltTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
        $trnTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
    });

    if (appState.tripFilter !== 'ALL') {
        const exists = appState.trips.some(t => t.trip_id === appState.tripFilter);
        if (exists) {
            $filterTrip.val(appState.tripFilter);
        } else {
            appState.tripFilter = 'ALL';
        }
    }

    const passengers = new Set();
    appState.flights.forEach(f => {
        if (f.passenger_name) passengers.add(f.passenger_name);
    });
    const $filterPassenger = $('#filterPassenger');
    const prevP = $filterPassenger.val() || 'ALL';
    $filterPassenger.html('<option value="ALL">全部人員</option>');
    Array.from(passengers).sort().forEach(p => {
        $filterPassenger.append(`<option value="${escapeHtml(p)}">${escapeHtml(p)}</option>`);
    });
    if (prevP !== 'ALL' && passengers.has(prevP)) {
        $filterPassenger.val(prevP);
    }
}

function getFilteredFlights() {
    return appState.flights.filter(f => {
        if (appState.tripFilter !== 'ALL' && f.trip_id !== appState.tripFilter) return false;
        if (appState.flightTypeFilter !== 'ALL' && f.flight_type !== appState.flightTypeFilter) return false;
        if (appState.passengerFilter !== 'ALL' && f.passenger_name !== appState.passengerFilter) return false;

        if (appState.searchKeyword) {
            const haystack = [
                f.flight_id, f.passenger_name, f.airline_name, f.flight_no,
                f.pnr_code, f.dep_airport, f.arr_airport, f.remarks
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function getFilteredTransits() {
    return appState.transits.filter(t => {
        if (appState.tripFilter !== 'ALL' && t.trip_id !== appState.tripFilter) return false;
        if (appState.searchKeyword) {
            const haystack = [
                t.transit_id, t.point_type, t.point_name, t.grab_keyword,
                t.full_address, t.route_guide, t.memo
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

// ==========================================================================
// 6. 視圖渲染
// ==========================================================================
function refreshView() {
    const flights = getFilteredFlights();
    const transits = getFilteredTransits();

    renderHudStats(flights, transits);
    $('#countFlightsTab').text(flights.length);
    $('#countTransitsTab').text(transits.length);

    renderFlightCards(flights);
    renderFlightsTable(flights);
    renderTransitsTable(transits);
}

function renderHudStats(flights, transits) {
    const outCount = flights.filter(f => f.flight_type === '去程').length;
    const inCount = flights.filter(f => f.flight_type === '回程').length;
    const totalFlightCost = flights.reduce((sum, f) => sum + (f.ticket_price || 0), 0);
    const favCount = transits.filter(t => t.is_favorite === 'Y').length;
    const totalFare = transits.reduce((sum, t) => sum + (t.estimated_fare || 0), 0);

    $('#hudTotalFlights').text(flights.length);
    $('#hudOutboundInbound').text(`${outCount} / ${inCount}`);
    $('#hudFlightCost').text(formatCurrency(totalFlightCost, 'TWD'));
    $('#hudTotalTransits').text(transits.length);
    $('#hudFavTransits').text(favCount);
    $('#hudTransitFare').text(formatCurrency(totalFare, 'MYR'));
}

function renderFlightCards(list) {
    const $container = $('#flightsCardContainer');
    $container.empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-4 text-center text-secondary">
                    <i class="fa-solid fa-plane-slash fa-2x mb-2 opacity-50"></i>
                    <div>目前沒有符合條件的航班機票</div>
                </div>
            </div>
        `);
        return;
    }

    // 卡片僅顯示前 12 筆最新航段，完整資料於下方 DataTable 查閱
    list.slice(0, 12).forEach(f => {
        const tripDisplay = EntityResolver.trip(f.trip_id, appState.trips, 1);
        const typeBadge = UIBadges.my.flightType(f.flight_type);

        $container.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card boarding-pass-card h-100">
                    <div class="card-body d-flex flex-column justify-content-between gap-2">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <div class="d-flex align-items-center gap-2">
                                    ${typeBadge}
                                    <span class="fw-bold text-white">${escapeHtml(f.flight_no || '-')}</span>
                                    <span class="small text-secondary">${escapeHtml(f.airline_name || '')}</span>
                                </div>
                                <span class="badge badge-primary-subtle">${escapeHtml(f.passenger_name || '-')}</span>
                            </div>

                            <div class="flight-route-arc mb-2">
                                <div>
                                    <div class="flight-iata text-cyan">${escapeHtml(f.dep_airport || '---')}</div>
                                    <div class="small text-secondary">${escapeHtml(f.dep_terminal || '')}</div>
                                    <div class="small font-monospace text-light">${escapeHtml(f.dep_time || '-')}</div>
                                </div>
                                <div class="text-center text-primary">
                                    <i class="fa-solid fa-plane"></i>
                                </div>
                                <div class="text-end">
                                    <div class="flight-iata text-yellow">${escapeHtml(f.arr_airport || '---')}</div>
                                    <div class="small text-secondary">${escapeHtml(f.arr_terminal || '')}</div>
                                    <div class="small font-monospace text-light">${escapeHtml(f.arr_time || '-')}</div>
                                </div>
                            </div>

                            <div class="d-flex flex-wrap gap-2 small">
                                ${f.pnr_code ? `
                                    <span class="badge badge-info-subtle copy-chip font-monospace" onclick="copyText(${escapeHtml(JSON.stringify(f.pnr_code))}, 'PNR 訂位代號')" title="點擊複製 PNR">
                                        PNR: ${escapeHtml(f.pnr_code)} <i class="fa-regular fa-copy ms-1"></i>
                                    </span>
                                ` : ''}
                                ${f.seat_no ? `<span class="badge badge-secondary-subtle font-monospace">座位 ${escapeHtml(f.seat_no)}</span>` : ''}
                                ${f.checked_baggage ? `<span class="badge badge-gray-subtle">託運 ${escapeHtml(f.checked_baggage)}kg</span>` : ''}
                            </div>
                        </div>

                        <div class="d-flex justify-content-between align-items-center pt-2 border-top border-primary">
                            <span class="small text-secondary text-truncate" style="max-width: 65%;">${escapeHtml(tripDisplay)}</span>
                            <div class="d-flex gap-1">
                                <button class="btn btn-sm btn-outline-primary" onclick="openEditFlightModal(${escapeHtml(JSON.stringify(f.flight_id))})"><i class="fa-solid fa-pen"></i></button>
                                <button class="btn btn-sm btn-outline-danger" onclick="deleteFlightItem(${escapeHtml(JSON.stringify(f.flight_id))})"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `);
    });
}

function renderFlightsTable(list) {
    const formatted = list.map(f => ({
        flight: `
            <div>
                <div>${UIBadges.my.flightType(f.flight_type)} <strong class="text-white font-monospace">${escapeHtml(f.flight_no || '-')}</strong></div>
                <div class="small text-secondary">${escapeHtml(f.airline_name || '')} · ${escapeHtml(EntityResolver.trip(f.trip_id, appState.trips, 1))}</div>
            </div>
        `,
        passenger: `<span class="fw-bold text-light">${escapeHtml(f.passenger_name || '-')}</span>`,
        route: `<span class="font-monospace text-cyan">${escapeHtml(f.dep_airport || '-')}</span> <i class="fa-solid fa-arrow-right mx-1 text-secondary"></i> <span class="font-monospace text-yellow">${escapeHtml(f.arr_airport || '-')}</span>`,
        times: `
            <div class="small font-monospace">
                <div>起：${escapeHtml(f.dep_time || '-')}</div>
                <div class="text-secondary">抵：${escapeHtml(f.arr_time || '-')}</div>
            </div>
        `,
        pnr: `
            <div class="small font-monospace">
                <div>${f.pnr_code ? `<a href="javascript:void(0)" class="text-info text-decoration-none" onclick="copyText(${escapeHtml(JSON.stringify(f.pnr_code))}, 'PNR')">${escapeHtml(f.pnr_code)} <i class="fa-regular fa-copy"></i></a>` : '-'}</div>
                <div class="text-secondary">座位：${escapeHtml(f.seat_no || '-')}</div>
            </div>
        `,
        bag_price: `
            <div class="small">
                <div>託運 ${escapeHtml(f.checked_baggage || '-')}kg / 手提 ${escapeHtml(f.carryon_baggage || '-')}kg</div>
                <div class="text-warning font-monospace">${f.ticket_price ? formatCurrency(f.ticket_price, 'TWD') : '-'}</div>
            </div>
        `,
        actions: `
            <div class="d-flex gap-1 justify-content-center">
                <button class="btn btn-sm btn-outline-primary" onclick="openEditFlightModal(${escapeHtml(JSON.stringify(f.flight_id))})"><i class="fa-solid fa-pen"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteFlightItem(${escapeHtml(JSON.stringify(f.flight_id))})"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    }));

    if (dataTableFlights) {
        dataTableFlights.clear();
        dataTableFlights.rows.add(formatted);
        dataTableFlights.draw();
    } else {
        dataTableFlights = $('#tableFlights').DataTable({
            data: formatted,
            order: [[3, 'desc']],
            pageLength: 10,
            columns: [
                { data: 'flight' },
                { data: 'passenger', className: 'text-center' },
                { data: 'route', className: 'text-center' },
                { data: 'times' },
                { data: 'pnr', className: 'text-center' },
                { data: 'bag_price' },
                { data: 'actions', className: 'text-center', orderable: false }
            ]
        });
    }
}

function renderTransitsTable(list) {
    const formatted = list.map(t => {
        const rawNavUrl = (t.latitude && t.longitude)
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.latitude + ',' + t.longitude)}`
            : (t.full_address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(t.full_address)}` : '');
        const navUrl = sanitizeUrl(rawNavUrl, '');

        return {
            trip: `<span class="small text-secondary">${escapeHtml(EntityResolver.trip(t.trip_id, appState.trips, 1))}</span>`,
            point: `
                <div>
                    <span class="badge badge-primary-subtle me-1">${escapeHtml(t.point_type || '交通')}</span>
                    ${t.is_favorite === 'Y' ? '<i class="fa-solid fa-star text-warning" title="常用點"></i>' : ''}
                    <div class="fw-bold text-white mt-1">${escapeHtml(t.point_name)}</div>
                </div>
            `,
            grab: t.grab_keyword
                ? `<button class="btn btn-xs btn-outline-success rounded-pill py-0 px-2" onclick="copyText(${escapeHtml(JSON.stringify(t.grab_keyword))}, 'Grab 關鍵字')"><i class="fa-regular fa-copy me-1"></i>${escapeHtml(t.grab_keyword)}</button>`
                : '-',
            address: `
                <div class="small cell-wrap">
                    <div class="text-secondary">${escapeHtml(t.full_address || '-')}</div>
                    ${t.route_guide ? `<div class="text-info">${escapeHtml(t.route_guide)}</div>` : ''}
                    ${navUrl ? `<a href="${escapeHtml(navUrl)}" target="_blank" rel="noopener noreferrer" class="small text-cyan text-decoration-none"><i class="fa-solid fa-location-arrow me-1"></i>Google Maps</a>` : ''}
                </div>
            `,
            fare: `
                <div class="small font-monospace">
                    <div class="text-yellow">${formatCurrency(t.estimated_fare, 'MYR')}</div>
                    <div class="text-secondary">${t.estimated_mins ? `約 ${t.estimated_mins} 分` : '-'}</div>
                </div>
            `,
            memo: `
                <div class="small text-secondary cell-wrap">
                    ${t.tng_memo ? `<div><i class="fa-solid fa-credit-card text-info me-1"></i>${escapeHtml(t.tng_memo)}</div>` : ''}
                    ${t.memo ? `<div>${escapeHtml(t.memo)}</div>` : ''}
                </div>
            `,
            actions: `
                <div class="d-flex gap-1 justify-content-center">
                    <button class="btn btn-sm btn-outline-primary" onclick="openEditTransitModal(${escapeHtml(JSON.stringify(t.transit_id))})"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteTransitItem(${escapeHtml(JSON.stringify(t.transit_id))})"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            `
        };
    });

    if (dataTableTransits) {
        dataTableTransits.clear();
        dataTableTransits.rows.add(formatted);
        dataTableTransits.draw();
    } else {
        dataTableTransits = $('#tableTransits').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[1, 'asc']],
            pageLength: 10,
            columns: [
                { data: 'trip', width: '130px' },
                { data: 'point', width: '140px' },
                { data: 'grab', width: '150px' },
                { data: 'address', width: '260px' },
                { data: 'fare', className: 'text-center', width: '110px' },
                { data: 'memo', width: '220px' },
                { data: 'actions', className: 'text-center', width: '110px', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. 航班機票 CRUD (表 803 Index 0 ~ 23)
// ==========================================================================
function generateFlightId() {
    const clean = AppDate.toClean8();
    const prefix = `FLT-${clean}-`;
    const count = appState.flights.filter(f => f.flight_id && f.flight_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

function openAddFlightModal() {
    $('#modalFlightModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增航班機票');
    $('#fltFormMode').val('add');
    $('#formFlight')[0].reset();
    $('#fltId').val('');
    if (appState.tripFilter !== 'ALL') $('#fltTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#fltTripId').val(appState.trips[0].trip_id);
    $('#fltType').val('去程');
    $('#fltCreatedBy').val('');
    $('#fltCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalFlight')).show();
}

function openEditFlightModal(flightId) {
    const f = appState.flights.find(item => item.flight_id === flightId);
    if (!f) return;

    $('#modalFlightModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯航班機票');
    $('#fltFormMode').val('edit');
    $('#fltId').val(f.flight_id);
    $('#fltTripId').val(f.trip_id);
    $('#fltPassenger').val(f.passenger_name);
    $('#fltType').val(f.flight_type || '去程');
    $('#fltAirlineName').val(f.airline_name);
    $('#fltAirlineIata').val(f.airline_iata);
    $('#fltFlightNo').val(f.flight_no);
    $('#fltPnr').val(f.pnr_code);
    $('#fltTicketNo').val(f.ticket_no);
    $('#fltDepAirport').val(f.dep_airport);
    $('#fltDepTerminal').val(f.dep_terminal);
    $('#fltDepTime').val(f.dep_time);
    $('#fltArrAirport').val(f.arr_airport);
    $('#fltArrTerminal').val(f.arr_terminal);
    $('#fltArrTime').val(f.arr_time);
    $('#fltSeat').val(f.seat_no);
    $('#fltCheckedBag').val(f.checked_baggage);
    $('#fltCarryBag').val(f.carryon_baggage);
    $('#fltPrice').val(f.ticket_price || '');
    $('#fltRemarks').val(f.remarks);
    $('#fltCreatedBy').val(f.created_by);
    $('#fltCreatedAt').val(f.created_at);

    new bootstrap.Modal(document.getElementById('modalFlight')).show();
}

async function saveFlightItem() {
    const mode = $('#fltFormMode').val();
    const tripId = $('#fltTripId').val();
    const passenger = $('#fltPassenger').val().trim();
    const flightNo = $('#fltFlightNo').val().trim().toUpperCase();

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!passenger) { AppToast.warning('請輸入搭乘人員姓名'); $('#fltPassenger').focus(); return; }
    if (!flightNo) { AppToast.warning('請輸入班機編號'); $('#fltFlightNo').focus(); return; }

    const flightId = mode === 'edit' ? $('#fltId').val().trim() : generateFlightId();
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.flights.find(f => f.flight_id === flightId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;
    const priceVal = $('#fltPrice').val().trim();

    const rowDataArray = [
        flightId,                                                       // Col 0
        tripId,                                                         // Col 1
        passenger,                                                      // Col 2
        $('#fltType').val() || '去程',                                  // Col 3
        $('#fltAirlineName').val().trim(),                              // Col 4
        $('#fltAirlineIata').val().trim().toUpperCase(),                // Col 5
        flightNo,                                                       // Col 6
        $('#fltPnr').val().trim().toUpperCase(),                        // Col 7
        $('#fltTicketNo').val().trim(),                                 // Col 8
        $('#fltDepAirport').val().trim().toUpperCase(),                 // Col 9
        $('#fltDepTerminal').val().trim(),                              // Col 10
        $('#fltDepTime').val().trim(),                                  // Col 11
        $('#fltArrAirport').val().trim().toUpperCase(),                 // Col 12
        $('#fltArrTerminal').val().trim(),                              // Col 13
        $('#fltArrTime').val().trim(),                                  // Col 14
        $('#fltSeat').val().trim().toUpperCase(),                       // Col 15
        $('#fltCheckedBag').val().trim(),                               // Col 16
        $('#fltCarryBag').val().trim(),                                 // Col 17
        priceVal,                                                       // Col 18
        $('#fltRemarks').val().trim(),                                  // Col 19
        createdBy,                                                      // Col 20
        createdAt,                                                      // Col 21
        currentUser,                                                    // Col 22
        nowStr                                                          // Col 23
    ];

    const updatedObj = {
        flight_id: flightId, trip_id: tripId, passenger_name: passenger,
        flight_type: rowDataArray[3], airline_name: rowDataArray[4], airline_iata: rowDataArray[5],
        flight_no: flightNo, pnr_code: rowDataArray[7], ticket_no: rowDataArray[8],
        dep_airport: rowDataArray[9], dep_terminal: rowDataArray[10], dep_time: rowDataArray[11],
        arr_airport: rowDataArray[12], arr_terminal: rowDataArray[13], arr_time: rowDataArray[14],
        seat_no: rowDataArray[15], checked_baggage: rowDataArray[16], carryon_baggage: rowDataArray[17],
        ticket_price: parseFloat(priceVal) || 0, remarks: rowDataArray[19],
        created_by: createdBy, created_at: createdAt, updated_by: currentUser, updated_at: nowStr
    };

    const $btn = $('#btnSaveFlight');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.FLIGHTS, flightId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.flights.unshift(updatedObj);
            AppToast.success('已新增航班機票');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.FLIGHTS, flightId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.flights.findIndex(f => f.flight_id === flightId);
            if (idx !== -1) appState.flights[idx] = updatedObj;
            AppToast.success('已更新航班機票');
        }
        bootstrap.Modal.getInstance(document.getElementById('modalFlight')).hide();
        populateDropdowns();
        refreshView();
    } catch (err) {
        console.error('儲存航班失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存航班');
    }
}

async function deleteFlightItem(flightId) {
    const f = appState.flights.find(item => item.flight_id === flightId);
    if (!f) return;
    const confirmed = await AppDialog.confirm(`確定要刪除航班「${escapeHtml(f.flight_no)} - ${escapeHtml(f.passenger_name)}」（${escapeHtml(f.flight_id)}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.FLIGHTS, flightId, GAS_DEPLOY_ID.MY);
        appState.flights = appState.flights.filter(item => item.flight_id !== flightId);
        populateDropdowns();
        refreshView();
        AppToast.success('已刪除航班機票');
    } catch (err) {
        console.warn('[MY] 刪除航班失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

// ==========================================================================
// 8. 當地交通路線 CRUD (表 809 Index 0 ~ 19)
// ==========================================================================
function generateTransitId() {
    const clean = AppDate.toClean8();
    const prefix = `TRN-${clean}-`;
    const count = appState.transits.filter(t => t.transit_id && t.transit_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

function openAddTransitModal() {
    $('#modalTransitModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增當地交通路線');
    $('#trnFormMode').val('add');
    $('#formTransit')[0].reset();
    $('#trnId').val('');
    if (appState.tripFilter !== 'ALL') $('#trnTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#trnTripId').val(appState.trips[0].trip_id);
    $('#trnPointType').val('Grab常用點');
    $('#trnIsFav').prop('checked', false);
    $('#trnCreatedBy').val('');
    $('#trnCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalTransit')).show();
}

function openEditTransitModal(transitId) {
    const t = appState.transits.find(item => item.transit_id === transitId);
    if (!t) return;

    $('#modalTransitModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯當地交通路線');
    $('#trnFormMode').val('edit');
    $('#trnId').val(t.transit_id);
    $('#trnTripId').val(t.trip_id);
    $('#trnPointType').val(t.point_type || 'Grab常用點');
    $('#trnPointName').val(t.point_name);
    $('#trnGrabKeyword').val(t.grab_keyword);
    $('#trnAddress').val(t.full_address);
    $('#trnLat').val(t.latitude);
    $('#trnLng').val(t.longitude);
    $('#trnRouteGuide').val(t.route_guide);
    $('#trnFareMyr').val(t.estimated_fare || '');
    $('#trnDurationMin').val(t.estimated_mins || '');
    $('#trnTngMemo').val(t.tng_memo);
    $('#trnRentalRef').val(t.rental_ref);
    $('#trnRentalVendor').val(t.rental_vendor);
    $('#trnIsFav').prop('checked', t.is_favorite === 'Y');
    $('#trnMemo').val(t.memo);
    $('#trnCreatedBy').val(t.created_by);
    $('#trnCreatedAt').val(t.created_at);

    new bootstrap.Modal(document.getElementById('modalTransit')).show();
}

async function saveTransitItem() {
    const mode = $('#trnFormMode').val();
    const tripId = $('#trnTripId').val();
    const pointName = $('#trnPointName').val().trim();

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!pointName) { AppToast.warning('請輸入常用點位名稱'); $('#trnPointName').focus(); return; }

    const transitId = mode === 'edit' ? $('#trnId').val().trim() : generateTransitId();
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.transits.find(t => t.transit_id === transitId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const fareStr = $('#trnFareMyr').val().trim();
    const minsStr = $('#trnDurationMin').val().trim();

    const rowDataArray = [
        transitId,                                          // Col 0
        tripId,                                             // Col 1
        $('#trnPointType').val() || '其他',                 // Col 2
        pointName,                                          // Col 3
        $('#trnGrabKeyword').val().trim(),                  // Col 4
        $('#trnAddress').val().trim(),                      // Col 5
        $('#trnLat').val().trim(),                          // Col 6
        $('#trnLng').val().trim(),                          // Col 7
        $('#trnRouteGuide').val().trim(),                   // Col 8
        fareStr,                                            // Col 9
        minsStr,                                            // Col 10
        $('#trnTngMemo').val().trim(),                      // Col 11
        $('#trnRentalRef').val().trim(),                    // Col 12
        $('#trnRentalVendor').val().trim(),                 // Col 13
        $('#trnIsFav').is(':checked') ? 'Y' : 'N',          // Col 14
        $('#trnMemo').val().trim(),                         // Col 15
        createdBy,                                          // Col 16
        createdAt,                                          // Col 17
        currentUser,                                        // Col 18
        nowStr                                              // Col 19
    ];

    const updatedObj = {
        transit_id: transitId, trip_id: tripId, point_type: rowDataArray[2],
        point_name: pointName, grab_keyword: rowDataArray[4], full_address: rowDataArray[5],
        latitude: rowDataArray[6], longitude: rowDataArray[7], route_guide: rowDataArray[8],
        estimated_fare: parseFloat(fareStr) || 0, estimated_mins: parseInt(minsStr, 10) || 0,
        tng_memo: rowDataArray[11], rental_ref: rowDataArray[12], rental_vendor: rowDataArray[13],
        is_favorite: rowDataArray[14], memo: rowDataArray[15],
        created_by: createdBy, created_at: createdAt, updated_by: currentUser, updated_at: nowStr
    };

    const $btn = $('#btnSaveTransit');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.TRANSITS, transitId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.transits.unshift(updatedObj);
            AppToast.success('已新增交通路線');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.TRANSITS, transitId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.transits.findIndex(t => t.transit_id === transitId);
            if (idx !== -1) appState.transits[idx] = updatedObj;
            AppToast.success('已更新交通路線');
        }
        bootstrap.Modal.getInstance(document.getElementById('modalTransit')).hide();
        refreshView();
    } catch (err) {
        console.error('儲存交通路線失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存路線');
    }
}

async function deleteTransitItem(transitId) {
    const t = appState.transits.find(item => item.transit_id === transitId);
    if (!t) return;
    const confirmed = await AppDialog.confirm(`確定要刪除交通路線「${escapeHtml(t.point_name)}」（${escapeHtml(t.transit_id)}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.TRANSITS, transitId, GAS_DEPLOY_ID.MY);
        appState.transits = appState.transits.filter(item => item.transit_id !== transitId);
        refreshView();
        AppToast.success('已刪除交通路線');
    } catch (err) {
        console.warn('[MY] 刪除交通路線失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

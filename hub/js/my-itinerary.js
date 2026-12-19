// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 805: 行程排程 my_itineraries)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY,
    ORG: APP_CONFIG.SHEETS.ORG,
    CRM: APP_CONFIG.SHEETS.CRM,
    PSN: APP_CONFIG.SHEETS.PSN
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    ITINERARIES: APP_CONFIG.SHEET_NAMES.MY.ITINERARIES,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    itineraries: [],
    trips: [],
    partners: [],
    customers: [],
    persons: [],
    tripFilter: 'ALL',
    dateFilter: 'ALL',
    typeFilter: 'ALL',
    statusFilter: 'ALL',
    searchKeyword: '',
    viewMode: 'timeline'
};

let dataTableItinerary = null;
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
        appState.dateFilter = 'ALL';
        refreshView();
    });

    $('#filterType').on('change', function () {
        appState.typeFilter = $(this).val();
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

    $('#btnViewTimeline').on('click', () => switchViewMode('timeline'));
    $('#btnViewTable').on('click', () => switchViewMode('table'));
}

function switchViewMode(mode) {
    appState.viewMode = mode;
    if (mode === 'timeline') {
        $('#btnViewTimeline').addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#itineraryTimelineContainer').removeClass('d-none');
        $('#itineraryTableContainer').addClass('d-none');
    } else {
        $('#btnViewTable').addClass('active');
        $('#btnViewTimeline').removeClass('active');
        $('#itineraryTimelineContainer').addClass('d-none');
        $('#itineraryTableContainer').removeClass('d-none');
        if (dataTableItinerary) dataTableItinerary.columns.adjust();
    }
}

// ==========================================================================
// 4. 跨模組資料讀取與 0-Based 解析 (表 805 共 21 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步行程與夥伴客戶資料...', '載入中...');

    try {
        const [rawItineraries, rawTrips, rawPartners, rawCustomers, rawPersons] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.ITINERARIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS)
        ]);

        appState.trips = (rawTrips || []).map(r => ({
            trip_id: getVal(r, 0, ''),
            trip_code: getVal(r, 1, ''),
            trip_name: getVal(r, 2, ''),
            start_date: getVal(r, 5, '')
        })).filter(t => t.trip_id !== '').sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));

        appState.persons = (rawPersons || []).map(r => ({
            person_id: getVal(r, 0),
            name_zh: getVal(r, 1),
            name_en: getVal(r, 2),
            preferred_name: getVal(r, 3),
            display_name: getVal(r, 4)
        })).filter(p => p.person_id !== '');

        appState.partners = (rawPartners || []).map(r => ({
            partner_id: getVal(r, 0),
            person_id: getVal(r, 1),
            member_no: getVal(r, 2)
        })).filter(p => p.partner_id !== '');

        appState.customers = (rawCustomers || []).map(r => ({
            customer_id: getVal(r, 0),
            person_id: getVal(r, 1)
        })).filter(c => c.customer_id !== '');

        appState.itineraries = parseItinerariesTable(rawItineraries || []);

        populateDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.itineraries.length} 筆行程排程`);
    } catch (err) {
        console.error('行程排程讀取失敗:', err);
        appState.itineraries = [];
        refreshView();
        AppToast.error(`試算表讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseItinerariesTable(rows) {
    return rows
        .map(r => ({
            schedule_id:      getVal(r, 0, ''),
            trip_id:          getVal(r, 1, ''),
            itinerary_date:   getVal(r, 2, ''),
            start_time:       getVal(r, 3, ''),
            end_time:         getVal(r, 4, ''),
            schedule_type:    getVal(r, 5, '陌生開發'),
            subject:          getVal(r, 6, ''),
            location_name:    getVal(r, 7, ''),
            location_address: getVal(r, 8, ''),
            partner_id:       getVal(r, 9, ''),
            customer_id:      getVal(r, 10, ''),
            attendees:        getVal(r, 11, ''),
            transit_method:   getVal(r, 12, ''),
            estimated_fare:   parseFloat(getVal(r, 13, '0').replace(/,/g, '')) || 0,
            agenda:           getVal(r, 14, ''),
            status:           getVal(r, 15, '未開始'),
            memo:             getVal(r, 16, ''),
            created_by:       getVal(r, 17, ''),
            created_at:       getVal(r, 18, ''),
            updated_by:       getVal(r, 19, ''),
            updated_at:       getVal(r, 20, '')
        }))
        .filter(s => s.schedule_id !== '')
        .sort((a, b) => {
            const dCmp = (a.itinerary_date || '').localeCompare(b.itinerary_date || '');
            if (dCmp !== 0) return dCmp;
            return (a.start_time || '').localeCompare(b.start_time || '');
        });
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
        $filterTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
        $modalTrip.append(`<option value="${escapeHtml(t.trip_id)}">${escapeHtml(label)}</option>`);
    });

    if (appState.tripFilter !== 'ALL') {
        const exists = appState.trips.some(t => t.trip_id === appState.tripFilter);
        if (exists) $filterTrip.val(appState.tripFilter);
        else appState.tripFilter = 'ALL';
    }

    const $partner = $('#fieldPartnerId');
    $partner.html('<option value="">（無關聯夥伴）</option>');
    appState.partners.forEach(p => {
        $partner.append(`<option value="${escapeHtml(p.partner_id)}">${escapeHtml(EntityResolver.partner(p, appState.partners, appState.persons, 2))}</option>`);
    });

    const $customer = $('#fieldCustomerId');
    $customer.html('<option value="">（無關聯客戶）</option>');
    appState.customers.forEach(c => {
        $customer.append(`<option value="${escapeHtml(c.customer_id)}">${escapeHtml(EntityResolver.customer(c, appState.customers, appState.persons, 2))}</option>`);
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

function getBaseFiltered() {
    return appState.itineraries.filter(s => {
        if (appState.tripFilter !== 'ALL' && s.trip_id !== appState.tripFilter) return false;
        if (appState.typeFilter !== 'ALL' && s.schedule_type !== appState.typeFilter) return false;
        if (appState.statusFilter !== 'ALL' && s.status !== appState.statusFilter) return false;
        if (appState.searchKeyword) {
            const haystack = [
                s.schedule_id, s.subject, s.location_name, s.location_address,
                s.attendees, s.agenda, s.memo
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function getFilteredSchedules() {
    const base = getBaseFiltered();
    if (appState.dateFilter === 'ALL') return base;
    return base.filter(s => normalizeDateForInput(s.itinerary_date) === appState.dateFilter);
}

function generateScheduleId(dateStr) {
    const clean = normalizeDateForInput(dateStr).replace(/-/g, '') || AppDate.toClean8();
    const prefix = `SCH-${clean}-`;
    const count = appState.itineraries.filter(s => s.schedule_id && s.schedule_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染 (HUD + Date Scrubber + 時間軸 + DataTables)
// ==========================================================================
function refreshView() {
    const baseList = getBaseFiltered();
    renderDateScrubber(baseList);

    const filtered = getFilteredSchedules();
    renderHudStats(filtered);
    renderTimeline(filtered);
    renderDataTable(filtered);
}

function renderDateScrubber(baseList) {
    const $scrubber = $('#dateScrubber');
    $scrubber.empty();

    const dateSet = new Set();
    baseList.forEach(s => {
        const d = normalizeDateForInput(s.itinerary_date);
        if (d) dateSet.add(d);
    });

    $scrubber.append(`
        <div class="date-pill ${appState.dateFilter === 'ALL' ? 'active' : ''}" onclick="selectDateFilter('ALL')">
            <div class="small">全部日期</div>
            <div class="fw-bold">${baseList.length} 筆</div>
        </div>
    `);

    Array.from(dateSet).sort().forEach(d => {
        const count = baseList.filter(s => normalizeDateForInput(s.itinerary_date) === d).length;
        $scrubber.append(`
            <div class="date-pill ${appState.dateFilter === d ? 'active' : ''}" onclick="selectDateFilter(${escapeHtml(JSON.stringify(d))})">
                <div class="small font-monospace">${escapeHtml(d.slice(5))}</div>
                <div class="fw-bold">${count} 筆</div>
            </div>
        `);
    });
}

function selectDateFilter(d) {
    appState.dateFilter = d;
    refreshView();
}

function renderHudStats(list) {
    const total = list.length;
    const pending = list.filter(s => s.status === '未開始' || s.status === '已排定' || s.status === '進行中').length;
    const done = list.filter(s => s.status === '已完成').length;
    const partnerCount = list.filter(s => s.partner_id).length;
    const customerCount = list.filter(s => s.customer_id).length;
    const estFare = list.reduce((sum, s) => sum + (s.estimated_fare || 0), 0);

    $('#hudTotalSchedules').text(total);
    $('#hudPendingSchedules').text(pending);
    $('#hudDoneSchedules').text(done);
    $('#hudPartnerCount').text(partnerCount);
    $('#hudCustomerCount').text(customerCount);
    $('#hudEstFare').text(formatCurrency(estFare, 'MYR'));
}

function renderTimeline(list) {
    const $container = $('#itineraryTimelineContainer');
    $container.empty();

    if (list.length === 0) {
        $container.html(`
            <div class="glass-panel p-5 text-center text-secondary">
                <i class="fa-solid fa-calendar-xmark fa-2x mb-2 opacity-50"></i>
                <div>目前沒有符合篩選條件的行程排程</div>
            </div>
        `);
        return;
    }

    const grouped = {};
    list.forEach(s => {
        const d = formatDateDisplay(s.itinerary_date);
        if (!grouped[d]) grouped[d] = [];
        grouped[d].push(s);
    });

    Object.keys(grouped).sort().forEach(dateKey => {
        const items = grouped[dateKey];
        const cardsHtml = items.map(s => {
            const partnerName = s.partner_id ? EntityResolver.partner(s.partner_id, appState.partners, appState.persons, 1) : '';
            const customerName = s.customer_id ? EntityResolver.customer(s.customer_id, appState.customers, appState.persons, 1) : '';
            const noteUrl = `my-notes.html?trip_id=${encodeURIComponent(s.trip_id)}&schedule_id=${encodeURIComponent(s.schedule_id)}`;

            return `
                <div class="card mb-2">
                    <div class="card-body py-3">
                        <div class="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-2">
                            <div class="d-flex align-items-center gap-2 flex-wrap">
                                <span class="badge badge-cyan-subtle font-monospace">
                                    ${escapeHtml(s.start_time || '--:--')}${s.end_time ? ` ～ ${escapeHtml(s.end_time)}` : ''}
                                </span>
                                <span class="badge badge-primary-subtle">${escapeHtml(s.schedule_type || '行程')}</span>
                                ${UIBadges.my.scheduleStatus(s.status)}
                            </div>
                            <div class="d-flex gap-1">
                                <a href="${escapeHtml(noteUrl)}" class="btn btn-sm btn-outline-info" title="填寫考察筆記">
                                    <i class="fa-solid fa-clipboard me-1"></i>筆記
                                </a>
                                <button class="btn btn-sm btn-outline-primary" onclick="openEditScheduleModal(${escapeHtml(JSON.stringify(s.schedule_id))})"><i class="fa-solid fa-pen"></i></button>
                                <button class="btn btn-sm btn-outline-danger" onclick="deleteScheduleItem(${escapeHtml(JSON.stringify(s.schedule_id))})"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>

                        <h6 class="fw-bold text-white mb-1">${escapeHtml(s.subject)}</h6>
                        <div class="small text-secondary mb-1">
                            <i class="fa-solid fa-location-dot text-accent me-1"></i>${escapeHtml(s.location_name || '-')}
                            ${s.location_address ? `<span class="ms-2 opacity-75">(${escapeHtml(s.location_address)})</span>` : ''}
                        </div>

                        <div class="d-flex flex-wrap gap-3 small text-secondary">
                            ${partnerName ? `<span><i class="fa-solid fa-handshake text-warning me-1"></i>夥伴：${escapeHtml(partnerName)}</span>` : ''}
                            ${customerName ? `<span><i class="fa-solid fa-user-tie text-cyan me-1"></i>客戶：${escapeHtml(customerName)}</span>` : ''}
                            ${s.attendees ? `<span><i class="fa-solid fa-users me-1"></i>${escapeHtml(s.attendees)}</span>` : ''}
                            ${s.transit_method ? `<span><i class="fa-solid fa-taxi text-yellow me-1"></i>${escapeHtml(s.transit_method)}${s.estimated_fare ? ` (${formatCurrency(s.estimated_fare, 'MYR')})` : ''}</span>` : ''}
                        </div>
                        ${s.agenda ? `<div class="small text-light opacity-75 mt-2">${escapeHtml(s.agenda)}</div>` : ''}
                    </div>
                </div>
            `;
        }).join('');

        $container.append(`
            <div class="mb-4">
                <h6 class="fw-bold text-primary font-monospace mb-2">
                    <i class="fa-solid fa-calendar-day me-1"></i>${escapeHtml(dateKey)} (${items.length} 項)
                </h6>
                <div class="timeline-day-group">${cardsHtml}</div>
            </div>
        `);
    });
}

function renderDataTable(list) {
    const formatted = list.map(s => {
        const partnerName = s.partner_id ? EntityResolver.partner(s.partner_id, appState.partners, appState.persons, 1) : '';
        const customerName = s.customer_id ? EntityResolver.customer(s.customer_id, appState.customers, appState.persons, 1) : '';

        return {
            datetime: `
                <div class="small font-monospace">
                    <div class="text-white">${escapeHtml(formatDateDisplay(s.itinerary_date))}</div>
                    <div class="text-cyan">${escapeHtml(s.start_time || '--:--')}${s.end_time ? `～${escapeHtml(s.end_time)}` : ''}</div>
                </div>
            `,
            subject: `
                <div class="cell-wrap">
                    <span class="badge badge-primary-subtle me-1">${escapeHtml(s.schedule_type)}</span>
                    <strong class="text-white">${escapeHtml(s.subject)}</strong>
                    <div class="small text-secondary">${escapeHtml(EntityResolver.trip(s.trip_id, appState.trips, 1))}</div>
                </div>
            `,
            location: `<div class="cell-wrap"><div class="small">${escapeHtml(s.location_name || '-')}</div><div class="small text-secondary">${escapeHtml(s.location_address || '')}</div></div>`,
            targets: `
                <div class="small">
                    ${partnerName ? `<div>夥伴：${escapeHtml(partnerName)}</div>` : ''}
                    ${customerName ? `<div>客戶：${escapeHtml(customerName)}</div>` : ''}
                    ${!partnerName && !customerName ? escapeHtml(s.attendees || '-') : ''}
                </div>
            `,
            transit: `<div class="small">${escapeHtml(s.transit_method || '-')}<div class="text-yellow font-monospace">${s.estimated_fare ? formatCurrency(s.estimated_fare, 'MYR') : ''}</div></div>`,
            status: UIBadges.my.scheduleStatus(s.status),
            actions: `
                <div class="d-flex gap-1 justify-content-center">
                    <a href="my-notes.html?trip_id=${encodeURIComponent(s.trip_id)}&schedule_id=${encodeURIComponent(s.schedule_id)}" class="btn btn-sm btn-outline-info" title="考察筆記"><i class="fa-solid fa-clipboard"></i></a>
                    <button class="btn btn-sm btn-outline-primary" onclick="openEditScheduleModal(${escapeHtml(JSON.stringify(s.schedule_id))})"><i class="fa-solid fa-pen"></i></button>
                    <button class="btn btn-sm btn-outline-danger" onclick="deleteScheduleItem(${escapeHtml(JSON.stringify(s.schedule_id))})"><i class="fa-solid fa-trash-can"></i></button>
                </div>
            `
        };
    });

    if (dataTableItinerary) {
        dataTableItinerary.clear();
        dataTableItinerary.rows.add(formatted);
        dataTableItinerary.draw();
    } else {
        dataTableItinerary = $('#tableItinerary').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[0, 'asc']],
            pageLength: 15,
            columns: [
                { data: 'datetime', width: '130px' },
                { data: 'subject', width: '230px' },
                { data: 'location', width: '220px' },
                { data: 'targets', width: '150px' },
                { data: 'transit', width: '140px' },
                { data: 'status', className: 'text-center', width: '100px' },
                { data: 'actions', className: 'text-center', width: '140px', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. Modal CRUD (嚴格對齊表 805 Index 0 ~ 20)
// ==========================================================================
function openAddScheduleModal() {
    $('#modalScheduleModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增行程排程');
    $('#formMode').val('add');
    $('#formSchedule')[0].reset();
    $('#fieldScheduleId').val('');
    if (appState.tripFilter !== 'ALL') $('#fieldTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#fieldTripId').val(appState.trips[0].trip_id);
    if (appState.dateFilter !== 'ALL') $('#fieldDate').val(appState.dateFilter);
    $('#fieldType').val('陌生開發');
    $('#fieldTransitMethod').val('Grab');
    $('#fieldStatus').val('未開始');
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalSchedule')).show();
}

function openEditScheduleModal(scheduleId) {
    const s = appState.itineraries.find(item => item.schedule_id === scheduleId);
    if (!s) return;

    $('#modalScheduleModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯行程排程');
    $('#formMode').val('edit');
    $('#fieldScheduleId').val(s.schedule_id);
    $('#fieldTripId').val(s.trip_id);
    $('#fieldDate').val(normalizeDateForInput(s.itinerary_date));
    $('#fieldStartTime').val(s.start_time);
    $('#fieldEndTime').val(s.end_time);
    $('#fieldType').val(s.schedule_type || '陌生開發');
    $('#fieldSubject').val(s.subject);
    $('#fieldLocationName').val(s.location_name);
    $('#fieldLocationAddr').val(s.location_address);
    $('#fieldPartnerId').val(s.partner_id);
    $('#fieldCustomerId').val(s.customer_id);
    $('#fieldAttendees').val(s.attendees);
    $('#fieldTransitMethod').val(s.transit_method || 'Grab');
    $('#fieldEstFare').val(s.estimated_fare || '');
    $('#fieldAgenda').val(s.agenda);
    $('#fieldStatus').val(s.status || '未開始');
    $('#fieldMemo').val(s.memo);
    $('#fieldCreatedBy').val(s.created_by);
    $('#fieldCreatedAt').val(s.created_at);

    new bootstrap.Modal(document.getElementById('modalSchedule')).show();
}

async function saveScheduleItem() {
    const mode = $('#formMode').val();
    const tripId = $('#fieldTripId').val();
    const dateVal = $('#fieldDate').val();
    const subject = $('#fieldSubject').val().trim();

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!dateVal) { AppToast.warning('請選擇行程執行日期'); return; }
    if (!subject) { AppToast.warning('請輸入行程主旨或會談主題'); $('#fieldSubject').focus(); return; }

    const scheduleId = mode === 'edit' ? $('#fieldScheduleId').val().trim() : generateScheduleId(dateVal);
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.itineraries.find(s => s.schedule_id === scheduleId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const dateFmt = formatDateDisplay(dateVal);
    const fareStr = $('#fieldEstFare').val().trim();

    const rowDataArray = [
        scheduleId,                                     // Col 0
        tripId,                                         // Col 1
        dateFmt,                                        // Col 2
        $('#fieldStartTime').val(),                     // Col 3
        $('#fieldEndTime').val(),                       // Col 4
        $('#fieldType').val() || '陌生開發',                // Col 5
        subject,                                        // Col 6
        $('#fieldLocationName').val().trim(),           // Col 7
        $('#fieldLocationAddr').val().trim(),           // Col 8
        $('#fieldPartnerId').val() || '',               // Col 9
        $('#fieldCustomerId').val() || '',              // Col 10
        $('#fieldAttendees').val().trim(),              // Col 11
        $('#fieldTransitMethod').val().trim(),          // Col 12
        fareStr,                                        // Col 13
        $('#fieldAgenda').val().trim(),                 // Col 14
        $('#fieldStatus').val() || '未開始',            // Col 15
        $('#fieldMemo').val().trim(),                   // Col 16
        createdBy,                                      // Col 17
        createdAt,                                      // Col 18
        currentUser,                                    // Col 19
        nowStr                                          // Col 20
    ];

    const updatedObj = {
        schedule_id: scheduleId, trip_id: tripId, itinerary_date: dateFmt,
        start_time: rowDataArray[3], end_time: rowDataArray[4], schedule_type: rowDataArray[5],
        subject: subject, location_name: rowDataArray[7], location_address: rowDataArray[8],
        partner_id: rowDataArray[9], customer_id: rowDataArray[10], attendees: rowDataArray[11],
        transit_method: rowDataArray[12], estimated_fare: parseFloat(fareStr) || 0,
        agenda: rowDataArray[14], status: rowDataArray[15], memo: rowDataArray[16],
        created_by: createdBy, created_at: createdAt, updated_by: currentUser, updated_at: nowStr
    };

    const $btn = $('#btnSaveSchedule');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.ITINERARIES, scheduleId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.itineraries.push(updatedObj);
            AppToast.success('已新增行程排程');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.ITINERARIES, scheduleId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.itineraries.findIndex(s => s.schedule_id === scheduleId);
            if (idx !== -1) appState.itineraries[idx] = updatedObj;
            AppToast.success('已更新行程排程');
        }
        bootstrap.Modal.getInstance(document.getElementById('modalSchedule')).hide();
        refreshView();
    } catch (err) {
        console.error('儲存行程失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存行程');
    }
}

async function deleteScheduleItem(scheduleId) {
    const s = appState.itineraries.find(item => item.schedule_id === scheduleId);
    if (!s) return;
    const confirmed = await AppDialog.confirm(`確定要刪除行程「${escapeHtml(s.subject)}」（${escapeHtml(s.schedule_id)}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.ITINERARIES, scheduleId, GAS_DEPLOY_ID.MY);
        appState.itineraries = appState.itineraries.filter(item => item.schedule_id !== scheduleId);
        refreshView();
        AppToast.success('已刪除行程排程');
    } catch (err) {
        console.warn('[MY] 刪除行程排程失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

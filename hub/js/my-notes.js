// ==========================================================================
// 1. Google 雲端試算表設定與常數定義 (表 808: 考察筆記 my_field_notes)
// ==========================================================================
const SPREADSHEET_ID = {
    MY: APP_CONFIG.SHEETS.MY,
    CRM: APP_CONFIG.SHEETS.CRM,
    PSN: APP_CONFIG.SHEETS.PSN
};

const GAS_DEPLOY_ID = {
    MY: APP_CONFIG.GAS.MY
};

const SHEET_NAMES = {
    FIELD_NOTES: APP_CONFIG.SHEET_NAMES.MY.FIELD_NOTES,
    TRIPS: APP_CONFIG.SHEET_NAMES.MY.TRIPS,
    ITINERARIES: APP_CONFIG.SHEET_NAMES.MY.ITINERARIES,
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS,
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    notes: [],
    trips: [],
    itineraries: [],
    customers: [],
    persons: [],
    tripFilter: 'ALL',
    qualityFilter: 'ALL',
    syncFilter: 'ALL',
    searchKeyword: '',
    viewMode: 'grid',
    presetScheduleId: ''
};

let dataTableNotes = null;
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
    const paramScheduleId = urlParams.get('schedule_id');
    if (paramTripId) appState.tripFilter = paramTripId;
    if (paramScheduleId) appState.presetScheduleId = paramScheduleId;

    bindUIEvents();
    await fetchGoogleSheetsData();
});

function bindUIEvents() {
    $('#filterTrip').on('change', function () {
        appState.tripFilter = $(this).val();
        refreshView();
    });

    $('#filterQuality').on('change', function () {
        appState.qualityFilter = $(this).val();
        refreshView();
    });

    $('#filterSyncCrm').on('change', function () {
        appState.syncFilter = $(this).val();
        refreshView();
    });

    $('#quickSearch').on('input', function () {
        appState.searchKeyword = $(this).val().trim().toLowerCase();
        refreshView();
    });

    $('#btnViewGrid').on('click', () => switchViewMode('grid'));
    $('#btnViewTable').on('click', () => switchViewMode('table'));
}

function switchViewMode(mode) {
    appState.viewMode = mode;
    if (mode === 'grid') {
        $('#btnViewGrid').addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#notesGridContainer').removeClass('d-none');
        $('#notesTableContainer').addClass('d-none');
    } else {
        $('#btnViewTable').addClass('active');
        $('#btnViewGrid').removeClass('active');
        $('#notesGridContainer').addClass('d-none');
        $('#notesTableContainer').removeClass('d-none');
        if (dataTableNotes) dataTableNotes.columns.adjust();
    }
}

// ==========================================================================
// 4. 資料讀取與 0-Based 解析 (表 808 共 21 欄)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取考察筆記與 CRM 資料...', '載入中...');

    try {
        const [rawNotes, rawTrips, rawItineraries, rawCustomers, rawPersons] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.FIELD_NOTES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.MY, SHEET_NAMES.ITINERARIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS)
        ]);

        appState.trips = (rawTrips || []).map(r => ({
            trip_id: getVal(r, 0, ''),
            trip_code: getVal(r, 1, ''),
            trip_name: getVal(r, 2, ''),
            start_date: getVal(r, 5, '')
        })).filter(t => t.trip_id !== '').sort((a, b) => (b.start_date || '').localeCompare(a.start_date || ''));

        appState.itineraries = (rawItineraries || []).map(r => ({
            schedule_id: getVal(r, 0, ''),
            trip_id: getVal(r, 1, ''),
            itinerary_date: getVal(r, 2, ''),
            subject: getVal(r, 6, '')
        })).filter(s => s.schedule_id !== '');

        appState.persons = (rawPersons || []).map(r => ({
            person_id: getVal(r, 0),
            name_zh: getVal(r, 1),
            name_en: getVal(r, 2),
            preferred_name: getVal(r, 3),
            display_name: getVal(r, 4)
        })).filter(p => p.person_id !== '');

        appState.customers = (rawCustomers || []).map(r => ({
            customer_id: getVal(r, 0),
            person_id: getVal(r, 1)
        })).filter(c => c.customer_id !== '');

        appState.notes = parseNotesTable(rawNotes || []);

        populateDropdowns();
        refreshView();
        AppToast.success(`已同步 ${appState.notes.length} 筆考察筆記`);
    } catch (err) {
        console.error('考察筆記讀取失敗:', err);
        appState.notes = [];
        refreshView();
        AppToast.error(`試算表讀取失敗：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function parseNotesTable(rows) {
    return rows
        .map(r => ({
            note_id:            getVal(r, 0, ''),
            trip_id:            getVal(r, 1, ''),
            schedule_id:        getVal(r, 2, ''),
            customer_id:        getVal(r, 3, ''),
            contact_name:       getVal(r, 4, ''),
            background:         getVal(r, 5, ''),
            contact_phone:      getVal(r, 6, ''),
            email:              getVal(r, 7, ''),
            target_intent_rank: getVal(r, 8, ''),
            interested_items:   getVal(r, 9, ''),
            pain_points:        getVal(r, 10, ''),
            meeting_summary:    getVal(r, 11, ''),
            action_items:       getVal(r, 12, ''),
            next_followup_date: getVal(r, 13, ''),
            card_img_url:       getVal(r, 14, ''),
            lead_quality:       getVal(r, 15, '高意向'),
            sync_to_crm:        getVal(r, 16, 'N').toUpperCase() === 'Y' ? 'Y' : 'N',
            created_by:         getVal(r, 17, ''),
            created_at:         getVal(r, 18, ''),
            updated_by:         getVal(r, 19, ''),
            updated_at:         getVal(r, 20, '')
        }))
        .filter(n => n.note_id !== '');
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

    const $sch = $('#fieldScheduleId');
    $sch.html('<option value="">（無關聯排程）</option>');
    appState.itineraries.forEach(s => {
        $sch.append(`<option value="${escapeHtml(s.schedule_id)}">${escapeHtml(s.itinerary_date)} · ${escapeHtml(s.subject)} [${escapeHtml(s.schedule_id)}]</option>`);
    });

    const $cust = $('#fieldCustomerId');
    $cust.html('<option value="">（尚未建檔 / 新對象）</option>');
    appState.customers.forEach(c => {
        $cust.append(`<option value="${escapeHtml(c.customer_id)}">${escapeHtml(EntityResolver.customer(c, appState.customers, appState.persons, 2))}</option>`);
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

function getFilteredNotes() {
    return appState.notes.filter(n => {
        if (appState.tripFilter !== 'ALL' && n.trip_id !== appState.tripFilter) return false;
        if (appState.qualityFilter !== 'ALL' && n.lead_quality !== appState.qualityFilter) return false;
        if (appState.syncFilter !== 'ALL' && n.sync_to_crm !== appState.syncFilter) return false;

        if (appState.searchKeyword) {
            const haystack = [
                n.note_id, n.contact_name, n.background, n.contact_phone,
                n.interested_items, n.pain_points, n.meeting_summary, n.action_items
            ].join(' ').toLowerCase();
            if (!haystack.includes(appState.searchKeyword)) return false;
        }
        return true;
    });
}

function generateNoteId() {
    const clean = AppDate.toClean8();
    const prefix = `NOT-${clean}-`;
    const count = appState.notes.filter(n => n.note_id && n.note_id.startsWith(prefix)).length;
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
}

// ==========================================================================
// 6. 視圖渲染
// ==========================================================================
function refreshView() {
    const filtered = getFilteredNotes();
    renderHudStats(filtered);
    renderGrid(filtered);
    renderDataTable(filtered);
}

function renderHudStats(list) {
    const total = list.length;
    const gradeA = list.filter(n => n.lead_quality === '高意向' || n.lead_quality.toUpperCase() === 'A').length;
    const gradeB = list.filter(n => n.lead_quality === '穩定培育' || n.lead_quality.toUpperCase() === 'B').length;
    const synced = list.filter(n => n.sync_to_crm === 'Y').length;
    const unsynced = total - synced;
    const followup = list.filter(n => n.next_followup_date || n.action_items).length;

    $('#hudTotalNotes').text(total);
    $('#hudGradeA').text(gradeA);
    $('#hudGradeB').text(gradeB);
    $('#hudSyncedCrm').text(synced);
    $('#hudUnsyncedCrm').text(unsynced);
    $('#hudFollowupCount').text(followup);
}

function renderGrid(list) {
    const $container = $('#notesGridContainer');
    $container.empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12">
                <div class="glass-panel p-5 text-center text-secondary">
                    <i class="fa-solid fa-clipboard fa-2x mb-2 opacity-50"></i>
                    <div>目前沒有符合篩選條件的考察筆記</div>
                </div>
            </div>
        `);
        return;
    }

    list.forEach(n => {
        const qualityBadge = UIBadges.my.leadQuality(n.lead_quality);
        const syncBadge = UIBadges.common.boolean(n.sync_to_crm === 'Y', '已同步 CRM', '未同步 CRM');
        const tripDisplay = EntityResolver.trip(n.trip_id, appState.trips, 1);

        $container.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100">
                    <div class="card-body d-flex flex-column justify-content-between gap-2">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <div class="d-flex align-items-center gap-1">
                                    ${qualityBadge}
                                    ${n.target_intent_rank ? `<span class="badge badge-primary-subtle">${escapeHtml(n.target_intent_rank)}</span>` : ''}
                                </div>
                                <span style="cursor:pointer;" onclick="toggleSyncCrm(${escapeHtml(JSON.stringify(n.note_id))})" title="點擊切換 CRM 同步狀態">
                                    ${syncBadge}
                                </span>
                            </div>

                            <h5 class="fw-bold text-white mb-1">${escapeHtml(n.contact_name)}</h5>
                            <div class="small text-secondary mb-2">
                                ${escapeHtml(n.background || '-')}
                                ${n.contact_phone ? ` · <span class="font-monospace text-info">${escapeHtml(n.contact_phone)}</span>` : ''}
                            </div>

                            <div class="note-summary-box mb-2 text-light">
                                ${escapeHtml(n.meeting_summary || '-')}
                            </div>

                            ${n.pain_points ? `
                                <div class="small text-warning-emphasis mb-1">
                                    <i class="fa-solid fa-circle-exclamation me-1"></i>痛點：${escapeHtml(n.pain_points)}
                                </div>
                            ` : ''}
                            ${n.action_items ? `
                                <div class="small text-cyan mb-1">
                                    <i class="fa-solid fa-list-check me-1"></i>待辦：${escapeHtml(n.action_items)}
                                </div>
                            ` : ''}
                            ${n.next_followup_date ? `
                                <div class="small font-monospace text-secondary">
                                    <i class="fa-regular fa-calendar me-1"></i>下次聯繫：${escapeHtml(formatDateDisplay(n.next_followup_date))}
                                </div>
                            ` : ''}
                        </div>

                        <div class="d-flex justify-content-between align-items-center pt-2 border-top border-primary">
                            <span class="small text-secondary text-truncate" style="max-width: 60%;">${escapeHtml(tripDisplay)}</span>
                            <div class="d-flex gap-1">
                                <button class="btn btn-sm btn-outline-primary" onclick="openEditNoteModal(${escapeHtml(JSON.stringify(n.note_id))})"><i class="fa-solid fa-pen"></i></button>
                                <button class="btn btn-sm btn-outline-danger" onclick="deleteNoteItem(${escapeHtml(JSON.stringify(n.note_id))})"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `);
    });
}

function renderDataTable(list) {
    const formatted = list.map(n => ({
        trip: `
            <div class="small">
                <div class="text-secondary">${escapeHtml(EntityResolver.trip(n.trip_id, appState.trips, 1))}</div>
                <div class="font-monospace text-key">${escapeHtml(n.note_id)}</div>
            </div>
        `,
        contact: `
            <div>
                <div class="fw-bold text-white">${escapeHtml(n.contact_name)}</div>
                <div class="small text-secondary">${escapeHtml(n.background || '')}</div>
                <div class="small font-monospace text-info">${escapeHtml(n.contact_phone || '')}</div>
            </div>
        `,
        grade: `
            <div class="d-flex flex-column align-items-center gap-1">
                ${UIBadges.my.leadQuality(n.lead_quality)}
                <span class="small text-secondary">${escapeHtml(n.target_intent_rank || '-')}</span>
            </div>
        `,
        summary: `
            <div class="small cell-wrap">
                <div class="text-light">${escapeHtml(n.meeting_summary || '-')}</div>
                ${n.pain_points ? `<div class="text-warning-emphasis mt-1">痛點：${escapeHtml(n.pain_points)}</div>` : ''}
            </div>
        `,
        followup: `
            <div class="small cell-wrap">
                <div class="text-cyan">${escapeHtml(n.action_items || '-')}</div>
                ${n.next_followup_date ? `<div class="font-monospace text-secondary">${escapeHtml(formatDateDisplay(n.next_followup_date))}</div>` : ''}
            </div>
        `,
        sync: `
            <span style="cursor:pointer;" onclick="toggleSyncCrm(${escapeHtml(JSON.stringify(n.note_id))})">
                ${UIBadges.common.boolean(n.sync_to_crm === 'Y', '已同步', '未同步')}
            </span>
        `,
        actions: `
            <div class="d-flex gap-1 justify-content-center">
                <button class="btn btn-sm btn-outline-primary" onclick="openEditNoteModal(${escapeHtml(JSON.stringify(n.note_id))})"><i class="fa-solid fa-pen"></i></button>
                <button class="btn btn-sm btn-outline-danger" onclick="deleteNoteItem(${escapeHtml(JSON.stringify(n.note_id))})"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    }));

    if (dataTableNotes) {
        dataTableNotes.clear();
        dataTableNotes.rows.add(formatted);
        dataTableNotes.draw();
    } else {
        dataTableNotes = $('#tableNotes').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[0, 'desc']],
            pageLength: 10,
            columns: [
                { data: 'trip', width: '150px' },
                { data: 'contact', width: '150px' },
                { data: 'grade', className: 'text-center', width: '110px' },
                { data: 'summary', width: '260px' },
                { data: 'followup', width: '240px' },
                { data: 'sync', className: 'text-center', width: '95px' },
                { data: 'actions', className: 'text-center', width: '110px', orderable: false }
            ]
        });
    }
}

// ==========================================================================
// 7. 快速切換與 Modal CRUD (嚴格對齊表 808 Index 0 ~ 20)
// ==========================================================================
function buildNoteRowArray(n) {
    return [
        n.note_id,                                                              // Col 0
        n.trip_id,                                                              // Col 1
        n.schedule_id,                                                          // Col 2
        n.customer_id,                                                          // Col 3
        n.contact_name,                                                         // Col 4
        n.background,                                                           // Col 5
        n.contact_phone,                                                        // Col 6
        n.email,                                                                // Col 7
        n.target_intent_rank,                                                   // Col 8
        n.interested_items,                                                     // Col 9
        n.pain_points,                                                          // Col 10
        n.meeting_summary,                                                      // Col 11
        n.action_items,                                                         // Col 12
        formatDateDisplay(n.next_followup_date) === '-' ? '' : formatDateDisplay(n.next_followup_date), // Col 13
        n.card_img_url,                                                         // Col 14
        n.lead_quality,                                                         // Col 15
        n.sync_to_crm,                                                          // Col 16
        n.created_by,                                                           // Col 17
        n.created_at,                                                           // Col 18
        n.updated_by,                                                           // Col 19
        n.updated_at                                                            // Col 20
    ];
}

async function toggleSyncCrm(noteId) {
    const idx = appState.notes.findIndex(n => n.note_id === noteId);
    if (idx === -1) return;

    const current = appState.notes[idx];
    const nextVal = current.sync_to_crm === 'Y' ? 'N' : 'Y';
    const updated = {
        ...current,
        sync_to_crm: nextVal,
        updated_by: getCurrentUser(),
        updated_at: AppDate.now('full')
    };

    try {
        await SheetAdapter.updateRow(SHEET_NAMES.FIELD_NOTES, noteId, buildNoteRowArray(updated), GAS_DEPLOY_ID.MY, { silent: true });
        appState.notes[idx] = updated;
        refreshView();
        AppToast.success(nextVal === 'Y' ? '已標記為同步至 CRM' : '已取消 CRM 同步標記');
    } catch (err) {
        console.warn('[MY] 切換 CRM 同步狀態失敗:', err);
        AppToast.error(`更新失敗：${err.message}`);
    }
}

function openAddNoteModal() {
    $('#modalNoteModalLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增考察筆記');
    $('#formMode').val('add');
    $('#formNote')[0].reset();
    $('#fieldNoteId').val('');
    if (appState.tripFilter !== 'ALL') $('#fieldTripId').val(appState.tripFilter);
    else if (appState.trips.length > 0) $('#fieldTripId').val(appState.trips[0].trip_id);
    if (appState.presetScheduleId) $('#fieldScheduleId').val(appState.presetScheduleId);
    $('#fieldLeadQuality').val('高意向');
    $('#fieldSyncCrm').prop('checked', false);
    $('#fieldCreatedBy').val('');
    $('#fieldCreatedAt').val('');
    new bootstrap.Modal(document.getElementById('modalNote')).show();
}

function openEditNoteModal(noteId) {
    const n = appState.notes.find(item => item.note_id === noteId);
    if (!n) return;

    $('#modalNoteModalLabel').html('<i class="fa-solid fa-pen-to-square text-primary me-1"></i>編輯考察筆記');
    $('#formMode').val('edit');
    $('#fieldNoteId').val(n.note_id);
    $('#fieldTripId').val(n.trip_id);
    $('#fieldScheduleId').val(n.schedule_id);
    $('#fieldCustomerId').val(n.customer_id);
    $('#fieldContactName').val(n.contact_name);
    $('#fieldBackground').val(n.background);
    $('#fieldPhone').val(n.contact_phone);
    $('#fieldEmail').val(n.email);
    $('#fieldIntentRank').val(n.target_intent_rank);
    $('#fieldInterestedProducts').val(n.interested_items);
    $('#fieldPainPoints').val(n.pain_points);
    $('#fieldSummary').val(n.meeting_summary);
    $('#fieldActionItems').val(n.action_items);
    $('#fieldNextFollowup').val(normalizeDateForInput(n.next_followup_date));
    $('#fieldCardUrl').val(n.card_img_url);
    $('#fieldLeadQuality').val(n.lead_quality || '高意向');
    $('#fieldSyncCrm').prop('checked', n.sync_to_crm === 'Y');
    $('#fieldCreatedBy').val(n.created_by);
    $('#fieldCreatedAt').val(n.created_at);

    new bootstrap.Modal(document.getElementById('modalNote')).show();
}

async function saveNoteItem() {
    const mode = $('#formMode').val();
    const tripId = $('#fieldTripId').val();
    const contactName = $('#fieldContactName').val().trim();
    const summary = $('#fieldSummary').val().trim();

    if (!tripId) { AppToast.warning('請選擇所屬出差任務'); return; }
    if (!contactName) { AppToast.warning('請輸入會談對象姓名'); $('#fieldContactName').focus(); return; }
    if (!summary) { AppToast.warning('請輸入現場會談核心摘要'); $('#fieldSummary').focus(); return; }

    const noteId = mode === 'edit' ? $('#fieldNoteId').val().trim() : generateNoteId();
    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existing = appState.notes.find(n => n.note_id === noteId);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    const updatedObj = {
        note_id: noteId,
        trip_id: tripId,
        schedule_id: $('#fieldScheduleId').val() || '',
        customer_id: $('#fieldCustomerId').val() || '',
        contact_name: contactName,
        background: $('#fieldBackground').val().trim(),
        contact_phone: $('#fieldPhone').val().trim(),
        email: $('#fieldEmail').val().trim(),
        target_intent_rank: $('#fieldIntentRank').val().trim(),
        interested_items: $('#fieldInterestedProducts').val().trim(),
        pain_points: $('#fieldPainPoints').val().trim(),
        meeting_summary: summary,
        action_items: $('#fieldActionItems').val().trim(),
        next_followup_date: formatDateDisplay($('#fieldNextFollowup').val()),
        card_img_url: $('#fieldCardUrl').val().trim(),
        lead_quality: $('#fieldLeadQuality').val() || '高意向',
        sync_to_crm: $('#fieldSyncCrm').is(':checked') ? 'Y' : 'N',
        created_by: createdBy,
        created_at: createdAt,
        updated_by: currentUser,
        updated_at: nowStr
    };

    if (updatedObj.next_followup_date === '-') updatedObj.next_followup_date = '';

    const $btn = $('#btnSaveNote');
    try {
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');
        const rowDataArray = buildNoteRowArray(updatedObj);

        if (mode === 'add') {
            await SheetAdapter.createRow(SHEET_NAMES.FIELD_NOTES, noteId, rowDataArray, GAS_DEPLOY_ID.MY);
            appState.notes.unshift(updatedObj);
            AppToast.success('已新增考察筆記');
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.FIELD_NOTES, noteId, rowDataArray, GAS_DEPLOY_ID.MY);
            const idx = appState.notes.findIndex(n => n.note_id === noteId);
            if (idx !== -1) appState.notes[idx] = updatedObj;
            AppToast.success('已更新考察筆記');
        }
        bootstrap.Modal.getInstance(document.getElementById('modalNote')).hide();
        refreshView();
    } catch (err) {
        console.error('儲存考察筆記失敗:', err);
        AppToast.error(`儲存失敗：${err.message}`);
    } finally {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存筆記');
    }
}

async function deleteNoteItem(noteId) {
    const n = appState.notes.find(item => item.note_id === noteId);
    if (!n) return;
    const confirmed = await AppDialog.confirm(`確定要刪除「${escapeHtml(n.contact_name)}」的考察筆記（${escapeHtml(n.note_id)}）嗎？`, '刪除確認');
    if (!confirmed) return;

    try {
        await SheetAdapter.deleteRow(SHEET_NAMES.FIELD_NOTES, noteId, GAS_DEPLOY_ID.MY);
        appState.notes = appState.notes.filter(item => item.note_id !== noteId);
        refreshView();
        AppToast.success('已刪除考察筆記');
    } catch (err) {
        console.warn('[MY] 刪除考察筆記失敗:', err);
        AppToast.error(`刪除失敗：${err.message}`);
    }
}

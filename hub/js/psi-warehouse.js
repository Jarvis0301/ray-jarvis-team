// ==========================================================================
// 1. Google 雲端試算表設定與核心常數
// ==========================================================================
const SPREADSHEET_ID = {
    PSI: APP_CONFIG.SHEETS.PSI
};

const GAS_DEPLOY_ID = {
    PSI: APP_CONFIG.GAS.PSI
};

const SHEET_NAMES = {
    WAREHOUSES: APP_CONFIG.SHEET_NAMES.PSI.WAREHOUSES
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    warehouses: [],
    currentFilter: 'ALL',
    searchKeyword: '',
    selectedWarehouseId: ''
};

let dataTableWarehouse = null;
let filterDock = null;

// ==========================================================================
// 3. 生命週期初始化 (對接共用 AppReady)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.PSI);
    }
    
    bindUIEvents();
    await fetchGoogleSheetsData();
});

// ==========================================================================
// 4. 資料讀取引擎 (嚴格依據表 301 欄位順序解析，移除任何預設假資料)
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');
    
    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID.PSI, SHEET_NAMES.WAREHOUSES);

        if (!rawRows || rawRows.length === 0) {
            appState.warehouses = [];
            refreshView();
            AppToast.info(`試算表『${SHEET_NAMES.WAREHOUSES}』目前無任何據點資料。`);
            return;
        }

        appState.warehouses = parseWarehouseTable(rawRows);
        refreshView();
        AppToast.success(`已成功自 Google 試算表同步 ${appState.warehouses.length} 處據點`);
    } catch (err) {
        console.error("Google Sheets 據點倉儲讀取失敗:", err);
        appState.warehouses = [];
        refreshView();
        AppToast.error(`試算表同步中斷：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

/**
 * 依據表 301 欄位物理順序 (Index 0 ~ 14) 進行映射解析
 */
function parseWarehouseTable(rows) {
    return rows.map(r => {
        return {
            id: getVal(r, 0, ''),                                              // Col 0: id (PK)
            warehouse_name: getVal(r, 1, ''),                                  // Col 1: warehouse_name
            warehouse_type: getVal(r, 2, '官方營運中心'),                  // Col 2: warehouse_type
            country_code: getVal(r, 3, 'TW').toUpperCase(),                   // Col 3: country_code
            address: getVal(r, 4, ''),                                         // Col 4: address
            contact_phone: getVal(r, 5, ''),                                   // Col 5: contact_phone
            operating_hours: getVal(r, 6, ''),                                 // Col 6: operating_hours
            latitude: parseFloat(getVal(r, 7, '0')) || null,                  // Col 7: latitude
            longitude: parseFloat(getVal(r, 8, '0')) || null,                 // Col 8: longitude
            is_active: getVal(r, 9, 'Y').toUpperCase(),                        // Col 9: is_active
            remarks: getVal(r, 10, ''),                                        // Col 10: remarks (新欄位)
            created_by: getVal(r, 11, 'SYSTEM'),                               // Col 11: created_by
            created_at: getVal(r, 12, ''),                                     // Col 12: created_at
            modified_by: getVal(r, 13, 'SYSTEM'),                              // Col 13: modified_by
            modified_at: getVal(r, 14, '')                                      // Col 14: modified_at
        };
    }).filter(w => w.id && w.warehouse_name);
}

// ==========================================================================
// 5. 介面事件綁定與視圖渲染
// ==========================================================================
function bindUIEvents() {
    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDock = UI.initResponsiveFilterDock({ keywordSelector: '#filterKeyword' });
    }

    $('.filter-pill-btn').on('click', function() {
        $('.filter-pill-btn').removeClass('active');
        $(this).addClass('active');
        appState.currentFilter = $(this).data('filter');
        refreshView();
    });

    $('#filterKeyword').on('input', function() {
        appState.searchKeyword = $(this).val().toLowerCase().trim();
        refreshView();
    });

    $('#btnResetFilters').on('click', function() {
        appState.currentFilter = 'ALL';
        appState.searchKeyword = '';
        $('.filter-pill-btn').removeClass('active');
        $('.filter-pill-btn[data-filter="ALL"]').addClass('active');
        $('#filterKeyword').val('');
        refreshView();
        if (filterDock) filterDock.refresh();
    });

    $('#btnViewGrid').on('click', function() {
        $('#btnViewGrid').addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#containerWarehouseGrid').removeClass('d-none');
        $('#containerWarehouseTable').addClass('d-none');
    });

    $('#btnViewTable').on('click', function() {
        $('#btnViewTable').addClass('active');
        $('#btnViewGrid').removeClass('active');
        $('#containerWarehouseGrid').addClass('d-none');
        $('#containerWarehouseTable').removeClass('d-none');
        if (!dataTableWarehouse) {
            renderWarehouseDataTable(getFilteredList());
        } else {
            requestAnimationFrame(() => dataTableWarehouse.columns.adjust().draw(false));
        }
    });
}

function refreshView() {
    const filtered = getFilteredList();
    renderStats(appState.warehouses);
    renderGridCards(filtered);
    if (!$('#containerWarehouseTable').hasClass('d-none') || dataTableWarehouse) {
        renderWarehouseDataTable(filtered);
    }
    if (filterDock) filterDock.refresh();
}

function getFilteredList() {
    return appState.warehouses.filter(w => {
        if (appState.currentFilter !== 'ALL' && w.warehouse_type !== appState.currentFilter) {
            return false;
        }
        if (appState.searchKeyword) {
            const matchId = w.id.toLowerCase().includes(appState.searchKeyword);
            const matchName = w.warehouse_name.toLowerCase().includes(appState.searchKeyword);
            const matchAddress = (w.address || '').toLowerCase().includes(appState.searchKeyword);
            const matchRemarks = (w.remarks || '').toLowerCase().includes(appState.searchKeyword);
            return matchId || matchName || matchAddress || matchRemarks;
        }
        return true;
    });
}

function renderStats(list) {
    const twCount = list.filter(w => w.country_code === 'TW').length;
    const myCount = list.filter(w => w.country_code === 'MY').length;
    const officialCount = list.filter(w => w.warehouse_type === '官方營運中心' || w.warehouse_type === 'OFFICIAL_CENTER').length;
    const privateCount = list.filter(w => w.warehouse_type === '自用常備倉' || w.warehouse_type === 'PRIVATE_HUB').length;
    const overseasCount = list.filter(w => w.warehouse_type === '海外商務倉' || w.warehouse_type === 'TRANSIT_OVERSEAS').length;
    const transitCount = list.filter(w => w.warehouse_type === '物流在途倉' || w.warehouse_type === 'LOGISTICS_IN_TRANSIT').length;
    const activeCount = list.filter(w => w.is_active === 'Y').length;
    const activeRate = list.length ? Math.round((activeCount / list.length) * 100) : 0;

    $('#statTwCount').text(`${twCount}`);
    $('#statMyCount').text(`${myCount}`);
    $('#statOfficialCount').text(`${officialCount}`);
    $('#statPrivateCount').text(`${privateCount}`);
    $('#statOverseasCount').text(`${overseasCount}`);
    $('#statActiveCount').text(`${activeCount}`);
}

function renderGridCards(list) {
    const $container = $('#containerWarehouseGrid').empty();

    if (list.length === 0) {
        $container.html(`
            <div class="col-12 text-center py-5 glass-panel">
                <i class="fa-solid fa-boxes-packing fa-3x text-secondary mb-3"></i>
                <div class="text-secondary">查無符合條件之據點倉儲</div>
            </div>
        `);
        return;
    }

    list.forEach(w => {
        const isActive = w.is_active === 'Y';
        const flagClass = (w.country_code || 'tw').toLowerCase() === 'my' ? 'flag-my' : 'flag-tw';
        
        // 呼叫 UIBadges.psi 共用標籤工廠
        const typeBadge = UIBadges.psi.warehouseType(w.warehouse_type);
        const statusBadge = UIBadges.common.boolean(isActive, '營運中', '已停用');

        const safeId = escapeHtml(w.id);
        const safeName = escapeHtml(w.warehouse_name);
        const safeAddr = escapeHtml(w.address);
        const safePhone = escapeHtml(w.contact_phone);
        const safeHours = escapeHtml(w.operating_hours);
        const safeRemarks = escapeHtml(w.remarks);

        const navUrl = (w.latitude && w.longitude)
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${w.latitude},${w.longitude}`)}`
            : (w.address
                ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(w.address || w.warehouse_name)}`
                : '');

        const adminControls = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-outline-secondary btn-sm py-1 px-2" onclick="openEditModal('${safeId}')" title="編輯據點">
                    <i class="fa-solid fa-pen"></i>
                </button>
                <button class="btn btn-outline-danger btn-sm py-1 px-2" onclick="deleteWarehouseItem('${safeId}')" title="刪除據點">
                    <i class="fa-solid fa-trash-can"></i>
                </button>
            </div>
        `;
        
        const address = w.address
            ? `${safeAddr}`
            : `<span class="text-muted">無</span>`;
        
        const contactPhone = w.contact_phone
            ? `${safePhone}`
            : `<span class="text-muted">無</span>`;

        const operatingHours = w.operating_hours
            ? `${safeHours}`
            : `<span class="text-muted">無</span>`;

        const remarksHtml = w.remarks ? `
            <div class="small text-warning-emphasis mb-2 text-truncate" title="${safeRemarks}">
                <i class="fa-solid fa-note-sticky me-1 text-warning"></i>${safeRemarks}
            </div>
        ` : '';

        // 全面採用 common SCSS 的 .card 結構
        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100">
                    <div class="card-body d-flex flex-column justify-content-between">
                        <div>
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <div class="d-flex align-items-center gap-2">
                                    <span class="flag-icon ${flagClass}"></span>
                                    <span class="text-key">${safeId}</span>
                                </div>
                                <div class="d-flex align-items-center gap-1">
                                    ${typeBadge}
                                    ${statusBadge}
                                </div>
                            </div>

                            <h5 class="fw-bold text-white mb-2 text-truncate" title="${safeName}">
                                ${safeName}
                            </h5>

                            <div class="small text-secondary mb-2">
                                <i class="fa-solid fa-location-dot me-1"></i>地址：${address}
                            </div>

                            <div class="small text-secondary mb-2">
                                <i class="fa-solid fa-phone me-1"></i>電話：${contactPhone}
                            </div>

                            <div class="small text-secondary mb-2">
                                <i class="fa-regular fa-clock me-1"></i>時間：${operatingHours}
                            </div>

                            ${remarksHtml}
                        </div>

                        <div class="d-flex justify-content-between align-items-center pt-2 border-top border-primary">
                            <div class="d-flex gap-1">
                                ${navUrl ? `
                                    <a href="${navUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-outline-secondary btn-sm py-1 px-2" title="地圖導航">
                                        <i class="fa-solid fa-location-arrow me-1"></i>導航
                                    </a>
                                ` : ''}
                                ${w.contact_phone ? `
                                    <a href="tel:${safePhone}" class="btn btn-outline-secondary btn-sm py-1 px-2" title="撥打專線">
                                        <i class="fa-solid fa-phone"></i>
                                    </a>
                                ` : ''}
                            </div>
                            <div class="d-flex gap-1">
                                ${adminControls}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
        $container.append(cardHtml);
    });
}

function renderWarehouseDataTable(list) {
    const formatted = list.map(w => formatTableRow(w));

    if (dataTableWarehouse) {
        dataTableWarehouse.clear();
        dataTableWarehouse.rows.add(formatted);
        dataTableWarehouse.draw();
    } else {
        dataTableWarehouse = $('#tableWarehouse').DataTable({
            data: formatted,
            autoWidth: false,
            order: [[1, "asc"]],
            pageLength: -1,
            columns: [
                { data: 'name', width: '160px' },
                { data: 'type', className: 'text-center', width: '105px' },
                { data: 'country', className: 'text-center', width: '90px' },
                { data: 'phone_address', width: '320px' },
                { data: 'hours', width: '200px' },
                { data: 'status', className: 'text-center', width: '95px' },
                { data: 'actions', className: 'text-end', width: '110px', orderable: false }
            ]
        });
    }
}

function formatTableRow(w) {
    const flagClass = (w.country_code || 'tw').toLowerCase() === 'my' ? 'flag-my' : 'flag-tw';

    // 呼叫 UIBadges 共用標籤工廠
    const typeBadge = UIBadges.psi.warehouseType(w.warehouse_type);
    const countryBadge = UIBadges.common.country(w.country_code);

    const activePill = UIBadges.common.boolean(w.is_active === 'Y', '營運中', '已停用');

    const safeId = escapeHtml(w.id);
    const actionButtons = `
        <div class="d-flex align-items-center justify-content-end gap-1">
            <button class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openEditModal('${safeId}')" title="編輯"><i class="fa-solid fa-pen"></i></button>
            <button class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteWarehouseItem('${safeId}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
        </div>
    `;

    return {
        name: `
                <div class="d-flex align-items-center gap-2">
                    <div class="overflow-hidden">
                        <div class="fw-bold text-white">${escapeHtml(w.warehouse_name)}</div>
                        <div class="text-key small">${safeId}</div>
                    </div>
                </div>
            `,
        type: typeBadge,
        country: countryBadge,
        phone_address: `
            <div class="cell-wrap">
                <div>${escapeHtml(w.contact_phone || '-')}</div>
                <div class="text-secondary">${escapeHtml(w.address || '-')}</div>
            </div>
        `,
        hours: `<div class="text-secondary cell-wrap">${escapeHtml(w.operating_hours || '-')}</div>`,
        status: activePill,
        actions: actionButtons
    };
}

// ==========================================================================
// 6. Modal 表單操作 (嚴格依據表 301 欄位物理順序寫入)
// ==========================================================================
function openAddWarehouseModal() {
    $('#modalWarehouseLabel').html('<i class="fa-solid fa-plus text-primary me-1"></i>新增據點倉儲');
    $('#formMode').val('add');
    $('#formWarehouse')[0].reset();
    $('#fieldId').prop('readonly', false).val('');
    $('#fieldType').val('官方營運中心'); // 預設值設為中文
    $('#fieldCountry').val('TW');
    $('#fieldRemarks').val('');
    $('#fieldIsActive').prop('checked', true);
    $('#fieldCreatedAt').val('');
    $('#fieldCreatedBy').val('');
    new bootstrap.Modal(document.getElementById('modalWarehouse')).show();
}

function openEditModal(warehouseId) {
    const w = appState.warehouses.find(item => item.id === warehouseId);
    if (!w) return;

    $('#modalWarehouseLabel').html('<i class="fa-solid fa-pen text-primary me-1"></i>編輯據點倉儲');
    $('#formMode').val('edit');
    $('#fieldId').prop('readonly', true).val(w.id);
    $('#fieldName').val(w.warehouse_name);
    $('#fieldType').val(w.warehouse_type);
    $('#fieldCountry').val(w.country_code);
    $('#fieldAddress').val(w.address);
    $('#fieldPhone').val(w.contact_phone);
    $('#fieldHours').val(w.operating_hours);
    $('#fieldLongitude').val(w.longitude || '');
    $('#fieldLatitude').val(w.latitude || '');
    $('#fieldRemarks').val(w.remarks || '');
    $('#fieldIsActive').prop('checked', w.is_active === 'Y');
    $('#fieldCreatedAt').val(w.created_at);
    $('#fieldCreatedBy').val(w.created_by);

    new bootstrap.Modal(document.getElementById('modalWarehouse')).show();
}

async function saveWarehouseItem() {
    const mode = $('#formMode').val();
    const id = $('#fieldId').val().trim();
    const name = $('#fieldName').val().trim();
    const type = $('#fieldType').val();
    const country = $('#fieldCountry').val();

    // AppToast 欄位檢核與自動聚焦
    if (!id) {
        AppToast.warning("請輸入「據點唯一代號」！");
        $('#fieldId').focus();
        return;
    }
    if (!name) {
        AppToast.warning("請輸入「據點中文名稱」！");
        $('#fieldName').focus();
        return;
    }
    if (!type) {
        AppToast.warning("請選擇「倉儲類型」！");
        $('#fieldType').focus();
        return;
    }
    if (!country) {
        AppToast.warning("請選擇「所屬市場」！");
        $('#fieldCountry').focus();
        return;
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');

    const existing = appState.warehouses.find(w => w.id === id);
    const createdBy = (mode === 'edit' && existing) ? (existing.created_by || currentUser) : currentUser;
    const createdAt = (mode === 'edit' && existing) ? (existing.created_at || nowStr) : nowStr;

    // 嚴格依照表 301 psi_warehouses 物理順序 (Index 0 ~ 14) 組裝
    const rowDataArray = [
        id,                                                     // Col 0: id
        name,                                                   // Col 1: warehouse_name
        $('#fieldType').val(),                                  // Col 2: warehouse_type
        $('#fieldCountry').val().toUpperCase(),                 // Col 3: country_code
        $('#fieldAddress').val().trim(),                        // Col 4: address
        $('#fieldPhone').val().trim(),                          // Col 5: contact_phone
        $('#fieldHours').val().trim(),                          // Col 6: operating_hours
        $('#fieldLatitude').val().trim() || '',                 // Col 7: latitude
        $('#fieldLongitude').val().trim() || '',                // Col 8: longitude
        $('#fieldIsActive').is(':checked') ? 'Y' : 'N',         // Col 9: is_active
        $('#fieldRemarks').val().trim(),                        // Col 10: remarks (新欄位)
        createdBy,                                              // Col 11: created_by
        createdAt,                                              // Col 12: created_at
        currentUser,                                            // Col 13: modified_by
        nowStr                                                  // Col 14: modified_at
    ];

    const updatedObj = {
        id: id,
        warehouse_name: name,
        warehouse_type: $('#fieldType').val(),
        country_code: $('#fieldCountry').val().toUpperCase(),
        address: $('#fieldAddress').val().trim(),
        contact_phone: $('#fieldPhone').val().trim(),
        operating_hours: $('#fieldHours').val().trim(),
        latitude: parseFloat($('#fieldLatitude').val()) || null,
        longitude: parseFloat($('#fieldLongitude').val()) || null,
        is_active: $('#fieldIsActive').is(':checked') ? 'Y' : 'N',
        remarks: $('#fieldRemarks').val().trim(),
        created_by: createdBy,
        created_at: createdAt,
        modified_by: currentUser,
        modified_at: nowStr
    };

    const $btnSave = $('button[onclick="saveWarehouseItem()"]');
    try {
        $btnSave.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>寫入中...');

        if (window.SheetAdapter) {
            if (mode === 'add') {
                await SheetAdapter.createRow(SHEET_NAMES.WAREHOUSES, id, rowDataArray, GAS_DEPLOY_ID.PSI);
                appState.warehouses.push(updatedObj);
            } else {
                await SheetAdapter.updateRow(SHEET_NAMES.WAREHOUSES, id, rowDataArray, GAS_DEPLOY_ID.PSI);
                const index = appState.warehouses.findIndex(w => w.id === id);
                if (index !== -1) appState.warehouses[index] = updatedObj;
            }
        } else {
            if (mode === 'add') {
                appState.warehouses.push(updatedObj);
            } else {
                const index = appState.warehouses.findIndex(w => w.id === id);
                if (index !== -1) appState.warehouses[index] = updatedObj;
            }
        }

        refreshView();

        const modalEl = document.getElementById('modalWarehouse');
        const modalInstance = bootstrap.Modal.getInstance(modalEl);
        if (modalInstance) modalInstance.hide();

        AppToast.success(`據點【${id}】資料儲存成功！`);
    } catch (err) {
        AppToast.error("寫入失敗：" + err.message);
    } finally {
        $btnSave.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

async function deleteWarehouseItem(warehouseId) {
    const confirmed = await AppDialog.confirm(`確定要自 Google 試算表中永久刪除據點【${warehouseId}】嗎？`, {
        title: '刪除確認',
        confirmText: '確定刪除',
        confirmClass: 'btn-danger'
    });
    if (!confirmed) return;

    try {
        if (window.SheetAdapter) {
            await SheetAdapter.deleteRow(SHEET_NAMES.WAREHOUSES, warehouseId, GAS_DEPLOY_ID.PSI);
        }
        appState.warehouses = appState.warehouses.filter(w => w.id !== warehouseId);
        refreshView();
        AppToast.success(`據點【${warehouseId}】已自雲端試算表刪除！`);
    } catch (err) {
        AppToast.error("刪除失敗：" + err.message);
    }
}
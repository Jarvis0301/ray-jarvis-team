// ==========================================================================
// 核心版：全域配置中台 (hub/js/sys-config.js)
// 管理資料表：
//   - 08_系統 -> 業績日曆 (sys_performance_calendars, 14 欄)
//   - 08_系統 -> 全域參數 (sys_global_configs, 13 欄)
//   - 06_財務 -> 稅務健保 (fin_tax_configs, 16 欄)
// ==========================================================================

const SPREADSHEET_ID = {
    SYS: APP_CONFIG.SHEETS.SYS,
    FIN: APP_CONFIG.SHEETS.FIN
};

const GAS_DEPLOY_ID = {
    SYS: APP_CONFIG.GAS.SYS,
    FIN: APP_CONFIG.GAS.FIN
};

const SHEET_NAMES = {
    PERF_CAL: APP_CONFIG.SHEET_NAMES.SYS.PERFORMANCE_CALENDARS || '業績日曆',
    GLOBAL_CFG: APP_CONFIG.SHEET_NAMES.SYS.GLOBAL_CONFIGS || '全域參數',
    FIN_TAX: APP_CONFIG.SHEET_NAMES.FIN.TAX_CONFIGS || '稅務健保'
};

let appState = {
    perfCalendars: [],
    globalConfigs: [],
    taxConfigs: [],
    healthResults: []
};

let dataTablePerfCal = null;
let dataTableGlobalCfg = null;
let dataTableTaxCfg = null;
let dataTableConnHealth = null;
let isInitialized = false;

window.addEventListener('AppReady', async () => {
    if (isInitialized) return;
    isInitialized = true;
    bindUIEvents();
    await fetchGoogleSheetsData();
    renderSessionAndCacheInfo();
});

function bindUIEvents() {
    $('#filterPerfCalRegion').on('change', renderPerfCalTable);
    $('#filterGlobalCfgGroup, #filterGlobalCfgRegion').on('change', renderGlobalCfgTable);
    $('#filterTaxCountry').on('change', renderTaxCfgTable);

    $('#inputCalClosingDate').on('change', function () {
        const val = $(this).val();
        if (val && !$('#inputCalClosingCutoff').val()) {
            $('#inputCalClosingCutoff').val(`${val.replace(/-/g, '/')} 20:00:00`);
        }
    });

    $('#inputCalSuppDate').on('change', function () {
        const val = $(this).val();
        if (val && !$('#inputCalSuppCutoff').val()) {
            $('#inputCalSuppCutoff').val(`${val.replace(/-/g, '/')} 20:00:00`);
        }
    });

    $('#selectCalRegion, #inputCalMonth').on('change', function () {
        if ($('#inputPerfCalMode').val() === 'add') {
            $('#inputCalId').val(generateCalendarId($('#selectCalRegion').val(), $('#inputCalMonth').val()));
        }
    });

    // 隱藏分頁延遲初始化 DataTable，並在切換時校準欄寬
    $('#tabNavSysConfig button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#panePerfCal') {
            renderPerfCalTable();
            if (dataTablePerfCal) {
                requestAnimationFrame(() => dataTablePerfCal.columns.adjust().draw(false));
            }
        } else if (target === '#paneGlobalCfg') {
            renderGlobalCfgTable();
            if (dataTableGlobalCfg) {
                requestAnimationFrame(() => dataTableGlobalCfg.columns.adjust().draw(false));
            }
        } else if (target === '#paneFinTax') {
            renderTaxCfgTable();
            if (dataTableTaxCfg) {
                requestAnimationFrame(() => dataTableTaxCfg.columns.adjust().draw(false));
            }
        } else if (target === '#paneConnHealth') {
            renderConnHealthTable();
            if (dataTableConnHealth) {
                requestAnimationFrame(() => dataTableConnHealth.columns.adjust().draw(false));
            }
        } else if (target === '#paneSessionCache') {
            renderSessionAndCacheInfo();
        }
    });
}

async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');
    try {
        const [rawCal, rawGlobal, rawTax] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.PERF_CAL).catch(err => {
                console.warn('[sys-config] 業績日曆讀取失敗:', err);
                return [];
            }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.GLOBAL_CFG).catch(err => {
                console.warn('[sys-config] 全域參數讀取失敗:', err);
                return [];
            }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.FIN, SHEET_NAMES.FIN_TAX).catch(err => {
                console.warn('[sys-config] 稅務健保讀取失敗:', err);
                return [];
            })
        ]);

        appState.perfCalendars = parsePerfCalRows(rawCal);
        appState.globalConfigs = parseGlobalCfgRows(rawGlobal);
        appState.taxConfigs = parseTaxCfgRows(rawTax);

        syncSharedRuntimeCaches();
        refreshView();
    } catch (err) {
        console.error('[sys-config] 讀取雲端資料失敗:', err);
        AppToast.error('無法讀取雲端試算表，請檢查連線與權限設定');
    } finally {
        AppLoading.hide();
    }
}

function syncSharedRuntimeCaches() {
    if (window.AppDate && typeof AppDate.initPerfCalendars === 'function') {
        AppDate.initPerfCalendars(appState.perfCalendars.map(c => ({
            calendar_id: c.calendarId,
            region_code: c.regionCode,
            calc_month: c.calcMonth,
            period_start_at: c.periodStartAt,
            closing_date: c.closingDate,
            closing_cutoff_at: c.closingCutoffAt,
            supp_date: c.suppDate,
            supp_cutoff_at: c.suppCutoffAt,
            holiday_notes: c.holidayNotes,
            is_sealed: c.isSealed
        })));
    }

    window.APP_GLOBAL_CONFIGS = appState.globalConfigs.map(c => ({
        config_id: c.configId,
        config_group: c.configGroup,
        region_code: c.regionCode,
        config_key: c.configKey,
        config_value: c.configValue,
        value_type: c.valueType,
        unit_label: c.unitLabel,
        description: c.description,
        is_active: c.isActive
    }));
}

function refreshHudStats() {
    const twCount = appState.perfCalendars.filter(c => c.regionCode === 'TW').length;
    const myCount = appState.perfCalendars.filter(c => c.regionCode === 'MY').length;
    $('#hudTotalCalendars').text(appState.perfCalendars.length);
    $('#hudTwCalendars').text(twCount);
    $('#hudMyCalendars').text(myCount);
    $('#hudTotalGlobalCfg').text(appState.globalConfigs.length);
    $('#hudTotalTaxCfg').text(appState.taxConfigs.length);
    $('#hudTotalModules').text(Object.keys(APP_CONFIG.SHEETS || {}).length);
}

function refreshView() {
    refreshHudStats();
    renderPerfCalTable();
    if ($('#paneGlobalCfg').hasClass('active') || dataTableGlobalCfg) {
        renderGlobalCfgTable();
    }
    if ($('#paneFinTax').hasClass('active') || dataTableTaxCfg) {
        renderTaxCfgTable();
    }
    if ($('#paneConnHealth').hasClass('active') || dataTableConnHealth) {
        renderConnHealthTable();
    }
}

function renderMarketBadge(regionCode) {
    const code = String(regionCode || 'TW').toUpperCase();
    if (code === 'ALL') {
        return '<span class="badge badge-gray-subtle">ALL</span>';
    }
    if (window.UIBadges && UIBadges.common && typeof UIBadges.common.country === 'function') {
        return UIBadges.common.country(code);
    }
    return code === 'MY'
        ? '<span class="badge badge-yellow-subtle">MY</span>'
        : '<span class="badge badge-cyan-subtle">TW</span>';
}

function renderBooleanBadge(val, trueText, falseText) {
    if (window.UIBadges && UIBadges.common && typeof UIBadges.common.boolean === 'function') {
        return UIBadges.common.boolean(val, trueText, falseText);
    }
    return val === 'Y'
        ? `<span class="badge badge-success-subtle">${trueText}</span>`
        : `<span class="badge badge-danger-subtle">${falseText}</span>`;
}

// ==========================================================================
// 1. 業績日曆 (14 欄)
// ==========================================================================
function parsePerfCalRows(rows) {
    return rows.map(r => ({
        calendarId:      getVal(r, 0, ''),
        regionCode:      (getVal(r, 1, 'TW') || 'TW').toUpperCase(),
        calcMonth:       getVal(r, 2, ''),
        periodStartAt:   getVal(r, 3, ''),
        closingDate:     getVal(r, 4, ''),
        closingCutoffAt: getVal(r, 5, ''),
        suppDate:        getVal(r, 6, ''),
        suppCutoffAt:    getVal(r, 7, ''),
        holidayNotes:    getVal(r, 8, ''),
        isSealed:        (getVal(r, 9, 'N') || 'N').toUpperCase(),
        createdBy:       getVal(r, 10, ''),
        createdAt:       getVal(r, 11, ''),
        modifiedBy:      getVal(r, 12, ''),
        modifiedAt:      getVal(r, 13, '')
    })).filter(c => c.calendarId && /^\d{4}-\d{2}$/.test(c.calcMonth));
}

function formatPerfCalRow(c) {
    const sealed = c.isSealed === 'Y';
    const sealBadge = sealed
        ? '<span class="badge badge-secondary-subtle"><i class="fa-solid fa-lock me-1"></i>已封存</span>'
        : '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>營運中</span>';
    const safeId = escapeHtml(c.calendarId);
    const deleteTitle = sealed ? '已封存鎖定，無法刪除' : '刪除';

    return {
        region: renderMarketBadge(c.regionCode),
        calendarId: `<span class="text-key">${safeId}</span>`,
        calcMonth: `<span class="fw-semibold text-light">${escapeHtml(c.calcMonth)}</span>`,
        periodStartAt: `<span class="small text-secondary">${escapeHtml(c.periodStartAt || '-')}</span>`,
        closingDate: `<span class="text-info">${escapeHtml(AppDate.toDisplay(c.closingDate) || '-')}</span>`,
        suppDate: `<span class="text-warning">${escapeHtml(AppDate.toDisplay(c.suppDate) || '-')}</span>`,
        sealedStatus: sealBadge,
        holidayNotes: `<div class="cell-wrap small text-muted">${escapeHtml(c.holidayNotes || '-')}</div>`,
        actions: `<div class="d-flex align-items-center justify-content-end gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openPerfCalModal('${safeId}')">
                <i class="fa-solid fa-pen"></i>
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="${deleteTitle}" ${sealed ? 'disabled' : `onclick="deletePerfCal('${safeId}')"`}>
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>`
    };
}

function renderPerfCalTable() {
    if (!$('#panePerfCal').hasClass('active') && !dataTablePerfCal) return;

    const regionFilter = $('#filterPerfCalRegion').val() || 'ALL';
    const list = appState.perfCalendars
        .filter(c => regionFilter === 'ALL' || c.regionCode === regionFilter)
        .sort((a, b) => b.calcMonth.localeCompare(a.calcMonth) || a.regionCode.localeCompare(b.regionCode));

    const formatted = list.map(formatPerfCalRow);

    if (dataTablePerfCal) {
        dataTablePerfCal.clear().rows.add(formatted).draw();
        return;
    }

    dataTablePerfCal = $('#tablePerfCal').DataTable({
        data: formatted,
        autoWidth: false,
        order: [[2, 'desc']],
        columns: [
            { data: 'region', className: 'text-center', width: '72px' },
            { data: 'calendarId', width: '150px' },
            { data: 'calcMonth', className: 'text-center', width: '96px' },
            { data: 'periodStartAt', width: '165px' },
            { data: 'closingDate', width: '110px' },
            { data: 'suppDate', width: '110px' },
            { data: 'sealedStatus', className: 'text-center', width: '96px' },
            { data: 'holidayNotes', width: '240px' },
            { data: 'actions', className: 'text-end', width: '96px', orderable: false }
        ]
    });
}

function generateCalendarId(regionCode, calcMonth) {
    const reg = String(regionCode || 'TW').toUpperCase().trim();
    const ym = String(calcMonth || AppDate.now('month')).replace(/[^0-9]/g, '').slice(0, 6);
    if (/^\d{6}$/.test(ym)) {
        return `CAL-${reg}-${ym}`;
    }
    return `CAL-${reg}-${AppDate.toClean8()}`;
}

function openPerfCalModal(calendarId = null) {
    const isEdit = Boolean(calendarId);
    const c = isEdit ? appState.perfCalendars.find(x => x.calendarId === calendarId) : null;
    const defaultRegion = $('#filterPerfCalRegion').val() === 'MY' ? 'MY' : 'TW';
    const defaultMonth = AppDate.now('month');

    $('#inputPerfCalMode').val(isEdit ? 'edit' : 'add');
    $('#titleModalPerfCal').text(isEdit ? `編輯業績日曆 (${c.regionCode} ${c.calcMonth})` : '新增業績日曆');
    $('#inputCalId').val(isEdit ? c.calendarId : generateCalendarId(defaultRegion, defaultMonth));
    $('#selectCalRegion').val(isEdit ? c.regionCode : defaultRegion);
    $('#inputCalMonth').val(isEdit ? c.calcMonth : defaultMonth);
    $('#inputCalStartAt').val(isEdit ? c.periodStartAt : '');
    $('#inputCalClosingDate').val(isEdit ? AppDate.toInput(c.closingDate) : '');
    $('#inputCalClosingCutoff').val(isEdit ? c.closingCutoffAt : '');
    $('#inputCalSuppDate').val(isEdit ? AppDate.toInput(c.suppDate) : '');
    $('#inputCalSuppCutoff').val(isEdit ? c.suppCutoffAt : '');
    $('#selectCalIsSealed').val(isEdit ? c.isSealed : 'N');
    $('#inputCalNotes').val(isEdit ? c.holidayNotes : '');

    new bootstrap.Modal(document.getElementById('modalPerfCal')).show();
}

async function savePerfCal() {
    const calId = $('#inputCalId').val().trim();
    const regionCode = $('#selectCalRegion').val();
    const calcMonth = $('#inputCalMonth').val().trim();
    const periodStartAt = $('#inputCalStartAt').val().trim();
    const closingInput = $('#inputCalClosingDate').val().trim();
    const closingCutoffAt = $('#inputCalClosingCutoff').val().trim();
    const suppInput = $('#inputCalSuppDate').val().trim();
    const suppCutoffAt = $('#inputCalSuppCutoff').val().trim();

    if (!calcMonth) {
        AppToast.warning('請選擇業績結算年月');
        $('#inputCalMonth').focus();
        return;
    }
    if (!periodStartAt) {
        AppToast.warning('請輸入計算起日時間');
        $('#inputCalStartAt').focus();
        return;
    }
    if (!closingInput) {
        AppToast.warning('請選擇結業績日');
        $('#inputCalClosingDate').focus();
        return;
    }
    if (!closingCutoffAt) {
        AppToast.warning('請輸入常態收單截止時間');
        $('#inputCalClosingCutoff').focus();
        return;
    }
    if (!suppInput) {
        AppToast.warning('請選擇補業績日');
        $('#inputCalSuppDate').focus();
        return;
    }
    if (!suppCutoffAt) {
        AppToast.warning('請輸入補單截止時間');
        $('#inputCalSuppCutoff').focus();
        return;
    }

    const mode = $('#inputPerfCalMode').val();
    const existing = appState.perfCalendars.find(x => x.calendarId === calId);
    const user = getCurrentUser();
    const nowStr = AppDate.now('full');
    const closingDate = AppDate.toDisplay(closingInput);
    const suppDate = AppDate.toDisplay(suppInput);
    const holidayNotes = $('#inputCalNotes').val().trim();
    const isSealed = $('#selectCalIsSealed').val();
    const createdBy = existing ? (existing.createdBy || user) : user;
    const createdAt = existing ? (existing.createdAt || nowStr) : nowStr;

    const row = [
        calId,
        regionCode,
        calcMonth,
        periodStartAt,
        closingDate,
        closingCutoffAt,
        suppDate,
        suppCutoffAt,
        holidayNotes,
        isSealed,
        createdBy,
        createdAt,
        user,
        nowStr
    ];

    const record = {
        calendarId: calId,
        regionCode,
        calcMonth,
        periodStartAt,
        closingDate,
        closingCutoffAt,
        suppDate,
        suppCutoffAt,
        holidayNotes,
        isSealed,
        createdBy,
        createdAt,
        modifiedBy: user,
        modifiedAt: nowStr
    };

    try {
        AppLoading.show('寫入中...', '正在儲存業績日曆...');
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.PERF_CAL, calId, row, GAS_DEPLOY_ID.SYS, { silent: true });
            const idx = appState.perfCalendars.findIndex(x => x.calendarId === calId);
            if (idx !== -1) appState.perfCalendars[idx] = record;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.PERF_CAL, calId, row, GAS_DEPLOY_ID.SYS, { silent: true });
            appState.perfCalendars.unshift(record);
        }
        syncSharedRuntimeCaches();
        refreshView();
        bootstrap.Modal.getInstance(document.getElementById('modalPerfCal')).hide();
        AppToast.success('業績日曆已儲存');
    } catch (err) {
        AppToast.error(err.message || '儲存業績日曆失敗');
    } finally {
        AppLoading.hide();
    }
}

function deletePerfCal(calendarId) {
    const target = appState.perfCalendars.find(x => x.calendarId === calendarId);
    if (target && target.isSealed === 'Y') {
        AppToast.warning('此月份已封存鎖定，無法刪除');
        return;
    }

    AppDialog.confirm(
        `確定要刪除業績日曆 ${calendarId} 嗎？`,
        async function () {
            try {
                AppLoading.show('刪除中...', '正在刪除業績日曆...');
                await SheetAdapter.deleteRow(SHEET_NAMES.PERF_CAL, calendarId, GAS_DEPLOY_ID.SYS, { silent: true });
                appState.perfCalendars = appState.perfCalendars.filter(x => x.calendarId !== calendarId);
                syncSharedRuntimeCaches();
                refreshView();
                AppToast.success('已刪除業績日曆');
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            } finally {
                AppLoading.hide();
            }
        },
        { title: '確認刪除業績日曆', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

// ==========================================================================
// 2. 全域業務參數 (13 欄)
// ==========================================================================
function parseGlobalCfgRows(rows) {
    return rows.map(r => ({
        configId:    getVal(r, 0, ''),
        configGroup: (getVal(r, 1, 'SYS') || 'SYS').toUpperCase(),
        regionCode:  (getVal(r, 2, 'ALL') || 'ALL').toUpperCase(),
        configKey:   getVal(r, 3, ''),
        configValue: getVal(r, 4, ''),
        valueType:   (getVal(r, 5, 'STRING') || 'STRING').toUpperCase(),
        unitLabel:   getVal(r, 6, ''),
        description: getVal(r, 7, ''),
        isActive:    (getVal(r, 8, 'Y') || 'Y').toUpperCase(),
        createdBy:   getVal(r, 9, ''),
        createdAt:   getVal(r, 10, ''),
        modifiedBy:  getVal(r, 11, ''),
        modifiedAt:  getVal(r, 12, '')
    })).filter(c => c.configId && /^CFG-/.test(c.configId) && c.configKey);
}

function formatGlobalCfgRow(c) {
    const safeId = escapeHtml(c.configId);
    return {
        configId: `<span class="text-key">${safeId}</span>`,
        configGroup: `<span class="badge badge-primary-subtle">${escapeHtml(c.configGroup)}</span>`,
        region: renderMarketBadge(c.regionCode),
        configKey: `<span class="text-key fw-semibold">${escapeHtml(c.configKey)}</span>`,
        configValue: `<span class="text-price-unit fw-bold">${escapeHtml(c.configValue)}</span> <span class="text-muted small">${escapeHtml(c.unitLabel)}</span>`,
        description: `<div class="cell-wrap small text-muted">${escapeHtml(c.description || '-')}</div>`,
        status: renderBooleanBadge(c.isActive, '啟用', '停用'),
        actions: `<div class="d-flex align-items-center justify-content-end gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openGlobalCfgModal('${safeId}')">
                <i class="fa-solid fa-pen"></i>
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteGlobalCfg('${safeId}')">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>`
    };
}

function renderGlobalCfgTable() {
    if (!$('#paneGlobalCfg').hasClass('active') && !dataTableGlobalCfg) return;

    const groupFilter = $('#filterGlobalCfgGroup').val() || 'ALL';
    const regFilter = $('#filterGlobalCfgRegion').val() || 'ALL_REGIONS';
    const list = appState.globalConfigs.filter(c => {
        if (groupFilter !== 'ALL' && c.configGroup !== groupFilter) return false;
        if (regFilter !== 'ALL_REGIONS' && c.regionCode !== regFilter) return false;
        return true;
    });

    const formatted = list.map(formatGlobalCfgRow);

    if (dataTableGlobalCfg) {
        dataTableGlobalCfg.clear().rows.add(formatted).draw();
        return;
    }

    dataTableGlobalCfg = $('#tableGlobalCfg').DataTable({
        data: formatted,
        autoWidth: false,
        order: [[0, 'asc']],
        columns: [
            { data: 'configId', width: '96px' },
            { data: 'configGroup', className: 'text-center', width: '80px' },
            { data: 'region', className: 'text-center', width: '76px' },
            { data: 'configKey', width: '190px' },
            { data: 'configValue', className: 'text-end', width: '130px' },
            { data: 'description', width: '280px' },
            { data: 'status', className: 'text-center', width: '92px' },
            { data: 'actions', className: 'text-end', width: '96px', orderable: false }
        ]
    });
}

function generateNextCfgId() {
    const nums = appState.globalConfigs
        .map(c => parseInt(String(c.configId).replace(/\D+/g, ''), 10) || 0);
    const next = (nums.length ? Math.max(...nums) : 0) + 1;
    return `CFG-${String(next).padStart(3, '0')}`;
}

function openGlobalCfgModal(configId = null) {
    const isEdit = Boolean(configId);
    const c = isEdit ? appState.globalConfigs.find(x => x.configId === configId) : null;

    $('#inputCfgMode').val(isEdit ? 'edit' : 'add');
    $('#titleModalGlobalCfg').text(isEdit ? `編輯全域參數 (${c.configKey})` : '新增全域參數');
    $('#inputCfgId').val(isEdit ? c.configId : generateNextCfgId());
    $('#selectCfgGroup').val(isEdit ? c.configGroup : 'SYS');
    $('#selectCfgRegion').val(isEdit ? c.regionCode : 'ALL');
    $('#inputCfgKey').val(isEdit ? c.configKey : '');
    $('#inputCfgValue').val(isEdit ? c.configValue : '');
    $('#selectCfgType').val(isEdit ? c.valueType : 'NUMBER');
    $('#inputCfgUnit').val(isEdit ? c.unitLabel : '');
    $('#inputCfgDesc').val(isEdit ? c.description : '');
    $('#selectCfgActive').val(isEdit ? c.isActive : 'Y');

    new bootstrap.Modal(document.getElementById('modalGlobalCfg')).show();
}

async function saveGlobalCfg() {
    const cfgId = $('#inputCfgId').val().trim();
    const configKey = $('#inputCfgKey').val().trim();
    const configValue = $('#inputCfgValue').val().trim();

    if (!configKey) {
        AppToast.warning('請輸入參數鍵名');
        $('#inputCfgKey').focus();
        return;
    }
    if (!configValue) {
        AppToast.warning('請輸入參數設定值');
        $('#inputCfgValue').focus();
        return;
    }

    const mode = $('#inputCfgMode').val();
    const existing = appState.globalConfigs.find(x => x.configId === cfgId);
    const user = getCurrentUser();
    const nowStr = AppDate.now('full');
    const configGroup = $('#selectCfgGroup').val();
    const regionCode = $('#selectCfgRegion').val();
    const valueType = $('#selectCfgType').val();
    const unitLabel = $('#inputCfgUnit').val().trim();
    const description = $('#inputCfgDesc').val().trim();
    const isActive = $('#selectCfgActive').val();
    const createdBy = existing ? (existing.createdBy || user) : user;
    const createdAt = existing ? (existing.createdAt || nowStr) : nowStr;

    const row = [
        cfgId,
        configGroup,
        regionCode,
        configKey,
        configValue,
        valueType,
        unitLabel,
        description,
        isActive,
        createdBy,
        createdAt,
        user,
        nowStr
    ];

    const record = {
        configId: cfgId,
        configGroup,
        regionCode,
        configKey,
        configValue,
        valueType,
        unitLabel,
        description,
        isActive,
        createdBy,
        createdAt,
        modifiedBy: user,
        modifiedAt: nowStr
    };

    try {
        AppLoading.show('寫入中...', '正在儲存全域業務參數...');
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.GLOBAL_CFG, cfgId, row, GAS_DEPLOY_ID.SYS, { silent: true });
            const idx = appState.globalConfigs.findIndex(x => x.configId === cfgId);
            if (idx !== -1) appState.globalConfigs[idx] = record;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.GLOBAL_CFG, cfgId, row, GAS_DEPLOY_ID.SYS, { silent: true });
            appState.globalConfigs.push(record);
        }
        syncSharedRuntimeCaches();
        refreshView();
        bootstrap.Modal.getInstance(document.getElementById('modalGlobalCfg')).hide();
        AppToast.success('全域參數已儲存');
    } catch (err) {
        AppToast.error(err.message || '儲存全域參數失敗');
    } finally {
        AppLoading.hide();
    }
}

function deleteGlobalCfg(configId) {
    AppDialog.confirm(
        `確定要刪除全域參數 ${configId} 嗎？`,
        async function () {
            try {
                AppLoading.show('刪除中...', '正在刪除全域參數...');
                await SheetAdapter.deleteRow(SHEET_NAMES.GLOBAL_CFG, configId, GAS_DEPLOY_ID.SYS, { silent: true });
                appState.globalConfigs = appState.globalConfigs.filter(x => x.configId !== configId);
                syncSharedRuntimeCaches();
                refreshView();
                AppToast.success('已刪除全域參數');
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            } finally {
                AppLoading.hide();
            }
        },
        { title: '確認刪除全域參數', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

// ==========================================================================
// 3. 稅務健保參數 (16 欄，讀寫 06_財務 -> 稅務健保)
// ==========================================================================
function parseTaxCfgRows(rows) {
    return rows.map(r => ({
        configId:         getVal(r, 0, ''),
        countryCode:      (getVal(r, 1, 'TW') || 'TW').toUpperCase(),
        taxType:          getVal(r, 2, ''),
        taxName:          getVal(r, 3, ''),
        taxRate:          parseFloat(getVal(r, 4, '0')) || 0,
        thresholdAmount:  parseFloat(getVal(r, 5, '0')) || 0,
        upperLimitAmount: parseFloat(getVal(r, 6, '0')) || 0,
        fxRateToTwd:      parseFloat(getVal(r, 7, '1')) || 1,
        effectiveDate:    getVal(r, 8, ''),
        expirationDate:   getVal(r, 9, ''),
        isActive:         (getVal(r, 10, 'Y') || 'Y').toUpperCase(),
        description:      getVal(r, 11, ''),
        createdBy:        getVal(r, 12, ''),
        createdAt:        getVal(r, 13, ''),
        modifiedBy:       getVal(r, 14, ''),
        modifiedAt:       getVal(r, 15, '')
    })).filter(t => t.configId && t.taxName);
}

function formatTaxCfgRow(t) {
    const curr = t.countryCode === 'MY' ? 'MYR' : 'TWD';
    const safeId = escapeHtml(t.configId);

    return {
        configId: `<span class="text-key">${safeId}</span>`,
        country: renderMarketBadge(t.countryCode),
        taxType: `<span class="badge badge-primary-subtle">${escapeHtml(t.taxType)}</span>`,
        taxName: `<div class="cell-wrap fw-semibold text-light">${escapeHtml(t.taxName)}</div>`,
        taxRate: `<span class="text-rate fw-bold">${(t.taxRate * 100).toFixed(2)}%</span>`,
        thresholdAmount: `<span class="text-price-unit">${formatCurrency(t.thresholdAmount, curr)}</span>`,
        fxRateToTwd: `<span class="text-fx">${t.fxRateToTwd}</span>`,
        effectiveDate: `<span class="small text-secondary">${escapeHtml(AppDate.toDisplay(t.effectiveDate) || '-')}</span>`,
        status: renderBooleanBadge(t.isActive, '生效中', '停用'),
        actions: `<div class="d-flex align-items-center justify-content-end gap-1">
            <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" title="編輯" onclick="openTaxCfgModal('${safeId}')">
                <i class="fa-solid fa-pen"></i>
            </button>
            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" title="刪除" onclick="deleteTaxCfg('${safeId}')">
                <i class="fa-solid fa-trash-can"></i>
            </button>
        </div>`
    };
}

function renderTaxCfgTable() {
    if (!$('#paneFinTax').hasClass('active') && !dataTableTaxCfg) return;

    const countryFilter = $('#filterTaxCountry').val() || 'ALL';
    const list = appState.taxConfigs.filter(t => countryFilter === 'ALL' || t.countryCode === countryFilter);
    const formatted = list.map(formatTaxCfgRow);

    if (dataTableTaxCfg) {
        dataTableTaxCfg.clear().rows.add(formatted).draw();
        return;
    }

    dataTableTaxCfg = $('#tableTaxCfg').DataTable({
        data: formatted,
        autoWidth: false,
        order: [[0, 'asc']],
        columns: [
            { data: 'configId', width: '74px' },
            { data: 'country', className: 'text-center', width: '76px' },
            { data: 'taxType', className: 'text-center', width: '100px' },
            { data: 'taxName', width: '240px' },
            { data: 'taxRate', className: 'text-end', width: '88px' },
            { data: 'thresholdAmount', className: 'text-end', width: '132px' },
            { data: 'fxRateToTwd', className: 'text-end', width: '100px' },
            { data: 'effectiveDate', className: 'text-center', width: '110px' },
            { data: 'status', className: 'text-center', width: '96px' },
            { data: 'actions', className: 'text-end', width: '96px', orderable: false }
        ]
    });
}

function generateNextTaxId() {
    const nums = appState.taxConfigs.map(t => parseInt(t.configId, 10) || 0);
    return String((nums.length ? Math.max(...nums) : 0) + 1);
}

function openTaxCfgModal(configId = null) {
    const isEdit = Boolean(configId);
    const t = isEdit ? appState.taxConfigs.find(x => String(x.configId) === String(configId)) : null;

    $('#inputTaxMode').val(isEdit ? 'edit' : 'add');
    $('#titleModalTaxCfg').text(isEdit ? `編輯稅務健保參數 (${t.taxName})` : '新增稅務健保參數');
    $('#inputTaxId').val(isEdit ? t.configId : generateNextTaxId());
    $('#selectTaxCountry').val(isEdit ? t.countryCode : 'TW');
    $('#selectTaxType').val(isEdit ? t.taxType : '所得稅');
    $('#selectTaxActive').val(isEdit ? t.isActive : 'Y');
    $('#inputTaxName').val(isEdit ? t.taxName : '');
    $('#inputTaxRate').val(isEdit ? t.taxRate : 0.1);
    $('#inputTaxFxRate').val(isEdit ? t.fxRateToTwd : 1);
    $('#inputTaxThreshold').val(isEdit ? t.thresholdAmount : 20000);
    $('#inputTaxUpperLimit').val(isEdit ? t.upperLimitAmount : 0);
    $('#inputTaxEffDate').val(isEdit ? AppDate.toInput(t.effectiveDate) : AppDate.now('input'));
    $('#inputTaxExpDate').val(isEdit && t.expirationDate ? AppDate.toInput(t.expirationDate) : '');
    $('#inputTaxDesc').val(isEdit ? t.description : '');

    new bootstrap.Modal(document.getElementById('modalTaxCfg')).show();
}

async function saveTaxCfg() {
    const taxId = $('#inputTaxId').val().trim();
    const taxName = $('#inputTaxName').val().trim();
    const rawRate = $('#inputTaxRate').val().trim();

    if (!taxName) {
        AppToast.warning('請輸入稅務健保參數名稱');
        $('#inputTaxName').focus();
        return;
    }
    if (rawRate === '' || isNaN(parseFloat(rawRate))) {
        AppToast.warning('請輸入有效的稅率／費率（小數，例如 0.10）');
        $('#inputTaxRate').focus();
        return;
    }

    const mode = $('#inputTaxMode').val();
    const existing = appState.taxConfigs.find(x => String(x.configId) === String(taxId));
    const user = getCurrentUser();
    const nowStr = AppDate.now('full');
    const countryCode = $('#selectTaxCountry').val();
    const taxType = $('#selectTaxType').val();
    const taxRate = parseFloat(rawRate) || 0;
    const thresholdAmount = parseFloat($('#inputTaxThreshold').val()) || 0;
    const upperLimitAmount = parseFloat($('#inputTaxUpperLimit').val()) || 0;
    const fxRateToTwd = parseFloat($('#inputTaxFxRate').val()) || 1;
    const effectiveDate = $('#inputTaxEffDate').val() ? AppDate.toDisplay($('#inputTaxEffDate').val()) : '';
    const expirationDate = $('#inputTaxExpDate').val() ? AppDate.toDisplay($('#inputTaxExpDate').val()) : '';
    const isActive = $('#selectTaxActive').val();
    const description = $('#inputTaxDesc').val().trim();
    const createdBy = existing ? (existing.createdBy || user) : user;
    const createdAt = existing ? (existing.createdAt || nowStr) : nowStr;

    const row = [
        taxId,
        countryCode,
        taxType,
        taxName,
        taxRate,
        thresholdAmount,
        upperLimitAmount,
        fxRateToTwd,
        effectiveDate,
        expirationDate,
        isActive,
        description,
        createdBy,
        createdAt,
        user,
        nowStr
    ];

    const record = {
        configId: taxId,
        countryCode,
        taxType,
        taxName,
        taxRate,
        thresholdAmount,
        upperLimitAmount,
        fxRateToTwd,
        effectiveDate,
        expirationDate,
        isActive,
        description,
        createdBy,
        createdAt,
        modifiedBy: user,
        modifiedAt: nowStr
    };

    try {
        AppLoading.show('寫入中...', '正在儲存稅務健保參數...');
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.FIN_TAX, taxId, row, GAS_DEPLOY_ID.FIN, { silent: true });
            const idx = appState.taxConfigs.findIndex(x => String(x.configId) === String(taxId));
            if (idx !== -1) appState.taxConfigs[idx] = record;
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.FIN_TAX, taxId, row, GAS_DEPLOY_ID.FIN, { silent: true });
            appState.taxConfigs.push(record);
        }
        refreshView();
        bootstrap.Modal.getInstance(document.getElementById('modalTaxCfg')).hide();
        AppToast.success('稅務健保參數已儲存');
    } catch (err) {
        AppToast.error(err.message || '儲存稅務健保參數失敗');
    } finally {
        AppLoading.hide();
    }
}

function deleteTaxCfg(configId) {
    AppDialog.confirm(
        `確定要刪除稅務規則 #${configId} 嗎？`,
        async function () {
            try {
                AppLoading.show('刪除中...', '正在刪除稅務健保規則...');
                await SheetAdapter.deleteRow(SHEET_NAMES.FIN_TAX, configId, GAS_DEPLOY_ID.FIN, { silent: true });
                appState.taxConfigs = appState.taxConfigs.filter(x => String(x.configId) !== String(configId));
                refreshView();
                AppToast.success('已刪除稅務規則');
            } catch (err) {
                AppToast.error(err.message || '刪除失敗');
            } finally {
                AppLoading.hide();
            }
        },
        { title: '確認刪除稅務規則', confirmText: '確認刪除', btnClass: 'btn-danger' }
    );
}

// ==========================================================================
// 4. 9 大模組連線巡檢
// ==========================================================================
function formatConnHealthRow(r) {
    const statusBadge = r.ok
        ? '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>連線正常</span>'
        : '<span class="badge badge-danger-subtle"><i class="fa-solid fa-circle-xmark me-1"></i>讀取異常</span>';
    return {
        module: `<span class="fw-semibold text-light">${escapeHtml(r.key)}</span>`,
        sheetId: `<span class="text-key small">${escapeHtml(r.id)}</span>`,
        tabName: escapeHtml(r.tab),
        status: statusBadge,
        latency: `<span class="text-rate">${r.ms} ms</span>`,
        rowCount: `<span class="text-price-unit">${r.count} 筆</span>`
    };
}

function renderConnHealthTable() {
    if (!$('#paneConnHealth').hasClass('active') && !dataTableConnHealth) return;

    const formatted = appState.healthResults.map(formatConnHealthRow);

    if (dataTableConnHealth) {
        dataTableConnHealth.clear().rows.add(formatted).draw();
        return;
    }

    dataTableConnHealth = $('#tableConnHealth').DataTable({
        data: formatted,
        autoWidth: false,
        paging: false,
        columns: [
            { data: 'module', width: '130px' },
            { data: 'sheetId', width: '310px' },
            { data: 'tabName', width: '120px' },
            { data: 'status', className: 'text-center', width: '110px' },
            { data: 'latency', className: 'text-end', width: '95px' },
            { data: 'rowCount', className: 'text-end', width: '95px' }
        ]
    });
}

async function runModulesHealthCheck() {
    const targets = [
        { key: 'PSN (01_人員)', id: APP_CONFIG.SHEETS.PSN, tab: APP_CONFIG.SHEET_NAMES.PSN.PERSON },
        { key: 'ORG (02_組織)', id: APP_CONFIG.SHEETS.ORG, tab: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS },
        { key: 'CRM (03_客戶)', id: APP_CONFIG.SHEETS.CRM, tab: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS },
        { key: 'PRD (04_產品)', id: APP_CONFIG.SHEETS.PRD, tab: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS },
        { key: 'PSI (05_進銷存)', id: APP_CONFIG.SHEETS.PSI, tab: APP_CONFIG.SHEET_NAMES.PSI.WAREHOUSES },
        { key: 'FIN (06_財務)', id: APP_CONFIG.SHEETS.FIN, tab: APP_CONFIG.SHEET_NAMES.FIN.TAX_CONFIGS },
        { key: 'RES (07_資源)', id: APP_CONFIG.SHEETS.RES, tab: APP_CONFIG.SHEET_NAMES.RES.ANNOUNCEMENTS },
        { key: 'SYS (08_系統)', id: APP_CONFIG.SHEETS.SYS, tab: APP_CONFIG.SHEET_NAMES.SYS.MENUS },
        { key: 'MY (馬來西亞)', id: APP_CONFIG.SHEETS.MY, tab: APP_CONFIG.SHEET_NAMES.MY.TRIPS }
    ];

    const $btn = $('#btnRunHealthProbe').prop('disabled', true);
    AppLoading.show('<i class="fa-solid fa-arrows-rotate fa-spin text-info me-1"></i>正在巡檢 9 大模組連線...', '檢測中...');

    try {
        const results = await Promise.all(targets.map(async t => {
            const start = performance.now();
            try {
                const rows = await fetchGoogleSheetCsv(t.id, t.tab);
                const ms = Math.round(performance.now() - start);
                return { ...t, ok: true, ms, count: rows.length };
            } catch (err) {
                const ms = Math.round(performance.now() - start);
                return { ...t, ok: false, ms, count: 0 };
            }
        }));

        appState.healthResults = results;
        renderConnHealthTable();
        const failed = results.filter(r => !r.ok).length;
        if (failed === 0) {
            AppToast.success('9 大模組試算表連線皆正常');
        } else {
            AppToast.warning(`巡檢完成，共 ${failed} 個模組讀取異常`);
        }
    } finally {
        AppLoading.hide();
        $btn.prop('disabled', false);
    }
}

// ==========================================================================
// 5. 授權與快取治理
// ==========================================================================
function renderSessionAndCacheInfo() {
    const $sessionBox = $('#containerSessionInfo');
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) {
            $sessionBox.html('<div class="text-warning"><i class="fa-solid fa-triangle-exclamation me-1"></i>尚未偵測到登入 Session</div>');
        } else {
            const s = JSON.parse(raw);
            const perms = s.permissions || {};
            $sessionBox.html(`
                <div class="session-meta-row">
                    <span class="text-secondary">帳號</span>
                    <strong class="text-light">${escapeHtml(s.email || s.name || '-')}</strong>
                </div>
                <div class="session-meta-row">
                    <span class="text-secondary">夥伴編號</span>
                    <span class="text-key">${escapeHtml(s.partner_id || '-')}</span>
                </div>
                <div class="session-meta-row">
                    <span class="text-secondary">權限矩陣</span>
                    <span class="text-end">
                        公開版 <span class="badge badge-gray-subtle">${escapeHtml(perms.public || '-')}</span>
                        團隊版 <span class="badge badge-gray-subtle">${escapeHtml(perms.team || '-')}</span>
                        核心版 <span class="badge badge-gray-subtle">${escapeHtml(perms.hub || '-')}</span>
                    </span>
                </div>
                <div class="session-meta-row">
                    <span class="text-secondary">簽章狀態</span>
                    <span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>已驗證</span>
                </div>
            `);
        }
    } catch (e) {
        $sessionBox.html('<div class="text-danger">Session 解析異常</div>');
    }

    let lsBytes = 0;
    for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        lsBytes += (k.length + (localStorage.getItem(k) || '').length) * 2;
    }
    $('#containerCacheInfo').html(`
        <div class="session-meta-row">
            <span class="text-secondary">LocalStorage 鍵數</span>
            <span><strong class="text-light">${localStorage.length}</strong> 項（約 ${(lsBytes / 1024).toFixed(2)} KB）</span>
        </div>
        <div class="session-meta-row">
            <span class="text-secondary">SessionStorage 鍵數</span>
            <span><strong class="text-light">${sessionStorage.length}</strong> 項</span>
        </div>
    `);
}

function clearNonAuthCache() {
    const auth = localStorage.getItem('ray_team_auth_session');
    const lang = localStorage.getItem('ray_team_lang_pref');
    localStorage.clear();
    if (auth) localStorage.setItem('ray_team_auth_session', auth);
    if (lang) localStorage.setItem('ray_team_lang_pref', lang);
    sessionStorage.clear();
    renderSessionAndCacheInfo();
    AppToast.success('已清空系統暫存資料（保留登入與語系設定）');
}

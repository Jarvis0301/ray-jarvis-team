// ==========================================================================
// 核心版：全域配置中台 (hub/js/sys-config.js)
// 管理資料表：
//   - 07_系統 -> 業績日曆 (sys_performance_calendars, 14 欄)
//   - 07_系統 -> 全域參數 (sys_global_configs, 13 欄)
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
    taxConfigs: []
};

let isInitialized = false;

window.addEventListener('AppReady', async () => {
    if (isInitialized) return;
    isInitialized = true;
    bindUIEvents();
    await fetchAllConfigData();
    renderSessionAndCacheInfo();
});

function bindUIEvents() {
    $('#filterPerfCalRegion').on('change', renderPerfCalTable);
    $('#filterGlobalCfgGroup, #filterGlobalCfgRegion').on('change', renderGlobalCfgTable);
    $('#filterTaxCountry').on('change', renderTaxCfgTable);

    $('#calClosingDate').on('change', function () {
        const d = $(this).val();
        if (d && !$('#calClosingCutoff').val()) {
            $('#calClosingCutoff').val(`${d.replace(/-/g, '/')} 20:00:00`);
        }
    });

    $('#calSuppDate').on('change', function () {
        const d = $(this).val();
        if (d && !$('#calSuppCutoff').val()) {
            $('#calSuppCutoff').val(`${d.replace(/-/g, '/')} 20:00:00`);
        }
    });
}

async function manualSyncSheetsData(btn) {
    const $btn = $(btn);
    const $icon = $btn.find('i');
    $icon.addClass('fa-spin');
    try {
        await fetchAllConfigData();
        AppToast.success('已完成全域配置資料庫同步');
    } finally {
        $icon.removeClass('fa-spin');
    }
}

async function fetchAllConfigData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步全域配置資料庫...', '讀取業績日曆、全域參數與稅務健保...');
    try {
        const [rawCal, rawGlobal, rawTax] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.PERF_CAL).catch(err => { console.warn('[sys-config] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.SYS, SHEET_NAMES.GLOBAL_CFG).catch(err => { console.warn('[sys-config] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.FIN, SHEET_NAMES.FIN_TAX).catch(err => { console.warn('[sys-config] 雲端資料讀取失敗:', err); return []; })
        ]);

        appState.perfCalendars = parsePerfCalRows(rawCal);
        appState.globalConfigs = parseGlobalCfgRows(rawGlobal);
        appState.taxConfigs = parseTaxCfgRows(rawTax);

        if (window.AppDate && typeof AppDate.initPerfCalendars === 'function') {
            AppDate.initPerfCalendars(appState.perfCalendars);
        }
        window.APP_GLOBAL_CONFIGS = appState.globalConfigs;

        renderPerfCalTable();
        renderGlobalCfgTable();
        renderTaxCfgTable();
    } catch (err) {
        console.error('讀取全域配置資料失敗:', err);
        AppToast.error('無法讀取雲端試算表，請檢查連線與權限設定');
    } finally {
        AppLoading.hide();
    }
}

// ==========================================================================
// 1. 業績日曆 (14 欄)
// ==========================================================================
function parsePerfCalRows(rows) {
    return rows.map(r => ({
        calendar_id:       getVal(r, 0, ''),
        region_code:       (getVal(r, 1, 'TW') || 'TW').toUpperCase(),
        calc_month:        getVal(r, 2, ''),
        period_start_at:   getVal(r, 3, ''),
        closing_date:      getVal(r, 4, ''),
        closing_cutoff_at: getVal(r, 5, ''),
        supp_date:         getVal(r, 6, ''),
        supp_cutoff_at:    getVal(r, 7, ''),
        holiday_notes:     getVal(r, 8, ''),
        is_sealed:         (getVal(r, 9, 'N') || 'N').toUpperCase(),
        created_by:        getVal(r, 10, ''),
        created_at:        getVal(r, 11, ''),
        modified_by:       getVal(r, 12, ''),
        modified_at:       getVal(r, 13, '')
    })).filter(c => c.calendar_id && /^\d{4}-\d{2}$/.test(c.calc_month));
}

function renderPerfCalTable() {
    const regionFilter = $('#filterPerfCalRegion').val() || 'ALL';
    const list = appState.perfCalendars
        .filter(c => regionFilter === 'ALL' || c.region_code === regionFilter)
        .sort((a, b) => b.calc_month.localeCompare(a.calc_month) || a.region_code.localeCompare(b.region_code));

    const $tbody = $('#perfCalTableBody').empty();
    if (!list.length) {
        $tbody.html('<tr><td colspan="8" class="text-center text-muted py-4">此市場目前尚無業績日曆設定，請點擊右上方「新增業績日曆」建立</td></tr>');
        return;
    }

    list.forEach(c => {
        const regBadge = c.region_code === 'MY'
            ? '<span class="badge badge-warning-subtle">MY 馬來西亞</span>'
            : '<span class="badge badge-info-subtle">TW 台灣</span>';
        const sealBadge = c.is_sealed === 'Y'
            ? '<span class="badge badge-secondary-subtle">已封存</span>'
            : '<span class="badge badge-success-subtle">營運中</span>';

        $tbody.append(`
            <tr>
                <td>${regBadge}</td>
                <td class="fw-bold font-monospace text-light">${escapeHtml(c.calc_month)}</td>
                <td class="font-monospace small">${escapeHtml(c.period_start_at)}</td>
                <td class="font-monospace text-info">${escapeHtml(c.closing_date)}</td>
                <td class="font-monospace text-warning">${escapeHtml(c.supp_date)}</td>
                <td>${sealBadge}</td>
                <td class="small text-muted">${escapeHtml(c.holiday_notes || '-')}</td>
                <td class="text-end text-nowrap">
                    <button type="button" class="btn btn-outline-warning btn-sm me-1" onclick="openPerfCalModal('${escapeHtml(c.calendar_id)}')">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button type="button" class="btn btn-outline-danger btn-sm" onclick="deletePerfCal('${escapeHtml(c.calendar_id)}')">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `);
    });
}

function generateUuidLike() {
    if (window.crypto && typeof crypto.randomUUID === 'function') {
        return crypto.randomUUID();
    }
    return `CAL-${AppDate.toClean8()}-${String(Date.now()).slice(-6)}`;
}

function openPerfCalModal(calendarId = null) {
    const isEdit = Boolean(calendarId);
    const c = isEdit ? appState.perfCalendars.find(x => x.calendar_id === calendarId) : null;
    const defaultRegion = $('#filterPerfCalRegion').val() === 'MY' ? 'MY' : 'TW';

    $('#perfCalMode').val(isEdit ? 'edit' : 'add');
    $('#modalPerfCalModalTitle').text(isEdit ? `編輯業績日曆 (${c.region_code} ${c.calc_month})` : '新增業績日曆');
    $('#calId').val(isEdit ? c.calendar_id : generateUuidLike());
    $('#calRegion').val(isEdit ? c.region_code : defaultRegion);
    $('#calMonth').val(isEdit ? c.calc_month : AppDate.now('month'));
    $('#calStartAt').val(isEdit ? c.period_start_at : '');
    $('#calClosingDate').val(isEdit ? AppDate.toInput(c.closing_date) : '');
    $('#calClosingCutoff').val(isEdit ? c.closing_cutoff_at : '');
    $('#calSuppDate').val(isEdit ? AppDate.toInput(c.supp_date) : '');
    $('#calSuppCutoff').val(isEdit ? c.supp_cutoff_at : '');
    $('#calIsSealed').val(isEdit ? c.is_sealed : 'N');
    $('#calNotes').val(isEdit ? c.holiday_notes : '');

    new bootstrap.Modal(document.getElementById('modalPerfCal')).show();
}

async function savePerfCal() {
    const form = document.getElementById('formPerfCal');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }
    const mode = $('#perfCalMode').val();
    const calId = $('#calId').val().trim();
    const region = $('#calRegion').val();
    const calcMonth = $('#calMonth').val();
    const existing = appState.perfCalendars.find(x => x.calendar_id === calId);
    const user = getCurrentUser();
    const nowStr = AppDate.now('full');

    const row = [
        calId,
        region,
        calcMonth,
        $('#calStartAt').val().trim(),
        AppDate.toDisplay($('#calClosingDate').val()),
        $('#calClosingCutoff').val().trim(),
        AppDate.toDisplay($('#calSuppDate').val()),
        $('#calSuppCutoff').val().trim(),
        $('#calNotes').val().trim(),
        $('#calIsSealed').val(),
        existing ? (existing.created_by || user) : user,
        existing ? (existing.created_at || nowStr) : nowStr,
        user,
        nowStr
    ];

    try {
        AppLoading.show('寫入中...', '正在更新業績日曆...');
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.PERF_CAL, calId, row, GAS_DEPLOY_ID.SYS, { silent: true });
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.PERF_CAL, calId, row, GAS_DEPLOY_ID.SYS, { silent: true });
        }
        bootstrap.Modal.getInstance(document.getElementById('modalPerfCal')).hide();
        AppToast.success('業績日曆已成功儲存');
        await fetchAllConfigData();
    } catch (err) {
        AppToast.error(err.message || '儲存業績日曆失敗');
    } finally {
        AppLoading.hide();
    }
}

function deletePerfCal(calendarId) {
    AppDialog.confirm(
        `確定要刪除業績日曆 ${calendarId} 嗎？`,
        async function () {
            try {
                AppLoading.show('刪除中...', '正在移除業績日曆...');
                await SheetAdapter.deleteRow(SHEET_NAMES.PERF_CAL, calendarId, GAS_DEPLOY_ID.SYS, { silent: true });
                AppToast.success('已刪除該筆業績日曆');
                await fetchAllConfigData();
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
        config_id:    getVal(r, 0, ''),
        config_group: (getVal(r, 1, 'SYS') || 'SYS').toUpperCase(),
        region_code:  (getVal(r, 2, 'ALL') || 'ALL').toUpperCase(),
        config_key:   getVal(r, 3, ''),
        config_value: getVal(r, 4, ''),
        value_type:   (getVal(r, 5, 'STRING') || 'STRING').toUpperCase(),
        unit_label:   getVal(r, 6, ''),
        description:  getVal(r, 7, ''),
        is_active:    (getVal(r, 8, 'Y') || 'Y').toUpperCase(),
        created_by:   getVal(r, 9, ''),
        created_at:   getVal(r, 10, ''),
        modified_by:  getVal(r, 11, ''),
        modified_at:  getVal(r, 12, '')
    })).filter(c => c.config_id && c.config_id !== 'config_id' && c.config_key);
}

function renderGlobalCfgTable() {
    const groupFilter = $('#filterGlobalCfgGroup').val() || 'ALL';
    const regFilter = $('#filterGlobalCfgRegion').val() || 'ALL_REGIONS';
    const list = appState.globalConfigs.filter(c => {
        if (groupFilter !== 'ALL' && c.config_group !== groupFilter) return false;
        if (regFilter !== 'ALL_REGIONS' && c.region_code !== regFilter) return false;
        return true;
    });

    const $tbody = $('#globalCfgTableBody').empty();
    if (!list.length) {
        $tbody.html('<tr><td colspan="8" class="text-center text-muted py-4">尚無符合條件的全域業務參數</td></tr>');
        return;
    }

    list.forEach(c => {
        const regBadge = c.region_code === 'MY'
            ? '<span class="badge badge-warning-subtle">MY</span>'
            : (c.region_code === 'TW' ? '<span class="badge badge-info-subtle">TW</span>' : '<span class="badge badge-secondary-subtle">ALL</span>');
        const activeBadge = c.is_active === 'Y'
            ? '<span class="badge badge-success-subtle">啟用</span>'
            : '<span class="badge badge-secondary-subtle">停用</span>';

        $tbody.append(`
            <tr>
                <td class="font-monospace text-secondary">${escapeHtml(c.config_id)}</td>
                <td><span class="badge badge-primary-subtle">${escapeHtml(c.config_group)}</span></td>
                <td>${regBadge}</td>
                <td class="font-monospace fw-bold text-light">${escapeHtml(c.config_key)}</td>
                <td class="fw-bold text-warning">${escapeHtml(c.config_value)} <span class="text-muted small">${escapeHtml(c.unit_label)}</span></td>
                <td class="small text-muted">${escapeHtml(c.description || '-')}</td>
                <td>${activeBadge}</td>
                <td class="text-end text-nowrap">
                    <button type="button" class="btn btn-outline-warning btn-sm me-1" onclick="openGlobalCfgModal('${escapeHtml(c.config_id)}')">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button type="button" class="btn btn-outline-danger btn-sm" onclick="deleteGlobalCfg('${escapeHtml(c.config_id)}')">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `);
    });
}

function generateNextCfgId() {
    const nums = appState.globalConfigs
        .map(c => parseInt(String(c.config_id).replace(/\D+/g, ''), 10) || 0);
    const next = (nums.length ? Math.max(...nums) : 0) + 1;
    return `CFG-${String(next).padStart(3, '0')}`;
}

function openGlobalCfgModal(configId = null) {
    const isEdit = Boolean(configId);
    const c = isEdit ? appState.globalConfigs.find(x => x.config_id === configId) : null;

    $('#cfgMode').val(isEdit ? 'edit' : 'add');
    $('#modalGlobalCfgModalTitle').text(isEdit ? `編輯全域參數 (${c.config_key})` : '新增全域參數');
    $('#cfgId').val(isEdit ? c.config_id : generateNextCfgId());
    $('#cfgGroup').val(isEdit ? c.config_group : 'SYS');
    $('#cfgRegion').val(isEdit ? c.region_code : 'ALL');
    $('#cfgKey').val(isEdit ? c.config_key : '');
    $('#cfgValue').val(isEdit ? c.config_value : '');
    $('#cfgType').val(isEdit ? c.value_type : 'NUMBER');
    $('#cfgUnit').val(isEdit ? c.unit_label : '');
    $('#cfgDesc').val(isEdit ? c.description : '');
    $('#cfgActive').val(isEdit ? c.is_active : 'Y');

    new bootstrap.Modal(document.getElementById('modalGlobalCfg')).show();
}

async function saveGlobalCfg() {
    const form = document.getElementById('formGlobalCfg');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }
    const mode = $('#cfgMode').val();
    const cfgId = $('#cfgId').val().trim();
    const existing = appState.globalConfigs.find(x => x.config_id === cfgId);
    const user = getCurrentUser();
    const nowStr = AppDate.now('full');

    const row = [
        cfgId,
        $('#cfgGroup').val(),
        $('#cfgRegion').val(),
        $('#cfgKey').val().trim(),
        $('#cfgValue').val().trim(),
        $('#cfgType').val(),
        $('#cfgUnit').val().trim(),
        $('#cfgDesc').val().trim(),
        $('#cfgActive').val(),
        existing ? (existing.created_by || user) : user,
        existing ? (existing.created_at || nowStr) : nowStr,
        user,
        nowStr
    ];

    try {
        AppLoading.show('寫入中...', '正在儲存全域業務參數...');
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.GLOBAL_CFG, cfgId, row, GAS_DEPLOY_ID.SYS, { silent: true });
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.GLOBAL_CFG, cfgId, row, GAS_DEPLOY_ID.SYS, { silent: true });
        }
        bootstrap.Modal.getInstance(document.getElementById('modalGlobalCfg')).hide();
        AppToast.success('全域參數已成功儲存');
        await fetchAllConfigData();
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
                AppLoading.show('刪除中...', '正在移除全域參數...');
                await SheetAdapter.deleteRow(SHEET_NAMES.GLOBAL_CFG, configId, GAS_DEPLOY_ID.SYS, { silent: true });
                AppToast.success('已刪除該筆全域參數');
                await fetchAllConfigData();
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
        config_id:          getVal(r, 0, ''),
        country_code:       (getVal(r, 1, 'TW') || 'TW').toUpperCase(),
        tax_type:           getVal(r, 2, ''),
        tax_name:           getVal(r, 3, ''),
        tax_rate:           parseFloat(getVal(r, 4, '0')) || 0,
        threshold_amount:   parseFloat(getVal(r, 5, '0')) || 0,
        upper_limit_amount: parseFloat(getVal(r, 6, '0')) || 0,
        fx_rate_to_twd:     parseFloat(getVal(r, 7, '1')) || 1,
        effective_date:     getVal(r, 8, ''),
        expiration_date:    getVal(r, 9, ''),
        is_active:          (getVal(r, 10, 'Y') || 'Y').toUpperCase(),
        description:        getVal(r, 11, ''),
        created_by:         getVal(r, 12, ''),
        created_at:         getVal(r, 13, ''),
        modified_by:        getVal(r, 14, ''),
        modified_at:        getVal(r, 15, '')
    })).filter(t => t.config_id && t.tax_name);
}

function renderTaxCfgTable() {
    const countryFilter = $('#filterTaxCountry').val() || 'ALL';
    const list = appState.taxConfigs.filter(t => countryFilter === 'ALL' || t.country_code === countryFilter);

    const $tbody = $('#taxCfgTableBody').empty();
    if (!list.length) {
        $tbody.html('<tr><td colspan="10" class="text-center text-muted py-4">尚無稅務健保參數資料</td></tr>');
        return;
    }

    list.forEach(t => {
        const regBadge = t.country_code === 'MY'
            ? '<span class="badge badge-warning-subtle">MY 馬來西亞</span>'
            : '<span class="badge badge-info-subtle">TW 台灣</span>';
        const activeBadge = t.is_active === 'Y'
            ? '<span class="badge badge-success-subtle">生效中</span>'
            : '<span class="badge badge-secondary-subtle">停用</span>';
        const curr = t.country_code === 'MY' ? 'MYR' : 'TWD';

        $tbody.append(`
            <tr>
                <td class="font-monospace text-secondary">${escapeHtml(t.config_id)}</td>
                <td>${regBadge}</td>
                <td><span class="badge badge-primary-subtle">${escapeHtml(t.tax_type)}</span></td>
                <td class="fw-bold text-light">${escapeHtml(t.tax_name)}</td>
                <td class="font-monospace text-warning fw-bold">${(t.tax_rate * 100).toFixed(2)}%</td>
                <td class="font-monospace">${formatCurrency(t.threshold_amount, curr)}</td>
                <td class="font-monospace">${t.fx_rate_to_twd}</td>
                <td class="font-monospace small">${escapeHtml(t.effective_date || '-')}</td>
                <td>${activeBadge}</td>
                <td class="text-end text-nowrap">
                    <button type="button" class="btn btn-outline-warning btn-sm me-1" onclick="openTaxCfgModal('${escapeHtml(t.config_id)}')">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button type="button" class="btn btn-outline-danger btn-sm" onclick="deleteTaxCfg('${escapeHtml(t.config_id)}')">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `);
    });
}

function generateNextTaxId() {
    const nums = appState.taxConfigs.map(t => parseInt(t.config_id, 10) || 0);
    return String((nums.length ? Math.max(...nums) : 0) + 1);
}

function openTaxCfgModal(configId = null) {
    const isEdit = Boolean(configId);
    const t = isEdit ? appState.taxConfigs.find(x => String(x.config_id) === String(configId)) : null;

    $('#taxMode').val(isEdit ? 'edit' : 'add');
    $('#modalTaxCfgModalTitle').text(isEdit ? `編輯稅務健保參數 (${t.tax_name})` : '新增稅務健保參數');
    $('#taxId').val(isEdit ? t.config_id : generateNextTaxId());
    $('#taxCountry').val(isEdit ? t.country_code : 'TW');
    $('#taxType').val(isEdit ? t.tax_type : '所得稅');
    $('#taxActive').val(isEdit ? t.is_active : 'Y');
    $('#taxName').val(isEdit ? t.tax_name : '');
    $('#taxRate').val(isEdit ? t.tax_rate : 0.1);
    $('#taxFxRate').val(isEdit ? t.fx_rate_to_twd : 1);
    $('#taxThreshold').val(isEdit ? t.threshold_amount : 20000);
    $('#taxUpperLimit').val(isEdit ? t.upper_limit_amount : 0);
    $('#taxEffDate').val(isEdit ? AppDate.toInput(t.effective_date) : AppDate.now('input'));
    $('#taxExpDate').val(isEdit && t.expiration_date ? AppDate.toInput(t.expiration_date) : '');
    $('#taxDesc').val(isEdit ? t.description : '');

    new bootstrap.Modal(document.getElementById('modalTaxCfg')).show();
}

async function saveTaxCfg() {
    const form = document.getElementById('formTaxCfg');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }
    const mode = $('#taxMode').val();
    const taxId = $('#taxId').val().trim();
    const existing = appState.taxConfigs.find(x => String(x.config_id) === String(taxId));
    const user = getCurrentUser();
    const nowStr = AppDate.now('full');

    const row = [
        taxId,
        $('#taxCountry').val(),
        $('#taxType').val(),
        $('#taxName').val().trim(),
        parseFloat($('#taxRate').val()) || 0,
        parseFloat($('#taxThreshold').val()) || 0,
        parseFloat($('#taxUpperLimit').val()) || 0,
        parseFloat($('#taxFxRate').val()) || 1,
        $('#taxEffDate').val() ? AppDate.toDisplay($('#taxEffDate').val()) : '',
        $('#taxExpDate').val() ? AppDate.toDisplay($('#taxExpDate').val()) : '',
        $('#taxActive').val(),
        $('#taxDesc').val().trim(),
        existing ? (existing.created_by || user) : user,
        existing ? (existing.created_at || nowStr) : nowStr,
        user,
        nowStr
    ];

    try {
        AppLoading.show('寫入中...', '正在更新稅務健保參數...');
        if (mode === 'edit') {
            await SheetAdapter.updateRow(SHEET_NAMES.FIN_TAX, taxId, row, GAS_DEPLOY_ID.FIN, { silent: true });
        } else {
            await SheetAdapter.createRow(SHEET_NAMES.FIN_TAX, taxId, row, GAS_DEPLOY_ID.FIN, { silent: true });
        }
        bootstrap.Modal.getInstance(document.getElementById('modalTaxCfg')).hide();
        AppToast.success('稅務健保參數已成功儲存');
        await fetchAllConfigData();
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
                AppLoading.show('刪除中...', '正在移除稅務健保規則...');
                await SheetAdapter.deleteRow(SHEET_NAMES.FIN_TAX, configId, GAS_DEPLOY_ID.FIN, { silent: true });
                AppToast.success('已刪除該筆稅務規則');
                await fetchAllConfigData();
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
    const $tbody = $('#connHealthTableBody').html('<tr><td colspan="6" class="text-center text-info py-3"><i class="fa-solid fa-spinner fa-spin me-1"></i>正在逐一探測 9 大模組連線...</td></tr>');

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

    $tbody.empty();
    results.forEach(r => {
        const badge = r.ok
            ? '<span class="badge badge-success-subtle">連線正常</span>'
            : '<span class="badge badge-danger-subtle">讀取異常</span>';
        $tbody.append(`
            <tr>
                <td class="fw-bold text-light">${escapeHtml(r.key)}</td>
                <td class="font-monospace small text-secondary">${escapeHtml(r.id)}</td>
                <td>${escapeHtml(r.tab)}</td>
                <td>${badge}</td>
                <td class="font-monospace">${r.ms} ms</td>
                <td class="font-monospace">${r.count} 筆</td>
            </tr>
        `);
    });
    $btn.prop('disabled', false);
}

// ==========================================================================
// 5. Session 與快取治理
// ==========================================================================
function renderSessionAndCacheInfo() {
    const $sessionBox = $('#sessionInfoContainer');
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) {
            $sessionBox.html('<div class="text-warning">尚未偵測到登入 Session</div>');
        } else {
            const s = JSON.parse(raw);
            const perms = s.permissions || {};
            $sessionBox.html(`
                <div class="mb-2">帳號：<strong class="text-light">${escapeHtml(s.email || s.name || '-')}</strong></div>
                <div class="mb-2">夥伴編號：<span class="font-monospace text-info">${escapeHtml(s.partner_id || '-')}</span></div>
                <div class="mb-2">權限矩陣：公開版 <code>${escapeHtml(perms.public || '-')}</code> / 團隊版 <code>${escapeHtml(perms.team || '-')}</code> / 核心版 <code>${escapeHtml(perms.hub || '-')}</code></div>
                <div>簽章狀態：<span class="badge badge-success-subtle">已驗證</span></div>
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
    $('#cacheInfoContainer').html(`
        <div class="mb-1">LocalStorage 鍵數：<strong>${localStorage.length}</strong> 項（約 ${(lsBytes / 1024).toFixed(2)} KB）</div>
        <div>SessionStorage 鍵數：<strong>${sessionStorage.length}</strong> 項</div>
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
    AppToast.success('已清除系統暫存資料（保留登入與語系設定）');
}

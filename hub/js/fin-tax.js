// hub/js/fin-tax.js
/**
 * =========================================================================
 * 1. 欄位解耦對映轉接器 (Anti-Corruption Layer - sys_api_configs)
 * 隔離 Google 試算表原始中文標頭與前端業務邏輯欄位名
 * =========================================================================
 */
const FIN_TAX_DECOUPLING_MAP = {
    configId: ["config_id", "參數流水號", "流水號", "ID"],
    countryCode: ["country_code", "國家地區", "國別", "國家代碼"],
    taxType: ["tax_type", "參數型態", "扣繳型態", "稅務型態"],
    taxName: ["tax_name", "參數名稱", "稅規名稱", "名稱"],
    taxRate: ["tax_rate", "稅率比率", "費率", "稅率"],
    thresholdAmount: ["threshold_amount", "起扣門檻", "門檻金額"],
    upperLimitAmount: ["upper_limit_amount", "扣費上限", "上限金額"],
    fxRateToTwd: ["fx_rate_to_twd", "折台幣匯率", "匯率基準", "匯率"],
    effectiveDate: ["effective_date", "生效日期", "開始日期"],
    expirationDate: ["expiration_date", "截止日期", "失效日期"],
    isActive: ["is_active", "是否啟用", "啟用狀態", "狀態"],
    description: ["description", "法源說明", "備註說明", "說明"]
};

function resolveDecoupledRow(rawRow, mapping) {
    const resolved = {};
    for (const [propKey, aliases] of Object.entries(mapping)) {
        let matchedVal = undefined;
        for (const alias of aliases) {
            if (rawRow[alias] !== undefined) {
                matchedVal = rawRow[alias];
                break;
            }
        }
        resolved[propKey] = matchedVal !== undefined ? matchedVal : "";
    }
    return resolved;
}

const FIN_SHEET_ID = "1UvCd-xcIbwgK5bK_WR3g-yIofkFs0OfPT8F0Fv5GTcU";
const FIN_TAX_SHEET = "稅務健保";
const FIN_GAS_URL = "https://script.google.com/macros/s/AKfycbwb-U04K5dY0H2nKtHEfZODp6KvwbsTbsqpEIS5CpHXy3N6sca4SIj3KIdrsYzOUB0jzQ/exec";

let taxConfigsDatabase = [];
let dataTableTaxConfigs = null;
let fxChartInstance = null;

async function syncTaxConfigsFromCloud() {
    const url = `https://docs.google.com/spreadsheets/d/${FIN_SHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(FIN_TAX_SHEET)}`;
    try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const csv = await res.text();
        const parsed = Papa.parse(csv, { header: false, skipEmptyLines: true });
        const rows = (parsed.data || []).slice(1);
        taxConfigsDatabase = rows.map(r => ({
            config_id:          String(r[0] || '').trim(),
            country_code:       String(r[1] || 'TW').trim().toUpperCase(),
            tax_type:           String(r[2] || '').trim(),
            tax_name:           String(r[3] || '').trim(),
            tax_rate:           parseFloat(r[4]) || 0,
            threshold_amount:   parseFloat(r[5]) || 0,
            upper_limit_amount: r[6] ? parseFloat(r[6]) : null,
            fx_rate_to_twd:     parseFloat(r[7]) || 1.0,
            effective_date:     String(r[8] || '').trim(),
            expiration_date:    String(r[9] || '').trim() || null,
            is_active:          String(r[10] || 'Y').trim().toUpperCase(),
            description:        String(r[11] || '').trim()
        })).filter(c => c.config_id && c.tax_name);
        if (dataTableTaxConfigs) reloadDataTable();
        if (typeof updateOrbitMetrics === 'function') updateOrbitMetrics();
    } catch (err) {
        console.warn('無法自試算表讀取稅務健保資料:', err);
    }
}

/**
 * =========================================================================
 * 3. 頁面初始化與互動綁定
 * =========================================================================
 */
window.addEventListener('AppReady', async function () {
    initDataTable();
    initFxChart();
    await syncTaxConfigsFromCloud();
    runSandboxCalculation();

    // 沙盒動態事件監聽
    $('input[name="calcCountry"]').on('change', function() {
        const country = $(this).val();
        if (country === 'TW') {
            $('#sandboxCountryLabel').html('🇹🇼 台灣夥伴 (TWD)');
            $('#sandboxCurrencySymbol').text('NT$');
            $('#sandboxBonusInput').val(120000);
            $('#sandboxBonusRange').attr({ min: 5000, max: 1000000, step: 5000 }).val(120000);
        } else {
            $('#sandboxCountryLabel').html('🇲🇾 馬來西亞夥伴 (MYR)');
            $('#sandboxCurrencySymbol').text('RM');
            $('#sandboxBonusInput').val(15000);
            $('#sandboxBonusRange').attr({ min: 500, max: 150000, step: 500 }).val(15000);
        }
        runSandboxCalculation();
    });

    $('#sandboxIdentityType').on('change', function() {
        const type = $(this).val();
        if (type === 'INDIVIDUAL') $('#sandboxIdentityDesc').text('個人自然人 (扣稅+健保)');
        else if (type === 'CORPORATE') $('#sandboxIdentityDesc').text('公司法人/統編 (免代扣)');
        else if (type === 'NON_RESIDENT') $('#sandboxIdentityDesc').text('非居住者 (固定 20%)');
        runSandboxCalculation();
    });

    $('#sandboxBonusInput').on('input', function() {
        const val = parseFloat($(this).val()) || 0;
        $('#sandboxBonusRange').val(val);
        runSandboxCalculation();
    });

    $('#sandboxBonusRange').on('input', function() {
        const val = $(this).val();
        $('#sandboxBonusInput').val(val);
        runSandboxCalculation();
    });

    // 儲存新參數並寫入 06_財務 -> 稅務健保
    $('#btnSaveTaxConfig').on('click', async function() {
        const form = $('#formTaxConfig')[0];
        if (!form.checkValidity()) {
            form.reportValidity();
            return;
        }
        const nextId = String((taxConfigsDatabase.reduce((m, c) => Math.max(m, parseInt(c.config_id, 10) || 0), 0)) + 1);
        const effDate = ($('#formEffectiveDate').val() || '').replace(/-/g, '/');
        const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
        const newConfig = {
            config_id: nextId,
            country_code: $('#formCountryCode').val(),
            tax_type: $('#formTaxType').val(),
            tax_name: $('#formTaxName').val(),
            tax_rate: parseFloat($('#formTaxRate').val()) || 0,
            threshold_amount: parseFloat($('#formThresholdAmount').val()) || 0,
            upper_limit_amount: parseFloat($('#formUpperLimitAmount').val()) || 0,
            fx_rate_to_twd: parseFloat($('#formFxRateToTwd').val()) || 1.0,
            effective_date: effDate,
            expiration_date: '',
            is_active: $('#formIsActive').val(),
            description: $('#formDescription').val()
        };
        const rowData = [
            newConfig.config_id, newConfig.country_code, newConfig.tax_type, newConfig.tax_name,
            newConfig.tax_rate, newConfig.threshold_amount, newConfig.upper_limit_amount,
            newConfig.fx_rate_to_twd, newConfig.effective_date, '', newConfig.is_active,
            newConfig.description, 'SYSTEM', nowStr, 'SYSTEM', nowStr
        ];

        const btn = $(this).prop('disabled', true);
        try {
            await fetch(FIN_GAS_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ action: 'create', sheetName: FIN_TAX_SHEET, key: nextId, rowData })
            });
            await syncTaxConfigsFromCloud();
            bootstrap.Modal.getInstance($('#modalNewTaxConfig')[0]).hide();
            form.reset();
            AppToast.success(`參數「${newConfig.tax_name}」已寫入《06_財務 → 稅務健保》！`);
        } catch (err) {
            AppToast.error('寫入雲端試算表失敗：' + (err.message || err));
        } finally {
            btn.prop('disabled', false);
        }
    });

    // 雲端同步按鈕
    $('#btnSyncCloudConfigs').on('click', async function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>參數同步中...');
        await syncTaxConfigsFromCloud();
        btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>參數已是最新版');
        setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>雲端同步'), 2500);
    });
});

/**
 * =========================================================================
 * 4. 沙盒雙軌即時精算核心 (Calculation Sandbox Engine)
 * =========================================================================
 */
function runSandboxCalculation() {
    const country = $('input[name="calcCountry"]:checked').val();
    const identity = $('#sandboxIdentityType').val();
    const rawAmount = parseFloat($('#sandboxBonusInput').val()) || 0;

    const currSymbol = country === 'TW' ? 'NT$' : 'RM';
    $('#sandboxAmountDisplay').text(`${currSymbol} ${rawAmount.toLocaleString()}`);
    $('#resGrossBonus').text(`${currSymbol} ${rawAmount.toLocaleString()}`);

    let taxRate = 0;
    let taxAmount = 0;
    let nhiRate = 0;
    let nhiAmount = 0;
    let taxLabel = '所得稅扣繳';
    let nhiLabel = '二代健保補充保費';

    if (country === 'TW') {
        // 台灣計算法則
        const cfgTax = taxConfigsDatabase.find(c => c.tax_type === 'TW_INCOME_TAX' && c.is_active === 'Y') || { tax_rate: 0.1, threshold_amount: 20000 };
        const cfgNhi = taxConfigsDatabase.find(c => c.tax_type === 'TW_NHI_2ND' && c.is_active === 'Y') || { tax_rate: 0.0211, threshold_amount: 20000, upper_limit_amount: 10000000 };

        if (identity === 'INDIVIDUAL') {
            // 所得稅 10% (達 20,000 起扣)
            if (rawAmount >= cfgTax.threshold_amount) {
                taxRate = cfgTax.tax_rate;
                taxAmount = Math.round(rawAmount * taxRate);
            }
            taxLabel = `執行業務所得稅 (${(cfgTax.tax_rate * 100).toFixed(1)}%)`;

            // 二代健保 2.11% (達 20,000 起扣，上限 1000 萬)
            if (rawAmount >= cfgNhi.threshold_amount) {
                nhiRate = cfgNhi.tax_rate;
                const subjectAmount = Math.min(rawAmount, cfgNhi.upper_limit_amount || 10000000);
                nhiAmount = Math.round(subjectAmount * nhiRate);
            }
            nhiLabel = `二代健保補充保費 (${(cfgNhi.tax_rate * 100).toFixed(2)}%)`;
        } else if (identity === 'NON_RESIDENT') {
            taxRate = 0.20;
            taxAmount = Math.round(rawAmount * taxRate);
            taxLabel = '非居住者所得稅 (20.0%)';
            nhiAmount = 0;
            nhiLabel = '二代健保 (非居住者免扣)';
        } else if (identity === 'CORPORATE') {
            taxAmount = 0;
            nhiAmount = 0;
            taxLabel = '所得稅 (法人開立發票免代扣)';
            nhiLabel = '二代健保 (法人資格免扣繳)';
        }
    } else {
        // 馬來西亞計算法則
        const cfgMy = taxConfigsDatabase.find(c => c.tax_type === 'MY_WITHHOLDING_107D' && c.is_active === 'Y') || { tax_rate: 0.02 };
        if (identity === 'INDIVIDUAL') {
            taxRate = cfgMy.tax_rate;
            taxAmount = Math.round(rawAmount * taxRate);
            taxLabel = `Section 107D 扣繳 (${(cfgMy.tax_rate * 100).toFixed(1)}%)`;
        } else {
            taxAmount = 0;
            taxLabel = '107D 扣繳 (公司代理免扣繳)';
        }
        nhiAmount = 0;
        nhiLabel = '大馬無健保補充保費項目';
    }

    const netPayout = rawAmount - taxAmount - nhiAmount;
    const netRatio = rawAmount > 0 ? (netPayout / rawAmount * 100) : 100;
    const taxRatio = rawAmount > 0 ? (taxAmount / rawAmount * 100) : 0;
    const nhiRatio = rawAmount > 0 ? (nhiAmount / rawAmount * 100) : 0;

    // 匯率折算
    const fxMyr = taxConfigsDatabase.find(c => c.tax_name.includes('台馬官方') && c.is_active === 'Y')?.fx_rate_to_twd || 7.25;
    const twdEquiv = country === 'TW' ? netPayout : Math.round(netPayout * fxMyr);

    // 更新 UI
    $('#resTaxLabel').text(taxLabel);
    $('#resTaxAmount').text(`- ${currSymbol} ${taxAmount.toLocaleString()}`);
    $('#resNhiLabel').text(nhiLabel);
    $('#resNhiAmount').text(`- ${currSymbol} ${nhiAmount.toLocaleString()}`);
    $('#resNetPayout').text(`${currSymbol} ${netPayout.toLocaleString()}`);
    $('#resNetRatio').text(`實拿 ${netRatio.toFixed(2)}%`);
    $('#resTwdEquivalent').text(`NT$ ${twdEquiv.toLocaleString()}`);

    // 能量艙比例調配
    $('#barNetPct').text(`淨額 ${netRatio.toFixed(1)}%`);
    $('#barTaxPct').text(`扣費 ${(taxRatio + nhiRatio).toFixed(1)}%`);
    $('#barNetFill').css('width', `${netRatio}%`);
    $('#barNhiFill').css('width', `${nhiRatio}%`);
    $('#barTaxFill').css('width', `${taxRatio}%`);
}

/**
 * =========================================================================
 * 5. DataTable.js 參數庫審計引擎
 * =========================================================================
 */
function initDataTable() {
    dataTableTaxConfigs = $('#tableTaxConfigs').DataTable({
        data: [],
        autoWidth: false,
        columns: [
            { data: 'config_id', width: '80px' },
            { data: 'country', width: '110px' },
            { data: 'tax_type', width: '135px' },
            { data: 'tax_name', width: '180px' },
            { data: 'tax_rate', width: '90px' },
            { data: 'threshold_amount', width: '115px' },
            { data: 'upper_limit_amount', width: '110px' },
            { data: 'fx_rate_to_twd', width: '90px' },
            { data: 'effective_date', width: '105px' },
            { data: 'status', width: '90px' },
            { data: 'description', width: '240px' },
            { data: 'actions', width: '80px', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[0, 'asc']],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋參數代號、名稱或法源...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆",
            paginate: {
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        }
    });
    reloadDataTable();
}

function reloadDataTable() {
    if (!dataTableTaxConfigs) return;

    const rowsData = taxConfigsDatabase.map(item => {
        const decoupled = resolveDecoupledRow(item, FIN_TAX_DECOUPLING_MAP);

        let countryBadge = '<span class="badge bg-primary-subtle text-primary">🇹🇼 台灣</span>';
        if (decoupled.countryCode === 'MY') countryBadge = '<span class="badge bg-pink-subtle text-accent">🇲🇾 馬來西亞</span>';
        else if (decoupled.countryCode === 'GLOBAL') countryBadge = '<span class="badge bg-info-subtle text-info">🌐 全球基準</span>';

        const rateFormatted = decoupled.taxRate > 0 
            ? `<strong class="mono-num text-warning">${(Number(decoupled.taxRate) * 100).toFixed(2)}%</strong>`
            : '<span class="text-muted mono-num">-</span>';

        const thresholdFormatted = Number(decoupled.thresholdAmount) > 0
            ? `<span class="mono-num text-light">$ ${Number(decoupled.thresholdAmount).toLocaleString()}</span>`
            : '<span class="text-muted small">0 (無門檻)</span>';

        const upperFormatted = decoupled.upperLimitAmount
            ? `<span class="mono-num text-light">$ ${Number(decoupled.upperLimitAmount).toLocaleString()}</span>`
            : '<span class="text-muted small">無上限</span>';

        const statusTag = decoupled.isActive === 'Y'
            ? '<span class="badge bg-success small"><i class="fa-solid fa-check me-1"></i>啟用中</span>'
            : '<span class="badge bg-secondary small">已停用</span>';

        const actionBtns = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-outline-warning py-1 px-2" onclick="toggleConfigActive(${decoupled.configId})" title="切換啟用/停用">
                    <i class="fa-solid fa-power-off"></i>
                </button>
            </div>
        `;

        return {
            config_id: `<strong class="mono-num text-neon-purple small">#${decoupled.configId}</strong>`,
            country: countryBadge,
            tax_type: `<span class="mono-num small text-light">${decoupled.taxType}</span>`,
            tax_name: `<div class="cell-wrap"><strong class="text-light small">${decoupled.taxName}</strong></div>`,
            tax_rate: rateFormatted,
            threshold_amount: thresholdFormatted,
            upper_limit_amount: upperFormatted,
            fx_rate_to_twd: `<span class="mono-num text-info">${Number(decoupled.fxRateToTwd).toFixed(4)}</span>`,
            effective_date: `<span class="mono-num text-muted small">${decoupled.effectiveDate}</span>`,
            status: statusTag,
            description: `<div class="small text-muted cell-wrap">${decoupled.description}</div>`,
            actions: actionBtns
        };
    });

    dataTableTaxConfigs.clear().rows.add(rowsData).draw();
    $('#taxConfigCount').text(`共 ${taxConfigsDatabase.length} 組系統參數`);
}

function toggleConfigActive(configId) {
    const target = taxConfigsDatabase.find(c => c.config_id === configId);
    if (target) {
        target.is_active = target.is_active === 'Y' ? 'N' : 'Y';
        reloadDataTable();
        updateOrbitMetrics();
        runSandboxCalculation();
    }
}

function updateOrbitMetrics() {
    const twTax = taxConfigsDatabase.find(c => c.tax_type === 'TW_INCOME_TAX' && c.is_active === 'Y');
    if (twTax) $('#orbitTwTaxRate').text(`${(twTax.tax_rate * 100).toFixed(2)}%`);

    const twNhi = taxConfigsDatabase.find(c => c.tax_type === 'TW_NHI_2ND' && c.is_active === 'Y');
    if (twNhi) $('#orbitTwNhiRate').text(`${(twNhi.tax_rate * 100).toFixed(2)}%`);

    const myTax = taxConfigsDatabase.find(c => c.tax_type === 'MY_WITHHOLDING_107D' && c.is_active === 'Y');
    if (myTax) $('#orbitMyTaxRate').text(`${(myTax.tax_rate * 100).toFixed(2)}%`);

    const fxOfficial = taxConfigsDatabase.find(c => c.tax_type === 'OFFICIAL_FX_RATE' && c.country_code === 'GLOBAL' && c.is_active === 'Y');
    if (fxOfficial) $('#orbitFxRate').text(fxOfficial.fx_rate_to_twd.toFixed(4));
}

/**
 * =========================================================================
 * 6. Chart.js 匯率敏感度模擬圖表
 * =========================================================================
 */
function initFxChart() {
    if (typeof AppChart === 'undefined') return;
    fxChartInstance = AppChart.render('fxSensitivityChart', AppChart.createLine({
        labels: ['7.00', '7.10', '7.20', '7.25 (官方)', '7.30', '7.40', '7.50'],
        data: [70000, 71000, 72000, 72500, 73000, 74000, 75000],
        datasetLabel: '大馬 RM 10,000 折算新台幣 (TWD)',
        color: '#f59e0b',
        unit: 'NT$',
        yStepInteger: false
    }));
}

function exportTaxConfigsCsv() {
    AppToast.info("正在生成「H65000 雙國稅率與匯率參數全量 CSV 備份」...");
}

function refreshConfigsTable() {
    reloadDataTable();
    updateOrbitMetrics();
    AppToast.success("參數資料庫視圖已完成重新整理！");
}

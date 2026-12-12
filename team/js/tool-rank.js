// ==========================================================================
// 1. Google 雲端試算表設定與資料庫核心轉接器 (Adapter Pattern)
// ==========================================================================
const SPREADSHEET_ID = {
    ORG: APP_CONFIG?.SHEETS?.ORG || ''
};

const SHEET_NAMES = {
    RANKS: APP_CONFIG?.SHEET_NAMES?.ORG?.RANKS || '職級主檔'
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    ranks: [],
    activeRankList: [],
    currentRank: null,
    targetRank: null
};

let dataTableRankDictionary = null;
let isInitialized = false;

// 幣別與匯率管理
let currentCurrency = APP_CONFIG.FIN?.DEFAULT_CURRENCY || 'TWD';

const CFG_FIXED_BONUS = APP_CONFIG.ORG?.BONUS_FIXED_AMOUNT || {
    GROUP: { TWD: 12000.00, MYR: 1500.00 },
    MANAGER: { TWD: 7000.00, MYR: 875.00 }
};

/**
 * 依當前幣別與匯率取得定額獎金金額 (合格小組 GROUP / 合格經理 MANAGER)
 */
function getFixedBonusAmount(bonusType, isMYR, exchangeRate) {
    const bonusConfig = CFG_FIXED_BONUS[bonusType];
    if (!bonusConfig) return 0;

    if (isMYR) {
        // 若 common.js 有設定馬幣基準定額且大於 0，優先直接採用；否則依即時匯率換算
        if (bonusConfig.MYR && bonusConfig.MYR > 0) {
            return bonusConfig.MYR;
        }
        return (exchangeRate > 0) ? AppCalc.divide(bonusConfig.TWD, exchangeRate, 2) : 0;
    }
    return bonusConfig.TWD || 0;
}

/**
 * 取得當前設定匯率與幣別換算比率
 */
function getCurrencyFactor() {
    const defaultRate = APP_CONFIG.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00;
    const exchangeRate = parseFloat($('#inputExchangeRate').val()) || defaultRate;
    const isMYR = (currentCurrency === 'MYR');
    return {
        symbol: isMYR ? 'RM' : 'NT$',
        rate: isMYR ? AppCalc.divide(1, exchangeRate, 6) : 1,
        pv: isMYR ? (APP_CONFIG.ORG?.PV_RATE?.MY || 3.5) : (APP_CONFIG.ORG?.PV_RATE?.TW || 25)
    };
}

/**
 * 格式化已依地區 PV / 匯率計算完成的當前幣別金額
 */
function formatLocalCurrency(amount) {
    const { symbol } = getCurrencyFactor();
    return `${symbol} ${Math.round(amount).toLocaleString()}`;
}

/**
 * 台幣基礎金額轉為當前幣別字串（用於字典表等靜態台幣基底）
 */
function formatMoney(amountInTwd) {
    const { symbol, rate } = getCurrencyFactor();
    const converted = Math.round(AppCalc.divide(amountInTwd * rate * 100, 100, 2));
    return `${symbol} ${converted.toLocaleString()}`;
}

/**
 * 清空個人與組織現況參數（全部設為 0，連續考核月設為 1）
 * @param {boolean} isSilent 是否靜默重置（進入網頁初始時不彈 Toast）
 */
function resetSimulatorParams(isSilent = false) {
    $('.btn-preset').removeClass('active');
    $('#inputPersonalSv').val(0);
    $('#inputMonthGroupSv').val(0);
    $('#inputTotalOrgSv').val(0);
    $('#inputCumGroupSv').val(0);
    $('#inputManagerLines').val(0);
    $('#inputPearlLines').val(0);
    $('#inputConsecutiveMonths').val(1);

    runSimulation();

    if (!isSilent && typeof AppToast !== 'undefined') {
        AppToast.info("已清空所有現況參數設定");
    }
}

// ==========================================================================
// 3. 系統生命週期與事件初始化
// ==========================================================================
window.addEventListener('AppReady', async () => {
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    $('#inputExchangeRate').val((APP_CONFIG.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00).toFixed(2));

    resetSimulatorParams(true);

    bindUIEvents();

    if (SPREADSHEET_ID.ORG) {
        await fetchGoogleSheetsData();
    } else {
        if (typeof AppToast !== 'undefined') {
            AppToast.error("未設定 Google 試算表 ID，無法讀取職級主檔資料！");
        }
    }
}

// ==========================================================================
// 4. PapaParse + GViz 資料讀取引擎 (以最新 Schema 順序為主)
// ==========================================================================
async function fetchGoogleSheetsData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');
    }
    
    try {
        const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RANKS);

        if (!rawRows || rawRows.length === 0) {
            throw new Error("試算表『職級主檔』工作表中未讀取到任何有效數據。");
        }

        const parsedRanks = parseRanksTable(rawRows);
        appState.ranks = parsedRanks;
        appState.activeRankList = parsedRanks
            .filter(r => r.is_active === 'Y')
            .sort((a, b) => a.sort_order - b.sort_order);

        if (appState.activeRankList.length === 0) {
            throw new Error("『職級主檔』中無啟用中 (is_active='Y') 的職級定義。");
        }

        populateTargetRankDropdown();
        renderRankDataTable();
        runSimulation();
        
        if (typeof AppToast !== 'undefined') {
            AppToast.success(`已成功自雲端同步 ${appState.activeRankList.length} 組啟用職級標準`);
        }
    } catch (err) {
        console.error("Google Sheets 職級主檔讀取失敗:", err);
        if (typeof AppDialog !== 'undefined') {
            AppDialog.alert("無法連線至 Google 試算表讀取職級標準，請檢查網路連線或共用權限！", {
                title: "職級資料載入失敗",
                icon: "fa-solid fa-triangle-exclamation text-danger"
            });
        }
    } finally {
        if (typeof AppLoading !== 'undefined') {
            AppLoading.hide();
        }
    }
}

/**
 * 嚴格依照 org_ranks (33 欄位) 最新實體 Schema 順序映射
 */
function parseRanksTable(rows) {
    return rows.map((r, idx) => {
        return {
            rank_id: getVal(r, 0, `RANK_${String(idx + 1).padStart(2, '0')}`),
            rank_code: getVal(r, 1, `R${(idx + 1) * 10}`),
            rank_level: parseInt(getVal(r, 2, String((idx + 1) * 10)), 10) || 10,
            rank_name_zh: getVal(r, 3, '未命名職級'),
            rank_name_en: getVal(r, 4, 'Rank'),
            star_rating: parseInt(getVal(r, 5, '0'), 10) || 0,
            cooling_period_month: parseInt(getVal(r, 6, '0'), 10) || 0,
            cum_group_sv_req: parseFloat(getVal(r, 7, '0')) || 0,
            month_personal_sv_req: parseFloat(getVal(r, 8, '0')) || 0,
            month_group_sv_req: parseFloat(getVal(r, 9, '0')) || 0,
            new_mgr_group_sv_req: parseFloat(getVal(r, 10, '0')) || 0,
            qualified_lines_req: parseInt(getVal(r, 11, '0'), 10) || 0,
            pearl_lines_req: parseInt(getVal(r, 12, '0'), 10) || 0,
            month_total_org_sv_req: parseFloat(getVal(r, 13, '0')) || 0,
            consecutive_months_req: parseInt(getVal(r, 14, '1'), 10) || 1,
            direct_rebate_rate: parseFloat(getVal(r, 15, '0.05')) || 0.05,
            leadership_gen_depth: parseInt(getVal(r, 16, '0'), 10) || 0,
            leadership_gen_rate: parseFloat(getVal(r, 17, '0.06')) || 0.06,
            has_group_bonus: getVal(r, 18, 'N').toUpperCase() === 'Y',
            has_manager_bonus: getVal(r, 19, 'N').toUpperCase() === 'Y',
            has_pearl_dividend: getVal(r, 20, 'N').toUpperCase() === 'Y',
            has_annual_excellence: getVal(r, 21, 'N').toUpperCase() === 'Y',
            has_travel_incentive: getVal(r, 22, 'N').toUpperCase() === 'Y',
            has_car_fund: getVal(r, 23, 'N').toUpperCase() === 'Y',
            car_reward_type: getVal(r, 24, ''),
            badge_icon_class: getVal(r, 25, 'fa-solid fa-award'),
            badge_color_hex: getVal(r, 26, '#6c757d'),
            sort_order: parseInt(getVal(r, 27, String(idx + 1)), 10) || (idx + 1),
            is_active: getVal(r, 28, 'Y').toUpperCase(),
            created_by: getVal(r, 29, 'SYSTEM'),
            created_at: getVal(r, 30, ''),
            modified_by: getVal(r, 31, 'SYSTEM'),
            modified_at: getVal(r, 32, '')
        };
    }).filter(item => item.rank_name_zh !== '未命名職級');
}

// ==========================================================================
// 5. 介面事件綁定與選單初始化
// ==========================================================================
function bindUIEvents() {
    $('#inputPersonalSv, #inputCumGroupSv, #inputMonthGroupSv, #inputTotalOrgSv, #inputManagerLines, #inputPearlLines, #inputConsecutiveMonths, #selectTargetRank').off('input change').on('input change', function () {
        $('.btn-preset').removeClass('active');
        runSimulation();
    });

    $('#inputExchangeRate').off('input change').on('input change', function () {
        runSimulation();
        renderRankDataTable();
    });

    $('#currencyToggleGroup button').off('click').on('click', function () {
        $('#currencyToggleGroup button').removeClass('active');
        $(this).addClass('active');
        currentCurrency = $(this).data('currency');
        runSimulation();
        renderRankDataTable();
    });

    // 綁定清空按鈕事件
    $('#btnClearParams').off('click').on('click', function () {
        resetSimulatorParams(false);
    });

    // 快捷範本按鈕連動
    $('#btnPresetPartTime').off('click').on('click', function () {
        $('.btn-preset').removeClass('active');
        $(this).addClass('active');$('#inputPersonalSv').val(APP_CONFIG.ORG?.SV_LINE_ACTIVE || 160);
        $('#inputCumGroupSv').val(12000);
        $('#inputMonthGroupSv').val(APP_CONFIG.ORG?.SV_LINE_MANAGER || 3200);
        $('#inputTotalOrgSv').val(APP_CONFIG.ORG?.SV_LINE_MANAGER || 3200);
        $('#inputManagerLines').val(0);
        $('#inputPearlLines').val(0);
        $('#inputConsecutiveMonths').val(1);
        
        const mgrRank = appState.activeRankList.find(r => r.rank_code === 'R40' || r.rank_id.includes('MGR')) || appState.activeRankList[0];
        $('#selectTargetRank').val(mgrRank.rank_id).trigger('change');
        if (typeof AppToast !== 'undefined') AppToast.info("已套用【經理】例算參數");
    });

    $('#btnPresetFullTime').off('click').on('click', function () {
        $('.btn-preset').removeClass('active');
        $(this).addClass('active');$('#inputPersonalSv').val(APP_CONFIG.ORG?.SV_LINE_ACTIVE || 160);
        $('#inputCumGroupSv').val(80000);
        $('#inputMonthGroupSv').val(APP_CONFIG.ORG?.SV_LINE_MANAGER || 3200);
        $('#inputTotalOrgSv').val(45000);
        $('#inputManagerLines').val(4);
        $('#inputPearlLines').val(0);
        $('#inputConsecutiveMonths').val(1);

        const pearlRank = appState.activeRankList.find(r => r.rank_code === 'R70' || r.rank_id.includes('PEARL')) || appState.activeRankList[0];
        $('#selectTargetRank').val(pearlRank.rank_id).trigger('change');
        if (typeof AppToast !== 'undefined') AppToast.info("已套用【珍珠】例算參數");
    });

    $('#btnPresetDiamond').off('click').on('click', function () {
        $('.btn-preset').removeClass('active');
        $(this).addClass('active');$('#inputPersonalSv').val(APP_CONFIG.ORG?.SV_LINE_ACTIVE || 160);
        $('#inputCumGroupSv').val(500000);
        $('#inputMonthGroupSv').val(APP_CONFIG.ORG?.SV_LINE_MANAGER || 3200);
        $('#inputTotalOrgSv').val(100000);
        $('#inputManagerLines').val(10);
        $('#inputPearlLines').val(3);
        $('#inputConsecutiveMonths').val(4);

        const diamondRank = appState.activeRankList.find(r => r.rank_code === 'R90' || r.rank_id.includes('DIAMOND')) || appState.activeRankList[0];
        $('#selectTargetRank').val(diamondRank.rank_id).trigger('change');
        if (typeof AppToast !== 'undefined') AppToast.info("已套用【藍鑽】例算參數");
    });
}

/**
 * 填充目標衝刺職級選單 (整合 UISelectOptions 與自訂條件標籤)
 */
function populateTargetRankDropdown() {
    const $select =$('#selectTargetRank');
    if (!$select.length) return;

    const currentSelected = $select.val();

    if (typeof UISelectOptions !== 'undefined' && UISelectOptions.core) {
        UISelectOptions.core.render({
            target: '#selectTargetRank',
            data: appState.activeRankList,
            valueKey: 'rank_id',
            textKey: (r) => {
                const rebatePct = Math.round(r.direct_rebate_rate * 100);
                let note = `階差 ${rebatePct}%`;
                if (r.qualified_lines_req > 0) note += ` · 經理線 ${r.qualified_lines_req} 條`;
                if (r.month_total_org_sv_req > 0) note += ` · 整組 ${Math.round(r.month_total_org_sv_req / 10000)}萬 SV`;
                return `${r.rank_name_zh} (${note})`;
            },
            placeholder: '請選擇目標職級...',
            selectedValue: currentSelected || '',
            searchable: false
        });
    } else {
        $select.empty();
        appState.activeRankList.forEach(r => {
            const rebatePct = Math.round(r.direct_rebate_rate * 100);
            let note = `階差 ${rebatePct}%`;
            if (r.qualified_lines_req > 0) note += ` · 經理線 ${r.qualified_lines_req} 條`;
            if (r.month_total_org_sv_req > 0) note += ` · 整組 ${Math.round(r.month_total_org_sv_req / 10000)}萬 SV`;
            $select.append(`<option value="${r.rank_id}">${r.rank_name_zh} (${note})</option>`);
        });
    }

    if (currentSelected && appState.activeRankList.some(r => r.rank_id === currentSelected)) {
        $select.val(currentSelected);
    } else {
        const defaultTarget = appState.activeRankList.find(r => r.rank_code === 'R40') || appState.activeRankList[0];
        $select.val(defaultTarget.rank_id);
    }
}

// ==========================================================================
// 6. 核心演算法：即時職級判定、收益精算與圖表渲染
// ==========================================================================
function runSimulation() {
    if (!appState.activeRankList || appState.activeRankList.length === 0) return;

    const pSv = parseFloat($('#inputPersonalSv').val()) || 0;
    const cSv = parseFloat($('#inputCumGroupSv').val()) || 0;
    const mSv = parseFloat($('#inputMonthGroupSv').val()) || 0;
    const totalOrgSv = parseFloat($('#inputTotalOrgSv').val()) || 0;
    const lines = parseInt($('#inputManagerLines').val(), 10) || 0;
    const pearlLines = parseInt($('#inputPearlLines').val(), 10) || 0;
    const months = parseInt($('#inputConsecutiveMonths').val(), 10) || 1;
    const targetRankId = $('#selectTargetRank').val();

    // 1. 判定當前實動最高職級 (高階位往低階位逆向巡檢)
    let currentRank = appState.activeRankList[0];
    let hasAutoRescue = false;

    const sortedRanks = [...appState.activeRankList].sort((a, b) => b.rank_level - a.rank_level);

    for (let r of sortedRanks) {
        const isPersonalPass = (pSv >= r.month_personal_sv_req);
        
        // 檢查該階級是否符合 5 線補救資格 (必須是珍珠級 level >= 70 且 lines >= 5)
        const canUseRescue = (r.rank_level >= 70 && lines >= 5);
        const isGroupPass = (r.month_group_sv_req === 0) || (mSv >= r.month_group_sv_req) || canUseRescue;

        const isCumPass = (r.cum_group_sv_req === 0) || (cSv >= r.cum_group_sv_req);
        const isLinesPass = (lines >= r.qualified_lines_req);
        const isPearlPass = (pearlLines >= r.pearl_lines_req);
        const isOrgSvPass = (r.month_total_org_sv_req === 0) || (totalOrgSv >= r.month_total_org_sv_req);
        const isMonthsPass = (months >= r.consecutive_months_req);

        if (isPersonalPass && isGroupPass && isCumPass && isLinesPass && isPearlPass && isOrgSvPass && isMonthsPass) {
            currentRank = r;
            // ✅ 修復：只有在實質達到珍珠級以上且 lines >= 5 時，才正式確認啟動補救
            hasAutoRescue = (currentRank.rank_level >= 70 && lines >= 5);
            break;
        }
    }

    appState.currentRank = currentRank;
    const targetRank = appState.activeRankList.find(r => r.rank_id === targetRankId) || appState.activeRankList[1] || currentRank;
    appState.targetRank = targetRank;

    // 2. 更新頂部 KPI 指標
    $('#dispCurrentRank').text(currentRank.rank_name_zh);
    $('#dispRebateRate').text(`${Math.round(currentRank.direct_rebate_rate * 100)}%`);
    $('#dispTargetRankName').text(targetRank.rank_name_zh);
    $('#dispOrgLegs').html(`${lines} <span class="fs-6 fw-normal text-secondary">/ ${pearlLines} 珍珠</span>`);
    $('#dispGenDepth').text(currentRank.leadership_gen_depth > 0 ? `${currentRank.leadership_gen_depth} 代 (各6%)` : '無代數');

    if (hasAutoRescue) {
        $('#dispRescueTag').removeClass('bg-secondary bg-success-subtle text-success').addClass('badge-warning text-dark').text('★5線自動補救生效');
    } else {
        $('#dispRescueTag').removeClass('badge-warning text-dark').addClass('badge-success-subtle').text('正常合格狀態');
    }

    // 3. 實戰收益精算 (台灣 PV=25 / 馬來西亞 PV=3.5, 領導點值=0.7)
    const { pv, rate: currencyRate } = getCurrencyFactor();
    const isMYR = (currentCurrency === 'MYR');
    const pointValue = APP_CONFIG.ORG?.LEADERSHIP_POINT_VALUE || 0.7; // ★ 領導獎金 × 0.7
    const managerSvLine = APP_CONFIG.ORG?.SV_LINE_MANAGER || 3200;

    $('#dispPvRate').text(`PV = ${pv}`);

    // 個人基本責任額合格
    const isPersonalQualified = pSv >= (currentRank.month_personal_sv_req || 160);
    // 個人小組實質達標 (★ 嚴格要求當月個人小組實質達標 3,200 SV，珍珠自動補救不算)
    const isGroupSvReached = mSv >= managerSvLine;
    // 合格經理身份 (實質達標或具備 5 線自動補救)
    const isManagerQualified = isPersonalQualified && (currentRank.rank_level >= 40) && (isGroupSvReached || hasAutoRescue);

    // 個人階差回饋與小組差額
    const rebateIncome = isPersonalQualified ? (pSv * currentRank.direct_rebate_rate * pv) : 0;
    const groupDiffIncome = isPersonalQualified ? (mSv * 0.10 * pv) : 0;

    // ★ 2026 年新制：合格小組 NT$ 12,000 / 合格經理 NT$ 7,000 (分開計算與顯示)
    const defaultFxRate = APP_CONFIG.FIN?.EXCHANGE_RATE?.MYR_TWD || 8.00;
    const currentFxRate = parseFloat($('#inputExchangeRate').val()) || defaultFxRate;

    // 合格小組獎金：一定要當月個人小組實質業績達標 3,200 SV（珍珠自動補救不算）
    const isGroupBonusQualified = isPersonalQualified && (currentRank.rank_level >= 40) && currentRank.has_group_bonus && isGroupSvReached;
    // 合格經理獎金：經理資格合格即可領取（包含自動補救啟動者）
    const isManagerBonusQualified = isManagerQualified && currentRank.has_manager_bonus;

    // 直接依當前幣別與匯率取得精算金額，消除寫死之 12000 / 7000
    const groupBonusIncome = isGroupBonusQualified ? getFixedBonusAmount('GROUP', isMYR, currentFxRate) : 0;
    const managerBonusIncome = isManagerBonusQualified ? getFixedBonusAmount('MANAGER', isMYR, currentFxRate) : 0;

    // ★ 高階體系合格線與領導代數門檻檢核
    const reqActiveLines = currentRank.qualified_lines_req || 1;
    const reqPearlLines = Math.max(currentRank.qualified_lines_req || 0, 4);
    const isPearlLinesPass = (currentRank.pearl_lines_req === 0) || (pearlLines >= currentRank.pearl_lines_req);
    // 珍鑽實質合格基底：具備合格經理身分 + 珍珠級以上 + 合格經理線達標 (珍珠≥4, 翡翠≥6, 藍鑽≥10) + 珍珠線達標
    const isPearlTierQualified = isManagerQualified && (currentRank.rank_level >= 70) && (lines >= reqPearlLines) && isPearlLinesPass;

    // 1. 全球領導獎金：合格經理人數 × 3,200 SV × 6% × 點值(0.7) × PV
    const isLeadershipQualified = isManagerQualified && currentRank.leadership_gen_depth > 0 && (lines >= reqActiveLines);
    let rawLeadership = isLeadershipQualified 
        ? AppCalc.multiply(AppCalc.multiply(AppCalc.multiply(managerSvLine, currentRank.leadership_gen_rate, 4), pointValue, 4), pv, 2) * lines
        : 0;

    // 2. 珍鑽分紅 (5% 提撥)：需珍鑽體系實動經理線與珍珠線達標
    let rawPearlDiv = (isPearlTierQualified && currentRank.has_pearl_dividend) ? (6000 * Math.max(1, lines)) : 0;

    // 3. 珍鑽年度卓越獎金 (5% 提撥)：連動珍鑽體系實動線門檻
    const perLineAnnual = (currentRank.rank_level >= 90) ? 4600 : 3571;
    let rawExcellence = (isPearlTierQualified && currentRank.has_annual_excellence) ? (perLineAnnual * Math.max(1, lines)) : 0;

    // 4. 珍鑽海外旅遊獎勵金 (1.5% 提撥)：連動珍鑽體系實動線門檻
    const perLineTravel = (currentRank.rank_level >= 90) ? 1900 : 1428;
    let rawTravel = (isPearlTierQualified && currentRank.has_travel_incentive) ? (perLineTravel * Math.max(1, lines)) : 0;

    // 5. 尊爵購車基金 (3.5% 提撥)：需藍鑽門檻且總業績達標
    let rawCarFund = (isPearlTierQualified && currentRank.has_car_fund && totalOrgSv >= currentRank.month_total_org_sv_req) ? 27000 : 0;

    // 依匯率折算當前幣別（註：rawLeadership 已乘以當地幣別之 PV 點值，無須再乘匯率）
    const leadershipBonusIncome = Math.round(rawLeadership);
    const pearlDividendIncome = isMYR ? Math.round(rawPearlDiv * currencyRate) : rawPearlDiv;
    const excellenceIncome = isMYR ? Math.round(rawExcellence * currencyRate) : rawExcellence;
    const travelIncome = isMYR ? Math.round(rawTravel * currencyRate) : rawTravel;
    const carFundIncome = isMYR ? Math.round(rawCarFund * currencyRate) : rawCarFund;

    const incomes = [
        rebateIncome, groupDiffIncome, groupBonusIncome, managerBonusIncome,
        leadershipBonusIncome, pearlDividendIncome, excellenceIncome, 
        travelIncome, carFundIncome
    ];
    const totalEstIncome = Math.round(incomes.reduce((sum, item) => AppCalc.add(sum, item), 0));

    $('#dispTotalIncome').text(formatLocalCurrency(totalEstIncome));
    $('#dispIncomeQuickTotal').text(formatLocalCurrency(totalEstIncome));

    const gapRates = [
        Math.min(100, Math.round((pSv / (targetRank.month_personal_sv_req || 160)) * 100)),
        Math.min(100, Math.round((targetRank.cum_group_sv_req === 0 ? 100 : (cSv / targetRank.cum_group_sv_req) * 100))),
        Math.min(100, Math.round((targetRank.month_group_sv_req === 0 ? 100 : (mSv / targetRank.month_group_sv_req) * 100))),
        Math.min(100, Math.round((targetRank.qualified_lines_req === 0 ? 100 : (lines / targetRank.qualified_lines_req) * 100))),
        Math.min(100, Math.round((targetRank.pearl_lines_req === 0 ? 100 : (pearlLines / targetRank.pearl_lines_req) * 100))),
        Math.min(100, Math.round((targetRank.month_total_org_sv_req === 0 ? 100 : (totalOrgSv / targetRank.month_total_org_sv_req) * 100)))
    ];

    renderDashboardCharts({
        rebateIncome,
        groupDiffIncome,
        groupBonusIncome,
        managerBonusIncome,
        leadershipBonusIncome,
        pearlDividendIncome,
        excellenceIncome,
        travelIncome,
        carFundIncome
    }, currentRank, targetRank, { rates: gapRates });

    evaluateTargetGaps(targetRank, pSv, cSv, mSv, totalOrgSv, lines, pearlLines, months);
    renderTargetRightsPills(targetRank);
    renderGateChecklist(targetRank, pSv, cSv, mSv, totalOrgSv, lines, pearlLines, months);
    renderIncomeBreakdownTable(
        rebateIncome, groupDiffIncome, groupBonusIncome, managerBonusIncome,
        leadershipBonusIncome, pearlDividendIncome, excellenceIncome, travelIncome,
        carFundIncome, totalEstIncome, currentRank, pv, {
            lines, pearlLines, isGroupSvReached, hasAutoRescue, reqActiveLines, reqPearlLines
        }
    );
    renderTopologyRescue(lines, pearlLines, hasAutoRescue, currentRank);
}

/**
 * 缺口診斷與權利標籤渲染
 */
function evaluateTargetGaps(target, pSv, cSv, mSv, totalOrgSv, lines, pearlLines, months) {
    const gapP = Math.max(0, target.month_personal_sv_req - pSv);
    const gapC = Math.max(0, target.cum_group_sv_req - cSv);
    const gapM = Math.max(0, target.month_group_sv_req - mSv);
    const gapOrg = Math.max(0, target.month_total_org_sv_req - totalOrgSv);
    const gapLines = Math.max(0, target.qualified_lines_req - lines);
    const gapPearl = Math.max(0, target.pearl_lines_req - pearlLines);
    const gapMonths = Math.max(0, target.consecutive_months_req - months);

    let totalWeight = 20;
    const pRatio = Math.min(1, AppCalc.divide(pSv, (target.month_personal_sv_req || 160), 4));
    let currentScore = pRatio * 20;

    if (target.cum_group_sv_req > 0) {
        totalWeight += 20;
        currentScore += Math.min(1, cSv / target.cum_group_sv_req) * 20;
    }
    if (target.month_group_sv_req > 0) {
        totalWeight += 20;
        currentScore += Math.min(1, mSv / target.month_group_sv_req) * 20;
    }
    if (target.qualified_lines_req > 0) {
        totalWeight += 20;
        currentScore += Math.min(1, lines / target.qualified_lines_req) * 20;
    }
    if (target.pearl_lines_req > 0 || target.month_total_org_sv_req > 0) {
        totalWeight += 20;
        let sub = 0;
        if (target.pearl_lines_req > 0) sub += Math.min(1, pearlLines / target.pearl_lines_req) * 10;
        if (target.month_total_org_sv_req > 0) sub += Math.min(1, totalOrgSv / target.month_total_org_sv_req) * 10;
        currentScore += sub;
    }

    let progressPct = Math.min(100, Math.round(AppCalc.divide(currentScore * 100, totalWeight, 2)));
    $('#dispOverallProgress').text(progressPct + '%');

    const isQualified = (gapP === 0 && gapC === 0 && gapM === 0 && gapOrg === 0 && gapLines === 0 && gapPearl === 0 && gapMonths === 0);

    const $box =$('#boxGapAnalysis');
    const $title =$('#txtGapTitle');
    const $list =$('#listGapItems');
    $list.empty();

    if (isQualified) {
        $box.addClass('qualified');$title.removeClass('text-warning').addClass('text-success')
              .html(`<i class="fa-solid fa-circle-check me-1"></i>恭喜！您已完全符合【${target.rank_name_zh}】晉升標準`);
        $list.append(`<li class="text-success"><i class="fa-solid fa-check me-1"></i>各項個人責任額、責任小組、經理線與連續考核期均已達標。</li>`);
        if (target.cooling_period_month > 0) {
            $list.append(`<li class="text-info"><i class="fa-solid fa-hourglass-half me-1"></i>提醒：藍鑽以上晉升下一階等需期滿冷卻考核 ${target.cooling_period_month} 個月。</li>`);
        }
        $('#dispProgressLabel').text('已完全達標');
    } else {
        $box.removeClass('qualified');$title.addClass('text-warning').removeClass('text-success')
              .html(`<i class="fa-solid fa-triangle-exclamation me-1"></i>衝刺【${target.rank_name_zh}】尚缺以下核心指標：`);

        if (gapP > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>個人業績尚差：<strong class="text-danger">${gapP} SV</strong> (需達 ${target.month_personal_sv_req} SV)</li>`);
        if (gapC > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>整組累計尚差：<strong class="text-warning">${gapC.toLocaleString()} SV</strong> (門檻 ${target.cum_group_sv_req.toLocaleString()} SV)</li>`);
        if (gapM > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>小組責任額尚差：<strong class="text-warning">${gapM.toLocaleString()} SV</strong> (需達 ${target.month_group_sv_req.toLocaleString()} SV)</li>`);
        if (gapOrg > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>整組總業績尚差：<strong class="text-warning">${gapOrg.toLocaleString()} SV</strong> (需達 ${target.month_total_org_sv_req.toLocaleString()} SV)</li>`);
        if (gapLines > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>經理線尚缺：<strong class="text-warning">${gapLines} 條</strong> (門檻 ${target.qualified_lines_req} 條)</li>`);
        if (gapPearl > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>實動珍珠線尚缺：<strong class="text-warning">${gapPearl} 條</strong> (需達 ${target.pearl_lines_req} 條)</li>`);
        if (gapMonths > 0) $list.append(`<li><i class="fa-solid fa-arrow-right text-secondary me-1"></i>連續考核月份尚缺：<strong class="text-warning">${gapMonths} 個月</strong> (需連續 ${target.consecutive_months_req} 個月)</li>`);
        if (target.cooling_period_month > 0) {
            $list.append(`<li class="text-secondary"><i class="fa-solid fa-clock-rotate-left me-1"></i>晉升冷卻制度：達標後需期滿 ${target.cooling_period_month} 個月方可進階下階等。</li>`);
        }
        $('#dispProgressLabel').text(`衝刺中 (${progressPct}%)`);
    }
}

function renderTargetRightsPills(target) {
    const $container =$('#containerRightsPills');
    $container.empty();

    const rights = [];
    rights.push(`階差獎金 ${Math.round(target.direct_rebate_rate * 100)}%`);
    if (target.has_group_bonus) rights.push('合格小組獎金 10%');
    if (target.has_manager_bonus) rights.push('合格經理獎金 5%');
    if (target.leadership_gen_depth > 0) rights.push(`全球領導獎金 ${target.leadership_gen_depth} 代 (各6%)`);
    if (target.has_pearl_dividend) rights.push('珍鑽分紅 5%');
    if (target.has_annual_excellence) rights.push('年度卓越獎勵 5%');
    if (target.has_travel_incentive) rights.push('海外旅遊獎勵 1.5%');
    if (target.has_car_fund) {
        const carText = target.car_reward_type ? `尊爵贈車 (${target.car_reward_type})` : '尊爵贈車 (70萬頭期+100萬分期)';
        rights.push(carText);
    }
    if (target.star_rating > 0) {
        rights.push(`藍鑽星級：★${target.star_rating} 星榮銜`);
    }

    rights.forEach((r, idx) => {
        const isGold = (idx >= 3 || r.includes('分紅') || r.includes('贈車') || r.includes('星榮銜'));
        if (typeof UIBadges !== 'undefined' && UIBadges.rank && UIBadges.rank.rightPill) {
            $container.append(UIBadges.rank.rightPill(r, isGold));
        } else {
            const pillClass = isGold ? 'badge-yellow-subtle' : 'badge-primary-subtle';
            $container.append(`<span class="${pillClass}"><i class="fa-solid fa-check me-1"></i>${r}</span>`);
        }
    });
}

// ==========================================================================
// 7. 模組渲染函式 (通關檢核、收益拆解、線路拓樸、戰情圖表)
// ==========================================================================
function renderGateChecklist(target, pSv, cSv, mSv, totalOrgSv, lines, pearlLines, months) {
    const $container =$('#gateChecklistContainer');
    $container.empty();

    const gates = [
        {
            name: "個人消費責任額",
            val: `${pSv} / ${target.month_personal_sv_req} SV`,
            pass: pSv >= target.month_personal_sv_req,
            icon: "fa-solid fa-cart-shopping"
        },
        {
            name: "整組累計業績",
            val: `${cSv.toLocaleString()} / ${target.cum_group_sv_req.toLocaleString()} SV`,
            pass: target.cum_group_sv_req === 0 || cSv >= target.cum_group_sv_req,
            icon: "fa-solid fa-boxes-stacked"
        },
        {
            name: "當月小組責任額",
            val: `${mSv.toLocaleString()} / ${target.month_group_sv_req.toLocaleString()} SV`,
            pass: target.month_group_sv_req === 0 || mSv >= target.month_group_sv_req,
            icon: "fa-solid fa-users"
        },
        {
            name: "合格經理線數量",
            val: `${lines} / ${target.qualified_lines_req} 條`,
            pass: target.qualified_lines_req === 0 || lines >= target.qualified_lines_req,
            icon: "fa-solid fa-network-wired"
        },
        {
            name: "實動珍珠線要求",
            val: `${pearlLines} / ${target.pearl_lines_req} 條`,
            pass: target.pearl_lines_req === 0 || pearlLines >= target.pearl_lines_req,
            icon: "fa-solid fa-gem"
        },
        {
            name: "當月整組總業績",
            val: `${totalOrgSv.toLocaleString()} / ${target.month_total_org_sv_req.toLocaleString()} SV`,
            pass: target.month_total_org_sv_req === 0 || totalOrgSv >= target.month_total_org_sv_req,
            icon: "fa-solid fa-globe"
        },
        {
            name: "連續考核月份",
            val: `${months} / ${target.consecutive_months_req} 個月`,
            pass: months >= target.consecutive_months_req,
            icon: "fa-solid fa-calendar-check"
        }
    ];

    gates.forEach(g => {
        const badgeClass = g.pass ? 'badge-success-subtle' : 'badge-danger-subtle';
        const iconPass = g.pass ? '<i class="fa-solid fa-circle-check text-success"></i>' : '<i class="fa-solid fa-circle-xmark text-danger"></i>';

        $container.append(`
            <div class="card-incard p-2 px-3 rounded-3 d-flex justify-content-between align-items-center">
                <div class="d-flex align-items-center gap-2">
                    <span class="text-secondary"><i class="${g.icon}"></i></span>
                    <span class="small text-white">${g.name}</span>
                </div>
                <div class="d-flex align-items-center gap-2">
                    <span class="small text-secondary">${g.val}</span>
                    <span class="badge ${badgeClass}">${iconPass} ${g.pass ? '達標' : '未過'}</span>
                </div>
            </div>
        `);
    });
}

function renderIncomeBreakdownTable(rebate, groupDiff, groupBonus, managerBonus, leadership, pearlDiv, excellence, travel, carFund, total, currentRank, pv, status) {
    const $tbody =$('#incomeBreakdownTableBody');
    $tbody.empty();

    const carDesc = currentRank.has_car_fund 
        ? (currentRank.car_reward_type ? `尊爵基金 (${currentRank.car_reward_type})` : "100 萬 / 36 期月補貼") 
        : "藍鑽級專屬享有";

    // 領導獎金說明文字
    let leaderDesc = "無代數資格";
    if (currentRank.leadership_gen_depth > 0) {
        if (status.lines < status.reqActiveLines) {
            leaderDesc = `合格經理線不足 (需 ≥ ${status.reqActiveLines} 條)`;
        } else {
            leaderDesc = `${currentRank.leadership_gen_depth} 代 × 6% × 0.7 點值 (${status.lines} 條線)`;
        }
    }

    // 珍鑽體系說明文字
    const pearlLineDesc = (status.lines < status.reqPearlLines) ? `實動線不足 (需 ≥ ${status.reqPearlLines} 條合格經理線)` : "未符資格";

    const items = [
        { label: "個人階差回饋", desc: `個人消費 × ${Math.round(currentRank.direct_rebate_rate * 100)}% × ${pv}`, amount: rebate, color: "text-white" },
        { label: "小組成員差額", desc: `責任小組平均約 10% 階差 × ${pv}`, amount: groupDiff, color: "text-white" },
        // ★ 項目 3 拆分：合格小組獎金 (2026年新制 NT$ 12,000)
        { 
            label: "合格小組獎金 (10%)", 
            desc: groupBonus > 0 
                ? "個人小組實質達標 (≥ 3,200 SV)" 
                : (status.hasAutoRescue ? "小組未滿 3,200 SV (自動補救不適用此項)" : "未達小組 3,200 SV 實質責任額"), 
            amount: groupBonus, 
            color: groupBonus > 0 ? "text-white" : "text-secondary" 
        },
        // ★ 項目 3 拆分：合格經理獎金 (2026年新制 NT$ 7,000)
        { 
            label: "合格經理獎金 (5%)", 
            desc: managerBonus > 0 
                ? (status.hasAutoRescue ? "經理合格 (業績自動補救啟動)" : "合格經理責任額達標") 
                : "未達合格經理資格", 
            amount: managerBonus, 
            color: managerBonus > 0 ? "text-white" : "text-secondary" 
        },
        { label: "全球領導獎金 (6%)", desc: leaderDesc, amount: leadership, color: leadership > 0 ? "text-warning" : "text-secondary" },
        { label: "珍鑽體系分紅 (5%)", desc: pearlDiv > 0 ? `${status.lines} 條合格經理實動線加權` : pearlLineDesc, amount: pearlDiv, color: pearlDiv > 0 ? "text-warning" : "text-secondary" },
        { label: "珍鑽年度卓越獎勵 (5%)", desc: excellence > 0 ? `年度 1~12 月累積 (月均攤提，${status.lines} 條線)` : pearlLineDesc, amount: excellence, color: excellence > 0 ? "text-warning" : "text-secondary" },
        { label: "珍鑽海外旅遊獎勵 (1.5%)", desc: travel > 0 ? `年度 7~6 月累積 (月均攤提，${status.lines} 條線)` : pearlLineDesc, amount: travel, color: travel > 0 ? "text-warning" : "text-secondary" },
        { label: "尊爵購車基金 (3.5%)", desc: carDesc, amount: carFund, color: carFund > 0 ? "text-warning" : "text-secondary" }
    ];

    items.forEach(item => {
        $tbody.append(`
            <tr>
                <td>
                    <div class="fw-bold ${item.color} small">${item.label}</div>
                    <div class="text-secondary" style="font-size: 0.72rem;">${item.desc}</div>
                </td>
                <td class="text-end align-middle fw-bold ${item.amount > 0 ? 'text-price-unit' : 'text-muted'}">
                    ${formatLocalCurrency(item.amount)}
                </td>
            </tr>
        `);
    });

    $tbody.append(`
        <tr class="border-top border-secondary border-opacity-50">
            <td class="fw-bold text-warning">當月預估合計收益</td>
            <td class="text-end align-middle text-price-total fs-6">
                ${formatLocalCurrency(total)}
            </td>
        </tr>
    `);
}

function renderTopologyRescue(lines, pearlLines, hasAutoRescue, currentRank) {
    const $container =$('#topologyRescueContainer');
    $container.empty();
    const mgrSvText = (APP_CONFIG.ORG?.SV_LINE_MANAGER || 3200).toLocaleString();

    $container.append(`
        <div class="card-incard p-3 rounded-3">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="small text-secondary fw-bold"><i class="fa-solid fa-sitemap text-secondary me-1"></i>直屬合格經理線拓樸</span>
                <span class="badge badge-secondary">${lines} 條實動線</span>
            </div>
            <div class="d-flex gap-1 flex-wrap">
                ${Array.from({ length: Math.max(10, lines) }).map((_, i) => {
                    const isFilled = i < lines;
                    const isPearl = i < pearlLines;
                    let color = isPearl ? 'btn-outline-warning' : (isFilled ? 'btn-outline-secondary' : 'btn-outline-muted');
                    return `<button type="button" class="btn btn-sm ${color} py-0 px-2" style="font-size: 0.75rem;" disabled>${i + 1}${isPearl ? '★' : ''}</button>`;
                }).join('')}
            </div>
            <div class="text-secondary small mt-2" style="font-size: 0.75rem;">
                標註 ★ 為實動珍珠線 (獨立分支計算，同線僅採計 1 條)。
            </div>
        </div>
    `);

    const rescueStatusHtml = hasAutoRescue
        ? `<div class="card-incard p-3 rounded-3 border-warning">
                <div class="d-flex align-items-center gap-2 text-warning fw-bold small mb-1">
                    <i class="fa-solid fa-shield-cat fs-5 me-1"></i>第 5 條線業績自動補救已啟動
                </div>
                <div class="text-warning small" style="font-size: 0.78rem;">
                    您已培育 5 條以上合格經理線，第 5 條經理線之小組業績已自動填補您本人 ${mgrSvText} SV 小組缺口，免除保級顧慮（★ 注意：合格小組獎金除外，仍須實質達標）。
                </div>
           </div>`
        : `<div class="card-incard p-3 rounded-3">
                <div class="d-flex align-items-center gap-2 text-secondary fw-bold small mb-1">
                    <i class="fa-solid fa-shield text-secondary me-1"></i>業績自動補救機制守則
                </div>
                <div class="text-secondary small" style="font-size: 0.78rem;">
                    珍珠級以上經營者若培育達 5 條合格經理線，將啟動自動補救機制，免受每月 ${mgrSvText} SV 考核限制（合格小組獎金仍須實質達標）。
                </div>
           </div>`;

    $container.append(rescueStatusHtml);
}

function renderDashboardCharts(incomeData, currentRank, targetRank, currentGaps) {
    const { symbol: currencySymbol } = getCurrencyFactor();

    // 1. 各項獎金拆解資料 (合格小組與經理分開計入圖表)
    const bonusItems = [
        { label: '個人階差', val: incomeData.rebateIncome },
        { label: '小組差額', val: incomeData.groupDiffIncome },
        { label: '合格小組獎金', val: incomeData.groupBonusIncome },
        { label: '合格經理獎金', val: incomeData.managerBonusIncome },
        { label: '全球領導獎金', val: incomeData.leadershipBonusIncome },
        { label: '珍鑽分紅', val: incomeData.pearlDividendIncome },
        { label: '年度卓越', val: incomeData.excellenceIncome },
        { label: '海外旅遊', val: incomeData.travelIncome },
        { label: '贈車基金', val: incomeData.carFundIncome }
    ].filter(i => i.val > 0);

    const totalIncome = bonusItems.reduce((acc, cur) => acc + cur.val, 0);

    // --- 圖表 1：獎金結構佔比 (甜甜圈環形圖 + 中央 KPI 注入) ---
    AppChart.render('chartBonusPie', AppChart.createDoughnut({
        labels: bonusItems.map(i => i.label),
        data: bonusItems.map(i => Math.round(i.val)),
        colors: [
            '#38bdf8', '#0284c7', '#10b981', '#34d399', '#facc15',
            '#f59e0b', '#ec4899', '#8b5cf6', '#6366f1'
        ],
        unit: currencySymbol,
        centerKpi: {
            label: '預估總收益',
            value: formatLocalCurrency(totalIncome)
        }
    }));

    // --- 圖表 2：目標晉升六維度達成率 (多維雷達圖) ---
    AppChart.render('chartGapsRadar', AppChart.createRadar({
        labels: ['個人業績', '累計業績', '責任小組', '經理線數', '珍珠線數', '總業績'],
        datasets: [{
            label: '達成率',
            data: currentGaps.rates,
            color: '#8b5cf6',
            fill: true
        }],
        suggestedMax: 100,
        unit: '%'
    }));
}

// ==========================================================================
// 8. DataTable.js 渲染 (官方職級字典表)
// ==========================================================================
function renderRankDataTable() {
    if (!$('#tableRankDictionary').length) return;

    const formatted = appState.activeRankList.map(r => {
        let conds = [];
        if (r.month_personal_sv_req > 0) conds.push(`個人 ${Number(r.month_personal_sv_req).toLocaleString()} SV`);
        if (r.cum_group_sv_req > 0) conds.push(`累計 ${Number(r.cum_group_sv_req).toLocaleString()} SV`);
        if (r.month_group_sv_req > 0) conds.push(`小組 ${Number(r.month_group_sv_req).toLocaleString()} SV`);
        if (r.qualified_lines_req > 0) conds.push(`經理線 ${r.qualified_lines_req} 條`);
        if (r.pearl_lines_req > 0) conds.push(`珍珠線 ${r.pearl_lines_req} 條`);
        if (r.month_total_org_sv_req > 0) conds.push(`整組 ${Number(r.month_total_org_sv_req).toLocaleString()} SV`);
        if (r.consecutive_months_req > 1) conds.push(`連續 ${r.consecutive_months_req} 個月`);
        if (r.cooling_period_month > 0) conds.push(`冷卻期 ${r.cooling_period_month} 個月`);

        let rightsArr = [];
        if (r.has_group_bonus) rightsArr.push('小組10%');
        if (r.has_manager_bonus) rightsArr.push('經理5%');
        if (r.has_pearl_dividend) rightsArr.push('珍鑽分紅5%');
        if (r.has_annual_excellence) rightsArr.push('卓越5%');
        if (r.has_travel_incentive) rightsArr.push('旅遊1.5%');
        if (r.has_car_fund) rightsArr.push(r.car_reward_type ? `贈車 (${r.car_reward_type})` : '購車基金');

        const badgeHtml = (typeof UIBadges !== 'undefined' && UIBadges.rank && UIBadges.rank.badge)
            ? UIBadges.rank.badge(r)
            : `<span class="badge" style="background-color: ${r.badge_color_hex || '#6c757d'}">${r.rank_name_zh}</span>`;

        return {
            rank: badgeHtml,
            conditions: `<div class="text-light small tabular-nums cell-wrap">${conds.join(' ‧ ') || '入會資料袋 ' + formatMoney(1000)}</div>`,
            rebate_rate: `<span class="text-rate">${Math.round(r.direct_rebate_rate * 100)}%</span>`,
            leadership: r.leadership_gen_depth > 0 ? `${r.leadership_gen_depth} 代 (6%)` : '-',
            rights: `<div class="text-secondary small cell-wrap">${rightsArr.join(' ‧ ') || '個人階差回饋'}</div>`
        };
    });

    if (dataTableRankDictionary) {
        dataTableRankDictionary.clear().rows.add(formatted).draw();
    } else {
        dataTableRankDictionary = $('#tableRankDictionary').DataTable({
            data: formatted,
            autoWidth: false,
            searching: false,
            ordering: false,
            info: false,
            paging: false,
            columns: [
                { data: 'rank', className: 'text-nowrap text-center', width: '130px' },
                { data: 'conditions', width: '280px' },
                { data: 'rebate_rate', className: 'text-end', width: '105px' },
                { data: 'leadership', className: 'text-end text-success', width: '125px' },
                { data: 'rights', width: '340px' }
            ]
        });
    }
}
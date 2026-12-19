// ==========================================================================
// 1. Google 雲端試算表設定與常數定義
// ==========================================================================
const SPREADSHEET_ID = {
    PSN: APP_CONFIG.SHEETS.PSN,
    ORG: APP_CONFIG.SHEETS.ORG,
    CRM: APP_CONFIG.SHEETS.CRM,
    PRD: APP_CONFIG.SHEETS.PRD,
    PSI: APP_CONFIG.SHEETS.PSI,
    FIN: APP_CONFIG.SHEETS.FIN,
    RES: APP_CONFIG.SHEETS.RES,
    MY: APP_CONFIG.SHEETS.MY
};

const SHEET_NAMES = {
    PERSON: APP_CONFIG.SHEET_NAMES?.PSN?.PERSON || '個人主檔',
    FOLLOW_LOGS: APP_CONFIG.SHEET_NAMES?.PSN?.FOLLOW_LOGS || '跟進談話',
    PARTNERS: APP_CONFIG.SHEET_NAMES?.ORG?.PARTNERS || '夥伴主檔',
    RANKS: APP_CONFIG.SHEET_NAMES?.ORG?.RANKS || '職級主檔',
    CUSTOMERS: APP_CONFIG.SHEET_NAMES?.CRM?.CUSTOMERS || '客戶主檔',
    INTERACTIONS: APP_CONFIG.SHEET_NAMES?.CRM?.INTERACTIONS || '關懷紀錄',
    PRODUCTS: APP_CONFIG.SHEET_NAMES?.PRD?.PRODUCTS || '產品主檔',
    WAREHOUSES: APP_CONFIG.SHEET_NAMES?.PSI?.WAREHOUSES || '據點倉儲',
    INBOUND_ORDERS: APP_CONFIG.SHEET_NAMES?.PSI?.INBOUND_ORDERS || '進貨主檔',
    OUTBOUND_ORDERS: APP_CONFIG.SHEET_NAMES?.PSI?.OUTBOUND_ORDERS || '銷貨主檔',
    ALERTS: APP_CONFIG.SHEET_NAMES?.PSI?.ALERTS || '庫存預警',
    BONUS_PAYOUTS: APP_CONFIG.SHEET_NAMES?.FIN?.BONUS_PAYOUTS || '實收獎金',
    ANNOUNCEMENTS: APP_CONFIG.SHEET_NAMES?.RES?.ANNOUNCEMENTS || '公告主檔',
    EVENTS: APP_CONFIG.SHEET_NAMES?.RES?.EVENTS || '活動講座',
    TRIPS: APP_CONFIG.SHEET_NAMES?.MY?.TRIPS || '出差任務',
    PREPARATIONS: APP_CONFIG.SHEET_NAMES?.MY?.PREPARATIONS || '行前準備'
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
const appState = {
    personsMap: {},
    partners: [],
    ranksMap: {},
    followLogs: [],
    customers: [],
    interactions: [],
    warehouses: {},
    products: {},
    inbounds: [],
    outbounds: [],
    alerts: [],
    bonusPayouts: [],
    announcements: [],
    events: [],
    trips: [],
    preparations: [],
    marketFilter: 'ALL',       // 'ALL' | 'TW' | 'MY'
    trendMode: 'MONTH',        // 'MONTH' | 'DAY' | 'FOLLOWUPS' | 'PARTNERS'
    breakdownMode: 'RANKS'     // 'RANKS' | 'FUNNEL' | 'FINANCE' | 'CORE_SV'
};

let dataTablePsiAlerts = null;
let dataTableHomeAnnouncements = null;
let dataTableHomeEvents = null;
let dataTableHomeTrips = null;
let countdownTimer = null;
let isInitialized = false;

// ==========================================================================
// 3. 生命週期與事件綁定
// ==========================================================================
window.addEventListener('AppReady', async () => {
    if (isInitialized) return;
    isInitialized = true;

    bindUIEvents();
    updatePerformanceCalendarBanner();
    await fetchGoogleSheetsData();
});

window.addEventListener('PerfCalendarReady', () => {
    updatePerformanceCalendarBanner();
    if (appState.outbounds.length > 0) {
        renderAllViews();
    }
});

function bindUIEvents() {
    // 站內 iframe 導覽同步（連動 hub/index.html 左側選單與 Hash）
    $(document).on('click', '[data-nav-page]', function (e) {
        const targetPage = $(this).attr('data-nav-page');
        if (!targetPage) return;
        if (window.parent && window.parent !== window && typeof window.parent.loadPage === 'function') {
            e.preventDefault();
            window.parent.loadPage(targetPage);
        }
    });

    // 市場切換膠囊
    $('#filterMarketGroup button[data-market]').on('click', function () {
        const nextMarket = $(this).attr('data-market') || 'ALL';
        if (appState.marketFilter === nextMarket) return;
        appState.marketFilter = nextMarket;
        $('#filterMarketGroup button').removeClass('active');
        $(this).addClass('active');
        renderAllViews();
    });

    // 複製今日戰報
    $('#btnCopyDailyBrief').on('click', copyDailyBriefToClipboard);

    // 趨勢圖時間維度切換
    const trendMeta = {
        btnTrendMonth: 'MONTH',
        btnTrendDay: 'DAY',
        btnTrendFollowups: 'FOLLOWUPS',
        btnTrendPartners: 'PARTNERS'
    };

    $('#btnTrendMonth, #btnTrendDay, #btnTrendFollowups, #btnTrendPartners').on('click', function () {
        const nextMode = trendMeta[this.id];
        if (!nextMode || appState.trendMode === nextMode) return;
        appState.trendMode = nextMode;
        $('#btnTrendMonth, #btnTrendDay, #btnTrendFollowups, #btnTrendPartners').removeClass('active');
        $(this).addClass('active');
        renderTrendChart();
    });

    // 結構分布圖切換
    const breakdownMeta = {
        btnBreakdownRanks: { mode: 'RANKS', title: '夥伴職級分布' },
        btnBreakdownFunnel: { mode: 'FUNNEL', title: '客戶漏斗分布' },
        btnBreakdownFinance: { mode: 'FINANCE', title: '本月入庫／出庫／獎金 (NT$)' },
        btnBreakdownCoreSv: { mode: 'CORE_SV', title: '核心雙人 SV 達標進度' }
    };

    $('#btnBreakdownRanks, #btnBreakdownFunnel, #btnBreakdownFinance, #btnBreakdownCoreSv').on('click', function () {
        const cfg = breakdownMeta[this.id];
        if (!cfg || appState.breakdownMode === cfg.mode) return;
        appState.breakdownMode = cfg.mode;
        $('#btnBreakdownRanks, #btnBreakdownFunnel, #btnBreakdownFinance, #btnBreakdownCoreSv').removeClass('active');
        $(this).addClass('active');
        $('#breakdownTitle').text(cfg.title);
        renderBreakdownChart();
    });

    // 下方監控頁籤切換：更新標題並調整 DataTables 欄寬
    const tableTitleMap = {
        '#panePsiAlerts': '待處理庫存預警',
        '#paneAnnouncements': '團隊公告清單',
        '#paneEvents': '近期活動講座',
        '#paneTrips': '出差任務清單'
    };

    $('#homeMonitorTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (tableTitleMap[target]) {
            $('#monitorTableTitle').text(tableTitleMap[target]);
        }
        if (target === '#panePsiAlerts' && dataTablePsiAlerts) {
            requestAnimationFrame(() => dataTablePsiAlerts.columns.adjust().draw(false));
        } else if (target === '#paneAnnouncements' && dataTableHomeAnnouncements) {
            requestAnimationFrame(() => dataTableHomeAnnouncements.columns.adjust().draw(false));
        } else if (target === '#paneEvents' && dataTableHomeEvents) {
            requestAnimationFrame(() => dataTableHomeEvents.columns.adjust().draw(false));
        } else if (target === '#paneTrips' && dataTableHomeTrips) {
            requestAnimationFrame(() => dataTableHomeTrips.columns.adjust().draw(false));
        }
    });
}

function renderRecentOutboundsTable() {
    const { outbounds } = getFilteredData();
    const formatted = [...outbounds]
        .sort((a, b) => (AppDate.toInput(b.outboundDate) || '').localeCompare(AppDate.toInput(a.outboundDate) || ''))
        .slice(0, 50)
        .map(o => {
            const warehouseName = typeof EntityResolver !== 'undefined'
                ? EntityResolver.warehouse(o.warehouseId, appState.warehouses, 1)
                : (o.warehouseId || '-');
            const prefix = o.currencyCode === 'MYR' ? 'RM ' : 'NT$ ';
            return {
                outboundDate: AppDate.toInput(o.outboundDate) || '-',
                warehouseName,
                categoryAndRecipient: `${o.orderCategory}｜${o.recipientName || '-'}`,
                amountText: `${prefix}${Math.round(o.totalSalesAmount).toLocaleString('zh-TW')}`,
                svText: `${Math.round(o.totalSv).toLocaleString('zh-TW')} SV`,
                fulfillmentStatus: o.fulfillmentStatus || '已交付',
                id: o.id
            };
        });

    if (dataTableRecentOutbounds) {
        dataTableRecentOutbounds.clear().rows.add(formatted).draw();
        return;
    }

    dataTableRecentOutbounds = $('#tableRecentOutbounds').DataTable({
        data: formatted,
        autoWidth: false,
        pageLength: 10,
        lengthChange: false,
        searching: false,
        info: true,
        order: [[0, 'desc']],
        columns: [
            { data: 'outboundDate', width: '13%' },
            { data: 'warehouseName', width: '16%' },
            {
                data: 'categoryAndRecipient',
                width: '27%',
                render: (data) => `<div class="cell-wrap">${escapeHtml(data)}</div>`
            },
            {
                data: 'amountText',
                width: '14%',
                className: 'text-end'
            },
            {
                data: 'svText',
                width: '12%',
                className: 'text-end fw-bold text-warning'
            },
            {
                data: 'fulfillmentStatus',
                width: '12%',
                render: (data) => {
                    const cls = data === '已交付' ? 'text-bg-success' : 'text-bg-secondary';
                    return `<span class="badge ${cls}">${escapeHtml(data)}</span>`;
                }
            },
            {
                data: 'id',
                width: '6%',
                orderable: false,
                className: 'text-end',
                render: () => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <a href="psi-outbound.html" data-nav-page="psi-outbound.html" class="btn btn-sm btn-outline-info py-1 px-2" title="前往銷貨出庫管理">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </a>
                    </div>
                `
            }
        ]
    });
}

// ==========================================================================
// 4. 資料讀取與 0-Based 解析
// ==========================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在同步核心戰情資料...', '載入中...');

    try {
        const failedSheets = [];
        const safeFetch = (sheetId, sheetName) =>
            fetchGoogleSheetCsv(sheetId, sheetName).catch(err => {
                console.warn(`[HOME] 讀取工作表 ${sheetName} 失敗:`, err);
                failedSheets.push(sheetName);
                return [];
            });

        const [
            rawPersons,
            rawPartners,
            rawRanks,
            rawFollowLogs,
            rawCustomers,
            rawInteractions,
            rawWarehouses,
            rawProducts,
            rawInbounds,
            rawOutbounds,
            rawAlerts,
            rawBonusPayouts,
            rawAnnouncements,
            rawEvents,
            rawTrips,
            rawPreparations
        ] = await Promise.all([
            safeFetch(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSON),
            safeFetch(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS),
            safeFetch(SPREADSHEET_ID.ORG, SHEET_NAMES.RANKS),
            safeFetch(SPREADSHEET_ID.PSN, SHEET_NAMES.FOLLOW_LOGS),
            safeFetch(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS),
            safeFetch(SPREADSHEET_ID.CRM, SHEET_NAMES.INTERACTIONS),
            safeFetch(SPREADSHEET_ID.PSI, SHEET_NAMES.WAREHOUSES),
            safeFetch(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS),
            safeFetch(SPREADSHEET_ID.PSI, SHEET_NAMES.INBOUND_ORDERS),
            safeFetch(SPREADSHEET_ID.PSI, SHEET_NAMES.OUTBOUND_ORDERS),
            safeFetch(SPREADSHEET_ID.PSI, SHEET_NAMES.ALERTS),
            safeFetch(SPREADSHEET_ID.FIN, SHEET_NAMES.BONUS_PAYOUTS),
            safeFetch(SPREADSHEET_ID.RES, SHEET_NAMES.ANNOUNCEMENTS),
            safeFetch(SPREADSHEET_ID.RES, SHEET_NAMES.EVENTS),
            safeFetch(SPREADSHEET_ID.MY, SHEET_NAMES.TRIPS),
            safeFetch(SPREADSHEET_ID.MY, SHEET_NAMES.PREPARATIONS)
        ]);

        if (failedSheets.length > 0 && typeof AppToast !== 'undefined') {
            AppToast.warning(`部分工作表載入異常（${failedSheets.join('、')}），首頁統計數字可能不完整。`);
        }

        // 解析基礎字典
        appState.personsMap = parsePersonsMap(rawPersons);
        appState.ranksMap = parseRanksMap(rawRanks);
        appState.warehouses = parseWarehousesMap(rawWarehouses);
        appState.products = parseProductsMap(rawProducts);

        // 解析核心業務資料
        appState.partners = parsePartnersTable(rawPartners);
        appState.followLogs = parseFollowLogsTable(rawFollowLogs);
        appState.customers = parseCustomersTable(rawCustomers);
        appState.interactions = parseInteractionsTable(rawInteractions);
        appState.inbounds = parseInboundsTable(rawInbounds);
        appState.outbounds = parseOutboundsTable(rawOutbounds);
        appState.alerts = parseAlertsTable(rawAlerts);
        appState.bonusPayouts = parseBonusPayoutsTable(rawBonusPayouts);
        appState.announcements = parseAnnouncementsTable(rawAnnouncements);
        appState.events = parseEventsTable(rawEvents);
        appState.trips = parseTripsTable(rawTrips);
        appState.preparations = parsePreparationsTable(rawPreparations);

        updateSyncTimestamp();
        updatePerformanceCalendarBanner();
        renderAllViews();

        AppToast.success('核心戰情資料同步完成');
    } catch (err) {
        console.error('核心首頁資料同步異常:', err);
        AppToast.error(`資料讀取異常：${err.message}`);
    } finally {
        AppLoading.hide();
    }
}

function renderAllViews() {
    renderHudKpis();
    renderTrendChart();
    renderBreakdownChart();
    renderPsiAlertsTable();
    renderHomeAnnouncementsTable();
    renderHomeEventsTable();
    renderHomeTripsTable();
    renderTripCountdownCard();
}

function parseRanksMap(rows) {
    const map = {};
    (rows || []).forEach((r, idx) => {
        const rankId = getVal(r, 0);
        const rankName = getVal(r, 3);
        const isActive = getVal(r, 28, 'Y').toUpperCase();
        if (rankId && rankName && isActive !== 'N') {
            map[rankId] = {
                rankId,
                rankName,
                sortOrder: parseInt(getVal(r, 27, String((idx + 1) * 10)), 10) || ((idx + 1) * 10)
            };
        }
    });
    return map;
}

function parseWarehousesMap(rows) {
    const map = {};
    (rows || []).forEach(r => {
        const id = getVal(r, 0);
        const name = getVal(r, 1);
        const type = getVal(r, 2);
        if (id) {
            map[id] = { id, name: name || id, type };
        }
    });
    return map;
}

function parseProductsMap(rows) {
    const map = {};
    (rows || []).forEach(r => {
        const code = getVal(r, 0);
        const region = getVal(r, 1, 'TW').toUpperCase();
        const name = getVal(r, 3);
        const shortName = getVal(r, 4);
        if (code) {
            map[code] = {
                code,
                region,
                name: name || code,
                short_name: shortName || name || code
            };
        }
    });
    return map;
}

function parsePersonsMap(rows) {
    const map = {};
    (rows || []).forEach(r => {
        const personId = getVal(r, 0);
        const nameZh = getVal(r, 1, '');
        if (personId) {
            map[personId] = { personId, nameZh };
        }
    });
    return map;
}

function parsePartnersTable(rows) {
    return (rows || []).map(r => ({
        partnerId: getVal(r, 0),
        personId: getVal(r, 1, ''),
        currentRankId: getVal(r, 13, ''),
        countryCode: getVal(r, 17, 'TW').toUpperCase(),
        isOurTeam: getVal(r, 18, 'Y').toUpperCase(),
        operatorStatus: getVal(r, 22, '活躍'),
        joinDate: getVal(r, 30, '')
    })).filter(p => p.partnerId !== '');
}

function parseFollowLogsTable(rows) {
    return (rows || []).map(r => ({
        logId: getVal(r, 0),
        marketCode: getVal(r, 2, 'TW').toUpperCase(),
        followDate: getVal(r, 4, ''),
        contactMode: getVal(r, 5, '線上')
    })).filter(f => f.logId !== '');
}

function parseCustomersTable(rows) {
    return (rows || []).map(r => ({
        customerId: getVal(r, 0),
        customerType: getVal(r, 2, ''),
        pipelineStage: getVal(r, 3, '新線索')
    })).filter(c => c.customerId !== '');
}

function parseInteractionsTable(rows) {
    return (rows || []).map(r => ({
        interactionId: getVal(r, 0),
        interactionType: getVal(r, 3, '線下'),
        interactionTime: getVal(r, 5, '')
    })).filter(i => i.interactionId !== '');
}

function parseInboundsTable(rows) {
    return (rows || []).map(r => ({
        id: getVal(r, 0),
        performanceMonth: getVal(r, 4, ''),
        svOwnerPartnerId: getVal(r, 9, ''),
        inboundDate: getVal(r, 10, ''),
        currencyCode: getVal(r, 11, 'TWD').toUpperCase(),
        totalCostAmount: parseFloat(getVal(r, 14, '0')) || 0,
        totalSv: parseFloat(getVal(r, 15, '0')) || 0,
        status: getVal(r, 19, '草稿')
    })).filter(d => d.id !== '');
}

function parseBonusPayoutsTable(rows) {
    return (rows || []).map(r => {
        const currency = getVal(r, 6, 'TWD').toUpperCase();
        const gross = parseFloat(getVal(r, 7, '0')) || 0;
        const netTwd = parseFloat(getVal(r, 12, '0')) || 0;
        return {
            payoutId: getVal(r, 0),
            partnerId: getVal(r, 2, ''),
            calcMonth: getVal(r, 4, ''),
            countryCode: getVal(r, 5, 'TW').toUpperCase(),
            currencyCode: currency,
            netPayoutTwd: netTwd > 0 ? netTwd : toTwdAmount(gross, currency)
        };
    }).filter(b => b.payoutId !== '');
}

function toTwdAmount(amount, currencyCode) {
    const num = Number(amount) || 0;
    if ((currencyCode || 'TWD').toUpperCase() === 'MYR') {
        const rate = APP_CONFIG?.FIN?.EXCHANGE_RATE?.MYR_TWD || 8;
        return num * rate;
    }
    return num;
}

function parseOutboundsTable(rows) {
    return (rows || []).map(r => ({
        id: getVal(r, 0),
        orderCategory: getVal(r, 1, '零售客銷售'),
        warehouseId: getVal(r, 5, ''),
        outboundDate: getVal(r, 10, ''),
        currencyCode: getVal(r, 11, 'TWD').toUpperCase(),
        totalSalesAmount: parseFloat(getVal(r, 14, '0')) || 0,
        totalSv: parseFloat(getVal(r, 17, '0')) || 0,
        recipientName: getVal(r, 22, '-'),
        fulfillmentStatus: getVal(r, 26, '已交付')
    })).filter(o => o.id !== '');
}

function parseAlertsTable(rows) {
    return (rows || []).map(r => ({
        id: getVal(r, 0),
        alertType: getVal(r, 1, '低於安全水位'),
        warehouseId: getVal(r, 2, ''),
        productId: getVal(r, 3, ''),
        batchNo: getVal(r, 5, '-'),
        expiryDate: getVal(r, 6, '-'),
        currentQty: parseInt(getVal(r, 7, '0'), 10) || 0,
        daysToExpire: getVal(r, 9) !== '' ? parseInt(getVal(r, 9), 10) : null,
        alertLevel: getVal(r, 10, '注意'),
        status: getVal(r, 11, '未處理')
    })).filter(a => a.id !== '');
}

function parseAnnouncementsTable(rows) {
    return (rows || []).map(r => ({
        id: getVal(r, 0),
        publisherUnit: getVal(r, 1, '團隊公告'),
        countryCode: getVal(r, 2, 'TW').toUpperCase(),
        category: getVal(r, 3, '公告'),
        title: getVal(r, 4, ''),
        isPinned: ['Y', '是', 'TRUE', '1'].includes(getVal(r, 10, 'N').toUpperCase()),
        status: getVal(r, 11, '已發布'),
        publishDate: getVal(r, 12, '') || getVal(r, 16, '')
    })).filter(a => a.id !== '' && a.title !== '');
}

function parseEventsTable(rows) {
    return (rows || []).map(r => ({
        id: getVal(r, 0),
        region: getVal(r, 1, '線上'),
        title: getVal(r, 4, ''),
        eventType: getVal(r, 5, '活動'),
        startAt: getVal(r, 12, ''),
        status: getVal(r, 21, '開放報名')
    })).filter(e => e.id !== '' && e.title !== '');
}

function parseTripsTable(rows) {
    return (rows || []).map(r => ({
        tripId: getVal(r, 0),
        tripCode: getVal(r, 1, ''),
        tripName: getVal(r, 2, ''),
        countryCode: getVal(r, 3, 'MY').toUpperCase(),
        city: getVal(r, 4, ''),
        startDate: getVal(r, 5, ''),
        endDate: getVal(r, 6, ''),
        status: getVal(r, 11, '規劃中')
    })).filter(t => t.tripId !== '');
}

function parsePreparationsTable(rows) {
    return (rows || []).map(r => ({
        prepId: getVal(r, 0),
        tripId: getVal(r, 1),
        status: getVal(r, 6, '未完成'),
        isConfirmed: getVal(r, 7, 'N').toUpperCase() === 'Y'
    })).filter(p => p.prepId !== '');
}

// ==========================================================================
// 5. 市場篩選輔助與戰報複製
// ==========================================================================
function matchesMarket(countryCode) {
    if (appState.marketFilter === 'ALL') return true;
    return (countryCode || 'TW').toUpperCase() === appState.marketFilter;
}

function getAlertRegion(alertItem) {
    const wh = String(alertItem.warehouseId || '').toUpperCase();
    if (wh.includes('-MY-') || wh.includes('MY')) return 'MY';
    const prd = appState.products[alertItem.productId];
    if (prd && prd.region) return prd.region;
    return 'TW';
}

function getFilteredData() {
    const partners = appState.partners.filter(p =>
        p.isOurTeam !== 'N' && p.operatorStatus !== '退出' && p.operatorStatus !== '離隊' && matchesMarket(p.countryCode)
    );
    const followLogs = appState.followLogs.filter(f => matchesMarket(f.marketCode));
    const outbounds = appState.outbounds.filter(o =>
        o.fulfillmentStatus !== '已取消' && matchesMarket(o.currencyCode === 'MYR' ? 'MY' : 'TW')
    );
    const alerts = appState.alerts.filter(a =>
        a.status !== '已解決' && a.status !== '已忽略' && a.status !== '已結案' && matchesMarket(getAlertRegion(a))
    );
    return { partners, followLogs, outbounds, alerts };
}

function copyDailyBriefToClipboard() {
    const currentMonth = getCurrentPerfMonth();
    const marketLabel = appState.marketFilter === 'ALL' ? '全市場 (TW+MY)' : (appState.marketFilter === 'TW' ? '台灣 TW' : '馬來西亞 MY');
    const lines = [
        `【榮祥團隊核心戰報】${AppDate.now('date')} (${marketLabel})`,
        `・當期業績月：${currentMonth}`,
        `・團隊活躍夥伴：${$('#hudPartnersCount').text()} 人`,
        `・本月跟進／關懷：${$('#hudFollowupsCount').text()} 次`,
        `・客戶名單總數：${$('#hudCustomersCount').text()} 人`,
        `・本月出庫 SV：${$('#hudMonthSv').text()} SV（${$('#summaryOrderCount').text()}）`,
        `  └ 台灣：${$('#summaryTwSv').text()} ｜ 馬來西亞：${$('#summaryMySv').text()}`,
        `・待處理庫存預警：${$('#hudPendingAlerts').text()} 件`,
        `・出差戰備：${$('#tripMissionTitle').text()}（${$('#tripMissionDate').text()}｜準備 ${$('#tripPrepSummary').text()}）`
    ];

    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text)
            .then(() => AppToast.success('已複製今日戰報摘要'))
            .catch(() => fallbackCopyText(text));
    } else {
        fallbackCopyText(text);
    }
}

function fallbackCopyText(text) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    AppToast.success('已複製今日戰報摘要');
}

// ==========================================================================
// 6. HUD、日曆與圖表渲染
// ==========================================================================
function updateSyncTimestamp() {
    $('#syncTimestamp').html(`<i class="fa-regular fa-clock me-1"></i>最後同步：${AppDate.now('full')}`);
}

function getCurrentPerfMonth() {
    const todayInput = AppDate.now('input');
    if (typeof AppDate.resolvePerfMonth === 'function') {
        const region = appState.marketFilter === 'MY' ? 'MY' : 'TW';
        return AppDate.resolvePerfMonth(todayInput, undefined, false, region) || todayInput.slice(0, 7);
    }
    return todayInput.slice(0, 7);
}

function updatePerformanceCalendarBanner() {
    const currentMonth = getCurrentPerfMonth();
    $('#badgePerfPeriod').html(`<i class="fa-solid fa-calendar-week me-1"></i>業績月 ${currentMonth}`);

    const cal = typeof AppDate.getPerfCalendar === 'function' ? AppDate.getPerfCalendar(currentMonth, 'TW') : null;
    if (cal && cal.closing_date) {
        const suppText = cal.supp_date ? ` ｜ 補業績日：${cal.supp_date}` : '';
        $('#calendarSummaryText').text(`起算：${cal.period_start_at || '-'} ｜ 結算日：${cal.closing_date}${suppText}`);
    } else {
        $('#calendarSummaryText').text(`目前依自然月（${currentMonth}）統計營運指標`);
    }
}

function renderHudKpis() {
    const currentMonth = getCurrentPerfMonth();
    const { partners, followLogs, outbounds, alerts } = getFilteredData();

    $('#hudPartnersCount').text(partners.length.toLocaleString('zh-TW'));

    const monthFollowups = followLogs.filter(f => AppDate.toYearMonth(f.followDate, '-') === currentMonth).length;
    const monthInteractions = appState.marketFilter === 'MY'
        ? 0
        : appState.interactions.filter(i => AppDate.toYearMonth(i.interactionTime, '-') === currentMonth).length;
    $('#hudFollowupsCount').text((monthFollowups + monthInteractions).toLocaleString('zh-TW'));

    $('#hudCustomersCount').text(appState.customers.length.toLocaleString('zh-TW'));

    const monthOutbounds = outbounds.filter(o => {
        const perfMonth = typeof AppDate.resolvePerfMonth === 'function'
            ? AppDate.resolvePerfMonth(o.outboundDate, undefined, false, o.currencyCode === 'MYR' ? 'MY' : 'TW')
            : AppDate.toYearMonth(o.outboundDate, '-');
        return perfMonth === currentMonth;
    });

    const monthSv = monthOutbounds.reduce((sum, o) => sum + (o.totalSv || 0), 0);
    const twSv = monthOutbounds.filter(o => o.currencyCode !== 'MYR').reduce((sum, o) => sum + (o.totalSv || 0), 0);
    const mySv = monthOutbounds.filter(o => o.currencyCode === 'MYR').reduce((sum, o) => sum + (o.totalSv || 0), 0);

    $('#hudMonthSv').text(Math.round(monthSv).toLocaleString('zh-TW'));
    $('#summaryOrderCount').text(`${monthOutbounds.length.toLocaleString('zh-TW')} 筆`);
    $('#summaryTwSv').text(`${Math.round(twSv).toLocaleString('zh-TW')} SV`);
    $('#summaryMySv').text(`${Math.round(mySv).toLocaleString('zh-TW')} SV`);

    $('#hudPendingAlerts').text(alerts.length.toLocaleString('zh-TW'));

    const activeTrips = appState.trips.filter(t => t.status !== '已結案' && t.status !== '已取消');
    $('#hudActiveTrips').text(activeTrips.length.toLocaleString('zh-TW'));
}

function getRecentMonths(count) {
    const base = new Date();
    const months = [];
    for (let i = count - 1; i >= 0; i--) {
        const d = new Date(base.getFullYear(), base.getMonth() - i, 1);
        months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
    return months;
}

function renderTrendChart() {
    if (typeof AppChart === 'undefined') return;
    const { partners, followLogs, outbounds } = getFilteredData();

    if (appState.trendMode === 'FOLLOWUPS') {
        $('#trendChartTitle').text('近 6 個月跟進動能');

        const months = getRecentMonths(6);
        const onlineData = months.map(ym => {
            const fCount = followLogs.filter(f => AppDate.toYearMonth(f.followDate, '-') === ym && String(f.contactMode).includes('線上')).length;
            const iCount = appState.marketFilter === 'MY' ? 0 : appState.interactions.filter(i => AppDate.toYearMonth(i.interactionTime, '-') === ym && String(i.interactionType).includes('線上')).length;
            return fCount + iCount;
        });
        const offlineData = months.map(ym => {
            const fCount = followLogs.filter(f => AppDate.toYearMonth(f.followDate, '-') === ym && !String(f.contactMode).includes('線上')).length;
            const iCount = appState.marketFilter === 'MY' ? 0 : appState.interactions.filter(i => AppDate.toYearMonth(i.interactionTime, '-') === ym && !String(i.interactionType).includes('線上')).length;
            return fCount + iCount;
        });

        AppChart.render('chartHomeTrend', AppChart.createMultiLine({
            labels: months,
            datasets: [
                { label: '線上跟進／關懷', data: onlineData, color: '#38bdf8' },
                { label: '線下實體互動', data: offlineData, color: '#ec4899' }
            ],
            unit: '次',
            yStepInteger: true
        }));
        return;
    }

    if (appState.trendMode === 'PARTNERS') {
        $('#trendChartTitle').text('近 6 個月夥伴成長');
        const months = getRecentMonths(6);
        const newPartnerCounts = months.map(ym =>
            partners.filter(p => AppDate.toYearMonth(p.joinDate, '-') === ym).length
        );

        AppChart.render('chartHomeTrend', AppChart.createLine({
            labels: months,
            data: newPartnerCounts,
            datasetLabel: '新加入夥伴 (人)',
            color: '#10b981',
            unit: '人',
            yStepInteger: true
        }));
        return;
    }

    $('#trendChartTitle').text(appState.trendMode === 'MONTH' ? '月度出庫趨勢' : '本月日線趨勢');

    let labels = [];
    let svValues = [];
    let orderCounts = [];

    if (appState.trendMode === 'MONTH') {
        const months = getRecentMonths(6);
        labels = months;
        svValues = months.map(ym => Math.round(outbounds
            .filter(o => AppDate.toYearMonth(o.outboundDate, '-') === ym)
            .reduce((sum, o) => sum + (o.totalSv || 0), 0)));
        orderCounts = months.map(ym => outbounds.filter(o => AppDate.toYearMonth(o.outboundDate, '-') === ym).length);
    } else {
        const currentYm = AppDate.now('input').slice(0, 7);
        const dailyMap = new Map();
        outbounds
            .filter(o => AppDate.toYearMonth(o.outboundDate, '-') === currentYm)
            .forEach(o => {
                const dayKey = AppDate.toInput(o.outboundDate).slice(5);
                if (!dayKey) return;
                const prev = dailyMap.get(dayKey) || { sv: 0, count: 0 };
                prev.sv += (o.totalSv || 0);
                prev.count += 1;
                dailyMap.set(dayKey, prev);
            });

        const sortedDays = Array.from(dailyMap.keys()).sort();
        if (sortedDays.length === 0) {
            labels = ['本月暫無出庫紀錄'];
            svValues = [0];
            orderCounts = [0];
        } else {
            labels = sortedDays;
            svValues = sortedDays.map(d => Math.round(dailyMap.get(d).sv));
            orderCounts = sortedDays.map(d => dailyMap.get(d).count);
        }
    }

    AppChart.render('chartHomeTrend', AppChart.createBarLineMixed({
        labels,
        barData: orderCounts,
        barLabel: '出庫單數 (筆)',
        lineData: svValues,
        lineLabel: '出庫累計 SV',
        barColor: '#8b5cf6',
        lineColor: '#ec4899',
        y1Unit: '筆',
        y2Unit: 'SV'
    }));
}

function renderBreakdownChart() {
    if (typeof AppChart === 'undefined') return;
    const { partners, outbounds } = getFilteredData();

    if (appState.breakdownMode === 'RANKS') {
        const countMap = new Map();
        partners.forEach(p => {
            const rankInfo = appState.ranksMap[p.currentRankId];
            const label = rankInfo ? rankInfo.rankName : '未設定';
            countMap.set(label, (countMap.get(label) || 0) + 1);
        });

        const sorted = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
        AppChart.render('chartHomeBreakdown', AppChart.createDoughnut({
            labels: sorted.length ? sorted.map(([k]) => k) : ['無資料'],
            data: sorted.length ? sorted.map(([, v]) => v) : [0],
            colors: ['#8b5cf6', '#38bdf8', '#10b981', '#f59e0b', '#ec4899', '#c084fc'],
            unit: '人',
            centerKpi: { label: '活躍夥伴', value: `${partners.length} 人` }
        }));
    } else if (appState.breakdownMode === 'FUNNEL') {
        const countMap = new Map();
        appState.customers.forEach(c => {
            const stage = c.pipelineStage || '未分類';
            countMap.set(stage, (countMap.get(stage) || 0) + 1);
        });

        const sorted = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
        AppChart.render('chartHomeBreakdown', AppChart.createDoughnut({
            labels: sorted.length ? sorted.map(([k]) => k) : ['無資料'],
            data: sorted.length ? sorted.map(([, v]) => v) : [0],
            colors: ['#38bdf8', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#c084fc'],
            unit: '人',
            centerKpi: { label: '客戶總計', value: `${appState.customers.length} 人` }
        }));
    } else if (appState.breakdownMode === 'FINANCE') {
        const currentMonth = getCurrentPerfMonth();
        const inboundTotalTwd = appState.inbounds
            .filter(d => d.status !== '已取消' && d.status !== '草稿' && matchesMarket(d.currencyCode === 'MYR' ? 'MY' : 'TW'))
            .filter(d => (d.performanceMonth || AppDate.toYearMonth(d.inboundDate, '-')) === currentMonth)
            .reduce((sum, d) => sum + toTwdAmount(d.totalCostAmount, d.currencyCode), 0);

        const outboundTotalTwd = outbounds
            .filter(o => {
                const perfMonth = typeof AppDate.resolvePerfMonth === 'function'
                    ? AppDate.resolvePerfMonth(o.outboundDate, undefined, false, o.currencyCode === 'MYR' ? 'MY' : 'TW')
                    : AppDate.toYearMonth(o.outboundDate, '-');
                return perfMonth === currentMonth;
            })
            .reduce((sum, o) => sum + toTwdAmount(o.totalSalesAmount, o.currencyCode), 0);

        const bonusTotalTwd = appState.bonusPayouts
            .filter(b => b.calcMonth === currentMonth && matchesMarket(b.countryCode))
            .reduce((sum, b) => sum + (b.netPayoutTwd || 0), 0);

        AppChart.render('chartHomeBreakdown', AppChart.createBar({
            labels: ['本月入庫', '本月出庫', '本月獎金'],
            data: [Math.round(inboundTotalTwd), Math.round(outboundTotalTwd), Math.round(bonusTotalTwd)],
            datasetLabel: '金額 (NT$)',
            colors: ['#38bdf8', '#10b981', '#f59e0b'],
            isHorizontal: true,
            unit: '元',
            yStepInteger: true
        }));
    } else {
        const currentMonth = getCurrentPerfMonth();
        const activeThreshold = APP_CONFIG?.ORG?.SV_LINE_ACTIVE || 160;
        const managerThreshold = APP_CONFIG?.ORG?.SV_LINE_MANAGER || 3200;

        const findPartnerIdsByName = (targetName) => {
            const matchedIds = new Set();
            appState.partners.forEach(p => {
                const person = appState.personsMap[p.personId];
                if (person && String(person.nameZh).includes(targetName)) {
                    matchedIds.add(p.partnerId);
                }
            });
            return matchedIds;
        };

        const sumMemberSv = (partnerIdSet) => {
            if (partnerIdSet.size === 0) return 0;
            return Math.round(appState.inbounds
                .filter(d => d.status !== '已取消' && d.status !== '草稿' && partnerIdSet.has(d.svOwnerPartnerId))
                .filter(d => (d.performanceMonth || AppDate.toYearMonth(d.inboundDate, '-')) === currentMonth)
                .reduce((sum, d) => sum + (d.totalSv || 0), 0));
        };

        const raySv = sumMemberSv(findPartnerIdsByName('翁榮祥'));
        const jarvisSv = sumMemberSv(findPartnerIdsByName('林承志'));
        const maxAxis = Math.max(managerThreshold, raySv, jarvisSv);

        AppChart.render('chartHomeBreakdown', {
            type: 'bar',
            data: {
                labels: ['翁榮祥', '林承志'],
                datasets: [
                    {
                        label: `經理門檻 (${managerThreshold.toLocaleString('zh-TW')} SV)`,
                        data: [managerThreshold, managerThreshold],
                        backgroundColor: 'rgba(139, 92, 246, 0.16)',
                        borderColor: 'rgba(139, 92, 246, 0.45)',
                        borderWidth: 1,
                        borderRadius: 6,
                        barThickness: 28,
                        order: 3
                    },
                    {
                        label: `領獎門檻 (${activeThreshold} SV)`,
                        data: [activeThreshold, activeThreshold],
                        backgroundColor: 'rgba(56, 189, 248, 0.35)',
                        borderColor: '#38bdf8',
                        borderWidth: 1,
                        borderRadius: 6,
                        barThickness: 28,
                        order: 2
                    },
                    {
                        label: '本月實際 SV',
                        data: [raySv, jarvisSv],
                        backgroundColor: ['#ec4899', '#10b981'],
                        borderRadius: 6,
                        barThickness: 16,
                        order: 1
                    }
                ]
            },
            options: {
                indexAxis: 'y',
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        labels: { color: AppChart.tokens.text, font: { size: 11 } }
                    },
                    tooltip: {
                        callbacks: {
                            label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.raw || 0).toLocaleString('zh-TW')} SV`
                        }
                    }
                },
                scales: {
                    x: {
                        stacked: false,
                        min: 0,
                        max: maxAxis,
                        grid: { color: AppChart.tokens.grid },
                        ticks: {
                            color: AppChart.tokens.text,
                            callback: (val) => `${Number(val).toLocaleString('zh-TW')} SV`
                        }
                    },
                    y: {
                        stacked: true,
                        grid: { display: false },
                        ticks: { color: AppChart.tokens.text, font: { weight: 'bold' } }
                    }
                }
            }
        });
    }
}

// ==========================================================================
// 7. DataTables 整合（庫存預警 + 公告活動）
// ==========================================================================
function renderPsiAlertsTable() {
    const { alerts } = getFilteredData();
    const formatted = alerts.map(a => {
        const warehouseName = typeof EntityResolver !== 'undefined'
            ? EntityResolver.warehouse(a.warehouseId, appState.warehouses, 1)
            : (a.warehouseId || '-');
        const productName = typeof EntityResolver !== 'undefined'
            ? EntityResolver.product(a.productId, appState.products, 1)
            : (a.productId || '-');

        return {
            warehouseName,
            productName,
            batchAndExpiry: `${a.batchNo || '-'} / ${a.expiryDate || '-'}`,
            currentQty: a.currentQty,
            alertType: a.alertType,
            alertLevel: a.alertLevel,
            id: a.id
        };
    });

    if (dataTablePsiAlerts) {
        dataTablePsiAlerts.clear().rows.add(formatted).draw();
        return;
    }

    dataTablePsiAlerts = $('#tablePsiAlerts').DataTable({
        data: formatted,
        autoWidth: false,
        pageLength: 10,
        lengthChange: false,
        searching: false,
        info: true,
        order: [[3, 'asc']],
        columns: [
            { data: 'warehouseName', width: '16%' },
            {
                data: 'productName',
                width: '24%',
                render: (data) => `<div class="cell-wrap">${escapeHtml(data)}</div>`
            },
            {
                data: 'batchAndExpiry',
                width: '20%',
                render: (data) => `<div class="cell-wrap small text-secondary">${escapeHtml(data)}</div>`
            },
            {
                data: 'currentQty',
                width: '10%',
                className: 'text-end fw-bold'
            },
            {
                data: 'alertType',
                width: '14%',
                render: (data) => `<span class="badge text-bg-secondary">${escapeHtml(data)}</span>`
            },
            {
                data: 'alertLevel',
                width: '10%',
                render: (data) => {
                    const cls = (data === '緊急' || data === '極危' || data === '嚴重') ? 'text-bg-danger' : 'text-bg-warning';
                    return `<span class="badge ${cls}">${escapeHtml(data)}</span>`;
                }
            },
            {
                data: 'id',
                width: '6%',
                orderable: false,
                className: 'text-end',
                render: () => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <a href="psi-alerts.html" data-nav-page="psi-alerts.html" class="btn btn-sm btn-outline-info py-1 px-2" title="前往庫存預警處理">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </a>
                    </div>
                `
            }
        ]
    });
}

function renderRecentOutboundsTable() {
    const { outbounds } = getFilteredData();
    const formatted = [...outbounds]
        .sort((a, b) => (AppDate.toInput(b.outboundDate) || '').localeCompare(AppDate.toInput(a.outboundDate) || ''))
        .slice(0, 50)
        .map(o => {
            const warehouseName = typeof EntityResolver !== 'undefined'
                ? EntityResolver.warehouse(o.warehouseId, appState.warehouses, 1)
                : (o.warehouseId || '-');
            const prefix = o.currencyCode === 'MYR' ? 'RM ' : 'NT$ ';
            return {
                outboundDate: AppDate.toInput(o.outboundDate) || '-',
                warehouseName,
                categoryAndRecipient: `${o.orderCategory}｜${o.recipientName || '-'}`,
                amountText: `${prefix}${Math.round(o.totalSalesAmount).toLocaleString('zh-TW')}`,
                svText: `${Math.round(o.totalSv).toLocaleString('zh-TW')} SV`,
                fulfillmentStatus: o.fulfillmentStatus || '已交付',
                id: o.id
            };
        });

    if (dataTableRecentOutbounds) {
        dataTableRecentOutbounds.clear().rows.add(formatted).draw();
        return;
    }

    dataTableRecentOutbounds = $('#tableRecentOutbounds').DataTable({
        data: formatted,
        autoWidth: false,
        pageLength: 10,
        lengthChange: false,
        searching: false,
        info: true,
        order: [[0, 'desc']],
        columns: [
            { data: 'outboundDate', width: '13%' },
            { data: 'warehouseName', width: '16%' },
            {
                data: 'categoryAndRecipient',
                width: '27%',
                render: (data) => `<div class="cell-wrap">${escapeHtml(data)}</div>`
            },
            {
                data: 'amountText',
                width: '14%',
                className: 'text-end'
            },
            {
                data: 'svText',
                width: '12%',
                className: 'text-end fw-bold text-warning'
            },
            {
                data: 'fulfillmentStatus',
                width: '12%',
                render: (data) => {
                    const cls = data === '已交付' ? 'text-bg-success' : 'text-bg-secondary';
                    return `<span class="badge ${cls}">${escapeHtml(data)}</span>`;
                }
            },
            {
                data: 'id',
                width: '6%',
                orderable: false,
                className: 'text-end',
                render: () => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <a href="psi-outbound.html" data-nav-page="psi-outbound.html" class="btn btn-sm btn-outline-info py-1 px-2" title="前往銷貨出庫管理">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </a>
                    </div>
                `
            }
        ]
    });
}

function renderHomeAnnouncementsTable() {
    const formatted = appState.announcements
        .filter(a => a.status !== '下架' && a.status !== '草稿' && matchesMarket(a.countryCode))
        .map(a => ({
            publisherUnit: a.publisherUnit || '團隊公告',
            title: a.title,
            publishDate: AppDate.toInput(a.publishDate) || '-',
            countryCode: a.countryCode || 'TW',
            status: a.isPinned ? '置頂' : a.category,
            pinnedRank: a.isPinned ? 0 : 1,
            id: a.id
        }))
        .sort((a, b) => a.pinnedRank - b.pinnedRank || b.publishDate.localeCompare(a.publishDate));

    if (dataTableHomeAnnouncements) {
        dataTableHomeAnnouncements.clear().rows.add(formatted).draw();
        return;
    }

    dataTableHomeAnnouncements = $('#tableHomeAnnouncements').DataTable({
        data: formatted,
        autoWidth: false,
        pageLength: 10,
        lengthChange: false,
        searching: false,
        info: true,
        order: [],
        columns: [
            {
                data: 'publisherUnit',
                width: '15%',
                render: (data) => `<span class="badge text-bg-primary">${escapeHtml(data)}</span>`
            },
            {
                data: 'title',
                width: '43%',
                render: (data) => `<div class="cell-wrap">${escapeHtml(data)}</div>`
            },
            {
                data: 'publishDate',
                width: '14%',
                render: (data) => `<span class="small text-secondary">${escapeHtml(data)}</span>`
            },
            {
                data: 'countryCode',
                width: '10%',
                render: (data) => `<span class="badge text-bg-info">${escapeHtml(data)}</span>`
            },
            {
                data: 'status',
                width: '12%',
                render: (data) => {
                    const cls = data === '置頂' ? 'text-bg-danger' : 'text-bg-secondary';
                    return `<span class="badge ${cls}">${escapeHtml(data)}</span>`;
                }
            },
            {
                data: 'id',
                width: '6%',
                orderable: false,
                className: 'text-end',
                render: () => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <a href="res-announcements.html" data-nav-page="res-announcements.html" class="btn btn-sm btn-outline-info py-1 px-2" title="前往團隊公告管理">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </a>
                    </div>
                `
            }
        ]
    });
}

function renderHomeEventsTable() {
    const formatted = appState.events
        .filter(e => e.status !== '已取消' && e.status !== '已結束')
        .map(e => ({
            region: e.region || '線上',
            title: e.title,
            startDate: AppDate.toInput(e.startAt) || '-',
            eventType: e.eventType || '活動',
            status: e.status || '開放報名',
            id: e.id
        }))
        .sort((a, b) => b.startDate.localeCompare(a.startDate));

    if (dataTableHomeEvents) {
        dataTableHomeEvents.clear().rows.add(formatted).draw();
        return;
    }

    dataTableHomeEvents = $('#tableHomeEvents').DataTable({
        data: formatted,
        autoWidth: false,
        pageLength: 10,
        lengthChange: false,
        searching: false,
        info: true,
        order: [[2, 'desc']],
        columns: [
            {
                data: 'region',
                width: '14%',
                render: (data) => `<span class="badge text-bg-info">${escapeHtml(data)}</span>`
            },
            {
                data: 'title',
                width: '42%',
                render: (data) => `<div class="cell-wrap">${escapeHtml(data)}</div>`
            },
            {
                data: 'startDate',
                width: '14%',
                render: (data) => `<span class="small text-secondary">${escapeHtml(data)}</span>`
            },
            {
                data: 'eventType',
                width: '12%',
                render: (data) => `<span class="badge text-bg-secondary">${escapeHtml(data)}</span>`
            },
            {
                data: 'status',
                width: '12%',
                render: (data) => {
                    const cls = data === '開放報名' ? 'text-bg-success' : 'text-bg-secondary';
                    return `<span class="badge ${cls}">${escapeHtml(data)}</span>`;
                }
            },
            {
                data: 'id',
                width: '6%',
                orderable: false,
                className: 'text-end',
                render: () => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <a href="res-events.html" data-nav-page="res-events.html" class="btn btn-sm btn-outline-info py-1 px-2" title="前往活動講座管理">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </a>
                    </div>
                `
            }
        ]
    });
}

function renderHomeTripsTable() {
    const formatted = appState.trips
        .filter(t => matchesMarket(t.countryCode))
        .map(t => ({
            tripCode: t.tripCode || t.tripId,
            tripName: t.tripName || '-',
            destination: `${t.countryCode}${t.city ? ` ・ ${t.city}` : ''}`,
            dateRange: `${AppDate.toInput(t.startDate) || '-'} ～ ${AppDate.toInput(t.endDate) || '-'}`,
            status: t.status || '規劃中',
            startDate: AppDate.toInput(t.startDate) || '0000-00-00',
            id: t.tripId
        }))
        .sort((a, b) => b.startDate.localeCompare(a.startDate));

    if (dataTableHomeTrips) {
        dataTableHomeTrips.clear().rows.add(formatted).draw();
        return;
    }

    dataTableHomeTrips = $('#tableHomeTrips').DataTable({
        data: formatted,
        autoWidth: false,
        pageLength: 10,
        lengthChange: false,
        searching: false,
        info: true,
        order: [],
        columns: [
            {
                data: 'tripCode',
                width: '14%',
                render: (data) => `<span class="badge text-bg-secondary">${escapeHtml(data)}</span>`
            },
            {
                data: 'tripName',
                width: '32%',
                render: (data) => `<div class="cell-wrap">${escapeHtml(data)}</div>`
            },
            {
                data: 'destination',
                width: '18%'
            },
            {
                data: 'dateRange',
                width: '20%',
                render: (data) => `<span class="small text-secondary">${escapeHtml(data)}</span>`
            },
            {
                data: 'status',
                width: '10%',
                render: (data) => {
                    const cls = data === '進行中' ? 'text-bg-success' : (data === '已結案' ? 'text-bg-info' : 'text-bg-warning');
                    return `<span class="badge ${cls}">${escapeHtml(data)}</span>`;
                }
            },
            {
                data: 'id',
                width: '6%',
                orderable: false,
                className: 'text-end',
                render: () => `
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <a href="my-trips.html" data-nav-page="my-trips.html" class="btn btn-sm btn-outline-info py-1 px-2" title="前往出差任務管理">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </a>
                    </div>
                `
            }
        ]
    });
}

// ==========================================================================
// 8. 馬來西亞出差任務動態倒數與行前準備進度
// ==========================================================================
function renderTripCountdownCard() {
    if (countdownTimer) {
        clearInterval(countdownTimer);
        countdownTimer = null;
    }

    const nowMs = Date.now();
    const candidateTrips = appState.trips
        .filter(t => t.status !== '已結案' && t.status !== '已取消' && t.startDate)
        .map(t => {
            const isoDate = AppDate.toInput(t.startDate);
            const ts = isoDate ? new Date(`${isoDate}T00:00:00`).getTime() : NaN;
            return { ...t, isoDate, ts };
        })
        .filter(t => !isNaN(t.ts))
        .sort((a, b) => a.ts - b.ts);

    const upcoming = candidateTrips.find(t => t.ts >= nowMs - 86400000) || candidateTrips[candidateTrips.length - 1];

    if (!upcoming) {
        $('#tripMissionTitle').text('馬來西亞出差任務');
        $('#tripMissionStatus').text('無待辦');
        $('#tripMissionSubtitle').text('目前尚無規劃中或進行中的出差任務');
        $('#tripMissionDate').html('<i class="fa-regular fa-calendar me-1"></i>出發日：--');
        $('#cdDays, #cdHours, #cdMins, #cdSecs').text('00');
        updateTripPrepProgress(0, 0);
        return;
    }

    $('#tripMissionTitle').text(upcoming.tripName || '馬來西亞出差任務');
    $('#tripMissionStatus').text(upcoming.status || '籌備中');
    $('#tripMissionSubtitle').text(`目的地：${upcoming.countryCode}${upcoming.city ? ` ・ ${upcoming.city}` : ''}`);
    $('#tripMissionDate').html(`<i class="fa-regular fa-calendar me-1"></i>出發日：${upcoming.isoDate}`);

    // 行前準備進度統計 (MY.PREPARATIONS)
    const tripPreps = appState.preparations.filter(p => p.tripId === upcoming.tripId);
    const donePreps = tripPreps.filter(p => p.status === '已完成' || p.isConfirmed).length;
    updateTripPrepProgress(donePreps, tripPreps.length);

    const updateTimer = () => {
        const diff = upcoming.ts - Date.now();
        if (diff <= 0) {
            $('#cdDays, #cdHours, #cdMins, #cdSecs').text('00');
            return;
        }
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);

        $('#cdDays').text(String(days).padStart(2, '0'));
        $('#cdHours').text(String(hours).padStart(2, '0'));
        $('#cdMins').text(String(mins).padStart(2, '0'));
        $('#cdSecs').text(String(secs).padStart(2, '0'));
    };

    updateTimer();
    countdownTimer = setInterval(updateTimer, 1000);
}

function updateTripPrepProgress(doneCount, totalCount) {
    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
    $('#tripPrepSummary').text(`${doneCount} / ${totalCount} 項 (${pct}%)`);
    $('#tripPrepProgressBar')
        .css('width', `${pct}%`)
        .attr('aria-valuenow', pct);
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

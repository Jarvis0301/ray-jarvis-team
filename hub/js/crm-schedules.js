// hub/js/crm-schedules.js
/*
 * 榮祥團隊（Ray & Jarvis）數位戰術控制台
 * H52000 採購協調控制模組 (crm-schedules.html)
 * 資料表對映：crm_schedules (表 505)
 */

// Google 試算表欄位名稱與系統模型解耦合 Adapter (Field Mapping)
const SCHEDULE_FIELD_MAPPING = {
    '排程單號': 'schedule_id',
    '客戶代號': 'customer_id',
    '產品編號': 'product_code',
    '監控代號': 'monitor_id',
    '衝刺夥伴': 'target_partner_id',
    '目標月份': 'target_calc_month',
    '約定盒數': 'planned_quantity',
    '預估SV': 'planned_sv',
    '原本耗盡日': 'original_exhaust_date',
    '約定下單日': 'scheduled_order_date',
    '策略類型': 'strategy_type',
    '協調進度': 'coordination_status',
    '促銷贈禮誘因': 'incentive_offer',
    '備忘事由': 'remarks'
};

// 產品資料常數字典（價格與單盒 SV，與 prd_items 解耦對映）
const PRODUCT_DICTIONARY = {
    'PRD-TW-001': { name: '康爾喜乳酸菌', sv: 40, price: 1420 },
    'PRD-TW-002': { name: '樟芝益菌絲體', sv: 120, price: 4850 },
    'PRD-TW-003': { name: '995超級營養液', sv: 130, price: 5040 },
    'PRD-TW-004': { name: '欣悅康調理沖泡包', sv: 35, price: 1260 }
};

// 記憶體暫存資料（初始戰術 mock 資料，符合 Schema 與實戰情境）
let scheduleMemoryStore = [
    {
        schedule_id: 'SCH-20260915-0001',
        customer_id: 'CST-000101',
        customer_name: '陳美麗',
        product_code: 'PRD-TW-001',
        product_name: '康爾喜乳酸菌',
        monitor_id: 'MON-202609-01',
        target_partner_id: 'PTN-RAY001',
        target_partner_name: 'Ray 翁榮祥',
        target_calc_month: '2026-09',
        planned_quantity: 4,
        planned_sv: 160,
        original_exhaust_date: '2026-10-06',
        scheduled_order_date: '2026-09-24',
        strategy_type: '提前下單',
        coordination_status: '顧客同意',
        incentive_offer: '贈送特製搖搖杯 1 只 + 滿額免運',
        remarks: '十月初出國，溝通提前備貨並充實當月經理缺口'
    },
    {
        schedule_id: 'SCH-20260917-0002',
        customer_id: 'CST-000102',
        customer_name: '張文祥',
        product_code: 'PRD-TW-003',
        product_name: '995超級營養液',
        monitor_id: 'MON-202609-01',
        target_partner_id: 'PTN-000301',
        target_partner_name: '李宏達',
        target_calc_month: '2026-09',
        planned_quantity: 2,
        planned_sv: 260,
        original_exhaust_date: '2026-10-02',
        scheduled_order_date: '2026-09-26',
        strategy_type: '提前下單',
        coordination_status: '協商中',
        incentive_offer: '下單加碼贈 995 試用體驗包 2 入',
        remarks: '預計於 9/25 發薪日確認下單'
    },
    {
        schedule_id: 'SCH-20260918-0003',
        customer_id: 'CST-000103',
        customer_name: '林佩君',
        product_code: 'PRD-TW-002',
        product_name: '樟芝益菌絲體',
        monitor_id: 'MON-202609-02',
        target_partner_id: 'PTN-JARVIS002',
        target_partner_name: 'Jarvis 林承志',
        target_calc_month: '2026-09',
        planned_quantity: 1,
        planned_sv: 120,
        original_exhaust_date: '2026-09-28',
        scheduled_order_date: '2026-10-02',
        strategy_type: '延後下單',
        coordination_status: '顧客同意',
        incentive_offer: '免收宅配運費（由團隊代墊）',
        remarks: '本月經理額已超標，協調客戶延後 4 天下單蓄力十月'
    },
    {
        schedule_id: 'SCH-20260919-0004',
        customer_id: 'CST-000104',
        customer_name: '黃國棟',
        product_code: 'PRD-TW-001',
        product_name: '康爾喜乳酸菌',
        monitor_id: 'MON-202609-01',
        target_partner_id: 'PTN-RAY001',
        target_partner_name: 'Ray 翁榮祥',
        target_calc_month: '2026-09',
        planned_quantity: 2,
        planned_sv: 80,
        original_exhaust_date: '2026-09-25',
        scheduled_order_date: '2026-09-25',
        strategy_type: '當月如期',
        coordination_status: '已轉出貨單',
        incentive_offer: '常態贈送產品手冊與隨身隨行包',
        remarks: '已於台北營運中心自提完成出貨'
    },
    {
        schedule_id: 'SCH-20260920-0005',
        customer_id: 'CST-000102',
        customer_name: '張文祥',
        product_code: 'PRD-TW-002',
        product_name: '樟芝益菌絲體',
        monitor_id: 'MON-202609-01',
        target_partner_id: 'PTN-RAY001',
        target_partner_name: 'Ray 翁榮祥',
        target_calc_month: '2026-09',
        planned_quantity: 2,
        planned_sv: 240,
        original_exhaust_date: '2026-09-29',
        scheduled_order_date: '2026-10-03',
        strategy_type: '延後下單',
        coordination_status: '協商中',
        incentive_offer: '贈送欣悅康試飲包 3 包',
        remarks: '與張先生溝通留至下月初下單享有團隊新人滿額禮'
    }
];

let dataTableInstance = null;
let incentiveChartInstance = null;

// 監聽架構 AppReady，具備原生安全降級相容
window.addEventListener('AppReady', function () {
    initTacticalDashboard();
});

document.addEventListener('DOMContentLoaded', function () {
    if (!window.AppReadyDispatched) {
        initTacticalDashboard();
    }
});

// 初始化整體戰情介面
function initTacticalDashboard() {
    initDataTable();
    initIncentiveChart();
    refreshTacticalView();
}

// 初始化 DataTables（物件直接載入模式）
function initDataTable() {
    dataTableInstance = $('#tableSchedule').DataTable({
        scrollX: true,
        autoWidth: false,
        responsive: false,
        data: scheduleMemoryStore,
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋排程、客戶、產品或夥伴...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆協調單",
            infoEmpty: "無協調資料",
            zeroRecords: "查無符合條件之採購協調單",
            paginate: {
                first: "第一頁",
                previous: "上頁",
                next: "下頁",
                last: "最後一頁"
            }
        },
        columns: [
            { 
                data: 'schedule_id',
                width: '120px',
                render: function(data) {
                    return `<span class="font-monospace text-secondary">${data}</span>`;
                }
            },
            {
                data: 'customer_name',
                width: '125px',
                render: function(data, type, row) {
                    return `<div class="fw-bold text-white">${data}</div><small class="text-secondary font-monospace">${row.customer_id}</small>`;
                }
            },
            {
                data: 'product_name',
                width: '150px',
                render: function(data, type, row) {
                    return `<div>${data}</div><small class="text-secondary font-monospace">${row.product_code}</small>`;
                }
            },
            {
                data: 'planned_quantity',
                width: '85px',
                className: 'text-end font-monospace',
                render: function(data) {
                    return `${data} <span class="text-secondary small">盒</span>`;
                }
            },
            {
                data: 'planned_sv',
                width: '95px',
                className: 'text-end font-monospace',
                render: function(data) {
                    return `<span class="text-teal fw-bold">${data}</span> <span class="text-secondary small">SV</span>`;
                }
            },
            {
                data: 'original_exhaust_date',
                width: '110px',
                className: 'font-monospace text-secondary'
            },
            {
                data: 'scheduled_order_date',
                width: '110px',
                className: 'font-monospace text-white fw-semibold'
            },
            {
                data: 'strategy_type',
                width: '105px',
                render: function(data) {
                    if (data === '提前下單') return `<span class="badge strategy-badge-early px-2 py-1"><i class="fa-solid fa-forward me-1"></i>提前下單</span>`;
                    if (data === '延後下單') return `<span class="badge strategy-badge-delay px-2 py-1"><i class="fa-solid fa-hourglass-start me-1"></i>延後下單</span>`;
                    return `<span class="badge strategy-badge-ontime px-2 py-1"><i class="fa-solid fa-circle-check me-1"></i>當月如期</span>`;
                }
            },
            {
                data: 'coordination_status',
                width: '105px',
                render: function(data) {
                    let colorClass = 'bg-secondary';
                    let icon = 'fa-clock';
                    if (data === '顧客同意') { colorClass = 'bg-primary text-white'; icon = 'fa-thumbs-up'; }
                    if (data === '已轉出貨單') { colorClass = 'bg-success text-white'; icon = 'fa-truck-fast'; }
                    if (data === '協調取消') { colorClass = 'bg-danger text-white'; icon = 'fa-ban'; }
                    return `<span class="badge ${colorClass} bg-opacity-25 border border-secondary border-opacity-25 px-2 py-1"><i class="fa-solid ${icon} me-1"></i>${data}</span>`;
                }
            },
            {
                data: 'incentive_offer',
                width: '200px',
                render: function(data) {
                    return data ? `<div class="cell-wrap text-yellow small"><i class="fa-solid fa-gift me-1"></i>${data}</div>` : `<span class="text-secondary small">無誘因登記</span>`;
                }
            },
            {
                data: 'target_partner_name',
                width: '105px',
                render: function(data, type, row) {
                    return `<span class="text-purple-neon small">${data}</span>`;
                }
            },
            {
                data: null,
                width: '100px',
                orderable: false,
                className: 'text-center',
                render: function(data, type, row) {
                    const canConvert = (row.coordination_status === '顧客同意');
                    return `
                        <div class="d-flex align-items-center justify-content-end gap-1">
                            <button type="button" class="btn btn-outline-light btn-sm py-1 px-2" onclick="editScheduleRecord('${row.schedule_id}')" title="編輯協調細節">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button type="button" class="btn btn-outline-success btn-sm py-1 px-2 ${canConvert ? '' : 'disabled'}" onclick="openConvertOutboundModal('${row.schedule_id}')" title="一鍵結轉出貨單">
                                <i class="fa-solid fa-cart-arrow-down"></i>
                            </button>
                        </div>
                    `;
                }
            }
        ],
        order: [[6, 'asc']] // 依協調約定下單日排序
    });
}

// 初始化 Chart.js（圓形甜甜圈圖，懸停顯示百分比）
function initIncentiveChart() {
    if (typeof AppChart === 'undefined') return;
    const cfg = AppChart.createDoughnut({
        labels: ['贈搖搖杯/周邊', '贈體驗包加碼', '免運特惠回饋'],
        data: [320, 280, 160],
        colors: ['#8b5cf6', '#ec4899', '#fde047'],
        cutout: '72%',
        unit: 'SV'
    });
    cfg.options.plugins.legend.display = false;
    incentiveChartInstance = AppChart.render('incentiveChart', cfg);
}

// 重新計算並繪製戰術 HUD、流動管道甘特卡片與圖表
function refreshTacticalView() {
    const targetMonth = $('#filterTargetMonth').val();
    const coordFilter = $('#filterCoordStatus').val();

    // 依月份與進度過濾資料
    const activeItems = scheduleMemoryStore.filter(item => {
        const matchMonth = !targetMonth || item.target_calc_month === targetMonth;
        const matchCoord = !coordFilter || item.coordination_status === coordFilter;
        return matchMonth && matchCoord;
    });

    // 統計指標
    let totalCurrentSv = 2480; // 模擬當前基本盤累積 SV
    let earlySvTotal = 0;
    let delaySvTotal = 0;
    let earlyCount = 0;
    let delayCount = 0;
    let incentiveCount = 0;

    // 清空三個流動池
    $('#earlyContainer').empty();
    $('#ontimeContainer').empty();
    $('#delayContainer').empty();

    let earlyList = [];
    let ontimeList = [];
    let delayList = [];

    activeItems.forEach(item => {
        if (item.incentive_offer) incentiveCount++;

        if (item.strategy_type === '提前下單') {
            earlySvTotal += item.planned_sv;
            earlyCount++;
            earlyList.push(item);
        } else if (item.strategy_type === '延後下單') {
            delaySvTotal += item.planned_sv;
            delayCount++;
            delayList.push(item);
        } else {
            ontimeList.push(item);
        }
    });

    // 渲染 HUD 晶片數值
    $('#hudEarlyCount').text(`${earlyCount} 筆協商`);
    $('#hudEarlySv').text(`+ ${earlySvTotal}`);
    $('#hudDelayCount').text(`${delayCount} 筆協調`);
    $('#hudDelaySv').text(delaySvTotal);
    $('#hudIncentiveCount').text(incentiveCount);

    // 經理合格 3,200 SV 試算
    const qualifiedGoal = 3200;
    const projectedSv = totalCurrentSv + earlySvTotal;
    const gap = Math.max(0, qualifiedGoal - projectedSv);
    const percent = Math.min(100, ((projectedSv / qualifiedGoal) * 100)).toFixed(1);

    $('#hudCurrentTotalSv').text(projectedSv);
    $('#hudSvProgressBar').css('width', `${percent}%`);
    if (gap === 0) {
        $('#hudManagerStatus').text('門檻達成').removeClass('bg-danger text-danger').addClass('bg-success text-success');
    } else {
        $('#hudManagerStatus').text(`缺口 ${gap} SV`).removeClass('bg-success text-success').addClass('bg-danger text-danger');
    }

    // 渲染三槽項目
    renderFlowItems('earlyContainer', earlyList, 'strategy-badge-early');
    renderFlowItems('ontimeContainer', ontimeList, 'strategy-badge-ontime');
    renderFlowItems('delayContainer', delayList, 'strategy-badge-delay');

    $('#earlyPillCount').text(earlyList.length);
    $('#ontimePillCount').text(ontimeList.length);
    $('#delayPillCount').text(delayList.length);

    // 更新 DataTable 資料
    if (dataTableInstance) {
        dataTableInstance.clear();
        dataTableInstance.rows.add(activeItems);
        dataTableInstance.draw();
    }
}

// 渲染流動槽內的卡片
function renderFlowItems(containerId, list, badgeClass) {
    const container = $(`#${containerId}`);
    if (list.length === 0) {
        container.html('<div class="text-secondary text-center small py-4">無調度排程</div>');
        return;
    }

    list.forEach(item => {
        const cardHtml = `
            <div class="flow-item-card" onclick="editScheduleRecord('${item.schedule_id}')">
                <div class="d-flex justify-content-between align-items-start mb-1">
                    <span class="fw-bold text-white small">${item.customer_name}</span>
                    <span class="badge ${badgeClass} small" style="font-size: 0.7rem;">${item.planned_sv} SV</span>
                </div>
                <div class="text-secondary small d-flex justify-content-between">
                    <span>${item.product_name} × ${item.planned_quantity}</span>
                    <span class="text-purple-neon">${item.target_partner_name}</span>
                </div>
                <div class="d-flex justify-content-between align-items-center mt-2 pt-1 border-top border-secondary border-opacity-10" style="font-size: 0.72rem;">
                    <span class="text-muted"><i class="fa-regular fa-clock me-1"></i>原耗: ${item.original_exhaust_date}</span>
                    <span class="text-white fw-semibold"><i class="fa-solid fa-calendar-check text-info me-1"></i>約定: ${item.scheduled_order_date}</span>
                </div>
            </div>
        `;
        container.append(cardHtml);
    });
}

// 依耗盡日與約定日自動判定策略
function detectStrategyType() {
    const originalDate = $('#formOriginalExhaustDate').val();
    const scheduledDate = $('#formScheduledOrderDate').val();
    if (!originalDate || !scheduledDate) return;

    const orig = new Date(originalDate);
    const sched = new Date(scheduledDate);

    if (sched < orig) {
        $('#formStrategyType').val('提前下單');
    } else if (sched > orig) {
        $('#formStrategyType').val('延後下單');
    } else {
        $('#formStrategyType').val('當月如期');
    }
}

// 依選定產品與盒數計算 SV
function calculatePlannedSv() {
    const productCode = $('#formProductCode').val();
    const qty = parseInt($('#formPlannedQuantity').val(), 10) || 0;
    if (!productCode || !PRODUCT_DICTIONARY[productCode]) {
        $('#formPlannedSv').val(0);
        return;
    }
    const unitSv = PRODUCT_DICTIONARY[productCode].sv;
    $('#formPlannedSv').val(unitSv * qty);
}

// 客戶切換自動補登備用耗盡日（模擬關聯 crm_consumption_estimates）
function onCustomerSelectChange(customerId) {
    if (customerId === 'CST-000101') {
        $('#formOriginalExhaustDate').val('2026-10-06');
        $('#formProductCode').val('PRD-TW-001');
    } else if (customerId === 'CST-000102') {
        $('#formOriginalExhaustDate').val('2026-10-02');
        $('#formProductCode').val('PRD-TW-003');
    } else if (customerId === 'CST-000103') {
        $('#formOriginalExhaustDate').val('2026-09-28');
        $('#formProductCode').val('PRD-TW-002');
    } else {
        $('#formOriginalExhaustDate').val('2026-09-30');
        $('#formProductCode').val('PRD-TW-001');
    }
    $('#formScheduledOrderDate').val('2026-09-26');
    calculatePlannedSv();
    detectStrategyType();
}

// 打開新增排程彈窗
function openCreateScheduleModal() {
    $('#modalActionTitle').text('新增採購協調排程');
    $('#formSchedule')[0].reset();
    $('#formScheduleId').val('');
    
    // 預設給定日期
    const todayStr = '2026-09-22';
    $('#formOriginalExhaustDate').val('2026-10-05');
    $('#formScheduledOrderDate').val(todayStr);
    $('#formPlannedQuantity').val(2);
    $('#formTargetCalcMonth').val('2026-09');
    calculatePlannedSv();
    detectStrategyType();

    const modal = new bootstrap.Modal(document.getElementById('modalSchedule'));
    modal.show();
}

// 編輯排程紀錄
function editScheduleRecord(scheduleId) {
    const item = scheduleMemoryStore.find(s => s.schedule_id === scheduleId);
    if (!item) return;

    $('#modalActionTitle').text(`編輯採購協調 (${item.schedule_id})`);
    $('#formScheduleId').val(item.schedule_id);
    $('#formCustomerId').val(item.customer_id);
    $('#formTargetPartnerId').val(item.target_partner_id);
    $('#formProductCode').val(item.product_code);
    $('#formPlannedQuantity').val(item.planned_quantity);
    $('#formPlannedSv').val(item.planned_sv);
    $('#formOriginalExhaustDate').val(item.original_exhaust_date);
    $('#formScheduledOrderDate').val(item.scheduled_order_date);
    $('#formStrategyType').val(item.strategy_type);
    $('#formCoordinationStatus').val(item.coordination_status);
    $('#formTargetCalcMonth').val(item.target_calc_month);
    $('#formIncentiveOffer').val(item.incentive_offer || '');
    $('#formRemarks').val(item.remarks || '');

    const modal = new bootstrap.Modal(document.getElementById('modalSchedule'));
    modal.show();
}

// 儲存排程（樂觀更新 Optimistic Update）
function saveScheduleRecord() {
    const form = document.getElementById('formSchedule');
    if (!form.checkValidity()) {
        form.reportValidity();
        return;
    }

    const scheduleId = $('#formScheduleId').val();
    const customerId = $('#formCustomerId').val();
    const customerName = $('#formCustomerId option:selected').data('name') || '客戶';
    const partnerId = $('#formTargetPartnerId').val();
    const partnerName = $('#formTargetPartnerId option:selected').text().split(' ')[0];
    const productCode = $('#formProductCode').val();
    const productName = PRODUCT_DICTIONARY[productCode] ? PRODUCT_DICTIONARY[productCode].name : productCode;
    const qty = parseInt($('#formPlannedQuantity').val(), 10) || 1;
    const sv = parseInt($('#formPlannedSv').val(), 10) || 0;
    const origDate = $('#formOriginalExhaustDate').val();
    const schedDate = $('#formScheduledOrderDate').val();
    const strategy = $('#formStrategyType').val();
    const status = $('#formCoordinationStatus').val();
    const targetMonth = $('#formTargetCalcMonth').val();
    const incentive = $('#formIncentiveOffer').val();
    const remarks = $('#formRemarks').val();

    if (scheduleId) {
        // 更新現存記錄
        const idx = scheduleMemoryStore.findIndex(s => s.schedule_id === scheduleId);
        if (idx !== -1) {
            scheduleMemoryStore[idx] = {
                ...scheduleMemoryStore[idx],
                customer_id: customerId,
                customer_name: customerName,
                target_partner_id: partnerId,
                target_partner_name: partnerName,
                product_code: productCode,
                product_name: productName,
                planned_quantity: qty,
                planned_sv: sv,
                original_exhaust_date: origDate,
                scheduled_order_date: schedDate,
                strategy_type: strategy,
                coordination_status: status,
                target_calc_month: targetMonth,
                incentive_offer: incentive,
                remarks: remarks
            };
        }
    } else {
        // 新增排程
        const newId = `SCH-${targetMonth.replace('-', '')}-${String(scheduleMemoryStore.length + 1).padStart(4, '0')}`;
        scheduleMemoryStore.unshift({
            schedule_id: newId,
            customer_id: customerId,
            customer_name: customerName,
            target_partner_id: partnerId,
            target_partner_name: partnerName,
            product_code: productCode,
            product_name: productName,
            monitor_id: 'MON-202609-AUTO',
            planned_quantity: qty,
            planned_sv: sv,
            original_exhaust_date: origDate,
            scheduled_order_date: schedDate,
            strategy_type: strategy,
            coordination_status: status,
            target_calc_month: targetMonth,
            incentive_offer: incentive,
            remarks: remarks
        });
    }

    // 關閉 Modal 並重新整理前端視圖
    const modalEl = document.getElementById('modalSchedule');
    const modalInstance = bootstrap.Modal.getInstance(modalEl);
    if (modalInstance) modalInstance.hide();

    refreshTacticalView();
}

// 打開結轉出庫單 Modal
let pendingConvertScheduleId = null;
function openConvertOutboundModal(scheduleId) {
    const item = scheduleMemoryStore.find(s => s.schedule_id === scheduleId);
    if (!item) return;

    pendingConvertScheduleId = scheduleId;
    $('#convScheduleId').text(item.schedule_id);
    $('#convCustomerName').text(`${item.customer_name} (${item.customer_id})`);
    $('#convProductDetails').text(`${item.product_name} × ${item.planned_quantity} 盒`);
    $('#convTotalSv').text(`${item.planned_sv} SV`);
    $('#convShipDate').val(item.scheduled_order_date);

    const modal = new bootstrap.Modal(document.getElementById('modalConvertOutbound'));
    modal.show();
}

// 執行轉銷貨出庫（閉環連動）
function executeConvertToOutbound() {
    if (!pendingConvertScheduleId) return;

    const idx = scheduleMemoryStore.findIndex(s => s.schedule_id === pendingConvertScheduleId);
    if (idx !== -1) {
        // 樂觀更新狀態為「已轉出貨單」
        scheduleMemoryStore[idx].coordination_status = '已轉出貨單';
    }

    const modalEl = document.getElementById('modalConvertOutbound');
    const modalInstance = bootstrap.Modal.getInstance(modalEl);
    if (modalInstance) modalInstance.hide();

    refreshTacticalView();
}

// 管道過濾切換
function switchPipelineFilter(strategy, btn) {
    $(btn).siblings().removeClass('active');
    $(btn).addClass('active');

    if (strategy === 'ALL') {
        $('#earlyContainer').parent().parent().show();
        $('#ontimeContainer').parent().parent().show();
        $('#delayContainer').parent().parent().show();
    } else if (strategy === '提前下單') {
        $('#earlyContainer').parent().parent().show();
        $('#ontimeContainer').parent().parent().hide();
        $('#delayContainer').parent().parent().hide();
    } else if (strategy === '延後下單') {
        $('#earlyContainer').parent().parent().hide();
        $('#ontimeContainer').parent().parent().hide();
        $('#delayContainer').parent().parent().show();
    }
}

// 篩選更新觸發
function filterTacticalData() {
    refreshTacticalView();
}

// 手動同步試算表（遵守指定按鈕規格）
function manualSyncSheetsData(btn) {
    const icon = $(btn).find('i');
    icon.addClass('fa-spin');
    $(btn).prop('disabled', true);

    setTimeout(() => {
        icon.removeClass('fa-spin');
        $(btn).prop('disabled', false);
        refreshTacticalView();
    }, 800);
}

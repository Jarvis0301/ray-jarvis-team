// hub/js/org-dispatch.js
/**
 * 葡眾戰情中台 - 門檻調度業務邏輯 (org_manager_monitors)
 * 資料表解耦 Mapping 機制
 */
const MONITOR_FIELD_MAP = {
    monitor_id: 'monitor_id',
    partner_name: 'partner_name',
    rank_name: 'rank_name',
    sponsor_name: 'sponsor_name',
    current_personal_sv: 'current_personal_sv',
    personal_gap_sv: 'personal_gap_sv',
    current_group_sv: 'current_group_sv',
    group_gap_sv: 'group_gap_sv',
    breakaway_risk_level: 'breakaway_risk_level',
    scheduled_boost_sv: 'scheduled_boost_sv',
    dispatch_status: 'dispatch_status',
    tactical_action_plan: 'tactical_action_plan'
};

// 模擬資料源 (對齊表 407 org_manager_monitors 與 CRM 聯動)
let monitorDataStore = [
    {
        monitor_id: "MON-001",
        partner_name: "林書涵",
        rank_name: "經理",
        sponsor_name: "Ray",
        current_personal_sv: 160.00,
        personal_gap_sv: 0.00,
        current_group_sv: 8800.00,
        group_gap_sv: 3200.00,
        breakaway_risk_level: "HIGH",
        scheduled_boost_sv: 3350.00,
        dispatch_status: "BOOSTED",
        tactical_action_plan: "協調自用客戶張小姐將 995 提前至本月 25 日結帳",
        schedules: [
            { customer_name: "張雅婷 (自用客戶)", product: "995生技營養品 x2", sv: 2600, original_date: "次月 05 日", action: "advance", active: true },
            { customer_name: "李大為 (自用客戶)", product: "康爾喜益生菌 x1", sv: 750, original_date: "次月 08 日", action: "advance", active: true }
        ]
    },
    {
        monitor_id: "MON-002",
        partner_name: "王品捷",
        rank_name: "經理",
        sponsor_name: "Ray",
        current_personal_sv: 120.00,
        personal_gap_sv: 40.00,
        current_group_sv: 6200.00,
        group_gap_sv: 5800.00,
        breakaway_risk_level: "CRITICAL",
        scheduled_boost_sv: 0.00,
        dispatch_status: "MONITORING",
        tactical_action_plan: "個人責任額尚差 40 SV，整組缺 5,800 SV，預計安排 SV 借點扶持",
        schedules: [
            { customer_name: "陳銘 (自用客戶)", product: "樟芝益 x1", sv: 1300, original_date: "次月 02 日", action: "advance", active: false }
        ]
    },
    {
        monitor_id: "MON-003",
        partner_name: "陳冠宇",
        rank_name: "經理",
        sponsor_name: "Jarvis",
        current_personal_sv: 320.00,
        personal_gap_sv: 0.00,
        current_group_sv: 13400.00,
        group_gap_sv: 0.00,
        breakaway_risk_level: "LOW",
        scheduled_boost_sv: 0.00,
        dispatch_status: "QUALIFIED",
        tactical_action_plan: "已穩固合格，無需調度",
        schedules: []
    },
    {
        monitor_id: "MON-004",
        partner_name: "黃千芳",
        rank_name: "經理",
        sponsor_name: "Ray",
        current_personal_sv: 160.00,
        personal_gap_sv: 0.00,
        current_group_sv: 10500.00,
        group_gap_sv: 1500.00,
        breakaway_risk_level: "MEDIUM",
        scheduled_boost_sv: 1500.00,
        dispatch_status: "BOOSTED",
        tactical_action_plan: "已排定康爾喜 2 盒提前下單補足",
        schedules: [
            { customer_name: "周美華 (自用客戶)", product: "康爾喜益生菌 x2", sv: 1500, original_date: "次月 04 日", action: "advance", active: true }
        ]
    },
    {
        monitor_id: "MON-005",
        partner_name: "趙又廷",
        rank_name: "經理",
        sponsor_name: "Jarvis",
        current_personal_sv: 160.00,
        personal_gap_sv: 0.00,
        current_group_sv: 12100.00,
        group_gap_sv: 0.00,
        breakaway_risk_level: "LOW",
        scheduled_boost_sv: 0.00,
        dispatch_status: "QUALIFIED",
        tactical_action_plan: "達標安全",
        schedules: []
    }
];

let activeEditingItem = null;
let dataTableDispatch = null;

window.addEventListener('AppReady', function () {
    renderTacticalDashboard();
    initializeDataTable();
    bindEventHandlers();
});

/**
 * 渲染三軌戰術沙盤隊列
 */
function renderTacticalDashboard() {
    let criticalHtml = '';
    let warningHtml = '';
    let qualifiedHtml = '';

    let countCritical = 0;
    let countWarning = 0;
    let countQualified = 0;
    let totalGap = 0;

    monitorDataStore.forEach(item => {
        totalGap += item.group_gap_sv;

        // 個人進度百分比 (最大 160)
        const personalPct = Math.min(100, Math.round((item.current_personal_sv / 160) * 100));
        // 小組進度百分比 (最大 12000)
        const groupPct = Math.min(100, Math.round((item.current_group_sv / 12000) * 100));

        const cardHtml = `
            <div class="manager-tactical-unit" onclick="openDispatchDrawer('${item.monitor_id}')">
                <div class="d-flex justify-content-between align-items-start mb-2">
                    <div>
                        <div class="fw-bold text-white fs-6">${item.partner_name} <span class="badge bg-secondary bg-opacity-50 text-light ms-1" style="font-size:0.7rem;">${item.rank_name}</span></div>
                        <div class="text-muted small">輔導上線：${item.sponsor_name}</div>
                    </div>
                    ${getRiskBadge(item.breakaway_risk_level)}
                </div>

                <div class="mb-2">
                    <div class="d-flex justify-content-between small mb-1">
                        <span class="text-muted">個人 160 SV:</span>
                        <span class="${item.personal_gap_sv === 0 ? 'text-success' : 'text-danger'} fw-bold">${item.current_personal_sv} / 160 SV</span>
                    </div>
                    <div class="qualification-track mb-2">
                        <div class="qualification-fill-personal" style="width: ${personalPct}%;"></div>
                    </div>

                    <div class="d-flex justify-content-between small mb-1">
                        <span class="text-muted">小組 12,000 SV:</span>
                        <span class="${item.group_gap_sv === 0 ? 'text-success' : 'text-warning'} fw-bold">${item.current_group_sv.toLocaleString()} SV</span>
                    </div>
                    <div class="qualification-track">
                        <div class="qualification-fill-group" style="width: ${groupPct}%;"></div>
                    </div>
                </div>

                <div class="d-flex justify-content-between align-items-center pt-2 border-top border-secondary border-opacity-25 mt-2">
                    <span class="small text-muted">
                        <i class="fa-solid fa-cart-flatbed text-info me-1"></i>排程補足：<strong class="text-info">${item.scheduled_boost_sv} SV</strong>
                    </span>
                    <span class="badge bg-purple-subtle text-purple border border-purple-subtle" style="font-size:0.7rem;">
                        ${item.dispatch_status}
                    </span>
                </div>
            </div>
        `;

        if (item.breakaway_risk_level === 'CRITICAL' || item.personal_gap_sv > 0 || item.group_gap_sv > 4000) {
            criticalHtml += cardHtml;
            countCritical++;
        } else if (item.group_gap_sv > 0 || item.dispatch_status === 'BOOSTED') {
            warningHtml += cardHtml;
            countWarning++;
        } else {
            qualifiedHtml += cardHtml;
            countQualified++;
        }
    });

    $('#laneCriticalContainer').html(criticalHtml || '<div class="text-center text-muted p-4 small">無危急名單</div>');
    $('#laneWarningContainer').html(warningHtml || '<div class="text-center text-muted p-4 small">無推進中名單</div>');
    $('#laneQualifiedContainer').html(qualifiedHtml || '<div class="text-center text-muted p-4 small">尚無達標者</div>');

    $('#countLaneCritical').text(`${countCritical} 員`);
    $('#countLaneWarning').text(`${countWarning} 員`);
    $('#countLaneQualified').text(`${countQualified} 員`);
    $('#statCriticalCount').text(countCritical);
    $('#statTotalGapSv').text(totalGap.toLocaleString());
}

/**
 * 初始化 DataTables 視圖
 */
function initializeDataTable() {
    dataTableDispatch = $('#tableDispatch').DataTable({
        data: monitorDataStore,
        scrollX: true,
        autoWidth: true,
        responsive: false,
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋經理、上線或狀態...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "顯示 _START_ 到 _END_ 筆，共 _TOTAL_ 筆",
            paginate: { first: "首頁", last: "末頁", next: "下一頁", previous: "上一頁" }
        },
        columns: [
            { 
                data: 'partner_name',
                render: function(data, type, row) {
                    return `<div class="fw-bold text-white">${data} <span class="badge bg-dark text-muted ms-1">${row.rank_name}</span></div>`;
                }
            },
            { data: 'sponsor_name' },
            { 
                data: 'current_personal_sv',
                render: function(data, type, row) {
                    const isOk = row.personal_gap_sv === 0;
                    return `<span class="badge ${isOk ? 'bg-success' : 'bg-danger'} bg-opacity-25 ${isOk ? 'text-success' : 'text-danger'}">${data} / 160 SV</span>`;
                }
            },
            { 
                data: 'current_group_sv',
                render: function(data, type, row) {
                    return `<div><strong>${data.toLocaleString()}</strong> / 12,000 SV</div>
                            <small class="text-danger">缺口: -${row.group_gap_sv.toLocaleString()} SV</small>`;
                }
            },
            { 
                data: 'scheduled_boost_sv',
                render: function(data) {
                    return `<span class="text-info fw-bold">+${data.toLocaleString()} SV</span>`;
                }
            },
            { 
                data: 'breakaway_risk_level',
                render: function(data) {
                    return getRiskBadge(data);
                }
            },
            { 
                data: 'dispatch_status',
                render: function(data) {
                    return `<span class="badge bg-secondary bg-opacity-50">${data}</span>`;
                }
            },
            {
                data: 'monitor_id',
                className: 'text-end',
                render: function(data) {
                    return `<button class="btn btn-sm btn-outline-primary" onclick="openDispatchDrawer('${data}')">
                                <i class="fa-solid fa-sliders me-1"></i>調度沙盤
                            </button>`;
                }
            }
        ]
    });
}

/**
 * 開啟 Ray 調度抽屜
 */
window.openDispatchDrawer = function(monitorId) {
    const item = monitorDataStore.find(x => x.monitor_id === monitorId);
    if (!item) return;

    activeEditingItem = item;

    $('#drawerTargetPartnerInfo').text(`目標經理：${item.partner_name} (${item.rank_name}) | 輔導人：${item.sponsor_name}`);
    $('#drawerCurrentGroupSv').text(`${item.current_group_sv.toLocaleString()} / 12,000 SV`);
    $('#drawerGroupGapSv').text(`-${item.group_gap_sv.toLocaleString()} SV`);
    $('#tacticalActionPlanText').val(item.tactical_action_plan || '');

    // 渲染排程訂單
    renderCustomerSchedules(item);
    calculateSimulatedGap();

    const modal = new bootstrap.Modal(document.getElementById('modalDispatchDrawer'));
    modal.show();
};

/**
 * 渲染客戶排程先買/延買列表
 */
function renderCustomerSchedules(item) {
    let html = '';
    if (!item.schedules || item.schedules.length === 0) {
        html = '<div class="text-center text-muted p-3 border border-secondary border-dashed rounded-3 small">傘下無排程定期回購名單</div>';
    } else {
        item.schedules.forEach((sch, idx) => {
            html += `
                <div class="order-boost-row d-flex justify-content-between align-items-center">
                    <div class="form-check d-flex align-items-center gap-2 mb-0">
                        <input class="form-check-input order-toggle-check" type="checkbox" data-idx="${idx}" id="schCheck_${idx}" ${sch.active ? 'checked' : ''}>
                        <label class="form-check-label text-white small" for="schCheck_${idx}">
                            <div class="fw-bold">${sch.customer_name} - <span class="text-info">${sch.product}</span></div>
                            <div class="text-muted" style="font-size:0.75rem;">原排程：${sch.original_date} ➔ 協調提前本月 25 日下單</div>
                        </label>
                    </div>
                    <div class="text-end">
                        <span class="badge bg-purple-subtle text-purple border border-purple-subtle">+${sch.sv} SV</span>
                    </div>
                </div>
            `;
        });
    }
    $('#customerScheduleListContainer').html(html);

    // 綁定動態試算事件
    $('.order-toggle-check').on('change', function() {
        const idx = $(this).data('idx');
        activeEditingItem.schedules[idx].active = $(this).is(':checked');
        calculateSimulatedGap();
    });
}

/**
 * 動態計算調度後的預期缺口與達成狀態
 */
function calculateSimulatedGap() {
    if (!activeEditingItem) return;

    let boostedSv = 0;
    if (activeEditingItem.schedules) {
        activeEditingItem.schedules.forEach(sch => {
            if (sch.active) boostedSv += sch.sv;
        });
    }

    const projectedSv = activeEditingItem.current_group_sv + boostedSv;
    $('#drawerProjectedGroupSv').text(`${projectedSv.toLocaleString()} SV`);

    if (projectedSv >= 12000) {
        $('#drawerProjectedBadge').removeClass('bg-danger bg-warning').addClass('bg-success').text('預期可達成合格經理');
    } else {
        const remainGap = 12000 - projectedSv;
        $('#drawerProjectedBadge').removeClass('bg-success').addClass('bg-danger').text(`仍缺 ${remainGap.toLocaleString()} SV`);
    }
}

/**
 * 保存調度方案
 */
$('#btnSaveTacticalDispatch').on('click', function() {
    if (!activeEditingItem) return;

    let boostedSv = 0;
    if (activeEditingItem.schedules) {
        activeEditingItem.schedules.forEach(sch => {
            if (sch.active) boostedSv += sch.sv;
        });
    }

    activeEditingItem.scheduled_boost_sv = boostedSv;
    activeEditingItem.tactical_action_plan = $('#tacticalActionPlanText').val();

    if (activeEditingItem.current_group_sv + boostedSv >= 12000) {
        activeEditingItem.dispatch_status = "QUALIFIED_BOOSTED";
        activeEditingItem.breakaway_risk_level = "LOW";
    } else {
        activeEditingItem.dispatch_status = "BOOSTED";
    }

    renderTacticalDashboard();
    if (dataTableDispatch) {
        dataTableDispatch.clear().rows.add(monitorDataStore).draw();
    }

    bootstrap.Modal.getInstance(document.getElementById('modalDispatchDrawer')).hide();
});

function getRiskBadge(level) {
    switch(level) {
        case 'CRITICAL':
            return '<span class="badge badge-risk-critical"><i class="fa-solid fa-triangle-exclamation me-1"></i>極高危斷代</span>';
        case 'HIGH':
            return '<span class="badge badge-risk-critical"><i class="fa-solid fa-circle-exclamation me-1"></i>高度警戒</span>';
        case 'MEDIUM':
            return '<span class="badge badge-risk-warning"><i class="fa-solid fa-bell me-1"></i>需調度</span>';
        case 'LOW':
        default:
            return '<span class="badge badge-risk-success"><i class="fa-solid fa-circle-check me-1"></i>安全達標</span>';
    }
}

function bindEventHandlers() {
    $('#btnOpenSvLoan').on('click', function() {
        AppToast.success('已為 ' + activeEditingItem.partner_name + ' 啟動轉點借貸單 (AST-202608-01)，發薪日將自動自 20% 回饋金扣抵！');
    });

    $('#btnManualSync').on('click', function() {
        $(this).find('i').addClass('fa-spin');
        setTimeout(() => {
            $(this).find('i').removeClass('fa-spin');
            renderTacticalDashboard();
            AppToast.success('已成功與 Google 試算表 (org_manager_monitors / crm_schedules) 雙向同步最新資料！');
        }, 800);
    });
}

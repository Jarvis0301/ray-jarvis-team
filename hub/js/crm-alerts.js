// hub/js/crm-alerts.js
/**
 * Google 試算表欄位解耦對映字典 (CRM Alerts Decoupling Adapter)
 */
const CRM_ALERTS_DECOUPLING_ADAPTER = {
    "crm_alerts": {
        alertId: 0,
        customerId: 1,
        customerName: 2,
        alertType: 3,
        severity: 4,
        productName: 5,
        daysRemaining: 6,
        targetDate: 7,
        suggestedScript: 8,
        suggestedAction: 9,
        assignedPartner: 10,
        status: 11
    }
};

// 預設生產級模擬預警資料庫
let alertsDatabase = [
    {
        alert_id: "ALT-2026-8801",
        customer_id: "CUST-2026-0108",
        customer_name: "林雅涵",
        alert_type: "REORDER_7D",
        severity: "DANGER",
        product_name: "衛傑膠囊 (100粒) × 2",
        daily_dosage: "早晚各 2 粒 (4粒/天)",
        days_remaining: 2,
        target_date: "2026-08-23",
        suggested_script: "雅涵您好！最近工作忙碌胃食道逆流有比較緩解嗎？看紀錄您的衛傑這兩天差不多要吃完了，本週團隊有訂購優惠，要幫您留兩盒保持調理不中斷嗎？",
        suggested_action: "詢問腸胃體感，引導回購 2 盒並贈送餐包試用包",
        assigned_partner: "Jarvis 林承志",
        status: "UNRESOLVED"
    },
    {
        alert_id: "ALT-2026-8802",
        customer_id: "CUST-2026-0125",
        customer_name: "郭子豪",
        alert_type: "HEALING_CHECK",
        severity: "INFO",
        product_name: "百克斯膠囊 (體驗組)",
        daily_dosage: "每日 2 粒",
        days_remaining: 4,
        target_date: "2026-08-25",
        suggested_script: "子豪早安！百克斯開始吃第4天了，晨起打噴嚏的狀況有稍微感覺呼吸比較順嗎？初期如果覺得痰變多是正常清潤反應喔，記得多喝溫開水！",
        suggested_action: "消除好轉反應疑慮，建立信任，預備轉正式盒裝",
        assigned_partner: "Jarvis 林承志",
        status: "UNRESOLVED"
    },
    {
        alert_id: "ALT-2026-8803",
        customer_id: "CUST-2026-0112",
        customer_name: "張慶祥 (大安陳伯伯)",
        alert_type: "SCHEDULE_DISPATCH",
        severity: "SUCCESS",
        product_name: "995超級營養液 + 樟芝益",
        daily_dosage: "每日各 1 瓶",
        days_remaining: 5,
        target_date: "2026-08-20",
        suggested_script: "張大哥您好！感謝您長期愛用995，本月團隊正在衝刺創始表揚門檻，若您方便在 20 號前下單次月份，我特別自掏腰包為您送上一盒百克斯隨身包！",
        suggested_action: "Ray戰術：協調客戶 20 號前先買，衝刺 12,000 SV",
        assigned_partner: "Ray 翁榮祥",
        status: "UNRESOLVED"
    },
    {
        alert_id: "ALT-2026-8804",
        customer_id: "CUST-2026-0130",
        customer_name: "陳雅雯",
        alert_type: "DORMANT_RISK",
        severity: "WARNING",
        product_name: "康爾喜益生菌",
        daily_dosage: "每日 1 包",
        days_remaining: -25,
        target_date: "2026-07-27",
        suggested_script: "雅雯好久不見！最近天氣換季腸胃還好嗎？葡眾這個月有新配方見證分享，如果之前吃的益生菌有吃完，隨時跟我說幫您安排新鮮批號喔！",
        suggested_action: "破冰關懷，提供體態/排便見證，挽回沉睡客戶",
        assigned_partner: "Jarvis 林承志",
        status: "UNRESOLVED"
    }
];

let alertDataTableInstance = null;
let alertTypeChartInstance = null;
let conversionChartInstance = null;
let currentFilter = "ALL";

$(document).ready(function() {
    renderAlertCards(alertsDatabase);
    initAlertDataTable();
    initAnalyticsCharts();
    updateRadarCounters();

    // 視圖切換
    $('#btnViewCards').on('click', function() {
        $(this).addClass('active');
        $('#btnViewTable').removeClass('active');
        $('#alertCardsContainer').removeClass('d-none');
        $('#alertTableContainer').addClass('d-none');
    });

    $('#btnViewTable').on('click', function() {
        $(this).addClass('active');
        $('#btnViewCards').removeClass('active');
        $('#alertTableContainer').removeClass('d-none');
        $('#alertCardsContainer').addClass('d-none');
        if (alertDataTableInstance) {
            alertDataTableInstance.columns.adjust().responsive.recalc();
        }
    });

    // 頂部雷達按鈕快篩
    $('#radarFilterRow .stat-radar-pill').on('click', function() {
        $('#radarFilterRow .stat-radar-pill').removeClass('active');
        $(this).addClass('active');
        currentFilter = $(this).data('filter');
        applyFilter();
    });

    // 關鍵字搜尋
    $('#alertSearchInput').on('keyup', function() {
        applyFilter();
    });

    // 試算表同步
    $('#btnSyncGviz').on('click', function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>掃描中...');
        setTimeout(function() {
            btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>預警掃描完成');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫'), 2000);
        }, 1000);
    });

    // 複製話術按鈕
    $('#btnCopyScript').on('click', function() {
        const text = $('#lineScriptBox').val();
        navigator.clipboard.writeText(text).then(() => {
            const originalText = $(this).html();
            $(this).html('<i class="fa-solid fa-check text-success me-1"></i>已複製');
            setTimeout(() => $(this).html(originalText), 1500);
        });
    });

    // 儲存抽屜處置結果
    $('#btnSaveDrawerAction').on('click', function() {
        const alertId = $('#drawerSubTitle').text().split(' · ')[0];
        const status = $('#drawerStatusSelect').val();
        const targetAlert = alertsDatabase.find(a => a.alert_id === alertId);
        if (targetAlert) {
            targetAlert.status = status;
        }
        renderAlertCards(alertsDatabase);
        reloadAlertDataTable();
        updateRadarCounters();
        bootstrap.Offcanvas.getInstance($('#alertActionDrawer')[0]).hide();
    });

    // 批次確認
    $('#btnConfirmBatch').on('click', function() {
        alertsDatabase.forEach(a => {
            if (a.alert_type === 'REORDER_7D') a.status = 'ACKNOWLEDGED';
        });
        renderAlertCards(alertsDatabase);
        reloadAlertDataTable();
        updateRadarCounters();
        bootstrap.Modal.getInstance($('#modalBatchDispatch')[0]).hide();
    });
});

// 渲染戰術預警卡片流
function renderAlertCards(dataList) {
    const container = $('#alertCardsContainer');
    container.empty();

    if (dataList.length === 0) {
        container.html(`
            <div class="col-12 text-center py-5">
                <div class="text-muted"><i class="fa-solid fa-bell-slash fa-3x mb-3 text-secondary opacity-50"></i></div>
                <h6 class="text-muted">目前無符合條件之待處置預警</h6>
            </div>
        `);
        return;
    }

    dataList.forEach(item => {
        const badgeInfo = getAlertTypeBadge(item.alert_type);
        const severityClass = getSeverityClass(item.severity);

        let countdownHtml = '';
        if (item.days_remaining < 0) {
            countdownHtml = `<span class="badge badge-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>逾期 ${Math.abs(item.days_remaining)} 天</span>`;
        } else if (item.days_remaining <= 3) {
            countdownHtml = `<span class="badge badge-danger"><i class="fa-solid fa-clock me-1"></i>倒數 ${item.days_remaining} 天</span>`;
        } else {
            countdownHtml = `<span class="badge badge-warning"><i class="fa-solid fa-hourglass-start me-1"></i>倒數 ${item.days_remaining} 天</span>`;
        }

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="alert-action-card ${severityClass} h-100 d-flex flex-column justify-content-between">
                    <div>
                        <div class="d-flex justify-content-between align-items-start mb-2">
                            <div>
                                <span class="badge ${badgeInfo.class} mb-1">${badgeInfo.text}</span>
                                <h5 class="mb-0 fw-bold text-light">${item.customer_name}</h5>
                            </div>
                            ${countdownHtml}
                        </div>

                        <div class="p-2 rounded bg-black bg-opacity-30 border border-secondary border-opacity-10 mb-2">
                            <div class="small text-muted mb-1"><i class="fa-solid fa-box text-info me-1"></i>品項：<strong class="text-light">${item.product_name}</strong></div>
                            <div class="small text-muted"><i class="fa-solid fa-spoon text-warning me-1"></i>用量：${item.daily_dosage}</div>
                        </div>

                        <p class="small text-light mb-3" style="color: var(--uvaco-text-sub) !important;">
                            <i class="fa-solid fa-lightbulb text-warning me-1"></i><strong>建議對策：</strong>${item.suggested_action}
                        </p>
                    </div>

                    <div class="pt-2 border-top border-secondary border-opacity-15 d-flex justify-content-between align-items-center">
                        <span class="small text-muted"><i class="fa-solid fa-user-tie me-1"></i>${item.assigned_partner}</span>
                        <button class="btn btn-sm btn-neon-primary btnOpenActionDrawer" data-id="${item.alert_id}">
                            <i class="fa-solid fa-bolt me-1"></i>立即處置
                        </button>
                    </div>
                </div>
            </div>
        `;
        container.append(cardHtml);
    });

    // 綁定處置按鈕
    $('.btnOpenActionDrawer').on('click', function() {
        const id = $(this).data('id');
        openActionDrawer(id);
    });
}

// 初始化 DataTable
function initAlertDataTable() {
    alertDataTableInstance = $('#tableAlert').DataTable({
        data: [],
        autoWidth: false,
        columns: [
            { data: 'customer', width: '150px' },
            { data: 'alert_type', width: '110px' },
            { data: 'product', width: '160px' },
            { data: 'days_remaining', width: '150px' },
            { data: 'suggested_script', width: '240px' },
            { data: 'assigned_partner', width: '110px' },
            { data: 'actions', width: '100px', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        language: {
            search: "_INPUT_",
            searchPlaceholder: "在預警清單搜尋...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "顯示 _START_ 至 _END_ 筆，共 _TOTAL_ 筆",
            paginate: {
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        }
    });
    reloadAlertDataTable();
}

// 重新載入表格
function reloadAlertDataTable() {
    if (!alertDataTableInstance) return;

    const rowsData = alertsDatabase.map(item => {
        const badgeInfo = getAlertTypeBadge(item.alert_type);
        const actionBtn = `<button class="btn btn-sm btn-neon-primary py-1 px-2 btnOpenActionDrawer" data-id="${item.alert_id}"><i class="fa-solid fa-bolt me-1"></i>處置</button>`;

        return {
            customer: `<div><strong>${item.customer_name}</strong><br><span class="hub-code text-muted small">${item.alert_id}</span></div>`,
            alert_type: `<span class="badge ${badgeInfo.class}">${badgeInfo.text}</span>`,
            product: `<div class="small"><strong>${item.product_name}</strong><br><span class="text-muted">${item.daily_dosage}</span></div>`,
            days_remaining: `<span class="hub-code ${item.days_remaining <= 2 ? 'text-danger fw-bold' : 'text-warning'}">${item.days_remaining} 天 (${item.target_date})</span>`,
            suggested_script: `<div class="small cell-wrap">${item.suggested_script}</div>`,
            assigned_partner: `<span class="small" style="color: var(--uvaco-text-sub);">${item.assigned_partner}</span>`,
            actions: actionBtn
        };
    });

    alertDataTableInstance.clear().rows.add(rowsData).draw();
    $('#tableAlert .btnOpenActionDrawer').off('click').on('click', function() {
        const id = $(this).data('id');
        openActionDrawer(id);
    });
}

// 開啟處置抽屜
function openActionDrawer(alertId) {
    const item = alertsDatabase.find(a => a.alert_id === alertId);
    if (!item) return;

    $('#drawerTitle').text(getAlertTypeBadge(item.alert_type).text);
    $('#drawerSubTitle').text(`${item.alert_id} · ${item.customer_name}`);
    $('#drawerSuggestion').text(item.suggested_action);
    $('#lineScriptBox').val(item.suggested_script);

    const drawerEl = document.getElementById('alertActionDrawer');
    const bsOffcanvas = new bootstrap.Offcanvas(drawerEl);
    bsOffcanvas.show();
}

// 篩選核心
function applyFilter() {
    const query = $('#alertSearchInput').val().toLowerCase().trim();
    let filtered = alertsDatabase;

    if (currentFilter === 'REORDER_7D') {
        filtered = filtered.filter(a => a.alert_type === 'REORDER_7D');
    } else if (currentFilter === 'HEALING_CHECK') {
        filtered = filtered.filter(a => a.alert_type === 'HEALING_CHECK');
    } else if (currentFilter === 'SCHEDULE_DISPATCH') {
        filtered = filtered.filter(a => a.alert_type === 'SCHEDULE_DISPATCH');
    }

    if (query !== '') {
        filtered = filtered.filter(a => 
            a.customer_name.toLowerCase().includes(query) ||
            a.product_name.toLowerCase().includes(query) ||
            a.suggested_action.toLowerCase().includes(query) ||
            a.assigned_partner.toLowerCase().includes(query)
        );
    }

    renderAlertCards(filtered);
}

// 更新頂部雷達數字
function updateRadarCounters() {
    const cntAll = alertsDatabase.filter(a => a.status === 'UNRESOLVED').length;
    const cnt7d = alertsDatabase.filter(a => a.alert_type === 'REORDER_7D' && a.status === 'UNRESOLVED').length;
    const cntHealing = alertsDatabase.filter(a => a.alert_type === 'HEALING_CHECK' && a.status === 'UNRESOLVED').length;
    const cntDispatch = alertsDatabase.filter(a => a.alert_type === 'SCHEDULE_DISPATCH' && a.status === 'UNRESOLVED').length;

    $('#cntAll, #totalActiveAlerts').text(cntAll);
    $('#cnt7d, #totalReorder7d').text(cnt7d);
    $('#cntHealing, #totalHealing').text(cntHealing);
    $('#cntDispatch, #totalDispatch').text(cntDispatch);
    $('#batchTargetCount').text(cnt7d);
}

// 圖表初始化
function initAnalyticsCharts() {
    if (typeof AppChart === 'undefined') return;
    const typeCfg = AppChart.createDoughnut({
        labels: ['7日回購預警', '好轉反應追蹤', '門檻調度約定', '沉睡流失瀕危'],
        data: [45, 25, 20, 10],
        colors: ['#f59e0b', '#38bdf8', '#8b5cf6', '#f43f5e'],
        unit: '%'
    });
    typeCfg.options.plugins.legend.position = 'right';
    alertTypeChartInstance = AppChart.render('alertTypeChart', typeCfg);

    const convCfg = AppChart.createBar({
        labels: ['週一', '週二', '週三', '週四', '週五', '週六', '週日'],
        data: [82, 88, 91, 78, 95, 84, 90],
        datasetLabel: '預警處置成功率',
        colors: 'rgba(139, 92, 246, 0.65)',
        unit: '%'
    });
    convCfg.options.scales.y.max = 100;
    conversionChartInstance = AppChart.render('conversionChart', convCfg);
}

// 輔助標籤與等級樣式轉換
function getAlertTypeBadge(type) {
    switch(type) {
        case 'REORDER_7D': return { text: '7日即將耗盡', class: 'bg-warning text-dark' };
        case 'HEALING_CHECK': return { text: '好轉反應關懷', class: 'bg-info text-dark' };
        case 'SCHEDULE_DISPATCH': return { text: '門檻排程調度', class: 'bg-purple text-light', style: 'background: var(--uvaco-primary);' };
        case 'DORMANT_RISK': return { text: '沉睡流失警報', class: 'bg-danger text-light' };
        default: return { text: '一般提醒', class: 'bg-secondary text-light' };
    }
}

function getSeverityClass(severity) {
    switch(severity) {
        case 'DANGER': return 'severity-danger';
        case 'WARNING': return 'severity-warning';
        case 'INFO': return 'severity-info';
        case 'SUCCESS': return 'severity-success';
        default: return 'severity-info';
    }
}

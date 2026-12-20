// hub/js/fin-settlement.js
/**
 * 榮祥團隊 Google 試算表欄位解耦轉接器 (Finance Decoupling Adapter)
 */
const FIN_SETTLEMENT_DECOUPLING_ADAPTER = {
    "fin_reconciliations": {
        reconId: 0,
        reconNo: 1,
        periodMonth: 2,
        twBonusTotalTwd: 3,
        myBonusTotalTwd: 4,
        grossRevenueTwd: 5,
        operatingFundReserveTwd: 6,
        teamExpensesTwd: 7,
        netDistributableProfitTwd: 8,
        rayShareTwd: 9,
        jarvisShareTwd: 10,
        settlementDirection: 11,
        settlementAmountTwd: 12,
        status: 13,
        updatedAt: 14
    }
};

// 生產級對帳模擬資料庫 (對應 Schema 601 規格)
let reconDatabase = [
    {
        recon_id: "REC-2026-08",
        recon_no: "SETTLE-20260820-001",
        period_month: "2026-08",
        tw_bonus_total_twd: 408000,
        my_bonus_total_twd: 113900, // RM 15,930 * 7.15
        gross_revenue_twd: 521900,
        operating_fund_reserve_twd: 24500, // 5% 提撥
        team_expenses_twd: 22000, // Ray 15800 + Jarvis 6200
        net_distributable_profit_twd: 500000, // 521900 - 21900 扣項
        ray_share_twd: 250000,
        jarvis_share_twd: 250000,
        ray_received_twd: 268450, // TW 225450 + MY 42900
        jarvis_received_twd: 253550, // TW 182550 + MY 71000
        ray_advance_twd: 15800,
        jarvis_advance_twd: 6200,
        settlement_direction: "JARVIS_TO_RAY", // Jarvis 應給 Ray
        settlement_amount_twd: 18450,
        status: "PENDING",
        status_text: "本期試算中 (待20日撥款平帳)",
        updated_at: "2026-08-21 17:30"
    },
    {
        recon_id: "REC-2026-07",
        recon_no: "SETTLE-20260720-001",
        period_month: "2026-07",
        tw_bonus_total_twd: 395000,
        my_bonus_total_twd: 92950,
        gross_revenue_twd: 487950,
        operating_fund_reserve_twd: 22500,
        team_expenses_twd: 18450,
        net_distributable_profit_twd: 447000,
        ray_share_twd: 223500,
        jarvis_share_twd: 223500,
        ray_received_twd: 245000,
        jarvis_received_twd: 242950,
        ray_advance_twd: 12000,
        jarvis_advance_twd: 6450,
        settlement_direction: "RAY_TO_JARVIS",
        settlement_amount_twd: 15950,
        status: "RECONCILED",
        status_text: "已完成 50/50 核銷平帳",
        updated_at: "2026-07-20 18:20"
    },
    {
        recon_id: "REC-2026-06",
        recon_no: "SETTLE-20260620-001",
        period_month: "2026-06",
        tw_bonus_total_twd: 362000,
        my_bonus_total_twd: 78650,
        gross_revenue_twd: 440650,
        operating_fund_reserve_twd: 20000,
        team_expenses_twd: 14650,
        net_distributable_profit_twd: 406000,
        ray_share_twd: 203000,
        jarvis_share_twd: 203000,
        ray_received_twd: 215000,
        jarvis_received_twd: 225650,
        ray_advance_twd: 8500,
        jarvis_advance_twd: 6150,
        settlement_direction: "JARVIS_TO_RAY",
        settlement_amount_twd: 12000,
        status: "RECONCILED",
        status_text: "已完成 50/50 核銷平帳",
        updated_at: "2026-06-20 16:45"
    }
];

// 本期細項單據池
const currentDetailDocs = [
    { id: "PAY-TW-08-01", type: "BONUS", title: "🇹🇼 台灣官方獎金水單 (Ray)", amount: "NT$ 225,450", status: "已入帳", owner: "Ray 翁榮祥", icon: "fa-building-columns text-primary" },
    { id: "PAY-MY-08-01", type: "BONUS", title: "🇲🇾 大馬官方獎金水單 (Ray)", amount: "RM 6,000 (≈NT$ 42,900)", status: "已入帳", owner: "Ray 翁榮祥", icon: "fa-earth-americas text-primary" },
    { id: "EXP-08-001", type: "EXPENSE", title: "🏢 台北 8 月戰略例會會場包場費", amount: "NT$ 12,000", status: "Ray 代墊", owner: "Ray 翁榮祥", icon: "fa-receipt text-warning" },
    { id: "PAY-TW-08-02", type: "BONUS", title: "🇹🇼 台灣官方獎金水單 (Jarvis)", amount: "NT$ 182,550", status: "已入帳", owner: "Jarvis 林承志", icon: "fa-building-columns text-accent" },
    { id: "PAY-MY-08-02", type: "BONUS", title: "🇲🇾 大馬官方獎金水單 (Jarvis)", amount: "RM 9,930 (≈NT$ 71,000)", status: "已入帳", owner: "Jarvis 林承志", icon: "fa-earth-americas text-accent" },
    { id: "EXP-08-002", type: "EXPENSE", title: "☁️ 系統雲端主機與簡訊 API 扣款", amount: "NT$ 6,200", status: "Jarvis 代墊", owner: "Jarvis 林承志", icon: "fa-server text-warning" }
];

let dataTableRecon = null;
let waterfallChartInstance = null;

window.addEventListener('AppReady', function () {
    renderSettlementDetailCards();
    initDataTable();
    initWaterfallChart();

    // 視圖切換：流動艙 ⇄ 高密表格
    $('#btnViewFlow').on('click', function() {
        $(this).addClass('active');
        $('#btnViewGrid').removeClass('active');
        $('#viewContainerFlow').removeClass('d-none');
        $('#viewContainerGrid').addClass('d-none');
    });

    $('#btnViewGrid').on('click', function() {
        $(this).addClass('active');
        $('#btnViewFlow').removeClass('active');
        $('#viewContainerGrid').removeClass('d-none');
        $('#viewContainerFlow').addClass('d-none');
        if (dataTableRecon) {
            dataTableRecon.columns.adjust().responsive.recalc();
        }
    });

    // 週期篩選
    $('#periodFilterPills .glass-pill').on('click', function() {
        $('#periodFilterPills .glass-pill').removeClass('active');
        $(this).addClass('active');
        const period = $(this).data('period');
        applyPeriodFilter(period);
    });

    // 試算表 GViz 雲端同步
    $('#btnManualSync').on('click', function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...');
        setTimeout(function() {
            btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>財務主檔已同步');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>雲端對帳同步'), 2500);
        }, 1200);
    });

    // 20 日發薪日核銷精靈計算
    $('#btnCalculateSettlement').on('click', function() {
        const form = $('#formNewSettlement')[0];
        if (form.checkValidity()) {
            const period = $('input[name="period_month"]').val();
            const fx = parseFloat($('input[name="fx_rate"]').val()) || 7.15;
            const rayTw = parseFloat($('input[name="ray_tw_net"]').val()) || 0;
            const rayMy = parseFloat($('input[name="ray_my_net"]').val()) || 0;
            const jarvisTw = parseFloat($('input[name="jarvis_tw_net"]').val()) || 0;
            const jarvisMy = parseFloat($('input[name="jarvis_my_net"]').val()) || 0;
            const rayAdv = parseFloat($('input[name="ray_advance"]').val()) || 0;
            const jarvisAdv = parseFloat($('input[name="jarvis_advance"]').val()) || 0;
            const reserveRate = parseFloat($('input[name="reserve_rate"]').val()) || 5.0;

            const rayReceived = rayTw + (rayMy * fx);
            const jarvisReceived = jarvisTw + (jarvisMy * fx);
            const totalTw = rayTw + jarvisTw;
            const totalMyTwd = (rayMy + jarvisMy) * fx;
            const gross = totalTw + totalMyTwd;
            const reserve = Math.round(gross * (reserveRate / 100));
            const totalExpenses = rayAdv + jarvisAdv;
            const netDistributable = gross - reserve - totalExpenses;
            const targetShare = Math.round(netDistributable / 2);

            // 計算平帳方向
            // Ray 最終應拿 = targetShare + rayAdv
            // Ray 目前已拿 = rayReceived
            // 差額 = Ray 最終應拿 - Ray 目前已拿
            const rayDiff = (targetShare + rayAdv) - rayReceived;
            let direction = "BALANCE";
            let settleAmount = Math.abs(Math.round(rayDiff));

            if (rayDiff > 0) {
                direction = "JARVIS_TO_RAY";
            } else if (rayDiff < 0) {
                direction = "RAY_TO_JARVIS";
            }

            const newRecon = {
                recon_id: "REC-" + period,
                recon_no: "SETTLE-" + period.replace('-', '') + "20-001",
                period_month: period,
                tw_bonus_total_twd: totalTw,
                my_bonus_total_twd: totalMyTwd,
                gross_revenue_twd: gross,
                operating_fund_reserve_twd: reserve,
                team_expenses_twd: totalExpenses,
                net_distributable_profit_twd: netDistributable,
                ray_share_twd: targetShare,
                jarvis_share_twd: targetShare,
                ray_received_twd: rayReceived,
                jarvis_received_twd: jarvisReceived,
                ray_advance_twd: rayAdv,
                jarvis_advance_twd: jarvisAdv,
                settlement_direction: direction,
                settlement_amount_twd: settleAmount,
                status: "PENDING",
                status_text: "已產出試算 (待核銷)",
                updated_at: "2026-08-21 " + new Date().toTimeString().slice(0, 5)
            };

            reconDatabase.unshift(newRecon);
            reloadDataTable();
            updateFlowView(newRecon);
            bootstrap.Modal.getInstance($('#modalNewSettlement')[0]).hide();
            AppDialog.alert(`${period} 期 50/50 對帳試算完成！\n平帳指示：${direction === 'JARVIS_TO_RAY' ? 'Jarvis 應轉帳給 Ray' : 'Ray 應轉帳給 Jarvis'} NT$ ${settleAmount.toLocaleString()}`);
        } else {
            form.reportValidity();
        }
    });
});

// 渲染細項單據池
function renderSettlementDetailCards() {
    const container = $('#settlementDetailCardsContainer');
    container.empty();

    currentDetailDocs.forEach(doc => {
        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="settlement-card h-100">
                    <div class="d-flex justify-content-between align-items-center mb-2">
                        <span class="badge bg-dark border border-secondary text-muted small mono-num">${doc.id}</span>
                        <span class="badge ${doc.type === 'BONUS' ? 'bg-success' : 'bg-warning text-dark'} small">${doc.status}</span>
                    </div>
                    <div class="d-flex align-items-center gap-2 mb-2">
                        <i class="fa-solid ${doc.icon} fs-5"></i>
                        <span class="small fw-bold text-light">${doc.title}</span>
                    </div>
                    <div class="d-flex justify-content-between align-items-end pt-2 border-top border-secondary border-opacity-15">
                        <span class="small text-muted">${doc.owner}</span>
                        <span class="mono-num fw-bold text-light">${doc.amount}</span>
                    </div>
                </div>
            </div>
        `;
        container.append(cardHtml);
    });
}

// 初始化 DataTable.js
function initDataTable() {
    dataTableRecon = $('#tableRecon').DataTable({
        data: [],
        columns: [
            { data: 'period_month' },
            { data: 'recon_no' },
            { data: 'tw_bonus_total_twd' },
            { data: 'my_bonus_total_twd' },
            { data: 'team_expenses_twd' },
            { data: 'operating_fund_reserve_twd' },
            { data: 'net_distributable_profit_twd' },
            { data: 'ray_share_twd' },
            { data: 'direction' },
            { data: 'status' },
            { data: 'actions', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[0, 'desc']],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "在對帳資料庫中搜尋...",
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
    if (!dataTableRecon) return;

    const rowsData = reconDatabase.map(item => {
        const statusBadge = item.status === 'RECONCILED'
            ? '<span class="badge bg-success"><i class="fa-solid fa-check me-1"></i>已平帳</span>'
            : '<span class="badge bg-warning text-dark"><i class="fa-solid fa-hourglass-half me-1"></i>試算中</span>';

        const dirText = item.settlement_direction === 'JARVIS_TO_RAY'
            ? `<span class="text-accent fw-bold small"><i class="fa-solid fa-arrow-left me-1"></i>J ➔ R NT$ ${item.settlement_amount_twd.toLocaleString()}</span>`
            : `<span class="text-info fw-bold small"><i class="fa-solid fa-arrow-right me-1"></i>R ➔ J NT$ ${item.settlement_amount_twd.toLocaleString()}</span>`;

        const actionBtn = `<button class="btn btn-sm btn-neon-ghost py-1 px-2" onclick="viewReconDetails('${item.recon_id}')"><i class="fa-solid fa-eye me-1"></i>審計</button>`;

        return {
            period_month: `<strong class="mono-num text-light">${item.period_month}</strong>`,
            recon_no: `<span class="small mono-num text-muted">${item.recon_no}</span>`,
            tw_bonus_total_twd: `<span class="mono-num text-light">NT$ ${item.tw_bonus_total_twd.toLocaleString()}</span>`,
            my_bonus_total_twd: `<span class="mono-num text-light">NT$ ${item.my_bonus_total_twd.toLocaleString()}</span>`,
            team_expenses_twd: `<span class="mono-num text-warning">NT$ ${item.team_expenses_twd.toLocaleString()}</span>`,
            operating_fund_reserve_twd: `<span class="mono-num text-info">NT$ ${item.operating_fund_reserve_twd.toLocaleString()}</span>`,
            net_distributable_profit_twd: `<strong class="mono-num text-success">NT$ ${item.net_distributable_profit_twd.toLocaleString()}</strong>`,
            ray_share_twd: `<span class="mono-num text-light">NT$ ${item.ray_share_twd.toLocaleString()}</span>`,
            direction: dirText,
            status: statusBadge,
            actions: actionBtn
        };
    });

    dataTableRecon.clear().rows.add(rowsData).draw();
}

function updateFlowView(recon) {
    $('#rayReceivedTotal').text(`NT$ ${recon.ray_received_twd.toLocaleString()}`);
    $('#jarvisReceivedTotal').text(`NT$ ${recon.jarvis_received_twd.toLocaleString()}`);
    $('#rayTargetShare').text(`NT$ ${recon.ray_share_twd.toLocaleString()}`);
    $('#jarvisTargetShare').text(`NT$ ${recon.jarvis_share_twd.toLocaleString()}`);
    $('#settlementAmountDisplay').text(`NT$ ${recon.settlement_amount_twd.toLocaleString()}`);

    if (recon.settlement_direction === 'JARVIS_TO_RAY') {
        $('#settlementDirectionText').text('Jarvis 應付 Ray');
        $('#vectorArrowIcon').removeClass('fa-arrow-right').addClass('fa-arrow-left');
    } else {
        $('#settlementDirectionText').text('Ray 應付 Jarvis');
        $('#vectorArrowIcon').removeClass('fa-arrow-left').addClass('fa-arrow-right');
    }
}

function applyPeriodFilter(period) {
    if (period === 'ALL') {
        reloadDataTable();
        return;
    }
    const found = reconDatabase.find(r => r.period_month === period);
    if (found) {
        updateFlowView(found);
    }
}

// 初始化 Chart.js 瀑布分流圖
function initWaterfallChart() {
    if (typeof AppChart === 'undefined') return;
    waterfallChartInstance = AppChart.render('chartWaterfall', AppChart.createBar({
        labels: ['雙國應發毛額', '台灣代扣稅保', '大馬107D稅', '公基金5%提撥', '代墊公費沖銷', '可分配淨利(50/50)'],
        data: [576000, -51831, -2288, -24500, -22000, 500000],
        datasetLabel: '金流階梯變化',
        colors: [
            'rgba(139, 92, 246, 0.85)',
            'rgba(244, 63, 94, 0.85)',
            'rgba(244, 63, 94, 0.85)',
            'rgba(56, 189, 248, 0.85)',
            'rgba(245, 158, 11, 0.85)',
            'rgba(16, 185, 129, 0.85)'
        ],
        unit: 'NT$',
        yStepInteger: false
    }));
}

function triggerExecuteSettlement(period) {
    AppDialog.confirm(`確認執行 ${period} 期 雙領導核心 50/50 平帳核銷作業？\n系統將自動鎖定單據並更新公基金與流水帳簿。`, function () {
        const target = reconDatabase.find(r => r.period_month === period);
        if (target) {
            target.status = 'RECONCILED';
            target.status_text = '已完成 50/50 核銷平帳';
            reloadDataTable();
            AppToast.success(`${period} 期 對帳單 ${target.recon_no} 已成功核銷歸檔！`);
        }
    });
}

function viewReconDetails(reconId) {
    AppToast.info(`調閱對帳單「${reconId}」之雙國匯款水單、差旅發票拍照存根與 50/50 簽署存證...`);
}

function exportReconciliationCsv() {
    AppToast.info("正在生成 雙領導核心 50/50 審計總表 CSV 導出檔...");
}

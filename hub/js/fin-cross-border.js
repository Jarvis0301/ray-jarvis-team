// hub/js/fin-cross-border.js
/**
 * =========================================================================
 * 1. 欄位解耦對映字典 (Anti-Corruption Decoupling Layer - 表 6 專用)
 * 隔離 Google 試算表原始中文標頭與前端業務邏輯欄位名
 * =========================================================================
 */
const SWAPS_DECOUPLING_MAP = {
    swapNo: ["對沖單號", "流水號", "swap_no"],
    twPartnerId: ["台灣出貨夥伴", "tw_partner_id", "交付人"],
    myPartnerId: ["大馬受領夥伴", "my_partner_id", "補點人"],
    twProductId: ["台灣交付品項", "tw_product_id", "SKU"],
    twDeliveredQty: ["台灣交付盒數", "tw_delivered_qty", "出貨數量"],
    twUnitSv: ["單品SV", "tw_unit_sv"],
    twTotalSvTarget: ["目標SV總額", "tw_total_sv_target", "應沖銷SV"],
    twUnitPriceTwd: ["台灣單價", "tw_unit_price_twd"],
    twTotalCostTwd: ["台灣總成本", "tw_total_cost_twd"],
    myOrderNo: ["大馬訂單號", "my_order_no", "官網單號"],
    myOrderedQty: ["大馬下單盒數", "my_ordered_qty"],
    myActualSv: ["實際獲得SV", "my_actual_sv"],
    myOrderAmountMyr: ["大馬支付金額", "my_order_amount_myr"],
    fxRateApplied: ["套用匯率", "fx_rate_applied"],
    svDifference: ["SV差額", "sv_difference"],
    cashDifferenceTwd: ["價差補退", "cash_difference_twd"],
    swapStage: ["對沖進度階段", "swap_stage", "狀態"],
    notes: ["對沖備忘", "notes", "備註"]
};

/**
 * 解耦解析器
 */
function resolveRow(rawRow, mapping) {
    const resolved = {};
    for (const [key, aliases] of Object.entries(mapping)) {
        let val = undefined;
        for (const alias of aliases) {
            if (rawRow[alias] !== undefined) {
                val = rawRow[alias];
                break;
            }
        }
        resolved[key] = val !== undefined ? val : "";
    }
    return resolved;
}

/**
 * =========================================================================
 * 2. 生產級跨境對沖資料庫 (對應 表 6 fin_cross_border_swaps 規格)
 * =========================================================================
 */
let swapsDatabase = [
    {
        id: 1,
        swap_no: "SWAP-202608-001",
        tw_partner_id: "RAY",
        tw_partner_name: "Ray 翁榮祥",
        my_partner_id: "MY-8801 Alvin",
        tw_product_name: "995 超級營養液",
        tw_delivered_qty: 2,
        tw_unit_sv: 1030.00,
        tw_total_sv_target: 2060.00,
        tw_unit_price_twd: 5040.00,
        tw_total_cost_twd: 10080.00,
        my_product_name: "995 超級營養液",
        my_order_no: "MY-ORD-202608-101",
        my_ordered_qty: 2,
        my_actual_sv: 2060.00,
        my_order_amount_myr: 1410.00,
        fx_rate_applied: 7.1500,
        sv_difference: 0.00,
        cash_difference_twd: -1.50, // 10080 - (1410 * 7.15 = 10081.5)
        swap_stage: "STAGE3_BALANCED",
        settlement_date: null,
        notes: "Ray 隨身攜帶現貨至吉隆坡交付 Alvin，Alvin 已於大馬官網下單同款產品補點。"
    },
    {
        id: 2,
        swap_no: "SWAP-202608-002",
        tw_partner_id: "JARVIS",
        tw_partner_name: "Jarvis 林承志",
        my_partner_id: "MY-8805 Fiona",
        tw_product_name: "康爾喜乳酸菌",
        tw_delivered_qty: 3,
        tw_unit_sv: 650.00,
        tw_total_sv_target: 1950.00,
        tw_unit_price_twd: 1764.00,
        tw_total_cost_twd: 5292.00,
        my_product_name: "康爾喜乳酸菌",
        my_order_no: "MY-ORD-202608-108",
        my_ordered_qty: 3,
        my_actual_sv: 1950.00,
        my_order_amount_myr: 740.00,
        fx_rate_applied: 7.1500,
        sv_difference: 0.00,
        cash_difference_twd: 1.00,
        swap_stage: "STAGE2_MY_ORDERED",
        settlement_date: null,
        notes: "Jarvis 出差吉隆坡交付 Fiona，Fiona 官網已下單，待月結平帳。"
    },
    {
        id: 3,
        swap_no: "SWAP-202608-003",
        tw_partner_id: "RAY",
        tw_partner_name: "Ray 翁榮祥",
        my_partner_id: "MY-8809 David",
        tw_product_name: "樟芝益",
        tw_delivered_qty: 1,
        tw_unit_sv: 840.00,
        tw_total_sv_target: 840.00,
        tw_unit_price_twd: 4200.00,
        tw_total_cost_twd: 4200.00,
        my_product_name: null,
        my_order_no: null,
        my_ordered_qty: 0,
        my_actual_sv: 0.00,
        my_order_amount_myr: 0.00,
        fx_rate_applied: 7.1500,
        sv_difference: 840.00,
        cash_difference_twd: 4200.00,
        swap_stage: "STAGE1_TW_DELIVERED",
        settlement_date: null,
        notes: "現貨已交 David，David 預計 8/23 於大馬官網湊單下單。"
    },
    {
        id: 4,
        swap_no: "SWAP-202608-004",
        tw_partner_id: "JARVIS",
        tw_partner_name: "Jarvis 林承志",
        my_partner_id: "MY-8812 Grace",
        tw_product_name: "995 超級營養液",
        tw_delivered_qty: 1,
        tw_unit_sv: 1030.00,
        tw_total_sv_target: 1030.00,
        tw_unit_price_twd: 5040.00,
        tw_total_cost_twd: 5040.00,
        my_product_name: "995 超級營養液",
        my_order_no: "MY-ORD-202608-142",
        my_ordered_qty: 1,
        my_actual_sv: 1030.00,
        my_order_amount_myr: 705.00,
        fx_rate_applied: 7.1500,
        sv_difference: 0.00,
        cash_difference_twd: -0.75,
        swap_stage: "STAGE2_MY_ORDERED",
        settlement_date: null,
        notes: "Grace 官網已付款下單，等待 20 號發薪日聯動對帳單。"
    },
    {
        id: 5,
        swap_no: "SWAP-202607-005",
        tw_partner_id: "RAY",
        tw_partner_name: "Ray 翁榮祥",
        my_partner_id: "MY-8801 Alvin",
        tw_product_name: "995 超級營養液",
        tw_delivered_qty: 3,
        tw_unit_sv: 1030.00,
        tw_total_sv_target: 3090.00,
        tw_unit_price_twd: 5040.00,
        tw_total_cost_twd: 15120.00,
        my_product_name: "995 超級營養液",
        my_order_no: "MY-ORD-202607-088",
        my_ordered_qty: 3,
        my_actual_sv: 3090.00,
        my_order_amount_myr: 2115.00,
        fx_rate_applied: 7.1500,
        sv_difference: 0.00,
        cash_difference_twd: -2.25,
        swap_stage: "SETTLED",
        settlement_date: "2026-07-20",
        notes: "已於 7 月 20 日對帳單 (REC-2026-07) 結案平帳完畢。"
    },
    {
        id: 6,
        swap_no: "SWAP-202607-006",
        tw_partner_id: "JARVIS",
        tw_partner_name: "Jarvis 林承志",
        my_partner_id: "MY-8805 Fiona",
        tw_product_name: "康爾喜乳酸菌",
        tw_delivered_qty: 2,
        tw_unit_sv: 650.00,
        tw_total_sv_target: 1300.00,
        tw_unit_price_twd: 1764.00,
        tw_total_cost_twd: 3528.00,
        my_product_name: "康爾喜乳酸菌",
        my_order_no: "MY-ORD-202607-092",
        my_ordered_qty: 2,
        my_actual_sv: 1300.00,
        my_order_amount_myr: 493.00,
        fx_rate_applied: 7.1500,
        sv_difference: 0.00,
        cash_difference_twd: 3.05,
        swap_stage: "SETTLED",
        settlement_date: "2026-07-20",
        notes: "已於 7 月 20 日對帳單結案平帳。"
    }
];

let dataTableSwaps = null;
let stageChartInstance = null;
let svChartInstance = null;

/**
 * =========================================================================
 * 3. 核心統計與圖表引擎
 * =========================================================================
 */
function calculateStatistics() {
    let activeSwaps = 0;
    let totalTargetSv = 0;
    let totalActualSv = 0;
    let totalCashDiff = 0;

    const stageCounts = {
        STAGE1_TW_DELIVERED: 0,
        STAGE2_MY_ORDERED: 0,
        STAGE3_BALANCED: 0,
        SETTLED: 0
    };

    swapsDatabase.forEach(s => {
        if (s.swap_stage !== "SETTLED") {
            activeSwaps++;
            totalTargetSv += s.tw_total_sv_target;
            totalActualSv += s.my_actual_sv;
            totalCashDiff += s.cash_difference_twd;
        }
        if (stageCounts[s.swap_stage] !== undefined) {
            stageCounts[s.swap_stage]++;
        }
    });

    // 重新整理頂部 HUD
    $("#statActiveSwaps").text(`${activeSwaps} 筆單據`);
    $("#statTotalTargetSv").text(`${totalTargetSv.toLocaleString(undefined, {minimumFractionDigits: 2})} SV`);
    $("#statTotalActualSv").text(`${totalActualSv.toLocaleString(undefined, {minimumFractionDigits: 2})} SV`);
    $("#statTotalCashDiff").text(`NT$ ${totalCashDiff >= 0 ? '+' : ''}${Math.round(totalCashDiff).toLocaleString()}`);
    $("#tableRecordBadge").text(`共 ${swapsDatabase.length} 筆對沖紀錄`);

    $("#countStage1").text(`${stageCounts.STAGE1_TW_DELIVERED} 筆`);
    $("#countStage2").text(`${stageCounts.STAGE2_MY_ORDERED} 筆`);
    $("#countStage3").text(`${stageCounts.STAGE3_BALANCED} 筆`);
    $("#countStageSettled").text(`${stageCounts.SETTLED} 筆`);

    return { activeSwaps, totalTargetSv, totalActualSv, totalCashDiff, stageCounts };
}

function initCharts(stats) {
    if (typeof AppChart === "undefined") return;
    // 1. 各階段環形圖
    stageChartInstance = AppChart.render("chartStageDoughnut", AppChart.createDoughnut({
        labels: ["台灣已交貨", "大馬已下單", "帳目兩平", "已結案核銷"],
        data: [
            stats.stageCounts.STAGE1_TW_DELIVERED,
            stats.stageCounts.STAGE2_MY_ORDERED,
            stats.stageCounts.STAGE3_BALANCED,
            stats.stageCounts.SETTLED
        ],
        colors: [
            "rgba(245, 158, 11, 0.85)",
            "rgba(6, 182, 212, 0.85)",
            "rgba(139, 92, 246, 0.85)",
            "rgba(16, 185, 129, 0.85)"
        ],
        unit: "筆"
    }));

    // 2. SV 目標 vs 實際下單對比柱狀圖
    svChartInstance = AppChart.render("chartSvComparisonBar", AppChart.createBar({
        labels: ["目標 SV 總量", "大馬實補 SV"],
        data: [stats.totalTargetSv, stats.totalActualSv],
        datasetLabel: "SV 點數",
        colors: ["rgba(139, 92, 246, 0.85)", "rgba(236, 72, 153, 0.85)"],
        unit: "SV",
        yStepInteger: false
    }));
}

/**
 * =========================================================================
 * 4. 渲染看板與視圖 (Kanban & Cards & Table)
 * =========================================================================
 */
function renderKanban() {
    const list1 = $("#kanbanStage1List").empty();
    const list2 = $("#kanbanStage2List").empty();
    const list3 = $("#kanbanStage3List").empty();
    const listSettled = $("#kanbanStageSettledList").empty();

    swapsDatabase.forEach(item => {
        const card = `
            <div class="swap-card-box">
                <div>
                    <div class="d-flex justify-content-between align-items-center mb-1.5">
                        <span class="badge bg-dark border border-purple-subtle mono-num text-muted small">${item.swap_no}</span>
                        <span class="small mono-num text-light"><i class="fa-solid fa-user-tag text-primary me-1"></i>${item.tw_partner_name.split(' ')[0]}</span>
                    </div>
                    <h6 class="fw-bold text-light mb-1">${item.tw_product_name} <span class="text-accent">x${item.tw_delivered_qty}</span></h6>
                    <div class="small text-muted mb-2"><i class="fa-solid fa-arrow-right text-info me-1"></i>受領：${item.my_partner_id}</div>
                </div>
                
                <div class="p-2 rounded mb-2" style="background: rgba(0,0,0,0.3); border: 1px solid rgba(139,92,246,0.15);">
                    <div class="d-flex justify-content-between small text-muted">
                        <span>目標 SV：${item.tw_total_sv_target}</span>
                        <span class="mono-num ${item.sv_difference === 0 ? 'text-success' : 'text-warning'}">實補：${item.my_actual_sv}</span>
                    </div>
                    <div class="d-flex justify-content-between small text-muted mt-1">
                        <span>價差：</span>
                        <span class="mono-num text-warning">NT$ ${Math.round(item.cash_difference_twd)}</span>
                    </div>
                </div>

                <div class="d-flex justify-content-between align-items-center pt-1 border-top border-secondary border-opacity-15">
                    <span class="badge bg-dark border border-secondary text-muted small">${item.my_order_no || '尚未下單'}</span>
                    <button class="btn btn-xs btn-neon-ghost py-0.5 px-2" onclick="previewSwap('${item.swap_no}')">
                        <i class="fa-solid fa-eye me-1"></i>審驗
                    </button>
                </div>
            </div>
        `;

        if (item.swap_stage === "STAGE1_TW_DELIVERED") list1.append(card);
        else if (item.swap_stage === "STAGE2_MY_ORDERED") list2.append(card);
        else if (item.swap_stage === "STAGE3_BALANCED") list3.append(card);
        else if (item.swap_stage === "SETTLED") listSettled.append(card);
    });
}

function renderCardsGrid() {
    const grid = $("#swapCardsGrid").empty();
    swapsDatabase.forEach(item => {
        const stageBadge = getStageBadge(item.swap_stage);
        const card = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="swap-card-box">
                    <div>
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <span class="badge bg-dark border border-purple-subtle mono-num text-muted">${item.swap_no}</span>
                            ${stageBadge}
                        </div>
                        <h6 class="fw-bold text-light mb-1">${item.tw_product_name} <span class="text-accent">x${item.tw_delivered_qty} 盒</span></h6>
                        <p class="small text-muted mb-2 text-truncate" title="${item.notes}">${item.notes}</p>
                    </div>

                    <div class="hedge-balance-bridge mb-2">
                        <div class="d-flex justify-content-between small">
                            <span class="text-info"><i class="fa-solid fa-plane-departure me-1"></i>台灣成本：NT$ ${item.tw_total_cost_twd.toLocaleString()}</span>
                            <span class="text-accent"><i class="fa-solid fa-cart-shopping me-1"></i>大馬付款：RM ${item.my_order_amount_myr.toLocaleString()}</span>
                        </div>
                        <div class="d-flex justify-content-between small mt-1 pt-1 border-top border-secondary border-opacity-15">
                            <span class="text-muted">SV 平帳目標：${item.tw_total_sv_target}</span>
                            <strong class="mono-num ${item.sv_difference === 0 ? 'text-success' : 'text-warning'}">差額：${item.sv_difference} SV</strong>
                        </div>
                    </div>

                    <div class="d-flex justify-content-between align-items-center pt-2 border-top border-secondary border-opacity-15">
                        <span class="small text-muted">${item.tw_partner_name.split(' ')[0]} ➔ ${item.my_partner_id}</span>
                        <button class="btn btn-sm btn-neon-primary py-0.5 px-3" onclick="previewSwap('${item.swap_no}')">
                            <i class="fa-solid fa-magnifying-glass me-1"></i>詳細審計
                        </button>
                    </div>
                </div>
            </div>
        `;
        grid.append(card);
    });
}

function getStageBadge(stage) {
    switch(stage) {
        case "STAGE1_TW_DELIVERED": return '<span class="badge bg-warning text-dark"><i class="fa-solid fa-plane-departure me-1"></i>台灣已交貨</span>';
        case "STAGE2_MY_ORDERED": return '<span class="badge bg-info text-dark"><i class="fa-solid fa-cart-check me-1"></i>大馬已下單</span>';
        case "STAGE3_BALANCED": return '<span class="badge bg-primary"><i class="fa-solid fa-scale-balanced me-1"></i>帳目兩平</span>';
        case "SETTLED": return '<span class="badge bg-success"><i class="fa-solid fa-circle-check me-1"></i>已結案核銷</span>';
        default: return '<span class="badge bg-secondary">未知階段</span>';
    }
}

/**
 * =========================================================================
 * 5. 初始化 DataTable.js 總帳表
 * =========================================================================
 */
function initDataTable() {
    dataTableSwaps = $("#tableSwaps").DataTable({
        data: [],
        columns: [
            { data: 'swap_no' },
            { data: 'tw_partner_name' },
            { data: 'my_partner_id' },
            { data: 'tw_product' },
            { data: 'tw_total_sv_target' },
            { data: 'my_order' },
            { data: 'my_actual_sv' },
            { data: 'fx_rate_applied' },
            { data: 'sv_difference' },
            { data: 'cash_difference_twd' },
            { data: 'stage' },
            { data: 'actions', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[0, "desc"]],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋單號、夥伴、品項或狀態...",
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
    if (!dataTableSwaps) return;

    const rowsData = swapsDatabase.map(item => {
        const stageBadge = getStageBadge(item.swap_stage);
        const actionBtns = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-neon-ghost py-1 px-2" onclick="previewSwap('${item.swap_no}')" title="審驗"><i class="fa-solid fa-eye"></i></button>
                <button class="btn btn-sm btn-neon-ghost py-1 px-2 text-danger" onclick="deleteSwap(${item.id})" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `;

        return {
            swap_no: `<span class="mono-num fw-bold text-light">${item.swap_no}</span>`,
            tw_partner_name: `<strong class="text-secondary">${item.tw_partner_name}</strong>`,
            my_partner_id: `<span class="text-info">${item.my_partner_id}</span>`,
            tw_product: `<div><span class="text-light">${item.tw_product_name}</span> <span class="badge bg-purple-subtle text-accent">x${item.tw_delivered_qty}</span></div><small class="text-muted mono-num">NT$ ${item.tw_total_cost_twd.toLocaleString()}</small>`,
            tw_total_sv_target: `<span class="mono-num text-info">${item.tw_total_sv_target.toFixed(2)}</span>`,
            my_order: `<div><span class="mono-num text-muted small">${item.my_order_no || '無單號'}</span></div><small class="text-accent mono-num">RM ${item.my_order_amount_myr.toLocaleString()}</small>`,
            my_actual_sv: `<span class="mono-num text-light">${item.my_actual_sv.toFixed(2)}</span>`,
            fx_rate_applied: `<span class="mono-num text-muted small">${item.fx_rate_applied.toFixed(4)}</span>`,
            sv_difference: `<span class="mono-num ${item.sv_difference === 0 ? 'text-success' : 'text-warning'} fw-bold">${item.sv_difference.toFixed(2)}</span>`,
            cash_difference_twd: `<span class="mono-num ${item.cash_difference_twd === 0 ? 'text-muted' : 'text-warning'}">NT$ ${Math.round(item.cash_difference_twd)}</span>`,
            stage: stageBadge,
            actions: actionBtns
        };
    });

    dataTableSwaps.clear().rows.add(rowsData).draw();
    renderKanban();
    renderCardsGrid();
}

/**
 * =========================================================================
 * 6. 事件監聽器與互動綁定 (Event Listeners)
 * =========================================================================
 */
window.addEventListener('AppReady', function () {
    const stats = calculateStatistics();
    initCharts(stats);
    initDataTable();

    // 視圖切換
    $("#btnViewFlowKanban").on("click", function() {
        $(this).addClass("active").siblings().removeClass("active");
        $("#viewKanbanContainer").removeClass("d-none");
        $("#viewTableContainer, #viewCardsContainer").addClass("d-none");
    });

    $("#btnViewTable").on("click", function() {
        $(this).addClass("active").siblings().removeClass("active");
        $("#viewTableContainer").removeClass("d-none");
        $("#viewKanbanContainer, #viewCardsContainer").addClass("d-none");
        if (dataTableSwaps) dataTableSwaps.columns.adjust().responsive.recalc();
    });

    $("#btnViewCards").on("click", function() {
        $(this).addClass("active").siblings().removeClass("active");
        $("#viewCardsContainer").removeClass("d-none");
        $("#viewKanbanContainer, #viewTableContainer").addClass("d-none");
    });

    // 階段快篩膠囊
    $("#stageFilterPills .glass-pill").on("click", function() {
        $("#stageFilterPills .glass-pill").removeClass("active");
        $(this).addClass("active");
        const stage = $(this).data("stage");
        if (stage === "ALL") {
            dataTableSwaps.column(10).search("").draw();
        } else {
            dataTableSwaps.column(10).search(stage).draw();
        }
    });

    // 新增對沖單：產品與數量聯動計算
    $("#formTwProduct, #formTwQty, #formMyActualSv, #formMyOrderAmountMyr, #formFxRate").on("input change", function() {
        const opt = $("#formTwProduct option:selected");
        const unitSv = parseFloat(opt.data("sv")) || 0;
        const unitPrice = parseFloat(opt.data("price")) || 0;
        const qty = parseInt($("#formTwQty").val()) || 1;

        const targetSv = unitSv * qty;
        const totalCost = unitPrice * qty;
        $("#formTwTotalSv").val(targetSv.toFixed(2));
        $("#formTwTotalCost").val(totalCost);

        const actualSv = parseFloat($("#formMyActualSv").val()) || 0;
        const diffSv = targetSv - actualSv;
        $("#formSvDifference").val(diffSv.toFixed(2));

        const myrAmount = parseFloat($("#formMyOrderAmountMyr").val()) || 0;
        const fxRate = parseFloat($("#formFxRate").val()) || 7.15;
        const cashDiff = totalCost - (myrAmount * fxRate);
        $("#formCashDiffTwd").val("NT$ " + Math.round(cashDiff).toLocaleString());
    });

    // 提交新跨境對沖單
    $("#btnSubmitSwap").on("click", function() {
        const form = $("#formNewSwap")[0];
        if (form.checkValidity()) {
            const opt = $("#formTwProduct option:selected");
            const partnerNameMap = { RAY: "Ray 翁榮祥", JARVIS: "Jarvis 林承志", TEAM_LEAD: "核心幹部" };
            const twPartner = $("#formTwPartnerId").val();
            const twQty = parseInt($("#formTwQty").val()) || 1;
            const unitSv = parseFloat(opt.data("sv")) || 0;
            const unitPrice = parseFloat(opt.data("price")) || 0;
            const targetSv = unitSv * twQty;
            const totalCost = unitPrice * twQty;
            const actualSv = parseFloat($("#formMyActualSv").val()) || 0;
            const myrAmount = parseFloat($("#formMyOrderAmountMyr").val()) || 0;
            const fxRate = parseFloat($("#formFxRate").val()) || 7.15;
            const cashDiff = totalCost - (myrAmount * fxRate);

            const newSwap = {
                id: swapsDatabase.length + 1,
                swap_no: $("#formSwapNo").val(),
                tw_partner_id: twPartner,
                tw_partner_name: partnerNameMap[twPartner] || "夥伴",
                my_partner_id: $("#formMyPartnerId").val(),
                tw_product_name: opt.text().split(' (')[0],
                tw_delivered_qty: twQty,
                tw_unit_sv: unitSv,
                tw_total_sv_target: targetSv,
                tw_unit_price_twd: unitPrice,
                tw_total_cost_twd: totalCost,
                my_product_name: opt.text().split(' (')[0],
                my_order_no: $("#formMyOrderNo").val() || null,
                my_ordered_qty: twQty,
                my_actual_sv: actualSv,
                my_order_amount_myr: myrAmount,
                fx_rate_applied: fxRate,
                sv_difference: targetSv - actualSv,
                cash_difference_twd: cashDiff,
                swap_stage: $("#formSwapStage").val(),
                settlement_date: null,
                notes: $("#formNotes").val() || "跨境現貨交割"
            };

            swapsDatabase.unshift(newSwap);
            const updatedStats = calculateStatistics();
            initCharts(updatedStats);
            reloadDataTable();

            bootstrap.Modal.getInstance($("#modalNewSwap")[0]).hide();
            form.reset();
            AppDialog.alert(`跨境對沖單「${newSwap.swap_no}」已成功開立！\n目標 SV：${targetSv} SV`);
        } else {
            form.reportValidity();
        }
    });

    // Google 試算表 GViz / PapaParse 同步
    $("#btnManualSync").on("click", function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...');
        setTimeout(() => {
            btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>對沖總帳已同步');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫'), 2000);
        }, 1200);
    });

    // 批次核銷
    $("#btnBatchSettle").on("click", function() {
        AppDialog.confirm("確認將所有「STAGE3_BALANCED (帳目兩平)」單據批次結案並鎖定？", function () {
            swapsDatabase.forEach(s => {
                if (s.swap_stage === "STAGE3_BALANCED") {
                    s.swap_stage = "SETTLED";
                    s.settlement_date = "2026-08-21";
                }
            });
            const updatedStats = calculateStatistics();
            initCharts(updatedStats);
            reloadDataTable();
            AppToast.info("所有兩平單據已全數完成結案歸檔！");
        });
    });
});

// 預覽與推進階段
let currentViewingSwap = null;
function previewSwap(swapNo) {
    const item = swapsDatabase.find(s => s.swap_no === swapNo);
    if (item) {
        currentViewingSwap = item;
        $("#modalSwapNo").text(item.swap_no);
        $("#modalSwapStage").text(item.swap_stage);
        $("#modalProductName").text(`${item.tw_product_name} x ${item.tw_delivered_qty} 盒`);
        $("#modalNotes").text(item.notes || '無備忘紀錄');
        $("#modalTwPartner").text(item.tw_partner_name);
        $("#modalMyPartner").text(item.my_partner_id);
        $("#modalSvRatio").text(`${item.tw_total_sv_target} / ${item.my_actual_sv} SV (差額：${item.sv_difference})`);
        $("#modalCashDiff").text(`NT$ ${Math.round(item.cash_difference_twd)}`);

        const modal = new bootstrap.Modal(document.getElementById("modalSwapDetail"));
        modal.show();
    }
}

$("#btnAdvanceStage").on("click", function() {
    if (currentViewingSwap) {
        if (currentViewingSwap.swap_stage === "STAGE1_TW_DELIVERED") {
            currentViewingSwap.swap_stage = "STAGE2_MY_ORDERED";
        } else if (currentViewingSwap.swap_stage === "STAGE2_MY_ORDERED") {
            currentViewingSwap.swap_stage = "STAGE3_BALANCED";
        } else if (currentViewingSwap.swap_stage === "STAGE3_BALANCED") {
            currentViewingSwap.swap_stage = "SETTLED";
            currentViewingSwap.settlement_date = "2026-08-21";
        }
        const updatedStats = calculateStatistics();
        initCharts(updatedStats);
        reloadDataTable();
        bootstrap.Modal.getInstance(document.getElementById("modalSwapDetail")).hide();
        AppToast.info(`單據「${currentViewingSwap.swap_no}」進度已推進至：${currentViewingSwap.swap_stage}`);
    }
});

function deleteSwap(id) {
    AppDialog.confirm(`確定刪除此筆跨境對沖單 (ID：${id})？`, function () {
        swapsDatabase = swapsDatabase.filter(s => s.id !== id);
        const updatedStats = calculateStatistics();
        initCharts(updatedStats);
        reloadDataTable();
    });
}

function exportSwapsCsv() {
    AppToast.info("正在生成 fin_cross_border_swaps 跨境對沖總帳 CSV 審計匯出檔...");
}

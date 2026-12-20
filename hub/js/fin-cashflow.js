// hub/js/fin-cashflow.js
/**
 * =========================================================================
 * 1. 欄位解耦對映字典 (Anti-Corruption Decoupling Layer - sys_api_configs)
 * 隔離 Google 試算表原始中文標頭與前端業務邏輯欄位名
 * =========================================================================
 */
const TRANSACTIONS_DECOUPLING_MAP = {
    transNo: ["收支單號", "交易單號", "流水單號", "trans_no"],
    transDate: ["交易日期", "費用日期", "發生日期", "trans_date"],
    transType: ["收支型態", "類型", "trans_type"],
    category: ["會計科目", "科目分類", "費用類別", "category"],
    amount: ["原始金額", "交易金額", "amount"],
    currency: ["幣別", "交易幣別", "currency"],
    exchangeRate: ["匯率", "折合匯率", "exchange_rate"],
    amountTwd: ["折合台幣", "台幣金額", "amount_twd"],
    payerPartnerId: ["支付人", "代墊夥伴", "payer_name", "payer_partner_id"],
    payeeName: ["受款廠商", "受款機構", "payee_name"],
    paymentMethod: ["支付方式", "付款管道", "payment_method"],
    isOperatingFund: ["公款核銷", "是否公款", "is_operating_fund"],
    receiptUrl: ["憑證單據", "發票連結", "receipt_url"],
    description: ["事由摘要", "品名備註", "description"],
    status: ["核銷狀態", "平帳狀態", "status"]
};

/**
 * 智慧欄位反腐化解析器 (Decoupled Row Resolver)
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
 * 2. 生產級收支明細資料庫 (對應 Schema 602 fin_transactions 規格)
 * =========================================================================
 */
let transactionsDatabase = [
    {
        trans_id: 1,
        trans_no: "TX-20260815-001",
        trans_date: "2026-08-15",
        trans_type: "EXPENSE",
        category: "VENUE_RENTAL",
        amount: 12000,
        currency: "TWD",
        exchange_rate: 1.0000,
        amount_twd: 12000,
        payer_partner_id: "RAY",
        payer_name: "Ray 翁榮祥",
        payee_name: "台北集思台大會議中心",
        payment_method: "BANK_TRANSFER",
        is_operating_fund: "N",
        recon_id: null,
        receipt_url: "receipt_taipei_venue.pdf",
        description: "台北 8 月份戰略例會暨事業說明會全天包場費",
        status: "PENDING",
        created_at: "2026-08-15 14:20"
    },
    {
        trans_id: 2,
        trans_no: "TX-20260812-002",
        trans_date: "2026-08-12",
        trans_type: "EXPENSE",
        category: "CLOUD_HOSTING",
        amount: 90,
        currency: "USD",
        exchange_rate: 31.8000,
        amount_twd: 2862,
        payer_partner_id: "JARVIS",
        payer_name: "Jarvis 林承志",
        payee_name: "Amazon Web Services / Twilio",
        payment_method: "CREDIT_CARD",
        is_operating_fund: "N",
        recon_id: null,
        receipt_url: "aws_invoice_aug26.pdf",
        description: "團隊戰術控制台雲端主機與全球簡訊 API 費用",
        status: "PENDING",
        created_at: "2026-08-12 10:15"
    },
    {
        trans_id: 3,
        trans_no: "TX-20260808-003",
        trans_date: "2026-08-08",
        trans_type: "EXPENSE",
        category: "MARKETING_PRINT",
        amount: 3800,
        currency: "TWD",
        exchange_rate: 1.0000,
        amount_twd: 3800,
        payer_partner_id: "RAY",
        payer_name: "Ray 翁榮祥",
        payee_name: "建豪印刷事業",
        payment_method: "BANK_TRANSFER",
        is_operating_fund: "N",
        recon_id: null,
        receipt_url: "print_flyer_aug.pdf",
        description: "葡眾新品發布宣傳三折頁與迎新精裝手冊 300 份",
        status: "PENDING",
        created_at: "2026-08-08 16:30"
    },
    {
        trans_id: 4,
        trans_no: "TX-20260805-004",
        trans_date: "2026-08-05",
        trans_type: "EXPENSE",
        category: "TRAVEL_SUBSIDY",
        amount: 467,
        currency: "MYR",
        exchange_rate: 7.1500,
        amount_twd: 3338,
        payer_partner_id: "JARVIS",
        payer_name: "Jarvis 林承志",
        payee_name: "Grab / 吉隆坡核心會議茶水",
        payment_method: "CASH",
        is_operating_fund: "N",
        recon_id: null,
        receipt_url: "kl_meeting_receipt.jpg",
        description: "吉隆坡跨境戰略領袖交流餐敘與市區交通接駁",
        status: "PENDING",
        created_at: "2026-08-05 20:45"
    },
    {
        trans_id: 5,
        trans_no: "TX-20260801-005",
        trans_date: "2026-08-01",
        trans_type: "EXPENSE",
        category: "VENUE_RENTAL",
        amount: 25800,
        currency: "TWD",
        exchange_rate: 1.0000,
        amount_twd: 25800,
        payer_partner_id: null,
        payer_name: "公款直付",
        payee_name: "台中世貿中心商務會議廳",
        payment_method: "OPERATING_FUND",
        is_operating_fund: "Y",
        recon_id: null,
        receipt_url: "tc_wtc_contract.pdf",
        description: "台中第三季長期包場合約季繳費用 (公款池核銷)",
        status: "RECONCILED",
        created_at: "2026-08-01 09:00"
    },
    {
        trans_id: 6,
        trans_no: "TX-20260720-006",
        trans_date: "2026-07-20",
        trans_type: "EXPENSE",
        category: "EVENT_COST",
        amount: 5200,
        currency: "TWD",
        exchange_rate: 1.0000,
        amount_twd: 5200,
        payer_partner_id: "RAY",
        payer_name: "Ray 翁榮祥",
        payee_name: "星巴克商務外燴",
        payment_method: "LINE_PAY",
        is_operating_fund: "N",
        recon_id: "REC-2026-07",
        receipt_url: "starbucks_catering.pdf",
        description: "7 月創始領袖閉門季會咖啡茶水點心",
        status: "RECONCILED",
        created_at: "2026-07-20 17:00"
    }
];

let dataTableTransactions = null;
let categoryChartInstance = null;
let paymentChartInstance = null;

/**
 * =========================================================================
 * 3. 核心統計與圖表引擎
 * =========================================================================
 */
function calculateStatistics() {
    let totalExpense = 0;
    let rayAdvances = 0;
    let jarvisAdvances = 0;
    let operatingFundPaid = 0;

    const categoryTotals = {
        VENUE_RENTAL: 0,
        MARKETING_PRINT: 0,
        CLOUD_HOSTING: 0,
        TRAVEL_SUBSIDY: 0,
        EVENT_COST: 0,
        OTHER: 0
    };

    transactionsDatabase.forEach(t => {
        if (t.trans_type === "EXPENSE") {
            totalExpense += t.amount_twd;

            if (t.is_operating_fund === "Y") {
                operatingFundPaid += t.amount_twd;
            } else if (t.payer_partner_id === "RAY" && t.status === "PENDING") {
                rayAdvances += t.amount_twd;
            } else if (t.payer_partner_id === "JARVIS" && t.status === "PENDING") {
                jarvisAdvances += t.amount_twd;
            }

            if (categoryTotals[t.category] !== undefined) {
                categoryTotals[t.category] += t.amount_twd;
            } else {
                categoryTotals.OTHER += t.amount_twd;
            }
        }
    });

    // 重新整理頂部 HUD
    $("#statTotalExpense").text("NT$ " + totalExpense.toLocaleString());
    $("#statRayAdvances").text("NT$ " + rayAdvances.toLocaleString());
    $("#statJarvisAdvances").text("NT$ " + jarvisAdvances.toLocaleString());
    $("#statOperatingFundPaid").text("NT$ " + operatingFundPaid.toLocaleString());
    $("#tableRecordCount").text(`共 ${transactionsDatabase.length} 筆交易紀錄`);

    return { totalExpense, rayAdvances, jarvisAdvances, operatingFundPaid, categoryTotals };
}

function initCharts(stats) {
    if (typeof AppChart === "undefined") return;
    // 1. 科目佔比環形圖
    categoryChartInstance = AppChart.render("chartCategoryDoughnut", AppChart.createDoughnut({
        labels: ["會場租金", "宣傳印刷", "雲端伺服器", "差旅補貼", "活動茶水", "其他"],
        data: [
            stats.categoryTotals.VENUE_RENTAL,
            stats.categoryTotals.MARKETING_PRINT,
            stats.categoryTotals.CLOUD_HOSTING,
            stats.categoryTotals.TRAVEL_SUBSIDY,
            stats.categoryTotals.EVENT_COST,
            stats.categoryTotals.OTHER
        ],
        colors: [
            "rgba(139, 92, 246, 0.8)",
            "rgba(236, 72, 153, 0.8)",
            "rgba(6, 182, 212, 0.8)",
            "rgba(245, 158, 11, 0.8)",
            "rgba(16, 185, 129, 0.8)",
            "rgba(148, 163, 184, 0.6)"
        ],
        unit: "NT$"
    }));

    // 2. 支付途徑條形圖
    paymentChartInstance = AppChart.render("chartPaymentSplitBar", AppChart.createBar({
        labels: ["Ray 代墊", "Jarvis 代墊", "公款池直付"],
        data: [stats.rayAdvances, stats.jarvisAdvances, stats.operatingFundPaid],
        datasetLabel: "金額",
        colors: ["rgba(139, 92, 246, 0.85)", "rgba(236, 72, 153, 0.85)", "rgba(6, 182, 212, 0.85)"],
        unit: "NT$",
        yStepInteger: false
    }));
}

/**
 * =========================================================================
 * 4. 初始化 DataTable.js 審計表格
 * =========================================================================
 */
function initDataTable() {
    dataTableTransactions = $("#tableTransactions").DataTable({
        data: [],
        autoWidth: false,
        columns: [
            { data: 'trans_no', width: '125px' },
            { data: 'trans_date', width: '105px' },
            { data: 'trans_type', width: '90px' },
            { data: 'category', width: '100px' },
            { data: 'description', width: '240px' },
            { data: 'payer_name', width: '110px' },
            { data: 'amount', width: '110px' },
            { data: 'exchange_rate', width: '80px' },
            { data: 'amount_twd', width: '115px' },
            { data: 'is_operating_fund', width: '100px' },
            { data: 'receipt', width: '100px' },
            { data: 'status', width: '95px' },
            { data: 'actions', width: '100px', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[1, "desc"]],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋單號、廠商、科目或備註...",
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
    if (!dataTableTransactions) return;

    const rowsData = transactionsDatabase.map(item => {
        const categoryBadge = getCategoryBadge(item.category);
        const statusBadge = item.status === "RECONCILED"
            ? '<span class="badge bg-success"><i class="fa-solid fa-check me-1"></i>已核銷</span>'
            : item.status === "VOID"
            ? '<span class="badge bg-danger">已作廢</span>'
            : '<span class="badge bg-warning text-dark"><i class="fa-regular fa-clock me-1"></i>待平帳</span>';

        const isFundBadge = item.is_operating_fund === "Y"
            ? '<span class="badge bg-info bg-opacity-25 text-info border border-info">公款直付</span>'
            : '<span class="badge bg-secondary bg-opacity-25 text-muted">個人墊付</span>';

        const receiptBtn = item.receipt_url
            ? `<button class="btn btn-sm btn-neon-ghost py-0.5 px-2" onclick="previewVoucher('${item.trans_no}')"><i class="fa-solid fa-paperclip me-1"></i>檢視</button>`
            : '<span class="text-muted small">無憑證</span>';

        const actionBtns = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-neon-ghost py-1 px-2" onclick="editTransaction(${item.trans_id})" title="編輯"><i class="fa-solid fa-pen"></i></button>
                <button class="btn btn-sm btn-outline-warning py-1 px-2" onclick="deleteTransaction(${item.trans_id})" title="作廢"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `;

        return {
            trans_no: `<span class="mono-num fw-bold text-light">${item.trans_no}</span>`,
            trans_date: `<span class="mono-num text-muted small">${item.trans_date}</span>`,
            trans_type: `<span class="badge ${item.trans_type === 'EXPENSE' ? 'bg-danger bg-opacity-20 text-danger' : 'bg-success bg-opacity-20 text-success'}">${item.trans_type}</span>`,
            category: categoryBadge,
            description: `<div class="cell-wrap">${item.description}</div><small class="text-muted">${item.payee_name}</small>`,
            payer_name: `<strong class="${item.payer_partner_id === 'RAY' ? 'text-secondary' : item.payer_partner_id === 'JARVIS' ? 'text-accent' : 'text-info'}">${item.payer_name}</strong>`,
            amount: `<span class="mono-num">${item.currency} ${item.amount.toLocaleString()}</span>`,
            exchange_rate: `<span class="mono-num text-muted small">${item.exchange_rate}</span>`,
            amount_twd: `<strong class="mono-num text-success">NT$ ${item.amount_twd.toLocaleString()}</strong>`,
            is_operating_fund: isFundBadge,
            receipt: receiptBtn,
            status: statusBadge,
            actions: actionBtns
        };
    });

    dataTableTransactions.clear().rows.add(rowsData).draw();
    renderVoucherCards();
}

function getCategoryBadge(cat) {
    switch(cat) {
        case "VENUE_RENTAL": return '<span class="badge bg-primary bg-opacity-25 text-primary"><i class="fa-solid fa-building me-1"></i>會場租金</span>';
        case "MARKETING_PRINT": return '<span class="badge bg-pink bg-opacity-25 text-accent"><i class="fa-solid fa-print me-1"></i>宣傳印刷</span>';
        case "CLOUD_HOSTING": return '<span class="badge bg-info bg-opacity-25 text-info"><i class="fa-solid fa-server me-1"></i>雲端軟體</span>';
        case "TRAVEL_SUBSIDY": return '<span class="badge bg-warning bg-opacity-25 text-warning"><i class="fa-solid fa-plane me-1"></i>差旅補貼</span>';
        case "EVENT_COST": return '<span class="badge bg-success bg-opacity-25 text-success"><i class="fa-solid fa-users me-1"></i>活動講座</span>';
        default: return '<span class="badge bg-secondary bg-opacity-25 text-light">其他營運</span>';
    }
}

/**
 * =========================================================================
 * 5. 渲染單據憑證卡片視圖 (Cards View)
 * =========================================================================
 */
function renderVoucherCards() {
    const container = $("#voucherCardsGrid");
    container.empty();

    transactionsDatabase.forEach(item => {
        const card = `
            <div class="col-12 col-md-6 col-xl-3">
                <div class="voucher-card h-100 d-flex flex-column justify-content-between">
                    <div>
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <span class="badge bg-dark border border-purple-subtle mono-num text-muted small">${item.trans_no}</span>
                            <span class="badge ${item.status === 'RECONCILED' ? 'bg-success' : 'bg-warning text-dark'} small">${item.status}</span>
                        </div>
                        <h6 class="text-light fw-bold mb-1 text-truncate" title="${item.description}">${item.description}</h6>
                        <div class="small text-muted mb-2"><i class="fa-solid fa-store me-1"></i>${item.payee_name}</div>
                    </div>
                    <div>
                        <div class="p-2 rounded mb-2" style="background: rgba(0,0,0,0.3);">
                            <div class="d-flex justify-content-between small text-muted">
                                <span>原幣：${item.currency} ${item.amount.toLocaleString()}</span>
                                <span class="text-success fw-bold mono-num">NT$ ${item.amount_twd.toLocaleString()}</span>
                            </div>
                        </div>
                        <div class="d-flex justify-content-between align-items-center pt-1 border-top border-secondary border-opacity-15">
                            <span class="small text-muted"><i class="fa-solid fa-user me-1"></i>${item.payer_name}</span>
                            <button class="btn btn-xs btn-neon-ghost py-0.5 px-2" onclick="previewVoucher('${item.trans_no}')">
                                <i class="fa-solid fa-magnifying-glass me-1"></i>審驗憑證
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        container.append(card);
    });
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

    // 視圖切換：流水審計表 ⇄ 憑證卡片視圖
    $("#btnViewLedger").on("click", function() {
        $(this).addClass("active");
        $("#btnViewCards").removeClass("active");
        $("#viewLedgerContainer").removeClass("d-none");
        $("#viewCardsContainer").addClass("d-none");
        if (dataTableTransactions) dataTableTransactions.columns.adjust().responsive.recalc();
    });

    $("#btnViewCards").on("click", function() {
        $(this).addClass("active");
        $("#btnViewLedger").removeClass("active");
        $("#viewCardsContainer").removeClass("d-none");
        $("#viewLedgerContainer").addClass("d-none");
    });

    // 科目快篩膠囊
    $("#categoryFilterPills .glass-pill").on("click", function() {
        $("#categoryFilterPills .glass-pill").removeClass("active");
        $(this).addClass("active");
        const cat = $(this).data("category");
        if (cat === "ALL") {
            dataTableTransactions.column(3).search("").draw();
        } else {
            dataTableTransactions.column(3).search(cat).draw();
        }
    });

    // 幣別與匯率自動換算聯動
    $("#formAmount, #formCurrency, #formExchangeRate").on("input change", function() {
        const currency = $("#formCurrency").val();
        let rate = parseFloat($("#formExchangeRate").val()) || 1.0;
        
        if (currency === "TWD") {
            rate = 1.0;
            $("#formExchangeRate").val("1.0000");
        } else if (currency === "MYR" && rate === 1.0) {
            rate = 7.15;
            $("#formExchangeRate").val("7.1500");
        } else if (currency === "USD" && rate === 1.0) {
            rate = 31.8;
            $("#formExchangeRate").val("31.8000");
        }

        const amount = parseFloat($("#formAmount").val()) || 0;
        const twd = Math.round(amount * rate);
        $("#formAmountTwd").val("NT$ " + twd.toLocaleString());
    });

    // 公款池切換連動
    $("#formIsOperatingFund").on("change", function() {
        if ($(this).is(":checked")) {
            $("#formPayerPartner").val("FUND_POOL");
            $("#formPaymentMethod").val("OPERATING_FUND");
        } else {
            $("#formPayerPartner").val("RAY");
            $("#formPaymentMethod").val("BANK_TRANSFER");
        }
    });

    // 提交新收支單據
    $("#btnSubmitTransaction").on("click", function() {
        const form = $("#formNewTransaction")[0];
        if (form.checkValidity()) {
            const transNo = $("#formTransNo").val();
            const transDate = $("#formTransDate").val();
            const transType = $("#formTransType").val();
            const category = $("#formCategory").val();
            const payeeName = $("#formPayeeName").val();
            const amount = parseFloat($("#formAmount").val()) || 0;
            const currency = $("#formCurrency").val();
            const exchangeRate = parseFloat($("#formExchangeRate").val()) || 1.0;
            const amountTwd = Math.round(amount * exchangeRate);
            const payerPartner = $("#formPayerPartner").val();
            const isFund = $("#formIsOperatingFund").is(":checked") ? "Y" : "N";
            const desc = $("#formDescription").val();
            const receiptUrl = $("#formReceiptUrl").val();

            const payerNameMap = {
                RAY: "Ray 翁榮祥",
                JARVIS: "Jarvis 林承志",
                FUND_POOL: "公款直付",
                OTHER: "其他夥伴"
            };

            const newTx = {
                trans_id: transactionsDatabase.length + 1,
                trans_no: transNo,
                trans_date: transDate,
                trans_type: transType,
                category: category,
                amount: amount,
                currency: currency,
                exchange_rate: exchangeRate,
                amount_twd: amountTwd,
                payer_partner_id: payerPartner === "FUND_POOL" ? null : payerPartner,
                payer_name: payerNameMap[payerPartner] || "其他",
                payee_name: payeeName,
                payment_method: $("#formPaymentMethod").val(),
                is_operating_fund: isFund,
                recon_id: null,
                receipt_url: receiptUrl || "receipt_pending.pdf",
                description: desc,
                status: isFund === "Y" ? "RECONCILED" : "PENDING",
                created_at: new Date().toISOString().replace('T', ' ').slice(0, 16)
            };

            transactionsDatabase.unshift(newTx);
            const updatedStats = calculateStatistics();
            initCharts(updatedStats);
            reloadDataTable();

            bootstrap.Modal.getInstance($("#modalNewTransaction")[0]).hide();
            form.reset();
            AppDialog.alert(`單據「${transNo}」已成功登錄！\n折合台幣：NT$ ${amountTwd.toLocaleString()}`);
        } else {
            form.reportValidity();
        }
    });

    // Google 試算表 GViz / PapaParse 同步
    $("#btnSyncGoogleSheets").on("click", function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...');
        setTimeout(() => {
            btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>試算表已同步');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫'), 2000);
        }, 1200);
    });

    // 批次核銷
    $("#btnBatchReconcile").on("click", function() {
        AppDialog.confirm("確認將當前所有 PENDING (待平帳) 單據標記為與 8/20 對帳單核銷？", function () {
            transactionsDatabase.forEach(t => {
                if (t.status === "PENDING") {
                    t.status = "RECONCILED";
                    t.recon_id = "REC-2026-08";
                }
            });
            const updatedStats = calculateStatistics();
            initCharts(updatedStats);
            reloadDataTable();
            AppToast.info("所有待平帳單據已全數完成勾稽核銷！");
        });
    });
});

// 憑證燈箱預覽
function previewVoucher(transNo) {
    const item = transactionsDatabase.find(t => t.trans_no === transNo);
    if (item) {
        $("#previewTransNo").text(item.trans_no);
        $("#previewDesc").text(item.description);
        $("#previewAmount").text(`NT$ ${item.amount_twd.toLocaleString()} (${item.currency} ${item.amount.toLocaleString()})`);
        $("#previewPayer").text(item.payer_name);
        $("#previewStatus").text(item.status);
        const modal = new bootstrap.Modal(document.getElementById("modalReceiptPreview"));
        modal.show();
    }
}

function editTransaction(transId) {
    AppToast.info(`進入單據 ID [${transId}] 編輯流程...`);
}

function deleteTransaction(transId) {
    AppDialog.confirm(`確定作廢此筆收支單據 (ID：${transId})？`, function () {
        const target = transactionsDatabase.find(t => t.trans_id === transId);
        if (target) {
            target.status = "VOID";
            const updatedStats = calculateStatistics();
            initCharts(updatedStats);
            reloadDataTable();
        }
    });
}

function exportTransactionsCsv() {
    AppToast.info("正在生成 fin_transactions 收支明細 CSV 審計匯出檔...");
}

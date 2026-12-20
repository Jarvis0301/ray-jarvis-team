// hub/js/fin-funds.js
/**
 * =========================================================================
 * 1. 欄位解耦對映字典 (Anti-Corruption Decoupling Layer - sys_api_configs)
 * 隔離 Google 試算表原始中文標頭與前端業務邏輯欄位名
 * =========================================================================
 */
const FUNDS_DECOUPLING_MAP = {
    fundLogNo: ["公款異動單號", "異動單號", "流水號", "fund_log_no"],
    transId: ["收支流水號", "關聯單號", "trans_id"],
    reconId: ["對帳單號", "月度對帳ID", "recon_id"],
    changeType: ["異動類型", "類型", "change_type"],
    amount: ["變動金額", "異動金額", "amount"],
    balanceAfter: ["結餘金額", "異動後結餘", "balance_after"],
    operatorPartnerId: ["經辦人", "主管ID", "operator_partner_id"],
    purposeDesc: ["事由說明", "提支用途", "purpose_desc"],
    bankAccountInfo: ["專戶資訊", "銀行帳號", "bank_account_info"],
    notes: ["備註", "簽呈備註", "notes"],
    createdAt: ["建立時間", "日期", "created_at"]
};

function resolveFundRow(rawRow, mapping) {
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
 * 2. 生產級公款主檔資料庫 (對應 Schema 603 fin_operating_funds 規格)
 * =========================================================================
 */
let fundsDatabase = [
    {
        fund_id: 1,
        fund_log_no: "OF-202608-001",
        trans_id: 5,
        trans_no: "TX-20260801-005",
        recon_id: null,
        change_type: "EXPENSE_WITHDRAWAL",
        amount: -25800,
        balance_after: 285400,
        operator_partner_id: "RAY",
        operator_name: "Ray 翁榮祥",
        purpose_desc: "台中世貿中心商務會議廳 Q3 長期包場租金公費直付",
        bank_account_info: "國泰世華專戶 (8821)",
        notes: "雙領袖 7/28 簽呈核准通過",
        created_at: "2026-08-01 09:15"
    },
    {
        fund_id: 2,
        fund_log_no: "OF-202607-002",
        trans_id: null,
        recon_id: "REC-2026-07",
        change_type: "MONTHLY_RESERVE",
        amount: 24000,
        balance_after: 311200,
        operator_partner_id: "SYSTEM",
        operator_name: "SYSTEM (自動對帳)",
        purpose_desc: "2026 年 7 月份團隊利潤 5% 公積金常態提撥入庫",
        bank_account_info: "國泰世華專戶 (8821)",
        notes: "7/20 月度對帳單清算自動撥入",
        created_at: "2026-07-20 23:59"
    },
    {
        fund_id: 3,
        fund_log_no: "OF-202607-003",
        trans_id: null,
        recon_id: null,
        change_type: "FOUNDER_INJECTION",
        amount: 50000,
        balance_after: 287200,
        operator_partner_id: "JARVIS",
        operator_name: "Jarvis 林承志",
        purpose_desc: "創始人特別注資：大馬吉隆坡拓點專案種子基金",
        bank_account_info: "國泰世華專戶 (8821)",
        notes: "個人資金特別挹注公共池",
        created_at: "2026-07-15 11:30"
    },
    {
        fund_id: 4,
        fund_log_no: "OF-202607-004",
        trans_id: null,
        recon_id: null,
        change_type: "FOUNDER_INJECTION",
        amount: 50000,
        balance_after: 237200,
        operator_partner_id: "RAY",
        operator_name: "Ray 翁榮祥",
        purpose_desc: "創始人特別注資：全台戰略例會會場保證金專款",
        bank_account_info: "國泰世華專戶 (8821)",
        notes: "個人資金特別挹注公共池",
        created_at: "2026-07-15 11:00"
    },
    {
        fund_id: 5,
        fund_log_no: "OF-202606-005",
        trans_id: null,
        recon_id: "REC-2026-06",
        change_type: "MONTHLY_RESERVE",
        amount: 18000,
        balance_after: 187200,
        operator_partner_id: "SYSTEM",
        operator_name: "SYSTEM (自動對帳)",
        purpose_desc: "2026 年 6 月份團隊利潤 5% 公積金常態提撥入庫",
        bank_account_info: "國泰世華專戶 (8821)",
        notes: "6/20 月度對帳單清算撥入",
        created_at: "2026-06-20 23:59"
    },
    {
        fund_id: 6,
        fund_log_no: "OF-202606-006",
        trans_id: null,
        recon_id: null,
        change_type: "INTEREST_INCOME",
        amount: 150,
        balance_after: 169200,
        operator_partner_id: "SYSTEM",
        operator_name: "SYSTEM",
        purpose_desc: "國泰世華銀行專戶上半年度活存利息收益",
        bank_account_info: "國泰世華專戶 (8821)",
        notes: "銀行自動結息",
        created_at: "2026-06-21 00:00"
    }
];

let dataTableOperatingFunds = null;
let allocationChartInstance = null;

/**
 * =========================================================================
 * 3. 核心統計與圖表引擎
 * =========================================================================
 */
function calculateFundMetrics() {
    let currentBalance = fundsDatabase.length > 0 ? fundsDatabase[0].balance_after : 0;
    let periodInflow = 0;
    let periodOutflow = 0;
    let founderInflow = 0;

    fundsDatabase.forEach(item => {
        if (item.change_type === "EXPENSE_WITHDRAWAL") {
            periodOutflow += Math.abs(item.amount);
        } else {
            periodInflow += item.amount;
            if (item.change_type === "FOUNDER_INJECTION") {
                founderInflow += item.amount;
            }
        }
    });

    const safeThreshold = 150000;
    const defenseRatio = ((currentBalance / safeThreshold) * 100).toFixed(1);

    // 更新 UI
    $("#statCurrentBalance").text("NT$ " + currentBalance.toLocaleString());
    $("#statDefenseRatio").text(defenseRatio + "%");
    $("#statPeriodInflow").text("+NT$ " + periodInflow.toLocaleString());
    $("#statPeriodOutflow").text("-NT$ " + periodOutflow.toLocaleString());
    $("#statFounderInflow").text("NT$ " + founderInflow.toLocaleString());
    $("#tableFundsCount").text(`共 ${fundsDatabase.length} 筆異動日誌`);

    // 動態調整進度條長度
    const fillWidth = Math.min(Math.max((currentBalance / 350000) * 100, 15), 100);
    $("#fillProgressBar").css("width", fillWidth + "%");

    return { currentBalance, periodInflow, periodOutflow, founderInflow };
}

function initAllocationChart(balance) {
    if (typeof AppChart === "undefined") return;

    // 依據總結餘按比例動態分配
    const venueFund = Math.round(balance * 0.40);
    const myFund = Math.round(balance * 0.25);
    const galaFund = Math.round(balance * 0.20);
    const emergencyFund = Math.round(balance * 0.15);

    const cfg = AppChart.createDoughnut({
        labels: ["會場包場 (40%)", "大馬拓點 (25%)", "年會品牌 (20%)", "應急備用 (15%)"],
        data: [venueFund, myFund, galaFund, emergencyFund],
        colors: [
            "rgba(139, 92, 246, 0.85)",
            "rgba(6, 182, 212, 0.85)",
            "rgba(236, 72, 153, 0.85)",
            "rgba(16, 185, 129, 0.85)"
        ],
        unit: "NT$"
    });
    cfg.options.plugins.legend.position = "right";
    allocationChartInstance = AppChart.render("chartFundAllocationDoughnut", cfg);
}

/**
 * =========================================================================
 * 4. 初始化 DataTable.js 表格
 * =========================================================================
 */
function initFundsDataTable() {
    dataTableOperatingFunds = $("#tableOperatingFunds").DataTable({
        data: [],
        autoWidth: false,
        columns: [
            { data: 'fund_log_no', width: '130px' },
            { data: 'created_at', width: '115px' },
            { data: 'change_type', width: '115px' },
            { data: 'amount', width: '120px' },
            { data: 'balance_after', width: '125px' },
            { data: 'operator_name', width: '110px' },
            { data: 'purpose_desc', width: '240px' },
            { data: 'trans_no', width: '120px' },
            { data: 'recon_id', width: '110px' },
            { data: 'bank_account_info', width: '135px' },
            { data: 'actions', width: '80px', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[1, "desc"]],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋單號、事由、經辦人或專戶...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆",
            paginate: {
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        }
    });

    reloadFundsDataTable();
}

function reloadFundsDataTable() {
    if (!dataTableOperatingFunds) return;

    const rowsData = fundsDatabase.map(item => {
        const typeBadge = getChangeTypeBadge(item.change_type);
        const amountFormatted = item.amount >= 0
            ? `<strong class="mono-num text-success">+NT$ ${item.amount.toLocaleString()}</strong>`
            : `<strong class="mono-num text-danger">-NT$ ${Math.abs(item.amount).toLocaleString()}</strong>`;

        const transLink = item.trans_no
            ? `<a href="fin-cashflow.html" class="badge bg-dark border border-purple-subtle text-light mono-num text-decoration-none" title="前往 H62000 收支明細"><i class="fa-solid fa-arrow-up-right-from-square me-1"></i>${item.trans_no}</a>`
            : '<span class="text-muted small">無關聯</span>';

        const reconLink = item.recon_id
            ? `<span class="badge bg-primary bg-opacity-20 text-primary mono-num">${item.recon_id}</span>`
            : '<span class="text-muted small">-</span>';

        const operatorColor = item.operator_partner_id === "RAY" ? "text-secondary" : item.operator_partner_id === "JARVIS" ? "text-accent" : "text-info";

        const actionBtns = `
            <button class="btn btn-xs btn-neon-ghost py-0.5 px-2" onclick="viewFundDetail('${item.fund_log_no}')" title="查看簽呈明細">
                <i class="fa-solid fa-circle-info"></i>
            </button>
        `;

        return {
            fund_log_no: `<span class="mono-num fw-bold text-light">${item.fund_log_no}</span>`,
            created_at: `<span class="mono-num text-muted small">${item.created_at}</span>`,
            change_type: typeBadge,
            amount: amountFormatted,
            balance_after: `<strong class="mono-num text-light">NT$ ${item.balance_after.toLocaleString()}</strong>`,
            operator_name: `<strong class="${operatorColor}">${item.operator_name}</strong>`,
            purpose_desc: `<div class="cell-wrap">${item.purpose_desc}</div>`,
            trans_no: transLink,
            recon_id: reconLink,
            bank_account_info: `<small class="text-muted">${item.bank_account_info}</small>`,
            actions: actionBtns
        };
    });

    dataTableOperatingFunds.clear().rows.add(rowsData).draw();
}

function getChangeTypeBadge(type) {
    switch(type) {
        case "MONTHLY_RESERVE":
            return '<span class="badge bg-success bg-opacity-25 text-success"><i class="fa-solid fa-piggy-bank me-1"></i>利潤提撥</span>';
        case "EXPENSE_WITHDRAWAL":
            return '<span class="badge bg-danger bg-opacity-25 text-danger"><i class="fa-solid fa-money-bill-transfer me-1"></i>公款核銷</span>';
        case "FOUNDER_INJECTION":
            return '<span class="badge bg-warning bg-opacity-25 text-warning"><i class="fa-solid fa-crown me-1"></i>領袖注資</span>';
        case "INTEREST_INCOME":
            return '<span class="badge bg-info bg-opacity-25 text-info"><i class="fa-solid fa-percent me-1"></i>利息收益</span>';
        case "ADJUSTMENT":
            return '<span class="badge bg-secondary bg-opacity-25 text-light"><i class="fa-solid fa-scale-balanced me-1"></i>盤點調帳</span>';
        default:
            return '<span class="badge bg-dark text-muted">其他異動</span>';
    }
}

/**
 * =========================================================================
 * 5. 事件監聽器與業務互動
 * =========================================================================
 */
window.addEventListener('AppReady', function () {
    const metrics = calculateFundMetrics();
    initAllocationChart(metrics.currentBalance);
    initFundsDataTable();

    // 快篩膠囊
    $("#changeTypeFilterPills .glass-pill").on("click", function() {
        $("#changeTypeFilterPills .glass-pill").removeClass("active");
        $(this).addClass("active");
        const type = $(this).data("type");
        if (type === "ALL") {
            dataTableOperatingFunds.column(2).search("").draw();
        } else {
            dataTableOperatingFunds.column(2).search(type).draw();
        }
    });

    // 試算器聯動計算
    $("#calcNetProfit, #calcReservePercent").on("input change", function() {
        const profit = parseFloat($("#calcNetProfit").val()) || 0;
        const percent = parseFloat($("#calcReservePercent").val()) || 0.05;
        const reserve = Math.round(profit * percent);
        const current = fundsDatabase.length > 0 ? fundsDatabase[0].balance_after : 0;
        
        $("#calcResultAmount").text("NT$ " + reserve.toLocaleString());
        $("#calcEstimatedBalance").text("NT$ " + (current + reserve).toLocaleString());
    });

    // 試算器結果帶入異動表單
    $("#btnApplyReserveCalculation").on("click", function() {
        const profit = parseFloat($("#calcNetProfit").val()) || 0;
        const percent = parseFloat($("#calcReservePercent").val()) || 0.05;
        const reserve = Math.round(profit * percent);

        $("#formChangeType").val("MONTHLY_RESERVE");
        $("#formFundAmount").val(reserve);
        $("#formPurposeDesc").val(`2026 年 8 月份團隊淨利 NT$ ${profit.toLocaleString()} 之 ${(percent*100).toFixed(0)}% 公積金提撥`);
        $("#formOperatorPartner").val("SYSTEM");
        $("#formFundReconId").val("REC-2026-08");

        bootstrap.Modal.getInstance($("#modalReserveCalculator")[0]).hide();
        const newLogModal = new bootstrap.Modal(document.getElementById("modalNewFundLog"));
        newLogModal.show();
    });

    // 提交新公款異動單據
    $("#btnSubmitFundLog").on("click", function() {
        const form = $("#formNewFundLog")[0];
        if (form.checkValidity()) {
            const logNo = $("#formFundLogNo").val();
            const date = $("#formFundDate").val();
            const type = $("#formChangeType").val();
            const amount = parseFloat($("#formFundAmount").val()) || 0;
            const operator = $("#formOperatorPartner").val();
            const transNo = $("#formFundTransNo").val();
            const reconId = $("#formFundReconId").val();
            const desc = $("#formPurposeDesc").val();
            const bankAccount = $("#formBankAccount").val();
            const notes = $("#formNotes").val();

            const operatorMap = {
                RAY: "Ray 翁榮祥",
                JARVIS: "Jarvis 林承志",
                SYSTEM: "SYSTEM (自動對帳)"
            };

            const prevBalance = fundsDatabase.length > 0 ? fundsDatabase[0].balance_after : 0;
            const newBalance = prevBalance + amount;

            const newEntry = {
                fund_id: fundsDatabase.length + 1,
                fund_log_no: logNo,
                trans_id: null,
                trans_no: transNo || null,
                recon_id: reconId || null,
                change_type: type,
                amount: amount,
                balance_after: newBalance,
                operator_partner_id: operator,
                operator_name: operatorMap[operator] || "經辦主管",
                purpose_desc: desc,
                bank_account_info: bankAccount,
                notes: notes || "無特殊備註",
                created_at: `${date} ${new Date().toTimeString().slice(0, 5)}`
            };

            fundsDatabase.unshift(newEntry);
            const updated = calculateFundMetrics();
            initAllocationChart(updated.currentBalance);
            reloadFundsDataTable();

            bootstrap.Modal.getInstance($("#modalNewFundLog")[0]).hide();
            form.reset();
            AppDialog.alert(`公款異動單「${logNo}」已成功寫入！\n異動後最新結餘：NT$ ${newBalance.toLocaleString()}`);
        } else {
            form.reportValidity();
        }
    });

    // Google 試算表同步
    $("#btnSyncFundsSheet").on("click", function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步資料庫中...');
        setTimeout(() => {
            btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>試算表已同步');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫'), 2000);
        }, 1200);
    });
});

function viewFundDetail(logNo) {
    const item = fundsDatabase.find(f => f.fund_log_no === logNo);
    if (item) {
        AppDialog.alert(`【公款異動詳情】\n單號：${item.fund_log_no}\n類型：${item.change_type}\n金額：NT$ ${item.amount.toLocaleString()}\n結餘：NT$ ${item.balance_after.toLocaleString()}\n事由：${item.purpose_desc}\n經辦：${item.operator_name}\n備註：${item.notes}`);
    }
}

function exportFundsCsv() {
    AppToast.info("正在生成 fin_operating_funds 公共儲備基金 CSV 審計匯出檔...");
}

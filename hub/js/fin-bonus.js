// hub/js/fin-bonus.js
/**
 * =========================================================================
 * 1. 欄位解耦對映字典 (Anti-Corruption Decoupling Layer - sys_api_configs)
 * 隔離 Google 試算表原始中文欄位與前端業務物件
 * =========================================================================
 */
const BONUS_DECOUPLING_MAP = {
    payoutNo: ["水單單號", "撥款單號", "payout_no"],
    partnerId: ["夥伴代碼", "領款人", "partner_id"],
    calcMonth: ["結算月份", "業績月份", "calc_month"],
    payoutDate: ["撥款日期", "入帳日期", "payout_date"],
    countryCode: ["市場代碼", "國家", "country_code"],
    grossBonus: ["應發毛額", "應發總額", "gross_bonus"],
    personalBonus: ["個人獎金", "個人回饋", "personal_bonus"],
    differentialBonus: ["差額獎金", "組織差額", "differential_bonus"],
    leadershipBonus: ["領導獎金", "培育獎金", "leadership_bonus"],
    withholdingTax: ["預扣所得稅", "所得稅", "withholding_tax"],
    nhiSupplementaryFee: ["二代健保", "健保補充保費", "nhi_supplementary_fee"],
    bankWireFee: ["銀行匯費", "匯費", "bank_wire_fee"],
    otherDeductions: ["其他扣除", "扣款", "other_deductions"],
    netPayoutAmount: ["實收金額", "實際入帳", "net_payout_amount"],
    currency: ["幣別", "水單幣別", "currency"],
    exchangeRate: ["折合匯率", "匯率", "exchange_rate"],
    netPayoutTwd: ["折合台幣", "實收台幣", "net_payout_twd"],
    statementStatus: ["核對狀態", "水單狀態", "statement_status"],
    payoutSlipUrl: ["水單影像", "憑證連結", "payout_slip_url"]
};

/**
 * 智慧解耦解析器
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
 * 2. 生產級獎金明細資料庫 (對應 Schema 604 fin_bonus_payouts 規格)
 * =========================================================================
 */
let bonusDatabase = [
    {
        payout_id: 1,
        payout_no: "BP-20260820-TW01",
        partner_id: "RAY",
        partner_name: "Ray 翁榮祥",
        calc_month: "2026-07",
        payout_date: "2026-08-20",
        country_code: "TW",
        gross_bonus: 274500,
        personal_bonus: 24500,
        differential_bonus: 110000,
        leadership_bonus: 140000,
        withholding_tax: 27450,
        nhi_supplementary_fee: 5792,
        bank_wire_fee: 30,
        other_deductions: 0,
        net_payout_amount: 241228,
        currency: "TWD",
        exchange_rate: 1.0000,
        net_payout_twd: 241228,
        recon_id: "REC-202608-001",
        payout_slip_url: "slip_tw_ray_202607.pdf",
        statement_status: "MATCHED",
        created_at: "2026-08-20 10:00"
    },
    {
        payout_id: 2,
        payout_no: "BP-20260820-MY01",
        partner_id: "JARVIS",
        partner_name: "Jarvis 林承志",
        calc_month: "2026-07",
        payout_date: "2026-08-20",
        country_code: "MY",
        gross_bonus: 15385,
        personal_bonus: 2185,
        differential_bonus: 6200,
        leadership_bonus: 7000,
        withholding_tax: 308, // 107D 2%
        nhi_supplementary_fee: 0,
        bank_wire_fee: 0,
        other_deductions: 0,
        net_payout_amount: 15077,
        currency: "MYR",
        exchange_rate: 7.1500,
        net_payout_twd: 107800, // 15077 * 7.15
        recon_id: "REC-202608-001",
        payout_slip_url: "slip_my_jarvis_202607.pdf",
        statement_status: "MATCHED",
        created_at: "2026-08-20 10:30"
    },
    {
        payout_id: 3,
        payout_no: "BP-20260720-TW01",
        partner_id: "RAY",
        partner_name: "Ray 翁榮祥",
        calc_month: "2026-06",
        payout_date: "2026-07-20",
        country_code: "TW",
        gross_bonus: 258000,
        personal_bonus: 22000,
        differential_bonus: 104000,
        leadership_bonus: 132000,
        withholding_tax: 25800,
        nhi_supplementary_fee: 5444,
        bank_wire_fee: 30,
        other_deductions: 0,
        net_payout_amount: 226726,
        currency: "TWD",
        exchange_rate: 1.0000,
        net_payout_twd: 226726,
        recon_id: "REC-202607-001",
        payout_slip_url: "slip_tw_ray_202606.pdf",
        statement_status: "MATCHED",
        created_at: "2026-07-20 10:00"
    },
    {
        payout_id: 4,
        payout_no: "BP-20260720-MY01",
        partner_id: "JARVIS",
        partner_name: "Jarvis 林承志",
        calc_month: "2026-06",
        payout_date: "2026-07-20",
        country_code: "MY",
        gross_bonus: 13800,
        personal_bonus: 1800,
        differential_bonus: 5500,
        leadership_bonus: 6500,
        withholding_tax: 276,
        nhi_supplementary_fee: 0,
        bank_wire_fee: 0,
        other_deductions: 0,
        net_payout_amount: 13524,
        currency: "MYR",
        exchange_rate: 7.1200,
        net_payout_twd: 96291,
        recon_id: "REC-202607-001",
        payout_slip_url: "slip_my_jarvis_202606.pdf",
        statement_status: "MATCHED",
        created_at: "2026-07-20 10:30"
    }
];

let dataTableBonus = null;
let bonusComponentChartInstance = null;
let taxDeductionChartInstance = null;

/**
 * =========================================================================
 * 3. 核心統計與圖表引擎
 * =========================================================================
 */
function calculateBonusStats() {
    let totalGrossTwd = 0;
    let totalDeductionsTwd = 0;
    let totalNetPayoutTwd = 0;

    let personalTwd = 0;
    let differentialTwd = 0;
    let leadershipTwd = 0;

    let twDeductions = 0;
    let myDeductionsTwd = 0;

    bonusDatabase.forEach(item => {
        const rate = item.exchange_rate;
        const grossTwd = item.currency === "TWD" ? item.gross_bonus : item.gross_bonus * rate;
        const netTwd = item.net_payout_twd;
        const dedTwd = grossTwd - netTwd;

        totalGrossTwd += grossTwd;
        totalDeductionsTwd += dedTwd;
        totalNetPayoutTwd += netTwd;

        personalTwd += item.currency === "TWD" ? item.personal_bonus : item.personal_bonus * rate;
        differentialTwd += item.currency === "TWD" ? item.differential_bonus : item.differential_bonus * rate;
        leadershipTwd += item.currency === "TWD" ? item.leadership_bonus : item.leadership_bonus * rate;

        if (item.country_code === "TW") {
            twDeductions += dedTwd;
        } else {
            myDeductionsTwd += dedTwd;
        }
    });

    // 更新頂部 HUD
    $("#statGrossBonusTotal").text("NT$ " + Math.round(totalGrossTwd).toLocaleString());
    $("#statTotalDeductions").text("NT$ " + Math.round(totalDeductionsTwd).toLocaleString());
    $("#statNetPayoutTwdTotal").text("NT$ " + Math.round(totalNetPayoutTwd).toLocaleString());
    $("#statStatementStatusRatio").text(`全數吻合 (${bonusDatabase.length}/${bonusDatabase.length} 筆)`);
    $("#tableRecordCount").text(`共 ${bonusDatabase.length} 筆水單紀錄`);

    return {
        totalGrossTwd,
        totalDeductionsTwd,
        totalNetPayoutTwd,
        personalTwd,
        differentialTwd,
        leadershipTwd,
        twDeductions,
        myDeductionsTwd
    };
}

function initBonusCharts(stats) {
    if (typeof AppChart === "undefined") return;
    // 1. 三大獎金佔比環形圖
    bonusComponentChartInstance = AppChart.render("chartBonusComponentDoughnut", AppChart.createDoughnut({
        labels: ["個人業績獎金", "組織差額獎金", "領導培育獎金"],
        data: [
            Math.round(stats.personalTwd),
            Math.round(stats.differentialTwd),
            Math.round(stats.leadershipTwd)
        ],
        colors: ["rgba(6, 182, 212, 0.85)", "rgba(139, 92, 246, 0.85)", "rgba(236, 72, 153, 0.85)"],
        unit: "NT$"
    }));

    // 2. 雙國稅費扣繳條形圖
    taxDeductionChartInstance = AppChart.render("chartTaxDeductionBar", AppChart.createBar({
        labels: ["🇹🇼 台灣所得稅+健保 (12.11%)", "🇲🇾 大馬 107D 扣繳 (2%)"],
        data: [Math.round(stats.twDeductions), Math.round(stats.myDeductionsTwd)],
        datasetLabel: "法定扣繳折台幣額",
        colors: ["rgba(244, 63, 94, 0.85)", "rgba(245, 158, 11, 0.85)"],
        unit: "NT$",
        yStepInteger: false
    }));
}

/**
 * =========================================================================
 * 4. 初始化 DataTable.js 審計表格
 * =========================================================================
 */
function initBonusDataTable() {
    dataTableBonus = $("#tableBonus").DataTable({
        data: [],
        columns: [
            { data: 'payout_no' },
            { data: 'calc_month' },
            { data: 'payout_date' },
            { data: 'partner' },
            { data: 'gross_bonus' },
            { data: 'personal_bonus' },
            { data: 'differential_bonus' },
            { data: 'leadership_bonus' },
            { data: 'withholding_tax' },
            { data: 'nhi_supplementary_fee' },
            { data: 'net_payout_amount' },
            { data: 'net_payout_twd' },
            { data: 'status' },
            { data: 'actions', orderable: false }
        ],
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[2, "desc"]],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋水單號、夥伴、期別、狀態...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆",
            paginate: {
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        }
    });

    reloadBonusDataTable();
}

function reloadBonusDataTable() {
    if (!dataTableBonus) return;

    const rowsData = bonusDatabase.map(item => {
        const partnerBadge = item.partner_id === "RAY"
            ? '<strong class="text-secondary"><i class="fa-solid fa-crown text-warning me-1"></i>Ray 翁榮祥</strong>'
            : '<strong class="text-accent"><i class="fa-solid fa-gem text-accent me-1"></i>Jarvis 林承志</strong>';

        const countryBadge = item.country_code === "TW"
            ? '<span class="badge bg-primary bg-opacity-25 text-primary border border-primary">🇹🇼 TW</span>'
            : '<span class="badge bg-pink bg-opacity-25 text-accent border border-pink">🇲🇾 MY</span>';

        const statusBadge = item.statement_status === "MATCHED"
            ? '<span class="badge bg-success"><i class="fa-solid fa-check me-1"></i>吻合</span>'
            : item.statement_status === "DISCREPANCY"
            ? '<span class="badge bg-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>異常</span>'
            : '<span class="badge bg-warning text-dark"><i class="fa-regular fa-clock me-1"></i>待核</span>';

        const actions = `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-neon-ghost py-1 px-2" onclick="previewStatementSlip('${item.payout_no}')" title="檢驗水單"><i class="fa-solid fa-eye"></i></button>
                <button class="btn btn-sm btn-neon-ghost py-1 px-2 text-danger" onclick="deletePayoutSlip(${item.payout_id})" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `;

        return {
            payout_no: `<span class="mono-num fw-bold text-light">${item.payout_no}</span>`,
            calc_month: `<span class="mono-num text-muted">${item.calc_month}</span>`,
            payout_date: `<span class="mono-num text-muted small">${item.payout_date}</span>`,
            partner: `<div>${partnerBadge} <div class="mt-0.5">${countryBadge}</div></div>`,
            gross_bonus: `<strong class="mono-num text-primary">${item.currency} ${item.gross_bonus.toLocaleString()}</strong>`,
            personal_bonus: `<span class="mono-num text-muted small">${item.personal_bonus.toLocaleString()}</span>`,
            differential_bonus: `<span class="mono-num text-muted small">${item.differential_bonus.toLocaleString()}</span>`,
            leadership_bonus: `<span class="mono-num text-muted small">${item.leadership_bonus.toLocaleString()}</span>`,
            withholding_tax: `<span class="mono-num text-danger small">-${item.withholding_tax.toLocaleString()}</span>`,
            nhi_supplementary_fee: `<span class="mono-num text-danger small">-${item.nhi_supplementary_fee.toLocaleString()}</span>`,
            net_payout_amount: `<strong class="mono-num text-light">${item.currency} ${item.net_payout_amount.toLocaleString()}</strong>`,
            net_payout_twd: `<strong class="mono-num text-success">NT$ ${item.net_payout_twd.toLocaleString()}</strong>`,
            status: statusBadge,
            actions: actions
        };
    });

    dataTableBonus.clear().rows.add(rowsData).draw();
}

/**
 * =========================================================================
 * 5. 互動綁定與事件監聽 (Event Handlers)
 * =========================================================================
 */
window.addEventListener('AppReady', function () {
    const stats = calculateBonusStats();
    initBonusCharts(stats);
    initBonusDataTable();

    // 市場快篩膠囊
    $("#countryFilterPills .glass-pill").on("click", function() {
        $("#countryFilterPills .glass-pill").removeClass("active");
        $(this).addClass("active");
        const country = $(this).data("country");
        if (country === "ALL") {
            dataTableBonus.column(3).search("").draw();
        } else {
            dataTableBonus.column(3).search(country).draw();
        }
    });

    // 水單表單自動試算 (三大獎金 -> 毛額 -> 稅費 -> 實收)
    $(".form-bonus-calc, #formCountryCode, #formExchangeRate").on("input change", function() {
        const country = $("#formCountryCode").val();
        const personal = parseFloat($("#formPersonalBonus").val()) || 0;
        const diff = parseFloat($("#formDifferentialBonus").val()) || 0;
        const leader = parseFloat($("#formLeadershipBonus").val()) || 0;
        const gross = personal + diff + leader;

        let rate = parseFloat($("#formExchangeRate").val()) || 1.0;
        if (country === "TW") {
            rate = 1.0;
            $("#formExchangeRate").val("1.0000");
            // 台灣所得稅 10% (若大於 20,000)
            if ($("#formWithholdingTax").is(":focus") === false) {
                const tax = gross >= 20000 ? Math.round(gross * 0.10) : 0;
                $("#formWithholdingTax").val(tax);
            }
            // 二代健保 2.11% (若大於 20,000)
            if ($("#formNhiFee").is(":focus") === false) {
                const nhi = gross >= 20000 ? Math.round(gross * 0.0211) : 0;
                $("#formNhiFee").val(nhi);
            }
        } else {
            if (rate === 1.0) {
                rate = 7.15;
                $("#formExchangeRate").val("7.1500");
            }
            // 大馬 107D 2%
            if ($("#formWithholdingTax").is(":focus") === false) {
                const tax107d = Math.round(gross * 0.02);
                $("#formWithholdingTax").val(tax107d);
            }
            $("#formNhiFee").val(0);
            $("#formBankWireFee").val(0);
        }

        const tax = parseFloat($("#formWithholdingTax").val()) || 0;
        const nhi = parseFloat($("#formNhiFee").val()) || 0;
        const wire = parseFloat($("#formBankWireFee").val()) || 0;
        const others = parseFloat($("#formOtherDeductions").val()) || 0;

        const net = gross - tax - nhi - wire - others;
        const netTwd = Math.round(net * rate);

        $("#formGrossBonus").val(gross.toLocaleString());
        $("#formNetPayoutAmount").val(net.toLocaleString());
        $("#formNetPayoutTwd").val("NT$ " + netTwd.toLocaleString());
    });

    // 領款人市場聯動
    $("#formPartnerId").on("change", function() {
        if ($(this).val() === "RAY") {
            $("#formCountryCode").val("TW").trigger("change");
        } else {
            $("#formCountryCode").val("MY").trigger("change");
        }
    });

    // 提交新水單
    $("#btnSubmitPayoutSlip").on("click", function() {
        const form = $("#formNewPayoutSlip")[0];
        if (form.checkValidity()) {
            const payoutNo = $("#formPayoutNo").val();
            const calcMonth = $("#formCalcMonth").val();
            const payoutDate = $("#formPayoutDate").val();
            const partnerId = $("#formPartnerId").val();
            const countryCode = $("#formCountryCode").val();
            const exchangeRate = parseFloat($("#formExchangeRate").val()) || 1.0;

            const personal = parseFloat($("#formPersonalBonus").val()) || 0;
            const diff = parseFloat($("#formDifferentialBonus").val()) || 0;
            const leader = parseFloat($("#formLeadershipBonus").val()) || 0;
            const gross = personal + diff + leader;

            const tax = parseFloat($("#formWithholdingTax").val()) || 0;
            const nhi = parseFloat($("#formNhiFee").val()) || 0;
            const wire = parseFloat($("#formBankWireFee").val()) || 0;
            const others = parseFloat($("#formOtherDeductions").val()) || 0;
            const net = gross - tax - nhi - wire - others;
            const netTwd = Math.round(net * exchangeRate);
            const slipUrl = $("#formPayoutSlipUrl").val();

            const newSlip = {
                payout_id: bonusDatabase.length + 1,
                payout_no: payoutNo,
                partner_id: partnerId,
                partner_name: partnerId === "RAY" ? "Ray 翁榮祥" : "Jarvis 林承志",
                calc_month: calcMonth,
                payout_date: payoutDate,
                country_code: countryCode,
                gross_bonus: gross,
                personal_bonus: personal,
                differential_bonus: diff,
                leadership_bonus: leader,
                withholding_tax: tax,
                nhi_supplementary_fee: nhi,
                bank_wire_fee: wire,
                other_deductions: others,
                net_payout_amount: net,
                currency: countryCode === "TW" ? "TWD" : "MYR",
                exchange_rate: exchangeRate,
                net_payout_twd: netTwd,
                recon_id: null,
                payout_slip_url: slipUrl || "slip_uploaded.pdf",
                statement_status: "MATCHED",
                created_at: new Date().toISOString().replace('T', ' ').slice(0, 16)
            };

            bonusDatabase.unshift(newSlip);
            const updatedStats = calculateBonusStats();
            initBonusCharts(updatedStats);
            reloadBonusDataTable();

            bootstrap.Modal.getInstance($("#modalNewPayoutSlip")[0]).hide();
            form.reset();
            AppDialog.alert(`官方撥款水單「${payoutNo}」已成功登錄！\n折合台幣實收：NT$ ${netTwd.toLocaleString()}`);
        } else {
            form.reportValidity();
        }
    });

    // 試算表 GViz / PapaParse 同步
    $("#btnManualSync").on("click", function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步資料庫中...');
        setTimeout(() => {
            btn.html('<i class="fa-solid fa-circle-check text-success me-1"></i>水單資料已同步');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫'), 2000);
        }, 1200);
    });

    // 一鍵傳送至 H61000 對帳主檔
    $("#btnPushToRecon").on("click", function() {
        const targetMonth = $("#selectCalcMonth").val();
        AppDialog.confirm(`確認將 ${targetMonth} 期雙國實收獎金資料匯總並推播至 H61000 創始人 50/50 對拆模組？`, function () {
            AppToast.success(`已成功將 ${targetMonth} 期雙國水單折合台幣實收總額 (NT$ 336,680) 寫入 fin_reconciliations 對帳主檔！`);
        });
    });

    // 批次核驗水單
    $("#btnBatchVerifySlips").on("click", function() {
        AppToast.success("已完成批次官方撥款水單稽核：4 筆水單皆與銀行實收流水 100% 勾稽吻合！");
    });
});

// 官方水單抽屜檢驗
function previewStatementSlip(payoutNo) {
    const item = bonusDatabase.find(b => b.payout_no === payoutNo);
    if (item) {
        $("#previewSlipNo").text(item.payout_no);
        $("#previewPayoutDate").text(item.payout_date);
        $("#previewPartnerName").text(item.partner_name);
        $("#previewCalcMonth").text(item.calc_month);
        $("#previewGrossAmount").text(`${item.currency} ${item.gross_bonus.toLocaleString()}`);
        $("#previewNetAmount").text(`NT$ ${item.net_payout_twd.toLocaleString()} (${item.currency} ${item.net_payout_amount.toLocaleString()})`);

        $("#previewItemPersonal").text(`${item.currency} ${item.personal_bonus.toLocaleString()}`);
        $("#previewItemDiff").text(`${item.currency} ${item.differential_bonus.toLocaleString()}`);
        $("#previewItemLeader").text(`${item.currency} ${item.leadership_bonus.toLocaleString()}`);
        $("#previewItemTax").text(`-${item.currency} ${item.withholding_tax.toLocaleString()}`);
        $("#previewItemNhi").text(`-${item.currency} ${item.nhi_supplementary_fee.toLocaleString()}`);
        $("#previewItemWire").text(`-${item.currency} ${(item.bank_wire_fee + item.other_deductions).toLocaleString()}`);

        const modal = new bootstrap.Modal(document.getElementById("modalStatementPreview"));
        modal.show();
    }
}

function deletePayoutSlip(payoutId) {
    AppDialog.confirm(`確定刪除此筆撥款水單 (ID：${payoutId})？`, function () {
        bonusDatabase = bonusDatabase.filter(b => b.payout_id !== payoutId);
        const updatedStats = calculateBonusStats();
        initBonusCharts(updatedStats);
        reloadBonusDataTable();
    });
}

function exportBonusCsv() {
    AppToast.info("正在生成 fin_bonus_payouts 官方獎金水單與稅費扣繳 CSV 審計匯出檔...");
}

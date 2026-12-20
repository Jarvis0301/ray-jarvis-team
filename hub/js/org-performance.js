// hub/js/org-performance.js
// =================================================================
// 1. Google 試算表欄位防腐化映射字典 (Anti-Corruption Layer)
// =================================================================
const PerformanceFieldMap = {
    perf_id: ["紀錄ID", "PerfID", "ID", "編號"],
    partner_id: ["夥伴ID", "PartnerID", "成員編號"],
    partner_name: ["姓名", "夥伴姓名", "PartnerName", "名字"],
    member_no: ["葡眾會員編號", "會員號", "MemberNo"],
    current_rank: ["當前職級", "職級", "Rank"],
    personal_sv: ["個人SV", "當月個人業績", "PersonalSV"],
    group_sv: ["小組SV", "當月小組業績", "GroupSV"],
    total_org_sv: ["整組總SV", "總業績", "TotalOrgSV"],
    sv_loan_in: ["借入SV", "代墊點數", "LoanInSV"],
    sv_loan_out: ["借出SV", "LoanOutSV"],
    is_qualified: ["合格經理", "是否合格", "IsQualified"],
    perf_month: ["業績月份", "Month", "月份"]
};

// 模擬測試資料庫（實務對齊 Google 試算表 org_monthly_perfs 表 403）
let performanceDatabase = [
    {
        perf_id: "PF-202608-01",
        partner_id: "P001",
        partner_name: "翁榮祥 (Ray)",
        member_no: "TW009812",
        current_rank: "珍珠",
        personal_sv: 320,
        group_sv: 14800,
        total_org_sv: 184520,
        sv_loan_in: 0,
        sv_loan_out: 3200,
        is_qualified: true,
        perf_month: "2026-08"
    },
    {
        perf_id: "PF-202608-02",
        partner_id: "P002",
        partner_name: "林佳蓉",
        member_no: "TW014523",
        current_rank: "經理",
        personal_sv: 180,
        group_sv: 4200,
        total_org_sv: 28400,
        sv_loan_in: 0,
        sv_loan_out: 0,
        is_qualified: true,
        perf_month: "2026-08"
    },
    {
        perf_id: "PF-202608-03",
        partner_id: "P003",
        partner_name: "張志豪",
        member_no: "TW021980",
        current_rank: "經理",
        personal_sv: 120, // 差 40 SV 達標 160
        group_sv: 2880, // 差 320 SV 達標 3200
        total_org_sv: 19500,
        sv_loan_in: 0,
        sv_loan_out: 0,
        is_qualified: false, // 預警對象
        perf_month: "2026-08"
    },
    {
        perf_id: "PF-202608-04",
        partner_id: "P004",
        partner_name: "陳怡君",
        member_no: "TW034112",
        current_rank: "經理",
        personal_sv: 200,
        group_sv: 3600,
        total_org_sv: 12200,
        sv_loan_in: 1200, // 借點對沖中
        sv_loan_out: 0,
        is_qualified: true,
        perf_month: "2026-08"
    },
    {
        perf_id: "PF-202608-05",
        partner_id: "P005",
        partner_name: "李國華",
        member_no: "TW048901",
        current_rank: "副理",
        personal_sv: 160,
        group_sv: 1800,
        total_org_sv: 8400,
        sv_loan_in: 0,
        sv_loan_out: 0,
        is_qualified: false,
        perf_month: "2026-08"
    },
    {
        perf_id: "PF-202608-06",
        partner_id: "P006",
        partner_name: "黃雅婷",
        member_no: "TW051230",
        current_rank: "主任",
        personal_sv: 0, // 未動作
        group_sv: 450,
        total_org_sv: 450,
        sv_loan_in: 0,
        sv_loan_out: 0,
        is_qualified: false,
        perf_month: "2026-08"
    }
];

let dataTablePerformance = null;
let chartMarginInstance = null;
let chartDonutInstance = null;

// =================================================================
// 2. 初始化與事件綁定
// =================================================================
window.addEventListener('AppReady', function () {
    initCharts();
    initDataTable();
    populateSimDropdown();
    bindEvents();
});

// =================================================================
// 3. DataTable 初始化與深色主題自定義渲染
// =================================================================
function initDataTable() {
    dataTablePerformance = $('#tablePerformance').DataTable({
        data: performanceDatabase,
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        dom: '<"top"r>t<"bottom d-flex justify-content-between align-items-center mt-3"ip><"clear">',
        language: {
            zeroRecords: '<div class="text-center py-4 text-muted"><i class="fa-solid fa-inbox fa-2x mb-2 d-block"></i>查無符合條件的業績紀錄</div>',
            info: '顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 位成員',
            infoEmpty: '無資料可顯示',
            infoFiltered: '(從 _MAX_ 筆資料中過濾)',
            paginate: {
                first: '<i class="fa-solid fa-angles-left"></i>',
                last: '<i class="fa-solid fa-angles-right"></i>',
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        },
        columns: [
            {
                data: null,
                render: function(data) {
                    return `
                        <div class="d-flex align-items-center">
                            <div class="avatar-circle me-2 d-flex align-items-center justify-content-center fw-bold" 
                                 style="width: 34px; height: 34px; border-radius: 8px; background: rgba(139, 92, 246, 0.2); color: #c084fc; border: 1px solid var(--uvaco-primary);">
                                ${data.partner_name.charAt(0)}
                            </div>
                            <div>
                                <div class="fw-bold text-light">${data.partner_name}</div>
                                <small class="text-muted">${data.member_no}</small>
                            </div>
                        </div>
                    `;
                }
            },
            {
                data: 'current_rank',
                render: function(rank) {
                    let badgeClass = 'badge-cyber-purple';
                    if (rank === '珍珠' || rank === '翡翠') badgeClass = 'badge-cyber-pink';
                    if (rank === '經理') badgeClass = 'badge-cyber-emerald';
                    return `<span class="badge badge-cyber ${badgeClass}">${rank}</span>`;
                }
            },
            {
                data: 'personal_sv',
                render: function(sv) {
                    const target = 160;
                    const pct = Math.min(100, Math.round((sv / target) * 100));
                    const isOk = sv >= target;
                    return `
                        <div style="min-width: 110px;">
                            <div class="d-flex justify-content-between small mb-1">
                                <strong class="${isOk ? 'text-success' : 'text-warning'}">${sv} SV</strong>
                                <span class="text-muted">${pct}%</span>
                            </div>
                            <div class="progress-dark">
                                <div class="progress-bar ${isOk ? 'progress-bar-emerald' : 'bg-warning'}" style="width: ${pct}%;"></div>
                            </div>
                        </div>
                    `;
                }
            },
            {
                data: 'group_sv',
                render: function(sv, type, row) {
                    if (row.current_rank !== '經理' && row.current_rank !== '珍珠') {
                        return `<span class="text-muted small">${sv} SV (未列經理線)</span>`;
                    }
                    const target = 3200;
                    const isOk = sv >= target;
                    return `
                        <div>
                            <strong class="${isOk ? 'text-light' : 'text-danger'}">${sv.toLocaleString()} SV</strong>
                            ${!isOk ? `<small class="text-danger d-block"><i class="fa-solid fa-circle-exclamation me-1"></i>尚差 ${target - sv} SV</small>` : ''}
                        </div>
                    `;
                }
            },
            {
                data: 'total_org_sv',
                render: function(sv) {
                    return `<span class="text-light fw-bold">${sv.toLocaleString()} SV</span>`;
                }
            },
            {
                data: null,
                render: function(row) {
                    if (row.sv_loan_in > 0) {
                        return `<span class="badge badge-cyber badge-cyber-amber"><i class="fa-solid fa-arrow-down me-1"></i>借入 ${row.sv_loan_in} SV</span>`;
                    }
                    if (row.sv_loan_out > 0) {
                        return `<span class="badge badge-cyber badge-cyber-purple"><i class="fa-solid fa-arrow-up me-1"></i>借出 ${row.sv_loan_out} SV</span>`;
                    }
                    return `<span class="text-muted small">無借貸</span>`;
                }
            },
            {
                data: 'is_qualified',
                render: function(isQual, type, row) {
                    if (row.current_rank !== '經理' && row.current_rank !== '珍珠') {
                        return `<span class="text-muted small">--</span>`;
                    }
                    return isQual 
                        ? `<span class="badge badge-cyber badge-cyber-emerald"><i class="fa-solid fa-check me-1"></i>合格</span>` 
                        : `<span class="badge badge-cyber badge-cyber-pink"><i class="fa-solid fa-triangle-exclamation me-1"></i>脫離預警</span>`;
                }
            },
            {
                data: null,
                className: 'text-end',
                orderable: false,
                render: function(row) {
                    return `
                        <button class="btn btn-action-tactical btn-sm" onclick="openSimForPartner('${row.partner_id}')">
                            <i class="fa-solid fa-sliders me-1"></i>調度
                        </button>
                    `;
                }
            }
        ]
    });

    // 自定義搜尋監聽
    $('#customSearchInput').on('keyup', function() {
        dataTablePerformance.search(this.value).draw();
    });
}

// =================================================================
// 4. Chart.js 視覺化圖表渲染
// =================================================================
function initCharts() {
    if (typeof AppChart === 'undefined') return;
    // 經理合格安全邊際長條圖
    const ctxMargin = document.getElementById('chartManagerMargin').getContext('2d');
    const gradientPurple = ctxMargin.createLinearGradient(0, 0, 0, 240);
    gradientPurple.addColorStop(0, '#ec4899');
    gradientPurple.addColorStop(1, '#8b5cf6');

    chartMarginInstance = AppChart.render('chartManagerMargin', {
        type: 'bar',
        data: {
            labels: ['翁榮祥(Ray)', '林佳蓉(經理)', '張志豪(經理-預警)', '陳怡君(經理)'],
            datasets: [
                {
                    label: '當前小組 SV',
                    data: [14800, 4200, 2880, 3600],
                    backgroundColor: gradientPurple,
                    borderRadius: 6,
                    barThickness: 24
                },
                {
                    type: 'line',
                    label: '3,200 SV 合格門檻線',
                    data: [3200, 3200, 3200, 3200],
                    borderColor: '#f59e0b',
                    borderWidth: 2,
                    borderDash: [5, 5],
                    pointRadius: 0,
                    fill: false
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: AppChart.tokens.text, font: { size: 12 } }
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: AppChart.tokens.text, font: { size: 12 } }
                },
                y: {
                    grid: { color: AppChart.tokens.grid },
                    ticks: { color: AppChart.tokens.text, font: { size: 12 } }
                }
            }
        }
    });

    // 責任額圓環圖
    const donutCfg = AppChart.createDoughnut({
        labels: ['已達標 (≥160)', '臨界差額 (1~159)', '未動作 (0 SV)'],
        data: [24, 3, 5],
        colors: ['#10b981', '#f59e0b', '#f43f5e'],
        cutout: '72%',
        unit: '人'
    });
    donutCfg.options.plugins.legend.display = false;
    chartDonutInstance = AppChart.render('chartPersonalSvDonut', donutCfg);
}

// =================================================================
// 5. 戰術篩選與互動邏輯
// =================================================================
function bindEvents() {
    // 頁籤過濾切換
    $('#perfFilterTabs a').on('click', function(e) {
        e.preventDefault();
        $('#perfFilterTabs a').removeClass('active');
        $(this).addClass('active');

        const filterType = $(this).data('filter');
        if (filterType === 'ALL') {
            dataTablePerformance.search('').columns().search('').draw();
        } else if (filterType === 'WARNING') {
            // 篩選未合格經理或個人責任額未滿
            dataTablePerformance.rows().every(function() {
                const data = this.data();
                const isWarning = (data.current_rank === '經理' && !data.is_qualified) || (data.personal_sv < 160 && data.personal_sv > 0);
                if (!isWarning) {
                    $(this.node()).hide();
                } else {
                    $(this.node()).show();
                }
            });
        } else if (filterType === 'LOAN') {
            dataTablePerformance.rows().every(function() {
                const data = this.data();
                const hasLoan = data.sv_loan_in > 0 || data.sv_loan_out > 0;
                if (!hasLoan) {
                    $(this.node()).hide();
                } else {
                    $(this.node()).show();
                }
            });
        }
    });

    // 試算表 GViz 解耦同步按鈕模擬
    $('#btnManualSync').on('click', function() {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...').prop('disabled', true);

        setTimeout(() => {
            btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫').prop('disabled', false);
            AppToast.info('【防腐化解耦層已同步】成功自 Google 試算表更新 32 筆組織月度業績資料！');
        }, 800);
    });

    // 打開調度抽屜
    $('#btnOpenDispatch').on('click', function() {
        const offcanvasEl = document.getElementById('offcanvasDispatch');
        const offcanvas = new bootstrap.Offcanvas(offcanvasEl);
        offcanvas.show();
    });

    // 確認調度寫入
    $('#btnConfirmDispatch').on('click', function() {
        AppToast.success('【戰術調度已確認】已成功產生 320 SV 調撥排程，並寫入次月 20 日獎金自動對沖簿！');
        const offcanvasEl = document.getElementById('offcanvasDispatch');
        bootstrap.Offcanvas.getInstance(offcanvasEl).hide();
    });
}

function populateSimDropdown() {
    const select = $('#simTargetPartner');
    select.empty();
    performanceDatabase.forEach(p => {
        select.append(`<option value="${p.partner_id}">${p.partner_name} (${p.current_rank} - ${p.member_no})</option>`);
    });

    select.on('change', function() {
        const p = performanceDatabase.find(item => item.partner_id === this.value);
        if (p) {
            $('#simCurrentPersonal').text(p.personal_sv);
            $('#simCurrentGroup').text(p.group_sv.toLocaleString());
            $('#simGapPersonal').text(p.personal_sv >= 160 ? '已達標' : `-${160 - p.personal_sv} SV`);
            $('#simGapGroup').text(p.group_sv >= 3200 ? '已合格' : `-${3200 - p.group_sv} SV`);
        }
    });
}

// 指定夥伴開啟調度抽屜
window.openSimForPartner = function(partnerId) {
    $('#simTargetPartner').val(partnerId).trigger('change');
    const offcanvasEl = document.getElementById('offcanvasDispatch');
    const offcanvas = new bootstrap.Offcanvas(offcanvasEl);
    offcanvas.show();
};

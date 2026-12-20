// hub/js/org-loans.js
/**
 * 系統架構師核心資料解耦轉接層 (Field Decoupling Mapping)
 * 兼容 Google 試算表中文欄位別名與系統標準欄位鍵名
 */
const FIELD_MAPPINGS = {
    loan_id: ["借貸單號", "流水號", "loan_id", "LoanID"],
    loan_date: ["借點日期", "發生日期", "loan_date", "Date"],
    borrower_name: ["借點夥伴", "夥伴姓名", "borrower_name", "Borrower"],
    lender_name: ["出借人", "出資人", "lender_name", "Lender"],
    purpose_type: ["借點用途", "用途類別", "purpose_type", "Purpose"],
    loaned_sv: ["出借SV", "借出SV", "loaned_sv", "SV"],
    cost_twd: ["出資成本", "台幣成本", "cost_amount_twd", "CostTWD"],
    rebate_twd: ["預估回饋", "20%回饋", "estimated_rebate_twd", "RebateTWD"],
    net_twd: ["實應催收", "應還金額", "net_receivable_twd", "NetReceivable"],
    due_date: ["約定還款日", "沖銷日", "settlement_due_date", "DueDate"],
    loan_status: ["狀態", "對帳狀態", "loan_status", "Status"],
    official_order_no: ["官方單號", "掛點單號", "official_order_no", "OrderNo"]
};

// 模擬伺服器/Google 試算表初始種子資料
let mockLoansData = [
    {
        loan_id: "LN-20260820-001",
        loan_date: "2026-08-18",
        borrower_name: "陳志強",
        lender_name: "Ray 翁榮祥",
        purpose_type: "MANAGER_12000",
        loaned_sv: 6000,
        cost_twd: 84000,
        rebate_twd: 16800,
        net_twd: 67200,
        due_date: "2026-09-20",
        loan_status: "OPEN",
        official_order_no: "UV260818991"
    },
    {
        loan_id: "LN-20260819-002",
        loan_date: "2026-08-19",
        borrower_name: "張惠婷",
        lender_name: "Ray 翁榮祥",
        purpose_type: "MANAGER_12000",
        loaned_sv: 3500,
        cost_twd: 49000,
        rebate_twd: 9800,
        net_twd: 39200,
        due_date: "2026-09-20",
        loan_status: "OPEN",
        official_order_no: "UV260819124"
    },
    {
        loan_id: "LN-20260820-003",
        loan_date: "2026-08-20",
        borrower_name: "李大維",
        lender_name: "Jarvis 林承志",
        purpose_type: "PERSONAL_160",
        loaned_sv: 160,
        cost_twd: 2240,
        rebate_twd: 448,
        net_twd: 1792,
        due_date: "2026-09-20",
        loan_status: "OPEN",
        official_order_no: "UV260820033"
    },
    {
        loan_id: "LN-20260810-004",
        loan_date: "2026-08-10",
        borrower_name: "王小美",
        lender_name: "Ray 翁榮祥",
        purpose_type: "PROMOTION",
        loaned_sv: 8000,
        cost_twd: 112000,
        rebate_twd: 22400,
        net_twd: 89600,
        due_date: "2026-09-20",
        loan_status: "OPEN",
        official_order_no: "UV260810871"
    },
    {
        loan_id: "LN-20260718-091",
        loan_date: "2026-07-18",
        borrower_name: "劉冠廷",
        lender_name: "Jarvis 林承志",
        purpose_type: "MANAGER_12000",
        loaned_sv: 2000,
        cost_twd: 28000,
        rebate_twd: 5600,
        net_twd: 22400,
        due_date: "2026-08-20",
        loan_status: "SETTLED",
        official_order_no: "UV260718102"
    }
];

let dataTableLoans = null;
let loanPurposeChartInstance = null;

window.addEventListener('AppReady', function () {
    initSimulator();
    initChart();
    initDataTable(mockLoansData);
    bindEvents();
});

// 1. 初始化即時試算工坊
function initSimulator() {
    function recalc() {
        const sv = parseFloat($('#simInputSv').val()) || 0;
        const ratio = parseFloat($('#simInputRatio').val()) || 14;
        const cost = sv * ratio;
        const rebate = cost * 0.20;
        const net = cost - rebate;

        $('#simOutCost').text(`NT$ ${cost.toLocaleString('zh-TW', { minimumFractionDigits: 0 })}`);
        $('#simOutRebate').text(`- NT$ ${rebate.toLocaleString('zh-TW', { minimumFractionDigits: 0 })}`);
        $('#simOutNet').text(`NT$ ${net.toLocaleString('zh-TW', { minimumFractionDigits: 0 })}`);
    }

    $('#simInputSv, #simInputRatio').on('input', recalc);
    
    $('[data-preset-sv]').on('click', function () {
        $('[data-preset-sv]').removeClass('active');
        $(this).addClass('active');
        $('#simInputSv').val($(this).data('preset-sv'));
        recalc();
    });

    $('#btnApplySimToModal').on('click', function () {
        const sv = $('#simInputSv').val();
        const activePreset = $('[data-preset-sv].active').data('purpose') || 'MANAGER_12000';
        $('#modalSv').val(sv);
        $('#modalPurpose').val(activePreset);
        const modal = new bootstrap.Modal(document.getElementById('modalNewLoan'));
        modal.show();
    });

    recalc();
}

// 2. 初始化用途結構圖表
function initChart() {
    if (typeof AppChart === 'undefined') return;
    loanPurposeChartInstance = AppChart.render('loanPurposeChart', AppChart.createDoughnut({
        labels: ['經理保級 (12k)', '個人責任 (160)', '衝刺晉升'],
        data: [11500, 160, 8000],
        colors: ['rgba(168, 85, 247, 0.85)', 'rgba(6, 182, 212, 0.85)', 'rgba(245, 158, 11, 0.85)'],
        cutout: '70%',
        unit: 'SV'
    }));
}

// 3. 初始化 DataTable
function initDataTable(dataset) {
    dataTableLoans = $('#tableLoans').DataTable({
        data: dataset,
        scrollX: true,
        autoWidth: true,
        responsive: false,
        order: [[0, 'desc']],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋夥伴/單號...",
            lengthMenu: "每頁 _MENU_ 筆",
            info: "顯示 _START_ 到 _END_ 筆，共 _TOTAL_ 筆",
            paginate: {
                previous: '<i class="fa-solid fa-chevron-left"></i>',
                next: '<i class="fa-solid fa-chevron-right"></i>'
            }
        },
        columns: [
            {
                data: 'loan_id',
                render: function (data, type, row) {
                    return `<div>
                        <span class="fw-bold text-neon" style="color: var(--neon-accent);">${data}</span>
                        <div class="text-muted" style="font-size: 0.75rem;">${row.loan_date}</div>
                    </div>`;
                }
            },
            {
                data: 'borrower_name',
                render: function (data) {
                    return `<div class="fw-semibold text-white"><i class="fa-solid fa-user-tag text-muted me-1"></i>${data}</div>`;
                }
            },
            {
                data: 'lender_name',
                render: function (data) {
                    return `<span class="badge bg-secondary bg-opacity-25 text-light">${data}</span>`;
                }
            },
            {
                data: 'purpose_type',
                render: function (data) {
                    const map = {
                        'PERSONAL_160': '<span class="badge bg-info bg-opacity-20 text-info">個人 160 SV</span>',
                        'MANAGER_12000': '<span class="badge bg-purple bg-opacity-20 text-neon" style="color: var(--neon-accent);">經理 12,000 SV</span>',
                        'PROMOTION': '<span class="badge bg-warning bg-opacity-20 text-warning">衝刺晉升</span>'
                    };
                    return map[data] || data;
                }
            },
            {
                data: 'loaned_sv',
                render: function (data) {
                    return `<span class="fw-bold">${data.toLocaleString()} SV</span>`;
                }
            },
            {
                data: 'cost_twd',
                render: function (data) {
                    return `<span class="text-muted">NT$ ${data.toLocaleString()}</span>`;
                }
            },
            {
                data: 'rebate_twd',
                render: function (data) {
                    return `<span class="text-success">- NT$ ${data.toLocaleString()}</span>`;
                }
            },
            {
                data: 'net_twd',
                render: function (data) {
                    return `<span class="fw-bold" style="color: var(--neon-accent);">NT$ ${data.toLocaleString()}</span>`;
                }
            },
            {
                data: 'due_date',
                render: function (data) {
                    return `<span class="small text-muted"><i class="fa-solid fa-calendar-day me-1"></i>${data}</span>`;
                }
            },
            {
                data: 'loan_status',
                render: function (data) {
                    if (data === 'OPEN') {
                        return `<span class="badge bg-danger bg-opacity-20 text-danger border border-danger border-opacity-25"><i class="fa-regular fa-clock me-1"></i>待還款</span>`;
                    } else if (data === 'SETTLED') {
                        return `<span class="badge bg-success bg-opacity-20 text-success border border-success border-opacity-25"><i class="fa-solid fa-check me-1"></i>已結清</span>`;
                    }
                    return data;
                }
            },
            {
                data: null,
                orderable: false,
                render: function (data, type, row) {
                    if (row.loan_status === 'OPEN') {
                        return `<div class="d-flex justify-content-center gap-1">
                            <button class="btn btn-sm btn-outline-success btn-action-settle py-0 px-2" data-id="${row.loan_id}" title="次月20日扣款手動銷帳">
                                <i class="fa-solid fa-bolt me-1"></i>沖銷
                            </button>
                        </div>`;
                    }
                    return `<div class="text-center text-muted" style="font-size: 0.75rem;"><i class="fa-solid fa-lock me-1"></i>歸檔</div>`;
                }
            }
        ]
    });
}

// 4. 事件綁定與操作互動
function bindEvents() {
    // 篩選狀態徽章按鈕
    $('[data-filter-status]').on('click', function () {
        $('[data-filter-status]').removeClass('active');
        $(this).addClass('active');
        const status = $(this).data('filter-status');
        if (status === 'ALL') {
            dataTableLoans.column(9).search('').draw();
        } else if (status === 'OPEN') {
            dataTableLoans.column(9).search('待還款').draw();
        } else if (status === 'SETTLED') {
            dataTableLoans.column(9).search('已結清').draw();
        }
    });

    // 單筆沖銷處理
    $('#tableLoans').on('click', '.btn-action-settle', function () {
        const loanId = $(this).data('id');
        AppDialog.confirm(`確認對工單 ${loanId} 執行發薪日獎金沖銷抵扣？`, function () {
            const rowData = mockLoansData.find(item => item.loan_id === loanId);
            if (rowData) {
                rowData.loan_status = 'SETTLED';
                dataTableLoans.clear().rows.add(mockLoansData).draw();
                AppToast.success(`工單 ${loanId} 已成功沖銷，次月發薪實收已扣除！`);
            }
        });
    });

    // 批次沖銷
    $('#btnBatchReconcile').on('click', function () {
        AppDialog.confirm('是否對所有待還款 (OPEN) 且已到期之借點工單執行發薪日自動對沖？', function () {
            mockLoansData.forEach(item => {
                if (item.loan_status === 'OPEN') item.loan_status = 'SETTLED';
            });
            dataTableLoans.clear().rows.add(mockLoansData).draw();
            AppToast.success('已完成當期所有借點工單之發薪日獎金自動沖銷！');
        });
    });

    // 新增借點提交
    $('#btnSubmitLoan').on('click', function () {
        const borrower = $('#modalBorrower').val().trim();
        const sv = parseFloat($('#modalSv').val()) || 0;
        if (!borrower || sv <= 0) {
            AppToast.warning('請完整填寫借點人姓名與有效出借 SV！');
            return;
        }

        const cost = sv * 14;
        const rebate = cost * 0.20;
        const net = cost - rebate;
        const newId = `LN-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(100 + Math.random()*900)}`;

        const newRecord = {
            loan_id: newId,
            loan_date: $('#modalLoanDate').val(),
            borrower_name: borrower,
            lender_name: $('#modalLender').find('option:selected').text(),
            purpose_type: $('#modalPurpose').val(),
            loaned_sv: sv,
            cost_twd: cost,
            rebate_twd: rebate,
            net_twd: net,
            due_date: $('#modalDueDate').val(),
            loan_status: "OPEN",
            official_order_no: $('#modalOfficialOrder').val() || "UV-MANUAL"
        };

        mockLoansData.unshift(newRecord);
        dataTableLoans.clear().rows.add(mockLoansData).draw();
        
        const modalEl = document.getElementById('modalNewLoan');
        const modal = bootstrap.Modal.getInstance(modalEl);
        modal.hide();
        $('#formCreateLoan')[0].reset();
        AppToast.success(`轉點工單 ${newId} 已建立，已預約於 ${newRecord.due_date} 發薪日自動沖銷！`);
    });

    // 試算表 Google GViz / PapaParse 解耦同步示範
    $('#btnManualSync').on('click', function () {
        const btn = $(this);
        btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>串接解析中...');
        
        setTimeout(() => {
            btn.html('<i class="fa-solid fa-check text-success me-1"></i>試算表已同步');
            setTimeout(() => btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫'), 2000);
        }, 1000);
    });
}

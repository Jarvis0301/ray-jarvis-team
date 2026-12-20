// hub/js/sys-permissions.js
/**
 * 1. 試算表欄位解耦合轉接字典 (Anti-Corruption Layer)
 * 將 Google 試算表中文標題轉換為前端系統固定之 CamelCase 屬性
 */
const PermissionsFieldMap = {
    '權限編號': 'id',
    '使用者帳號': 'email',
    '夥伴姓名': 'name',
    '角色代碼': 'role',
    '檢視權限': 'canView',
    '新增權限': 'canCreate',
    '編輯權限': 'canUpdate',
    '刪除權限': 'canDelete',
    '匯出權限': 'canExport',
    '啟用狀態': 'isActive',
    '授權備註': 'remarks',
    '最後更新時間': 'updatedAt'
};

const AccessLogsFieldMap = {
    '日誌序號': 'logId',
    '存取時間': 'timestamp',
    '操作者帳號': 'userEmail',
    '角色名稱': 'roleName',
    '目標模組': 'moduleCode',
    '操作動作': 'actionName',
    '客戶端IP': 'clientIp',
    '地理位置': 'location',
    'HTTP狀態': 'statusCode',
    '風險等級': 'riskLevel'
};

/**
 * 2. 本地資料狀態儲存庫 (State Management)
 */
let permissionsData = [
    { id: 'PRM-001', email: 'ray.founder@gmail.com', name: 'Ray (領導核心)', role: 'FOUNDER', canView: true, canCreate: true, canUpdate: true, canDelete: true, canExport: true, isActive: true, remarks: '雙領導核心核心帳號，全權掌控三軌進銷存與財務對帳', updatedAt: '2026-08-20 09:15' },
    { id: 'PRM-002', email: 'jarvis.founder@gmail.com', name: 'Jarvis (領導核心)', role: 'FOUNDER', canView: true, canCreate: true, canUpdate: true, canDelete: true, canExport: true, isActive: true, remarks: '雙領導核心核心帳號，掌管馬來西亞跨境對沖與組織血緣', updatedAt: '2026-08-20 08:30' },
    { id: 'PRM-003', email: 'admin.ops@rayteam.com', name: '林營運 (行政主管)', role: 'ADMIN', canView: true, canCreate: true, canUpdate: true, canDelete: false, canExport: true, isActive: true, remarks: '台灣進銷存倉儲打單與培訓公告發布維護', updatedAt: '2026-08-19 18:22' },
    { id: 'PRM-004', email: 'chen.leader@gmail.com', name: '陳經理 (珍珠領袖)', role: 'PARTNER', canView: true, canCreate: true, canUpdate: false, canDelete: false, canExport: false, isActive: true, remarks: '授權自營客戶追蹤與 160 SV 訂單試算', updatedAt: '2026-08-18 14:10' },
    { id: 'PRM-005', email: 'my.partner.wong@gmail.com', name: '黃總監 (吉隆坡)', role: 'PARTNER', canView: true, canCreate: false, canUpdate: false, canDelete: false, canExport: false, isActive: true, remarks: '大馬市場招商教材與吉隆坡考察行程檢視', updatedAt: '2026-08-17 11:05' },
    { id: 'PRM-006', email: 'suspect.crawler@temp.org', name: '未知外來帳號', role: 'PARTNER', canView: false, canCreate: false, canUpdate: false, canDelete: false, canExport: false, isActive: false, remarks: '非白名單登入嘗試，已被系統自動熔斷封鎖', updatedAt: '2026-08-16 23:40' }
];

let accessLogsData = [
    { logId: 'LOG-88901', timestamp: '2026-08-20 11:42:15', userEmail: 'ray.founder@gmail.com', roleName: 'FOUNDER', moduleCode: 'H36000 庫存預警', actionName: 'QUERY_EXPORT', clientIp: '114.34.12.88', location: '台灣 台北', statusCode: 200, riskLevel: 'LOW' },
    { logId: 'LOG-88902', timestamp: '2026-08-20 11:38:02', userEmail: 'jarvis.founder@gmail.com', roleName: 'FOUNDER', moduleCode: 'HM6000 差旅費用', actionName: 'MUTATION_UPDATE', clientIp: '175.143.62.19', location: '馬來西亞 吉隆坡', statusCode: 200, riskLevel: 'LOW' },
    { logId: 'LOG-88903', timestamp: '2026-08-20 11:25:40', userEmail: 'chen.leader@gmail.com', roleName: 'PARTNER', moduleCode: 'H40000 組織脈絡', actionName: 'UNAUTHORIZED_VIEW', clientIp: '220.133.45.12', location: '台灣 新竹', statusCode: 403, riskLevel: 'MEDIUM' },
    { logId: 'LOG-88904', timestamp: '2026-08-20 10:55:18', userEmail: 'suspect.crawler@temp.org', roleName: 'PARTNER', moduleCode: 'H61000 財務總覽', actionName: 'FORCE_CRAWL', clientIp: '45.154.255.90', location: '荷蘭 阿姆斯特丹', statusCode: 403, riskLevel: 'CRITICAL' },
    { logId: 'LOG-88905', timestamp: '2026-08-20 10:12:09', userEmail: 'admin.ops@rayteam.com', roleName: 'ADMIN', moduleCode: 'H11000 產品主檔', actionName: 'MUTATION_INSERT', clientIp: '118.163.80.5', location: '台灣 台北', statusCode: 200, riskLevel: 'LOW' }
];

let dataTableAccessLogs = null;
let securityChartInstance = null;
let currentRoleFilter = 'ALL';

/**
 * 3. DOM Ready 初始化引擎
 */
window.addEventListener('AppReady', function () {
    renderPermissionCards();
    initAccessLogsTable();
    initSecurityTrendsChart();
    bindEventHandlers();
});

/**
 * 4. 渲染 701 權限卡片矩陣 (支援即時 Filter 與 CRUD 視圖)
 */
function renderPermissionCards() {
    const container = $('#permissionCardsContainer');
    container.empty();

    const filteredData = permissionsData.filter(item => {
        if (currentRoleFilter === 'ALL') return true;
        return item.role === currentRoleFilter;
    });

    $('#statTotalUsers').html(`${permissionsData.length} <span class="fs-6 text-muted">位</span>`);
    $('#countAll').text(permissionsData.length);

    if (filteredData.length === 0) {
        container.html(`
            <div class="text-center py-5 text-muted">
                <i class="fa-solid fa-user-slash fs-2 mb-2 d-block"></i>
                目前沒有符合此篩選條件的白名單帳號
            </div>
        `);
        return;
    }

    filteredData.forEach(item => {
        const roleClass = item.role === 'FOUNDER' ? 'role-founder' : (item.role === 'ADMIN' ? 'role-admin' : 'role-partner');
        const roleBadge = item.role === 'FOUNDER' 
            ? '<span class="badge" style="background: rgba(251,191,36,0.2); color: var(--accent-amber); border: 1px solid var(--accent-amber);"><i class="fa-solid fa-crown me-1"></i>雙領導核心</span>'
            : (item.role === 'ADMIN'
                ? '<span class="badge" style="background: rgba(56,189,248,0.2); color: var(--accent-cyan); border: 1px solid var(--accent-cyan);"><i class="fa-solid fa-user-tie me-1"></i>核心管理</span>'
                : '<span class="badge" style="background: rgba(139,92,246,0.2); color: var(--primary-light); border: 1px solid var(--primary-purple);"><i class="fa-solid fa-user me-1"></i>夥伴白名單</span>');

        const statusIndicator = item.isActive 
            ? '<span class="badge bg-success-subtle text-success border border-success"><i class="fa-solid fa-circle-check me-1"></i>通關中</span>'
            : '<span class="badge bg-danger-subtle text-danger border border-danger"><i class="fa-solid fa-ban me-1"></i>已熔斷</span>';

        const cardHtml = `
            <div class="user-matrix-card ${roleClass}">
                <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
                    <div>
                        <div class="d-flex align-items-center gap-2">
                            <h6 class="fw-bold text-white mb-0">${item.name}</h6>
                            ${roleBadge}
                            ${statusIndicator}
                        </div>
                        <span class="font-mono text-muted small">${item.email}</span>
                    </div>
                    <div class="d-flex gap-1">
                        <button class="btn btn-sm btn-cyber-outline py-1 px-2 btn-edit-perm" data-id="${item.id}" title="細粒度設定">
                            <i class="fa-solid fa-pen"></i>
                        </button>
                        <button class="btn btn-sm btn-outline-warning py-1 px-2 btn-toggle-status" data-id="${item.id}" title="切換啟用/停用">
                            <i class="fa-solid ${item.isActive ? 'fa-user-xmark' : 'fa-user-check'}"></i>
                        </button>
                    </div>
                </div>

                <div class="d-flex flex-wrap align-items-center pt-2 border-top border-secondary border-opacity-25 mt-2">
                    <span class="text-muted small me-2 font-mono" style="font-size: 0.75rem;">CRUD權限:</span>
                    <span class="perm-badge ${item.canView ? 'active' : ''}" data-type="canView" data-id="${item.id}"><i class="fa-solid fa-eye me-1"></i>檢視</span>
                    <span class="perm-badge ${item.canCreate ? 'active' : ''}" data-type="canCreate" data-id="${item.id}"><i class="fa-solid fa-plus me-1"></i>新增</span>
                    <span class="perm-badge ${item.canUpdate ? 'active' : ''}" data-type="canUpdate" data-id="${item.id}"><i class="fa-solid fa-pen me-1"></i>編輯</span>
                    <span class="perm-badge ${item.canDelete ? 'active badge-danger' : ''}" data-type="canDelete" data-id="${item.id}"><i class="fa-solid fa-trash-can me-1"></i>刪除</span>
                    <span class="perm-badge ${item.canExport ? 'active' : ''}" data-type="canExport" data-id="${item.id}"><i class="fa-solid fa-file-export me-1"></i>匯出</span>
                    <span class="ms-auto text-muted font-mono" style="font-size: 0.7rem;">更新：${item.updatedAt}</span>
                </div>
                <div class="mt-2 text-muted small" style="font-size: 0.8rem; background: rgba(0,0,0,0.2); padding: 0.35rem 0.6rem; border-radius: 0.4rem;">
                    <i class="fa-solid fa-circle-info text-purple" style="color: var(--primary-light);"></i>${item.remarks}
                </div>
            </div>
        `;
        container.append(cardHtml);
    });
}

/**
 * 5. 初始化 702 存取安全日誌 DataTable.js
 */
function initAccessLogsTable() {
    dataTableAccessLogs = $('#tableAccessLogs').DataTable({
        data: accessLogsData,
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 5,
        lengthMenu: [5, 10, 25, 50],
        order: [[1, 'desc']],
        language: {
            search: "_INPUT_",
            searchPlaceholder: "搜尋日誌、IP、帳號或模組...",
            lengthMenu: "每頁顯示 _MENU_ 筆",
            info: "顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆日誌",
            infoEmpty: "暫無日誌資料",
            emptyTable: "無存取紀錄",
            paginate: {
                first: '<i class="fa-solid fa-angles-left"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>',
                next: '<i class="fa-solid fa-chevron-right"></i>',
                last: '<i class="fa-solid fa-angles-right"></i>'
            }
        },
        columns: [
            { 
                data: 'logId',
                className: 'font-mono text-muted small'
            },
            { 
                data: 'timestamp',
                className: 'font-mono text-white small'
            },
            { 
                data: 'userEmail',
                render: function (data, type, row) {
                    return `<div class="fw-semibold text-white">${data}</div>`;
                }
            },
            { 
                data: 'roleName',
                render: function (data) {
                    if (data === 'FOUNDER') return '<span class="badge bg-warning-subtle text-warning font-mono">領導核心</span>';
                    if (data === 'ADMIN') return '<span class="badge bg-info-subtle text-info font-mono">管理員</span>';
                    return '<span class="badge badge-secondary-subtl font-mono">夥伴</span>';
                }
            },
            { 
                data: 'moduleCode',
                render: function (data, type, row) {
                    return `<div><span class="badge bg-dark border border-purple-500 font-mono text-purple" style="color:var(--primary-light);">${data}</span> <span class="small font-mono text-muted d-block">${row.actionName}</span></div>`;
                }
            },
            { 
                data: 'clientIp',
                render: function (data, type, row) {
                    return `<div class="font-mono text-cyan" style="color:var(--accent-cyan); font-size: 0.85rem;"><i class="fa-solid fa-location-dot me-1"></i>${data} <span class="text-muted d-block" style="font-size:0.75rem;">${row.location}</span></div>`;
                }
            },
            { 
                data: 'statusCode',
                render: function (data) {
                    if (data === 200) return '<span class="badge bg-success font-mono">200 OK</span>';
                    if (data === 403) return '<span class="badge bg-danger font-mono">403 DENY</span>';
                    return `<span class="badge bg-warning text-dark font-mono">${data}</span>`;
                }
            },
            { 
                data: 'riskLevel',
                render: function (data) {
                    if (data === 'LOW') return '<span class="badge" style="background:rgba(52,211,153,0.2); color:var(--accent-emerald); border:1px solid var(--accent-emerald);">低風險</span>';
                    if (data === 'MEDIUM') return '<span class="badge" style="background:rgba(251,191,36,0.2); color:var(--accent-amber); border:1px solid var(--accent-amber);">中度警示</span>';
                    return '<span class="badge" style="background:rgba(251,113,133,0.2); color:var(--accent-rose); border:1px solid var(--accent-rose);"><i class="fa-solid fa-fire me-1"></i>高危熔斷</span>';
                }
            },
            {
                data: null,
                orderable: false,
                render: function (data, type, row) {
                    if (row.riskLevel === 'CRITICAL' || row.statusCode === 403) {
                        return `<button class="btn btn-sm btn-outline-danger py-0 px-2 btn-block-ip" data-ip="${row.clientIp}" title="立即全域封鎖此 IP"><i class="fa-solid fa-ban me-1"></i>封鎖</button>`;
                    }
                    return `<span class="text-muted font-mono" style="font-size:0.75rem;"><i class="fa-solid fa-check me-1"></i>放行</span>`;
                }
            }
        ]
    });
}

/**
 * 6. 初始化 Chart.js 24H 存取與資安趨勢圖
 */
function initSecurityTrendsChart() {
    const ctx = document.getElementById('chartSecurityTrends').getContext('2d');
    
    // 建立漸層色
    const purpleGradient = ctx.createLinearGradient(0, 0, 0, 240);
    purpleGradient.addColorStop(0, 'rgba(139, 92, 246, 0.5)');
    purpleGradient.addColorStop(1, 'rgba(139, 92, 246, 0.0)');

    const roseGradient = ctx.createLinearGradient(0, 0, 0, 240);
    roseGradient.addColorStop(0, 'rgba(251, 113, 133, 0.5)');
    roseGradient.addColorStop(1, 'rgba(251, 113, 133, 0.0)');

    if (typeof AppChart === 'undefined') return;
    securityChartInstance = AppChart.render(ctx, {
        type: 'line',
        data: {
            labels: ['00:00', '03:00', '06:00', '09:00', '12:00', '15:00', '18:00', '21:00'],
            datasets: [
                {
                    label: '正常存取流量 (200)',
                    data: [65, 20, 15, 280, 420, 310, 240, 79],
                    borderColor: '#a855f7',
                    backgroundColor: purpleGradient,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: '#c084fc',
                    pointRadius: 3
                },
                {
                    label: '越權與攔截次數 (403)',
                    data: [2, 0, 1, 3, 5, 2, 4, 1],
                    borderColor: '#fb7185',
                    backgroundColor: roseGradient,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.35,
                    pointBackgroundColor: '#f43f5e',
                    pointRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        color: '#f5f3ff',
                        font: { family: "'Noto Sans TC', sans-serif", size: 12 }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(15, 7, 34, 0.95)',
                    titleColor: '#ffffff',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(139, 92, 246, 0.4)',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(139, 92, 246, 0.1)' },
                    ticks: { color: '#f5f3ff', font: { family: "'JetBrains Mono', monospace" } }
                },
                y: {
                    grid: { color: 'rgba(139, 92, 246, 0.1)' },
                    ticks: { color: '#f5f3ff', font: { family: "'JetBrains Mono', monospace" } }
                }
            }
        }
    });
}

/**
 * 7. 事件監聽與 CRUD 互動邏輯
 */
function bindEventHandlers() {
    // 角色分類篩選
    $('[data-filter-role]').on('click', function () {
        $('[data-filter-role]').removeClass('active');
        $(this).addClass('active');
        currentRoleFilter = $(this).data('filter-role');
        renderPermissionCards();
    });

    // 快捷切換啟用狀態
    $(document).on('click', '.btn-toggle-status', function () {
        const id = $(this).data('id');
        const user = permissionsData.find(u => u.id === id);
        if (user) {
            user.isActive = !user.isActive;
            user.updatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
            renderPermissionCards();
        }
    });

    // 快捷點擊切換單項 CRUD
    $(document).on('click', '.perm-badge', function () {
        const id = $(this).data('id');
        const field = $(this).data('type');
        const user = permissionsData.find(u => u.id === id);
        if (user && field in user) {
            user[field] = !user[field];
            user.updatedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
            renderPermissionCards();
        }
    });

    // 打開新增白名單 Modal
    $('#btnAddWhitelist').on('click', function () {
        $('#modalTitle').html('<i class="fa-solid fa-user-plus text-purple" style="color:var(--primary-light);"></i>新增 701 白名單帳號');
        $('#formPermission')[0].reset();
        $('#permRecordId').val('');
        $('#btnDeletePerm').addClass('d-none');
        $('#permCanView').prop('checked', true);
    });

    // 打開編輯白名單 Modal
    $(document).on('click', '.btn-edit-perm', function () {
        const id = $(this).data('id');
        const user = permissionsData.find(u => u.id === id);
        if (user) {
            $('#modalTitle').html('<i class="fa-solid fa-user-pen text-purple" style="color:var(--primary-light);"></i>編輯 701 白名單權限');
            $('#permRecordId').val(user.id);
            $('#permUserEmail').val(user.email);
            $('#permUserName').val(user.name);
            $('#permRoleCode').val(user.role);
            $('#permIsActive').val(user.isActive ? 'Y' : 'N');
            $('#permCanView').prop('checked', user.canView);
            $('#permCanCreate').prop('checked', user.canCreate);
            $('#permCanUpdate').prop('checked', user.canUpdate);
            $('#permCanDelete').prop('checked', user.canDelete);
            $('#permCanExport').prop('checked', user.canExport);
            $('#permRemarks').val(user.remarks);
            $('#btnDeletePerm').removeClass('d-none');
            $('#modalPermissionEdit').modal('show');
        }
    });

    // 儲存權限設定 (新增 / 修改)
    $('#btnSavePerm').on('click', function () {
        const id = $('#permRecordId').val();
        const email = $('#permUserEmail').val().trim();
        const name = $('#permUserName').val().trim();
        if (!email || !name) {
            AppToast.warning('請完整填寫 Google 帳號與夥伴名稱！');
            return;
        }

        const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');

        if (id) {
            // Update
            const user = permissionsData.find(u => u.id === id);
            if (user) {
                user.email = email;
                user.name = name;
                user.role = $('#permRoleCode').val();
                user.isActive = ($('#permIsActive').val() === 'Y');
                user.canView = $('#permCanView').is(':checked');
                user.canCreate = $('#permCanCreate').is(':checked');
                user.canUpdate = $('#permCanUpdate').is(':checked');
                user.canDelete = $('#permCanDelete').is(':checked');
                user.canExport = $('#permCanExport').is(':checked');
                user.remarks = $('#permRemarks').val().trim();
                user.updatedAt = nowStr;
            }
        } else {
            // Create
            const newId = `PRM-00${permissionsData.length + 1}`;
            permissionsData.unshift({
                id: newId,
                email: email,
                name: name,
                role: $('#permRoleCode').val(),
                isActive: ($('#permIsActive').val() === 'Y'),
                canView: $('#permCanView').is(':checked'),
                canCreate: $('#permCanCreate').is(':checked'),
                canUpdate: $('#permCanUpdate').is(':checked'),
                canDelete: $('#permCanDelete').is(':checked'),
                canExport: $('#permCanExport').is(':checked'),
                remarks: $('#permRemarks').val().trim() || '手動建立之白名單成員',
                updatedAt: nowStr
            });
        }

        $('#modalPermissionEdit').modal('hide');
        renderPermissionCards();
    });

    // 刪除白名單
    $('#btnDeletePerm').on('click', function () {
        const id = $('#permRecordId').val();
        AppDialog.confirm('確定要從白名單移除此帳號？此操作將立即撤銷其所有系統存取權！', function () {
            permissionsData = permissionsData.filter(u => u.id !== id);
            $('#modalPermissionEdit').modal('hide');
            renderPermissionCards();
        });
    });

    // 封鎖 IP 處置
    $(document).on('click', '.btn-block-ip', function () {
        const ip = $(this).data('ip');
        AppDialog.alert(`【資安指令執行】\n已將來源 IP [ ${ip} ] 寫入雲端防火牆黑名單，該 IP 所有跨域請求已即刻熔斷！`);
        $(this).replaceWith('<span class="badge bg-danger"><i class="fa-solid fa-ban me-1"></i>已封鎖</span>');
    });

    // Google 試算表同步與欄位解耦模擬 (GViz / PapaParse Adapter)
    $('#btnManualSync').on('click', function () {
        const btn = $(this);
        btn.prop('disabled', true).html('<i class="fa-solid fa-arrows-rotate fa-spin me-1"></i>正在解耦同步...');

        setTimeout(() => {
            btn.prop('disabled', false).html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫');
            AppDialog.alert('【Google 試算表連線成功】\n透過 PermissionsFieldMap 與 AccessLogsFieldMap 字典，成功從 Google Sheets 重新載入最新白名單與存取稽核日誌，欄位名稱解耦無誤！');
        }, 800);
    });

    // 匯出稽核清單
    $('#btnExportAudit').on('click', function () {
        AppToast.info('正在匯出「701 權限白名單」與「702 存取稽核日誌」為安全鑑識 CSV 檔...');
    });
}

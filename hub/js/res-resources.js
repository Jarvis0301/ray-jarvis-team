// hub/js/res-resources.js
/**
 * 培訓模組 - 雲端資源欄位解耦對映字典 (sys_api_configs / 表20 Mapping)
 */
const RES_RESOURCE_MAPPINGS = {
    "res_id": "資源編號",
    "res_title": "教材名稱",
    "res_cat": "資源分類",
    "res_format": "檔案類型",
    "res_drive_url": "雲端硬碟載點",
    "res_preview": "預覽縮圖",
    "res_size_mb": "檔案大小MB",
    "res_min_rank": "最低下載職級",
    "res_downloads": "累計下載次數",
    "res_active": "啟用狀態"
};

// 組織模組職級階層權重 (org_ranks 階層映射)
const RANK_HIERARCHY = {
    "MEM": { level: 1, name: "會員" },
    "MGR": { level: 2, name: "經理" },
    "DIR": { level: 3, name: "總監" },
    "DIA": { level: 4, name: "藍鑽" }
};

// 當前登入者職級狀態 (預設 DIR 總監)
let currentUserRank = "DIR";
let currentCategory = "ALL";
let currentView = "GRID";
let dataTableResource = null;

// 模擬中台雲端資源初始資料庫 (res_resources 資料集)
let resourceDataset = [
    {
        res_id: "RES-2026-001",
        res_title: "2026 葡眾事業招商說明會 (OPP) 官方標準簡報",
        res_cat: "PPT",
        res_format: "PPTX",
        res_drive_url: "https://drive.google.com/file/d/sample-opp-2026/view",
        res_preview: "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 48.5,
        res_min_rank: "MEM",
        res_downloads: 1420,
        res_active: true
    },
    {
        res_id: "RES-2026-002",
        res_title: "康爾喜益生菌與百克斯全系列專業產品手冊",
        res_cat: "PDF",
        res_format: "PDF",
        res_drive_url: "https://drive.google.com/file/d/sample-product-handbook/view",
        res_preview: "https://images.unsplash.com/photo-1544717305-2782549b5136?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 18.2,
        res_min_rank: "MEM",
        res_downloads: 3890,
        res_active: true
    },
    {
        res_id: "RES-2026-003",
        res_title: "Ray 團隊專屬：高階合格經理門檻衝刺作戰方針",
        res_cat: "PPT",
        res_format: "PPTX",
        res_drive_url: "https://drive.google.com/file/d/sample-manager-strategy/view",
        res_preview: "https://images.unsplash.com/photo-1551836022-d5d88e9218df?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 24.0,
        res_min_rank: "MGR",
        res_downloads: 512,
        res_active: true
    },
    {
        res_id: "RES-2026-004",
        res_title: "社群朋友圈專用：餐包與健康飲高畫質宣傳圖卡包",
        res_cat: "GRAPHIC",
        res_format: "PNG",
        res_drive_url: "https://drive.google.com/file/d/sample-social-pack/view",
        res_preview: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 85.0,
        res_min_rank: "MEM",
        res_downloads: 2150,
        res_active: true
    },
    {
        res_id: "RES-2026-005",
        res_title: "核心領袖研討會：組織裂變與轉點對帳實戰精華",
        res_cat: "VIDEO",
        res_format: "MP4",
        res_drive_url: "https://drive.google.com/file/d/sample-video-masterclass/view",
        res_preview: "https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 420.0,
        res_min_rank: "DIR",
        res_downloads: 180,
        res_active: true
    },
    {
        res_id: "RES-2026-006",
        res_title: "藍鑽菁英高峰會：全球市場佈局與稅務合格講義",
        res_cat: "PDF",
        res_format: "PDF",
        res_drive_url: "https://drive.google.com/file/d/sample-diamond-tax/view",
        res_preview: "https://images.unsplash.com/photo-1454165804606-c3d57bc86b40?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 15.6,
        res_min_rank: "DIA",
        res_downloads: 65,
        res_active: true
    },
    {
        res_id: "RES-2026-007",
        res_title: "新進會員加盟與代領提貨授權書標準範本",
        res_cat: "FORM",
        res_format: "PDF",
        res_drive_url: "https://drive.google.com/file/d/sample-form-auth/view",
        res_preview: "https://images.unsplash.com/photo-1450133064473-71024230f91b?w=600&auto=format&fit=crop&q=60",
        res_size_mb: 2.1,
        res_min_rank: "MEM",
        res_downloads: 1950,
        res_active: true
    }
];

window.addEventListener('AppReady', function () {
    renderDashboard();

    // 即時搜尋過濾監聽
    $("#resourceSearchInput").on("keyup", function() {
        const keyword = $(this).val().toLowerCase();
        filterResources(keyword);
    });
});

/**
 * 驗證當前使用者是否有權限下載該素材
 */
function checkRankAccess(requiredRank) {
    const userLevel = RANK_HIERARCHY[currentUserRank]?.level || 1;
    const requiredLevel = RANK_HIERARCHY[requiredRank]?.level || 1;
    return userLevel >= requiredLevel;
}

/**
 * 切換當前使用者職級 (模擬登入狀態)
 */
function switchUserRank(rankCode, rankName) {
    currentUserRank = rankCode;
    $("#btnCurrentRank").html(`<i class="fa-solid fa-user-shield me-1"></i>${rankName}`);
    renderDashboard();
}

/**
 * 核心渲染函式 (卡片視圖與表格視圖雙軌同步)
 */
function renderDashboard() {
    renderKPIStats();
    renderGrid();
    renderTable();
}

/**
 * 渲染頂部 KPI 指標
 */
function renderKPIStats() {
    const total = resourceDataset.length;
    const totalDownloads = resourceDataset.reduce((acc, curr) => acc + curr.res_downloads, 0);
    const pptCount = resourceDataset.filter(r => r.res_cat === "PPT").length;
    const accessibleCount = resourceDataset.filter(r => checkRankAccess(r.res_min_rank)).length;

    $("#statTotalCount").text(total);
    $("#statTotalDownloads").text(totalDownloads.toLocaleString());
    $("#statPptCount").text(pptCount);
    $("#statAccessibleCount").text(`${accessibleCount} / ${total}`);
}

/**
 * 渲染視覺卡片網格 (Grid View)
 */
function renderGrid(filteredData = null) {
    const list = filteredData || getFilteredDataset();
    const container = $("#gridContainer");
    container.empty();

    if (list.length === 0) {
        container.html(`
            <div class="col-12 text-center py-5">
                <div class="text-muted mb-3"><i class="fa-solid fa-box-open fa-3x"></i></div>
                <h5 class="text-secondary">查無符合條件的教材資源</h5>
            </div>
        `);
        return;
    }

    list.forEach(item => {
        const hasAccess = checkRankAccess(item.res_min_rank);
        const formatClass = getFormatBadgeClass(item.res_format);

        const cardHtml = `
            <div class="col-12 col-sm-6 col-lg-4 col-xl-3">
                <div class="res-card">
                    <div class="res-card-img-wrap">
                        <img src="${item.res_preview}" class="res-card-img" alt="${item.res_title}">
                        <span class="res-badge-format ${formatClass}">${item.res_format}</span>
                        <span class="res-badge-rank">
                            <i class="fa-solid fa-shield-halved text-purple me-1"></i>${item.res_min_rank}+
                        </span>
                        ${!hasAccess ? `
                            <div class="res-lock-overlay">
                                <i class="fa-solid fa-lock fa-2x mb-2 text-warning"></i>
                                <div class="fw-bold small">需 ${item.res_min_rank} 職級解鎖</div>
                            </div>
                        ` : ''}
                    </div>
                    <div class="p-3 d-flex flex-column flex-grow-1">
                        <div class="text-secondary small mb-1">
                            <i class="fa-solid fa-fingerprint me-1"></i>${item.res_id} ｜ ${item.res_cat}
                        </div>
                        <h6 class="fw-bold text-white mb-2 text-truncate-2" style="min-height: 40px;" title="${item.res_title}">
                            ${item.res_title}
                        </h6>
                        <div class="d-flex justify-content-between align-items-center text-muted small mt-auto pt-2 border-top border-purple">
                            <span><i class="fa-solid fa-hard-drive me-1"></i>${item.res_size_mb} MB</span>
                            <span><i class="fa-solid fa-download me-1"></i>${item.res_downloads} 次</span>
                        </div>
                        <div class="d-flex gap-2 mt-3">
                            <button class="btn btn-purple-outline btn-sm flex-grow-1" onclick="openPreviewModal('${item.res_id}')">
                                <i class="fa-solid fa-eye me-1"></i>預覽
                            </button>
                            <button class="btn btn-outline-success btn-sm flex-grow-1" ${!hasAccess ? 'disabled' : ''} onclick="downloadResource('${item.res_id}')"><i class="fa-solid fa-download me-1"></i>下載</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        container.append(cardHtml);
    });
}

/**
 * 渲染資料表格 (DataTable View)
 */
function renderTable(filteredData = null) {
    const list = filteredData || getFilteredDataset();
    const tbody = $("#resourceTableBody");
    tbody.empty();

    list.forEach(item => {
        const hasAccess = checkRankAccess(item.res_min_rank);
        const formatClass = getFormatBadgeClass(item.res_format);

        const rowHtml = `
            <tr>
                <td><span class="badge bg-dark border border-purple">${item.res_id}</span></td>
                <td class="fw-bold text-white"><div class="cell-wrap">${item.res_title}</div></td>
                <td><span class="badge bg-purple bg-opacity-25 text-purple border border-purple">${item.res_cat}</span></td>
                <td><span class="badge ${formatClass}">${item.res_format}</span></td>
                <td>${item.res_size_mb} MB</td>
                <td>
                    <span class="badge ${hasAccess ? 'bg-success' : 'bg-warning text-dark'}">
                        ${item.res_min_rank}
                    </span>
                </td>
                <td>${item.res_downloads.toLocaleString()}</td>
                <td>
                    <span class="badge bg-success bg-opacity-25 text-success">
                        <i class="fa-solid fa-check me-1"></i>開放
                    </span>
                </td>
                <td class="text-end">
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <button class="btn btn-purple-outline btn-sm py-1 px-2" onclick="openPreviewModal('${item.res_id}')" title="預覽">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        <button class="btn btn-purple-primary btn-sm py-1 px-2" ${!hasAccess ? 'disabled' : ''} onclick="downloadResource('${item.res_id}')" title="下載">
                            <i class="fa-solid fa-download"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
        tbody.append(rowHtml);
    });

    const resDtConfig = {
        language: {
            search: "表格內快速過濾：",
            lengthMenu: "每頁顯示 _MENU_ 筆",
            info: "顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆教材",
            paginate: { first: "第一頁", last: "最後一頁", next: "下一頁", previous: "上一頁" }
        },
        pageLength: 10,
        ordering: true,
        scrollX: true,
        autoWidth: false,
        responsive: false,
        columns: [
            { width: '110px' },
            { width: '260px' },
            { width: '110px' },
            { width: '90px' },
            { width: '85px' },
            { width: '100px' },
            { width: '95px' },
            { width: '95px' },
            { width: '120px', orderable: false }
        ]
    };

    if (!dataTableResource) {
        dataTableResource = $('#tableResource').DataTable({
            ...resDtConfig,
            dom: '<"d-flex justify-content-between align-items-center mb-3"lf>rt<"d-flex justify-content-between align-items-center mt-3"ip>'
        });
    } else {
        dataTableResource.destroy();
        dataTableResource = $('#tableResource').DataTable(resDtConfig);
    }
}

/**
 * 格式徽章對應 Class
 */
function getFormatBadgeClass(format) {
    switch (format.toUpperCase()) {
        case 'PPTX':
        case 'PPT': return 'format-ppt';
        case 'PDF': return 'format-pdf';
        case 'MP4': return 'format-video';
        case 'PNG':
        case 'JPG': return 'format-graphic';
        case 'XLSX':
        case 'FORM': return 'format-form';
        default: return 'bg-secondary';
    }
}

/**
 * 依類別篩選資料
 */
function filterByCategory(cat) {
    currentCategory = cat;
    $("#categoryTabs .nav-link").removeClass("active");
    $(event.target).addClass("active");

    const filtered = getFilteredDataset();
    renderGrid(filtered);
    renderTable(filtered);
}

/**
 * 取得目前篩選條件下的資料
 */
function getFilteredDataset() {
    if (currentCategory === "ALL") {
        return resourceDataset;
    }
    return resourceDataset.filter(item => item.res_cat === currentCategory);
}

/**
 * 關鍵字即時搜尋過濾
 */
function filterResources(keyword) {
    const base = getFilteredDataset();
    const matched = base.filter(item => 
        item.res_title.toLowerCase().includes(keyword) ||
        item.res_id.toLowerCase().includes(keyword) ||
        item.res_cat.toLowerCase().includes(keyword)
    );
    renderGrid(matched);
    renderTable(matched);
}

/**
 * 切換視圖 (網格 / 表格)
 */
function toggleView(view) {
    currentView = view;
    if (view === 'GRID') {
        $("#gridContainer").removeClass("d-none");
        $("#tableContainer").addClass("d-none");
        $("#btnViewGrid").addClass("active");
        $("#btnViewTable").removeClass("active");
    } else {
        $("#gridContainer").addClass("d-none");
        $("#tableContainer").removeClass("d-none");
        $("#btnViewGrid").removeClass("active");
        $("#btnViewTable").addClass("active");
    }
}

/**
 * 開啟詳細預覽彈窗
 */
function openPreviewModal(resId) {
    const item = resourceDataset.find(r => r.res_id === resId);
    if (!item) return;

    const hasAccess = checkRankAccess(item.res_min_rank);

    $("#modalTitle").text(item.res_title);
    $("#modalPreviewImg").attr("src", item.res_preview);
    $("#modalFileSize").text(`${item.res_size_mb} MB`);
    $("#modalDownloads").text(`${item.res_downloads.toLocaleString()} 次`);
    $("#modalDriveUrl").text(item.res_drive_url);
    $("#modalFormatBadge").text(item.res_format).attr("class", `badge ${getFormatBadgeClass(item.res_format)}`);
    $("#modalRankBadge").text(`門檻職級：${item.res_min_rank} (${RANK_HIERARCHY[item.res_min_rank].name})`);

    if (hasAccess) {
        $("#modalRankAlert").addClass("d-none");
        $("#btnModalDownload").removeClass("disabled").attr("href", item.res_drive_url);
    } else {
        $("#modalRankAlert").removeClass("d-none");
        $("#btnModalDownload").addClass("disabled").attr("href", "#");
    }

    const modal = new bootstrap.Modal(document.getElementById('modalPreview'));
    modal.show();
}

/**
 * 模擬下載教材 (累加下載次數並開啟連結)
 */
function downloadResource(resId) {
    const item = resourceDataset.find(r => r.res_id === resId);
    if (!item) return;

    if (!checkRankAccess(item.res_min_rank)) {
        AppToast.error(`權限受限：您的職級 (${currentUserRank}) 未達該教材最低門檻 (${item.res_min_rank})！`);
        return;
    }

    item.res_downloads += 1;
    renderKPIStats();
    window.open(item.res_drive_url, '_blank');
}

/**
 * 開啟上架教材 Modal
 */
function openUploadModal() {
    const modal = new bootstrap.Modal(document.getElementById('modalUpload'));
    modal.show();
}

/**
 * 新增教材資料並同步更新視圖
 */
function submitResource() {
    const title = $("#formTitle").val();
    const cat = $("#formCategory").val();
    const format = $("#formFormat").val();
    const minRank = $("#formMinRank").val();
    const size = parseFloat($("#formSize").val()) || 1.0;
    const driveUrl = $("#formDriveUrl").val();
    const preview = $("#formPreview").val() || "https://images.unsplash.com/photo-1557804506-669a67965ba0?w=600&auto=format&fit=crop&q=60";

    if (!title || !driveUrl) {
        AppToast.warning("請填寫教材名稱與雲端下載連結！");
        return;
    }

    const newResource = {
        res_id: `RES-2026-00${resourceDataset.length + 1}`,
        res_title: title,
        res_cat: cat,
        res_format: format,
        res_drive_url: driveUrl,
        res_preview: preview,
        res_size_mb: size,
        res_min_rank: minRank,
        res_downloads: 0,
        res_active: true
    };

    resourceDataset.unshift(newResource);
    bootstrap.Modal.getInstance(document.getElementById('modalUpload')).hide();
    $("#formUploadResource")[0].reset();

    renderDashboard();
    AppToast.success("教材已成功同步至中台雲端資源庫！");
}

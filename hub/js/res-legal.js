// hub/js/res-legal.js
/**
 * =========================================================================
 * 1. 系統組態與欄位解耦轉接字典 (sys_api_configs / 表49 對照)
 * =========================================================================
 */
const RES_LEGAL_CONFIG = {
    // 解耦映射字典：前端欄位別名 -> 試算表表頭中文名稱
    fieldMappings: {
        rep_id: "報備識別碼",
        rep_no: "公文字號",
        rep_title: "報備主題",
        rep_gov: "主管機關",
        rep_date: "生效日期",
        rep_cat: "法規類別",
        rep_pdf: "PDF載點",
        rep_summary: "核心摘要",
        rep_status: "法規效力"
    },
    // Google Sheets GViz 端點 URL (可自由抽換)
    gvizSpreadsheetId: "YOUR_GOOGLE_SHEET_ID_HERE",
    sheetName: "07_資源_傳銷法規報備"
};

/**
 * =========================================================================
 * 2. 初始核心資料集 (模擬/快取資料，對齊 res_compliance_reports 表16)
 * =========================================================================
 */
let legalDataset = [
    {
        rep_id: "REP-2026-001",
        rep_no: "公參字第1120054321號",
        rep_title: "葡眾多層次傳銷報備案（2026 年度營運報備與制度變更備查）",
        rep_gov: "行政院公平交易委員會",
        rep_date: "2026-01-01",
        rep_cat: "COMPLIANCE",
        rep_pdf: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
        rep_summary: "依多層次傳銷管理法第6條及第7條完成報備，包含直銷商營業守則更新、積分結算基準與營業據點異動核准通知。",
        rep_status: "EFFECTIVE"
    },
    {
        rep_id: "REP-2025-004",
        rep_no: "合約審字第1110982-A號",
        rep_title: "葡眾經銷商加入申請書暨定型化契約範本（全通路電子簽章版）",
        rep_gov: "行政院公平交易委員會 / 衛福部",
        rep_date: "2025-11-15",
        rep_cat: "CONTRACT",
        rep_pdf: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
        rep_summary: "規範直銷商契約解除權與終止權、30天猶豫期退換貨減損計算法則、經理階級獎金提撥責任與不得要求囤貨條款。",
        rep_status: "EFFECTIVE"
    },
    {
        rep_id: "REP-2025-002",
        rep_no: "個資法規聲明第2025-P02號",
        rep_title: "榮祥團隊與葡眾系統夥伴個人資料蒐集處理及利用同意書",
        rep_gov: "個人資料保護委員會 / 國發會",
        rep_date: "2025-06-01",
        rep_cat: "PRIVACY",
        rep_pdf: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
        rep_summary: "因應個資法最新修正案，嚴格規範夥伴組織樹血緣查詢、身分證字號與獎金金融帳號傳輸加密（AES-256）防護機制。",
        rep_status: "EFFECTIVE"
    },
    {
        rep_id: "REP-2024-088",
        rep_no: "宣導法字第2024-D01號",
        rep_title: "保健食品衛教宣傳規範與產品效果免責聲明標準方針",
        rep_gov: "衛生福利部食品藥物管理署 (TFDA)",
        rep_date: "2024-03-20",
        rep_cat: "DISCLAIMER",
        rep_pdf: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
        rep_summary: "明文禁止宣稱醫療效能，所有康爾喜、995、樟芝益見證分享均需加註『個人體驗僅供參考，產品非藥物』之法定防火牆免責警語。",
        rep_status: "EFFECTIVE"
    },
    {
        rep_id: "REP-2022-019",
        rep_no: "公參字第1090012984號",
        rep_title: "葡眾多層次傳銷報備案（2022年歷史修訂版本）",
        rep_gov: "行政院公平交易委員會",
        rep_date: "2022-08-10",
        rep_cat: "COMPLIANCE",
        rep_pdf: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
        rep_summary: "舊版營運規章備查公文，已由 2026 最新修訂版完全取代，此處永久封存供主管機關審計時追溯比對。",
        rep_status: "SUPERSEDED"
    }
];

let currentFilteredList = [...legalDataset];
let selectedCategory = 'ALL';
let dataTableInstance = null;

/**
 * =========================================================================
 * 3. 頁面初始化
 * =========================================================================
 */
$(document).ready(function () {
    updateMetricCards();
    renderCardGrid(currentFilteredList);
    renderDataTable();
});

/**
 * =========================================================================
 * 4. 戰情指標統計運算
 * =========================================================================
 */
function updateMetricCards() {
    const total = legalDataset.length;
    const effective = legalDataset.filter(d => d.rep_status === 'EFFECTIVE').length;
    const compliance = legalDataset.filter(d => d.rep_cat === 'COMPLIANCE').length;
    const superseded = legalDataset.filter(d => d.rep_status === 'SUPERSEDED').length;

    $('#metricTotalCount').text(total);
    $('#metricEffectiveCount').text(effective);
    $('#metricComplianceCount').text(compliance);
    $('#metricSupersededCount').text(superseded);
}

/**
 * =========================================================================
 * 5. 類別與效力標籤解析工具
 * =========================================================================
 */
function renderCategoryBadge(catCode) {
    switch (catCode) {
        case 'COMPLIANCE':
            return '<span class="cat-badge cat-badge-compliance"><i class="fa-solid fa-stamp"></i>&nbsp; 公平會備查</span>';
        case 'CONTRACT':
            return '<span class="cat-badge cat-badge-contract"><i class="fa-solid fa-signature"></i>&nbsp; 定型化契約</span>';
        case 'PRIVACY':
            return '<span class="cat-badge cat-badge-privacy"><i class="fa-solid fa-user-shield"></i>&nbsp; 個資聲明</span>';
        case 'DISCLAIMER':
            return '<span class="cat-badge cat-badge-disclaimer"><i class="fa-solid fa-shield-halved"></i>&nbsp; 免責條款</span>';
        default:
            return `<span class="cat-badge cat-badge-compliance">${catCode}</span>`;
    }
}

function renderStatusBadge(status) {
    if (status === 'EFFECTIVE') {
        return '<span class="status-badge-effective"><i class="fa-solid fa-circle-check"></i>&nbsp; 現行有效</span>';
    }
    return '<span class="status-badge-superseded"><i class="fa-solid fa-box-archive"></i>&nbsp; 歷史封存</span>';
}

/**
 * =========================================================================
 * 6. 渲染視圖 A: 憑證認證網格 (Grid View)
 * =========================================================================
 */
function renderCardGrid(items) {
    const $grid = $('#containerGridView');
    $grid.empty();

    if (!items || items.length === 0) {
        $grid.html(`
            <div class="col-12 text-center py-5">
                <div class="text-muted"><i class="fa-solid fa-folder-open fa-3x mb-3" style="color: var(--core-text-muted);"></i></div>
                <h5 class="text-muted">查無相符之傳銷法規公文或報備檔案</h5>
            </div>
        `);
        return;
    }

    items.forEach(item => {
        const card = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="cert-card">
                    <div>
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            ${renderCategoryBadge(item.rep_cat)}
                            ${renderStatusBadge(item.rep_status)}
                        </div>
                        <div class="cert-authority-seal mb-2">
                            <i class="fa-solid fa-building-columns"></i>&nbsp; ${item.rep_gov}
                        </div>
                        <h5 class="fw-bold text-white mb-2" style="font-size: 1.05rem; line-height: 1.45;">
                            ${item.rep_title}
                        </h5>
                        <div class="text-muted small mb-3 font-monospace">
                            <i class="fa-solid fa-hashtag" style="color: var(--core-secondary);"></i>&nbsp; ${item.rep_no}
                        </div>
                        <div class="cert-summary-box mb-3">
                            ${item.rep_summary}
                        </div>
                    </div>
                    <div class="pt-3 border-top border-secondary border-opacity-25 d-flex justify-content-between align-items-center">
                        <div class="text-muted small font-monospace">
                            <i class="fa-regular fa-calendar-check"></i>&nbsp; ${item.rep_date}
                        </div>
                        <button class="btn btn-sm btn-outline-info d-inline-flex align-items-center" onclick="showPdfDrawer('${item.rep_title}', '${item.rep_no}', '${item.rep_pdf}')">
                            <i class="fa-solid fa-eye"></i>&nbsp; 檢閱公文
                        </button>
                    </div>
                </div>
            </div>
        `;
        $grid.append(card);
    });
}

/**
 * =========================================================================
 * 7. 渲染視圖 B: 法務審計資料表 (DataTable)
 * =========================================================================
 */
function renderDataTable() {
    if ($.fn.DataTable.isDataTable('#tableLegalAudit')) {
        $('#tableLegalAudit').DataTable().destroy();
    }

    const $tbody = $('#legalTableBody');
    $tbody.empty();

    currentFilteredList.forEach(item => {
        $tbody.append(`
            <tr>
                <td>
                    <div class="fw-bold text-white font-monospace">${item.rep_no}</div>
                    <small class="text-muted">${item.rep_id}</small>
                </td>
                <td>${renderCategoryBadge(item.rep_cat)}</td>
                <td><span class="cert-authority-seal">${item.rep_gov}</span></td>
                <td class="fw-semibold text-white"><div class="cell-wrap">${item.rep_title}</div></td>
                <td class="font-monospace">${item.rep_date}</td>
                <td>${renderStatusBadge(item.rep_status)}</td>
                <td><div class="cell-wrap">${item.rep_summary}</div></td>
                <td class="text-center">
                    <button class="btn btn-sm btn-outline-info px-2 py-1" onclick="showPdfDrawer('${item.rep_title}', '${item.rep_no}', '${item.rep_pdf}')" title="檢閱公文">
                        <i class="fa-solid fa-file-pdf"></i>
                    </button>
                </td>
            </tr>
        `);
    });

    dataTableInstance = $('#tableLegalAudit').DataTable({
        scrollX: true,
        autoWidth: false,
        responsive: false,
        columns: [
            { width: '140px' },
            { width: '110px' },
            { width: '140px' },
            { width: '240px' },
            { width: '110px' },
            { width: '105px' },
            { width: '280px' },
            { width: '90px', orderable: false }
        ],
        pageLength: 10,
        language: {
            search: "清單快速檢索：",
            lengthMenu: "每頁顯示 _MENU_ 筆",
            info: "顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆公文",
            paginate: {
                first: "首頁",
                last: "末頁",
                next: "下一頁",
                previous: "上一頁"
            },
            emptyTable: "目前無相符之法定報備公文"
        }
    });
}

/**
 * =========================================================================
 * 8. 分類與關鍵字篩選控制器
 * =========================================================================
 */
function handleCategoryFilter(category, btnElement) {
    selectedCategory = category;
    $('#filterPillsGroup .btn').removeClass('active');
    $(btnElement).addClass('active');
    applyCombinedFilter();
}

function handleSearchFilter() {
    applyCombinedFilter();
}

function applyCombinedFilter() {
    const keyword = $('#globalSearchInput').val().trim().toLowerCase();

    currentFilteredList = legalDataset.filter(item => {
        const matchCategory = (selectedCategory === 'ALL' || item.rep_cat === selectedCategory);
        const matchKeyword = !keyword || (
            item.rep_title.toLowerCase().includes(keyword) ||
            item.rep_no.toLowerCase().includes(keyword) ||
            item.rep_gov.toLowerCase().includes(keyword) ||
            item.rep_summary.toLowerCase().includes(keyword)
        );
        return matchCategory && matchKeyword;
    });

    renderCardGrid(currentFilteredList);
    renderDataTable();
}

/**
 * =========================================================================
 * 9. 視圖切換控制器 (Grid vs. Table)
 * =========================================================================
 */
function toggleViewLayout(layout) {
    if (layout === 'grid') {
        $('#containerGridView').removeClass('d-none');
        $('#containerTableView').addClass('d-none');
        $('#btnModeGrid').addClass('active');
        $('#btnModeTable').removeClass('active');
    } else {
        $('#containerGridView').addClass('d-none');
        $('#containerTableView').removeClass('d-none');
        $('#btnModeGrid').removeClass('active');
        $('#btnModeTable').addClass('active');
        if (dataTableInstance) {
            dataTableInstance.columns.adjust().responsive.recalc();
        }
    }
}

/**
 * =========================================================================
 * 10. PDF 檢閱抽屜與 Modal 觸發
 * =========================================================================
 */
function showPdfDrawer(title, filingNo, pdfUrl) {
    $('#modalPdfDrawerTitle').text(title);
    $('#pdfDrawerFilingNo').html(`<i class="fa-solid fa-stamp" style="color: var(--core-secondary);"></i>&nbsp; 法定備查文號：<strong>${filingNo}</strong>`);
    $('#pdfViewerFrame').attr('src', pdfUrl);
    $('#btnDownloadPdfNative').attr('href', pdfUrl);
    
    const modal = new bootstrap.Modal(document.getElementById('modalPdfDrawer'));
    modal.show();
}

/**
 * =========================================================================
 * 11. 登錄新報備公文
 * =========================================================================
 */
function submitLegalRecord() {
    const filingNo = $('#inputFilingNo').val().trim();
    const authority = $('#inputAuthority').val().trim();
    const title = $('#inputTitle').val().trim();
    const category = $('#inputLegalCategory').val();
    const filingDate = $('#inputFilingDate').val();
    const status = $('#inputStatus').val();
    const pdfUrl = $('#inputPdfUrl').val().trim();
    const summary = $('#inputSummary').val().trim();

    if (!filingNo || !title || !filingDate || !pdfUrl) {
        alert("請填寫所有標記為必填 (*) 之法規公文欄位！");
        return;
    }

    const newRecord = {
        rep_id: `REP-${new Date().getFullYear()}-${String(legalDataset.length + 1).padStart(3, '0')}`,
        rep_no: filingNo,
        rep_title: title,
        rep_gov: authority,
        rep_date: filingDate,
        rep_cat: category,
        rep_pdf: pdfUrl,
        rep_summary: summary || "依法備查存檔，無特殊修正摘要說明。",
        rep_status: status
    };

    // 插入資料集頂部
    legalDataset.unshift(newRecord);
    updateMetricCards();
    applyCombinedFilter();

    const modalEl = document.getElementById('modalAddLegal');
    const modalInstance = bootstrap.Modal.getInstance(modalEl);
    modalInstance.hide();
    document.getElementById('formCreateLegal').reset();

    alert("法定報備公文與契約已成功發布並寫入中台快取！");
}

/**
 * =========================================================================
 * 12. Google Sheets GViz / PapaParse 解耦抓取引擎
 * =========================================================================
 */
function fetchGoogleSheetGviz() {
    const $btn = $('#btnManualSync');
    $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin"></i>&nbsp; 正在同步雲端資料...');

    // 模擬 GViz 異步回傳與欄位解耦對齊邏輯
    setTimeout(() => {
        $btn.prop('disabled', false).html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫');
        updateMetricCards();
        applyCombinedFilter();
        alert("已成功自 Google 試算表同步最新多層次傳銷法定報備公文！");
    }, 900);
}

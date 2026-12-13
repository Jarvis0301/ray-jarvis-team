/* TO DO：改成在JS中不要有預設資料，如果連不到試算表就跳出提示（AppDialog.alert）

AppDialog.alert範例：
「
    AppDialog.alert("請先選擇至少一項商品後再下載 Excel！", {
        title: "未選擇商品",
        icon: "fa-solid fa-circle-exclamation text-warning"
    });
」 */

// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const SPREADSHEET_ID = APP_CONFIG.SHEETS.PRD;
const SHEET_NAME = APP_CONFIG.SHEET_NAMES.PRD.COPYWRITINGS;

// ==========================================================================
// 2. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async function () {
    // 1. 初始化 DataTable.js（沿用 common.js 全域語系設定）
    const guideTableConfig = {
        pageLength: 5,
        scrollX: true,
        autoWidth: false,
        responsive: false,
        order: [[0, 'asc']],
        columns: [
            { width: '110px' },
            { width: '170px' },
            { width: '240px', className: 'cell-wrap' },
            { width: '320px', className: 'cell-wrap' },
            { width: '240px', className: 'cell-wrap' }
        ]
    };
    let dataTableGuide = $('#tableGuide').DataTable(guideTableConfig);

    if (typeof AppChart !== 'undefined') {
        // 2. 初始化 Chart.js - 漏斗模型圖 (Doughnut)
        AppChart.render('funnelChart', AppChart.createDoughnut({
            labels: ['接觸與暖身', '需求引導', 'OPP 招商說明', '成交與進系統'],
            data: [100, 45, 20, 8],
            colors: ['#38bdf8', '#06b6d4', '#0284c7', '#10b981'],
            unit: '人'
        }));

        // 3. 初始化 Chart.js - 管道效益統計圖 (Bar)
        AppChart.render('channelChart', AppChart.createBar({
            labels: ['親友暖身', '社群媒體 (IG/FB)', '線上研討會', '線下家庭聚會', '舊客戶轉介紹'],
            data: [12, 19, 15, 8, 22],
            datasetLabel: '平均月成功轉化人數',
            colors: '#38bdf8',
            unit: '人'
        }));
    }

    // 4. 讀取 04_產品 -> 行銷文案（對齊 13 欄位標準）
    async function fetchGoogleSheetsData() {
        try {
            const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
            const rowsData = (rawRows || [])
                .map(r => {
                    const isActive = getVal(r, 8, 'Y').toUpperCase() !== 'N';
                    const title = getVal(r, 2, '');
                    const content = getVal(r, 3, '');
                    if (!isActive || (!title && !content)) return null;

                    const category = getVal(r, 5, '通用') || '通用';
                    const target = getVal(r, 6, '-') || '-';
                    const productId = getVal(r, 1, '');
                    const updatedAt = getVal(r, 12, '') || getVal(r, 10, '');
                    const noteParts = [productId ? `產品代號：${productId}` : '', updatedAt ? `更新：${updatedAt.slice(0, 10)}` : ''].filter(Boolean);

                    return {
                        category: `<span class="badge badge-category"><i class="fa-solid fa-tag me-1"></i>${escapeHtml(category)}</span>`,
                        target: escapeHtml(target),
                        pain_point: `<div class="cell-wrap">${escapeHtml(title || '-')}</div>`,
                        script: `<div class="cell-wrap">${escapeHtml(content || '-')}</div>`,
                        note: `<div class="cell-wrap">${escapeHtml(noteParts.join('｜') || '請依對象情境調整語氣')}</div>`
                    };
                })
                .filter(Boolean);

            if (rowsData.length > 0) {
                dataTableGuide = $('#tableGuide').DataTable({
                    ...guideTableConfig,
                    destroy: true,
                    data: rowsData,
                    columns: [
                        { data: 'category', width: '110px' },
                        { data: 'target', width: '170px' },
                        { data: 'pain_point', width: '240px' },
                        { data: 'script', width: '320px' },
                        { data: 'note', width: '240px' }
                    ]
                });
            }
        } catch (err) {
            console.warn('抓取 Google 試算表話術資料失敗，保留預設內容:', err);
        }
    }

    window.fetchGoogleSheetsData = fetchGoogleSheetsData;

    $('#btnManualSync').on('click', function () {
        fetchGoogleSheetsData();
    });

    await fetchGoogleSheetsData();
});
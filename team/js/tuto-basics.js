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
const SPREADSHEET_ID = APP_CONFIG.SHEETS.RES;
const SHEET_NAME = APP_CONFIG.SHEET_NAMES.RES.RESOURCES;

// ==========================================================================
// 2. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async function () {
    // 1. 初始化 DataTable.js (暗黑主題配對)
    let dataTableMaterials = $('#tableMaterials').DataTable();

    // 2. 初始化 Chart.js (學習進度圓弧圖)
    if (typeof AppChart !== 'undefined') {
        const progressCfg = AppChart.createDoughnut({
            labels: ['已通關階段', '未解鎖階段'],
            data: [75, 25],
            colors: ['#38bdf8', '#334155'],
            cutout: '75%',
            unit: '%'
        });
        progressCfg.options.plugins.legend.display = false;
        AppChart.render('learningProgressChart', progressCfg);
    }

    // 3. 讀取 07_資源 -> 雲端資源（對齊 14 欄位結構）
    async function fetchGoogleSheetsData() {
        try {
            const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
            const rowsData = (rawRows || [])
                .map(r => {
                    const title = getVal(r, 1, '');
                    const isActiveRaw = getVal(r, 9, 'Y').toUpperCase();
                    const isActive = (isActiveRaw === '' || isActiveRaw === 'Y' || isActiveRaw === 'TRUE' || isActiveRaw === '1' || isActiveRaw === '是');
                    if (!title || !isActive) return null;

                    const category = getVal(r, 2, '通用');
                    const format = getVal(r, 3, 'PDF').toUpperCase();
                    const downloadUrl = getVal(r, 4, '#') || '#';
                    const stage = getVal(r, 7, '全部夥伴') || '全部夥伴';
                    const fileSize = getVal(r, 6, '');
                    const usage = fileSize && fileSize !== '0' ? `檔案大小 ${fileSize} MB` : '自學研讀';

                    return {
                        title: `<span class="fw-bold text-white"><i class="fa-regular fa-file text-info me-1"></i>${escapeHtml(title)}</span>`,
                        category: `<span class="badge badge-primary">${escapeHtml(category)}</span>`,
                        format: escapeHtml(format),
                        stage: escapeHtml(stage),
                        usage: escapeHtml(usage),
                        action: `<a href="${escapeHtml(downloadUrl)}" class="btn btn-outline-success btn-sm" target="_blank" rel="noopener"><i class="fa-solid fa-download me-1"></i>下載</a>`
                    };
                })
                .filter(Boolean);

            if (rowsData.length > 0) {
                dataTableMaterials = $('#tableMaterials').DataTable({
                    destroy: true,
                    data: rowsData,
                    columns: [
                        { data: 'title' },
                        { data: 'category' },
                        { data: 'format' },
                        { data: 'stage' },
                        { data: 'usage' },
                        { data: 'action', orderable: false }
                    ]
                });
            }
        } catch (err) {
            console.warn('Google 試算表動態同步失敗，保留預設資料：', err);
        }
    }

    window.fetchGoogleSheetsData = fetchGoogleSheetsData;

    // 按鈕觸發同步
    $('#btnManualSync').on('click', function () {
        fetchGoogleSheetsData();
    });

    await fetchGoogleSheetsData();
});
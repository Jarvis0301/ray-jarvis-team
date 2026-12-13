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
const SHEET_NAME = APP_CONFIG.SHEET_NAMES.RES.EVENTS;

// ==========================================================================
// 2. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async function () {
    // 1. 初始化 DataTable.js 最新動態表格（沿用 common.js 全域語系與預設設定）
    let dataTableEvents = $('#tableEvents').DataTable({
        pageLength: 5,
        lengthChange: false,
        searching: true,
        ordering: true,
        info: false
    });

    // 2. 初始化 Chart.js 健康防護矩陣雷達圖
    if (typeof AppChart !== 'undefined') {
        AppChart.render('healthRadarChart', AppChart.createRadar({
            labels: ['消化道保健', '全能免疫防護', '精力與體質調節', '晶亮守護', '循環順暢', '骨骼與關鍵'],
            datasets: [{
                label: '產品配方覆蓋率 (%)',
                data: [98, 95, 90, 88, 85, 92],
                color: '#10b981'
            }],
            maxVal: 100,
            unit: '%'
        }));
    }

    // 3. 讀取 07_資源 -> 活動講座（APP_CONFIG.SHEETS.RES）
    async function fetchGoogleSheetsData() {
        try {
            const rawRows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
            const rowsData = (rawRows || [])
                .map(r => {
                    const title = getVal(r, 4, '');
                    if (!title) return null;
                    const region = getVal(r, 1, '線上');
                    const evtType = getVal(r, 5, '活動講座');
                    const startStr = getVal(r, 12, '');
                    const dateOnly = startStr ? startStr.replace(/\//g, '-').slice(0, 10) : '--';
                    const location = getVal(r, 14, '') || region;
                    const status = getVal(r, 21, '報名中');
                    const isOpen = !['已結束', '已取消', 'CLOSED', 'CANCELLED'].includes(status.toUpperCase());

                    return {
                        date: escapeHtml(dateOnly),
                        category: `<span class="badge badge-primary-subtle">${escapeHtml(evtType)}</span>`,
                        title: escapeHtml(title),
                        location: escapeHtml(location),
                        status: isOpen
                            ? `<a href="evt-events.html" class="btn btn-sm btn-primary"><i class="fa-solid fa-pen-to-square me-1"></i>${escapeHtml(status || '報名中')}</a>`
                            : `<span class="badge badge-secondary-subtle">${escapeHtml(status)}</span>`
                    };
                })
                .filter(Boolean);

            if (rowsData.length > 0) {
                dataTableEvents = $('#tableEvents').DataTable({
                    destroy: true,
                    pageLength: 5,
                    lengthChange: false,
                    searching: true,
                    ordering: true,
                    info: false,
                    data: rowsData,
                    columns: [
                        { data: 'date' },
                        { data: 'category' },
                        { data: 'title' },
                        { data: 'location' },
                        { data: 'status', orderable: false }
                    ]
                });
            }
        } catch (err) {
            console.warn('活動講座雲端資料載入失敗，保留預設靜態內容：', err);
        }
    }

    window.fetchGoogleSheetsData = fetchGoogleSheetsData;
    await fetchGoogleSheetsData();
});
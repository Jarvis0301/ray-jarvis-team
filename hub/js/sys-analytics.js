// hub/js/sys-analytics.js
/**
 * 流量分析模組前端引擎 (H76000 / sys-analytics.html)
 * 遵循 4 個空白縮排、欄位解耦與 DataTable.js / Chart.js 規範
 */
const AnalyticsEngine = (function() {
    let trendChartInstance = null;
    let shareChartInstance = null;
    let dataTableDailyStats = null;

    // 欄位解耦對映表 (對接 sys_api_configs)
    const FIELD_MAPPINGS = {
        stat_date: ["統計日期", "日期", "Date"],
        total_pv: ["總瀏覽量", "PV", "TotalPV"],
        total_uv: ["獨立訪客", "UV", "TotalUV"],
        public_pv: ["公開瀏覽", "PublicPV"],
        team_pv: ["團隊PV", "TeamPV"],
        hub_pv: ["戰情室PV", "HubPV"],
        new_leads_count: ["新進名單", "LeadsCount"],
        active_logins: ["活躍登入", "Logins"],
        calculated_at: ["計算時間", "Timestamp"]
    };

    const mockDataset = [
        { stat_date: "2026-08-16", total_pv: 18450, total_uv: 4820, public_pv: 8200, team_pv: 6450, hub_pv: 3800, new_leads_count: 78, active_logins: 210, calculated_at: "15:30" },
        { stat_date: "2026-08-15", total_pv: 17200, total_uv: 4500, public_pv: 7800, team_pv: 6000, hub_pv: 3400, new_leads_count: 65, active_logins: 195, calculated_at: "23:59" },
        { stat_date: "2026-08-14", total_pv: 16900, total_uv: 4350, public_pv: 7500, team_pv: 5900, hub_pv: 3500, new_leads_count: 70, active_logins: 188, calculated_at: "23:59" },
        { stat_date: "2026-08-13", total_pv: 15800, total_uv: 4100, public_pv: 7000, team_pv: 5500, hub_pv: 3300, new_leads_count: 58, active_logins: 172, calculated_at: "23:59" },
        { stat_date: "2026-08-12", total_pv: 19100, total_uv: 5100, public_pv: 8500, team_pv: 6800, hub_pv: 3800, new_leads_count: 85, active_logins: 230, calculated_at: "23:59" },
        { stat_date: "2026-08-11", total_pv: 16400, total_uv: 4200, public_pv: 7300, team_pv: 5800, hub_pv: 3300, new_leads_count: 62, active_logins: 180, calculated_at: "23:59" },
        { stat_date: "2026-08-10", total_pv: 14600, total_uv: 3850, public_pv: 6500, team_pv: 5100, hub_pv: 3000, new_leads_count: 54, active_logins: 165, calculated_at: "23:59" }
    ];

    function initCharts() {
        if (typeof AppChart === 'undefined') return;
        trendChartInstance = AppChart.render('analyticsTrendChart', AppChart.createMultiLine({
            labels: mockDataset.map(d => d.stat_date).reverse(),
            datasets: [
                { label: '總瀏覽量 (PV)', data: mockDataset.map(d => d.total_pv).reverse(), color: '#a855f7' },
                { label: '獨立訪客 (UV)', data: mockDataset.map(d => d.total_uv).reverse(), color: '#ec4899' }
            ],
            unit: '次'
        }));

        shareChartInstance = AppChart.render('analyticsShareChart', AppChart.createDoughnut({
            labels: ['公開官網 (Public)', '團隊推廣 (Team)', '核心戰情 (Hub)'],
            data: [45, 35, 20],
            colors: ['#a855f7', '#ec4899', '#38bdf8'],
            unit: '%'
        }));
    }

    function initDataTable(dataset) {
        dataTableDailyStats = $('#tableDailyStats').DataTable({
            data: dataset,
            columns: [
                { data: 'stat_date' },
                { data: 'total_pv', render: $.fn.dataTable.render.number(',', '.', 0) },
                { data: 'total_uv', render: $.fn.dataTable.render.number(',', '.', 0) },
                { data: 'public_pv', render: $.fn.dataTable.render.number(',', '.', 0) },
                { data: 'team_pv', render: $.fn.dataTable.render.number(',', '.', 0) },
                { data: 'hub_pv', render: $.fn.dataTable.render.number(',', '.', 0) },
                { data: 'new_leads_count' },
                { data: 'active_logins' },
                { data: 'calculated_at' }
            ],
            order: [[0, 'desc']],
            pageLength: 5,
            lengthChange: false,
            searching: false,
            info: false,
            language: {
                paginate: {
                    previous: '<i class="fa-solid fa-chevron-left"></i>',
                    next: '<i class="fa-solid fa-chevron-right"></i>'
                }
            }
        });
    }

    function bindEvents() {
        $('#btnManualSync').on('click', function() {
            const $badge = $('#syncStatusBadge');
            $badge.html('<i class="fa-solid fa-spinner me-1"></i>同步資料庫中...');
            setTimeout(() => {
                $badge.html('<i class="fa-solid fa-circle-check text-success me-1"></i>資料即時同步完成');
            }, 800);
        });
    }

    function init() {
        initCharts();
        initDataTable(mockDataset);
        bindEvents();
    }

    return {
        init: init
    };
})();

window.addEventListener('AppReady', function () {
    AnalyticsEngine.init();
});

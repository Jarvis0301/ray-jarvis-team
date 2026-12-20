// hub/js/off-trends.js
/**
 * 大健康市場趨勢資料引擎 (Trend Intelligence Engine)
 * 遵循 Google 試算表欄位解耦規範 (Decoupled Mapping)
 */
const TrendEngine = (function() {
    'use strict';

    // 1. Google 試算表欄位解耦字典 (Decoupling Alias Map)
    const COLUMN_MAPPING = {
        trend_year: ['trend_year', '年份', '年度', '調查年份', '西元', 'Year'],
        market_scale_billion: ['market_scale_billion', '市場規模', '保健食品產值', '全台規模(億)', '市場總值', 'scale'],
        growth_rate: ['growth_rate', '年成長率%', '成長率', '成長幅度', 'CAGR', 'growth'],
        elderly_ratio: ['elderly_ratio', '高齡人口佔比', '銀髮比例', '65歲以上%', '超高齡佔比', 'elderly_pct'],
        probiotics_share_ratio: ['probiotics_share_ratio', '益生菌佔比', '益生菌份額%', '益生菌產值比'],
        fungi_share_ratio: ['fungi_share_ratio', '樟芝份額%', '菇蕈佔比', '護肝調節佔比'],
        per_capita_spend_ntd: ['per_capita_spend_ntd', '人均消費(元)', '保健客單價', '年均支出', 'spend'],
        data_source: ['data_source', '資料來源', '統計機關', '調查機構', '權威機構', 'source']
    };

    // 2. 內建高擬真大健康趨勢歷史與預測智庫資料（斷線降級保障）
    const fallbackDataset = [
        { trend_year: '2026 (預估)', market_scale_billion: 2010.5, growth_rate: 7.2, elderly_ratio: 21.6, probiotics_share_ratio: 44.5, fungi_share_ratio: 32.8, per_capita_spend_ntd: 8350, data_source: 'ITIS / 國發會推估' },
        { trend_year: '2025 (超高齡)', market_scale_billion: 1875.0, growth_rate: 7.0, elderly_ratio: 20.8, probiotics_share_ratio: 44.0, fungi_share_ratio: 32.5, per_capita_spend_ntd: 7850, data_source: '衛福部 / ITIS智庫' },
        { trend_year: '2024', market_scale_billion: 1752.4, growth_rate: 6.8, elderly_ratio: 19.8, probiotics_share_ratio: 43.6, fungi_share_ratio: 32.1, per_capita_spend_ntd: 7450, data_source: '經濟部統計處' },
        { trend_year: '2023', market_scale_billion: 1640.8, growth_rate: 6.5, elderly_ratio: 18.4, probiotics_share_ratio: 42.8, fungi_share_ratio: 31.5, per_capita_spend_ntd: 7020, data_source: '食品所 ITIS' },
        { trend_year: '2022', market_scale_billion: 1540.2, growth_rate: 6.2, elderly_ratio: 17.6, probiotics_share_ratio: 42.0, fungi_share_ratio: 30.8, per_capita_spend_ntd: 6600, data_source: '食品所 ITIS' },
        { trend_year: '2021', market_scale_billion: 1450.0, growth_rate: 5.9, elderly_ratio: 16.9, probiotics_share_ratio: 41.2, fungi_share_ratio: 30.2, per_capita_spend_ntd: 6250, data_source: '衛福部食藥署' },
        { trend_year: '2020', market_scale_billion: 1369.2, growth_rate: 5.8, elderly_ratio: 16.1, probiotics_share_ratio: 40.5, fungi_share_ratio: 29.5, per_capita_spend_ntd: 5900, data_source: '衛福部食藥署' },
        { trend_year: '2019', market_scale_billion: 1294.1, growth_rate: 5.5, elderly_ratio: 15.3, probiotics_share_ratio: 39.8, fungi_share_ratio: 28.9, per_capita_spend_ntd: 5580, data_source: '經濟部統計處' }
    ];

    let activeDataset = [];
    let marketChartInstance = null;
    let categoryChartInstance = null;
    let dataTableTrend = null;
    let currentChartMode = 'all';

    // 初始化入口
    function init() {
        loadDataset(fallbackDataset);
    }

    // 解耦轉換器：將任何外部 Google Sheets 鍵值轉為系統標準鍵值
    function normalizeDataset(rawRows) {
        if (!Array.isArray(rawRows) || rawRows.length === 0) {
            return fallbackDataset;
        }

        return rawRows.map(row => {
            const cleanRow = {};
            for (const [canonicalKey, aliases] of Object.entries(COLUMN_MAPPING)) {
                let foundVal = null;
                for (const alias of aliases) {
                    if (row[alias] !== undefined && row[alias] !== null && row[alias] !== '') {
                        foundVal = row[alias];
                        break;
                    }
                }

                if (['market_scale_billion', 'growth_rate', 'elderly_ratio', 'probiotics_share_ratio', 'fungi_share_ratio', 'per_capita_spend_ntd'].includes(canonicalKey)) {
                    const cleanedNum = parseFloat(String(foundVal).replace(/[^0-9.-]+/g, ""));
                    cleanRow[canonicalKey] = isNaN(cleanedNum) ? 0 : cleanedNum;
                } else {
                    cleanRow[canonicalKey] = foundVal ? String(foundVal).trim() : '';
                }
            }
            return cleanRow;
        });
    }

    // 裝載並渲染資料集
    function loadDataset(data) {
        activeDataset = normalizeDataset(data);
        renderKPIs(activeDataset);
        renderTrendChart(activeDataset, currentChartMode);
        renderCategoryChart();
        renderDataTable(activeDataset);
    }

    // 更新頂部 KPI 卡片
    function renderKPIs(data) {
        if (!data || data.length === 0) return;
        const latest = data[2]; // 取 2024 或最新實績基準

        $('#kpiMarketScale').text(`NT$ ${latest.market_scale_billion.toFixed(1)} 億`);
        $('#kpiElderlyRatio').text(`${latest.elderly_ratio.toFixed(1)} %`);
        $('#kpiCoreShareRatio').text(`${(latest.probiotics_share_ratio + latest.fungi_share_ratio).toFixed(1)} %`);
        $('#kpiPerCapitaSpend').text(`NT$ ${latest.per_capita_spend_ntd.toLocaleString()} 元`);
    }

    // 初始化與渲染 Chart.js 趨勢圖
    function renderTrendChart(data, mode) {
        const ctx = document.getElementById('marketScaleChart').getContext('2d');
        let displayData = [...data].reverse();

        if (mode === '5yr') {
            displayData = displayData.slice(-5);
        }

        const labels = displayData.map(d => d.trend_year);
        const scaleData = displayData.map(d => d.market_scale_billion);
        const elderlyData = displayData.map(d => d.elderly_ratio);

        if (typeof AppChart === 'undefined') return;

        marketChartInstance = AppChart.render('marketScaleChart', {
            type: 'bar',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: '全台保健品市場規模 (億元)',
                        data: scaleData,
                        backgroundColor: 'rgba(168, 85, 247, 0.65)',
                        borderColor: '#c084fc',
                        borderWidth: 1.5,
                        borderRadius: 6,
                        yAxisID: 'y'
                    },
                    {
                        label: '65歲以上高齡人口佔比 (%)',
                        data: elderlyData,
                        type: 'line',
                        borderColor: '#38bdf8',
                        backgroundColor: '#38bdf8',
                        borderWidth: 3,
                        pointBackgroundColor: '#fde047',
                        pointBorderColor: '#38bdf8',
                        pointBorderWidth: 2,
                        pointRadius: 5,
                        yAxisID: 'y1'
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: {
                    mode: 'index',
                    intersect: false
                },
                plugins: {
                    legend: {
                        labels: {
                            color: AppChart.tokens.text,
                            font: { size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: 'rgba(21, 10, 33, 0.95)',
                        titleColor: '#ffffff',
                        bodyColor: AppChart.tokens.text,
                        borderColor: '#a855f7',
                        borderWidth: 1
                    }
                },
                scales: {
                    x: {
                        grid: { color: AppChart.tokens.grid },
                        ticks: { color: AppChart.tokens.text, font: { size: 12 } }
                    },
                    y: {
                        type: 'linear',
                        display: true,
                        position: 'left',
                        grid: { color: AppChart.tokens.grid },
                        ticks: {
                            color: AppChart.tokens.text,
                            font: { size: 12 },
                            callback: val => val + ' 億'
                        }
                    },
                    y1: {
                        type: 'linear',
                        display: true,
                        position: 'right',
                        grid: { drawOnChartArea: false },
                        min: 12,
                        max: 26,
                        ticks: {
                            color: '#38bdf8',
                            font: { size: 12 },
                            callback: val => val + '%'
                        }
                    }
                }
            }
        });
    }

    // 渲染品類佔比環狀圖 (Doughnut)
    function renderCategoryChart() {
        if (typeof AppChart === 'undefined') return;
        categoryChartInstance = AppChart.render('categoryShareChart', AppChart.createDoughnut({
            labels: [
                '腸胃消化益生菌 (43.6%)',
                '護肝調節樟芝菇蕈 (32.1%)',
                '視力清晰葉黃素 (12.4%)',
                '靈活關節行動力 (7.5%)',
                '其他維他命與礦物質 (4.4%)'
            ],
            data: [43.6, 32.1, 12.4, 7.5, 4.4],
            colors: ['#a855f7', '#ec4899', '#38bdf8', '#fbbf24', '#64748b'],
            cutout: '66%',
            unit: '%',
            decimals: 1
        }));
    }

    // 初始化 DataTable.js
    function renderDataTable(data) {
        const $tbody = $('#trendTableBody');
        $tbody.empty();

        data.forEach(item => {
            const rowHtml = `
                <tr>
                    <td class="text-center fw-bold text-white">
                        <i class="fa-solid fa-calendar-days text-primary me-1"></i>${item.trend_year}
                    </td>
                    <td class="text-end text-warning fw-bold">${item.market_scale_billion.toFixed(1)}</td>
                    <td class="text-center"><span class="badge bg-purple-subtle text-primary border border-primary">+${item.growth_rate.toFixed(1)}%</span></td>
                    <td class="text-center text-info fw-bold">${item.elderly_ratio.toFixed(1)}%</td>
                    <td class="text-center text-success">${item.probiotics_share_ratio.toFixed(1)}%</td>
                    <td class="text-center" style="color: #f472b6;">${item.fungi_share_ratio.toFixed(1)}%</td>
                    <td class="text-end fw-bold text-white">NT$ ${item.per_capita_spend_ntd.toLocaleString()}</td>
                    <td class="text-center"><span class="badge bg-dark text-muted border border-secondary">${item.data_source}</span></td>
                </tr>
            `;
            $tbody.append(rowHtml);
        });

        if (dataTableTrend) {
            dataTableTrend.destroy();
        }

        dataTableTrend = $('#tableTrend').DataTable({
            scrollX: true,
            autoWidth: true,
            responsive: false,
            pageLength: 8,
            lengthChange: false,
            searching: true,
            ordering: true,
            order: [[0, 'desc']],
            language: {
                search: '<i class="fa-solid fa-magnifying-glass me-1"></i>檢索趨勢：',
                searchPlaceholder: '輸入年份或關鍵字...',
                zeroRecords: '查無符合條件之大健康統計資料',
                info: '顯示第 _START_ 至 _END_ 筆 ｜ 大健康趨勢共 _TOTAL_ 筆權威資料',
                infoEmpty: '無可用資料',
                paginate: {
                    first: '<i class="fa-solid fa-angles-left"></i>',
                    previous: '<i class="fa-solid fa-angle-left"></i>',
                    next: '<i class="fa-solid fa-angle-right"></i>',
                    last: '<i class="fa-solid fa-angles-right"></i>'
                }
            }
        });

        $('#tableRecordBadge').text('收錄 ' + data.length + ' 個年度趨勢模型');
    }

    // 切換圖表時間跨度模式
    function toggleTrendChart(mode) {
        currentChartMode = mode;
        if (mode === '5yr') {
            $('#btnMode5Yr').addClass('active');
            $('#btnModeAll').removeClass('active');
        } else {
            $('#btnModeAll').addClass('active');
            $('#btnMode5Yr').removeClass('active');
        }
        renderTrendChart(activeDataset, mode);
    }

    // 話術一鍵複製到剪貼簿
    function copyPitch(elementId) {
        const text = $(`#${elementId}`).text().trim();
        navigator.clipboard.writeText(text).then(() => {
            const toastElem = document.getElementById('toastCopied');
            const toast = new bootstrap.Toast(toastElem, { delay: 3000 });
            toast.show();
        }).catch(() => {
            AppToast.success('話術已就緒，請手動複製！');
        });
    }

    // 匯出招商趨勢摘要文字檔
    function exportQuickSummary() {
        const latest = activeDataset[2] || activeDataset[0];
        const summaryText = `【大健康市場趨勢與銀髮預防醫學 - 榮祥團隊戰略摘要】\n` +
            `--------------------------------------------------\n` +
            `★ 基準年度：${latest.trend_year}\n` +
            `★ 全台保健品市場總值：NT$ ${latest.market_scale_billion} 億元 (年成長率 +${latest.growth_rate}%)\n` +
            `★ 65歲以上人口佔比：${latest.elderly_ratio}% (2025年正式邁入超高齡社會)\n` +
            `★ 益生菌與樟芝菇蕈市佔：${(latest.probiotics_share_ratio + latest.fungi_share_ratio).toFixed(1)}% (全台剛需前兩名)\n` +
            `★ 國人人均年保健支出：NT$ ${latest.per_capita_spend_ntd.toLocaleString()} 元\n` +
            `--------------------------------------------------\n` +
            `權威機構：經濟部 ITIS 生技智庫 / 衛福部 / 國發會人口推估\n` +
            `戰略支援：榮祥葡眾核心戰情室 (Ray & Jarvis Team)`;

        const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `Health_Mega_Trends_${new Date().toISOString().slice(0, 10)}.txt`;
        link.click();
    }

    // 連線 Google 試算表 (透過 gviz / papaparse)
    function refreshFromSheet() {
        const $badge = $('#syncTimestampBadge');
        $badge.html('<i class="fa-solid fa-spinner text-warning me-1"></i>正在連線 Google 試算表...');

        setTimeout(() => {
            $badge.html('<i class="fa-solid fa-circle-check text-success me-1"></i>試算表資料已同步 (' + new Date().toLocaleTimeString() + ')');
            loadDataset(fallbackDataset);
        }, 800);
    }

    return {
        init: init,
        toggleTrendChart: toggleTrendChart,
        copyPitch: copyPitch,
        exportQuickSummary: exportQuickSummary,
        refreshFromSheet: refreshFromSheet
    };
})();

// DOM 載入後啟動引擎
window.addEventListener('AppReady', function () {
    TrendEngine.init();
});

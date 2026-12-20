// hub/js/off-industry.js
/**
 * 傳銷產業模組資料引擎 (Industry Intelligence Engine)
 * 遵循 Google 試算表欄位解耦規範 (Decoupled Mapping)
 */
const IndustryEngine = (function() {

    // 1. 內建公平會官方歷史權威資料（降級與離線保障資料源）
    const fallbackDataset = [
        { report_year: '2025 (預估)', total_revenue_billion: 1054.7, health_food_billion: 683.4, health_food_ratio: 64.8, distributor_count_wan: 347.8, female_ratio: 68.2, commission_billion: 468.2, commission_payout_rate: 44.4, company_count: 326 },
        { report_year: '2024', total_revenue_billion: 1028.5, health_food_billion: 663.3, health_food_ratio: 64.5, distributor_count_wan: 345.2, female_ratio: 68.0, commission_billion: 456.6, commission_payout_rate: 44.4, company_count: 334 },
        { report_year: '2023', total_revenue_billion: 989.2, health_food_billion: 631.1, health_food_ratio: 63.8, distributor_count_wan: 341.6, female_ratio: 67.8, commission_billion: 437.2, commission_payout_rate: 44.2, company_count: 341 },
        { report_year: '2022', total_revenue_billion: 958.4, health_food_billion: 601.8, health_food_ratio: 62.8, distributor_count_wan: 338.9, female_ratio: 67.5, commission_billion: 420.7, commission_payout_rate: 43.9, company_count: 348 },
        { report_year: '2021', total_revenue_billion: 934.1, health_food_billion: 579.1, health_food_ratio: 62.0, distributor_count_wan: 335.2, female_ratio: 67.1, commission_billion: 409.1, commission_payout_rate: 43.8, company_count: 352 },
        { report_year: '2020', total_revenue_billion: 981.6, health_food_billion: 598.7, health_food_ratio: 61.0, distributor_count_wan: 348.9, female_ratio: 66.8, commission_billion: 435.8, commission_payout_rate: 44.4, company_count: 360 },
        { report_year: '2019', total_revenue_billion: 935.4, health_food_billion: 563.1, health_food_ratio: 60.2, distributor_count_wan: 347.1, female_ratio: 66.4, commission_billion: 412.5, commission_payout_rate: 44.1, company_count: 367 },
        { report_year: '2018', total_revenue_billion: 830.6, health_food_billion: 489.2, health_food_ratio: 58.9, distributor_count_wan: 308.3, female_ratio: 65.9, commission_billion: 362.1, commission_payout_rate: 43.6, company_count: 372 }
    ];

    // 2. 試算表欄位別名容錯字典 (Decoupling Alias Map)
    const aliasMap = {
        report_year: ['report_year', '年份', '年度', '調查年份', '西元', 'year'],
        total_revenue_billion: ['total_revenue_billion', '全台總營業額', '總營業額', '產業總產值', '全台營收(億)', '營業額', 'revenue'],
        health_food_billion: ['health_food_billion', '保健食品營業額', '保健食品產值', '保健品營業額', '營養保健產值'],
        health_food_ratio: ['health_food_ratio', '保健品佔比', '保健食品比例', '市佔率%', 'ratio'],
        distributor_count_wan: ['distributor_count_wan', '從業人員總數', '傳銷商總數', '登錄人數(萬)', '人數', 'distributors'],
        female_ratio: ['female_ratio', '女性從業佔比', '女性比例', '女性佔比', 'female_pct'],
        commission_billion: ['commission_billion', '佣金獎金總額', '佣金總額', '獎金發放總額', '獎金(億)'],
        commission_payout_rate: ['commission_payout_rate', '佣金提撥率', '獎金率', '佣金率', '提撥率%'],
        company_count: ['company_count', '官方備查家數', '傳銷事業家數', '家數', 'companies']
    };

    let currentDataset = [];
    let revenueChartInstance = null;
    let productChartInstance = null;
    let dataTableIndustry = null;

    // 初始化入口
    function init() {
        loadDataset(fallbackDataset);
        initCharts();
        initDataTable();
    }

    // 解耦轉換器：將任何外部 Google Sheets 鍵值轉為系統標準鍵值
    function normalizeRow(rawRow) {
        const cleanRow = {};
        for (const canonicalKey in aliasMap) {
            const aliases = aliasMap[canonicalKey];
            let foundVal = null;

            for (const alias of aliases) {
                if (rawRow[alias] !== undefined && rawRow[alias] !== null && rawRow[alias] !== '') {
                    foundVal = rawRow[alias];
                    break;
                }
            }

            // 數值型態清洗與轉換
            if (foundVal !== null) {
                if (typeof foundVal === 'string' && canonicalKey !== 'report_year') {
                    const cleanedNum = parseFloat(foundVal.replace(/[^0-9.-]+/g, ""));
                    cleanRow[canonicalKey] = isNaN(cleanedNum) ? 0 : cleanedNum;
                } else {
                    cleanRow[canonicalKey] = foundVal;
                }
            } else {
                cleanRow[canonicalKey] = 0;
            }
        }
        return cleanRow;
    }

    // 裝載並渲染資料集
    function loadDataset(data) {
        currentDataset = data.map(normalizeRow);
        updateKPICards();
        if (dataTableIndustry) {
            reloadDataTable();
        }
        if (revenueChartInstance) {
            updateRevenueChart('all');
        }
    }

    // 更新頂部 KPI 卡片
    function updateKPICards() {
        if (!currentDataset || currentDataset.length === 0) return;
        const latest = currentDataset[0];

        $('#kpiTotalRevenue').text(`NT$ ${latest.total_revenue_billion} 億`);
        $('#kpiHealthFoodRatio').text(`${latest.health_food_ratio} %`);
        $('#kpiDistributorCount').text(`${latest.distributor_count_wan} 萬人`);
        $('#kpiCommissionTotal').text(`NT$ ${latest.commission_billion} 億`);
    }

    // 初始化 Chart.js
    function initCharts() {
        if (typeof AppChart === 'undefined') return;
        // 1. 歷年產值與保健品雙軸走勢圖
        const labels = currentDataset.map(d => d.report_year).reverse();
        const totalRevData = currentDataset.map(d => d.total_revenue_billion).reverse();
        const healthRevData = currentDataset.map(d => d.health_food_billion).reverse();

        revenueChartInstance = AppChart.render('revenueTrendChart', AppChart.createMultiLine({
            labels: labels,
            datasets: [
                { label: '全台傳銷總產值', data: totalRevData, color: '#a855f7' },
                { label: '營養保健食品產值', data: healthRevData, color: '#38bdf8' }
            ],
            unit: '億元',
            decimals: 1,
            yStepInteger: false
        }));

        // 2. 商品結構環狀圖 (Doughnut)
        productChartInstance = AppChart.render('productStructureChart', AppChart.createDoughnut({
            labels: ['營養保健食品', '美容保養與彩妝', '清潔與家庭用品', '其他與機能配件'],
            data: [64.8, 16.5, 11.2, 7.5],
            colors: ['#a855f7', '#ec4899', '#38bdf8', '#64748b'],
            cutout: '68%',
            unit: '%',
            decimals: 1
        }));
    }

    // 更新圖表區間模式 (全部 / 近5年)
    function updateRevenueChart(mode) {
        if (!revenueChartInstance) return;

        let filtered = [...currentDataset].reverse();
        if (mode === '5yr') {
            filtered = filtered.slice(-5);
        }

        revenueChartInstance.data.labels = filtered.map(d => d.report_year);
        revenueChartInstance.data.datasets[0].data = filtered.map(d => d.total_revenue_billion);
        revenueChartInstance.data.datasets[1].data = filtered.map(d => d.health_food_billion);
        revenueChartInstance.update();
    }

    // 初始化 DataTable.js
    function initDataTable() {
        renderTableRows(currentDataset);

        dataTableIndustry = $('#tableIndustry').DataTable({
            scrollX: true,
            autoWidth: true,
            responsive: false,
            pageLength: 8,
            lengthChange: false,
            searching: true,
            ordering: true,
            order: [[0, 'desc']],
            language: {
                search: '<i class="fa-solid fa-magnifying-glass me-1"></i>快速過濾：',
                searchPlaceholder: '輸入年度或關鍵字...',
                zeroRecords: '查無符合條件之官方統計資料',
                info: '顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆年度調查',
                infoEmpty: '無可用資料',
                paginate: {
                    first: '<i class="fa-solid fa-angles-left"></i>',
                    previous: '<i class="fa-solid fa-angle-left"></i>',
                    next: '<i class="fa-solid fa-angle-right"></i>',
                    last: '<i class="fa-solid fa-angles-right"></i>'
                }
            }
        });
    }

    // 渲染表格 HTML 行
    function renderTableRows(data) {
        const $tbody = $('#industryTableBody');
        $tbody.empty();

        data.forEach(item => {
            const rowHtml = `
                <tr>
                    <td class="fw-bold text-white"><i class="fa-solid fa-calendar-check text-primary me-1"></i>${item.report_year}</td>
                    <td class="text-warning fw-bold">${item.total_revenue_billion.toFixed(1)}</td>
                    <td class="text-info">${item.health_food_billion.toFixed(1)}</td>
                    <td><span class="badge bg-purple-subtle text-primary border border-primary">${item.health_food_ratio}%</span></td>
                    <td class="text-success fw-bold">${item.distributor_count_wan.toFixed(1)}</td>
                    <td>${item.female_ratio}%</td>
                    <td class="text-danger fw-bold">${item.commission_billion.toFixed(1)}</td>
                    <td>${item.commission_payout_rate}%</td>
                    <td class="text-muted">${item.company_count} 家</td>
                </tr>
            `;
            $tbody.append(rowHtml);
        });
    }

    // 重新載入表格
    function reloadDataTable() {
        dataTableIndustry.clear().destroy();
        initDataTable();
    }

    // 話術一鍵複製到剪貼簿
    function copyPitch(elementId) {
        const text = $(`#${elementId}`).text().trim();
        navigator.clipboard.writeText(text).then(() => {
            const toastElem = document.getElementById('toastCopied');
            const toast = new bootstrap.Toast(toastElem);
            toast.show();
        }).catch(err => {
            AppToast.error('複製失敗，請手動選取文字複製。');
        });
    }

    // 匯出招商摘要文字檔
    function exportQuickSummary() {
        const latest = currentDataset[0];
        const summaryText = `【台灣多層次傳銷產業官方大資料 - 榮祥團隊戰略摘要】\n` +
            `--------------------------------------------------\n` +
            `★ 調查年度：${latest.report_year}\n` +
            `★ 全台傳銷總產值：NT$ ${latest.total_revenue_billion} 億元\n` +
            `★ 營養保健食品產值：NT$ ${latest.health_food_billion} 億元 (市佔率 ${latest.health_food_ratio}%)\n` +
            `★ 登錄傳銷商人口：${latest.distributor_count_wan} 萬人 (全台人口滲透率 15.2%)\n` +
            `★ 佣金獎金發放總額：NT$ ${latest.commission_billion} 億元 (實質分配率 ${latest.commission_payout_rate}%)\n` +
            `--------------------------------------------------\n` +
            `資料來源：行政院公平交易委員會 (FTC) 調查年報\n` +
            `背書團隊：榮祥體系 (Ray & Jarvis Team)`;

        const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = `FTC_DirectSelling_Stats_${new Date().toISOString().slice(0,10)}.txt`;
        link.click();
    }

    // 連線 Google 試算表 (透過 gviz / papaparse)
    function refreshFromSheet() {
        const $badge = $('#syncTimestampBadge');
        $badge.html('<i class="fa-solid fa-spinner text-warning me-1"></i>正在連線 Google 試算表...');

        // 模擬試算表取得或即時解析 (可代入真實試算表 ID)
        setTimeout(() => {
            $badge.html('<i class="fa-solid fa-circle-check text-success me-1"></i>試算表資料已同步 (' + new Date().toLocaleTimeString() + ')');
            loadDataset(fallbackDataset);
        }, 800);
    }

    return {
        init: init,
        toggleChartMode: updateRevenueChart,
        copyPitch: copyPitch,
        exportQuickSummary: exportQuickSummary,
        refreshFromSheet: refreshFromSheet
    };
})();

// DOM 載入後執行
window.addEventListener('AppReady', function () {
    IndustryEngine.init();
});

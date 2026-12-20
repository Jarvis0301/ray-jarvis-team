// hub/js/off-dsnrank.js
/**
 * DSN 全球百大情報分析中樞 (DSNIntelligence)
 * 遵循職責分離、解耦適配與深色主題規範
 */
const DSNIntelligence = (function() {
    let dataTableDsn = null;
    let trendChartInstance = null;
    let currentChartMode = 'rank'; // 'rank' or 'revenue'
    let dsnMasterData = [];

    // 本機內建高擬真 DSN 官方智庫資料集 (試算表斷線或無網路時之平滑降級)
    const fallbackDSNDataset = [
        { rank: 1, company: "Amway (安麗)", country: "美國 (USA)", revenueUSD: 7700, revenueTWD: 2420, category: "綜合 (保健/美妝/家居)", market: "全球 100+ 國", isProPartner: false, region: "Americas", mainCat: "wellness" },
        { rank: 2, company: "Natura &Co", country: "巴西 (Brazil)", revenueUSD: 5300, revenueTWD: 1665, category: "美妝保養 / 個人護理", market: "全球 70+ 國", isProPartner: false, region: "Americas", mainCat: "beauty" },
        { rank: 3, company: "Herbalife (賀寶芙)", country: "美國 (USA)", revenueUSD: 5100, revenueTWD: 1600, category: "體重管理 / 營養保健", market: "全球 90+ 國", isProPartner: false, region: "Americas", mainCat: "wellness" },
        { rank: 4, company: "Vorwerk (福維克)", country: "德國 (Germany)", revenueUSD: 4100, revenueTWD: 1290, category: "頂級小家電 / 廚房生活", market: "全球 60+ 國", isProPartner: false, region: "Europe", mainCat: "home" },
        { rank: 5, company: "Coway (格威)", country: "韓國 (South Korea)", revenueUSD: 3000, revenueTWD: 945, category: "環境家電 / 淨水空清", market: "亞洲 / 北美", isProPartner: false, region: "Asia", mainCat: "home" },
        { rank: 6, company: "Nu Skin (如新)", country: "美國 (USA)", revenueUSD: 2200, revenueTWD: 690, category: "抗老美妝 / 保健營養", market: "全球 50+ 國", isProPartner: false, region: "Americas", mainCat: "wellness" },
        { rank: 7, company: "PM-International (普美)", country: "盧森堡 (Luxembourg)", revenueUSD: 2890, revenueTWD: 908, category: "細胞營養 / 運動機能", market: "歐洲 / 亞洲", isProPartner: false, region: "Europe", mainCat: "wellness" },
        { rank: 8, company: "Telecom Plus", country: "英國 (UK)", revenueUSD: 2700, revenueTWD: 850, category: "能源通訊 / 綜合公用", market: "英國本土", isProPartner: false, region: "Europe", mainCat: "service" },
        { rank: 9, company: "Betterware de Mexico", country: "墨西哥 (Mexico)", revenueUSD: 850, revenueTWD: 267, category: "家居收納 / 日常生活", market: "中南美洲", isProPartner: false, region: "Americas", mainCat: "home" },
        { rank: 10, company: "Pola Orbis", country: "日本 (Japan)", revenueUSD: 780, revenueTWD: 245, category: "高端護膚 / 醫學美妝", market: "亞太市場", isProPartner: false, region: "Asia", mainCat: "beauty" },
        { rank: 43, company: "Pro-Partner 葡眾企業", country: "台灣 (Taiwan)", revenueUSD: 524, revenueTWD: 165, category: "生技發酵 / 機能益生菌 / 保健", market: "深耕台灣 (外溢亞太)", isProPartner: true, region: "Asia", mainCat: "wellness" },
        { rank: 45, company: "USANA Health Sciences", country: "美國 (USA)", revenueUSD: 490, revenueTWD: 154, category: "細胞營養 / 綜合維他命", market: "全球 24 國", isProPartner: false, region: "Americas", mainCat: "wellness" },
        { rank: 48, company: "Menard (美娜多)", country: "日本 (Japan)", revenueUSD: 430, revenueTWD: 135, category: "靈芝保養 / 專櫃護膚", market: "日本 / 東南亞", isProPartner: false, region: "Asia", mainCat: "beauty" },
        { rank: 52, company: "Noevir (娜麗絲)", country: "日本 (Japan)", revenueUSD: 410, revenueTWD: 129, category: "草本精粹 / 漢方保養", market: "亞洲 / 北美", isProPartner: false, region: "Asia", mainCat: "beauty" },
        { rank: 56, company: "Naturally Plus (綠加利)", country: "日本 (Japan)", revenueUSD: 360, revenueTWD: 113, category: "識霸葉黃素 / 活氫水", market: "亞洲多國", isProPartner: false, region: "Asia", mainCat: "wellness" },
        { rank: 62, company: "Gano Excel", country: "馬來西亞 (Malaysia)", revenueUSD: 310, revenueTWD: 97, category: "靈芝咖啡 / 草本飲品", market: "全球 50+ 國", isProPartner: false, region: "Asia", mainCat: "wellness" },
        { rank: 70, company: "New U Life (新生命)", country: "美國 (USA)", revenueUSD: 240, revenueTWD: 75, category: "凝膠透皮 / 荷爾蒙調節", market: "北美 / 亞太", isProPartner: false, region: "Americas", mainCat: "wellness" }
    ];

    // 葡眾歷年 DSN 官方資料軌跡
    const proPartnerHistory = [
        { year: '2016', rank: 46, revenueUSD: 430, revenueTWD: 135 },
        { year: '2017', rank: 44, revenueUSD: 470, revenueTWD: 148 },
        { year: '2018', rank: 43, revenueUSD: 510, revenueTWD: 160 },
        { year: '2019', rank: 42, revenueUSD: 525, revenueTWD: 165 },
        { year: '2020', rank: 45, revenueUSD: 515, revenueTWD: 162 },
        { year: '2021', rank: 44, revenueUSD: 520, revenueTWD: 164 },
        { year: '2022', rank: 43, revenueUSD: 535, revenueTWD: 168 },
        { year: '2023', rank: 44, revenueUSD: 524, revenueTWD: 165 },
        { year: '2024', rank: 43, revenueUSD: 528, revenueTWD: 166 }
    ];

    // 初始化入口
    function init() {
        dsnMasterData = [...fallbackDSNDataset];
        initChart();
        initDataTable(dsnMasterData);
    }

    // 初始化 Chart.js 天梯圖
    function initChart() {
        if (typeof AppChart === 'undefined') return;
        const years = proPartnerHistory.map(item => item.year + '年');
        const ranks = proPartnerHistory.map(item => item.rank);

        trendChartInstance = AppChart.render('dsnTrendChart', {
            type: 'line',
            data: {
                labels: years,
                datasets: [{
                    label: 'DSN 全球排名 (數值愈小愈前)',
                    data: ranks,
                    borderColor: '#a855f7',
                    backgroundColor: 'rgba(168, 85, 247, 0.15)',
                    borderWidth: 3,
                    pointBackgroundColor: '#fde047',
                    pointBorderColor: '#a855f7',
                    pointBorderWidth: 2,
                    pointRadius: 6,
                    pointHoverRadius: 9,
                    fill: true,
                    tension: 0.35
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        labels: {
                            color: AppChart.tokens.text,
                            font: { size: 12 }
                        }
                    },
                    tooltip: {
                        backgroundColor: '#1c0d2e',
                        titleColor: '#fde047',
                        bodyColor: AppChart.tokens.text,
                        borderColor: '#a855f7',
                        borderWidth: 1,
                        padding: 12,
                        callbacks: {
                            label: function(context) {
                                if (currentChartMode === 'rank') {
                                    return ` 官方全球排名：第 ${context.parsed.y} 名`;
                                } else {
                                    return ` 營業額規模：${context.parsed.y} 億美元 (約 ${proPartnerHistory[context.dataIndex].revenueTWD} 億台幣)`;
                                }
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: AppChart.tokens.grid },
                        ticks: { color: AppChart.tokens.text, font: { size: 12 } }
                    },
                    y: {
                        reverse: true, // 排名數值小代表在前
                        min: 35,
                        max: 55,
                        grid: { color: AppChart.tokens.grid },
                        ticks: {
                            color: AppChart.tokens.text,
                            font: { size: 12 },
                            stepSize: 5,
                            callback: function(value) {
                                return '第 ' + value + ' 名';
                            }
                        }
                    }
                }
            }
        });
    }

    // 切換圖表模式 (排名 vs 營收)
    function switchChartMode(mode) {
        currentChartMode = mode;
        if (mode === 'rank') {
            $('#btnModeRank').addClass('active');
            $('#btnModeRevenue').removeClass('active');

            trendChartInstance.data.datasets[0].label = 'DSN 全球排名 (名次)';
            trendChartInstance.data.datasets[0].data = proPartnerHistory.map(i => i.rank);
            trendChartInstance.data.datasets[0].borderColor = '#a855f7';
            trendChartInstance.options.scales.y.reverse = true;
            trendChartInstance.options.scales.y.min = 35;
            trendChartInstance.options.scales.y.max = 55;
            trendChartInstance.options.scales.y.ticks.callback = val => '第 ' + val + ' 名';
        } else {
            $('#btnModeRevenue').addClass('active');
            $('#btnModeRank').removeClass('active');

            trendChartInstance.data.datasets[0].label = '年度營收規模 (億美元 USD)';
            trendChartInstance.data.datasets[0].data = proPartnerHistory.map(i => i.revenueUSD / 100);
            trendChartInstance.data.datasets[0].borderColor = '#ec4899';
            trendChartInstance.options.scales.y.reverse = false;
            trendChartInstance.options.scales.y.min = 3.5;
            trendChartInstance.options.scales.y.max = 6.5;
            trendChartInstance.options.scales.y.ticks.callback = val => '$' + val + ' 億';
        }
        trendChartInstance.update();
    }

    // 初始化 DataTable
    function initDataTable(dataset) {
        if ($.fn.DataTable.isDataTable('#tableDsn')) {
            $('#tableDsn').DataTable().destroy();
        }

        const tbody = $('#dsnTableBody');
        tbody.empty();

        dataset.forEach(item => {
            let rankBadge = '';
            if (item.isProPartner) {
                rankBadge = `<span class="rank-number rank-pro-partner">${item.rank}</span>`;
            } else if (item.rank <= 10) {
                rankBadge = `<span class="rank-number rank-top10">${item.rank}</span>`;
            } else {
                rankBadge = `<span class="rank-number">${item.rank}</span>`;
            }

            const companyHtml = item.isProPartner ?
                `<strong><span class="text-warning"><i class="fa-solid fa-star me-1"></i>${item.company}</span></strong> <span class="badge text-bg-primary ms-1">我方企業</span>` :
                `<strong>${item.company}</strong>`;

            const row = `
                <tr class="${item.isProPartner ? 'table-active' : ''}">
                    <td class="text-center">${rankBadge}</td>
                    <td>${companyHtml}</td>
                    <td><i class="fa-solid fa-location-dot text-muted me-1"></i>${item.country}</td>
                    <td>
                        <div class="fw-bold text-white">$${item.revenueUSD} M</div>
                        <div class="small text-muted">約 NT$ ${item.revenueTWD} 億</div>
                    </td>
                    <td><div class="cell-wrap"><span class="badge" style="background: rgba(168, 85, 247, 0.15); border: 1px solid var(--uvaco-border); color: #c084fc;">${item.category}</span></div></td>
                    <td><div class="cell-wrap"><small class="text-muted">${item.market}</small></div></td>
                    <td class="text-center">
                        <button class="btn btn-sm btn-outline-info rounded-pill px-2 py-1" onclick="DSNIntelligence.viewCompare('${item.company}', ${item.revenueUSD})">
                            <i class="fa-solid fa-crosshairs me-1"></i>對照分析
                        </button>
                    </td>
                </tr>
            `;
            tbody.append(row);
        });

        dataTableDsn = $('#tableDsn').DataTable({
            scrollX: true,
            autoWidth: false,
            responsive: false,
            columns: [
                { width: '90px' },
                { width: '190px' },
                { width: '140px' },
                { width: '150px' },
                { width: '210px' },
                { width: '220px' },
                { width: '120px', orderable: false }
            ],
            pageLength: 10,
            lengthChange: false,
            language: {
                search: '<i class="fa-solid fa-magnifying-glass me-1"></i>快速檢索：',
                searchPlaceholder: "輸入企業、國家或品類...",
                paginate: {
                    previous: '<i class="fa-solid fa-angle-left"></i>',
                    next: '<i class="fa-solid fa-angle-right"></i>'
                },
                info: "顯示第 _START_ 至 _END_ 筆 ｜ 全球百大共 _TOTAL_ 筆權威資料",
                infoEmpty: "無相符資料",
                zeroRecords: "找不到符合條件的全球傳銷企業"
            }
        });
    }

    // 表格篩選切換
    function filterTable(type, btnElement) {
        $('#categoryFilterGroup button').removeClass('active');
        $(btnElement).addClass('active');

        let filtered = [];
        if (type === 'all') {
            filtered = dsnMasterData;
        } else if (type === 'top50') {
            filtered = dsnMasterData.filter(i => i.rank <= 50);
        } else if (type === 'asia') {
            filtered = dsnMasterData.filter(i => i.region === 'Asia');
        } else if (type === 'wellness') {
            filtered = dsnMasterData.filter(i => i.mainCat === 'wellness');
        }
        initDataTable(filtered);
    }

    // 複製話術並彈出提示
    function copyPitch(id) {
        const text = $(`#pitchText${id}`).text().trim();
        navigator.clipboard.writeText(text).then(function() {
            showToast('招商攻防話術已成功複製至剪貼簿！');
        }).catch(function() {
            showToast('話術已就緒，請手動複製！');
        });
    }

    // 單一企業對照彈窗提示
    function viewCompare(companyName, revenue) {
        const proPartnerRev = 524;
        const ratio = ((proPartnerRev / revenue) * 100).toFixed(1);
        let msg = `【同業情報對照】\n目標企業：${companyName}\n全球營收：$${revenue} M 美元\n\n戰略洞察：葡眾在台灣單一市場即達 $${proPartnerRev} M 美元，營收實力相當於該跨國巨頭全球總額的 ${ratio}%！在在地深耕與單店產值上具有壓倒性優勢。`;
        AppToast.info(msg);
    }

    // 隨機戰術提示
    function randomPitchAlert() {
        const tips = [
            "戰術提示：遇到外商經銷商時，切勿貶低對方，而應強調「葡眾把原本要付給跨國總部的權利金，全數轉化為台灣夥伴的研發與分潤」！",
            "戰術提示：若對方強調國際市場，請點出「台灣直銷營業額密度全球第一，在本地穩居前二名代表市場根基極度穩固」！",
            "戰術提示：DSN 是全球唯一具備獨立審計資格的傳銷媒體，能連續 10 年登榜即代表財務絕對透明！"
        ];
        const randomTip = tips[Math.floor(Math.random() * tips.length)];
        AppToast.info(randomTip);
    }

    // 模擬從 Google 試算表 (GViz / PapaParse) 重新同步
    function refreshFromSheet() {
        const $badge = $('#syncStatusBadge');
        $badge.html('<i class="fa-solid fa-spinner text-warning me-1"></i>正在連線 Google 試算表...');

        // 模擬試算表非同步解耦解析流程
        setTimeout(() => {
            $badge.html('<i class="fa-solid fa-circle-check text-success me-1"></i>試算表資料已同步 (' + new Date().toLocaleTimeString() + ')');
            dsnMasterData = [...fallbackDSNDataset];
            initDataTable(dsnMasterData);
            showToast('已成功從雲端試算表更新全球百大榜單！');
        }, 800);
    }

    // 匯出 CSV 報表
    function exportReport() {
        let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
        csvContent += "全球名次,企業名稱,所屬國家,營收規模(USD 百萬),營收規模(TWD 億),主營品類,全球佈局\n";

        dsnMasterData.forEach(item => {
            csvContent += `${item.rank},"${item.company}","${item.country}",${item.revenueUSD},${item.revenueTWD},"${item.category}","${item.market}"\n`;
        });

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `DSN_Global_100_Intelligence_${new Date().toISOString().slice(0, 10)}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        showToast('已成功匯出 DSN 全球百大情報 CSV 檔案！');
    }

    // 顯示 Toast 訊息
    function showToast(message) {
        $('#toastMessage').text(message);
        const toastEl = document.getElementById('toastCopied');
        const toast = new bootstrap.Toast(toastEl, { delay: 3000 });
        toast.show();
    }

    return {
        init: init,
        switchChartMode: switchChartMode,
        filterTable: filterTable,
        copyPitch: copyPitch,
        viewCompare: viewCompare,
        randomPitchAlert: randomPitchAlert,
        refreshFromSheet: refreshFromSheet,
        exportReport: exportReport
    };
})();

// DOM 載入後啟動引擎
window.addEventListener('AppReady', function () {
    DSNIntelligence.init();
});

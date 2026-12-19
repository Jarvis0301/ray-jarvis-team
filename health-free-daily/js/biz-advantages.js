// 監聽 common.js 發出的全域 AppReady 事件，確保前置 js 與函式庫已載入完成
// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', function () {
    const STEP_DATA = {
        1: {
            badge: '起點 01：換品牌 × 自己使用',
            time: '建議節奏：先從日常 1～3 樣開始',
            title: '看看家裡什麼快用完，挑 1～3 樣換品牌',
            desc: '不需要為了做事業多花冤枉錢。先挑每天本來就要用的牙膏、淨膚皂或保健食品親身體驗，有感再說。',
            chips: [
                '對應藍圖：會員 (5%) → 主任 (10%)',
                '進度永久保留，沒有時間壓力'
            ]
        },
        2: {
            badge: '起點 02：用得有感 × 自然分享',
            time: '建議節奏：累計 1,200 ～ 12,000 SV',
            title: '問自己：「這個我還會不會再買？」',
            desc: '自己真的喜歡、會回購，再分享給身邊有相同需求的朋友，讓他們先試試看。把原本的日常消費慢慢累積成經理門檻。',
            chips: [
                '對應藍圖：副理 (15%) → 經理 (20%)',
                '參考目標：12,000 SV（跨月不歸零）'
            ]
        },
        3: {
            badge: '起點 03：團隊複製 × 建立管線',
            time: '建議節奏：朝珍珠／翡翠／藍鑽前進',
            title: '今天多接觸一個人，幫夥伴也學會',
            desc: '當身邊開始出現想一起經營的夥伴，工作重心從「自己挑水」轉為輔導 4～5 條以上合格經理線，啟動珍珠自動補救與領導分紅。',
            chips: [
                '對應藍圖：珍珠 (4～5 線) → 翡翠 (6 線) → 藍鑽 (10 線)',
                '享旅遊獎勵金、購車獎勵與法定傳承保障'
            ]
        }
    };

    // 1. 初始化 Chart.js 累積對比圖表
    let comparisonChart = null;
    const canvas = document.getElementById('accumulationComparisonChart');

    if (canvas && typeof AppChart !== 'undefined') {
        const labels = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
        const pjData = [800, 1600, 2400, 2400, 3800, 5200, 6500, 8200, 9600, 11200, 12800, 14800];
        const tradData = [1200, 900, 1500, 0, 1100, 1400, 800, 1600, 1000, 1300, 1500, 900];

        comparisonChart = AppChart.render(canvas, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: '葡眾永續累積（SV 進度保留）',
                        data: pjData,
                        borderColor: '#34D399',
                        backgroundColor: 'rgba(52, 211, 153, 0.16)',
                        borderWidth: 3,
                        pointRadius: 4,
                        pointBackgroundColor: '#34D399',
                        tension: 0.25,
                        fill: true
                    },
                    {
                        label: '傳統業務（每月歸零重算）',
                        data: tradData,
                        borderColor: '#EF4444',
                        backgroundColor: 'rgba(239, 68, 68, 0.06)',
                        borderWidth: 2,
                        borderDash: [6, 4],
                        pointRadius: 3,
                        pointBackgroundColor: '#EF4444',
                        tension: 0.15,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        labels: { color: '#E2E8F0', font: { size: 12 } }
                    }
                },
                scales: {
                    x: {
                        ticks: { color: '#94A3B8' },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    },
                    y: {
                        beginAtZero: true,
                        ticks: { color: '#94A3B8' },
                        grid: { color: 'rgba(148, 163, 184, 0.1)' }
                    }
                }
            }
        });
    }

    // 2. 切換「葡眾永續累積」與「傳統業務歸零」模式
    $('input[name="business-type"]').on('change', function () {
        const isPj = $('#btnPj').is(':checked');
        $('#pjContent').toggleClass('d-none', !isPj);
        $('#tradContent').toggleClass('d-none', isPj);

        if (comparisonChart) {
            comparisonChart.data.datasets[0].borderWidth = isPj ? 3.5 : 1.5;
            comparisonChart.data.datasets[0].borderColor = isPj ? '#34D399' : 'rgba(52, 211, 153, 0.35)';
            comparisonChart.data.datasets[1].borderWidth = isPj ? 2 : 3.5;
            comparisonChart.data.datasets[1].borderColor = isPj ? 'rgba(239, 68, 68, 0.5)' : '#EF4444';
            comparisonChart.update();
        }
    });

    // 3. 磐石計畫「找到你的位置，只做下一步」互動切換
    $('.calc-step').on('click', function () {
        const step = $(this).data('step');
        const info = STEP_DATA[step];
        if (!info) return;

        $('.calc-step').removeClass('active');
        $(this).addClass('active');

        $('#calcBadge').text(info.badge);
        $('#calcTime').html(`<i class="fa-regular fa-clock me-1"></i>${escapeHtml(info.time)}`);
        $('#calcIncome').text(info.title);
        $('#calcDesc').text(info.desc);
        $('#calcMilestones').html(
            info.chips.map(c => `<span class="milestone-chip">${escapeHtml(c)}</span>`).join('')
        );
    });
});

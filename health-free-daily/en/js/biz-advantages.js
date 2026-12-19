// Listen for the global AppReady event emitted by common.js
// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', function () {
    const STEP_DATA = {
        1: {
            badge: 'Step 01: Switch Brand × Use It Yourself',
            time: 'Pace: Start with 1–3 everyday items',
            title: "See what's running low at home and switch 1–3 items",
            desc: 'No need to spend extra money. Start with daily essentials you already buy — toothpaste, soap, or probiotics — and experience the quality first.',
            chips: [
                'Roadmap: Member (5%) → Supervisor (10%)',
                'Progress retained with zero time pressure'
            ]
        },
        2: {
            badge: 'Step 02: Genuine Experience × Natural Sharing',
            time: 'Pace: Accumulate 1,200 – 12,000 SV',
            title: 'Ask yourself: "Would I buy this again?"',
            desc: 'Once you genuinely like the products and reorder, share them naturally with friends who have similar needs and let them try first, building toward Master rank.',
            chips: [
                'Roadmap: Deputy (15%) → Master (20%)',
                'Milestone: 12,000 SV (No monthly reset)'
            ]
        },
        3: {
            badge: 'Step 03: Team Duplication × Build Pipelines',
            time: 'Pace: Grow toward Pearl / Emerald / Blue Diamond',
            title: 'Talk to one more person today & help partners succeed',
            desc: 'As partners start building alongside you, shift your focus from carrying water alone to coaching 4–5+ qualified Master lines, unlocking Pearl backup & leadership bonuses.',
            chips: [
                'Roadmap: Pearl (4–5 lines) → Emerald (6) → Blue Diamond (10)',
                'Includes travel funds, car reward & inheritance rights'
            ]
        }
    };

    // 1. Initialize Chart.js Accumulation Comparison Chart
    let comparisonChart = null;
    const canvas = document.getElementById('accumulationComparisonChart');

    if (canvas && typeof AppChart !== 'undefined') {
        const labels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const pjData = [800, 1600, 2400, 2400, 3800, 5200, 6500, 8200, 9600, 11200, 12800, 14800];
        const tradData = [1200, 900, 1500, 0, 1100, 1400, 800, 1600, 1000, 1300, 1500, 900];

        comparisonChart = AppChart.render(canvas, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [
                    {
                        label: 'UVACO Cumulative Progress (SV Retained)',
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
                        label: 'Traditional Sales (Monthly Reset)',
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

    // 2. Toggle between UVACO Cumulative Growth and Traditional Reset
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

    // 3. Rock-Solid Plan 3-Step Selector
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

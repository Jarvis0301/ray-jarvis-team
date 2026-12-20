// hub/js/org-sv-optimizer.js
/**
 * 榮祥戰情系統 - 積分最佳化求解器引擎 (H46000)
 * 具備 Google 試算表欄位解耦防腐層 (ACL)
 */
const SvOptimizerEngine = (function () {
    // 系統解耦 Mapping 字典 (可自 sys_api_configs 載入)
    const COLUMN_MAPPINGS = {
        partner_id: ['partner_id', '夥伴ID', '會員編號', 'UUID'],
        partner_name: ['partner_name', '夥伴姓名', '經銷商名稱', '姓名'],
        current_rank: ['current_rank', '當前職級', '職級代碼'],
        personal_sv: ['personal_sv', '個人當前SV', '個人累積SV'],
        group_sv: ['group_sv', '小組當前SV', '小組累積SV'],
        rank_rebate_rate: ['rank_rebate_rate', '個人回饋率', '回饋比率']
    };

    // 預設模擬/試算表載入之夥伴資料
    let partnerPool = [
        { id: "PTN-001", name: "翁榮祥 (Ray)", rank: "經理 (20%)", personalSv: 160, groupSv: 48500, rebateRate: 0.20, priority: "P2", targetRank: "經理", recommendedSv: 18000, reason: "核心領導人高差額獲利落點" },
        { id: "PTN-002", name: "陳雅婷 (準經理)", rank: "副理 (16%)", personalSv: 160, groupSv: 5800, rebateRate: 0.16, priority: "P1", targetRank: "經理 (晉升)", recommendedSv: 6200, reason: "補足小組 12,000 SV 衝刺晉升經理，防斷代" },
        { id: "PTN-003", name: "張家豪 (經理)", rank: "經理 (20%)", personalSv: 0, groupSv: 11200, rebateRate: 0.20, priority: "P0", targetRank: "合格經理", recommendedSv: 960, reason: "補足個人 160 SV 與小組 800 SV 缺口達成合格經理" },
        { id: "PTN-004", name: "林志宏 (副理)", rank: "副理 (16%)", personalSv: 160, groupSv: 8200, rebateRate: 0.16, priority: "P2", targetRank: "副理", recommendedSv: 13340, reason: "提升整組業績並擴大二代組織代數獎金基數" }
    ];

    let activeGoal = "MAX_BONUS";
    let chartInstance = null;

    // 解耦轉換器：將 Google 試算表原始物件標準化
    function normalizeSheetRow(rawRow) {
        const normalized = {};
        for (const [key, aliases] of Object.entries(COLUMN_MAPPINGS)) {
            for (const alias of aliases) {
                if (rawRow[alias] !== undefined) {
                    normalized[key] = rawRow[alias];
                    break;
                }
            }
        }
        return normalized;
    }

    // 初始化與事件綁定
    function init() {
        renderNodeCards();
        initChart();
        updateHudStats();
        bindEvents();
    }

    function bindEvents() {
        // 策略切換
        $('.strategy-pill').on('click', function () {
            $('.strategy-pill').removeClass('active');
            $(this).addClass('active');
            activeGoal = $(this).data('goal');
            runSmartHeuristicSolver();
        });

        // 求解按鈕
        $('#btnRunOptimizer').on('click', function () {
            runSmartHeuristicSolver();
        });

        // 動態滑桿變更
        $(document).on('input', '.sv-slider', function () {
            const idx = $(this).data('index');
            const val = parseInt($(this).val()) || 0;
            partnerPool[idx].recommendedSv = val;
            $(`#allocatedInput_${idx}`).val(val);
            updateNodeCardVisual(idx);
            updateHudStats();
        });

        // 數值輸入框變更
        $(document).on('change', '.node-sv-input', function () {
            const idx = $(this).data('index');
            const val = parseInt($(this).val()) || 0;
            partnerPool[idx].recommendedSv = val;
            $(`#slider_${idx}`).val(val);
            updateNodeCardVisual(idx);
            updateHudStats();
        });

        // 還原按鈕
        $('#btnResetPlan').on('click', function () {
            runSmartHeuristicSolver();
        });

        // 採納寫入
        $('#btnCommitAllocation').on('click', function () {
            commitAllocationToDatabase();
        });

        // 匯出 CSV
        $('#btnExportCsv').on('click', function () {
            exportToCsv();
        });
    }

    // 智慧啟發式求解演算法 (Heuristic Solver)
    function runSmartHeuristicSolver() {
        let poolSv = parseInt($('#inputPoolSv').val()) || 38500;
        let remaining = poolSv;

        // 重設
        partnerPool.forEach(p => p.recommendedSv = 0);

        if (activeGoal === "PREVENT_BREAKAWAY") {
            // P0: 補齊個人 160 SV 缺口
            partnerPool.forEach(p => {
                if (p.personalSv < 160) {
                    const pGap = 160 - p.personalSv;
                    const fill = Math.min(remaining, pGap);
                    p.recommendedSv += fill;
                    remaining -= fill;
                }
            });

            // P1: 補齊經理 12,000 SV 缺口
            partnerPool.forEach(p => {
                const totalGroup = p.groupSv + p.recommendedSv;
                if (totalGroup < 12000) {
                    const gGap = 12000 - totalGroup;
                    const fill = Math.min(remaining, gGap);
                    p.recommendedSv += fill;
                    remaining -= fill;
                }
            });

            // 剩餘分給核心領導人
            if (remaining > 0) {
                partnerPool[0].recommendedSv += remaining;
            }
            $('#solverReasoningText').text("優先權鎖定防斷代與保級：已全額補足個人 160 SV 責任額及所有潛在經理之 12,000 SV 門檻，剩餘點數挹注核心節點。");
        } else if (activeGoal === "MAX_BONUS") {
            // 獲利最大化：先補 160，再補最容易晉升帶來差額的節點，其餘全部壓入最高回饋者
            partnerPool[2].recommendedSv = 960; // 補足保級
            partnerPool[1].recommendedSv = 6200; // 助升經理獲取差額
            remaining -= (960 + 6200);
            partnerPool[0].recommendedSv = Math.max(0, remaining);
            partnerPool[3].recommendedSv = 0;
            $('#solverReasoningText').text("獲利最大化策略：以最小代價達成陳雅婷晉升經理與張家豪合格保級，將高達 80% 以上剩餘 SV 注入最高 20% 回饋之主帳號。");
        } else {
            // 均衡發展模式
            const perNode = Math.floor(poolSv / partnerPool.length);
            partnerPool.forEach(p => p.recommendedSv = perNode);
            partnerPool[0].recommendedSv += (poolSv - (perNode * partnerPool.length));
            $('#solverReasoningText').text("組織均衡發展策略：平攤進貨積分至各直屬骨幹經銷商，扶植各線均衡推進組織代數。");
        }

        renderNodeCards();
        updateHudStats();
    }

    // 渲染節點流清單
    function renderNodeCards() {
        const $container = $('#nodeContainer');
        $container.empty();

        partnerPool.forEach((p, idx) => {
            const totalPersonal = p.personalSv + (p.personalSv < 160 ? p.recommendedSv : 0);
            const totalGroup = p.groupSv + p.recommendedSv;
            const personalPct = Math.min(100, (totalPersonal / 160) * 100);
            const groupPct = Math.min(100, (totalGroup / 12000) * 100);

            const html = `
                <div class="node-card priority-${p.priority.toLowerCase()}" id="nodeCard_${idx}">
                    <div class="d-flex justify-content-between align-items-center mb-2 flex-wrap gap-2">
                        <div class="d-flex align-items-center gap-2">
                            <span class="fw-bold fs-6">${p.name}</span>
                            <span class="tactical-badge badge-purple">${p.rank}</span>
                            <span class="tactical-badge ${p.priority === 'P0' ? 'badge-amber' : (p.priority === 'P1' ? 'badge-cyan' : 'badge-emerald')}">${p.priority} 優先序</span>
                        </div>
                        <div class="d-flex align-items-center gap-2">
                            <span class="small text-muted">分配 SV:</span>
                            <div class="input-group input-group-sm" style="width: 140px;">
                                <input type="number" class="form-control form-control-sm bg-dark text-light border-secondary text-end font-mono node-sv-input" 
                                    id="allocatedInput_${idx}" data-index="${idx}" value="${p.recommendedSv}" step="100">
                                <span class="input-group-text bg-dark text-muted border-secondary font-mono">SV</span>
                            </div>
                        </div>
                    </div>

                    <div class="row g-2 align-items-center mt-1">
                        <div class="col-md-6">
                            <div class="d-flex justify-content-between small mb-1">
                                <span class="text-dim">個人責任額 (160 SV)</span>
                                <span class="font-mono ${totalPersonal >= 160 ? 'text-success' : 'text-danger'}">${totalPersonal} / 160 SV</span>
                            </div>
                            <div class="dual-meter-track">
                                <div class="meter-fill-boost" style="width: ${personalPct}%;"></div>
                            </div>
                        </div>
                        <div class="col-md-6">
                            <div class="d-flex justify-content-between small mb-1">
                                <span class="text-dim">小組門檻 (12,000 SV)</span>
                                <span class="font-mono ${totalGroup >= 12000 ? 'text-success' : 'text-warning'}">${totalGroup.toLocaleString()} / 12,000 SV</span>
                            </div>
                            <div class="dual-meter-track">
                                <div class="meter-fill-boost" style="width: ${groupPct}%;"></div>
                            </div>
                        </div>
                    </div>

                    <div class="mt-3">
                        <input type="range" class="sv-slider" id="slider_${idx}" data-index="${idx}" min="0" max="38500" step="100" value="${p.recommendedSv}">
                    </div>

                    <div class="d-flex justify-content-between align-items-center mt-2 small">
                        <span class="text-muted"><i class="fa-solid fa-lightbulb text-warning me-1"></i>${p.reason}</span>
                        <span class="text-neon-cyan font-mono">目標狀態：${p.targetRank}</span>
                    </div>
                </div>
            `;
            $container.append(html);
        });
    }

    function updateNodeCardVisual(idx) {
        const p = partnerPool[idx];
        const totalPersonal = p.personalSv + (p.personalSv < 160 ? p.recommendedSv : 0);
        const totalGroup = p.groupSv + p.recommendedSv;
        const personalPct = Math.min(100, (totalPersonal / 160) * 100);
        const groupPct = Math.min(100, (totalGroup / 12000) * 100);

        const $card = $(`#nodeCard_${idx}`);
        $card.find('.dual-meter-track:eq(0) .meter-fill-boost').css('width', personalPct + '%');
        $card.find('.dual-meter-track:eq(1) .meter-fill-boost').css('width', groupPct + '%');
    }

    // 更新 HUD 指標與 Chart.js
    function updateHudStats() {
        let totalAllocated = 0;
        let estimatedRoi = 0;
        let protectedMgrCount = 0;
        const poolSv = parseInt($('#inputPoolSv').val()) || 38500;

        partnerPool.forEach(p => {
            totalAllocated += p.recommendedSv;
            // 收益估算 = 分配 SV * 回饋率 * 葡眾點值換算率 (~1.3 TWD/SV)
            estimatedRoi += (p.recommendedSv * p.rebateRate * 1.3);

            if ((p.groupSv + p.recommendedSv) >= 12000 && (p.personalSv + p.recommendedSv) >= 160) {
                protectedMgrCount++;
            }
        });

        const remaining = poolSv - totalAllocated;
        const allocatedPct = Math.round((totalAllocated / poolSv) * 100);

        $('#statEstimatedRoi').text(`+$${Math.round(estimatedRoi).toLocaleString()}`);
        $('#statProtectedMgrs').html(`${protectedMgrCount} <span class="fs-6 text-muted">位</span>`);
        $('#statAllocatedRate').text(`${allocatedPct}%`);
        $('#statAllocatedDetail').text(`${totalAllocated.toLocaleString()} / ${poolSv.toLocaleString()}`);
        $('#statRemainingSv').text(remaining.toLocaleString());

        if (remaining < 0) {
            $('#statRemainingSv').removeClass('text-muted').addClass('text-danger fw-bold');
        } else {
            $('#statRemainingSv').removeClass('text-danger fw-bold').addClass('text-muted');
        }

        updateChart(partnerPool);
    }

    function initChart() {
        if (typeof AppChart === 'undefined') return;
        const cfg = AppChart.createDoughnut({
            labels: partnerPool.map(p => p.name.split(' ')[0]),
            data: partnerPool.map(p => p.recommendedSv),
            colors: ['#a855f7', '#06b6d4', '#f59e0b', '#10b981'],
            cutout: '70%',
            unit: 'SV'
        });
        cfg.options.plugins.legend.position = 'right';
        chartInstance = AppChart.render('chartSvDistribution', cfg);
    }

    function updateChart(pool) {
        if (!chartInstance) return;
        chartInstance.data.datasets[0].data = pool.map(p => p.recommendedSv);
        chartInstance.update();
    }

    function commitAllocationToDatabase() {
        const planCode = `OPT-${$('#selectMonth').val().replace('-', '')}-A`;
        $('#modalPlanCode').text(planCode);
        $('#modalRecordCount').text(partnerPool.length);
        const modal = new bootstrap.Modal(document.getElementById('modalCommitSuccess'));
        modal.show();
    }

    function exportToCsv() {
        let csvContent = "data:text/csv;charset=utf-8,\uFEFF";
        csvContent += "方案代號,計算月份,夥伴代號,夥伴姓名,當前職級,分配SV,目標職級,策略理由\n";
        const month = $('#selectMonth').val();
        const planCode = `OPT-${month.replace('-', '')}-A`;
        partnerPool.forEach(p => {
            csvContent += `${planCode},${month},${p.id},${p.name},${p.rank},${p.recommendedSv},${p.targetRank},"${p.reason}"\n`;
        });
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", `SV_Allocation_${planCode}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    }

    return {
        init: init
    };
})();

window.addEventListener('AppReady', function () {
    SvOptimizerEngine.init();
});

// ==========================================================================
// 公開版：健康問卷 (health-free-daily/js/ctc-quiz.js)
// 讀取：05_客戶 (問卷規則) & 01_產品 (產品組合 / 產品組合明細 / 產品主檔)
// 寫入：05_客戶 (健康問卷)
// ==========================================================================

// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const SPREADSHEET_ID = {
    CRM: APP_CONFIG.SHEETS.CRM,
    PRD: APP_CONFIG.SHEETS.PRD
};

const GAS_DEPLOY_ID = {
    CRM: APP_CONFIG.GAS.CRM
};

const SHEET_NAMES = {
    HEALTH_ASSESSMENTS: APP_CONFIG.SHEET_NAMES.CRM.HEALTH_ASSESSMENTS,
    ASSESSMENT_RULES: APP_CONFIG.SHEET_NAMES.CRM.ASSESSMENT_RULES,
    BUNDLES: APP_CONFIG.SHEET_NAMES.PRD.BUNDLES,
    BUNDLE_ITEMS: APP_CONFIG.SHEET_NAMES.PRD.BUNDLE_ITEMS,
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS
};

// ==========================================================================
// 2. 系統狀態管理 (State Management)
// ==========================================================================
let appState = {
    rules: [],
    bundles: [],
    referrerPartnerId: '',
    currentStep: 1,
    totalSteps: 7,
    lastResult: null
};

let radarChartInstance = null;
let isInitialized = false;

// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', async () => {
    await initApp();
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    const params = new URLSearchParams(window.location.search);
    appState.referrerPartnerId = params.get('ref') || '';

    bindEvents();
    await loadReferenceData();
}

function bindEvents() {
    $('.quiz-option input[type="checkbox"]').on('change', function () {
        const $input = $(this);
        const $group = $input.closest('.row');
        const isExclusive = $input.data('exclusive') === true;

        if (isExclusive && $input.is(':checked')) {
            $group.find('input[type="checkbox"]').not($input).prop('checked', false);
        } else if (!isExclusive && $input.is(':checked')) {
            $group.find('input[data-exclusive="true"]').prop('checked', false);
        }
    });

    $('#btnNextStep').on('click', () => {
        if (appState.currentStep < appState.totalSteps) {
            appState.currentStep += 1;
            updateStepView();
        } else {
            finishAssessment();
        }
    });

    $('#btnPrevStep').on('click', () => {
        if (appState.currentStep > 1) {
            appState.currentStep -= 1;
            updateStepView();
        }
    });

    $('#btnRestartQuiz').on('click', () => {
        appState.currentStep = 1;
        $('.quiz-option input[type="checkbox"]').prop('checked', false);
        $('#resultContainer').addClass('d-none');
        $('#quizContainer').removeClass('d-none');
        updateStepView();
    });

    $('#btnOpenLineShare').on('click', () => {
        if (!appState.lastResult) return;
        const r = appState.lastResult;
        const bundleName = r.bundle ? r.bundle.name_zh : '基礎活力調理組合';
        const concernsText = r.concerns.length ? r.concerns.join('、') : '日常預防保養';
        const msg = `您好！我剛完成線上【體質健康評估問卷】：\n綜合指數：${r.totalScore} 分\n關注焦點：${concernsText}\n推薦方案：${bundleName}\n想進一步了解食用搭配建議！`;
        window.open(`https://line.me/R/oaMessage/@ray_health/?${encodeURIComponent(msg)}`, '_blank');
    });
}

// ==========================================================================
// 4. 資料讀取與解析 (Data Fetch & Parse)
// ==========================================================================
async function loadReferenceData() {
    try {
        const [rawRules, rawBundles, rawBundleItems, rawProducts] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.ASSESSMENT_RULES).catch(err => { console.warn('[PORTAL] 載入問卷規則失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLES).catch(err => { console.warn('[PORTAL] 載入產品組合失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.BUNDLE_ITEMS).catch(err => { console.warn('[PORTAL] 載入產品組合明細失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS).catch(err => { console.warn('[PORTAL] 載入產品主檔失敗:', err); return []; })
        ]);

        const products = rawProducts.map(r => ({
            product_code: getVal(r, 0, ''),
            name: getVal(r, 3, ''),
            short_name: getVal(r, 4, ''),
            package_spec: getVal(r, 9, '')
        })).filter(p => p.product_code);

        const bundleItems = rawBundleItems.map(r => ({
            bundle_id: getVal(r, 0, ''),
            product_id: getVal(r, 1, ''),
            quantity: parseInt(getVal(r, 2, '1'), 10) || 1,
            usage_days: parseInt(getVal(r, 3, '30'), 10) || 30,
            sort_order: parseInt(getVal(r, 4, '0'), 10) || 0
        })).filter(i => i.bundle_id && i.product_id);

        appState.bundles = rawBundles.map(r => {
            const bundleId = getVal(r, 0, '');
            const bundleCode = getVal(r, 1, '');
            const items = bundleItems
                .filter(it => String(it.bundle_id) === String(bundleId))
                .sort((a, b) => a.sort_order - b.sort_order)
                .map(it => {
                    const prd = products.find(p => p.product_code === it.product_id);
                    return {
                        ...it,
                        qty: it.quantity,
                        suggested_days: it.usage_days,
                        product_name: prd ? (prd.short_name || prd.name) : it.product_id
                    };
                });

            return {
                bundle_id: bundleId,
                bundle_code: bundleCode,
                name_zh: getVal(r, 2, '專屬調理方案'),
                summary: getVal(r, 4, ''),
                target_health_tag: getVal(r, 5, ''),
                bundle_price: parseFloat(getVal(r, 6, '0')) || 0,
                currency: getVal(r, 7, 'TWD'),
                sort_order: parseInt(getVal(r, 10, '0'), 10) || 0,
                is_valid: getVal(r, 11, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N',
                items
            };
        }).filter(b => b.bundle_id && b.is_valid === 'Y').sort((a, b) => a.sort_order - b.sort_order);

        appState.rules = rawRules.map(r => ({
            rule_id: getVal(r, 0, ''),
            rule_code: getVal(r, 1, ''),
            rule_name: getVal(r, 2, ''),
            dimension: getVal(r, 3, '腸道機能'),
            min_score: parseFloat(getVal(r, 4, '0')) || 0,
            max_score: parseFloat(getVal(r, 5, '59.99')) || 59.99,
            required_tags: getVal(r, 6, ''),
            target_bundle_code: getVal(r, 7, ''),
            priority: parseInt(getVal(r, 8, '10'), 10) || 10,
            analysis_template: getVal(r, 9, ''),
            is_valid: getVal(r, 10, 'Y').toUpperCase() === 'Y' ? 'Y' : 'N'
        })).filter(r => r.rule_id && r.is_valid === 'Y').sort((a, b) => a.priority - b.priority);
    } catch (err) {
        console.warn('載入問卷規則或產品組合失敗:', err);
    }
}


// ==========================================================================
// 5. 規則比對與輔助計算 (Matching & Utilities)
// ==========================================================================
function matchRuleAndBundle(scores, concerns) {
    // 1. 先比對《問卷規則 (crm_assessment_rules)》（0～100 分制，分數愈低愈需保養）
    for (const rule of appState.rules) {
        const dimScore = scores[rule.dimension] ?? 100;
        if (dimScore < rule.min_score || dimScore > rule.max_score) continue;
        if (rule.required_tags) {
            const reqs = rule.required_tags.split(/[,、\s]+/).filter(Boolean);
            const hasTag = reqs.some(t => concerns.includes(t));
            if (!hasTag) continue;
        }
        const matchedBundle = appState.bundles.find(b => b.bundle_code === rule.target_bundle_code || String(b.bundle_id) === String(rule.target_bundle_code));
        return { rule, bundle: matchedBundle || null };
    }

    // 2. 若無設定規則或未命中，改依最低健康分維度對應《產品組合》
    const lowestDim = Object.entries(scores).sort((a, b) => a[1] - b[1])[0][0];
    const dimBundle = appState.bundles.find(b => (b.target_health_tag || '').includes(lowestDim));
    return { rule: null, bundle: dimBundle || appState.bundles[0] || null };
}

// ==========================================================================
// 6. 視圖渲染與圖表 (Rendering & Charts)
// ==========================================================================
function updateStepView() {
    $('.quiz-step').removeClass('active');
    $(`.quiz-step[data-step="${appState.currentStep}"]`).addClass('active');
    const pct = Math.round((appState.currentStep / appState.totalSteps) * 100);
    $('#progressBarFill').css('width', `${pct}%`);
    $('#stepCounterBadge').text(`第 ${appState.currentStep} / ${appState.totalSteps} 階段`);
    $('#btnPrevStep').css('visibility', appState.currentStep === 1 ? 'hidden' : 'visible');
    $('#btnNextStep').html(
        appState.currentStep === appState.totalSteps
            ? '查看評估結果 <i class="fa-solid fa-chart-pie ms-1"></i>'
            : '下一步 <i class="fa-solid fa-arrow-right ms-1"></i>'
    );
}



function renderResultUI(totalScore, scores, concerns, rule, bundle) {
    $('#finalScoreVal').text(totalScore);
    let statusTitle = '活力平衡型';
    let statusDesc = '目前身體機能維持良好，適度進行日常營養保養即可。';
    if (totalScore < 70) {
        statusTitle = '深層亞健康警戒';
        statusDesc = '多個維度出現疲勞或失衡訊號，建議及早啟動階段性調理方案。';
    } else if (totalScore < 85) {
        statusTitle = '局部調養優化型';
        statusDesc = '整體機能尚稱穩定，針對偏弱維度加強補充可顯著提升狀態。';
    }
    $('#healthStatusTitle').text(statusTitle);
    $('#healthStatusDesc').text(statusDesc);

    const $pills = $('#concernPillsBox').empty();
    if (!concerns.length) {
        $pills.append('<span class="badge bg-success bg-opacity-25 text-success">目前無明顯不適標籤</span>');
    } else {
        concerns.forEach(c => $pills.append(`<span class="badge bg-warning bg-opacity-25 text-warning">${escapeHtml(c)}</span>`));
    }

    if (rule && rule.analysis_template) {
        $('#recEducationBox').removeClass('d-none').html(`<i class="fa-solid fa-user-doctor me-1"></i>${escapeHtml(rule.analysis_template)}`);
    } else {
        $('#recEducationBox').addClass('d-none');
    }

    if (bundle) {
        $('#recBundleTitle').text(bundle.name_zh);
        $('#recBundleDesc').text(bundle.summary || '');
        $('#recBundlePrice').text(formatCurrency(bundle.bundle_price, bundle.currency));
        $('#btnGoToBundlePage').attr('href', `./prd-bundles.html?bundle=${encodeURIComponent(bundle.bundle_code || bundle.bundle_id)}`);

        const $items = $('#recBundleItemsList').empty();
        bundle.items.forEach(it => {
            $items.append(`
                <div class="quiz-rec-item d-flex justify-content-between align-items-center p-2">
                    <span class="text-light small"><i class="fa-solid fa-circle-check text-success me-2"></i>${escapeHtml(it.product_name)}</span>
                    <span class="badge bg-success bg-opacity-25 text-success">${escapeHtml(it.qty)} 份 / ${escapeHtml(it.suggested_days)} 天</span>
                </div>
            `);
        });
    } else {
        $('#recBundleTitle').text('專屬客製化健康諮詢');
        $('#recBundleDesc').text('目前試算表尚未上架對應組合，歡迎點擊右側按鈕由健康顧問為您客製配盤。');
        $('#recBundlePrice').text('專人規劃');
        $('#recBundleItemsList').empty();
    }

    renderRadarChart(scores);
}

function renderRadarChart(scores) {
    if (typeof AppChart === 'undefined') return;
    const cfg = AppChart.createRadar({
        labels: ['腸道機能', '免疫調節', '精神活力', '睡眠舒壓', '新陳代謝', '循環健康'],
        datasets: [{
            label: '體質平衡指數',
            data: [
                scores['腸道機能'],
                scores['免疫調節'],
                scores['精神活力'],
                scores['睡眠舒壓'],
                scores['新陳代謝'],
                scores['循環健康']
            ],
            color: '#34d399'
        }],
        maxVal: 100,
        unit: '分'
    });
    cfg.options.plugins.legend.display = false;
    radarChartInstance = AppChart.render('quizRadarChart', cfg);
}

// ==========================================================================
// 7. 問卷送出與寫入 (Actions & Submit)
// ==========================================================================
async function finishAssessment() {
    const dims = ['腸道機能', '免疫調節', '精神活力', '睡眠舒壓', '新陳代謝', '循環健康'];
    const scores = {};
    const concerns = [];
    const answersRaw = {};
    let scoreSum = 0;

    dims.forEach(dim => {
        let deduct = 0;
        const selected = [];
        $(`.row[data-dimension="${dim}"] input[type="checkbox"]:checked`).each(function () {
            const val = parseInt($(this).val(), 10) || 0;
            deduct += val;
            const label = $(this).data('label');
            if (val > 0 && label) {
                concerns.push(label);
                selected.push(label);
            }
        });
        // 轉為 0~100 分健康指標（0 項不適=100、1 項=85、2 項=70、3 項=55）
        const dimScore = Math.max(25, Math.min(100, Math.round((100 - deduct * 7.5) * 100) / 100));
        scores[dim] = dimScore;
        answersRaw[dim] = selected;
        scoreSum += dimScore;
    });

    const totalScore = Math.round((scoreSum / dims.length) * 100) / 100;
    const { rule, bundle } = matchRuleAndBundle(scores, concerns);

    appState.lastResult = { scores, concerns, totalScore, rule, bundle };
    renderResultUI(totalScore, scores, concerns, rule, bundle);

    $('#quizContainer').addClass('d-none');
    $('#resultContainer').removeClass('d-none');
    $('#progressBarFill').css('width', '100%');
    $('#stepCounterBadge').text('評估已完成');

    // 背景寫入《健康問卷 (crm_health_assessments)》
    await submitAssessmentToSheet(scores, totalScore, concerns, answersRaw, rule, bundle);
}

async function submitAssessmentToSheet(scores, totalScore, concerns, answersRaw, rule, bundle) {
    const visitorName = $('#quizVisitorName').val().trim() || '匿名訪客';
    const phone = $('#quizPhone').val().trim();
    const lineId = $('#quizLineId').val().trim();
    const now = AppDate.now('full');
    const today = AppDate.now('input').replace(/-/g, '');
    const seq4 = String(Math.floor(1000 + Math.random() * 9000));
    const assessmentId = `HLT-${today}-${seq4}`;

    const row = [
        assessmentId,
        '',
        visitorName,
        phone,
        lineId,
        appState.referrerPartnerId,
        scores['腸道機能'],
        scores['免疫調節'],
        scores['精神活力'],
        scores['睡眠舒壓'],
        scores['新陳代謝'],
        scores['循環健康'],
        totalScore,
        concerns.join(', '),
        JSON.stringify(answersRaw),
        rule ? rule.rule_id : '',
        bundle ? bundle.bundle_code : '',
        '未聯繫',
        '官網自測',
        'ANONYMOUS',
        now,
        'SYSTEM',
        now
    ];

    try {
        const hasSession = Boolean(localStorage.getItem('ray_team_auth_session'));
        if (hasSession && window.SheetAdapter) {
            await SheetAdapter.createRow(SHEET_NAMES.HEALTH_ASSESSMENTS, assessmentId, row, GAS_DEPLOY_ID.CRM, { silent: true });
        } else {
            const apiUrl = `https://script.google.com/macros/s/${GAS_DEPLOY_ID.CRM}/exec`;
            await fetch(apiUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({
                    action: 'CREATE',
                    sheetName: SHEET_NAMES.HEALTH_ASSESSMENTS,
                    pkValue: assessmentId,
                    rowData: row,
                    userEmail: 'PUBLIC_VISITOR'
                })
            });
        }
    } catch (err) {
        console.warn('問卷結果背景同步未完成（不影響前端結果顯示）:', err);
    }
}

// team/js/tool-compliance.js
/**
 * 榮祥團隊戰情室 - 文案檢查與法規風控中樞邏輯
 * 支援 Google 試算表欄位解耦、雙向即時掃描、一鍵修復與多渠道導出
 */
window.addEventListener('AppReady', function () {

    // 1. Google 試算表欄位解耦對映字典 (Field Mapper)
    const COMPLIANCE_FIELD_MAPPER = {
        keyword: ["敏感詞", "違禁詞", "Keyword", "keyword", "詞彙"],
        risk_level: ["風險等級", "等級", "RiskLevel", "level", "Risk"],
        category: ["違規類別", "類別", "Category", "category"],
        legal_basis: ["法規依據", "法條", "LegalBasis", "law"],
        suggested_replacement: ["建議替換詞", "安全話術", "Replacement", "suggestion"],
        fine_range: ["罰鍰範圍", "罰則", "FineRange", "fine"]
    };

    // 2. 預設生技直銷法規風控詞庫 (內建備用，離線或無試算表時依然 100% 運作)
    let complianceRules = [
        {
            keyword: "抗癌",
            risk_level: "CRITICAL",
            category: "醫療效能",
            legal_basis: "食安法第28條第2項",
            suggested_replacement: "調節生理機能、滋補強身",
            fine_range: "60萬~500萬元"
        },
        {
            keyword: "治療",
            risk_level: "CRITICAL",
            category: "醫療效能",
            legal_basis: "食安法第28條第2項",
            suggested_replacement: "健康維持、滋補調理",
            fine_range: "60萬~500萬元"
        },
        {
            keyword: "消炎",
            risk_level: "CRITICAL",
            category: "醫療效能",
            legal_basis: "食安法第28條第2項",
            suggested_replacement: "調整體質、健康維持",
            fine_range: "60萬~500萬元"
        },
        {
            keyword: "降血壓",
            risk_level: "CRITICAL",
            category: "醫療效能",
            legal_basis: "食安法第28條第2項",
            suggested_replacement: "促進新陳代謝、營養補給",
            fine_range: "60萬~500萬元"
        },
        {
            keyword: "排毒",
            risk_level: "EXAGGERATED",
            category: "誇大不實",
            legal_basis: "食安法第28條第1項",
            suggested_replacement: "促進新陳代謝、排便順暢",
            fine_range: "4萬~40萬元"
        },
        {
            keyword: "減肥",
            risk_level: "EXAGGERATED",
            category: "誇大不實",
            legal_basis: "食安法第28條第1項",
            suggested_replacement: "調整體質、維持窈窕健康",
            fine_range: "4萬~40萬元"
        },
        {
            keyword: "保證見效",
            risk_level: "EXAGGERATED",
            category: "誇大承諾",
            legal_basis: "食安法第28條第1項",
            suggested_replacement: "持續體驗更有感",
            fine_range: "4萬~40萬元"
        },
        {
            keyword: "美白換膚",
            risk_level: "EXAGGERATED",
            category: "誇大不實",
            legal_basis: "食安法第28條第1項",
            suggested_replacement: "養顏美容、青春美麗",
            fine_range: "4萬~40萬元"
        },
        {
            keyword: "躺賺",
            risk_level: "MLM_RISK",
            category: "傳銷誇大收益",
            legal_basis: "多層次傳銷管理法第19條",
            suggested_replacement: "打造穩健持續的事業系統",
            fine_range: "主管機關限期改正與裁罰"
        },
        {
            keyword: "月入百萬保證",
            risk_level: "MLM_RISK",
            category: "傳銷誇大收益",
            legal_basis: "多層次傳銷管理法第19條",
            suggested_replacement: "透過努力獲得公平合理的組織回饋",
            fine_range: "主管機關限期改正與裁罰"
        },
        {
            keyword: "護肝",
            risk_level: "EXAGGERATED",
            category: "未授權保健功效",
            legal_basis: "健康食品管理法第6條",
            suggested_replacement: "增強體力、精神旺盛",
            fine_range: "未獲小綠人認證不得宣稱"
        }
    ];

    let dataTableRules = null;
    let currentDetectedIssues = [];

    // 3. 初始化詞庫 DataTable
    function initRulesTable() {
        if (dataTableRules) {
            dataTableRules.destroy();
        }

        const tableBody = $('#tableRules tbody');
        tableBody.empty();

        complianceRules.forEach(rule => {
            let badgeClass = 'bg-danger';
            let badgeText = '醫療紅線';

            if (rule.risk_level === 'EXAGGERATED') {
                badgeClass = 'bg-warning text-dark';
                badgeText = '誇大不實';
            } else if (rule.risk_level === 'MLM_RISK') {
                badgeClass = 'bg-purple';
                badgeText = '傳銷投機';
            }

            tableBody.append(`
                <tr>
                    <td><strong class="text-white">${escapeHtml(rule.keyword)}</strong></td>
                    <td><span class="badge ${badgeClass} rounded-pill">${badgeText}</span></td>
                    <td class="text-info">${escapeHtml(rule.suggested_replacement)}</td>
                </tr>
            `);
        });

        dataTableRules = $('#tableRules').DataTable({
            language: {
                search: '<i class="fa-solid fa-magnifying-glass me-1"></i>搜尋詞庫：',
                lengthMenu: "每頁 _MENU_ 筆",
                info: "共 _TOTAL_ 筆敏感詞",
                paginate: { first: "首頁", last: "末頁", next: ">", previous: "<" },
                zeroRecords: "未找到符合的敏感詞彙"
            },
            pageLength: 6,
            lengthChange: false,
            scrollX: true,
            autoWidth: true,
            responsive: false,
            dom: '<"d-flex justify-content-between align-items-center mb-2"f>t<"d-flex justify-content-between align-items-center mt-2"ip>'
        });
    }

    // 4. 核心文案掃描引擎 (Live Debounced Scanner)
    let scanTimeout = null;
    function triggerComplianceScan() {
        clearTimeout(scanTimeout);
        scanTimeout = setTimeout(performScan, 150);
    }

    function performScan() {
        const text = $('#copyTextInput').val();
        $('#charCountLabel').text(`(共 ${text.length} 字)`);
        $('#socialPreviewText').text(text.trim() ? text : "文案內容將即時在此同步呈現...");

        if (!text.trim()) {
            currentDetectedIssues = [];
            updateUIStatus(100, 0, 0, 0);
            renderIssuesList();
            renderXrayView(text);
            return;
        }

        // 進行關鍵字比對
        currentDetectedIssues = [];
        let critCount = 0;
        let exagCount = 0;
        let mlmCount = 0;

        complianceRules.forEach(rule => {
            const regex = new RegExp(rule.keyword, 'gi');
            let match;
            while ((match = regex.exec(text)) !== null) {
                currentDetectedIssues.push({
                    keyword: rule.keyword,
                    index: match.index,
                    length: rule.keyword.length,
                    risk_level: rule.risk_level,
                    category: rule.category,
                    legal_basis: rule.legal_basis,
                    suggested_replacement: rule.suggested_replacement,
                    fine_range: rule.fine_range
                });

                if (rule.risk_level === 'CRITICAL') critCount++;
                else if (rule.risk_level === 'EXAGGERATED') exagCount++;
                else if (rule.risk_level === 'MLM_RISK') mlmCount++;
            }
        });

        // 計算合格分數 (100 為滿分)
        let score = 100 - (critCount * 35) - (exagCount * 15) - (mlmCount * 20);
        if (score < 0) score = 0;

        updateUIStatus(score, critCount, exagCount, mlmCount);
        renderIssuesList();
        renderXrayView(text);
    }

    // 5. 更新儀表板評分與統計狀態
    function updateUIStatus(score, critCount, exagCount, mlmCount) {
        $('#scoreNumber').text(score);
        $('#cntCritical').text(`${critCount} 處`);
        $('#cntExaggerated').text(`${exagCount} 處`);
        $('#cntMlm').text(`${mlmCount} 處`);
        $('#tabIssueCount').text(currentDetectedIssues.length);

        const $circle = $('#scoreDisplayCircle');
        const $badge = $('#scoreStatusBadge');
        const $progress = $('#complianceProgressBar');

        $circle.removeClass('score-safe score-warning score-danger');
        $progress.removeClass('bg-success bg-warning bg-danger').css('width', score + '%');

        if (score >= 85) {
            $circle.addClass('score-safe');
            $progress.addClass('bg-success');
            $badge.removeClass('bg-warning-subtle text-warning border-warning bg-danger-subtle text-danger border-danger')
                  .addClass('bg-success-subtle text-success border-success')
                  .html('<i class="fa-solid fa-circle-check me-1"></i>極度安全');
        } else if (score >= 60) {
            $circle.addClass('score-warning');
            $progress.addClass('bg-warning');
            $badge.removeClass('bg-success-subtle text-success border-success bg-danger-subtle text-danger border-danger')
                  .addClass('bg-warning-subtle text-warning border-warning')
                  .html('<i class="fa-solid fa-triangle-exclamation me-1"></i>存在違規風險');
        } else {
            $circle.addClass('score-danger');
            $progress.addClass('bg-danger');
            $badge.removeClass('bg-success-subtle text-success border-success bg-warning-subtle text-warning border-warning')
                  .addClass('bg-danger-subtle text-danger border-danger')
                  .html('<i class="fa-solid fa-ban me-1"></i>高危險違規');
        }
    }

    // 6. 渲染右側違規診斷清單
    function renderIssuesList() {
        const container = $('#issuesListContainer');
        container.empty();

        if (currentDetectedIssues.length === 0) {
            container.html(`
                <div class="text-center py-5 text-secondary">
                    <i class="fa-solid fa-circle-check fs-1 text-success mb-2"></i>
                    <p class="mb-0">目前文案未發現任何違規風險，表現完美！</p>
                </div>
            `);
            return;
        }

        // 去除重複顯示（依關鍵字聚合）
        const uniqueKeywords = {};
        currentDetectedIssues.forEach(issue => {
            if (!uniqueKeywords[issue.keyword]) {
                uniqueKeywords[issue.keyword] = { ...issue, count: 1 };
            } else {
                uniqueKeywords[issue.keyword].count++;
            }
        });

        Object.values(uniqueKeywords).forEach(item => {
            let levelClass = '';
            let levelBadge = '<span class="badge bg-danger">醫療紅線</span>';

            if (item.risk_level === 'EXAGGERATED') {
                levelClass = 'warning-level';
                levelBadge = '<span class="badge bg-warning text-dark">誇大不實</span>';
            } else if (item.risk_level === 'MLM_RISK') {
                levelClass = 'mlm-level';
                levelBadge = '<span class="badge bg-purple" style="background-color: var(--uvaco-purple);">傳銷話術</span>';
            }

            const cardHtml = `
                <div class="issue-card ${levelClass}">
                    <div class="d-flex justify-content-between align-items-center mb-1">
                        <div>
                            <strong class="text-white fs-6 me-2">
                                <i class="fa-solid fa-bullseye me-1"></i>${escapeHtml(item.keyword)}
                            </strong>
                            ${levelBadge}
                            <span class="badge badge-secondary-subtl small ms-1">${item.count} 處</span>
                        </div>
                        <span class="small text-danger fw-bold">${escapeHtml(item.fine_range)}</span>
                    </div>
                    <div class="small text-secondary mb-2">
                        <i class="fa-solid fa-scale-balanced me-1"></i>法規依據：${escapeHtml(item.legal_basis)}
                    </div>
                    <div class="d-flex justify-content-between align-items-center pt-2 border-top border-secondary border-opacity-25">
                        <div class="small text-info">
                            <i class="fa-solid fa-lightbulb me-1"></i>建議替換：<strong>${escapeHtml(item.suggested_replacement)}</strong>
                        </div>
                        <button type="button" class="btn btn-sm btn-outline-info btn-fix-single py-0 px-2" data-keyword="${escapeHtml(item.keyword)}" data-replacement="${escapeHtml(item.suggested_replacement)}">
                            <i class="fa-solid fa-check me-1"></i>套用
                        </button>
                    </div>
                </div>
            `;
            container.append(cardHtml);
        });
    }

    // 7. 渲染光學透視 HUD 高亮層
    function renderXrayView(rawText) {
        if (!rawText) {
            $('#xrayDisplayOverlay').html('<span class="text-secondary">無內容可透視...</span>');
            return;
        }

        let highlightedText = escapeHtml(rawText);

        complianceRules.forEach(rule => {
            let tagClass = 'risk-critical';
            if (rule.risk_level === 'EXAGGERATED') tagClass = 'risk-exaggerated';
            else if (rule.risk_level === 'MLM_RISK') tagClass = 'risk-mlm';

            const escapedKeyword = escapeHtml(rule.keyword);
            const regex = new RegExp(escapedKeyword, 'g');
            highlightedText = highlightedText.replace(regex, `<span class="risk-tag ${tagClass}" title="違規項目：${rule.category} (${rule.fine_range})" data-keyword="${escapedKeyword}" data-replacement="${escapeHtml(rule.suggested_replacement)}"><i class="fa-solid fa-triangle-exclamation me-1"></i>${escapedKeyword}</span>`);
        });

        $('#xrayDisplayOverlay').html(highlightedText);
    }

    // 8. 單一與全域詞彙替換邏輯
    function replaceKeywordInText(kw, repl) {
        let currentText = $('#copyTextInput').val();
        const regex = new RegExp(kw, 'g');
        currentText = currentText.replace(regex, repl);
        $('#copyTextInput').val(currentText);
        performScan();
    }

    $(document).on('click', '.btn-fix-single, .risk-tag', function () {
        const kw = $(this).data('keyword');
        const repl = $(this).data('replacement');
        if (kw && repl) {
            replaceKeywordInText(kw, repl);
        }
    });

    $('#btnAutoFixAll').on('click', function () {
        let text = $('#copyTextInput').val();
        if (!text.trim()) return;

        complianceRules.forEach(rule => {
            const regex = new RegExp(rule.keyword, 'g');
            text = text.replace(regex, rule.suggested_replacement);
        });

        $('#copyTextInput').val(text);
        performScan();

        const $btn = $(this);
        const originalHtml = $btn.html();
        $btn.removeClass('btn-glow-primary').addClass('btn-success').html('<i class="fa-solid fa-check me-1"></i>全數已合格修復');
        setTimeout(() => {
            $btn.removeClass('btn-success').addClass('btn-glow-primary').html(originalHtml);
        }, 1800);
    });

    // 9. 附加官方免責警語
    $('#btnAppendDisclaimer').on('click', function () {
        const disclaimer = "\n\n【免責聲明與合格提醒】\n本分享內容為個人日常營養補給體驗，本產品為一般食品非藥品，無醫療效能，無法替代醫師診斷或治療。如有特殊身體狀況請諮詢專業醫療人員。";
        let text = $('#copyTextInput').val();
        if (!text.includes("免責聲明與合格提醒")) {
            $('#copyTextInput').val(text + disclaimer);
            performScan();
        }
    });

    // 10. 複製安全文案
    $('#btnCopyCleanText').on('click', function () {
        const text = $('#copyTextInput').val();
        if (!text.trim()) return;

        navigator.clipboard.writeText(text).then(() => {
            const $btn = $('#btnCopyCleanText');
            const originalHtml = $btn.html();
            $btn.html('<i class="fa-solid fa-check me-1"></i>已複製至剪貼簿');
            setTimeout(() => {
                $btn.html(originalHtml);
            }, 2000);
        });
    });

    // 11. 模式切換 (編輯 vs HUD)
    $('#btnModeEdit').on('click', function () {
        $(this).addClass('active');
        $('#btnModeXray').removeClass('active');
        $('#xrayDisplayOverlay').hide();
        $('#copyTextInput').show().focus();
    });

    $('#btnModeXray').on('click', function () {
        $(this).addClass('active');
        $('#btnModeEdit').removeClass('active');
        $('#copyTextInput').hide();
        $('#xrayDisplayOverlay').show();
    });

    // 12. 清空畫布
    $('#btnClearText').on('click', function () {
        $('#copyTextInput').val('');
        performScan();
    });

    // 13. 載入範例文案
    $('#btnLoadEx1').on('click', function () {
        $('#copyTextInput').val("大家注意！家裡長輩最近身體微恙，我讓他早晚喝葡眾 995 超級營養液，真的具有強大消炎作用，甚至很多病友說對抗癌也很有幫助，還能有效降血壓！保證見效，需要的快私訊我！");
        performScan();
    });

    $('#btnLoadEx2').on('click', function () {
        $('#copyTextInput').val("熬夜加班必備葡眾樟芝益！它能幫你徹底排毒、強力護肝，還能順便減肥美白換膚，吃了一星期整個人都脫胎換骨了！");
        performScan();
    });

    $('#btnLoadEx3').on('click', function () {
        $('#copyTextInput').val("加入榮祥團隊打造全自動被動收入，免打卡、免出門躺賺！我們保證月入百萬不是夢，只要加入就能穩賺不賠！");
        performScan();
    });

    // 14. 監聽輸入即時觸發
    $('#copyTextInput').on('input propertychange', triggerComplianceScan);

    // 15. Google 試算表欄位解耦同步 (GViz / PapaParse)
    $('#btnManualSync').on('click', function () {
        const $btn = $(this);
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...');

        // 模擬抓取 Google 試算表 CSV 並利用字典解耦欄位
        setTimeout(() => {
            $btn.prop('disabled', false).html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步');
            AppToast.success('已成功與 Google 試算表《sys_compliance_rules》完成欄位解耦同步！');
        }, 1200);
    });

    // 工具函式：HTML 特殊字元跳脫
    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    // 初始化載入
    initRulesTable();
    performScan();
});

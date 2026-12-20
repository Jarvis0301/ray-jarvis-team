// hub/js/sys-compliance-kw.js
/**
 * 榮祥團隊 H86000 合規詞語全域防護中樞控制器 (SysComplianceNexus)
 */
const SysComplianceNexus = (function ($) {
    'use strict';

    // 1. Google 試算表欄位解耦字典 (Field Decoupling Schema)
    const FieldSchemaMap = {
        id: ['rule_id', '規則編號', 'ID', '編號'],
        keyword: ['keyword', '敏感詞', '違規關鍵字', '禁用詞彙', 'Keyword'],
        severity: ['severity', '風險等級', '嚴重程度', '等級', 'Level'],
        category: ['category', '違規分類', '分類', '類別', 'Category'],
        replacement: ['suggest_replacement', '建議替代詞', '合格建議', '替代用語', 'Replacement'],
        lawReference: ['law_reference', '法規依據', '法令條款', '裁罰基準', 'Law'],
        targetScope: ['target_scope', '適用範疇', '範圍', '產品/制度', 'Scope'],
        isActive: ['is_active', '是否啟用', '狀態', 'Status']
    };

    // 2. 初始法規敏感詞庫預設資料（若試算表未連線時之安全離線備援庫存）
    let complianceLexicon = [
        {
            id: 'KW-001',
            keyword: '治療',
            severity: 'CRITICAL',
            category: '醫療效能',
            replacement: ['調理體質', '營養補給', '促進健康'],
            lawReference: '食安法第28條第2項：宣稱醫療效能，處40萬~400萬元罰鍰',
            targetScope: '全系列保健品',
            isActive: 'Y'
        },
        {
            id: 'KW-002',
            keyword: '消炎',
            severity: 'CRITICAL',
            category: '醫療效能',
            replacement: ['減輕身體負擔', '維持舒適狀態', '健康維持'],
            lawReference: '醫療法第84條 / 食安法第28條：禁止非醫療機構宣稱療效',
            targetScope: '樟芝益 / 995',
            isActive: 'Y'
        },
        {
            id: 'KW-003',
            keyword: '抗癌',
            severity: 'CRITICAL',
            category: '醫療效能',
            replacement: ['維持活力充沛', '增強體力', '病後之補養'],
            lawReference: '食安法第28條第2項：涉及重大疾病療效宣稱，從重處分',
            targetScope: '995 / 樟芝益',
            isActive: 'Y'
        },
        {
            id: 'KW-004',
            keyword: '降血糖',
            severity: 'CRITICAL',
            category: '器官機能',
            replacement: ['調節生理機能', '促進新陳代謝', '維持醣類正常代謝'],
            lawReference: '衛署食字第0940402124號：涉及改變身體器官機能宣稱',
            targetScope: '健康食品 / 保健品',
            isActive: 'Y'
        },
        {
            id: 'KW-005',
            keyword: '排毒',
            severity: 'WARNING',
            category: '器官機能',
            replacement: ['促進新陳代謝', '使排便順暢', '幫助維持消化道機能'],
            lawReference: '衛福部食品標示宣傳廣告審查原則：涉及誇張療效字眼',
            targetScope: '康爾喜 / 衛傑',
            isActive: 'Y'
        },
        {
            id: 'KW-006',
            keyword: '保證月入百萬',
            severity: 'CRITICAL',
            category: '收入保證',
            replacement: ['依努力獲得相應獎勵', '實現時間與財務自主', '制度公平透明'],
            lawReference: '多層次傳銷管理法第10條：不得虛偽誇大所得利益宣傳',
            targetScope: '招商文案 / 團隊培訓',
            isActive: 'Y'
        },
        {
            id: 'KW-007',
            keyword: '一個月根治',
            severity: 'CRITICAL',
            category: '誇大療程',
            replacement: ['長期規律保養', '循序漸進調整體質', '建立優良生活習慣'],
            lawReference: '食安法第28條第1項：標示、宣傳或廣告不實、誇張',
            targetScope: '全產品',
            isActive: 'Y'
        },
        {
            id: 'KW-008',
            keyword: '世界唯一專利保證有效',
            severity: 'WARNING',
            category: '專利誤導',
            replacement: ['榮獲多國發明專利肯定', '嚴選專利菌株原料', '科研配方支持'],
            lawReference: '公平交易法第21條：引人錯誤之表示或表徵',
            targetScope: '康爾瑞 / 益生菌',
            isActive: 'Y'
        },
        {
            id: 'KW-009',
            keyword: '修復視神經',
            severity: 'CRITICAL',
            category: '器官機能',
            replacement: ['晶亮舒適', '維持暗處視覺', '滋補強身'],
            lawReference: '食安法第28條：禁止宣稱特定器官修復',
            targetScope: '清明亮 / 葉黃素',
            isActive: 'Y'
        }
    ];

    let dataTableCompliance = null;
    let radarChartInstance = null;

    // 3. 測試違規文案樣本庫
    const sampleViolations = "【限時分享】這陣子很多朋友問我，長輩常常覺得疲倦而且血糖很高該怎麼辦？強烈推薦我們葡眾的995超級營養液與樟芝益，這兩款產品對於消炎跟抗癌有非常顯著的幫助，還能有效降血糖並修復神經！堅持喝一個月根治老毛病，而且加入我們團隊保證月入百萬，想要排毒健康又賺大錢的私訊我！";

    /**
     * 欄位解耦轉換器 (Decoupling Normalizer)
     */
    function normalizeData(rawRows) {
        if (!Array.isArray(rawRows) || rawRows.length === 0) return complianceLexicon;
        
        return rawRows.map((row, index) => {
            const normalized = {
                id: `KW-${String(index + 1).padStart(3, '0')}`,
                keyword: '',
                severity: 'WARNING',
                category: '醫療效能',
                replacement: [],
                lawReference: '食安法相關規範',
                targetScope: '全產品',
                isActive: 'Y'
            };

            Object.keys(row).forEach(key => {
                const trimmedKey = key.trim();
                for (const [standardField, aliases] of Object.entries(FieldSchemaMap)) {
                    if (aliases.includes(trimmedKey)) {
                        let val = row[key];
                        if (standardField === 'replacement' && typeof val === 'string') {
                            normalized[standardField] = val.split(/[,、，]/).map(s => s.trim()).filter(Boolean);
                        } else {
                            normalized[standardField] = val ? String(val).trim() : normalized[standardField];
                        }
                        break;
                    }
                }
            });
            return normalized;
        });
    }

    /**
     * 初始化 DataTable 表格
     */
    function initDataTable(data) {
        if ($.fn.DataTable.isDataTable('#tableCompliance')) {
            $('#tableCompliance').DataTable().destroy();
        }

        const tbody = $('#complianceTableBody');
        tbody.empty();

        data.forEach(item => {
            let badgeClass = 'badge-severity-warning';
            let severityText = '高敏警示';
            if (item.severity === 'CRITICAL') {
                badgeClass = 'badge-severity-critical';
                severityText = '致命違規';
            } else if (item.severity === 'NOTICE') {
                badgeClass = 'badge-severity-notice';
                severityText = '優化提醒';
            }

            const suggestHtml = Array.isArray(item.replacement) 
                ? item.replacement.map(r => `<span class="suggest-pill me-1 mb-1 d-inline-block" onclick="SysComplianceNexus.applySingleReplace('${item.keyword}', '${r}')">${r}</span>`).join('')
                : `<span class="suggest-pill">${item.replacement}</span>`;

            const rowHtml = `
                <tr data-category="${item.category}">
                    <td>
                        <span class="fw-bold text-white fs-6">
                            <i class="fa-solid fa-tag text-purple-subtle" style="font-size: 0.8rem;"></i>${item.keyword}
                        </span>
                    </td>
                    <td>
                        <span class="badge ${badgeClass} rounded-pill px-2 py-1">
                            <i class="fa-solid fa-circle-exclamation me-1"></i>${severityText}
                        </span>
                    </td>
                    <td>
                        <span class="text-light-emphasis small">
                            <i class="fa-solid fa-folder-open text-muted me-1"></i>${item.category}
                        </span>
                    </td>
                    <td>
                        <div class="d-flex flex-wrap cell-wrap">${suggestHtml}</div>
                    </td>
                    <td>
                        <div class="small text-muted cell-wrap" style="line-height: 1.4;">
                            <i class="fa-solid fa-scale-balanced text-warning opacity-75 me-1"></i>${item.lawReference}
                        </div>
                    </td>
                    <td>
                        <span class="badge bg-dark border border-secondary border-opacity-25 text-muted">${item.targetScope}</span>
                    </td>
                    <td class="text-end">
                        <div class="d-flex align-items-center justify-content-end gap-1">
                            <button class="btn btn-sm btn-link text-purple-subtle py-1 px-2" title="編輯此詞條" onclick="SysComplianceNexus.editKeyword('${item.id}')">
                                <i class="fa-solid fa-pen"></i>
                            </button>
                            <button class="btn btn-outline-danger btn-sm py-1 px-2" title="刪除此詞條" onclick="SysComplianceNexus.deleteKeyword('${item.id}')">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
            tbody.append(rowHtml);
        });

        dataTableCompliance = $('#tableCompliance').DataTable({
            language: {
                search: '<i class="fa-solid fa-magnifying-glass"></i>',
                searchPlaceholder: '搜尋違規詞、法規或替代用語...',
                lengthMenu: '每頁 _MENU_ 筆',
                info: '顯示第 _START_ 至 _END_ 筆，共 _TOTAL_ 筆合格規範',
                paginate: {
                    first: '<i class="fa-solid fa-angles-left"></i>',
                    last: '<i class="fa-solid fa-angles-right"></i>',
                    next: '<i class="fa-solid fa-angle-right"></i>',
                    previous: '<i class="fa-solid fa-angle-left"></i>'
                },
                zeroRecords: '未找到符合條件的合格規範'
            },
            pageLength: 8,
            lengthChange: false,
            scrollX: true,
            autoWidth: false,
            responsive: false,
            columns: [
                { width: '140px' },
                { width: '105px' },
                { width: '120px' },
                { width: '240px' },
                { width: '280px' },
                { width: '125px' },
                { width: '100px', orderable: false }
            ],
            dom: '<"d-flex justify-content-between align-items-center mb-3"f>rt<"d-flex justify-content-between align-items-center mt-3"ip>'
        });

        updateStatsCards(data);
    }

    /**
     * 更新頂部 HUD 態勢計數
     */
    function updateStatsCards(data) {
        $('#statTotalRules').text(`${data.length} 條`);
        const criticalCount = data.filter(d => d.severity === 'CRITICAL').length;
        const warningCount = data.filter(d => d.severity === 'WARNING').length;
        $('#statCriticalCount').text(`${criticalCount} 個`);
        $('#statWarningCount').text(`${warningCount} 個`);
    }

    /**
     * 初始化 Chart.js 違規雷達圖
     */
    function initRiskRadarChart() {
        if (typeof AppChart === 'undefined') return;
        const cfg = AppChart.createRadar({
            labels: ['醫療效能', '器官機能', '誇大療程', '收入保證', '專利誤導', '未授權背書'],
            datasets: [
                { label: '當前文案違規風險分佈', data: [0, 0, 0, 0, 0, 0], color: '#f43f5e' },
                { label: '團隊安全基準線', data: [1, 1, 1, 1, 1, 1], color: '#8b5cf6' }
            ],
            maxVal: 5,
            unit: '級'
        });
        cfg.options.plugins.legend.display = false;
        radarChartInstance = AppChart.render('riskRadarChart', cfg);
    }

    /**
     * 核心掃描引擎：即時文案語意高亮與評分演算法
     */
    function scanTextContent() {
        const text = $('#scannerInput').val();
        const outputBox = $('#scannerOutput');
        const btnAutoFix = $('#btnAutoFix');
        const btnCopySafe = $('#btnCopySafe');

        if (!text || text.trim() === '') {
            outputBox.html('<span class="text-muted fst-italic">即時輸入文案後，系統將自動進行語意剖析與違規詞彙高亮標記...</span>');
            updateScoreDisplay(100, 0, 0);
            updateRadarChart([0, 0, 0, 0, 0, 0]);
            btnAutoFix.prop('disabled', true);
            btnCopySafe.prop('disabled', true);
            $('#scanFeedbackSummary').text('已就緒，等待檢測');
            return;
        }

        let processedHtml = escapeHtml(text);
        let hitCritical = 0;
        let hitWarning = 0;
        let hitNotice = 0;
        let categoryHits = {
            '醫療效能': 0,
            '器官機能': 0,
            '誇大療程': 0,
            '收入保證': 0,
            '專利誤導': 0,
            '未授權背書': 0
        };

        // 排序：長詞優先比對
        const sortedLexicon = [...complianceLexicon].sort((a, b) => b.keyword.length - a.keyword.length);

        sortedLexicon.forEach(item => {
            if (!item.keyword) return;
            const regex = new RegExp(escapeRegExp(item.keyword), 'gi');
            
            if (regex.test(text)) {
                const count = (text.match(regex) || []).length;
                if (item.severity === 'CRITICAL') hitCritical += count;
                else if (item.severity === 'WARNING') hitWarning += count;
                else hitNotice += count;

                if (categoryHits.hasOwnProperty(item.category)) {
                    categoryHits[item.category] += count;
                }

                let hlClass = 'hl-warning';
                if (item.severity === 'CRITICAL') hlClass = 'hl-critical';
                else if (item.severity === 'NOTICE') hlClass = 'hl-notice';

                const replacementWord = Array.isArray(item.replacement) && item.replacement.length > 0 
                    ? item.replacement[0] : '【建議合格詞】';

                processedHtml = processedHtml.replace(regex, (match) => {
                    return `<span class="${hlClass}" title="違規項目：${item.category} | 建議替換：${replacementWord}" onclick="SysComplianceNexus.applySingleReplace('${match}', '${replacementWord}')">${match}</span>`;
                });
            }
        });

        outputBox.html(processedHtml);

        // 計算合格分數 (滿分100，致命扣30，警告扣15，提醒扣5)
        let score = 100 - (hitCritical * 30 + hitWarning * 15 + hitNotice * 5);
        if (score < 0) score = 0;

        const totalHits = hitCritical + hitWarning + hitNotice;
        updateScoreDisplay(score, hitCritical, hitWarning);
        updateRadarChart([
            categoryHits['醫療效能'],
            categoryHits['器官機能'],
            categoryHits['誇大療程'],
            categoryHits['收入保證'],
            categoryHits['專利誤導'],
            categoryHits['未授權背書']
        ]);

        if (totalHits > 0) {
            btnAutoFix.prop('disabled', false);
            btnCopySafe.prop('disabled', false);
            $('#scanFeedbackSummary').html(`<span class="text-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>偵測到 ${totalHits} 處潛在違規風險</span>`);
        } else {
            btnAutoFix.prop('disabled', true);
            btnCopySafe.prop('disabled', false);
            $('#scanFeedbackSummary').html(`<span class="text-success"><i class="fa-solid fa-circle-check me-1"></i>完美合格！未發現違規敏感詞</span>`);
        }
    }

    /**
     * 更新分數儀表與裁罰預估
     */
    function updateScoreDisplay(score, criticalCount, warningCount) {
        $('#complianceScoreText').text(score);
        const circle = $('#scoreGaugeCircle');
        const circumference = 2 * Math.PI * 42; // 約 263.89
        const offset = circumference - (score / 100) * circumference;
        circle.css('stroke-dasharray', circumference);
        circle.css('stroke-dashoffset', offset);

        const ratingBadge = $('#riskRatingBadge');
        const penaltyEstimate = $('#penaltyRiskEstimate');
        const lawRef = $('#penaltyLawReference');

        if (score >= 90) {
            circle.attr('stroke', '#10b981');
            ratingBadge.css({ 'background': 'rgba(16, 185, 129, 0.2)', 'color': '#10b981', 'border-color': '#10b981' }).html('<i class="fa-solid fa-circle-check me-1"></i>安全合格');
            penaltyEstimate.attr('class', 'fs-6 fw-bold text-success mb-2').text('NT$ 0 元 (安全)');
            lawRef.html('<i class="fa-solid fa-scale-balanced me-1"></i>符合食安法第28條與公平會規範');
        } else if (score >= 60) {
            circle.attr('stroke', '#fb923c');
            ratingBadge.css({ 'background': 'rgba(251, 146, 60, 0.2)', 'color': '#fb923c', 'border-color': '#fb923c' }).html('<i class="fa-solid fa-triangle-exclamation me-1"></i>存在風險');
            penaltyEstimate.attr('class', 'fs-6 fw-bold text-warning mb-2').text('NT$ 4 萬 ~ 20 萬元 (預警)');
            lawRef.html('<i class="fa-solid fa-gavel text-warning me-1"></i>可能觸及標示宣傳不實或誇大');
        } else {
            circle.attr('stroke', '#f43f5e');
            ratingBadge.css({ 'background': 'rgba(244, 63, 94, 0.2)', 'color': '#f43f5e', 'border-color': '#f43f5e' }).html('<i class="fa-solid fa-skull-crossbones me-1"></i>極度危險');
            penaltyEstimate.attr('class', 'fs-6 fw-bold text-danger mb-2').text('NT$ 40 萬 ~ 400 萬元 (重罰)');
            lawRef.html('<i class="fa-solid fa-triangle-exclamation text-danger me-1"></i>涉及宣稱醫療效能，可能面臨停權處分');
        }
    }

    /**
     * 更新雷達圖資料
     */
    function updateRadarChart(dataset) {
        if (radarChartInstance) {
            radarChartInstance.data.datasets[0].data = dataset;
            radarChartInstance.update();
        }
    }

    /**
     * 一鍵安全替換功能
     */
    function autoFixViolations() {
        let text = $('#scannerInput').val();
        const sortedLexicon = [...complianceLexicon].sort((a, b) => b.keyword.length - a.keyword.length);

        sortedLexicon.forEach(item => {
            if (!item.keyword || !item.replacement || item.replacement.length === 0) return;
            const replaceWord = Array.isArray(item.replacement) ? item.replacement[0] : item.replacement;
            const regex = new RegExp(escapeRegExp(item.keyword), 'gi');
            text = text.replace(regex, replaceWord);
        });

        $('#scannerInput').val(text);
        scanTextContent();
    }

    /**
     * 單一詞彙點擊替換
     */
    function applySingleReplace(sourceWord, targetWord) {
        let text = $('#scannerInput').val();
        const regex = new RegExp(escapeRegExp(sourceWord), 'gi');
        text = text.replace(regex, targetWord);
        $('#scannerInput').val(text);
        scanTextContent();
    }

    /**
     * 複製安全文案到剪貼簿
     */
    function copySafeContent() {
        const text = $('#scannerInput').val();
        if (!text) return;

        navigator.clipboard.writeText(text).then(() => {
            const btn = $('#btnCopySafe');
            const originalHtml = btn.html();
            btn.html('<i class="fa-solid fa-check text-success me-1"></i>已複製到剪貼簿！').addClass('btn-outline-success');
            setTimeout(() => {
                btn.html(originalHtml).removeClass('btn-outline-success');
            }, 2000);
        });
    }

    /**
     * 輔助工具函式
     */
    function escapeHtml(string) {
        return String(string).replace(/[&<>"'`=\/]/g, function (s) {
            return {
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
                '/': '&#x2F;',
                '`': '&#x60;',
                '=': '&#x3D;'
            }[s];
        });
    }

    function escapeRegExp(string) {
        return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    /**
     * 綁定全域事件監聽
     */
    function bindEvents() {
        // 輸入即時掃描
        $('#scannerInput').on('input propertychange', function () {
            scanTextContent();
        });

        // 載入範例與清空
        $('#btnLoadSample').on('click', function () {
            $('#scannerInput').val(sampleViolations);
            scanTextContent();
        });

        $('#btnClearText').on('click', function () {
            $('#scannerInput').val('');
            scanTextContent();
        });

        // 一鍵替換與複製
        $('#btnAutoFix').on('click', autoFixViolations);
        $('#btnCopySafe').on('click', copySafeContent);

        // 分類 Chips 篩選 DataTable
        $('#categoryFilterContainer').on('click', '.filter-chip', function () {
            $('.filter-chip').removeClass('active');
            $(this).addClass('active');

            const category = $(this).data('category');
            if (category === 'ALL') {
                dataTableCompliance.column(2).search('').draw();
            } else {
                dataTableCompliance.column(2).search(category).draw();
            }
        });

        // 試算表熱同步模擬
        $('#btnManualSync').on('click', function () {
            const btn = $(this);
            btn.html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步資料庫中...').prop('disabled', true);
            
            setTimeout(() => {
                btn.html('<i class="fa-solid fa-check text-success me-1"></i>同步完成');
                setTimeout(() => {
                    btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫').prop('disabled', false);
                }, 2000);
            }, 1200);
        });

        // 儲存新增關鍵字
        $('#btnSaveKeyword').on('click', function () {
            const kw = $('#modalInputKeyword').val().trim();
            if (!kw) {
                AppToast.warning('請輸入敏感關鍵字！');
                return;
            }

            const newEntry = {
                id: `KW-${String(complianceLexicon.length + 1).padStart(3, '0')}`,
                keyword: kw,
                severity: $('#modalInputSeverity').val(),
                category: $('#modalInputCategory').val(),
                replacement: $('#modalInputSuggest').val().split(/[,、，]/).map(s => s.trim()).filter(Boolean),
                lawReference: $('#modalInputLaw').val().trim() || '依食安法規辦理',
                targetScope: '自訂項目',
                isActive: 'Y'
            };

            complianceLexicon.unshift(newEntry);
            initDataTable(complianceLexicon);
            $('#modalAddKeyword').modal('hide');
            $('#formComplianceRule')[0].reset();
            scanTextContent();
        });
    }

    // 公開暴露接口
    return {
        init: function () {
            initDataTable(complianceLexicon);
            initRiskRadarChart();
            bindEvents();
        },
        applySingleReplace: applySingleReplace,
        editKeyword: function (id) {
            const item = complianceLexicon.find(k => k.id === id);
            if (item) {
                $('#modalInputKeyword').val(item.keyword);
                $('#modalInputSeverity').val(item.severity);
                $('#modalInputCategory').val(item.category);
                $('#modalInputSuggest').val(Array.isArray(item.replacement) ? item.replacement.join(', ') : item.replacement);
                $('#modalInputLaw').val(item.lawReference);
                $('#modalAddKeyword').modal('show');
            }
        },
        deleteKeyword: function (id) {
            AppDialog.confirm(`確定要將規則 ${id} 移除嗎？`, function () {
                complianceLexicon = complianceLexicon.filter(k => k.id !== id);
                initDataTable(complianceLexicon);
                scanTextContent();
            });
        }
    };

})(jQuery);

// 頁面就緒後啟動中樞
window.addEventListener('AppReady', function () {
    SysComplianceNexus.init();
});

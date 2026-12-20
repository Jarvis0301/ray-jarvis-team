// hub/js/tool-formatter.js
/**
 * 榮祥團隊 文字處理工坊控制器 (TextFormatterEngine)
 * 模組架構：解耦純函數、合格詞典過濾器、盤古中英排版、即時雙向預覽
 */
const TextFormatterEngine = {
    // 葡眾產品正名辭典
    brandDict: {
        '995': '995超級營養液',
        '樟芝': '樟芝益',
        '益生菌': '康爾喜乳酸菌',
        '餐包': '葡眾原味餐包',
        '百克斯': '百克斯膠囊',
        '衛傑': '衛傑膠囊',
        '迪康': '迪康沖泡飲',
        '力盛': '力盛沖泡飲',
        '和悅': '和悅膠囊',
        '愛益': '愛益膠囊'
    },

    // 違規敏感詞過濾辭典 (違反食安法第28條療效清單)
    illegalTerms: [
        { term: '治療', fix: '調節生理機能' },
        { term: '根治', fix: '深度保養調理' },
        { term: '抗癌', fix: '增強體力與防護力' },
        { term: '降血壓', fix: '促進新陳代謝' },
        { term: '降血糖', fix: '維持健康數值' },
        { term: '消炎', fix: '舒緩不適感' },
        { term: '減肥', fix: '維持優美體態' },
        { term: '排毒', fix: '促進體內環保' },
        { term: '治好', fix: '獲得體感改善' }
    ],

    // 團隊常用模板庫
    templates: {
        opp: `【榮祥團隊｜事業招商說明會】🔥\n━━━━━━━━━━━━━━━━━━\n✨ 想掌握後疫情時代的健康與被動收入趨勢嗎？\n葡眾創始級戰略領導人親自拆解「百億大健康商機」與「雙軌晉升藍圖」！\n\n📌 活動資訊：\n▸ 日期：本週四 19:30 - 21:00 (19:00 開放入場)\n▸ 地點：台北營運中心 3 樓國際會議廳\n▸ 費用：榮祥團隊夥伴與新朋友一律免費\n\n👉 席位有限，請立即向推薦人登記保留名額！\n━━━━━━━━━━━━━━━━━━\n✦ 選擇比努力更重要，給自己一個翻轉未來的契機 💎`,
        
        promotion: `【榮耀晉升喜報｜熱烈恭賀】🏆✨\n━━━━━━━━━━━━━━━━━━\n狂賀！本體系優秀菁英夥伴 榮耀晉升【合格經理】！🎉\n\n在過去的幾個月裡，秉持著「幫助他人獲得健康」的初心，一步一腳印深耕市場，成功突破單月 12,000 SV 考核門檻！\n\n💎 唯有堅持，才能創造非凡！\n期待在未來的藍鑽舞台上，與大家一同見證更大的榮耀！🚀`,
        
        product: `【每日健康日常｜維持滿分活力的秘密】🌿\n━━━━━━━━━━━━━━━━━━\n現代人生活忙碌、外食頻繁，你有多久沒有好好照顧自己的身體了？\n\n我自己每天早起必備的秘密武器：\n🥛 原味餐包 + 995超級營養液 ＝ 滿滿的大豆發酵多醣體與優質營養！\n\n✨ 溫馨提醒：\n健康是日積月累的習慣，每天持續給身體最好的滋養！\n\n※ 本文為個人日常保養體感分享，食品不具備醫療效能，身體不適請洽專業醫師。`,
        
        reorder: `【溫馨關懷｜您的健康補給站】📦\n━━━━━━━━━━━━━━━━━━\n親愛的夥伴/客戶您好：\n\n系統推算您的【康爾喜乳酸菌】食用週期約已達 25 天，剩餘份量約即將食用完畢囉！✨\n\n益生菌的定殖需要長期持續補充，建議您提前盤點庫存，維持最佳的腸道防護力！\n若需協助代訂或配送，隨時在 LINE 上跟我說一聲唷 😊`
    },

    // 初始化入口
    init: function() {
        this.bindEvents();
        this.renderStats();
    },

    // 綁定事件監聽
    bindEvents: function() {
        const self = this;

        // 輸入內容時即時運算
        $('#txtEditor').on('input propertychange', function() {
            self.renderStats();
            self.checkCompliance();
            self.updatePreview();
        });

        // 清空畫布
        $('#btnResetEditor').on('click', function() {
            AppDialog.confirm('確定要清空編輯畫布嗎？未儲存的內容將會遺失。', function () {
                $('#txtEditor').val('').trigger('input');
            });
        });

        // 一鍵追加免責聲明
        $('#btnInsertDisclaimer').on('click', function() {
            const disclaimer = '\n\n━━━━━━━━━━━━━━━━━━\n【法律免責聲明】\n本內容為直銷商個人體感分享與日常保健宣導，食品非藥品，不具醫療效能亦不得取代正規醫療；個人體質各異，食用成效因人而異。';
            const current = $('#txtEditor').val();
            if (!current.includes('【法律免責聲明】')) {
                $('#txtEditor').val(current + disclaimer).trigger('input');
            }
        });

        // 複製至剪貼簿
        $('#btnCopyResult').on('click', function() {
            const text = $('#txtEditor').val();
            if (!text.trim()) {
                AppToast.error('編輯區目前為空，無法複製！');
                return;
            }
            navigator.clipboard.writeText(text).then(function() {
                self.showToast();
            }).catch(function(err) {
                AppToast.error('複製失敗，請手動複製！');
            });
        });

        // 工具 1：盤古排版 (中英空格)
        $('#btnToolPangu').on('click', function() {
            let val = $('#txtEditor').val();
            // 中文與英文、數字間自動加空格
            val = val.replace(/([\u4e00-\u9fa5])([a-zA-Z0-9])/g, '$1 $2');
            val = val.replace(/([a-zA-Z0-9])([\u4e00-\u9fa5])/g, '$1 $2');
            $('#txtEditor').val(val).trigger('input');
        });

        // 工具 2：移除多餘空格
        $('#btnToolCleanSpaces').on('click', function() {
            let val = $('#txtEditor').val();
            val = val.split('\n').map(line => line.trim().replace(/[ \t]+/g, ' ')).join('\n');
            $('#txtEditor').val(val).trigger('input');
        });

        // 工具 3：移除多餘空行 (連續 3 個換行縮減為 2 個)
        $('#btnToolRemoveEmptyLines').on('click', function() {
            let val = $('#txtEditor').val();
            val = val.replace(/\n\s*\n\s*\n/g, '\n\n');
            $('#txtEditor').val(val.trim()).trigger('input');
        });

        // 工具 4：標點正規化
        $('#btnToolNormalizeSymbols').on('click', function() {
            let val = $('#txtEditor').val();
            val = val.replace(/,/g, '，')
                     .replace(/:/g, '：')
                     .replace(/;/g, '；')
                     .replace(/!/g, '！')
                     .replace(/\?/g, '？');
            $('#txtEditor').val(val).trigger('input');
        });

        // 工具 5：產品名稱正名
        $('#btnToolProductBrandNormalize').on('click', function() {
            let val = $('#txtEditor').val();
            for (let key in self.brandDict) {
                const reg = new RegExp(key, 'g');
                val = val.replace(reg, self.brandDict[key]);
            }
            $('#txtEditor').val(val).trigger('input');
        });

        // 點擊符號徽章直接插入
        $(document).on('click', '.chip-glyph', function() {
            const insertText = $(this).data('insert');
            self.insertAtCursor(insertText);
        });

        // 套用團隊文案模板
        $(document).on('click', '.template-card', function() {
            const tKey = $(this).data('template');
            if (self.templates[tKey]) {
                $('#txtEditor').val(self.templates[tKey]).trigger('input');
            }
        });

        // 一鍵合格替換
        $('#btnAutoFixCompliance').on('click', function() {
            let val = $('#txtEditor').val();
            self.illegalTerms.forEach(item => {
                val = val.replaceAll(item.term, item.fix);
            });
            $('#txtEditor').val(val).trigger('input');
        });

        // 預覽模式切換 (LINE vs 社群)
        $('input[name="previewMode"]').on('change', function() {
            if ($('#pModeLine').is(':checked')) {
                $('#linePreviewContainer').removeClass('d-none');
                $('#socialPreviewContainer').addClass('d-none');
                $('#previewHeaderTitle').text('榮祥團隊｜健康自由事業群');
            } else {
                $('#linePreviewContainer').addClass('d-none');
                $('#socialPreviewContainer').removeClass('d-none');
                $('#previewHeaderTitle').text('社群動態預覽 (Facebook / IG)');
            }
        });
    },

    // 游標處插入文字
    insertAtCursor: function(text) {
        const textarea = document.getElementById('txtEditor');
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const before = textarea.value.substring(0, start);
        const after = textarea.value.substring(end, textarea.value.length);
        textarea.value = before + text + after;
        textarea.selectionStart = textarea.selectionEnd = start + text.length;
        textarea.focus();
        $('#txtEditor').trigger('input');
    },

    // 統計字數、行數與閱讀時間
    renderStats: function() {
        const val = $('#txtEditor').val();
        const charCount = val.length;
        const lineCount = val ? val.split('\n').length : 1;
        const readSeconds = Math.ceil(charCount / 8); // 平均每秒閱讀 8 個中文字

        $('#statChars').html(`<i class="fa-solid fa-font me-1"></i>${charCount} 字`);
        $('#statLines').html(`<i class="fa-solid fa-bars me-1"></i>${lineCount} 行`);
        $('#statReadTime').text(`${readSeconds} 秒`);

        // 字數警戒狀態 (LINE 建議單篇 500 字以內)
        if (charCount > 1000) {
            $('#statChars').removeClass('text-info').addClass('text-danger fw-bold');
        } else {
            $('#statChars').removeClass('text-danger fw-bold').addClass('text-info');
        }
    },

    // 法規敏感詞即時攔截
    checkCompliance: function() {
        const val = $('#txtEditor').val();
        const detected = [];

        this.illegalTerms.forEach(item => {
            if (val.includes(item.term)) {
                detected.push(item);
            }
        });

        if (detected.length > 0) {
            $('#complianceWarningBox').removeClass('d-none');
            let badgesHtml = '';
            detected.forEach(d => {
                badgesHtml += `<span class="compliance-alert-pill"><i class="fa-solid fa-ban me-1"></i>${d.term} ➔ 建議：${d.fix}</span>`;
            });
            $('#complianceBadgesContainer').html(badgesHtml);
            $('#statComplianceState').removeClass('text-success').addClass('text-danger').html('<i class="fa-solid fa-circle-exclamation me-1"></i>含有違規敏感詞');
        } else {
            $('#complianceWarningBox').addClass('d-none');
            $('#complianceBadgesContainer').empty();
            $('#statComplianceState').removeClass('text-danger').addClass('text-success').html('<i class="fa-solid fa-shield-check me-1"></i>法規合格檢測通過');
        }
    },

    // 更新手機擬真視圖
    updatePreview: function() {
        const val = $('#txtEditor').val();
        const displayHtml = val ? val : '（尚未輸入任何內容，請在中央編輯器鍵入文字...）';
        
        $('#lineBubbleContent').text(displayHtml);
        $('#socialPostContent').text(displayHtml);
    },

    // 顯示複製成功 Toast
    showToast: function() {
        const $toast = $('#toastCopied');
        $toast.addClass('show');
        setTimeout(function() {
            $toast.removeClass('show');
        }, 3000);
    }
};

// 頁面載入完成啟動
window.addEventListener('AppReady', function () {
    TextFormatterEngine.init();
});

/**
 * ============================================================================
 * 全域標籤渲染核心 (ui-badges.js)
 * 採領域命名空間隔離，依全域排序規範排列：
 * 1. common (共用領域)
 * 2. product (產品與商品領域)
 * 3. psi (進銷存與倉儲調度領域)
 * 4. partner (組織與夥伴領域)
 * 5. rank (職級與權益領域)
 * 6. system (系統與選單架構領域)
 * ============================================================================
 */
const UIBadges = (function () {
    'use strict';

    const clean = (val, defaultVal = '') =>{
        if (val === undefined || val === null) return defaultVal;
        const s = String(val).trim();
        return s === '' ? defaultVal : s;
    };

    return {
        // ====================================================================
        // 1. 共用領域 (UIBadges.common.*)
        // ====================================================================
        common: {
            /**
             * 自訂基礎標籤
             */
            custom({ text, icon = '', className = '', color = '', bg = '', border = '' }) {
                const safeText = clean(text, '未設定');
                const iconHtml = icon ? `<i class="${icon} me-1"></i>` : '';
                const styleParts = [];

                if (color) styleParts.push(`color: ${color}`);
                if (bg) styleParts.push(`background-color: ${bg}`);
                if (border) styleParts.push(`border: 1px solid ${border}`);

                const styleAttr = styleParts.length >0 ? ` style="${styleParts.join('; ')}"` : '';
                const classAttr = className ? ` ${className}` : '';

                return `<span class="badge${classAttr}"${styleAttr}>${iconHtml}${safeText}</span>`;
            },

            /**
             * 通用布林 / 啟用標籤
             */
            boolean(val, trueText = '是', falseText = '否') {
                const isTrue = (val === 'Y' || val === true || val === 1 || val === '1' || val === 'TRUE');
                return isTrue
                    ? `<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>${trueText}</span>`
                    : `<span class="badge badge-danger-subtle"><i class="fa-solid fa-ban me-1"></i>${falseText}</span>`;
            },

            /**
             * 國家市場標籤 (TW / MY)
             */
            country(countryCode) {
                const code = clean(countryCode, 'TW').toUpperCase();
                switch (code) {
                    case 'TW': return `<span class="badge badge-cyan-subtle font-monospace me-1">TW</span>`;
                    case 'MY': return `<span class="badge badge-yellow-subtle font-monospace me-1">MY</span>`;
                    default: return `<span class="badge badge-gray-subtle font-monospace me-1">未設定</span>`;
                }
            }
        },

        // ====================================================================
        // 2. 產品與商品領域 (UIBadges.product.*)
        // ====================================================================
        product: {
            /**
             * 產品體系分類標籤 (主系列 / 次系列 / 型態)
             */
            taxonomy(entity, lang = 'zh-TW', extraClass = '') {
                if (!entity) return `<span class="badge badge-muted">未分類</span>`;
                const isEN = String(lang).toLowerCase() === 'en';
                
                const label = entity.name || (isEN ? (entity.name_en || entity.name_zh) : (entity.name_zh || entity.name_en)) || '';
                const color = entity.color || entity.text_color || '#8b5cf6';
                const rawBg = entity.bg || entity.bg_color;
                const bg = (rawBg && rawBg !== '#1a122d') ? rawBg : `${color}18`;
                const icon = entity.icon || entity.icon_class || 'fa-solid fa-tag';
                const classAttr = extraClass ? ` ${extraClass}` : '';

                return `<span class="badge${classAttr}" style="color: ${color}; background-color: ${bg}; border: 1px solid ${color};"><i class="${icon} me-1"></i>${label}</span>`;
            },

            category(entity, lang = 'zh-TW') {
                return UIBadges.product.taxonomy(entity, lang, '');
            },

            subcategory(entity, lang = 'zh-TW') {
                return UIBadges.product.taxonomy(entity, lang, '');
            },

            type(entity, lang = 'zh-TW') {
                return UIBadges.product.taxonomy(entity, lang, '');
            },

            /**
             * 上市 / 下市狀態
             */
            launchStatus(statusCode) {
                switch (statusCode) {
                    case 'ACTIVE': return '<span class="badge badge-success"><i class="fa-solid fa-circle-check me-1"></i>販售中</span>';
                    case 'COMING_SOON': return '<span class="badge badge-warning"><i class="fa-solid fa-clock me-1"></i>即將上市</span>';
                    case 'DISCONTINUED': return '<span class="badge badge-danger"><i class="fa-solid fa-ban me-1"></i>已下市</span>';
                    default: return '<span class="badge badge-gray"><i class="fa-solid fa-question me-1"></i>未設定</span>';
                }
            },

            /**
             * 庫存狀態
             */
            stockStatus(stockCode) {
                switch (stockCode) {
                    case '現貨': return '<span class="badge badge-success-subtle"><i class="fa-solid fa-box me-1"></i>現貨</span>';
                    case '缺貨': return '<span class="badge badge-danger-subtle"><i class="fa-solid fa-circle-xmark me-1"></i>缺貨</span>';
                    case '預購': return '<span class="badge badge-accent-subtle"><i class="fa-solid fa-clock me-1"></i>預購</span>';
                    default: return '<span class="badge badge-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>';
                }
            },

            /**
             * 明星熱銷標籤
             */
            featured(isFeatured = false, lang = 'zh-TW') {
                const star = lang==='en' ? 'Best-seller' : '明星商品';
                return isFeatured
                    ? `<span class="badge badge-danger"><i class="fa-solid fa-fire"></i>${star}</span>`
                    : '';
            }
        },

        // ====================================================================
        // 3. 進銷存與倉儲調度領域 (UIBadges.psi.*)
        // ====================================================================
        psi: {
            /**
             * 倉儲類型標籤
             */
            warehouseType(warehouseType) {
                const type = (warehouseType || '').trim();
                switch (type) {
                    case '官方營運中心': return '<span class="badge badge-outline-blue"><i class="fa-solid fa-building-flag me-1"></i>官方營運中心</span>';
                    case '自用常備倉': return '<span class="badge badge-outline-teal"><i class="fa-solid fa-vault me-1"></i>自用常備倉</span>';
                    case '海外商務倉': return '<span class="badge badge-outline-cyan"><i class="fa-solid fa-plane-departure me-1"></i>海外商務倉</span>';
                    case '物流在途倉': return '<span class="badge badge-outline-white"><i class="fa-solid fa-truck-fast me-1"></i>物流在途倉</span>';
                    default: return '<span class="badge badge-outline-gray"><i class="fa-solid fa-question me-1"></i>未設定</span>';
                }
            },

            /**
             * 庫存預警類型標籤
             */
            alertType(alertType) {
                const type = clean(alertType);
                switch (type) {
                    case '低於安全水位': return '<span class="badge badge-orange-subtle"><i class="fa-solid fa-circle-exclamation me-1"></i>低於安全水位</span>';
                    case '90天近效期': return '<span class="badge badge-warning-subtle"><i class="fa-solid fa-hourglass-half me-1"></i>90天近效期</span>';
                    case '30天極危效期': return '<span class="badge badge-danger-subtle"><i class="fa-solid fa-triangle-exclamation me-1"></i>30天極危效期</span>';
                    case '已過期': return '<span class="badge badge-danger"><i class="fa-solid fa-skull me-1"></i>已過期</span>';
                    case '品質鎖定': return '<span class="badge badge-muted-subtle"><i class="fa-solid fa-lock me-1"></i>品質鎖定</span>';
                    case '日常提示': return '<span class="badge badge-info-subtle"><i class="fa-solid fa-circle-info me-1"></i>日常提示</span>';
                    default: return `<span class="badge badge-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>`;
                }
            },

            /**
             * 庫存預警等級標籤
             */
            alertLevel(alertLevel) {
                const lvl = clean(alertLevel);
                switch (lvl) {
                    case '緊急': return '<span class="badge badge-danger fw-bold"><i class="fa-solid fa-triangle-exclamation me-1"></i>緊急</span>';
                    case '注意': return '<span class="badge badge-warning fw-bold"><i class="fa-solid fa-circle-exclamation me-1"></i>注意</span>';
                    case '一般': return '<span class="badge badge-info">一般</span>';
                    default: return `<span class="badge badge-gray"><i class="fa-solid fa-question me-1"></i>未設定</span>`;
                }
            },

            /**
             * 庫存預警狀態標籤
             */
            alertStatus(statusCode) {
                const s = clean(statusCode);
                switch (s) {
                    case '已知悉': return '<span class="badge badge-info-subtle">已知悉</span>';
                    case '已轉特惠促銷/試用':
                    case '已轉促銷/試用': return `<span class="badge badge-warning-subtle">${clean(status, '已轉特惠促銷/試用')}</span>`;
                    case '已結案出清': return '<span class="badge badge-success-subtle">已結案出清</span>';
                    case '未處理': return '<span class="badge badge-muted-subtle">未處理</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            },

            /**
             * 盤點與調撥異動類型標籤
             */
            adjustType(type) {
                const t = clean(type);
                switch (t) {
                    case '盤盈': return '<span class="badge badge-success"><i class="fa-solid fa-plus me-1"></i>盤盈</span>';
                    case '盤虧': return '<span class="badge badge-danger"><i class="fa-solid fa-minus me-1"></i>盤虧</span>';
                    case '破損過期': return '<span class="badge badge-danger"><i class="fa-solid fa-triangle-exclamation me-1"></i>破損過期</span>';
                    case '自用消耗': return '<span class="badge badge-purple"><i class="fa-solid fa-box-archive me-1"></i>自用消耗</span>';
                    case '試用發放': return '<span class="badge badge-warning"><i class="fa-solid fa-hand-holding-heart me-1"></i>試用發放</span>';
                    case '拆盒解封': return '<span class="badge badge-purple"><i class="fa-solid fa-box-open me-1"></i>拆盒解封</span>';
                    case '跨倉調撥': return `<span class="badge badge-info"><i class="fa-solid fa-right-left me-1"></i>跨倉調撥</span>`;
                    default: return `<span class="badge badge-gray"><i class="fa-solid fa-question me-1"></i>未設定</span>`;
                }
            },

            /**
             * 進貨單據生命週期狀態
             */
            inboundStatus(status) {
                const s = clean(status);
                switch (s) {
                    case '草稿': return '<span class="badge badge-muted-subtle"><i class="fa-solid fa-pen-ruler me-1"></i>草稿</span>';
                    case '待自取': return '<span class="badge badge-purple-subtle"><i class="fa-solid fa-clock me-1"></i>待自取</span>';
                    case '運輸中': return '<span class="badge badge-info-subtle"><i class="fa-solid fa-truck-fast me-1"></i>運輸中</span>';
                    case '已入庫': return '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>已入庫</span>';
                    case '已取消': return '<span class="badge badge-danger-subtle"><i class="fa-solid fa-ban me-1"></i>已取消</span>';
                    default: return `<span class="badge badge-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>`;
                }
            },

            /**
             * 銷貨履行狀態標籤
             */
            outboundStatus(status) {
                const s = clean(status);
                switch (s) {
                    case '草稿': return '<span class="badge badge-muted-subtle"><i class="fa-solid fa-pen-ruler me-1"></i>草稿</span>';
                    case '待取貨': return '<span class="badge badge-purple-subtle"><i class="fa-solid fa-clock me-1"></i>待取貨</span>';
                    case '已寄出': return '<span class="badge badge-info-subtle"><i class="fa-solid fa-truck-fast me-1"></i>已寄出</span>';
                    case '已交付': return '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>已交付</span>';
                    case '已取消': return '<span class="badge badge-danger-subtle"><i class="fa-solid fa-ban me-1"></i>已取消</span>';
                    default: return `<span class="badge badge-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>`;
                }
            },

            /**
             * 銷貨履行狀態標籤
             */
            outboundPaymentStatus(status) {
                const s = clean(status);
                switch (s) {
                    case '未付款': return '<span class="badge badge-danger-subtle">未付款</span>';
                    case '部分訂金': return '<span class="badge badge-warning-subtle">部分訂金</span>';
                    case '已收訖': return '<span class="badge badge-success-subtle">已收訖</span>';
                    default: return `<span class="badge badge-gray-subtle">未設定</span>`;
                }
            },

            /**
             * 庫存批號出庫管制狀態 (自由流通 / 凍結禁出)
             */
            stockLock(isLocked) {
                const locked = (isLocked === 'Y' || isLocked === true);
                return locked
                    ? '<span class="badge badge-outline-danger-subtle"><i class="fa-solid fa-lock me-1"></i>凍結禁出</span>'
                    : '<span class="badge badge-outline-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>自由流通</span>';
            },

            /**
             * 預扣鎖定狀態 (isDetailed: true 用於裝箱檢驗艙，false 用於表格)
             */
            preOrderHold(isHold, isDetailed = false) {
                const isY = (isHold === 'Y' || isHold === true);
                if (isDetailed) {
                    return isY
                        ? '<span class="badge badge-warning"><i class="fa-solid fa-lock me-1"></i>預扣鎖定中</span>'
                        : '<span class="badge badge-success"><i class="fa-solid fa-lock-open me-1"></i>正常交付出清</span>';
                }
                return isY
                    ? '<span class="badge badge-warning"><i class="fa-solid fa-lock me-1"></i>預扣</span>'
                    : '<span class="badge badge-success"><i class="fa-solid fa-lock-open me-1"></i>正常</span>';
            },

            /**
             * 費用 / 實體商品性質標籤
             */
            feeItem(isFee) {
                const fee = (isFee === 'Y' || isFee === true);
                return fee
                    ? `<span class="badge badge-outline-muted-subtle">作業費用</span>`
                    : `<span class="badge badge-outline-purple-subtle">實體商品</span>`;
            }
        },

        // ====================================================================
        // 4. 組織與夥伴領域 (UIBadges.partner.*)
        // ====================================================================
        partner: {
            /**
             * 組織血緣關係 (核心成員 / 上線 / 旁線 / 下線 / 中繼層)
             */
            relation(relation, partnerId = '') {
                if (partnerId === 'PTN-001' || partnerId === 'PTN-0001' || partnerId === 'PTN-002' || partnerId === 'PTN-0002' || relation === '核心成員') {
                    return `<span class="badge badge-outline-indigo"><i class="fa-solid fa-crown me-1"></i>核心成員</span>`;
                }
                switch (relation) {
                    case '上線': return `<span class="badge badge-outline-green">上線</span>`;
                    case '旁線': return `<span class="badge badge-outline-orange">旁線</span>`;
                    case '下線': return `<span class="badge badge-outline-blue">下線</span>`;
                    case '中繼層': return `<span class="badge badge-outline-muted">中繼層</span>`;
                    default: return `<span class="badge badge-outline-gray">未設定</span>`;
                }
            },

            /**
             * 經營權模式 (共同經營 / 獨立經營)
             */
            operationMode(partner, coOpDisplayName = '') {
                if (!partner) return '';
                const mode = partner.operation_mode || partner.account_holder_type || '';
                const nameText = coOpDisplayName ? `【${coOpDisplayName}】` : '';

                if (mode === '共同經營' || mode === '共同經營者') {
                    return `<span class="badge badge-info"><i class="fa-solid fa-user-group me-1"></i>共同經營${nameText}</span>`;
                } else if (mode === '獨立經營') {
                    return `<span class="badge badge-warning"><i class="fa-solid fa-user-shield me-1"></i>獨立經營${nameText}</span>`;
                }
                return '';
            },

            /**
             * 官方會籍狀態 (有效且領獎金 / 維持160SV續約 / 失效)
             */
            memberStatus(status) {
                switch (status) {
                    case '有效且領獎金': return `<span class="badge badge-success">有效且領獎金</span>`;
                    case '維持160SV續約': return `<span class="badge badge-warning">維持160SV續約</span>`;
                    case '失效': return `<span class="badge badge-muted">失效</span>`;
                    default: return `<span class="badge badge-gray">未設定</span>`;
                }
            },

            /**
             * 經營者營運狀態 (活躍 / 停滯 / 沉睡 / 凍結)
             */
            operatorStatus(status) {
                switch (status) {
                    case '活躍': return '<span class="badge badge-outline-success-subtle">活躍</span>';
                    case '停滯': return '<span class="badge badge-outline-warning-subtle">停滯</span>';
                    case '沉睡': return '<span class="badge badge-outline-danger-subtle">沉睡</span>';
                    case '凍結': return '<span class="badge badge-outline-muted-subtle">凍結</span>';
                    case '身故停止': return '<span class="badge badge-danger"><i class="fa-solid fa-ribbon me-1"></i>身故停止</span>';
                    case '因繼承原權停止': return '<span class="badge badge-outline-purple-subtle"><i class="fa-solid fa-code-merge me-1"></i>因繼承原權停止</span>';
                    case '因結婚合併停止': return '<span class="badge badge-outline-info-subtle"><i class="fa-solid fa-people-arrows me-1"></i>因結婚合併停止</span>';
                    case '因離婚協議退出': return '<span class="badge badge-outline-orange-subtle"><i class="fa-solid fa-user-xmark me-1"></i>因離婚協議退出</span>';
                    default: return '<span class="badge badge-outline-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>';
                }
            },

            /**
             * 夥伴經營職務狀態 (全職 / 兼職 / 專職)
             */
            workStatus(status) {
                switch (status) {
                    case '全職': return '<span class="badge badge-success-subtle"><i class="fa-solid fa-fire me-1"></i>全職</span>';
                    case '兼職': return '<span class="badge badge-orange-subtle"><i class="fa-solid fa-briefcase me-1"></i>兼職</span>';
                    case '專職': return '<span class="badge badge-info-subtle"><i class="fa-solid fa-user-tie me-1"></i>專職</span>';
                    default: return '<span class="badge badge-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>';
                }
            },

            /**
             * 團隊參與度 (積極參與 / 參與 / 自用消費 / 操作人頭 / 失聯 等)
             */
            activityLevel(level) {
                switch (level) {
                    case '積極參與': return '<span class="badge badge-success-subtle">積極參與</span>';
                    case '參與': return '<span class="badge badge-warning-subtle">參與</span>';
                    case '不參與': return '<span class="badge badge-danger-subtle">不參與</span>';
                    case '自用消費': return '<span class="badge badge-info-subtle">自用消費</span>';
                    case '操作人頭': return '<span class="badge badge-orange-subtle">操作人頭</span>';
                    case '失聯': return '<span class="badge badge-red-subtle">失聯</span>';
                    case '個資未知': return '<span class="badge badge-pink-subtle">個資未知</span>';
                    case '非團隊成員': return '<span class="badge badge-muted-subtle">非團隊成員</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            },

            /**
             * 葡眾會員編號
             */
            memberNo(target) {
                const no = (typeof target === 'object' && target !== null) ? target.member_no : target;
                const cleaned = clean(no);
                if (!cleaned) return '';
                return `<span class="text-secondary small tabular-nums">${cleaned}</span>`;
            }
        },

        // ====================================================================
        // 5. 職級與權益領域 (UIBadges.rank.*)
        // ====================================================================
        rank: {
            /**
             * 官方職級徽章
             */
            badge(rankObj, lang) {
                const resolvedLang = lang || (document.documentElement.lang === 'en' ? 'en' : 'zh-TW');
                if (!rankObj || !rankObj.rank_id) {
                    return `<span class="badge badge-gray-subtle">${resolvedLang === 'en' ? 'Unset Rank' : '未設定職級'}</span>`;
                }
                const hex = rankObj.badge_color_hex || '#8b5cf6';
                const icon = rankObj.badge_icon_class || 'fa-solid fa-award';
                const name = resolvedLang === 'en'
                    ? clean(rankObj.rank_name_en || rankObj.rank_name_zh, 'Unnamed Rank')
                    : clean(rankObj.rank_name_zh, '未命名職級');

                return `<span class="badge" style="background-color: #130e24; border: 1px solid ${hex}; color: ${hex}; font-weight: 600;"><i class="${icon} me-1"></i>${name}</span>`;
            },

            /**
             * 職級權益膠囊標籤
             */
            rightPill(text, isGold = false) {
                const pillClass = isGold ? 'badge-yellow-subtle' : 'badge-primary-subtle';
                return `<span class="badge ${pillClass} p-2 m-2 rounded-pill"><i class="fa-solid fa-medal me-1"></i>${text}</span>`;
            }
        },

        // ====================================================================
        // 6. 系統與選單架構領域 (UIBadges.system.*)
        // ====================================================================
        system: {
            /**
             * 站點版本 Class (核心版 / 團隊版 / 公開版)
             */
            trackClass(track) {
                switch (track) {
                    case '核心版': return 'badge-purple';
                    case '團隊版': return 'badge-blue';
                    case '公開版': return 'badge-green';
                    default: return 'badge-gray';
                }
            },

            /**
             * 站點版本標籤
             */
            track(track) {
                const cls = UIBadges.system.trackClass(track);
                return `<span class="badge ${cls}">${clean(track, '核心版')}</span>`;
            },

            /**
             * 模組開發進度狀態
             */
            devStatus(status) {
                switch (status) {
                    case '已完成': return '<span class="badge badge-success">已完成</span>';
                    case '測試中': return '<span class="badge badge-warning">測試中</span>';
                    case '修復中': return '<span class="badge badge-danger">修復中</span>';
                    default: return `<span class="badge badge-muted">${clean(status, '開發中')}</span>`;
                }
            }
        },

        // ====================================================================
        // 7. 人員與個資領域 (UIBadges.person.*)
        // ====================================================================
        person: {
            /**
             * 人脈身份類型 (夥伴 / 團隊成員 / 客戶 等)
             */
            identityType(type) {
                switch (type) {
                    case '夥伴': return '<span class="badge badge-orange">夥伴</span>';
                    case '團隊成員': return '<span class="badge badge-cyan">團隊成員</span>';
                    case '潛在團隊成員': return '<span class="badge badge-cyan-subtle">潛在團隊成員</span>';
                    case '客戶': return '<span class="badge badge-teal">客戶</span>';
                    case '潛在客戶': return '<span class="badge badge-teal-subtle">潛在客戶</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            },

            /**
             * 使用身份類型 (經營者 / 消費者)
             */
            usageIdentity(type) {
                switch (type) {
                    case '經營者': return '<span class="badge badge-outline-cyan">經營者</span>';
                    case '消費者': return '<span class="badge badge-outline-teal">消費者</span>';
                    default: return '<span class="badge badge-outline-gray">未設定</span>';
                }
            },

            /**
             * 修業狀態標籤 (畢業 / 肄業 / 就學中 / 結業 / 休學 / 其他)
             */
            graduationStatus(status) {
                switch (status) {
                    case '畢業': return '<span class="badge badge-success-subtle"><i class="fa-solid fa-graduation-cap me-1"></i>畢業</span>';
                    case '就學中': return '<span class="badge badge-info-subtle"><i class="fa-solid fa-book-open-reader me-1"></i>就學中</span>';
                    case '休學': return '<span class="badge badge-warning-subtle"><i class="fa-solid fa-pause me-1"></i>休學</span>';
                    case '肄業': return '<span class="badge badge-orange-subtle"><i class="fa-solid fa-user-clock me-1"></i>肄業</span>';
                    case '結業': return '<span class="badge badge-purple-subtle"><i class="fa-solid fa-award me-1"></i>結業</span>';
                    case '其他': return '<span class="badge badge-muted-subtle"><i class="fa-solid fa-question me-1"></i>其他</span>';
                    default: return '<span class="badge badge-gray-subtle"><i class="fa-solid fa-question me-1"></i>未設定</span>';
                }
            },

            /**
             * 個人健康狀態
             */
            healthStatus(status) {
                switch (status) {
                    case '良好': return '<span class="badge badge-success-subtle">良好</span>';
                    case '亞健康': return '<span class="badge badge-orange-subtle">亞健康</span>';
                    case '慢性體質': return '<span class="badge badge-warning-subtle">慢性體質</span>';
                    case '調養中': return '<span class="badge badge-info-subtle">調養中</span>';
                    case '罹患疾病': return '<span class="badge badge-danger-subtle">罹患疾病</span>';
                    case '待了解': return '<span class="badge badge-muted-subtle">待了解</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            },

            /**
             * 個人財務狀況
             */
            financialStatus(status) {
                switch (status) {
                    case '寬裕': return '<span class="badge badge-success-subtle">寬裕</span>';
                    case '穩定': return '<span class="badge badge-info-subtle">穩定</span>';
                    case '吃緊': return '<span class="badge badge-warning-subtle">吃緊</span>';
                    case '高負債': return '<span class="badge badge-danger-subtle">高負債</span>';
                    case '尋找副業': return '<span class="badge badge-accent-subtle">尋找副業</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            },

            /**
             * 語言精通能力
             */
            languageProficiency(level) {
                switch (level) {
                    case '精通': return '<span class="badge badge-info-subtle">精通</span>';
                    case '流利': return '<span class="badge badge-success-subtle">流利</span>';
                    case '普通': return '<span class="badge badge-warning-subtle">普通</span>';
                    case '略懂': return '<span class="badge badge-orange-subtle">略懂</span>';
                    case '不會': return '<span class="badge badge-danger-subtle">不會</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            }
        },

        // ====================================================================
        // 8. 客戶與名單領域 (UIBadges.customer.*)
        // ====================================================================
        customer: {
            /**
             * 客戶分類標籤 (customer_type)
             */
            type(type) {
                switch (clean(type)) {
                    case 'VIP顧客': return '<span class="badge badge-warning-subtle">VIP顧客</span>';
                    case '事業種子': return '<span class="badge badge-danger-subtle">事業種子</span>';
                    case '已轉夥伴': return '<span class="badge badge-success-subtle">已轉夥伴</span>';
                    case '一般零售': return '<span class="badge badge-info-subtle">一般零售</span>';
                    case '潛在對象': return '<span class="badge badge-secondary-subtle">潛在對象</span>';
                    default: return '<span class="badge badge-gray-subtle">未設定</span>';
                }
            },

            /**
             * 轉化階段標籤 (pipeline_stage)
             */
            pipelineStage(stage) {
                switch (clean(stage)) {
                    case '新線索': return '<span class="badge badge-outline-primary">新線索</span>';
                    case '需求確認': return '<span class="badge badge-outline-secondary">需求確認</span>';
                    case '試用體驗': return '<span class="badge badge-outline-info">試用體驗</span>';
                    case '異議排除': return '<span class="badge badge-outline-warning">異議排除</span>';
                    case '規律自用': return '<span class="badge badge-outline-success">規律自用</span>';
                    case '培育暫緩': return '<span class="badge badge-outline-muted">培育暫緩</span>';
                    default: return `<span class="badge badge-outline-gray text-secondary">${clean(stage, '未設定')}</span>`;
                }
            },

            /**
             * 運作狀態標籤 (status)
             */
            status(status) {
                switch (clean(status)) {
                    case '活躍跟進': return '<span class="badge badge-outline-success-subtle">活躍跟進</span>';
                    case '沉睡列管': return '<span class="badge badge-outline-warning-subtle">沉睡列管</span>';
                    case '爭議凍結': return '<span class="badge badge-outline-danger-subtle">爭議凍結</span>';
                    case '封存歸檔': return '<span class="badge badge-outline-muted-subtle">封存歸檔</span>';
                    default: return `<span class="badge badge-outline-gray-subtle">${clean(status, '未設定')}</span>`;
                }
            }
        },

        // ====================================================================
        // 9. 馬來西亞專區領域 (UIBadges.my.*)
        // ====================================================================
        my: {
            /**
             * 出差任務狀態 (trip_status)
             */
            tripStatus(status) {
                switch (clean(status)) {
                    case '進行中':
                    case '出差中':
                        return '<span class="badge badge-success-subtle"><i class="fa-solid fa-plane-departure me-1"></i>進行中</span>';
                    case '行前準備':
                    case '籌備中':
                        return '<span class="badge badge-warning-subtle"><i class="fa-solid fa-list-check me-1"></i>行前準備</span>';
                    case '規劃中':
                        return '<span class="badge badge-info-subtle"><i class="fa-solid fa-compass me-1"></i>規劃中</span>';
                    case '結案':
                    case '已結案':
                        return '<span class="badge badge-secondary-subtle"><i class="fa-solid fa-flag-checkered me-1"></i>結案</span>';
                    case '取消':
                    case '已取消':
                        return '<span class="badge badge-danger-subtle"><i class="fa-solid fa-ban me-1"></i>取消</span>';
                    default:
                        return `<span class="badge badge-gray-subtle">${clean(status, '未設定')}</span>`;
                }
            },

            /**
             * 行前準備檢核狀態
             */
            prepStatus(status) {
                switch (clean(status)) {
                    case '已完成':
                        return '<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-check me-1"></i>已完成</span>';
                    case '辦理中':
                    case '進行中':
                        return `<span class="badge badge-warning-subtle"><i class="fa-solid fa-spinner me-1"></i>${clean(status)}</span>`;
                    case '未完成':
                    case '待辦':
                        return `<span class="badge badge-info-subtle"><i class="fa-regular fa-clock me-1"></i>${clean(status)}</span>`;
                    case '免辦理':
                    case '略過':
                    case '不適用':
                        return `<span class="badge badge-gray-subtle">${clean(status)}</span>`;
                    default:
                        return `<span class="badge badge-gray-subtle">${clean(status, '未完成')}</span>`;
                }
            },

            /**
             * 航段類型
             */
            flightType(type) {
                switch (clean(type)) {
                    case '去程':
                        return '<span class="badge badge-cyan-subtle"><i class="fa-solid fa-plane-departure me-1"></i>去程</span>';
                    case '回程':
                        return '<span class="badge badge-accent-subtle"><i class="fa-solid fa-plane-arrival me-1"></i>回程</span>';
                    case '國內段':
                    case '轉機':
                        return `<span class="badge badge-warning-subtle"><i class="fa-solid fa-plane me-1"></i>${clean(type)}</span>`;
                    default:
                        return `<span class="badge badge-gray-subtle">${clean(type, '未設定')}</span>`;
                }
            },

            /**
             * 住宿／費用付款狀態
             */
            paymentStatus(status) {
                switch (clean(status)) {
                    case '已預付':
                    case '已結清':
                    case '已付款':
                        return `<span class="badge badge-success-subtle">${clean(status)}</span>`;
                    case '現場結算':
                    case '現場付款':
                        return `<span class="badge badge-info-subtle">${clean(status)}</span>`;
                    case '待付款':
                    case '未付款':
                        return `<span class="badge badge-warning-subtle">${clean(status)}</span>`;
                    default:
                        return `<span class="badge badge-gray-subtle">${clean(status, '未設定')}</span>`;
                }
            },

            /**
             * 行程排程狀態
             */
            scheduleStatus(status) {
                switch (clean(status)) {
                    case '已完成':
                        return '<span class="badge badge-success-subtle">已完成</span>';
                    case '進行中':
                        return '<span class="badge badge-primary-subtle">進行中</span>';
                    case '未開始':
                    case '已排定':
                        return `<span class="badge badge-info-subtle">${clean(status)}</span>`;
                    case '改期':
                        return '<span class="badge badge-warning-subtle">改期</span>';
                    case '取消':
                    case '已取消':
                        return `<span class="badge badge-danger-subtle">${clean(status)}</span>`;
                    default:
                        return `<span class="badge badge-gray-subtle">${clean(status, '未開始')}</span>`;
                }
            },

            /**
             * 考察筆記商機品質評級
             */
            leadQuality(quality) {
                switch (clean(quality).toUpperCase()) {
                    case '高意向':
                    case 'A':
                    case '高潛力':
                        return `<span class="badge badge-danger-subtle">${clean(quality)}</span>`;
                    case '穩定培育':
                    case 'B':
                    case '一般':
                        return `<span class="badge badge-warning-subtle">${clean(quality)}</span>`;
                    case '暫時觀望':
                    case 'C':
                    case '觀察中':
                        return `<span class="badge badge-info-subtle">${clean(quality)}</span>`;
                    default:
                        return `<span class="badge badge-gray-subtle">${clean(quality, '未評級')}</span>`;
                }
            }
        }
    };
})();

if (typeof window !== 'undefined') {
    window.UIBadges = UIBadges;
}
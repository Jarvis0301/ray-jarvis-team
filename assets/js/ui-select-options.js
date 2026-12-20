/**
 * ============================================================================
 * 全域共用下拉選單中樞 (ui-select-options.js)
 * 涵蓋：
 * 1. 共用領域：core (核心渲染引擎)、geo (行政區劃)
 * 2. 產品領域：product (產品品項)
 * 3. 進銷存領域：warehouse (倉儲據點)
 * 4. 人員領域：person (個人主檔，內建「翁榮祥」、「林承志」置頂排序)
 * 5. 夥伴領域：partner (夥伴組織，內建「翁榮祥」、「林承志」置頂排序)
 * 6. 客戶領域：customer (客戶主檔)
 * ============================================================================
 */
const UISelectOptions = (function () {
    'use strict';

    // ========================================================================
    // 全域捲動守衛：防脫軌漂移 (支援 iFrame parent 與 modal-body 捕獲)
    // ========================================================================
    let isScrollGuardInitialized = false;

    function initGlobalScrollGuard() {
        if (isScrollGuardInitialized || typeof window === 'undefined') return;
        isScrollGuardInitialized = true;

        const handleScroll = function (e) {
            if (e.target && (
                (e.target.classList && e.target.classList.contains('select2-results__options')) ||
                $(e.target).closest('.select2-dropdown').length > 0
            )) {
                return;
            }

            if ($('.select2-container--open').length > 0) {
                $('select.select2-hidden-accessible').select2('close');
            }
        };

        window.addEventListener('scroll', handleScroll, true);

        if (window.self !== window.top) {
            try {
                window.parent.addEventListener('scroll', handleScroll, true);
            } catch (err) {
                // 跨網域防護
            }
        }
    }

    // ========================================================================
    // 通用 Select2 設定產生器
    // ========================================================================
    function buildSelect2Config({
        searchable = false,
        creatable = false,
        placeholder = '請選擇...',
        allowClear = true,
        dropdownParent = null,
        onCustomCreate = null
    }) {
        initGlobalScrollGuard();
        
        const config = {
            width: '100%',
            placeholder: placeholder,
            allowClear: allowClear,
            language: {
                noResults: () => creatable ? '鍵入文字後按 Enter 即可新增' : '查無符合資料'
            },
            // 🌟 新增：當 Placeholder 或選取值為「全部」時，呈現白色文字
            templateSelection: function (data) {
                if (!data || (!data.id && !data.text)) return '';
                const text = data.text || '';
                if (data.id === 'ALL' || text.startsWith('全部')) {
                    return $('<span class="text-light"></span>').text(text);
                }
                return text;
            }
        };

        if (dropdownParent) {
            config.dropdownParent = $(dropdownParent);
        }

        if (!searchable) {
            config.minimumResultsForSearch = Infinity;
        }

        if (creatable) {
            config.tags = true;
            config.createTag = function (params) {
                const term = $.trim(params.term);
                if (term === '') return null;
                return {
                    id: term,
                    text: term,
                    newTag: true
                };
            };
            config.templateResult = function (data) {
                const $result = $('<span></span>').text(data.text);
                if (data.newTag) {
                    $result.append(' <em class="text-warning small">(新增自訂項目)</em>');
                }
                return $result;
            };
        }

        return config;
    }

    // ========================================================================
    // 1. 共用領域 (UISelectOptions.core.* / UISelectOptions.geo.*)
    // ========================================================================
    const core = {
        /**
         * 通用下拉選單渲染器
         */
        render({
            target,
            data = [],
            valueKey = 'value',
            textKey = 'text',
            groupKey = 'group',
            placeholder = '',
            selectedValue = '',
            searchable = false,
            creatable = false,
            grouped = false,
            allowClear = true, // 調整：新增可選參數，預設為 true
            dropdownParent = null,
            onCustomCreate = null,
            onChange = null
        }) {
            const $select = $(target);
            if (!$select.length) return;

            let finalDropdownParent = dropdownParent;
            if (!finalDropdownParent) {
                const $closestModal = $select.closest('.modal');
                if ($closestModal.length) {
                    finalDropdownParent = $closestModal;
                }
            }

            const currentVal = selectedValue !== '' ? selectedValue : ($select.val() || '');
            $select.empty();

            if (placeholder) {
                $select.append(`<option value="">${placeholder}</option>`);
            }

            const parseItem = (item) => {
                if (typeof item === 'string' || typeof item === 'number') {
                    return { val: String(item), txt: String(item) };
                }
                const val = item[valueKey] !== undefined ? String(item[valueKey]) : '';
                let txt = '';
                if (typeof textKey === 'function') {
                    txt = textKey(item);
                } else {
                    txt = item[textKey] !== undefined ? String(item[textKey]) : val;
                }
                return { val, txt };
            };

            if (grouped) {
                const groupMap = new Map();
                data.forEach(item => {
                    const groupName = (typeof item === 'object' && item[groupKey]) ? String(item[groupKey]) : '其他';
                    if (!groupMap.has(groupName)) {
                        groupMap.set(groupName, []);
                    }
                    groupMap.get(groupName).push(item);
                });

                groupMap.forEach((items, gName) => {
                    const $group = $(`<optgroup label="${gName}"></optgroup>`);
                    items.forEach(it => {
                        const { val, txt } = parseItem(it);
                        $group.append(`<option value="${val}">${txt}</option>`);
                    });
                    $select.append($group);
                });
            } else {
                data.forEach(item => {
                    const { val, txt } = parseItem(item);
                    $select.append(`<option value="${val}">${txt}</option>`);
                });
            }

            if (currentVal !== '') {
                if (creatable && $select.find(`option[value="${currentVal}"]`).length === 0) {
                    $select.append(new Option(currentVal, currentVal, true, true));
                } else {
                    $select.val(currentVal);
                }
            }

            if ($.fn.select2) {
                if ($select.hasClass('select2-hidden-accessible')) {
                    $select.select2('destroy');
                }

                const s2Config = buildSelect2Config({
                    searchable,
                    creatable,
                    placeholder,
                    allowClear, // 調整：透傳 allowClear 設定
                    dropdownParent: finalDropdownParent,
                    onCustomCreate
                });

                $select.select2(s2Config);

                if (creatable && typeof onCustomCreate === 'function') {
                    $select.off('select2:select.crudSync').on('select2:select.crudSync', async function (e) {
                        const data = e.params.data;
                        if (data && data.newTag) {
                            try {
                                const newCreatedVal = await onCustomCreate(data.id, $select);
                                if (newCreatedVal) {
                                    $select.val(newCreatedVal).trigger('change');
                                }
                            } catch (err) {
                                console.error('[UISelectOptions] CRUD 回寫失敗:', err);
                            }
                        }
                    });
                }

                if (currentVal !== '') {
                    $select.trigger('change.select2');
                }
            }

            $select.off('change.uiSelectOptions');
            if (typeof onChange === 'function') {
                $select.on('change.uiSelectOptions', function (e) {
                    onChange($(this).val(), $(this), e);
                });
            }
        }
    };

    const REGIONS_DATABASE = {
        TW: [
            "臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市",
            "基隆市", "新竹市", "嘉義市", "宜蘭縣", "新竹縣", "苗栗縣",
            "彰化縣", "南投縣", "雲林縣", "嘉義縣", "屏東縣", "花蓮縣",
            "臺東縣", "澎湖縣"
        ],
        MY: [
            "吉隆坡", "布城", "納閩", "柔佛州", "吉打州", "吉蘭丹州",
            "馬六甲州", "森美蘭州", "彭亨州", "檳城州", "霹靂州", "玻璃市州",
            "雪蘭莪州", "登嘉樓州", "沙巴州", "砂拉越州"
        ]
    };

    const geo = {
        DATABASE: REGIONS_DATABASE,

        isStandard(regionName) {
            const standardSet = new Set([...REGIONS_DATABASE.TW, ...REGIONS_DATABASE.MY]);
            return standardSet.has(String(regionName || '').trim());
        },

        /**
         * 特化：行政區選單 (固定資料 + 分組 + 可搜尋 + 可手動輸入 + 外部 CRUD 連動)
         */
        populateRegionsDropdown({
            target,
            placeholder = '請選擇或輸入地區...',
            customRegions = [],
            selectedValue = '',
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const standardSet = new Set([...REGIONS_DATABASE.TW, ...REGIONS_DATABASE.MY]);
            const structuredData = [];

            REGIONS_DATABASE.TW.forEach(r => structuredData.push({ group: '🇹🇼 台灣 (TW)', name: r, id: r }));
            REGIONS_DATABASE.MY.forEach(r => structuredData.push({ group: '🇲🇾 馬來西亞 (MY)', name: r, id: r }));

            if (Array.isArray(customRegions)) {
                customRegions.forEach(r => {
                    const clean = String(r || '').trim();
                    if (clean && !standardSet.has(clean)) {
                        structuredData.push({ group: '📍 其他現有地區', name: clean, id: clean });
                    }
                });
            }

            core.render({
                target,
                data: structuredData,
                valueKey: 'id',
                textKey: 'name',
                groupKey: 'group',
                placeholder,
                selectedValue,
                searchable: true,
                creatable: true,
                grouped: true,
                dropdownParent,
                onCustomCreate
            });
        }
    };

    // ========================================================================
    // 2. 產品品項領域 (UISelectOptions.product.*)
    // displayMode: 1 ->「name」 | 2 ->「name [code]」
    // ========================================================================
    const product = {
        populate({
            target,
            products = [],
            displayMode = 2,
            placeholder = '-- 請選擇產品品項 --',
            selectedValue = '',
            searchable = true,
            grouped = true,
            dropdownParent = null,
            filterFn = null,
            onChange = null
        }) {
            const rawList = Array.isArray(products) ? products : Object.values(products || {});
            const filtered = typeof filterFn === 'function' ? rawList.filter(filterFn) : rawList;

            const regionPriority = { 'TW': 1, 'MY': 2 };
            const structured = [...filtered].map(p => {
                const code = p.product_code || p.code || p.id || '';
                const region = (p.region_code || p.region || 'TW').toUpperCase();
                const group = region === 'TW' ? '🇹🇼 台灣市場' : (region === 'MY' ? '🇲🇾 馬來西亞市場' : '🌐 其他市場');
                return {
                    ...p,
                    _code: code,
                    _region: region,
                    _group: group
                };
            }).sort((a, b) => {
                const prioA = regionPriority[a._region] || 99;
                const prioB = regionPriority[b._region] || 99;
                if (prioA !== prioB) return prioA - prioB;
                return a._code.localeCompare(b._code);
            });

            core.render({
                target,
                data: structured,
                valueKey: '_code',
                textKey: (p) => {
                    const name = p.short_name || p.name || p._code;
                    return displayMode === 1 ? name : `${name} [${p._code}]`;
                },
                groupKey: '_group',
                placeholder,
                selectedValue,
                searchable,
                creatable: false,
                grouped,
                dropdownParent,
                onChange
            });
        }
    };

    // ========================================================================
    // 3. 進銷存與倉儲領域 (UISelectOptions.warehouse.*)
    // displayMode: 1 ->「name」 | 2 ->「name [id]」
    // ========================================================================
    const warehouse = {
        getSortOrder(type = '') {
            const t = String(type).trim().toUpperCase();
            if (t.includes('自用') || t === 'PRIVATE_HUB') return 1;
            if (t.includes('海外') || t === 'TRANSIT_OVERSEAS') return 2;
            if (t.includes('官方') || t === 'OFFICIAL_CENTER') return 3;
            if (t.includes('物流') || t === 'LOGISTICS_IN_TRANSIT') return 4;
            return 99;
        },

        populate({
            target,
            warehouses = [],
            displayMode = 2,
            placeholder = '-- 請選擇據點倉儲 --',
            selectedValue = '',
            searchable = true,
            dropdownParent = null,
            filterFn = null,
            onChange = null
        }) {
            const rawList = Array.isArray(warehouses) ? warehouses : Object.values(warehouses || {});
            const filtered = typeof filterFn === 'function' ? rawList.filter(filterFn) : rawList;

            const sorted = [...filtered].sort((a, b) => {
                const orderA = warehouse.getSortOrder(a.warehouse_type || a.type);
                const orderB = warehouse.getSortOrder(b.warehouse_type || b.type);
                if (orderA !== orderB) return orderA - orderB;
                return String(a.id || '').localeCompare(String(b.id || ''));
            });

            core.render({
                target,
                data: sorted,
                valueKey: 'id',
                textKey: (w) => {
                    const name = w.warehouse_name || w.name || w.id;
                    return displayMode === 1 ? name : `${name} [${w.id}]`;
                },
                placeholder,
                selectedValue,
                searchable,
                creatable: false,
                grouped: false,
                dropdownParent,
                onChange
            });
        }
    };

    // ========================================================================
    // 4. 個人主檔領域 (UISelectOptions.person.*)
    // displayMode: 1 ->「姓名」 | 2 ->「姓名 [person id]」
    // ========================================================================
    const person = {
        DEFAULT_NATIONALITIES: ['中華民國', '馬來西亞', '新加坡', '中國', '日本', '美國'],
        DEFAULT_ETHNICITIES: ['華人', '馬來人', '印度人', '原住民'],
        DEFAULT_PLATFORMS: ['LINE', 'WhatsApp', 'Discord', 'Facebook', 'Instagram', 'WeChat', 'Telegram'],
        DEFAULT_LANGUAGES: ['中文', '英文', '馬來文', '台語', '粵語', '客家話'],
        DEFAULT_RELATIONSHIPS: ['配偶', '伴侶', '兒子', '女兒', '父親', '母親', '兄弟', '姊妹', '親戚', '朋友'],

        /**
         * 共用：標準清單 + 既有資料去重 + 可搜尋/可自訂新增 (對齊 geo.populateRegionsDropdown 模式)
         */
        populateCreatableList({
            target,
            standardList = [],
            customValues = [],
            standardGroupLabel = '標準選項',
            customGroupLabel = '📍 其他現有項目',
            placeholder = '請選擇或輸入...',
            selectedValue = '',
            allowClear = true,
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const standardSet = new Set(standardList);
            const structuredData = [];

            standardList.forEach(item => {
                structuredData.push({ group: standardGroupLabel, id: item, name: item });
            });

            const addedCustom = new Set();
            if (Array.isArray(customValues)) {
                customValues.forEach(v => {
                    const clean = String(v || '').trim();
                    if (clean && !standardSet.has(clean) && !addedCustom.has(clean)) {
                        addedCustom.add(clean);
                        structuredData.push({ group: customGroupLabel, id: clean, name: clean });
                    }
                });
            }

            core.render({
                target,
                data: structuredData,
                valueKey: 'id',
                textKey: 'name',
                groupKey: 'group',
                placeholder,
                selectedValue,
                searchable: true,
                creatable: true,
                grouped: true,
                allowClear,
                dropdownParent,
                onCustomCreate
            });
        },

        populateNationality({
            target,
            persons = [],
            customValues = [],
            placeholder = '請選擇或輸入國籍...',
            selectedValue = '中華民國',
            allowClear = true,
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const extracted = (Array.isArray(persons) ? persons : []).map(p => {
                const n = String((p && p.nationality) || '').trim();
                return (n === '台灣' || n === 'TW') ? '中華民國' : n;
            }).filter(Boolean);
            person.populateCreatableList({
                target,
                standardList: person.DEFAULT_NATIONALITIES,
                customValues: [...extracted, ...(Array.isArray(customValues) ? customValues : [])],
                standardGroupLabel: '標準國籍',
                customGroupLabel: '📍 其他現有國籍',
                placeholder,
                selectedValue,
                allowClear,
                dropdownParent,
                onCustomCreate
            });
        },

        populateEthnicity({
            target,
            persons = [],
            customValues = [],
            placeholder = '請選擇或輸入種族...',
            selectedValue = '華人',
            allowClear = true,
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const extracted = (Array.isArray(persons) ? persons : []).map(p => String((p && p.ethnicity) || '').trim()).filter(Boolean);
            person.populateCreatableList({
                target,
                standardList: person.DEFAULT_ETHNICITIES,
                customValues: [...extracted, ...(Array.isArray(customValues) ? customValues : [])],
                standardGroupLabel: '標準種族',
                customGroupLabel: '📍 其他現有種族',
                placeholder,
                selectedValue,
                allowClear,
                dropdownParent,
                onCustomCreate
            });
        },

        populatePlatform({
            target,
            contacts = [],
            customValues = [],
            placeholder = '請選擇或輸入平台...',
            selectedValue = 'LINE',
            allowClear = false,
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const extracted = (Array.isArray(contacts) ? contacts : []).map(c => String((c && c.platform_name) || '').trim()).filter(Boolean);
            person.populateCreatableList({
                target,
                standardList: person.DEFAULT_PLATFORMS,
                customValues: [...extracted, ...(Array.isArray(customValues) ? customValues : [])],
                standardGroupLabel: '標準通訊平台',
                customGroupLabel: '📍 其他現有平台',
                placeholder,
                selectedValue,
                allowClear,
                dropdownParent,
                onCustomCreate
            });
        },

        populateLanguage({
            target,
            languages = [],
            customValues = [],
            placeholder = '請選擇或輸入語言...',
            selectedValue = '中文',
            allowClear = false,
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const extracted = (Array.isArray(languages) ? languages : []).map(l => String((l && l.language_name) || '').trim()).filter(Boolean);
            person.populateCreatableList({
                target,
                standardList: person.DEFAULT_LANGUAGES,
                customValues: [...extracted, ...(Array.isArray(customValues) ? customValues : [])],
                standardGroupLabel: '標準語言',
                customGroupLabel: '📍 其他現有語言',
                placeholder,
                selectedValue,
                allowClear,
                dropdownParent,
                onCustomCreate
            });
        },

        populateRelationship({
            target,
            relations = [],
            customValues = [],
            placeholder = '請選擇或輸入關係...',
            selectedValue = '配偶',
            allowClear = false,
            dropdownParent = null,
            onCustomCreate = null
        }) {
            const extracted = (Array.isArray(relations) ? relations : []).map(r => String((r && r.relation_type) || '').trim()).filter(Boolean);
            person.populateCreatableList({
                target,
                standardList: person.DEFAULT_RELATIONSHIPS,
                customValues: [...extracted, ...(Array.isArray(customValues) ? customValues : [])],
                standardGroupLabel: '標準關係',
                customGroupLabel: '📍 其他現有關係',
                placeholder,
                selectedValue,
                allowClear,
                dropdownParent,
                onCustomCreate
            });
        },

        /**
         * 優先排序判定：翁榮祥 (1) -> 林承志 (2) -> 其餘依照中文語系排序 (99)
         */
        getSortPriority(target, resolvedName = '') {
            if (!target) return 99;
            const id = String(target.partner_id || target.person_id || target.id || target._id || '').trim().toUpperCase();
            const name = String(resolvedName || target.display_name || target.name_zh || target._name || '').trim();

            if (id === 'PTN-0001' || id === 'PTN-001' || id === 'PSN-0001' || id === 'PSN-TW-001' || id === 'PSN-00001' || name.includes('翁榮祥')) return 1;
            if (id === 'PTN-0002' || id === 'PTN-002' || id === 'PSN-0002' || id === 'PSN-TW-002' || id === 'PSN-00002' || name.includes('林承志')) return 2;
            return 99;
        },

        resolveName(target, persons = []) {
            if (!target) return '';
            let p = target;
            if (typeof target === 'string') {
                const list = Array.isArray(persons) ? persons : Object.values(persons || {});
                p = list.find(item => (item.person_id || item.id) === target);
                if (!p) return target;
            }

            if (p.display_name && String(p.display_name).trim()) return String(p.display_name).trim();
            if (p.name_zh && String(p.name_zh).trim()) return String(p.name_zh).trim();
            if (p.name_en && String(p.name_en).trim()) return String(p.name_en).trim();
            if (p.preferred_name && String(p.preferred_name).trim()) return String(p.preferred_name).trim();
            return p.person_id || p.id || '';
        },

        populate({
            target,
            persons = [],
            displayMode = 2,
            placeholder = '-- 請選擇人員 --',
            selectedValue = '',
            searchable = true,
            dropdownParent = null,
            filterFn = null,
            onChange = null
        }) {
            const rawList = Array.isArray(persons) ? persons : Object.values(persons || {});
            const filtered = typeof filterFn === 'function' ? rawList.filter(filterFn) : rawList;

            const structured = filtered.map(p => {
                const personId = p.person_id || p.id || '';
                const name = person.resolveName(p);
                const label = displayMode === 1 ? name : `${name} [${personId}]`;

                return {
                    ...p,
                    _id: personId,
                    _name: name,
                    _label: label
                };
            }).sort((a, b) => {
                const prioA = person.getSortPriority(a, a._name);
                const prioB = person.getSortPriority(b, b._name);
                if (prioA !== prioB) return prioA - prioB;
                return a._label.localeCompare(b._label, 'zh-TW');
            });

            core.render({
                target,
                data: structured,
                valueKey: '_id',
                textKey: '_label',
                placeholder,
                selectedValue,
                searchable,
                creatable: false,
                grouped: false,
                dropdownParent,
                onChange
            });
        }
    };

    // ========================================================================
    // 5. 夥伴組織領域 (UISelectOptions.partner.*)
    // displayMode: 1 ->「姓名」 | 2 ->「姓名 (member no) [partner id]」
    // ========================================================================
    const partner = {
        populate({
            target,
            partners = [],
            persons = [],
            displayMode = 2,
            placeholder = '-- 請選擇夥伴 --',
            selectedValue = '',
            searchable = true,
            dropdownParent = null,
            filterFn = null,
            onChange = null
        }) {
            const rawPartners = Array.isArray(partners) ? partners : Object.values(partners || {});
            const filtered = typeof filterFn === 'function' ? rawPartners.filter(filterFn) : rawPartners;

            const structured = filtered.map(p => {
                const partnerId = p.partner_id || p.id || '';
                const personId = p.person_id || partnerId;
                const name = person.resolveName(personId, persons) || p.name_zh || partnerId;

                let label = name;
                if (displayMode === 2) {
                    const memberNoPart = p.member_no ? ` (${p.member_no})` : '';
                    label = `${name}${memberNoPart} [${partnerId}]`;
                }

                return {
                    ...p,
                    _id: partnerId,
                    _name: name,
                    _label: label
                };
            }).sort((a, b) => {
                const prioA = person.getSortPriority(a, a._name);
                const prioB = person.getSortPriority(b, b._name);
                if (prioA !== prioB) return prioA - prioB;
                return a._label.localeCompare(b._label, 'zh-TW');
            });

            core.render({
                target,
                data: structured,
                valueKey: '_id',
                textKey: '_label',
                placeholder,
                selectedValue,
                searchable,
                creatable: false,
                grouped: false,
                dropdownParent,
                onChange
            });
        }
    };

    // ========================================================================
    // 6. 客戶主檔領域 (UISelectOptions.customer.*)
    // displayMode: 1 ->「姓名」 | 2 ->「姓名 [customer id]」
    // ========================================================================
    const customer = {
        populate({
            target,
            customers = [],
            persons = [],
            displayMode = 2,
            placeholder = '-- 請選擇客戶 --',
            selectedValue = '',
            searchable = true,
            dropdownParent = null,
            filterFn = null,
            onChange = null
        }) {
            const rawCustomers = Array.isArray(customers) ? customers : Object.values(customers || {});
            const filtered = typeof filterFn === 'function' ? rawCustomers.filter(filterFn) : rawCustomers;

            const structured = filtered.map(c => {
                const customerId = c.customer_id || c.id || '';
                const personId = c.person_id || customerId;
                const name = person.resolveName(personId, persons) || customerId;
                const label = displayMode === 1 ? name : `${name} [${customerId}]`;

                return {
                    ...c,
                    _id: customerId,
                    _name: name,
                    _label: label
                };
            }).sort((a, b) => a._label.localeCompare(b._label, 'zh-TW'));

            core.render({
                target,
                data: structured,
                valueKey: '_id',
                textKey: '_label',
                placeholder,
                selectedValue,
                searchable,
                creatable: false,
                grouped: false,
                dropdownParent,
                onChange
            });
        }
    };

    // ========================================================================
    // 7. 計量單位領域 (UISelectOptions.unit.*)
    // 支援動態掃描產品資料表已存在單位，並啟用 Select2 標籤動態新增功能
    // ========================================================================
    const unit = {
        // 系統內建基礎建議單位庫 (涵蓋官方 8 大計量、常見規格詞與大馬跨境包裝)
        DEFAULT_BASE_UNITS: ['盒', '組', '箱', '瓶', '袋', '條', 'bottle', 'box', 'set', 'unit'],
        DEFAULT_SUB_UNITS: ['支', '瓶', '條', '包', '粒', '盒', '顆', 'capsule', 'sachet', 'unit'],

        /**
         * 從產品清單中動態提取所有出現過的單位 (去重且不限於 8 大單位)
         */
        extractExistingUnits(products = [], unitType = 'all') {
            const unitSet = new Set();
            const list = Array.isArray(products) ? products : Object.values(products || {});

            list.forEach(p => {
                if ((unitType === 'all' || unitType === 'base') && p.base_unit) {
                    const bu = String(p.base_unit).trim();
                    if (bu) unitSet.add(bu);
                }
                if ((unitType === 'all' || unitType === 'sub') && p.sub_unit) {
                    const su = String(p.sub_unit).trim();
                    if (su) unitSet.add(su);
                }
            });

            return Array.from(unitSet);
        },

        /**
         * 官方原裝標準計量單位 (base_unit)
         */
        populateBaseUnit({
            target,
            products = [],
            placeholder = '-- 請選擇或輸入原裝單位 --',
            selectedValue = '盒',
            dropdownParent = null,
            onChange = null
        }) {
            const dynamicUnits = unit.extractExistingUnits(products, 'base');
            const mergedUnits = Array.from(new Set([...unit.DEFAULT_BASE_UNITS, ...dynamicUnits]));

            core.render({
                target,
                data: mergedUnits.map(u => ({ id: u, text: u })),
                valueKey: 'id',
                textKey: 'text',
                placeholder,
                selectedValue: selectedValue || '盒',
                searchable: true,
                creatable: true, // 支援即時鍵入新增任意新單位
                grouped: false,
                dropdownParent,
                onChange
            });
        },

        /**
         * 散裝出貨最小受控單位 (sub_unit)
         */
        populateSubUnit({
            target,
            products = [],
            placeholder = '-- 無散裝 / 不拆賣 --',
            selectedValue = '',
            dropdownParent = null,
            onChange = null
        }) {
            const dynamicUnits = unit.extractExistingUnits(products, 'sub');
            const mergedUnits = Array.from(new Set([...unit.DEFAULT_SUB_UNITS, ...dynamicUnits]));

            core.render({
                target,
                data: mergedUnits.map(u => ({ id: u, text: u })),
                valueKey: 'id',
                textKey: 'text',
                placeholder,
                selectedValue: selectedValue || '',
                searchable: true,
                creatable: true, // 支援即時鍵入新增任意新單位
                grouped: false,
                dropdownParent,
                onChange
            });
        },

        /**
         * 提取所有已存在之單位（產品主檔 + 盤點調撥歷史單據，不限於 8 大單位）
         */
        extractAllUnits(products = [], adjustments = []) {
            const unitSet = new Set([...unit.DEFAULT_BASE_UNITS, ...unit.DEFAULT_SUB_UNITS]);
            (Array.isArray(products) ? products : []).forEach(p => {
                if (p.base_unit) unitSet.add(String(p.base_unit).trim());
                if (p.sub_unit) unitSet.add(String(p.sub_unit).trim());
            });
            (Array.isArray(adjustments) ? adjustments : []).forEach(a => {
                if (a.adj_unit) unitSet.add(String(a.adj_unit).trim());
            });
            return Array.from(unitSet).filter(Boolean);
        },

        /**
         * 動態生成可新增的單位下拉式選單 (Select2 Tagging)
         */
        populateDynamicUnit({
            target,
            products = [],
            adjustments = [],
            product = null,
            packMode = 'BOX', // 'BOX' (原裝) | 'PIECE' (散裝)
            selectedValue = '',
            dropdownParent = null,
            onChange = null
        }) {
            const allUnits = unit.extractAllUnits(products, adjustments);
            
            // 決定預設選取單位
            let defaultVal = selectedValue;
            if (!defaultVal && product) {
                defaultVal = (packMode === 'PIECE') 
                    ? (product.sub_unit || '支') 
                    : (product.base_unit || '盒');
            }
            if (!defaultVal) {
                defaultVal = packMode === 'PIECE' ? '支' : '盒';
            }

            core.render({
                target,
                data: allUnits.map(u => ({ id: u, text: u })),
                valueKey: 'id',
                textKey: 'text',
                placeholder: '-- 請選擇或鍵入新單位 --',
                selectedValue: defaultVal,
                searchable: true,
                creatable: true, // 支援動態輸入新增自訂單位
                grouped: false,
                dropdownParent,
                onChange
            });
        }
    };

    return {
        core,
        geo,
        product,
        warehouse,
        person,
        partner,
        customer,
        unit
    };
})();

if (typeof window !== 'undefined') {
    window.UISelectOptions = UISelectOptions;
}
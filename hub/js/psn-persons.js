/**
 * ============================================================================
 * 人員管理戰術中樞 (psn-persons.js)
 * 模組代號：H41000 人員管理（自然人事實唯一來源 SSOT）
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與資料庫設定宣告
// ============================================================================
const SPREADSHEET_ID = {
    PSN: APP_CONFIG.SHEETS.PSN,
    ORG: APP_CONFIG.SHEETS.ORG,
    CRM: APP_CONFIG.SHEETS.CRM
};

const GAS_DEPLOY_ID = {
    PSN: APP_CONFIG.GAS.PSN
};

const SHEET_NAMES = {
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,
    CONTACTS: APP_CONFIG.SHEET_NAMES.PSN.PERSON_CONTACTS,
    LANGUAGES: APP_CONFIG.SHEET_NAMES.PSN.PERSON_LANGUAGES,
    FAMILY_RELATIONS: APP_CONFIG.SHEET_NAMES.PSN.FAMILY_RELATIONS,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS
};

const DEFAULT_AVATARS = {
    '男': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '女': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    '其他': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '未填': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150'
};

// 全域自然人資料集（以雲端同步為準）
let personMasterList = [];
let personContactsList = [];
let personLanguagesList = [];
let personFamilyRelationsList = [];
let partnersList = [];
let customersList = [];

let dataTablePersons = null;

// ============================================================================
// 2. 生命週期與初始化
// ============================================================================
window.addEventListener('AppReady', async function () {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.PSN);
    }
    bindEvents();
    await fetchGoogleSheetsData();
});

/**
 * 初始化頂部篩選下拉選單 (僅在資料載入後執行一次)
 */
function initFilterDropdowns() {
    // 現居地
    const customRegions = personMasterList.map(p => (p.current_residence || '').trim()).filter(Boolean);
    const standardSet = new Set([
        ...UISelectOptions.geo.DATABASE.TW,
        ...UISelectOptions.geo.DATABASE.MY
    ]);

    const regionOptions = [
        { id: 'ALL', name: '全部地區', group: '全部' }
    ];

    UISelectOptions.geo.DATABASE.TW.forEach(reg => {
        regionOptions.push({ id: reg, name: reg, group: '🇹🇼 台灣' });
    });
    UISelectOptions.geo.DATABASE.MY.forEach(reg => {
        regionOptions.push({ id: reg, name: reg, group: '🇲🇾 馬來西亞' });
    });

    const validCustoms = new Set();
    customRegions.forEach(r => {
        if (r && !standardSet.has(r)) validCustoms.add(r);
    });
    validCustoms.forEach(reg => {
        regionOptions.push({ id: reg, name: reg, group: '📍 其他現有地區' });
    });

    UISelectOptions.core.render({
        target: '#filterCurrentResidence',
        data: regionOptions,
        valueKey: 'id',
        textKey: 'name',
        groupKey: 'group',
        grouped: true,
        placeholder: '全部地區',
        selectedValue: $('#filterCurrentResidence').val() || 'ALL',
        searchable: true,
        allowClear: true
    });

    // 國籍
    const natSet = new Set(['中華民國', '馬來西亞', '新加坡', '中國', '其他']);
    personMasterList.forEach(p => {
        let n = (p.nationality || '').trim();
        if (n === '台灣' || n === 'TW') n = '中華民國';
        if (n) natSet.add(n);
    });
    const natOptions = [
        { id: 'ALL', name: '全部國籍' },
        ...Array.from(natSet).map(n => ({ id: n, name: n }))
    ];
    UISelectOptions.core.render({
        target: '#filterNationality',
        data: natOptions,
        valueKey: 'id',
        textKey: 'name',
        placeholder: '全部國籍',
        selectedValue: $('#filterNationality').val() || 'ALL',
        searchable: true,
        creatable: false,
        grouped: false,
        allowClear: true
    });

    populateLanguageFilterDropdown();
}

function populateLanguageFilterDropdown() {
    const $langSelect = $('#selectLangFilter');
    const currentSelected = $langSelect.val() || '中文';
    const defaultLanguages = ['中文', '英文', '馬來文', '台語', '粵語', '客家話', '日文', '韓文', '印尼文', '泰文', '越南文'];
    const allLanguagesSet = new Set(defaultLanguages);

    if (Array.isArray(personLanguagesList)) {
        personLanguagesList.forEach(l => {
            const name = (l.language_name || '').trim();
            if (name) allLanguagesSet.add(name);
        });
    }

    UISelectOptions.core.render({
        target: '#selectLangFilter',
        data: Array.from(allLanguagesSet),
        placeholder: '請選擇分析語言...',
        selectedValue: allLanguagesSet.has(currentSelected) ? currentSelected : '中文',
        searchable: true,
        creatable: false,
        grouped: false
    });

    $('#selectLangFilter').off('change.langAnalysis').on('change.langAnalysis', function () {
        renderLanguageSectionCharts($(this).val(), getFilteredPersons());
    });
}

/**
 * 初始化/刷新 Modal 表單內的現居地與家鄉選單
 */
function populateModalRegionDropdowns(selectedResidence = '', selectedHometown = '') {
    const customRegions = personMasterList.map(p => (p.current_residence || '').trim()).filter(Boolean);
    UISelectOptions.geo.populateRegionsDropdown({
        target: '#formCurrentResidence',
        placeholder: '請選擇或輸入現居城市...',
        customRegions: customRegions,
        selectedValue: selectedResidence,
        creatable: true,
        searchable: true,
        dropdownParent: '#modalPersonEdit'
    });
    UISelectOptions.geo.populateRegionsDropdown({
        target: '#formHometown',
        placeholder: '請選擇或輸入家鄉城市...',
        customRegions: customRegions,
        selectedValue: selectedHometown,
        creatable: true,
        searchable: true,
        dropdownParent: '#modalPersonEdit'
    });
}

function bindEvents() {
    initDynamicCardDragAndDrop('#formContactsDynamicList', '.dynamic-contact-row', updateDynamicSubTableIds);
    initDynamicCardDragAndDrop('#formLanguagesDynamicList', '.dynamic-lang-row', updateDynamicSubTableIds);
    initDynamicCardDragAndDrop('#formFamilyDynamicList', '.dynamic-family-row');

    // 篩選器監聽（關鍵字輸入 debounce）
    const filterDock = UI.initResponsiveFilterDock();
    let keywordTimer = null;
    $('.form-filter-control').on('change', function () {
        if (this.id === 'filterKeyword') return;
        renderAllViews();
    });
    $('#filterKeyword').on('input', function () {
        clearTimeout(keywordTimer);
        keywordTimer = setTimeout(() => renderAllViews(), 180);
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterIdentityType').val('ALL');
        $('#filterUsageIdentity').val('ALL');
        $('#filterAgeGroup').val('ALL');
        $('#filterNationality').val('ALL').trigger('change.select2');
        $('#filterCurrentResidence').val('ALL').trigger('change.select2');
        $('#filterGender').val('ALL');
        $('#filterMaritalStatus').val('ALL');
        $('#filterHighestEducation').val('ALL');
        $('#filterGraduationStatus').val('ALL');
        $('#filterHealthStatus').val('ALL');
        $('#filterFinancialStatus').val('ALL');
        $('#filterLifeStatus').val('ALL');
        $('#filterKeyword').val('');
        filterDock.refresh();
        renderAllViews();
    });

    $('#filterNationality, #filterCurrentResidence')
        .off('select2:clear')
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    // 視圖 Tab 切換時重繪 DataTable 與 Chart.js
    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const targetId = $(e.target).attr('data-bs-target');
        if (targetId === '#containerTableView') {
            if (!dataTablePersons) {
                renderDataTableView(getFilteredPersons());
            } else {
                requestAnimationFrame(() => {
                    dataTablePersons.columns.adjust().draw(false);
                });
            }
        } else if (targetId === '#containerChartsView') {
            renderChartsView();
        }
    });

    // 性別頭像自動聯動
    $('#formGender').on('change', function () {
        const gender = $(this).val();
        const curUrl = $('#formAvatarUrl').val().trim();
        if (!curUrl || Object.values(DEFAULT_AVATARS).includes(curUrl)) {
            $('#formPreviewAvatar').attr('src', DEFAULT_AVATARS[gender] || DEFAULT_AVATARS['男']);
        }
    });

    $('#formAvatarUrl').on('input', function () {
        const url = $(this).val().trim();
        const gender = $('#formGender').val() || '男';
        $('#formPreviewAvatar').attr('src', url || (DEFAULT_AVATARS[gender] || DEFAULT_AVATARS['男']));
    });

    // 存歿狀態連動身故日期
    $('#formLifeStatus').on('change', function () {
        if ($(this).val() === '身故') {
            $('#deceasedDateContainer').slideDown(200);
        } else {
            $('#deceasedDateContainer').slideUp(200);
            $('#formDeceasedDate').val('');
        }
    });

    // 監聽個人識別碼鍵入，連動子表序號
    $('#formPersonId').on('input', function () {
        updateDynamicSubTableIds();
    });
}

// ============================================================================
// 3. 雲端資料同步讀取 (GVIZ CSV 依欄位順序解析)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');
    try {
        const [personRows, contactRows, langRows, familyRows, partnerRows, custRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.CONTACTS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.LANGUAGES).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.FAMILY_RELATIONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS).catch(() => [])
        ]);

        // 解析個人主檔 (表 901，包含索引 32 的通用備註欄位)
        personMasterList = personRows.map(r => ({
            person_id: getVal(r, 0),
            name_zh: getVal(r, 1),
            name_en: getVal(r, 2),
            preferred_name: getVal(r, 3),
            display_name: getVal(r, 4),
            identity_type: getVal(r, 5, '潛在客戶'),
            usage_identity: getVal(r, 6, '消費者'),
            gender: getVal(r, 7, '未填'),
            birthday: getVal(r, 8),
            deceased_date: getVal(r, 9),
            life_status: getVal(r, 10, '存活'),
            marital_status: getVal(r, 11),
            nationality: getVal(r, 12, '中華民國'),
            ethnicity: getVal(r, 13, '華人'),
            hometown: getVal(r, 14),
            current_residence: getVal(r, 15),
            phone: getVal(r, 16),
            email: getVal(r, 17),
            contact_address: getVal(r, 18),
            met_date: getVal(r, 19),
            met_reason: getVal(r, 20),
            highest_education: getVal(r, 21),
            graduated_school: getVal(r, 22),
            graduation_status: getVal(r, 23),
            occupation_background: getVal(r, 24),
            health_status: getVal(r, 25, '待了解'),
            financial_status: getVal(r, 26, '穩定'),
            avatar_url: getVal(r, 27),
            career_education_notes: getVal(r, 28),
            health_notes: getVal(r, 29),
            financial_notes: getVal(r, 30),
            consumption_notes: getVal(r, 31),
            notes: getVal(r, 32, ''),
            created_by: getVal(r, 33, ''),
            created_at: getVal(r, 34, ''),
            modified_by: getVal(r, 35, ''),
            modified_at: getVal(r, 36, '')
        })).filter(p => p.person_id);

        // 解析通訊資料 (表 902)
        personContactsList = contactRows.map(r => ({
            contact_id: getVal(r, 0),
            person_id: getVal(r, 1),
            platform_name: getVal(r, 2, 'LINE'),
            category: getVal(r, 3, 'ID'),
            contact_value: getVal(r, 4),
            is_primary: getVal(r, 5, 'N'),
            notes: getVal(r, 6)
        })).filter(c => c.contact_id);

        // 解析使用語言 (表 903)
        personLanguagesList = langRows.map(r => ({
            lang_id: getVal(r, 0),
            person_id: getVal(r, 1),
            language_name: getVal(r, 2, '中文'),
            listening_level: getVal(r, 3, '普通'),
            speaking_level: getVal(r, 4, '普通'),
            reading_level: getVal(r, 5, '普通'),
            writing_level: getVal(r, 6, '普通'),
            notes: getVal(r, 7)
        })).filter(l => l.lang_id);

        // 解析家庭關係 (表 904，完全對齊雲端試算表 12 欄位)
        personFamilyRelationsList = familyRows.map(r => ({
            relation_id: getVal(r, 0),
            person_id: getVal(r, 1),
            related_person_id: getVal(r, 2),
            relation_type: getVal(r, 3),
            household_head_person_id: getVal(r, 4),
            health_decision_maker_id: getVal(r, 5),
            is_cohabiting: getVal(r, 6),
            notes: getVal(r, 7),
            created_by: getVal(r, 8),
            created_at: getVal(r, 9),
            modified_by: getVal(r, 10),
            modified_at: getVal(r, 11)
        })).filter(f => f.relation_id && f.person_id && f.related_person_id);

        partnersList = partnerRows.map(r => ({ partner_id: getVal(r, 0), person_id: getVal(r, 1) })).filter(p => p.person_id);
        customersList = custRows.map(r => ({ customer_id: getVal(r, 0), person_id: getVal(r, 1) })).filter(c => c.person_id);

        initFilterDropdowns();
        renderAllViews();
    } catch (err) {
        console.error('[psn-persons] 讀取雲端試算表失敗:', err);
        AppToast.error('讀取人員主檔失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

// ============================================================================
// 4. 主鍵生成與子表序號連動
// ============================================================================
function generateNextPersonId() {
    if (!personMasterList || personMasterList.length === 0) return 'PSN-000001';
    const seqNumbers = personMasterList.map(p => {
        const match = String(p.person_id || '').match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `PSN-${String(maxSeq + 1).padStart(6, '0')}`;
}

function initDynamicCardDragAndDrop(containerSelector, itemSelector, onDropCallback = null) {
    const $container = $(containerSelector);
    let draggingCard = null;

    $container.off('mousedown', '.row-drag-handle').on('mousedown', '.row-drag-handle', function () {
        $(this).closest(itemSelector).attr('draggable', 'true');
    });

    $container.off('mouseup', '.row-drag-handle').on('mouseup', '.row-drag-handle', function () {
        $(this).closest(itemSelector).removeAttr('draggable');
    });

    $container.off('dragstart', itemSelector).on('dragstart', itemSelector, function (e) {
        draggingCard = this;
        $(this).addClass('is-dragging-row');
        e.originalEvent.dataTransfer.effectAllowed = 'move';
        e.originalEvent.dataTransfer.setData('text/plain', '');
    });

    $container.off('dragover', itemSelector).on('dragover', itemSelector, function (e) {
        e.preventDefault();
        e.originalEvent.dataTransfer.dropEffect = 'move';
        const targetCard = this;
        if (targetCard && draggingCard && targetCard !== draggingCard) {
            const rect = targetCard.getBoundingClientRect();
            const isAfter = (e.originalEvent.clientY - rect.top) / (rect.bottom - rect.top) > 0.5;
            $container[0].insertBefore(draggingCard, isAfter ? targetCard.nextSibling : targetCard);
        }
    });

    $container.off('dragend', itemSelector).on('dragend', itemSelector, function () {
        $(this).removeClass('is-dragging-row').removeAttr('draggable');
        draggingCard = null;
        if (typeof onDropCallback === 'function') onDropCallback();
    });
}

function updateDynamicSubTableIds() {
    const personId = $('#formPersonId').val().trim() || 'PSN-XXXX';

    // 通訊資料：${personId}-C01, ${personId}-C02...
    $('#formContactsDynamicList .dynamic-contact-row').each(function (idx) {
        const seq = String(idx + 1).padStart(2, '0');
        const newContactId = `${personId}-C${seq}`;
        $(this).attr('data-contact-id', newContactId);
        $(this).find('.contact-input-id').val(newContactId);
        $(this).find('.contact-id-display').text(newContactId);
    });

    // 語言矩陣：${personId}-L01, ${personId}-L02...
    $('#formLanguagesDynamicList .dynamic-lang-row').each(function (idx) {
        const seq = String(idx + 1).padStart(2, '0');
        const newLangId = `${personId}-L${seq}`;
        $(this).attr('data-lang-id', newLangId);
        $(this).find('.lang-input-id').val(newLangId);
        $(this).find('.lang-id-display').text(newLangId);
    });
}

// ============================================================================
// 5. 篩選器與全域渲染
// ============================================================================
function getFilteredPersons() {
    const fIdentity = $('#filterIdentityType').val();
    const fUsage = $('#filterUsageIdentity').val();
    const fAge = $('#filterAgeGroup').val();
    const fNationality = $('#filterNationality').val();
    const fResidence = $('#filterCurrentResidence').val();
    const fGender = $('#filterGender').val();
    const fMarital = $('#filterMaritalStatus').val();
    const fEducation = $('#filterHighestEducation').val();
    const fGraduation = $('#filterGraduationStatus').val();
    const fHealth = $('#filterHealthStatus').val();
    const fFinancial = $('#filterFinancialStatus').val();
    const fLife = $('#filterLifeStatus').val();
    const keyword = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return personMasterList.filter(p => {
        if (fIdentity && fIdentity !== 'ALL' && p.identity_type !== fIdentity) return false;
        if (fUsage && fUsage !== 'ALL' && p.usage_identity !== fUsage) return false;

        if (fAge && fAge !== 'ALL') {
            const age = AppDate.calculateAge(p.birthday, p.deceased_date);
            if (age === null) return false;
            let group = '';
            if (age <= 17) group = '17歲以下';
            else if (age <= 29) group = '18-29歲';
            else if (age <= 39) group = '30-39歲';
            else if (age <= 49) group = '40-49歲';
            else if (age <= 59) group = '50-59歲';
            else if (age <= 69) group = '60-69歲';
            else group = '70歲以上';
            if (group !== fAge) return false;
        }

        if (fNationality && fNationality !== 'ALL') {
            let pNat = (p.nationality || '').trim();
            if (pNat === '台灣' || pNat === 'TW') pNat = '中華民國';
            if (pNat !== fNationality) return false;
        }
        if (fResidence && fResidence !== 'ALL') {
            const cleanFilter = fResidence.trim().replace(/台/g, '臺').toLowerCase();
            const cleanTarget = (p.current_residence || '').trim().replace(/台/g, '臺').toLowerCase();
            if (!cleanTarget.includes(cleanFilter)) return false;
        }
        if (fGender && fGender !== 'ALL' && p.gender !== fGender) return false;
        if (fMarital && fMarital !== 'ALL' && p.marital_status !== fMarital) return false;
        if (fEducation && fEducation !== 'ALL' && p.highest_education !== fEducation) return false;
        if (fGraduation && fGraduation !== 'ALL' && p.graduation_status !== fGraduation) return false;
        if (fHealth && fHealth !== 'ALL' && p.health_status !== fHealth) return false;
        if (fFinancial && fFinancial !== 'ALL' && p.financial_status !== fFinancial) return false;
        if (fLife && fLife !== 'ALL' && p.life_status !== fLife) return false;
        if (keyword) {
            const relatedContacts = personContactsList.filter(c => c.person_id === p.person_id);
            const relatedLangs = personLanguagesList.filter(l => l.person_id === p.person_id);
            const hay = [
                ...Object.values(p),
                ...relatedContacts.flatMap(c => Object.values(c)),
                ...relatedLangs.flatMap(l => Object.values(l))
            ].filter(v => v != null).join(' ').toLowerCase();
            if (!hay.includes(keyword)) return false;
        }
        return true;
    });
}

function renderAllViews() {
    const list = getFilteredPersons();

    // 更新 HUD 指標（依全體主檔計算，不隨篩選條件變動）
    const total = personMasterList.length;
    const operators = personMasterList.filter(p => p.usage_identity === '經營者').length;
    const consumers = personMasterList.filter(p => p.usage_identity === '消費者').length;
    const partners = personMasterList.filter(p => p.identity_type === '夥伴' || p.identity_type === '團隊成員').length;
    const crossBorder = personMasterList.filter(p => p.nationality !== '中華民國' && p.nationality !== '台灣').length;
    const prospects = personMasterList.filter(p => (p.identity_type || '').includes('潛在')).length;

    $('#hudTotalPersons').text(total.toLocaleString());
    $('#hudOperatorPersons').text(operators.toLocaleString());
    $('#hudConsumerPersons').text(consumers.toLocaleString());
    $('#hudPartnerPersons').text(partners.toLocaleString());
    $('#hudCrossborderPersons').text(crossBorder.toLocaleString());
    $('#hudProspectPersons').text(prospects.toLocaleString());

    renderCardsView(list);
    renderDataTableView(list);

    if ($('#containerChartsView').hasClass('active')) {
        renderChartsView(list);
    }
}

// ============================================================================
// 6. 視圖渲染 (Cards / DataTable / Charts)
// ============================================================================
function renderCardsView(list) {
    $('#personCardsCount').text(list.length.toLocaleString());
    const $grid = $('#personCardsGrid').empty();
    if (list.length === 0) {
        $grid.html('<div class="col-12 text-center text-secondary py-5"><i class="fa-solid fa-user-slash fa-2x mb-2"></i><br>目前無相符之人員檔案</div>');
        return;
    }

    list.forEach(p => {
        const avatarUrl = p.avatar_url || (DEFAULT_AVATARS[p.gender] || DEFAULT_AVATARS['男']);
        const dispName = EntityResolver.person(p.person_id, personMasterList, 1);
        const ageStr = AppDate.toAgeDisplay(p.birthday, p.deceased_date, '未填年齡');

        // 5 項標準展示字串
        const genderAgeText = `${p.gender || '未填性別'} ‧ ${ageStr}`;
        const natEthText = `${p.nationality || '未填國籍'} ‧ ${p.ethnicity || '未填種族'}`;
        const homeResText = `${p.hometown ? `${p.hometown} → ` : ''}${p.current_residence || '未填現居地'}`;
        const eduStatus = `${p.highest_education || '-'}${p.graduation_status ? ` (${p.graduation_status})` : ''}`;
        const eduOccText = `${eduStatus} ‧ ${p.occupation_background || '-'}`;

        const notesText = (p.notes && p.notes.trim()) || '';
        const notesHtml = notesText
            ? `<p class="text-secondary small mt-2 mb-0 text-truncate-2" style="font-size: 0.82rem;" title="${notesText}"><i class="fa-solid fa-comment-dots text-primary me-1"></i>${notesText}</p>`
            : `<p class="text-muted small mt-2 mb-0 font-italic" style="font-size: 0.82rem;"><i class="fa-solid fa-comment-dots text-secondary me-1"></i>暫無個人備註</p>`;

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="person-card">
                    <div class="d-flex align-items-start justify-content-between mb-3">
                        <div class="d-flex align-items-center gap-3">
                            <div class="person-avatar-wrap">
                                <img src="${avatarUrl}" class="person-avatar" alt="${dispName}">
                            </div>
                            <div>
                                <div class="d-flex align-items-center gap-2">
                                    <h6 class="mb-0 fw-bold text-white fs-5">${dispName}</h6>
                                    <span class="badge badge-outline-secondary-subtle">${p.nationality || '未填'}</span>
                                </div>
                                <div class="d-flex flex-wrap align-items-center gap-1 mt-1">
                                    ${UIBadges.person.identityType(p.identity_type)}
                                    ${UIBadges.person.usageIdentity(p.usage_identity)}
                                    ${p.life_status === '身故' ? '<span class="badge badge-danger">身故</span>' : ''}
                                </div>
                            </div>
                        </div>
                        <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-outline-info py-1 px-2" onclick="openPersonModalForView('${p.person_id}')" title="檢視檔案"><i class="fa-solid fa-magnifying-glass"></i></button>
                            <button type="button" class="btn btn-outline-secondary py-1 px-2" onclick="openPersonModalForEdit('${p.person_id}')" title="編輯主檔"><i class="fa-solid fa-pen-to-square"></i></button>
                            <button type="button" class="btn btn-outline-danger py-1 px-2" onclick="deletePersonRecord('${p.person_id}')" title="刪除人員"><i class="fa-solid fa-trash-can"></i></button>
                        </div>
                    </div>

                    <div class="card-incard p-2 mb-0">
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <span class="text-secondary"><i class="fa-solid fa-venus-mars text-primary me-1"></i>性別 / 年齡</span>
                            <span class="text-light">${genderAgeText}</span>
                        </div>
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <span class="text-secondary"><i class="fa-solid fa-flag text-info me-1"></i>國籍 / 種族</span>
                            <span class="text-light">${natEthText}</span>
                        </div>
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <span class="text-secondary"><i class="fa-solid fa-house-user text-warning me-1"></i>家鄉 / 現居地</span>
                            <span class="text-light">${homeResText}</span>
                        </div>
                        <div class="d-flex justify-content-between align-items-center mb-1">
                            <span class="text-secondary"><i class="fa-solid fa-graduation-cap text-success me-1"></i>學歷 / 職業</span>
                            <span class="text-light">${eduOccText}</span>
                        </div>
                        <div class="d-flex justify-content-between align-items-center">
                            <span class="text-secondary"><i class="fa-solid fa-heart-pulse text-danger me-1"></i>健康 / 財務</span>
                            <div>
                                ${UIBadges.person.healthStatus(p.health_status)}
                                ${UIBadges.person.financialStatus(p.financial_status)}
                            </div>
                        </div>
                    </div>

                    ${notesHtml}
                </div>
            </div>
        `;
        $grid.append(cardHtml);
    });
}

/**
 * 格式化單一人員資料列物件
 */
function formatPersonTableRow(p) {
    const avatarUrl = p.avatar_url || (DEFAULT_AVATARS[p.gender] || DEFAULT_AVATARS['男']);
    const dispName = EntityResolver.person(p.person_id, personMasterList, 1);
    const ageStr = AppDate.toAgeDisplay(p.birthday, p.deceased_date, '');
    const genderAge = `${p.gender || '未填'} ${ageStr ? `(${ageStr})` : ''}`;
    const birthdayStr = AppDate.toDisplay(p.birthday, '-');
    const genderAgeHtml = `
        <div>${genderAge}</div>
        <div class="text-secondary small tabular-nums">${birthdayStr}</div>
    `;

    // 國籍 / 現居地
    const natResidence = `<div>${p.nationality || '未填'}</div><small class="text-secondary">${p.current_residence || '-'}</small>`;

    // 學歷：第 1 行學校 + 第 2 行學位與修業狀態
    const schoolLine = p.graduated_school ? `<div>${p.graduated_school}</div>` : '<div>-</div>';
    const degreeStatus = [p.highest_education, p.graduation_status].filter(Boolean).join(' ‧ ') || '-';
    const eduHtml = `${schoolLine}<div class="text-secondary small">${degreeStatus}</div>`;

    return {
        member: `
            <div class="d-flex align-items-center gap-2">
                <img src="${avatarUrl}" class="rounded-circle border border-primary border-opacity-50" width="32" height="32" alt="${dispName}">
                <div class="fw-bold text-white">${dispName}</div>
            </div>
        `,
        identities: `
            <div>
                <div>${UIBadges.person.identityType(p.identity_type)}</div>
                <div>${UIBadges.person.usageIdentity(p.usage_identity)}</div>
            </div>
        `,
        gender_age: genderAgeHtml,
        residence: natResidence,
        education: `<div class="cell-wrap">${eduHtml}</div>`,
        occupation: `<div class="cell-wrap">${p.occupation_background || '-'}</div>`,
        health: UIBadges.person.healthStatus(p.health_status),
        financial: UIBadges.person.financialStatus(p.financial_status),
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="openPersonModalForView('${p.person_id}')" title="檢視"><i class="fa-solid fa-magnifying-glass"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openPersonModalForEdit('${p.person_id}')" title="編輯"><i class="fa-solid fa-pen-to-square"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deletePersonRecord('${p.person_id}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    };
}

/**
 * 渲染人員清冊 DataTable (物件模式)
 */
function renderDataTableView(list) {
    if (!dataTablePersons && !$('#containerTableView').hasClass('active')) {
        return;
    }

    const formatted = list.map(p => formatPersonTableRow(p));

    if (dataTablePersons) {
        dataTablePersons.clear().rows.add(formatted).draw();
    } else {
        dataTablePersons = $('#tablePersons').DataTable({
            data: formatted,
            autoWidth: false,
            columns: [
                { data: 'member', width: '150px' },
                { data: 'identities', className: 'text-center', width: '130px' },
                { data: 'gender_age', width: '115px' },
                { data: 'residence', width: '120px' },
                { data: 'education', width: '220px' },
                { data: 'occupation', width: '220px' },
                { data: 'health', className: 'text-center', width: '105px' },
                { data: 'financial', className: 'text-center', width: '105px' },
                { data: 'actions', className: 'text-end', width: '135px', orderable: false }
            ]
        });
    }
}

// ============================================================================
// 7. 圖表分析 (Chart.js 引擎)
// ============================================================================
/**
 * 區塊 A：跨國語言能力矩陣圖表（聽、說、讀、寫）
 */
function renderLanguageSectionCharts(targetLang, dataset) {
    UI.renderLanguageCharts(targetLang, dataset, personLanguagesList);
}

/**
 * 輔助工具：精確統計非固定枚舉欄位 (國籍、種族、家鄉、現居地) 並動態配置調色盤
 */
function createExactCountMap(dataset, fieldExtractor) {
    const counts = {};
    let unsetCount = 0;

    dataset.forEach(p => {
        const val = fieldExtractor(p);
        if (!val || String(val).trim() === '' || String(val).trim() === '未填寫' || String(val).trim() === '未設定') {
            unsetCount++;
        } else {
            const cleanVal = String(val).trim();
            counts[cleanVal] = (counts[cleanVal] || 0) + 1;
        }
    });

    const sortedEntries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const labels = sortedEntries.map(e => e[0]);
    const data = sortedEntries.map(e => e[1]);
    const colors = labels.map((_, idx) => AppChart.tokens.palette[idx % AppChart.tokens.palette.length]);

    if (unsetCount > 0) {
        labels.push('未設定');
        data.push(unsetCount);
        colors.push('#64748b');
    }

    return { labels, data, colors };
}

/**
 * 核心視圖渲染：語言能力 4 圖 + 自然人畫像 12 圖
 */
function renderChartsView(filteredDataset = null) {
    const dataset = filteredDataset || getFilteredPersons();

    const createCountMap = (key, defaultKeys = []) => {
        const map = {};
        defaultKeys.forEach(k => { map[k] = 0; });
        dataset.forEach(p => {
            const val = (p[key] && String(p[key]).trim() !== '') ? String(p[key]).trim() : '未設定';
            map[val] = (map[val] || 0) + 1;
        });
        return map;
    };

    // 區塊 A：跨國語言能力分析
    const curLang = $('#selectLangFilter').val() || '中文';
    renderLanguageSectionCharts(curLang, dataset);

    // ========================================================================
    // 區塊 B：自然人 SSOT 生活畫像指標 (12 張甜甜圈環形圖)
    // ========================================================================
    // 1. 身份類型
    const idMap = createCountMap('identity_type', ['夥伴', '團隊成員', '潛在團隊成員', '客戶', '潛在客戶', '親友家屬']);
    AppChart.render('chartIdentityType', AppChart.createDoughnut({
        labels: Object.keys(idMap),
        data: Object.values(idMap),
        colors: ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#fbbf24', '#64748b'],
        unit: '人',
        centerKpi: { label: '自然人總數', value: dataset.length.toLocaleString() }
    }));

    // 2. 使用身份
    const usageMap = createCountMap('usage_identity', ['經營者', '消費者']);
    AppChart.render('chartUsageIdentity', AppChart.createDoughnut({
        labels: Object.keys(usageMap),
        data: Object.values(usageMap),
        colors: ['#a855f7', '#38bdf8'],
        unit: '人'
    }));

    // 3. 年齡層級分佈
    const ageCategories = ['17歲以下', '18-29歲', '30-39歲', '40-49歲', '50-59歲', '60-69歲', '70歲以上'];
    const ageCounts = {};
    ageCategories.forEach(c => { ageCounts[c] = 0; });
    dataset.forEach(p => {
        const age = AppDate.calculateAge(p.birthday, p.deceased_date);
        if (age !== null) {
            if (age <= 17) ageCounts['17歲以下']++;
            else if (age <= 29) ageCounts['18-29歲']++;
            else if (age <= 39) ageCounts['30-39歲']++;
            else if (age <= 49) ageCounts['40-49歲']++;
            else if (age <= 59) ageCounts['50-59歲']++;
            else if (age <= 69) ageCounts['60-69歲']++;
            else ageCounts['70歲以上']++;
        }
    });
    AppChart.render('chartAgeDistribution', AppChart.createDoughnut({
        labels: ageCategories,
        data: ageCategories.map(c => ageCounts[c]),
        colors: ['#38bdf8', '#34d399', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#64748b'],
        unit: '人'
    }));

    // 4. 生理性別
    const genderMap = createCountMap('gender', ['男', '女', '其他', '未填']);
    AppChart.render('chartGenderSplit', AppChart.createDoughnut({
        labels: Object.keys(genderMap),
        data: Object.values(genderMap),
        colors: ['#38bdf8', '#f472b6', '#a78bfa', '#64748b'],
        unit: '人'
    }));

    // 5. 國籍
    const natSummary = createExactCountMap(dataset, p => {
        let n = (p.nationality || '').trim();
        if (n === '台灣' || n === 'TW') n = '中華民國';
        return n;
    });
    AppChart.render('chartNationalitySplit', AppChart.createDoughnut({
        labels: natSummary.labels,
        data: natSummary.data,
        colors: natSummary.colors,
        unit: '人'
    }));

    // 6. 種族
    const ethSummary = createExactCountMap(dataset, p => (p.ethnicity || '').trim());
    AppChart.render('chartEthnicitySplit', AppChart.createDoughnut({
        labels: ethSummary.labels,
        data: ethSummary.data,
        colors: ethSummary.colors,
        unit: '人'
    }));

    // 7. 家鄉城市
    const homeSummary = createExactCountMap(dataset, p => (p.hometown || '').trim());
    AppChart.render('chartHometownSplit', AppChart.createDoughnut({
        labels: homeSummary.labels,
        data: homeSummary.data,
        colors: homeSummary.colors,
        unit: '人'
    }));

    // 8. 現居城市
    const resSummary = createExactCountMap(dataset, p => (p.current_residence || '').trim());
    AppChart.render('chartResidenceSplit', AppChart.createDoughnut({
        labels: resSummary.labels,
        data: resSummary.data,
        colors: resSummary.colors,
        unit: '人'
    }));

    // 9. 認識年份
    const metMap = {};
    dataset.forEach(p => {
        const y = (p.met_date && p.met_date.length >= 4) ? p.met_date.substring(0, 4) + '年' : '未記錄';
        metMap[y] = (metMap[y] || 0) + 1;
    });
    AppChart.render('chartMetYearSplit', AppChart.createDoughnut({
        labels: Object.keys(metMap),
        data: Object.values(metMap),
        unit: '人'
    }));

    // 10. 最高學歷
    const eduMap = createCountMap('highest_education', ['博士', '碩士', '學士', '副學士', '高中職', '國中', '國小']);
    AppChart.render('chartEducationDistribution', AppChart.createDoughnut({
        labels: Object.keys(eduMap),
        data: Object.values(eduMap),
        colors: ['#8b5cf6', '#0284c7', '#38bdf8', '#34d399', '#fbbf24', '#f97316', '#64748b'],
        unit: '人'
    }));

    // 11. 健康狀況
    const healthMap = createCountMap('health_status', ['良好', '亞健康', '慢性體質', '調養中', '罹患疾病', '待了解']);
    AppChart.render('chartHealthStatusSplit', AppChart.createDoughnut({
        labels: Object.keys(healthMap),
        data: Object.values(healthMap),
        colors: ['#10b981', '#fbbf24', '#f97316', '#38bdf8', '#ef4444', '#64748b'],
        unit: '人'
    }));

    // 12. 財務狀況
    const finMap = createCountMap('financial_status', ['寬裕', '穩定', '吃緊', '高負債', '尋找副業']);
    AppChart.render('chartFinancialStatusSplit', AppChart.createDoughnut({
        labels: Object.keys(finMap),
        data: Object.values(finMap),
        colors: ['#10b981', '#38bdf8', '#fbbf24', '#ef4444', '#c084fc'],
        unit: '人'
    }));
}

// ============================================================================
// 8. 動態子表格操作 (通訊資料與跨國語言)
// ============================================================================
function addContactTableRow(contact = {}) {
    const $container = $('#formContactsDynamicList');
    const platforms = ['LINE', 'WhatsApp', 'Discord', 'Facebook', 'Instagram', 'WeChat', 'Telegram', '行動電話'];
    const pOptions = platforms.map(p => `<option value="${p}" ${p === (contact.platform_name || 'LINE') ? 'selected' : ''}>${p}</option>`).join('');

    const $card = $(`
        <div class="dynamic-contact-row p-3 rounded-3 bg-black bg-opacity-25 border border-secondary border-opacity-25">
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom border-secondary border-opacity-15">
                <div class="d-flex align-items-center gap-2">
                    <span class="row-drag-handle text-secondary px-1" style="cursor: grab;" title="拖曳排序"><i class="fa-solid fa-grip-vertical"></i></span>
                    <span class="badge badge-outline-secondary-subtle contact-id-display">${contact.contact_id || '自動配發'}</span>
                    <input type="hidden" class="contact-input-id" value="${contact.contact_id || ''}">
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 btn-remove-row" title="刪除此通訊">
                    <i class="fa-solid fa-trash-can me-1"></i>移除
                </button>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-6 col-md-3">
                    <label class="form-label small text-secondary mb-1">平台名稱</label>
                    <select class="form-select form-select-sm contact-input-platform">${pOptions}</select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small text-secondary mb-1">分類</label>
                    <select class="form-select form-select-sm contact-input-category">
                        <option value="ID" ${contact.category === 'ID' ? 'selected' : ''}>ID</option>
                        <option value="顯示名稱" ${contact.category === '顯示名稱' ? 'selected' : ''}>顯示名稱</option>
                        <option value="連結" ${contact.category === '連結' ? 'selected' : ''}>連結</option>
                    </select>
                </div>
                <div class="col-12 col-md-5">
                    <label class="form-label small text-secondary mb-1">通訊內容 / 帳號 / 連結</label>
                    <input type="text" class="form-control form-control-sm contact-input-value" value="${contact.contact_value || ''}" placeholder="帳號 / 連結...">
                </div>
                <div class="col-12 col-md-2">
                    <label class="form-label small text-secondary mb-1">主要通訊</label>
                    <select class="form-select form-select-sm contact-input-primary">
                        <option value="N" ${contact.is_primary !== 'Y' ? 'selected' : ''}>N</option>
                        <option value="Y" ${contact.is_primary === 'Y' ? 'selected' : ''}>Y (主要)</option>
                    </select>
                </div>
            </div>
            <div class="row g-2">
                <div class="col-12">
                    <label class="form-label small text-secondary mb-1">備註</label>
                    <input type="text" class="form-control form-control-sm contact-input-notes" value="${contact.notes || ''}" placeholder="聯繫偏好或帳號備註...">
                </div>
            </div>
        </div>
    `);

    $card.find('.btn-remove-row').on('click', function () {
        $card.remove();
        updateDynamicSubTableIds();
    });
    $container.append($card);
    updateDynamicSubTableIds();
}

/**
 * 產生下一個家庭關係唯一識別代碼 (FAM-0001)
 */
function generateNextFamilyRelationId(extraIds = []) {
    const allIds = [
        ...personFamilyRelationsList.map(f => f.relation_id),
        ...extraIds
    ];
    const seqNumbers = allIds.map(id => {
        const match = String(id || '').match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `FAM-${String(maxSeq + 1).padStart(4, '0')}`;
}

/**
 * 正規化 Y/N 布林欄位值
 */
function normalizeYesNoFlag(val) {
    const s = String(val || '').trim().toUpperCase();
    if (s === 'Y' || s === 'YES' || s === 'TRUE' || s === '1' || s === '是') return 'Y';
    if (s === 'N' || s === 'NO' || s === 'FALSE' || s === '0' || s === '否') return 'N';
    return '';
}

/**
 * 渲染決策人 Select2 下拉選單（比照組織成員「推薦人」模式，含「雙方共同」選項）
 */
function populateDecisionMakerSelect($target, selectedValue = '') {
    const sortedPersons = [...personMasterList].filter(p => p.person_id).map(p => {
        const name = UISelectOptions.person.resolveName(p);
        return {
            _id: p.person_id,
            _label: `${name} [${p.person_id}]`,
            _prio: UISelectOptions.person.getSortPriority(p, name)
        };
    }).sort((a, b) => {
        if (a._prio !== b._prio) return a._prio - b._prio;
        return a._label.localeCompare(b._label, 'zh-TW');
    });

    const options = [
        { _id: '雙方共同', _label: '雙方共同 [BOTH]' },
        ...sortedPersons
    ];

    UISelectOptions.core.render({
        target: $target,
        data: options,
        valueKey: '_id',
        textKey: '_label',
        placeholder: '(未指定)',
        selectedValue: selectedValue || '',
        searchable: true,
        creatable: false,
        grouped: false,
        allowClear: true,
        dropdownParent: '#modalPersonEdit'
    });
}

/**
 * 格式化決策人顯示名稱（支援 PSN-xxxxxx 或 雙方共同）
 */
function formatDecisionMakerDisplay(val) {
    const v = String(val || '').trim();
    if (!v) return '';
    if (v === '雙方共同' || v === 'BOTH') return '雙方共同';
    const name = EntityResolver.person(v, personMasterList, 1);
    return name || v;
}

/**
 * 新增一筆「家庭關係」動態卡片（單筆儲存、雙向皆可直接編輯）
 */
function addFamilyRelationRow(rel = {}) {
    const $container = $('#formFamilyDynamicList');
    const currentPersonId = $('#formPersonId').val().trim();

    let otherPersonId = '';
    if (rel.person_id && rel.related_person_id) {
        otherPersonId = (rel.person_id === currentPersonId) ? rel.related_person_id : rel.person_id;
    }

    const baseTypes = ['配偶', '母子', '母女', '父子', '父女', '兄弟', '姊妹', '兄妹', '姊弟', '祖孫', '婆媳', '岳婿', '親戚', '其他'];
    const currentType = (rel.relation_type || '').trim();
    const typeList = (currentType && !baseTypes.includes(currentType)) ? [currentType, ...baseTypes] : baseTypes;
    const typeOptions = typeList.map(t => `<option value="${t}" ${t === (currentType || '配偶') ? 'selected' : ''}>${t}</option>`).join('');

    const cohabNorm = normalizeYesNoFlag(rel.is_cohabiting);

    const $card = $(`
        <div class="dynamic-family-row p-3 rounded-3 bg-black bg-opacity-25 border border-secondary border-opacity-25"
            data-orig-person-id="${rel.person_id || ''}"
            data-orig-related-id="${rel.related_person_id || ''}"
            data-created-by="${rel.created_by || ''}"
            data-created-at="${rel.created_at || ''}">
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom border-secondary border-opacity-15">
                <div class="d-flex align-items-center gap-2">
                    <span class="row-drag-handle text-secondary px-1" style="cursor: grab;" title="拖曳排序"><i class="fa-solid fa-grip-vertical"></i></span>
                    <span class="badge badge-outline-secondary-subtle family-id-display">${rel.relation_id || '自動配發'}</span>
                    <input type="hidden" class="family-input-id" value="${rel.relation_id || ''}">
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 btn-remove-row" title="刪除此關係">
                    <i class="fa-solid fa-trash-can me-1"></i>移除
                </button>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-12 col-md-6">
                    <label class="form-label small text-secondary mb-1">關聯親友</label>
                    <select class="form-select form-select-sm family-input-related-person"></select>
                </div>
                <div class="col-6 col-md-3">
                    <label class="form-label small text-secondary mb-1">關係類型</label>
                    <select class="form-select form-select-sm family-input-type">${typeOptions}</select>
                </div>
                <div class="col-6 col-md-3">
                    <label class="form-label small text-secondary mb-1">是否同住</label>
                    <select class="form-select form-select-sm family-input-cohabiting">
                        <option value="" ${cohabNorm === '' ? 'selected' : ''}>未設定</option>
                        <option value="Y" ${cohabNorm === 'Y' ? 'selected' : ''}>是（同住）</option>
                        <option value="N" ${cohabNorm === 'N' ? 'selected' : ''}>否（不同住）</option>
                    </select>
                </div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-12 col-md-6">
                    <label class="form-label small text-secondary mb-1">戶長 / 主決策者</label>
                    <select class="form-select form-select-sm family-input-head"></select>
                </div>
                <div class="col-12 col-md-6">
                    <label class="form-label small text-secondary mb-1">保健品購買決策人</label>
                    <select class="form-select form-select-sm family-input-health-dm"></select>
                </div>
            </div>
            <div class="row g-2">
                <div class="col-12">
                    <label class="form-label small text-secondary mb-1">家庭互動與健康偏好備忘</label>
                    <input type="text" class="form-control form-control-sm family-input-notes" value="${rel.notes || ''}" placeholder="例如：夫妻共同經營、替長輩採購保健品...">
                </div>
            </div>
        </div>
    `);

    $card.find('.btn-remove-row').on('click', function () {
        $card.find('select.select2-hidden-accessible').select2('destroy');
        $card.remove();
    });

    $container.append($card);

    // 關聯親友（比照組織成員「推薦人」Select2 模式）
    UISelectOptions.person.populate({
        target: $card.find('.family-input-related-person'),
        persons: personMasterList,
        displayMode: 2,
        placeholder: '(請選擇親友)',
        selectedValue: otherPersonId,
        searchable: true,
        dropdownParent: '#modalPersonEdit',
        filterFn: p => p.person_id !== currentPersonId
    });

    // 主決策與健康決策（比照 Select2 模式）
    populateDecisionMakerSelect($card.find('.family-input-head'), rel.household_head_person_id || '');
    populateDecisionMakerSelect($card.find('.family-input-health-dm'), rel.health_decision_maker_id || '');
}

function addLanguageTableRow(lang = {}) {
    const $container = $('#formLanguagesDynamicList');
    const langs = ['中文', '英文', '馬來文', '台語', '粵語', '客家話', '日文', '韓文', '印尼文', '泰文', '越南文'];
    const lOptions = langs.map(l => `<option value="${l}" ${l === (lang.language_name || '中文') ? 'selected' : ''}>${l}</option>`).join('');

    const levels = ['精通', '流利', '普通', '略懂', '不會'];
    const buildLevelOptions = (selectedVal) => levels.map(lv => `<option value="${lv}" ${lv === (selectedVal || '普通') ? 'selected' : ''}>${lv}</option>`).join('');

    const $card = $(`
        <div class="dynamic-lang-row p-3 rounded-3 bg-black bg-opacity-25 border border-secondary border-opacity-25">
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom border-secondary border-opacity-15">
                <div class="d-flex align-items-center gap-2">
                    <span class="row-drag-handle text-secondary px-1" style="cursor: grab;" title="拖曳排序"><i class="fa-solid fa-grip-vertical"></i></span>
                    <span class="badge badge-outline-secondary-subtle lang-id-display">${lang.lang_id || '自動配發'}</span>
                    <input type="hidden" class="lang-input-id" value="${lang.lang_id || ''}">
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 btn-remove-row" title="刪除此語言">
                    <i class="fa-solid fa-trash-can me-1"></i>移除
                </button>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-12 col-md-4">
                    <label class="form-label small text-secondary mb-1">使用語言</label>
                    <select class="form-select form-select-sm lang-input-name">${lOptions}</select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small text-secondary mb-1">聽</label>
                    <select class="form-select form-select-sm lang-input-listening">${buildLevelOptions(lang.listening_level)}</select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small text-secondary mb-1">說</label>
                    <select class="form-select form-select-sm lang-input-speaking">${buildLevelOptions(lang.speaking_level)}</select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small text-secondary mb-1">讀</label>
                    <select class="form-select form-select-sm lang-input-reading">${buildLevelOptions(lang.reading_level)}</select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small text-secondary mb-1">寫</label>
                    <select class="form-select form-select-sm lang-input-writing">${buildLevelOptions(lang.writing_level)}</select>
                </div>
            </div>
            <div class="row g-2">
                <div class="col-12">
                    <label class="form-label small text-secondary mb-1">特殊備註</label>
                    <input type="text" class="form-control form-control-sm lang-input-notes" value="${lang.notes || ''}" placeholder="口音、溝通習慣或特殊備註...">
                </div>
            </div>
        </div>
    `);

    $card.find('.btn-remove-row').on('click', function () {
        $card.remove();
        updateDynamicSubTableIds();
    });
    $container.append($card);
    updateDynamicSubTableIds();
}

/**
 * 產生下一個家庭關係唯一識別代碼 (FAM-0001)
 */
function generateNextFamilyRelationId(extraIds = []) {
    const allIds = [
        ...personFamilyRelationsList.map(f => f.relation_id),
        ...extraIds
    ];
    const seqNumbers = allIds.map(id => {
        const match = String(id || '').match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `FAM-${String(maxSeq + 1).padStart(4, '0')}`;
}

/**
 * 正規化 Y/N 布林欄位值
 */
function normalizeYesNoFlag(val) {
    const s = String(val || '').trim().toUpperCase();
    if (s === 'Y' || s === 'YES' || s === 'TRUE' || s === '1' || s === '是') return 'Y';
    if (s === 'N' || s === 'NO' || s === 'FALSE' || s === '0' || s === '否') return 'N';
    return '';
}

/**
 * 渲染決策人 Select2 下拉選單（比照組織成員「推薦人」模式，含「雙方共同」選項）
 */
function populateDecisionMakerSelect($target, selectedValue = '') {
    const sortedPersons = [...personMasterList].filter(p => p.person_id).map(p => {
        const name = UISelectOptions.person.resolveName(p);
        return {
            _id: p.person_id,
            _label: `${name} [${p.person_id}]`,
            _prio: UISelectOptions.person.getSortPriority(p, name)
        };
    }).sort((a, b) => {
        if (a._prio !== b._prio) return a._prio - b._prio;
        return a._label.localeCompare(b._label, 'zh-TW');
    });

    const options = [
        { _id: '雙方共同', _label: '雙方共同 [BOTH]' },
        ...sortedPersons
    ];

    UISelectOptions.core.render({
        target: $target,
        data: options,
        valueKey: '_id',
        textKey: '_label',
        placeholder: '(未指定)',
        selectedValue: selectedValue || '',
        searchable: true,
        creatable: false,
        grouped: false,
        allowClear: true,
        dropdownParent: '#modalPersonEdit'
    });
}

/**
 * 格式化決策人顯示名稱（支援 PSN-xxxxxx 或 雙方共同）
 */
function formatDecisionMakerDisplay(val) {
    const v = String(val || '').trim();
    if (!v) return '';
    if (v === '雙方共同' || v === 'BOTH') return '雙方共同';
    const name = EntityResolver.person(v, personMasterList, 1);
    return name || v;
}

/**
 * 新增一筆「家庭關係」動態卡片（單筆儲存、雙向皆可直接編輯）
 */
function addFamilyRelationRow(rel = {}) {
    const $container = $('#formFamilyDynamicList');
    const currentPersonId = $('#formPersonId').val().trim();

    let otherPersonId = '';
    if (rel.person_id && rel.related_person_id) {
        otherPersonId = (rel.person_id === currentPersonId) ? rel.related_person_id : rel.person_id;
    }

    const baseTypes = ['配偶', '母子', '母女', '父子', '父女', '兄弟', '姊妹', '兄妹', '姊弟', '祖孫', '婆媳', '岳婿', '親戚', '其他'];
    const currentType = (rel.relation_type || '').trim();
    const typeList = (currentType && !baseTypes.includes(currentType)) ? [currentType, ...baseTypes] : baseTypes;
    const typeOptions = typeList.map(t => `<option value="${t}" ${t === (currentType || '配偶') ? 'selected' : ''}>${t}</option>`).join('');

    const cohabNorm = normalizeYesNoFlag(rel.is_cohabiting);

    const $card = $(`
        <div class="dynamic-family-row p-3 rounded-3 bg-black bg-opacity-25 border border-secondary border-opacity-25"
            data-orig-person-id="${rel.person_id || ''}"
            data-orig-related-id="${rel.related_person_id || ''}"
            data-created-by="${rel.created_by || ''}"
            data-created-at="${rel.created_at || ''}">
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom border-secondary border-opacity-15">
                <div class="d-flex align-items-center gap-2">
                    <span class="row-drag-handle text-secondary px-1" style="cursor: grab;" title="拖曳排序"><i class="fa-solid fa-grip-vertical"></i></span>
                    <span class="badge badge-outline-secondary-subtle family-id-display">${rel.relation_id || '自動配發'}</span>
                    <input type="hidden" class="family-input-id" value="${rel.relation_id || ''}">
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 btn-remove-row" title="刪除此關係">
                    <i class="fa-solid fa-trash-can me-1"></i>移除
                </button>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-12 col-md-6">
                    <label class="form-label small text-secondary mb-1">關聯親友</label>
                    <select class="form-select form-select-sm family-input-related-person"></select>
                </div>
                <div class="col-6 col-md-3">
                    <label class="form-label small text-secondary mb-1">關係類型</label>
                    <select class="form-select form-select-sm family-input-type">${typeOptions}</select>
                </div>
                <div class="col-6 col-md-3">
                    <label class="form-label small text-secondary mb-1">是否同住</label>
                    <select class="form-select form-select-sm family-input-cohabiting">
                        <option value="" ${cohabNorm === '' ? 'selected' : ''}>未設定</option>
                        <option value="Y" ${cohabNorm === 'Y' ? 'selected' : ''}>是（同住）</option>
                        <option value="N" ${cohabNorm === 'N' ? 'selected' : ''}>否（不同住）</option>
                    </select>
                </div>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-12 col-md-6">
                    <label class="form-label small text-secondary mb-1">戶長 / 主決策者</label>
                    <select class="form-select form-select-sm family-input-head"></select>
                </div>
                <div class="col-12 col-md-6">
                    <label class="form-label small text-secondary mb-1">保健品購買決策人</label>
                    <select class="form-select form-select-sm family-input-health-dm"></select>
                </div>
            </div>
            <div class="row g-2">
                <div class="col-12">
                    <label class="form-label small text-secondary mb-1">家庭互動與健康偏好備忘</label>
                    <input type="text" class="form-control form-control-sm family-input-notes" value="${rel.notes || ''}" placeholder="例如：夫妻共同經營、替長輩採購保健品...">
                </div>
            </div>
        </div>
    `);

    $card.find('.btn-remove-row').on('click', function () {
        $card.find('select.select2-hidden-accessible').select2('destroy');
        $card.remove();
    });

    $container.append($card);

    // 關聯親友（比照組織成員「推薦人」Select2 模式）
    UISelectOptions.person.populate({
        target: $card.find('.family-input-related-person'),
        persons: personMasterList,
        displayMode: 2,
        placeholder: '(請選擇親友)',
        selectedValue: otherPersonId,
        searchable: true,
        dropdownParent: '#modalPersonEdit',
        filterFn: p => p.person_id !== currentPersonId
    });

    // 主決策與健康決策（比照 Select2 模式）
    populateDecisionMakerSelect($card.find('.family-input-head'), rel.household_head_person_id || '');
    populateDecisionMakerSelect($card.find('.family-input-health-dm'), rel.health_decision_maker_id || '');
}

// ============================================================================
// 9. 彈窗控制器 (View / Edit / Create)
// ============================================================================
function openPersonModalForCreate() {
    $('#modalPersonModalTitle').html('<i class="fa-solid fa-user-plus text-primary me-1"></i>新增人員主檔');
    $('#formMode').val('CREATE');
    $('#formPerson')[0].reset();

    const newId = generateNextPersonId();
    $('#formPersonId').val(newId);

    $('#formGender').val('男');
    $('#formPreviewAvatar').attr('src', DEFAULT_AVATARS['男']);
    $('#formLifeStatus').val('存活').trigger('change');
    $('#formContactsDynamicList').empty();
    $('#formLanguagesDynamicList').empty();
    $('#formFamilyDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formFamilyDynamicList').empty();
    $('#formNotes').val('');

    populateModalRegionDropdowns('', '');
    $('#personEditTabs button:first').tab('show');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPersonEdit')).show();
}

function openPersonModalForEdit(personId) {
    const person = personMasterList.find(p => p.person_id === personId);
    if (!person) {
        AppToast.warning(`找不到人員識別碼【${personId}】的資料`);
        return;
    }

    $('#modalPersonModalTitle').html(`<i class="fa-solid fa-user-gear text-primary me-1"></i>編輯檔案 - ${EntityResolver.person(person.person_id, personMasterList, 1)}`);
    $('#formMode').val('UPDATE');

    $('#formPersonId').val(person.person_id);
    $('#formNameZh').val(person.name_zh || '');
    $('#formNameEn').val(person.name_en || '');
    $('#formPreferredName').val(person.preferred_name || '');
    $('#formDisplayName').val(person.display_name || '');
    $('#formIdentityType').val(person.identity_type || '潛在客戶');
    $('#formUsageIdentity').val(person.usage_identity || '消費者');
    $('#formGender').val(person.gender || '男');
    $('#formBirthday').val(AppDate.toDisplay(person.birthday, ''));
    $('#formNationality').val(person.nationality || '中華民國');
    $('#formEthnicity').val(person.ethnicity || '華人');
    $('#formMaritalStatus').val(person.marital_status || '');
    $('#formLifeStatus').val(person.life_status || '存活').trigger('change');
    $('#formDeceasedDate').val(AppDate.toDisplay(person.deceased_date, ''));
    $('#formHealthStatus').val(person.health_status || '良好');
    $('#formFinancialStatus').val(person.financial_status || '穩定');

    populateModalRegionDropdowns(person.current_residence || '', person.hometown || '');

    $('#formContactAddress').val(person.contact_address || '');
    $('#formMetDate').val(AppDate.toInput(person.met_date));
    $('#formMetReason').val(person.met_reason || '');

    $('#formPhone').val(person.phone || '');
    $('#formEmail').val(person.email || '');

    const avatar = person.avatar_url || '';
    $('#formAvatarUrl').val(avatar);
    $('#formPreviewAvatar').attr('src', avatar || (DEFAULT_AVATARS[person.gender] || DEFAULT_AVATARS['男']));

    // 通訊子表
    $('#formContactsDynamicList').empty();
    const contacts = personContactsList.filter(c => c.person_id === personId);
    contacts.forEach(c => addContactTableRow(c));

    // 語言子表
    $('#formLanguagesDynamicList').empty();
    const langs = personLanguagesList.filter(l => l.person_id === personId);
    langs.forEach(l => addLanguageTableRow(l));

    // 家庭關係子表（單筆儲存、雙向皆可直接編輯）
    $('#formFamilyDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formFamilyDynamicList').empty();
    const relatedFamilies = personFamilyRelationsList.filter(
        f => f.person_id === personId || f.related_person_id === personId
    );
    relatedFamilies.forEach(f => addFamilyRelationRow(f));

    // 學歷背景對齊 org-partners
    $('#formHighestEducation').val(person.highest_education || '');
    $('#formGraduatedSchool').val(person.graduated_school || '');
    $('#formGraduationStatus').val(person.graduation_status || '');
    $('#formOccupationBackground').val(person.occupation_background || '');

    // 備忘備註
    $('#formCareerEducationNotes').val(person.career_education_notes || '');
    $('#formHealthNotes').val(person.health_notes || '');
    $('#formFinancialNotes').val(person.financial_notes || '');
    $('#formConsumptionNotes').val(person.consumption_notes || '');
    $('#formNotes').val(person.notes || '');

    $('#personEditTabs button:first').tab('show');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPersonEdit')).show();
}

function openPersonModalForView(personId) {
    const person = personMasterList.find(p => p.person_id === personId);
    if (!person) {
        AppToast.warning(`查無該人員檔案【${personId}】`);
        return;
    }

    const dispName = EntityResolver.person(person.person_id, personMasterList, 1);
    const avatarUrl = person.avatar_url || (DEFAULT_AVATARS[person.gender] || DEFAULT_AVATARS['男']);
    const countryBadge = `<span class="badge badge-outline-secondary-subtle">${person.nationality || '未填'}</span>`;

    // Hero 頂部名片卡
    $('#viewHeaderId').text(`[${person.person_id}]`);
    $('#viewAvatar').attr('src', avatarUrl);
    $('#viewNameTitle').text(dispName);
    $('#viewCountryBadge').html(countryBadge);
    $('#viewIdentityBadge').html(UIBadges.person.identityType(person.identity_type));
    $('#viewUsageBadge').html(UIBadges.person.usageIdentity(person.usage_identity));

    $('#viewNameZh').text(person.name_zh || '-');
    $('#viewNameEn').text(person.name_en || '-');
    $('#viewNamePref').text(person.preferred_name || '-');
    $('#viewNameDisplay').text(person.display_name || '-');

    // 1. 個人主檔 (雙欄結構)
    $('#viewPersonId').text(person.person_id);
    $('#viewIdentityUsage').html(`${UIBadges.person.identityType(person.identity_type)} / ${UIBadges.person.usageIdentity(person.usage_identity)}`);
    const birthdayDisplay = AppDate.toDisplay(person.birthday, '未填生日');
    const ageStr = AppDate.toAgeDisplay(person.birthday, person.deceased_date, '');
    $('#viewGenderBirthdayAge').text(`${person.gender || '未填'} ‧ ${birthdayDisplay} ${ageStr ? `(${ageStr})` : ''}`);
    $('#viewMaritalStatus').text(person.marital_status || '未填寫');
    const deceasedDisplay = AppDate.toDisplay(person.deceased_date, '');
    const deceasedText = (person.life_status === '身故')
        ? `<span class="text-danger fw-bold">身故</span>${deceasedDisplay ? ` (${deceasedDisplay})` : ''}`
        : '存活';
    $('#viewLifeStatus').html(deceasedText);
    $('#viewNationalityEthnicity').text(`${person.nationality || '中華民國'} ‧ ${person.ethnicity || '華人'}`);
    $('#viewResidence').text(`${person.hometown ? `${person.hometown} → ` : ''}${person.current_residence || '未設定'}`);
    $('#viewContactAddress').text(person.contact_address || '未填寫');
    $('#viewMetDate').text(AppDate.toDisplay(person.met_date, '-'));
    $('#viewMetReason').text(person.met_reason || '未填寫');
    $('#viewHealthStatus').html(UIBadges.person.healthStatus(person.health_status));
    $('#viewFinancialStatus').html(UIBadges.person.financialStatus(person.financial_status));

    // 2. 通訊資料與語言矩陣
    $('#viewPhone').html(person.phone ? `<a href="tel:${person.phone}" class="text-info text-decoration-none">${person.phone}</a>` : '-');
    $('#viewEmail').html(person.email ? `<a href="mailto:${person.email}" class="text-info text-decoration-none">${person.email}</a>` : '-');

    const $cWrap = $('#viewContactsListWrap');
    $cWrap.empty();
    const contacts = personContactsList.filter(c => c.person_id === personId);
    if (contacts.length > 0) {
        contacts.forEach(c => {
            const isPrim = c.is_primary === 'Y' ? '<span class="badge badge-success-subtle ms-1">主要</span>' : '';
            $cWrap.append(`
                <div class="d-flex justify-content-between py-1 border-bottom border-secondary border-opacity-10">
                    <span class="text-secondary"><i class="fa-solid fa-comment-dots text-primary me-1"></i>${c.platform_name}${isPrim}</span>
                    <span class="text-white">${c.contact_value}</span>
                </div>
            `);
        });
    } else {
        $cWrap.append('<span class="text-secondary small">暫無通訊管道資料</span>');
    }

    const langs = personLanguagesList.filter(l => l.person_id === personId);
    UI.renderLanguageList('#viewLanguagesListWrap', langs, '暫無語言評級紀錄');

    // 2.5 家庭關係網絡（單筆儲存、雙向顯示）
    const $fWrap = $('#viewFamilyRelationsWrap');
    $fWrap.empty();
    const relatedFamilies = personFamilyRelationsList.filter(
        f => f.person_id === personId || f.related_person_id === personId
    );
    if (relatedFamilies.length > 0) {
        const symmetricTypes = new Set(['配偶', '夫妻', '兄弟', '姊妹', '親戚']);
        relatedFamilies.forEach(f => {
            const isOutgoing = (f.person_id === personId);
            const otherPersonId = isOutgoing ? f.related_person_id : f.person_id;
            const otherName = EntityResolver.person(otherPersonId, personMasterList, 1) || otherPersonId;
            const relLabel = isOutgoing
                ? (f.relation_type || '親屬')
                : (symmetricTypes.has(f.relation_type) ? f.relation_type : `${f.relation_type || '親屬'}（由對方建立）`);

            const flagBadges = [];
            const headDisp = formatDecisionMakerDisplay(f.household_head_person_id);
            if (headDisp) {
                flagBadges.push(`<span class="badge badge-warning-subtle">戶長/主決策：${headDisp}</span>`);
            }
            const healthDmDisp = formatDecisionMakerDisplay(f.health_decision_maker_id);
            if (healthDmDisp) {
                flagBadges.push(`<span class="badge badge-success-subtle">保健決策：${healthDmDisp}</span>`);
            }
            if (normalizeYesNoFlag(f.is_cohabiting) === 'Y') {
                flagBadges.push('<span class="badge badge-info-subtle">同住</span>');
            }

            $fWrap.append(`
                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 p-2 bg-black bg-opacity-30 rounded border border-secondary border-opacity-10">
                    <div class="d-flex flex-wrap align-items-center gap-2">
                        <span class="badge badge-outline-warning-subtle">${relLabel}</span>
                        <a href="javascript:void(0)" class="text-info fw-bold text-decoration-none" onclick="openPersonModalForView('${otherPersonId}')">
                            ${otherName} <span class="text-secondary small">(${otherPersonId})</span>
                        </a>
                        ${flagBadges.join('')}
                    </div>
                    ${f.notes ? `<span class="text-secondary small">${f.notes}</span>` : ''}
                </div>
            `);
        });
    } else {
        $fWrap.append('<span class="text-secondary small">暫無家庭關係紀錄</span>');
    }

    // 3. 學經歷背景 (與 org-partners 完全一致)
    const eduStr = `${person.graduated_school || '未填寫'} / ${person.highest_education || '未填寫'} / ${UIBadges.person.graduationStatus(person.graduation_status)}`;
    $('#viewEducation').html(eduStr);
    $('#viewOccupation').html(person.occupation_background || '未填寫');

    // 4. 四大備忘與個人通用備註
    $('#viewCareerEducationNotes').text(person.career_education_notes || '暫無學經歷備註。');
    $('#viewHealthNotes').text(person.health_notes || '暫無健康備註。');
    $('#viewFinancialNotes').text(person.financial_notes || '暫無財務備註。');
    $('#viewConsumptionNotes').text(person.consumption_notes || '暫無消費備註。');
    $('#viewNotes').text(person.notes || '暫無個人備註。');

    const navigateFromPerson = (targetPage) => {
        const viewModalEl = document.getElementById('modalPersonView');
        const viewModalInstance = bootstrap.Modal.getInstance(viewModalEl);
        const go = () => {
            if (window.parent && window.parent !== window && typeof window.parent.loadPage === 'function') {
                window.parent.loadPage(targetPage);
            } else {
                window.location.href = targetPage;
            }
        };
        if (viewModalInstance) {
            $(viewModalEl).one('hidden.bs.modal', go);
            viewModalInstance.hide();
        } else {
            go();
        }
    };

    const existingPartner = partnersList.find(pt => pt.person_id === personId);
    const existingCustomer = customersList.find(c => c.person_id === personId);

    const $btnToPartner = $('#btnPersonToPartner').off('click');
    if (existingPartner) {
        $btnToPartner
            .prop('disabled', true)
            .attr('title', '此人員已建立夥伴檔案')
            .removeClass('btn-outline-info')
            .addClass('btn-outline-secondary')
            .html('<i class="fa-solid fa-check me-1"></i>已建夥伴檔案');
    } else if (existingCustomer) {
        $btnToPartner
            .prop('disabled', true)
            .attr('title', '已有客戶檔案，須從「客戶資料」頁面簽約轉為夥伴')
            .removeClass('btn-outline-info')
            .addClass('btn-outline-secondary')
            .html('<i class="fa-solid fa-ban me-1"></i>已有客戶檔案（須從客戶頁轉化）');
    } else {
        $btnToPartner
            .prop('disabled', false)
            .removeAttr('title')
            .removeClass('btn-outline-secondary')
            .addClass('btn-outline-info')
            .html('<i class="fa-solid fa-handshake me-1"></i>補建夥伴')
            .on('click', () => navigateFromPerson(`org-partners.html?createFromPersonId=${encodeURIComponent(personId)}`));
    }

    const $btnToCustomer = $('#btnPersonToCustomer').off('click');
    if (existingCustomer) {
        $btnToCustomer
            .prop('disabled', true)
            .attr('title', '此人員已建立客戶檔案')
            .removeClass('btn-outline-success')
            .addClass('btn-outline-secondary')
            .html('<i class="fa-solid fa-check me-1"></i>已建客戶檔案');
    } else if (existingPartner) {
        $btnToCustomer
            .prop('disabled', true)
            .attr('title', '已具備夥伴資格，無法再建立客戶檔案')
            .removeClass('btn-outline-success')
            .addClass('btn-outline-secondary')
            .html('<i class="fa-solid fa-ban me-1"></i>已有夥伴檔案（不可建客戶）');
    } else {
        $btnToCustomer
            .prop('disabled', false)
            .removeAttr('title')
            .removeClass('btn-outline-secondary')
            .addClass('btn-outline-success')
            .html('<i class="fa-solid fa-user-tag me-1"></i>補建客戶')
            .on('click', () => navigateFromPerson(`crm-customers.html?createFromPersonId=${encodeURIComponent(personId)}`));
    }

    $('#btnViewToEdit').off('click').on('click', function () {
        const viewModalEl = document.getElementById('modalPersonView');
        const viewModalInstance = bootstrap.Modal.getInstance(viewModalEl);
        
        if (viewModalInstance) {
            $(viewModalEl).one('hidden.bs.modal', function () {
                openPersonModalForEdit(personId);
            });
            viewModalInstance.hide();
        } else {
            openPersonModalForEdit(personId);
        }
    });

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPersonView')).show();
}

// ============================================================================
// 10. 儲存與記憶體樂觀更新（C/U/D 不呼叫 fetchGoogleSheetsData）
// ============================================================================
async function savePersonRecord() {
    const nameZh = $('#formNameZh').val().trim();
    const nameEn = $('#formNameEn').val().trim();
    const preferredName = $('#formPreferredName').val().trim();

    if (!nameZh && !nameEn && !preferredName) {
        AppToast.warning('「中文姓名」、「英文姓名」、「常用稱呼」請至少填寫一項！');
        $('#tabPerson').tab('show');
        $('#formNameZh').focus();
        return;
    }
    if (!$('#formIdentityType').val()) {
        AppToast.warning('請選擇「身份標籤」！');
        $('#tabPerson').tab('show');
        $('#formIdentityType').focus();
        return;
    }
    if (!$('#formUsageIdentity').val()) {
        AppToast.warning('請選擇「使用身份」！');
        $('#tabPerson').tab('show');
        $('#formUsageIdentity').focus();
        return;
    }
    if (!$('#formGender').val()) {
        AppToast.warning('請選擇「生理性別」！');
        $('#tabPerson').tab('show');
        $('#formGender').focus();
        return;
    }

    const birthdayRaw = $('#formBirthday').val().trim();
    if (birthdayRaw && !/^\d{4}(\/\d{1,2}\/\d{1,2})?$/.test(birthdayRaw)) {
        AppToast.warning('「生日」格式需為西元年 (如 1988) 或年月日 (如 1988/06/15)！');
        $('#tabPerson').tab('show');
        $('#formBirthday').focus();
        return;
    }

    const deceasedDateRaw = $('#formDeceasedDate').val().trim();
    if ($('#formLifeStatus').val() === '身故' && deceasedDateRaw && !/^\d{4}(\/\d{1,2}\/\d{1,2})?$/.test(deceasedDateRaw)) {
        AppToast.warning('「身故日期」格式需為西元年 (如 2020) 或年月日 (如 2020/05/20)！');
        $('#tabPerson').tab('show');
        $('#formDeceasedDate').focus();
        return;
    }

    const mode = $('#formMode').val();
    let personId = $('#formPersonId').val().trim();

    if (mode === 'CREATE') {
        personId = generateNextPersonId();
        $('#formPersonId').val(personId);
    }

    updateDynamicSubTableIds();

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existingPerson = personMasterList.find(p => p.person_id === personId);
    const personCreatedBy = (mode === 'UPDATE' && existingPerson) ? (existingPerson.created_by || currentUser) : currentUser;
    const personCreatedAt = (mode === 'UPDATE' && existingPerson) ? (existingPerson.created_at || nowStr) : nowStr;

    const updatedPerson = {
        person_id: personId,
        name_zh: nameZh,
        name_en: nameEn,
        preferred_name: preferredName,
        display_name: $('#formDisplayName').val().trim(),
        identity_type: $('#formIdentityType').val(),
        usage_identity: $('#formUsageIdentity').val(),
        gender: $('#formGender').val(),
        birthday: AppDate.toSheet($('#formBirthday').val().trim()),
        deceased_date: AppDate.toSheet($('#formDeceasedDate').val().trim()),
        life_status: $('#formLifeStatus').val(),
        marital_status: $('#formMaritalStatus').val(),
        nationality: $('#formNationality').val().trim(),
        ethnicity: $('#formEthnicity').val().trim(),
        hometown: $('#formHometown').val().trim(),
        current_residence: $('#formCurrentResidence').val().trim(),
        phone: $('#formPhone').val().trim(),
        email: $('#formEmail').val().trim(),
        contact_address: $('#formContactAddress').val().trim(),
        met_date: AppDate.toSheet($('#formMetDate').val()),
        met_reason: $('#formMetReason').val().trim(),
        highest_education: $('#formHighestEducation').val(),
        graduated_school: $('#formGraduatedSchool').val().trim(),
        graduation_status: $('#formGraduationStatus').val(),
        occupation_background: $('#formOccupationBackground').val().trim(),
        health_status: $('#formHealthStatus').val(),
        financial_status: $('#formFinancialStatus').val(),
        avatar_url: $('#formAvatarUrl').val().trim(),
        career_education_notes: $('#formCareerEducationNotes').val().trim(),
        health_notes: $('#formHealthNotes').val().trim(),
        financial_notes: $('#formFinancialNotes').val().trim(),
        consumption_notes: $('#formConsumptionNotes').val().trim(),
        notes: $('#formNotes').val().trim(),
        created_by: personCreatedBy,
        created_at: personCreatedAt,
        modified_by: currentUser,
        modified_at: nowStr
    };

    // 收集動態通訊資料
    const newContacts = [];
    const contactRowsForSheet = [];
    $('#formContactsDynamicList .dynamic-contact-row').each(function (idx) {
        const val = $(this).find('.contact-input-value').val().trim();
        if (val) {
            const seq = String(idx + 1).padStart(2, '0');
            const contactId = `${personId}-C${seq}`;
            const platform = $(this).find('.contact-input-platform').val();
            const category = $(this).find('.contact-input-category').val();
            const isPrimary = $(this).find('.contact-input-primary').val();
            const notes = $(this).find('.contact-input-notes').val().trim();

            newContacts.push({
                contact_id: contactId, person_id: personId, platform_name: platform,
                category: category, contact_value: val, is_primary: isPrimary, notes: notes
            });

            contactRowsForSheet.push([
                contactId, personId, platform, category, val, isPrimary, notes,
                currentUser, nowStr, currentUser, nowStr
            ]);
        }
    });

    // 收集動態語言資料
    const newLanguages = [];
    const langRowsForSheet = [];
    $('#formLanguagesDynamicList .dynamic-lang-row').each(function (idx) {
        const langName = $(this).find('.lang-input-name').val();
        if (langName) {
            const seq = String(idx + 1).padStart(2, '0');
            const langId = `${personId}-L${seq}`;
            const listening = $(this).find('.lang-input-listening').val();
            const speaking = $(this).find('.lang-input-speaking').val();
            const reading = $(this).find('.lang-input-reading').val();
            const writing = $(this).find('.lang-input-writing').val();
            const notes = $(this).find('.lang-input-notes').val().trim();

            newLanguages.push({
                lang_id: langId, person_id: personId, language_name: langName,
                listening_level: listening, speaking_level: speaking,
                reading_level: reading, writing_level: writing, notes: notes
            });

            langRowsForSheet.push([
                langId, personId, langName, listening, speaking, reading, writing, notes,
                currentUser, nowStr, currentUser, nowStr
            ]);
        }
    });

    // 收集動態家庭關係資料（單筆儲存、雙向皆可直接編輯）
    const savedFamilyRelations = [];
    const familyCreates = [];
    const familyUpdates = [];
    const keptFamilyIds = new Set();
    const allocatedFamilyIds = [];

    $('#formFamilyDynamicList .dynamic-family-row').each(function () {
        const $tr = $(this);
        const selectedOtherId = ($tr.find('.family-input-related-person').val() || '').trim();
        if (selectedOtherId && selectedOtherId !== personId) {
            let relId = ($tr.find('.family-input-id').val() || '').trim();
            const isExisting = Boolean(relId);

            if (!relId) {
                relId = generateNextFamilyRelationId(allocatedFamilyIds);
            }
            allocatedFamilyIds.push(relId);
            keptFamilyIds.add(relId);

            const origPersonId = ($tr.attr('data-orig-person-id') || '').trim();
            const origRelatedId = ($tr.attr('data-orig-related-id') || '').trim();
            let rowPersonId = personId;
            let rowRelatedId = selectedOtherId;

            if (isExisting && origRelatedId === personId && origPersonId) {
                rowPersonId = selectedOtherId;
                rowRelatedId = personId;
            }

            const relType = ($tr.find('.family-input-type').val() || '').trim();
            const headPersonId = ($tr.find('.family-input-head').val() || '').trim();
            const healthDmPersonId = ($tr.find('.family-input-health-dm').val() || '').trim();
            const isCohabiting = $tr.find('.family-input-cohabiting').val() || '';
            const relNotes = ($tr.find('.family-input-notes').val() || '').trim();
            const relCreatedBy = $tr.attr('data-created-by') || currentUser;
            const relCreatedAt = $tr.attr('data-created-at') || nowStr;

            const relObj = {
                relation_id: relId,
                person_id: rowPersonId,
                related_person_id: rowRelatedId,
                relation_type: relType,
                household_head_person_id: headPersonId,
                health_decision_maker_id: healthDmPersonId,
                is_cohabiting: isCohabiting,
                notes: relNotes,
                created_by: relCreatedBy,
                created_at: relCreatedAt,
                modified_by: currentUser,
                modified_at: nowStr
            };
            savedFamilyRelations.push(relObj);

            const rowArr = [
                relId, rowPersonId, rowRelatedId, relType,
                headPersonId, healthDmPersonId, isCohabiting, relNotes,
                relCreatedBy, relCreatedAt, currentUser, nowStr
            ];

            if (isExisting) {
                familyUpdates.push(rowArr);
            } else {
                familyCreates.push(rowArr);
            }
        }
    });

    // 組裝個人主檔 37 欄位陣列（完全對齊 Sheet Schema，notes 放置於 consumption_notes 之後）
    const personRowArray = [
        updatedPerson.person_id, updatedPerson.name_zh, updatedPerson.name_en, updatedPerson.preferred_name,
        updatedPerson.display_name, updatedPerson.identity_type, updatedPerson.usage_identity, updatedPerson.gender,
        updatedPerson.birthday, updatedPerson.deceased_date, updatedPerson.life_status, updatedPerson.marital_status,
        updatedPerson.nationality, updatedPerson.ethnicity, updatedPerson.hometown, updatedPerson.current_residence,
        updatedPerson.phone, updatedPerson.email, updatedPerson.contact_address, updatedPerson.met_date,
        updatedPerson.met_reason, updatedPerson.highest_education, updatedPerson.graduated_school, updatedPerson.graduation_status,
        updatedPerson.occupation_background, updatedPerson.health_status, updatedPerson.financial_status, updatedPerson.avatar_url,
        updatedPerson.career_education_notes, updatedPerson.health_notes, updatedPerson.financial_notes, updatedPerson.consumption_notes,
        updatedPerson.notes,
        personCreatedBy, personCreatedAt, currentUser, nowStr
    ];

    try {
        AppLoading.show('<i class="fa-solid fa-floppy-disk text-primary me-1"></i>正在寫入人員主檔與通訊資料...', '儲存中...');
        const silentOpt = { silent: true };

        // 1. 清理舊有通訊、語言子表，以及在介面上被移除的家庭關係紀錄
        const deletePromises = [];
        personContactsList.filter(c => c.person_id === personId).forEach(c => {
            if (c.contact_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.CONTACTS, c.contact_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(() => {}));
        });
        personLanguagesList.filter(l => l.person_id === personId).forEach(l => {
            if (l.lang_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.LANGUAGES, l.lang_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(() => {}));
        });
        personFamilyRelationsList
            .filter(f => (f.person_id === personId || f.related_person_id === personId) && !keptFamilyIds.has(f.relation_id))
            .forEach(f => {
                if (f.relation_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.FAMILY_RELATIONS, f.relation_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(() => {}));
            });
        if (deletePromises.length > 0) await Promise.all(deletePromises);

        // 2. 寫入個人主檔
        if (mode === 'CREATE') {
            await SheetAdapter.createRow(SHEET_NAMES.PERSONS, personId, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.PERSONS, personId, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt);
        }

        // 3. 批次寫入新通訊、語言與家庭關係子表（既有家庭關係直接 updateRow）
        const subTableWrites = [];
        contactRowsForSheet.forEach(nc => subTableWrites.push(SheetAdapter.createRow(SHEET_NAMES.CONTACTS, nc[0], nc, GAS_DEPLOY_ID.PSN, silentOpt)));
        langRowsForSheet.forEach(nl => subTableWrites.push(SheetAdapter.createRow(SHEET_NAMES.LANGUAGES, nl[0], nl, GAS_DEPLOY_ID.PSN, silentOpt)));
        familyCreates.forEach(nf => subTableWrites.push(SheetAdapter.createRow(SHEET_NAMES.FAMILY_RELATIONS, nf[0], nf, GAS_DEPLOY_ID.PSN, silentOpt)));
        familyUpdates.forEach(uf => subTableWrites.push(SheetAdapter.updateRow(SHEET_NAMES.FAMILY_RELATIONS, uf[0], uf, GAS_DEPLOY_ID.PSN, silentOpt)));
        if (subTableWrites.length > 0) await Promise.all(subTableWrites);

        // 4. 前端記憶體樂觀更新
        const pIdx = personMasterList.findIndex(p => p.person_id === personId);
        if (pIdx >= 0) {
            personMasterList[pIdx] = updatedPerson;
        } else {
            personMasterList.unshift(updatedPerson);
        }

        personContactsList = personContactsList.filter(c => c.person_id !== personId).concat(newContacts);
        personLanguagesList = personLanguagesList.filter(l => l.person_id !== personId).concat(newLanguages);
        personFamilyRelationsList = personFamilyRelationsList
            .filter(f => f.person_id !== personId && f.related_person_id !== personId)
            .concat(savedFamilyRelations);

        bootstrap.Modal.getInstance(document.getElementById('modalPersonEdit'))?.hide();
        renderAllViews();
        AppToast.success(`人員【${EntityResolver.person(updatedPerson, personMasterList, 1)}】檔案已成功儲存！`);
    } catch (err) {
        console.error('儲存人員失敗:', err);
        AppToast.error('儲存失敗: ' + err.message);
    } finally {
        AppLoading.hide();
    }
}

// ============================================================================
// 11. 刪除人員 (同步清理個人主檔、通訊資料、語言評級)
// ============================================================================
async function deletePersonRecord(personId) {
    const person = personMasterList.find(p => p.person_id === personId);
    if (!person) return;

    // ★ 核心修復 Bug 5：外鍵依賴防護
    const hasPartner = partnersList.some(p => p.person_id === personId);
    const hasCustomer = customersList.some(c => c.person_id === personId);

    if (hasPartner || hasCustomer) {
        AppToast.warning('必須先刪除夥伴及客戶主檔！');
        return;
    }

    const dispName = EntityResolver.person(person.person_id, personMasterList, 1);

    AppDialog.confirm(
        `確定要自雲端試算表中移除人員【${dispName} (${personId})】嗎？<br><small class="text-warning">該人員之相關通訊與語言設定將一併清除。</small>`,
        async function () {
            AppLoading.show('<i class="fa-solid fa-spinner fa-spin text-danger me-1"></i>正在刪除人員檔案...', '雲端同步處理');
            try {
                const deletePromises = [];
                const silentOpt = { silent: true };

                // 1. 刪除個人主檔
                deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.PERSONS, personId, GAS_DEPLOY_ID.PSN, silentOpt));

                // 2. 刪除通訊資料子表
                personContactsList.filter(c => c.person_id === personId).forEach(c => {
                    if (c.contact_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.CONTACTS, c.contact_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(() => {}));
                });

                // 3. 刪除使用語言子表
                personLanguagesList.filter(l => l.person_id === personId).forEach(l => {
                    if (l.lang_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.LANGUAGES, l.lang_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(() => {}));
                });

                // 4. 刪除家庭關係子表（包含主動建立與被關聯的紀錄，避免孤兒關聯）
                personFamilyRelationsList.filter(f => f.person_id === personId || f.related_person_id === personId).forEach(f => {
                    if (f.relation_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.FAMILY_RELATIONS, f.relation_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(() => {}));
                });

                await Promise.all(deletePromises);

                // 5. 前端記憶體樂觀清理
                personMasterList = personMasterList.filter(p => p.person_id !== personId);
                personContactsList = personContactsList.filter(c => c.person_id !== personId);
                personLanguagesList = personLanguagesList.filter(l => l.person_id !== personId);
                personFamilyRelationsList = personFamilyRelationsList.filter(f => f.person_id !== personId && f.related_person_id !== personId);

                renderAllViews();
                AppToast.success(`人員【${dispName}】檔案已成功刪除！`);
            } catch (err) {
                console.error('刪除人員失敗:', err);
                AppToast.error('刪除人員失敗: ' + err.message);
            } finally {
                AppLoading.hide();
            }
        },
        {
            title: '確認移除人員檔案',
            confirmText: '確認移除',
            confirmClass: 'btn-danger'
        }
    );
}
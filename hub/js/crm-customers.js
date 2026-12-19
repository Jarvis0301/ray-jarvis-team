/**
 * ============================================================================
 * 榮祥團隊戰術控制台 - 客戶模組戰術中樞 (crm-customers.js)
 * 專為「榮祥團隊（Ray's Team）」量身打造
 * 核心功能：
 * 1. 貫徹自然人 SSOT 原則：客戶主檔 (CRM) 與個人主檔/通訊/語言 (PSN) 雙向原子 CRUD
 * 2. 系統識別碼自動生成防禦：CST-000001 (客戶) 與 PSN-000001 (自然人) 唯讀鎖定
 * 3. 視圖呈現：卡片視圖、客戶總表 DataTable、轉化歷程、9 大多維戰情統計圖表
 * 4. 360° 全景戰術檔案檢視，結構樣式完全比照 org-partners
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與全域狀態 (Constants & State)
// ============================================================================
const SPREADSHEET_ID = {
    CRM: APP_CONFIG.SHEETS.CRM,
    PSN: APP_CONFIG.SHEETS.PSN,
    ORG: APP_CONFIG.SHEETS.ORG
};

const GAS_DEPLOY_ID = {
    CRM: APP_CONFIG.GAS.CRM,
    PSN: APP_CONFIG.GAS.PSN,
    ORG: APP_CONFIG.GAS.ORG
};

const SHEET_NAMES = {
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS,      // 表 501
    CONVERSIONS: APP_CONFIG.SHEET_NAMES.CRM.CONVERSIONS,    // 表 502
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,        // 表 201
    CONTACTS: APP_CONFIG.SHEET_NAMES.PSN.PERSON_CONTACTS,       // 人員通訊
    LANGUAGES: APP_CONFIG.SHEET_NAMES.PSN.PERSON_LANGUAGES,      // 人員語言
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,       // 表 202
    RELATIONS: APP_CONFIG.SHEET_NAMES.ORG.RELATIONS       // 組織血緣閉包表
};

const DEFAULT_AVATARS = {
    '男': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '女': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    '其他': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '未填': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150'
};

// 本地記憶體狀態
let customersList = [];
let conversionsList = [];
let personMasterList = [];
let partnerMasterList = [];
let personContactsList = [];
let personLanguagesList = [];
let orgRelationsList = [];

let dataTableCustomer = null;
let dataTableConversions = null;
let activeViewingCustomerId = null;

// ============================================================================
// 2. 系統生命週期與初始化 (Lifecycle & Init)
// ============================================================================
window.addEventListener('AppReady', async function () {
    if (window.SheetAdapter && GAS_DEPLOY_ID.CRM) {
        SheetAdapter.init(GAS_DEPLOY_ID.CRM);
    }
    populateRegionDropdowns();
    populateNationalityFilter();
    populateNationalityDropdown('中華民國');
    populateEthnicityDropdown('華人');
    bindEvents();
    initDynamicTableDragAndDrop('#formContactsDynamicList', '.dynamic-contact-row');
    initDynamicTableDragAndDrop('#formLanguagesDynamicList', '.dynamic-lang-row');

    // 讀取遠端雲端試算表資料
    await fetchGoogleSheetsData();
});

function bindEvents() {
    // 監聽篩選欄位變更與關鍵字輸入即時重繪視圖（關鍵字輸入 debounce）
    const filterDock = UI.initResponsiveFilterDock();
    let keywordTimer = null;
    $('.form-filter-control').on('change', function () {
        if (this.id === 'filterKeyword') return;
        refreshView();
    });
    $('#filterKeyword').on('input', function () {
        clearTimeout(keywordTimer);
        keywordTimer = setTimeout(() => refreshView(), 180);
    });

    $('#btnResetFilters').on('click', function () {
        $('#filterCustomerType').val('ALL');
        $('#filterPipelineStage').val('ALL');
        $('#filterStatus').val('ALL');
        $('#filterSourceChannel').val('ALL');
        $('#filterAssignedPartner').val('ALL').trigger('change.select2');
        $('#filterGender').val('ALL');
        $('#filterNationality').val('ALL').trigger('change.select2');
        $('#filterCurrentResidence').val('ALL').trigger('change.select2');
        $('#filterIdentityType').val('ALL');
        $('#filterUsageIdentity').val('ALL');
        $('#filterHealthStatus').val('ALL');
        $('#filterFinancialStatus').val('ALL');
        $('#filterKeyword').val('');
        filterDock.refresh();
        refreshView();
    });

    $('#filterAssignedPartner, #filterNationality, #filterCurrentResidence')
        .off('select2:clear')
        .on('select2:clear', function () {
            const $this =$(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#containerTableView' && dataTableCustomer) {
            dataTableCustomer.columns.adjust().draw();
        } else if (target === '#containerConversionsView' && dataTableConversions) {
            dataTableConversions.columns.adjust().draw();
        } else if (target === '#containerChartsView') {
            renderChartsView();
        }
    });

    // 表單性別與預設頭像連動
    $('#formGender').on('change', function () {
        const selectedGender = $(this).val();
        const currentUrl = $('#formAvatarUrl').val().trim();
        if (!currentUrl || Object.values(DEFAULT_AVATARS).includes(currentUrl)) {
            const newAvatar = getDefaultAvatar(selectedGender);
            $('#formPreviewAvatar').attr('src', newAvatar);
        }
    });

    $('#formAvatarUrl').on('input', function () {
        const url = $(this).val().trim();
        const gender = $('#formGender').val() || '男';
        $('#formPreviewAvatar').attr('src', url || getDefaultAvatar(gender));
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

    // 客戶表單送出監聽
    $('#formCustomer').on('submit', submitCustomerForm);

    $('#btnViewToEdit').on('click', function () {
        bootstrap.Modal.getInstance(document.getElementById('modalCustomerView'))?.hide();
        if (activeViewingCustomerId) {
            setTimeout(() => openCustomerModalForEdit(activeViewingCustomerId), 250);
        }
    });
}

// ============================================================================
// 3. 系統主鍵自動生成演算法 (Auto-Generated IDs)
// ============================================================================
function generateNextCustomerId() {
    if (!customersList || customersList.length === 0) return 'CST-000001';
    const seqs = customersList.map(c => {
        const m = (c.customer_id || '').match(/CST-(\d+)$/);
        return m ? parseInt(m[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const nextSeq = (seqs.length > 0 ? Math.max(...seqs) : 0) + 1;
    return `CST-${String(nextSeq).padStart(6, '0')}`;
}

function generateNextPersonId() {
    if (!personMasterList || personMasterList.length === 0) return 'PSN-000001';
    const seqNumbers = personMasterList.map(p => {
        const idStr = String(p.person_id || '').trim();
        const match = idStr.match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `PSN-${String(maxSeq + 1).padStart(6, '0')}`;
}

function generateNextPartnerId() {
    if (!partnerMasterList || partnerMasterList.length === 0) return 'PTN-0001';
    const seqNumbers = partnerMasterList.map(p => {
        const idStr = String(p.partner_id || '').trim();
        const match = idStr.match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `PTN-${String(maxSeq + 1).padStart(4, '0')}`;
}

function calculateRelationAndTeamStatus(partnerId, placementId, sponsorId, nodeNature = '常態夥伴') {
    const CORE_IDS = ['PTN-0001', 'PTN-0002', 'PTN-001', 'PTN-002'];
    if (CORE_IDS.includes(partnerId)) return { relationType: '核心成員', isOurTeam: 'Y' };
    if (nodeNature === '中繼失聯節點' || nodeNature === '虛擬佔位' || nodeNature === '幽靈節點') return { relationType: '中繼層', isOurTeam: 'N' };

    const parentId = placementId || sponsorId;
    let currentId = parentId;
    const visited = new Set();
    while (currentId && !visited.has(currentId)) {
        if (CORE_IDS.includes(currentId)) return { relationType: '下線', isOurTeam: 'Y' };
        visited.add(currentId);
        const parentNode = partnerMasterList.find(p => p.partner_id === currentId || p.member_no === currentId);
        currentId = parentNode ? (parentNode.placement_id || parentNode.sponsor_id) : null;
    }
    return { relationType: '下線', isOurTeam: 'Y' };
}

async function syncOrgRelationsRecord(descendantId, ancestorId, linkType, gapCount, relationLine, currentUser, nowStr) {
    if (!descendantId) return;
    const silentOpt = { silent: true };
    const targetLine = relationLine || '安置排線';

    const getNextAutoIncrementId = () => {
        if (!orgRelationsList || orgRelationsList.length === 0) return 1;
        const validIds = orgRelationsList.map(r => parseInt(String(r.id).replace(/\D/g, ''), 10)).filter(n => !isNaN(n));
        return validIds.length > 0 ? Math.max(...validIds) + 1 : 1;
    };

    // 1. 寫入自體參照 (depth = 0)
    let selfRel = orgRelationsList.find(r => r.ancestor_id === descendantId && r.descendant_id === descendantId && r.relation_line === targetLine);
    if (!selfRel) {
        const selfId = String(getNextAutoIncrementId());
        const selfRow = [selfId, descendantId, descendantId, 0, 'Y', '精確血緣', targetLine, descendantId, currentUser, nowStr, currentUser, nowStr];
        await SheetAdapter.createRow(SHEET_NAMES.RELATIONS, selfId, selfRow, GAS_DEPLOY_ID.ORG, silentOpt);
        orgRelationsList.push({ id: selfId, ancestor_id: descendantId, descendant_id: descendantId, depth: 0, is_depth_exact: 'Y', link_nature: '精確血緣', relation_line: targetLine, path_trace: descendantId });
    }

    if (!ancestorId || ancestorId === 'ROOT' || ancestorId === 'SYSTEM_ROOT' || linkType === '體系頂層') return;

    // 2. 計算直屬間隔
    const numGaps = parseInt(gapCount, 10) || 0;
    let directDepth = 1;
    let isDirectExact = 'Y';
    let directLinkNature = '精確血緣';
    if (linkType === '已知人數斷層' && numGaps > 0) {
        directDepth = numGaps + 1;
        directLinkNature = '已知人數斷層';
    } else if (linkType === '中間未知' || linkType === '未知斷層直連') {
        directDepth = 1;
        isDirectExact = 'N';
        directLinkNature = '未知斷層直連';
    }

    // 3. 繼承安置上線的所有祖先路徑鏈
    const ancestorRows = orgRelationsList.filter(r => r.descendant_id === ancestorId && r.relation_line === targetLine);
    for (const aRow of ancestorRows) {
        const targetId = String(getNextAutoIncrementId());
        const totalDepth = aRow.depth + directDepth;
        const totalExact = (aRow.is_depth_exact === 'Y' && isDirectExact === 'Y') ? 'Y' : 'N';
        const totalNature = (aRow.ancestor_id === ancestorId) ? directLinkNature : aRow.link_nature;
        const trace = `${aRow.path_trace}/${descendantId}`;

        const newRow = [targetId, aRow.ancestor_id, descendantId, totalDepth, totalExact, totalNature, targetLine, trace, currentUser, nowStr, currentUser, nowStr];
        await SheetAdapter.createRow(SHEET_NAMES.RELATIONS, targetId, newRow, GAS_DEPLOY_ID.ORG, silentOpt);
        orgRelationsList.push({ id: targetId, ancestor_id: aRow.ancestor_id, descendant_id: descendantId, depth: totalDepth, is_depth_exact: totalExact, link_nature: totalNature, relation_line: targetLine, path_trace: trace });
    }
}

// ============================================================================
// 4. 下拉選單與輔助工具 (Select2 & Dropdowns)
// ============================================================================
function populateRegionDropdowns() {
    const customRegions = personMasterList.map(p => (p.current_residence || '').trim()).filter(Boolean);
    const standardSet = new Set([
        ...UISelectOptions.geo.DATABASE.TW,
        ...UISelectOptions.geo.DATABASE.MY
    ]);

    // 1. 頂部篩選器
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

    // 2. 表單：現居地與家鄉
    UISelectOptions.geo.populateRegionsDropdown({
        target: '#formCurrentResidence',
        placeholder: '請選擇或輸入居住地...',
        customRegions: customRegions,
        dropdownParent: '#modalCustomerDetail'
    });

    UISelectOptions.geo.populateRegionsDropdown({
        target: '#formHometown',
        placeholder: '請選擇或輸入家鄉...',
        customRegions: customRegions,
        dropdownParent: '#modalCustomerDetail'
    });
}

function populateNationalityDropdown(selectedValue = '中華民國') {
    const defaultNationalities = ['中華民國', '馬來西亞', '新加坡', '中國', '日本', '其他'];
    UISelectOptions.core.render({
        target: '#formNationality',
        data: defaultNationalities,
        placeholder: '請選擇或輸入國籍...',
        selectedValue: selectedValue,
        searchable: true,
        creatable: true,
        grouped: false,
        dropdownParent: '#modalCustomerDetail'
    });
}

function populateEthnicityDropdown(selectedValue = '華人') {
    const defaultEthnicities = ['華人', '馬來人', '印度人', '原住民', '其他'];
    UISelectOptions.core.render({
        target: '#formEthnicity',
        data: defaultEthnicities,
        placeholder: '請選擇或輸入種族...',
        selectedValue: selectedValue,
        searchable: true,
        creatable: true,
        grouped: false,
        dropdownParent: '#modalCustomerDetail'
    });
}

function setSelect2TagVal(selector, val, defaultVal = '') {
    const $el = $(selector);
    const targetVal = (val !== undefined && val !== null && String(val).trim() !== '') ? String(val).trim() : defaultVal;
    if (!targetVal) {
        $el.val('').trigger('change');
        return;
    }
    if ($el.find(`option[value="${targetVal}"]`).length === 0) {
        const newOption = new Option(targetVal, targetVal, true, true);
        $el.append(newOption).trigger('change');
    } else {
        $el.val(targetVal).trigger('change');
    }
}

/**
 * 填充頂部快篩的國籍選單 (含預設國籍與現有名單自訂國籍)
 */
function populateNationalityFilter() {
    const defaultNationalities = ['中華民國', '馬來西亞', '中國', '新加坡', '日本', '其他'];
    const natSet = new Set(defaultNationalities);
    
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
        allowClear: true
    });
}

function populateDynamicSelects() {
    const partnerOptions = [
        { id: 'ALL', name: '全體夥伴' },
        ...partnerMasterList.map(p => ({
            id: p.partner_id,
            name: `${EntityResolver.partner(p.partner_id, partnerMasterList, personMasterList, 1)} [${p.partner_id}]`
        }))
    ];

    UISelectOptions.core.render({
        target: '#filterAssignedPartner',
        data: partnerOptions,
        valueKey: 'id',
        textKey: 'name',
        placeholder: '全體夥伴',
        selectedValue: $('#filterAssignedPartner').val() || 'ALL',
        searchable: true,
        allowClear: true
    });

    // 表單負責夥伴
    UISelectOptions.partner.populate({
        target: '#formAssignedPartnerId',
        partners: partnerMasterList,
        persons: personMasterList,
        displayMode: 2, // 模式 2：姓名 (member no) [partner id]
        placeholder: '(無)',
        searchable: true,
        dropdownParent: '#modalCustomerDetail'
    });

    // 結轉夥伴引薦人
    UISelectOptions.partner.populate({
        target: '#convertSponsorId',
        partners: partnerMasterList,
        persons: personMasterList,
        displayMode: 2, // 模式 2：姓名 (member no) [partner id]
        placeholder: '(無)',
        searchable: true,
        dropdownParent: '#modalCustomerConvert'
    });

    // 轉介推薦人（改用 UISelectOptions 客戶選單）
    UISelectOptions.customer.populate({
        target: '#formSourceReferrerId',
        customers: customersList,
        persons: personMasterList,
        displayMode: 2, // 模式 2：姓名 (member no) [partner id]
        placeholder: '(無)',
        searchable: true,
        dropdownParent: '#modalCustomerDetail'
    });
}

function initDynamicTableDragAndDrop(containerSelector, itemSelector = 'tr') {
    const $container = $(containerSelector);
    let draggingRow = null;

    $container.off('mousedown', '.row-drag-handle').on('mousedown', '.row-drag-handle', function () {
        $(this).closest(itemSelector).attr('draggable', 'true');
    });

    $container.off('mouseup', '.row-drag-handle').on('mouseup', '.row-drag-handle', function () {
        $(this).closest(itemSelector).removeAttr('draggable');
    });

    $container.off('dragstart', itemSelector).on('dragstart', itemSelector, function (e) {
        draggingRow = this;
        $(this).addClass('is-dragging-row');
        e.originalEvent.dataTransfer.effectAllowed = 'move';
        e.originalEvent.dataTransfer.setData('text/plain', '');
    });

    $container.off('dragover', itemSelector).on('dragover', itemSelector, function (e) {
        e.preventDefault();
        e.originalEvent.dataTransfer.dropEffect = 'move';
        const targetRow = this;
        if (targetRow && draggingRow && targetRow !== draggingRow) {
            const rect = targetRow.getBoundingClientRect();
            const isAfter = (e.originalEvent.clientY - rect.top) / (rect.bottom - rect.top) > 0.5;
            $container[0].insertBefore(draggingRow, isAfter ? targetRow.nextSibling : targetRow);
        }
    });

    $container.off('dragend', itemSelector).on('dragend', itemSelector, function () {
        $(this).removeClass('is-dragging-row').removeAttr('draggable');
        draggingRow = null;
    });
}

// ============================================================================
// 5. 雲端資料庫讀取與解析引擎 (Data Fetch & Parse)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');
    try {
        const [custRows, convRows, personRows, partnerRows, contactsRows, langRows, relationsRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CONVERSIONS).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.CONTACTS).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.LANGUAGES).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RELATIONS).catch(err => { console.warn('[crm-customers] 雲端資料讀取失敗:', err); return []; })
        ]);

        if (personRows.length > 0) personMasterList = parsePersonMasterTable(personRows);
        if (partnerRows.length > 0) partnerMasterList = parsePartnerMasterTable(partnerRows);
        if (contactsRows.length > 0) personContactsList = parseContactsTable(contactsRows);
        if (langRows.length > 0) personLanguagesList = parseLanguagesTable(langRows);
        if (custRows.length > 0) customersList = parseCustomersTable(custRows);
        if (convRows.length > 0) conversionsList = parseConversionsTable(convRows);
        if (relationsRows.length > 0) orgRelationsList = parseOrgRelationsTable(relationsRows);

        populateRegionDropdowns();
        populateNationalityFilter();
        populateDynamicSelects();
        refreshView();
        AppToast.success(`成功同步 ${customersList.length} 筆客戶資料！`);

        if (!window._handledCreateFromPersonParam) {
            window._handledCreateFromPersonParam = true;
            const createFromPersonId = new URLSearchParams(window.location.search).get('createFromPersonId');
            if (createFromPersonId) {
                openCustomerModalForCreateFromPerson(createFromPersonId);
            }
        }
    } catch (err) {
        console.error('[CRM] 載入資料庫失敗:', err);
        AppToast.error('讀取雲端資料庫失敗: ' + err.message);
    } finally {
        AppLoading.hide();
    }
}

function parsePersonMasterTable(rows) {
    return rows.map((r, idx) => ({
        person_id: getVal(r, 0, `PSN-${String(idx + 1).padStart(6, '0')}`),
        name_zh: getVal(r, 1, ''),
        name_en: getVal(r, 2, ''),
        preferred_name: getVal(r, 3, ''),
        display_name: getVal(r, 4, ''),
        identity_type: getVal(r, 5, '客戶'),
        usage_identity: getVal(r, 6, '消費者'),
        gender: getVal(r, 7, '未填'),
        birthday: getVal(r, 8, ''),
        deceased_date: getVal(r, 9, ''),
        life_status: getVal(r, 10, '存活'),
        marital_status: getVal(r, 11, ''),
        nationality: getVal(r, 12, '中華民國'),
        ethnicity: getVal(r, 13, '華人'),
        hometown: getVal(r, 14, ''),
        current_residence: getVal(r, 15, ''),
        phone: getVal(r, 16, ''),
        email: getVal(r, 17, ''),
        contact_address: getVal(r, 18, ''),
        met_date: getVal(r, 19, ''),
        met_reason: getVal(r, 20, ''),
        highest_education: getVal(r, 21, ''),
        graduated_school: getVal(r, 22, ''),
        graduation_status: getVal(r, 23, ''),
        occupation_background: getVal(r, 24, ''),
        health_status: getVal(r, 25, '良好'),
        financial_status: getVal(r, 26, '穩定'),
        avatar_url: getVal(r, 27, ''),
        career_education_notes: getVal(r, 28, ''),
        health_notes: getVal(r, 29, ''),
        financial_notes: getVal(r, 30, ''),
        consumption_notes: getVal(r, 31, ''),
        notes: getVal(r, 32, ''), // ★ 索引 32：個人通用備註
        created_by: getVal(r, 33, 'SYSTEM'),
        created_at: getVal(r, 34, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 35, 'SYSTEM'),
        modified_at: getVal(r, 36, '2026-01-01 00:00:00')
    })).filter(p => p.person_id && String(p.person_id).trim() !== '');
}

function parseCustomersTable(rows) {
    return rows.map(r => ({
        customer_id: getVal(r, 0),
        person_id: getVal(r, 1),
        customer_type: getVal(r, 2, '潛在對象'),
        pipeline_stage: getVal(r, 3, '新線索'),
        source_channel: getVal(r, 4, '線上陌開'),
        source_referrer_id: getVal(r, 5, ''),
        assigned_partner_id: getVal(r, 6, ''),
        status: getVal(r, 7, '活躍跟進'),
        first_order_date: getVal(r, 8, ''),
        last_contact_date: getVal(r, 9, ''),
        customer_tags: getVal(r, 10, ''),
        notes: getVal(r, 11, ''),
        created_by: getVal(r, 12, 'SYSTEM'),
        created_at: getVal(r, 13, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 14, 'SYSTEM'),
        modified_at: getVal(r, 15, '2026-01-01 00:00:00')
    })).filter(c => c.customer_id);
}

function parseConversionsTable(rows) {
    return rows.map(r => ({
        conversion_id: getVal(r, 0),
        customer_id: getVal(r, 1),
        converted_partner_id: getVal(r, 2),
        conversion_type: getVal(r, 3, '零售客轉經銷'),
        conversion_date: getVal(r, 4),
        contract_no: getVal(r, 5, ''),
        sponsor_partner_id: getVal(r, 6, ''),
        historical_spend_total: parseFloat(getVal(r, 7, '0')) || 0,
        historical_sv_total: parseInt(getVal(r, 8, '0'), 10) || 0,
        conversion_notes: getVal(r, 9, '')
    })).filter(cv => cv.conversion_id);
}

function parsePartnerMasterTable(rows) {
    return rows.map(r => ({
        partner_id: getVal(r, 0),
        person_id: getVal(r, 1),
        member_no: getVal(r, 2, ''),
        leader_title: getVal(r, 3, ''),
        account_holder_type: getVal(r, 4, '個人經營者'),
        official_account_partner_id: getVal(r, 5, ''),
        operation_mode: getVal(r, 6, '個人經營'),
        spouse_partner_id: getVal(r, 7, ''),
        node_nature: getVal(r, 8, '常態夥伴'),
        sponsor_id: getVal(r, 9, ''),
        placement_id: getVal(r, 10, '')
    })).filter(pt => pt.partner_id);
}

function parseContactsTable(rows) {
    return rows.map((r, idx) => ({
        contact_id: getVal(r, 0, String(idx + 1)),
        person_id: getVal(r, 1, ''),
        platform_name: getVal(r, 2, 'LINE'),
        category: getVal(r, 3, 'ID'),
        contact_value: getVal(r, 4, ''),
        is_primary: getVal(r, 5, 'N'),
        notes: getVal(r, 6, '')
    })).filter(c => c.person_id);
}

function parseLanguagesTable(rows) {
    return rows.map((r, idx) => ({
        lang_id: getVal(r, 0, String(idx + 1)),
        person_id: getVal(r, 1, ''),
        language_name: getVal(r, 2, '中文'),
        listening_level: getVal(r, 3, '普通'),
        speaking_level: getVal(r, 4, '普通'),
        reading_level: getVal(r, 5, '普通'),
        writing_level: getVal(r, 6, '普通'),
        notes: getVal(r, 7, '')
    })).filter(l => l.person_id);
}

function parseOrgRelationsTable(rows) {
    return rows.map((r, idx) => ({
        id: getVal(r, 0, String(idx + 1)),
        ancestor_id: getVal(r, 1, ''),
        descendant_id: getVal(r, 2, ''),
        depth: parseInt(getVal(r, 3, '0'), 10) || 0,
        is_depth_exact: getVal(r, 4, 'Y'),
        link_nature: getVal(r, 5, '精確血緣'),
        relation_line: getVal(r, 6, '安置排線'),
        path_trace: getVal(r, 7, '')
    })).filter(rel => rel.ancestor_id && rel.descendant_id);
}

// ============================================================================
// 6. 共用格式化工具 (Formatters & Utilities)
// ============================================================================
function getPersonMaster(personId) {
    return personMasterList.find(p => p.person_id === personId) || {};
}

function getDefaultAvatar(gender = '男') {
    return DEFAULT_AVATARS[gender] || DEFAULT_AVATARS['男'];
}

function formatEmpty(val, placeholder = '-') {
    if (val === undefined || val === null || String(val).trim() === '' || String(val).trim() === '未填寫' || String(val).trim() === '未設定') {
        return `<span class="text-muted">${escapeHtml(placeholder)}</span>`;
    }
    return escapeHtml(String(val).trim());
}

// ============================================================================
// 7. 複合篩選與畫面重繪 (Filters & Rendering)
// ============================================================================
function getFilteredCustomers() {
    const fResidence = $('#filterCurrentResidence').val();
    const fType = $('#filterCustomerType').val();
    const fIdentity = $('#filterIdentityType').val();
    const fUsage = $('#filterUsageIdentity').val();
    const fHealth = $('#filterHealthStatus').val();
    const fFinancial = $('#filterFinancialStatus').val();
    const fStage = $('#filterPipelineStage').val();
    const fChannel = $('#filterSourceChannel').val();
    const fStatus = $('#filterStatus').val();
    const fPartner = $('#filterAssignedPartner').val();
    const fGender = $('#filterGender').val();
    const fNationality = $('#filterNationality').val();
    const keyword = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return customersList.filter(c => {
        const person = getPersonMaster(c.person_id);

        if (fResidence && fResidence !== 'ALL') {
            const cleanFilter = fResidence.trim().replace(/台/g, '臺').toLowerCase();
            const cleanTarget = (person.current_residence || '').trim().replace(/台/g, '臺').toLowerCase();
            if (!cleanTarget.includes(cleanFilter)) return false;
        }
        if (fType && fType !== 'ALL' && c.customer_type !== fType) return false;
        if (fIdentity && fIdentity !== 'ALL' && person.identity_type !== fIdentity) return false;
        if (fUsage && fUsage !== 'ALL' && person.usage_identity !== fUsage) return false;
        if (fHealth && fHealth !== 'ALL' && person.health_status !== fHealth) return false;
        if (fFinancial && fFinancial !== 'ALL' && person.financial_status !== fFinancial) return false;
        if (fStage && fStage !== 'ALL' && c.pipeline_stage !== fStage) return false;
        if (fChannel && fChannel !== 'ALL' && c.source_channel !== fChannel) return false;
        if (fStatus && fStatus !== 'ALL' && c.status !== fStatus) return false;
        if (fPartner && fPartner !== 'ALL' && c.assigned_partner_id !== fPartner) return false;
        if (fGender && fGender !== 'ALL' && person.gender !== fGender) return false;
        
        if (fNationality && fNationality !== 'ALL') {
            let pNat = (person.nationality || '').trim();
            if (pNat === '台灣' || pNat === 'TW') pNat = '中華民國';
            if (pNat !== fNationality) return false;
        }
        if (keyword) {
            const assignedPartner = c.assigned_partner_id
                ? partnerMasterList.find(pt => pt.partner_id === c.assigned_partner_id)
                : null;
            const assignedPerson = assignedPartner ? getPersonMaster(assignedPartner.person_id) : null;
            const relatedContacts = personContactsList.filter(ct => ct.person_id === c.person_id);
            const relatedLangs = personLanguagesList.filter(l => l.person_id === c.person_id);
            const hay = [
                ...Object.values(c),
                ...Object.values(person || {}),
                ...(assignedPerson ? Object.values(assignedPerson) : []),
                ...relatedContacts.flatMap(ct => Object.values(ct)),
                ...relatedLangs.flatMap(l => Object.values(l))
            ].filter(v => v != null).join(' ').toLowerCase();
            if (!hay.includes(keyword)) return false;
        }

        return true;
    });
}

function refreshView() {
    const filtered = getFilteredCustomers();
    updateHudCounters();
    renderCardsView(filtered);
    reloadCustomerDataTable(filtered);
    reloadConversionsDataTable(conversionsList);
    
    // 若當前在統計圖表頁籤，即時重繪圖表
    if ($('#containerChartsView').hasClass('active')) {
        renderChartsView(filtered);
    }
}

function updateHudCounters() {
    const total = customersList.length;
    const potential = customersList.filter(c => c.customer_type === '潛在對象').length; // ★ 新增
    const retail = customersList.filter(c => c.customer_type === '一般零售').length;
    const vip = customersList.filter(c => c.customer_type === 'VIP顧客').length;
    const seed = customersList.filter(c => c.customer_type === '事業種子').length;
    const converted = customersList.filter(c => c.customer_type === '已轉夥伴').length;

    $('#hudTotalCustomers').text(total.toLocaleString());
    $('#hudPotentialCustomers').text(potential.toLocaleString()); // ★ 新增
    $('#hudRetailCustomers').text(retail.toLocaleString());
    $('#hudVipCustomers').text(vip.toLocaleString());
    $('#hudSeedCustomers').text(seed.toLocaleString());
    $('#hudConvertedCustomers').text(converted.toLocaleString());
}

function renderCardsView(dataList) {
    $('#customerCardsCount').text((dataList ? dataList.length : 0).toLocaleString());
    const $container = $('#customerCardsGrid').empty();
    if (!dataList || dataList.length === 0) {
        $container.html('<div class="col-12 text-center text-muted py-5"><i class="fa-solid fa-user-slash fa-2x mb-2"></i><br>目前條件下無符合之客戶記錄</div>');
        return;
    }

    dataList.forEach(c => {
        const person = getPersonMaster(c.person_id);
        const gender = person.gender || '男';
        const avatarUrl = escapeHtml(person.avatar_url || getDefaultAvatar(gender));
        const dispName = escapeHtml(EntityResolver.customer(c, customersList, personMasterList, 1) || '（未具名客戶）');
        const safeCustomerId = escapeHtml(c.customer_id);
        const partnerNameOnly = escapeHtml(EntityResolver.partner(c.assigned_partner_id, partnerMasterList, personMasterList, 1));
        const borderClass = c.customer_type === '事業種子' ? 'is-seed' : (c.customer_type === 'VIP顧客' ? 'is-vip' : (c.customer_type === '已轉夥伴' ? 'is-converted' : ''));
        const tagsHtml = (c.customer_tags || '').split(',').filter(Boolean).map(t => `<span class="badge badge-secondary-subtle">${escapeHtml(t.trim())}</span>`).join(' ');

        const nationalityDisplay = (person.nationality && person.nationality.trim()) ? escapeHtml(person.nationality.trim()) : '中華民國';
        const ethnicityDisplay = (person.ethnicity && person.ethnicity.trim()) ? escapeHtml(person.ethnicity.trim()) : '華人';
        const nationalityEthnicityHtml = `${nationalityDisplay} ‧ ${ethnicityDisplay}`;
        const ageStr = AppDate.toAgeDisplay(person.birthday, person.deceased_date, '');
        const genderDisplay = (person.gender && person.gender !== '未填') ? escapeHtml(person.gender) : '<span class="text-muted">未填性別</span>';
        const ageDisplay = ageStr ? escapeHtml(ageStr) : '<span class="text-muted">未填年齡</span>';
        const residenceDisplay = (person.current_residence && person.current_residence.trim()) ? escapeHtml(person.current_residence.trim()) : '<span class="text-muted">未填現居地</span>';
        const genderAgeResidenceHtml = `${genderDisplay} ‧ ${ageDisplay} ‧ ${residenceDisplay}`;

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="customer-card ${borderClass}">
                    <div>
                        <div class="d-flex justify-content-between align-items-start mb-3">
                            <div class="d-flex align-items-center gap-3">
                                <div class="partner-avatar-wrap" style="width: 48px; height: 48px;">
                                    <img src="${avatarUrl}" class="rounded-circle border border-primary border-opacity-50" width="48" height="48" alt="${dispName}" onerror="this.src='${getDefaultAvatar(gender)}'">
                                </div>
                                <div>
                                    <div class="d-flex align-items-center gap-2">
                                        <h6 class="mb-0 fw-bold text-white fs-5">${dispName}</h6>
                                        ${UIBadges.customer.type(c.customer_type)}
                                    </div>
                                </div>
                            </div>
                            <div class="btn-group btn-group-sm">
                                <button type="button" class="btn btn-outline-info py-1 px-2" onclick="openCustomerModalForView('${safeCustomerId}')" title="查看 360° 檔案"><i class="fa-solid fa-magnifying-glass"></i></button>
                                <button type="button" class="btn btn-outline-secondary py-1 px-2" onclick="openCustomerModalForEdit('${safeCustomerId}')" title="編輯"><i class="fa-solid fa-pen-to-square"></i></button>
                                <button type="button" class="btn btn-outline-danger py-1 px-2" onclick="deleteCustomerRecord('${safeCustomerId}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>

                        <div class="card-incard p-2 mb-3">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-filter text-warning me-1"></i>轉化階段 / 運作狀態</span>
                                <div class="d-flex align-items-center gap-1">
                                    ${UIBadges.customer.pipelineStage(c.pipeline_stage)}
                                    ${UIBadges.customer.status(c.status)}
                                </div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-user-tie text-info me-1"></i>負責夥伴</span>
                                ${partnerNameOnly}
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-flag text-success me-1"></i>國籍 / 種族</span>
                                <div class="text-end text-light">${nationalityEthnicityHtml}</div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-id-card-clip text-primary me-1"></i>性別 / 年齡 / 現居地</span>
                                <div class="text-end text-light">${genderAgeResidenceHtml}</div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center">
                                <span class="text-secondary"><i class="fa-solid fa-user-tag text-accent me-1"></i>身份 / 使用身份</span>
                                <div class="d-flex align-items-center gap-1">
                                    ${UIBadges.person.identityType(person.identity_type)}
                                    ${UIBadges.person.usageIdentity(person.usage_identity)}
                                </div>
                            </div>
                        </div>

                        <div class="mb-2 d-flex flex-wrap gap-1">
                            ${tagsHtml || '<span class="text-muted small">無標籤</span>'}
                        </div>

                        <p class="text-secondary small text-truncate-2 mb-0" style="font-size: 0.8rem; min-height: 2.4em;">
                            ${escapeHtml(c.notes || '暫無綜合溝通備忘')}
                        </p>
                    </div>

                    <div class="pt-2 mt-2 border-top border-secondary border-opacity-15 d-flex justify-content-between align-items-center">
                        <span class="text-muted small"><i class="fa-solid fa-clock me-1"></i>最近關懷：${AppDate.toDisplay(c.last_contact_date, '無')}</span>
                    </div>
                </div>
            </div>
        `;
        $container.append(cardHtml);
    });
}

function formatCustomerTableRow(c) {
    const person = getPersonMaster(c.person_id);
    const gender = person.gender || '男';
    const avatarUrl = escapeHtml(person.avatar_url || getDefaultAvatar(gender));
    const dispName = escapeHtml(EntityResolver.customer(c, customersList, personMasterList, 1) || '未具名');
    const safeCustomerId = escapeHtml(c.customer_id);
    const partnerName = escapeHtml(EntityResolver.partner(c.assigned_partner_id, partnerMasterList, personMasterList, 1));
    const referrerDisplay = escapeHtml(EntityResolver.customer(c.source_referrer_id, customersList, personMasterList, 1));

    return {
        customer_info: `
            <div class="d-flex align-items-center gap-2">
                <img src="${avatarUrl}" class="rounded-circle border border-primary border-opacity-50 flex-shrink-0" width="32" height="32" onerror="this.src='${getDefaultAvatar(gender)}'">
                <div class="overflow-hidden">
                    <strong class="text-white text-truncate">${dispName}</strong>
                </div>
            </div>
        `,
        customer_type: UIBadges.customer.type(c.customer_type),
        pipeline_stage: UIBadges.customer.pipelineStage(c.pipeline_stage),
        source_channel: `<span>${escapeHtml(c.source_channel || '-')}</span>`,
        referrer: `<span>${referrerDisplay}</span>`,
        assigned_partner: `<span class="text-info fw-bold">${partnerName}</span>`,
        residence: `${escapeHtml(person.current_residence || '-')}`,
        status: UIBadges.customer.status(c.status),
        first_order_date: `${escapeHtml(AppDate.toDisplay(c.first_order_date, '-'))}`,
        last_contact_date: `${escapeHtml(AppDate.toDisplay(c.last_contact_date, '-'))}`,
        tags: `<span class="small">${escapeHtml(c.customer_tags || '-')}</span>`,
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button type="button" class="btn btn-sm btn-outline-info py-1 px-2" onclick="openCustomerModalForView('${safeCustomerId}')" title="查看 360° 檔案"><i class="fa-solid fa-magnifying-glass"></i></button>
                <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openCustomerModalForEdit('${safeCustomerId}')" title="編輯"><i class="fa-solid fa-pen-to-square"></i></button>
                <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deleteCustomerRecord('${safeCustomerId}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    };
}

function reloadCustomerDataTable(dataList) {
    const formatted = dataList.map(c => formatCustomerTableRow(c));

    if (dataTableCustomer) {
        dataTableCustomer.clear().rows.add(formatted).draw();
    } else {
        dataTableCustomer = $('#tableCustomer').DataTable({
            data: formatted,
            columns: [
                { data: 'customer_info' },
                { data: 'customer_type', className: 'text-center' },
                { data: 'pipeline_stage', className: 'text-center' },
                { data: 'source_channel' },
                { data: 'referrer' },
                { data: 'assigned_partner' },
                { data: 'residence' },
                { data: 'status', className: 'text-center' },
                { data: 'first_order_date', className: 'text-center' },
                { data: 'last_contact_date', className: 'text-center' },
                { data: 'tags' },
                { data: 'actions', className: 'text-end', orderable: false }
            ]
        });
    }
}

function formatConversionTableRow(cv) {
    const spend = parseFloat(cv.historical_spend_total) || 0;
    const sv = parseInt(cv.historical_sv_total, 10) || 0;
    const customer = customersList.find(c => c.customer_id === cv.customer_id);
    const person = customer ? getPersonMaster(customer.person_id) : {};
    const customerName = EntityResolver.customer(cv.customer_id, customersList, personMasterList, 1);
    const sponsorNameOnly = EntityResolver.partner(cv.sponsor_partner_id, partnerMasterList, personMasterList, 1);

    return {
        customer_name: `<strong class="text-white">${escapeHtml(customerName)}</strong>`,
        customer_id: `<span class="text-key">${escapeHtml(cv.customer_id)}</span>`,
        partner_id: `<span class="text-key">${escapeHtml(cv.converted_partner_id)}</span>`,
        conversion_type: `<span>${escapeHtml(cv.conversion_type)}</span>`,
        conversion_date: `<span>${escapeHtml(AppDate.toDisplay(cv.conversion_date, '-'))}</span>`,
        contract_no: `<span class="text-primary-emphasis text-key-monospace-transparent">${escapeHtml(cv.contract_no || '-')}</span>`,
        sponsor: `<span class="text-info fw-bold">${escapeHtml(sponsorNameOnly)}</span>`,
        spend: `<span class="text-price-total">NT$ ${spend.toLocaleString()}</span>`,
        sv: `<span class="text-sv-total">${sv.toLocaleString()} SV</span>`,
        notes: `<div class="small cell-wrap">${escapeHtml(cv.conversion_notes || '-')}</div>`
    };
}

function reloadConversionsDataTable(conversionsList) {
    const formatted = conversionsList.map(cv => formatConversionTableRow(cv));

    if (dataTableConversions) {
        dataTableConversions.clear().rows.add(formatted).draw();
    } else {
        dataTableConversions = $('#tableConversions').DataTable({
            data: formatted,
            autoWidth: false,
            columns: [
                { data: 'customer_name', width: '120px' },
                { data: 'customer_id', width: '110px' },
                { data: 'partner_id', width: '110px' },
                { data: 'conversion_type', className: 'text-center', width: '100px' },
                { data: 'conversion_date', className: 'text-center', width: '110px' },
                { data: 'contract_no', width: '125px' },
                { data: 'sponsor', width: '110px' },
                { data: 'spend', className: 'text-end text-price-total', width: '115px' },
                { data: 'sv', className: 'text-end text-sv-total', width: '100px' },
                { data: 'notes', width: '220px' }
            ]
        });
    }
}

// ============================================================================
// 8. 動態子表控制器 (Dynamic Tables: 通訊與語言)
// ============================================================================
function addContactTableRow(contact = {}) {
    const $container = $('#formContactsDynamicList');
    const categories = ['ID', '顯示名稱', '連結'];
    const currentPlatform = contact.platform_name || 'LINE';
    const categoryOptions = categories.map(c => `<option value="${c}" ${c === (contact.category || 'ID') ? 'selected' : ''}>${c}</option>`).join('');

    const $card = $(`
        <div class="dynamic-contact-row p-3 rounded-3 bg-black bg-opacity-25 border border-secondary border-opacity-25">
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom border-secondary border-opacity-15">
                <div class="d-flex align-items-center gap-2">
                    <span class="row-drag-handle text-secondary px-1" style="cursor: grab;" title="拖曳排序"><i class="fa-solid fa-grip-vertical"></i></span>
                    <span class="badge badge-outline-secondary-subtle">${contact.contact_id || '通訊管道'}</span>
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 table-dynamic-action-btn" title="刪除">
                    <i class="fa-solid fa-trash-can me-1"></i>移除
                </button>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-6 col-md-3">
                    <label class="form-label small text-secondary mb-1">平台名稱</label>
                    <select class="form-select form-select-sm contact-input-platform select2-dynamic-platform"></select>
                </div>
                <div class="col-6 col-md-2">
                    <label class="form-label small text-secondary mb-1">分類類別</label>
                    <select class="form-select form-select-sm contact-input-category">${categoryOptions}</select>
                </div>
                <div class="col-12 col-md-5">
                    <label class="form-label small text-secondary mb-1">通訊內容 / 帳號 / 網址</label>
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

    $card.find('.table-dynamic-action-btn').on('click', function () {
        $card.find('select.select2-hidden-accessible').select2('destroy');
        $card.remove();
    });

    $container.append($card);

    UISelectOptions.core.render({
        target: $card.find('.select2-dynamic-platform'),
        data: ['LINE', 'WhatsApp', 'Discord', 'WeChat', 'Facebook', 'Instagram', 'Telegram'],
        placeholder: '平台...',
        selectedValue: currentPlatform,
        searchable: true,
        creatable: true,
        grouped: false,
        dropdownParent: '#modalCustomerDetail'
    });
}

function addLanguageTableRow(lang = {}) {
    const $container = $('#formLanguagesDynamicList');
    const currentLang = lang.language_name || '中文';
    const levels = ['精通', '流利', '普通', '略懂', '不會'];
    const buildLevelOptions = (selectedVal) => levels.map(lv => `<option value="${lv}" ${lv === (selectedVal || '普通') ? 'selected' : ''}>${lv}</option>`).join('');

    const $card = $(`
        <div class="dynamic-lang-row p-3 rounded-3 bg-black bg-opacity-25 border border-secondary border-opacity-25">
            <div class="d-flex justify-content-between align-items-center pb-2 mb-2 border-bottom border-secondary border-opacity-15">
                <div class="d-flex align-items-center gap-2">
                    <span class="row-drag-handle text-secondary px-1" style="cursor: grab;" title="拖曳排序"><i class="fa-solid fa-grip-vertical"></i></span>
                    <span class="badge badge-outline-secondary-subtle">${lang.lang_id || '語言項目'}</span>
                </div>
                <button type="button" class="btn btn-outline-danger btn-sm py-0 px-2 table-dynamic-action-btn" title="刪除">
                    <i class="fa-solid fa-trash-can me-1"></i>移除
                </button>
            </div>
            <div class="row g-2 mb-2">
                <div class="col-12 col-md-4">
                    <label class="form-label small text-secondary mb-1">使用語言</label>
                    <select class="form-select form-select-sm lang-input-name select2-dynamic-lang"></select>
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

    $card.find('.table-dynamic-action-btn').on('click', function () {
        $card.find('select.select2-hidden-accessible').select2('destroy');
        $card.remove();
    });

    $container.append($card);

    UISelectOptions.core.render({
        target: $card.find('.select2-dynamic-lang'),
        data: ['中文', '英文', '馬來文', '台語', '粵語', '客家話', '日文', '韓文', '泰文', '印尼文', '越南文'],
        placeholder: '語言...',
        selectedValue: currentLang,
        searchable: true,
        creatable: true,
        grouped: false,
        dropdownParent: '#modalCustomerDetail'
    });
}

// ============================================================================
// 9. Modal 開啟與資料綁定 (Modals Controller)
// ============================================================================
function openCustomerModalForCreate() {
    populateDynamicSelects();
    populateNationalityDropdown('中華民國');
    populateEthnicityDropdown('華人');

    $('#modalCustomerModalTitle').html('<i class="fa-solid fa-user-plus text-primary me-1"></i>新增客戶');
    $('#btnFormSubmit').show();
    $('#formMode').val('CREATE');
    $('#formCustomer')[0].reset();

    const autoCustomerId = generateNextCustomerId();
    const autoPersonId = generateNextPersonId();

    $('#formCustomerId').val(autoCustomerId).prop('readonly', true);
    $('#formPersonId').val(autoPersonId).prop('readonly', true);

    $('#formIdentityType').val('客戶');
    $('#formUsageIdentity').val('消費者');
    $('#formGender').val('男');
    $('#formAvatarUrl').val('');
    $('#formPreviewAvatar').attr('src', getDefaultAvatar('男'));

    setSelect2TagVal('#formNationality', '中華民國');
    setSelect2TagVal('#formEthnicity', '華人');
    setSelect2TagVal('#formCurrentResidence', '');
    setSelect2TagVal('#formHometown', '');

    $('#formMaritalStatus').val('');
    $('#formLifeStatus').val('存活').trigger('change');
    $('#formDeceasedDate').val('');

    $('#formCustomerType').val('潛在對象');
    $('#formPipelineStage').val('新線索');
    $('#formSourceChannel').val('線上陌開');
    $('#formSourceReferrerId').val('').trigger('change');
    $('#formStatus').val('活躍跟進');
    $('#formAssignedPartnerId').val('').trigger('change');

    $('#formCustomerTags').val('');
    $('#formNotes').val('');
    $('#formCustomerNotes').val('');

    $('#formContactsDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formContactsDynamicList').empty();
    $('#formLanguagesDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formLanguagesDynamicList').empty();

    $('#customerEditTabs button:first').tab('show');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCustomerDetail')).show();
}

function populateCustomerPersonFields(person) {
    $('#formPersonId').val(person.person_id || '').prop('readonly', true);

    $('#formNameZh').val(person.name_zh || '');
    $('#formNameEn').val(person.name_en || '');
    $('#formPreferredName').val(person.preferred_name || '');
    $('#formDisplayName').val(person.display_name || '');
    $('#formIdentityType').val(person.identity_type || '客戶');
    $('#formUsageIdentity').val(person.usage_identity || '消費者');
    $('#formGender').val(person.gender || '男');

    $('#formBirthday').val(AppDate.toDisplay(person.birthday, ''));

    let natVal = person.nationality || '中華民國';
    if (natVal === '台灣' || natVal === 'TW') natVal = '中華民國';
    populateNationalityDropdown(natVal);
    populateEthnicityDropdown(person.ethnicity || '華人');

    setSelect2TagVal('#formNationality', natVal);
    setSelect2TagVal('#formEthnicity', person.ethnicity || '華人');
    setSelect2TagVal('#formCurrentResidence', person.current_residence || '');
    setSelect2TagVal('#formHometown', person.hometown || '');

    $('#formMaritalStatus').val(person.marital_status || '');
    $('#formLifeStatus').val(person.life_status || '存活').trigger('change');
    $('#formDeceasedDate').val(AppDate.toDisplay(person.deceased_date, ''));

    $('#formHealthStatus').val(person.health_status || '良好');
    $('#formFinancialStatus').val(person.financial_status || '穩定');
    $('#formContactAddress').val(person.contact_address || '');
    $('#formMetDate').val(AppDate.toInput(person.met_date));
    $('#formMetReason').val(person.met_reason || '');

    const gender = person.gender || '男';
    const avatar = person.avatar_url || '';
    $('#formAvatarUrl').val(avatar);
    $('#formPreviewAvatar').attr('src', avatar || getDefaultAvatar(gender));

    $('#formPhone').val(person.phone || '');
    $('#formEmail').val(person.email || '');
    $('#formContactsDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formContactsDynamicList').empty();
    personContactsList.filter(c => c.person_id === person.person_id).forEach(c => addContactTableRow(c));

    $('#formLanguagesDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formLanguagesDynamicList').empty();
    personLanguagesList.filter(l => l.person_id === person.person_id).forEach(l => addLanguageTableRow(l));

    $('#formHighestEducation').val(person.highest_education || '');
    $('#formGraduatedSchool').val(person.graduated_school || '');
    $('#formGraduationStatus').val(person.graduation_status || '');
    $('#formOccupationBackground').val(person.occupation_background || '');
    $('#formCareerEducationNotes').val(person.career_education_notes || '');
    $('#formHealthNotes').val(person.health_notes || '');
    $('#formFinancialNotes').val(person.financial_notes || '');
    $('#formConsumptionNotes').val(person.consumption_notes || '');
    $('#formNotes').val(person.notes || '');
}

function openCustomerModalForCreateFromPerson(personId) {
    const existing = customersList.find(c => c.person_id === personId);
    if (existing) {
        AppToast.warning(`該人員【${personId}】已建立客戶檔案，已為您開啟編輯視窗。`);
        openCustomerModalForEdit(existing.customer_id);
        return;
    }
    const person = personMasterList.find(p => p.person_id === personId);
    if (!person) {
        AppToast.warning(`找不到自然人主檔【${personId}】，請直接新增。`);
        openCustomerModalForCreate();
        return;
    }

    openCustomerModalForCreate();
    populateCustomerPersonFields(person);
    const dispName = EntityResolver.person(person.person_id, personMasterList, 1);
    $('#modalCustomerModalTitle').html(`<i class="fa-solid fa-user-plus text-success me-1"></i>補建客戶檔案 - ${dispName}`);
}

function openCustomerModalForEdit(customerId) {
    const customer = customersList.find(c => c.customer_id === customerId);
    if (!customer) {
        AppToast.warning(`找不到客戶資料：${customerId}`);
        return;
    }
    const person = getPersonMaster(customer.person_id);
    populateDynamicSelects();

    const dispName = EntityResolver.customer(customer, customersList, personMasterList, 1);
    $('#modalCustomerModalTitle').html(`<i class="fa-solid fa-id-card-clip text-primary me-1"></i>編輯客戶 - ${dispName}`);
    $('#btnFormSubmit').show();
    $('#formMode').val('UPDATE');

    populateCustomerPersonFields(person);
    $('#formCustomerId').val(customer.customer_id).prop('readonly', true);
    $('#formPersonId').val(person.person_id || customer.person_id).prop('readonly', true);

    // 客戶主檔
    $('#formCustomerType').val(customer.customer_type || '潛在對象');
    $('#formPipelineStage').val(customer.pipeline_stage || '新線索');
    $('#formSourceChannel').val(customer.source_channel || '線上陌開');
    $('#formSourceReferrerId').val(customer.source_referrer_id || '').trigger('change');
    $('#formAssignedPartnerId').val(customer.assigned_partner_id || '').trigger('change');
    $('#formStatus').val(customer.status || '活躍跟進');
    $('#formFirstOrderDate').val(AppDate.toInput(customer.first_order_date));
    $('#formLastContactDate').val(AppDate.toInput(customer.last_contact_date));
    $('#formCustomerTags').val(customer.customer_tags || '');
    $('#formCustomerNotes').val(customer.notes || '');

    $('#customerEditTabs button:first').tab('show');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCustomerDetail')).show();
}

function openCustomerModalForView(customerId) {
    const customer = customersList.find(c => c.customer_id === customerId);
    if (!customer) return;
    const person = getPersonMaster(customer.person_id);
    const gender = person.gender || '男';
    const avatarUrl = person.avatar_url || getDefaultAvatar(gender);

    activeViewingCustomerId = customerId;
    $('#viewHeaderCustId').text(`[${customer.customer_id} / ${person.person_id || '無個人ID'}]`);
    
    // 預設頭貼與名稱
    $('#viewAvatar').attr('src', avatarUrl);
    $('#viewName').text(EntityResolver.customer(customer, customersList, personMasterList, 1) || '（未具名客戶）');
    $('#viewNameZh').html(formatEmpty(person.name_zh));
    $('#viewNameEn').html(formatEmpty(person.name_en));
    $('#viewNamePref').html(formatEmpty(person.preferred_name));
    $('#viewNameDisplay').html(formatEmpty(person.display_name));

    $('#viewBadgeType').html(UIBadges.customer.type(customer.customer_type));
    $('#viewBadgeStage').html(UIBadges.customer.pipelineStage(customer.pipeline_stage));
    $('#viewBadgeStatus').html(UIBadges.customer.status(customer.status));

    // 左欄：個人主檔 (比照 org-partners)
    $('#viewPersonId').text(person.person_id || customer.person_id);
    $('#viewIdentityUsage').html(`${formatEmpty(person.identity_type, '客戶')} / ${formatEmpty(person.usage_identity, '消費者')}`);
    
    const birthdayDisplay = AppDate.toDisplay(person.birthday, '');
    const age = AppDate.calculateAge(person.birthday, person.deceased_date);
    const ageStr = (age !== null) ? ` (${age} 歲)` : '';
    const bDayText = birthdayDisplay ? `${birthdayDisplay}${ageStr}` : '未填生日';
    $('#viewGenderBirthdayAge').html(`${formatEmpty(gender)} ‧ ${formatEmpty(bDayText)}`);
    $('#viewMaritalStatus').html(formatEmpty(person.marital_status));
    
    if (person.life_status === '身故') {
        const dDate = person.deceased_date ? ` (${AppDate.toDisplay(person.deceased_date)})` : '';
        $('#viewLifeStatus').html(`<span class="badge badge-danger"><i class="fa-solid fa-ribbon me-1"></i>身故</span>${dDate}`);
    } else {
        $('#viewLifeStatus').html('<span class="badge badge-success-subtle"><i class="fa-solid fa-heart me-1"></i>存活</span>');
    }

    $('#viewNationalityEthnicity').html(`${formatEmpty(person.nationality, '中華民國')} ‧ ${formatEmpty(person.ethnicity, '華人')}`);
    const hometownText = person.hometown ? `${person.hometown} → ` : '';
    $('#viewResidenceFull').html(formatEmpty(`${hometownText}${person.current_residence || ''}`, '未設定'));
    $('#viewContactAddress').html(formatEmpty(person.contact_address));
    $('#viewMetDate').html(formatEmpty(AppDate.toDisplay(person.met_date, '')));
    $('#viewMetReason').html(formatEmpty(person.met_reason));
    $('#viewHealthStatus').html(UIBadges.person.healthStatus(person.health_status));
    $('#viewFinancialStatus').html(UIBadges.person.financialStatus(person.financial_status));

    // 右欄：客戶資訊 (替換葡眾組織)
    $('#viewCustomerId').text(customer.customer_id);
    $('#viewInfoCustomerType').html(UIBadges.customer.type(customer.customer_type));
    $('#viewInfoPipelineStage').html(UIBadges.customer.pipelineStage(customer.pipeline_stage));
    $('#viewInfoStatus').html(UIBadges.customer.status(customer.status));
    $('#viewSourceChannel').text(customer.source_channel || '-');
    $('#viewReferrerId').text(EntityResolver.customer(customer.source_referrer_id, customersList, personMasterList, 2));
    $('#viewAssignedPartner').text(EntityResolver.partner(customer.assigned_partner_id, partnerMasterList, personMasterList, 2));
    $('#viewFirstOrder').text(AppDate.toDisplay(customer.first_order_date, '-'));
    $('#viewLastContact').text(AppDate.toDisplay(customer.last_contact_date, '-'));

    // 通訊與社群管道 (比照 org-partners)
    $('#viewPhone').html(person.phone ? `<a href="tel:${escapeHtml(person.phone)}" class="text-info text-decoration-none">${escapeHtml(person.phone)}</a>` : '<span class="text-muted">未填寫</span>');
    $('#viewEmail').html(person.email ? `<a href="mailto:${escapeHtml(person.email)}" class="text-info text-decoration-none">${escapeHtml(person.email)}</a>` : '<span class="text-muted">未填寫</span>');

    const $contactsWrap = $('#viewContactsListWrap').empty();
    const contacts = personContactsList.filter(c => c.person_id === person.person_id);
    if (contacts.length > 0) {
        contacts.forEach(c => {
            const isPrimary = c.is_primary === 'Y' ? '<span class="badge badge-success-subtle ms-1" style="font-size: 0.65rem;">主要</span>' : '';
            const safeVal = escapeHtml(c.contact_value);
            const isSafeHttp = /^https?:\/\//i.test(String(c.contact_value || '').trim());
            const valHtml = isSafeHttp
                ? `<a href="${safeVal}" target="_blank" rel="noopener noreferrer" class="text-info text-decoration-none text-truncate" style="max-width: 140px;">${safeVal}</a>`
                : `<span class="text-white">${safeVal}</span>`;

            $contactsWrap.append(`
                <div class="d-flex justify-content-between align-items-center py-1 border-bottom border-secondary border-opacity-10">
                    <span class="text-secondary"><i class="fa-solid fa-tag text-primary me-1"></i>${escapeHtml(c.platform_name)} (${escapeHtml(c.category)})${isPrimary}</span>
                    <div class="text-end">
                        ${valHtml}
                        ${c.notes ? `<div class="text-muted" style="font-size: 0.72rem;">${escapeHtml(c.notes)}</div>` : ''}
                    </div>
                </div>
            `);
        });
    } else {
        $contactsWrap.append('<span class="text-muted small">暫無其他社群通訊管道</span>');
    }

    // 語言溝通列表 (比照 org-partners)
    const langs = personLanguagesList.filter(l => l.person_id === person.person_id);
    UI.renderLanguageList('#viewLanguagesListWrap', langs, '暫無語言評級紀錄');

    // 學經歷背景 (比照 org-partners)
    const educationHtml = `${formatEmpty(person.graduated_school, '未填寫')} / ${formatEmpty(person.highest_education, '未填寫')} / ${UIBadges.person.graduationStatus(person.graduation_status)}`;
    $('#viewEducation').html(educationHtml);
    $('#viewOccupation').html(formatEmpty(person.occupation_background, '未填寫'));

    // 客群標籤 (替換專長標籤)
    const $tags = $('#viewTagsContainer').empty();
    if (customer.customer_tags && customer.customer_tags.trim()) {
        customer.customer_tags.split(',').forEach(t => $tags.append(`<span class="badge badge-primary-subtle mx-1">${escapeHtml(t.trim())}</span>`));
    } else {
        $tags.html('<span class="text-muted small">未設定客群標籤</span>');
    }

    // 備忘區塊 (比照 org-partners，替換客戶備註)
    $('#viewCareerEducationNotes').html(formatEmpty(person.career_education_notes, '暫無學經歷備註。'));
    $('#viewHealthNotes').html(formatEmpty(person.health_notes, '暫無健康備註。'));
    $('#viewFinancialNotes').html(formatEmpty(person.financial_notes, '暫無財務備註。'));
    $('#viewConsumptionNotes').html(formatEmpty(person.consumption_notes, '暫無消費備註。'));
    $('#viewNotes').html(formatEmpty(person.notes, '暫無個人備註。'));
    $('#viewCustomerNotes').html(formatEmpty(customer.notes, '暫無客戶備註。'));

    if (customer.customer_type === '已轉夥伴') {
        $('#btnTriggerConvert').prop('disabled', true).html('<i class="fa-solid fa-check me-1"></i>此客戶已轉化為直銷夥伴');
    } else {
        $('#btnTriggerConvert').prop('disabled', false).html('<i class="fa-solid fa-handshake me-1"></i>簽約轉為夥伴');
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCustomerView')).show();
}

// ============================================================================
// 10. 資料庫寫入與雙向端點分流 CRUD (Save & Delete)
// ============================================================================
function getFormTrimVal(selector, defaultVal = '') {
    const val = $(selector).val();
    return (val !== undefined && val !== null) ? String(val).trim() : defaultVal;
}

async function submitCustomerForm(e) {
    e.preventDefault();

    // 1. 檢核姓名
    const nameZh = getFormTrimVal('#formNameZh');
    const nameEn = getFormTrimVal('#formNameEn');
    const preferredName = getFormTrimVal('#formPreferredName');

    if (!nameZh && !nameEn && !preferredName) {
        AppToast.warning('「中文姓名」、「英文姓名」、「常用稱呼」請至少填寫一項！');
        $('#tabPerson').tab('show');
        $('#formNameZh').focus();
        return;
    }

    // 2. 檢核客戶主檔
    const custType = getFormTrimVal('#formCustomerType');
    const stage = getFormTrimVal('#formPipelineStage');
    const status = getFormTrimVal('#formStatus');

    if (!custType) {
        AppToast.warning('請選擇「客戶分類」！');
        $('#tabCrm').tab('show');
        return;
    }
    if (!stage) {
        AppToast.warning('請選擇「轉化階段」！');
        $('#tabCrm').tab('show');
        return;
    }
    if (!status) {
        AppToast.warning('請選擇「運作狀態」！');
        $('#tabCrm').tab('show');
        return;
    }

    const birthdayRaw = getFormTrimVal('#formBirthday');
    if (birthdayRaw && !/^\d{4}(\/\d{1,2}\/\d{1,2})?$/.test(birthdayRaw)) {
        AppToast.warning('「生日」格式需為西元年 (如 1988) 或年月日 (如 1988/06/15)！');
        $('#tabPerson').tab('show');
        $('#formBirthday').focus();
        return;
    }

    const deceasedDateRaw = getFormTrimVal('#formDeceasedDate');
    if (getFormTrimVal('#formLifeStatus') === '身故' && deceasedDateRaw && !/^\d{4}(\/\d{1,2}\/\d{1,2})?$/.test(deceasedDateRaw)) {
        AppToast.warning('「身故日期」格式需為西元年 (如 2020) 或年月日 (如 2020/05/20)！');
        $('#tabPerson').tab('show');
        $('#formDeceasedDate').focus();
        return;
    }

    const mode = $('#formMode').val();
    let personId = getFormTrimVal('#formPersonId');
    let customerId = getFormTrimVal('#formCustomerId');

    if (mode === 'CREATE') {
        if (!personId || personMasterList.some(p => p.person_id === personId)) {
            personId = generateNextPersonId();
            $('#formPersonId').val(personId);
        }
        if (!customerId || customersList.some(c => c.customer_id === customerId)) {
            customerId = generateNextCustomerId();
            $('#formCustomerId').val(customerId);
        }
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existingPerson = personMasterList.find(p => p.person_id === personId);
    const existingCustomer = customersList.find(c => c.customer_id === customerId);

    const personCreatedBy = (mode === 'UPDATE' && existingPerson) ? existingPerson.created_by : currentUser;
    const personCreatedAt = (mode === 'UPDATE' && existingPerson) ? existingPerson.created_at : nowStr;
    const customerCreatedBy = (mode === 'UPDATE' && existingCustomer) ? existingCustomer.created_by : currentUser;
    const customerCreatedAt = (mode === 'UPDATE' && existingCustomer) ? existingCustomer.created_at : nowStr;

    // 1. 封裝「個人主檔」資料列 (36 欄位，寫入 PSN)
    const personRowArray = [
        personId,
        nameZh,
        nameEn,
        preferredName,
        getFormTrimVal('#formDisplayName'),
        getFormTrimVal('#formIdentityType', '客戶'),
        getFormTrimVal('#formUsageIdentity', '消費者'),
        getFormTrimVal('#formGender', '未填'),
        AppDate.toSheet(getFormTrimVal('#formBirthday')),
        AppDate.toSheet(getFormTrimVal('#formDeceasedDate')),
        getFormTrimVal('#formLifeStatus', '存活'),
        getFormTrimVal('#formMaritalStatus', ''),
        getFormTrimVal('#formNationality', '中華民國'),
        getFormTrimVal('#formEthnicity', '華人'),
        getFormTrimVal('#formHometown'),
        getFormTrimVal('#formCurrentResidence'),
        getFormTrimVal('#formPhone'),
        getFormTrimVal('#formEmail'),
        getFormTrimVal('#formContactAddress'),
        AppDate.toSheet(getFormTrimVal('#formMetDate')),
        getFormTrimVal('#formMetReason'),
        getFormTrimVal('#formHighestEducation'),
        getFormTrimVal('#formGraduatedSchool'),
        getFormTrimVal('#formGraduationStatus'),
        getFormTrimVal('#formOccupationBackground'),
        getFormTrimVal('#formHealthStatus', '良好'),
        getFormTrimVal('#formFinancialStatus', '穩定'),
        getFormTrimVal('#formAvatarUrl'),
        getFormTrimVal('#formCareerEducationNotes'),
        getFormTrimVal('#formHealthNotes'),
        getFormTrimVal('#formFinancialNotes'),
        getFormTrimVal('#formConsumptionNotes'),
        getFormTrimVal('#formNotes'),
        personCreatedBy,
        personCreatedAt,
        currentUser,
        nowStr
    ];

    // 2. 封裝「客戶主檔」資料列 (16 欄位，寫入 CRM)
    const customerRowArray = [
        customerId,
        personId,
        custType,
        stage,
        getFormTrimVal('#formSourceChannel'),
        getFormTrimVal('#formSourceReferrerId'),
        getFormTrimVal('#formAssignedPartnerId'),
        status,
        AppDate.toSheet(getFormTrimVal('#formFirstOrderDate')),
        AppDate.toSheet(getFormTrimVal('#formLastContactDate')),
        getFormTrimVal('#formCustomerTags'),
        getFormTrimVal('#formCustomerNotes'),
        customerCreatedBy,
        customerCreatedAt,
        currentUser,
        nowStr
    ];

    // 3. 收集動態通訊資料
    const contactRows = [];
    const newContactsObjects = [];
    $('#formContactsDynamicList .dynamic-contact-row').each(function (idx) {
        const val = $(this).find('.contact-input-value').val().trim();
        if (val) {
            const seq = String(idx + 1).padStart(2, '0');
            const contactId = `${personId}-C${seq}`;
            const platform = $(this).find('.contact-input-platform').val();
            const category = $(this).find('.contact-input-category').val();
            const isPrimary = $(this).find('.contact-input-primary').val();
            const notes = $(this).find('.contact-input-notes').val().trim();

            contactRows.push([
                contactId, personId, platform, category, val, isPrimary, notes,
                currentUser, nowStr, currentUser, nowStr
            ]);
            newContactsObjects.push({
                contact_id: contactId, person_id: personId, platform_name: platform,
                category: category, contact_value: val, is_primary: isPrimary, notes: notes
            });
        }
    });

    // 4. 收集動態語言資料
    const languageRows = [];
    const newLanguagesObjects = [];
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

            languageRows.push([
                langId, personId, langName, listening, speaking, reading, writing, notes,
                currentUser, nowStr, currentUser, nowStr
            ]);
            newLanguagesObjects.push({
                lang_id: langId, person_id: personId, language_name: langName,
                listening_level: listening, speaking_level: speaking,
                reading_level: reading, writing_level: writing, notes: notes
            });
        }
    });

    const $btn =$('#btnFormSubmit').prop('disabled', true);
    const silentOpt = { silent: true };
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-up text-primary me-1"></i>正在同步自然人主檔與客戶資料庫...', '資料寫入中');

    try {
        const deletePromises = [];
        personContactsList.filter(c => c.person_id === personId).forEach(c => {
            if (c.contact_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.CONTACTS, c.contact_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(err => { console.warn('[crm-customers] 雲端同步異常:', err); }));
        });
        personLanguagesList.filter(l => l.person_id === personId).forEach(l => {
            if (l.lang_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.LANGUAGES, l.lang_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(err => { console.warn('[crm-customers] 雲端同步異常:', err); }));
        });
        if (deletePromises.length > 0) await Promise.all(deletePromises);

        const writePromises = [];
        const personExists = personMasterList.some(p => p.person_id === personId);
        if (personExists) {
            writePromises.push(SheetAdapter.updateRow(SHEET_NAMES.PERSONS, personId, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt));
        } else {
            writePromises.push(SheetAdapter.createRow(SHEET_NAMES.PERSONS, personId, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt));
        }
        if (mode === 'CREATE') {
            writePromises.push(SheetAdapter.createRow(SHEET_NAMES.CUSTOMERS, customerId, customerRowArray, GAS_DEPLOY_ID.CRM, silentOpt));
        } else {
            writePromises.push(SheetAdapter.updateRow(SHEET_NAMES.CUSTOMERS, customerId, customerRowArray, GAS_DEPLOY_ID.CRM, silentOpt));
        }

        contactRows.forEach(nc => writePromises.push(SheetAdapter.createRow(SHEET_NAMES.CONTACTS, nc[0], nc, GAS_DEPLOY_ID.PSN, silentOpt)));
        languageRows.forEach(nl => writePromises.push(SheetAdapter.createRow(SHEET_NAMES.LANGUAGES, nl[0], nl, GAS_DEPLOY_ID.PSN, silentOpt)));

        await Promise.all(writePromises);

        const patchedPerson = parsePersonMasterTable([personRowArray])[0];
        const pIdx = personMasterList.findIndex(p => p.person_id === personId);
        if (pIdx >= 0) personMasterList[pIdx] = patchedPerson; else personMasterList.push(patchedPerson);

        const patchedCustomer = parseCustomersTable([customerRowArray])[0];
        const cIdx = customersList.findIndex(c => c.customer_id === customerId);
        if (cIdx >= 0) customersList[cIdx] = patchedCustomer; else customersList.unshift(patchedCustomer);

        personContactsList = personContactsList.filter(c => c.person_id !== personId).concat(newContactsObjects);
        personLanguagesList = personLanguagesList.filter(l => l.person_id !== personId).concat(newLanguagesObjects);

        AppLoading.hide();
        bootstrap.Modal.getInstance(document.getElementById('modalCustomerDetail'))?.hide();
        populateDynamicSelects();
        refreshView();
        const disp = EntityResolver.person(patchedPerson, personMasterList, 1) || customerId;
        AppToast.success(`客戶【${disp}】與自然人主檔已成功同步儲存！`);
    } catch (err) {
        console.error('[CRM] 寫入失敗:', err);
        AppLoading.hide();
        AppToast.error('寫入試算表失敗: ' + err.message);
    } finally {
        $btn.prop('disabled', false);
    }
}

async function deleteCustomerRecord(customerId) {
    const customer = customersList.find(c => c.customer_id === customerId);
    if (!customer) return;
    const dispName = EntityResolver.customer(customer, customersList, personMasterList, 1);

    AppDialog.confirm(
        `確定要自雲端試算表中移除客戶【${dispName} (${customerId})】嗎？`,
        async function () {
            AppLoading.show('<i class="fa-solid fa-spinner fa-spin text-danger me-1"></i>正在刪除客戶檔案...', '資料庫同步中');
            try {
                const silentOpt = { silent: true };

                // ★ 僅刪除表 501「客戶主檔」，人員模組不刪除
                await SheetAdapter.deleteRow(SHEET_NAMES.CUSTOMERS, customerId, GAS_DEPLOY_ID.CRM, silentOpt);

                // 前端記憶體樂觀更新
                customersList = customersList.filter(c => c.customer_id !== customerId);

                populateDynamicSelects();
                refreshView();
                AppToast.success(`客戶【${dispName}】已順利移除！`);
            } catch (err) {
                console.error('[CRM] 刪除客戶失敗:', err);
                AppToast.error('刪除客戶失敗: ' + err.message);
            } finally {
                AppLoading.hide();
            }
        },
        {
            title: '確認移除客戶檔案',
            confirmText: '確認移除',
            confirmClass: 'btn-danger'
        }
    );
}

// ============================================================================
// 11. 簽約轉化經銷夥伴 (表 502)
// ============================================================================
function openConvertModalFromView() {
    if (!activeViewingCustomerId) return;
    const customer = customersList.find(c => c.customer_id === activeViewingCustomerId);
    if (!customer) return;

    bootstrap.Modal.getInstance(document.getElementById('modalCustomerView'))?.hide();

    // 1. 基本轉化資料
    const convPrefix = `CNV-${customer.customer_id}-`;
    const nextConvId = typeof generateNextSeqId === 'function'
        ? generateNextSeqId(conversionsList.filter(cv => String(cv.conversion_id || '').startsWith(convPrefix)), convPrefix, 'conversion_id', 3)
        : `${convPrefix}001`;
    $('#convertId').val(nextConvId);
    $('#convertCustomerId').val(customer.customer_id);
    $('#convertPartnerId').val(generateNextPartnerId());
    $('#convertType').val('零售客轉經銷');
    $('#convertDate').val(AppDate.now('input'));
    $('#convertContractNo').val('');
    $('#convertSpend').val('0');
    $('#convertSv').val('0');
    $('#convertNotes').val(`由客戶【${customer.customer_id}】正式簽約結轉，啟動事業輔導。`);

    // 2. 夥伴組織排線資料初始化
    $('#convertMemberNo').val('');
    $('#convertCountryCode').val('TW');
    $('#convertLeaderTitle').val('');
    $('#convertCurrentRank').val('會員');
    $('#convertHighestRank').val('會員');
    $('#convertAccountHolderType').val('個人經營者');
    $('#convertOperationMode').val('個人經營');
    $('#convertNodeNature').val('常態夥伴');
    $('#convertUplineLinkType').val('直屬已知');
    $('#convertGapCountContainer').hide();
    $('#convertGapCount').val('');
    $('#convertActivityLevel').val('');
    $('#convertOperatorStatus').val('活躍');
    $('#convertWorkStatus').val('');
    $('#convertMemberStatus').val('有效且領獎金');
    $('#convertJoiningMotive').val('');
    $('#convertRenewalDueDate').val('');
    $('#convertTeamSkills').val('');
    $('#convertTeamNotes').val('');

    // 3. 組織排線 Select2 下拉選單渲染
    const partnerSelects = ['#convertSponsorId', '#convertPlacementId', '#convertKnownMentorId', '#convertSpousePartnerId'];
    partnerSelects.forEach(selId => {
        UISelectOptions.partner.populate({
            target: selId,
            partners: partnerMasterList,
            persons: personMasterList,
            displayMode: 2, // 模式 2：姓名 (member no) [partner id]
            placeholder: '(無)',
            searchable: true,
            dropdownParent: '#modalCustomerConvert'
        });
    });

    // 預設引薦人帶入客戶原本的負責夥伴
    if (customer.assigned_partner_id) {
        $('#convertSponsorId').val(customer.assigned_partner_id).trigger('change');
        $('#convertKnownMentorId').val(customer.assigned_partner_id).trigger('change');
    }

    // 上線模式連動間隔人數
    $('#convertUplineLinkType').off('change.convertUpline').on('change.convertUpline', function () {
        if ($(this).val() === '已知人數斷層') {
            $('#convertGapCountContainer').slideDown(200);
            if (!$('#convertGapCount').val()) $('#convertGapCount').val(1);
        } else {
            $('#convertGapCountContainer').slideUp(200);
            $('#convertGapCount').val('');
        }
    });

    // 自動計算直轄與關係
    const updateConvertCalc = () => {
        const pId = $('#convertPartnerId').val();
        const plcId = $('#convertPlacementId').val();
        const spsId = $('#convertSponsorId').val();
        const nature = $('#convertNodeNature').val();
        const calc = calculateRelationAndTeamStatus(pId, plcId, spsId, nature);
        $('#convertRelationType').val(calc.relationType);
        $('#convertIsOurTeam').val(calc.isOurTeam);
    };

    $('#convertPlacementId, #convertSponsorId, #convertNodeNature').off('change.convertCalc').on('change.convertCalc', updateConvertCalc);
    updateConvertCalc();

    setTimeout(() => {
        bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCustomerConvert')).show();
    }, 250);
}

async function saveCustomerConversion() {
    // 1. AppToast 欄位檢核
    const custId = $('#convertCustomerId').val();
    const newPartnerId = $('#convertPartnerId').val().trim();
    const convDate = $('#convertDate').val();
    const sponsorId = $('#convertSponsorId').val();
    const countryCode = $('#convertCountryCode').val();
    const activityLevel = $('#convertActivityLevel').val();
    const uplineLinkType = $('#convertUplineLinkType').val();
    const gapCount = parseInt($('#convertGapCount').val() || '0', 10);

    if (!newPartnerId) {
        AppToast.warning('轉化夥伴代碼不得為空！');
        $('#convertPartnerId').focus();
        return;
    }
    if (!convDate) {
        AppToast.warning('請選擇「正式簽約/入會日」！');
        $('#convertDate').focus();
        return;
    }
    if (!sponsorId) {
        AppToast.warning('請選擇「實質引薦人」！');
        $('#convertSponsorId').focus();
        return;
    }
    if (!countryCode) {
        AppToast.warning('請選擇「所屬國家市場」！');
        $('#convertCountryCode').focus();
        return;
    }
    if (!activityLevel) {
        AppToast.warning('請選擇「團隊參與度」！');
        $('#convertActivityLevel').focus();
        return;
    }
    if (uplineLinkType === '已知人數斷層' && (!gapCount || gapCount < 1)) {
        AppToast.warning('上線模式為已知人數斷層，請填寫間隔人數（至少 1 人）！');
        $('#convertGapCount').focus();
        return;
    }

    const customer = customersList.find(c => c.customer_id === custId);
    if (!customer) {
        AppToast.error('查無客戶主檔對應資訊！');
        return;
    }
    const person = getPersonMaster(customer.person_id);

    const $btn =$('#btnSubmitConvert').prop('disabled', true);
    AppLoading.show('<i class="fa-solid fa-award text-success me-1"></i>正在平行同步寫入轉化歷程、夥伴主檔與組織關係...', '結轉中...');

    try {
        const currentUser = getCurrentUser();
        const nowStr = AppDate.now('full');
        const silentOpt = { silent: true };

        // 1. 封裝表 502「轉化歷程」資料列 (10 欄位)
        const conversionRecord = {
            conversion_id: $('#convertId').val(),
            customer_id: custId,
            converted_partner_id: newPartnerId,
            conversion_type: $('#convertType').val(),
            conversion_date: AppDate.toSheet(convDate),
            contract_no: $('#convertContractNo').val().trim() || '',
            sponsor_partner_id: sponsorId,
            historical_spend_total: parseFloat($('#convertSpend').val()) || 0,
            historical_sv_total: parseInt($('#convertSv').val(), 10) || 0,
            conversion_notes: $('#convertNotes').val().trim() || ''
        };

        const convRowArray = [
            conversionRecord.conversion_id,
            conversionRecord.customer_id,
            conversionRecord.converted_partner_id,
            conversionRecord.conversion_type,
            conversionRecord.conversion_date,
            conversionRecord.contract_no,
            conversionRecord.sponsor_partner_id,
            conversionRecord.historical_spend_total,
            conversionRecord.historical_sv_total,
            conversionRecord.conversion_notes
        ];

        // 2. 封裝表 501「客戶主檔」更新資料列 (身分更迭為已轉夥伴；待雲端寫入成功後再同步記憶體狀態)
        const custRowArray = [
            customer.customer_id, customer.person_id, '已轉夥伴',
            customer.pipeline_stage, customer.source_channel, customer.source_referrer_id,
            customer.assigned_partner_id, customer.status, customer.first_order_date,
            customer.last_contact_date, customer.customer_tags, customer.notes,
            customer.created_by, customer.created_at, currentUser, nowStr
        ];

        // 3. 封裝表 201「個人主檔」更新資料列 (身分 identity_type 調整為團隊成員；待雲端寫入成功後再同步記憶體狀態)
        const personRowArray = [
            person.person_id,
            person.name_zh || '',
            person.name_en || '',
            person.preferred_name || '',
            person.display_name || '',
            '團隊成員',
            person.usage_identity || '經營者',
            person.gender || '未填',
            AppDate.toSheet(person.birthday),
            AppDate.toSheet(person.deceased_date),
            person.life_status || '存活',
            person.marital_status || '',
            person.nationality || '中華民國',
            person.ethnicity || '華人',
            person.hometown || '',
            person.current_residence || '',
            person.phone || '',
            person.email || '',
            person.contact_address || '',
            AppDate.toSheet(person.met_date),
            person.met_reason || '',
            person.highest_education || '',
            person.graduated_school || '',
            person.graduation_status || '',
            person.occupation_background || '',
            person.health_status || '良好',
            person.financial_status || '穩定',
            person.avatar_url || '',
            person.career_education_notes || '',
            person.health_notes || '',
            person.financial_notes || '',
            person.consumption_notes || '',
            person.notes || '',
            person.created_by || currentUser,
            person.created_at || nowStr,
            currentUser,
            nowStr
        ];

        const plcId = $('#convertPlacementId').val();
        const spsId = sponsorId;
        const nodeNat = $('#convertNodeNature').val();
        const calcRel = calculateRelationAndTeamStatus(newPartnerId, plcId, spsId, nodeNat);

        // 4. 封裝表 202「夥伴主檔」新增資料列 (39 欄位，含團隊備註，職級鎖定會員)
        const partnerRowArray = [
            newPartnerId,
            customer.person_id,
            $('#convertMemberNo').val().trim(),
            $('#convertLeaderTitle').val().trim(),
            $('#convertAccountHolderType').val(),
            newPartnerId, // official_account_partner_id
            $('#convertOperationMode').val(),
            $('#convertSpousePartnerId').val(),
            $('#convertNodeNature').val(),
            sponsorId,
            $('#convertPlacementId').val(),
            $('#convertKnownMentorId').val(),
            uplineLinkType,
            'RANK_01', // current_rank_id 鎖定會員
            'RANK_01', // highest_rank_id 鎖定會員
            0,      // diamond_star_level
            '',     // star_eval_eligible_date
            countryCode,
            calcRel.isOurTeam,      // 改為使用即時計算值
            calcRel.relationType,   // 改為使用即時計算值
            activityLevel,
            $('#convertMemberStatus').val(),
            $('#convertOperatorStatus').val(),
            $('#convertWorkStatus').val(),
            '',     // status_change_reason
            '',     // successor_partner_id
            '',     // surrendered_to_upline_id
            $('#convertJoiningMotive').val(),
            $('#convertTeamSkills').val().trim(),
            $('#convertTeamNotes').val().trim(), // 夥伴主檔：團隊備註 (索引 29)
            AppDate.toSheet(convDate),
            AppDate.toSheet($('#convertRenewalDueDate').val()),
            '',
            '',     // exit_date
            person.avatar_url || '',
            currentUser,
            nowStr,
            currentUser,
            nowStr
        ];

        const ancestorId = $('#convertPlacementId').val() || sponsorId;
        const relationLine = $('#convertRelationLine').val() || '安置排線';

        // 5. 平行寫入五張資料表
        await Promise.all([
            // 寫入表 502 轉化歷程 (CRM)
            SheetAdapter.createRow(SHEET_NAMES.CONVERSIONS, conversionRecord.conversion_id, convRowArray, GAS_DEPLOY_ID.CRM, silentOpt),
            // 更新表 501 客戶主檔 (CRM)
            SheetAdapter.updateRow(SHEET_NAMES.CUSTOMERS, customer.customer_id, custRowArray, GAS_DEPLOY_ID.CRM, silentOpt),
            // 更新表 201 個人主檔 (PSN) 身分欄位
            SheetAdapter.updateRow(SHEET_NAMES.PERSONS, person.person_id, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt),
            // 寫入表 202 夥伴主檔 (ORG)
            SheetAdapter.createRow(SHEET_NAMES.PARTNERS, newPartnerId, partnerRowArray, GAS_DEPLOY_ID.ORG, silentOpt),
            // 寫入組織關係表 (ORG)
            syncOrgRelationsRecord(newPartnerId, ancestorId, uplineLinkType, gapCount, relationLine, currentUser, nowStr)
        ]);

        // 6. 本地記憶體快取更新（確認五表寫入皆成功後才變更本地狀態）
        customer.customer_type = '已轉夥伴';
        customer.modified_by = currentUser;
        customer.modified_at = nowStr;
        person.identity_type = '團隊成員';
        person.modified_by = currentUser;
        person.modified_at = nowStr;
        conversionsList.unshift(conversionRecord);
        partnerMasterList.unshift({
            partner_id: newPartnerId,
            person_id: customer.person_id,
            member_no: $('#convertMemberNo').val().trim(),
            leader_title: $('#convertLeaderTitle').val().trim(),
            account_holder_type: $('#convertAccountHolderType').val(),
            official_account_partner_id: newPartnerId,
            operation_mode: $('#convertOperationMode').val(),
            spouse_partner_id: $('#convertSpousePartnerId').val(),
            node_nature: nodeNat,
            sponsor_id: sponsorId,
            placement_id: plcId
        });

        AppLoading.hide();
        bootstrap.Modal.getInstance(document.getElementById('modalCustomerConvert')).hide();
        refreshView();
        const dispCustName = EntityResolver.customer(customer, customersList, personMasterList, 1);
        AppToast.success(`客戶【${dispCustName}】已順利簽約並成功建立夥伴主檔【${newPartnerId}】與組織血緣關係！`);
    } catch (err) {
        console.error('[CRM] 轉化寫入失敗:', err);
        AppLoading.hide();
        AppToast.error('轉化寫入失敗: ' + err.message);
    } finally {
        $btn.prop('disabled', false);
    }
}

// ============================================================================
// 12. 戰情統計與分析圖表 (語言能力 + 個人畫像 12 圖 + 客戶戰術 14 圖)
// ============================================================================
function populateLanguageFilterDropdown() {
    const $langSelect =$('#selectLangFilter');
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
        changeLanguageAnalysis($(this).val());
    });
}

function changeLanguageAnalysis(selectedLang) {
    const dataset = getFilteredCustomers();
    renderLanguageSectionCharts(selectedLang, dataset);
}

/**
 * 區塊 A：跨國語言能力矩陣圖表（聽、說、讀、寫）
 */
function renderLanguageSectionCharts(targetLang, dataset) {
    UI.renderLanguageCharts(targetLang, dataset, personLanguagesList);
}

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
 * 核心視圖渲染：個人畫像 12 圖 + 客戶營運轉化 14 圖
 */
function renderChartsView(filteredDataset = null) {
    const dataset = filteredDataset || getFilteredCustomers();

    const createCountMap = (key, defaultKeys = []) => {
        const map = {};
        defaultKeys.forEach(k => { map[k] = 0; });
        dataset.forEach(c => {
            const person = getPersonMaster(c.person_id);
            const rawVal = c[key] || person[key];
            const val = (rawVal && String(rawVal).trim() !== '') ? String(rawVal).trim() : '未設定';
            map[val] = (map[val] || 0) + 1;
        });
        return map;
    };

    // 區塊 A：跨國語言能力
    const currentSelectedLang = $('#selectLangFilter').val() || '中文';
    renderLanguageSectionCharts(currentSelectedLang, dataset);

    // ========================================================================
    // 區塊 B：個人主檔畫像指標 (12 張環形甜甜圈圖)
    // ========================================================================
    // 1. 人脈身份
    const idTypeCounts = createCountMap('identity_type', ['客戶', '潛在客戶', '夥伴', '團隊成員', '潛在團隊成員']);
    AppChart.render('chartIdentityTypeSplit', AppChart.createDoughnut({
        labels: Object.keys(idTypeCounts),
        data: Object.values(idTypeCounts),
        colors: ['#10b981', '#64748b', '#8b5cf6', '#3b82f6', '#06b6d4'],
        unit: '人'
    }));

    // 2. 使用身份
    const usageCounts = createCountMap('usage_identity', ['消費者', '經營者']);
    AppChart.render('chartUsageIdentitySplit', AppChart.createDoughnut({
        labels: Object.keys(usageCounts),
        data: Object.values(usageCounts),
        colors: ['#38bdf8', '#a855f7'],
        unit: '人'
    }));

    // 3. 年齡層級分佈
    const ageCategories = ['17歲以下', '18-29歲', '30-39歲', '40-49歲', '50-59歲', '60-69歲', '70-79歲', '80歲以上', '未填寫'];
    const ageCounts = {};
    ageCategories.forEach(c => { ageCounts[c] = 0; });
    dataset.forEach(c => {
        const person = getPersonMaster(c.person_id);
        const age = AppDate.calculateAge(person.birthday, person.deceased_date);
        if (age !== null) {
            if (age <= 17) ageCounts['17歲以下']++;
            else if (age <= 29) ageCounts['18-29歲']++;
            else if (age <= 39) ageCounts['30-39歲']++;
            else if (age <= 49) ageCounts['40-49歲']++;
            else if (age <= 59) ageCounts['50-59歲']++;
            else if (age <= 69) ageCounts['60-69歲']++;
            else if (age <= 79) ageCounts['70-79歲']++;
            else ageCounts['80歲以上']++;
        } else {
            ageCounts['未填寫']++;
        }
    });
    AppChart.render('chartAgeDistribution', AppChart.createDoughnut({
        labels: ageCategories,
        data: ageCategories.map(c => ageCounts[c]),
        unit: '人'
    }));

    // 4. 生理性別
    const genderCounts = createCountMap('gender', ['男', '女', '其他', '未填']);
    AppChart.render('chartGenderSplit', AppChart.createDoughnut({
        labels: Object.keys(genderCounts),
        data: Object.values(genderCounts),
        colors: ['#38bdf8', '#f472b6', '#a78bfa', '#64748b'],
        unit: '人'
    }));

    // 5. 國籍
    const natSummary = createExactCountMap(dataset, c => {
        const person = getPersonMaster(c.person_id);
        let n = (person.nationality || '').trim();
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
    const ethSummary = createExactCountMap(dataset, c => (getPersonMaster(c.person_id).ethnicity || '').trim());
    AppChart.render('chartEthnicitySplit', AppChart.createDoughnut({
        labels: ethSummary.labels,
        data: ethSummary.data,
        colors: ethSummary.colors,
        unit: '人'
    }));

    // 7. 家鄉城市
    const homeSummary = createExactCountMap(dataset, c => (getPersonMaster(c.person_id).hometown || '').trim());
    AppChart.render('chartHometownSplit', AppChart.createDoughnut({
        labels: homeSummary.labels,
        data: homeSummary.data,
        colors: homeSummary.colors,
        unit: '人'
    }));

    // 8. 現居地
    const resSummary = createExactCountMap(dataset, c => (getPersonMaster(c.person_id).current_residence || '').trim());
    AppChart.render('chartResidenceSplit', AppChart.createDoughnut({
        labels: resSummary.labels,
        data: resSummary.data,
        colors: resSummary.colors,
        unit: '人'
    }));

    // 9. 認識年份
    const metYearCounts = {};
    dataset.forEach(c => {
        const person = getPersonMaster(c.person_id);
        const y = (person.met_date && person.met_date.length >= 4) ? AppDate.toYear(person.met_date) + '年' : '未記錄';
        metYearCounts[y] = (metYearCounts[y] || 0) + 1;
    });
    AppChart.render('chartMetYearSplit', AppChart.createDoughnut({
        labels: Object.keys(metYearCounts),
        data: Object.values(metYearCounts),
        unit: '人'
    }));

    // 10. 最高學歷
    const eduCounts = createCountMap('highest_education', ['博士', '碩士', '學士', '副學士', '高中職', '國中', '國小']);
    AppChart.render('chartEducationDistribution', AppChart.createDoughnut({
        labels: Object.keys(eduCounts),
        data: Object.values(eduCounts),
        colors: ['#8b5cf6', '#0284c7', '#38bdf8', '#34d399', '#fbbf24', '#f97316', '#64748b'],
        unit: '人'
    }));

    // 11. 健康狀況
    const healthCategories = ['良好', '亞健康', '慢性體質', '調養中', '罹患疾病', '待了解'];
    const healthCounts = createCountMap('health_status', healthCategories);
    AppChart.render('chartHealthStatusSplit', AppChart.createDoughnut({
        labels: healthCategories,
        data: healthCategories.map(c => healthCounts[c] || 0),
        colors: ['#10b981', '#fbbf24', '#f97316', '#38bdf8', '#ef4444', '#64748b'],
        unit: '人'
    }));

    // 12. 財務狀況
    const finCounts = createCountMap('financial_status', ['寬裕', '穩定', '吃緊', '高負債', '尋找副業']);
    AppChart.render('chartFinancialStatusSplit', AppChart.createDoughnut({
        labels: Object.keys(finCounts),
        data: Object.values(finCounts),
        colors: ['#10b981', '#38bdf8', '#fbbf24', '#ef4444', '#c084fc'],
        unit: '人'
    }));

    // ========================================================================
    // 區塊 C：客戶營運與轉化指標 (14 張圖表)
    // ========================================================================
    // 1. 客戶身分
    const typeCounts = createCountMap('customer_type', ['潛在對象', '一般零售', 'VIP顧客', '事業種子', '已轉夥伴']);
    AppChart.render('chartCustomerTypeSplit', AppChart.createDoughnut({
        labels: Object.keys(typeCounts),
        data: Object.values(typeCounts),
        colors: ['#64748b', '#38bdf8', '#fbbf24', '#f43f5e', '#10b981'],
        unit: '人',
        centerKpi: { label: '建檔客戶總數', value: dataset.length.toLocaleString() }
    }));

    // 2. 轉化漏斗階段
    const stageCounts = createCountMap('pipeline_stage', ['新線索', '需求確認', '試用體驗', '異議排除', '規律自用', '培育暫緩']);
    AppChart.render('chartPipelineStageSplit', AppChart.createDoughnut({
        labels: Object.keys(stageCounts),
        data: Object.values(stageCounts),
        colors: ['#38bdf8', '#818cf8', '#c084fc', '#f59e0b', '#10b981', '#64748b'],
        unit: '人'
    }));

    // 3. 名單運作狀態
    const statusCounts = createCountMap('status', ['活躍跟進', '沉睡列管', '爭議凍結', '封存歸檔']);
    AppChart.render('chartCustomerStatusSplit', AppChart.createDoughnut({
        labels: Object.keys(statusCounts),
        data: Object.values(statusCounts),
        colors: ['#10b981', '#fbbf24', '#f43f5e', '#64748b'],
        unit: '人'
    }));

    // 4. 引流來源渠道
    const channelCounts = createCountMap('source_channel', ['線上陌開', '線下陌開', '社群矩陣', '健康問卷', '親朋好友', '轉介紹', '茶會活動', '其他']);
    AppChart.render('chartSourceChannelSplit', AppChart.createDoughnut({
        labels: Object.keys(channelCounts),
        data: Object.values(channelCounts),
        unit: '人'
    }));

    // 依當前篩選後的客戶集合過濾轉化歷程，使圖表 5/6/7/10/11 與篩選器連動
    const filteredCustomerIds = new Set(dataset.map(c => c.customer_id));
    const filteredConversions = conversionsList.filter(cv => filteredCustomerIds.has(cv.customer_id));

    // 5. 轉化簽約型態佔比
    const convTypeCounts = {};
    filteredConversions.forEach(cv => {
        const t = cv.conversion_type || '零售客轉經銷';
        convTypeCounts[t] = (convTypeCounts[t] || 0) + 1;
    });
    AppChart.render('chartConversionTypeSplit', AppChart.createDoughnut({
        labels: Object.keys(convTypeCounts),
        data: Object.values(convTypeCounts),
        colors: ['#10b981', '#38bdf8', '#f59e0b', '#8b5cf6'],
        unit: '人'
    }));

    // 6. 轉化累計消費金額級距
    const spendTiers = { '0元': 0, '1~1萬': 0, '1萬~3萬': 0, '3萬~5萬': 0, '5萬~10萬': 0, '10萬以上': 0 };
    filteredConversions.forEach(cv => {
        const s = parseFloat(cv.historical_spend_total) || 0;
        if (s === 0) spendTiers['0元']++;
        else if (s <= 10000) spendTiers['1~1萬']++;
        else if (s <= 30000) spendTiers['1萬~3萬']++;
        else if (s <= 50000) spendTiers['3萬~5萬']++;
        else if (s <= 100000) spendTiers['5萬~10萬']++;
        else spendTiers['10萬以上']++;
    });
    AppChart.render('chartConversionSpendTier', AppChart.createDoughnut({
        labels: Object.keys(spendTiers),
        data: Object.values(spendTiers),
        unit: '人'
    }));

    // 7. 轉化貢獻 SV 點數級距
    const svTiers = { '0 SV': 0, '1~1,000': 0, '1,001~5,000': 0, '5,001~10,000': 0, '10,000 SV以上': 0 };
    filteredConversions.forEach(cv => {
        const v = parseInt(cv.historical_sv_total, 10) || 0;
        if (v === 0) svTiers['0 SV']++;
        else if (v <= 1000) svTiers['1~1,000']++;
        else if (v <= 5000) svTiers['1,001~5,000']++;
        else if (v <= 10000) svTiers['5,001~10,000']++;
        else svTiers['10,000 SV以上']++;
    });
    AppChart.render('chartConversionSvTier', AppChart.createDoughnut({
        labels: Object.keys(svTiers),
        data: Object.values(svTiers),
        unit: '人'
    }));

    // 8. 維護負責夥伴名單數 Top 10 (水平長條圖)
    const partnerCounts = {};
    dataset.forEach(c => {
        if (c.assigned_partner_id) {
            const name = EntityResolver.partner(c.assigned_partner_id, partnerMasterList, personMasterList, 1);
            partnerCounts[name] = (partnerCounts[name] || 0) + 1;
        }
    });
    const sortedPartners = Object.entries(partnerCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
    AppChart.render('chartAssignedPartnerTop10', AppChart.createBar({
        labels: sortedPartners.map(x => x[0]),
        data: sortedPartners.map(x => x[1]),
        datasetLabel: '負責客戶數',
        colors: '#8b5cf6',
        isHorizontal: true,
        unit: '人'
    }));

    // 9. 轉介推薦人名單數 Top 10 (水平長條圖)
    const referrerCounts = {};
    dataset.forEach(c => {
        if (c.source_referrer_id) {
            const name = EntityResolver.customer(c.source_referrer_id, customersList, personMasterList, 1);
            referrerCounts[name] = (referrerCounts[name] || 0) + 1;
        }
    });
    const sortedReferrers = Object.entries(referrerCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
    AppChart.render('chartReferrerTop10', AppChart.createBar({
        labels: sortedReferrers.map(x => x[0]),
        data: sortedReferrers.map(x => x[1]),
        datasetLabel: '轉介人數',
        colors: '#10b981',
        isHorizontal: true,
        unit: '人'
    }));

    // 10. 轉化引薦人 Top 10 (水平長條圖)
    const convSponsorCounts = {};
    filteredConversions.forEach(cv => {
        if (cv.sponsor_partner_id) {
            const name = EntityResolver.partner(cv.sponsor_partner_id, partnerMasterList, personMasterList, 1);
            convSponsorCounts[name] = (convSponsorCounts[name] || 0) + 1;
        }
    });
    const sortedSponsors = Object.entries(convSponsorCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
    AppChart.render('chartConversionSponsorTop10', AppChart.createBar({
        labels: sortedSponsors.map(x => x[0]),
        data: sortedSponsors.map(x => x[1]),
        datasetLabel: '轉化夥伴數',
        colors: '#f59e0b',
        isHorizontal: true,
        unit: '人'
    }));

    // 11. 轉化簽約年份趨勢 (硬派折線圖)
    const convYearCounts = {};
    filteredConversions.forEach(cv => {
        if (cv.conversion_date && cv.conversion_date.length >= 4) {
            const y = cv.conversion_date.slice(0, 4);
            convYearCounts[y] = (convYearCounts[y] || 0) + 1;
        }
    });
    const convYears = Object.keys(convYearCounts).length ? Object.keys(convYearCounts).sort() : ['2024', '2025', '2026'];
    AppChart.render('chartConversionYearLine', AppChart.createLine({
        labels: convYears,
        data: convYears.map(k => convYearCounts[k] || 0),
        datasetLabel: '轉化人數',
        color: '#10b981',
        tension: 0,
        fill: false,
        unit: '人',
        yAxisTitle: '簽約人數'
    }));

    // 12. 首單成交年份趨勢歷程 (硬派折線圖)
    const orderYearCounts = {};
    dataset.forEach(c => {
        if (c.first_order_date && c.first_order_date.length >= 4) {
            const y = c.first_order_date.slice(0, 4);
            orderYearCounts[y] = (orderYearCounts[y] || 0) + 1;
        }
    });
    const orderYears = Object.keys(orderYearCounts).length ? Object.keys(orderYearCounts).sort() : ['2024', '2025', '2026'];
    AppChart.render('chartFirstOrderYearLine', AppChart.createLine({
        labels: orderYears,
        data: orderYears.map(k => orderYearCounts[k] || 0),
        datasetLabel: '首單成交人數',
        color: '#38bdf8',
        tension: 0,
        fill: false,
        unit: '人',
        yAxisTitle: '成交人數'
    }));

    // 13. 首單成交月份分佈 (1~12月)
    const firstOrderMonthCounts = {};
    for (let i = 1; i <= 12; i++) { firstOrderMonthCounts[`${i}月`] = 0; }
    dataset.forEach(c => {
        const parsedOrder = AppDate.parse(c.first_order_date);
        if (parsedOrder && parsedOrder.month) {
            const m = parseInt(parsedOrder.month, 10);
            if (m >= 1 && m <= 12) firstOrderMonthCounts[`${m}月`]++;
        }
    });
    AppChart.render('chartFirstOrderMonthBar', AppChart.createBar({
        labels: Object.keys(firstOrderMonthCounts),
        data: Object.values(firstOrderMonthCounts),
        datasetLabel: '首單人數',
        colors: '#38bdf8',
        isHorizontal: false,
        unit: '人'
    }));

    // 14. 最近關懷月份分佈 (1~12月)
    const contactMonthCounts = {};
    for (let i = 1; i <= 12; i++) { contactMonthCounts[`${i}月`] = 0; }
    dataset.forEach(c => {
        const parsedContact = AppDate.parse(c.last_contact_date);
        if (parsedContact && parsedContact.month) {
            const m = parseInt(parsedContact.month, 10);
            if (m >= 1 && m <= 12) contactMonthCounts[`${m}月`]++;
        }
    });
    AppChart.render('chartLastContactMonthBar', AppChart.createBar({
        labels: Object.keys(contactMonthCounts),
        data: Object.values(contactMonthCounts),
        datasetLabel: '關懷次數',
        colors: '#fbbf24',
        isHorizontal: false,
        unit: '次'
    }));
}
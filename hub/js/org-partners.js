/**
 * ============================================================================
 * 組織成員戰術中樞 (org-partners.js)
 * 專為「榮祥團隊（Ray's Team）」打造之數位戰術控制台
 * 涵蓋：HUD 指標、卡片/列表/樹狀/圖表四大視圖、360° 檔案、試算表 CRUD
 * 組織拓樸引擎：多樹森林、三軌線路（安置/推薦/輔導）、雙向閉包斷層偵測、全域篩選聯動
 * 核心強化：主鍵系統自動配發、夫妻共同經營雙向原子連動、拓樸穿透繼承
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與全域狀態 (Constants & State)
// ============================================================================
const SPREADSHEET_ID = {
    ORG: APP_CONFIG.SHEETS.ORG,
    PSN: APP_CONFIG.SHEETS.PSN
};

const GAS_DEPLOY_ID = {
    ORG: APP_CONFIG.GAS.ORG,
    PSN: APP_CONFIG.GAS.PSN
};

const SHEET_NAMES = {
    PERSONS: APP_CONFIG.SHEET_NAMES.PSN.PERSON,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    CONTACTS: APP_CONFIG.SHEET_NAMES.PSN.PERSON_CONTACTS,
    LANGUAGES: APP_CONFIG.SHEET_NAMES.PSN.PERSON_LANGUAGES,
    RELATIONS: APP_CONFIG.SHEET_NAMES.ORG.RELATIONS,
    RANKS: APP_CONFIG.SHEET_NAMES.ORG.RANKS
};

const DEFAULT_AVATARS = {
    '男': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '女': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    '其他': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '未填': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150'
};

let personMasterList = [];
let partnersList = [];
let personContactsList = [];
let personLanguagesList = [];
let orgRelationsList = [];
let ranksDatabase = [];
let ranksMap = {};

let dataTablePartners = null;
let orgChartZoom = 1.0;
let currentTreeLineMode = 'placement'; // 預設：安置線 ('placement' | 'sponsor' | 'mentor')
let selectedTreeRootId = 'ALL';        // 預設：全域森林 ('ALL' 或指定 partner_id)

// ============================================================================
// 2. 系統生命週期與初始化 (Lifecycle & Init)
// ============================================================================
window.addEventListener('AppReady', function () {
    populateRegionDropdowns();
    populateNationalityDropdown('中華民國');
    populateEthnicityDropdown('華人');
    initSelect2ScrollGuard();
    initOrgTreeControls();
    initOrgChartPan();
    initCoOperatorFormLinkage();
    initDynamicTableDragAndDrop('#formContactsDynamicList', '.dynamic-contact-row');
    initDynamicTableDragAndDrop('#formLanguagesDynamicList', '.dynamic-lang-row');

    // 多維度篩選器變更與關鍵字輸入監聽（關鍵字輸入 debounce）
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
        $('#filterCountryCode').val('ALL');
        $('#filterCurrentResidence').val('ALL').trigger('change.select2');
        $('#filterHighestRankId').val('ALL');
        $('#filterIsOurTeam').val('ALL');
        $('#filterRelationType').val('ALL');
        $('#filterOperationMode').val('ALL');
        $('#filterActivityLevel').val('ALL');
        $('#filterMemberStatus').val('ALL');
        $('#filterOperatorStatus').val('ALL');
        $('#filterWorkStatus').val('ALL');
        $('#filterIdentityType').val('ALL');
        $('#filterUsageIdentity').val('ALL');
        $('#filterJoiningMotive').val('ALL');
        $('#filterGender').val('ALL');
        $('#filterHighestEducation').val('ALL');
        $('#filterGraduationStatus').val('ALL');
        $('#filterHealthStatus').val('ALL');
        $('#filterFinancialStatus').val('ALL');
        $('#filterKeyword').val('');
        filterDock.refresh();
        renderAllViews();
    });

    // 讀取試算表資料
    fetchGoogleSheetsData();

    // 四大視圖切換器監聽
    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const targetId = $(e.target).attr('data-bs-target');

        if (targetId === '#containerTableView') {
            if (dataTablePartners) {
                setTimeout(() => {
                    dataTablePartners.columns.adjust().draw(false);
                }, 100);
            }
        } else if (targetId === '#containerChartsView') {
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

    // 夥伴表單儲存監聽
    $('#formPartner').on('submit', savePartnerRecord);

    // 監聽模式切換：當選擇「已知人數斷層」時顯示間隔人數輸入框
    $('#formUplineLinkType').on('change', function () {
        const mode = $(this).val();
        if (mode === '已知人數斷層') {
            $('#gapCountContainer').slideDown(200);
            if (!$('#formGapCount').val()) {
                $('#formGapCount').val(1);
            }
        } else {
            $('#gapCountContainer').slideUp(200);
            $('#formGapCount').val('');
        }
    });

    $('#formPlacementId, #formSponsorId, #formNodeNature').on('change', function () {
        updateFormAutoCalculatedFields();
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

    // 營運狀態異動展開承接人與併入上線輸入區
    $('#formOperatorStatus').on('change', function () {
        const specialStatuses = ['身故停止', '因繼承原權停止', '因結婚合併停止', '因離婚協議退出'];
        if (specialStatuses.includes($(this).val())) {
            $('#operatorTransferContainer').slideDown(200);
        } else {
            $('#operatorTransferContainer').slideUp(200);
        }
    });
});

function initSelect2ScrollGuard() {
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
        } catch (e) {}
    }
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
// 3. 系統主鍵自動生成器 (System Auto-Generated IDs)
// ============================================================================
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
    if (!partnersList || partnersList.length === 0) return 'PTN-0001';
    const seqNumbers = partnersList.map(p => {
        const idStr = String(p.partner_id || '').trim();
        const match = idStr.match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));

    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `PTN-${String(maxSeq + 1).padStart(4, '0')}`;
}

// ============================================================================
// 4. 夫妻共同經營雙向原子聯動核心引擎 (Dual-Core Linkage Engine)
// ============================================================================
/**
 * 依據排線關係或共同經營權自動計算「組織關係 (relation_type)」與「團隊直轄 (is_our_team)」
 */
function calculateRelationAndTeamStatus(partnerId, placementId, sponsorId, nodeNature = '常態夥伴', accountHolderType = '個人經營者', spousePartnerId = '') {
    const CORE_IDS = ['PTN-0001', 'PTN-0002', 'PTN-001', 'PTN-002'];
    if (CORE_IDS.includes(partnerId)) {
        return { relationType: '核心成員', isOurTeam: 'Y' };
    }

    if (nodeNature === '中繼失聯節點' || nodeNature === '虛擬佔位' || nodeNature === '幽靈節點') {
        return { relationType: '中繼層', isOurTeam: 'N' };
    }

    // 共同經營者穿透繼承主要經營者之關係屬性與直轄狀態
    if (accountHolderType === '共同經營者' && spousePartnerId) {
        const primary = partnersList.find(p => p.partner_id === spousePartnerId || p.member_no === spousePartnerId);
        if (primary && primary.partner_id !== partnerId) {
            return {
                relationType: primary.relation_type || '下線',
                isOurTeam: primary.is_our_team || 'Y'
            };
        }
    }

    const isAncestorOfCore = (targetId) => {
        let current = partnersList.find(p => p.partner_id === 'PTN-0001' || p.partner_id === 'PTN-001');
        const visited = new Set();
        while (current && current.partner_id) {
            const pId = current.placement_id || current.sponsor_id;
            if (!pId || visited.has(pId)) break;
            if (pId === targetId) return true;
            visited.add(pId);
            current = partnersList.find(p => p.partner_id === pId || p.member_no === pId);
        }
        return false;
    };

    const isDescendantOfCore = (parentId) => {
        let currentId = parentId;
        const visited = new Set();
        while (currentId && !visited.has(currentId)) {
            if (CORE_IDS.includes(currentId)) return true;
            visited.add(currentId);
            const parentNode = partnersList.find(p => p.partner_id === currentId || p.member_no === currentId);
            currentId = parentNode ? (parentNode.placement_id || parentNode.sponsor_id) : null;
        }
        return false;
    };

    const parentId = placementId || sponsorId;

    if (isAncestorOfCore(partnerId)) {
        return { relationType: '上線', isOurTeam: 'N' };
    }

    if (isDescendantOfCore(parentId)) {
        return { relationType: '下線', isOurTeam: 'Y' };
    }

    return { relationType: '旁線', isOurTeam: 'N' };
}

function updateFormAutoCalculatedFields() {
    const partnerId = getFormTrimVal('#formPartnerId');
    const placementId = $('#formPlacementId').val();
    const sponsorId = $('#formSponsorId').val();
    const nodeNature = $('#formNodeNature').val();
    const accountHolderType = $('#formAccountHolderType').val();
    const spousePartnerId = $('#formSpousePartnerId').val();

    const result = calculateRelationAndTeamStatus(partnerId, placementId, sponsorId, nodeNature, accountHolderType, spousePartnerId);

    $('#formRelationType').val(result.relationType);
    $('#formIsOurTeam').val(result.isOurTeam);
    
    $('#badge-calc-relation').text(result.relationType);
    $('#badge-calc-team').html(result.isOurTeam === 'Y' 
        ? '<i class="fa-solid fa-star text-warning me-1"></i>直轄團隊' 
        : '<i class="fa-solid fa-globe text-secondary me-1"></i>旁線/友軍');
}

function initCoOperatorFormLinkage() {
    $('#formAccountHolderType, #formSpousePartnerId').on('change', function () {
        const holderType = $('#formAccountHolderType').val();
        const spouseId = $('#formSpousePartnerId').val();

        if (holderType === '共同經營者' && spouseId) {
            const primary = partnersList.find(p => p.partner_id === spouseId || p.member_no === spouseId);
            if (primary) {
                $('#formOperationMode').val('共同經營');
                $('#formCountryCode').val(primary.country_code || 'TW');
                $('#formSponsorId').val(primary.sponsor_id || '').trigger('change');
                $('#formPlacementId').val(primary.placement_id || '').trigger('change');
                $('#formKnownMentorId').val(primary.known_mentor_id || '').trigger('change');
                $('#formUplineLinkType').val(primary.upline_link_type || '直屬已知').trigger('change');
                $('#formCurrentRankId').val(primary.current_rank_id || '').trigger('change');
                $('#formHighestRankId').val(primary.highest_rank_id || '').trigger('change');
            }
        }
        updateFormAutoCalculatedFields();
    });
}

/**
 * 全域自動校準：確保共同經營者完全繼承主要經營者之職級、關係、直轄與排線拓樸
 */
function syncCoOperatorStatusAndRelations() {
    if (!partnersList || partnersList.length === 0) return;

    partnersList.forEach(partner => {
        // ★ 核心修復：僅針對實質「共同經營者」進行動態投影，不可單憑 operation_mode 判定
        if (partner.account_holder_type !== '共同經營者') return;

        const primaryId = partner.official_account_partner_id || partner.spouse_partner_id;
        if (!primaryId || primaryId === partner.partner_id) return;

        const primary = partnersList.find(p => (p.partner_id === primaryId || p.member_no === primaryId) && p.partner_id !== partner.partner_id);
        if (primary && primary.account_holder_type !== '共同經營者') {
            // 1. 強同步職級與藍鑽星階
            partner.current_rank_id = primary.current_rank_id;
            partner.highest_rank_id = primary.highest_rank_id;
            partner.diamond_star_level = primary.diamond_star_level;
            partner.star_eval_eligible_date = primary.star_eval_eligible_date;

            // 2. 強同步組織關係與直轄標記
            partner.relation_type = primary.relation_type;
            partner.is_our_team = primary.is_our_team;
            partner.country_code = primary.country_code;

            // 3. 強同步排線上線與輔導路徑
            partner.placement_id = primary.placement_id;
            partner.sponsor_id = primary.sponsor_id;
            partner.known_mentor_id = primary.known_mentor_id;
            partner.upline_link_type = primary.upline_link_type;

            // 4. 校準主要經營者之雙向互連狀態
            if (!primary.spouse_partner_id) {
                primary.spouse_partner_id = partner.partner_id;
            }
            if (primary.account_holder_type !== '主要經營者') {
                primary.account_holder_type = '主要經營者';
                primary.operation_mode = '共同經營';
            }
        }
    });
}

// ============================================================================
// 5. 下拉選單與輔助工具 (Select2 & Helpers)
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

    $('#filterCurrentResidence')
        .off('change.filterRegion select2:clear')
        .on('change.filterRegion', function () {
            renderAllViews();
        })
        .on('select2:clear', function () {
            const $this = $(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    // 2. 表單：現居地與家鄉維持做法二
    UISelectOptions.geo.populateRegionsDropdown({
        target: '#formCurrentResidence',
        placeholder: '請選擇或輸入居住地...',
        customRegions: customRegions,
        dropdownParent: '#modalPartnerDetail'
    });

    UISelectOptions.geo.populateRegionsDropdown({
        target: '#formHometown',
        placeholder: '請選擇或輸入家鄉...',
        customRegions: customRegions,
        dropdownParent: '#modalPartnerDetail'
    });
}

function populateNationalityDropdown(selectedValue = '中華民國') {
    const defaultNationalities = ['中華民國', '馬來西亞', '新加坡', '中國', '美國', '日本'];
    UISelectOptions.core.render({
        target: '#formNationality',
        data: defaultNationalities,
        placeholder: '請選擇或輸入國籍...',
        selectedValue: selectedValue,
        searchable: true,
        creatable: true,
        grouped: false,
        dropdownParent: '#modalPartnerDetail'
    });
}

function populateEthnicityDropdown(selectedValue = '華人') {
    const defaultEthnicities = ['華人', '馬來人', '印度人', '原住民'];
    UISelectOptions.core.render({
        target: '#formEthnicity',
        data: defaultEthnicities,
        placeholder: '請選擇或輸入種族...',
        selectedValue: selectedValue,
        searchable: true,
        creatable: true,
        grouped: false,
        dropdownParent: '#modalPartnerDetail'
    });
}

function populateLanguageFilterDropdown() {
    const $langSelect = $('#selectLangFilter');
    const currentSelected = $langSelect.val() || '中文';

    const defaultLanguages = ['中文', '英文', '馬來文', '台語', '粵語', '客家話', '日文', '韓文', '印尼文', '泰文', '越南文'];
    const allLanguagesSet = new Set(defaultLanguages);

    if (Array.isArray(personLanguagesList)) {
        personLanguagesList.forEach(l => {
            const name = (l.language_name || '').trim();
            if (name) {
                allLanguagesSet.add(name);
            }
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

function populateSelect2Options() {
    const partnerSelects = [
        '#formSponsorId',
        '#formPlacementId',
        '#formKnownMentorId',
        '#formSpousePartnerId',
        '#formSuccessorPartnerId',
        '#formSurrenderedToUplineId'
    ];

    partnerSelects.forEach(selId => {
        UISelectOptions.partner.populate({
            target: selId,
            partners: partnersList,
            persons: personMasterList,
            displayMode: 2, // 模式 2：姓名 (member no) [partner id]
            placeholder: '(無)',
            searchable: true,
            dropdownParent: '#modalPartnerDetail'
        });
    });
}

function initOrgChartPan() {
    const viewport = document.getElementById('orgChartViewportBox');
    if (!viewport) return;

    let isDragging = false;
    let startX, startY, scrollLeft, scrollTop;

    viewport.addEventListener('mousedown', function (e) {
        if (e.target.closest('button, a, select, input, .select2-container')) return;
        isDragging = true;
        viewport.classList.add('is-dragging');
        startX = e.pageX - viewport.offsetLeft;
        startY = e.pageY - viewport.offsetTop;
        scrollLeft = viewport.scrollLeft;
        scrollTop = viewport.scrollTop;
    });

    viewport.addEventListener('mouseleave', function () {
        isDragging = false;
        viewport.classList.remove('is-dragging');
    });

    viewport.addEventListener('mouseup', function () {
        isDragging = false;
        viewport.classList.remove('is-dragging');
    });

    viewport.addEventListener('mousemove', function (e) {
        if (!isDragging) return;
        e.preventDefault();
        const x = e.pageX - viewport.offsetLeft;
        const y = e.pageY - viewport.offsetTop;
        const walkX = (x - startX) * 1.3;
        const walkY = (y - startY) * 1.3;
        viewport.scrollLeft = scrollLeft - walkX;
        viewport.scrollTop = scrollTop - walkY;
    });
}

// ============================================================================
// 6. 雲端資料同步與解析引擎 (Data Fetch & Parse)
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>正在讀取雲端資料庫...', '載入中...');

    try {
        const [personRows, contactsRows, langRows, partnersRows, relationsRows, ranksRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(err => { console.warn('[org-partners] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.CONTACTS).catch(err => { console.warn('[org-partners] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.LANGUAGES).catch(err => { console.warn('[org-partners] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(err => { console.warn('[org-partners] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RELATIONS).catch(err => { console.warn('[org-partners] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RANKS).catch(err => { console.warn('[org-partners] 雲端資料讀取失敗:', err); return []; })
        ]);

        if (ranksRows.length > 0) ranksDatabase = parseRanksTable(ranksRows);
        updateRanksCacheAndUI();

        if (personRows.length > 0) personMasterList = parsePersonMasterTable(personRows);
        if (partnersRows.length > 0) partnersList = parsePartnersTable(partnersRows);
        if (contactsRows.length > 0) personContactsList = parseContactsTable(contactsRows);
        if (langRows.length > 0) personLanguagesList = parseLanguagesTable(langRows);
        if (relationsRows.length > 0) orgRelationsList = parseOrgRelationsTable(relationsRows);

        // 全域校準夫妻共同經營雙向屬性
        syncCoOperatorStatusAndRelations();

        populateRegionDropdowns();
        populateLanguageFilterDropdown();
        populateSelect2Options();
        populateTreeRootDropdown();
        renderAllViews();
        AppToast.success(`已成功同步 ${partnersList.length} 筆成員主檔`);

        if (!window._handledCreateFromPersonParam) {
            window._handledCreateFromPersonParam = true;
            const createFromPersonId = new URLSearchParams(window.location.search).get('createFromPersonId');
            if (createFromPersonId) {
                openPartnerModalForCreateFromPerson(createFromPersonId);
            }
        }
    } catch (err) {
        console.warn("試算表讀取異常:", err);
        AppToast.error("讀取 Google 試算表失敗，已載入防禦快取");
        renderAllViews();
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
        identity_type: getVal(r, 5, '潛在客戶'),
        usage_identity: getVal(r, 6, '經營者'),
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
        health_status: getVal(r, 25, '待了解'),
        financial_status: getVal(r, 26, '穩定'),
        avatar_url: getVal(r, 27, ''),
        career_education_notes: getVal(r, 28, ''),
        health_notes: getVal(r, 29, ''),
        financial_notes: getVal(r, 30, ''),
        consumption_notes: getVal(r, 31, ''),
        notes: getVal(r, 32, ''),
        created_by: getVal(r, 33, 'SYSTEM'),
        created_at: getVal(r, 34, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 35, 'SYSTEM'),
        modified_at: getVal(r, 36, '2026-01-01 00:00:00')
    })).filter(p => p.person_id && String(p.person_id).trim() !== '');
}

function parsePartnersTable(rows) {
    return rows.map((r, idx) => ({
        partner_id: getVal(r, 0, `PTN-${String(idx + 1).padStart(4, '0')}`),
        person_id: getVal(r, 1, `PSN-${String(idx + 1).padStart(6, '0')}`),
        member_no: getVal(r, 2, ''),
        leader_title: getVal(r, 3, ''),
        account_holder_type: getVal(r, 4, '個人經營者'),
        official_account_partner_id: getVal(r, 5, ''),
        operation_mode: getVal(r, 6, '個人經營'),
        spouse_partner_id: getVal(r, 7, ''),
        node_nature: getVal(r, 8, '常態夥伴'),
        sponsor_id: getVal(r, 9, ''),
        placement_id: getVal(r, 10, ''),
        known_mentor_id: getVal(r, 11, ''),
        upline_link_type: getVal(r, 12, '直屬已知'),
        current_rank_id: getVal(r, 13, ''),
        highest_rank_id: getVal(r, 14, ''),
        diamond_star_level: parseInt(getVal(r, 15, '0'), 10) || 0,
        star_eval_eligible_date: getVal(r, 16, ''),
        country_code: getVal(r, 17, 'TW'),
        is_our_team: getVal(r, 18, 'Y').toUpperCase(),
        relation_type: getVal(r, 19, '下線'),
        activity_level: getVal(r, 20, ''),
        member_status: getVal(r, 21, ''),
        operator_status: getVal(r, 22, '活躍'),
        work_status: getVal(r, 23, ''), // ★ 核心新增：營運職務狀態（全職/兼職/專職/NULL）
        status_change_reason: getVal(r, 24, ''),
        successor_partner_id: getVal(r, 25, ''),
        surrendered_to_upline_id: getVal(r, 26, ''),
        joining_motive: getVal(r, 27, ''),
        team_skills: getVal(r, 28, ''),
        team_notes: getVal(r, 29, ''),
        join_date: getVal(r, 30, ''),
        renewal_due_date: getVal(r, 31, ''),
        last_order_date: getVal(r, 32, ''),
        exit_date: getVal(r, 33, ''),
        avatar_url: getVal(r, 34, ''),
        created_by: getVal(r, 35, 'SYSTEM'),
        created_at: getVal(r, 36, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 37, 'SYSTEM'),
        modified_at: getVal(r, 38, '2026-01-01 00:00:00')
    })).filter(p => p.partner_id && String(p.partner_id).trim() !== '');
}

function parseContactsTable(rows) {
    return rows.map((r, idx) => ({
        contact_id: getVal(r, 0, String(idx + 1)),
        person_id: getVal(r, 1, ''),
        platform_name: getVal(r, 2, 'LINE'),
        category: getVal(r, 3, 'ID'),
        contact_value: getVal(r, 4, ''),
        is_primary: getVal(r, 5, 'N'),
        notes: getVal(r, 6, ''),
        created_by: getVal(r, 7, 'SYSTEM'),
        created_at: getVal(r, 8, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 9, 'SYSTEM'),
        modified_at: getVal(r, 10, '2026-01-01 00:00:00')
    }));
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
        notes: getVal(r, 7, ''),
        created_by: getVal(r, 8, 'SYSTEM'),
        created_at: getVal(r, 9, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 10, 'SYSTEM'),
        modified_at: getVal(r, 11, '2026-01-01 00:00:00')
    }));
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
        path_trace: getVal(r, 7, ''),
        created_by: getVal(r, 8, 'SYSTEM'),
        created_at: getVal(r, 9, '2026-01-01 00:00:00'),
        modified_by: getVal(r, 10, 'SYSTEM'),
        modified_at: getVal(r, 11, '2026-01-01 00:00:00')
    })).filter(rel => rel.ancestor_id && rel.descendant_id);
}

function parseRanksTable(rows) {
    return rows.map((r, idx) => {
        const activeRaw = getVal(r, 28, 'Y').toUpperCase();
        const isActive = (activeRaw === 'Y' || activeRaw === '是' || activeRaw === 'TRUE' || activeRaw === '1' || activeRaw === '');

        return {
            rank_id: getVal(r, 0, `RANK_${String(idx + 1).padStart(2, '0')}`),
            rank_code: getVal(r, 1, `R${(idx + 1) * 10}`),
            rank_level: parseInt(getVal(r, 2, '10'), 10) || 10,
            rank_name_zh: getVal(r, 3, '未定義職級'),
            badge_icon_class: getVal(r, 25, 'fa-solid fa-award'),
            badge_color_hex: getVal(r, 26, '#8b5cf6'),
            sort_order: parseInt(getVal(r, 27, String((idx + 1) * 10)), 10) || ((idx + 1) * 10),
            is_active: isActive ? 'Y' : 'N'
        };
    }).filter(rk => rk.rank_name_zh !== '未定義職級' && rk.is_active === 'Y');
}

// ============================================================================
// 7. 共用格式化工具 (Formatters & Utilities)
// ============================================================================
function formatEmpty(val, placeholder = '-') {
    if (val === undefined || val === null || String(val).trim() === '' || String(val).trim() === '未填寫' || String(val).trim() === '未設定') {
        return `<span class="text-muted">${escapeHtml(placeholder)}</span>`;
    }
    return escapeHtml(String(val).trim());
}

function getDefaultAvatar(gender = '男') {
    return DEFAULT_AVATARS[gender] || DEFAULT_AVATARS['男'];
}

function getPersonMaster(personId) {
    return personMasterList.find(p => p.person_id === personId) || {};
}

function getRankInfo(rankId) {
    if (rankId && ranksMap[rankId]) return ranksMap[rankId];
    return {
        rank_id: '',
        rank_code: '-',
        rank_name_zh: '未設定',
        badge_icon_class: 'fa-solid fa-circle-question',
        badge_color_hex: '#64748b'
    };
}

function updateRanksCacheAndUI() {
    ranksMap = {};
    ranksDatabase.forEach(rk => { ranksMap[rk.rank_id] = rk; });
    const sortedRanks = [...ranksDatabase].sort((a, b) => a.sort_order - b.sort_order);

    const rankOptions = [
        { rank_id: 'ALL', rank_name: '全部職級' },
        ...sortedRanks.map(rk => ({
            rank_id: rk.rank_id,
            rank_name: `${rk.rank_name_zh} (${rk.rank_code})`
        }))
    ];

    UISelectOptions.core.render({
        target: '#filterHighestRankId',
        data: rankOptions,
        valueKey: 'rank_id',
        textKey: 'rank_name',
        placeholder: '全部職級',
        selectedValue: $('#filterHighestRankId').val() || 'ALL',
        searchable: true,
        allowClear: true
    });

    $('#filterHighestRankId')
        .off('change select2:clear')
        .on('change', function () {
            renderAllViews();
        })
        .on('select2:clear', function () {
            const $this =$(this);
            setTimeout(() => {
                $this.val('ALL').trigger('change');
            }, 0);
        });

    ['#formCurrentRankId', '#formHighestRankId'].forEach(target => {
        UISelectOptions.core.render({
            target,
            data: sortedRanks,
            valueKey: 'rank_id',
            textKey: (rk) => `${rk.rank_name_zh} (${rk.rank_code})`,
            placeholder: '(未設定 / 未知)',
            searchable: false,
            creatable: false,
            grouped: false,
            dropdownParent: '#modalPartnerDetail'
        });
    });
}

function buildPartnerRowArrayFromObject(p) {
    return [
        p.partner_id || '',
        p.person_id || '',
        p.member_no || '',
        p.leader_title || '',
        p.account_holder_type || '個人經營者',
        p.official_account_partner_id || '',
        p.operation_mode || '個人經營',
        p.spouse_partner_id || '',
        p.node_nature || '常態夥伴',
        p.sponsor_id || '',
        p.placement_id || '',
        p.known_mentor_id || '',
        p.upline_link_type || '直屬已知',
        p.current_rank_id || '',
        p.highest_rank_id || '',
        p.diamond_star_level || 0,
        p.star_eval_eligible_date || '',
        p.country_code || 'TW',
        p.is_our_team || 'Y',
        p.relation_type || '下線',
        p.activity_level || '',
        p.member_status || '',
        p.operator_status || '活躍',
        p.work_status || '', // ★ 核心新增
        p.status_change_reason || '',
        p.successor_partner_id || '',
        p.surrendered_to_upline_id || '',
        p.joining_motive || '',
        p.team_skills || '',
        p.team_notes || '',
        p.join_date || '',
        p.renewal_due_date || '',
        p.last_order_date || '',
        p.exit_date || '',
        p.avatar_url || '',
        p.created_by || 'SYSTEM',
        p.created_at || AppDate.now('full'),
        p.modified_by || getCurrentUser(),
        p.modified_at || AppDate.now('full')
    ];
}

// ============================================================================
// 8. 核心過濾器引擎
// ============================================================================
function getFilteredPartners() {
    const fCountry = $('#filterCountryCode').val();
    const fResidence = $('#filterCurrentResidence').val();
    const fHighestRank = $('#filterHighestRankId').val();
    const fIsOurTeam = $('#filterIsOurTeam').val();
    const fRelation = $('#filterRelationType').val();
    const fOperationMode = $('#filterOperationMode').val();
    const fActivity = $('#filterActivityLevel').val();
    const fMemberStatus = $('#filterMemberStatus').val();
    const fOperatorStatus = $('#filterOperatorStatus').val();
    const fWorkStatus = $('#filterWorkStatus').val();
    const fJoiningMotive = $('#filterJoiningMotive').val();
    const fIdentityType = $('#filterIdentityType').val();
    const fUsageIdentity = $('#filterUsageIdentity').val();
    const fGender = $('#filterGender').val();
    const fHighestEducation = $('#filterHighestEducation').val();
    const fGraduationStatus = $('#filterGraduationStatus').val();
    const fHealthStatus = $('#filterHealthStatus').val();
    const fFinancialStatus = $('#filterFinancialStatus').val();
    const keyword = ($('#filterKeyword').val() || '').trim().toLowerCase();

    return partnersList.filter(p => {
        const person = getPersonMaster(p.person_id);

        if (fCountry && fCountry !== 'ALL' && p.country_code !== fCountry) return false;
        if (fResidence && fResidence !== 'ALL') {
            const cleanFilter = fResidence.trim().replace(/台/g, '臺').toLowerCase();
            const cleanTarget = (person.current_residence || '').trim().replace(/台/g, '臺').toLowerCase();
            if (!cleanTarget.includes(cleanFilter)) return false;
        }
        if (fHighestRank && fHighestRank !== 'ALL' && p.highest_rank_id !== fHighestRank) return false;
        if (fIsOurTeam && fIsOurTeam !== 'ALL' && p.is_our_team !== fIsOurTeam) return false;
        if (fRelation && fRelation !== 'ALL' && p.relation_type !== fRelation) return false;
        if (fOperationMode && fOperationMode !== 'ALL' && p.operation_mode !== fOperationMode) return false;
        if (fActivity && fActivity !== 'ALL' && p.activity_level !== fActivity) return false;
        if (fMemberStatus && fMemberStatus !== 'ALL' && p.member_status !== fMemberStatus) return false;
        if (fOperatorStatus && fOperatorStatus !== 'ALL' && p.operator_status !== fOperatorStatus) return false;
        if (fWorkStatus && fWorkStatus !== 'ALL' && p.work_status !== fWorkStatus) return false;
        if (fJoiningMotive && fJoiningMotive !== 'ALL' && p.joining_motive !== fJoiningMotive) return false;
        if (fIdentityType && fIdentityType !== 'ALL' && person.identity_type !== fIdentityType) return false;
        if (fUsageIdentity && fUsageIdentity !== 'ALL' && person.usage_identity !== fUsageIdentity) return false;
        if (fGender && fGender !== 'ALL' && person.gender !== fGender) return false;
        if (fHighestEducation && fHighestEducation !== 'ALL' && person.highest_education !== fHighestEducation) return false;
        if (fGraduationStatus && fGraduationStatus !== 'ALL' && person.graduation_status !== fGraduationStatus) return false;
        if (fHealthStatus && fHealthStatus !== 'ALL' && person.health_status !== fHealthStatus) return false;
        if (fFinancialStatus && fFinancialStatus !== 'ALL' && person.financial_status !== fFinancialStatus) return false;
        if (keyword) {
            const rankInfo = getRankInfo(p.highest_rank_id);
            const relatedContacts = personContactsList.filter(c => c.person_id === p.person_id);
            const relatedLangs = personLanguagesList.filter(l => l.person_id === p.person_id);
            const hay = [
                ...Object.values(p),
                ...Object.values(person || {}),
                ...Object.values(rankInfo || {}),
                ...relatedContacts.flatMap(c => Object.values(c)),
                ...relatedLangs.flatMap(l => Object.values(l))
            ].filter(v => v != null).join(' ').toLowerCase();
            if (!hay.includes(keyword)) return false;
        }

        return true;
    });
}

function renderAllViews() {
    const list = getFilteredPartners();

    // 更新 HUD 指標（依全體主檔計算，不隨篩選條件變動）
    const teamPartners = partnersList.filter(p => p.is_our_team === 'Y');
    const myTeamPartners = teamPartners.filter(p => p.country_code === 'MY');
    const activeTeamPartners = teamPartners.filter(p => p.activity_level === '積極參與' || p.activity_level === '參與');
    const validMemberPartners = partnersList.filter(p => p.member_status === '有效且領獎金');
    const crossTeamPartners = partnersList.filter(p => p.is_our_team === 'N');

    $('#hudTotalPartners').text(partnersList.length.toLocaleString());
    $('#hudTeamPartners').text(teamPartners.length.toLocaleString());
    $('#hudMyTeamPartners').text(myTeamPartners.length.toLocaleString());
    $('#hudActiveTeamPartners').text(activeTeamPartners.length.toLocaleString());
    $('#hudValidMemberPartners').text(validMemberPartners.length.toLocaleString());
    $('#hudCrossTeamPartners').text(crossTeamPartners.length.toLocaleString());

    renderCardsView(list);
    renderDataTableView(list);
    renderTreeView();

    if ($('#containerChartsView').hasClass('active')) {
        renderChartsView(list);
    }
}

// ============================================================================
// 9. 戰術視圖渲染 (Cards / DataTable)
// ============================================================================
function renderCardsView(list) {
    $('#partnerCardsCount').text(list.length.toLocaleString());
    const grid = $('#partnerCardsGrid').empty();
    if (list.length === 0) {
        grid.html('<div class="col-12 text-center text-muted py-5"><i class="fa-solid fa-users-slash fa-2x mb-2"></i><br>目前篩選條件下無符合之成員檔案</div>');
        return;
    }

    list.forEach(p => {
        const person = getPersonMaster(p.person_id);
        const gender = person.gender || '男';
        const avatarUrl = escapeHtml(p.avatar_url || person.avatar_url || getDefaultAvatar(gender));
        const currentRank = getRankInfo(p.current_rank_id);
        const highestRank = getRankInfo(p.highest_rank_id);
        const cardBorderClass = (p.relation_type === '核心成員') ? 'is-core' : (p.relation_type === '旁線' ? 'is-cross' : '');
        const mentorName = EntityResolver.partner(p.known_mentor_id, partnersList, personMasterList, 1);
        const dispName = escapeHtml(EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1));
        const safePartnerId = escapeHtml(p.partner_id);
        const spouseId = p.spouse_partner_id || p.official_account_partner_id;
        const coOpPartner = (spouseId && typeof partnersList !== 'undefined')
            ? partnersList.find(x => x.partner_id === spouseId || x.member_no === spouseId)
            : null;
        const coOpName = coOpPartner ? EntityResolver.partner(coOpPartner, partnersList, personMasterList, 1) : (spouseId || '');
        const opBadgeHtml = UIBadges.partner.operationMode(p, coOpName);
        const memberNoHtml = UIBadges.partner.memberNo(p.member_no);

        const mentorHtml = mentorName 
            ? `<span class="text-white">${escapeHtml(mentorName)}</span>` 
            : `<span class="text-muted">（無特定指派）</span>`;

        const ageStr = AppDate.toAgeDisplay(person.birthday, person.deceased_date, '');

        const genderDisplay = (person.gender && person.gender !== '未填') 
            ? escapeHtml(person.gender) 
            : '<span class="text-muted">未填性別</span>';

        const ageDisplay = ageStr 
            ? escapeHtml(ageStr) 
            : '<span class="text-muted">未填年齡</span>';

        const residenceDisplay = (person.current_residence && person.current_residence.trim()) 
            ? escapeHtml(person.current_residence.trim()) 
            : '<span class="text-muted">未填現居地</span>';

        const genderAgeResidenceHtml = `${genderDisplay} ‧ ${ageDisplay} ‧ ${residenceDisplay}`;

        const skillsHtml = (p.team_skills && p.team_skills.trim()) 
            ? `<div class="mb-2"><span class="badge badge-dark"><i class="fa-solid fa-tags me-1"></i>${escapeHtml(p.team_skills)}</span></div>` 
            : `<div class="mb-2"><span class="text-muted small"><i class="fa-solid fa-tags text-secondary me-1"></i>未設定專長標籤</span></div>`;

        const notesText = (p.team_notes && p.team_notes.trim()) || (person.financial_notes && person.financial_notes.trim()) || '';
        const notesHtml = notesText 
            ? `<p class="text-secondary small mb-0 text-truncate-2" style="font-size: 0.82rem;">${escapeHtml(notesText)}</p>` 
            : `<p class="text-muted small mb-0 font-italic" style="font-size: 0.82rem;">暫無戰術備註記錄</p>`;

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="partner-card ${cardBorderClass}">
                    <div>
                        <div class="d-flex align-items-start justify-content-between mb-3">
                            <div class="d-flex align-items-center gap-3">
                                <div class="partner-avatar-wrap">
                                    <img src="${avatarUrl}" class="partner-avatar" alt="${dispName}" onerror="this.src='${getDefaultAvatar(gender)}'">
                                    <span class="rank-badge-floating" style="background-color: #130e24; border: 1px solid ${escapeHtml(currentRank.badge_color_hex)}; color: ${escapeHtml(currentRank.badge_color_hex)};">
                                        <i class="${escapeHtml(currentRank.badge_icon_class)} me-1"></i>${escapeHtml(currentRank.rank_name_zh)}
                                    </span>
                                </div>
                                <div>
                                    <div class="d-flex align-items-center gap-2">
                                        <h6 class="mb-0 fw-bold text-white fs-5">${dispName}</h6>
                                        ${UIBadges.common.country(p.country_code)}
                                    </div>
                                    <div class="d-flex flex-wrap align-items-center gap-1 mt-1">
                                        ${p.leader_title ? `<span class="badge badge-primary">${escapeHtml(p.leader_title)}</span>` : ''}
                                        ${memberNoHtml || '<span class="text-muted small">（無會員編號）</span>'}
                                        ${opBadgeHtml}
                                    </div>
                                </div>
                            </div>
                            <div class="btn-group btn-group-sm">
                                <button class="btn btn-outline-info py-1 px-2" onclick="openPartnerModalForView('${safePartnerId}')" title="查看"><i class="fa-solid fa-magnifying-glass"></i></button>
                                <button class="btn btn-outline-secondary py-1 px-2" onclick="openPartnerModalForEdit('${safePartnerId}')" title="編輯"><i class="fa-solid fa-pen-to-square"></i></button>
                                <button class="btn btn-outline-danger py-1 px-2" onclick="deletePartnerRecord('${safePartnerId}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
                            </div>
                        </div>

                        <div class="card-incard p-2 mb-3">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-award text-warning me-1"></i>葡眾官方最高職級</span>
                                ${UIBadges.rank.badge(highestRank)}
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-people-arrows text-success me-1"></i>關係屬性 / 營運 / 職務狀態</span>
                                <div>
                                    ${UIBadges.partner.relation(p.relation_type, p.partner_id)}
                                    ${UIBadges.partner.operatorStatus(p.operator_status)}
                                    ${UIBadges.partner.workStatus(p.work_status)}
                                </div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-person-chalkboard text-info me-1"></i>實質輔導上線</span>
                                ${mentorHtml}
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

                        ${skillsHtml}
                        ${notesHtml}
                    </div>
                </div>
            </div>
        `;
        grid.append(cardHtml);
    });
}

/**
 * 格式化單一夥伴資料列物件
 */
function formatPartnerTableRow(p) {
    const person = getPersonMaster(p.person_id);
    const gender = person.gender || '男';
    const avatarUrl = escapeHtml(p.avatar_url || person.avatar_url || getDefaultAvatar(gender));
    const currentRank = getRankInfo(p.current_rank_id);
    const highestRank = getRankInfo(p.highest_rank_id);
    const mentorName = EntityResolver.partner(p.known_mentor_id, partnersList, personMasterList, 1);
    const dispName = escapeHtml(EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1));
    const safePartnerId = escapeHtml(p.partner_id);
    const spouseId = p.spouse_partner_id || p.official_account_partner_id;
    const coOpPartner = (spouseId && typeof partnersList !== 'undefined')
        ? partnersList.find(x => x.partner_id === spouseId || x.member_no === spouseId)
        : null;
    const coOpName = coOpPartner ? EntityResolver.partner(coOpPartner, partnersList, personMasterList, 1) : (spouseId || '');
    const opBadgeHtml = UIBadges.partner.operationMode(p, coOpName);
    const memberNoHtml = UIBadges.partner.memberNo(p.member_no);
    const educationHtml = `${escapeHtml(person.highest_education || '-')}${person.graduation_status ? UIBadges.person.graduationStatus(person.graduation_status) : ''}`;

    return {
        member: `
            <div class="d-flex align-items-center gap-2">
                <img src="${avatarUrl}" class="rounded-circle border border-primary border-opacity-50 flex-shrink-0" width="32" height="32" onerror="this.src='${getDefaultAvatar(gender)}'">
                <div class="overflow-hidden">
                    <div class="fw-bold text-white text-truncate">${dispName}</div>
                    <div class="d-flex align-items-center gap-1">
                        ${memberNoHtml}
                        ${opBadgeHtml}
                    </div>
                </div>
            </div>
        `,
        country: UIBadges.common.country(p.country_code),
        highest_rank: UIBadges.rank.badge(highestRank),
        mentor: `<span class="text-white">${escapeHtml(mentorName || '-')}</span>`,
        residence: `<span class="text-light">${escapeHtml(person.current_residence || '-')}</span>`,
        education_occupation: `
            <div class="cell-wrap">
                <div class="text-light">${educationHtml}</div>
                <div class="text-light">${escapeHtml(person.occupation_background || '-')}</div>
            </div>
        `,
        health: UIBadges.person.healthStatus(person.health_status),
        financial: UIBadges.person.financialStatus(person.financial_status),
        relation_status: `
            <div>
                <div>${UIBadges.partner.relation(p.relation_type, p.partner_id)}${UIBadges.partner.activityLevel(p.activity_level)}</div>
                <div>${UIBadges.partner.memberStatus(p.member_status)}</div>
            </div>
        `,
        actions: `
            <div class="d-flex align-items-center justify-content-end gap-1">
                <button class="btn btn-sm btn-outline-info py-1 px-2" onclick="openPartnerModalForView('${safePartnerId}')" title="查看"><i class="fa-solid fa-magnifying-glass"></i></button>
                <button class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="openPartnerModalForEdit('${safePartnerId}')" title="編輯"><i class="fa-solid fa-pen-to-square"></i></button>
                <button class="btn btn-sm btn-outline-danger py-1 px-2" onclick="deletePartnerRecord('${safePartnerId}')" title="刪除"><i class="fa-solid fa-trash-can"></i></button>
            </div>
        `
    };
}

/**
 * 渲染夥伴清冊 DataTable (物件模式)
 */
function renderDataTableView(list) {
    const formatted = list.map(p => formatPartnerTableRow(p));

    if (dataTablePartners) {
        dataTablePartners.clear().rows.add(formatted).draw();
    } else {
        dataTablePartners = $('#tablePartners').DataTable({
            data: formatted,
            autoWidth: false,
            columns: [
                { data: 'member', width: '150px' },
                { data: 'country', className: 'text-center', width: '90px' },
                { data: 'highest_rank', className: 'text-center', width: '120px' },
                { data: 'mentor', width: '115px' },
                { data: 'residence', width: '110px' },
                { data: 'education_occupation', width: '240px' },
                { data: 'health', className: 'text-center', width: '100px' },
                { data: 'financial', className: 'text-center', width: '100px' },
                { data: 'relation_status', className: 'text-center', width: '160px' },
                { data: 'actions', className: 'text-end', width: '135px', orderable: false }
            ]
        });
    }

    setTimeout(() => {
        if (dataTablePartners) {
            dataTablePartners.columns.adjust();
        }
    }, 50);
}

// ============================================================================
// 10. 組織拓樸結構圖重構引擎 (Tree View: 三軌/多樹森林/斷層/幾何對齊)
// ============================================================================
function initOrgTreeControls() {
    $('input[name="treeLineMode"]').on('change', function () {
        currentTreeLineMode = $(this).val();
        populateTreeRootDropdown();
        renderTreeView();
    });

    $('#selectTreeRoot').on('change', function () {
        selectedTreeRootId = $(this).val();
        renderTreeView();
    });
}

function populateTreeRootDropdown() {
    const pinnedOptions = [
        { id: 'ALL', text: '全部人員 🌐' },
        { id: 'TEAM_MEMBERS', text: '團隊成員 ⭐️' }
    ];

    const ray = partnersList.find(p => p.person_id === 'PSN-TW-001' || EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1).includes('翁榮祥'));
    const jarvis = partnersList.find(p => p.person_id === 'PSN-TW-002' || EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1).includes('林承志'));
    const weimin = partnersList.find(p => EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1).includes('陳偉民'));

    if (ray) pinnedOptions.push({ id: ray.partner_id, text: `${EntityResolver.partner(ray, partnersList, personMasterList, 1)} [${getRankInfo(ray.highest_rank_id).rank_name_zh}] ⭐️` });
    if (jarvis) pinnedOptions.push({ id: jarvis.partner_id, text: `${EntityResolver.partner(jarvis, partnersList, personMasterList, 1)} [${getRankInfo(jarvis.highest_rank_id).rank_name_zh}] ⭐️` });
    if (weimin) pinnedOptions.push({ id: weimin.partner_id, text: `${EntityResolver.partner(weimin, partnersList, personMasterList, 1)} [${getRankInfo(weimin.highest_rank_id).rank_name_zh}]` });

    const pinnedIds = new Set(pinnedOptions.map(o => o.id));
    const others = partnersList.filter(p => !pinnedIds.has(p.partner_id) && p.account_holder_type !== '共同經營者');

    others.sort((a, b) => {
        return EntityResolver.partner(a, partnersList, personMasterList, 1).localeCompare(EntityResolver.partner(b, partnersList, personMasterList, 1), 'zh-TW');
    });

    const otherOptions = others.map(p => {
        const dispName = EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1);
        const rank = getRankInfo(p.highest_rank_id);
        const isCoreSuffix = (p.is_our_team === 'Y') ? ' ⭐️' : '';
        return {
            id: p.partner_id,
            text: `${dispName} [${rank.rank_name_zh}]${isCoreSuffix}`
        };
    });

    UISelectOptions.core.render({
        target: '#selectTreeRoot',
        data: [...pinnedOptions, ...otherOptions],
        valueKey: 'id',
        textKey: 'text',
        placeholder: '請選擇根節點...',
        selectedValue: selectedTreeRootId || 'ALL',
        searchable: true,
        creatable: false,
        grouped: false
    });
}

function zoomOrgChart(delta) {
    orgChartZoom = Math.min(Math.max(0.4, orgChartZoom + delta), 1.8);
    applyOrgChartZoom();
};

function resetOrgChartZoom() {
    orgChartZoom = 1.0;
    applyOrgChartZoom();
};

function applyOrgChartZoom() {
    $('#orgChartContainer').css('transform', `scale(${orgChartZoom})`);
    $('#orgZoomLevelText').text(`${Math.round(orgChartZoom * 100)}%`);
}

async function downloadOrgChartPng() {
    const targetEl = document.getElementById('orgChartContainer');
    if (!targetEl) return;

    AppLoading.show('<i class="fa-solid fa-image text-primary me-1"></i>正在產生組織圖高畫質圖片...', '圖片匯出中');
    try {
        if (typeof html2canvas === 'undefined') {
            await new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
                script.onload = resolve;
                script.onerror = reject;
                document.head.appendChild(script);
            });
        }

        $('.org-card-view-btn').hide();

        const prevTransform = targetEl.style.transform;
        targetEl.style.transform = 'none';

        const canvas = await html2canvas(targetEl, {
            backgroundColor: '#0a0618',
            scale: 2,
            useCORS: true,
            logging: false
        });

        targetEl.style.transform = prevTransform;
        $('.org-card-view-btn').show();

        const link = document.createElement('a');
        link.download = `RayTeam_組織拓樸圖_${AppDate.toClean8()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        AppToast.success('組織拓樸圖 PNG 檔案已順利下載！');
    } catch (err) {
        $('.org-card-view-btn').show();
        AppToast.error('匯出圖片失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
};

function getPartnerParentIdByMode(partner, mode) {
    if (!partner) return '';
    if (mode === 'placement') {
        return partner.placement_id || partner.sponsor_id || '';
    } else if (mode === 'sponsor') {
        return partner.sponsor_id || '';
    } else if (mode === 'mentor') {
        return partner.known_mentor_id || '';
    }
    return '';
}

function getNodeBorderClass(partner) {
    if (['PTN-0001', 'PTN-0002', 'PTN-001', 'PTN-002'].includes(partner.partner_id) || partner.relation_type === '核心成員') {
        return 'border-purple';
    }
    if (partner.relation_type === '中繼層') return 'border-gray';
    if (partner.relation_type === '上線') return 'border-green';
    if (partner.relation_type === '旁線') return 'border-orange';
    return 'border-blue';
}

function renderPartnerSubColumnHtml(partner, isSpouse = false) {
    const person = getPersonMaster(partner.person_id);
    const gender = person.gender || (isSpouse ? '女' : '男');
    const avatarUrl = escapeHtml(partner.avatar_url || person.avatar_url || getDefaultAvatar(gender));
    const currentRank = getRankInfo(partner.current_rank_id);
    const highestRank = getRankInfo(partner.highest_rank_id);
    const dispName = escapeHtml(EntityResolver.partner(partner.partner_id, partnersList, personMasterList, 1));
    const safePartnerId = escapeHtml(partner.partner_id);
    const memberNoText = partner.member_no ? `<span class="text-secondary small ms-1">(${escapeHtml(partner.member_no)})</span>` : '';

    return `
        <div class="org-couple-col">
            <div class="d-flex align-items-center gap-2 mb-2">
                <div class="partner-avatar-wrap" style="width: 38px; height: 38px; flex-shrink: 0;">
                    <img src="${avatarUrl}" class="rounded-circle border border-primary" width="38" height="38" onerror="this.src='${getDefaultAvatar(gender)}'">
                </div>
                <div class="overflow-hidden flex-grow-1">
                    <div class="fw-bold text-white text-truncate">${dispName}${memberNoText}</div>
                    <div class="d-flex justify-content-between align-items-center mt-1">
                        <div class="d-flex gap-1 align-items-center">
                            ${UIBadges.common.country(partner.country_code)}
                            ${UIBadges.partner.relation(partner.relation_type, partner.partner_id)}
                        </div>
                        <button type="button" class="org-card-view-btn" onclick="openPartnerModalForView('${safePartnerId}')" title="查看檔案">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </button>
                    </div>
                </div>
            </div>
            <div class="d-flex flex-column gap-1 pt-1 border-top border-secondary border-opacity-25 small">
                <div class="d-flex justify-content-between align-items-center">
                    <span class="text-secondary">實際職級:</span>
                    ${UIBadges.rank.badge(currentRank)}
                </div>
                <div class="d-flex justify-content-between align-items-center">
                    <span class="text-secondary">最高職級:</span>
                    ${UIBadges.rank.badge(highestRank)}
                </div>
            </div>
        </div>
    `;
}

function getRelationGapInfo(parentPartner, childPartner) {
    if (!parentPartner || !childPartner) return { isUnknown: false, gapCount: 0 };

    const targetLines = currentTreeLineMode === 'sponsor'
        ? ['推薦線', '推薦血緣']
        : (currentTreeLineMode === 'mentor' ? ['輔導線', '安置排線'] : ['安置排線']);

    const directRel = orgRelationsList.find(r =>
        r.ancestor_id === parentPartner.partner_id &&
        r.descendant_id === childPartner.partner_id &&
        targetLines.includes(r.relation_line || '安置排線')
    ) || orgRelationsList.find(r =>
        r.ancestor_id === parentPartner.partner_id &&
        r.descendant_id === childPartner.partner_id
    );

    let isUnknown = childPartner.upline_link_type === '中間未知' ||
                    childPartner.upline_link_type === '未知斷層直連';
    let gapCount = 0;

    if (directRel) {
        if (directRel.is_depth_exact === 'N' || directRel.is_depth_exact === '否' || directRel.link_nature === '未知斷層直連') {
            isUnknown = true;
        }
        if (directRel.depth > 1) {
            gapCount = directRel.depth - 1;
        }
    }

    return { isUnknown, gapCount };
}

function renderTreeView() {
    const $container = $('#orgChartContainer').empty();
    if (!partnersList || partnersList.length === 0) {
        $container.html('<div class="text-muted text-center py-5"><i class="fa-solid fa-users-slash fa-2x mb-2"></i><br>暫無組織夥伴資料</div>');
        return;
    }

    const filteredMatches = getFilteredPartners();
    const matchedPartnerIds = new Set(filteredMatches.map(p => p.partner_id));
    const isFilterActive = filteredMatches.length < partnersList.length;
    const renderedPartnerIds = new Set();

    function getChildren(partner, spouse) {
        const pIds = [partner.partner_id, partner.member_no].filter(Boolean);
        if (spouse) {
            pIds.push(spouse.partner_id, spouse.member_no);
        }

        return partnersList.filter(child => {
            if (renderedPartnerIds.has(child.partner_id)) return false;
            if (child.partner_id === partner.partner_id || (spouse && child.partner_id === spouse.partner_id)) return false;

            const childParentId = getPartnerParentIdByMode(child, currentTreeLineMode);
            return pIds.includes(childParentId);
        });
    }

    function buildNodeHtml(partner, parentPartner = null) {
        if (renderedPartnerIds.has(partner.partner_id)) return '';
        renderedPartnerIds.add(partner.partner_id);

        const spouseId = partner.spouse_partner_id;
        const spouse = spouseId ? partnersList.find(x => x.partner_id === spouseId || x.member_no === spouseId) : null;
        const isCoOp = spouse && (partner.operation_mode === '共同經營' || partner.account_holder_type === '共同經營者' || spouse.operation_mode === '共同經營' || spouse.account_holder_type === '共同經營者');

        if (isCoOp && spouse) {
            renderedPartnerIds.add(spouse.partner_id);
        }

        const isSelfMatched = matchedPartnerIds.has(partner.partner_id) || (spouse && matchedPartnerIds.has(spouse.partner_id));
        const matchClass = isFilterActive ? (isSelfMatched ? 'tree-node-matched' : 'tree-node-dimmed') : '';
        const inactiveLevels = ['自用消費', '操作人頭', '失聯', '個資未知'];
        const isInactive = inactiveLevels.includes(partner.activity_level) || (spouse && inactiveLevels.includes(spouse.activity_level));
        const activityClass = isInactive ? 'node-activity-muted' : '';

        let cardHtml = '';
        if (isCoOp && spouse) {
            cardHtml = `
                <div class="org-node-card org-couple-card ${getNodeBorderClass(partner)} ${matchClass} ${activityClass}">
                    ${renderPartnerSubColumnHtml(partner, false)}
                    <div class="org-couple-divider"></div>
                    ${renderPartnerSubColumnHtml(spouse, true)}
                </div>
            `;
        } else {
            cardHtml = `
                <div class="org-node-card ${getNodeBorderClass(partner)} ${matchClass} ${activityClass}">
                    ${renderPartnerSubColumnHtml(partner, false)}
                </div>
            `;
        }

        const gapInfo = parentPartner ? getRelationGapInfo(parentPartner, partner) : { isUnknown: false, gapCount: 0 };
        const liClass = gapInfo.isUnknown ? 'class="link-unknown"' : 'class="link-direct"';
        const gapBadgeHtml = (gapInfo.isUnknown && gapInfo.gapCount > 0)
            ? `<div class="org-gap-badge"><i class="fa-solid fa-arrows-split-up-and-left me-1"></i>間隔 ${gapInfo.gapCount} 人・中繼斷層</div>`
            : (gapInfo.isUnknown ? `<div class="org-gap-badge"><i class="fa-solid fa-ellipsis me-1"></i>中間未知斷層</div>` : '');

        const children = getChildren(partner, isCoOp ? spouse : null);

        let branchHtml = `
            <li ${liClass}>
                ${gapBadgeHtml}
                <div class="org-node-wrapper">
                    ${cardHtml}
                </div>
        `;

        if (children.length > 0) {
            const childGapInfos = children.map(c => getRelationGapInfo(partner, c));
            const allChildrenUnknown = childGapInfos.every(info => info.isUnknown);
            const ulTrunkClass = allChildrenUnknown ? 'trunk-dashed' : 'trunk-solid';

            branchHtml += `<ul class="${ulTrunkClass}">`;
            children.forEach(child => {
                branchHtml += buildNodeHtml(child, partner);
            });
            branchHtml += `</ul>`;
        }

        branchHtml += `</li>`;
        return branchHtml;
    }

    let targetRootPartners = [];

    if (selectedTreeRootId === 'TEAM_MEMBERS') {
        const rayNode = partnersList.find(p => p.person_id === 'PSN-TW-001' || EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1).includes('翁榮祥'));
        if (rayNode) targetRootPartners = [rayNode];
    } else if (selectedTreeRootId && selectedTreeRootId !== 'ALL') {
        const customRoot = partnersList.find(p => p.partner_id === selectedTreeRootId);
        if (customRoot) targetRootPartners = [customRoot];
    } else {
        targetRootPartners = partnersList.filter(p => {
            const parentId = getPartnerParentIdByMode(p, currentTreeLineMode);
            if (p.account_holder_type === '共同經營者') return false;
            if (!parentId || parentId === 'ROOT' || parentId === 'SYSTEM_ROOT' || parentId === '(未知)' || parentId === '未知') return true;
            return !partnersList.some(x => x.partner_id === parentId || x.member_no === parentId);
        });
    }

    if (targetRootPartners.length === 0 && partnersList.length > 0) {
        targetRootPartners = [partnersList[0]];
    }

    const $forest = $('<div class="org-forest-container"></div>');

    targetRootPartners.forEach(rootPartner => {
        if (!renderedPartnerIds.has(rootPartner.partner_id)) {
            const $treeBlock = $('<div class="org-tree-block"></div>');
            const $treeUl = $('<ul class="org-tree"></ul>');
            $treeUl.append(buildNodeHtml(rootPartner, null));
            $treeBlock.append($treeUl);
            $forest.append($treeBlock);
        }
    });

    $container.append($forest);
    applyOrgChartZoom();
}

// ============================================================================
// 11. 戰情統計圖表 (Charts View)
// ============================================================================
function changeLanguageAnalysis(selectedLang) {
    const dataset = getFilteredPartners();
    renderLanguageSectionCharts(selectedLang, dataset);
}

/**
 * 區塊 A：跨國語言能力矩陣圖表（聽、說、讀、寫）
 */
function renderLanguageSectionCharts(targetLang, dataset) {
    UI.renderLanguageCharts(targetLang, dataset, personLanguagesList);
}

function calculatePartnerGenDepth(partnerId, allList, visited = new Set()) {
    if (!partnerId || visited.has(partnerId)) return 0;
    visited.add(partnerId);

    const children = allList.filter(p => p.sponsor_id === partnerId && p.partner_id !== partnerId);
    if (children.length === 0) return 0;

    let maxBranchDepth = 0;
    for (const child of children) {
        const rankInfo = getRankInfo(child.current_rank_id);
        const isQualifiedManager = (rankInfo && rankInfo.rank_level >= 40);
        const childGenGain = isQualifiedManager ? 1 : 0;

        const subDepth = calculatePartnerGenDepth(child.partner_id, allList, new Set(visited));
        maxBranchDepth = Math.max(maxBranchDepth, childGenGain + subDepth);
    }
    return maxBranchDepth;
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
 * 核心視圖渲染：語言能力 4 圖 + 自然人畫像 12 圖 + 組織戰力結構 14 圖
 */
function renderChartsView(filteredDataset = null) {
    const dataset = filteredDataset || getFilteredPartners();

    const createCountMap = (key, defaultKeys = []) => {
        const map = {};
        defaultKeys.forEach(k => { map[k] = 0; });
        dataset.forEach(p => {
            const person = getPersonMaster(p.person_id);
            const rawVal = p[key] || person[key];
            const val = (rawVal && String(rawVal).trim() !== '') ? String(rawVal).trim() : '未設定';
            map[val] = (map[val] || 0) + 1;
        });
        return map;
    };

    // 區塊 A：跨國語言能力分析
    const currentSelectedLang = $('#selectLangFilter').val() || '中文';
    renderLanguageSectionCharts(currentSelectedLang, dataset);

    // ========================================================================
    // 區塊 B：個人主檔生活畫像 (12 張甜甜圈環形圖)
    // ========================================================================
    // 1. 身份類型
    const idTypeCounts = createCountMap('identity_type', ['夥伴', '團隊成員', '潛在團隊成員', '客戶', '潛在客戶']);
    AppChart.render('chartIdentityTypeSplit', AppChart.createDoughnut({
        labels: Object.keys(idTypeCounts),
        data: Object.values(idTypeCounts),
        colors: ['#8b5cf6', '#3b82f6', '#06b6d4', '#10b981', '#64748b'],
        unit: '人'
    }));

    // 2. 使用身份
    const usageCounts = createCountMap('usage_identity', ['經營者', '消費者']);
    AppChart.render('chartUsageIdentitySplit', AppChart.createDoughnut({
        labels: Object.keys(usageCounts),
        data: Object.values(usageCounts),
        colors: ['#a855f7', '#38bdf8'],
        unit: '人'
    }));

    // 3. 年齡分佈
    const ageCategories = ['17歲以下', '18-29歲', '30-39歲', '40-49歲', '50-59歲', '60-69歲', '70-79歲', '80歲以上', '未填寫'];
    const ageCounts = {};
    ageCategories.forEach(c => { ageCounts[c] = 0; });
    dataset.forEach(p => {
        const person = getPersonMaster(p.person_id);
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
    const natSummary = createExactCountMap(dataset, p => {
        const person = getPersonMaster(p.person_id);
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
    const ethSummary = createExactCountMap(dataset, p => (getPersonMaster(p.person_id).ethnicity || '').trim());
    AppChart.render('chartEthnicitySplit', AppChart.createDoughnut({
        labels: ethSummary.labels,
        data: ethSummary.data,
        colors: ethSummary.colors,
        unit: '人'
    }));

    // 7. 家鄉城市
    const homeSummary = createExactCountMap(dataset, p => (getPersonMaster(p.person_id).hometown || '').trim());
    AppChart.render('chartHometownSplit', AppChart.createDoughnut({
        labels: homeSummary.labels,
        data: homeSummary.data,
        colors: homeSummary.colors,
        unit: '人'
    }));

    // 8. 現居地
    const resSummary = createExactCountMap(dataset, p => (getPersonMaster(p.person_id).current_residence || '').trim());
    AppChart.render('chartResidenceSplit', AppChart.createDoughnut({
        labels: resSummary.labels,
        data: resSummary.data,
        colors: resSummary.colors,
        unit: '人'
    }));

    // 9. 認識年份
    const metYearCounts = {};
    dataset.forEach(p => {
        const person = getPersonMaster(p.person_id);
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
    // 區塊 C：葡眾組織戰術結構 (12 張甜甜圈環形圖)
    // ========================================================================
    // 13. 國家市場
    const twCount = dataset.filter(p => p.country_code === 'TW').length;
    AppChart.render('chartMarketSplit', AppChart.createDoughnut({
        labels: ['🇹🇼 台灣 (TW)', '🇲🇾 馬來西亞 (MY)'],
        data: [twCount, dataset.length - twCount],
        colors: ['#38bdf8', '#fbbf24'],
        unit: '人'
    }));

    // 14. 當前實際職級
    const curRankLabels = []; const curRankData = []; const curRankColors = [];
    ranksDatabase.forEach(rk => {
        const count = dataset.filter(p => p.current_rank_id === rk.rank_id).length;
        if (count > 0) {
            curRankLabels.push(rk.rank_name_zh);
            curRankData.push(count);
            curRankColors.push(rk.badge_color_hex || '#8b5cf6');
        }
    });
    const unsetCur = dataset.filter(p => !p.current_rank_id).length;
    if (unsetCur > 0) { curRankLabels.push('未設定'); curRankData.push(unsetCur); curRankColors.push('#64748b'); }
    AppChart.render('chartCurrentRankSplit', AppChart.createDoughnut({
        labels: curRankLabels,
        data: curRankData,
        colors: curRankColors,
        unit: '人'
    }));

    // 15. 官方最高職級
    const highRankLabels = []; const highRankData = []; const highRankColors = [];
    ranksDatabase.forEach(rk => {
        const count = dataset.filter(p => p.highest_rank_id === rk.rank_id).length;
        if (count > 0) {
            highRankLabels.push(rk.rank_name_zh);
            highRankData.push(count);
            highRankColors.push(rk.badge_color_hex || '#8b5cf6');
        }
    });
    const unsetHigh = dataset.filter(p => !p.highest_rank_id).length;
    if (unsetHigh > 0) { highRankLabels.push('未設定'); highRankData.push(unsetHigh); highRankColors.push('#64748b'); }
    AppChart.render('chartHighestRankSplit', AppChart.createDoughnut({
        labels: highRankLabels,
        data: highRankData,
        colors: highRankColors,
        unit: '人'
    }));

    // 16. 直轄 vs 旁線
    const ourTeamCount = dataset.filter(p => p.is_our_team === 'Y').length;
    AppChart.render('chartTeamSplit', AppChart.createDoughnut({
        labels: ['Ray&Jarvis直轄', '旁線友軍'],
        data: [ourTeamCount, dataset.length - ourTeamCount],
        colors: ['#8b5cf6', '#64748b'],
        unit: '人',
        centerKpi: { label: '直轄比例', value: `${((ourTeamCount / (dataset.length || 1)) * 100).toFixed(0)}%` }
    }));

    // 17. 團隊參與狀態
    const actCategories = ['積極參與', '參與', '不參與', '自用消費', '操作人頭', '失聯', '個資未知', '非團隊成員'];
    const actCounts = createCountMap('activity_level', actCategories);
    AppChart.render('chartActivityDistribution', AppChart.createDoughnut({
        labels: actCategories,
        data: actCategories.map(c => actCounts[c] || 0),
        colors: ['#34d399', '#38bdf8', '#ef4444', '#0284c7', '#c084fc', '#f59e0b', '#94a3b8', '#475569'],
        unit: '人'
    }));

    // 18. 官方會籍狀態
    const memCounts = createCountMap('member_status', ['有效且領獎金', '維持160SV續約', '失效']);
    AppChart.render('chartMemberStatusPie', AppChart.createDoughnut({
        labels: Object.keys(memCounts),
        data: Object.values(memCounts),
        colors: ['#059669', '#d97706', '#dc2626'],
        unit: '人'
    }));

    // 19. 上線連結模式
    const uplineCounts = createCountMap('upline_link_type', ['直屬已知', '中間未知', '體系頂層']);
    AppChart.render('chartUplineLinkDistribution', AppChart.createDoughnut({
        labels: Object.keys(uplineCounts),
        data: Object.values(uplineCounts),
        colors: ['#10b981', '#f87171', '#8b5cf6'],
        unit: '人'
    }));

    // 20. 組織關係屬性
    const relCounts = createCountMap('relation_type', ['核心成員', '下線', '上線', '旁線', '中繼層']);
    AppChart.render('chartRelationSplit', AppChart.createDoughnut({
        labels: Object.keys(relCounts),
        data: Object.values(relCounts),
        colors: ['#8b5cf6', '#38bdf8', '#10b981', '#f97316', '#64748b'],
        unit: '人'
    }));

    // 21. 營運狀態
    const opCategories = ['活躍', '停滯', '沉睡', '凍結', '身故停止', '因繼承原權停止', '因結婚合併停止', '因離婚協議退出'];
    const opCounts = createCountMap('operator_status', opCategories);
    AppChart.render('chartOperatorStatus', AppChart.createDoughnut({
        labels: opCategories,
        data: opCategories.map(c => opCounts[c] || 0),
        colors: ['#10b981', '#fbbf24', '#f43f5e', '#64748b', '#dc2626', '#8b5cf6', '#06b6d4', '#f97316'],
        unit: '人'
    }));

    // 22. 經營職務狀態
    const workStatusCategories = ['全職', '兼職', '專職', '未設定'];
    const workStatusCounts = createCountMap('work_status', workStatusCategories);
    AppChart.render('chartWorkStatusDistribution', AppChart.createDoughnut({
        labels: workStatusCategories,
        data: workStatusCategories.map(cat => workStatusCounts[cat] || 0),
        colors: ['#10b981', '#38bdf8', '#a855f7', '#64748b'],
        unit: '人'
    }));

    // 23. 經營權模式
    const modeCounts = createCountMap('operation_mode', ['個人經營', '共同經營', '獨立經營']);
    AppChart.render('chartModeDistribution', AppChart.createDoughnut({
        labels: Object.keys(modeCounts),
        data: Object.values(modeCounts),
        colors: ['#a78bfa', '#f472b6', '#38bdf8'],
        unit: '人'
    }));

    // 24. 入會動機
    const motiveCounts = createCountMap('joining_motive', ['HEALTH', 'PART_TIME', 'FULL_TIME', 'RELATION']);
    const motiveLabels = { 'HEALTH': '體質調養', 'PART_TIME': '兼職副業', 'FULL_TIME': '全職創業', 'RELATION': '人情支持', '未設定': '未設定' };
    AppChart.render('chartMotiveDistribution', AppChart.createDoughnut({
        labels: Object.keys(motiveCounts).map(k => motiveLabels[k] || k),
        data: Object.values(motiveCounts),
        colors: ['#ec4899', '#f59e0b', '#10b981', '#38bdf8', '#64748b'],
        unit: '人'
    }));

    // ========================================================================
    // 區塊 D：戰力排行與走勢分佈 (水平橫條圖 + 硬派折線圖 + 月份直方圖)
    // ========================================================================
    // 25. 有效代數深度 Top 10 (水平橫條圖，優化長名單可讀性)
    const depthData = [];
    dataset.forEach(p => {
        const depth = calculatePartnerGenDepth(p.partner_id, partnersList);
        if (depth > 0) depthData.push({ name: EntityResolver.partner(p.partner_id, partnersList, personMasterList, 1) || p.partner_id, depth });
    });
    const sortedDepth = depthData.sort((a, b) => b.depth - a.depth).slice(0, 10);
    AppChart.render('chartGenDepthTop10', AppChart.createBar({
        labels: sortedDepth.map(x => x.name),
        data: sortedDepth.map(x => x.depth),
        datasetLabel: '有效代數深度',
        colors: '#8b5cf6',
        isHorizontal: true,
        unit: '代'
    }));

    // 26. 輔導下線人數 Top 10 (水平橫條圖)
    const mentorCounts = {};
    dataset.forEach(p => {
        if (p.known_mentor_id && p.known_mentor_id !== 'ROOT' && p.known_mentor_id !== 'SYSTEM_ROOT') {
            const mName = EntityResolver.partner(p.known_mentor_id, partnersList, personMasterList, 1);
            mentorCounts[mName] = (mentorCounts[mName] || 0) + 1;
        }
    });
    const sortedMentors = Object.entries(mentorCounts).sort((a, b) => b[1] - a[1]).slice(0, 10);
    AppChart.render('chartMentorMenteesTop10', AppChart.createBar({
        labels: sortedMentors.map(x => x[0]),
        data: sortedMentors.map(x => x[1]),
        datasetLabel: '輔導下線人數',
        colors: '#10b981',
        isHorizontal: true,
        unit: '人'
    }));

    // 27. 簽約加入年份趨勢 (硬派折線圖，鎖定無曲率、不填色、5 的倍數上限)
    const joinYearCounts = {};
    dataset.forEach(p => {
        if (p.join_date) {
            const y = p.join_date.slice(0, 4);
            joinYearCounts[y] = (joinYearCounts[y] || 0) + 1;
        }
    });
    const joinYears = Object.keys(joinYearCounts).sort();
    AppChart.render('chartJoinYearLine', AppChart.createLine({
        labels: joinYears,
        data: joinYears.map(k => joinYearCounts[k]),
        datasetLabel: '簽約加入人數',
        color: '#38bdf8',
        tension: 0,
        fill: false,
        unit: '人',
        yAxisTitle: '簽約人數'
    }));

    // 28. 退出解約年份趨勢 (硬派折線圖)
    const exitYearCounts = {};
    dataset.forEach(p => {
        if (p.exit_date) {
            const y = p.exit_date.slice(0, 4);
            exitYearCounts[y] = (exitYearCounts[y] || 0) + 1;
        }
    });
    const exitYears = Object.keys(exitYearCounts).length ? Object.keys(exitYearCounts).sort() : ['2024', '2025', '2026'];
    AppChart.render('chartExitYearLine', AppChart.createLine({
        labels: exitYears,
        data: exitYears.map(k => exitYearCounts[k] || 0),
        datasetLabel: '解約人數',
        color: '#f43f5e',
        tension: 0,
        fill: false,
        unit: '人',
        yAxisTitle: '解約人數'
    }));

    // 29. 資格截止月份分佈 (1~12月垂直直方圖)
    const dueMonthCounts = {};
    for (let i = 1; i <= 12; i++) { dueMonthCounts[`${i}月`] = 0; }
    dataset.forEach(p => {
        const parsedDue = AppDate.parse(p.renewal_due_date);
        if (parsedDue && parsedDue.month) {
            const m = parseInt(parsedDue.month, 10);
            if (m >= 1 && m <= 12) dueMonthCounts[`${m}月`]++;
        }
    });
    AppChart.render('chartRenewalDueMonthBar', AppChart.createBar({
        labels: Object.keys(dueMonthCounts),
        data: Object.values(dueMonthCounts),
        datasetLabel: '到期人數',
        colors: '#fbbf24',
        isHorizontal: false,
        unit: '人'
    }));

    // 30. 官方續約月份分佈 (1~12月垂直直方圖)
    const renewalMonthCounts = {};
    for (let i = 1; i <= 12; i++) { renewalMonthCounts[`${i}月`] = 0; }
    dataset.forEach(p => {
        const parsedJoin = AppDate.parse(p.join_date);
        if (parsedJoin && parsedJoin.month) {
            const m = parseInt(parsedJoin.month, 10);
            if (m >= 1 && m <= 12) renewalMonthCounts[`${m}月`]++;
        }
    });
    AppChart.render('chartRenewalMonthDistribution', AppChart.createBar({
        labels: Object.keys(renewalMonthCounts),
        data: Object.values(renewalMonthCounts),
        datasetLabel: '續約人數',
        colors: '#34d399',
        isHorizontal: false,
        unit: '人'
    }));
}

// ============================================================================
// 12. 彈窗與動態子表控制 (Modal Controllers)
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
        dropdownParent: '#modalPartnerDetail'
    });
};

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
        dropdownParent: '#modalPartnerDetail'
    });
};

function openPartnerModalForCreate() {
    populateSelect2Options();
    populateNationalityDropdown('中華民國');
    populateEthnicityDropdown('華人');

    $('#modalPartnerModalTitle').html('<i class="fa-solid fa-user-plus text-primary me-1"></i>登錄新成員檔案');
    $('#btnFormSubmit').show();
    $('#formMode').val('CREATE');
    $('#formPartner')[0].reset();

    // 自動生成唯一識別碼，強制鎖定為唯讀
    const autoPersonId = generateNextPersonId();
    const autoPartnerId = generateNextPartnerId();

    $('#formPersonId').val(autoPersonId).prop('readonly', true);

    $('#formPartnerId').val(autoPartnerId).prop('readonly', true);

    $('#formGender').val('男');
    $('#formAvatarUrl').val('');
    $('#formPreviewAvatar').attr('src', getDefaultAvatar('男'));

    $('#formCurrentRankId, #formHighestRankId')
        .prop('disabled', false)
        .val('')
        .trigger('change');
    $('#badgeRankLockCur, #badgeRankLockHigh').hide();

    setSelect2TagVal('#formNationality', '中華民國');
    setSelect2TagVal('#formEthnicity', '華人');
    setSelect2TagVal('#formCurrentResidence', '');
    setSelect2TagVal('#formHometown', '');

    $('#formMaritalStatus').val('');
    $('#formLifeStatus').val('存活').trigger('change');
    $('#formDeceasedDate').val('');
    $('#formStatusChangeReason').val('');
    $('#formSuccessorPartnerId, #formSurrenderedToUplineId').val('').trigger('change');
    $('#operatorTransferContainer').hide();

    $('#formHighestEducation').val('');
    $('#formGraduatedSchool').val('');
    $('#formGraduationStatus').val('');
    $('#formWorkStatus').val('');

    $('#formNotes').val('');

    $('#formContactsDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formContactsDynamicList').empty();
    $('#formLanguagesDynamicList').find('select.select2-hidden-accessible').select2('destroy');
    $('#formLanguagesDynamicList').empty();

    $('#formSponsorId, #formPlacementId, #formKnownMentorId, #formSpousePartnerId, #formCurrentResidence').val('').trigger('change');
    $('#partnerEditTabs button:first').tab('show');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPartnerDetail')).show();
};

function populatePartnerPersonFields(person) {
    $('#formPersonId')
        .val(person.person_id || '')
        .prop('readonly', true);

    $('#formNameZh').val(person.name_zh || '');
    $('#formNameEn').val(person.name_en || '');
    $('#formPreferredName').val(person.preferred_name || '');
    $('#formDisplayName').val(person.display_name || '');
    $('#formIdentityType').val(person.identity_type || '夥伴');
    $('#formUsageIdentity').val(person.usage_identity || '經營者');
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

function openPartnerModalForCreateFromPerson(personId) {
    const existing = partnersList.find(p => p.person_id === personId);
    if (existing) {
        AppToast.warning(`該人員【${personId}】已建立夥伴檔案，已為您開啟編輯視窗。`);
        openPartnerModalForEdit(existing.partner_id);
        return;
    }
    const person = personMasterList.find(p => p.person_id === personId);
    if (!person) {
        AppToast.warning(`找不到自然人主檔【${personId}】，請直接新增。`);
        openPartnerModalForCreate();
        return;
    }

    openPartnerModalForCreate();
    populatePartnerPersonFields(person);
    const dispName = EntityResolver.person(person.person_id, personMasterList, 1);
    $('#modalPartnerModalTitle').html(`<i class="fa-solid fa-user-plus text-info me-1"></i>補建組織成員檔案 - ${dispName}`);
}

function openPartnerModalForEdit(partnerId) {
    const partner = partnersList.find(p => p.partner_id === partnerId);
    if (!partner) return;
    const person = getPersonMaster(partner.person_id);
    populateSelect2Options();

    $('#modalPartnerModalTitle').html(`<i class="fa-solid fa-id-card-clip text-primary me-1"></i>編輯檔案 - ${EntityResolver.partner(partner.partner_id, partnersList, personMasterList, 1)}`);
    $('#btnFormSubmit').show();
    $('#formMode').val('UPDATE');

    populatePartnerPersonFields(person);
    $('#formPersonId').val(person.person_id || partner.person_id).prop('readonly', true);

    $('#formPartnerId')
        .val(partner.partner_id)
        .prop('readonly', true);

    $('#formCurrentRankId, #formHighestRankId')
        .prop('disabled', true);
    $('#badgeRankLockCur, #badgeRankLockHigh').show();

    $('#formMemberNo').val(partner.member_no || '');
    $('#formCountryCode').val(partner.country_code || 'TW');
    $('#formIsOurTeam').val(partner.is_our_team || 'Y');
    $('#formRelationType').val(partner.relation_type || '下線');
    $('#formLeaderTitle').val(partner.leader_title || '');
    $('#formAccountHolderType').val(partner.account_holder_type || '個人經營者');
    $('#formOperationMode').val(partner.operation_mode || '個人經營');
    $('#formUplineLinkType').val(partner.upline_link_type || '直屬已知').trigger('change');
    if (partner.upline_link_type === '已知人數斷層') {
        const parentId = partner.placement_id || partner.sponsor_id;
        const directRel = orgRelationsList.find(r =>
            r.ancestor_id === parentId &&
            r.descendant_id === partner.partner_id &&
            r.depth > 1
        );
        $('#formGapCount').val(directRel ? (directRel.depth - 1) : 1);
    }
    $('#formNodeNature').val(partner.node_nature || '常態夥伴');
    $('#formCurrentRankId').val(partner.current_rank_id || '').trigger('change');
    $('#formHighestRankId').val(partner.highest_rank_id || '').trigger('change');
    $('#formSponsorId').val(partner.sponsor_id || '').trigger('change');
    $('#formPlacementId').val(partner.placement_id || '').trigger('change');
    $('#formKnownMentorId').val(partner.known_mentor_id || '').trigger('change');
    $('#formSpousePartnerId').val(partner.spouse_partner_id || '').trigger('change');
    $('#formActivityLevel').val(partner.activity_level || '');
    $('#formMemberStatus').val(partner.member_status || '');
    $('#formOperatorStatus').val(partner.operator_status || '活躍').trigger('change');
    $('#formWorkStatus').val(partner.work_status || '');
    $('#formStatusChangeReason').val(partner.status_change_reason || '');
    $('#formSuccessorPartnerId').val(partner.successor_partner_id || '').trigger('change');
    $('#formSurrenderedToUplineId').val(partner.surrendered_to_upline_id || '').trigger('change');
    $('#formJoiningMotive').val(partner.joining_motive || '');

    // 日精度 YYYY/MM/DD 欄位：透過 AppDate.toInput 補零轉為 YYYY-MM-DD 塞入表單
    $('#formJoinDate').val(AppDate.toInput(partner.join_date));
    $('#formRenewalDueDate').val(AppDate.toInput(partner.renewal_due_date));
    $('#formLastOrderDate').val(AppDate.toInput(partner.last_order_date));

    // 月精度 YYYY-MM 欄位：退出/解約年月轉為 YYYY-MM (支援 input[type="month"] 或 text)
    $('#formExitDate').val(AppDate.toInputMonth(partner.exit_date));

    const gender = person.gender || '男';
    const avatar = partner.avatar_url || person.avatar_url || '';
    $('#formAvatarUrl').val(avatar);
    $('#formPreviewAvatar').attr('src', avatar || getDefaultAvatar(gender));

    $('#formTeamSkills').val(partner.team_skills || '');
    $('#formTeamNotes').val(partner.team_notes || '');

    $('#partnerEditTabs button:first').tab('show');
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPartnerDetail')).show();
};

function openPartnerModalForView(partnerId) {
    const partner = partnersList.find(p => p.partner_id === partnerId);
    if (!partner) {
        AppToast.warning(`找不到夥伴資料：${partnerId}`);
        return;
    }
    const person = getPersonMaster(partner.person_id);
    const gender = person.gender || '男';
    const avatarUrl = partner.avatar_url || person.avatar_url || getDefaultAvatar(gender);
    const currentRank = getRankInfo(partner.current_rank_id);
    const highestRank = getRankInfo(partner.highest_rank_id);
    const dispName = EntityResolver.partner(partner.partner_id, partnersList, personMasterList, 1);

    $('#viewHeaderId').text(`[${partner.partner_id} / ${person.person_id || '無個人ID'}]`);
    $('#viewAvatar').attr('src', avatarUrl);
    $('#viewNameTitle').text(dispName);
    $('#viewNameDisplay').html(formatEmpty(person.display_name));
    $('#viewNameZh').html(formatEmpty(person.name_zh));
    $('#viewNameEn').html(formatEmpty(person.name_en));
    $('#viewNamePref').html(formatEmpty(person.preferred_name));

    $('#viewCountryBadge').html(UIBadges.common.country(partner.country_code));
    $('#viewCurrentRankBadge').html(`<i class="${currentRank.badge_icon_class} me-1"></i>${currentRank.rank_name_zh}`).css({
        'background-color': '#130e24',
        'border': `1px solid ${currentRank.badge_color_hex}`,
        'color': currentRank.badge_color_hex
    });

    $('#viewRelationBadge').html(UIBadges.partner.relation(partner.relation_type, partner.partner_id));
    $('#viewOperationBadge').html(UIBadges.partner.operationMode(partner));
    $('#viewOfficialRank').html(UIBadges.rank.badge(highestRank));
    $('#viewStatusPair').html(`${UIBadges.partner.memberStatus(partner.member_status)} ${UIBadges.partner.operatorStatus(partner.operator_status)} ${UIBadges.partner.workStatus(partner.work_status)}`);

    if (partner.leader_title) {
        $('#viewLeaderTitle').text(partner.leader_title).show();
    } else {
        $('#viewLeaderTitle').hide();
    }

    $('#viewPersonId').html(formatEmpty(person.person_id));
    $('#viewIdentityUsage').html(`${formatEmpty(person.identity_type, '夥伴')} / ${formatEmpty(person.usage_identity, '消費者')}`);

    const birthdayDisplay = AppDate.toDisplay(person.birthday, '');
    const age = AppDate.calculateAge(person.birthday, person.deceased_date);
    const ageStr = (age !== null) ? ` (${age} 歲)` : '';

    const bDayText = birthdayDisplay && birthdayDisplay !== '-' ? `${birthdayDisplay}${ageStr}` : '未填生日';
    $('#viewGenderBirthdayAge').html(`${formatEmpty(gender)} ‧ ${formatEmpty(bDayText)}`);
    $('#viewNationalityEthnicity').html(`${formatEmpty(person.nationality, '中華民國')} ‧ ${formatEmpty(person.ethnicity, '華人')}`);
    $('#viewMaritalStatus').html(formatEmpty(person.marital_status, '未填寫'));

    if (person.life_status === '身故') {
        const dDate = person.deceased_date ? ` (${AppDate.toDisplay(person.deceased_date)})` : '';
        $('#viewLifeStatus').html(`<span class="badge badge-danger"><i class="fa-solid fa-ribbon me-1"></i>身故</span>${dDate}`);
    } else {
        $('#viewLifeStatus').html('<span class="badge badge-success-subtle"><i class="fa-solid fa-heart me-1"></i>存活</span>');
    }
    
    const hometownText = person.hometown ? `${person.hometown} → ` : '';
    const residenceFull = person.current_residence ? `${hometownText}${person.current_residence}` : (person.hometown || '');
    $('#viewResidence').html(formatEmpty(residenceFull, '未設定'));
    $('#viewContactAddress').html(formatEmpty(person.contact_address, '未填寫'));
    $('#viewMetDate').html(formatEmpty(AppDate.toDisplay(person.met_date, '')));
    $('#viewMetReason').html(formatEmpty(person.met_reason, '未填寫'));
    $('#viewHealthStatus').html(UIBadges.person.healthStatus(person.health_status));
    $('#viewFinancialStatus').html(UIBadges.person.financialStatus(person.financial_status));

    const memberNoStr = partner.member_no ? `(${escapeHtml(partner.member_no)})` : '';
    $('#viewPartnerMemberNo').html(`${escapeHtml(partner.partner_id)} ${memberNoStr}`);
    $('#viewMarketTeam').html(`${UIBadges.common.country(partner.country_code)} ${partner.is_our_team === 'Y' ? '<span class="text-success ms-1">⭐️ 直轄</span>' : '<span class="text-secondary ms-1">🌐 旁線</span>'}`);
    $('#viewSponsor').html(partner.sponsor_id ? `${escapeHtml(EntityResolver.partner(partner.sponsor_id, partnersList, personMasterList, 1))} (${escapeHtml(partner.sponsor_id)})` : '<span class="text-muted">無 (頂層節點)</span>');
    $('#viewPlacement').html(partner.placement_id ? `${escapeHtml(EntityResolver.partner(partner.placement_id, partnersList, personMasterList, 1))} (${escapeHtml(partner.placement_id)})` : '<span class="text-muted">無</span>');
    $('#viewMentor').html(partner.known_mentor_id ? `${escapeHtml(EntityResolver.partner(partner.known_mentor_id, partnersList, personMasterList, 1))} (${escapeHtml(partner.known_mentor_id)})` : '<span class="text-muted">無特定指派</span>');
    $('#viewAccountOpMode').html(`${formatEmpty(partner.account_holder_type, '個人經營者')} / ${formatEmpty(partner.operation_mode, '個人經營')}`);
    $('#viewOperatorWorkStatus').html(`${UIBadges.partner.operatorStatus(partner.operator_status)} ${UIBadges.partner.workStatus(partner.work_status)}`);
    $('#viewLinkNodeNature').html(`${formatEmpty(partner.upline_link_type, '直屬已知')} / ${formatEmpty(partner.node_nature, '常態夥伴')}`);
    
    const motiveMap = {
        'HEALTH': '體質調養',
        'PART_TIME': '兼職副業',
        'FULL_TIME': '全職創業',
        'RELATION': '人情支持'
    };
    const motiveText = motiveMap[partner.joining_motive] || partner.joining_motive || '';
    $('#viewJoiningMotive').html(motiveText ? UIBadges.common.custom({ text: motiveText, className: 'badge-info-subtle' }) : '<span class="text-muted">未填寫</span>');

    $('#viewJoinDate').html(formatEmpty(AppDate.toDisplay(partner.join_date, '')));
    $('#viewRenewalDueDate').html(formatEmpty(AppDate.toDisplay(partner.renewal_due_date, '')));
    const lastOrderDisplay = AppDate.toDisplay(partner.last_order_date, '-');
    const exitDateDisplay = partner.exit_date ? AppDate.toYearMonth(partner.exit_date, '-', '-') : '-';
    $('#viewOrderExitDates').html(`${lastOrderDisplay} / <span class="text-warning">${exitDateDisplay}</span>`);

    const starMap = ['非藍鑽', '一星藍鑽', '二星藍鑽', '三星藍鑽', '四星藍鑽', '五星藍鑽', '六星藍鑽', '耀星藍鑽'];
    const starLevelNum = parseInt(partner.diamond_star_level, 10) || 0;
    const starBadge = starLevelNum > 0 
        ? `<span class="badge badge-info-subtle"><i class="fa-solid fa-gem me-1"></i>${starMap[starLevelNum] || (starLevelNum + '星')}</span>` 
        : '<span class="text-secondary small">非藍鑽</span>';
    const evalDateText = partner.star_eval_eligible_date ? `<span class="ms-1 small">(${partner.star_eval_eligible_date})</span>` : '';
    $('#viewDiamondStarEval').html(`${starBadge} ${evalDateText}`);

    $('#viewStatusChangeReason').html(formatEmpty(partner.status_change_reason, '無異動紀錄'));

    const successorName = EntityResolver.partner(partner.successor_partner_id, partnersList, personMasterList, 1);
    const surrenderedName = EntityResolver.partner(partner.surrendered_to_upline_id, partnersList, personMasterList, 1);

    if (!successorName && !surrenderedName) {
        $('#viewSuccessorSurrendered').html('<span class="text-muted">無</span>');
    } else {
        const succHtml = successorName ? `<span class="text-info"><i class="fa-solid fa-user-check me-1"></i>承接：${escapeHtml(successorName)}</span>` : '';
        const surrHtml = surrenderedName ? `<span class="text-warning ms-1"><i class="fa-solid fa-code-merge me-1"></i>歸併：${escapeHtml(surrenderedName)}</span>` : '';
        $('#viewSuccessorSurrendered').html(`${succHtml} ${surrHtml}`);
    }

    $('#viewPhone').html(person.phone ? `<a href="tel:${escapeHtml(person.phone)}" class="text-info text-decoration-none">${escapeHtml(person.phone)}</a>` : '<span class="text-muted">未填寫</span>');
    $('#viewEmail').html(person.email ? `<a href="mailto:${escapeHtml(person.email)}" class="text-info text-decoration-none">${escapeHtml(person.email)}</a>` : '<span class="text-muted">未填寫</span>');

    const $contactsWrap = $('#viewContactsListWrap').empty();
    const contacts = personContactsList.filter(c => c.person_id === person.person_id);
    if (contacts.length > 0) {
        contacts.forEach(c => {
            const isPrimaryBadge = c.is_primary === 'Y' ? '<span class="badge badge-success-subtle ms-1" style="font-size: 0.65rem;">主要</span>' : '';
            const safeVal = escapeHtml(c.contact_value);
            const isSafeHttp = /^https?:\/\//i.test(String(c.contact_value || '').trim());
            const valHtml = isSafeHttp
                ? `<a href="${safeVal}" target="_blank" rel="noopener noreferrer" class="text-info text-decoration-none text-truncate" style="max-width: 140px;">${safeVal}</a>`
                : `<span class="text-white">${safeVal}</span>`;

            $contactsWrap.append(`
                <div class="d-flex justify-content-between align-items-center py-1 border-bottom border-secondary border-opacity-10">
                    <span class="text-secondary"><i class="fa-solid fa-tag text-primary me-1"></i>${escapeHtml(c.platform_name)} (${escapeHtml(c.category)})${isPrimaryBadge}</span>
                    <div class="text-end">
                        ${valHtml}
                        ${c.notes ? `<div class="text-muted" style="font-size: 0.72rem;">${escapeHtml(c.notes)}</div>` : ''}
                    </div>
                </div>
            `);
        });
    } else {
        $contactsWrap.append('<span class="text-muted small">無其他社群通訊紀錄</span>');
    }

    const langs = personLanguagesList.filter(l => l.person_id === person.person_id);
    UI.renderLanguageList('#viewLanguagesListWrap', langs, '無語言評級紀錄');

    const educationHtml = `${formatEmpty(person.graduated_school, '未填寫')} / ${formatEmpty(person.highest_education, '未填寫')} / ${UIBadges.person.graduationStatus(person.graduation_status)}`;
    $('#viewEducation').html(educationHtml);

    $('#viewOccupation').html(formatEmpty(person.occupation_background, '未填寫'));

    if (partner.team_skills && partner.team_skills.trim() !== '') {
        $('#viewSkillsTags').html(partner.team_skills.split(',').map(s => `<span class="badge badge-primary-subtle mx-2">${escapeHtml(s.trim())}</span>`).join(' '));
    } else {
        $('#viewSkillsTags').html('<span class="text-muted small">無專長標籤</span>');
    }

    $('#viewCareerEducationNotes').html(formatEmpty(person.career_education_notes, '暫無學經歷備註。'));
    $('#viewHealthNotes').html(formatEmpty(person.health_notes, '暫無健康備註。'));
    $('#viewFinancialNotes').html(formatEmpty(person.financial_notes, '暫無財務備註。'));
    $('#viewConsumptionNotes').html(formatEmpty(person.consumption_notes, '暫無消費備註。'));
    $('#viewNotes').html(formatEmpty(person.notes, '暫無個人備註。'));
    $('#viewTeamNotes').html(formatEmpty(partner.team_notes, '暫無團隊備註。'));

    $('#btnViewToEdit').off('click').on('click', function () {
        bootstrap.Modal.getInstance(document.getElementById('modalPartnerView'))?.hide();
        setTimeout(() => { openPartnerModalForEdit(partnerId); }, 250);
    });

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalPartnerView')).show();
};

// ============================================================================
// 13. 寫入、刪除與雙向原子持久化 (CRUD Operations)
// ============================================================================
function getFormTrimVal(selector, defaultVal = '') {
    const val = $(selector).val();
    return (val !== undefined && val !== null) ? String(val).trim() : defaultVal;
}

async function syncOrgRelationsRecord(descendantId, ancestorId, linkType, gapCount, relationLine, currentUser, nowStr) {
    if (!descendantId) return;
    const silentOpt = { silent: true };
    const targetLine = relationLine || '安置排線';

    const getNextAutoIncrementId = () => {
        if (!orgRelationsList || orgRelationsList.length === 0) return 1;
        const validIds = orgRelationsList
            .map(r => parseInt(String(r.id).replace(/\D/g, ''), 10))
            .filter(n => !isNaN(n));
        return validIds.length > 0 ? Math.max(...validIds) + 1 : 1;
    };

    // 1. 確保「自體參照」存在 (descendant -> descendant, depth = 0)
    let selfRel = orgRelationsList.find(r => 
        r.ancestor_id === descendantId && 
        r.descendant_id === descendantId &&
        r.relation_line === targetLine
    );
    if (!selfRel) {
        const selfId = String(getNextAutoIncrementId());
        const selfRow = [
            selfId, descendantId, descendantId, 0, 'Y', '精確血緣',
            targetLine, descendantId, currentUser, nowStr, currentUser, nowStr
        ];
        await SheetAdapter.createRow(SHEET_NAMES.RELATIONS, selfId, selfRow, GAS_DEPLOY_ID.ORG, silentOpt);
        orgRelationsList.push({
            id: selfId, ancestor_id: descendantId, descendant_id: descendantId,
            depth: 0, is_depth_exact: 'Y', link_nature: '精確血緣',
            relation_line: targetLine, path_trace: descendantId
        });
    }

    // 2. 若無上線（頂層節點），清理過往祖先鏈後結束
    if (!ancestorId || ancestorId === 'ROOT' || ancestorId === 'SYSTEM_ROOT' || linkType === '體系頂層') {
        const oldAncestors = orgRelationsList.filter(r => 
            r.descendant_id === descendantId && 
            r.ancestor_id !== descendantId &&
            r.relation_line === targetLine
        );
        for (const old of oldAncestors) {
            await SheetAdapter.deleteRow(SHEET_NAMES.RELATIONS, old.id, GAS_DEPLOY_ID.ORG, silentOpt).catch(err => { console.warn('[org-partners] 雲端同步異常:', err); });
        }
        orgRelationsList = orgRelationsList.filter(r => !(r.descendant_id === descendantId && r.ancestor_id !== descendantId && r.relation_line === targetLine));
        return;
    }

    // 3. 計算直屬上線與本人的間隔代數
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

    // 4. 清理本人在該線路下既有的非自體祖先關係
    const oldRels = orgRelationsList.filter(r => 
        r.descendant_id === descendantId && 
        r.ancestor_id !== descendantId &&
        r.relation_line === targetLine
    );
    for (const old of oldRels) {
        await SheetAdapter.deleteRow(SHEET_NAMES.RELATIONS, old.id, GAS_DEPLOY_ID.ORG, silentOpt).catch(err => { console.warn('[org-partners] 雲端同步異常:', err); });
    }
    orgRelationsList = orgRelationsList.filter(r => !(r.descendant_id === descendantId && r.ancestor_id !== descendantId && r.relation_line === targetLine));

    // 5. 檢索上線的所有祖先（包含上線自體 depth=0），批次建立「祖先 -> 本人」完整閉包鏈
    const ancestorRows = orgRelationsList.filter(r => 
        r.descendant_id === ancestorId && 
        r.relation_line === targetLine
    );

    for (const aRow of ancestorRows) {
        const targetId = String(getNextAutoIncrementId());
        const totalDepth = aRow.depth + directDepth;
        const totalExact = (aRow.is_depth_exact === 'Y' && isDirectExact === 'Y') ? 'Y' : 'N';
        const totalNature = (aRow.ancestor_id === ancestorId) ? directLinkNature : aRow.link_nature;
        const trace = `${aRow.path_trace}/${descendantId}`;

        const newRow = [
            targetId, aRow.ancestor_id, descendantId, totalDepth, totalExact,
            totalNature, targetLine, trace, currentUser, nowStr, currentUser, nowStr
        ];
        await SheetAdapter.createRow(SHEET_NAMES.RELATIONS, targetId, newRow, GAS_DEPLOY_ID.ORG, silentOpt);
        orgRelationsList.push({
            id: targetId, ancestor_id: aRow.ancestor_id, descendant_id: descendantId,
            depth: totalDepth, is_depth_exact: totalExact, link_nature: totalNature,
            relation_line: targetLine, path_trace: trace
        });
    }
}

async function savePartnerRecord(e) {
    e.preventDefault();

    // ========================================================================
    // 1. 表單必填檢核與 AppToast 提示（依頁籤順序檢核）
    // ========================================================================

    // 【分頁 1：個人主檔檢核】
    const nameZh = getFormTrimVal('#formNameZh');
    const nameEn = getFormTrimVal('#formNameEn');
    const preferredName = getFormTrimVal('#formPreferredName');

    // 中文姓名 / 英文姓名 / 常用稱呼 擇一必填
    if (!nameZh && !nameEn && !preferredName) {
        AppToast.warning('「中文姓名」、「英文姓名」、「常用稱呼 / 暱稱」請至少填寫一項！');
        $('#tabPerson').tab('show');
        $('#formNameZh').focus();
        return;
    }

    // 【分頁 2：夥伴組織檢核】
    const countryCode = getFormTrimVal('#formCountryCode');
    const activityLevel = getFormTrimVal('#formActivityLevel');
    const uplineLinkType = getFormTrimVal('#formUplineLinkType');
    const gapCount = parseInt(getFormTrimVal('#formGapCount', '0'), 10);

    if (!countryCode) {
        AppToast.warning('請選擇「所屬國家市場」！');
        $('#tabOrg').tab('show');
        $('#formCountryCode').focus();
        return;
    }

    if (!activityLevel) {
        AppToast.warning('請選擇「團隊參與度」！');
        $('#tabOrg').tab('show');
        $('#formActivityLevel').focus();
        return;
    }

    if (uplineLinkType === '已知人數斷層' && (!gapCount || gapCount < 1)) {
        AppToast.warning('上線連結為「已知人數斷層」，請填寫「中間間隔人數」（至少 1 人）！');
        $('#tabOrg').tab('show');
        $('#formGapCount').focus();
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

    // ========================================================================
    // 2. 主鍵檢核與審計欄位保護
    // ========================================================================
    const mode = $('#formMode').val();
    let personId = getFormTrimVal('#formPersonId');
    let partnerId = getFormTrimVal('#formPartnerId');

    if (mode === 'CREATE') {
        if (!personId || personMasterList.some(p => p.person_id === personId)) {
            personId = generateNextPersonId();
            $('#formPersonId').val(personId);
        }
        if (!partnerId || partnersList.some(p => p.partner_id === partnerId)) {
            partnerId = generateNextPartnerId();
            $('#formPartnerId').val(partnerId);
        }
    } else {
        const existingPartner = partnersList.find(p => p.partner_id === partnerId);
        if (!existingPartner) {
            AppToast.error('無法識別的成員主鍵，禁止變更！');
            return;
        }
        personId = existingPartner.person_id;
    }

    const currentUser = getCurrentUser();
    const nowStr = AppDate.now('full');
    const existingPerson = personMasterList.find(p => p.person_id === personId);
    const existingPartner = partnersList.find(p => p.partner_id === partnerId);

    // ★ 修復 Bug 13：更新時保留原有建立者與建立時間，避免審計日誌遭操作者覆蓋
    const personCreatedBy = (mode === 'UPDATE' && existingPerson) ? (existingPerson.created_by || currentUser) : currentUser;
    const personCreatedAt = (mode === 'UPDATE' && existingPerson) ? (existingPerson.created_at || nowStr) : nowStr;
    const partnerCreatedBy = (mode === 'UPDATE' && existingPartner) ? (existingPartner.created_by || currentUser) : currentUser;
    const partnerCreatedAt = (mode === 'UPDATE' && existingPartner) ? (existingPartner.created_at || nowStr) : nowStr;

    // ★ 修復 Bug 12：日期全量標準化清洗（避免直接讀取表單原生連字號字串存入資料庫）
    const birthdayVal = AppDate.toSheet(getFormTrimVal('#formBirthday'));
    const deceasedDateVal = AppDate.toSheet(getFormTrimVal('#formDeceasedDate'));
    const metDateVal = AppDate.toSheet(getFormTrimVal('#formMetDate'));

    const joinDateVal = AppDate.toSheet(getFormTrimVal('#formJoinDate'));
    const renewalDueDateVal = AppDate.toSheet(getFormTrimVal('#formRenewalDueDate'));
    const lastOrderDateVal = AppDate.toSheet(getFormTrimVal('#formLastOrderDate'));

    const exitDateRaw = getFormTrimVal('#formExitDate');
    const exitDateVal = exitDateRaw ? AppDate.toYearMonth(exitDateRaw, '-', '') : '';

    // ========================================================================
    // 3. 經營權狀態與對偶參數提取（修復 Bug 1 雙向主副對齊）
    // ========================================================================
    const accountHolderType = getFormTrimVal('#formAccountHolderType', '個人經營者');
    const spousePartnerId = getFormTrimVal('#formSpousePartnerId');
    let operationMode = getFormTrimVal('#formOperationMode', '個人經營');
    let officialAccountPartnerId = '';

    let currentRankVal = getFormTrimVal('#formCurrentRankId');
    let highestRankVal = getFormTrimVal('#formHighestRankId');

    if (accountHolderType === '共同經營者') {
        operationMode = '共同經營';
        officialAccountPartnerId = spousePartnerId || partnerId;
        if (spousePartnerId) {
            const primaryPartner = partnersList.find(p => p.partner_id === spousePartnerId || p.member_no === spousePartnerId);
            if (primaryPartner) {
                currentRankVal = primaryPartner.current_rank_id || currentRankVal;
                highestRankVal = primaryPartner.highest_rank_id || highestRankVal;
            }
        }
    } else if (accountHolderType === '主要經營者') {
        operationMode = '共同經營';
        officialAccountPartnerId = partnerId;
    } else {
        officialAccountPartnerId = partnerId;
    }

    // ========================================================================
    // 4. 封裝「個人主檔」資料列 (37 欄位，寫入 PSN)
    // ========================================================================
    const personRowArray = [
        personId,
        nameZh,
        nameEn,
        preferredName,
        getFormTrimVal('#formDisplayName'),
        getFormTrimVal('#formIdentityType', '潛在客戶'),
        getFormTrimVal('#formUsageIdentity', '經營者'),
        getFormTrimVal('#formGender', '未填'),
        birthdayVal,
        deceasedDateVal,
        getFormTrimVal('#formLifeStatus', '存活'),
        getFormTrimVal('#formMaritalStatus', ''),
        getFormTrimVal('#formNationality', '中華民國'),
        getFormTrimVal('#formEthnicity', '華人'),
        getFormTrimVal('#formHometown'),
        getFormTrimVal('#formCurrentResidence'),
        getFormTrimVal('#formPhone'),
        getFormTrimVal('#formEmail'),
        getFormTrimVal('#formContactAddress'),
        metDateVal,
        getFormTrimVal('#formMetReason'),
        getFormTrimVal('#formHighestEducation'),
        getFormTrimVal('#formGraduatedSchool'),
        getFormTrimVal('#formGraduationStatus'),
        getFormTrimVal('#formOccupationBackground'),
        getFormTrimVal('#formHealthStatus', '待了解'),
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

    // ========================================================================
    // 5. 封裝「夥伴主檔」資料列 (39 欄位，寫入 ORG)
    // ========================================================================
    const diamondStarLevel = (mode === 'UPDATE' && existingPartner) ? (existingPartner.diamond_star_level || 0) : 0;
    const starEvalEligibleDate = (mode === 'UPDATE' && existingPartner) ? (existingPartner.star_eval_eligible_date || '') : '';

    const partnerRowArray = [
        partnerId,
        personId,
        getFormTrimVal('#formMemberNo'),
        getFormTrimVal('#formLeaderTitle'),
        accountHolderType,
        officialAccountPartnerId,
        operationMode,
        spousePartnerId,
        getFormTrimVal('#formNodeNature', '常態夥伴'),
        getFormTrimVal('#formSponsorId'),
        getFormTrimVal('#formPlacementId'),
        getFormTrimVal('#formKnownMentorId'),
        getFormTrimVal('#formUplineLinkType', '直屬已知'),
        currentRankVal,
        highestRankVal,
        diamondStarLevel,
        starEvalEligibleDate,
        getFormTrimVal('#formCountryCode', 'TW'),
        getFormTrimVal('#formIsOurTeam', 'Y'),
        getFormTrimVal('#formRelationType', '下線'),
        getFormTrimVal('#formActivityLevel'),
        getFormTrimVal('#formMemberStatus'),
        getFormTrimVal('#formOperatorStatus', '活躍'),
        getFormTrimVal('#formWorkStatus'),
        getFormTrimVal('#formStatusChangeReason'),
        getFormTrimVal('#formSuccessorPartnerId'),
        getFormTrimVal('#formSurrenderedToUplineId'),
        getFormTrimVal('#formJoiningMotive'),
        getFormTrimVal('#formTeamSkills'),
        getFormTrimVal('#formTeamNotes'),
        joinDateVal,          // ★ 修復 Bug 12: 嚴格填入標準化清洗值
        renewalDueDateVal,    // ★ 修復 Bug 12: 嚴格填入標準化清洗值
        lastOrderDateVal,     // ★ 修復 Bug 12: 嚴格填入標準化清洗值
        exitDateVal,          // ★ 修復 Bug 12: 嚴格填入標準化清洗值
        getFormTrimVal('#formAvatarUrl'),
        partnerCreatedBy,
        partnerCreatedAt,
        currentUser,
        nowStr
    ];

    // ========================================================================
    // 6. 收集動態通訊資料列與語言矩陣
    // ========================================================================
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
                contactId,
                personId,
                platform,
                category,
                val,
                isPrimary,
                notes,
                currentUser,
                nowStr,
                currentUser,
                nowStr
            ]);

            newContactsObjects.push({
                contact_id: contactId,
                person_id: personId,
                platform_name: platform,
                category: category,
                contact_value: val,
                is_primary: isPrimary,
                notes: notes,
                created_by: currentUser,
                created_at: nowStr,
                modified_by: currentUser,
                modified_at: nowStr
            });
        }
    });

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
                langId,
                personId,
                langName,
                listening,
                speaking,
                reading,
                writing,
                notes,
                currentUser,
                nowStr,
                currentUser,
                nowStr
            ]);

            newLanguagesObjects.push({
                lang_id: langId,
                person_id: personId,
                language_name: langName,
                listening_level: listening,
                speaking_level: speaking,
                reading_level: reading,
                writing_level: writing,
                notes: notes,
                created_by: currentUser,
                created_at: nowStr,
                modified_by: currentUser,
                modified_at: nowStr
            });
        }
    });

    const ancestorId = getFormTrimVal('#formPlacementId') || getFormTrimVal('#formSponsorId');
    const linkType = getFormTrimVal('#formUplineLinkType', '直屬已知');
    const relationLine = getFormTrimVal('#formRelationLine', '安置排線');

    const btnSubmit = $('#btnFormSubmit');
    const silentOpt = { silent: true };

    AppLoading.show('<i class="fa-solid fa-cloud-arrow-up text-primary me-1"></i>正在平行同步全域組織與檔案...', '資料庫寫入中');

    try {
        btnSubmit.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>儲存寫入中...');

        // 1. 清理舊子表記錄 (通訊與語言使用 GAS_DEPLOY_ID.PSN)
        const deletePromises = [];
        personContactsList.filter(c => c.person_id === personId).forEach(c => {
            if (c.contact_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.CONTACTS, c.contact_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(err => { console.warn('[org-partners] 雲端同步異常:', err); }));
        });
        personLanguagesList.filter(l => l.person_id === personId).forEach(l => {
            if (l.lang_id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.LANGUAGES, l.lang_id, GAS_DEPLOY_ID.PSN, silentOpt).catch(err => { console.warn('[org-partners] 雲端同步異常:', err); }));
        });
        if (deletePromises.length > 0) await Promise.all(deletePromises);

        // 2. 雙向端點分流寫入主檔 (個人寫入 PSN，夥伴寫入 ORG)
        const writePromises = [];
        const personExists = personMasterList.some(p => p.person_id === personId);
        if (personExists) {
            writePromises.push(SheetAdapter.updateRow(SHEET_NAMES.PERSONS, personId, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt));
        } else {
            writePromises.push(SheetAdapter.createRow(SHEET_NAMES.PERSONS, personId, personRowArray, GAS_DEPLOY_ID.PSN, silentOpt));
        }
        if (mode === 'CREATE') {
            writePromises.push(SheetAdapter.createRow(SHEET_NAMES.PARTNERS, partnerId, partnerRowArray, GAS_DEPLOY_ID.ORG, silentOpt));
        } else {
            writePromises.push(SheetAdapter.updateRow(SHEET_NAMES.PARTNERS, partnerId, partnerRowArray, GAS_DEPLOY_ID.ORG, silentOpt));
        }

        // 3. ★ 修復 Bug 9：對偶配偶反向連動與解綁回復防護
        if (spousePartnerId && accountHolderType !== '個人經營者') {
            const spousePartner = partnersList.find(p => p.partner_id === spousePartnerId || p.member_no === spousePartnerId);
            if (spousePartner) {
                let targetSpouseHolderType = (accountHolderType === '共同經營者') ? '主要經營者' : '共同經營者';
                let targetSpouseMode = '共同經營';
                let targetSpouseOfficialId = (targetSpouseHolderType === '主要經營者') ? spousePartner.partner_id : partnerId;

                if (spousePartner.spouse_partner_id !== partnerId || 
                    spousePartner.account_holder_type !== targetSpouseHolderType || 
                    spousePartner.operation_mode !== targetSpouseMode ||
                    spousePartner.official_account_partner_id !== targetSpouseOfficialId) {
                    
                    spousePartner.spouse_partner_id = partnerId;
                    spousePartner.account_holder_type = targetSpouseHolderType;
                    spousePartner.operation_mode = targetSpouseMode;
                    spousePartner.official_account_partner_id = targetSpouseOfficialId;
                    spousePartner.modified_by = currentUser;
                    spousePartner.modified_at = nowStr;

                    const spouseRowArray = buildPartnerRowArrayFromObject(spousePartner);
                    writePromises.push(SheetAdapter.updateRow(SHEET_NAMES.PARTNERS, spousePartner.partner_id, spouseRowArray, GAS_DEPLOY_ID.ORG, silentOpt));
                }
            }
        } else if (existingPartner && existingPartner.spouse_partner_id && (!spousePartnerId || accountHolderType === '個人經營者')) {
            // 原共同經營解綁或改回個人經營者，清除前配偶單向綁定
            const formerSpouse = partnersList.find(p => p.partner_id === existingPartner.spouse_partner_id);
            if (formerSpouse && formerSpouse.spouse_partner_id === partnerId) {
                formerSpouse.spouse_partner_id = '';
                formerSpouse.account_holder_type = '個人經營者';
                formerSpouse.operation_mode = '個人經營';
                formerSpouse.official_account_partner_id = formerSpouse.partner_id;
                formerSpouse.modified_by = currentUser;
                formerSpouse.modified_at = nowStr;

                const rolledSpouseRow = buildPartnerRowArrayFromObject(formerSpouse);
                writePromises.push(SheetAdapter.updateRow(SHEET_NAMES.PARTNERS, formerSpouse.partner_id, rolledSpouseRow, GAS_DEPLOY_ID.ORG, silentOpt));
            }
        }

        // 4. 動態子表寫入 (PSN 端點)
        contactRows.forEach(nc => writePromises.push(SheetAdapter.createRow(SHEET_NAMES.CONTACTS, nc[0], nc, GAS_DEPLOY_ID.PSN, silentOpt)));
        languageRows.forEach(nl => writePromises.push(SheetAdapter.createRow(SHEET_NAMES.LANGUAGES, nl[0], nl, GAS_DEPLOY_ID.PSN, silentOpt)));

        // 5. 組織關係閉包表寫入 (★ 修復 Bug 2：全世代展開與自體參照深度更新)
        writePromises.push(syncOrgRelationsRecord(partnerId, ancestorId, linkType, gapCount, relationLine, currentUser, nowStr));

        await Promise.all(writePromises);

        // 6. 前端記憶體快取就地更新
        const patchedPerson = parsePersonMasterTable([personRowArray])[0];
        const pIdx = personMasterList.findIndex(p => p.person_id === personId);
        if (pIdx >= 0) personMasterList[pIdx] = patchedPerson; else personMasterList.push(patchedPerson);

        const patchedPartner = parsePartnersTable([partnerRowArray])[0];
        const ptIdx = partnersList.findIndex(p => p.partner_id === partnerId);
        if (ptIdx >= 0) partnersList[ptIdx] = patchedPartner; else partnersList.push(patchedPartner);

        personContactsList = personContactsList.filter(c => c.person_id !== personId).concat(newContactsObjects);
        personLanguagesList = personLanguagesList.filter(l => l.person_id !== personId).concat(newLanguagesObjects);

        // 7. 全域校準夫妻共同經營雙向屬性 (★ 修復 Bug 1)
        syncCoOperatorStatusAndRelations();

        AppLoading.hide();
        bootstrap.Modal.getInstance(document.getElementById('modalPartnerDetail'))?.hide();
        const savedDisplayName = nameZh || nameEn || preferredName || getFormTrimVal('#formDisplayName') || partnerId;
        renderAllViews();
        AppToast.success(`成員【${savedDisplayName}】檔案與配偶連動狀態已成功儲存！`);
    } catch (err) {
        console.error('寫入試算表失敗:', err);
        AppLoading.hide();
        AppToast.error('寫入試算表失敗: ' + err.message);
    } finally {
        btnSubmit.prop('disabled', false).html('<i class="fa-solid fa-floppy-disk me-1"></i>儲存');
    }
}

async function deletePartnerRecord(partnerId) {
    const partner = partnersList.find(p => p.partner_id === partnerId);
    if (!partner) return;
    const personId = partner.person_id;
    const dispName = EntityResolver.partner(partner.partner_id, partnersList, personMasterList, 1);
    const spouseId = partner.spouse_partner_id;

    AppDialog.confirm(
        `確定要自雲端試算表中移除成員【${dispName} (${partnerId})】嗎？<br><small class="text-warning">此操作僅移除夥伴主檔與組織排線，個人主檔將予以保留。若該夥伴為共同經營者，關聯配偶將自動回復為「個人經營」狀態。</small>`,
        async function () {
            AppLoading.show('<i class="fa-solid fa-spinner fa-spin text-danger me-1"></i>正在刪除夥伴主檔並連動回復配偶權益...', '雲端同步處理');
            try {
                const deletePromises = [];
                const silentOpt = { silent: true };

                // 1. 僅刪除「夥伴主檔」（由 ORG_GAS 執行）
                deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.PARTNERS, partnerId, GAS_DEPLOY_ID.ORG, silentOpt));

                // 2. 刪除組織關係閉包表（由 ORG_GAS 執行）
                orgRelationsList.filter(r => r.ancestor_id === partnerId || r.descendant_id === partnerId).forEach(rel => {
                    if (rel.id) deletePromises.push(SheetAdapter.deleteRow(SHEET_NAMES.RELATIONS, rel.id, GAS_DEPLOY_ID.ORG, silentOpt).catch(err => { console.warn('[org-partners] 雲端同步異常:', err); }));
                });

                // 3. 配偶回復寫入（由 ORG_GAS 執行）
                if (spouseId) {
                    const spouse = partnersList.find(p => p.partner_id === spouseId || p.member_no === spouseId);
                    if (spouse && spouse.spouse_partner_id === partnerId) {
                        spouse.spouse_partner_id = '';
                        spouse.account_holder_type = '個人經營者';
                        spouse.operation_mode = '個人經營';
                        spouse.official_account_partner_id = spouse.partner_id;
                        spouse.modified_by = getCurrentUser();
                        spouse.modified_at = AppDate.now('full');

                        const rolledSpouseRow = buildPartnerRowArrayFromObject(spouse);
                        deletePromises.push(SheetAdapter.updateRow(SHEET_NAMES.PARTNERS, spouse.partner_id, rolledSpouseRow, GAS_DEPLOY_ID.ORG, silentOpt));
                    }
                }

                await Promise.all(deletePromises);

                // 4. 本地記憶體清理：僅移除夥伴與排線，不清理個人主檔 (personMasterList / 通訊 / 語言)
                partnersList = partnersList.filter(p => p.partner_id !== partnerId);
                orgRelationsList = orgRelationsList.filter(r => r.ancestor_id !== partnerId && r.descendant_id !== partnerId);

                renderAllViews();
                AppToast.success(`成員【${dispName}】夥伴資格已移除，個人主檔已妥善保留！`);
            } catch (err) {
                console.error('刪除夥伴失敗:', err);
                AppToast.error('刪除夥伴失敗: ' + err.message);
            } finally {
                AppLoading.hide();
            }
        },
        {
            title: '確認移除夥伴資格',
            confirmText: '確認移除',
            confirmClass: 'btn-danger'
        }
    );
};
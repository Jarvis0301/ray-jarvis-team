/**
 * ============================================================================
 * 人脈關係戰術控制台 (psn-relations.js)
 * 整合家庭關係 (PSN.FAMILY_RELATIONS)、個人主檔 (PSN.PERSON)、
 * 組織血緣 (ORG.PARTNERS / ORG.RELATIONS) 與客戶名單 (CRM.CUSTOMERS)
 * ============================================================================
 */

// ============================================================================
// 1. 核心常數與全域狀態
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
    FAMILY_RELATIONS: APP_CONFIG.SHEET_NAMES.PSN.FAMILY_RELATIONS,
    PARTNERS: APP_CONFIG.SHEET_NAMES.ORG.PARTNERS,
    RELATIONS: APP_CONFIG.SHEET_NAMES.ORG.RELATIONS,
    CUSTOMERS: APP_CONFIG.SHEET_NAMES.CRM.CUSTOMERS
};

const BASE_RELATION_TYPES = [
    '配偶', '母子', '母女', '父子', '父女',
    '兄弟', '姊妹', '兄妹', '姊弟', '祖孫',
    '婆媳', '岳婿', '親戚', '親友', '合夥人', '其他'
];

const DEFAULT_AVATARS = {
    '男': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '女': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    '其他': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '未填': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150'
};

let personMasterList = [];
let familyRelationsList = [];
let partnersList = [];
let orgRelationsList = [];
let customersList = [];

let personMap = new Map();
let partnerByPersonMap = new Map();
let partnerByIdMap = new Map();
let customerByPersonMap = new Map();

let filterDockCtrl = null;
let dataTableInstance = null;
let chartInstances = {};
let graphZoomLevel = 1;
let currentGraphCenterPersonId = '';
let currentGraphLayerMode = 'all';

// ============================================================================
// 2. 生命週期與事件綁定
// ============================================================================
window.addEventListener('AppReady', async function () {
    if (window.SheetAdapter) {
        SheetAdapter.init(GAS_DEPLOY_ID.PSN);
    }
    bindEvents();
    await fetchGoogleSheetsData();
});

function bindEvents() {
    if (window.UI && typeof UI.initResponsiveFilterDock === 'function') {
        filterDockCtrl = UI.initResponsiveFilterDock({
            keywordSelector: '#filter-keyword'
        });
    }

    // 篩選條件變更事件
    $('.form-filter-control').on('change', function () {
        refreshView();
    });

    $('#filter-keyword').on('input', function () {
        refreshView();
    });

    $('#btnClearKeyword').on('click', function () {
        $('#filter-keyword').val('').trigger('input');
    });

    $('#btnResetFilters').on('click', function () {
        $('#filter-relation-type').val('ALL');
        $('#filter-identity-type').val('ALL');
        $('#filter-cohabiting').val('ALL');
        $('#filter-decision-role').val('ALL');
        $('#filter-region').val('ALL');
        $('#filter-conversion').val('ALL');
        $('#filter-keyword').val('');
        refreshView();
    });

    // 頁籤切換時重繪對應視圖
    $('button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#container-table-view' && dataTableInstance) {
            dataTableInstance.columns.adjust();
        } else if (target === '#container-graph-view') {
            renderRelationGraph();
        } else if (target === '#container-charts-view') {
            renderCharts();
        }
    });

    // 互動圖表中心人物與圖層切換
    $('#select-graph-center').on('change', function () {
        currentGraphCenterPersonId = $(this).val() || '';
        renderRelationGraph();
    });

    $('input[name="graphLayerMode"]').on('change', function () {
        currentGraphLayerMode = $(this).val() || 'all';
        renderRelationGraph();
    });

    // 表單人物選擇連動家戶長與保健決策人選項
    $('#form-person-id, #form-related-person-id').on('change', function () {
        syncHouseholdAndDecisionDropdowns();
    });

    // 表單送出儲存
    $('#relationEditForm').on('submit', async function (e) {
        e.preventDefault();
        await saveRelation();
    });
}

// ============================================================================
// 3. 雲端試算表資料讀取
// ============================================================================
async function fetchGoogleSheetsData() {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i> 正在讀取雲端資料庫...', '載入中...');
    try {
        const [personRows, familyRows, partnerRows, orgRelRows, custRows] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.PERSONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PSN, SHEET_NAMES.FAMILY_RELATIONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.PARTNERS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.ORG, SHEET_NAMES.RELATIONS).catch(() => []),
            fetchGoogleSheetCsv(SPREADSHEET_ID.CRM, SHEET_NAMES.CUSTOMERS).catch(() => [])
        ]);

        personMasterList = personRows.map(r => ({
            person_id: getVal(r, 0),
            name_zh: getVal(r, 1),
            name_en: getVal(r, 2),
            preferred_name: getVal(r, 3),
            display_name: getVal(r, 4),
            identity_type: getVal(r, 5, '潛在客戶'),
            usage_identity: getVal(r, 6, '消費者'),
            gender: getVal(r, 7, '未填'),
            current_residence: getVal(r, 15),
            phone: getVal(r, 16),
            avatar_url: getVal(r, 27)
        })).filter(p => p.person_id);

        familyRelationsList = familyRows.map(r => ({
            relation_id: getVal(r, 0),
            person_id: getVal(r, 1),
            related_person_id: getVal(r, 2),
            relation_type: getVal(r, 3),
            household_head_person_id: getVal(r, 4),
            health_decision_maker_id: getVal(r, 5),
            is_cohabiting: normalizeYesNoFlag(getVal(r, 6)),
            notes: getVal(r, 7),
            created_by: getVal(r, 8),
            created_at: getVal(r, 9),
            modified_by: getVal(r, 10),
            modified_at: getVal(r, 11)
        })).filter(f => f.relation_id && f.person_id && f.related_person_id);

        partnersList = partnerRows.map(r => ({
            partner_id: getVal(r, 0),
            person_id: getVal(r, 1),
            member_no: getVal(r, 2),
            is_our_team: getVal(r, 4),
            relation_type: getVal(r, 5),
            operator_status: getVal(r, 9)
        })).filter(p => p.partner_id && p.person_id);

        orgRelationsList = orgRelRows.map((r, idx) => ({
            id: getVal(r, 0, String(idx + 1)),
            ancestor_id: getVal(r, 1),
            descendant_id: getVal(r, 2),
            depth: parseInt(getVal(r, 3, '0'), 10) || 0,
            link_nature: getVal(r, 5, '精確血緣'),
            relation_line: getVal(r, 6, '安置排線')
        })).filter(rel => rel.ancestor_id && rel.descendant_id);

        customersList = custRows.map(r => ({
            customer_id: getVal(r, 0),
            person_id: getVal(r, 1),
            customer_type: getVal(r, 2),
            conversion_stage: getVal(r, 3)
        })).filter(c => c.customer_id && c.person_id);

        rebuildIndexes();
        initDropdowns();
        refreshView();
    } catch (err) {
        console.error('[psn-relations] 讀取雲端試算表失敗:', err);
        AppToast.error('讀取人脈關係資料失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

// ============================================================================
// 4. 索引建置與工具函式
// ============================================================================
function rebuildIndexes() {
    personMap = new Map();
    personMasterList.forEach(p => personMap.set(p.person_id, p));

    partnerByPersonMap = new Map();
    partnerByIdMap = new Map();
    partnersList.forEach(pt => {
        partnerByPersonMap.set(pt.person_id, pt);
        partnerByIdMap.set(pt.partner_id, pt);
    });

    customerByPersonMap = new Map();
    customersList.forEach(c => {
        customerByPersonMap.set(c.person_id, c);
    });
}

function normalizeYesNoFlag(val) {
    const s = String(val || '').trim().toUpperCase();
    if (s === 'Y' || s === 'YES' || s === 'TRUE' || s === '1' || s === '是') return 'Y';
    if (s === 'N' || s === 'NO' || s === 'FALSE' || s === '0' || s === '否') return 'N';
    return '';
}

function getPersonDisplayName(personId) {
    if (!personId) return '未指定';
    const p = personMap.get(personId);
    if (!p) return personId;
    if (window.EntityResolver && typeof EntityResolver.person === 'function') {
        return EntityResolver.person(p, personMasterList, 1) || p.name_zh || p.display_name || personId;
    }
    return p.display_name || p.name_zh || p.name_en || personId;
}

function getPersonAvatar(person) {
    if (!person) return DEFAULT_AVATARS['未填'];
    return person.avatar_url || DEFAULT_AVATARS[person.gender] || DEFAULT_AVATARS['未填'];
}

function getIdentityBadgeHtml(person) {
    if (!person) return '<span class="badge badge-gray-subtle">未知</span>';
    if (person.identity_type === '親友家屬') {
        return '<span class="badge badge-purple-subtle">親友家屬</span>';
    }
    if (window.UIBadges && UIBadges.person && typeof UIBadges.person.identityType === 'function') {
        return UIBadges.person.identityType(person.identity_type);
    }
    return `<span class="badge badge-gray-subtle">${escapeHtml(person.identity_type || '未設定')}</span>`;
}

function getCohabitingBadgeHtml(flag) {
    if (flag === 'Y') return '<span class="badge badge-teal"><i class="fa-solid fa-house-circle-check me-1"></i> 同住</span>';
    if (flag === 'N') return '<span class="badge badge-gray-subtle">非同住</span>';
    return '<span class="badge badge-outline-gray">未設定</span>';
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function generateNextFamilyRelationId() {
    const seqNumbers = familyRelationsList.map(f => {
        const match = String(f.relation_id || '').match(/(\d+)$/);
        return match ? parseInt(match[1], 10) : 0;
    }).filter(n => !isNaN(n));
    const maxSeq = seqNumbers.length > 0 ? Math.max(...seqNumbers) : 0;
    return `FAM-${String(maxSeq + 1).padStart(4, '0')}`;
}

function initDropdowns() {
    // 關係類型（合併基準選單與雲端現有值）
    const existingTypes = familyRelationsList.map(f => (f.relation_type || '').trim()).filter(Boolean);
    const mergedTypes = Array.from(new Set([...BASE_RELATION_TYPES, ...existingTypes]));
    const curFilterType = $('#filter-relation-type').val() || 'ALL';
    $('#filter-relation-type').empty().append('<option value="ALL">全部類型</option>');
    $('#form-relation-type').empty().append('<option value="">請選擇關係類型</option>');
    mergedTypes.forEach(t => {
        const safeT = escapeHtml(t);
        $('#filter-relation-type').append(`<option value="${safeT}">${safeT}</option>`);
        $('#form-relation-type').append(`<option value="${safeT}">${safeT}</option>`);
    });
    $('#filter-relation-type').val(mergedTypes.includes(curFilterType) ? curFilterType : 'ALL');

    // 地區篩選
    const regionSelect = $('#filter-region');
    const currentRegion = regionSelect.val() || 'ALL';
    const regions = Array.from(new Set(personMasterList.map(p => (p.current_residence || '').trim()).filter(Boolean))).sort();
    regionSelect.empty().append('<option value="ALL">全部地區</option>');
    regions.forEach(reg => {
        regionSelect.append(`<option value="${escapeHtml(reg)}">${escapeHtml(reg)}</option>`);
    });
    regionSelect.val(regions.includes(currentRegion) ? currentRegion : 'ALL');

    // 表單人物選單 & 圖譜中心人物選單
    const personOptionsHtml = ['<option value="">請選擇自然人...</option>'];
    personMasterList.forEach(p => {
        const label = `${getPersonDisplayName(p.person_id)} (${p.person_id})`;
        personOptionsHtml.push(`<option value="${escapeHtml(p.person_id)}">${escapeHtml(label)}</option>`);
    });
    $('#form-person-id').html(personOptionsHtml.join(''));
    $('#form-related-person-id').html(personOptionsHtml.join(''));

    // 圖譜中心人物選單（優先列出有關聯的人物）
    const relatedIds = new Set();
    familyRelationsList.forEach(f => {
        relatedIds.add(f.person_id);
        relatedIds.add(f.related_person_id);
    });
    const $graphSelect = $('#select-graph-center');
    const prevCenter = currentGraphCenterPersonId || $graphSelect.val();
    $graphSelect.empty();
    const graphCandidates = personMasterList.filter(p => relatedIds.has(p.person_id));
    const listForGraph = graphCandidates.length > 0 ? graphCandidates : personMasterList;
    listForGraph.forEach(p => {
        const label = `${getPersonDisplayName(p.person_id)} (${p.person_id})`;
        $graphSelect.append(`<option value="${escapeHtml(p.person_id)}">${escapeHtml(label)}</option>`);
    });
    if (prevCenter && listForGraph.some(p => p.person_id === prevCenter)) {
        currentGraphCenterPersonId = prevCenter;
    } else if (listForGraph.length > 0) {
        currentGraphCenterPersonId = listForGraph[0].person_id;
    }
    $graphSelect.val(currentGraphCenterPersonId);
}

// ============================================================================
// 5. 篩選引擎與整合重繪 (refreshView)
// ============================================================================
function getFilteredRelations() {
    const relType = $('#filter-relation-type').val() || 'ALL';
    const identityType = $('#filter-identity-type').val() || 'ALL';
    const cohabiting = $('#filter-cohabiting').val() || 'ALL';
    const decisionRole = $('#filter-decision-role').val() || 'ALL';
    const region = $('#filter-region').val() || 'ALL';
    const conversion = $('#filter-conversion').val() || 'ALL';
    const keyword = ($('#filter-keyword').val() || '').trim().toLowerCase();

    return familyRelationsList.filter(f => {
        const pA = personMap.get(f.person_id);
        const pB = personMap.get(f.related_person_id);

        if (relType !== 'ALL' && f.relation_type !== relType) return false;

        if (identityType !== 'ALL') {
            const matchA = pA && pA.identity_type === identityType;
            const matchB = pB && pB.identity_type === identityType;
            if (!matchA && !matchB) return false;
        }

        if (cohabiting === 'Y' && f.is_cohabiting !== 'Y') return false;
        if (cohabiting === 'N' && f.is_cohabiting !== 'N') return false;
        if (cohabiting === 'UNSET' && f.is_cohabiting !== '') return false;

        if (decisionRole === 'HAS_DM' && !f.health_decision_maker_id) return false;
        if (decisionRole === 'HAS_HEAD' && !f.household_head_person_id) return false;
        if (decisionRole === 'MISSING_DM' && f.health_decision_maker_id) return false;

        if (region !== 'ALL') {
            const regA = pA ? pA.current_residence : '';
            const regB = pB ? pB.current_residence : '';
            if (regA !== region && regB !== region) return false;
        }

        if (conversion !== 'ALL') {
            const hasPartner = partnerByPersonMap.has(f.person_id) || partnerByPersonMap.has(f.related_person_id);
            const hasCustomer = customerByPersonMap.has(f.person_id) || customerByPersonMap.has(f.related_person_id);
            const hasProspect = (pA && (pA.identity_type === '親友家屬' || pA.identity_type.includes('潛在'))) ||
                                (pB && (pB.identity_type === '親友家屬' || pB.identity_type.includes('潛在')));
            if (conversion === 'HAS_PROSPECT' && !hasProspect) return false;
            if (conversion === 'HAS_PARTNER' && !hasPartner) return false;
            if (conversion === 'HAS_CUSTOMER' && !hasCustomer) return false;
        }

        if (keyword) {
            const searchable = [
                f.relation_id,
                f.person_id,
                f.related_person_id,
                f.relation_type,
                f.notes,
                getPersonDisplayName(f.person_id),
                getPersonDisplayName(f.related_person_id),
                getPersonDisplayName(f.household_head_person_id),
                getPersonDisplayName(f.health_decision_maker_id)
            ].join(' ').toLowerCase();
            if (!searchable.includes(keyword)) return false;
        }

        return true;
    });
}

function refreshView() {
    const filtered = getFilteredRelations();
    updateHudStats(filtered);
    renderHouseholdCards(filtered);
    renderRelationsDataTable(filtered);

    const activeTab = $('.nav-link.active').attr('data-bs-target');
    if (activeTab === '#container-graph-view') {
        renderRelationGraph();
    } else if (activeTab === '#container-charts-view') {
        renderCharts(filtered);
    }

    if (filterDockCtrl && typeof filterDockCtrl.refresh === 'function') {
        filterDockCtrl.refresh();
    }
}

// ============================================================================
// 6. HUD 指標更新
// ============================================================================
function updateHudStats(filteredList) {
    const households = new Set();
    const decisionMakers = new Set();
    const relatedPersonIds = new Set();
    let cohabitingCount = 0;

    filteredList.forEach(f => {
        const hhKey = f.household_head_person_id || [f.person_id, f.related_person_id].sort().join('_');
        households.add(hhKey);
        if (f.health_decision_maker_id) decisionMakers.add(f.health_decision_maker_id);
        if (f.is_cohabiting === 'Y') cohabitingCount++;
        relatedPersonIds.add(f.person_id);
        relatedPersonIds.add(f.related_person_id);
    });

    let crossRoleCount = 0;
    let prospectFamilyCount = 0;
    relatedPersonIds.forEach(pid => {
        const p = personMap.get(pid);
        const isPartner = partnerByPersonMap.has(pid);
        const isCustomer = customerByPersonMap.has(pid);
        if (isPartner && isCustomer) crossRoleCount++;
        if (p && !isPartner && !isCustomer && (p.identity_type === '親友家屬' || p.identity_type.includes('潛在'))) {
            prospectFamilyCount++;
        }
    });

    $('#hud-total-relations').text(filteredList.length);
    $('#hud-total-households').text(households.size);
    $('#hud-decision-makers').text(decisionMakers.size);
    $('#hud-cohabiting-count').text(cohabitingCount);
    $('#hud-cross-role-count').text(crossRoleCount);
    $('#hud-prospect-family-count').text(prospectFamilyCount);
}

// ============================================================================
// 7. 視圖 1：家戶／人脈卡片渲染
// ============================================================================
function renderHouseholdCards(filteredList) {
    const $grid = $('#relation-cards-grid');
    $grid.empty();

    if (filteredList.length === 0) {
        $('#relationCardsCount').text(0);
        $grid.html(`
            <div class="col-12 text-center text-muted py-5">
                <i class="fa-solid fa-folder-open fa-2x mb-2 opacity-50"></i>
                <div>目前沒有符合篩選條件的人脈關係資料</div>
            </div>
        `);
        return;
    }

    // 依家戶長或中心人物分組
    const groupsMap = new Map();
    filteredList.forEach(f => {
        const groupKey = f.household_head_person_id || f.person_id;
        if (!groupsMap.has(groupKey)) {
            groupsMap.set(groupKey, {
                headId: groupKey,
                isExplicitHead: Boolean(f.household_head_person_id),
                relations: [],
                memberIds: new Set(),
                decisionMakerIds: new Set(),
                hasCohabiting: false
            });
        }
        const g = groupsMap.get(groupKey);
        g.relations.push(f);
        g.memberIds.add(f.person_id);
        g.memberIds.add(f.related_person_id);
        if (f.health_decision_maker_id) g.decisionMakerIds.add(f.health_decision_maker_id);
        if (f.is_cohabiting === 'Y') g.hasCohabiting = true;
    });

    $('#relationCardsCount').text(groupsMap.size);

    groupsMap.forEach(group => {
        const headPerson = personMap.get(group.headId);
        const headName = getPersonDisplayName(group.headId);
        const memberBadgesHtml = Array.from(group.memberIds).map(pid => {
            const p = personMap.get(pid);
            const isDm = group.decisionMakerIds.has(pid);
            const isPartner = partnerByPersonMap.has(pid);
            const isCustomer = customerByPersonMap.has(pid);
            return `
                <div class="household-member-item d-flex align-items-center justify-content-between gap-2">
                    <div class="d-flex align-items-center gap-2 min-w-0">
                        <img src="${escapeHtml(getPersonAvatar(p))}" alt="${escapeHtml(getPersonDisplayName(pid))}" class="member-avatar-sm">
                        <div class="min-w-0">
                            <div class="fw-bold text-light text-truncate small">
                                ${escapeHtml(getPersonDisplayName(pid))}
                                ${isDm ? '<span class="badge badge-warning ms-1" title="保健決策人"><i class="fa-solid fa-crown me-1"></i> 決策人</span>' : ''}
                            </div>
                            <div class="d-flex flex-wrap gap-1 mt-1">
                                ${getIdentityBadgeHtml(p)}
                                ${isPartner ? '<span class="badge badge-outline-cyan">已入會</span>' : ''}
                                ${isCustomer ? '<span class="badge badge-outline-teal">有消費</span>' : ''}
                            </div>
                        </div>
                    </div>
                    <button type="button" class="btn btn-outline-info btn-sm rounded-pill px-2 py-0 flex-shrink-0" onclick="focusPersonInGraph('${escapeHtml(pid)}')" title="於人脈圖檢視">
                        <i class="fa-solid fa-diagram-project"></i>
                    </button>
                </div>
            `;
        }).join('');

        const relationRowsHtml = group.relations.map(rel => `
            <div class="d-flex align-items-center justify-content-between small py-1 border-bottom border-secondary border-opacity-10">
                <div class="text-truncate">
                    <span class="text-key me-1">${escapeHtml(rel.relation_id)}</span>
                    <span class="text-light">${escapeHtml(getPersonDisplayName(rel.person_id))}</span>
                    <span class="badge badge-purple-subtle mx-1">${escapeHtml(rel.relation_type)}</span>
                    <span class="text-light">${escapeHtml(getPersonDisplayName(rel.related_person_id))}</span>
                </div>
                <div class="d-flex align-items-center gap-1 flex-shrink-0">
                    ${getCohabitingBadgeHtml(rel.is_cohabiting)}
                    <button type="button" class="btn btn-link btn-sm text-info p-0 ms-1" onclick="openRelationViewModal('${escapeHtml(rel.relation_id)}')" title="檢視詳情">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                </div>
            </div>
        `).join('');

        const cardHtml = `
            <div class="col-12 col-md-6 col-xl-4">
                <article class="household-card">
                    <header class="d-flex align-items-start justify-content-between gap-2 pb-2 mb-2 border-bottom border-secondary border-opacity-25">
                        <div>
                            <div class="d-flex align-items-center gap-2">
                                <span class="fw-bold text-white fs-6">
                                    <i class="fa-solid fa-house-user text-primary me-1"></i> ${escapeHtml(headName)} 家戶群組
                                </span>
                            </div>
                            <div class="text-secondary small mt-1">
                                ${group.isExplicitHead ? '指定家戶長' : '中心人物'}：${escapeHtml(headPerson?.current_residence || '地區未填')}
                            </div>
                        </div>
                        <div class="d-flex flex-column align-items-end gap-1">
                            <span class="badge badge-outline-primary">${group.memberIds.size} 位成員</span>
                            ${group.hasCohabiting ? '<span class="badge badge-teal-subtle">可合併配送</span>' : ''}
                        </div>
                    </header>

                    <div class="d-flex flex-column gap-2 mb-3">
                        ${memberBadgesHtml}
                    </div>

                    <div class="mt-auto pt-2 border-top border-secondary border-opacity-25">
                        <div class="text-secondary small fw-bold mb-1">關聯明細（${group.relations.length} 筆）</div>
                        <div class="d-flex flex-column gap-1">
                            ${relationRowsHtml}
                        </div>
                    </div>
                </article>
            </div>
        `;
        $grid.append(cardHtml);
    });
}

// ============================================================================
// 8. 視圖 2：DataTables 關係清冊（物件資料直載）
// ============================================================================
function renderRelationsDataTable(filteredList) {
    const tableData = filteredList.map(f => ({
        relation_id: f.relation_id,
        person_id: f.person_id,
        person_name: getPersonDisplayName(f.person_id),
        relation_type: f.relation_type,
        related_person_id: f.related_person_id,
        related_person_name: getPersonDisplayName(f.related_person_id),
        household_head: f.household_head_person_id ? getPersonDisplayName(f.household_head_person_id) : '未指定',
        health_dm: f.health_decision_maker_id ? getPersonDisplayName(f.health_decision_maker_id) : '未指定',
        is_cohabiting: f.is_cohabiting,
        notes: f.notes || '--',
        modified_at: f.modified_at || f.created_at || ''
    }));

    if ($.fn.DataTable.isDataTable('#relations-datatable')) {
        dataTableInstance.clear().rows.add(tableData).draw(false);
        dataTableInstance.columns.adjust();
        return;
    }

    dataTableInstance = $('#relations-datatable').DataTable({
        data: tableData,
        scrollX: true,
        autoWidth: true,
        responsive: false,
        order: [[0, 'desc']],
        language: {
            url: 'https://cdn.datatables.net/plug-ins/2.0.3/i18n/zh-HANT.json'
        },
        columns: [
            {
                data: 'relation_id',
                render: (data) => `<a href="javascript:void(0)" class="text-key fw-bold text-decoration-none" onclick="openRelationViewModal('${escapeHtml(data)}')">${escapeHtml(data)}</a>`
            },
            {
                data: 'person_name',
                render: (data, type, row) => {
                    const p = personMap.get(row.person_id);
                    return `<div class="d-flex align-items-center gap-2"><span>${escapeHtml(data)}</span>${getIdentityBadgeHtml(p)}</div>`;
                }
            },
            {
                data: 'relation_type',
                render: (data) => `<span class="badge badge-purple-subtle">${escapeHtml(data)}</span>`
            },
            {
                data: 'related_person_name',
                render: (data, type, row) => {
                    const p = personMap.get(row.related_person_id);
                    return `<div class="d-flex align-items-center gap-2"><span>${escapeHtml(data)}</span>${getIdentityBadgeHtml(p)}</div>`;
                }
            },
            {
                data: 'household_head',
                render: (data) => escapeHtml(data)
            },
            {
                data: 'health_dm',
                render: (data) => data !== '未指定'
                    ? `<span class="text-warning fw-bold"><i class="fa-solid fa-crown me-1"></i> ${escapeHtml(data)}</span>`
                    : '<span class="text-secondary">未指定</span>'
            },
            {
                data: 'is_cohabiting',
                render: (data) => getCohabitingBadgeHtml(data)
            },
            {
                data: 'notes',
                render: (data) => `<span class="text-truncate d-inline-block" style="max-width: 180px;" title="${escapeHtml(data)}">${escapeHtml(data)}</span>`
            },
            {
                data: 'modified_at',
                render: (data, type) => {
                    if (window.AppDate && typeof AppDate.dtRender === 'function') {
                        return AppDate.dtRender(data, type, 'D');
                    }
                    return escapeHtml(data || '--');
                }
            },
            {
                data: 'relation_id',
                orderable: false,
                className: 'text-end',
                render: (id) => `
                    <div class="d-inline-flex align-items-center gap-1">
                        <button type="button" class="btn btn-outline-info btn-sm rounded-pill px-2" onclick="openRelationViewModal('${escapeHtml(id)}')" title="查看詳情">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        <div class="dropdown d-inline-block">
                            <button type="button" class="btn btn-outline-secondary btn-sm rounded-pill px-2" data-bs-toggle="dropdown" aria-expanded="false" title="更多操作">
                                <i class="fa-solid fa-ellipsis-vertical"></i>
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end">
                                <li><a class="dropdown-item" href="javascript:void(0)" onclick="openRelationModalForEdit('${escapeHtml(id)}')"><i class="fa-solid fa-pen-to-square text-warning me-1"></i> 編輯關係</a></li>
                                <li><hr class="dropdown-divider"></li>
                                <li><a class="dropdown-item text-danger" href="javascript:void(0)" onclick="deleteRelation('${escapeHtml(id)}')"><i class="fa-solid fa-trash-can me-1"></i> 刪除關係</a></li>
                            </ul>
                        </div>
                    </div>
                `
            }
        ]
    });
}

// ============================================================================
// 9. 視圖 3：互動式人脈拓撲圖
// ============================================================================
function focusPersonInGraph(personId) {
    currentGraphCenterPersonId = personId;
    $('#select-graph-center').val(personId);
    const graphTabEl = document.getElementById('tab-graph');
    if (graphTabEl) {
        bootstrap.Tab.getOrCreateInstance(graphTabEl).show();
    }
    renderRelationGraph();
}

function zoomRelationGraph(delta) {
    graphZoomLevel = Math.min(1.6, Math.max(0.6, +(graphZoomLevel + delta).toFixed(1)));
    applyGraphZoom();
}

function resetRelationGraphZoom() {
    graphZoomLevel = 1;
    applyGraphZoom();
}

function applyGraphZoom() {
    $('#relation-graph-stage').css('transform', `scale(${graphZoomLevel})`);
    $('#graph-zoom-level-text').text(`${Math.round(graphZoomLevel * 100)}%`);
}

function renderRelationGraph() {
    const $stage = $('#relation-graph-stage');
    $stage.empty();

    if (!currentGraphCenterPersonId || !personMap.has(currentGraphCenterPersonId)) {
        $stage.html('<div class="d-flex h-100 align-items-center justify-content-center text-secondary">請先建立自然人與人脈關係資料</div>');
        return;
    }

    const centerPerson = personMap.get(currentGraphCenterPersonId);
    const nodesMap = new Map();
    const edges = [];

    // 1. 收集家庭親屬關係連線
    if (currentGraphLayerMode === 'all' || currentGraphLayerMode === 'family') {
        familyRelationsList.forEach(f => {
            if (f.person_id === currentGraphCenterPersonId || f.related_person_id === currentGraphCenterPersonId) {
                const targetId = f.person_id === currentGraphCenterPersonId ? f.related_person_id : f.person_id;
                if (targetId && personMap.has(targetId)) {
                    nodesMap.set(targetId, personMap.get(targetId));
                    edges.push({
                        targetId,
                        label: f.relation_type,
                        layer: 'family',
                        isDecisionMaker: f.health_decision_maker_id === targetId
                    });
                }
            }
        });
    }

    // 2. 收集組織直屬血緣連線（depth === 1）
    if (currentGraphLayerMode === 'all' || currentGraphLayerMode === 'org') {
        const centerPartner = partnerByPersonMap.get(currentGraphCenterPersonId);
        if (centerPartner) {
            orgRelationsList.forEach(rel => {
                if (rel.depth !== 1) return;
                let otherPartnerId = null;
                let dirLabel = '';
                if (rel.descendant_id === centerPartner.partner_id) {
                    otherPartnerId = rel.ancestor_id;
                    dirLabel = `上線（${rel.relation_line}）`;
                } else if (rel.ancestor_id === centerPartner.partner_id) {
                    otherPartnerId = rel.descendant_id;
                    dirLabel = `下線（${rel.relation_line}）`;
                }
                if (otherPartnerId) {
                    const otherPartner = partnerByIdMap.get(otherPartnerId);
                    if (otherPartner && personMap.has(otherPartner.person_id)) {
                        nodesMap.set(otherPartner.person_id, personMap.get(otherPartner.person_id));
                        edges.push({
                            targetId: otherPartner.person_id,
                            label: dirLabel,
                            layer: 'org',
                            isDecisionMaker: false
                        });
                    }
                }
            });
        }
    }

    const cx = 480;
    const cy = 300;
    const radiusX = 320;
    const radiusY = 210;

    let svgLinesHtml = '';
    let nodesHtml = '';
    let edgeLabelsHtml = '';

    // 中心節點
    nodesHtml += buildGraphNodeHtml(centerPerson, cx, cy, true, false);

    const neighbors = Array.from(nodesMap.values());
    if (neighbors.length === 0) {
        edgeLabelsHtml += `<div class="graph-edge-label" style="left: ${cx}px; top: ${cy + 90}px;">此人物在目前圖層尚無關聯節點</div>`;
    } else {
        neighbors.forEach((neighbor, idx) => {
            const angle = (2 * Math.PI * idx) / neighbors.length - Math.PI / 2;
            const nx = Math.round(cx + radiusX * Math.cos(angle));
            const ny = Math.round(cy + radiusY * Math.sin(angle));

            const relEdges = edges.filter(e => e.targetId === neighbor.person_id);
            const hasFamily = relEdges.some(e => e.layer === 'family');
            const hasOrg = relEdges.some(e => e.layer === 'org');
            const isDm = relEdges.some(e => e.isDecisionMaker);
            const strokeColor = hasFamily && hasOrg ? '#f59e0b' : (hasFamily ? '#8b5cf6' : '#06b6d4');
            const dashAttr = hasOrg && !hasFamily ? 'stroke-dasharray="6,4"' : '';

            svgLinesHtml += `<line x1="${cx}" y1="${cy}" x2="${nx}" y2="${ny}" stroke="${strokeColor}" stroke-width="2.2" stroke-opacity="0.75" ${dashAttr} />`;

            const lx = Math.round((cx + nx) / 2);
            const ly = Math.round((cy + ny) / 2);
            const combinedLabel = relEdges.map(e => e.label).join(' / ');
            edgeLabelsHtml += `<div class="graph-edge-label" style="left: ${lx}px; top: ${ly}px;">${escapeHtml(combinedLabel)}</div>`;

            nodesHtml += buildGraphNodeHtml(neighbor, nx, ny, false, isDm);
        });
    }

    const legendHtml = `
        <div class="graph-legend-bar">
            <span><i class="fa-solid fa-circle text-warning me-1"></i> 中心焦點人物</span>
            <span><i class="fa-solid fa-minus text-primary me-1"></i> 家庭親屬線</span>
            <span><i class="fa-solid fa-minus text-info me-1"></i> 組織血緣線</span>
            <span class="text-secondary">點擊任一節點可切換為中心人物</span>
        </div>
    `;

    $stage.html(`
        <svg class="relation-graph-svg" viewBox="0 0 960 620">${svgLinesHtml}</svg>
        ${edgeLabelsHtml}
        ${nodesHtml}
        ${legendHtml}
    `);
    applyGraphZoom();
}

function buildGraphNodeHtml(person, x, y, isCenter, isDecisionMaker) {
    const cls = ['graph-node'];
    if (isCenter) cls.push('is-center');
    if (isDecisionMaker) cls.push('is-decision-maker');
    const name = getPersonDisplayName(person.person_id);
    return `
        <div class="${cls.join(' ')}" style="left: ${x}px; top: ${y}px;" onclick="focusPersonInGraph('${escapeHtml(person.person_id)}')">
            <div class="d-flex align-items-center gap-2">
                <img src="${escapeHtml(getPersonAvatar(person))}" alt="${escapeHtml(name)}" class="member-avatar-sm">
                <div class="min-w-0">
                    <div class="fw-bold text-white small text-truncate">${escapeHtml(name)}</div>
                    <div class="text-key" style="font-size: 0.7rem;">${escapeHtml(person.person_id)}</div>
                </div>
            </div>
            <div class="mt-1 d-flex flex-wrap gap-1">
                ${getIdentityBadgeHtml(person)}
                ${isDecisionMaker ? '<span class="badge badge-warning"><i class="fa-solid fa-crown me-1"></i> 決策</span>' : ''}
            </div>
        </div>
    `;
}

// ============================================================================
// 10. 視圖 4：Chart.js 統計圖表
// ============================================================================
function renderCharts(filteredList) {
    const list = filteredList || getFilteredRelations();
    const chartTextColor = '#f5f3ff';
    const gridColor = 'rgba(139, 92, 246, 0.15)';
    const palette = ['#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#ec4899', '#3b82f6', '#a855f7', '#14b8a6', '#f97316'];

    // 1. 關係類型分佈 (橫條圖)
    const typeCounts = {};
    list.forEach(f => {
        const t = f.relation_type || '未分類';
        typeCounts[t] = (typeCounts[t] || 0) + 1;
    });
    drawChart('chart-relation-types', 'bar', {
        labels: Object.keys(typeCounts),
        datasets: [{
            label: '關係筆數',
            data: Object.values(typeCounts),
            backgroundColor: palette[0],
            borderRadius: 6
        }]
    }, {
        indexAxis: 'y',
        plugins: { legend: { display: false } },
        scales: {
            x: { ticks: { color: chartTextColor, stepSize: 1, precision: 0, font: { size: 12 } }, grid: { color: gridColor } },
            y: { ticks: { color: chartTextColor, font: { size: 12 } }, grid: { display: false } }
        }
    });

    // 2. 同住狀態比例 (Doughnut)
    let cohabY = 0;
    let cohabN = 0;
    let cohabUnset = 0;
    list.forEach(f => {
        if (f.is_cohabiting === 'Y') cohabY++;
        else if (f.is_cohabiting === 'N') cohabN++;
        else cohabUnset++;
    });
    drawChart('chart-cohabiting-split', 'doughnut', {
        labels: ['同住（可合併配送）', '非同住', '未設定'],
        datasets: [{
            data: [cohabY, cohabN, cohabUnset],
            backgroundColor: ['#10b981', '#64748b', '#475569'],
            borderWidth: 0
        }]
    }, {
        plugins: { legend: { position: 'bottom', labels: { color: chartTextColor, font: { size: 12 } } } }
    });

    // 3. 關聯成員身分結構 (Bar)
    const memberIds = new Set();
    const dmIds = new Set();
    list.forEach(f => {
        memberIds.add(f.person_id);
        memberIds.add(f.related_person_id);
        if (f.health_decision_maker_id) dmIds.add(f.health_decision_maker_id);
    });

    const idCounts = {};
    memberIds.forEach(pid => {
        const p = personMap.get(pid);
        const t = p ? (p.identity_type || '未設定') : '未設定';
        idCounts[t] = (idCounts[t] || 0) + 1;
    });
    drawChart('chart-member-identities', 'bar', {
        labels: Object.keys(idCounts),
        datasets: [{
            label: '人數',
            data: Object.values(idCounts),
            backgroundColor: palette[1],
            borderRadius: 6
        }]
    }, {
        plugins: { legend: { display: false } },
        scales: {
            x: { ticks: { color: chartTextColor, font: { size: 12 } }, grid: { display: false } },
            y: { ticks: { color: chartTextColor, stepSize: 1, precision: 0, font: { size: 12 } }, grid: { color: gridColor } }
        }
    });

    // 4. 保健決策人身分分佈 (Doughnut)
    const dmRoleCounts = {};
    dmIds.forEach(pid => {
        const p = personMap.get(pid);
        const t = p ? (p.identity_type || '未設定') : '未設定';
        dmRoleCounts[t] = (dmRoleCounts[t] || 0) + 1;
    });
    drawChart('chart-decision-maker-roles', 'doughnut', {
        labels: Object.keys(dmRoleCounts).length > 0 ? Object.keys(dmRoleCounts) : ['尚無資料'],
        datasets: [{
            data: Object.keys(dmRoleCounts).length > 0 ? Object.values(dmRoleCounts) : [0],
            backgroundColor: palette,
            borderWidth: 0
        }]
    }, {
        plugins: { legend: { position: 'bottom', labels: { color: chartTextColor, font: { size: 12 } } } }
    });
}

function drawChart(canvasId, type, data, customOptions) {
    const canvas = document.getElementById(canvasId);
    if (!canvas || typeof Chart === 'undefined') return;
    if (chartInstances[canvasId]) {
        chartInstances[canvasId].destroy();
    }
    chartInstances[canvasId] = new Chart(canvas, {
        type,
        data,
        options: {
            responsive: true,
            maintainAspectRatio: false,
            ...customOptions
        }
    });
}

// ============================================================================
// 11. 新增 / 編輯 / 檢視 / 刪除 (CRUD 與樂觀更新)
// ============================================================================
function syncHouseholdAndDecisionDropdowns(presetHeadId = '', presetDmId = '') {
    const pidA = $('#form-person-id').val();
    const pidB = $('#form-related-person-id').val();
    const candidates = [pidA, pidB].filter(Boolean);

    const buildOpts = (selected) => {
        const opts = ['<option value="">不指定</option>'];
        const seen = new Set();
        candidates.forEach(pid => {
            if (seen.has(pid)) return;
            seen.add(pid);
            opts.push(`<option value="${escapeHtml(pid)}">${escapeHtml(getPersonDisplayName(pid))} (${escapeHtml(pid)})</option>`);
        });
        if (selected && !seen.has(selected) && personMap.has(selected)) {
            opts.push(`<option value="${escapeHtml(selected)}">${escapeHtml(getPersonDisplayName(selected))} (${escapeHtml(selected)})</option>`);
        }
        return opts.join('');
    };

    const curHead = presetHeadId || $('#form-household-head-id').val() || '';
    const curDm = presetDmId || $('#form-health-dm-id').val() || '';
    $('#form-household-head-id').html(buildOpts(curHead)).val(curHead);
    $('#form-health-dm-id').html(buildOpts(curDm)).val(curDm);
}

function openRelationModalForCreate() {
    $('#edit-mode').val('CREATE');
    $('#relationEditModalLabel').html('<i class="fa-solid fa-people-arrows text-primary me-1"></i> 新增人脈關係');
    $('#form-relation-id').val(generateNextFamilyRelationId());
    $('#form-relation-type').val('');
    $('#form-is-cohabiting').val('');
    $('#form-person-id').val('').prop('disabled', false);
    $('#form-related-person-id').val('').prop('disabled', false);
    $('#form-relation-notes').val('');
    syncHouseholdAndDecisionDropdowns('', '');

    bootstrap.Modal.getOrCreateInstance(document.getElementById('relationEditModal')).show();
}

function openRelationModalForEdit(relationId) {
    const rel = familyRelationsList.find(f => f.relation_id === relationId);
    if (!rel) {
        AppToast.warning('找不到對應的人脈關係紀錄');
        return;
    }

    $('#edit-mode').val('UPDATE');
    $('#relationEditModalLabel').html(`<i class="fa-solid fa-pen-to-square text-warning me-1"></i> 編輯人脈關係（${escapeHtml(rel.relation_id)}）`);
    $('#form-relation-id').val(rel.relation_id);
    $('#form-relation-type').val(rel.relation_type);
    $('#form-is-cohabiting').val(rel.is_cohabiting);
    $('#form-person-id').val(rel.person_id);
    $('#form-related-person-id').val(rel.related_person_id);
    $('#form-relation-notes').val(rel.notes);
    syncHouseholdAndDecisionDropdowns(rel.household_head_person_id, rel.health_decision_maker_id);

    bootstrap.Modal.getOrCreateInstance(document.getElementById('relationEditModal')).show();
}

function openRelationViewModal(relationId) {
    const rel = familyRelationsList.find(f => f.relation_id === relationId);
    if (!rel) {
        AppToast.warning('找不到對應的人脈關係紀錄');
        return;
    }

    const pA = personMap.get(rel.person_id);
    const pB = personMap.get(rel.related_person_id);
    const renderPersonSummary = (pid, p, label) => `
        <div class="col-12 col-md-6">
            <div class="dossier-sub-card h-100">
                <div class="dossier-card-header"><i class="fa-solid fa-user text-info me-1"></i> ${label}</div>
                <div class="d-flex align-items-center gap-2 mb-2">
                    <img src="${escapeHtml(getPersonAvatar(p))}" alt="${escapeHtml(getPersonDisplayName(pid))}" class="member-avatar-sm">
                    <div>
                        <div class="fw-bold text-white">${escapeHtml(getPersonDisplayName(pid))}</div>
                        <div class="text-key small">${escapeHtml(pid)}</div>
                    </div>
                </div>
                <div class="d-flex flex-wrap gap-1 mb-2">
                    ${getIdentityBadgeHtml(p)}
                    ${partnerByPersonMap.has(pid) ? '<span class="badge badge-outline-cyan">組織夥伴</span>' : ''}
                    ${customerByPersonMap.has(pid) ? '<span class="badge badge-outline-teal">消費客戶</span>' : ''}
                </div>
                <div class="small text-secondary">現居地：${escapeHtml(p?.current_residence || '未填')}</div>
                <div class="small text-secondary">電話：${escapeHtml(p?.phone || '未填')}</div>
            </div>
        </div>
    `;

    $('#relation-view-body').html(`
        <div class="dossier-hero-card mb-3">
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-2">
                <div>
                    <span class="text-key fw-bold">${escapeHtml(rel.relation_id)}</span>
                    <h5 class="fw-bold text-white mb-0 mt-1">
                        ${escapeHtml(getPersonDisplayName(rel.person_id))}
                        <span class="badge badge-purple-subtle mx-1">${escapeHtml(rel.relation_type)}</span>
                        ${escapeHtml(getPersonDisplayName(rel.related_person_id))}
                    </h5>
                </div>
                <div>${getCohabitingBadgeHtml(rel.is_cohabiting)}</div>
            </div>
        </div>

        <div class="row g-2 mb-3">
            ${renderPersonSummary(rel.person_id, pA, '來源人物（A）')}
            ${renderPersonSummary(rel.related_person_id, pB, '關聯人物（B）')}
        </div>

        <div class="dossier-sub-card mb-3">
            <div class="dossier-card-header"><i class="fa-solid fa-house-user text-warning me-1"></i> 家戶與決策設定</div>
            <div class="row g-2 small">
                <div class="col-12 col-md-6">
                    <span class="text-secondary">家戶長：</span>
                    <span class="text-light fw-bold">${escapeHtml(getPersonDisplayName(rel.household_head_person_id))}</span>
                </div>
                <div class="col-12 col-md-6">
                    <span class="text-secondary">保健決策人：</span>
                    <span class="text-warning fw-bold">${escapeHtml(getPersonDisplayName(rel.health_decision_maker_id))}</span>
                </div>
            </div>
        </div>

        <div class="dossier-sub-card">
            <div class="dossier-card-header"><i class="fa-solid fa-note-sticky text-primary me-1"></i> 關係備註說明</div>
            <div class="dossier-text-block">${escapeHtml(rel.notes || '尚無備註')}</div>
        </div>
    `);

    $('#btn-view-to-edit').off('click').on('click', function () {
        bootstrap.Modal.getInstance(document.getElementById('relationViewModal'))?.hide();
        openRelationModalForEdit(rel.relation_id);
    });

    bootstrap.Modal.getOrCreateInstance(document.getElementById('relationViewModal')).show();
}

async function saveRelation() {
    const mode = $('#edit-mode').val();
    const relationId = ($('#form-relation-id').val() || '').trim();
    const relationType = ($('#form-relation-type').val() || '').trim();
    const personId = ($('#form-person-id').val() || '').trim();
    const relatedPersonId = ($('#form-related-person-id').val() || '').trim();
    const householdHeadId = ($('#form-household-head-id').val() || '').trim();
    const healthDmId = ($('#form-health-dm-id').val() || '').trim();
    const isCohabiting = ($('#form-is-cohabiting').val() || '').trim();
    const notes = ($('#form-relation-notes').val() || '').trim();

    if (!relationType) {
        AppToast.warning('請選擇「關係類型」');
        return;
    }
    if (!personId || !relatedPersonId) {
        AppToast.warning('請同時選擇「來源人物（A）」與「關聯人物（B）」');
        return;
    }
    if (personId === relatedPersonId) {
        AppToast.warning('來源人物與關聯人物不可為同一人');
        return;
    }

    const duplicate = familyRelationsList.find(f =>
        f.relation_id !== relationId &&
        ((f.person_id === personId && f.related_person_id === relatedPersonId) ||
         (f.person_id === relatedPersonId && f.related_person_id === personId))
    );
    if (duplicate) {
        AppToast.warning(`這兩位自然人已存在關係紀錄（${duplicate.relation_id}：${duplicate.relation_type}）`);
        return;
    }

    const currentUser = (window.AuthGuard && AuthGuard.getUserName) ? AuthGuard.getUserName() : 'ADMIN';
    const nowStr = (window.AppDate && typeof AppDate.now === 'function')
        ? AppDate.now()
        : new Date().toISOString().slice(0, 19).replace('T', ' ');

    const existing = familyRelationsList.find(f => f.relation_id === relationId);
    const createdBy = existing ? existing.created_by : currentUser;
    const createdAt = existing ? existing.created_at : nowStr;

    const updatedObj = {
        relation_id: relationId,
        person_id: personId,
        related_person_id: relatedPersonId,
        relation_type: relationType,
        household_head_person_id: householdHeadId,
        health_decision_maker_id: healthDmId,
        is_cohabiting: isCohabiting,
        notes,
        created_by: createdBy,
        created_at: createdAt,
        modified_by: currentUser,
        modified_at: nowStr
    };

    const rowArray = [
        relationId, personId, relatedPersonId, relationType,
        householdHeadId, healthDmId, isCohabiting, notes,
        createdBy, createdAt, currentUser, nowStr
    ];

    try {
        AppLoading.show('<i class="fa-solid fa-floppy-disk text-primary me-1"></i> 正在寫入人脈關係資料...', '儲存中...');
        if (mode === 'CREATE') {
            await SheetAdapter.createRow(SHEET_NAMES.FAMILY_RELATIONS, relationId, rowArray, GAS_DEPLOY_ID.PSN);
            familyRelationsList.unshift(updatedObj);
        } else {
            await SheetAdapter.updateRow(SHEET_NAMES.FAMILY_RELATIONS, relationId, rowArray, GAS_DEPLOY_ID.PSN);
            const idx = familyRelationsList.findIndex(f => f.relation_id === relationId);
            if (idx >= 0) familyRelationsList[idx] = updatedObj;
            else familyRelationsList.unshift(updatedObj);
        }

        bootstrap.Modal.getInstance(document.getElementById('relationEditModal'))?.hide();
        initDropdowns();
        refreshView();
        AppToast.success(`人脈關係【${relationId}】已成功儲存！`);
    } catch (err) {
        console.error('[psn-relations] 儲存失敗:', err);
        AppToast.error('儲存失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

async function deleteRelation(relationId) {
    const rel = familyRelationsList.find(f => f.relation_id === relationId);
    if (!rel) return;

    const confirmed = await AppDialog.confirm(
        `確定要刪除「${getPersonDisplayName(rel.person_id)}」與「${getPersonDisplayName(rel.related_person_id)}」的【${rel.relation_type}】關係（${relationId}）嗎？`,
        '確認刪除人脈關係'
    );
    if (!confirmed) return;

    try {
        AppLoading.show('<i class="fa-solid fa-trash-can text-danger me-1"></i> 正在刪除人脈關係...', '刪除中...');
        await SheetAdapter.deleteRow(SHEET_NAMES.FAMILY_RELATIONS, relationId, GAS_DEPLOY_ID.PSN);
        familyRelationsList = familyRelationsList.filter(f => f.relation_id !== relationId);
        initDropdowns();
        refreshView();
        AppToast.success(`已刪除人脈關係【${relationId}】`);
    } catch (err) {
        console.error('[psn-relations] 刪除失敗:', err);
        AppToast.error('刪除失敗：' + err.message);
    } finally {
        AppLoading.hide();
    }
}

// ==========================================================================
// Team Members - English Edition (team/en/js/team-members.js)
// Aligned with Core Edition UI/Filters & Team Edition Visibility Rules
// ==========================================================================

const DEFAULT_AVATARS = {
    '男': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '女': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    '其他': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150',
    '未填': 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150'
};

function getDefaultAvatar(gender = '男') {
    return DEFAULT_AVATARS[gender] || DEFAULT_AVATARS['男'];
}

const TEAM_MEMBERS_STATE = {
    allPartners: [],
    visiblePartners: [],
    filteredPartners: [],
    partnerMap: {},
    ranksMap: {},
    selfPartnerId: '',
    selfDownlineSet: new Set(),
    selfUplineSet: new Set(),
    lineMode: 'placement',
    zoom: 1.0,
    dataTable: null,
    chartRank: null,
    chartMarket: null,
    chartLocation: null,
    chartStatus: null
};

// --------------------------------------------------------------------------
// 1. Lifecycle Init
// --------------------------------------------------------------------------
let filterDockController = null;

window.addEventListener('AppReady', async () => {
    bindTeamMemberEvents();
    if (typeof AppUI !== 'undefined' && AppUI.initResponsiveFilterDock) {
        filterDockController = AppUI.initResponsiveFilterDock();
    }
    initOrgChartPan();
    await loadTeamMembersData();
});

function bindTeamMemberEvents() {
    $('#btnRefresh').on('click', async function () {
        const $icon = $(this).find('i');
        $icon.addClass('fa-spin');
        await loadTeamMembersData();
        $icon.removeClass('fa-spin');
    });

    $('.form-filter-control').on('change input', function () {
        applyFiltersAndRender();
    });

    $('#btnResetFilters').on('click', function () {
        $('#filter-country-code').val('ALL');
        $('#filter-current-residence').val('ALL').trigger('change.select2');
        $('#filter-highest-rank-id').val('ALL').trigger('change.select2');
        $('#filter-relation-type').val('ALL');
        $('#filter-operator-status').val('ALL');
        $('#filter-work-status').val('ALL');
        $('#filter-keyword').val('');
        applyFiltersAndRender();
        if (filterDockController) filterDockController.refresh();
    });

    $('input[name="treeLineMode"]').on('change', function () {
        TEAM_MEMBERS_STATE.lineMode = $(this).val();
        renderTreeView();
    });

    $('#btnZoomIn').on('click', () => setOrgChartZoom(TEAM_MEMBERS_STATE.zoom + 0.1));
    $('#btnZoomOut').on('click', () => setOrgChartZoom(TEAM_MEMBERS_STATE.zoom - 0.1));
    $('#btnZoomReset').on('click', () => setOrgChartZoom(1.0));

    $('#viewModeTabs button[data-bs-toggle="tab"]').on('shown.bs.tab', function (e) {
        const target = $(e.target).attr('data-bs-target');
        if (target === '#container-table-view' && TEAM_MEMBERS_STATE.dataTable) {
            TEAM_MEMBERS_STATE.dataTable.columns.adjust().draw();
        }
    });
}

function setOrgChartZoom(nextZoom) {
    TEAM_MEMBERS_STATE.zoom = Math.min(1.5, Math.max(0.55, Number(nextZoom.toFixed(2))));
    $('#org-chart-container').css('transform', `scale(${TEAM_MEMBERS_STATE.zoom})`);
    $('#org-zoom-level-text').text(`${Math.round(TEAM_MEMBERS_STATE.zoom * 100)}%`);
}

function initOrgChartPan() {
    const viewport = document.getElementById('org-chart-viewport-box');
    if (!viewport) return;

    let isDown = false;
    let startX = 0;
    let startY = 0;
    let scrollLeft = 0;
    let scrollTop = 0;

    viewport.addEventListener('mousedown', (e) => {
        if (e.target.closest('.org-node-card')) return;
        isDown = true;
        startX = e.pageX - viewport.offsetLeft;
        startY = e.pageY - viewport.offsetTop;
        scrollLeft = viewport.scrollLeft;
        scrollTop = viewport.scrollTop;
    });

    window.addEventListener('mouseup', () => { isDown = false; });

    viewport.addEventListener('mousemove', (e) => {
        if (!isDown) return;
        e.preventDefault();
        const x = e.pageX - viewport.offsetLeft;
        const y = e.pageY - viewport.offsetTop;
        viewport.scrollLeft = scrollLeft - (x - startX);
        viewport.scrollTop = scrollTop - (y - startY);
    });
}

// --------------------------------------------------------------------------
// 2. Data Loading & Visibility Rules
// --------------------------------------------------------------------------
function getSessionInfo() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return { email: '', isCoreHub: false };
        const parsed = JSON.parse(raw);
        const hubPerm = parsed.permissions?.hub || '';
        return {
            email: (parsed.user || '').toLowerCase().trim(),
            isCoreHub: (hubPerm === '編輯' || hubPerm === '檢視')
        };
    } catch (e) {
        return { email: '', isCoreHub: false };
    }
}

async function loadTeamMembersData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-users text-info me-1"></i>Syncing Team Organization...', 'Loading partner directory and hierarchy');
    }

    try {
        const [partnersRows, ranksRows, personsRows, contactsRows, relationsRows, permissionsRows] = await Promise.all([
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.PARTNERS),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RANKS).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.PSN, APP_CONFIG.SHEET_NAMES.PSN.PERSON).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.PSN, APP_CONFIG.SHEET_NAMES.PSN.PERSON_CONTACTS).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RELATIONS).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.SYS, APP_CONFIG.SHEET_NAMES.SYS.PERMISSIONS).catch(() => [])
        ]);

        const ranksMap = buildRanksMap(ranksRows);
        TEAM_MEMBERS_STATE.ranksMap = ranksMap;

        const personsMap = buildPersonsMap(personsRows);
        const contactsMap = buildContactsMap(contactsRows);

        const allPartners = parseAllPartners(partnersRows, ranksMap, personsMap, contactsMap);
        if (allPartners.length === 0) {
            throw new Error('No valid team partner records found in Partners master sheet.');
        }

        TEAM_MEMBERS_STATE.allPartners = allPartners;
        TEAM_MEMBERS_STATE.partnerMap = {};
        allPartners.forEach(p => {
            TEAM_MEMBERS_STATE.partnerMap[p.partner_id] = p;
            if (p.member_no) TEAM_MEMBERS_STATE.partnerMap[p.member_no] = p;
        });

        const visible = resolveVisiblePartners(allPartners, relationsRows, personsRows, permissionsRows);
        TEAM_MEMBERS_STATE.visiblePartners = visible;
        computeSortContext(allPartners, relationsRows);

        populateFilterDropdowns(visible, ranksMap);
        applyFiltersAndRender();

        if (typeof AppToast !== 'undefined') {
            AppToast.success(`Synced ${visible.length} visible partner records`);
        }
    } catch (err) {
        console.error('Failed to load team members:', err);
        TEAM_MEMBERS_STATE.allPartners = [];
        TEAM_MEMBERS_STATE.visiblePartners = [];
        TEAM_MEMBERS_STATE.filteredPartners = [];
        renderAllViews();

        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('Unable to load organization partner data. Please check your network or Google Sheet permissions.', {
                title: 'Connection Failed',
                icon: 'fa-solid fa-circle-exclamation text-danger'
            });
        }
    } finally {
        if (typeof AppLoading !== 'undefined') {
            AppLoading.hide();
        }
    }
}

function resolveVisiblePartners(allPartners, relationsRows, personsRows, permissionsRows = []) {
    const session = getSessionInfo();

    let boundPartnerId = '';
    if (session.email && Array.isArray(permissionsRows)) {
        const permRow = permissionsRows.find(r => getVal(r, 1, '').toLowerCase().trim() === session.email);
        if (permRow) {
            boundPartnerId = getVal(permRow, 2, '').trim();
        }
    }

    let selfPartner = boundPartnerId ? allPartners.find(p => p.partner_id === boundPartnerId) : null;

    if (!selfPartner && session.email) {
        const matchedPersonIds = new Set();
        personsRows.forEach(r => {
            const email = getVal(r, 17, '').toLowerCase().trim();
            if (email && email === session.email) {
                matchedPersonIds.add(getVal(r, 0, ''));
            }
        });
        selfPartner = allPartners.find(p => matchedPersonIds.has(p.person_id)) || null;
    }

    TEAM_MEMBERS_STATE.selfPartnerId = selfPartner ? selfPartner.partner_id : '';

    if (session.isCoreHub || (selfPartner && selfPartner.relation_type === '核心成員')) {
        $('#visibilityScopeBadge').text('Core Member Full View').removeClass('badge-info-subtle').addClass('badge-warning-subtle');
        return allPartners;
    }

    const rayPartner = allPartners.find(p =>
        p.person_id === 'PSN-TW-001' || p.name.includes('翁榮祥') || p.name.includes('榮祥') || p.name.toLowerCase().includes('ray')
    );

    if (!selfPartner || !rayPartner) {
        $('#visibilityScopeBadge').text('Personal Org View').removeClass('badge-warning-subtle').addClass('badge-info-subtle');
        return selfPartner ? collectSubtreeSet(selfPartner.partner_id, allPartners, relationsRows, true) : [];
    }

    const raySubtree = collectSubtreeSet(rayPartner.partner_id, allPartners, relationsRows, false);
    const raySidelines = collectRaySidelines(rayPartner, allPartners, raySubtree);
    const isUnderRay = (selfPartner.partner_id !== rayPartner.partner_id) && raySubtree.has(selfPartner.partner_id);

    if (isUnderRay) {
        $('#visibilityScopeBadge').text('Personal Downline View (Sidelines Hidden)').removeClass('badge-warning-subtle').addClass('badge-info-subtle');
        const selfSubtree = collectSubtreeSet(selfPartner.partner_id, allPartners, relationsRows, false);
        return allPartners.filter(p => selfSubtree.has(p.partner_id) || raySidelines.has(p.partner_id));
    }

    $('#visibilityScopeBadge').text('Cross-Team Collaboration View').removeClass('badge-warning-subtle').addClass('badge-info-subtle');
    const selfSubtree = collectSubtreeSet(selfPartner.partner_id, allPartners, relationsRows, false);
    return allPartners.filter(p =>
        selfSubtree.has(p.partner_id) || raySidelines.has(p.partner_id) || p.partner_id === rayPartner.partner_id
    );
}

function collectSubtreeSet(rootPartnerId, allPartners, relationsRows, returnArray = false) {
    const idSet = new Set([rootPartnerId]);

    relationsRows.forEach(r => {
        const ancestor = getVal(r, 1, '');
        const descendant = getVal(r, 2, '');
        if (ancestor === rootPartnerId && descendant) idSet.add(descendant);
    });

    let changed = true;
    while (changed) {
        changed = false;
        allPartners.forEach(p => {
            const parents = [p.sponsor_id, p.placement_id, p.known_mentor_id].filter(Boolean);
            const isChild = parents.some(pid => idSet.has(pid));
            const isSpouse = p.spouse_partner_id && idSet.has(p.spouse_partner_id);
            if ((isChild || isSpouse) && !idSet.has(p.partner_id)) {
                idSet.add(p.partner_id);
                changed = true;
            }
        });
    }

    return returnArray ? allPartners.filter(p => idSet.has(p.partner_id)) : idSet;
}

function collectRaySidelines(rayPartner, allPartners, raySubtree) {
    const sidelineSet = new Set();
    const rayParents = new Set([rayPartner.sponsor_id, rayPartner.placement_id, rayPartner.known_mentor_id].filter(Boolean));

    allPartners.forEach(p => {
        if (p.partner_id === rayPartner.partner_id || raySubtree.has(p.partner_id)) return;
        const pParents = [p.sponsor_id, p.placement_id, p.known_mentor_id].filter(Boolean);
        const sharesParentWithRay = pParents.some(pid => rayParents.has(pid));
        const markedAsRaySideline = (p.relation_type === '旁線' && !raySubtree.has(p.partner_id));
        if (sharesParentWithRay || markedAsRaySideline) sidelineSet.add(p.partner_id);
    });

    return sidelineSet;
}

// --------------------------------------------------------------------------
// 3. Parsers
// --------------------------------------------------------------------------
function buildRanksMap(rows) {
    const map = {};
    rows.forEach((r, idx) => {
        const id = getVal(r, 0, '');
        const code = getVal(r, 1, '');
        const info = {
            rank_id: id,
            rank_code: code,
            rank_level: parseInt(getVal(r, 2, '10'), 10) || 10,
            rank_name_zh: getVal(r, 3, '') || code || 'Member',
            badge_icon_class: getVal(r, 25, 'fa-solid fa-award'),
            badge_color_hex: getVal(r, 26, '#38bdf8'),
            sort_order: parseInt(getVal(r, 27, String((idx + 1) * 10)), 10) || ((idx + 1) * 10)
        };
        if (id) map[id] = info;
        if (code) map[code] = info;
    });
    return map;
}

function getRankInfo(rankKey) {
    return TEAM_MEMBERS_STATE.ranksMap[rankKey] || {
        rank_id: rankKey || '',
        rank_code: rankKey || '',
        rank_level: 10,
        rank_name_zh: rankKey || 'Member',
        badge_icon_class: 'fa-solid fa-award',
        badge_color_hex: '#38bdf8'
    };
}

function buildPersonsMap(rows) {
    const map = {};
    rows.forEach(r => {
        const personId = getVal(r, 0, '');
        if (!personId) return;
        const personObj = {
            person_id: personId,
            name_zh: getVal(r, 1, ''),
            name_en: getVal(r, 2, ''),
            preferred_name: getVal(r, 3, ''),
            display_name: getVal(r, 4, '')
        };
        const resolvedName = (typeof EntityResolver !== 'undefined' && EntityResolver.person)
            ? EntityResolver.person(personObj, [], 1)
            : (personObj.display_name || personObj.name_zh || personObj.name_en || personObj.preferred_name || personId);

        map[personId] = {
            name: resolvedName || 'Partner',
            gender: getVal(r, 7, '未填'),
            location: getVal(r, 15, '') || getVal(r, 14, '') || '',
            avatar_url: getVal(r, 27, '')
        };
    });
    return map;
}

function buildContactsMap(rows) {
    const map = {};
    rows.forEach(r => {
        const personId = getVal(r, 1, '');
        if (!personId) return;
        const platform = getVal(r, 2, 'LINE');
        const value = getVal(r, 4, '');
        const isPrimary = getVal(r, 5, 'N').toUpperCase() === 'Y';
        if (!value) return;
        if (!map[personId] || isPrimary) map[personId] = { platform, value };
    });
    return map;
}

function parseAllPartners(rows, ranksMap, personsMap, contactsMap) {
    return rows
        .map(r => {
            const partnerId = getVal(r, 0, '');
            const personId = getVal(r, 1, '');
            const operatorStatus = getVal(r, 22, '活躍');
            const exitDate = getVal(r, 33, '');

            if (!partnerId || exitDate !== '' || operatorStatus === '退出') return null;

            const person = personsMap[personId] || {};
            const currentRankId = getVal(r, 13, '');
            const highestRankId = getVal(r, 14, '') || currentRankId;
            const currentRank = getRankInfo(currentRankId);
            const highestRank = getRankInfo(highestRankId);

            const gender = person.gender || '男';
            const resolvedAvatar = getVal(r, 34, '') || person.avatar_url || getDefaultAvatar(gender);
            const countryCode = getVal(r, 17, 'TW').toUpperCase();
            const rawSkills = getVal(r, 28, '');

            return {
                partner_id: partnerId,
                person_id: personId,
                member_no: getVal(r, 2, ''),
                name: person.name || getVal(r, 3, '') || partnerId,
                gender: gender,
                leader_title: getVal(r, 3, ''),
                account_holder_type: getVal(r, 4, '個人經營者'),
                official_account_partner_id: getVal(r, 5, ''),
                operation_mode: getVal(r, 6, '個人經營'),
                spouse_partner_id: getVal(r, 7, ''),
                sponsor_id: getVal(r, 9, ''),
                placement_id: getVal(r, 10, ''),
                known_mentor_id: getVal(r, 11, ''),
                current_rank_id: currentRankId,
                highest_rank_id: highestRankId,
                current_rank: currentRank,
                highest_rank: highestRank,
                rank_name: currentRank.rank_name_zh,
                rank_level: currentRank.rank_level,
                rank_color: currentRank.badge_color_hex,
                country_code: countryCode,
                is_our_team: getVal(r, 18, 'Y').toUpperCase(),
                relation_type: getVal(r, 19, '下線'),
                activity_level: getVal(r, 20, ''),
                operator_status: operatorStatus,
                work_status: getVal(r, 23, ''),
                location: person.location || '',
                team_skills: rawSkills,
                team_notes: getVal(r, 29, '') || getVal(r, 27, ''),
                avatar_url: resolvedAvatar,
                contact: contactsMap[personId] || null
            };
        })
        .filter(Boolean);
}

// --------------------------------------------------------------------------
// 4. Filters, Sorting & 4 Views
// --------------------------------------------------------------------------
function isCoOpPair(p, spouse) {
    if (!p || !spouse) return false;
    return (
        p.operation_mode === '共同經營' ||
        p.account_holder_type === '共同經營者' ||
        spouse.operation_mode === '共同經營' ||
        spouse.account_holder_type === '共同經營者'
    );
}

function getCoOpSpouse(p) {
    if (!p || !p.spouse_partner_id) return null;
    const spouse = TEAM_MEMBERS_STATE.partnerMap[p.spouse_partner_id];
    return isCoOpPair(p, spouse) ? spouse : null;
}

function computeSortContext(allPartners, relationsRows) {
    const selfId = TEAM_MEMBERS_STATE.selfPartnerId;
    if (!selfId) {
        TEAM_MEMBERS_STATE.selfDownlineSet = new Set();
        TEAM_MEMBERS_STATE.selfUplineSet = new Set();
        allPartners.forEach(p => { p.computed_relation_type = '旁線'; });
        return;
    }

    const selfPartner = TEAM_MEMBERS_STATE.partnerMap[selfId];
    const selfSpouse = getCoOpSpouse(selfPartner);
    const selfGroupIds = new Set([selfId]);
    if (selfSpouse) selfGroupIds.add(selfSpouse.partner_id);

    const downlines = new Set();
    selfGroupIds.forEach(gid => {
        collectSubtreeSet(gid, allPartners, relationsRows, false).forEach(id => downlines.add(id));
    });
    selfGroupIds.forEach(gid => downlines.delete(gid));
    TEAM_MEMBERS_STATE.selfDownlineSet = downlines;

    const uplines = new Set();
    relationsRows.forEach(r => {
        const ancestor = getVal(r, 1, '');
        const descendant = getVal(r, 2, '');
        if (selfGroupIds.has(descendant) && ancestor && !selfGroupIds.has(ancestor)) {
            uplines.add(ancestor);
        }
    });

    const queue = [...selfGroupIds];
    const visited = new Set(selfGroupIds);
    while (queue.length > 0) {
        const currId = queue.shift();
        const curr = TEAM_MEMBERS_STATE.partnerMap[currId];
        if (!curr) continue;
        [curr.known_mentor_id, curr.sponsor_id, curr.placement_id].filter(Boolean).forEach(pid => {
            const parent = TEAM_MEMBERS_STATE.partnerMap[pid];
            if (parent && !visited.has(parent.partner_id)) {
                visited.add(parent.partner_id);
                uplines.add(parent.partner_id);
                queue.push(parent.partner_id);
                const parentSpouse = getCoOpSpouse(parent);
                if (parentSpouse && !visited.has(parentSpouse.partner_id)) {
                    visited.add(parentSpouse.partner_id);
                    uplines.add(parentSpouse.partner_id);
                    queue.push(parentSpouse.partner_id);
                }
            }
        });
    }
    TEAM_MEMBERS_STATE.selfUplineSet = uplines;

    allPartners.forEach(p => {
        if (selfGroupIds.has(p.partner_id)) {
            p.computed_relation_type = '本人';
        } else if (TEAM_MEMBERS_STATE.selfDownlineSet.has(p.partner_id)) {
            p.computed_relation_type = '下線';
        } else if (TEAM_MEMBERS_STATE.selfUplineSet.has(p.partner_id)) {
            p.computed_relation_type = '上線';
        } else {
            p.computed_relation_type = '旁線';
        }
    });

    const priority = { '本人': 1, '下線': 2, '上線': 3, '旁線': 4 };
    allPartners.forEach(p => {
        const spouse = getCoOpSpouse(p);
        if (!spouse) return;
        const chosen = (priority[p.computed_relation_type] <= priority[spouse.computed_relation_type])
            ? p.computed_relation_type
            : spouse.computed_relation_type;
        p.computed_relation_type = chosen;
        spouse.computed_relation_type = chosen;
    });
}

function renderComputedRelationBadge(relType) {
    switch (relType) {
        case '本人': return `<span class="badge badge-outline-indigo"><i class="fa-solid fa-user-check me-1"></i>Self</span>`;
        case '下線': return `<span class="badge badge-outline-blue">Downline</span>`;
        case '上線': return `<span class="badge badge-outline-green">Upline</span>`;
        case '旁線': return `<span class="badge badge-outline-orange">Sideline</span>`;
        default: return `<span class="badge badge-outline-gray">N/A</span>`;
    }
}

function getPartnerSortTier(p) {
    const selfId = TEAM_MEMBERS_STATE.selfPartnerId;
    const selfPartner = selfId ? TEAM_MEMBERS_STATE.partnerMap[selfId] : null;
    const directMentor = selfPartner ? getResolvedParent(selfPartner, 'mentor') : null;

    if (selfId && p.partner_id === selfId) return 1;
    if (directMentor && p.partner_id === directMentor.partner_id) return 2;
    if (p.relation_type === '核心成員') return 3;
    if (TEAM_MEMBERS_STATE.selfDownlineSet.has(p.partner_id)) return 4;
    if (TEAM_MEMBERS_STATE.selfUplineSet.has(p.partner_id)) return 5;
    if (p.rank_name.includes('顧問') || p.leader_title.includes('顧問')) return 6;
    if (
        p.leader_title.includes('領袖') ||
        p.leader_title.includes('體系') ||
        p.rank_level >= 60 ||
        ['藍鑽', '鑽石', '珍珠'].some(k => p.rank_name.includes(k))
    ) return 7;
    return 8;
}

function getSortedPartnersForDisplay(list) {
    return [...list].sort((a, b) => {
        const tierDiff = getPartnerSortTier(a) - getPartnerSortTier(b);
        if (tierDiff !== 0) return tierDiff;
        return b.rank_level - a.rank_level;
    });
}

function populateFilterDropdowns(partners, ranksMap) {
    const customRegions = partners.map(p => (p.location || '').trim()).filter(Boolean);
    if (typeof UISelectOptions !== 'undefined' && UISelectOptions.core?.render && UISelectOptions.geo?.DATABASE) {
        const standardSet = new Set([
            ...UISelectOptions.geo.DATABASE.TW,
            ...UISelectOptions.geo.DATABASE.MY
        ]);
        const regionOptions = [{ id: 'ALL', name: 'All Locations', group: 'All' }];
        UISelectOptions.geo.DATABASE.TW.forEach(reg => {
            regionOptions.push({ id: reg, name: reg, group: '🇹🇼 Taiwan' });
        });
        UISelectOptions.geo.DATABASE.MY.forEach(reg => {
            regionOptions.push({ id: reg, name: reg, group: '🇲🇾 Malaysia' });
        });
        const validCustoms = new Set();
        customRegions.forEach(r => {
            if (r && !standardSet.has(r)) validCustoms.add(r);
        });
        validCustoms.forEach(reg => {
            regionOptions.push({ id: reg, name: reg, group: '📍 Other Locations' });
        });

        UISelectOptions.core.render({
            target: '#filter-current-residence',
            data: regionOptions,
            valueKey: 'id',
            textKey: 'name',
            groupKey: 'group',
            grouped: true,
            placeholder: 'All Locations',
            selectedValue: $('#filter-current-residence').val() || 'ALL',
            searchable: true,
            allowClear: true
        });

        $('#filter-current-residence')
            .off('change.filterRegion select2:clear')
            .on('change.filterRegion', function () {
                applyFiltersAndRender();
            })
            .on('select2:clear', function () {
                const $this = $(this);
                setTimeout(() => { $this.val('ALL').trigger('change'); }, 0);
            });
    } else {
        const locations = [...new Set(customRegions)];
        const $loc = $('#filter-current-residence');
        $loc.find('option:not(:first)').remove();
        locations.forEach(loc => $loc.append(`<option value="${escapeHtml(loc)}">${escapeHtml(loc)}</option>`));
    }

    const uniqueRanks = [];
    const seenRankNames = new Set();
    Object.values(ranksMap).forEach(r => {
        if (!seenRankNames.has(r.rank_name_zh)) {
            seenRankNames.add(r.rank_name_zh);
            uniqueRanks.push(r);
        }
    });
    uniqueRanks.sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));

    if (typeof UISelectOptions !== 'undefined' && UISelectOptions.core?.render) {
        const rankOptions = [
            { rank_id: 'ALL', rank_name: 'All Ranks' },
            ...uniqueRanks.map(rk => ({
                rank_id: rk.rank_id || rk.rank_name_zh,
                rank_name: rk.rank_code ? `${rk.rank_name_zh} (${rk.rank_code})` : rk.rank_name_zh
            }))
        ];

        UISelectOptions.core.render({
            target: '#filter-highest-rank-id',
            data: rankOptions,
            valueKey: 'rank_id',
            textKey: 'rank_name',
            placeholder: 'All Ranks',
            selectedValue: $('#filter-highest-rank-id').val() || 'ALL',
            searchable: true,
            allowClear: true
        });

        $('#filter-highest-rank-id')
            .off('change.filterRank select2:clear')
            .on('change.filterRank', function () {
                applyFiltersAndRender();
            })
            .on('select2:clear', function () {
                const $this = $(this);
                setTimeout(() => { $this.val('ALL').trigger('change'); }, 0);
            });
    } else {
        const $rank = $('#filter-highest-rank-id');
        $rank.find('option:not(:first)').remove();
        uniqueRanks.forEach(rk => {
            $rank.append(`<option value="${escapeHtml(rk.rank_id || rk.rank_name_zh)}">${escapeHtml(rk.rank_name_zh)}</option>`);
        });
    }
}

function applyFiltersAndRender() {
    const country = $('#filter-country-code').val() || 'ALL';
    const residence = $('#filter-current-residence').val() || 'ALL';
    const highestRank = $('#filter-highest-rank-id').val() || 'ALL';
    const relationType = $('#filter-relation-type').val() || 'ALL';
    const opStatus = $('#filter-operator-status').val() || 'ALL';
    const workStatus = $('#filter-work-status').val() || 'ALL';
    const keyword = ($('#filter-keyword').val() || '').trim().toLowerCase();

    TEAM_MEMBERS_STATE.filteredPartners = TEAM_MEMBERS_STATE.visiblePartners.filter(p => {
        if (country !== 'ALL' && p.country_code !== country) return false;
        if (residence !== 'ALL' && p.location !== residence) return false;
        if (highestRank !== 'ALL' && p.highest_rank_id !== highestRank && p.highest_rank.rank_name_zh !== highestRank) return false;
        if (relationType !== 'ALL' && (p.computed_relation_type || '旁線') !== relationType) return false;
        if (opStatus !== 'ALL' && p.operator_status !== opStatus) return false;
        if (workStatus !== 'ALL' && p.work_status !== workStatus) return false;
        if (keyword) {
            const mentor = getResolvedParent(p, 'mentor');
            const hay = `${p.name} ${mentor ? mentor.name : ''}`.toLowerCase();
            if (!hay.includes(keyword)) return false;
        }
        return true;
    });

    renderAllViews();
}

function renderAllViews() {
    updateHudStats(TEAM_MEMBERS_STATE.filteredPartners);
    renderCardsView();
    renderTableView();
    renderTreeView();
    renderChartsView();
}

function updateHudStats(list) {
    $('#hud-total-partners').text(list.length);
    $('#hud-team-partners').text(list.filter(p => p.is_our_team === 'Y').length);
    $('#hud-my-team-partners').text(list.filter(p => p.is_our_team === 'Y' && p.country_code === 'MY').length);
    $('#hud-active-partners').text(list.filter(p => p.operator_status === '活躍').length);
    const leaders = list.filter(p => p.rank_level >= 50 || ['藍鑽', '珍珠', '金鶴', '鑽石', '顧問'].some(k => p.rank_name.includes(k)));
    $('#hud-leader-partners').text(leaders.length);
    const regions = new Set(list.map(p => p.location).filter(l => l && l !== '未設定'));
    $('#hud-region-count').text(regions.size);
}

// View 1: Partner Cards
function renderCardsView() {
    const $grid = $('#partner-cards-grid').empty();
    const list = getSortedPartnersForDisplay(TEAM_MEMBERS_STATE.filteredPartners);

    if (list.length === 0) {
        $grid.html('<div class="col-12 text-center text-muted py-5"><i class="fa-solid fa-users-slash fa-2x mb-2"></i><br>No matching partner profiles found</div>');
        return;
    }

    list.forEach(p => {
        const fallback = getDefaultAvatar(p.gender);
        const avatarUrl = p.avatar_url || fallback;
        const currentRank = p.current_rank;
        const highestRank = p.highest_rank;
        const cardBorderClass = (p.relation_type === '核心成員') ? 'is-core' : (p.computed_relation_type === '旁線' ? 'is-cross' : '');

        const mentor = getResolvedParent(p, 'mentor');
        const mentorHtml = mentor
            ? `<span class="text-white">${escapeHtml(mentor.name)}</span>`
            : `<span class="text-muted">(Unassigned)</span>`;

        const spouseId = p.spouse_partner_id || p.official_account_partner_id;
        const coOpPartner = spouseId ? TEAM_MEMBERS_STATE.partnerMap[spouseId] : null;
        const coOpName = coOpPartner ? coOpPartner.name : (spouseId || '');
        const opBadgeHtml = (typeof UIBadges !== 'undefined' && UIBadges.partner?.operationMode)
            ? UIBadges.partner.operationMode(p, coOpName)
            : `<span class="badge badge-secondary-subtle">${escapeHtml(p.operation_mode)}</span>`;

        const countryBadge = (typeof UIBadges !== 'undefined' && UIBadges.common?.country)
            ? UIBadges.common.country(p.country_code)
            : '';

        const highestRankBadge = (typeof UIBadges !== 'undefined' && UIBadges.rank?.badge)
            ? UIBadges.rank.badge(highestRank)
            : `<span class="badge badge-info-subtle">${escapeHtml(highestRank.rank_name_zh)}</span>`;

        const relationBadge = renderComputedRelationBadge(p.computed_relation_type);

        const statusBadge = (typeof UIBadges !== 'undefined' && UIBadges.partner?.operatorStatus)
            ? UIBadges.partner.operatorStatus(p.operator_status)
            : '';

        const workBadge = (typeof UIBadges !== 'undefined' && UIBadges.partner?.workStatus)
            ? UIBadges.partner.workStatus(p.work_status)
            : '';

        $grid.append(`
            <div class="col-12 col-md-6 col-xl-4">
                <div class="partner-card ${cardBorderClass}">
                    <div>
                        <div class="d-flex align-items-start justify-content-between mb-3">
                            <div class="d-flex align-items-center gap-3">
                                <div class="partner-avatar-wrap">
                                    <img src="${escapeHtml(avatarUrl)}" class="partner-avatar" alt="${escapeHtml(p.name)}" onerror="this.src='${fallback}'">
                                    <span class="rank-badge-floating" style="background-color: #0b1329; border: 1px solid ${escapeHtml(currentRank.badge_color_hex)}; color: ${escapeHtml(currentRank.badge_color_hex)};">
                                        <i class="${escapeHtml(currentRank.badge_icon_class)} me-1"></i>${escapeHtml(currentRank.rank_name_zh)}
                                    </span>
                                </div>
                                <div>
                                    <div class="d-flex align-items-center gap-2">
                                        <h6 class="mb-0 fw-bold text-white fs-5">${escapeHtml(p.name)}</h6>
                                        ${countryBadge}
                                    </div>
                                    <div class="d-flex flex-wrap align-items-center gap-1 mt-1">
                                        ${p.leader_title ? `<span class="badge badge-primary">${escapeHtml(p.leader_title)}</span>` : ''}
                                        ${opBadgeHtml}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div class="card-incard p-2 mb-0">
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-award text-warning me-1"></i>Highest Rank</span>
                                ${highestRankBadge}
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-sitemap text-success me-1"></i>Relationship</span>
                                <div>${relationBadge}</div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-people-arrows text-info me-1"></i>Status / Work Mode</span>
                                <div>${statusBadge} ${workBadge}</div>
                            </div>
                            <div class="d-flex justify-content-between align-items-center mb-1">
                                <span class="text-secondary"><i class="fa-solid fa-person-chalkboard text-info me-1"></i>Mentor</span>
                                ${mentorHtml}
                            </div>
                            <div class="d-flex justify-content-between align-items-center">
                                <span class="text-secondary"><i class="fa-solid fa-location-dot text-danger me-1"></i>Location</span>
                                <span class="text-light">${p.location ? escapeHtml(p.location) : '<span class="text-muted">Not set</span>'}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `);
    });
}

// View 2: Partner List
function renderTableView() {
    if (TEAM_MEMBERS_STATE.dataTable) {
        TEAM_MEMBERS_STATE.dataTable.destroy();
        TEAM_MEMBERS_STATE.dataTable = null;
    }

    const $tbody = $('#partners-datatable tbody').empty();
    const sortedList = getSortedPartnersForDisplay(TEAM_MEMBERS_STATE.filteredPartners);

    sortedList.forEach(p => {
        const fallback = getDefaultAvatar(p.gender);
        const avatarUrl = p.avatar_url || fallback;
        const mentor = getResolvedParent(p, 'mentor');

        const spouseId = p.spouse_partner_id || p.official_account_partner_id;
        const coOpPartner = spouseId ? TEAM_MEMBERS_STATE.partnerMap[spouseId] : null;
        const coOpName = coOpPartner ? coOpPartner.name : (spouseId || '');
        const opBadgeHtml = (typeof UIBadges !== 'undefined' && UIBadges.partner?.operationMode)
            ? UIBadges.partner.operationMode(p, coOpName)
            : `<span class="badge badge-secondary-subtle">${escapeHtml(p.operation_mode)}</span>`;

        const countryBadge = (typeof UIBadges !== 'undefined' && UIBadges.common?.country)
            ? UIBadges.common.country(p.country_code)
            : `<span class="badge badge-info-subtle">${escapeHtml(p.country_code)}</span>`;

        const highBadge = (typeof UIBadges !== 'undefined' && UIBadges.rank?.badge)
            ? UIBadges.rank.badge(p.highest_rank)
            : `<span class="badge badge-warning-subtle">${escapeHtml(p.highest_rank.rank_name_zh)}</span>`;

        const relationBadge = renderComputedRelationBadge(p.computed_relation_type);

        const statusBadge = (typeof UIBadges !== 'undefined' && UIBadges.partner?.operatorStatus)
            ? UIBadges.partner.operatorStatus(p.operator_status)
            : '';

        $tbody.append(`
            <tr>
                <td>
                    <div class="d-flex align-items-center gap-2">
                        <img src="${escapeHtml(avatarUrl)}" class="rounded-circle border border-info border-opacity-50 flex-shrink-0" width="32" height="32" style="object-fit: cover;" onerror="this.src='${fallback}'">
                        <div class="overflow-hidden">
                            <div class="fw-bold text-white text-truncate">${escapeHtml(p.name)}</div>
                            <div class="d-flex align-items-center gap-1">
                                ${opBadgeHtml}
                            </div>
                        </div>
                    </div>
                </td>
                <td class="text-center">${countryBadge}</td>
                <td class="text-center">${highBadge}</td>
                <td><span class="text-white">${mentor ? escapeHtml(mentor.name) : '-'}</span></td>
                <td class="text-center">${p.location ? escapeHtml(p.location) : '<span class="text-muted">Not set</span>'}</td>
                <td class="text-center">${relationBadge} ${statusBadge}</td>
            </tr>
        `);
    });

    TEAM_MEMBERS_STATE.dataTable = $('#partners-datatable').DataTable({
        responsive: true,
        pageLength: 10,
        order: []
    });
}

// View 3: Org Tree
function getParentIdByMode(partner, mode = TEAM_MEMBERS_STATE.lineMode) {
    if (mode === 'sponsor') return partner.sponsor_id || '';
    if (mode === 'mentor') return partner.known_mentor_id || partner.sponsor_id || '';
    return partner.placement_id || partner.sponsor_id || '';
}

function getResolvedParent(partner, mode = TEAM_MEMBERS_STATE.lineMode) {
    const pid = getParentIdByMode(partner, mode);
    if (!pid) return null;
    const parent = TEAM_MEMBERS_STATE.partnerMap[pid];
    if (!parent) return null;
    const isVisible = TEAM_MEMBERS_STATE.visiblePartners.some(v => v.partner_id === parent.partner_id);
    return isVisible ? parent : null;
}

function getNodeBorderClass(partner) {
    if (partner.relation_type === '核心成員') return 'border-purple';
    if (partner.computed_relation_type === '上線') return 'border-green';
    if (partner.computed_relation_type === '旁線') return 'border-orange';
    return 'border-blue';
}

function renderTreeView() {
    const $container = $('#org-chart-container').empty();
    const visible = TEAM_MEMBERS_STATE.visiblePartners;

    if (visible.length === 0) {
        $container.html('<div class="text-muted text-center py-5"><i class="fa-solid fa-users-slash fa-2x mb-2"></i><br>No visible organization data available</div>');
        return;
    }

    const matchedIds = new Set(TEAM_MEMBERS_STATE.filteredPartners.map(p => p.partner_id));
    const isFilterActive = matchedIds.size < visible.length;
    const renderedIds = new Set();

    function getChildren(partner, spouse) {
        const keys = new Set([partner.partner_id, partner.member_no].filter(Boolean));
        if (spouse) {
            if (spouse.partner_id) keys.add(spouse.partner_id);
            if (spouse.member_no) keys.add(spouse.member_no);
        }
        return visible.filter(child => {
            if (renderedIds.has(child.partner_id)) return false;
            if (child.partner_id === partner.partner_id || (spouse && child.partner_id === spouse.partner_id)) return false;
            return keys.has(getParentIdByMode(child));
        });
    }

    function renderPartnerSubColumnHtml(partner) {
        const fallback = getDefaultAvatar(partner.gender);
        const avatarUrl = partner.avatar_url || fallback;

        const countryBadge = (typeof UIBadges !== 'undefined' && UIBadges.common?.country)
            ? UIBadges.common.country(partner.country_code)
            : '';
        const relationBadge = renderComputedRelationBadge(partner.computed_relation_type);
        const highBadge = (typeof UIBadges !== 'undefined' && UIBadges.rank?.badge)
            ? UIBadges.rank.badge(partner.highest_rank)
            : `<span class="badge badge-warning-subtle">${escapeHtml(partner.highest_rank.rank_name_zh)}</span>`;

        return `
            <div class="org-couple-col">
                <div class="d-flex align-items-center gap-2 mb-2">
                    <div class="partner-avatar-wrap" style="width: 38px; height: 38px; flex-shrink: 0;">
                        <img src="${escapeHtml(avatarUrl)}" class="rounded-circle border border-info" width="38" height="38" style="object-fit: cover;" onerror="this.src='${fallback}'">
                    </div>
                    <div class="overflow-hidden flex-grow-1">
                        <div class="fw-bold text-white text-truncate">${escapeHtml(partner.name)}</div>
                        <div class="d-flex gap-1 align-items-center mt-1">
                            ${countryBadge}
                            ${relationBadge}
                        </div>
                    </div>
                </div>
                <div class="d-flex flex-column gap-1 pt-1 border-top border-secondary border-opacity-25 small">
                    <div class="d-flex justify-content-between align-items-center">
                        <span class="text-secondary">Highest Rank:</span>
                        ${highBadge}
                    </div>
                </div>
            </div>
        `;
    }

    function buildNodeHtml(partner) {
        if (renderedIds.has(partner.partner_id)) return '';
        renderedIds.add(partner.partner_id);

        const spouseCandidate = partner.spouse_partner_id ? TEAM_MEMBERS_STATE.partnerMap[partner.spouse_partner_id] : null;
        const spouse = (spouseCandidate && visible.some(v => v.partner_id === spouseCandidate.partner_id)) ? spouseCandidate : null;
        const isCoOp = spouse && (
            partner.operation_mode === '共同經營' ||
            partner.account_holder_type === '共同經營者' ||
            spouse.operation_mode === '共同經營'
        );
        if (isCoOp && spouse) renderedIds.add(spouse.partner_id);

        const isSelfMatched = matchedIds.has(partner.partner_id) || (isCoOp && spouse && matchedIds.has(spouse.partner_id));
        const matchClass = isFilterActive ? (isSelfMatched ? 'tree-node-matched' : 'tree-node-dimmed') : '';
        const inactiveLevels = ['自用消費', '操作人頭', '失聯', '個資未知'];
        const isInactive = inactiveLevels.includes(partner.activity_level) || (isCoOp && spouse && inactiveLevels.includes(spouse.activity_level));
        const activityClass = isInactive ? 'node-activity-muted' : '';

        const cardHtml = (isCoOp && spouse)
            ? `<div class="org-node-card org-couple-card ${getNodeBorderClass(partner)} ${matchClass} ${activityClass}">
                   ${renderPartnerSubColumnHtml(partner)}
                   <div class="org-couple-divider"></div>
                   ${renderPartnerSubColumnHtml(spouse)}
               </div>`
            : `<div class="org-node-card ${getNodeBorderClass(partner)} ${matchClass} ${activityClass}">
                   ${renderPartnerSubColumnHtml(partner)}
               </div>`;

        const children = getChildren(partner, isCoOp ? spouse : null);
        let html = `
            <li class="link-direct">
                <div class="org-node-wrapper">${cardHtml}</div>
        `;
        if (children.length > 0) {
            html += `<ul class="trunk-solid">`;
            children.forEach(c => { html += buildNodeHtml(c); });
            html += `</ul>`;
        }
        html += `</li>`;
        return html;
    }

    const roots = visible.filter(p => {
        if (p.account_holder_type === '共同經營者') return false;
        return !getResolvedParent(p);
    });
    const targetRoots = roots.length > 0 ? roots : [visible[0]];

    const $forest = $('<div class="org-forest-container"></div>');
    targetRoots.forEach(root => {
        if (renderedIds.has(root.partner_id)) return;
        const $treeBlock = $('<div class="org-tree-block"></div>');
        const $treeUl = $('<ul class="org-tree"></ul>').append(buildNodeHtml(root));
        $treeBlock.append($treeUl);
        $forest.append($treeBlock);
    });
    $container.append($forest);
}

// View 4: Analytics Charts
function renderChartsView() {
    const list = TEAM_MEMBERS_STATE.filteredPartners;

    // 1. Rank Distribution (High to Low)
    const rankStats = {};
    list.forEach(p => {
        const key = p.rank_name;
        if (!rankStats[key]) {
            rankStats[key] = { count: 0, level: p.rank_level };
        }
        rankStats[key].count += 1;
    });
    const sortedRanks = Object.entries(rankStats).sort((a, b) => b[1].level - a[1].level);

    const rankCtx = document.getElementById('chartRank')?.getContext('2d');
    if (rankCtx) {
        if (TEAM_MEMBERS_STATE.chartRank) TEAM_MEMBERS_STATE.chartRank.destroy();
        TEAM_MEMBERS_STATE.chartRank = new Chart(rankCtx, {
            type: 'doughnut',
            data: {
                labels: sortedRanks.map(e => e[0]),
                datasets: [{
                    data: sortedRanks.map(e => e[1].count),
                    backgroundColor: ['#facc15', '#38bdf8', '#0284c7', '#10b981', '#a855f7', '#f97316', '#64748b'],
                    borderWidth: 2,
                    borderColor: '#0f172a'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'right', labels: { color: '#e2e8f0' } } }
            }
        });
    }

    // 2. Market Distribution
    const marketCounts = { 'Taiwan (TW)': 0, 'Malaysia (MY)': 0 };
    list.forEach(p => {
        if (p.country_code === 'MY') marketCounts['Malaysia (MY)'] += 1;
        else marketCounts['Taiwan (TW)'] += 1;
    });

    const marketCtx = document.getElementById('chartMarket')?.getContext('2d');
    if (marketCtx) {
        if (TEAM_MEMBERS_STATE.chartMarket) TEAM_MEMBERS_STATE.chartMarket.destroy();
        TEAM_MEMBERS_STATE.chartMarket = new Chart(marketCtx, {
            type: 'doughnut',
            data: {
                labels: Object.keys(marketCounts),
                datasets: [{
                    data: Object.values(marketCounts),
                    backgroundColor: ['#38bdf8', '#facc15'],
                    borderWidth: 2,
                    borderColor: '#0f172a'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { position: 'right', labels: { color: '#e2e8f0' } } }
            }
        });
    }

    // 3. Location Distribution
    const locCounts = {};
    list.forEach(p => {
        const loc = p.location || 'Not set';
        locCounts[loc] = (locCounts[loc] || 0) + 1;
    });
    const sortedLocs = Object.entries(locCounts).sort((a, b) => b[1] - a[1]);

    const locCtx = document.getElementById('chartLocation')?.getContext('2d');
    if (locCtx) {
        if (TEAM_MEMBERS_STATE.chartLocation) TEAM_MEMBERS_STATE.chartLocation.destroy();
        TEAM_MEMBERS_STATE.chartLocation = new Chart(locCtx, {
            type: 'bar',
            data: {
                labels: sortedLocs.map(e => e[0]),
                datasets: [{
                    label: 'Partners',
                    data: sortedLocs.map(e => e[1]),
                    backgroundColor: '#38bdf8',
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { display: false } },
                    y: { ticks: { color: '#cbd5e1', stepSize: 1 }, grid: { color: 'rgba(148,163,184,0.12)' } }
                },
                plugins: { legend: { display: false } }
            }
        });
    }

    // 4. Operator Status Distribution
    const statusCounts = {};
    list.forEach(p => {
        const st = p.operator_status || 'Not set';
        statusCounts[st] = (statusCounts[st] || 0) + 1;
    });

    const statusCtx = document.getElementById('chartStatus')?.getContext('2d');
    if (statusCtx) {
        if (TEAM_MEMBERS_STATE.chartStatus) TEAM_MEMBERS_STATE.chartStatus.destroy();
        TEAM_MEMBERS_STATE.chartStatus = new Chart(statusCtx, {
            type: 'bar',
            data: {
                labels: Object.keys(statusCounts),
                datasets: [{
                    label: 'Partners',
                    data: Object.values(statusCounts),
                    backgroundColor: ['#10b981', '#f59e0b', '#64748b', '#ef4444'],
                    borderRadius: 6
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    x: { ticks: { color: '#cbd5e1' }, grid: { display: false } },
                    y: { ticks: { color: '#cbd5e1', stepSize: 1 }, grid: { color: 'rgba(148,163,184,0.12)' } }
                },
                plugins: { legend: { display: false } }
            }
        });
    }
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ==========================================================================
// Dormant Partner Re-engagement Hub (en/js/team-dormant.js)
// Data Source: 04_ORG (DORMANT_PARTNERS, PARTNERS, RANKS, RELATIONS) + 09_PSN (PERSON)
// Schema Aligned: Table schema\04_組織_schema.xlsx
// ==========================================================================

const DORMANT_STATE = {
    allList: [],
    filteredList: [],
    partnersMap: {},
    ranksMap: {},
    selfPartnerId: '',
    activeTier: 'ALL',
    activePartner: null,
    scriptMode: 'BONUS',
    dataTableDormant: null
};

// --------------------------------------------------------------------------
// 1. Lifecycle Init
// --------------------------------------------------------------------------
window.addEventListener('AppReady', async () => {
    bindDormantEvents();
    await loadDormantData();
});

function bindDormantEvents() {
    $('#btnManualSync').on('click', async function () {
        const $icon = $(this).find('i');
        $icon.addClass('fa-spin');
        await loadDormantData();
        $icon.removeClass('fa-spin');
    });

    $('.tier-filter-btn').on('click', function () {
        $('.tier-filter-btn').removeClass('active');
        $(this).addClass('active');
        DORMANT_STATE.activeTier = $(this).data('tier');
        applyTierFilter();
    });

    $('.script-mode-btn').on('click', function () {
        $('.script-mode-btn').removeClass('active');
        $(this).addClass('active');
        DORMANT_STATE.scriptMode = $(this).data('mode');
        if (DORMANT_STATE.activePartner) {
            generateWakeupScript(DORMANT_STATE.activePartner, DORMANT_STATE.scriptMode);
        }
    });

    $('#btnCopyScript').on('click', function () {
        const text = $('#scriptContentBox').val().trim();
        if (!text) return;

        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(() => {
                if (typeof AppToast !== 'undefined') {
                    AppToast.success('Message copied! Ready to paste into LINE or WhatsApp.');
                }
            });
        }
    });

    $('#btnMarkCared').on('click', async function () {
        if (!DORMANT_STATE.activePartner) return;
        await markPartnerAsCared(DORMANT_STATE.activePartner);
    });
}

function resolveDormantLevelZh(days) {
    if (days > 150) return '即將除名';
    if (days > 120) return '重度';
    if (days > 60) return '中度';
    return '輕度';
}

function formatRebatePercent(rawRate) {
    if (rawRate === undefined || rawRate === null || rawRate === '') return 'Rank Rebate';
    const str = String(rawRate).trim();
    if (str.endsWith('%')) return str;
    const num = parseFloat(str);
    if (isNaN(num)) return 'Rank Rebate';
    return num <= 1 ? `${Math.round(num * 100)}%` : `${Math.round(num)}%`;
}

// --------------------------------------------------------------------------
// 2. Session Scope & Google Sheets Fetching
// --------------------------------------------------------------------------
function getSessionContext() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return { email: '', isHubPrivileged: false };
        const parsed = JSON.parse(raw);
        const hubPerm = parsed.permissions?.hub || '';
        return {
            email: (parsed.user || '').toLowerCase().trim(),
            isHubPrivileged: (hubPerm === '編輯' || hubPerm === '檢視')
        };
    } catch (e) {
        return { email: '', isHubPrivileged: false };
    }
}

async function loadDormantData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-satellite-dish text-info me-1"></i>Syncing Dormant Partners...', 'Loading organization and care records');
    }

    try {
        const [dormantRows, partnersRows, ranksRows, personsRows, relationsRows] = await Promise.all([
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.DORMANT_PARTNERS),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.PARTNERS).catch(err => { console.warn('[team-dormant] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RANKS).catch(err => { console.warn('[team-dormant] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.PSN, APP_CONFIG.SHEET_NAMES.PSN.PERSON).catch(err => { console.warn('[team-dormant] 雲端資料讀取失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RELATIONS).catch(err => { console.warn('[team-dormant] 雲端資料讀取失敗:', err); return []; })
        ]);

        const sessionCtx = getSessionContext();
        const ranksMap = buildRanksMap(ranksRows);
        const personsMap = buildPersonsMap(personsRows);
        const partnersMap = buildPartnersMap(partnersRows, ranksMap, personsMap);
        DORMANT_STATE.ranksMap = ranksMap;
        DORMANT_STATE.partnersMap = partnersMap;

        const { downlineSet, selfPartnerId } = resolveDownlinePartnerIds(sessionCtx, personsRows, partnersRows, relationsRows);
        DORMANT_STATE.selfPartnerId = selfPartnerId;

        if (sessionCtx.isHubPrivileged) {
            $('#scopeBadge').text('Full Team View').removeClass('badge-info-subtle').addClass('badge-warning-subtle');
        } else {
            $('#scopeBadge').text('Personal Downline View').removeClass('badge-warning-subtle').addClass('badge-info-subtle');
        }

        const parsedList = parseDormantRows(dormantRows, partnersMap, ranksMap, sessionCtx, downlineSet);
        DORMANT_STATE.allList = parsedList;

        updateMetrics(parsedList);
        applyTierFilter();

        if (typeof AppToast !== 'undefined') {
            AppToast.success(`Synced ${parsedList.length} dormant partner records`);
        }
    } catch (err) {
        console.error('Failed to load dormant partners:', err);
        DORMANT_STATE.allList = [];
        updateMetrics([]);
        renderDormantTable([]);

        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('Unable to load the Dormant Partners sheet. Please check your network connection or sheet permissions.', {
                title: 'Connection Error',
                icon: 'fa-solid fa-circle-exclamation text-danger'
            });
        }
    } finally {
        if (typeof AppLoading !== 'undefined') {
            AppLoading.hide();
        }
    }
}

function buildRanksMap(rows) {
    const map = {};
    rows.forEach(r => {
        const id = getVal(r, 0, '');
        const code = getVal(r, 1, '');
        const nameEn = getVal(r, 4, '');
        const nameZh = getVal(r, 3, '');
        const displayRank = nameEn || nameZh || code || 'Member';
        const rebateRaw = getVal(r, 15, ''); // [15] direct_rebate_rate
        const rebateDecimal = parseFloat(rebateRaw);
        const info = {
            rank_id: id,
            name: displayRank,
            rebate: formatRebatePercent(rebateRaw),
            rebate_decimal: isNaN(rebateDecimal) ? 0.05 : rebateDecimal
        };
        if (id) map[id] = info;
        if (code) map[code] = info;
    });
    return map;
}

function buildPersonsMap(rows) {
    const map = {};
    rows.forEach(r => {
        const personId = getVal(r, 0, '');
        if (!personId) return;
        const name = getVal(r, 2, '') || getVal(r, 4, '') || getVal(r, 3, '') || getVal(r, 1, '');
        const email = getVal(r, 17, '').toLowerCase().trim();
        map[personId] = { name, email };
    });
    return map;
}

function buildPartnersMap(rows, ranksMap, personsMap) {
    const map = {};
    rows.forEach(r => {
        const pid = getVal(r, 0, '');
        if (!pid) return;
        const personId = getVal(r, 1, '');
        const currentRankId = getVal(r, 13, '');
        const highestRankId = getVal(r, 14, '') || currentRankId;
        const rankInfo = ranksMap[highestRankId] || ranksMap[currentRankId] || { name: highestRankId || 'Member', rebate: 'Rank Rebate', rebate_decimal: 0.05 };
        const person = personsMap[personId] || {};

        map[pid] = {
            partner_id: pid,
            sponsor_id: getVal(r, 9, ''),
            name: person.name || getVal(r, 3, '') || pid,
            rank_id: currentRankId,
            highest_rank_id: highestRankId,
            rank_name: rankInfo.name,
            rebate_rate: rankInfo.rebate,
            rebate_decimal: rankInfo.rebate_decimal,
            last_order_date: getVal(r, 32, '')
        };
    });
    return map;
}

function resolveDownlinePartnerIds(sessionCtx, personsRows, partnersRows, relationsRows) {
    const downlineSet = new Set();
    let selfPartnerId = '';
    if (!sessionCtx.email) return { downlineSet, selfPartnerId };

    const matchedPersonIds = new Set();
    personsRows.forEach(r => {
        const email = getVal(r, 17, '').toLowerCase().trim();
        if (email && email === sessionCtx.email) {
            matchedPersonIds.add(getVal(r, 0, ''));
        }
    });

    const myPartnerIds = new Set();
    partnersRows.forEach(r => {
        const pid = getVal(r, 0, '');
        const personId = getVal(r, 1, '');
        if (matchedPersonIds.has(personId)) {
            if (!selfPartnerId) selfPartnerId = pid;
            myPartnerIds.add(pid);
            downlineSet.add(pid);
        }
    });

    if (sessionCtx.isHubPrivileged) return { downlineSet, selfPartnerId };

    partnersRows.forEach(r => {
        const pid = getVal(r, 0, '');
        const sponsorId = getVal(r, 9, '');
        const mentorId = getVal(r, 11, '');
        if (myPartnerIds.has(sponsorId) || myPartnerIds.has(mentorId)) {
            downlineSet.add(pid);
        }
    });

    relationsRows.forEach(r => {
        const ancestor = getVal(r, 1, '');
        const descendant = getVal(r, 2, '');
        if (myPartnerIds.has(ancestor) && descendant) {
            downlineSet.add(descendant);
        }
    });

    return { downlineSet, selfPartnerId };
}

function normalizeCareStatusEn(rawStatus) {
    if (!rawStatus || rawStatus === '待聯繫') return 'Pending';
    if (rawStatus === '跟進中' || rawStatus.includes('已關懷')) return 'Following Up';
    if (rawStatus === '已復甦下單') return 'Reactivated';
    if (rawStatus === '放棄') return 'Closed';
    return rawStatus;
}

function parseDormantRows(rows, partnersMap, ranksMap, sessionCtx, downlineSet) {
    if (!Array.isArray(rows)) return [];

    return rows
        .map((r, idx) => {
            const dormantId = getVal(r, 0, `DORM-${idx + 1}`);
            const partnerId = getVal(r, 1, '');
            if (!partnerId) return null;

            const sponsorPartnerId = getVal(r, 2, '');
            const lastPurchaseDate = getVal(r, 3, '');
            const dormantDays = parseInt(getVal(r, 4, '0'), 10) || 0;
            const dormantLevel = getVal(r, 5, '') || resolveDormantLevelZh(dormantDays);
            const highestRankId = getVal(r, 6, '');
            const fixedRebateRaw = getVal(r, 7, '');
            const rawStatus = getVal(r, 8, '') || '待聯繫';
            const lastContactDate = getVal(r, 9, '');
            const nextFollowupDate = getVal(r, 10, '');
            const careNotes = getVal(r, 11, '');
            const createdBy = getVal(r, 12, 'SYSTEM');
            const createdAt = getVal(r, 13, '');

            if (!sessionCtx.isHubPrivileged && downlineSet.size > 0 && !downlineSet.has(partnerId) && sponsorPartnerId !== DORMANT_STATE.selfPartnerId) {
                return null;
            }

            const partner = partnersMap[partnerId] || {};
            const rankInfo = ranksMap[highestRankId] || {};

            return {
                dormant_id: dormantId,
                partner_id: partnerId,
                sponsor_partner_id: sponsorPartnerId,
                name: partner.name || partnerId,
                highest_rank_id: highestRankId || partner.highest_rank_id || '',
                rank_name: rankInfo.name || partner.rank_name || 'Member',
                fixed_rebate_raw: fixedRebateRaw !== '' ? fixedRebateRaw : (partner.rebate_decimal ?? 0.05),
                rebate_rate: fixedRebateRaw !== '' ? formatRebatePercent(fixedRebateRaw) : (partner.rebate_rate || 'Rank Rebate'),
                dormant_days: dormantDays,
                dormant_level: dormantLevel,
                last_purchase_date: lastPurchaseDate || partner.last_order_date || '--',
                raw_status: rawStatus,
                care_status: normalizeCareStatusEn(rawStatus),
                last_contact_date: lastContactDate,
                next_followup_date: nextFollowupDate,
                care_notes: careNotes,
                created_by: createdBy,
                created_at: createdAt
            };
        })
        .filter(Boolean)
        .sort((a, b) => b.dormant_days - a.dormant_days);
}

// --------------------------------------------------------------------------
// 3. Metrics, Filtering & Table Rendering
// --------------------------------------------------------------------------
function updateMetrics(list) {
    const total = list.length;
    const light = list.filter(d => d.dormant_days <= 60).length;
    const mid = list.filter(d => d.dormant_days > 60 && d.dormant_days <= 120).length;
    const deep = list.filter(d => d.dormant_days > 120).length;
    const cared = list.filter(d => d.care_status === 'Following Up' || d.care_status === 'Reactivated').length;

    $('#metricTotalDormant').text(total);
    $('#metricGoldenDormant').text(light);
    $('#metricDeepDormant').text(deep);
    $('#metricCaredCount').text(cared);

    $('#badgeAll').text(total);
    $('#badgeLight').text(light);
    $('#badgeMid').text(mid);
    $('#badgeDeep').text(deep);
}

function applyTierFilter() {
    const tier = DORMANT_STATE.activeTier;
    const all = DORMANT_STATE.allList;

    if (tier === 'LIGHT') {
        DORMANT_STATE.filteredList = all.filter(d => d.dormant_days <= 60);
    } else if (tier === 'MID') {
        DORMANT_STATE.filteredList = all.filter(d => d.dormant_days > 60 && d.dormant_days <= 120);
    } else if (tier === 'DEEP') {
        DORMANT_STATE.filteredList = all.filter(d => d.dormant_days > 120);
    } else {
        DORMANT_STATE.filteredList = all;
    }

    renderDormantTable(DORMANT_STATE.filteredList);
}

function renderDormantTable(list) {
    if (DORMANT_STATE.dataTableDormant) {
        DORMANT_STATE.dataTableDormant.destroy();
        DORMANT_STATE.dataTableDormant = null;
    }

    const $tbody = $('#tableDormant tbody');
    $tbody.empty();

    list.forEach(item => {
        let dayClass = 'text-info';
        if (item.dormant_days > 60 && item.dormant_days <= 120) dayClass = 'text-warning';
        if (item.dormant_days > 120) dayClass = 'text-danger';

        let statusBadge = `<span class="badge badge-secondary-subtle">${escapeHtml(item.care_status)}</span>`;
        if (item.care_status === 'Reactivated') statusBadge = `<span class="badge badge-success-subtle">Reactivated</span>`;
        else if (item.care_status === 'Following Up') statusBadge = `<span class="badge badge-info-subtle">Following Up</span>`;
        else if (item.care_status === 'Closed') statusBadge = `<span class="badge badge-danger-subtle">Closed</span>`;

        $tbody.append(`
            <tr>
                <td>
                    <div class="fw-bold text-light">${escapeHtml(item.name)}</div>
                    <small class="text-muted">${escapeHtml(item.partner_id)}</small>
                </td>
                <td><span class="badge badge-info-subtle">${escapeHtml(item.rank_name)}</span></td>
                <td><span class="fw-bold ${dayClass}">${item.dormant_days} d</span></td>
                <td class="text-muted small">${escapeHtml(item.last_purchase_date)}</td>
                <td>${statusBadge}</td>
                <td>
                    <button type="button" class="btn btn-sm btn-outline-info btn-load-script" data-id="${escapeHtml(item.dormant_id)}">
                        <i class="fa-solid fa-wand-magic-sparkles me-1"></i>Draft Message
                    </button>
                </td>
            </tr>
        `);
    });

    DORMANT_STATE.dataTableDormant = $('#tableDormant').DataTable({
        scrollX: true,
        autoWidth: true,
        responsive: false,
        pageLength: 10,
        order: [[2, 'desc']],
        language: {
            search: '',
            searchPlaceholder: 'Search partner name or rank...',
            zeroRecords: 'No matching dormant partners found'
        }
    });
}

$(document).on('click', '.btn-load-script', function () {
    const dormantId = String($(this).data('id'));
    const partner = DORMANT_STATE.allList.find(d => d.dormant_id === dormantId);
    if (!partner) return;

    DORMANT_STATE.activePartner = partner;
    $('#selectedPartnerBadge').text(`${partner.name} · ${partner.rank_name}`);
    $('#btnCopyScript').prop('disabled', false);
    $('#btnMarkCared').prop('disabled', false);

    let suggestedMode = 'BONUS';
    if (partner.dormant_days > 120) suggestedMode = 'EXPIRY';
    else if (partner.dormant_days > 60) suggestedMode = 'HEALTH';

    DORMANT_STATE.scriptMode = suggestedMode;
    $('.script-mode-btn').removeClass('active');
    $(`.script-mode-btn[data-mode="${suggestedMode}"]`).addClass('active');

    generateWakeupScript(partner, suggestedMode);
});

// --------------------------------------------------------------------------
// 4. Message Generator & Cloud Status Update
// --------------------------------------------------------------------------
function generateWakeupScript(partner, mode) {
    const name = partner.name;
    const rank = partner.rank_name;
    const rate = partner.rebate_rate;
    const activeSv = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.ORG?.SV_LINE_ACTIVE)
        ? APP_CONFIG.ORG.SV_LINE_ACTIVE
        : 160;

    let script = '';
    if (mode === 'BONUS') {
        script = `Hey ${name}, how have you been lately?\nJust remembered you might be running low on daily essentials or supplements soon. Since your "${rank}" rank is permanently retained (${rate}), remember to order through your own account when you restock so you still get the best savings—let me know if you need help picking anything!`;
    } else if (mode === 'HEALTH') {
        script = `Hi ${name}! Hope everything is going smoothly for you and your family this week.\nI recently put together a quick wellness tip sheet and thought of sharing it with you—no need to reply if you're busy, just wishing you a great week ahead!`;
    } else {
        script = `Hi ${name}, quick heads-up for you!\nI noticed it's been a little while since your last order, so I wanted to remind you about the monthly ${activeSv} SV active threshold.\nYour "${rank}" title never expires, and keeping active ensures your rebate benefits stay intact. If you'd like to top up a few everyday items in the simplest way, just let me know!`;
    }

    $('#scriptContentBox').val(script);
}

async function markPartnerAsCared(partner) {
    const todayStr = new Date().toISOString().slice(0, 10);
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const operator = DORMANT_STATE.selfPartnerId || getSessionContext().email || 'TEAM_USER';

    partner.raw_status = '跟進中';
    partner.care_status = 'Following Up';
    partner.last_contact_date = todayStr;
    updateMetrics(DORMANT_STATE.allList);
    applyTierFilter();

    if (typeof SheetAdapter !== 'undefined' && APP_CONFIG?.GAS?.ORG) {
        try {
            const rowArr = [
                partner.dormant_id,
                partner.partner_id,
                partner.sponsor_partner_id,
                partner.last_purchase_date === '--' ? '' : partner.last_purchase_date,
                partner.dormant_days,
                partner.dormant_level,
                partner.highest_rank_id,
                partner.fixed_rebate_raw,
                '跟進中',
                todayStr,
                partner.next_followup_date,
                partner.care_notes,
                partner.created_by,
                partner.created_at,
                operator,
                nowStr
            ];

            await SheetAdapter.updateRow(
                APP_CONFIG.SHEET_NAMES.ORG.DORMANT_PARTNERS,
                partner.dormant_id,
                rowArr,
                APP_CONFIG.GAS.ORG,
                { silent: true }
            );
            if (typeof AppToast !== 'undefined') {
                AppToast.success(`Updated ${partner.name} to Following Up and synced to cloud.`);
            }
            return;
        } catch (err) {
            console.warn('Cloud status update failed, saved locally:', err);
        }
    }

    if (typeof AppToast !== 'undefined') {
        AppToast.info(`Marked ${partner.name} as Following Up locally.`);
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

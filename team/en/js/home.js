// ==========================================================================
// team/en/js/home.js
// Team Edition Home Page Controller (Read-Only, Google Sheets Sync, AppChart & DataTables)
// ==========================================================================

const homeState = {
    visiblePartners: [],
    announcements: [],
    upcomingEvents: [],
    monthlyPerfs: [],
    resourcesCount: 0,
    selfPartner: null,
    visibilityLabel: 'Organization View',
    isCoreScope: false,
    dataTableHomeAnnouncements: null
};

const HOME_ANNOUNCEMENT_CATEGORY_MAP = {
    '重要': { label: 'Important', badgeCls: 'badge-danger-subtle' },
    '活動': { label: 'Activity', badgeCls: 'badge-primary-subtle' },
    '權益': { label: 'Benefit', badgeCls: 'badge-info-subtle' },
    '產品': { label: 'Product', badgeCls: 'badge-success-subtle' },
    '法務': { label: 'Legal', badgeCls: 'badge-warning-subtle' },
    '其他': { label: 'Other', badgeCls: 'badge-secondary-subtle' },
    Important: { label: 'Important', badgeCls: 'badge-danger-subtle' },
    Activity: { label: 'Activity', badgeCls: 'badge-primary-subtle' },
    Benefit: { label: 'Benefit', badgeCls: 'badge-info-subtle' },
    Product: { label: 'Product', badgeCls: 'badge-success-subtle' },
    Legal: { label: 'Legal', badgeCls: 'badge-warning-subtle' },
    Other: { label: 'Other', badgeCls: 'badge-secondary-subtle' }
};

// ==========================================================================
// 1. Lifecycle Initialization
// ==========================================================================
window.addEventListener('AppReady', async () => {
    bindHomeEvents();
    await loadHomeDashboardData();
});

window.addEventListener('PerfCalendarReady', () => {
    renderPerfCalendarReminder();
});

function bindHomeEvents() {
    $('#btnManualSync').on('click', async function () {
        const $icon = $(this).find('i');
        $icon.addClass('fa-spin');
        await loadHomeDashboardData();
        $icon.removeClass('fa-spin');
    });

    $('#homeTickerLink').on('click', function (e) {
        const annId = $(this).attr('data-announcement-id');
        if (annId) {
            e.preventDefault();
            openAnnouncementDetailModal(annId);
        }
    });

    $('#tableHomeAnnouncements tbody').on('click', '.btn-view-announcement', function () {
        const annId = $(this).attr('data-id');
        if (annId) openAnnouncementDetailModal(annId);
    });
}

// ==========================================================================
// 2. Data Fetching & Sync Engine
// ==========================================================================
async function loadHomeDashboardData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-house text-primary me-1"></i>Syncing Team Home...', 'Loading latest organization, announcements, and events');
    }

    try {
        const [
            partnersRows,
            ranksRows,
            personsRows,
            relationsRows,
            permissionsRows,
            announcementRows,
            eventRows,
            resourceRows,
            monthlyPerfRows
        ] = await Promise.all([
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.PARTNERS).catch(err => { console.warn('[PORTAL] Failed to load partners sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RANKS).catch(err => { console.warn('[PORTAL] Failed to load ranks sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.PSN, APP_CONFIG.SHEET_NAMES.PSN.PERSON).catch(err => { console.warn('[PORTAL] Failed to load person sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RELATIONS).catch(err => { console.warn('[PORTAL] Failed to load relations sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.SYS, APP_CONFIG.SHEET_NAMES.SYS.PERMISSIONS).catch(err => { console.warn('[PORTAL] Failed to load permissions sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.RES, APP_CONFIG.SHEET_NAMES.RES.ANNOUNCEMENTS).catch(err => { console.warn('[PORTAL] Failed to load announcements sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.RES, APP_CONFIG.SHEET_NAMES.RES.EVENTS).catch(err => { console.warn('[PORTAL] Failed to load events sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.RES, APP_CONFIG.SHEET_NAMES.RES.RESOURCES).catch(err => { console.warn('[PORTAL] Failed to load resources sheet:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.MONTHLY_PERFS).catch(err => { console.warn('[PORTAL] Failed to load monthly perfs sheet:', err); return []; })
        ]);

        const ranksMap = buildHomeRanksMap(ranksRows);
        const personsMap = buildHomePersonsMap(personsRows);
        const allPartners = parseHomePartners(partnersRows, ranksMap, personsMap);
        const visibilityResult = resolveHomeVisiblePartners(allPartners, relationsRows, personsRows, permissionsRows);

        homeState.visiblePartners = visibilityResult.visiblePartners;
        homeState.selfPartner = visibilityResult.selfPartner;
        homeState.visibilityLabel = visibilityResult.scopeLabel;
        homeState.isCoreScope = visibilityResult.isCoreScope;
        homeState.announcements = parseHomeAnnouncements(announcementRows);
        homeState.upcomingEvents = parseHomeUpcomingEvents(eventRows);
        homeState.monthlyPerfs = parseHomeMonthlyPerfs(monthlyPerfRows);
        homeState.resourcesCount = countActiveResources(resourceRows);

        renderHeaderAndHero();
        renderPerfCalendarReminder();
        renderPersonalSummary();
        renderHudStats();
        renderRankDistributionChart();
        renderTeamStatusChart();
        renderRegionDistributionChart();
        renderHomeTicker();
        renderAnnouncementsTable();
        renderUpcomingEventsList();
        updateSyncTimestamp();

        if (typeof AppToast !== 'undefined') {
            AppToast.success('Team home data synced');
        }
    } catch (err) {
        console.error('Failed to load team home:', err);
        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('Unable to load team home data. Please check your network or Google Sheet permissions.', {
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

// ==========================================================================
// 3. Session Scope & Organization Data Parsers
// ==========================================================================
function getHomeSessionInfo() {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (!raw) return { email: '', name: '', isCoreHub: false };
        const parsed = JSON.parse(raw);
        const hubPerm = parsed.permissions?.hub || '';
        return {
            email: (parsed.user || '').toLowerCase().trim(),
            name: (parsed.name || '').trim(),
            isCoreHub: (hubPerm === '編輯' || hubPerm === '檢視')
        };
    } catch (e) {
        return { email: '', name: '', isCoreHub: false };
    }
}

function buildHomeRanksMap(rows) {
    const map = {};
    if (!Array.isArray(rows)) return map;
    rows.forEach((r, idx) => {
        const id = getVal(r, 0, '');
        const code = getVal(r, 1, '');
        const info = {
            rankId: id,
            rankCode: code,
            rankLevel: parseInt(getVal(r, 2, '10'), 10) || 10,
            rankName: getVal(r, 4, '') || getVal(r, 3, '') || code || 'Member',
            badgeColorHex: getVal(r, 26, '#38bdf8'),
            sortOrder: parseInt(getVal(r, 27, String((idx + 1) * 10)), 10) || ((idx + 1) * 10)
        };
        if (id) map[id] = info;
        if (code) map[code] = info;
    });
    return map;
}

function buildHomePersonsMap(rows) {
    const map = {};
    if (!Array.isArray(rows)) return map;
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
            : (personObj.name_en || personObj.display_name || personObj.preferred_name || personObj.name_zh || personId);

        map[personId] = {
            name: resolvedName || 'Team Partner',
            location: getVal(r, 15, '') || getVal(r, 14, '') || '',
            email: getVal(r, 17, '').toLowerCase().trim()
        };
    });
    return map;
}

function parseHomePartners(rows, ranksMap, personsMap) {
    if (!Array.isArray(rows)) return [];
    return rows.map(r => {
        const partnerId = getVal(r, 0, '');
        const personId = getVal(r, 1, '');
        const operatorStatus = getVal(r, 22, '活躍') || 'Unfilled';
        const exitDate = getVal(r, 33, '');
        if (!partnerId || exitDate !== '' || operatorStatus === '退出') return null;

        const person = personsMap[personId] || {};
        const currentRankId = getVal(r, 13, '');
        const highestRankId = getVal(r, 14, '') || currentRankId;
        const rankInfo = ranksMap[currentRankId] || {
            rankId: currentRankId,
            rankName: currentRankId || 'Unfilled',
            badgeColorHex: '#38bdf8',
            sortOrder: 999
        };
        const highestRankInfo = ranksMap[highestRankId] || rankInfo;

        return {
            partnerId,
            personId,
            name: person.name || getVal(r, 3, '') || partnerId,
            relationType: getVal(r, 8, ''),
            spousePartnerId: getVal(r, 7, ''),
            sponsorId: getVal(r, 9, ''),
            placementId: getVal(r, 10, ''),
            knownMentorId: getVal(r, 11, ''),
            rankName: rankInfo.rankName || 'Unfilled',
            highestRankName: highestRankInfo.rankName || rankInfo.rankName || 'Unfilled',
            rankColor: rankInfo.badgeColorHex || '#38bdf8',
            rankOrder: rankInfo.sortOrder || 999,
            countryCode: (getVal(r, 17, 'TW') || 'Unfilled').toUpperCase(),
            location: person.location || '',
            operatorStatus
        };
    }).filter(Boolean);
}

function resolveHomeVisiblePartners(allPartners, relationsRows, personsRows, permissionsRows) {
    const session = getHomeSessionInfo();
    let boundPartnerId = '';

    if (session.email && Array.isArray(permissionsRows)) {
        const permRow = permissionsRows.find(r => getVal(r, 1, '').toLowerCase().trim() === session.email);
        if (permRow) boundPartnerId = getVal(permRow, 2, '').trim();
    }

    let selfPartner = boundPartnerId ? allPartners.find(p => p.partnerId === boundPartnerId) : null;
    if (!selfPartner && session.email && Array.isArray(personsRows)) {
        const matchedPersonIds = new Set();
        personsRows.forEach(r => {
            const email = getVal(r, 17, '').toLowerCase().trim();
            if (email && email === session.email) matchedPersonIds.add(getVal(r, 0, ''));
        });
        selfPartner = allPartners.find(p => matchedPersonIds.has(p.personId)) || null;
    }

    if (session.isCoreHub || (selfPartner && selfPartner.relationType === '核心成員')) {
        return {
            visiblePartners: allPartners,
            selfPartner,
            scopeLabel: 'Core Member Full View',
            isCoreScope: true
        };
    }

    const rayPartner = allPartners.find(p =>
        p.personId === 'PSN-TW-001' || p.name.includes('翁榮祥') || p.name.includes('榮祥')
    );

    if (!selfPartner || !rayPartner) {
        return {
            visiblePartners: selfPartner ? collectHomeSubtree(selfPartner.partnerId, allPartners, relationsRows, true) : [],
            selfPartner,
            scopeLabel: 'Personal Org View',
            isCoreScope: false
        };
    }

    const raySubtree = collectHomeSubtree(rayPartner.partnerId, allPartners, relationsRows, false);
    const raySidelines = collectHomeRaySidelines(rayPartner, allPartners, raySubtree);
    const isUnderRay = (selfPartner.partnerId !== rayPartner.partnerId) && raySubtree.has(selfPartner.partnerId);

    if (isUnderRay) {
        const selfSubtree = collectHomeSubtree(selfPartner.partnerId, allPartners, relationsRows, false);
        return {
            visiblePartners: allPartners.filter(p => selfSubtree.has(p.partnerId) || raySidelines.has(p.partnerId)),
            selfPartner,
            scopeLabel: 'Personal Downline View (Sidelines Hidden)',
            isCoreScope: false
        };
    }

    const selfSubtree = collectHomeSubtree(selfPartner.partnerId, allPartners, relationsRows, false);
    return {
        visiblePartners: allPartners.filter(p =>
            selfSubtree.has(p.partnerId) || raySidelines.has(p.partnerId) || p.partnerId === rayPartner.partnerId
        ),
        selfPartner,
        scopeLabel: 'Team Collaboration View',
        isCoreScope: false
    };
}

function collectHomeSubtree(rootPartnerId, allPartners, relationsRows, returnArray = false) {
    const idSet = new Set([rootPartnerId]);
    if (Array.isArray(relationsRows)) {
        relationsRows.forEach(r => {
            const ancestor = getVal(r, 1, '');
            const descendant = getVal(r, 2, '');
            if (ancestor === rootPartnerId && descendant) idSet.add(descendant);
        });
    }

    let changed = true;
    while (changed) {
        changed = false;
        allPartners.forEach(p => {
            const parents = [p.sponsorId, p.placementId, p.knownMentorId].filter(Boolean);
            const isChild = parents.some(pid => idSet.has(pid));
            const isSpouse = p.spousePartnerId && idSet.has(p.spousePartnerId);
            if ((isChild || isSpouse) && !idSet.has(p.partnerId)) {
                idSet.add(p.partnerId);
                changed = true;
            }
        });
    }
    return returnArray ? allPartners.filter(p => idSet.has(p.partnerId)) : idSet;
}

function collectHomeRaySidelines(rayPartner, allPartners, raySubtree) {
    const sidelineSet = new Set();
    const rayParents = new Set([rayPartner.sponsorId, rayPartner.placementId, rayPartner.knownMentorId].filter(Boolean));
    allPartners.forEach(p => {
        if (p.partnerId === rayPartner.partnerId || raySubtree.has(p.partnerId)) return;
        const pParents = [p.sponsorId, p.placementId, p.knownMentorId].filter(Boolean);
        const sharesParentWithRay = pParents.some(pid => rayParents.has(pid));
        const markedAsRaySideline = (p.relationType === '旁線' && !raySubtree.has(p.partnerId));
        if (sharesParentWithRay || markedAsRaySideline) sidelineSet.add(p.partnerId);
    });
    return sidelineSet;
}

// ==========================================================================
// 4. Announcements, Events, Resources & Training Parsers
// ==========================================================================
function normalizeNullableText(val) {
    if (!val) return '';
    const trimmed = String(val).trim();
    return trimmed.toUpperCase() === 'NULL' ? '' : trimmed;
}

function parseFlexibleTimestamp(str) {
    if (!str) return NaN;
    const raw = String(str).trim().replace(/\//g, '-');
    const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
    if (match) {
        const [, y, m, d, hh = '00', mm = '00', ss = '00'] = match;
        return new Date(`${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}T${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:${ss.padStart(2, '0')}`).getTime();
    }
    return new Date(raw.replace(' ', 'T')).getTime();
}

function parseHomeAnnouncements(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const now = Date.now();

    return rows.map((r, idx) => {
        const rawPinned = getVal(r, 10, 'N').toUpperCase();
        const isPinned = (rawPinned === 'Y' || rawPinned === 'TRUE' || rawPinned === '1' || rawPinned === '是');
        const rawUnit = getVal(r, 1, '葡眾官方').toUpperCase();
        const publisherUnit = (rawUnit === 'COMPANY' || rawUnit === '葡眾官方') ? 'COMPANY' : 'TEAM';

        return {
            announcementId: getVal(r, 0, `ANN-${idx + 1}`),
            publisherUnit,
            countryCode: getVal(r, 2, 'TW').toUpperCase(),
            category: getVal(r, 3, 'Important') || 'Important',
            title: getVal(r, 4, ''),
            summary: normalizeNullableText(getVal(r, 5, '')),
            contentHtml: normalizeNullableText(getVal(r, 6, '')),
            coverImageUrl: normalizeNullableText(getVal(r, 7, '')),
            linkUrl: normalizeNullableText(getVal(r, 8, '#')) || '#',
            isPinned,
            status: getVal(r, 11, '已發布'),
            publishStartAt: normalizeNullableText(getVal(r, 12, '')),
            publishEndAt: normalizeNullableText(getVal(r, 13, '')),
            createdAt: normalizeNullableText(getVal(r, 16, '')),
            modifiedAt: normalizeNullableText(getVal(r, 18, ''))
        };
    }).filter(item => {
        const upperStatus = String(item.status || '').trim().toUpperCase();
        if (!item.title || (upperStatus !== 'PUBLISHED' && upperStatus !== '已發布')) return false;

        if (item.publishStartAt) {
            const startMs = parseFlexibleTimestamp(item.publishStartAt);
            if (!isNaN(startMs) && startMs > now) return false;
        }
        if (item.publishEndAt) {
            const endMs = parseFlexibleTimestamp(item.publishEndAt);
            if (!isNaN(endMs) && endMs < now) return false;
        }
        return true;
    }).sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        const tsA = parseFlexibleTimestamp(a.publishStartAt || a.createdAt || a.modifiedAt) || 0;
        const tsB = parseFlexibleTimestamp(b.publishStartAt || b.createdAt || b.modifiedAt) || 0;
        return tsB - tsA;
    });
}

function parseHomeUpcomingEvents(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return [];
    const now = Date.now();
    const eventTypeLabels = {
        ONLINE_MEET: 'Online Seminar',
        OFFLINE_OP: 'OPP Briefing',
        OFFLINE_GATHER: 'Offline Gathering',
        RALLY: 'Award Rally',
        TRAINING: 'Internal Training'
    };

    const activeEvents = rows.map(r => {
        const statusRaw = getVal(r, 21, '').toUpperCase();
        if (statusRaw === '已取消' || statusRaw === 'CANCELLED' || statusRaw === '草稿' || statusRaw === 'DRAFT') {
            return null;
        }
        const title = getVal(r, 4, '');
        if (!title) return null;

        const rawType = getVal(r, 5, 'ONLINE_MEET');
        const startTime = getVal(r, 12, '');
        const endTime = getVal(r, 13, '');
        const startMs = parseFlexibleTimestamp(startTime);
        const endMs = parseFlexibleTimestamp(endTime || startTime);
        const isExpired = (statusRaw === '已結束' || statusRaw === 'ENDED') || (!isNaN(endMs) && endMs < now);

        return {
            title,
            location: getVal(r, 1, 'Online') || 'Online',
            type: eventTypeLabels[rawType.toUpperCase()] || rawType,
            speaker: getVal(r, 8, ''),
            startTime,
            startMs: isNaN(startMs) ? 0 : startMs,
            isExpired
        };
    }).filter(Boolean);

    return activeEvents
        .filter(e => !e.isExpired)
        .sort((a, b) => a.startMs - b.startMs);
}

function countActiveResources(rows) {
    if (!Array.isArray(rows)) return 0;
    return rows.filter(r => {
        const title = getVal(r, 1, '');
        const isActiveRaw = getVal(r, 9, 'Y').toUpperCase();
        const isActive = (isActiveRaw === '' || isActiveRaw === 'Y' || isActiveRaw === 'TRUE' || isActiveRaw === '1' || isActiveRaw === '是');
        return Boolean(title && isActive);
    }).length;
}

function parseHomeMonthlyPerfs(rows) {
    if (!Array.isArray(rows)) return [];
    return rows.map(r => {
        const partnerId = getVal(r, 1, '');
        const perfMonth = getVal(r, 2, '');
        const personalSv = parseFloat(String(getVal(r, 3, '0')).replace(/,/g, '')) || 0;
        const groupSv = parseFloat(String(getVal(r, 4, '0')).replace(/,/g, '')) || 0;
        return { partnerId, perfMonth, personalSv, groupSv };
    }).filter(rec => rec.partnerId);
}

// ==========================================================================
// 5. Rendering (Header / Calendar / Personal / HUD / Charts / Table / Events)
// ==========================================================================
function renderHeaderAndHero() {
    const $badge = $('#badgeVisibilityScope');
    $badge.text(homeState.visibilityLabel)
        .toggleClass('badge-warning-subtle', homeState.isCoreScope)
        .toggleClass('badge-info-subtle', !homeState.isCoreScope);

    const session = getHomeSessionInfo();
    const displayName = homeState.selfPartner?.name || session.name;
    if (displayName) {
        $('#heroGreetingTitle').text(`Welcome back, ${displayName}`);
    } else {
        $('#heroGreetingTitle').text("Welcome back to Ray's Team Workspace");
    }
}

function formatDateCountdownLabel(dateStr) {
    if (!dateStr) return 'Not Set';
    const cleanDate = (typeof AppDate !== 'undefined' && typeof AppDate.toInput === 'function')
        ? AppDate.toInput(dateStr)
        : String(dateStr).split(/[T ]/)[0];
    if (!cleanDate) return 'Not Set';

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${cleanDate}T00:00:00`);
    if (isNaN(target.getTime())) return cleanDate;

    const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 0) return `${cleanDate} (${diffDays}d left)`;
    if (diffDays === 0) return `${cleanDate} (Due Today)`;
    return `${cleanDate} (Ended)`;
}

function renderPerfCalendarReminder() {
    const marketRegion = homeState.selfPartner?.countryCode === 'MY' ? 'MY' : 'TW';
    const now = new Date();
    const fallbackMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const perfCal = (typeof AppDate !== 'undefined' && typeof AppDate.getPerfCalendar === 'function')
        ? AppDate.getPerfCalendar(null, marketRegion)
        : null;

    const calcMonth = perfCal?.calc_month || fallbackMonth;
    $('#perfCalendarMarketBadge').text(`${marketRegion} Market`);
    $('#perfCalendarTitle').text(`${calcMonth} Closing & Supplement Schedule`);

    if (!perfCal) {
        $('#perfClosingDateText').text('Per Official Notice');
        $('#perfSuppDateText').text('Per Official Notice');
        $('#perfCalendarHintText').text('Monthly performance calendar not found; please check the Team Calendar for details.');
        return;
    }

    $('#perfClosingDateText').text(formatDateCountdownLabel(perfCal.closing_date));
    $('#perfSuppDateText').text(formatDateCountdownLabel(perfCal.supp_date));
    const cutoffHint = perfCal.closing_cutoff_at ? `Closing cutoff: ${perfCal.closing_cutoff_at}` : 'Please note the monthly closing and supplement deadlines for order planning.';
    $('#perfCalendarHintText').text(perfCal.holiday_notes ? `${cutoffHint} | ${perfCal.holiday_notes}` : cutoffHint);
}

function renderPersonalSummary() {
    const session = getHomeSessionInfo();
    const self = homeState.selfPartner;
    const displayName = self?.name || session.name || 'Team Partner';
    $('#personalSummaryName').text(displayName);

    if (self) {
        const marketBadge = `<span class="badge badge-secondary-subtle">${escapeHtml(self.countryCode)}</span>`;
        const currentBadge = `<span class="badge badge-info-subtle">Current: ${escapeHtml(self.rankName)}</span>`;
        const highestBadge = (self.highestRankName && self.highestRankName !== self.rankName)
            ? `<span class="badge badge-warning-subtle">Highest: ${escapeHtml(self.highestRankName)}</span>`
            : '';
        $('#personalRankBadges').html(`${marketBadge}${currentBadge}${highestBadge}`);
    } else {
        $('#personalRankBadges').html('<span class="badge badge-secondary-subtle">Unlinked Profile</span>');
    }

    const activeTarget = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.ORG?.SV_LINE_ACTIVE) || 160;
    const managerTarget = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.ORG?.SV_LINE_MANAGER) || 3200;

    const marketRegion = self?.countryCode === 'MY' ? 'MY' : 'TW';
    const now = new Date();
    const fallbackMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const currentPerfMonth = (typeof AppDate !== 'undefined' && typeof AppDate.resolvePerfMonth === 'function')
        ? AppDate.resolvePerfMonth(now, undefined, false, marketRegion)
        : fallbackMonth;

    const myPerf = self
        ? (homeState.monthlyPerfs.find(p => p.partnerId === self.partnerId && p.perfMonth === currentPerfMonth) || null)
        : null;

    const personalSv = myPerf ? myPerf.personalSv : 0;
    const groupSv = myPerf ? myPerf.groupSv : 0;
    const pct160 = Math.min(100, Math.round((personalSv / activeTarget) * 100));
    const pct3200 = Math.min(100, Math.round((groupSv / managerTarget) * 100));

    $('#personalSv160Text').text(`${personalSv.toLocaleString('en-US')} / ${activeTarget.toLocaleString('en-US')} SV`);
    $('#personalSv3200Text').text(`${groupSv.toLocaleString('en-US')} / ${managerTarget.toLocaleString('en-US')} SV`);
    $('#personalSv160Bar').css('width', `${pct160}%`).attr('aria-valuenow', pct160);
    $('#personalSv3200Bar').css('width', `${pct3200}%`).attr('aria-valuenow', pct3200);
}

function updateSyncTimestamp() {
    const now = new Date();
    const formatted = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    $('#textLastSyncAt').html(`<i class="fa-regular fa-clock me-1"></i>Last synced: ${formatted}`);
}

function renderHudStats() {
    const partners = homeState.visiblePartners;
    const activeCount = partners.filter(p => p.operatorStatus === '活躍').length;
    const dormantCount = partners.filter(p => p.operatorStatus === '沉睡' || p.operatorStatus === '停滯').length;

    $('#statVisiblePartners').text(partners.length.toLocaleString('en-US'));
    $('#statActivePartners').text(activeCount.toLocaleString('en-US'));
    $('#statDormantPartners').text(dormantCount.toLocaleString('en-US'));
    $('#statActiveAnnouncements').text(homeState.announcements.length.toLocaleString('en-US'));
    $('#statUpcomingEvents').text(homeState.upcomingEvents.length.toLocaleString('en-US'));
    $('#statCloudResources').text(homeState.resourcesCount.toLocaleString('en-US'));
}

function renderRankDistributionChart() {
    if (typeof AppChart === 'undefined') return;

    const countMap = new Map();
    const colorMap = new Map();
    const orderMap = new Map();

    homeState.visiblePartners.forEach(p => {
        const label = p.rankName || 'Unfilled';
        countMap.set(label, (countMap.get(label) || 0) + 1);
        if (!colorMap.has(label)) colorMap.set(label, p.rankColor || AppChart.tokens.palette[1]);
        if (!orderMap.has(label)) orderMap.set(label, p.rankOrder || 999);
    });

    const sortedLabels = Array.from(countMap.keys()).sort((a, b) => (orderMap.get(a) || 999) - (orderMap.get(b) || 999));
    const data = sortedLabels.map(lbl => countMap.get(lbl));
    const colors = sortedLabels.map(lbl => colorMap.get(lbl));

    AppChart.render('chartRankDistribution', AppChart.createDoughnut({
        labels: sortedLabels.length ? sortedLabels : ['No Data'],
        data: data.length ? data : [0],
        colors: colors.length ? colors : [AppChart.tokens.muted],
        unit: '',
        decimals: 0
    }));
}

function renderTeamStatusChart() {
    if (typeof AppChart === 'undefined') return;

    const statusMap = {
        '活躍': { label: 'Active', color: '#10b981' },
        '停滯': { label: 'Stagnant', color: '#fbbf24' },
        '沉睡': { label: 'Dormant', color: '#f43f5e' },
        '未填': { label: 'Unfilled', color: AppChart.tokens.muted }
    };

    const counts = { Active: 0, Stagnant: 0, Dormant: 0, Unfilled: 0 };
    homeState.visiblePartners.forEach(p => {
        const entry = statusMap[p.operatorStatus] || statusMap['未填'];
        counts[entry.label] += 1;
    });

    const order = ['Active', 'Stagnant', 'Dormant', 'Unfilled'];
    const colorByLabel = {
        Active: '#10b981',
        Stagnant: '#fbbf24',
        Dormant: '#f43f5e',
        Unfilled: AppChart.tokens.muted
    };

    const labels = order.filter(k => counts[k] > 0 || k !== 'Unfilled');
    const data = labels.map(k => counts[k]);
    const colors = labels.map(k => colorByLabel[k]);

    AppChart.render('chartTeamStatus', AppChart.createDoughnut({
        labels: labels.length ? labels : ['No Data'],
        data: data.length ? data : [0],
        colors: colors.length ? colors : [AppChart.tokens.muted],
        unit: '',
        decimals: 0
    }));
}

function renderRegionDistributionChart() {
    if (typeof AppChart === 'undefined') return;

    const countMap = new Map();
    let unfilledCount = 0;

    homeState.visiblePartners.forEach(p => {
        const rawLoc = String(p.location || '').trim();
        if (!rawLoc || rawLoc === '未填' || rawLoc === '未設定' || rawLoc.toLowerCase() === 'unfilled') {
            unfilledCount += 1;
        } else {
            countMap.set(rawLoc, (countMap.get(rawLoc) || 0) + 1);
        }
    });

    const namedEntries = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
    const finalLabels = namedEntries.map(([lbl]) => lbl);
    const finalData = namedEntries.map(([, cnt]) => cnt);

    if (unfilledCount > 0) {
        finalLabels.push('Unfilled');
        finalData.push(unfilledCount);
    }

    AppChart.render('chartRegionDistribution', AppChart.createDoughnut({
        labels: finalLabels.length ? finalLabels : ['No Data'],
        data: finalData.length ? finalData : [0],
        unit: '',
        decimals: 0
    }));
}

function renderHomeTicker() {
    const latest = homeState.announcements[0];
    const $link = $('#homeTickerLink');
    const $date = $('#homeTickerDate');

    if (!latest) {
        $link.removeAttr('data-announcement-id').attr('href', 'brd-announcements.html').text('No announcements yet. Click to view all.');
        $date.text('--');
        return;
    }

    const prefix = latest.isPinned ? '[Pinned] ' : '';
    const rawDate = (latest.publishStartAt || latest.createdAt || '').split(/[T ]/)[0] || 'Latest';
    $link.attr('data-announcement-id', latest.announcementId).attr('href', '#').text(`${prefix}${latest.title}`);
    $date.text(rawDate);
}

function renderAnnouncementsTable() {
    const topItems = homeState.announcements.slice(0, 8);
    const formatted = topItems.map(item => ({
        announcementId: item.announcementId,
        category: item.category,
        publisherUnit: item.publisherUnit,
        title: item.title,
        isPinned: item.isPinned,
        date: (item.publishStartAt || item.createdAt || '').split(/[T ]/)[0] || '--'
    }));

    if (homeState.dataTableHomeAnnouncements) {
        homeState.dataTableHomeAnnouncements.clear().rows.add(formatted).draw();
        return;
    }

    homeState.dataTableHomeAnnouncements = $('#tableHomeAnnouncements').DataTable({
        data: formatted,
        autoWidth: false,
        paging: false,
        searching: false,
        info: false,
        order: [],
        language: {
            emptyTable: 'No announcements available'
        },
        columns: [
            {
                data: 'category',
                width: '95px',
                render: function (val) {
                    const meta = HOME_ANNOUNCEMENT_CATEGORY_MAP[val] || { label: val || 'Other', badgeCls: 'badge-secondary-subtle' };
                    return `<span class="badge ${meta.badgeCls}">${escapeHtml(meta.label)}</span>`;
                }
            },
            {
                data: 'publisherUnit',
                width: '105px',
                render: function (val) {
                    if (val === 'COMPANY') {
                        return '<span class="badge badge-primary-subtle"><i class="fa-solid fa-building me-1"></i>Official</span>';
                    }
                    return '<span class="badge badge-info-subtle"><i class="fa-solid fa-users-gear me-1"></i>Team</span>';
                }
            },
            {
                data: 'title',
                width: '320px',
                render: function (val, type, row) {
                    const pinBadge = row.isPinned ? '<span class="badge badge-warning-subtle me-1"><i class="fa-solid fa-thumbtack me-1"></i>Pinned</span>' : '';
                    return `<div class="cell-wrap">${pinBadge}${escapeHtml(val)}</div>`;
                }
            },
            {
                data: 'date',
                width: '105px',
                render: val => `<span class="text-secondary small">${escapeHtml(val)}</span>`
            },
            {
                data: 'announcementId',
                width: '70px',
                orderable: false,
                className: 'text-end',
                render: function (id) {
                    return `<div class="d-flex align-items-center justify-content-end gap-1">
                        <button type="button" class="btn btn-sm btn-outline-info py-1 px-2 btn-view-announcement" data-id="${escapeHtml(id)}" title="View Details">
                            <i class="fa-solid fa-magnifying-glass"></i>
                        </button>
                    </div>`;
                }
            }
        ]
    });
}

function renderUpcomingEventsList() {
    const $container = $('#containerUpcomingEvents');
    const items = homeState.upcomingEvents.slice(0, 4);

    if (items.length === 0) {
        $container.html(`
            <div class="text-center text-secondary py-4 my-auto">
                <i class="fa-regular fa-calendar-xmark fs-3 mb-2 d-block opacity-50"></i>
                <p class="small mb-2">No upcoming events scheduled</p>
                <a href="brd-calendar.html" class="btn btn-outline-info btn-sm rounded-pill px-3">View Calendar</a>
            </div>
        `);
        return;
    }

    const html = items.map(ev => {
        const dateText = ev.startTime ? escapeHtml(ev.startTime.replace('T', ' ')) : 'TBD';
        const speakerText = ev.speaker ? ` · Speaker: ${escapeHtml(ev.speaker)}` : '';
        return `
            <a href="brd-calendar.html" class="home-event-item text-decoration-none d-block">
                <div class="d-flex align-items-center justify-content-between gap-2 mb-1">
                    <span class="badge badge-info-subtle">${escapeHtml(ev.type)}</span>
                    <span class="badge badge-secondary-subtle">${escapeHtml(ev.location)}</span>
                </div>
                <div class="fw-semibold text-light small mb-1">${escapeHtml(ev.title)}</div>
                <div class="text-secondary small"><i class="fa-regular fa-clock me-1"></i>${dateText}${speakerText}</div>
            </a>
        `;
    }).join('');

    $container.html(html);
}

// ==========================================================================
// 6. Announcement Detail Modal & Helpers
// ==========================================================================
function openAnnouncementDetailModal(announcementId) {
    const item = homeState.announcements.find(a => a.announcementId === announcementId);
    if (!item) return;

    const catMeta = HOME_ANNOUNCEMENT_CATEGORY_MAP[item.category] || { label: item.category, badgeCls: 'badge-secondary-subtle' };
    const unitBadge = item.publisherUnit === 'COMPANY'
        ? '<span class="badge badge-primary-subtle">Official</span>'
        : '<span class="badge badge-info-subtle">Team</span>';
    const pinBadge = item.isPinned ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>Pinned</span>' : '';

    $('#modalHomeAnnouncementBadges').html(`<span class="badge ${catMeta.badgeCls}">${escapeHtml(catMeta.label)}</span>${unitBadge}${pinBadge}`);
    $('#modalHomeAnnouncementTitle').text(item.title);

    const rawCover = String(item.coverImageUrl || '').trim();
    const safeCoverUrl = (/^(?:\.\.?\/|\/(?!\/)|assets\/)/.test(rawCover) && !/[\u0000-\u001F\u007F\\]/.test(rawCover))
        ? rawCover
        : sanitizeUrl(rawCover, '');
    if (safeCoverUrl) {
        $('#modalHomeAnnouncementCover').attr('src', safeCoverUrl);
        $('#modalHomeAnnouncementCoverWrap').removeClass('d-none');
    } else {
        $('#modalHomeAnnouncementCover').attr('src', '');
        $('#modalHomeAnnouncementCoverWrap').addClass('d-none');
    }

    const bodyText = item.contentHtml || item.summary || 'Please open the Announcements page to view full details.';
    const bodyHtml = `<p class="mb-0" style="white-space: pre-wrap;">${escapeHtml(bodyText)}</p>`;
    $('#modalHomeAnnouncementBody').html(bodyHtml);

    const rawLink = (item.linkUrl && item.linkUrl !== '#') ? String(item.linkUrl).trim() : '';
    const safeExternalLink = sanitizeUrl(rawLink, '');
    const isSafeLocalLink = Boolean(rawLink) && !/[\u0000-\u001F\u007F\\]/.test(rawLink) && !rawLink.startsWith('//') && !/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(rawLink);
    const targetHref = safeExternalLink || (isSafeLocalLink ? rawLink : 'brd-announcements.html');
    const isExternal = Boolean(safeExternalLink && /^https?:\/\//i.test(safeExternalLink));
    $('#modalHomeAnnouncementLink')
        .attr('href', targetHref)
        .attr('target', isExternal ? '_blank' : '_self')
        .attr('rel', isExternal ? 'noopener noreferrer' : '');

    const modalEl = document.getElementById('modalHomeAnnouncementDetail');
    if (modalEl && typeof bootstrap !== 'undefined') {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

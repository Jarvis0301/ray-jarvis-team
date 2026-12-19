// ==========================================================================
// team/js/home.js
// 團隊版「首頁」主控邏輯（唯讀視角、即時同步 Google Sheets、AppChart 與 DataTables）
// ==========================================================================

const homeState = {
    visiblePartners: [],
    announcements: [],
    upcomingEvents: [],
    monthlyPerfs: [],
    resourcesCount: 0,
    selfPartner: null,
    visibilityLabel: '組織視角',
    isCoreScope: false,
    dataTableHomeAnnouncements: null
};

const HOME_ANNOUNCEMENT_CATEGORY_MAP = {
    '重要': { label: '重要', badgeCls: 'badge-danger-subtle' },
    '活動': { label: '活動', badgeCls: 'badge-primary-subtle' },
    '權益': { label: '權益', badgeCls: 'badge-info-subtle' },
    '產品': { label: '產品', badgeCls: 'badge-success-subtle' },
    '法務': { label: '法務', badgeCls: 'badge-warning-subtle' },
    '其他': { label: '其他', badgeCls: 'badge-secondary-subtle' },
    Important: { label: 'Important', badgeCls: 'badge-danger-subtle' },
    Activity: { label: 'Activity', badgeCls: 'badge-primary-subtle' },
    Benefit: { label: 'Benefit', badgeCls: 'badge-info-subtle' },
    Product: { label: 'Product', badgeCls: 'badge-success-subtle' },
    Legal: { label: 'Legal', badgeCls: 'badge-warning-subtle' },
    Other: { label: 'Other', badgeCls: 'badge-secondary-subtle' }
};

// ==========================================================================
// 1. 生命週期初始化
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
// 2. 資料讀取與同步引擎
// ==========================================================================
async function loadHomeDashboardData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-house text-primary me-1"></i>同步團隊戰略首頁...', '正在載入最新組織、公告與活動資料');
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
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.PARTNERS).catch(err => { console.warn('[PORTAL] 載入夥伴主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RANKS).catch(err => { console.warn('[PORTAL] 載入職級主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.PSN, APP_CONFIG.SHEET_NAMES.PSN.PERSON).catch(err => { console.warn('[PORTAL] 載入人員主檔失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RELATIONS).catch(err => { console.warn('[PORTAL] 載入組織關聯失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.SYS, APP_CONFIG.SHEET_NAMES.SYS.PERMISSIONS).catch(err => { console.warn('[PORTAL] 載入權限設定失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.RES, APP_CONFIG.SHEET_NAMES.RES.ANNOUNCEMENTS).catch(err => { console.warn('[PORTAL] 載入公告資料失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.RES, APP_CONFIG.SHEET_NAMES.RES.EVENTS).catch(err => { console.warn('[PORTAL] 載入活動資料失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.RES, APP_CONFIG.SHEET_NAMES.RES.RESOURCES).catch(err => { console.warn('[PORTAL] 載入雲端資源失敗:', err); return []; }),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.MONTHLY_PERFS).catch(err => { console.warn('[PORTAL] 載入月績效資料失敗:', err); return []; })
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
            AppToast.success('團隊首頁資料已同步完成');
        }
    } catch (err) {
        console.error('團隊首頁載入失敗:', err);
        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('無法載入團隊首頁資料，請確認網路連線或試算表讀取權限！', {
                title: '資料連線失敗',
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
// 3. 登入者視角與組織資料解析（對齊 team-members.js 權限隔離規則）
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
            rankNameZh: getVal(r, 3, '') || code || '會員',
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
            : (personObj.display_name || personObj.name_zh || personObj.name_en || personObj.preferred_name || personId);

        map[personId] = {
            name: resolvedName || '團隊夥伴',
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
        const operatorStatus = getVal(r, 22, '活躍') || '未填';
        const exitDate = getVal(r, 33, '');
        if (!partnerId || exitDate !== '' || operatorStatus === '退出') return null;

        const person = personsMap[personId] || {};
        const currentRankId = getVal(r, 13, '');
        const highestRankId = getVal(r, 14, '') || currentRankId;
        const rankInfo = ranksMap[currentRankId] || {
            rankId: currentRankId,
            rankNameZh: currentRankId || '未填',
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
            rankName: rankInfo.rankNameZh || '未填',
            highestRankName: highestRankInfo.rankNameZh || rankInfo.rankNameZh || '未填',
            rankColor: rankInfo.badgeColorHex || '#38bdf8',
            rankOrder: rankInfo.sortOrder || 999,
            countryCode: (getVal(r, 17, 'TW') || '未填').toUpperCase(),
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
            scopeLabel: '核心成員全組織視角',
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
            scopeLabel: '個人組織視角',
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
            scopeLabel: '個人傘下組織視角（已隱藏旁線）',
            isCoreScope: false
        };
    }

    const selfSubtree = collectHomeSubtree(selfPartner.partnerId, allPartners, relationsRows, false);
    return {
        visiblePartners: allPartners.filter(p =>
            selfSubtree.has(p.partnerId) || raySidelines.has(p.partnerId) || p.partnerId === rayPartner.partnerId
        ),
        selfPartner,
        scopeLabel: '體系協作視角',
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
// 4. 公告、活動與雲端資源解析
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
            category: getVal(r, 3, '重要') || '重要',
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
        ONLINE_MEET: '線上講座',
        OFFLINE_OP: '創業說明會',
        OFFLINE_GATHER: '線下聚會',
        RALLY: '表揚大會',
        TRAINING: '內部培訓'
    };

    const activeEvents = rows.map(r => {
        const statusRaw = getVal(r, 21, '').toUpperCase();
        if (statusRaw === '已取消' || statusRaw === 'CANCELLED' || statusRaw === '草稿' || statusRaw === 'DRAFT') {
            return null;
        }
        const title = getVal(r, 4, '');
        if (!title) return null;

        const rawType = getVal(r, 5, '線上講座');
        const startTime = getVal(r, 12, '');
        const endTime = getVal(r, 13, '');
        const startMs = parseFlexibleTimestamp(startTime);
        const endMs = parseFlexibleTimestamp(endTime || startTime);
        const isExpired = (statusRaw === '已結束' || statusRaw === 'ENDED') || (!isNaN(endMs) && endMs < now);

        return {
            title,
            location: getVal(r, 1, '線上') || '線上',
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
// 5. 畫面渲染（Header / HUD / Charts / Ticker / DataTable / Events）
// ==========================================================================
function renderHeaderAndHero() {
    const $badge = $('#badgeVisibilityScope');
    $badge.text(homeState.visibilityLabel)
        .toggleClass('badge-warning-subtle', homeState.isCoreScope)
        .toggleClass('badge-info-subtle', !homeState.isCoreScope);

    const session = getHomeSessionInfo();
    const displayName = homeState.selfPartner?.name || session.name;
    if (displayName) {
        $('#heroGreetingTitle').text(`歡迎回來，${displayName}`);
    } else {
        $('#heroGreetingTitle').text('歡迎回到 榮祥團隊工作台');
    }
}

function formatDateCountdownLabel(dateStr) {
    if (!dateStr) return '尚未設定';
    const cleanDate = (typeof AppDate !== 'undefined' && typeof AppDate.toInput === 'function')
        ? AppDate.toInput(dateStr)
        : String(dateStr).split(/[T ]/)[0];
    if (!cleanDate) return '尚未設定';

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const target = new Date(`${cleanDate}T00:00:00`);
    if (isNaN(target.getTime())) return cleanDate;

    const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 0) return `${cleanDate}（剩 ${diffDays} 天）`;
    if (diffDays === 0) return `${cleanDate}（今日截止）`;
    return `${cleanDate}（已結束）`;
}

function renderPerfCalendarReminder() {
    const marketRegion = homeState.selfPartner?.countryCode === 'MY' ? 'MY' : 'TW';
    const now = new Date();
    const fallbackMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const perfCal = (typeof AppDate !== 'undefined' && typeof AppDate.getPerfCalendar === 'function')
        ? AppDate.getPerfCalendar(null, marketRegion)
        : null;

    const calcMonth = perfCal?.calc_month || fallbackMonth;
    $('#perfCalendarMarketBadge').text(`${marketRegion} 市場`);
    $('#perfCalendarTitle').text(`${calcMonth} 業績結算與補單排程`);

    if (!perfCal) {
        $('#perfClosingDateText').text('依公司公告');
        $('#perfSuppDateText').text('依公司公告');
        $('#perfCalendarHintText').text('目前尚未讀取到本月業績日曆設定，可前往行事曆查看詳細日程。');
        return;
    }

    $('#perfClosingDateText').text(formatDateCountdownLabel(perfCal.closing_date));
    $('#perfSuppDateText').text(formatDateCountdownLabel(perfCal.supp_date));
    const cutoffHint = perfCal.closing_cutoff_at ? `結算截止時間：${perfCal.closing_cutoff_at}` : '請留意結算與補單截止時間，提前完成配單規劃。';
    $('#perfCalendarHintText').text(perfCal.holiday_notes ? `${cutoffHint}｜${perfCal.holiday_notes}` : cutoffHint);
}

function renderPersonalSummary() {
    const session = getHomeSessionInfo();
    const self = homeState.selfPartner;
    const displayName = self?.name || session.name || '團隊夥伴';
    $('#personalSummaryName').text(displayName);

    if (self) {
        const marketBadge = `<span class="badge badge-secondary-subtle">${escapeHtml(self.countryCode)}</span>`;
        const currentBadge = `<span class="badge badge-info-subtle">目前：${escapeHtml(self.rankName)}</span>`;
        const highestBadge = (self.highestRankName && self.highestRankName !== self.rankName)
            ? `<span class="badge badge-warning-subtle">最高：${escapeHtml(self.highestRankName)}</span>`
            : '';
        $('#personalRankBadges').html(`${marketBadge}${currentBadge}${highestBadge}`);
    } else {
        $('#personalRankBadges').html('<span class="badge badge-secondary-subtle">未綁定夥伴檔</span>');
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

    $('#personalSv160Text').text(`${personalSv.toLocaleString('zh-TW')} / ${activeTarget.toLocaleString('zh-TW')} SV`);
    $('#personalSv3200Text').text(`${groupSv.toLocaleString('zh-TW')} / ${managerTarget.toLocaleString('zh-TW')} SV`);
    $('#personalSv160Bar').css('width', `${pct160}%`).attr('aria-valuenow', pct160);
    $('#personalSv3200Bar').css('width', `${pct3200}%`).attr('aria-valuenow', pct3200);
}

function updateSyncTimestamp() {
    const now = new Date();
    const formatted = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    $('#textLastSyncAt').html(`<i class="fa-regular fa-clock me-1"></i>最後同步：${formatted}`);
}

function renderHudStats() {
    const partners = homeState.visiblePartners;
    const activeCount = partners.filter(p => p.operatorStatus === '活躍').length;
    const dormantCount = partners.filter(p => p.operatorStatus === '沉睡' || p.operatorStatus === '停滯').length;

    $('#statVisiblePartners').text(partners.length.toLocaleString('zh-TW'));
    $('#statActivePartners').text(activeCount.toLocaleString('zh-TW'));
    $('#statDormantPartners').text(dormantCount.toLocaleString('zh-TW'));
    $('#statActiveAnnouncements').text(homeState.announcements.length.toLocaleString('zh-TW'));
    $('#statUpcomingEvents').text(homeState.upcomingEvents.length.toLocaleString('zh-TW'));
    $('#statCloudResources').text(homeState.resourcesCount.toLocaleString('zh-TW'));
}

function renderRankDistributionChart() {
    if (typeof AppChart === 'undefined') return;

    const countMap = new Map();
    const colorMap = new Map();
    const orderMap = new Map();

    homeState.visiblePartners.forEach(p => {
        const label = p.rankName || '未填';
        countMap.set(label, (countMap.get(label) || 0) + 1);
        if (!colorMap.has(label)) colorMap.set(label, p.rankColor || AppChart.tokens.palette[1]);
        if (!orderMap.has(label)) orderMap.set(label, p.rankOrder || 999);
    });

    const sortedLabels = Array.from(countMap.keys()).sort((a, b) => (orderMap.get(a) || 999) - (orderMap.get(b) || 999));
    const data = sortedLabels.map(lbl => countMap.get(lbl));
    const colors = sortedLabels.map(lbl => colorMap.get(lbl));

    AppChart.render('chartRankDistribution', AppChart.createDoughnut({
        labels: sortedLabels.length ? sortedLabels : ['無資料'],
        data: data.length ? data : [0],
        colors: colors.length ? colors : [AppChart.tokens.muted],
        unit: '位',
        decimals: 0
    }));
}

function renderTeamStatusChart() {
    if (typeof AppChart === 'undefined') return;

    const statusOrder = ['活躍', '停滯', '沉睡', '未填'];
    const statusColors = {
        '活躍': '#10b981',
        '停滯': '#fbbf24',
        '沉睡': '#f43f5e',
        '未填': AppChart.tokens.muted
    };

    const counts = { '活躍': 0, '停滯': 0, '沉睡': 0, '未填': 0 };
    homeState.visiblePartners.forEach(p => {
        const key = statusOrder.includes(p.operatorStatus) ? p.operatorStatus : '未填';
        counts[key] += 1;
    });

    const labels = statusOrder.filter(k => counts[k] > 0 || k !== '未填');
    const data = labels.map(k => counts[k]);
    const colors = labels.map(k => statusColors[k]);

    AppChart.render('chartTeamStatus', AppChart.createDoughnut({
        labels: labels.length ? labels : ['無資料'],
        data: data.length ? data : [0],
        colors: colors.length ? colors : [AppChart.tokens.muted],
        unit: '位',
        decimals: 0
    }));
}

function renderRegionDistributionChart() {
    if (typeof AppChart === 'undefined') return;

    const countMap = new Map();
    let unfilledCount = 0;

    homeState.visiblePartners.forEach(p => {
        const rawLoc = String(p.location || '').trim();
        if (!rawLoc || rawLoc === '未填' || rawLoc === '未設定') {
            unfilledCount += 1;
        } else {
            countMap.set(rawLoc, (countMap.get(rawLoc) || 0) + 1);
        }
    });

    const namedEntries = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
    const finalLabels = namedEntries.map(([lbl]) => lbl);
    const finalData = namedEntries.map(([, cnt]) => cnt);

    if (unfilledCount > 0) {
        finalLabels.push('未填');
        finalData.push(unfilledCount);
    }

    AppChart.render('chartRegionDistribution', AppChart.createDoughnut({
        labels: finalLabels.length ? finalLabels : ['無資料'],
        data: finalData.length ? finalData : [0],
        unit: '位',
        decimals: 0
    }));
}

function renderHomeTicker() {
    const latest = homeState.announcements[0];
    const $link = $('#homeTickerLink');
    const $date = $('#homeTickerDate');

    if (!latest) {
        $link.removeAttr('data-announcement-id').attr('href', 'brd-announcements.html').text('目前尚無最新公告，點擊前往公告總覽');
        $date.text('--');
        return;
    }

    const prefix = latest.isPinned ? '【置頂】' : '';
    const rawDate = (latest.publishStartAt || latest.createdAt || '').split(/[T ]/)[0] || '最新';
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
        columns: [
            {
                data: 'category',
                width: '90px',
                render: function (val) {
                    const meta = HOME_ANNOUNCEMENT_CATEGORY_MAP[val] || { label: val || '其他', badgeCls: 'badge-secondary-subtle' };
                    return `<span class="badge ${meta.badgeCls}">${escapeHtml(meta.label)}</span>`;
                }
            },
            {
                data: 'publisherUnit',
                width: '105px',
                render: function (val) {
                    if (val === 'COMPANY') {
                        return '<span class="badge badge-primary-subtle"><i class="fa-solid fa-building me-1"></i>葡眾官方</span>';
                    }
                    return '<span class="badge badge-info-subtle"><i class="fa-solid fa-users-gear me-1"></i>團隊自營</span>';
                }
            },
            {
                data: 'title',
                width: '320px',
                render: function (val, type, row) {
                    const pinBadge = row.isPinned ? '<span class="badge badge-warning-subtle me-1"><i class="fa-solid fa-thumbtack me-1"></i>置頂</span>' : '';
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
                        <button type="button" class="btn btn-sm btn-outline-info py-1 px-2 btn-view-announcement" data-id="${escapeHtml(id)}" title="檢視詳情">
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
                <p class="small mb-2">近期暫無即將舉行的活動</p>
                <a href="brd-calendar.html" class="btn btn-outline-info btn-sm rounded-pill px-3">查看完整行事曆</a>
            </div>
        `);
        return;
    }

    const html = items.map(ev => {
        const dateText = ev.startTime ? escapeHtml(ev.startTime.replace('T', ' ')) : '時間待定';
        const speakerText = ev.speaker ? ` · 主講：${escapeHtml(ev.speaker)}` : '';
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
// 6. 公告詳情 Modal 與工具函式
// ==========================================================================
function openAnnouncementDetailModal(announcementId) {
    const item = homeState.announcements.find(a => a.announcementId === announcementId);
    if (!item) return;

    const catMeta = HOME_ANNOUNCEMENT_CATEGORY_MAP[item.category] || { label: item.category, badgeCls: 'badge-secondary-subtle' };
    const unitBadge = item.publisherUnit === 'COMPANY'
        ? '<span class="badge badge-primary-subtle">葡眾官方</span>'
        : '<span class="badge badge-info-subtle">團隊自營</span>';
    const pinBadge = item.isPinned ? '<span class="badge badge-warning-subtle"><i class="fa-solid fa-thumbtack me-1"></i>置頂</span>' : '';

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

    const bodyText = item.contentHtml || item.summary || '請前往公告總覽頁查看完整說明。';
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

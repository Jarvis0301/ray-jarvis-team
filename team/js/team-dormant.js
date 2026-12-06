// ==========================================================================
// 沉睡名單溫和喚醒工作台 (team-dormant.js)
// 資料來源：04_組織 (沉睡夥伴、夥伴主檔、職級主檔、組織關係) + 09_人員 (個人主檔)
// ==========================================================================

const DORMANT_STATE = {
    allList: [],
    filteredList: [],
    activeTier: 'ALL',
    activePartner: null,
    scriptMode: 'BONUS',
    dataTable: null
};

// --------------------------------------------------------------------------
// 1. 生命週期初始化
// --------------------------------------------------------------------------
window.addEventListener('AppReady', async () => {
    bindDormantEvents();
    await loadDormantData();
});

function bindDormantEvents() {
    $('#btnSyncDormant').on('click', async function () {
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
                    AppToast.success('已複製專屬話術，可直接貼到 LINE 發送');
                }
            });
        }
    });

    $('#btnMarkCared').on('click', async function () {
        if (!DORMANT_STATE.activePartner) return;
        await markPartnerAsCared(DORMANT_STATE.activePartner);
    });
}

// --------------------------------------------------------------------------
// 2. 權限視角判別與試算表資料載入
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
        AppLoading.show('<i class="fa-solid fa-satellite-dish text-info me-1"></i>讀取沉睡夥伴名單...', '正在比對組織關懷狀態');
    }

    try {
        const [dormantRows, partnersRows, ranksRows, personsRows, relationsRows, permissionsRows] = await Promise.all([
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.DORMANT_PARTNERS),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.PARTNERS).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RANKS).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.PSN, APP_CONFIG.SHEET_NAMES.PSN.PERSON).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.ORG, APP_CONFIG.SHEET_NAMES.ORG.RELATIONS).catch(() => []),
            fetchGoogleSheetCsv(APP_CONFIG.SHEETS.SYS, APP_CONFIG.SHEET_NAMES.SYS.PERMISSIONS).catch(() => [])
        ]);

        const sessionCtx = getSessionContext();
        const ranksMap = buildRanksMap(ranksRows);
        const personsMap = buildPersonsMap(personsRows);
        const partnersMap = buildPartnersMap(partnersRows, ranksMap, personsMap);

        // 找出目前登入者的 partner_id 及其下線集合（優先查權限主檔，退回個人主檔 email）
        const myDownlineSet = resolveDownlinePartnerIds(sessionCtx, personsRows, partnersRows, relationsRows, permissionsRows);

        if (sessionCtx.isHubPrivileged) {
            $('#scopeBadge').text('全團隊檢視權限').removeClass('badge-info-subtle').addClass('badge-warning-subtle');
        } else {
            $('#scopeBadge').text('個人輔導線視角').removeClass('badge-warning-subtle').addClass('badge-info-subtle');
        }

        const parsedList = parseDormantRows(dormantRows, partnersMap, sessionCtx, myDownlineSet);
        DORMANT_STATE.allList = parsedList;

        updateMetrics(parsedList);
        applyTierFilter();

        if (typeof AppToast !== 'undefined') {
            AppToast.success(`已同步 ${parsedList.length} 筆沉睡追蹤名單`);
        }
    } catch (err) {
        console.error('沉睡名單載入失敗:', err);
        DORMANT_STATE.allList = [];
        updateMetrics([]);
        renderDormantTable([]);

        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('無法讀取「沉睡夥伴」工作表，請確認網路連線或試算表權限設定！', {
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

function buildRanksMap(rows) {
    const map = {};
    rows.forEach(r => {
        const id = getVal(r, 0, '');
        const code = getVal(r, 1, '');
        const name = getVal(r, 3, '') || code || '會員';
        const rebateRaw = getVal(r, 4, '');
        const info = { name, rebate: rebateRaw ? `${rebateRaw}%` : '依職級回饋' };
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
        const name = getVal(r, 4, '') || getVal(r, 3, '') || getVal(r, 1, '') || getVal(r, 2, '');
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
        const rankId = getVal(r, 13, '');
        const rankInfo = ranksMap[rankId] || { name: rankId || '會員', rebate: '依職級回饋' };
        const person = personsMap[personId] || {};

        map[pid] = {
            partner_id: pid,
            name: person.name || getVal(r, 3, '') || pid,
            rank_name: rankInfo.name,
            rebate_rate: rankInfo.rebate,
            last_order_date: getVal(r, 32, '')
        };
    });
    return map;
}

function resolveDownlinePartnerIds(sessionCtx, personsRows, partnersRows, relationsRows, permissionsRows = []) {
    const downlineSet = new Set();
    if (!sessionCtx.email || sessionCtx.isHubPrivileged) return downlineSet;

    const myPartnerIds = new Set();

    // 優先從 07_系統「權限主檔」(google_email -> partner_id) 取得綁定夥伴代號
    if (Array.isArray(permissionsRows)) {
        const permRow = permissionsRows.find(r => getVal(r, 1, '').toLowerCase().trim() === sessionCtx.email);
        const boundPid = permRow ? getVal(permRow, 2, '').trim() : '';
        if (boundPid) {
            myPartnerIds.add(boundPid);
            downlineSet.add(boundPid);
        }
    }

    // 若權限主檔未綁定，退回比對 09_人員「個人主檔」email
    if (myPartnerIds.size === 0) {
        const matchedPersonIds = new Set();
        personsRows.forEach(r => {
            const email = getVal(r, 17, '').toLowerCase().trim();
            if (email && email === sessionCtx.email) {
                matchedPersonIds.add(getVal(r, 0, ''));
            }
        });

        partnersRows.forEach(r => {
            const pid = getVal(r, 0, '');
            const personId = getVal(r, 1, '');
            if (matchedPersonIds.has(personId)) {
                myPartnerIds.add(pid);
                downlineSet.add(pid);
            }
        });
    }

    // 從直屬推薦 / 輔導線與組織關係納入下線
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

    return downlineSet;
}

function parseDormantRows(rows, partnersMap, sessionCtx, downlineSet) {
    if (!Array.isArray(rows)) return [];

    return rows
        .map((r, idx) => {
            const dormantId = getVal(r, 0, `DORM-${idx + 1}`);
            const partnerId = getVal(r, 1, '');
            if (!partnerId) return null;

            // 權限過濾：非核心版授權者且能對應到登入者身分時，僅顯示自己輔導線名單
            if (!sessionCtx.isHubPrivileged && downlineSet.size > 0 && !downlineSet.has(partnerId)) {
                return null;
            }

            const partner = partnersMap[partnerId] || {};
            const dormantDays = parseInt(getVal(r, 2, '0'), 10) || 0;
            const careStatus = getVal(r, 3, '') || '待關懷';
            const lastOrderDate = getVal(r, 4, '') || partner.last_order_date || '--';
            const notes = getVal(r, 5, '');

            return {
                dormant_id: dormantId,
                partner_id: partnerId,
                name: partner.name || partnerId,
                rank_name: partner.rank_name || '會員',
                rebate_rate: partner.rebate_rate || '依職級回饋',
                dormant_days: dormantDays,
                last_order_date: lastOrderDate,
                care_status: careStatus,
                notes: notes
            };
        })
        .filter(Boolean)
        .sort((a, b) => b.dormant_days - a.dormant_days);
}

// --------------------------------------------------------------------------
// 3. 指標更新、篩選與表格渲染
// --------------------------------------------------------------------------
function updateMetrics(list) {
    const total = list.length;
    const light = list.filter(d => d.dormant_days <= 60).length;
    const mid = list.filter(d => d.dormant_days > 60 && d.dormant_days <= 120).length;
    const deep = list.filter(d => d.dormant_days > 120).length;
    const cared = list.filter(d => d.care_status.includes('已關懷') || d.care_status.includes('已聯繫')).length;

    $('#metricTotalDormant').text(`${total} 位`);
    $('#metricGoldenDormant').text(`${light} 位`);
    $('#metricDeepDormant').text(`${deep} 位`);
    $('#metricCaredCount').text(`${cared} 位`);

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
    if (DORMANT_STATE.dataTable) {
        DORMANT_STATE.dataTable.destroy();
        DORMANT_STATE.dataTable = null;
    }

    const $tbody = $('#dormantTable tbody');
    $tbody.empty();

    list.forEach(item => {
        let dayClass = 'text-info';
        if (item.dormant_days > 60 && item.dormant_days <= 120) dayClass = 'text-warning';
        if (item.dormant_days > 120) dayClass = 'text-danger';

        const statusBadge = (item.care_status.includes('已關懷') || item.care_status.includes('已聯繫'))
            ? `<span class="badge badge-success-subtle">${escapeHtml(item.care_status)}</span>`
            : `<span class="badge badge-secondary-subtle">${escapeHtml(item.care_status)}</span>`;

        $tbody.append(`
            <tr>
                <td>
                    <div class="fw-bold text-light">${escapeHtml(item.name)}</div>
                    <small class="text-muted">${escapeHtml(item.partner_id)}</small>
                </td>
                <td><span class="badge badge-info-subtle">${escapeHtml(item.rank_name)}</span></td>
                <td><span class="fw-bold ${dayClass}">${item.dormant_days} 天</span></td>
                <td class="text-muted small">${escapeHtml(item.last_order_date)}</td>
                <td>${statusBadge}</td>
                <td>
                    <button type="button" class="btn btn-sm btn-outline-info btn-load-script" data-id="${escapeHtml(item.dormant_id)}">
                        <i class="fa-solid fa-wand-magic-sparkles me-1"></i>裝填話術
                    </button>
                </td>
            </tr>
        `);
    });

    DORMANT_STATE.dataTable = $('#dormantTable').DataTable({
        responsive: true,
        pageLength: 10,
        order: [[2, 'desc']],
        language: {
            search: '',
            searchPlaceholder: '搜尋夥伴姓名或職級...',
            lengthMenu: '每頁 _MENU_ 筆',
            info: '顯示 _START_ 至 _END_ 筆 (共 _TOTAL_ 筆)',
            zeroRecords: '目前沒有符合條件的沉睡夥伴名單',
            paginate: { first: '首頁', last: '末頁', next: '>', previous: '<' }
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

    // 依沉睡天數自動推薦最自然的情境模式
    let suggestedMode = 'BONUS';
    if (partner.dormant_days > 120) suggestedMode = 'EXPIRY';
    else if (partner.dormant_days > 60) suggestedMode = 'HEALTH';

    DORMANT_STATE.scriptMode = suggestedMode;
    $('.script-mode-btn').removeClass('active');
    $(`.script-mode-btn[data-mode="${suggestedMode}"]`).addClass('active');

    generateWakeupScript(partner, suggestedMode);
});

// --------------------------------------------------------------------------
// 4. 話術產生器 (講人話、零推銷壓力) & 狀態回寫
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
        script = `${name} 最近好嗎？\n突然想到前陣子聊天有提到家裡剛好快補貨了～\n因為你現在的「${rank}」職級是永久保留的（${rate}），如果有需要補日用品或保健品，記得用自己的帳號拿比較划算喔，有需要我幫忙看搭配再跟我說一聲就好 😊`;
    } else if (mode === 'HEALTH') {
        script = `${name} 嗨！最近天氣變化蠻大的，家人作息都還好嗎？\n這陣子剛好有整理一份蠻實用的日常保養小筆記，想說順手傳給你參考，不用回也沒關係，祝你這週順心！`;
    } else {
        script = `${name} 跟你提醒一下～\n最近系統看到你有一陣子沒進貨了，幫你留意一下會員活躍門檻（每月 ${activeSv} SV）的權益。\n你的「${rank}」資格都在，只是怕不小心影響到原本累積的回饋資格，如果有需要簡單湊個日常用品保留會籍，隨時跟我說，我幫你算最省的方式 👍`;
    }

    $('#scriptContentBox').val(script);
}

async function markPartnerAsCared(partner) {
    partner.care_status = '已關懷';
    updateMetrics(DORMANT_STATE.allList);
    applyTierFilter();

    if (typeof SheetAdapter !== 'undefined' && APP_CONFIG?.GAS?.ORG) {
        try {
            await SheetAdapter.updateRow(
                APP_CONFIG.SHEET_NAMES.ORG.DORMANT_PARTNERS,
                partner.dormant_id,
                [partner.dormant_id, partner.partner_id, partner.dormant_days, '已關懷', partner.last_order_date, partner.notes],
                APP_CONFIG.GAS.ORG,
                { silent: true }
            );
            if (typeof AppToast !== 'undefined') {
                AppToast.success(`已將 ${partner.name} 標記為「已關懷」並同步雲端`);
            }
            return;
        } catch (err) {
            console.warn('雲端回寫關懷狀態失敗，已暫存於本機畫面:', err);
        }
    }

    if (typeof AppToast !== 'undefined') {
        AppToast.info(`已於本機標記 ${partner.name} 為「已關懷」`);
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

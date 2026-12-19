// -------------------------------------------------------------
// ⚙️ 自訂標籤優先排序清單（可在此直接調整按鈕排在前順序）
// -------------------------------------------------------------
const PREFERRED_TYPE_ORDER = ['線上講座', '線下聚會', '創業說明會', '內部培訓', '表揚大會', '其他'];
const PREFERRED_REGION_ORDER = ['線上', '台北', '台中', '高雄', '吉隆坡', '其他'];

// Google 試算表設定（改連 02_培訓 -> 活動講座）
const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.RES)
    ? APP_CONFIG.SHEETS.RES
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';
// 試算表工作表名稱
const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.RES?.EVENTS)
    ? APP_CONFIG.SHEET_NAMES.RES.EVENTS
    : '活動講座';

const EVENT_TYPE_LABELS = {
    'ONLINE_MEET': '線上講座',
    'OFFLINE_OP': '創業說明會',
    'OFFLINE_GATHER': '線下聚會',
    'RALLY': '表揚大會',
    'TRAINING': '內部培訓'
};

let rawEventsData = [];
let selectedType = 'ALL';
let selectedRegion = 'ALL';
let searchTerm = '';

// 監聽 common.js 發出的全域 AppReady 事件，確保前置js已全部載入完成
window.addEventListener('AppReady', function () {
    fetchEventData();
    bindFilterEvents();
});

// 1. 讀取試算表 CSV 資料 (GViz CSV + Papa.parse)
async function fetchEventData() {
    try {
        const rows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
        if (!Array.isArray(rows) || rows.length === 0) {
            throw new Error('試算表無資料列');
        }
        parseRawData(rows);
    } catch (err) {
        handleFetchError(err);
    }
}

// 錯誤處理與提示視窗
function handleFetchError(err) {
    console.error('資料讀取失敗:', err);

    rawEventsData = [];
    $('#loadingSpinner').html('<div class="text-danger"><i class="fa-solid fa-circle-exclamation me-1"></i>無法載入活動資料，請檢查試算表權限。</div>');
    updateSummaryStats();
    filterAndRender();

    if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert("無法載入活動資料，請確認網路連線或試算表讀取權限！", {
            title: "載入失敗",
            icon: "fa-solid fa-circle-exclamation text-danger"
        });
    }
}

// 2. Google Drive 圖片轉化引擎
function parseDriveImageUrl(url) {
    if (!url || url.trim() === '') {
        return '';
    }
    const driveMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return url;
}

// 3. 智慧排序函數 (對照權重矩陣)
function sortSetItems(setItems, preferredOrder) {
    const arr = Array.from(setItems);
    return arr.sort((a, b) => {
        let idxA = preferredOrder.indexOf(a);
        let idxB = preferredOrder.indexOf(b);

        // 未在優先清單中的項目，自動排至最後面
        if (idxA === -1) idxA = 999;
        if (idxB === -1) idxB = 999;

        if (idxA !== idxB) {
            return idxA - idxB;
        }
        // 若兩者權重相同，預設依繁體中文筆劃排序
        return a.localeCompare(b, 'zh-TW');
    });
}

// 4. 解析與標準化資料結構
function parseRawData(rows) {
    const now = new Date();
    rawEventsData = [];

    const typeSet = new Set();
    const regionSet = new Set();

    rows.forEach((row) => {
        if (!Array.isArray(row) || row.every(v => !String(v ?? '').trim())) return;
        const cell = (idx) => String(row[idx] ?? '').trim();

        const statusRaw = cell(21).toUpperCase();
        // 排除草稿與已取消活動（對齊 02_培訓_schema: 已取消 / CANCELLED）
        if (statusRaw === '已取消' || statusRaw === 'CANCELLED' || statusRaw === '草稿' || statusRaw === 'DRAFT') {
            return;
        }

        const location = cell(1) || '線上';
        const organizer = cell(2);
        const title = cell(4) || '未命名活動';
        const rawType = cell(5) || '線上講座';
        const type = EVENT_TYPE_LABELS[rawType.toUpperCase()] || EVENT_TYPE_LABELS[rawType] || rawType;
        const speaker = cell(8);
        const guests = cell(10);
        const performer = cell(11);
        const startTime = cell(12);
        const endTime = cell(13);
        const venue = cell(14);
        const address = cell(15);
        const regUrl = cell(16);
        const regDeadline = cell(18);
        const rawImgUrl = cell(19);

        if (type) typeSet.add(type);
        if (location) regionSet.add(location);

        // 生命週期判定（結合 status 欄位與結束時間）
        let isExpired = (statusRaw === '已結束' || statusRaw === 'ENDED');
        if (!isExpired) {
            const checkTimeStr = endTime || startTime;
            if (checkTimeStr) {
                const eventEndDate = new Date(checkTimeStr.replace(/-/g, '/'));
                if (!isNaN(eventEndDate.getTime()) && eventEndDate < now) {
                    isExpired = true;
                }
            }
        }

        rawEventsData.push({
            startTime, endTime, location, organizer, venue, address, type, title,
            speaker, guests, regUrl, regDeadline,
            imgUrl: parseDriveImageUrl(rawImgUrl), performer, isExpired
        });
    });

    // 預設依日期倒序排序（由近至遠）
    rawEventsData.sort((a, b) => {
        const msA = new Date(String(a.startTime || a.endTime || '').replace(/-/g, '/')).getTime() || 0;
        const msB = new Date(String(b.startTime || b.endTime || '').replace(/-/g, '/')).getTime() || 0;
        return msB - msA;
    });

    // 進行智慧權重排序
    const sortedTypes = sortSetItems(typeSet, PREFERRED_TYPE_ORDER);
    const sortedRegions = sortSetItems(regionSet, PREFERRED_REGION_ORDER);

    // 動態生成選單膠囊按鈕
    renderFilterPills(sortedTypes, sortedRegions);

    // 更新頂部統計列
    updateSummaryStats();

    $('#loadingSpinner').addClass('d-none');
    filterAndRender();
}

// 更新團隊版簡潔統計列
function updateSummaryStats() {
    const totalCount = rawEventsData.length;
    let activeTotal = 0;
    let onlineCount = 0;
    let offlineCount = 0;
    let rallyCount = 0;
    let expiredTotal = 0;

    rawEventsData.forEach(item => {
        if (item.isExpired) {
            expiredTotal++;
            return;
        }
        activeTotal++;
        if (item.location === '線上' || item.type === '線上講座') {
            onlineCount++;
        } else {
            offlineCount++;
        }
        if (item.type === '表揚大會') {
            rallyCount++;
        }
    });

    $('#statTotal').text(totalCount);
    $('#statActive').text(activeTotal);
    $('#statOnline').text(onlineCount);
    $('#statOffline').text(offlineCount);
    $('#statRally').text(rallyCount);
    $('#statExpired').text(expiredTotal);
}

// 5. 動態生成篩選膠囊 DOM
function renderFilterPills(typeSet, regionSet) {
    if (selectedType !== 'ALL' && !typeSet.includes(selectedType)) selectedType = 'ALL';
    if (selectedRegion !== 'ALL' && !regionSet.includes(selectedRegion)) selectedRegion = 'ALL';

    // 1. 活動類型膠囊
    let typeHtml = `
        <div class="col col-12 col-md-auto">
            <input type="radio" class="btn-check" name="filter-type" id="type-all" value="ALL" autocomplete="off" ${selectedType === 'ALL' ? 'checked' : ''}>
            <label class="btn btn-outline-primary btn-sm rounded-pill" for="type-all">全部</label>
        </div>
    `;
    typeSet.forEach((t, index) => {
        const inputId = `type-${index}`;
        const isChecked = selectedType === t ? 'checked' : '';
        typeHtml += `
            <div class="col">
                <input type="radio" class="btn-check" name="filter-type" id="${inputId}" value="${t}" autocomplete="off" ${isChecked}>
                <label class="btn btn-outline-primary btn-sm rounded-pill" for="${inputId}">${t}</label>
            </div>
        `;
    });
    $('#typePills').html(typeHtml);

    // 2. 活動地區膠囊
    let regionHtml = `
        <div class="col col-12 col-md-auto">
            <input type="radio" class="btn-check" name="filter-region" id="region-all" value="ALL" autocomplete="off" ${selectedRegion === 'ALL' ? 'checked' : ''}>
            <label class="btn btn-outline-primary btn-sm rounded-pill" for="region-all">全部</label>
        </div>
    `;
    regionSet.forEach((r, index) => {
        const inputId = `region-${index}`;
        const isChecked = selectedRegion === r ? 'checked' : '';
        regionHtml += `
            <div class="col">
                <input type="radio" class="btn-check" name="filter-region" id="${inputId}" value="${r}" autocomplete="off" ${isChecked}>
                <label class="btn btn-outline-primary btn-sm rounded-pill" for="${inputId}">${r}</label>
            </div>
        `;
    });
    $('#regionPills').html(regionHtml);

    if (typeof UI !== 'undefined' && UI.syncFilterPillWidths) {
        UI.syncFilterPillWidths('#typePills label');
        UI.syncFilterPillWidths('#regionPills label');
    }
}

// 6. 事件監聽綁定
function bindFilterEvents() {
    // 類型按鈕點擊切換
    $(document).on('change', 'input[name="filter-type"]', function () {
        selectedType = $(this).val();
        filterAndRender();
    });

    // 地區按鈕點擊切換
    $(document).on('change', 'input[name="filter-region"]', function () {
        selectedRegion = $(this).val();
        filterAndRender();
    });

    // 搜尋輸入框事件
    $('#searchInput').on('input keyup', function () {
        searchTerm = $(this).val().toLowerCase().trim();
        filterAndRender();
    });

    // 一鍵複製活動資訊 / 報名連結
    $(document).on('click', '.btn-copy-event', function () {
        const idx = Number($(this).data('event-index'));
        const item = rawEventsData[idx];
        if (!item) return;

        copyEventShareText(item, $(this));
    });
}

// 複製活動邀請文案與報名連結
function copyEventShareText(item, $btn) {
    const timeDisplay = formatEventTime(item);
    const lines = [
        `【${item.title}】`,
        timeDisplay ? `時間：${timeDisplay}` : '',
        item.location ? `地區：${item.location}` : '',
        item.venue ? `場地：${item.venue}` : '',
        item.address ? `地址：${item.address}` : '',
        item.regUrl ? `報名連結：${item.regUrl}` : ''
    ].filter(Boolean);

    const shareText = lines.join('\n');

    const onCopied = () => {
        if (typeof AppToast !== 'undefined' && AppToast.success) {
            AppToast.success(item.regUrl ? '已複製活動資訊與報名連結' : '已複製活動資訊');
        }
        if ($btn && $btn.length) {
            const originalHtml = $btn.html();
            $btn.prop('disabled', true).html('<i class="fa-solid fa-check me-1"></i>已複製');
            setTimeout(() => {
                $btn.prop('disabled', false).html(originalHtml);
            }, 1500);
        }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareText).then(onCopied).catch(() => {
            fallbackCopyText(shareText, onCopied);
        });
    } else {
        fallbackCopyText(shareText, onCopied);
    }
}

function fallbackCopyText(text, onSuccess) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    try {
        document.execCommand('copy');
        if (onSuccess) onSuccess();
    } catch (err) {
        if (typeof AppToast !== 'undefined' && AppToast.error) {
            AppToast.error('複製失敗，請手動複製');
        }
    } finally {
        document.body.removeChild(textarea);
    }
}

function formatEventTime(item) {
    if (!item.startTime) return '';
    return item.startTime === item.endTime || !item.endTime
        ? item.startTime
        : `${item.startTime} ~ ${item.endTime.split(' ')[1] || item.endTime}`;
}

// 7. 核心篩選與渲染繪製邏輯
function filterAndRender() {
    const activeContainer = $('#activeEventsContainer').empty();
    const expiredContainer = $('#expiredEventsContainer').empty();

    let activeCount = 0;
    let expiredCount = 0;

    rawEventsData.forEach((item, index) => {
        // 1. 類型過濾
        if (selectedType !== 'ALL' && item.type !== selectedType) return;

        // 2. 地區過濾
        if (selectedRegion !== 'ALL' && item.location !== selectedRegion) return;

        // 3. 關鍵字模糊匹配
        if (searchTerm !== '') {
            const matchText = `${item.title} ${item.venue} ${item.address} ${item.performer} ${item.speaker} ${item.guests} ${item.organizer} ${item.type} ${item.location}`.toLowerCase();
            if (!matchText.includes(searchTerm)) return;
        }

        // 生成 DOM
        const cardHtml = createEventCardHtml(item, index);

        if (item.isExpired) {
            expiredContainer.append(cardHtml);
            expiredCount++;
        } else {
            activeContainer.append(cardHtml);
            activeCount++;
        }
    });

    // UI 狀態顯示邏輯
    $('#activeCount').text(activeCount);
    $('#expiredCount').text(expiredCount);

    if (activeCount > 0) {
        $('#activeEventsSection').removeClass('d-none');
    } else {
        $('#activeEventsSection').addClass('d-none');
    }

    if (expiredCount > 0) {
        $('#expiredEventsSection').removeClass('d-none');
    } else {
        $('#expiredEventsSection').addClass('d-none');
    }

    if (activeCount === 0 && expiredCount === 0) {
        $('#noEventsFound').removeClass('d-none');
    } else {
        $('#noEventsFound').addClass('d-none');
    }
}

// 8. 卡片 HTML DOM 生成器
function createEventCardHtml(item, index) {
    // 狀態標籤
    const statusBadge = item.isExpired
        ? `<span class="badge badge-muted-subtle"><i class="fa-solid fa-circle-dot me-1"></i>活動已結束</span>`
        : `<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-dot me-1"></i>開放報名中</span>`;

    // 類型標籤
    const typeBadge = `<span class="badge badge-primary-subtle"><i class="fa-solid fa-tag me-1"></i>${item.type}</span>`;

    // 表演藝人標籤 (若無藝人資料則不渲染)
    const performerBadge = item.performer
        ? `<span class="badge badge-accent"><i class="fa-solid fa-microphone-lines me-1"></i>藝人：${item.performer}</span>`
        : '';

    // 按鈕邏輯（團隊版額外提供一鍵複製活動/報名連結按鈕）
    let actionBtnHtml = '';
    if (item.isExpired) {
        actionBtnHtml = `<div class="btn btn-muted w-100"><i class="fa-solid fa-lock me-1"></i>活動已結束</div>`;
    } else {
        const rawRegUrl = (item.regUrl || '').trim();
        const safeRegUrl = typeof sanitizeUrl === 'function'
            ? sanitizeUrl(rawRegUrl, '')
            : (/^https?:\/\//i.test(rawRegUrl) ? rawRegUrl : '');
        const mainBtn = safeRegUrl
            ? `<a href="${escapeHtml(safeRegUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary w-100"><i class="fa-solid fa-paper-plane me-1"></i>立即線上報名</a>`
            : `<div class="btn btn-secondary w-100"><i class="fa-solid fa-circle-info me-1"></i>現場自由入場 / 聯繫我們</div>`;

        const copyLabel = safeRegUrl ? '複製報名連結' : '複製活動資訊';
        const copyBtn = `<button type="button" class="btn btn-outline-info btn-copy-event" data-event-index="${index}"><i class="fa-regular fa-copy me-1"></i>${copyLabel}</button>`;

        actionBtnHtml = `${mainBtn}${copyBtn}`;
    }

    const expiredClass = item.isExpired ? 'expired' : '';

    // 格式化時間
    const timeDisplay = formatEventTime(item);

    // 活動時間獨立模組化
    const timeHtml = timeDisplay
        ? `<div class="info-item"><i class="fa-regular fa-clock me-1"></i><div>活動時間：<span class="highlight">${timeDisplay}</span></div></div>`
        : '';

    // 活動地區獨立模組化
    const locationHtml = item.location
        ? `<div class="info-item"><i class="fa-solid fa-earth-asia me-1"></i><div>活動地區：<span class="highlight">${item.location}</span></div></div>`
        : '';

    // 活動場地獨立模組化
    const venueHtml = item.venue
        ? `<div class="info-item"><i class="fa-solid fa-building me-1"></i><div>活動場地：<span class="highlight">${item.venue}</span></div></div>`
        : '';

    // 活動地址 / 線上會議連結獨立模組化
    const rawAddr = (item.address || '').trim();
    const safeMeetUrl = typeof sanitizeUrl === 'function'
        ? sanitizeUrl(rawAddr, '')
        : (/^https?:\/\//i.test(rawAddr) ? rawAddr : '');
    const addressHtml = rawAddr
        ? (safeMeetUrl
            ? `<div class="info-item"><i class="fa-solid fa-link me-1"></i><div>會議連結：<a href="${escapeHtml(safeMeetUrl)}" target="_blank" rel="noopener noreferrer" class="link-info text-decoration-underline">${escapeHtml(safeMeetUrl)}</a></div></div>`
            : `<div class="info-item"><i class="fa-solid fa-map-pin me-1"></i><div>活動地址：<span class="highlight">${escapeHtml(rawAddr)}</span></div></div>`)
        : '';

    // 主講人獨立模組化
    const speakerHtml = item.speaker
        ? `<div class="info-item"><i class="fa-solid fa-user-tie me-1"></i><div>主講人：<span class="highlight">${item.speaker}</span></div></div>`
        : '';

    // 報名截止時間獨立模組化
    const deadlineHtml = (!item.isExpired && item.regDeadline)
        ? `<div class="info-item"><i class="fa-regular fa-calendar-check me-1"></i><div>報名截止：<span class="highlight">${item.regDeadline}</span></div></div>`
        : '';

    const html = `
        <div class="event-card ${expiredClass}">
            <div class="row g-0">
                <div class="col-md-5 col-lg-4">
                    <div class="event-img-wrapper">
                        <img src="${item.imgUrl}" class="event-img" alt="${item.title}" onerror="imgError(this);">
                    </div>
                </div>
                <div class="col-md-7 col-lg-8">
                    <div class="event-content h-100">
                        <div>
                            <div class="header-badges-row">
                                ${statusBadge}
                                ${typeBadge}
                                ${performerBadge}
                            </div>

                            <h3 class="event-title">${item.title}</h3>

                            <div class="info-list">
                                ${timeHtml}
                                ${locationHtml}
                                ${venueHtml}
                                ${addressHtml}
                                ${speakerHtml}
                                ${deadlineHtml}
                            </div>
                        </div>
                        <div class="action-group mt-2">
                            ${actionBtnHtml}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    return html;
}

function imgError(imgDiv) {
    let currentSrc = imgDiv.src;

    // 1. 如果目前是 .jpg 且還沒嘗試過切換為 .png
    if (currentSrc.endsWith('.jpg') && !imgDiv.dataset.triedPng) {
        imgDiv.dataset.triedPng = "true"; // 設定標記，避免無限迴圈
        imgDiv.src = currentSrc.replace(/\.jpg$/, '.png'); // 嘗試改載入 .png
        return; // 結束本次 onerror，給瀏覽器時間載入新圖片
    }

    // 2. 如果連 .png 也載入失敗（或原本就不是 .jpg），才替換成 Icon
    let html = `<i class="fa-solid fa-calendar-days img-placeholder-icon"></i>`;
    $(imgDiv).replaceWith(html);
}

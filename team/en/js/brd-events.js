// -------------------------------------------------------------
// ⚙️ Preferred Filter Pill Display Order
// -------------------------------------------------------------
const PREFERRED_TYPE_ORDER = ['Online Seminar', 'Offline Gathering', 'Offline Seminar', 'Internal Training', 'Rally', 'Other'];
const PREFERRED_REGION_ORDER = ['Online', 'Taipei', 'Taichung', 'Kaohsiung', 'Kuala Lumpur', 'Other'];

// Google Sheets Config (02_Training -> Events)
const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.RES)
    ? APP_CONFIG.SHEETS.RES
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';
const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.RES?.EVENTS)
    ? APP_CONFIG.SHEET_NAMES.RES.EVENTS
    : '活動講座';

const EVENT_TYPE_LABELS = {
    'ONLINE_MEET': 'Online Seminar',
    'OFFLINE_OP': 'Offline Seminar',
    'OFFLINE_GATHER': 'Offline Gathering',
    'RALLY': 'Rally',
    'TRAINING': 'Internal Training',
    '線上講座': 'Online Seminar',
    '線下聚會': 'Offline Gathering',
    '創業說明會': 'Offline Seminar',
    '內部培訓': 'Internal Training',
    '表揚大會': 'Rally',
    '教育訓練': 'Internal Training',
    '暖性活動': 'Offline Gathering',
    '公開活動': 'Public Event',
    '其他': 'Other'
};

const REGION_LABELS = {
    '線上': 'Online',
    '台北': 'Taipei',
    '台中': 'Taichung',
    '高雄': 'Kaohsiung',
    '吉隆坡': 'Kuala Lumpur',
    '其他': 'Other'
};

let rawEventsData = [];
let selectedType = 'ALL';
let selectedRegion = 'ALL';
let searchTerm = '';

// Listen for global AppReady event from common.js
window.addEventListener('AppReady', function () {
    fetchEventData();
    bindFilterEvents();
});

// 1. Fetch Google Sheet CSV Data (GViz CSV + Papa.parse)
async function fetchEventData() {
    try {
        const rows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
        if (!Array.isArray(rows) || rows.length === 0) {
            throw new Error('No rows returned from sheet');
        }
        parseRawData(rows);
    } catch (err) {
        handleFetchError(err);
    }
}

// Error Handler & Alert Dialog
function handleFetchError(err) {
    console.error('Failed to load event data:', err);

    rawEventsData = [];
    $('#loadingSpinner').html('<div class="text-danger"><i class="fa-solid fa-circle-exclamation me-1"></i>Unable to load event data. Please check spreadsheet permissions.</div>');
    updateSummaryStats();
    filterAndRender();

    if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert("Unable to load event data. Please check your network connection or spreadsheet permissions.", {
            title: "Load Failed",
            icon: "fa-solid fa-circle-exclamation text-danger"
        });
    }
}

// 2. Google Drive Image URL Converter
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

// 3. Priority-Weighted Sorting
function sortSetItems(setItems, preferredOrder) {
    const arr = Array.from(setItems);
    return arr.sort((a, b) => {
        let idxA = preferredOrder.indexOf(a);
        let idxB = preferredOrder.indexOf(b);

        if (idxA === -1) idxA = 999;
        if (idxB === -1) idxB = 999;

        if (idxA !== idxB) {
            return idxA - idxB;
        }
        return a.localeCompare(b, 'en');
    });
}

// 4. Parse & Normalize Sheet Rows
function parseRawData(rows) {
    const now = new Date();
    rawEventsData = [];

    const typeSet = new Set();
    const regionSet = new Set();

    rows.forEach((row) => {
        if (!Array.isArray(row) || row.every(v => !String(v ?? '').trim())) return;
        const cell = (idx) => String(row[idx] ?? '').trim();

        const statusRaw = cell(21).toUpperCase();
        if (statusRaw === '已取消' || statusRaw === 'CANCELLED' || statusRaw === '草稿' || statusRaw === 'DRAFT') {
            return;
        }

        const rawLocation = cell(1) || 'Online';
        const location = REGION_LABELS[rawLocation] || rawLocation;
        const organizer = cell(2);
        const title = cell(4) || 'Untitled Event';
        const rawType = cell(5) || 'Online Seminar';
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

        // Lifecycle Check (combining status column & end_time)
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

    // Default sort by date descending (newest to oldest)
    rawEventsData.sort((a, b) => {
        const msA = new Date(String(a.startTime || a.endTime || '').replace(/-/g, '/')).getTime() || 0;
        const msB = new Date(String(b.startTime || b.endTime || '').replace(/-/g, '/')).getTime() || 0;
        return msB - msA;
    });

    const sortedTypes = sortSetItems(typeSet, PREFERRED_TYPE_ORDER);
    const sortedRegions = sortSetItems(regionSet, PREFERRED_REGION_ORDER);

    renderFilterPills(sortedTypes, sortedRegions);
    updateSummaryStats();

    $('#loadingSpinner').addClass('d-none');
    filterAndRender();
}

// Update Team Edition Summary Stats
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
        if (item.location === 'Online' || item.type === 'Online Seminar') {
            onlineCount++;
        } else {
            offlineCount++;
        }
        if (item.type === 'Rally') {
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

// 5. Render Filter Pills
function renderFilterPills(typeSet, regionSet) {
    if (selectedType !== 'ALL' && !typeSet.includes(selectedType)) selectedType = 'ALL';
    if (selectedRegion !== 'ALL' && !regionSet.includes(selectedRegion)) selectedRegion = 'ALL';

    // 1. Event Type Pills
    let typeHtml = `
        <div class="col col-12 col-md-auto">
            <input type="radio" class="btn-check" name="filter-type" id="type-all" value="ALL" autocomplete="off" ${selectedType === 'ALL' ? 'checked' : ''}>
            <label class="btn btn-outline-primary btn-sm rounded-pill" for="type-all">All</label>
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

    // 2. Region Pills
    let regionHtml = `
        <div class="col col-12 col-md-auto">
            <input type="radio" class="btn-check" name="filter-region" id="region-all" value="ALL" autocomplete="off" ${selectedRegion === 'ALL' ? 'checked' : ''}>
            <label class="btn btn-outline-primary btn-sm rounded-pill" for="region-all">All</label>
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

// 6. Bind Filter & Action Events
function bindFilterEvents() {
    $(document).on('change', 'input[name="filter-type"]', function () {
        selectedType = $(this).val();
        filterAndRender();
    });

    $(document).on('change', 'input[name="filter-region"]', function () {
        selectedRegion = $(this).val();
        filterAndRender();
    });

    $('#searchInput').on('input keyup', function () {
        searchTerm = $(this).val().toLowerCase().trim();
        filterAndRender();
    });

    $(document).on('click', '.btn-copy-event', function () {
        const idx = Number($(this).data('event-index'));
        const item = rawEventsData[idx];
        if (!item) return;

        copyEventShareText(item, $(this));
    });
}

// Copy Event Invitation Text & Registration Link
function copyEventShareText(item, $btn) {
    const timeDisplay = formatEventTime(item);
    const lines = [
        `[${item.title}]`,
        timeDisplay ? `Time: ${timeDisplay}` : '',
        item.location ? `Region: ${item.location}` : '',
        item.venue ? `Venue: ${item.venue}` : '',
        item.address ? `Address: ${item.address}` : '',
        item.regUrl ? `Registration: ${item.regUrl}` : ''
    ].filter(Boolean);

    const shareText = lines.join('\n');

    const onCopied = () => {
        if (typeof AppToast !== 'undefined' && AppToast.success) {
            AppToast.success(item.regUrl ? 'Event info & registration link copied' : 'Event info copied');
        }
        if ($btn && $btn.length) {
            const originalHtml = $btn.html();
            $btn.prop('disabled', true).html('<i class="fa-solid fa-check me-1"></i>Copied');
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
            AppToast.error('Copy failed. Please copy manually.');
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

// 7. Filter & Render Cards
function filterAndRender() {
    const activeContainer = $('#activeEventsContainer').empty();
    const expiredContainer = $('#expiredEventsContainer').empty();

    let activeCount = 0;
    let expiredCount = 0;

    rawEventsData.forEach((item, index) => {
        if (selectedType !== 'ALL' && item.type !== selectedType) return;
        if (selectedRegion !== 'ALL' && item.location !== selectedRegion) return;

        if (searchTerm !== '') {
            const matchText = `${item.title} ${item.venue} ${item.address} ${item.performer} ${item.speaker} ${item.guests} ${item.organizer} ${item.type} ${item.location}`.toLowerCase();
            if (!matchText.includes(searchTerm)) return;
        }

        const cardHtml = createEventCardHtml(item, index);

        if (item.isExpired) {
            expiredContainer.append(cardHtml);
            expiredCount++;
        } else {
            activeContainer.append(cardHtml);
            activeCount++;
        }
    });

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

// 8. Event Card HTML Generator
function createEventCardHtml(item, index) {
    const statusBadge = item.isExpired
        ? `<span class="badge badge-muted-subtle"><i class="fa-solid fa-circle-dot me-1"></i>Ended</span>`
        : `<span class="badge badge-success-subtle"><i class="fa-solid fa-circle-dot me-1"></i>Open Now</span>`;

    const typeBadge = `<span class="badge badge-primary-subtle"><i class="fa-solid fa-tag me-1"></i>${item.type}</span>`;

    const performerBadge = item.performer
        ? `<span class="badge badge-accent"><i class="fa-solid fa-microphone-lines me-1"></i>Guest: ${item.performer}</span>`
        : '';

    let actionBtnHtml = '';
    if (item.isExpired) {
        actionBtnHtml = `<div class="btn btn-muted w-100"><i class="fa-solid fa-lock me-1"></i>Event Ended</div>`;
    } else {
        const rawRegUrl = (item.regUrl || '').trim();
        const safeRegUrl = typeof sanitizeUrl === 'function'
            ? sanitizeUrl(rawRegUrl, '')
            : (/^https?:\/\//i.test(rawRegUrl) ? rawRegUrl : '');
        const mainBtn = safeRegUrl
            ? `<a href="${escapeHtml(safeRegUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary w-100"><i class="fa-solid fa-paper-plane me-1"></i>Register Online</a>`
            : `<div class="btn btn-secondary w-100"><i class="fa-solid fa-circle-info me-1"></i>Walk-in / Contact Us</div>`;

        const copyLabel = safeRegUrl ? 'Copy Reg Link' : 'Copy Event Info';
        const copyBtn = `<button type="button" class="btn btn-outline-info btn-copy-event" data-event-index="${index}"><i class="fa-regular fa-copy me-1"></i>${copyLabel}</button>`;

        actionBtnHtml = `${mainBtn}${copyBtn}`;
    }

    const expiredClass = item.isExpired ? 'expired' : '';
    const timeDisplay = formatEventTime(item);

    const timeHtml = timeDisplay
        ? `<div class="info-item"><i class="fa-regular fa-clock me-1"></i><div>Time: <span class="highlight">${timeDisplay}</span></div></div>`
        : '';

    const locationHtml = item.location
        ? `<div class="info-item"><i class="fa-solid fa-earth-asia me-1"></i><div>Region: <span class="highlight">${item.location}</span></div></div>`
        : '';

    const venueHtml = item.venue
        ? `<div class="info-item"><i class="fa-solid fa-building me-1"></i><div>Venue: <span class="highlight">${item.venue}</span></div></div>`
        : '';

    const rawAddr = (item.address || '').trim();
    const safeMeetUrl = typeof sanitizeUrl === 'function'
        ? sanitizeUrl(rawAddr, '')
        : (/^https?:\/\//i.test(rawAddr) ? rawAddr : '');
    const addressHtml = rawAddr
        ? (safeMeetUrl
            ? `<div class="info-item"><i class="fa-solid fa-link me-1"></i><div>Meeting Link: <a href="${escapeHtml(safeMeetUrl)}" target="_blank" rel="noopener noreferrer" class="link-info text-decoration-underline">${escapeHtml(safeMeetUrl)}</a></div></div>`
            : `<div class="info-item"><i class="fa-solid fa-map-pin me-1"></i><div>Address: <span class="highlight">${escapeHtml(rawAddr)}</span></div></div>`)
        : '';

    const speakerHtml = item.speaker
        ? `<div class="info-item"><i class="fa-solid fa-user-tie me-1"></i><div>Speaker: <span class="highlight">${item.speaker}</span></div></div>`
        : '';

    const deadlineHtml = (!item.isExpired && item.regDeadline)
        ? `<div class="info-item"><i class="fa-regular fa-calendar-check me-1"></i><div>Reg. Deadline: <span class="highlight">${item.regDeadline}</span></div></div>`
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

    if (currentSrc.endsWith('.jpg') && !imgDiv.dataset.triedPng) {
        imgDiv.dataset.triedPng = "true";
        imgDiv.src = currentSrc.replace(/\.jpg$/, '.png');
        return;
    }

    let html = `<i class="fa-solid fa-calendar-days img-placeholder-icon"></i>`;
    $(imgDiv).replaceWith(html);
}

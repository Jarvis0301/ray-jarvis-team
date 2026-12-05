// Google 試算表設定（改連 02_培訓 -> 公司大事記）
const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.TRN)
    ? APP_CONFIG.SHEETS.TRN
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';
const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.TRN?.MILESTONES)
    ? APP_CONFIG.SHEET_NAMES.TRN.MILESTONES
    : '公司大事記';

// 當前選取區域與記憶體快取
let currentRegion = '台灣';
const historyCache = {
    '台灣': null,
    '馬來西亞': null
};
let hasFetchedAllMilestones = false;

// 監聽 common.js 發出的全域 AppReady 事件，確保前置js已全部載入完成
window.addEventListener('AppReady', function () {
    UI.equalizeWidths('#region-tabs label');

    // 頁面初始化：載入預設區域（台灣）資料
    loadRegionTimeline(currentRegion);

    bindFilterEvents();
});

// 讀取指定區域的時間軸資料（單次拉取 02_培訓 公司大事記並依市場分流快取）
function loadRegionTimeline(regionName) {
    if (hasFetchedAllMilestones && historyCache[regionName] !== null) {
        renderFilteredTimeline($('#timeline-search').val().trim().toLowerCase());
        return;
    }

    showLoadingSpinner(regionName);

    const gvizUrl = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(SHEET_NAME)}`;

    $.ajax({
        url: gvizUrl,
        dataType: 'text',
        success: function (response) {
            try {
                const jsonMatch = response.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);/);
                if (!jsonMatch || !jsonMatch[1]) {
                    throw new Error('無效的資料格式');
                }

                const data = JSON.parse(jsonMatch[1]);
                const rows = data.table ? data.table.rows : [];

                if (!rows || rows.length === 0) {
                    throw new Error('試算表內無資料列');
                }

                const twData = [];
                const myData = [];
                rows.forEach(row => {
                    if (!row.c) return;
                    const isActive = row.c[9] && row.c[9].v !== null ? String(row.c[9].v).trim().toUpperCase() : 'TRUE';
                    if (isActive === 'FALSE' || isActive === '0' || isActive === 'N') return;

                    const country = row.c[1] && row.c[1].v ? String(row.c[1].v).trim().toUpperCase() : 'TW';
                    const year = row.c[2] && row.c[2].v !== null ? String(row.c[2].v).trim() : '';
                    const exactDate = row.c[3] && (row.c[3].f || row.c[3].v) ? String(row.c[3].f || row.c[3].v).trim() : '';
                    const tag = row.c[7] && row.c[7].v ? String(row.c[7].v).trim() : '';
                    const content = row.c[5] && row.c[5].v ? String(row.c[5].v) : '';
                    const photo = row.c[6] && row.c[6].v ? String(row.c[6].v) : '';

                    const itemObj = {
                        year: year,
                        month: exactDate || tag,
                        photo: photo,
                        content: content
                    };

                    if (country === 'TW' || country === 'GLOBAL') twData.push(itemObj);
                    if (country === 'MY' || country === 'GLOBAL') myData.push(itemObj);
                });

                historyCache['台灣'] = twData;
                historyCache['馬來西亞'] = myData;
                hasFetchedAllMilestones = true;
                renderFilteredTimeline($('#timeline-search').val().trim().toLowerCase());

            } catch (e) {
                handleFetchError(regionName, e);
            }
        },
        error: function (xhr, status, error) {
            handleFetchError(regionName, error);
        }
    });
}

// 錯誤處理與提示視窗
function handleFetchError(regionName, err) {
    console.error(`無法連線【${regionName}】試算表:`, err);

    historyCache[regionName] = [];
    renderFilteredTimeline($('#timeline-search').val().trim().toLowerCase());

    if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert(`無法載入【${regionName}】大事記資料，請確認網路連線或試算表讀取權限！`, {
            title: "連線失敗",
            icon: "fa-solid fa-circle-exclamation text-danger"
        });
    }
}

// 依據搜尋關鍵字過濾並繪製時間軸
function renderFilteredTimeline(keyword) {
    const rawItems = historyCache[currentRegion];
    if (!rawItems) return;

    const $container = $('#timeline-wrapper');
    $container.empty();

    if (rawItems.length === 0) {
        $container.html('<div class="text-center text-muted py-5"><i class="fa-regular fa-folder-open me-2 me-1"></i>目前尚無相關歷史大事記資料</div>');
        return;
    }

    // 多維度過濾（年份、月份/標籤、內容）
    const filteredItems = rawItems.filter(item => {
        if (!keyword) return true;
        return (item.year && item.year.toLowerCase().includes(keyword)) ||
            (item.month && item.month.toLowerCase().includes(keyword)) ||
            (item.content && item.content.toLowerCase().includes(keyword));
    });

    if (filteredItems.length === 0) {
        $container.html(`
            <div class="text-center py-5">
                <i class="fa-solid fa-magnifying-glass me-2 me-1"></i>查無符合條件的大事記記錄
            </div>
        `);
        return;
    }

    // 按年份分組
    const groupedByYear = {};
    filteredItems.forEach(item => {
        const y = item.year || '歷史里程';
        if (!groupedByYear[y]) groupedByYear[y] = [];
        groupedByYear[y].push(item);
    });

    // 按年份降冪排序 (最新的年份在最上面)
    const sortedYears = Object.keys(groupedByYear).sort((a, b) => {
        const numA = parseInt(a, 10);
        const numB = parseInt(b, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
        return b.localeCompare(a);
    });

    sortedYears.forEach(year => {
        let yearBlockHtml = `
            <div class="timeline-year-block">
                <div class="timeline-year-header">
                    <div class="year-badge">
                        <i class="fa-solid fa-flag-checkered me-2 text-warning me-1"></i>${escapeHtml(year)}
                    </div>
                </div>
        `;

        groupedByYear[year].forEach(item => {
            const hasPhoto = item.photo && item.photo.trim() !== '';
            const monthText = item.month || '';

            // 動態判斷是否為「年度業績」關鍵字
            const isPerformance = monthText.includes('業績') ||
                monthText.includes('Performance') ||
                monthText.includes('Sales') ||
                monthText.includes('Revenue');

            const nodeStyleClass = isPerformance ? 'performance-dot' : 'green-dot';
            const pillIconClass = isPerformance ? 'fa-solid fa-trophy' : 'fa-regular fa-calendar-check';
            const pillStyleClass = isPerformance ? 'badge-warning-subtle' : 'badge-primary-subtle';
            const cardStyleClass = isPerformance ? 'performance-card' : 'green-card';

            yearBlockHtml += `
                <div class="timeline-item">
                    <div class="timeline-node">
                        <div class="node-dot ${nodeStyleClass}"></div>
                    </div>

                    <div class="timeline-content-card ${cardStyleClass}">
                        <div class="badge ${pillStyleClass} rounded-pill px-3 py-2 mb-2">
                            <i class="${pillIconClass} me-1"></i>${escapeHtml(monthText)}
                        </div>
                        <div class="card-body-wrapper ${hasPhoto ? 'has-image' : ''}">
                            ${hasPhoto ? `
                                <div class="event-photo-container">
                                    <img src="${escapeHtml(parseDriveImageUrl(item.photo))}" alt="UVACO History Image" class="event-photo" loading="lazy">
                                </div>
                            ` : ''}
                            <div class="event-text">
                                ${escapeHtml(item.content)}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });

        yearBlockHtml += `</div>`;
        $container.append(yearBlockHtml);
    });
}

// 事件監聽綁定
function bindFilterEvents() {
    // 區域分頁切換事件（監聽 Radio 的 change 事件）
    $(document).on('change', 'input[name="region-type"]', function () {
        const selectedRegion = $(this).val();
        if (selectedRegion === currentRegion) return;

        currentRegion = selectedRegion;
        $('#timeline-search').val('');

        loadRegionTimeline(currentRegion);
    });

    // 即時搜尋輸入事件
    $('#timeline-search').on('input', function () {
        const keyword = $(this).val().trim().toLowerCase();
        renderFilteredTimeline(keyword);
    });
}

// 顯示載入動畫
function showLoadingSpinner(regionName) {
    $('#timeline-wrapper').html(`
        <div class="loading-spinner text-center col-12">
            <div class="spinner-border mb-3" role="status" style="width: 2.5rem; height: 2.5rem;">
                <span class="visually-hidden">Loading...</span>
            </div>
            <div>【${regionName}】UVACO 大事記同步中...</div>
        </div>
    `);
}

// Google Drive 圖片網址轉換
function parseDriveImageUrl(url) {
    if (!url || String(url).trim() === '') return '';
    const driveMatch = String(url).match(/\/d\/([a-zA-Z0-9_-]+)/) || String(url).match(/id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return String(url).trim();
}

// HTML 轉義安全性防護 (XSS 防禦)
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
// ==========================================================================
// 1. 核心常數與試算表設定 (Constants & Config)
// ==========================================================================
const PRD_SPREADSHEET_ID = APP_CONFIG.SHEETS.PRD;
const RES_SPREADSHEET_ID = APP_CONFIG.SHEETS.RES;

const FEATURED_PRODUCT_CODES = [
    'TW0101001',
    'TW0103001',
    'TW0109001',
    'TW0302001',
    'MY0101003',
    'MY0102001',
    'MY0109001',
    'MY0303001'
];

const EVENT_TYPE_LABELS = {
    ONLINE_MEET: '線上講座',
    OFFLINE_OP: '創業說明會',
    OFFLINE_GATHER: '線下聚會',
    RALLY: '表揚大會',
    TRAINING: '內部培訓'
};

let dataTableEvents = null;

// ==========================================================================
// 2. 共用解析輔助函式 (Helpers)
// ==========================================================================
function parseDriveImageUrl(url) {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed) return '';
    const driveMatch = trimmed.match(/\/d\/([a-zA-Z0-9_-]+)/) || trimmed.match(/id=([a-zA-Z0-9_-]+)/);
    if (driveMatch && driveMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
    }
    return trimmed;
}

function isProductDiscontinued(discontinueDate) {
    if (!discontinueDate) return false;
    const endDate = new Date(String(discontinueDate).replace(/-/g, '/'));
    if (isNaN(endDate.getTime())) return false;
    return endDate < new Date();
}

function formatProductPrice(price, currency) {
    const num = Number(price) || 0;
    if (num <= 0) return '洽詢團隊';
    const prefix = currency === 'MYR' ? 'RM ' : 'NT$ ';
    return `${prefix}${num.toLocaleString('zh-TW')}`;
}

// ==========================================================================
// 3. 圖表與 DataTables 初始化 (Chart & DataTable Init)
// ==========================================================================
function initHealthRadarChart() {
    if (typeof AppChart === 'undefined') return;
    AppChart.render('chartHealthRadar', AppChart.createRadar({
        labels: ['消化道保健', '全能免疫防護', '精力與體質調節', '晶亮守護', '循環順暢', '骨骼與關鍵'],
        datasets: [{
            label: '產品配方覆蓋率 (%)',
            data: [98, 95, 90, 88, 85, 92],
            color: '#a855f7'
        }],
        maxVal: 100,
        unit: '%'
    }));
}

function initCompanyHighlightsChart() {
    if (typeof AppChart === 'undefined') return;
    AppChart.render('chartCompanyHighlights', AppChart.createBar({
        labels: ['國際發明展獎牌', '全球核心專利', '研發團隊碩博士', '產學與品質認證'],
        data: [350, 200, 100, 45],
        datasetLabel: '累積實績',
        colors: ['#facc15', '#10b981', '#38bdf8', '#c084fc'],
        isHorizontal: true,
        unit: '項',
        yStepInteger: true
    }));
}

function renderProductCategoriesChart(activeProducts, categoryMap) {
    if (typeof AppChart === 'undefined') return;
    const countMap = new Map();

    activeProducts.forEach(item => {
        const catName = (categoryMap[item.categoryCode] && categoryMap[item.categoryCode].name) || '其他系列';
        countMap.set(catName, (countMap.get(catName) || 0) + 1);
    });

    const sortedEntries = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
    const labels = sortedEntries.map(([name]) => name);
    const data = sortedEntries.map(([, count]) => count);

    AppChart.render('chartProductCategories', AppChart.createDoughnut({
        labels,
        data,
        colors: ['#10b981', '#38bdf8', '#facc15', '#a855f7', '#fb7185', '#2dd4bf'],
        unit: '項',
        centerKpi: {
            label: '全球市場',
            value: `${activeProducts.length} 項`
        }
    }));
}

function initEventsDataTable() {
    dataTableEvents = $('#tableEvents').DataTable({
        data: [],
        autoWidth: false,
        pageLength: 5,
        lengthChange: false,
        searching: true,
        ordering: true,
        info: false,
        order: [[0, 'asc']],
        columns: [
            { data: 'date', width: '115px', className: 'text-center' },
            { data: 'category', width: '120px', className: 'text-center' },
            {
                data: 'title',
                width: '260px',
                className: 'text-start',
                render: (data) => `<div class="cell-wrap">${data}</div>`
            },
            { data: 'format', width: '95px', className: 'text-center' },
            {
                data: 'location',
                width: '150px',
                className: 'text-center',
                render: (data) => `<div class="cell-wrap">${data}</div>`
            },
            { data: 'status', width: '110px', className: 'text-center', orderable: false }
        ]
    });
}

// ==========================================================================
// 4. 明星產品載入與渲染 (Featured Products)
// ==========================================================================
async function loadFeaturedProducts() {
    const $spinner = $('#spinnerFeaturedProducts');
    const $container = $('#containerFeaturedProducts');

    const [productsRows, detailsRows, categoryRows] = await Promise.all([
        fetchGoogleSheetCsv(PRD_SPREADSHEET_ID, APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS),
        fetchGoogleSheetCsv(PRD_SPREADSHEET_ID, APP_CONFIG.SHEET_NAMES.PRD.DETAILS),
        fetchGoogleSheetCsv(PRD_SPREADSHEET_ID, APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES)
    ]);

    if (!Array.isArray(productsRows) || productsRows.length === 0) {
        throw new Error('產品主檔無資料列');
    }

    const detailMap = {};
    (detailsRows || []).forEach(row => {
        const id = getVal(row, 0).toUpperCase().trim();
        if (id) {
            detailMap[id] = parseDriveImageUrl(getVal(row, 1));
        }
    });

    const categoryMap = {};
    (categoryRows || []).forEach(row => {
        const code = getVal(row, 0);
        const isValid = getVal(row, 7, 'Y');
        if (code && isValid !== 'N') {
            categoryMap[code] = {
                name: getVal(row, 1, '精選保健'),
                icon: getVal(row, 3, 'fa-solid fa-capsules')
            };
        }
    });

    const activeProducts = [];
    productsRows.forEach(row => {
        const productCode = getVal(row, 0);
        const isValid = getVal(row, 23, 'Y');
        const discontinueDate = getVal(row, 25);

        if (!productCode || isValid === 'N' || isProductDiscontinued(discontinueDate)) {
            return;
        }

        let regionCode = getVal(row, 1, 'TW').toUpperCase();
        if (regionCode !== 'TW' && regionCode !== 'MY') {
            regionCode = productCode.startsWith('MY') ? 'MY' : 'TW';
        }

        const baseCode = getVal(row, 2).toUpperCase().trim();
        const detailImg = detailMap[productCode.toUpperCase()] || detailMap[baseCode] || '';
        const primaryImg = parseDriveImageUrl(getVal(row, 19)) || detailImg || '../assets/images/logo/UVACO_logo.png';

        activeProducts.push({
            productCode,
            regionCode,
            name: getVal(row, 3),
            shortName: getVal(row, 4),
            summary: getVal(row, 5) || '葡萄王生技研發監製，日常健康守護首選。',
            categoryCode: getVal(row, 6),
            price: parseFloat(getVal(row, 16, '0')) || 0,
            currency: getVal(row, 17, regionCode === 'MY' ? 'MYR' : 'TWD'),
            isFeatured: ['TRUE', 'Y', '1'].includes(getVal(row, 20, 'FALSE').toUpperCase()),
            imageUrl: primaryImg
        });
    });

    renderProductCategoriesChart(activeProducts, categoryMap);

    const productMap = new Map(
        activeProducts.map(p => [p.productCode.toUpperCase().trim(), p])
    );
    const displayList = FEATURED_PRODUCT_CODES
        .map(code => productMap.get(code))
        .filter(Boolean);

    if (displayList.length === 0) {
        $spinner.addClass('d-none');
        $container.html('<div class="col-12 text-center text-muted py-3">目前暫無上架產品資料。</div>');
        return;
    }

    const cardsHtml = displayList.map(item => {
        const cat = categoryMap[item.categoryCode] || { name: '精選保健', icon: 'fa-solid fa-star' };
        const detailUrl = `./prd-products.html?q=${encodeURIComponent(item.productCode)}`;
        const priceText = formatProductPrice(item.price, item.currency);

        return `
            <div class="col-md-6 col-xl-3">
                <div class="home-feature-card p-3 h-100 d-flex flex-column">
                    <div class="product-card-img-wrap mb-3">
                        <img src="${escapeHtml(item.imageUrl)}"
                             alt="${escapeHtml(item.name)}"
                             loading="lazy"
                             onerror="this.onerror=null;this.src='../assets/images/logo/UVACO_logo.png';">
                    </div>
                    <span class="badge badge-primary-subtle align-self-start mb-2">
                        <i class="${escapeHtml(cat.icon)} me-1"></i>${escapeHtml(cat.name)}
                    </span>
                    <h5 class="fw-bold text-light mb-2">${escapeHtml(item.name)}</h5>
                    <p class="text-muted small mb-3 flex-grow-1">${escapeHtml(item.summary)}</p>
                    <div class="d-flex justify-content-between align-items-center pt-2 border-top border-secondary border-opacity-25">
                        <span class="text-primary fw-bold small">${escapeHtml(priceText)}</span>
                        <a href="${detailUrl}" class="btn btn-sm btn-outline-primary rounded-pill px-3">
                            <i class="fa-solid fa-magnifying-glass me-1"></i>檢視詳情
                        </a>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    $spinner.addClass('d-none');
    $container.html(cardsHtml);
}

// ==========================================================================
// 5. 近期活動載入與渲染 (Recent Events)
// ==========================================================================
async function loadRecentEvents() {
    const $spinner = $('#spinnerEvents');
    const rawRows = await fetchGoogleSheetCsv(RES_SPREADSHEET_ID, APP_CONFIG.SHEET_NAMES.RES.EVENTS);

    if (!Array.isArray(rawRows) || rawRows.length === 0) {
        throw new Error('活動講座試算表無資料列');
    }

    const now = new Date();
    const parsedEvents = [];

    rawRows.forEach(row => {
        if (!Array.isArray(row) || row.every(v => !String(v ?? '').trim())) return;

        const statusRaw = getVal(row, 21).toUpperCase();
        if (['已取消', 'CANCELLED', '草稿', 'DRAFT'].includes(statusRaw)) {
            return;
        }

        const title = getVal(row, 4);
        if (!title) return;

        const region = getVal(row, 1, '線上');
        const rawType = getVal(row, 5, '線上講座');
        const evtType = EVENT_TYPE_LABELS[rawType.toUpperCase()] || EVENT_TYPE_LABELS[rawType] || rawType;
        const startTime = getVal(row, 12);
        const endTime = getVal(row, 13);
        const venue = getVal(row, 14);
        const isOnline = region === '線上' || rawType.toUpperCase() === 'ONLINE_MEET';
        const format = isOnline ? '線上' : '實體';
        const location = venue || region;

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

        const sortMs = new Date(String(startTime || endTime || '').replace(/-/g, '/')).getTime() || 0;
        const dateOnly = startTime ? startTime.replace(/\//g, '-').slice(0, 10) : '--';

        parsedEvents.push({
            sortMs,
            isExpired,
            rowObj: {
                date: escapeHtml(dateOnly),
                category: `<span class="badge badge-primary-subtle">${escapeHtml(evtType)}</span>`,
                title: escapeHtml(title),
                format: `<span class="badge ${isOnline ? 'badge-info-subtle' : 'badge-secondary-subtle'}">${escapeHtml(format)}</span>`,
                location: escapeHtml(location),
                status: isExpired
                    ? `<span class="badge badge-secondary-subtle">已結束</span>`
                    : `<a href="./evt-events.html" class="btn btn-sm btn-primary rounded-pill px-3"><i class="fa-solid fa-pen-to-square me-1"></i>報名中</a>`
            }
        });
    });

    const activeEvents = parsedEvents
        .filter(item => !item.isExpired)
        .sort((a, b) => a.sortMs - b.sortMs);

    const targetList = (activeEvents.length > 0
        ? activeEvents
        : parsedEvents.sort((a, b) => b.sortMs - a.sortMs)
    ).slice(0, 8).map(item => item.rowObj);

    $spinner.addClass('d-none');
    if (dataTableEvents) {
        dataTableEvents.clear().rows.add(targetList).draw();
    }
}

// ==========================================================================
// 6. 生命週期與總控 (Lifecycle)
// ==========================================================================
window.addEventListener('AppReady', async function () {
    initHealthRadarChart();
    initCompanyHighlightsChart();
    initEventsDataTable();

    const [prdResult, resResult] = await Promise.allSettled([
        loadFeaturedProducts(),
        loadRecentEvents()
    ]);

    const failedSections = [];
    if (prdResult.status === 'rejected') {
        console.error('明星產品資料載入失敗:', prdResult.reason);
        $('#spinnerFeaturedProducts').html('<div class="text-danger small"><i class="fa-solid fa-circle-exclamation me-1"></i>無法載入產品資料，請檢查試算表連線。</div>');
        failedSections.push('明星產品資料');
    }

    if (resResult.status === 'rejected') {
        console.error('活動講座資料載入失敗:', resResult.reason);
        $('#spinnerEvents').html('<div class="text-danger small"><i class="fa-solid fa-circle-exclamation me-1"></i>無法載入活動資料，請檢查試算表連線。</div>');
        failedSections.push('近期活動資料');
    }

    if (failedSections.length > 0 && typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert(`無法載入${failedSections.join('與')}，請確認網路連線或試算表讀取權限！`, {
            title: '資料載入失敗',
            icon: 'fa-solid fa-circle-exclamation text-danger'
        });
    }
});

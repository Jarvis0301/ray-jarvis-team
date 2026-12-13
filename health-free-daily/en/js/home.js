// ==========================================================================
// 1. Constants & Spreadsheet Config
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
    ONLINE_MEET: 'Online Seminar',
    OFFLINE_OP: 'Business Briefing',
    OFFLINE_GATHER: 'Offline Meetup',
    RALLY: 'Recognition Rally',
    TRAINING: 'Internal Training',
    '線上講座': 'Online Seminar',
    '創業說明會': 'Business Briefing',
    '線下聚會': 'Offline Meetup',
    '表揚大會': 'Recognition Rally',
    '內部培訓': 'Internal Training'
};

let dataTableEvents = null;

// ==========================================================================
// 2. Helpers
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
    if (num <= 0) return 'Contact Team';
    const prefix = currency === 'MYR' ? 'RM ' : 'NT$ ';
    return `${prefix}${num.toLocaleString('en-US')}`;
}

// ==========================================================================
// 3. Charts & DataTable Initialization
// ==========================================================================
function initHealthRadarChart() {
    if (typeof AppChart === 'undefined') return;
    AppChart.render('chartHealthRadar', AppChart.createRadar({
        labels: ['Digestive Health', 'Immune Defense', 'Vitality & Balance', 'Eye Protection', 'Circulation', 'Bone & Joint'],
        datasets: [{
            label: 'Formula Coverage (%)',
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
        labels: ["Int'l Invention Medals", 'Global Core Patents', 'R&D Master & PhD Team', 'Industry & Quality Certs'],
        data: [350, 200, 100, 45],
        datasetLabel: 'Track Record',
        colors: ['#facc15', '#10b981', '#38bdf8', '#c084fc'],
        isHorizontal: true,
        unit: '',
        yStepInteger: true
    }));
}

function renderProductCategoriesChart(activeProducts, categoryMap) {
    if (typeof AppChart === 'undefined') return;
    const countMap = new Map();

    activeProducts.forEach(item => {
        const catName = (categoryMap[item.categoryCode] && categoryMap[item.categoryCode].name) || 'Other Series';
        countMap.set(catName, (countMap.get(catName) || 0) + 1);
    });

    const sortedEntries = Array.from(countMap.entries()).sort((a, b) => b[1] - a[1]);
    const labels = sortedEntries.map(([name]) => name);
    const data = sortedEntries.map(([, count]) => count);

    AppChart.render('chartProductCategories', AppChart.createDoughnut({
        labels,
        data,
        colors: ['#10b981', '#38bdf8', '#facc15', '#a855f7', '#fb7185', '#2dd4bf'],
        unit: '',
        centerKpi: {
            label: 'Global Market',
            value: `${activeProducts.length}`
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
            { data: 'category', width: '135px', className: 'text-center' },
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
// 4. Featured Products Loader & Renderer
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
        throw new Error('No product rows returned');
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
                name: getVal(row, 2) || getVal(row, 1, 'Wellness'),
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
        const primaryImg = parseDriveImageUrl(getVal(row, 19)) || detailImg || '../../assets/images/logo/UVACO_logo.png';

        activeProducts.push({
            productCode,
            regionCode,
            name: getVal(row, 3),
            shortName: getVal(row, 4),
            summary: getVal(row, 5) || 'Developed by Grape King Bio R&D for daily wellness support.',
            categoryCode: getVal(row, 6),
            price: parseFloat(getVal(row, 16, '0')) || 0,
            currency: getVal(row, 17, regionCode === 'MY' ? 'MYR' : 'TWD'),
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
        $container.html('<div class="col-12 text-center text-muted py-3">No active products available.</div>');
        return;
    }

    const cardsHtml = displayList.map(item => {
        const cat = categoryMap[item.categoryCode] || { name: 'Wellness', icon: 'fa-solid fa-star' };
        const detailUrl = `./prd-products.html?q=${encodeURIComponent(item.productCode)}`;
        const priceText = formatProductPrice(item.price, item.currency);

        return `
            <div class="col-md-6 col-xl-3">
                <div class="home-feature-card p-3 h-100 d-flex flex-column">
                    <div class="product-card-img-wrap mb-3">
                        <img src="${escapeHtml(item.imageUrl)}"
                             alt="${escapeHtml(item.name)}"
                             loading="lazy"
                             onerror="this.onerror=null;this.src='../../assets/images/logo/UVACO_logo.png';">
                    </div>
                    <span class="badge badge-primary-subtle align-self-start mb-2">
                        <i class="${escapeHtml(cat.icon)} me-1"></i>${escapeHtml(cat.name)}
                    </span>
                    <h5 class="fw-bold text-light mb-2">${escapeHtml(item.name)}</h5>
                    <p class="text-muted small mb-3 flex-grow-1">${escapeHtml(item.summary)}</p>
                    <div class="d-flex justify-content-between align-items-center pt-2 border-top border-secondary border-opacity-25">
                        <span class="text-primary fw-bold small">${escapeHtml(priceText)}</span>
                        <a href="${detailUrl}" class="btn btn-sm btn-outline-primary rounded-pill px-3">
                            <i class="fa-solid fa-magnifying-glass me-1"></i>View Details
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
// 5. Recent Events Loader & Renderer
// ==========================================================================
async function loadRecentEvents() {
    const $spinner = $('#spinnerEvents');
    const rawRows = await fetchGoogleSheetCsv(RES_SPREADSHEET_ID, APP_CONFIG.SHEET_NAMES.RES.EVENTS);

    if (!Array.isArray(rawRows) || rawRows.length === 0) {
        throw new Error('No event rows returned');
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

        const region = getVal(row, 1, 'Online');
        const rawType = getVal(row, 5, 'ONLINE_MEET');
        const evtType = EVENT_TYPE_LABELS[rawType.toUpperCase()] || EVENT_TYPE_LABELS[rawType] || rawType;
        const startTime = getVal(row, 12);
        const endTime = getVal(row, 13);
        const venue = getVal(row, 14);
        const isOnline = region === '線上' || region.toUpperCase() === 'ONLINE' || rawType.toUpperCase() === 'ONLINE_MEET';
        const format = isOnline ? 'Online' : 'In-Person';
        const location = venue || (region === '線上' ? 'Online' : region);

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
                    ? `<span class="badge badge-secondary-subtle">Ended</span>`
                    : `<a href="./evt-events.html" class="btn btn-sm btn-primary rounded-pill px-3"><i class="fa-solid fa-pen-to-square me-1"></i>Register</a>`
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
// 6. Lifecycle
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
        console.error('Failed to load featured products:', prdResult.reason);
        $('#spinnerFeaturedProducts').html('<div class="text-danger small"><i class="fa-solid fa-circle-exclamation me-1"></i>Unable to load product data. Please check your connection.</div>');
        failedSections.push('featured products');
    }

    if (resResult.status === 'rejected') {
        console.error('Failed to load events:', resResult.reason);
        $('#spinnerEvents').html('<div class="text-danger small"><i class="fa-solid fa-circle-exclamation me-1"></i>Unable to load event data. Please check your connection.</div>');
        failedSections.push('upcoming events');
    }

    if (failedSections.length > 0 && typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert(`Unable to load ${failedSections.join(' and ')}. Please check your network connection or spreadsheet permissions.`, {
            title: 'Load Failed',
            icon: 'fa-solid fa-circle-exclamation text-danger'
        });
    }
});

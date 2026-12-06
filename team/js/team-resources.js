// ==========================================================================
// 團隊實戰雲端軍備庫 (team-resources.js)
// 資料來源：02_培訓 -> 雲端資源 (APP_CONFIG.SHEETS.TRN / RESOURCES)
// ==========================================================================

const RESOURCES_STATE = {
    allResources: [],
    activeCategory: 'ALL',
    dataTable: null
};

// --------------------------------------------------------------------------
// 1. 生命週期初始化
// --------------------------------------------------------------------------
window.addEventListener('AppReady', async () => {
    bindResourceEvents();
    await loadResourcesData();
});

function bindResourceEvents() {
    $('#btnSyncResources').on('click', async function () {
        const $icon = $(this).find('i');
        $icon.addClass('fa-spin');
        await loadResourcesData();
        $icon.removeClass('fa-spin');
    });

    $('#categoryFilterPills').on('click', 'button', function () {
        const category = $(this).data('category');
        setActiveCategoryFilter(category);
    });

    $('.btn-quick-filter').on('click', function () {
        const category = $(this).data('category');
        setActiveCategoryFilter(category);
        document.getElementById('resourceTableSection')?.scrollIntoView({ behavior: 'smooth' });
    });
}

function setActiveCategoryFilter(category) {
    RESOURCES_STATE.activeCategory = category;
    $('#categoryFilterPills button').each(function () {
        const isMatch = $(this).data('category') === category;
        $(this)
            .toggleClass('active btn-info', isMatch)
            .toggleClass('btn-outline-info', !isMatch);
    });
    renderResourcesTable();
}

// --------------------------------------------------------------------------
// 2. 讀取 Google 試算表資料 (無預設假資料，失敗跳出明確提示)
// --------------------------------------------------------------------------
async function loadResourcesData() {
    if (typeof AppLoading !== 'undefined') {
        AppLoading.show('<i class="fa-solid fa-folder-open text-info me-1"></i>同步雲端資源目錄...', '正在讀取培訓資源資料庫');
    }

    try {
        const rawRows = await fetchGoogleSheetCsv(APP_CONFIG.SHEETS.TRN, APP_CONFIG.SHEET_NAMES.TRN.RESOURCES);
        const parsed = parseResourcesRows(rawRows);

        if (parsed.length === 0) {
            throw new Error('「雲端資源」工作表目前沒有有效的公開項目。');
        }

        RESOURCES_STATE.allResources = parsed;
        $('#syncStatus').html(`<i class="fa-solid fa-circle-check text-success me-1"></i>已同步 ${parsed.length} 筆雲端資源`);
        renderResourcesTable();

        if (typeof AppToast !== 'undefined') {
            AppToast.success(`已同步 ${parsed.length} 筆團隊雲端資源`);
        }
    } catch (err) {
        console.error('雲端資源載入失敗:', err);
        RESOURCES_STATE.allResources = [];
        $('#syncStatus').html('<i class="fa-solid fa-triangle-exclamation text-danger me-1"></i>無法連線至雲端資源目錄');
        renderResourcesTable();

        if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
            AppDialog.alert('無法載入「雲端資源」目錄，請確認網路連線或 Google 試算表讀取權限！', {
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

function parseResourcesRows(rows) {
    if (!Array.isArray(rows)) return [];

    return rows
        .map((r, idx) => {
            const id = getVal(r, 0, `RES-${String(idx + 1).padStart(3, '0')}`);
            const title = getVal(r, 1, '');
            const category = getVal(r, 2, '一般資源');
            const format = getVal(r, 3, 'FILE');
            const driveUrl = getVal(r, 4, '');
            const updatedAt = getVal(r, 5, '') || getVal(r, 7, '') || '--';
            const isActiveRaw = getVal(r, 6, 'Y').toUpperCase();
            const isActive = (isActiveRaw === '' || isActiveRaw === 'Y' || isActiveRaw === 'TRUE' || isActiveRaw === '1' || isActiveRaw === '是');

            if (!title || !isActive) return null;

            return {
                id,
                title,
                category,
                format: format.toUpperCase(),
                driveUrl,
                updatedAt
            };
        })
        .filter(Boolean);
}

// --------------------------------------------------------------------------
// 3. 表格渲染與操作
// --------------------------------------------------------------------------
function renderResourcesTable() {
    if (RESOURCES_STATE.dataTable) {
        RESOURCES_STATE.dataTable.destroy();
        RESOURCES_STATE.dataTable = null;
    }

    const filtered = RESOURCES_STATE.activeCategory === 'ALL'
        ? RESOURCES_STATE.allResources
        : RESOURCES_STATE.allResources.filter(item => item.category.includes(RESOURCES_STATE.activeCategory));

    const $tbody = $('#resourceTable tbody');
    $tbody.empty();

    filtered.forEach(item => {
        let catBadge = 'badge-secondary-subtle';
        if (item.category.includes('產品')) catBadge = 'badge-info-subtle';
        else if (item.category.includes('簡報')) catBadge = 'badge-warning-subtle';
        else if (item.category.includes('培訓')) catBadge = 'badge-success-subtle';

        const actionHtml = item.driveUrl
            ? `
                <div class="btn-group btn-group-sm">
                    <a href="${escapeHtml(item.driveUrl)}" target="_blank" rel="noopener" class="btn btn-outline-info">
                        <i class="fa-solid fa-cloud-arrow-down me-1"></i>開啟
                    </a>
                    <button type="button" class="btn btn-outline-secondary btn-copy-res-link" data-url="${escapeHtml(item.driveUrl)}" title="複製連結">
                        <i class="fa-regular fa-copy"></i>
                    </button>
                </div>
            `
            : `<span class="text-muted small">尚未提供連結</span>`;

        $tbody.append(`
            <tr>
                <td class="text-muted small">${escapeHtml(item.id)}</td>
                <td class="fw-bold text-light">${escapeHtml(item.title)}</td>
                <td><span class="badge ${catBadge}">${escapeHtml(item.category)}</span></td>
                <td><span class="badge badge-secondary-subtle">${escapeHtml(item.format)}</span></td>
                <td class="text-muted small">${escapeHtml(item.updatedAt)}</td>
                <td>${actionHtml}</td>
            </tr>
        `);
    });

    RESOURCES_STATE.dataTable = $('#resourceTable').DataTable({
        responsive: true,
        pageLength: 10,
        order: [],
        language: {
            search: '',
            searchPlaceholder: '搜尋檔名、關鍵字 (如 995、OPP)...',
            lengthMenu: '每頁 _MENU_ 筆',
            info: '顯示 _START_ 至 _END_ 筆 (共 _TOTAL_ 筆)',
            zeroRecords: '目前沒有符合條件的雲端資源',
            paginate: { first: '首頁', last: '末頁', next: '>', previous: '<' }
        }
    });
}

$(document).on('click', '.btn-copy-res-link', function () {
    const url = $(this).data('url');
    if (navigator.clipboard && url) {
        navigator.clipboard.writeText(String(url)).then(() => {
            if (typeof AppToast !== 'undefined') {
                AppToast.success('已複製雲端資源連結');
            }
        });
    }
});

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

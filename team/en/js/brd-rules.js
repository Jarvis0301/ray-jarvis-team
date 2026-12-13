// ==========================================================================
// team/en/js/brd-rules.js
// Company Rules & Compliance Guide (Read-only sync with 02_培訓 -> 營運守則)
// ==========================================================================

// ==========================================================================
// 1. Constants & Config
// ==========================================================================
const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.RES)
    ? APP_CONFIG.SHEETS.RES
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';

const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.RES?.POLICY_DOCS)
    ? APP_CONFIG.SHEET_NAMES.RES.POLICY_DOCS
    : '營運守則';

const CATEGORY_CONFIG = {
    RULES: { text: 'Business Rules', badgeClass: 'badge-cyan-subtle', icon: 'fa-book-bookmark' },
    CLAUSE: { text: 'System Clauses', badgeClass: 'badge-blue-subtle', icon: 'fa-file-lines' },
    NOTICE: { text: 'Official Notices', badgeClass: 'badge-warning-subtle', icon: 'fa-bullhorn' },
    PENALTY: { text: 'Penalties', badgeClass: 'badge-danger-subtle', icon: 'fa-triangle-exclamation' }
};

const RANK_CONFIG = {
    MEM: { name: 'Member+ (All)', colorClass: 'text-light', borderClass: 'border-secondary' },
    MGR: { name: 'Manager+ (MGR)', colorClass: 'text-warning', borderClass: 'border-warning' },
    DIR: { name: 'Director+ (DIR)', colorClass: 'text-info', borderClass: 'border-info' },
    DIA: { name: 'Blue Diamond (DIA)', colorClass: 'text-danger', borderClass: 'border-danger' }
};

// ==========================================================================
// 2. State Management
// ==========================================================================
let allRulesData = [];
let dataTableRules = null;
let selectedCategory = 'ALL';

// ==========================================================================
// 3. Lifecycle & Init
// ==========================================================================
window.addEventListener('AppReady', function () {
    bindRuleEvents();
    fetchGoogleSheetsData();
});

function bindRuleEvents() {
    $('#ruleCategoryTabs .nav-link').on('click', function () {
        $('#ruleCategoryTabs .nav-link').removeClass('active');
        $(this).addClass('active');

        selectedCategory = $(this).data('category') || 'ALL';
        applyFiltersAndRender();
    });

    $('#rulesSearch').on('input', function () {
        if (dataTableRules) {
            dataTableRules.search(this.value.trim()).draw();
        }
    });

    $(document).on('click', '.btn-rule-detail', function () {
        const docId = $(this).data('doc-id');
        openRuleDetailDrawer(docId);
    });
}

// ==========================================================================
// 4. Data Fetch & Parse
// ==========================================================================
async function fetchGoogleSheetsData() {
    showLoadingState();

    try {
        const rows = await fetchGoogleSheetCsv(SPREADSHEET_ID, SHEET_NAME);
        if (!Array.isArray(rows)) {
            throw new Error('Missing table rows in response');
        }

        allRulesData = parsePolicyRows(rows);
        $('#rulesTotalCount').text(allRulesData.length);
        applyFiltersAndRender();
    } catch (err) {
        handleFetchError(err);
    }
}

function parsePolicyRows(rows) {
    const getCell = (row, idx) => String(row[idx] ?? '').trim();

    const parsed = [];
    rows.forEach((row, index) => {
        if (!Array.isArray(row) || row.every(v => !String(v ?? '').trim())) return;

        const isActiveRaw = getCell(row, 9).toUpperCase();
        if (isActiveRaw === 'N' || isActiveRaw === 'FALSE' || isActiveRaw === '0') return;

        const docCode = getCell(row, 1);
        const title = getCell(row, 2);
        if (!docCode && !title) return;

        const docId = getCell(row, 0) || `RULE-${index + 1}`;
        const version = getCell(row, 3) || 'v1.0';
        const category = normalizeCategory(getCell(row, 4));
        const fileUrl = getCell(row, 5);
        const fileSizeKb = parseInt(getCell(row, 6), 10) || 0;
        const effectiveDate = getCell(row, 7).split(' ')[0] || '-';
        const minRank = getCell(row, 8).toUpperCase() || 'MEM';
        const modifiedBy = getCell(row, 12) || 'SYSTEM';
        const updatedAt = getCell(row, 13) || getCell(row, 11) || '-';

        parsed.push({
            doc_id: docId,
            doc_code: docCode || docId,
            title: title || 'Untitled Policy Document',
            version: version,
            category: category,
            file_url: fileUrl,
            file_size_kb: fileSizeKb,
            effective_date: effectiveDate,
            min_required_rank: minRank,
            modified_by: modifiedBy,
            updated_at: updatedAt
        });
    });

    return parsed;
}


// ==========================================================================
// 5. Filters & Utilities
// ==========================================================================
function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function normalizeCategory(rawCategory) {
    const val = String(rawCategory || '').trim().toUpperCase();
    if (CATEGORY_CONFIG[val]) return val;
    if (val.includes('守則') || val.includes('RULE')) return 'RULES';
    if (val.includes('條文') || val.includes('CLAUSE')) return 'CLAUSE';
    if (val.includes('函文') || val.includes('公告') || val.includes('NOTICE')) return 'NOTICE';
    if (val.includes('處分') || val.includes('PENALTY')) return 'PENALTY';
    return 'RULES';
}

function applyFiltersAndRender() {
    const filtered = selectedCategory === 'ALL'
        ? allRulesData
        : allRulesData.filter(item => item.category === selectedCategory);

    if (allRulesData.length === 0) {
        showEmptyState(
            'fa-regular fa-folder-open text-info',
            'No Active Policy Documents Found',
            'Please verify that the "營運守則" sheet in "02_培訓" contains active records.'
        );
        return;
    }

    renderRulesTable(filtered);
}

// ==========================================================================
// 6. Rendering
// ==========================================================================
function renderRulesTable(dataList) {
    $('#loadingSpinner').addClass('d-none');
    $('#rulesEmptyState').addClass('d-none');
    $('#rulesTableWrapper').removeClass('d-none');

    if (dataTableRules) {
        dataTableRules.destroy();
        dataTableRules = null;
    }

    const $tbody = $('#rulesTableBody');
    $tbody.empty();

    dataList.forEach(item => {
        const sizeLabel = item.file_size_kb > 0
            ? `<small class="text-secondary"><i class="fa-regular fa-file-pdf text-danger me-1"></i>${(item.file_size_kb / 1024).toFixed(2)} MB</small>`
            : `<small class="text-secondary"><i class="fa-regular fa-file-lines me-1"></i>Cloud Document</small>`;

        const fileLinkHtml = item.file_url
            ? `<a href="${escapeHtml(item.file_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-info" title="Open Cloud Document">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i>
               </a>`
            : `<button type="button" class="btn btn-sm btn-muted" disabled title="No file link available">
                    <i class="fa-solid fa-link-slash"></i>
               </button>`;

        const rowHtml = `
            <tr>
                <td><span class="font-monospace fw-semibold text-info">${escapeHtml(item.doc_code)}</span></td>
                <td>${renderCategoryBadge(item.category)}</td>
                <td>
                    <div class="cell-wrap">
                        <div class="fw-semibold text-white">${escapeHtml(item.title)}</div>
                        <div class="d-flex align-items-center gap-2 mt-1">
                            <span class="badge badge-info-subtle">${escapeHtml(item.version)}</span>
                            ${sizeLabel}
                        </div>
                    </div>
                </td>
                <td>${renderRankBadge(item.min_required_rank)}</td>
                <td><small class="text-secondary"><i class="fa-regular fa-calendar me-1"></i>${escapeHtml(item.effective_date)}</small></td>
                <td class="text-center">
                    <div class="d-flex align-items-center justify-content-end gap-1">
                        <button type="button" class="btn btn-sm btn-outline-light py-1 px-2 btn-rule-detail" data-doc-id="${escapeHtml(item.doc_id)}" title="View Details">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        ${fileLinkHtml}
                    </div>
                </td>
            </tr>
        `;
        $tbody.append(rowHtml);
    });

    dataTableRules = $('#tableRules').DataTable({
        scrollX: true,
        autoWidth: false,
        responsive: false,
        columns: [
            { width: '115px' },
            { width: '120px' },
            { width: '310px' },
            { width: '120px' },
            { width: '140px' },
            { width: '115px', orderable: false }
        ],
        pageLength: 10,
        order: [[4, 'desc']],
        dom: '<"row"<"col-12"tr>><"row align-items-center mt-3"<"col-sm-6 text-secondary small"i><"col-sm-6 d-flex justify-content-end"p>>',
        language: {
            zeroRecords: 'No matching policy documents found',
            info: 'Showing _START_ to _END_ of _TOTAL_ documents',
            infoEmpty: 'No matching records available',
            paginate: {
                next: '<i class="fa-solid fa-chevron-right"></i>',
                previous: '<i class="fa-solid fa-chevron-left"></i>'
            }
        }
    });

    const currentKeyword = $('#rulesSearch').val().trim();
    if (currentKeyword) {
        dataTableRules.search(currentKeyword).draw();
    }
}

function renderCategoryBadge(category) {
    const cfg = CATEGORY_CONFIG[category] || CATEGORY_CONFIG.RULES;
    return `<span class="badge ${cfg.badgeClass} px-2 py-1"><i class="fa-solid ${cfg.icon} me-1"></i>${cfg.text}</span>`;
}

function renderRankBadge(rank) {
    const cfg = RANK_CONFIG[rank] || { name: rank, colorClass: 'text-light', borderClass: 'border-secondary' };
    return `<span class="rank-pill ${cfg.borderClass} ${cfg.colorClass}"><i class="fa-solid fa-id-badge me-1"></i>${escapeHtml(cfg.name)}</span>`;
}

// ==========================================================================
// 7. Drawer & State Helpers
// ==========================================================================
function openRuleDetailDrawer(docId) {
    const doc = allRulesData.find(d => d.doc_id === docId);
    if (!doc) return;

    const sizeText = doc.file_size_kb > 0 ? `${(doc.file_size_kb / 1024).toFixed(2)} MB` : 'Cloud View';
    const actionBtnHtml = doc.file_url
        ? `<a href="${escapeHtml(doc.file_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-info text-dark fw-semibold">
                <i class="fa-solid fa-arrow-up-right-from-square me-1"></i>Open Cloud Document
           </a>`
        : `<button type="button" class="btn btn-secondary" disabled>Cloud link not available</button>`;

    $('#ruleDetailBody').html(`
        <div class="p-3 mb-3 rounded-3" style="background: rgba(56, 189, 248, 0.08); border: 1px solid rgba(56, 189, 248, 0.25);">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="font-monospace text-info fw-semibold">${escapeHtml(doc.doc_code)}</span>
                <span class="badge badge-info-subtle">${escapeHtml(doc.version)}</span>
            </div>
            <h6 class="text-white fw-bold mb-0">${escapeHtml(doc.title)}</h6>
        </div>

        <div class="list-group list-group-flush mb-4 rounded-3 border border-secondary border-opacity-50 overflow-hidden">
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between align-items-center">
                <span class="text-secondary"><i class="fa-solid fa-tag me-1"></i>Category</span>
                <span>${renderCategoryBadge(doc.category)}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between align-items-center">
                <span class="text-secondary"><i class="fa-solid fa-shield-halved me-1"></i>Minimum Rank</span>
                <span>${renderRankBadge(doc.min_required_rank)}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between align-items-center">
                <span class="text-secondary"><i class="fa-solid fa-calendar-check me-1"></i>Effective Date</span>
                <span>${escapeHtml(doc.effective_date)}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between align-items-center">
                <span class="text-secondary"><i class="fa-solid fa-hard-drive me-1"></i>File Size</span>
                <span>${sizeText}</span>
            </div>
            <div class="list-group-item bg-dark text-light border-secondary border-opacity-25 d-flex justify-content-between align-items-center">
                <span class="text-secondary"><i class="fa-solid fa-clock-rotate-left me-1"></i>Last Updated</span>
                <span>${escapeHtml(doc.updated_at)}</span>
            </div>
        </div>

        <div class="d-grid gap-2">
            ${actionBtnHtml}
            <button type="button" class="btn btn-muted" data-bs-dismiss="offcanvas">
                <i class="fa-solid fa-xmark me-1"></i>Close
            </button>
        </div>
    `);

    const offcanvasEl = document.getElementById('ruleDetailOffcanvas');
    if (offcanvasEl && typeof bootstrap !== 'undefined') {
        bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl).show();
    }
}

function showLoadingState() {
    $('#loadingSpinner').removeClass('d-none');
    $('#rulesTableWrapper').addClass('d-none');
    $('#rulesEmptyState').addClass('d-none');
}

function showEmptyState(iconClass, title, description) {
    $('#loadingSpinner').addClass('d-none');
    $('#rulesTableWrapper').addClass('d-none');
    $('#rulesEmptyState')
        .html(`
            <i class="${iconClass} fa-2x mb-3"></i>
            <div class="fw-bold text-white mb-1">${escapeHtml(title)}</div>
            <div class="small text-secondary">${escapeHtml(description)}</div>
        `)
        .removeClass('d-none');
}

function handleFetchError(err) {
    console.error('Failed to connect to policy docs sheet:', err);
    showEmptyState(
        'fa-solid fa-circle-exclamation text-danger',
        'Unable to Load Company Rules & Policy Docs',
        'Please check your network connection, Google Sheets permissions, or click "Sync Policy Docs" to retry.'
    );

    if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert('Unable to load the "營運守則" (Policy Docs) spreadsheet. Please check your network connection or permissions and try again.', {
            title: 'Connection Failed',
            icon: 'fa-solid fa-circle-exclamation text-danger'
        });
    }
}

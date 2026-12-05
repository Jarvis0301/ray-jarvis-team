// ==========================================================================
// team/en/js/brd-rules.js
// Company Rules & Compliance Guide (Read-only sync with 02_培訓 -> 營運守則)
// ==========================================================================

const SPREADSHEET_ID = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEETS?.TRN)
    ? APP_CONFIG.SHEETS.TRN
    : '1IVRoZIIgK5WfJ47krpyyURbazlj-AxaEwADIlkbT-cc';

const SHEET_NAME = (typeof APP_CONFIG !== 'undefined' && APP_CONFIG.SHEET_NAMES?.TRN?.POLICY_DOCS)
    ? APP_CONFIG.SHEET_NAMES.TRN.POLICY_DOCS
    : '營運守則';

const GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(SHEET_NAME)}`;

const CATEGORY_CONFIG = {
    RULES: { text: 'Business Rules', badgeClass: 'badge-cat-rules', icon: 'fa-book-bookmark' },
    CLAUSE: { text: 'System Clauses', badgeClass: 'badge-cat-clause', icon: 'fa-file-lines' },
    NOTICE: { text: 'Official Notices', badgeClass: 'badge-cat-notice', icon: 'fa-bullhorn' },
    PENALTY: { text: 'Penalties', badgeClass: 'badge-cat-penalty', icon: 'fa-triangle-exclamation' }
};

const RANK_CONFIG = {
    MEM: { name: 'Member+ (All)', colorClass: 'text-light', borderClass: 'border-secondary' },
    MGR: { name: 'Manager+ (MGR)', colorClass: 'text-warning', borderClass: 'border-warning' },
    DIR: { name: 'Director+ (DIR)', colorClass: 'text-info', borderClass: 'border-info' },
    DIA: { name: 'Blue Diamond (DIA)', colorClass: 'text-danger', borderClass: 'border-danger' }
};

let allRulesData = [];
let rulesDataTable = null;
let selectedCategory = 'ALL';

window.addEventListener('AppReady', function () {
    bindRuleEvents();
    fetchPolicyDocs();
});

function bindRuleEvents() {
    $('#ruleCategoryTabs .nav-link').on('click', function () {
        $('#ruleCategoryTabs .nav-link').removeClass('active');
        $(this).addClass('active');

        selectedCategory = $(this).data('category') || 'ALL';
        applyFiltersAndRender();
    });

    $('#rules-search').on('input', function () {
        if (rulesDataTable) {
            rulesDataTable.search(this.value.trim()).draw();
        }
    });

    $('#btnRefreshRules').on('click', function () {
        fetchPolicyDocs();
    });

    $(document).on('click', '.btn-rule-detail', function () {
        const docId = $(this).data('doc-id');
        openRuleDetailDrawer(docId);
    });
}

function fetchPolicyDocs() {
    showLoadingState();

    $.ajax({
        url: GVIZ_URL,
        dataType: 'text',
        success: function (response) {
            try {
                const jsonMatch = response.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);/);
                if (!jsonMatch || !jsonMatch[1]) {
                    throw new Error('Invalid Google Sheets response format');
                }

                const payload = JSON.parse(jsonMatch[1]);
                const table = payload.table;
                if (!table || !Array.isArray(table.rows)) {
                    throw new Error('Missing table rows in response');
                }

                allRulesData = parseGvizTableRows(table);
                $('#rulesTotalCount').text(allRulesData.length);
                applyFiltersAndRender();
            } catch (err) {
                handleFetchError(err);
            }
        },
        error: function (xhr, status, err) {
            handleFetchError(err || status);
        }
    });
}

function parseGvizTableRows(table) {
    const colLabels = (table.cols || []).map(c => (c.label || '').trim());

    const getCell = (row, labelCandidates, fallbackIndex) => {
        for (const label of labelCandidates) {
            const idx = colLabels.indexOf(label);
            if (idx !== -1 && row.c && row.c[idx]) {
                return row.c[idx].f || row.c[idx].v || '';
            }
        }
        if (fallbackIndex !== undefined && row.c && row.c[fallbackIndex]) {
            return row.c[fallbackIndex].f || row.c[fallbackIndex].v || '';
        }
        return '';
    };

    const parsed = [];
    table.rows.forEach((row, index) => {
        if (!row || !row.c) return;

        const isActiveRaw = String(getCell(row, ['有效狀態', 'is_active'], 9)).trim().toUpperCase();
        if (isActiveRaw === 'FALSE' || isActiveRaw === '0') return;

        const docCode = String(getCell(row, ['公文編號', 'doc_code'], 1)).trim();
        const title = String(getCell(row, ['規章文件全銜', 'title'], 2)).trim();
        if (!docCode && !title) return;

        const docId = String(getCell(row, ['守則識別碼', 'doc_id'], 0)).trim() || `RULE-${index + 1}`;
        const version = String(getCell(row, ['版本編號', 'version'], 3)).trim() || 'v1.0';
        const category = normalizeCategory(getCell(row, ['規章類別', 'category'], 4));
        const fileUrl = String(getCell(row, ['PDF雲端連結', 'file_url'], 5)).trim();
        const fileSizeKb = parseInt(getCell(row, ['檔案大小KB', 'file_size_kb'], 6), 10) || 0;
        const effectiveDate = String(getCell(row, ['官方生效日期', 'effective_date'], 7)).trim().split(' ')[0] || '-';
        const minRank = String(getCell(row, ['最低查閱職級', 'min_required_rank'], 8)).trim().toUpperCase() || 'MEM';
        const updatedAt = String(getCell(row, ['最後更新時間', 'updated_at'], 12)).trim() || '-';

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
            updated_at: updatedAt
        });
    });

    return parsed;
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

function renderRulesTable(dataList) {
    $('#loading-spinner').addClass('d-none');
    $('#rules-empty-state').addClass('d-none');
    $('#rules-table-wrapper').removeClass('d-none');

    if (rulesDataTable) {
        rulesDataTable.destroy();
        rulesDataTable = null;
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
            : `<button type="button" class="btn btn-sm btn-outline-secondary" disabled title="No file link available">
                    <i class="fa-solid fa-link-slash"></i>
               </button>`;

        const rowHtml = `
            <tr>
                <td><span class="font-monospace fw-semibold text-info">${escapeHtml(item.doc_code)}</span></td>
                <td>${renderCategoryBadge(item.category)}</td>
                <td>
                    <div class="fw-semibold text-white">${escapeHtml(item.title)}</div>
                    <div class="d-flex align-items-center gap-2 mt-1">
                        <span class="badge bg-dark border border-secondary text-info">${escapeHtml(item.version)}</span>
                        ${sizeLabel}
                    </div>
                </td>
                <td>${renderRankBadge(item.min_required_rank)}</td>
                <td><small class="text-secondary"><i class="fa-regular fa-calendar me-1"></i>${escapeHtml(item.effective_date)}</small></td>
                <td class="text-center">
                    <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-light btn-rule-detail" data-doc-id="${escapeHtml(item.doc_id)}" title="View Details">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        ${fileLinkHtml}
                    </div>
                </td>
            </tr>
        `;
        $tbody.append(rowHtml);
    });

    rulesDataTable = $('#rulesDataTable').DataTable({
        responsive: true,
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

    const currentKeyword = $('#rules-search').val().trim();
    if (currentKeyword) {
        rulesDataTable.search(currentKeyword).draw();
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
                <span class="badge bg-dark border border-secondary text-info">${escapeHtml(doc.version)}</span>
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
            <button type="button" class="btn btn-outline-secondary" data-bs-dismiss="offcanvas">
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
    $('#loading-spinner').removeClass('d-none');
    $('#rules-table-wrapper').addClass('d-none');
    $('#rules-empty-state').addClass('d-none');
}

function showEmptyState(iconClass, title, description) {
    $('#loading-spinner').addClass('d-none');
    $('#rules-table-wrapper').addClass('d-none');
    $('#rules-empty-state')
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

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

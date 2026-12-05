// UVACO Public Edition (EN) - Company Awards Data Engine
window.addEventListener('AppReady', () => {
    const SHEET_ID = APP_CONFIG.SHEETS.TRN;
    const SHEET_NAME = APP_CONFIG.SHEET_NAMES.TRN.AWARDS || '榮譽獎項';
    const GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(SHEET_NAME)}`;

    let allAwards = [];
    let currentRegion = 'TW';
    let currentYear = 'ALL';
    let currentSubCat = 'ALL';
    let currentKeyword = '';

    const awardsGrid = document.getElementById('awards-grid');
    const yearSelect = document.getElementById('awardYearSelect');
    const searchInput = document.getElementById('award-search');
    const regionRadios = document.querySelectorAll('input[name="region"]');
    const subCatRadios = document.querySelectorAll('input[name="subCategory"]');

    const CAT_LABELS = {
        SNQ: 'SNQ Quality Mark',
        ITEX: "Int'l Invention Expo",
        ESG: 'ESG Sustainability',
        BRAND: 'Brand & Corporate'
    };

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getCellValue(cell) {
        if (!cell) return '';
        if (cell.v !== undefined && cell.v !== null) return String(cell.v).trim();
        if (cell.f !== undefined && cell.f !== null) return String(cell.f).trim();
        return '';
    }

    function formatGvizDate(cell) {
        if (!cell) return '';
        const rawV = cell.v !== undefined && cell.v !== null ? String(cell.v).trim() : '';
        const rawF = cell.f !== undefined && cell.f !== null ? String(cell.f).trim() : '';
        const source = rawV.startsWith('Date(') && rawF ? rawF : (rawF || rawV);

        const gvizMatch = source.match(/^Date\((\d+),(\d+),(\d+)(?:,.*)?\)$/);
        if (gvizMatch) {
            const y = gvizMatch[1];
            const m = String(parseInt(gvizMatch[2], 10) + 1).padStart(2, '0');
            const d = String(parseInt(gvizMatch[3], 10)).padStart(2, '0');
            return `${y}/${m}/${d}`;
        }

        const slashMatch = source.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
        if (slashMatch) {
            const y = slashMatch[1];
            const m = slashMatch[2].padStart(2, '0');
            const d = slashMatch[3].padStart(2, '0');
            return `${y}/${m}/${d}`;
        }

        return source.replace(/-/g, '/');
    }

    function detectSubCategory(item) {
        const desc = (item.desc || '').trim();
        if (/^\[?(企業|Corporate)\]?/i.test(desc)) return 'CORP';
        if (/^\[?(產品|Products?)\]?/i.test(desc)) return 'PROD';
        if (item.category === 'ESG' || item.category === 'BRAND') return 'CORP';
        return 'PROD';
    }

    function cleanDescription(desc) {
        return String(desc || '').replace(/^\[?(企業|產品|Corporate|Products?)\]\s*/i, '').trim();
    }

    function getMedalBadge(item) {
        const text = `${item.detail} ${item.title} ${item.desc}`.toLowerCase();
        if (text.includes('金') || text.includes('gold') || text.includes('第一') || text.includes('特優')) {
            return { cls: 'badge badge-yellow-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-medal', label: 'Gold / Honor' };
        }
        if (text.includes('銀') || text.includes('silver')) {
            return { cls: 'badge badge-gray-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-medal', label: 'Silver Award' };
        }
        if (text.includes('銅') || text.includes('bronze')) {
            return { cls: 'badge badge-orange-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-medal', label: 'Bronze Award' };
        }
        return { cls: 'badge badge-success-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-award', label: CAT_LABELS[item.category] || 'Quality Honor' };
    }

    function populateYearOptions() {
        if (!yearSelect) return;
        const yearsSet = new Set();
        allAwards.forEach((item) => {
            if (item.country === currentRegion || item.country === 'GLOBAL') {
                yearsSet.add(item.year);
            }
        });
        const sortedYears = Array.from(yearsSet).sort((a, b) => b - a);
        const prev = currentYear;
        yearSelect.innerHTML = '<option value="ALL">All Years</option>' +
            sortedYears.map((y) => `<option value="${y}">${y}</option>`).join('');
        if (prev !== 'ALL' && yearsSet.has(Number(prev))) {
            yearSelect.value = prev;
        } else {
            currentYear = 'ALL';
            yearSelect.value = 'ALL';
        }
    }

    async function fetchAwards() {
        try {
            const response = await fetch(GVIZ_URL);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const text = await response.text();
            const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*?)\);?\s*$/);
            if (!match) throw new Error('Failed to parse response');

            const jsonData = JSON.parse(match[1]);
            const rows = (jsonData.table && jsonData.table.rows) || [];

            allAwards = rows.map((row) => {
                const c = row.c || [];
                const activeStr = getCellValue(c[10]).toUpperCase();
                const isActive = activeStr === '' ? true : (activeStr === 'TRUE' || activeStr === '1' || activeStr === '是');

                return {
                    id: getCellValue(c[0]),
                    country: getCellValue(c[1]).toUpperCase() || 'TW',
                    detail: getCellValue(c[2]),
                    title: getCellValue(c[3]),
                    year: parseInt(getCellValue(c[4]), 10) || 0,
                    announcedDate: formatGvizDate(c[5]),
                    category: getCellValue(c[6]).toUpperCase() || 'BRAND',
                    badgeUrl: getCellValue(c[7]),
                    desc: getCellValue(c[8]),
                    order: parseInt(getCellValue(c[9]), 10) || 999,
                    isActive
                };
            }).filter((a) => a.isActive && a.year > 0 && (a.detail || a.title));

            populateYearOptions();
            renderAwards();
        } catch (err) {
            console.error('[en/team-awards] Load failed:', err);
            awardsGrid.innerHTML = `
                <div class="alert alert-danger bg-dark border-danger text-light text-center my-4">
                    <i class="fa-solid fa-triangle-exclamation me-2 text-danger"></i>
                    Unable to load company awards. Please refresh the page later.
                </div>
            `;
        }
    }

    function renderAwards() {
        const kw = currentKeyword.toLowerCase();

        const filtered = allAwards.filter((item) => {
            const matchRegion = item.country === currentRegion || item.country === 'GLOBAL';
            if (!matchRegion) return false;

            if (currentYear !== 'ALL' && String(item.year) !== String(currentYear)) return false;
            if (currentSubCat !== 'ALL' && detectSubCategory(item) !== currentSubCat) return false;

            if (!kw) return true;
            const hay = `${item.year} ${item.title} ${item.detail} ${item.desc} ${item.category}`.toLowerCase();
            return hay.includes(kw);
        });

        if (filtered.length === 0) {
            awardsGrid.innerHTML = `
                <div class="text-center py-5 text-secondary">
                    <i class="fa-solid fa-award fs-1 mb-3 text-success opacity-50"></i>
                    <p class="mb-0">No matching awards found. Try adjusting your filters or search keyword.</p>
                </div>
            `;
            return;
        }

        const grouped = {};
        filtered.forEach((item) => {
            if (!grouped[item.year]) grouped[item.year] = [];
            grouped[item.year].push(item);
        });

        const sortedYears = Object.keys(grouped).map(Number).sort((a, b) => b - a);

        const html = sortedYears.map((year) => {
            const items = grouped[year].sort((a, b) => a.order - b.order);
            const cardsHtml = items.map((item) => {
                const badge = getMedalBadge(item);
                const cleanDesc = cleanDescription(item.desc);
                const catLabel = CAT_LABELS[item.category] || item.category;

                return `
                    <div class="col-12 col-md-6 col-lg-4">
                        <article class="award-card">
                            <div class="award-card-top">
                                <div class="d-flex flex-wrap gap-1 align-items-center">
                                    <span class="${badge.cls}">
                                        <i class="fa-solid ${badge.icon}"></i>${escapeHtml(badge.label)}
                                    </span>
                                    <span class="badge badge-secondary-subtle">${escapeHtml(catLabel)}</span>
                                </div>
                                ${item.badgeUrl ? `<img src="${escapeHtml(item.badgeUrl)}" alt="${escapeHtml(item.detail)}" class="award-thumb" loading="lazy">` : ''}
                            </div>
                            <h3 class="award-title">${escapeHtml(item.detail || item.title)}</h3>
                            ${item.title && item.detail ? `<div class="small text-secondary mb-2"><i class="fa-solid fa-building-columns me-1"></i>${escapeHtml(item.title)}</div>` : ''}
                            <p class="award-detail mb-0">${escapeHtml(cleanDesc || 'Recognized by domestic and international institutions for quality and innovation.')}</p>
                            <div class="award-footer-meta">
                                <span>${item.announcedDate ? escapeHtml(item.announcedDate) : `${item.year}`}</span>
                            </div>
                        </article>
                    </div>
                `;
            }).join('');

            return `
                <section class="year-section">
                    <div class="year-header">
                        <span class="badge badge-outline-primary rounded-pill px-3 py-1 fs-5 fw-bold">${year}</span>
                        <span class="year-count">${items.length} Honors</span>
                    </div>
                    <div class="row g-3">${cardsHtml}</div>
                </section>
            `;
        }).join('');

        awardsGrid.innerHTML = html;
    }

    regionRadios.forEach((radio) => {
        radio.addEventListener('change', (e) => {
            currentRegion = e.target.value;
            populateYearOptions();
            renderAwards();
        });
    });

    if (yearSelect) {
        yearSelect.addEventListener('change', (e) => {
            currentYear = e.target.value;
            renderAwards();
        });
    }

    subCatRadios.forEach((radio) => {
        radio.addEventListener('change', (e) => {
            currentSubCat = e.target.value;
            renderAwards();
        });
    });

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            currentKeyword = e.target.value.trim();
            renderAwards();
        });
    }

    fetchAwards();
});

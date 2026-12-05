// UVACO Public Edition (EN) - Company Milestones Data Engine
window.addEventListener('AppReady', () => {
    const SHEET_ID = APP_CONFIG.SHEETS.TRN;
    const SHEET_NAME = APP_CONFIG.SHEET_NAMES.TRN.MILESTONES || '公司大事記';
    const GVIZ_URL = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(SHEET_NAME)}`;

    let allMilestones = [];
    let currentRegion = 'TW';
    let currentYear = 'ALL';
    let currentKeyword = '';

    const timelineWrapper = document.getElementById('timeline-wrapper');
    const yearFilterSelect = document.getElementById('yearFilterSelect');
    const searchInput = document.getElementById('timeline-search');
    const regionRadios = document.querySelectorAll('input[name="region"]');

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

    function isPerformanceMilestone(item) {
        const tag = (item.tag || '').toLowerCase();
        const title = (item.title || '').toLowerCase();
        return tag.includes('業績') || tag.includes('突破') || tag.includes('performance') ||
               tag.includes('sales') || tag.includes('revenue') || title.includes('業績');
    }

    function populateYearOptions() {
        if (!yearFilterSelect) return;
        const yearsSet = new Set();
        allMilestones.forEach((item) => {
            if (item.country === currentRegion || item.country === 'GLOBAL') {
                yearsSet.add(item.year);
            }
        });
        const sortedYears = Array.from(yearsSet).sort((a, b) => b - a);
        const prev = currentYear;
        yearFilterSelect.innerHTML = '<option value="ALL">All Years</option>' +
            sortedYears.map((y) => `<option value="${y}">${y}</option>`).join('');
        if (prev !== 'ALL' && yearsSet.has(Number(prev))) {
            yearFilterSelect.value = prev;
        } else {
            currentYear = 'ALL';
            yearFilterSelect.value = 'ALL';
        }
    }

    async function fetchMilestones() {
        try {
            const response = await fetch(GVIZ_URL);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const text = await response.text();
            const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*?)\);?\s*$/);
            if (!match) throw new Error('Failed to parse response');

            const jsonData = JSON.parse(match[1]);
            const rows = (jsonData.table && jsonData.table.rows) || [];

            allMilestones = rows.map((row) => {
                const c = row.c || [];
                const activeStr = getCellValue(c[9]).toUpperCase();
                const isActive = activeStr === '' ? true : (activeStr === 'TRUE' || activeStr === '1' || activeStr === '是');

                return {
                    id: getCellValue(c[0]),
                    country: getCellValue(c[1]).toUpperCase() || 'TW',
                    year: parseInt(getCellValue(c[2]), 10) || 0,
                    exactDate: formatGvizDate(c[3]),
                    title: getCellValue(c[4]),
                    content: getCellValue(c[5]),
                    photo: getCellValue(c[6]),
                    tag: getCellValue(c[7]),
                    order: parseInt(getCellValue(c[8]), 10) || 999,
                    isActive
                };
            }).filter((m) => m.isActive && m.year > 0 && (m.title || m.content));

            populateYearOptions();
            renderTimeline();
        } catch (err) {
            console.error('[en/team-milestones] Load failed:', err);
            timelineWrapper.innerHTML = `
                <div class="alert alert-danger bg-dark border-danger text-light text-center my-4">
                    <i class="fa-solid fa-triangle-exclamation me-2 text-danger"></i>
                    Unable to load company milestones. Please refresh the page later.
                </div>
            `;
        }
    }

    function renderTimeline() {
        const kw = currentKeyword.toLowerCase();
        const filtered = allMilestones.filter((item) => {
            const matchRegion = item.country === currentRegion || item.country === 'GLOBAL';
            if (!matchRegion) return false;
            if (currentYear !== 'ALL' && String(item.year) !== String(currentYear)) return false;
            if (!kw) return true;
            const hay = `${item.year} ${item.exactDate} ${item.title} ${item.content} ${item.tag}`.toLowerCase();
            return hay.includes(kw);
        });

        if (filtered.length === 0) {
            timelineWrapper.innerHTML = `
                <div class="text-center py-5 text-secondary">
                    <i class="fa-regular fa-calendar-xmark fs-1 mb-3 text-success opacity-50"></i>
                    <p class="mb-0">No matching milestones found. Try adjusting your keyword or region.</p>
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
            const items = grouped[year].sort((a, b) => {
                if (a.order !== b.order) return a.order - b.order;
                return (b.exactDate || '').localeCompare(a.exactDate || '');
            });

            const cardsHtml = items.map((item) => {
                const isPerf = isPerformanceMilestone(item);
                const dotClass = isPerf ? 'timeline-dot performance-dot' : 'timeline-dot';
                const cardClass = isPerf ? 'timeline-content-card green-card performance-card' : 'timeline-content-card green-card';
                const dateLabel = item.exactDate || `${item.year}`;
                const hasPhoto = Boolean(item.photo);

                return `
                    <div class="timeline-item">
                        <div class="${dotClass}"></div>
                        <div class="${cardClass}">
                            <div class="card-meta-row">
                                <span class="milestone-date-pill">
                                    <i class="fa-regular fa-calendar me-1"></i>${escapeHtml(dateLabel)}
                                </span>
                                ${item.tag ? `<span class="milestone-tag-pill"><i class="fa-solid fa-star"></i>${escapeHtml(item.tag)}</span>` : ''}
                                ${item.country === 'GLOBAL' ? `<span class="badge badge-success-subtle rounded-pill">GLOBAL</span>` : ''}
                            </div>
                            ${item.title ? `<h3 class="milestone-title">${escapeHtml(item.title)}</h3>` : ''}
                            <div class="card-body-wrapper ${hasPhoto ? 'has-image' : ''}">
                                ${hasPhoto ? `
                                    <div class="event-photo-container">
                                        <img src="${escapeHtml(item.photo)}" alt="${escapeHtml(item.title || dateLabel)}" class="event-photo" loading="lazy">
                                    </div>
                                ` : ''}
                                <div class="event-text">${escapeHtml(item.content).replace(/\n/g, '<br>')}</div>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            return `
                <section class="year-group" id="year-${year}">
                    <div class="year-sticky-header">
                        <i class="fa-solid fa-flag"></i>
                        <span>${year}</span>
                        <span class="badge badge-success-subtle rounded-pill">${items.length} Milestones</span>
                    </div>
                    <div class="timeline-items">${cardsHtml}</div>
                </section>
            `;
        }).join('');

        timelineWrapper.innerHTML = html;
    }

    regionRadios.forEach((radio) => {
        radio.addEventListener('change', (e) => {
            currentRegion = e.target.value;
            populateYearOptions();
            renderTimeline();
        });
    });

    if (yearFilterSelect) {
        yearFilterSelect.addEventListener('change', (e) => {
            currentYear = e.target.value;
            renderTimeline();
        });
    }

    if (searchInput) {
        searchInput.addEventListener('input', (e) => {
            currentKeyword = e.target.value.trim();
            renderTimeline();
        });
    }

    fetchMilestones();
});

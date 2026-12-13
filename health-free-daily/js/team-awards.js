// UVACO 公開版 - 公司榮譽獎章資料引擎與互動腳本
// ==========================================================================
// 3. 生命週期與初始化 (Lifecycle & Init)
// ==========================================================================
window.addEventListener('AppReady', () => {
    const SHEET_ID = APP_CONFIG.SHEETS.RES;
    const SHEET_NAME = APP_CONFIG.SHEET_NAMES.RES.AWARDS || '榮譽獎項';

    let allAwards = [];
    let currentRegion = 'TW';
    let currentYear = 'ALL';
    let currentSubCat = 'ALL';
    let currentKeyword = '';

    const awardsGrid = document.getElementById('awardsGrid');
    const yearSelect = document.getElementById('awardYearSelect');
    const searchInput = document.getElementById('awardSearch');
    const regionRadios = document.querySelectorAll('input[name="region"]');
    const subCatRadios = document.querySelectorAll('input[name="subCategory"]');

    const CAT_LABELS = {
        SNQ: 'SNQ 國家品質標章',
        ITEX: '國際發明展',
        ESG: 'ESG 永續認證',
        BRAND: '品牌／企業大獎'
    };

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function getCellValue(row, idx) {
        if (!Array.isArray(row)) return '';
        const val = String(row[idx] ?? '').trim();
        return val.toUpperCase() === 'NULL' ? '' : val;
    }

    function formatSheetDate(rawStr) {
        const source = String(rawStr || '').trim();
        if (!source) return '';

        const slashMatch = source.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
        if (slashMatch) {
            const y = slashMatch[1];
            const m = slashMatch[2].padStart(2, '0');
            const d = slashMatch[3].padStart(2, '0');
            return `${y}/${m}/${d}`;
        }

        return source.replace(/-/g, '/');
    }

    function updateSubCatLabels() {
        const isMY = currentRegion === 'MY';
        const allEl = document.getElementById('labelSubAll');
        const corpEl = document.getElementById('labelSubCorp');
        const prodEl = document.getElementById('labelSubProd');
        if (allEl) allEl.textContent = isMY ? 'All' : '全部';
        if (corpEl) corpEl.textContent = isMY ? 'Corporate' : '企業榮譽';
        if (prodEl) prodEl.textContent = isMY ? 'Products' : '產品獎項';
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
            return { cls: 'badge badge-yellow-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-medal', label: '金獎／殊榮' };
        }
        if (text.includes('銀') || text.includes('silver')) {
            return { cls: 'badge badge-gray-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-medal', label: '銀獎肯定' };
        }
        if (text.includes('銅') || text.includes('bronze')) {
            return { cls: 'badge badge-orange-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-medal', label: '銅獎肯定' };
        }
        return { cls: 'badge badge-success-subtle rounded-pill d-inline-flex align-items-center gap-1', icon: 'fa-award', label: CAT_LABELS[item.category] || '榮譽認證' };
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
        yearSelect.innerHTML = '<option value="ALL">全部年份</option>' +
            sortedYears.map((y) => `<option value="${y}">${y} 年</option>`).join('');
        if (prev !== 'ALL' && yearsSet.has(Number(prev))) {
            yearSelect.value = prev;
        } else {
            currentYear = 'ALL';
            yearSelect.value = 'ALL';
        }
    }

    async function fetchAwards() {
        try {
            const rows = await fetchGoogleSheetCsv(SHEET_ID, SHEET_NAME);

            allAwards = rows.map((row) => {
                const activeStr = getCellValue(row, 10).toUpperCase();
                const isActive = activeStr === '' ? true : (activeStr === 'Y' || activeStr === 'TRUE' || activeStr === '1' || activeStr === '是');

                return {
                    id: getCellValue(row, 0),
                    country: getCellValue(row, 1).toUpperCase() || 'TW',
                    detail: getCellValue(row, 2),
                    title: getCellValue(row, 3),
                    year: parseInt(getCellValue(row, 4), 10) || 0,
                    announcedDate: formatSheetDate(getCellValue(row, 5)),
                    category: getCellValue(row, 6).toUpperCase() || 'BRAND',
                    badgeUrl: getCellValue(row, 7),
                    desc: getCellValue(row, 8),
                    order: parseInt(getCellValue(row, 9), 10) || 999,
                    isActive
                };
            }).filter((a) => a.isActive && a.year > 0 && (a.detail || a.title));

            populateYearOptions();
            renderAwards();
        } catch (err) {
            console.error('[team-awards] 載入失敗:', err);
            awardsGrid.innerHTML = `
                <div class="alert alert-danger bg-dark border-danger text-light text-center my-4">
                    <i class="fa-solid fa-triangle-exclamation me-2 text-danger"></i>
                    無法載入公司榮譽獎章資料，請稍後重新整理頁面。
                </div>
            `;
        }
    }

    function renderAwards() {
        updateSubCatLabels();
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
                    <p class="mb-0">找不到符合條件的榮譽獎項，請嘗試調整篩選條件或關鍵字。</p>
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
                            <p class="award-detail mb-0">${escapeHtml(cleanDesc || '榮獲國內外專業機構品質與創新肯定。')}</p>
                            <div class="award-footer-meta">
                                <span>${item.announcedDate ? escapeHtml(item.announcedDate) : `${item.year} 年度`}</span>
                            </div>
                        </article>
                    </div>
                `;
            }).join('');

            return `
                <section class="year-section">
                    <div class="year-header">
                        <span class="badge badge-outline-primary rounded-pill px-3 py-1 fs-5 fw-bold">${year}</span>
                        <span class="year-count">共 ${items.length} 項榮譽肯定</span>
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

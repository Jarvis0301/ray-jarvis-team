// ==========================================
// 1. Google Sheets Config & Core Adapter
// ==========================================
const SPREADSHEET_ID = {
    PRD: APP_CONFIG.SHEETS.PRD
};

const SHEET_NAMES = {
    PRODUCTS: APP_CONFIG.SHEET_NAMES.PRD.PRODUCTS,
    DETAILS: APP_CONFIG.SHEET_NAMES.PRD.DETAILS,
    CATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.CATEGORIES,
    SUBCATEGORIES: APP_CONFIG.SHEET_NAMES.PRD.SUBCATEGORIES,
    TYPES: APP_CONFIG.SHEET_NAMES.PRD.TYPES,
    COPYWRITING: APP_CONFIG.SHEET_NAMES.PRD.COPYWRITINGS,
    FAQ: APP_CONFIG.SHEET_NAMES.PRD.FAQS
};

function getUrlParams() {
    const params = new URLSearchParams(window.location.search);
    return {
        productCode: params.get('code') || params.get('id') || '',
        region: (params.get('region') || 'TW').toUpperCase()
    };
}

function parseImageUrl(url) {
    if (!url) return '';
    const fileIdMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/) || url.match(/id=([a-zA-Z0-9_-]+)/);
    if (fileIdMatch && fileIdMatch[1]) {
        return `https://lh3.googleusercontent.com/d/${fileIdMatch[1]}`;
    }
    return url;
}

function closeOrReturn() {
    const params = new URLSearchParams(window.location.search);
    const returnUrl = params.get('return');
    if (window.history.length > 1) {
        window.history.back();
    } else if (returnUrl) {
        window.location.href = returnUrl;
    } else {
        window.location.href = './prd-products.html';
    }
}

function getLaunchStatusBadgeEn(statusCode) {
    switch (statusCode) {
        case 'ACTIVE':
            return '<span class="badge badge-success"><i class="fa-solid fa-circle-check me-1"></i>On Sale</span>';
        case 'COMING_SOON':
            return '<span class="badge badge-warning"><i class="fa-solid fa-clock me-1"></i>Coming Soon</span>';
        case 'DISCONTINUED':
            return '<span class="badge badge-danger"><i class="fa-solid fa-ban me-1"></i>Discontinued</span>';
        default:
            return '<span class="badge badge-gray"><i class="fa-solid fa-question me-1"></i>N/A</span>';
    }
}

// ==========================================
// 2. Page Lifecycle Initialization
// ==========================================
window.addEventListener('AppReady', async () => {
    const { productCode, region } = getUrlParams();

    if (!productCode) {
        AppDialog.alert("Product code is missing. Returning to the product catalog.", {
            title: "Invalid Parameter",
            icon: "fa-solid fa-circle-exclamation text-warning",
            onConfirm: () => closeOrReturn()
        });
        return;
    }

    await loadProductDetail(productCode, region);
});

// ==========================================
// 3. Load & Join Product Details
// ==========================================
async function loadProductDetail(productCode, region) {
    AppLoading.show('<i class="fa-solid fa-cloud-arrow-down text-primary me-1"></i>Loading cloud database...', 'Loading...');

    try {
        const targetCodeUpper = productCode.toUpperCase().trim();
        const targetBaseCode = targetCodeUpper.replace(/^(TW|MY)/, '');

        const [productsData, detailsData, mainCatsData, subsData, typesData, copywritingData, faqData] = await Promise.all([
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.PRODUCTS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.DETAILS),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.CATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.SUBCATEGORIES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.TYPES),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.COPYWRITING),
            fetchGoogleSheetCsv(SPREADSHEET_ID.PRD, SHEET_NAMES.FAQ)
        ]);

        const targetProductRow = (productsData || []).find(r => {
            const code = getVal(r, 0).toUpperCase().trim();
            const base = getVal(r, 2).toUpperCase().trim();
            const regionCode = getVal(r, 1).toUpperCase().trim();
            return (code === targetCodeUpper || base === targetBaseCode) && regionCode === region;
        });

        if (!targetProductRow) {
            throw new Error(`Product [${productCode}] was not found.`);
        }

        const launchDate = getVal(targetProductRow, 24);
        const delistDate = getVal(targetProductRow, 25);
        const marketStatus = getMarketStatus(launchDate, delistDate);

        const product = {
            product_code: getVal(targetProductRow, 0),
            region_code: getVal(targetProductRow, 1, region),
            base_code: getVal(targetProductRow, 2),
            name: getVal(targetProductRow, 3),
            short_name: getVal(targetProductRow, 4),
            short_summary: getVal(targetProductRow, 5),
            category_code: getVal(targetProductRow, 6),
            subcategory_code: getVal(targetProductRow, 7),
            type_code: getVal(targetProductRow, 8),
            package_spec: getVal(targetProductRow, 9),
            product_weight: getVal(targetProductRow, 11),
            price: parseFloat(getVal(targetProductRow, 16, '0')) || 0,
            currency: getVal(targetProductRow, 17, region === 'MY' ? 'MYR' : 'TWD'),
            sv_point: parseFloat(getVal(targetProductRow, 18, '0')) || 0,
            primary_image_url: parseImageUrl(getVal(targetProductRow, 19)),
            is_featured: ['TRUE', 'Y', '1'].includes(getVal(targetProductRow, 20, 'FALSE').toUpperCase()),
            launch_date: launchDate,
            delist_date: delistDate,
            is_on_market: marketStatus.isOnMarket,
            market_status: marketStatus
        };

        const matchedDetailRow = (detailsData || []).find(r => {
            const id = getVal(r, 0).toUpperCase().trim();
            return id === product.product_code.toUpperCase().trim() || id === product.base_code.toUpperCase().trim() || id === targetCodeUpper;
        }) || [];

        const detail = {
            hd_image_url: parseImageUrl(getVal(matchedDetailRow, 1)),
            certifications: getVal(matchedDetailRow, 2),
            detailed_description: getVal(matchedDetailRow, 3, product.short_summary),
            usage_scenarios: getVal(matchedDetailRow, 4),
            phrase_tags: getVal(matchedDetailRow, 5),
            features_and_functions: getVal(matchedDetailRow, 6),
            ingredients: getVal(matchedDetailRow, 7),
            official_site_url: getVal(matchedDetailRow, 8)
        };

        const subCatRow = (subsData || []).find(r => getVal(r, 0) === product.subcategory_code);
        const typeRow = (typesData || []).find(r => getVal(r, 0) === product.type_code);

        const subInfo = {
            name: subCatRow ? (getVal(subCatRow, 3) || getVal(subCatRow, 2)) : (product.subcategory_code || 'General Series'),
            icon: subCatRow ? getVal(subCatRow, 4, 'fa-solid fa-tag') : 'fa-solid fa-tag',
            color: subCatRow ? getVal(subCatRow, 5, '#52b788') : '#52b788',
            bg: subCatRow ? getVal(subCatRow, 6, 'rgba(10, 25, 19, 0.88)') : 'rgba(10, 25, 19, 0.88)'
        };

        const typeInfo = {
            name: typeRow ? (getVal(typeRow, 2) || getVal(typeRow, 1)) : (product.type_code || 'General Type'),
            icon: typeRow ? getVal(typeRow, 3, 'fa-solid fa-box') : 'fa-solid fa-box',
            color: typeRow ? getVal(typeRow, 4, '#34d399') : '#34d399',
            bg: typeRow ? getVal(typeRow, 5, 'rgba(10, 25, 19, 0.88)') : 'rgba(10, 25, 19, 0.88)'
        };

        const relatedCopywriting = (copywritingData || [])
            .filter(r => {
                const pid = getVal(r, 1).toUpperCase().trim();
                const isActive = getVal(r, 8, 'Y').toUpperCase().trim();
                return (pid === product.product_code.toUpperCase().trim() || pid === product.base_code.toUpperCase().trim()) && isActive !== 'N';
            })
            .map(r => ({
                id: getVal(r, 0),
                title: getVal(r, 2),
                content: getVal(r, 3),
                image_url: parseImageUrl(getVal(r, 4)),
                copy_type: getVal(r, 5, 'General Copy')
            }));

        const relatedFAQ = (faqData || [])
            .filter(r => {
                const pid = getVal(r, 1).toUpperCase().trim();
                const isActive = getVal(r, 5, 'Y').toUpperCase().trim();
                return (pid === product.product_code.toUpperCase().trim() || pid === product.base_code.toUpperCase().trim()) && isActive !== 'N';
            })
            .map(r => ({
                id: getVal(r, 0),
                question: getVal(r, 2),
                answer: getVal(r, 3)
            }));

        renderDetailPage({ product, detail, subInfo, typeInfo, relatedCopywriting, relatedFAQ });
        $('#productContainer').removeClass('d-none');
    } catch (err) {
        console.error("Failed to load product details:", err);
        AppDialog.alert(err.message || "Unable to load product details. Please check your network connection.", {
            title: "Load Failed",
            icon: "fa-solid fa-circle-exclamation text-danger",
            onConfirm: () => closeOrReturn()
        });
    } finally {
        AppLoading.hide();
    }
}

function getMarketStatus(launchDate, delistDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTs = today.getTime();

    const lTs = AppDate.toTimestamp(launchDate);
    const dTs = AppDate.toTimestamp(delistDate);

    if (lTs > 0 && lTs > todayTs) return { isOnMarket: false, code: 'COMING_SOON', label: 'Coming Soon' };
    if (dTs > 0 && dTs <= todayTs) return { isOnMarket: false, code: 'DISCONTINUED', label: 'Discontinued' };
    return { isOnMarket: true, code: 'ACTIVE', label: 'On Sale' };
}

// ==========================================
// 4. Detail Page Renderer
// ==========================================
function renderDetailPage({ product, detail, subInfo, typeInfo, relatedCopywriting, relatedFAQ }) {
    const primaryImg = product.primary_image_url;
    const hdImg = detail.hd_image_url;
    const targetImgSrc = hdImg || primaryImg || '';

    const $productImg = $('#productImg');
    $productImg.css('opacity', '1').show();

    if (targetImgSrc) {
        $productImg.off('error').on('error', function () {
            if (hdImg && this.src === hdImg && primaryImg && hdImg !== primaryImg) {
                this.src = primaryImg;
            } else {
                $(this).hide();
                $('#productImgWrapper').html(`
                    <div class="d-flex flex-column align-items-center justify-content-center py-5 text-muted" style="min-height: 320px;">
                        <i class="fa-solid fa-box-open fa-3x mb-2 opacity-50"></i>
                        <span class="small">No product image available</span>
                    </div>
                `);
            }
        });
        $productImg.attr('src', targetImgSrc).attr('alt', product.name);
    } else {
        $productImg.hide();
        $('#productImgWrapper').html(`
            <div class="d-flex flex-column align-items-center justify-content-center py-5 text-muted" style="min-height: 320px;">
                <i class="fa-solid fa-box-open fa-3x mb-2 opacity-50"></i>
                <span class="small">No product image available</span>
            </div>
        `);
    }

    $('#productTitle').text(product.name);
    $('#productShortName').text(product.short_name ? `(${product.short_name})` : '');

    $('#productTypeBadge').html(`
        ${UIBadges.product.subcategory(subInfo, 'en')}
        ${UIBadges.product.type(typeInfo, 'en')}
    `);

    if (detail.phrase_tags) {
        const tagsHtml = detail.phrase_tags
            .split(/[,，、;；#＃\n]+/)
            .map(tag => tag.trim())
            .filter(Boolean)
            .map(tag => `<span class="badge badge-info me-1">${tag}</span>`)
            .join('');
        if (tagsHtml) {
            $('#phraseTagsContainer').html(tagsHtml).removeClass('d-none');
        } else {
            $('#phraseTagsContainer').addClass('d-none');
        }
    } else {
        $('#phraseTagsContainer').addClass('d-none');
    }

    const specsHtml = [];
    const currencyPrefix = product.currency === 'MYR' ? 'RM ' : 'NT$ ';

    const priceHtml = (product.price !== undefined && product.price !== null && product.price !== '')
        ? `<div>
                <span class="text-muted small d-block">Retail Price</span>
                <span class="text-price-unit fs-4 fw-bold">${currencyPrefix}${Number(product.price).toLocaleString()}</span>
           </div>`
        : '';

    const svHtml = (product.sv_point !== undefined && product.sv_point !== null && product.sv_point !== '')
        ? `<div>
                <span class="text-muted small d-block">Global SV</span>
                <span class="text-sv-unit fs-4 fw-bold">${Number(product.sv_point).toLocaleString()} SV</span>
           </div>`
        : '';

    const statusBadgesHtml = `
        <div class="d-flex flex-wrap gap-1 align-items-center">
            ${getLaunchStatusBadgeEn(product.market_status.code)}
            ${product.is_featured ? UIBadges.product.featured(true, 'en') : ''}
        </div>
    `;

    specsHtml.push(`
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-3 pb-3 mb-3 border-bottom border-secondary border-opacity-25">
            <div class="d-flex flex-wrap align-items-center gap-4">
                ${priceHtml}
                ${svHtml}
            </div>
            ${statusBadgesHtml}
        </div>
    `);

    const compactSpecs = [];
    if (product.package_spec) {
        compactSpecs.push({
            icon: 'fa-solid fa-box text-success',
            label: 'Package Spec',
            value: product.package_spec
        });
    }
    if (product.product_code) {
        compactSpecs.push({
            icon: 'fa-solid fa-barcode text-secondary',
            label: 'Product Code',
            value: product.product_code,
            valueClass: 'text-key'
        });
    }
    if (product.launch_date) {
        compactSpecs.push({
            icon: 'fa-solid fa-calendar-day text-primary',
            label: 'Launch Date',
            value: AppDate.toDisplay(product.launch_date)
        });
    }
    if (product.product_weight) {
        const weightStr = String(product.product_weight).trim();
        const formattedWeight = /[a-zA-Z]$/.test(weightStr) ? weightStr : `${weightStr} g`;
        compactSpecs.push({
            icon: 'fa-solid fa-weight-scale text-secondary',
            label: 'Net Weight',
            value: formattedWeight
        });
    }
    if (product.delist_date) {
        compactSpecs.push({
            icon: 'fa-solid fa-calendar-xmark text-danger',
            label: 'Discontinued Date',
            value: AppDate.toDisplay(product.delist_date),
            valueClass: 'text-danger'
        });
    }

    if (compactSpecs.length > 0) {
        const gridItems = compactSpecs.map(spec => `
            <div class="col-6 col-md-4">
                <div class="spec-chip px-3 py-2 h-100">
                    <div class="small text-muted mb-1">
                        <i class="${spec.icon} me-1"></i>${spec.label}
                    </div>
                    <div class="small fw-semibold ${spec.valueClass || 'text-light'}">${spec.value}</div>
                </div>
            </div>
        `).join('');
        specsHtml.push(`<div class="row g-2 mb-3">${gridItems}</div>`);
    }

    if (detail.certifications) {
        const certBadges = detail.certifications.split(/[,，、]+/)
            .map(c => c.trim())
            .filter(Boolean)
            .map(c => `<span class="badge badge-info me-1 mb-1">${c}</span>`)
            .join('');

        if (certBadges) {
            specsHtml.push(`
                <div class="d-flex flex-wrap align-items-center gap-1">
                    <span class="small text-muted me-1"><i class="fa-solid fa-certificate text-danger me-1"></i>Certifications:</span>
                    ${certBadges}
                </div>
            `);
        }
    }

    $('.specs-list').html(specsHtml.join(''));

    if (detail.official_site_url) {
        $('#officialBtn').attr('href', detail.official_site_url).removeClass('d-none');
    } else {
        $('#officialBtn').addClass('d-none');
    }

    $('#detailedDescription').html(detail.detailed_description || '<p class="text-muted">No detailed description available.</p>');
    $('#featuresFunctions').html(detail.features_and_functions || '<p class="text-muted">No features & benefits listed.</p>');
    $('#ingredients').html(detail.ingredients || '<p class="text-muted">Please refer to the product packaging label.</p>');
    $('#usageScenarios').html(detail.usage_scenarios || '<p class="text-muted">Please follow the usage instructions on the package or consult a specialist.</p>');

    if (relatedCopywriting && relatedCopywriting.length > 0) {
        let tabsHtml = '';
        let contentHtml = '';

        relatedCopywriting.forEach((c, idx) => {
            const isActive = idx === 0 ? 'active' : '';
            const tabId = `copyTab_${idx}`;
            tabsHtml += `
                <li class="nav-item" role="presentation">
                    <button class="nav-link ${isActive} btn-sm py-1 px-3 me-2" id="${tabId}-tab" data-bs-toggle="pill" data-bs-target="#${tabId}" type="button">
                        <i class="fa-solid fa-bullhorn me-1"></i>${c.copy_type || c.title}
                    </button>
                </li>
            `;
            contentHtml += `
                <div class="tab-pane fade ${idx === 0 ? 'show active' : ''}" id="${tabId}">
                    <h6 class="fw-bold text-warning mb-2">${c.title}</h6>
                    <div class="text-light-subtle small lh-lg" style="white-space: pre-wrap;">${c.content}</div>
                </div>
            `;
        });

        $('#copywritingTabs').html(tabsHtml);
        $('#copywritingTabContent').html(contentHtml);
        $('#copywritingContainer').removeClass('d-none');
    } else {
        $('#copywritingContainer').addClass('d-none');
    }

    if (relatedFAQ && relatedFAQ.length > 0) {
        let faqHtml = '';
        relatedFAQ.forEach((f, idx) => {
            const collapseId = `faqCollapse_${idx}`;
            faqHtml += `
                <div class="accordion-item bg-dark border border-secondary border-opacity-50 mb-2 rounded overflow-hidden">
                    <h2 class="accordion-header">
                        <button class="accordion-button collapsed bg-dark text-light small py-2" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}">
                            <i class="fa-solid fa-circle-question text-info me-1"></i>${f.question}
                        </button>
                    </h2>
                    <div id="${collapseId}" class="accordion-collapse collapse" data-bs-parent="#faqAccordion">
                        <div class="accordion-body small text-white lh-base">
                            ${f.answer}
                        </div>
                    </div>
                </div>
            `;
        });
        $('#faqAccordion').html(faqHtml);
        $('#faqContainer').removeClass('d-none');
    } else {
        $('#faqContainer').addClass('d-none');
    }
}

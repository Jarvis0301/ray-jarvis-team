class UI {
    static #themeObserver = null;

    static initTheme(options = {}) {
        const { defaultTheme = "dark-green" } = options;
        let selectedTheme = defaultTheme;
        const isInIframe = window.self !== window.top;

        if (isInIframe) {
            try {
                const parentTheme = window.parent.document.documentElement.getAttribute("data-bs-theme");
                if (parentTheme) selectedTheme = parentTheme;
            } catch (e) {
                console.warn("[UI] 無法直接讀取父頁面 DOM，改用 URL 邏輯判斷。");
            }
        }

        if (!isInIframe || !selectedTheme) {
            const pathname = window.location.pathname;
            const urlParams = new URLSearchParams(window.location.search);
            const paramTheme = urlParams.get("theme");

            if (paramTheme) {
                selectedTheme = paramTheme;
            } else if (pathname.includes("/team/")) {
                selectedTheme = "dark-blue";
            } else if (pathname.includes("/hub/")) {
                selectedTheme = "dark-purple";
            } else if (pathname.includes("/health/")) {
                selectedTheme = "dark-green";
            }
        }

        this.setTheme(selectedTheme);
        if (isInIframe) this.#observeParentTheme();
        return selectedTheme;
    }

    static setTheme(themeName) {
        if (themeName) {
            document.documentElement.setAttribute("data-bs-theme", themeName);
        }
    }

    static #observeParentTheme() {
        try {
            if (this.#themeObserver) this.#themeObserver.disconnect();
            this.#themeObserver = new MutationObserver(() => {
                const newParentTheme = window.parent.document.documentElement.getAttribute("data-bs-theme");
                if (newParentTheme) this.setTheme(newParentTheme);
            });
            this.#themeObserver.observe(window.parent.document.documentElement, {
                attributes: true,
                attributeFilter: ["data-bs-theme"],
            });
        } catch (e) {}
    }

    static _filterPillSelectors = new Map();
    static _filterPillResizeBound = false;

    static equalizeWidths(selector, extraPadding = 10) {
        const $targets = (typeof selector === 'string') ? $(selector) : selector;
        if (!$targets || !$targets.length) return;

        $targets.css('width', '');
        let maxWidth = 0;
        $targets.each(function () {
            const width = $(this).outerWidth();
            if (width > maxWidth) maxWidth = width;
        });

        if (maxWidth > 0) {
            $targets.css('width', (maxWidth + extraPadding) + 'px');
        }
    }

    /**
     * 專案標準篩選按鈕寬度同步：
     * 桌機版 (>= breakpoint) 依該群組最寬按鈕等寬對齊；手機版清除行內寬度交由 .filter-pill-group RWD 滿寬處理
     */
    static syncFilterPillWidths(selector, breakpoint = 768, extraPadding = 10) {
        if (!selector) return;
        this._filterPillSelectors.set(selector, { breakpoint, extraPadding });

        const apply = (sel, bp, pad) => {
            if (window.innerWidth >= bp) {
                this.equalizeWidths(sel, pad);
            } else {
                $(sel).css('width', '');
            }
        };

        apply(selector, breakpoint, extraPadding);

        if (!this._filterPillResizeBound) {
            this._filterPillResizeBound = true;
            $(window).on('resize', () => {
                this._filterPillSelectors.forEach(({ breakpoint: b, extraPadding: p }, s) => apply(s, b, p));
            });
        }
    }

    /**
     * 響應式篩選導航塢：
     * 手機版將進階篩選收合於 Collapse，並同步「已套用數量徽章」、「已啟用條件 Chips」與「關鍵字一鍵清除」。
     */
    static initResponsiveFilterDock(options = {}) {
        const {
            dockSelector = '#filter-controls-dock',
            collapseSelector = '#filter-advanced-collapse',
            toggleBtnSelector = '#btnToggleAdvancedFilters',
            badgeSelector = '#advancedFilterCountBadge',
            chipsSelector = '#activeFilterChips',
            keywordSelector = '#filter-keyword',
            clearKeywordSelector = '#btnClearKeyword'
        } = options;

        const $dock = $(dockSelector);
        if (!$dock.length) return { refresh: () => {} };

        const $collapse = $(collapseSelector);
        const $toggleBtn = $(toggleBtnSelector);
        const $badge = $(badgeSelector);
        const $chips = $(chipsSelector);
        const $keyword = $(keywordSelector);
        const $clearKw = $(clearKeywordSelector);

        const escapeHtml = (str) => String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

        const refreshState = () => {
            const kwVal = ($keyword.val() || '').trim();
            if ($clearKw.length) {
                $clearKw.toggleClass('d-none', !kwVal);
            }

            const activeItems = [];
            if (kwVal) {
                activeItems.push({
                    target: keywordSelector,
                    label: '關鍵字',
                    text: kwVal,
                    isKeyword: true
                });
            }

            let advancedCount = 0;
            $collapse.find('select.form-filter-control').each(function () {
                const $sel = $(this);
                const val = $sel.val();
                if (val && val !== 'ALL') {
                    advancedCount++;
                    const label = ($sel.closest('[class*="col-"]').find('label.form-label').first().text() || '').trim();
                    const selectedText = ($sel.find('option:selected').text() || val).trim();
                    activeItems.push({
                        target: `#${$sel.attr('id')}`,
                        label,
                        text: selectedText,
                        isKeyword: false
                    });
                }
            });

            if ($badge.length) {
                $badge.text(advancedCount).toggleClass('d-none', advancedCount === 0);
            }
            if ($toggleBtn.length) {
                $toggleBtn
                    .toggleClass('btn-outline-info', advancedCount > 0)
                    .toggleClass('btn-outline-secondary', advancedCount === 0);
            }

            if ($chips.length) {
                if (activeItems.length === 0) {
                    $chips.empty().addClass('d-none');
                } else {
                    const html = activeItems.map(item => `
                        <button type="button" class="filter-chip-btn" data-filter-target="${escapeHtml(item.target)}" data-is-keyword="${item.isKeyword ? '1' : '0'}" title="點擊移除此篩選">
                            <span>${item.label ? `${escapeHtml(item.label)}: ` : ''}${escapeHtml(item.text)}</span>
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    `).join('');
                    $chips.html(html).removeClass('d-none');
                }
            }
        };

        $dock.off('change.respDock input.respDock', '.form-filter-control')
            .on('change.respDock input.respDock', '.form-filter-control', refreshState);

        if ($clearKw.length) {
            $clearKw.off('click.respDock').on('click.respDock', function () {
                $keyword.val('').trigger('input');
                $keyword.trigger('focus');
            });
        }

        if ($chips.length) {
            $chips.off('click.respDock', '.filter-chip-btn').on('click.respDock', '.filter-chip-btn', function () {
                const target = $(this).attr('data-filter-target');
                const isKw = $(this).attr('data-is-keyword') === '1';
                const $el = $(target);
                if (!$el.length) return;
                if (isKw) {
                    $el.val('').trigger('input');
                } else {
                    $el.val('ALL');
                    if ($el.hasClass('select2-hidden-accessible')) {
                        $el.trigger('change.select2');
                    }
                    $el.trigger('change');
                }
            });
        }

        if ($collapse.length && $toggleBtn.length) {
            $collapse.off('shown.bs.collapse.respDock hidden.bs.collapse.respDock')
                .on('shown.bs.collapse.respDock', function () {
                    $toggleBtn.find('.toggle-chevron').removeClass('fa-chevron-down').addClass('fa-chevron-up');
                })
                .on('hidden.bs.collapse.respDock', function () {
                    $toggleBtn.find('.toggle-chevron').removeClass('fa-chevron-up').addClass('fa-chevron-down');
                });
        }

        refreshState();
        return { refresh: refreshState };
    }

    static handleImgError(imgElement, config = {}, height, width) {
        if (!imgElement) return;

        let currentSrc = imgElement.src || '';
        if (currentSrc.endsWith('.jpg') && !imgElement.dataset.triedPng) {
            imgElement.dataset.triedPng = "true";
            imgElement.src = currentSrc.replace(/\.jpg$/, '.png');
            return;
        }

        let iconClass = 'fa-solid fa-boxes-stacked';
        let targetHeight = '200px';
        let targetWidth = '100%';
        let extraClass = 'rounded-top';
        let fontSizeClass = 'fs-1';

        if (typeof config === 'string') {
            if (config.trim()) iconClass = config.trim();
            if (height) targetHeight = typeof height === 'number' ? `${height}px` : height;
            if (width) targetWidth = typeof width === 'number' ? `${width}px` : width;
        } else if (typeof config === 'object' && config !== null) {
            iconClass = config.icon || config.iconClass || iconClass;
            targetHeight = config.height ? (typeof config.height === 'number' ? `${config.height}px` : config.height) : targetHeight;
            targetWidth = config.width ? (typeof config.width === 'number' ? `${config.width}px` : config.width) : targetWidth;
            if (config.extraClass) extraClass = config.extraClass;
            if (config.fontSize) fontSizeClass = config.fontSize;
        }

        const styleAttr = `height: ${targetHeight}; width: ${targetWidth};`;
        const placeholderHtml = `
            <div class="img-placeholder d-flex align-items-center justify-content-center bg-secondary-subtle text-muted ${extraClass}" style="${styleAttr}">
                <i class="${iconClass} ${fontSizeClass}"></i>
            </div>
        `;

        if (typeof $ !== 'undefined' && $.fn && $.fn.replaceWith) {
            $(imgElement).replaceWith(placeholderHtml);
        } else {
            imgElement.outerHTML = placeholderHtml;
        }
    }
}

window.imgError = function(imgElement, config, height, width) {
    if (window.UI && typeof window.UI.handleImgError === 'function') {
        window.UI.handleImgError(imgElement, config, height, width);
    } else {
        imgElement.style.opacity = '0';
    }
};

if (typeof window !== 'undefined') {
    window.UI = UI;
}
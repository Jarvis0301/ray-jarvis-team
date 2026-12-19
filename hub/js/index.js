// ==========================================================================
// 1. Google 雲端試算表設定與全域狀態管理 (State Management)
// ==========================================================================
const SPREADSHEET_ID = APP_CONFIG.SHEETS.SYS; // 雲端試算表 ID
const SHEET_NAME = '選單架構'; // 工作表名稱
const CURRENT_APP_TRACK = '核心版'; // 當前系統版本：'公開版' | '團隊版' | '核心版'

const SESSION_NAME = 'ray_team_last_page_hub'; // Session 快取鍵名

let menuTreeMap = new Map();
let currentPageUrl = 'home.html';
let isInitialized = false;

// ==========================================================================
// 2. 系統生命週期與事件初始化
// ==========================================================================
window.addEventListener('AppReady', async () => {
    await initApp();
});

function parsePageFromHash() {
    const raw = window.location.hash.replace(/^#\/?/, '').trim();
    if (!raw) return '';
    const qIdx = raw.indexOf('?');
    const basePart = (qIdx >= 0 ? raw.slice(0, qIdx) : raw).replace(/\.html$/i, '');
    const queryPart = qIdx >= 0 ? raw.slice(qIdx) : '';
    if (!/^[a-z0-9_-]+$/i.test(basePart)) return '';
    return `${basePart}.html${queryPart}`;
}

// 監聽瀏覽器上一頁 / 下一頁（Hash 變更）事件
window.addEventListener('hashchange', function () {
    const hashPage = parsePageFromHash() || 'home.html';
    const currentIframeSrc = $('#portal-subpage-frame').attr('src');
    if (currentIframeSrc !== hashPage) {
        loadPage(hashPage, { fromHashChange: true });
    }
});

async function initApp() {
    if (isInitialized) return;
    isInitialized = true;

    initSidebarToggle();
    initDesktopSitemapObserver();
    initIframeResizeListener();
    initBackToTop();
    initLogoutModal();
    versionSwitch();

    // 優先自網址 Hash 讀取，其次自 sessionStorage 恢復上次瀏覽頁面
    const hashPage = parsePageFromHash();
    const savedLastPage = sessionStorage.getItem(SESSION_NAME);
    const initialPage = hashPage || ((savedLastPage || 'home') + '.html');
    currentPageUrl = initialPage;
    loadPage(initialPage, { replaceHash: !hashPage, fromHashChange: !!hashPage });

    if (SPREADSHEET_ID) {
        await fetchGoogleSheetMenu();
    } else {
        showErrorNotice('未設定 Google 試算表 ID，無法讀取選單架構資料！');
    }
}

// ==========================================================================
// 3. PapaParse + GViz 資料讀取引擎 (表 sys_menus 讀取與解耦)
// ==========================================================================
async function fetchGoogleSheetMenu() {
    try {
        const url = `https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(SHEET_NAME)}`;
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP 通訊錯誤狀態碼：${res.status}`);
        const text = await res.text();

        const parsed = Papa.parse(text, {
            header: false,
            skipEmptyLines: true
        });

        const rawRows = parsed.data.slice(1); // 略過第一行標題列
        if (!rawRows || rawRows.length === 0) {
            throw new Error(`試算表『${SHEET_NAME}』工作表中未讀取到任何有效資料。`);
        }

        const menuItems = parseMenusTable(rawRows);
        processAndRenderMenu(menuItems);
    } catch (err) {
        console.error('Google 試算表選單載入失敗:', err);
        processAndRenderMenu([]);
        showErrorNotice('無法載入選單資料，請確認網路連線或試算表共用權限！');
    }
}

function isLocalDevEnv() {
    return window.location.origin === 'http://127.0.0.1:5500' || window.location.href.startsWith('http://127.0.0.1:5500/');
}

function getCurrentSitePermission(siteKey) {
    try {
        const raw = localStorage.getItem('ray_team_auth_session');
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.permissions && parsed.permissions[siteKey]) {
                return parsed.permissions[siteKey];
            }
        }
    } catch (e) {}
    return siteKey === 'public' ? '檢視' : '';
}

function hasMenuPermission(requiredRole, userPerm) {
    if (requiredRole === '編輯') {
        return userPerm === '編輯';
    }
    return userPerm === '編輯' || userPerm === '檢視';
}

/**
 * 依據 sys_menus 20 欄位定義進行解析
 * @param {Array} rows 試算表原始資料陣列
 * @returns {Array} 清洗轉換後的選單物件陣列
 */
function parseMenusTable(rows) {
    const devMode = isLocalDevEnv();
    const userPerm = getCurrentSitePermission('hub');

    return rows.map((r, idx) => {
        const id = getVal(r, 0, `M_${String(idx + 1).padStart(4, '0')}`);
        const level = parseInt(getVal(r, 4, '0'), 10) || 0;
        const parentId = getVal(r, 5, '').trim();
        const isActiveRaw = getVal(r, 9, 'Y').toUpperCase();
        const isActive = (isActiveRaw === 'Y' || isActiveRaw === 'TRUE' || isActiveRaw === '1' || isActiveRaw === '是');
        const visibleRaw = getVal(r, 11, 'Y').toUpperCase();
        const isVisibleInMenu = (visibleRaw === 'Y' || visibleRaw === 'TRUE' || visibleRaw === '1');
        const envMode = getVal(r, 12, 'prod').toLowerCase().trim() || 'prod';
        const requiredRole = getVal(r, 13, '檢視').trim() || '檢視';

        return {
            id: id,
            appTrack: getVal(r, 1, '公開版'),
            titleZh: getVal(r, 2, '未命名選單'),
            titleEn: getVal(r, 3, ''),
            level: level,
            parentId: parentId,
            sortOrder: parseInt(getVal(r, 6, String((idx + 1) * 10)), 10) || 0,
            link: getVal(r, 7, '#'),
            icon: getVal(r, 8, 'fa-solid fa-circle'),
            isActive: isActive,
            devStatus: getVal(r, 10, '已完成'),
            isVisibleInMenu: isVisibleInMenu,
            envMode: envMode,
            requiredRole: requiredRole,
            relatedTables: getVal(r, 14, ''),
            functionDesc: getVal(r, 15, '')
        };
    }).filter(item => {
        const isTrackMatch = (item.appTrack === CURRENT_APP_TRACK || item.appTrack === '全版本');
        const isEnvAllowed = (item.envMode !== 'dev' || devMode);
        const isRoleAllowed = hasMenuPermission(item.requiredRole, userPerm);
        return item.id !== '' && item.titleZh !== '未命名選單' && item.isActive && isTrackMatch && isEnvAllowed && isRoleAllowed;
    }).sort((a, b) => a.sortOrder - b.sortOrder);
}

// ==========================================================================
// 4. 樹狀結構處理與側邊欄渲染 (Adjacency List + Bootstrap 5 RWD)
// ==========================================================================
function processAndRenderMenu(items) {
    menuTreeMap.clear();

    items.forEach(item => {
        const pid = item.parentId || '__ROOT__';
        if (!menuTreeMap.has(pid)) {
            menuTreeMap.set(pid, []);
        }
        menuTreeMap.get(pid).push(item);
    });

    const $menuContainer = $('#dynamicMenuContainer');
    $menuContainer.empty().append(buildRecursiveMenuHtml('__ROOT__', 0));
    renderSitemapFooter();

    // 綁定父層收折點擊事件
    $('.parent-toggle').off('click').on('click', function (e) {
        e.preventDefault();
        const targetId = $(this).data('target');
        const $target = $(`#${targetId}`);
        const isAlreadyOpen = $target.hasClass('show');

        // 1. 關閉其他非當前父級之展開選單
        $('.submenu-container.show')
            .not($target)
            .not($target.parents('.submenu-container'))
            .slideUp(200)
            .removeClass('show');

        // 2. 將其他選單箭頭轉回原位
        $('.parent-toggle')
            .not(this)
            .not($(this).parents('.nav-item').children('.parent-toggle'))
            .find('.submenu-arrow')
            .removeClass('fa-rotate-180');

        // 3. 切換當前選單狀態
        if (isAlreadyOpen) {
            $target.slideUp(200).removeClass('show');
            $(this).find('.submenu-arrow').first().removeClass('fa-rotate-180');
        } else {
            $target.slideDown(200).addClass('show');
            $(this).find('.submenu-arrow').first().addClass('fa-rotate-180');
        }
    });

    setActiveMenuItem(currentPageUrl);
}

/**
 * 依據開發維護狀態產生 Bootstrap 5 徽章 HTML
 * @param {string} status 狀態字串 ('測試中' | '修復中' | '已完成')
 * @returns {string} Badge HTML
 */
function getDevStatusBadgeHtml(status) {
    if (status === '測試中') {
        return '<span class="badge badge-warning" style="font-size: 0.6rem; padding: 0.25em 0.5em;">測試中</span>';
    } else if (status === '修復中') {
        return '<span class="badge badge-danger" style="font-size: 0.6rem; padding: 0.25em 0.5em;">修復中</span>';
    }
    return '';
}

/**
 * 遞歸生成無限層級選單 HTML (支援排序與測試/修復中 Badge 顯示)
 */
function buildRecursiveMenuHtml(parentId, depth) {
    const children = menuTreeMap.get(parentId) || [];
    if (children.length === 0) return '';

    // 依據「選單排序」由小至大精準排序
    children.sort((a, b) => a.sortOrder - b.sortOrder);

    const ulClass = (depth === 0) ? 'sidebar-menu' : 'submenu-container';
    const ulId = (depth > 0) ? `id="submenu-${parentId}"` : '';

    let html = `<ul class="${ulClass}" ${ulId}>`;

    children.forEach(item => {
        if (!item.isVisibleInMenu || item.level === -1 || item.rawParentId === 'hide') return;

        const subChildren = (menuTreeMap.get(item.id) || []).filter(sc => sc.isVisibleInMenu && sc.level !== -1);
        const hasChildren = subChildren.length > 0;
        const isExternal = item.link.startsWith('http://') || item.link.startsWith('https://');
        const badgeHtml = getDevStatusBadgeHtml(item.devStatus);

        html += `<li class="nav-item">`;

        if (hasChildren) {
            html += `
                <a href="#" class="nav-item-link parent-toggle" data-target="submenu-${item.id}">
                    <div class="d-flex align-items-center gap-2 flex-grow-1">
                        <span class="menu-icon-box"><i class="${item.icon}"></i></span>
                        <span class="menu-text"> ${item.titleZh}</span>
                        ${badgeHtml}
                    </div>
                    <i class="fa-solid fa-chevron-down submenu-arrow small"></i>
                </a>
                ${buildRecursiveMenuHtml(item.id, depth + 1)}
            `;
        } else {
            const safeLink = typeof sanitizeMenuUrl === 'function' ? sanitizeMenuUrl(item.link, '#') : item.link;
            const safeEscLink = typeof escapeHtml === 'function' ? escapeHtml(safeLink) : safeLink;
            const targetAttr = isExternal ? 'target="_blank" rel="noopener noreferrer"' : '';
            const clickHandler = isExternal ? '' : `onclick="loadPage('${safeEscLink}'); return false;"`;

            html += `
                <a href="${safeEscLink}" ${targetAttr} ${clickHandler} class="nav-item-link">
                    <div class="d-flex align-items-center gap-2 flex-grow-1">
                        <span class="menu-icon-box"><i class="${typeof escapeHtml === 'function' ? escapeHtml(item.icon) : item.icon}"></i></span>
                        <span class="menu-text"> ${typeof escapeHtml === 'function' ? escapeHtml(item.titleZh) : item.titleZh}</span>
                        ${badgeHtml}
                    </div>
                    ${isExternal ? '<i class="fa-solid fa-arrow-up-right-from-square small"></i>' : ''}
                </a>
            `;
        }

        html += `</li>`;
    });

    html += `</ul>`;
    return html;
}

/**
 * 自動高亮選單項目並展開所屬父層容器
 */
function setActiveMenuItem(pageUrl) {
    if (!pageUrl || pageUrl === '#') return;
    const cleanUrl = pageUrl.split('?')[0].split('#')[0];

    $('#dynamicMenuContainer .nav-item-link').removeClass('active');

    const $targetLink = $('#dynamicMenuContainer .nav-item-link').filter(function () {
        const href = ($(this).attr('href') || '').replace(/^\.\//, '');
        const onclickAttr = $(this).attr('onclick') || '';
        return href === cleanUrl || onclickAttr.includes(`'${cleanUrl}'`);
    });

    if ($targetLink.length) {
        $targetLink.addClass('active');

        const $parentSubmenus = $targetLink.parents('.submenu-container');

        // 收合其他非所屬的子選單，讓左側選單焦點切換更明確
        $('#dynamicMenuContainer .submenu-container').not($parentSubmenus).each(function () {
            $(this).removeClass('show').css('display', 'none');
            const submenuId = $(this).attr('id');
            $(`.parent-toggle[data-target="${submenuId}"]`)
                .find('.submenu-arrow')
                .removeClass('fa-rotate-180');
        });

        if ($parentSubmenus.length) {
            $parentSubmenus.addClass('show').css('display', 'block');

            $parentSubmenus.each(function () {
                const submenuId = $(this).attr('id');
                $(`.parent-toggle[data-target="${submenuId}"]`)
                    .find('.submenu-arrow')
                    .addClass('fa-rotate-180');
            });
        }
    }
}

// ==========================================================================
// 5. iFrame 頁面切換與 JS 作用域完全隔離引擎
// ==========================================================================
function loadPage(pageUrl, options = {}) {
    if (!pageUrl || pageUrl === '#') return;
    const qIdx = pageUrl.indexOf('?');
    const cleanUrl = (qIdx >= 0 ? pageUrl.slice(0, qIdx) : pageUrl).split('#')[0];
    const queryPart = qIdx >= 0 ? pageUrl.slice(qIdx).split('#')[0] : '';

    currentPageUrl = pageUrl;
    $('#portalSidebar').removeClass('mobile-open');

    setActiveMenuItem(cleanUrl);

    let page = cleanUrl.replace(/\.html$/i, '');
    if (page) {
        sessionStorage.setItem(SESSION_NAME, page);
        const targetHash = `#${page}${queryPart}`;
        if (!options.fromHashChange && window.location.hash !== targetHash) {
            if (options.replaceHash) {
                history.replaceState(null, '', targetHash);
            } else {
                window.location.hash = targetHash;
            }
        }
    }

    const $container = $('#pageContentContainer');
    $container.html(`
        <iframe id="portal-subpage-frame" 
                class="seamless-iframe" 
                src="${pageUrl}" 
                scrolling="no" 
                title="Subpage Content">
        </iframe>
    `);

    $.ajax({
        url: cleanUrl,
        type: 'GET',
        dataType: 'html',
        success: function () {
            // 子頁面載入成功
        },
        error: function () {
            $('#pageContentContainer').html(`
                <div class="card card-modal bg-dark border-purple text-light p-4 shadow-lg">
                    <div class="card-body text-center">
                        <i class="fa-solid fa-hammer text-purple display-4 mb-3"></i>
                        <h3>本頁面建置中，敬請期待！</h3>
                        <button class="btn btn-outline-purple mt-2" onclick="loadPage('home.html')">
                            <i class="fa-solid fa-house me-1"></i>返回首頁
                        </button>
                    </div>
                </div>
            `);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    });

    const frame = document.getElementById('portal-subpage-frame');
    if (frame) {
        frame.onload = function () {
            syncStateFromLoadedIframe(frame);
            autoResizeIframe(frame);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        };
    }
}

/**
 * 當 iFrame 內部透過一般連結（<a href>）跳轉頁面時，同步更新左側選單高亮、Session 與網址 Hash
 * @param {HTMLIFrameElement} frame
 */
function syncStateFromLoadedIframe(frame) {
    try {
        const frameLoc = frame.contentWindow && frame.contentWindow.location;
        if (!frameLoc || !frameLoc.pathname) return;

        const pathParts = frameLoc.pathname.split('/');
        const loadedFile = pathParts[pathParts.length - 1] || '';
        if (!loadedFile || !/\.html$/i.test(loadedFile)) return;

        const queryPart = frameLoc.search || '';
        const nextPageUrl = `${loadedFile}${queryPart}`;
        if (currentPageUrl === nextPageUrl) {
            setActiveMenuItem(loadedFile);
            return;
        }

        currentPageUrl = nextPageUrl;
        setActiveMenuItem(loadedFile);

        const pageKey = loadedFile.replace(/\.html$/i, '');
        if (pageKey) {
            sessionStorage.setItem(SESSION_NAME, pageKey);
            const targetHash = `#${pageKey}${queryPart}`;
            if (window.location.hash !== targetHash) {
                history.replaceState(null, '', targetHash);
            }
        }
    } catch (e) {
        // 忽略跨網域 iframe 存取限制
    }
}

/**
 * 動態同步 iFrame 實際內容高度（全面支援多 section、無 main、DataTable 非同步長出之頁面）
 * @param {HTMLIFrameElement} frame 
 */
function autoResizeIframe(frame) {
    try {
        if (!frame || !frame.contentWindow || !frame.contentWindow.document) return;

        const doc = frame.contentWindow.document;
        const win = frame.contentWindow;

        const calculateRealContentHeight = () => {
            let baseHeight = 800;

            // 1. 若頁面具備語意化 <main> 容器，優先以 <main> 幾何高度為基準
            const mainEl = doc.querySelector('main');
            if (mainEl) {
                const rect = mainEl.getBoundingClientRect();
                const style = win.getComputedStyle(mainEl);
                const mt = parseFloat(style.marginTop) || 0;
                const mb = parseFloat(style.marginBottom) || 0;
                baseHeight = Math.ceil(rect.height + mt + mb + 20);
            } else {
                // 2. 若頁面無 <main>（直接使用多個 <section>）：遍歷計算所有非 Modal 元素的真實底部 (Max Bottom)
                let maxBottom = 0;
                const children = doc.body.children;
                for (let i = 0; i < children.length; i++) {
                    const el = children[i];
                    // 排除 Bootstrap Modal 遮罩彈窗與隱藏元素
                    if (el.classList.contains('modal') || el.style.display === 'none') continue;

                    const rect = el.getBoundingClientRect();
                    const style = win.getComputedStyle(el);
                    const mb = parseFloat(style.marginBottom) || 0;
                    const bottom = el.offsetTop + rect.height + mb;
                    if (bottom > maxBottom) {
                        maxBottom = bottom;
                    }
                }

                // 3. 雙軌回退：取實體佔位 maxBottom 與 scrollHeight 的安全最大值
                const scrollH = doc.body.scrollHeight || 0;
                const finalH = Math.max(maxBottom + 0, scrollH);
                baseHeight = finalH > 100 ? finalH : 800; // 最低安全高度 800px
            }

            // 4. 若有開啟中的 Modal，確保 iframe 高度能完整容納彈窗底部，避免被截斷
            let modalBottom = 0;
            const openModals = doc.querySelectorAll('.modal.show');
            for (let i = 0; i < openModals.length; i++) {
                const dialog = openModals[i].querySelector('.modal-dialog');
                if (dialog) {
                    const dRect = dialog.getBoundingClientRect();
                    const dStyle = win.getComputedStyle(dialog);
                    const dMb = parseFloat(dStyle.marginBottom) || 0;
                    const bottom = dRect.bottom + (win.scrollY || 0) + dMb + 20;
                    if (bottom > modalBottom) {
                        modalBottom = Math.ceil(bottom);
                    }
                }
            }

            return Math.max(baseHeight, modalBottom);
        };

        const syncHeight = () => {
            const targetHeight = calculateRealContentHeight();
            frame.style.height = targetHeight + 'px';
        };

        // 首次載入立即計算
        syncHeight();

        // 監聽子頁面整體的 Resize 變動（支援 RWD 視窗縮放）
        if (win.ResizeObserver) {
            if (frame._contentResizeObserver) {
                frame._contentResizeObserver.disconnect();
            }
            const observer = new win.ResizeObserver(() => {
                win.requestAnimationFrame(syncHeight);
            });
            observer.observe(doc.body);
            frame._contentResizeObserver = observer;
        }

        // 監聽子頁面 DOM 節點增刪（專門捕獲 PapaParse 載入完畢與 DataTable.js 生成瞬間）
        if (win.MutationObserver && !frame._contentMutationObserver) {
            const mutObserver = new win.MutationObserver(() => {
                win.requestAnimationFrame(syncHeight);
            });
            mutObserver.observe(doc.body, { childList: true, subtree: true, attributes: true });
            frame._contentMutationObserver = mutObserver;
        }

        // 監聽圖片與外部字型載入完畢後的補償計算
        win.addEventListener('load', syncHeight);

    } catch (e) {
        console.warn('iFrame 跨網域高度同步受限，採用安全預設高度:', e);
        frame.style.height = '1000px';
    }
}

function initIframeResizeListener() {
    $(window).on('resize', function () {
        const frame = document.getElementById('portal-subpage-frame');
        if (frame) {
            autoResizeIframe(frame);
        }
    });
}

// ==========================================================================
// 6. 側邊欄互動與 RWD 裝置響應控制器
// ==========================================================================
function initSidebarToggle() {
    $('#btnSidebarToggle').on('click', function () {
        if ($(window).width() >= 992) {
            $('#portalSidebar').toggleClass('collapsed');
            $('#portalWrapper').toggleClass('sidebar-collapsed');
        } else {
            $('#portalSidebar').toggleClass('mobile-open');
        }
    });

    $(document).on('click', function (e) {
        if ($(window).width() < 992) {
            if (!$(e.target).closest('#portalSidebar, #btnSidebarToggle').length) {
                $('#portalSidebar').removeClass('mobile-open');
            }
        }
    });

    $('#portalSidebar').on('mouseleave', function () {
        if ($(this).hasClass('collapsed')) {
            $(this).find('.submenu-container.show').slideUp(150).removeClass('show');
            $(this).find('.submenu-arrow').removeClass('fa-rotate-180');
        }
    });

    $(window).on('resize', function () {
        if ($(window).width() >= 992) {
            $('#portalSidebar').removeClass('mobile-open');
        } else {
            $('#portalSidebar').removeClass('collapsed');
            $('#portalWrapper').removeClass('sidebar-collapsed');
        }
    });
}

// ==========================================================================
// 7. 網站地圖 (Sitemap) 與頁尾 Observer 控制器
// ==========================================================================
/**
 * 電腦版 Sitemap 頁尾 (同步支援選單排序)
 */
function renderSitemapFooter() {
    const $sitemapContainer = $('#sitemapContainer');
    $sitemapContainer.empty();

    const rootNodes = (menuTreeMap.get('__ROOT__') || []).sort((a, b) => a.sortOrder - b.sortOrder);

    rootNodes.forEach(root => {
        if (!root.isVisibleInMenu || root.level === -1 || root.rawParentId === 'hide') return;

        const children = (menuTreeMap.get(root.id) || []).sort((a, b) => a.sortOrder - b.sortOrder);
        const iconClass = root.icon || 'fa-solid fa-circle-dot';

        let sitemapBlockHtml = `
            <div class="col-lg-3 col-md-4">
                <div class="fw-bold text-purple mb-2">
                    <i class="${iconClass} me-1"></i>${root.titleZh}
                </div>`;

        if (children.length > 0) {
            sitemapBlockHtml += `<ul class="sitemap-list">`;
            children.forEach(child => {
                if (!child.isVisibleInMenu || child.level === -1 || child.rawParentId === 'hide') return;

                const safeChildLink = typeof sanitizeMenuUrl === 'function' ? sanitizeMenuUrl(child.link, '#') : child.link;
                const safeChildEsc = typeof escapeHtml === 'function' ? escapeHtml(safeChildLink) : safeChildLink;
                const childExternal = safeChildLink.startsWith('http://') || safeChildLink.startsWith('https://');
                const targetAttr = childExternal ? 'target="_blank" rel="noopener noreferrer"' : '';
                const clickHandler = childExternal ? '' : `onclick="loadPage('${safeChildEsc}'); return false;"`;

                sitemapBlockHtml += `
                    <li>
                        <a href="${safeChildEsc}" ${targetAttr} ${clickHandler}>
                            <i class="${typeof escapeHtml === 'function' ? escapeHtml(child.icon) : child.icon} me-1"></i>${typeof escapeHtml === 'function' ? escapeHtml(child.titleZh) : child.titleZh}
                        </a>
                    </li>`;
            });
            sitemapBlockHtml += `</ul>`;
        }

        sitemapBlockHtml += `</div>`;
        $sitemapContainer.append(sitemapBlockHtml);
    });
}

function initDesktopSitemapObserver() {
    if (!('IntersectionObserver' in window)) {
        $('#desktopSitemap').addClass('visible');
        return;
    }

    const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                $('#desktopSitemap').addClass('visible');
            }
        });
    }, { threshold: 0.2 });

    const footerTarget = document.getElementById('portalFooter');
    if (footerTarget) {
        observer.observe(footerTarget);
    }
}

// ==========================================================================
// 8. 輔助功能模組 (回到頂端、登出確認、三軌版本切換)
// ==========================================================================
function initBackToTop() {
    const $btnBackToTop = $('#btnBackToTop');

    $(window).on('scroll', function () {
        if ($(this).scrollTop() > 300) {
            $btnBackToTop.addClass('show');
        } else {
            $btnBackToTop.removeClass('show');
        }
    });

    $btnBackToTop.on('click', function (e) {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    });
}

function initLogoutModal() {
    $('#btnConfirmLogout').on('click', function () {
        $('#modalLogoutConfirm').modal('hide');

        if (typeof window.uvacoLogout === 'function') {
            window.uvacoLogout();
        } else {
            console.warn('未找到 window.uvacoLogout 登出處理函式');
        }
    });
}

function versionSwitch() {
    const currentPath = window.location.pathname;
    const mainBtn = document.getElementById('btnVersionDropdown');
    const versionBtns = document.querySelectorAll('.open-version-btn');

    const rawSession = localStorage.getItem('ray_team_auth_session');
    let sessionData = null;
    if (rawSession) {
        try {
            sessionData = JSON.parse(rawSession);
            const now = new Date().getTime();
            const hubPerm = (sessionData.permissions) ? sessionData.permissions['hub'] : null;

            // 具備核心版權限才顯示按鈕
            if (sessionData.expireAt && sessionData.expireAt > now && (hubPerm === '編輯' || hubPerm === '檢視') && sessionData.signature) {
                $('#btnHubVersion').show();
            } else {
                $('#btnHubVersion').hide();
            }
        } catch (e) {
            $('#btnHubVersion').hide();
            console.warn('解析 Auth Session 發生異常:', e);
        }
    }

    let matchedBtn = null;

    versionBtns.forEach(btn => {
        const rawUrl = btn.getAttribute('data-url');
        const pathKey = rawUrl.replace(/\.\./g, '');

        if (pathKey && currentPath.includes(pathKey)) {
            matchedBtn = btn;
        }
    });

    if (!matchedBtn && versionBtns.length > 0) {
        matchedBtn = versionBtns[0];
    }

    if (matchedBtn) {
        matchedBtn.classList.add('active');

        const badgeSpan = document.createElement('span');
        badgeSpan.className = 'badge badge-white shadow-sm ms-2';
        badgeSpan.textContent = '當前';

        if (mainBtn) {
            const colorBtnClass = Array.from(matchedBtn.classList).find(c => c.startsWith('btn-') && c.endsWith('-subtle'));
            const colorTextClass = 'text-' + colorBtnClass.split('-')[1].toString();
            if (colorBtnClass) {
                mainBtn.className = mainBtn.className.replace(/btn-[a-z]+-subtle/g, colorBtnClass);
                badgeSpan.className = badgeSpan.className.replace(/text-[a-z]+/g, colorTextClass);
            }

            const labelSpan = matchedBtn.querySelector('span:first-child');
            if (labelSpan) {
                mainBtn.innerHTML = labelSpan.innerHTML;
            }
        }
    }

    versionBtns.forEach(btn => {
        btn.addEventListener('click', function () {
            const url = this.getAttribute('data-url');
            if (url) {
                window.open(url, '_blank', 'noopener,noreferrer');
            }
        });
    });
}

function showErrorNotice(msg) {
    if (typeof AppDialog !== 'undefined' && AppDialog.alert) {
        AppDialog.alert(msg, {
            title: '系統提示',
            icon: 'fa-solid fa-circle-exclamation text-danger'
        });
    } else {
        console.error(msg);
    }
}
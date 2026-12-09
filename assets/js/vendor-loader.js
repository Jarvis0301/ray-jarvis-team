/**
 * assets/js/vendor-loader.js
 * 專責非同步載入所有第三方 CDN JavaScript 套件
 */
(function() {
    // 1. 動態計算 assets/vendors/ 之絕對/相對根路徑
    let basePath = '';
    const currentScript = document.currentScript;
    if (currentScript && currentScript.src) {
        // 從 .../assets/js/vendor-loader.js 推算 ../vendors/
        const scriptUrl = currentScript.src;
        basePath = scriptUrl.substring(0, scriptUrl.lastIndexOf('/js/')) + '/vendors/';
    } else {
        // 退回預設相對路徑
        basePath = '../assets/vendors/';
    }

    // 取得當前網頁相對於專案 assets 的相對路徑層級
    const cssResources = [
        basePath + 'bootstrap-5.3.8-dist/css/bootstrap.min.css',
        basePath + 'fontawesome-7.3.1/css/all.min.css',
        basePath + 'flag-icons-7.2.3/css/flag-icons.min.css',
        basePath + 'datatables-3.0.1/css/dataTables.bootstrap5.min.css',
        basePath + 'select2-4.1.0-rc.0/css/select2.min.css',
        basePath + 'swiper-14.0.5/css/swiper-bundle.min.css',
        basePath + 'toastify-1.12.0/css/toastify.min.css',
        basePath + 'overlayscrollbars-2.12.0/css/overlayscrollbars.min.css',
        'https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@600;700&family=Noto+Sans+TC:wght@300;400;500;700&display=swap'
    ];

    // 1. 同步注入 CSS 資源
    cssResources.forEach(function(href) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
    });

    // 2. 封裝封閉式 Promise 腳本載入器
    function loadScript(src) {
        return new Promise(function(resolve, reject) {
            const script = document.createElement('script');
            script.src = src;
            script.onload = function() {
                resolve(src);
            };
            script.onerror = function() {
                reject(new Error("Failed to load script: " + src));
            };
            document.head.appendChild(script);
        });
    }

    // 3. 依相依關係分組平行載入 JS 檔案
    const jqueryUrl = basePath + 'jquery-3.7.1/jquery-3.7.1.min.js';
    const dataTablesCoreUrl = basePath + 'datatables-3.0.1/js/dataTables.min.js';
    const dataTablesBs5Url = basePath + 'datatables-3.0.1/js/dataTables.bootstrap5.min.js';
    const select2Url = basePath + 'select2-4.1.0-rc.0/js/select2.min.js';

    const independentJsResources = [
        basePath + 'bootstrap-5.3.8-dist/js/bootstrap.bundle.min.js',
        basePath + 'papaparse-5.5.4/papaparse.min.js',
        basePath + 'chartjs-4.5.0/chart.umd.min.js',
        basePath + 'sheetjs-0.18.5/xlsx.full.min.js',
        basePath + 'swiper-14.0.5/js/swiper-bundle.min.js',
        basePath + 'toastify-1.12.0/js/toastify.min.js',
        basePath + 'overlayscrollbars-2.12.0/js/overlayscrollbars.browser.es6.min.js',
        basePath + 'dayjs-1.11.21/dayjs.min.js'
    ];

    async function loadJqueryChain() {
        await loadScript(jqueryUrl);
        await Promise.all([
            loadScript(select2Url),
            loadScript(dataTablesCoreUrl).then(() => loadScript(dataTablesBs5Url))
        ]);
    }

    async function initVendorScripts() {
        try {
            await Promise.all([
                loadJqueryChain(),
                ...independentJsResources.map(src => loadScript(src))
            ]);
            // 4. 全部套件下載完畢後，設定旗標並廣播全域自訂事件 'VendorReady'
            window.__VENDOR_READY__ = true;
            window.dispatchEvent(new CustomEvent('VendorReady'));
        } catch (error) {
            console.error('[Vendor Loader Error]', error);
        }
    }

    initVendorScripts();
})();
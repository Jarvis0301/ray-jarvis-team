// 監聽 common.js 發出的全域 AppReady 事件，確保前置js已全部載入完成
window.addEventListener('AppReady', function() {
    if (typeof initStickyToc === 'function') {
        initStickyToc('#toc-nav');
    }
});
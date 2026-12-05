// UVACO Public Edition (EN) - Company Profile Interactive Script
window.addEventListener('AppReady', () => {
    document.querySelectorAll('.anchor-nav-btn[href^="#"]').forEach((link) => {
        link.addEventListener('click', (e) => {
            const targetId = link.getAttribute('href');
            const targetEl = document.querySelector(targetId);
            if (targetEl) {
                e.preventDefault();
                targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    });
});

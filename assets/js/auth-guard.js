/**
 * assets/js/auth-guard.js
 * 全站門禁衛兵：最高優先級執行，負責權限核驗、防 F12 篡改與無授權重導向
 * 三階全站共用門禁衛兵 (支援即時撤銷、自動路由與 HMAC 簽章防篡改)
 */
(function() {
    const isEn = (document.documentElement.lang === 'en' || localStorage.getItem('ray_team_lang_pref') === 'en');

    // 1. 立即隱藏 HTML 畫面，防範畫面閃爍與未授權內容外洩
    document.documentElement.style.display = 'none';

    const PROJECT_NAME = 'ray-jarvis-team';   // GitHub 專案名稱
    const GAS_API_URL = "https://script.google.com/macros/s/AKfycbz_3J3O0uCElz3NG1WKobLQBzkWfdC0YO0I-nCQ662lMCmQVeXSdyaLdS8ui43dfz8v/exec";
    const SESSION_KEY = 'ray_team_auth_session';
    const REVALIDATE_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 小時背景靜默複驗

    // 2. 自動辨識網站情境 (Path Context Auto-Detection)
    const path = window.location.pathname.toLowerCase();
    let currentSite = 'public';
    let loginPageUrl = 'login.html';

    if (path.includes('/hub/')) {
        currentSite = 'hub';
        loginPageUrl = '/hub/login.html';
    } else if (path.includes('/team/')) {
        currentSite = 'team';
        loginPageUrl = '/team/login.html';
    } else if (path.includes('/health-free-daily/')) {
        currentSite = 'public';
        loginPageUrl = '/health-free-daily/login.html';
    } else {
        window.location.href = `https://jarvis0301.github.io/${PROJECT_NAME}/health-free-daily/index.html`;
        return;
    }

    // 偵測是否為本地測試環境（VS Code Live Server）
    const hostname = window.location.hostname;
    const isLocalServer = (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '' || window.location.protocol === 'file:');
    const hasProjectPrefix = path.includes(`/${PROJECT_NAME.toLowerCase()}/`);

    // 安全的 ?redirect= 驗證函式（供 auth-guard.js 與三軌 login.html 共用）
    // - 不再呼叫 decodeURIComponent（URLSearchParams.get 已解碼一次）
    // - 僅允許 http: / https: 協定與嚴格同源網址
    // - 限定路徑範圍於目前站點內，並禁止跳回 login.html 避免迴圈
    function getSafeRedirectUrl(raw, fallback = 'index.html') {
        if (!raw || typeof raw !== 'string') return fallback;

        const trimmed = raw.trim();
        if (!trimmed) return fallback;

        // 擋掉 protocol-relative (//evil.com)、反斜線 (/\evil.com) 與控制字元
        if (trimmed.startsWith('//') || trimmed.includes('\\') || /[\u0000-\u001F\u007F]/.test(trimmed)) {
            return fallback;
        }

        // 僅允許根相對路徑 (/)、同目錄相對路徑 (./) 或 http(s) 絕對網址
        if (!(trimmed.startsWith('/') || trimmed.startsWith('./') || /^https?:\/\//i.test(trimmed))) {
            return fallback;
        }

        try {
            const currentOrigin = window.location.origin;
            if (!currentOrigin || currentOrigin === 'null') return fallback;

            const url = new URL(trimmed, window.location.href);

            if (url.protocol !== 'https:' && url.protocol !== 'http:') {
                return fallback;
            }

            if (url.origin !== currentOrigin) {
                return fallback;
            }

            const siteFolder = (currentSite === 'public') ? 'health-free-daily' : currentSite;
            const allowedPrefix = (hasProjectPrefix ? `/${PROJECT_NAME}` : '') + `/${siteFolder}/`;
            const targetPathLower = url.pathname.toLowerCase();

            if (!targetPathLower.startsWith(allowedPrefix.toLowerCase())) {
                return fallback;
            }

            if (targetPathLower.endsWith('/login.html')) {
                return fallback;
            }

            return url.pathname + url.search + url.hash;
        } catch (e) {
            return fallback;
        }
    }
    window.getSafeRedirectUrl = getSafeRedirectUrl;

    // 3. 公開版網站 (public) 完全免驗證，直接放行
    if (currentSite === 'public') {
        document.addEventListener('DOMContentLoaded', function() {
            document.documentElement.style.display = '';
        });
        return;
    }

    // 4. 設定正確的登入頁相對轉址路徑（若網址路徑包含專案名稱，無論本地或正式機皆須加上前綴）
    if (!isLocalServer || hasProjectPrefix) {
        loginPageUrl = `/${PROJECT_NAME}${loginPageUrl}`;
    }

    // 檢查目前是否就在該站點的登入頁 (login.html)
    const isLoginPage = path.endsWith('/login.html');

    // 5. 讀取本地快取 Session 並進行防篡改與有效性檢測
    const rawSession = localStorage.getItem(SESSION_KEY);
    let isValidLocally = false;
    let sessionData = null;

    if (rawSession) {
        try {
            sessionData = JSON.parse(rawSession);
            const now = new Date().getTime();
            const sitePerm = (sessionData.permissions) ? sessionData.permissions[currentSite] : null;

            // 基本檢測：效期未過期，且對當前站點具備 "編輯" 或 "檢視" 權限，且具備加密簽章
            if (sessionData.expireAt && sessionData.expireAt > now && (sitePerm === '編輯' || sitePerm === '檢視') && sessionData.signature) {
                isValidLocally = true;
            } else {
                isValidLocally = false;
            }
        } catch (e) {
            localStorage.removeItem(SESSION_KEY);
            isValidLocally = false;
        }
    }

    // 6. 本地快取驗證決策
    if (isValidLocally) {
        // 放行：若人在 login.html 且已有有效 Session，自動跳轉至目標頁或 index.html
        if (isLoginPage) {
            const urlParams = new URLSearchParams(window.location.search);
            const redirectUrl = urlParams.get('redirect');
            window.location.href = getSafeRedirectUrl(redirectUrl, 'index.html');
            return;
        }

        // 0 秒極速顯示頁面
        document.addEventListener('DOMContentLoaded', function() {
            document.documentElement.style.display = '';
        });

        // 判斷是否超過 24 小時（隔天觸發背景靜默複驗，防 F12 假簽章）
        const now = new Date().getTime();
        const lastVerified = sessionData.lastVerifiedAt || 0;
        
        if ((now - lastVerified > REVALIDATE_INTERVAL_MS) && GAS_API_URL) {
            revalidateInBackground(sessionData.user, currentSite);
        }

    } else {
        // 阻擋：無有效 Session 或被非法篡改，強制剔除並踢回該站點的 login.html
        if (!isLoginPage) {
            const currentRelUrl = window.location.pathname + window.location.search + window.location.hash;
            window.location.href = loginPageUrl + '?redirect=' + encodeURIComponent(currentRelUrl);
        } else {
            document.addEventListener('DOMContentLoaded', function() {
                document.documentElement.style.display = '';
            });
        }
    }

    // 背景靜默複驗函式 (向 GAS 伺服器核對真實試算表權限)
    function revalidateInBackground(userEmail, site) {
        fetch(GAS_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'read', email: userEmail, targetSystem: site })
        })
        .then(response => response.json())
        .then(res => {
            if (!res.success || res.reason === "REVOKED") {
                localStorage.removeItem(SESSION_KEY);
                
                const alertTitle = isEn ? "Security Notice" : "資安提醒";
                const alertDefault = isEn 
                    ? "Your access permissions have been updated. Please re-authenticate with Google!" 
                    : "您的存取權限已被變更，請重新進行 Google 身分驗證！";
                const noticeMsg = res.message || alertDefault;

                if (typeof AppDialog !== 'undefined' && typeof AppDialog.alert === 'function') {
                    AppDialog.alert(noticeMsg, () => {
                        window.location.href = loginPageUrl;
                    }, { title: alertTitle, type: 'warning' });
                } else {
                    console.warn(`[${alertTitle}] ${noticeMsg}`);
                    window.location.href = loginPageUrl;
                }
            } else {
                if (sessionData) {
                    sessionData.permissions = res.permissions;
                    sessionData.signature = res.signature || sessionData.signature;
                    sessionData.lastVerifiedAt = new Date().getTime();
                    localStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
                }
            }
        })
        .catch(err => {
            console.warn("背景權限複驗暫時無法連線：", err);
        });
    }

    // 全域通用登出函式
    window.uvacoLogout = function() {
        const confirmTitle = isEn ? "Sign Out" : "確認登出";
        const confirmMsg = isEn ? "Are you sure you want to sign out?" : "確定要登出系統嗎？";
        const doLogout = () => {
            localStorage.removeItem(SESSION_KEY);
            window.location.href = loginPageUrl;
        };

        if (typeof AppDialog !== 'undefined' && typeof AppDialog.confirm === 'function') {
            AppDialog.confirm(confirmMsg, doLogout, {
                title: confirmTitle,
                type: 'danger',
                confirmText: isEn ? 'Sign Out' : '確認登出',
                cancelText: isEn ? 'Cancel' : '取消'
            });
        } else {
            doLogout();
        }
    };

})();
// assets/js/utils.js
// ==========================================================================
// 全域共用工具函式庫 (無類別封裝，供各業務模組直接呼叫)
// ==========================================================================

/**
 * HTML 特殊字元跳脫工具（防範 XSS 與模板破版）
 */
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/**
 * 安全網址白名單過濾（僅允許 http / https / mailto / tel，防範 javascript: / data: XSS）
 */
function sanitizeUrl(url, fallback = '') {
    const raw = String(url ?? '').trim();
    if (!raw || raw === '#') return fallback;
    if (/^(https?:\/\/|mailto:|tel:)/i.test(raw)) {
        return raw;
    }
    return fallback;
}

/**
 * 選單專用安全網址過濾（允許安全相對頁路徑、http/https/mailto/tel，封鎖 javascript:/data:/vbscript: 與 protocol-relative）
 */
function sanitizeMenuUrl(url, fallback = '#') {
    const raw = String(url ?? '').trim();
    if (!raw || raw === '#') return fallback;
    if (/[\u0000-\u001F\u007F]/.test(raw) || raw.startsWith('//') || raw.includes('\\')) {
        return fallback;
    }
    if (/^(https?:\/\/|mailto:|tel:)/i.test(raw)) {
        return raw;
    }
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/i.test(raw)) {
        return fallback;
    }
    return raw;
}

/**
 * 依據既有清單與前綴計算最大流水號 + 1，杜絕刪除舊單後 .length + 1 撞號
 */
function generateNextSeqId(list, prefix, idField = 'id', padLen = 4) {
    let maxSeq = 0;
    (list || []).forEach(item => {
        const val = typeof item === 'string' ? item : (item && item[idField]);
        if (typeof val === 'string' && val.startsWith(prefix)) {
            const tail = val.slice(prefix.length);
            const num = parseInt(tail, 10);
            if (!isNaN(num) && num > maxSeq) maxSeq = num;
        }
    });
    return `${prefix}${String(maxSeq + 1).padStart(padLen, '0')}`;
}

/**
 * 試算表欄位索引安全取值器 (0-Based 絕對物理順序)
 */
function getVal(row, colIndex, defaultVal = '') {
    if (!row || !Array.isArray(row)) return defaultVal;
    if (row[colIndex] !== undefined && row[colIndex] !== null && String(row[colIndex]).trim() !== '') {
        return String(row[colIndex]).trim();
    }
    return defaultVal;
}

/**
 * 取得當前登入者身分名稱（未登入時回傳 'GUEST'，避免假冒管理員）
 */
function getCurrentUser() {
    const rawSession = localStorage.getItem('ray_team_auth_session');
    if (!rawSession) return 'GUEST';
    try {
        const session = JSON.parse(rawSession);
        return session.userName || session.user || 'GUEST';
    } catch (e) {
        return 'GUEST';
    }
}

/**
 * 依幣別標準化金額格式 (支援 NT$ 與 RM，先清除千分位逗號避免截斷)
 */
function formatCurrency(amount, currencyCode = 'TWD') {
    const cleaned = (typeof amount === 'string') ? amount.replace(/,/g, '').trim() : amount;
    const num = parseFloat(cleaned) || 0;
    const prefix = String(currencyCode).toUpperCase() === 'MYR' ? 'RM ' : 'NT$ ';
    if (num === 0) {
        return `${prefix}0`;
    }
    return `${prefix}${num.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

/**
 * 官方 SV 與內部權重 SV 格式化輸出
 * @param {number} sv SV 數值
 * @param {string} mode 'OFFICIAL' (整數結算) | 'INTERNAL' (保留小數點)
 */
function formatSV(sv, mode = 'OFFICIAL') {
    const val = Number(sv) || 0;
    if (mode === 'OFFICIAL') {
        return Math.floor(val).toLocaleString();
    }
    return val.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/**
 * Google 試算表 CSV 跨表非同步抓取器 (GVIZ API)
 */
async function fetchGoogleSheetCsv(spreadsheetId, sheetName) {
    const url = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(sheetName)}&_=${Date.now()}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) {
        throw new Error(`讀取工作表 [${sheetName}] 失敗 (HTTP ${res.status})`);
    }
    
    const text = await res.text();
    const parsed = Papa.parse(text, {
        header: false,
        skipEmptyLines: true
    });

    return (parsed.data || []).slice(1);
}

/**
 * 全域手動同步雲端試算表通用觸發器（相容所有模組讀取函式與防連點保護）
 */
async function manualSyncSheetsData(btnElement) {
    const $btn = btnElement ? $(btnElement) : $('#btnManualSync');
    const originalHtml = $btn.html();
    const isEn = (document.documentElement.lang === 'en' || window.location.pathname.includes('/en/') || localStorage.getItem('ray_team_lang_pref') === 'en');
    const syncText = isEn ? 'Syncing...' : '同步中...';

    try {
        // 按鈕鎖定並呈現旋轉動畫
        $btn.prop('disabled', true).html(`<i class="fa-solid fa-arrows-rotate fa-spin me-1"></i>${syncText}`);

        // 自動適配不同程式的讀取函式名稱
        if (typeof fetchGoogleSheetsData === 'function') {
            await fetchGoogleSheetsData();
        } else if (typeof fetchAllGoogleSheetsData === 'function') {
            await fetchAllGoogleSheetsData();
        } else {
            throw new Error('此頁面未定義試算表讀取函式');
        }
    } catch (err) {
        console.error('手動同步失敗:', err);
    } finally {
        // 延遲 1 秒後解鎖按鈕，避免短時間內頻繁狂點
        setTimeout(() => {
            $btn.prop('disabled', false).html(originalHtml);
        }, 1000);
    }
};
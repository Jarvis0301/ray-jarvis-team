// hub/js/sys-links.js
/**
 * ==========================================================================
 * 榮祥團隊 連結管理中樞模組 (sys-links.js)
 * 職責：處理表46 sys_dynamic_links 之資料解耦、短鏈鑄造、QR 碼渲染與即時過濾
 * ==========================================================================
 */
const DynamicLinksApp = (function() {
    'use strict';

    // 基礎轉址網域名稱（可於全域配置 sys_configs 定義）
    const BASE_DOMAIN = "https://ray-jarvis-team.github.io/r/";

    // 模擬 Google 試算表解耦初始資料庫 (Fallback Dataset)
    let linksDataset = [
        {
            link_id: "LNK-202608-001",
            short_code: "ray-995",
            title: "995生技營養液 中秋健康大禮包推廣",
            target_url: "https://ray-jarvis-team.github.io/health-free-daily/product-995.html",
            owner_partner_id: "P00001 (Ray)",
            channel_type: "LINE_GROUP",
            utm_source: "line",
            utm_medium: "social",
            utm_campaign: "2026_q3_health",
            click_count: 1842,
            uv_count: 1205,
            is_active: "Y",
            created_at: "2026-08-01 10:30"
        },
        {
            link_id: "LNK-202608-002",
            short_code: "jarvis-camphor",
            title: "樟芝益 菌絲體專利技術科普專題",
            target_url: "https://ray-jarvis-team.github.io/health-free-daily/product-camphor.html",
            owner_partner_id: "P00002 (Jarvis)",
            channel_type: "FACEBOOK",
            utm_source: "fb_post",
            utm_medium: "cpc",
            utm_campaign: "camphor_patent",
            click_count: 954,
            uv_count: 680,
            is_active: "Y",
            created_at: "2026-08-05 14:15"
        },
        {
            link_id: "LNK-202608-003",
            short_code: "ray-card",
            title: "Ray 創始總監 專屬個人電子名片",
            target_url: "https://ray-jarvis-team.github.io/health-free-daily/join-us.html",
            owner_partner_id: "P00001 (Ray)",
            channel_type: "OFFLINE_QR",
            utm_source: "business_card",
            utm_medium: "card_qr",
            utm_campaign: "director_card",
            click_count: 1420,
            uv_count: 890,
            is_active: "Y",
            created_at: "2026-07-20 09:00"
        },
        {
            link_id: "LNK-202608-004",
            short_code: "pearl-join",
            title: "珍珠領袖 青年創業說明會線上報名",
            target_url: "https://ray-jarvis-team.github.io/health-free-daily/join-us.html",
            owner_partner_id: "P00003 (陳珍珠)",
            channel_type: "INSTAGRAM",
            utm_source: "instagram",
            utm_medium: "bio_link",
            utm_campaign: "youth_opp",
            click_count: 610,
            uv_count: 430,
            is_active: "Y",
            created_at: "2026-08-10 16:45"
        }
    ];

    let dataTableDynamicLinks = null;
    let previewQrInstance = null;
    let studioQrInstance = null;

    /**
     * 顯示全域 Toast 提示
     */
    function showToast(message, isSuccess = true) {
        const $toast = $('#cyberToast');
        $('#toastMessage').text(message);
        $('#toastIcon').attr('class', isSuccess ? 'fa-solid fa-circle-check text-success me-2 fs-5' : 'fa-solid fa-triangle-exclamation text-danger me-2 fs-5');
        
        const toast = new bootstrap.Toast($toast[0], { delay: 3500 });
        toast.show();
    }

    /**
     * 渲染 QR Code 畫布 (使用 HTML5 Canvas 繪製)
     */
    function renderQrCode(canvasId, text, colorDark = "#1c0d2e", colorLight = "#ffffff") {
        const canvas = document.getElementById(canvasId);
        if (!canvas) return;

        // 清空畫布容器
        const container = canvas.parentElement;
        container.innerHTML = '';
        
        // 動態建立新的容器以利 QRCode.js 掛載
        const newCanvasHolder = document.createElement('div');
        newCanvasHolder.id = canvasId + "_holder";
        container.appendChild(newCanvasHolder);

        new QRCode(newCanvasHolder, {
            text: text,
            width: canvasId === 'qrCodeCanvas' ? 128 : 220,
            height: canvasId === 'qrCodeCanvas' ? 128 : 220,
            colorDark: colorDark,
            colorLight: colorLight,
            correctLevel: QRCode.CorrectLevel.H
        });
    }

    /**
     * 即時組裝 UTM 網址與計算短鏈預覽
     */
    function updatePreviewLink() {
        const slug = $('#forgeSlug').val().trim() || 'my-link';
        const shortUrl = BASE_DOMAIN + slug;
        $('#previewShortUrl').val(shortUrl);

        // 更新左側即時 QR Code
        renderQrCode('qrCodeCanvas', shortUrl, '#1c0d2e', '#ffffff');
    }

    /**
     * 組裝帶有 UTM 參數的完整長網址
     */
    function getFullTargetUrlWithUtm() {
        const baseUrl = $('#forgeTargetUrl').val().trim();
        if (!baseUrl) return '';

        const source = $('#utmSource').val().trim();
        const medium = $('#utmMedium').val().trim();
        const campaign = $('#utmCampaign').val().trim();

        try {
            const url = new URL(baseUrl);
            if (source) url.searchParams.set('utm_source', source);
            if (medium) url.searchParams.set('utm_medium', medium);
            if (campaign) url.searchParams.set('utm_campaign', campaign);
            return url.toString();
        } catch (e) {
            return baseUrl;
        }
    }

    /**
     * 初始化 DataTable.js 表格
     */
    function initDataTable() {
        if ($.fn.DataTable.isDataTable('#tableDynamicLinks')) {
            $('#tableDynamicLinks').DataTable().destroy();
        }

        dataTableDynamicLinks = $('#tableDynamicLinks').DataTable({
            data: linksDataset,
            scrollX: true,
            autoWidth: true,
            responsive: false,
            pageLength: 10,
            order: [[3, 'desc']], // 預設依點擊數降冪排列
            columns: [
                {
                    data: null,
                    render: function(data, type, row) {
                        return `
                            <div>
                                <div class="fw-bold text-white mb-1 d-flex align-items-center">
                                    <span class="badge bg-purple-subtle text-purple code-font me-2" style="background: rgba(168,85,247,0.2); color:#d8b4fe;">/r/${row.short_code}</span>
                                    ${row.title}
                                </div>
                                <div class="text-muted small text-truncate code-font" style="max-width: 260px;" title="${row.target_url}">
                                    <i class="fa-solid fa-arrow-up-right-from-square me-1"></i>${row.target_url}
                                </div>
                            </div>
                        `;
                    }
                },
                {
                    data: 'owner_partner_id',
                    render: function(data) {
                        return `<span class="fw-semibold" style="color: #cbd5e1;"><i class="fa-solid fa-user me-1"></i>${data}</span>`;
                    }
                },
                {
                    data: null,
                    render: function(data, type, row) {
                        let channelBadge = `<span class="badge-channel"><i class="fa-solid fa-share-nodes me-1"></i>${row.channel_type}</span>`;
                        if (row.utm_source) {
                            channelBadge += `<div class="text-muted small code-font mt-1">src:${row.utm_source}</div>`;
                        }
                        return channelBadge;
                    }
                },
                {
                    data: null,
                    render: function(data, type, row) {
                        return `
                            <div>
                                <span class="badge-clicks"><i class="fa-solid fa-mouse-pointer me-1"></i>${row.click_count.toLocaleString()}</span>
                                <div class="text-muted small code-font mt-1">UV：${row.uv_count.toLocaleString()}</div>
                            </div>
                        `;
                    }
                },
                {
                    data: 'is_active',
                    render: function(data) {
                        if (data === 'Y') {
                            return `<span class="badge" style="background: rgba(52, 211, 153, 0.2); color: #34d399; border: 1px solid rgba(52,211,153,0.4);"><i class="fa-solid fa-circle-check me-1"></i>啟用中</span>`;
                        } else {
                            return `<span class="badge" style="background: rgba(251, 113, 133, 0.2); color: #fb7185; border: 1px solid rgba(251,113,133,0.4);"><i class="fa-solid fa-ban me-1"></i>已停用</span>`;
                        }
                    }
                },
                {
                    data: null,
                    className: 'text-end',
                    orderable: false,
                    render: function(data, type, row) {
                        return `
                            <div class="d-flex align-items-center justify-content-end gap-1">
                                <button class="btn btn-sm btn-tactical py-1 px-2 btn-action-copy" data-slug="${row.short_code}" title="複製短鏈">
                                    <i class="fa-regular fa-copy"></i>
                                </button>
                                <button class="btn btn-sm btn-tactical py-1 px-2 btn-action-qr" data-slug="${row.short_code}" data-title="${row.title}" title="檢視 QR Code">
                                    <i class="fa-solid fa-qrcode"></i>
                                </button>
                                <button class="btn btn-sm btn-tactical py-1 px-2 text-danger btn-action-toggle" data-id="${row.link_id}" title="切換啟用狀態">
                                    <i class="fa-solid fa-power-off"></i>
                                </button>
                            </div>
                        `;
                    }
                }
            ],
            language: {
                search: "_INPUT_",
                searchPlaceholder: "搜尋短碼、專案名稱、夥伴...",
                lengthMenu: "每頁顯示 _MENU_ 筆",
                info: "顯示 _START_ 到 _END_ 筆，共 _TOTAL_ 筆動態短鏈",
                infoEmpty: "目前尚無短鏈資料",
                zeroRecords: "找不到符合條件的動態短鏈",
                paginate: {
                    first: '<i class="fa-solid fa-angles-left"></i>',
                    last: '<i class="fa-solid fa-angles-right"></i>',
                    next: '<i class="fa-solid fa-angle-right"></i>',
                    previous: '<i class="fa-solid fa-angle-left"></i>'
                }
            }
        });

        // 更新底部總點擊計數
        updateTotalClicks();
    }

    /**
     * 更新總點擊與統計資料
     */
    function updateTotalClicks() {
        const total = linksDataset.reduce((acc, cur) => acc + (parseInt(cur.click_count) || 0), 0);
        $('#totalClicksCounter').text(total.toLocaleString());
    }

    /**
     * 綁定所有事件處理器
     */
    function bindEvents() {
        // 常用目標頁快選切換
        $('#quickPresetSelector').on('change', function() {
            const selectedUrl = $(this).val();
            if (selectedUrl) {
                $('#forgeTargetUrl').val(selectedUrl);
                updatePreviewLink();
            }
        });

        // Slug 輸入即時更新預覽與 QR Code
        $('#forgeSlug').on('input', function() {
            updatePreviewLink();
        });

        // UTM 預設標籤點擊注入
        $('.utm-preset-badge').on('click', function() {
            $('.utm-preset-badge').removeClass('active');
            $(this).addClass('active');

            $('#utmSource').val($(this).data('source'));
            $('#utmMedium').val($(this).data('medium'));
            $('#utmCampaign').val($(this).data('campaign'));
            showToast('已載入【' + $(this).text().trim() + '】UTM 參數範本');
        });

        // 複製短鏈按鈕
        $('#btnCopyShortUrl').on('click', function() {
            const shortUrl = $('#previewShortUrl').val();
            navigator.clipboard.writeText(shortUrl).then(() => {
                showToast('已成功複製動態短網址：' + shortUrl);
            });
        });

        // 捲動至鑄造區
        $('#btnScrollToForge').on('click', function() {
            $('html, body').animate({
                scrollTop: $("#formLinkForge").offset().top - 80
            }, 400);
            $('#forgeTitle').focus();
        });

        // 表單送出：鑄造新短鏈
        $('#formLinkForge').on('submit', function(e) {
            e.preventDefault();

            const newShortCode = $('#forgeSlug').val().trim();
            const fullTargetUrl = getFullTargetUrlWithUtm();

            // 檢查短碼碰撞 (Collision Check)
            const exists = linksDataset.some(item => item.short_code.toLowerCase() === newShortCode.toLowerCase());
            if (exists) {
                showToast('短碼 [' + newShortCode + '] 已被使用，請更換自訂短碼！', false);
                $('#forgeSlug').focus();
                return;
            }

            const newEntry = {
                link_id: "LNK-" + new Date().getFullYear() + String(new Date().getMonth()+1).padStart(2, '0') + "-" + String(linksDataset.length + 1).padStart(3, '0'),
                short_code: newShortCode,
                title: $('#forgeTitle').val().trim(),
                target_url: fullTargetUrl,
                owner_partner_id: $('#forgePartnerId').val(),
                channel_type: $('#forgeChannel').val(),
                utm_source: $('#utmSource').val().trim(),
                utm_medium: $('#utmMedium').val().trim(),
                utm_campaign: $('#utmCampaign').val().trim(),
                click_count: 0,
                uv_count: 0,
                is_active: "Y",
                created_at: new Date().toISOString().slice(0, 16).replace('T', ' ')
            };

            // 插入資料集頂端
            linksDataset.unshift(newEntry);

            // 重新載入表格
            initDataTable();

            showToast('短網址 /r/' + newShortCode + ' 鑄造完成並已同步至表46！');

            // 表單重設
            $('#formLinkForge')[0].reset();
            $('#forgeSlug').val('ray-' + Math.floor(100 + Math.random() * 900));
            updatePreviewLink();
        });

        // 表格內行動按鈕委派：複製短鏈
        $(document).on('click', '.btn-action-copy', function() {
            const slug = $(this).data('slug');
            const fullShort = BASE_DOMAIN + slug;
            navigator.clipboard.writeText(fullShort).then(() => {
                showToast('已複製短網址：' + fullShort);
            });
        });

        // 表格內行動按鈕委派：檢視 QR Code 工坊
        $(document).on('click', '.btn-action-qr', function() {
            const slug = $(this).data('slug');
            const fullShort = BASE_DOMAIN + slug;
            
            renderQrCode('qrStudioCanvas', fullShort, $('#qrColorDark').val(), $('#qrColorLight').val());
            const qrModal = new bootstrap.Modal(document.getElementById('modalQrStudio'));
            qrModal.show();
        });

        // 表格內行動按鈕委派：切換啟用/停用
        $(document).on('click', '.btn-action-toggle', function() {
            const linkId = $(this).data('id');
            const target = linksDataset.find(item => item.link_id === linkId);
            if (target) {
                target.is_active = target.is_active === 'Y' ? 'N' : 'Y';
                initDataTable();
                showToast('已切換短鏈 [' + target.short_code + '] 狀態為：' + (target.is_active === 'Y' ? '啟用中' : '已停用'));
            }
        });

        // 通路篩選下拉切換
        $('#filterChannelSelect').on('change', function() {
            const val = $(this).val();
            dataTableDynamicLinks.column(2).search(val).draw();
        });

        // QR 顏色自訂即時重繪
        $('#qrColorDark, #qrColorLight').on('input', function() {
            const currentShort = $('#previewShortUrl').val();
            renderQrCode('qrStudioCanvas', currentShort, $('#qrColorDark').val(), $('#qrColorLight').val());
        });

        // 模擬試算表同步 (PapaParse / GViz 適配)
        $('#btnManualSync').on('click', function() {
            const $btn = $(this);
            $btn.html('<i class="fa-solid fa-spinner me-1"></i>同步中...').prop('disabled', true);

            setTimeout(() => {
                $btn.html('<i class="fa-solid fa-arrows-rotate me-1"></i>同步資料庫').prop('disabled', false);
                $('#lastSyncTimestamp').text(new Date().toLocaleTimeString());
                showToast('已從 Google 試算表表46 (sys_dynamic_links) 完成雙向資料解耦同步！');
            }, 800);
        });

        // 下載左側預覽 QR PNG
        $('#btnDownloadQrPng').on('click', function() {
            downloadCanvasImage('qrCodeCanvas_holder', 'qrcode-preview.png');
        });

        // 下載彈窗高解析 QR PNG
        $('#btnDownloadStudioPng').on('click', function() {
            downloadCanvasImage('qrStudioCanvas_holder', 'qrcode-hd-print.png');
        });
    }

    /**
     * 工具函式：下載 Canvas 圖檔為 PNG
     */
    function downloadCanvasImage(holderId, filename) {
        const holder = document.getElementById(holderId);
        if (!holder) return;
        
        const img = holder.querySelector('img') || holder.querySelector('canvas');
        if (img) {
            const src = img.src || (img.toDataURL ? img.toDataURL("image/png") : "");
            if (!src) return;
            
            const a = document.createElement('a');
            a.href = src;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            showToast('已下載高清 QR Code 圖檔：' + filename);
        }
    }

    /**
     * 系統初始化啟動點
     */
    function init() {
        updatePreviewLink();
        initDataTable();
        bindEvents();
    }

    return {
        init: init
    };
})();

// DOM 就緒後啟動連結管理中樞
window.addEventListener('AppReady', function () {
    DynamicLinksApp.init();
});

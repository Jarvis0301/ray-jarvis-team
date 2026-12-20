// team/js/tool-qualification.js
window.addEventListener('AppReady', function () {

    // 1. Google 試算表欄位解耦對映設定 (Decoupled Schema Adapter)
    const FieldMapping = {
        partner_id: ["夥伴編號", "會員編號", "Partner_ID", "ID"],
        partner_name: ["夥伴姓名", "姓名", "Name", "Partner_Name"],
        personal_sv: ["個人當月SV", "個人SV", "Personal_SV"],
        group_sv: ["整組當月SV", "整組SV", "Group_SV"],
        expiry_date: ["會籍屆期日", "有效日期", "Expiry_Date"],
        status: ["考核狀態", "狀態", "Status"]
    };

    // 基準資料常數
    const QUAL_TARGET_PERSONAL = 160;
    const QUAL_TARGET_MANAGER_BASIC = 3200;
    const QUAL_TARGET_MANAGER_FULL = 12000;

    let currentSimulatedSv = 0;
    let baseGroupSv = 10880;

    // 2. 湊單項目點擊累加互動
    $('.product-pick-item').on('click', function () {
        const sv = parseInt($(this).data('sv'), 10);
        $(this).toggleClass('selected');

        if ($(this).hasClass('selected')) {
            currentSimulatedSv += sv;
        } else {
            currentSimulatedSv -= sv;
        }

        updateSimulationView();
    });

    // 3. 重設模擬
    $('#btnResetSim').on('click', function () {
        $('.product-pick-item').removeClass('selected');
        currentSimulatedSv = 0;
        updateSimulationView();
    });

    // 4. 一鍵智慧推薦湊單 (補足 1,120 SV 差額)
    $('#btnAutoFit').on('click', function () {
        $('.product-pick-item').removeClass('selected');
        currentSimulatedSv = 0;
        // 自動選取 1 盒 995 (+1440 SV)
        $('.product-pick-item[data-name="995生技營養品"]').addClass('selected');
        currentSimulatedSv = 1440;
        updateSimulationView();
    });

    // 更新模擬運算呈現
    function updateSimulationView() {
        $('#txtSimulatedSv').text('+ ' + currentSimulatedSv.toLocaleString());
        
        const newTotalGroupSv = baseGroupSv + currentSimulatedSv;
        const newGap = Math.max(0, QUAL_TARGET_MANAGER_FULL - newTotalGroupSv);
        
        $('#txtGapSv').text(newGap.toLocaleString());

        // 計算百分比
        const percent = Math.min(100, (newTotalGroupSv / QUAL_TARGET_MANAGER_FULL) * 100);
        $('#barGroupFill').css('width', percent + '%');

        if (newGap === 0) {
            $('#txtGapSv').parent().removeClass('badge-warning-glow').addClass('badge-cyber-blue').html('<i class="fa-solid fa-check-double me-1"></i>恭喜已達成 12,000 SV 滿額！');
        } else {
            $('#txtGapSv').parent().removeClass('badge-cyber-blue').addClass('badge-warning-glow').html('<i class="fa-solid fa-triangle-exclamation me-1"></i>距 12,000 SV 滿額差：<span class="fw-bold">' + newGap.toLocaleString() + '</span> SV');
        }
    }

    // 5. 生成關懷話術彈窗
    const outreachModal = new bootstrap.Modal(document.getElementById('modalOutreach'));
    $('#btnGenOutreach').on('click', function () {
        outreachModal.show();
    });

    // 6. 複製話術文字
    $('#btnCopyOutreach').on('click', function () {
        const textToCopy = $('#outreachMessageText').text().trim();
        navigator.clipboard.writeText(textToCopy).then(function () {
            outreachModal.hide();
            $('#copyToast').fadeIn().delay(2000).fadeOut();
        });
    });

    // 7. GViz / PapaParse 解耦同步示範
    $('#btnManualSync').on('click', function () {
        const $btn = $(this);
        const origHtml = $btn.html();
        $btn.prop('disabled', true).html('<i class="fa-solid fa-spinner fa-spin me-1"></i>同步中...');

        // 模擬非同步與 Google 試算表 GViz 欄位解析對齊
        setTimeout(function () {
            $btn.prop('disabled', false).html('<i class="fa-solid fa-check me-1"></i>同步完成');
            setTimeout(function () {
                $btn.html(origHtml);
            }, 1800);
        }, 1000);
    });

});

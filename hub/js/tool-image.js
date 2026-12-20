// hub/js/tool-image.js
/**
 * 空間域 LSB 盲浮水印核心引擎
 */
const StegoEngine = {
    DELIMITER: "###UVACO_END###",
    MAGIC_HEADER: "UVACO::",

    stringToBits: function(str) {
        const fullStr = this.MAGIC_HEADER + str + this.DELIMITER;
        const encoder = new TextEncoder();
        const bytes = encoder.encode(fullStr);
        let bits = "";
        for (let i = 0; i < bytes.length; i++) {
            bits += bytes[i].toString(2).padStart(8, '0');
        }
        return bits;
    },

    bitsToString: function(bits) {
        const bytes = [];
        for (let i = 0; i < bits.length; i += 8) {
            if (i + 8 <= bits.length) {
                bytes.push(parseInt(bits.substr(i, 8), 2));
            }
        }
        const decoder = new TextDecoder();
        const decoded = decoder.decode(new Uint8Array(bytes));
        if (decoded.startsWith(this.MAGIC_HEADER)) {
            const clean = decoded.substring(this.MAGIC_HEADER.length);
            const endIdx = clean.indexOf(this.DELIMITER);
            if (endIdx !== -1) return clean.substring(0, endIdx);
        }
        return null;
    },

    encode: function(imageData, payloadText) {
        const bits = this.stringToBits(payloadText);
        const data = imageData.data;
        if (bits.length > data.length / 4) {
            throw new Error("圖片解析度過低，容納不下機密簽章資訊！");
        }

        let bitIdx = 0;
        for (let i = 0; i < data.length; i += 4) {
            if (bitIdx < bits.length) {
                const bit = parseInt(bits[bitIdx], 10);
                data[i + 2] = (data[i + 2] & ~1) | bit; // 修改 Blue 通道 LSB
                bitIdx++;
            } else {
                break;
            }
        }
        return imageData;
    },

    decode: function(imageData) {
        const data = imageData.data;
        let bits = "";
        const maxBits = 1024 * 32;
        for (let i = 0; i < data.length && bits.length < maxBits; i += 4) {
            bits += (data[i + 2] & 1).toString();
        }
        return this.bitsToString(bits);
    }
};

/**
 * 整合型影像工坊主控制器
 */
const UnifiedStudio = {
    currentMode: 'studio', // 'studio' | 'forensic'
    currentImage: null,
    originalFileName: 'uvaco-export',
    rotationAngle: 0,
    zoomScale: 1.0,
    dataTableForensicLogs: null,
    isDiffView: false,

    init: function() {
        this.bindEvents();
        this.initDataTable();
        this.loadPartners();
        this.loadDefaultDemo();
    },

    bindEvents: function() {
        const self = this;

        // 模式切換
        $('#btnModeStudio').on('click', function() {
            self.setMode('studio');
        });
        $('#btnModeForensic').on('click', function() {
            self.setMode('forensic');
        });

        // 檔案上傳
        $('#fileUploadInput').on('change', function(e) {
            if (e.target.files && e.target.files[0]) {
                self.handleFile(e.target.files[0]);
            }
        });

        // 拖曳上傳支援
        const dropZone = document.getElementById('viewportWrapper');
        dropZone.addEventListener('dragover', (e) => { e.preventDefault(); $('#dropZonePrompt').addClass('dragover'); });
        dropZone.addEventListener('dragleave', () => $('#dropZonePrompt').removeClass('dragover') );
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            $('#dropZonePrompt').removeClass('dragover');
            if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                self.handleFile(e.dataTransfer.files[0]);
            }
        });

        // 監聽控制項變化
        $('#inputWatermarkText, #inputSubText, #selectWatermarkPosition, #selectWatermarkColor, #chkQrCode').on('input change', () => self.render());
        $('#rangeOpacity').on('input', function() { $('#lblOpacityVal').text($(this).val() + '%'); self.render(); });
        $('#rangeBrightness').on('input', function() { $('#lblBrightnessVal').text($(this).val() + '%'); self.render(); });
        $('#rangeQuality').on('input', function() { $('#lblQualityVal').text($(this).val() + '%'); self.updateSizeEstimation(); });

        // 底板切換
        $('.bg-preset-dot').on('click', function() {
            $('.bg-preset-dot').removeClass('active');
            $(this).addClass('active');
            const bg = $(this).data('bg');
            $('#viewportWrapper').removeClass('canvas-checkerboard canvas-pure-white canvas-gradient-brand');
            if (bg === 'checkerboard') $('#viewportWrapper').addClass('canvas-checkerboard');
            if (bg === 'white') $('#viewportWrapper').addClass('canvas-pure-white');
            if (bg === 'brand') $('#viewportWrapper').addClass('canvas-gradient-brand');
        });

        // 旋轉與縮放
        $('#btnRotate').on('click', function() {
            self.rotationAngle = (self.rotationAngle + 90) % 360;
            self.render();
        });
        $('#btnZoomIn').on('click', function() {
            self.zoomScale = Math.min(self.zoomScale + 0.15, 2.5);
            $('#mainStudioCanvas').css('transform', `scale(${self.zoomScale})`);
        });
        $('#btnZoomOut').on('click', function() {
            self.zoomScale = Math.max(self.zoomScale - 0.15, 0.4);
            $('#mainStudioCanvas').css('transform', `scale(${self.zoomScale})`);
        });

        // 差分熱圖切換
        $('#btnToggleDiff').on('click', function() {
            self.toggleDiffHeatmap();
        });

        // 鑑識掃描
        $('#btnExecuteForensic').on('click', function() {
            self.executeForensicScan();
        });

        // 導出下載
        $('#btnDownloadImage').on('click', function() {
            self.exportDownload();
        });

        // 複製剪貼簿
        $('#btnCopyClipboard').on('click', function() {
            self.copyToClipboard();
        });
    },

    setMode: function(mode) {
        this.currentMode = mode;
        if (mode === 'studio') {
            $('#btnModeStudio').addClass('active');
            $('#btnModeForensic').removeClass('active');
            $('#panelExportHub').removeClass('d-none');
            $('#panelForensicHub').addClass('d-none');
            $('#studioModeBadge').text('模式：出圖簽章').removeClass('text-danger').addClass('text-secondary');
            $('#uploadPromptTitle').text('點擊或將原始海報拖曳至此');
        } else {
            $('#btnModeForensic').addClass('active');
            $('#btnModeStudio').removeClass('active');
            $('#panelExportHub').addClass('d-none');
            $('#panelForensicHub').removeClass('d-none');
            $('#studioModeBadge').text('模式：外洩反諜鑑識').removeClass('text-secondary').addClass('text-danger');
            $('#uploadPromptTitle').text('拖曳疑似外洩的社群截圖至此');
        }
    },

    loadPartners: function() {
        const mockCsv = `partner_id,partner_name,rank_name\nPTN-RAY01,Ray 榮祥,領袖經銷商\nPTN-JAR02,Jarvis 佳威,核心創始人\nPTN-TW9901,陳小明,珍珠經理`;
        Papa.parse(mockCsv, {
            header: true,
            complete: function(res) {
                const select = $('#partnerSelect').empty();
                res.data.forEach(row => {
                    const id = row.partner_id || row['夥伴編號'];
                    const name = row.partner_name || row['姓名'];
                    const rank = row.rank_name || row['職級'];
                    if (id) select.append(`<option value="${id}|${name}|${rank}">${id} · ${name} (${rank})</option>`);
                });
            }
        });
    },

    handleFile: function(file) {
        const self = this;
        self.originalFileName = file.name.replace(/\.[^/.]+$/, "");
        $('#lblOriginalSize').text((file.size / (1024 * 1024)).toFixed(2) + ' MB');

        const reader = new FileReader();
        reader.onload = (e) => {
            const img = new Image();
            img.onload = () => {
                self.currentImage = img;
                $('#dropZonePrompt').hide();
                $('#mainStudioCanvas').show();
                self.render();
                if (self.currentMode === 'forensic') {
                    self.logTerminal(`[FILE LOADED] ${file.name} (${img.width}x${img.height}px) 已載入記憶體。`);
                }
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    },

    loadDefaultDemo: function() {
        const canvas = document.getElementById('mainStudioCanvas');
        canvas.width = 1080;
        canvas.height = 1080;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
        grad.addColorStop(0, '#190a2c');
        grad.addColorStop(1, '#0d0517');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1080, 1080);
        
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 48px "Noto Sans TC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('葡眾旗艦生技產品展示', 540, 520);

        const demoImg = new Image();
        demoImg.onload = () => {
            this.currentImage = demoImg;
            $('#dropZonePrompt').hide();
            $('#mainStudioCanvas').show();
            this.render();
        };
        demoImg.src = canvas.toDataURL();
    },

    render: function() {
        if (!this.currentImage) return;

        const canvas = document.getElementById('mainStudioCanvas');
        const ctx = canvas.getContext('2d');
        const img = this.currentImage;

        const isRotated = (this.rotationAngle === 90 || this.rotationAngle === 270);
        canvas.width = isRotated ? img.height : img.width;
        canvas.height = isRotated ? img.width : img.height;

        $('#lblDimension').text(`${canvas.width} × ${canvas.height} px`);

        ctx.save();
        ctx.translate(canvas.width / 2, canvas.height / 2);
        ctx.rotate((this.rotationAngle * Math.PI) / 180);
        ctx.filter = `brightness($('#rangeBrightness').val() || 100%)`;
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        ctx.filter = 'none';
        ctx.restore();

        // 繪製可見文字浮水印
        this.drawVisibleWatermark(ctx, canvas.width, canvas.height);

        // 繪製 QR Code
        if ($('#chkQrCode').is(':checked')) {
            this.drawQrCode(ctx, canvas.width, canvas.height);
        }

        this.updateSizeEstimation();
    },

    drawVisibleWatermark: function(ctx, w, h) {
        const mainText = $('#inputWatermarkText').val();
        const subText = $('#inputSubText').val();
        if (!mainText && !subText) return;

        const opacity = $('#rangeOpacity').val() / 100;
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.fillStyle = $('#selectWatermarkColor').val();
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 6;

        const pos = $('#selectWatermarkPosition').val();
        if (pos === 'tile') {
            ctx.font = 'bold 24px "Noto Sans TC", sans-serif';
            ctx.rotate((-25 * Math.PI) / 180);
            for (let x = -w; x < w * 2; x += 320) {
                for (let y = -h; y < h * 2; y += 180) {
                    ctx.fillText(mainText, x, y);
                }
            }
        } else {
            let x = w - 40, y = h - 50;
            ctx.textAlign = 'right';
            if (pos === 'bottom-left') { x = 40; ctx.textAlign = 'left'; }
            ctx.font = 'bold 26px "Noto Sans TC", sans-serif';
            ctx.fillText(mainText, x, y);
            if (subText) {
                ctx.font = '16px "Noto Sans TC", sans-serif';
                ctx.fillText(subText, x, y + 24);
            }
        }
        ctx.restore();
    },

    drawQrCode: function(ctx, w, h) {
        const size = 80;
        const x = w - size - 30;
        const y = h - size - 90;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x, y, size, size);
        ctx.fillStyle = '#0a0614';
        ctx.fillRect(x + 6, y + 6, size - 12, size - 12);
        ctx.fillStyle = '#c084fc';
        ctx.font = '10px "Noto Sans TC"';
        ctx.textAlign = 'center';
        ctx.fillText('掃碼諮詢', x + size / 2, y + size + 14);
    },

    toggleDiffHeatmap: function() {
        const canvas = document.getElementById('mainStudioCanvas');
        const ctx = canvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
            const lsb = (data[i + 2] & 1) * 255;
            data[i] = lsb;
            data[i + 1] = 0;
            data[i + 2] = lsb;
        }
        ctx.putImageData(imgData, 0, 0);
        AppToast.success("已切換為【微擾差分熱圖】！紫光螢光點為隱形簽章的空間分佈。");
    },

    exportDownload: function() {
        const canvas = document.getElementById('mainStudioCanvas');
        const ctx = canvas.getContext('2d');

        // 若啟用隱形盲標，在導出前寫入 LSB
        if ($('#chkEnableBlindWatermark').is(':checked')) {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const partnerInfo = $('#partnerSelect').val().split('|');
            const payload = JSON.stringify({
                uid: partnerInfo[0],
                name: partnerInfo[1],
                rank: partnerInfo[2],
                tag: $('#customTag').val().trim(),
                time: new Date().toISOString()
            });

            StegoEngine.encode(imgData, payload);
            ctx.putImageData(imgData, 0, 0);

            this.addAuditLog('LOG-' + Math.random().toString(36).substr(2, 6).toUpperCase(), '<span class="badge bg-primary">盲標簽章</span>', partnerInfo[1], partnerInfo[0], $('#customTag').val(), '2-Bit', '簽章注入完成');
        }

        const format = $('input[name="exportFormat"]:checked').val();
        const quality = $('#rangeQuality').val() / 100;
        const link = document.createElement('a');
        link.download = `${this.originalFileName}-signed.${format === 'image/png' ? 'png' : 'webp'}`;
        link.href = canvas.toDataURL(format, quality);
        link.click();
    },

    executeForensicScan: function() {
        const self = this;
        const canvas = document.getElementById('mainStudioCanvas');
        const ctx = canvas.getContext('2d');
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        self.logTerminal("> 正在掃描空間域 Blue 通道 LSB 矩陣...");

        setTimeout(() => {
            try {
                const raw = StegoEngine.decode(imgData);
                if (raw) {
                    const p = JSON.parse(raw);
                    self.logTerminal(`[MATCH SUCCESS] 成功擷取經銷商簽章！`, 'success');
                    $('#resPartnerName').text(p.name);
                    $('#resPartnerId').text(p.uid);
                    $('#resPartnerRank').text(p.rank);
                    $('#resTimestamp').text(p.time);
                    $('#forensicResultCard').removeClass('d-none');

                    self.addAuditLog('SCAN-' + Math.random().toString(36).substr(2, 6).toUpperCase(), '<span class="badge bg-danger">反諜鑑識</span>', p.name, p.uid, p.tag, '萃取成功', '<span class="text-danger fw-bold">鎖定源頭</span>');
                } else {
                    self.logTerminal("[FAILED] 未在圖檔中偵測到有效簽章。", 'danger');
                    AppToast.error("未在此圖檔中發現相符的機密盲浮水印簽章。");
                }
            } catch (e) {
                self.logTerminal(`[ERROR] 解析毀損：${e.message}`, 'danger');
            }
        }, 400);
    },

    logTerminal: function(text, type = 'normal') {
        const t = $('#forensicTerminal');
        const cls = type === 'success' ? 'text-success-glow' : (type === 'danger' ? 'text-danger-glow' : '');
        t.append(`<span class="${cls}">${text}</span>\n`);
        t.scrollTop(t[0].scrollHeight);
    },

    updateSizeEstimation: function() {
        const canvas = document.getElementById('mainStudioCanvas');
        const format = $('input[name="exportFormat"]:checked').val();
        const quality = $('#rangeQuality').val() / 100;
        try {
            const dataUrl = canvas.toDataURL(format, quality);
            const bytes = (dataUrl.length * 3) / 4;
            $('#lblCompressedSize').text((bytes / 1024).toFixed(0) + ' KB');
        } catch(e) {}
    },

    initDataTable: function() {
        this.dataTableForensicLogs = $('#tableForensicLogs').DataTable({
            data: [],
            columns: [
                { data: 'id' },
                { data: 'mode' },
                { data: 'name' },
                { data: 'uid' },
                { data: 'tag' },
                { data: 'depth' },
                { data: 'time' },
                { data: 'status' }
            ],
            scrollX: true,
            autoWidth: true,
            responsive: false,
            pageLength: 5,
            lengthChange: false,
            searching: true,
            ordering: false,
            language: {
                search: "_INPUT_",
                searchPlaceholder: "檢索稽核日誌...",
                info: "顯示 _START_ 到 _END_ 筆，共 _TOTAL_ 筆",
                paginate: { next: '<i class="fa-solid fa-chevron-right"></i>', previous: '<i class="fa-solid fa-chevron-left"></i>' },
                emptyTable: "尚無簽章鑑識記錄"
            }
        });
    },

    addAuditLog: function(id, mode, name, uid, tag, depth, status) {
        this.dataTableForensicLogs.rows.add([{
            id: `<code class="text-info">${id}</code>`,
            mode: mode,
            name: `<span class="fw-semibold text-light">${name}</span>`,
            uid: `<code>${uid}</code>`,
            tag: `<span class="small text-muted">${tag}</span>`,
            depth: depth,
            time: `<span class="small text-muted">${new Date().toLocaleTimeString()}</span>`,
            status: status
        }]).draw(false);
    }
};

function loadSample(type) {
    AppToast.success(`已載入葡眾「${type}」官方樣板！`);
    UnifiedStudio.render();
}

window.addEventListener('AppReady', function () {
    UnifiedStudio.init();
});

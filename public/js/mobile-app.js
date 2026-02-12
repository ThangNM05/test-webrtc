// ─── Mobile App ────────────────────────────────────────────────────
(function () {
    'use strict';

    // DOM Elements
    const statusBar = document.getElementById('statusBar');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const scannerSection = document.getElementById('scannerSection');
    const connectedInfo = document.getElementById('connectedInfo');
    const connectCard = document.getElementById('connectCard');
    const receivedCard = document.getElementById('receivedCard');
    const receivedCount = document.getElementById('receivedCount');
    const receivedFilesList = document.getElementById('receivedFilesList');
    const emptyState = document.getElementById('emptyState');
    const videoContainer = document.getElementById('videoContainer');
    const scannerVideo = document.getElementById('scannerVideo');
    const startScanBtn = document.getElementById('startScanBtn');
    const poolIdInput = document.getElementById('poolIdInput');
    const joinBtn = document.getElementById('joinBtn');
    const toastContainer = document.getElementById('toastContainer');

    // State
    let ws = null;
    let webrtcManager = null;
    let scanning = false;
    let scanInterval = null;
    let stream = null;
    let receivedFiles = [];
    let isConnected = false;

    // ─── Initialize ────────────────────────────────────────────────
    function init() {
        // Check URL for pool ID parameter
        const urlParams = new URLSearchParams(window.location.search);
        const poolFromUrl = urlParams.get('pool');

        if (poolFromUrl) {
            poolIdInput.value = poolFromUrl;
            updateStatus('waiting', 'Connecting to pool...');
            joinPool(poolFromUrl);
        } else {
            updateStatus('waiting', 'Scan QR or enter Pool ID');
        }

        setupEventListeners();
    }

    function setupEventListeners() {
        startScanBtn.addEventListener('click', toggleScanner);
        joinBtn.addEventListener('click', () => {
            const id = poolIdInput.value.trim();
            if (id) joinPool(id);
        });
        poolIdInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                const id = poolIdInput.value.trim();
                if (id) joinPool(id);
            }
        });
    }

    // ─── QR Scanner ────────────────────────────────────────────────
    async function toggleScanner() {
        if (scanning) {
            stopScanner();
            return;
        }

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'environment' }
            });
            scannerVideo.srcObject = stream;
            scanning = true;
            startScanBtn.textContent = '⏹️ Stop Scanner';
            startScanBtn.classList.add('btn--danger');
            startScanBtn.classList.remove('btn--primary');
            videoContainer.style.display = 'block';

            // Start scanning frames
            scanInterval = setInterval(scanFrame, 300);
        } catch (err) {
            console.error('Camera error:', err);
            showToast('❌ Cannot access camera. Please use manual input.', 'error');
        }
    }

    function stopScanner() {
        scanning = false;
        if (scanInterval) {
            clearInterval(scanInterval);
            scanInterval = null;
        }
        if (stream) {
            stream.getTracks().forEach(t => t.stop());
            stream = null;
        }
        scannerVideo.srcObject = null;
        startScanBtn.textContent = '📷 Start Camera Scan';
        startScanBtn.classList.remove('btn--danger');
        startScanBtn.classList.add('btn--primary');
        videoContainer.style.display = 'none';
    }

    function scanFrame() {
        if (!scanning || !scannerVideo.videoWidth) return;

        const canvas = document.createElement('canvas');
        canvas.width = scannerVideo.videoWidth;
        canvas.height = scannerVideo.videoHeight;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(scannerVideo, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

        const code = jsQR(imageData.data, imageData.width, imageData.height);
        if (code && code.data) {
            // Try to extract pool ID from URL
            let poolId = code.data;
            try {
                const url = new URL(code.data);
                const p = url.searchParams.get('pool');
                if (p) poolId = p;
            } catch (e) {
                // Not a URL, use raw data
            }

            stopScanner();
            poolIdInput.value = poolId;
            joinPool(poolId);
            showToast('📱 QR Code detected!', 'success');
        }
    }

    // ─── WebSocket & Pool Join ─────────────────────────────────────
    function joinPool(poolId) {
        updateStatus('waiting', 'Connecting...');

        const wsUrl = getWSUrl();
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
            ws.send(JSON.stringify({ type: 'join-pool', poolId }));
        };

        ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            handleWSMessage(message);
        };

        ws.onclose = () => {
            if (isConnected) {
                updateStatus('error', 'Disconnected from server');
                showToast('⚠️ Connection lost', 'error');
                isConnected = false;
            }
        };

        ws.onerror = (err) => {
            console.error('WebSocket error:', err);
            showToast('❌ Connection failed', 'error');
        };
    }

    function handleWSMessage(message) {
        switch (message.type) {
            case 'pool-joined':
                updateStatus('waiting', 'Joined pool. Setting up P2P connection...');
                showToast('✅ Joined pool: ' + message.poolId, 'success');
                break;

            case 'offer':
                // Received WebRTC offer from web client
                initWebRTC(message.sdp);
                break;

            case 'ice-candidate':
                if (webrtcManager) {
                    webrtcManager.handleIceCandidate(message.candidate);
                }
                break;

            case 'peer-disconnected':
                isConnected = false;
                updateStatus('error', 'Computer disconnected');
                showToast('🖥️ Computer disconnected', 'error');
                showConnectUI();
                if (webrtcManager) {
                    webrtcManager.close();
                    webrtcManager = null;
                }
                break;

            case 'error':
                showToast(`Error: ${message.message}`, 'error');
                updateStatus('error', message.message);
                showConnectUI();
                break;
        }
    }

    // ─── WebRTC ────────────────────────────────────────────────────
    async function initWebRTC(offerSdp) {
        webrtcManager = new WebRTCManager(
            ws,
            'mobile',
            onFileReceived,
            onTransferProgress,
            onConnectionStateChange
        );

        await webrtcManager.handleOffer(offerSdp);
    }

    function onFileReceived(file) {
        console.log('File received:', file.name, formatFileSize(file.size));
        receivedFiles.push(file);
        renderReceivedFile(file);
        updateReceivedCount();
        showToast(`📥 Received: ${file.name}`, 'success');

        // Vibrate if supported
        if (navigator.vibrate) {
            navigator.vibrate(200);
        }
    }

    function onTransferProgress(fileId, progress) {
        const progressEl = document.getElementById(`mobile-progress-${fileId}`);
        if (progressEl) {
            progressEl.style.width = `${progress}%`;
        }

        // Update connected info subtitle
        const subtitle = connectedInfo.querySelector('.connected-info__subtitle');
        if (subtitle && progress < 100) {
            subtitle.textContent = `Receiving file... ${Math.round(progress)}%`;
        } else if (subtitle && progress >= 100) {
            subtitle.textContent = 'Transfer complete!';
            setTimeout(() => {
                subtitle.textContent = 'Waiting for files...';
            }, 2000);
        }
    }

    function onConnectionStateChange(state) {
        console.log('Mobile connection state:', state);
        if (state === 'connected') {
            isConnected = true;
            updateStatus('connected', 'Connected to computer');
            showConnectedUI();
        } else if (state === 'disconnected' || state === 'failed') {
            isConnected = false;
            updateStatus('error', 'Connection lost');
        }
    }

    // ─── UI State Management ───────────────────────────────────────
    function showConnectedUI() {
        scannerSection.style.display = 'none';
        connectedInfo.style.display = 'block';
        receivedCard.style.display = 'block';
        emptyState.style.display = receivedFiles.length === 0 ? 'block' : 'none';
        stopScanner();
    }

    function showConnectUI() {
        scannerSection.style.display = 'block';
        connectedInfo.style.display = 'none';
    }

    // ─── Render Received Files ─────────────────────────────────────
    function renderReceivedFile(file) {
        emptyState.style.display = 'none';
        receivedCard.style.display = 'block';

        const card = document.createElement('div');
        card.className = 'received-file-card';
        card.id = `received-${file.id}`;

        // Preview
        let previewHtml = '';
        if (isImageFile(file.name)) {
            previewHtml = `<img src="${file.url}" alt="${file.name}">`;
        } else {
            previewHtml = `<span class="received-file-card__preview-icon">${getFileIcon(file.name)}</span>`;
        }

        card.innerHTML = `
      <div class="received-file-card__preview">
        ${previewHtml}
      </div>
      <div class="received-file-card__info">
        <span class="received-file-card__name" title="${file.name}">${file.name}</span>
        <span class="received-file-card__size">${formatFileSize(file.size)}</span>
      </div>
      <div class="file-item__progress" style="margin-top:8px;">
        <div class="file-item__progress-bar" id="mobile-progress-${file.id}" style="width:100%"></div>
      </div>
      <div class="received-file-card__actions">
        <button class="btn btn--download" onclick="downloadFile('${file.id}')">
          💾 Save
        </button>
        <button class="btn btn--ghost" onclick="previewFile('${file.id}')" title="Preview">
          👁️
        </button>
      </div>
    `;

        receivedFilesList.prepend(card);
    }

    function updateReceivedCount() {
        receivedCount.textContent = receivedFiles.length;
    }

    // ─── File Actions (Global) ────────────────────────────────────
    window.downloadFile = function (id) {
        const file = receivedFiles.find(f => f.id === id);
        if (!file) return;

        const a = document.createElement('a');
        a.href = file.url;
        a.download = file.name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        showToast(`💾 Downloading ${file.name}...`, 'info');
    };

    window.previewFile = function (id) {
        const file = receivedFiles.find(f => f.id === id);
        if (!file) return;
        window.open(file.url, '_blank');
    };

    // ─── Status UI ─────────────────────────────────────────────────
    function updateStatus(state, text) {
        statusDot.className = 'status-dot';
        statusBar.className = 'status-bar';

        switch (state) {
            case 'waiting':
                statusDot.classList.add('status-dot--waiting');
                break;
            case 'connected':
                statusDot.classList.add('status-dot--connected');
                statusBar.classList.add('status-bar--connected');
                break;
            case 'error':
                statusDot.classList.add('status-dot--error');
                break;
        }
        statusText.textContent = text;
    }

    // ─── Toast ─────────────────────────────────────────────────────
    function showToast(message, type = 'info') {
        const toast = document.createElement('div');
        toast.className = `toast toast--${type}`;
        toast.textContent = message;
        toastContainer.appendChild(toast);

        setTimeout(() => {
            toast.style.animation = 'toastOut 0.3s ease-out forwards';
            setTimeout(() => toast.remove(), 300);
        }, 3500);
    }

    // ─── Start ─────────────────────────────────────────────────────
    init();
})();

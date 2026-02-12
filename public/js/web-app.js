// ─── Web (Desktop) App ─────────────────────────────────────────────
(function () {
    'use strict';

    // DOM Elements
    const statusBar = document.getElementById('statusBar');
    const statusDot = document.getElementById('statusDot');
    const statusText = document.getElementById('statusText');
    const uploadZone = document.getElementById('uploadZone');
    const fileInput = document.getElementById('fileInput');
    const fileList = document.getElementById('fileList');
    const fileCount = document.getElementById('fileCount');
    const qrSection = document.getElementById('qrSection');
    const qrCanvas = document.getElementById('qrCanvas');
    const poolIdDisplay = document.getElementById('poolIdDisplay');
    const connectedInfo = document.getElementById('connectedInfo');
    const toastContainer = document.getElementById('toastContainer');

    // State
    let ws = null;
    let webrtcManager = null;
    let poolId = null;
    let isConnected = false;
    let fileQueue = []; // { file, id, status, progress }

    // ─── Initialize ────────────────────────────────────────────────
    function init() {
        connectWebSocket();
        setupUploadZone();
    }

    // ─── WebSocket Connection ──────────────────────────────────────
    function connectWebSocket() {
        const wsUrl = getWSUrl();
        ws = new WebSocket(wsUrl);

        ws.onopen = () => {
            console.log('WebSocket connected');
            updateStatus('waiting', 'Waiting for connection...');
            // Create a new pool
            ws.send(JSON.stringify({ type: 'create-pool' }));
        };

        ws.onmessage = (event) => {
            const message = JSON.parse(event.data);
            handleWSMessage(message);
        };

        ws.onclose = () => {
            console.log('WebSocket disconnected');
            updateStatus('error', 'Disconnected. Reconnecting...');
            setTimeout(connectWebSocket, 3000);
        };

        ws.onerror = (err) => {
            console.error('WebSocket error:', err);
        };
    }

    function handleWSMessage(message) {
        switch (message.type) {
            case 'pool-created':
                poolId = message.poolId;
                generateQRCode(poolId);
                updateStatus('waiting', 'Waiting for mobile to scan QR...');
                break;

            case 'peer-joined':
                showToast('📱 Mobile device connected!', 'success');
                // Initiate WebRTC connection
                initWebRTC();
                break;

            case 'peer-disconnected':
                isConnected = false;
                updateStatus('waiting', 'Mobile disconnected. Waiting...');
                showQRCode();
                disableUpload();
                showToast('📱 Mobile device disconnected', 'error');
                if (webrtcManager) {
                    webrtcManager.close();
                    webrtcManager = null;
                }
                break;

            case 'answer':
                if (webrtcManager) {
                    webrtcManager.handleAnswer(message.sdp);
                }
                break;

            case 'ice-candidate':
                if (webrtcManager) {
                    webrtcManager.handleIceCandidate(message.candidate);
                }
                break;

            case 'error':
                showToast(`Error: ${message.message}`, 'error');
                break;
        }
    }

    // ─── WebRTC ────────────────────────────────────────────────────
    async function initWebRTC() {
        webrtcManager = new WebRTCManager(
            ws,
            'web',
            onFileReceived,
            onTransferProgress,
            onConnectionStateChange
        );

        await webrtcManager.createOffer();
    }

    function onFileReceived(file) {
        // Web doesn't receive files normally, but handle if needed
        showToast(`Received: ${file.name}`, 'info');
    }

    function onTransferProgress(fileId, progress) {
        updateFileProgress(fileId, progress);
    }

    function onConnectionStateChange(state) {
        console.log('Connection state:', state);
        if (state === 'connected') {
            isConnected = true;
            updateStatus('connected', 'Connected to mobile device');
            enableUpload();
            hideQRCode();
        } else if (state === 'disconnected' || state === 'failed' || state === 'closed') {
            isConnected = false;
            updateStatus('waiting', 'Connection lost. Waiting...');
            showQRCode();
            disableUpload();
        }
    }

    // ─── QR Code ───────────────────────────────────────────────────
    function generateQRCode(poolId) {
        const mobileUrl = `${window.location.origin}/mobile?pool=${poolId}`;
        qrCanvas.innerHTML = '';

        try {
            const qr = qrcode(0, 'M');
            qr.addData(mobileUrl);
            qr.make();

            const img = document.createElement('img');
            img.src = qr.createDataURL(8, 4);
            img.alt = 'QR Code';
            img.style.width = '240px';
            img.style.height = '240px';
            img.style.imageRendering = 'pixelated';
            qrCanvas.appendChild(img);
        } catch (error) {
            console.error('QR generation error:', error);
            qrCanvas.innerHTML = '<p style="color:red;">Failed to generate QR code</p>';
        }

        poolIdDisplay.textContent = `Pool: ${poolId}`;
    }

    function showQRCode() {
        qrSection.style.display = 'block';
        connectedInfo.style.display = 'none';
    }

    function hideQRCode() {
        qrSection.style.display = 'none';
        connectedInfo.style.display = 'block';
    }

    // ─── Upload Zone ───────────────────────────────────────────────
    function setupUploadZone() {
        uploadZone.addEventListener('click', () => {
            if (!isConnected) return;
            fileInput.click();
        });

        fileInput.addEventListener('change', (e) => {
            handleFiles(e.target.files);
            fileInput.value = '';
        });

        uploadZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            if (!isConnected) return;
            uploadZone.classList.add('upload-zone--dragover');
        });

        uploadZone.addEventListener('dragleave', () => {
            uploadZone.classList.remove('upload-zone--dragover');
        });

        uploadZone.addEventListener('drop', (e) => {
            e.preventDefault();
            uploadZone.classList.remove('upload-zone--dragover');
            if (!isConnected) return;
            handleFiles(e.dataTransfer.files);
        });
    }

    function enableUpload() {
        uploadZone.classList.remove('upload-zone--disabled');
        uploadZone.querySelector('.upload-zone__hint').textContent = 'Supports all file types';
    }

    function disableUpload() {
        uploadZone.classList.add('upload-zone--disabled');
        uploadZone.querySelector('.upload-zone__hint').textContent = 'Connect a mobile device first to start transferring';
    }

    // ─── File Handling ─────────────────────────────────────────────
    function handleFiles(files) {
        Array.from(files).forEach(file => {
            const fileId = Date.now().toString(36) + Math.random().toString(36).substring(2);
            const fileEntry = {
                file,
                id: fileId,
                status: 'queued', // queued, sending, sent, error
                progress: 0
            };
            fileQueue.push(fileEntry);
            renderFileItem(fileEntry);
            sendFile(fileEntry);
        });
        updateFileCount();
    }

    async function sendFile(fileEntry) {
        if (!webrtcManager || !isConnected) {
            fileEntry.status = 'error';
            updateFileItemUI(fileEntry);
            showToast(`Failed to send ${fileEntry.file.name}: Not connected`, 'error');
            return;
        }

        try {
            fileEntry.status = 'sending';
            updateFileItemUI(fileEntry);

            const realFileId = await webrtcManager.sendFile(fileEntry.file);
            // Map internal id
            fileEntry.realFileId = realFileId;
            fileEntry.status = 'sent';
            fileEntry.progress = 100;
            updateFileItemUI(fileEntry);
            showToast(`✅ ${fileEntry.file.name} sent successfully!`, 'success');
        } catch (err) {
            console.error('Send error:', err);
            fileEntry.status = 'error';
            updateFileItemUI(fileEntry);
            showToast(`❌ Failed to send ${fileEntry.file.name}`, 'error');
        }
    }

    // ─── File List UI ──────────────────────────────────────────────
    function renderFileItem(fileEntry) {
        const div = document.createElement('div');
        div.className = 'file-item';
        div.id = `file-${fileEntry.id}`;
        div.innerHTML = `
      <div class="file-item__icon">${getFileIcon(fileEntry.file.name)}</div>
      <div class="file-item__info">
        <div class="file-item__name">${fileEntry.file.name}</div>
        <div class="file-item__size">${formatFileSize(fileEntry.file.size)}</div>
        <div class="file-item__progress">
          <div class="file-item__progress-bar" id="progress-${fileEntry.id}" style="width:0%"></div>
        </div>
      </div>
      <div class="file-item__actions">
        <span class="file-item__status" id="status-${fileEntry.id}">⏳</span>
        <button class="btn btn--ghost" onclick="removeFile('${fileEntry.id}')" title="Remove">✕</button>
      </div>
    `;
        fileList.prepend(div);
    }

    function updateFileItemUI(fileEntry) {
        const statusEl = document.getElementById(`status-${fileEntry.id}`);
        const progressEl = document.getElementById(`progress-${fileEntry.id}`);

        if (!statusEl || !progressEl) return;

        progressEl.style.width = `${fileEntry.progress}%`;

        switch (fileEntry.status) {
            case 'queued':
                statusEl.textContent = '⏳';
                break;
            case 'sending':
                statusEl.textContent = '📡';
                break;
            case 'sent':
                statusEl.textContent = '✅';
                progressEl.style.width = '100%';
                break;
            case 'error':
                statusEl.textContent = '❌';
                break;
        }
    }

    function updateFileProgress(fileId, progress) {
        // Try to find the file by its realFileId or id
        const entry = fileQueue.find(f => f.realFileId === fileId || f.id === fileId);
        if (entry) {
            entry.progress = progress;
            updateFileItemUI(entry);
        }
    }

    function updateFileCount() {
        fileCount.textContent = fileQueue.length;
    }

    // Global function for remove button
    window.removeFile = function (id) {
        const idx = fileQueue.findIndex(f => f.id === id);
        if (idx !== -1) fileQueue.splice(idx, 1);
        const el = document.getElementById(`file-${id}`);
        if (el) el.remove();
        updateFileCount();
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

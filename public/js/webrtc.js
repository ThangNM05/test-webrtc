// ─── WebRTC Connection Manager ─────────────────────────────────────
class WebRTCManager {
    constructor(ws, role, onFileReceived, onProgress, onConnectionChange) {
        this.ws = ws;
        this.role = role; // 'web' or 'mobile'
        this.pc = null;
        this.dataChannel = null;
        this.onFileReceived = onFileReceived;
        this.onProgress = onProgress;
        this.onConnectionChange = onConnectionChange;

        // Receiving state
        this.receivingFile = null;
        this.receivedChunks = [];
        this.receivedSize = 0;
    }

    async createConnection() {
        this.pc = new RTCPeerConnection(RTC_CONFIG);

        this.pc.onicecandidate = (event) => {
            if (event.candidate) {
                this.ws.send(JSON.stringify({
                    type: 'ice-candidate',
                    candidate: event.candidate
                }));
            }
        };

        this.pc.onconnectionstatechange = () => {
            const state = this.pc.connectionState;
            console.log('WebRTC connection state:', state);
            if (this.onConnectionChange) {
                this.onConnectionChange(state);
            }
        };

        this.pc.ondatachannel = (event) => {
            console.log('Data channel received');
            this.dataChannel = event.channel;
            this.setupDataChannel();
        };
    }

    async createOffer() {
        await this.createConnection();

        this.dataChannel = this.pc.createDataChannel('fileTransfer', {
            ordered: true,
        });
        this.setupDataChannel();

        const offer = await this.pc.createOffer();
        await this.pc.setLocalDescription(offer);

        this.ws.send(JSON.stringify({
            type: 'offer',
            sdp: offer
        }));
    }

    async handleOffer(sdp) {
        await this.createConnection();
        await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));

        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);

        this.ws.send(JSON.stringify({
            type: 'answer',
            sdp: answer
        }));
    }

    async handleAnswer(sdp) {
        await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    }

    async handleIceCandidate(candidate) {
        if (this.pc) {
            await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
    }

    setupDataChannel() {
        this.dataChannel.binaryType = 'arraybuffer';

        this.dataChannel.onopen = () => {
            console.log('Data channel open');
            if (this.onConnectionChange) {
                this.onConnectionChange('connected');
            }
        };

        this.dataChannel.onclose = () => {
            console.log('Data channel closed');
            if (this.onConnectionChange) {
                this.onConnectionChange('disconnected');
            }
        };

        this.dataChannel.onmessage = (event) => {
            this.handleDataChannelMessage(event);
        };
    }

    handleDataChannelMessage(event) {
        if (typeof event.data === 'string') {
            const message = JSON.parse(event.data);
            if (message.type === 'file-meta') {
                // Start receiving a new file
                this.receivingFile = {
                    name: message.name,
                    size: message.size,
                    mimeType: message.mimeType,
                    id: message.id
                };
                this.receivedChunks = [];
                this.receivedSize = 0;
                console.log(`Receiving file: ${message.name} (${formatFileSize(message.size)})`);
            } else if (message.type === 'file-complete') {
                // File transfer complete
                const blob = new Blob(this.receivedChunks, { type: this.receivingFile.mimeType });
                if (this.onFileReceived) {
                    this.onFileReceived({
                        ...this.receivingFile,
                        blob: blob,
                        url: URL.createObjectURL(blob)
                    });
                }
                this.receivingFile = null;
                this.receivedChunks = [];
                this.receivedSize = 0;
            }
        } else {
            // Binary data (file chunk)
            this.receivedChunks.push(event.data);
            this.receivedSize += event.data.byteLength;
            if (this.receivingFile && this.onProgress) {
                const progress = Math.min((this.receivedSize / this.receivingFile.size) * 100, 100);
                this.onProgress(this.receivingFile.id, progress);
            }
        }
    }

    async sendFile(file) {
        if (!this.dataChannel || this.dataChannel.readyState !== 'open') {
            throw new Error('Data channel is not open');
        }

        const fileId = Date.now().toString(36) + Math.random().toString(36).substring(2);

        // Send file metadata
        this.dataChannel.send(JSON.stringify({
            type: 'file-meta',
            id: fileId,
            name: file.name,
            size: file.size,
            mimeType: file.type || 'application/octet-stream'
        }));

        // Read and send file in chunks
        const reader = file.stream().getReader();
        let sentBytes = 0;

        const sendNextChunk = async () => {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                // Split the value into CHUNK_SIZE pieces
                let offset = 0;
                while (offset < value.byteLength) {
                    const chunk = value.slice(offset, offset + CHUNK_SIZE);

                    // Wait if buffer is full
                    while (this.dataChannel.bufferedAmount > MAX_BUFFERED_AMOUNT) {
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }

                    this.dataChannel.send(chunk);
                    sentBytes += chunk.byteLength;
                    offset += chunk.byteLength;

                    if (this.onProgress) {
                        const progress = Math.min((sentBytes / file.size) * 100, 100);
                        this.onProgress(fileId, progress);
                    }
                }
            }
        };

        await sendNextChunk();

        // Signal file transfer complete
        this.dataChannel.send(JSON.stringify({
            type: 'file-complete',
            id: fileId
        }));

        return fileId;
    }

    close() {
        if (this.dataChannel) {
            this.dataChannel.close();
        }
        if (this.pc) {
            this.pc.close();
        }
    }
}

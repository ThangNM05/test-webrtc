// ─── WebRTC Configuration ──────────────────────────────────────────
const RTC_CONFIG = {
    iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
    ]
};

// ─── File Transfer Constants ───────────────────────────────────────
const CHUNK_SIZE = 16384; // 16KB chunks for DataChannel
const MAX_BUFFERED_AMOUNT = 1048576; // 1MB buffer threshold

// ─── File Type Mappings ────────────────────────────────────────────
const FILE_ICONS = {
    // Documents
    'pdf': '📄',
    'doc': '📝', 'docx': '📝',
    'xls': '📊', 'xlsx': '📊',
    'ppt': '📽️', 'pptx': '📽️',
    'txt': '📃',
    'csv': '📊',
    // Images
    'jpg': '🖼️', 'jpeg': '🖼️', 'png': '🖼️',
    'gif': '🖼️', 'svg': '🖼️', 'webp': '🖼️',
    'bmp': '🖼️', 'ico': '🖼️',
    // Videos
    'mp4': '🎬', 'avi': '🎬', 'mov': '🎬',
    'mkv': '🎬', 'webm': '🎬',
    // Audio
    'mp3': '🎵', 'wav': '🎵', 'flac': '🎵',
    'aac': '🎵', 'ogg': '🎵',
    // Archives
    'zip': '📦', 'rar': '📦', '7z': '📦',
    'tar': '📦', 'gz': '📦',
    // Code
    'js': '💻', 'ts': '💻', 'py': '💻',
    'html': '🌐', 'css': '🎨',
    'json': '📋', 'xml': '📋',
    // Default
    'default': '📎'
};

// ─── Utility Functions ─────────────────────────────────────────────
function getFileIcon(filename) {
    const ext = filename.split('.').pop().toLowerCase();
    return FILE_ICONS[ext] || FILE_ICONS['default'];
}

function formatFileSize(bytes) {
    if (bytes === 0) return '0 B';
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return (bytes / Math.pow(1024, i)).toFixed(2) + ' ' + sizes[i];
}

function getFileExtension(filename) {
    return filename.split('.').pop().toLowerCase();
}

function isImageFile(filename) {
    const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'bmp', 'ico'];
    return imageExts.includes(getFileExtension(filename));
}

function getWSUrl() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}`;
}

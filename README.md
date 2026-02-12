# 🖨️ Smart Printer — P2P File Transfer

Transfer files seamlessly between your computer and mobile device using WebRTC peer-to-peer technology.

## Features

- 📡 **WebRTC P2P**: Direct file transfer, no server relay
- 📱 **QR Code Scanning**: Mobile scans QR to join the same transfer pool
- ⚡ **Real-time Progress**: Live transfer progress tracking
- 🔒 **Private**: Files go directly between devices (not through server)
- 📂 **All File Types**: Support for any file type and size

## Architecture

```
Web Browser ──WebSocket──► Signaling Server ◄──WebSocket── Mobile Browser
                              (Node.js)
Web Browser ◄───WebRTC DataChannel (P2P)───► Mobile Browser
```

- **Signaling Server**: Manages pools/rooms, relays SDP offers/answers and ICE candidates
- **WebRTC DataChannel**: Direct P2P file transfer with chunking
- **WebSocket**: Only used for signaling, not for file data

## Project Structure

```
li006-smart-printer-web/
├── package.json              # Dependencies & scripts
├── .gitignore
├── README.md
├── server/
│   └── index.js              # Express + WebSocket signaling server
└── public/
    ├── index.html            # Web (desktop) page
    ├── mobile.html           # Mobile page
    ├── css/
    │   └── styles.css        # Design system & all styles
    └── js/
        ├── constants.js      # Shared constants & utilities
        ├── webrtc.js         # WebRTC connection manager
        ├── web-app.js        # Web client logic
        └── mobile-app.js     # Mobile client logic
```

## Getting Started

```bash
# Install dependencies
npm install

# Start the server
npm start

# Open in browser
# Web:    http://localhost:3000
# Mobile: http://localhost:3000/mobile
```

## How It Works

1. **Web** opens the app → creates a "pool" → displays QR code
2. **Mobile** scans QR → joins the same pool via WebSocket
3. **Signaling**: SDP offer/answer and ICE candidates exchanged via WebSocket
4. **WebRTC DataChannel** established → direct P2P connection
5. **File Transfer**: Web uploads file → chunks sent via DataChannel → Mobile receives and displays

## Tech Stack

- **Server**: Node.js, Express, ws (WebSocket)
- **Client**: Vanilla JavaScript, WebRTC API
- **QR**: qrcode.js (generation), jsQR (scanning)
- **Styling**: Custom CSS with glassmorphism design

const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Serve static files
app.use(express.static(path.join(__dirname, '..', 'public')));

// Serve mobile page
app.get('/mobile', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'mobile.html'));
});

// Serve web (desktop) page
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// ─── Pool Management ───────────────────────────────────────────────
// Pool structure: { poolId: { web: wsConnection, mobile: wsConnection } }
const pools = new Map();

wss.on('connection', (ws) => {
  let currentPoolId = null;
  let currentRole = null;

  ws.on('message', (data) => {
    try {
      const message = JSON.parse(data);
      handleMessage(ws, message);
    } catch (err) {
      console.error('Invalid message:', err);
    }
  });

  ws.on('close', () => {
    if (currentPoolId && pools.has(currentPoolId)) {
      const pool = pools.get(currentPoolId);
      const otherRole = currentRole === 'web' ? 'mobile' : 'web';

      // Notify the other peer about disconnection
      if (pool[otherRole] && pool[otherRole].readyState === 1) {
        pool[otherRole].send(JSON.stringify({
          type: 'peer-disconnected',
          role: currentRole
        }));
      }

      // Remove this peer from pool
      pool[currentRole] = null;

      // If both peers are gone, clean up the pool
      if (!pool.web && !pool.mobile) {
        pools.delete(currentPoolId);
        console.log(`Pool ${currentPoolId} removed`);
      }
    }
  });

  function handleMessage(ws, message) {
    switch (message.type) {
      case 'create-pool': {
        // Web client creates a new pool
        const poolId = uuidv4().substring(0, 8);
        pools.set(poolId, { web: ws, mobile: null });
        currentPoolId = poolId;
        currentRole = 'web';
        ws.send(JSON.stringify({ type: 'pool-created', poolId }));
        console.log(`Pool created: ${poolId}`);
        break;
      }

      case 'join-pool': {
        // Mobile client joins an existing pool
        const { poolId } = message;
        if (!pools.has(poolId)) {
          ws.send(JSON.stringify({ type: 'error', message: 'Pool not found' }));
          return;
        }
        const pool = pools.get(poolId);
        if (pool.mobile) {
          ws.send(JSON.stringify({ type: 'error', message: 'Pool is full' }));
          return;
        }
        pool.mobile = ws;
        currentPoolId = poolId;
        currentRole = 'mobile';

        ws.send(JSON.stringify({ type: 'pool-joined', poolId }));

        // Notify web client that mobile has joined
        if (pool.web && pool.web.readyState === 1) {
          pool.web.send(JSON.stringify({ type: 'peer-joined', role: 'mobile' }));
        }
        console.log(`Mobile joined pool: ${poolId}`);
        break;
      }

      // WebRTC Signaling
      case 'offer':
      case 'answer':
      case 'ice-candidate': {
        if (!currentPoolId || !pools.has(currentPoolId)) return;
        const pool = pools.get(currentPoolId);
        const targetRole = currentRole === 'web' ? 'mobile' : 'web';
        const target = pool[targetRole];
        if (target && target.readyState === 1) {
          target.send(JSON.stringify(message));
        }
        break;
      }

      // Fallback: relay file metadata via WebSocket (for small info)
      case 'file-meta':
      case 'file-chunk':
      case 'file-complete':
      case 'transfer-progress': {
        if (!currentPoolId || !pools.has(currentPoolId)) return;
        const pool2 = pools.get(currentPoolId);
        const targetRole2 = currentRole === 'web' ? 'mobile' : 'web';
        const target2 = pool2[targetRole2];
        if (target2 && target2.readyState === 1) {
          target2.send(JSON.stringify(message));
        }
        break;
      }

      default:
        console.log('Unknown message type:', message.type);
    }
  }
});

// ─── Start Server ──────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n🚀 Smart Printer Server running on http://localhost:${PORT}`);
  console.log(`📱 Mobile page: http://localhost:${PORT}/mobile`);
  console.log(`🖥️  Web page:    http://localhost:${PORT}/\n`);
});

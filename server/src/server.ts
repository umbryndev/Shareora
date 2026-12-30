import http from 'http';
import crypto from 'crypto';
import os from 'os';
import express from 'express';
import cors from 'cors';
import { WebSocketServer, WebSocket } from 'ws';
import { SessionConfig, DeviceInfo, SignalingMessage } from './types';

interface ConnectedPeer {
  ws: WebSocket;
  peerId: string;
  sessionId: string;
  device: DeviceInfo;
  isHost: boolean;
  clientIp: string;
}

interface SessionRoom {
  config: SessionConfig;
  hostPeerId: string;
  peers: Map<string, ConnectedPeer>;
  virtualIndex: any;
  lastActiveAt: number;
}

const MAX_SESSIONS = 5000;
const MAX_WS_PAYLOAD_BYTES = 16 * 1024 * 1024; // 16 MiB
const MAX_BINARY_HEADER_BYTES = 64 * 1024; // 64 KiB
const MAX_VIRTUAL_INDEX_BYTES = 4 * 1024 * 1024; // 4 MiB
const IDLE_SESSION_TTL_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_RATE_WINDOW_MS = 60 * 1000;
const MAX_SESSIONS_PER_IP_WINDOW = 20;
const SESSION_LOOKUP_WINDOW_MS = 60 * 1000;
const MAX_SESSION_LOOKUPS_PER_IP = 60;
const AUTH_FAIL_WINDOW_MS = 60 * 1000;
const MAX_AUTH_FAILS_PER_IP = 10;
const MAX_AUTH_FAILS_PER_SESSION = 15;
const AUTH_PROOF_MAX_SKEW_MS = 5 * 60 * 1000;
const WS_RATE_WINDOW_MS = 10 * 1000;
const MAX_WS_MSGS_PER_WINDOW = 500;
const MAX_WS_RELAY_BYTES_PER_WINDOW = 64 * 1024 * 1024; // 64 MiB per 10s

const app = express();

const trustProxyRaw = process.env.TRUST_PROXY?.trim();
const isTrustProxyEnabled = Boolean(trustProxyRaw && trustProxyRaw !== '0' && trustProxyRaw !== 'false');
const trustProxyHops = trustProxyRaw && /^\d+$/.test(trustProxyRaw) ? Math.max(1, Number(trustProxyRaw)) : 1;
if (trustProxyRaw === 'true') {
  app.set('trust proxy', true);
} else if (trustProxyRaw && /^\d+$/.test(trustProxyRaw)) {
  app.set('trust proxy', Number(trustProxyRaw));
}

function isLocalOrLanOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    return false;
  } catch {
    return false;
  }
}

const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (allowedOrigins.length > 0) {
    return allowedOrigins.includes('*') || allowedOrigins.includes(normalized);
  }
  // In development without explicit CORS_ORIGIN, allow only localhost/loopback and private LAN origins
  if (process.env.NODE_ENV !== 'production') {
    return isLocalOrLanOrigin(normalized);
  }
  // In production without explicit CORS_ORIGIN, allow deployed frontends; set CORS_ORIGIN to restrict
  return true;
}

app.use(
  cors({
    origin: (origin, callback) => callback(null, isOriginAllowed(origin)),
  })
);
app.use(express.json({ limit: '1mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  maxPayload: MAX_WS_PAYLOAD_BYTES,
  verifyClient: (info, done) => {
    if (!isOriginAllowed(info.origin)) {
      done(false, 403, 'Origin not allowed');
      return;
    }
    done(true);
  },
});

const sessions = new Map<string, SessionRoom>();
const sessionCreationHits = new Map<string, { count: number; resetAt: number }>();
const sessionLookupHits = new Map<string, { count: number; resetAt: number }>();
const authFailureHits = new Map<string, { count: number; resetAt: number }>();
const sessionAuthFailureHits = new Map<string, { count: number; resetAt: number }>();
const usedAuthProofs = new Map<string, number>();

function getClientIp(req: { ip?: string; headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } }): string {
  if (req.ip) return req.ip;
  if (isTrustProxyEnabled) {
    const forwarded = req.headers?.['x-forwarded-for'];
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (typeof raw === 'string' && raw.trim()) {
      const ips = raw.split(',').map((ip) => ip.trim()).filter(Boolean);
      if (ips.length > 0) {
        const idx = Math.max(0, ips.length - trustProxyHops);
        return ips[idx];
      }
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function sanitizeSessionConfig(raw: any): SessionConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.sessionId !== 'string' || !/^[a-zA-Z0-9_-]{6,64}$/.test(raw.sessionId)) return null;
  if (typeof raw.hostPeerId !== 'string' || !/^[a-zA-Z0-9_-]{4,64}$/.test(raw.hostPeerId)) return null;
  if (typeof raw.sessionToken !== 'string' || raw.sessionToken.length < 16 || raw.sessionToken.length > 128) return null;
  if (typeof raw.folderName !== 'string' || raw.folderName.length === 0 || raw.folderName.length > 255) return null;

  const expiresAt = raw.expiresAt === null || raw.expiresAt === undefined ? null : Number(raw.expiresAt);
  if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= Date.now())) return null;

  const perms = raw.permissions;
  if (
    !perms ||
    typeof perms !== 'object' ||
    typeof perms.allowDownload !== 'boolean' ||
    typeof perms.allowUpload !== 'boolean' ||
    typeof perms.allowDelete !== 'boolean' ||
    typeof perms.allowOverwrite !== 'boolean'
  ) {
    return null;
  }

  const isPasswordProtected = Boolean(raw.isPasswordProtected);
  if (isPasswordProtected) {
    if (typeof raw.passwordHash !== 'string' || !/^[a-f0-9]{64}$/i.test(raw.passwordHash)) return null;
    if (typeof raw.salt !== 'string' || raw.salt.length < 16 || raw.salt.length > 128) return null;
  }

  const hostDevice = raw.hostDevice && typeof raw.hostDevice === 'object' ? raw.hostDevice : {};
  return {
    sessionId: raw.sessionId,
    sessionToken: raw.sessionToken,
    folderName: raw.folderName,
    createdAt: typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now(),
    expiresAt,
    isPasswordProtected,
    passwordHash: isPasswordProtected ? raw.passwordHash : undefined,
    salt: isPasswordProtected ? raw.salt : undefined,
    permissions: {
      allowDownload: perms.allowDownload,
      allowUpload: perms.allowUpload,
      allowDelete: perms.allowDelete,
      allowOverwrite: perms.allowOverwrite,
    },
    hostPeerId: raw.hostPeerId,
    hostDevice: {
      peerId: raw.hostPeerId,
      deviceName: typeof hostDevice.deviceName === 'string' ? hostDevice.deviceName.slice(0, 100) : 'Host Device',
      os: typeof hostDevice.os === 'string' ? hostDevice.os.slice(0, 50) : 'Unknown',
      browser: typeof hostDevice.browser === 'string' ? hostDevice.browser.slice(0, 50) : 'Unknown',
      connectedAt: typeof hostDevice.connectedAt === 'number' ? hostDevice.connectedAt : Date.now(),
      isHost: true,
    },
  };
}

function isValidVirtualIndex(index: unknown): boolean {
  if (index === null || index === undefined) return true;
  if (typeof index !== 'object') return false;
  try {
    return Buffer.byteLength(JSON.stringify(index), 'utf8') <= MAX_VIRTUAL_INDEX_BYTES;
  } catch {
    return false;
  }
}

function isRateLimited(
  store: Map<string, { count: number; resetAt: number }>,
  key: string,
  limit: number,
  windowMs: number,
  increment = true
): boolean {
  const now = Date.now();
  const entry = store.get(key);
  if (!entry || now > entry.resetAt) {
    if (increment) {
      store.set(key, { count: 1, resetAt: now + windowMs });
    }
    return false;
  }
  if (entry.count >= limit) {
    return true;
  }
  if (increment) {
    entry.count += 1;
  }
  return false;
}

function timingSafeHexEqual(a?: string, b?: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
}

function toPublicSessionConfig(config: SessionConfig) {
  const { passwordHash: _ph, salt: _salt, sessionToken: _st, ...publicConfig } = config;
  return publicConfig;
}

// Periodically prune expired, idle, and stale rate-limit entries
setInterval(() => {
  const now = Date.now();
  for (const [sid, room] of sessions.entries()) {
    const isExpired = room.config.expiresAt && now > room.config.expiresAt;
    const isIdleEmpty = room.peers.size === 0 && now - room.lastActiveAt > IDLE_SESSION_TTL_MS;
    if (isExpired || isIdleEmpty) {
      sessions.delete(sid);
    }
  }
  for (const [ip, entry] of sessionCreationHits.entries()) {
    if (now > entry.resetAt) sessionCreationHits.delete(ip);
  }
  for (const [ip, entry] of sessionLookupHits.entries()) {
    if (now > entry.resetAt) sessionLookupHits.delete(ip);
  }
  for (const [ip, entry] of authFailureHits.entries()) {
    if (now > entry.resetAt) authFailureHits.delete(ip);
  }
  for (const [sid, entry] of sessionAuthFailureHits.entries()) {
    if (now > entry.resetAt) sessionAuthFailureHits.delete(sid);
  }
  for (const [proofKey, expiresAt] of usedAuthProofs.entries()) {
    if (now > expiresAt) usedAuthProofs.delete(proofKey);
  }
}, 5 * 60 * 1000).unref();

// Health & Status API
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    timestamp: Date.now(),
    activeSessions: sessions.size,
    totalConnectedPeers: Array.from(sessions.values()).reduce((acc, s) => acc + s.peers.size, 0)
  });
});

// Network Interfaces API (restricted to non-production or explicit opt-in)
app.get('/api/network-ips', (req, res) => {
  if (process.env.NODE_ENV === 'production' && process.env.EXPOSE_NETWORK_IPS !== 'true') {
    return res.status(404).json({ error: 'Not available' });
  }

  const interfaces = os.networkInterfaces();
  const ips: string[] = [];

  for (const name of Object.keys(interfaces)) {
    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
        ips.push(net.address);
      }
    }
  }

  // Sort preferring standard home/office subnets: 192.168.x.x > 10.x.x.x > others
  ips.sort((a, b) => {
    if (a.startsWith('192.168.') && !b.startsWith('192.168.')) return -1;
    if (!a.startsWith('192.168.') && b.startsWith('192.168.')) return 1;
    if (a.startsWith('10.') && !b.startsWith('10.')) return -1;
    if (!a.startsWith('10.') && b.startsWith('10.')) return 1;
    return 0;
  });

  res.json({ ips, primaryIp: ips[0] || null });
});

// Get Session Info (Public metadata for guest landing)
app.get('/api/sessions/:sessionId', (req, res) => {
  const clientIp = getClientIp(req);
  if (isRateLimited(sessionLookupHits, clientIp, MAX_SESSION_LOOKUPS_PER_IP, SESSION_LOOKUP_WINDOW_MS)) {
    return res.status(429).json({ error: 'Too many session lookups. Please try again later.' });
  }

  const session = sessions.get(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: 'Session not found or expired' });
  }

  // Check expiration
  if (session.config.expiresAt && Date.now() > session.config.expiresAt) {
    sessions.delete(req.params.sessionId);
    return res.status(410).json({ error: 'Session has expired' });
  }

  // Check if host is currently online
  const isHostOnline = session.peers.has(session.hostPeerId);

  res.json({
    sessionId: session.config.sessionId,
    folderName: session.config.folderName,
    createdAt: session.config.createdAt,
    expiresAt: session.config.expiresAt,
    isPasswordProtected: session.config.isPasswordProtected,
    salt: session.config.isPasswordProtected ? session.config.salt : undefined,
    permissions: session.config.permissions,
    isHostOnline,
    peerCount: session.peers.size,
    hostDevice: {
      deviceName: session.config.hostDevice?.deviceName || 'Host Device',
      os: session.config.hostDevice?.os || 'Unknown',
      browser: session.config.hostDevice?.browser || 'Unknown'
    }
  });
});

// WebSocket Signaling & Relay Server
wss.on('connection', (ws: WebSocket, req) => {
  let currentPeer: ConnectedPeer | null = null;
  const clientIp = getClientIp(req);
  let wsWindowResetAt = Date.now() + WS_RATE_WINDOW_MS;
  let wsMsgCount = 0;
  let wsByteCount = 0;

  ws.on('message', (data, isBinary) => {
    try {
      const now = Date.now();
      if (now > wsWindowResetAt) {
        wsWindowResetAt = now + WS_RATE_WINDOW_MS;
        wsMsgCount = 0;
        wsByteCount = 0;
      }
      const byteLength =
        typeof data === 'string'
          ? Buffer.byteLength(data, 'utf8')
          : Array.isArray(data)
            ? data.reduce((sum, buf) => sum + buf.byteLength, 0)
            : data.byteLength;
      wsMsgCount += 1;
      wsByteCount += byteLength;
      if (wsMsgCount > MAX_WS_MSGS_PER_WINDOW || wsByteCount > MAX_WS_RELAY_BYTES_PER_WINDOW) {
        ws.close(1008, 'Rate limit exceeded');
        return;
      }

      // Check if message is binary (relay chunk) or JSON text frame (ws v8 passes Buffer for both)
      if (isBinary) {
        // Handle binary relay chunk directly for minimal overhead
        // Binary packet format: [4 bytes header len][JSON header][Binary Chunk]
        const buf = Buffer.isBuffer(data)
          ? data
          : Array.isArray(data)
            ? Buffer.concat(data)
            : Buffer.from(data);
        handleBinaryRelay(buf, currentPeer);
        return;
      }

      const msg: SignalingMessage = JSON.parse(data.toString());
      handleSignalingMessage(ws, msg, currentPeer, clientIp, (peer) => {
        currentPeer = peer;
      });
    } catch (err: any) {
      console.error('[WS Message Error]', err.message);
    }
  });

  ws.on('close', () => {
    if (currentPeer) {
      handlePeerDisconnect(currentPeer);
    }
  });

  ws.on('error', (err) => {
    console.error('[WS Client Error]', err.message);
  });
});

function handleSignalingMessage(
  ws: WebSocket,
  msg: SignalingMessage,
  currentPeer: ConnectedPeer | null,
  clientIp: string,
  setPeer: (peer: ConnectedPeer) => void
) {
  if (!msg || typeof msg.type !== 'string' || typeof msg.sessionId !== 'string') {
    return;
  }

  const { type, sessionId, senderId, targetId, payload } = msg;

  if (type === 'join-session') {
    if (typeof senderId !== 'string' || !senderId) {
      return;
    }

    let session = sessions.get(sessionId);

    // If host is creating or rejoining on the fly
    if (!session && payload?.isHost && payload?.sessionConfig) {
      const cfg = sanitizeSessionConfig(payload.sessionConfig);
      if (
        !cfg ||
        cfg.sessionId !== sessionId ||
        cfg.hostPeerId !== senderId ||
        !isValidVirtualIndex(payload.virtualIndex)
      ) {
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Invalid host session configuration.' },
          timestamp: Date.now()
        });
        return;
      }
      if (isRateLimited(sessionCreationHits, clientIp, MAX_SESSIONS_PER_IP_WINDOW, SESSION_RATE_WINDOW_MS)) {
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Too many sessions created. Please try again later.' },
          timestamp: Date.now()
        });
        return;
      }
      if (sessions.size >= MAX_SESSIONS) {
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Server session capacity reached.' },
          timestamp: Date.now()
        });
        return;
      }
      session = {
        config: cfg,
        hostPeerId: senderId,
        peers: new Map(),
        virtualIndex: payload.virtualIndex || null,
        lastActiveAt: Date.now()
      };
      sessions.set(sessionId, session);
    }

    if (!session) {
      send(ws, {
        type: 'session-error',
        sessionId,
        senderId: 'server',
        payload: { message: 'Session does not exist or has expired.' },
        timestamp: Date.now()
      });
      return;
    }

    // Check expiration
    if (session.config.expiresAt && Date.now() > session.config.expiresAt) {
      sessions.delete(sessionId);
      send(ws, {
        type: 'session-error',
        sessionId,
        senderId: 'server',
        payload: { message: 'Session has expired.' },
        timestamp: Date.now()
      });
      return;
    }

    // Verify host identity using sessionToken; never trust client-supplied isHost alone
    let isHost = false;
    if (payload?.isHost) {
      if (isRateLimited(authFailureHits, clientIp, MAX_AUTH_FAILS_PER_IP, AUTH_FAIL_WINDOW_MS, false)) {
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Too many failed authentication attempts. Please wait a minute.', code: 'RATE_LIMITED' },
          timestamp: Date.now()
        });
        return;
      }
      if (!timingSafeHexEqual(payload?.hostToken, session.config.sessionToken)) {
        isRateLimited(authFailureHits, clientIp, MAX_AUTH_FAILS_PER_IP, AUTH_FAIL_WINDOW_MS, true);
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Invalid host credentials.', code: 'INVALID_HOST_TOKEN' },
          timestamp: Date.now()
        });
        return;
      }
      isHost = true;
      session.hostPeerId = senderId;
    }

    // Verify password if protected and sender is not authenticated host
    if (session.config.isPasswordProtected && !isHost) {
      if (!payload?.passwordProof) {
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: {
            message: 'Password required to join this session.',
            code: 'PASSWORD_REQUIRED',
            salt: session.config.salt,
            sessionConfig: toPublicSessionConfig(session.config),
          },
          timestamp: Date.now()
        });
        return;
      }

      if (
        isRateLimited(authFailureHits, clientIp, MAX_AUTH_FAILS_PER_IP, AUTH_FAIL_WINDOW_MS, false) ||
        isRateLimited(sessionAuthFailureHits, sessionId, MAX_AUTH_FAILS_PER_SESSION, AUTH_FAIL_WINDOW_MS, false)
      ) {
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Too many failed password attempts. Please wait a minute.', code: 'RATE_LIMITED' },
          timestamp: Date.now()
        });
        return;
      }

      const proofTimestamp = typeof msg.timestamp === 'number' ? msg.timestamp : 0;
      const isTimestampFresh = Math.abs(Date.now() - proofTimestamp) <= AUTH_PROOF_MAX_SKEW_MS;
      const expectedProof = isTimestampFresh && session.config.passwordHash
        ? crypto
            .createHash('sha256')
            .update(`${session.config.passwordHash}:${sessionId}:${senderId}:${proofTimestamp}`)
            .digest('hex')
        : '';

      const proofKey = `${sessionId}:${senderId}:${proofTimestamp}:${payload?.passwordProof || ''}`;
      const isReplay = usedAuthProofs.has(proofKey);

      if (!isTimestampFresh || isReplay || !timingSafeHexEqual(payload?.passwordProof, expectedProof)) {
        isRateLimited(authFailureHits, clientIp, MAX_AUTH_FAILS_PER_IP, AUTH_FAIL_WINDOW_MS, true);
        isRateLimited(sessionAuthFailureHits, sessionId, MAX_AUTH_FAILS_PER_SESSION, AUTH_FAIL_WINDOW_MS, true);
        send(ws, {
          type: 'session-error',
          sessionId,
          senderId: 'server',
          payload: { message: 'Invalid password. Access denied.', code: 'INVALID_PASSWORD' },
          timestamp: Date.now()
        });
        return;
      }

      usedAuthProofs.set(proofKey, Date.now() + AUTH_PROOF_MAX_SKEW_MS);
    }

    const device: DeviceInfo = {
      peerId: senderId,
      deviceName: payload?.device?.deviceName || (isHost ? 'Host Device' : 'Guest Device'),
      os: payload?.device?.os || 'Unknown',
      browser: payload?.device?.browser || 'Unknown',
      connectedAt: Date.now(),
      isHost
    };

    const newPeer: ConnectedPeer = { ws, peerId: senderId, sessionId, device, isHost, clientIp };
    session.peers.set(senderId, newPeer);
    session.lastActiveAt = Date.now();
    setPeer(newPeer);

    console.log(`[WS Joined] Session: ${sessionId} | Peer: ${senderId} (${device.deviceName}) | Total peers: ${session.peers.size}`);

    // If virtual index was provided by authenticated host, cache it in session
    if (isHost && payload?.virtualIndex && isValidVirtualIndex(payload.virtualIndex)) {
      session.virtualIndex = payload.virtualIndex;
    }

    // Confirm session joined to caller with peer list (excluding secrets)
    const existingPeers: DeviceInfo[] = Array.from(session.peers.values())
      .filter((p) => p.peerId !== senderId)
      .map((p) => p.device);

    send(ws, {
      type: 'session-joined',
      sessionId,
      senderId: 'server',
      payload: {
        config: toPublicSessionConfig(session.config),
        isHost,
        existingPeers,
        virtualIndex: session.virtualIndex,
        hostOnline: session.peers.has(session.hostPeerId)
      },
      timestamp: Date.now()
    });

    // Notify all other peers about the new arrival
    broadcastToSession(session, {
      type: 'peer-joined',
      sessionId,
      senderId,
      payload: { device },
      timestamp: Date.now()
    }, senderId);

    return;
  }

  // All subsequent messages require an authenticated peer in the target session
  if (!currentPeer || currentPeer.sessionId !== sessionId) {
    return;
  }

  const session = sessions.get(sessionId);
  if (!session) return;

  if (session.config.expiresAt && Date.now() > session.config.expiresAt) {
    sessions.delete(sessionId);
    return;
  }

  // Enforce server-verified senderId to prevent spoofing
  const verifiedMsg: SignalingMessage = {
    ...msg,
    senderId: currentPeer.peerId,
  };

  if (type === 'end-session') {
    if (!currentPeer.isHost || !timingSafeHexEqual(payload?.hostToken, session.config.sessionToken)) {
      return;
    }
    broadcastToSession(
      session,
      {
        type: 'end-session',
        sessionId,
        senderId: 'server',
        payload: { message: 'The host ended this sharing session.' },
        timestamp: Date.now()
      },
      currentPeer.peerId
    );
    sessions.delete(sessionId);
    console.log(`[WS Session Ended] Host closed session: ${sessionId}`);
    return;
  }

  if (type === 'update-index') {
    if (!currentPeer.isHost || !isValidVirtualIndex(payload)) return;
    // Host updated directory index
    session.virtualIndex = payload;
    session.lastActiveAt = Date.now();
    broadcastToSession(session, verifiedMsg, currentPeer.peerId);
    return;
  }

  if (type === 'device-ping') {
    send(ws, {
      type: 'device-pong',
      sessionId,
      senderId: 'server',
      targetId: currentPeer.peerId,
      payload: { clientTimestamp: payload?.clientTimestamp, serverTimestamp: Date.now() },
      timestamp: Date.now()
    });
    return;
  }

  // WebRTC Signaling & Chunk Relay forwarding
  if (targetId) {
    const targetPeer = session.peers.get(targetId);
    if (targetPeer && targetPeer.ws.readyState === WebSocket.OPEN) {
      send(targetPeer.ws, verifiedMsg);
    }
  } else {
    // Broadcast to all other peers in session
    broadcastToSession(session, verifiedMsg, currentPeer.peerId);
  }
}

function handleBinaryRelay(buffer: Buffer, peer: ConnectedPeer | null) {
  if (!peer) return;
  const session = sessions.get(peer.sessionId);
  if (!session) return;
  if (session.config.expiresAt && Date.now() > session.config.expiresAt) {
    sessions.delete(peer.sessionId);
    return;
  }

  // Header format: [4 bytes uint32 header length][JSON header string][Binary Payload]
  if (buffer.length < 4) return;
  const headerLen = buffer.readUInt32BE(0);
  if (headerLen === 0 || headerLen > MAX_BINARY_HEADER_BYTES || buffer.length < 4 + headerLen) return;

  const headerJson = buffer.toString('utf8', 4, 4 + headerLen);
  try {
    const header = JSON.parse(headerJson);
    if (!header || typeof header !== 'object') return;
    const targetId = typeof header.targetId === 'string' ? header.targetId : undefined;

    // Stamp server-verified senderId so peers cannot spoof relayed chunk origin
    header.senderId = peer.peerId;
    const verifiedHeaderBuf = Buffer.from(JSON.stringify(header), 'utf8');
    if (verifiedHeaderBuf.length > MAX_BINARY_HEADER_BYTES) return;
    const payloadSlice = buffer.subarray(4 + headerLen);
    const outBuffer = Buffer.allocUnsafe(4 + verifiedHeaderBuf.length + payloadSlice.length);
    outBuffer.writeUInt32BE(verifiedHeaderBuf.length, 0);
    verifiedHeaderBuf.copy(outBuffer, 4);
    payloadSlice.copy(outBuffer, 4 + verifiedHeaderBuf.length);

    if (targetId) {
      const targetPeer = session.peers.get(targetId);
      if (targetPeer && targetPeer.ws.readyState === WebSocket.OPEN) {
        targetPeer.ws.send(outBuffer);
      }
    } else {
      // Broadcast binary to all others
      session.peers.forEach((p) => {
        if (p.peerId !== peer.peerId && p.ws.readyState === WebSocket.OPEN) {
          p.ws.send(outBuffer);
        }
      });
    }
  } catch (e) {
    console.error('[Binary Relay Parse Error]', e);
  }
}

function handlePeerDisconnect(peer: ConnectedPeer) {
  const session = sessions.get(peer.sessionId);
  if (!session) return;

  session.peers.delete(peer.peerId);
  session.lastActiveAt = Date.now();
  console.log(`[WS Disconnected] Peer: ${peer.peerId} (${peer.device.deviceName}) from ${peer.sessionId}`);

  // If the host disconnected, close the session immediately so it is no longer accessible
  if (peer.isHost) {
    broadcastToSession(
      session,
      {
        type: 'end-session',
        sessionId: peer.sessionId,
        senderId: 'server',
        payload: { message: 'The host closed or ended this sharing session.' },
        timestamp: Date.now()
      },
      peer.peerId
    );
    sessions.delete(peer.sessionId);
    console.log(`[Session Closed] Host disconnected from session: ${peer.sessionId}`);
    return;
  }

  // Notify remaining peers
  broadcastToSession(session, {
    type: 'peer-left',
    sessionId: peer.sessionId,
    senderId: peer.peerId,
    payload: { peerId: peer.peerId, isHost: peer.isHost },
    timestamp: Date.now()
  });

  // If room is empty, clean up after 15 minutes of inactivity
  if (session.peers.size === 0) {
    setTimeout(() => {
      const current = sessions.get(peer.sessionId);
      if (current && current.peers.size === 0) {
        sessions.delete(peer.sessionId);
        console.log(`[Session GC] Cleaned up inactive session: ${peer.sessionId}`);
      }
    }, 15 * 60 * 1000);
  }
}

function send(ws: WebSocket, msg: SignalingMessage) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastToSession(session: SessionRoom, msg: SignalingMessage, excludePeerId?: string) {
  const data = JSON.stringify(msg);
  session.peers.forEach((p) => {
    if (p.peerId !== excludePeerId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(data);
    }
  });
}

const PORT = process.env.PORT || 4000;
const serverName = (process.env.SERVER_NAME || 'P2P File Share').toUpperCase();
server.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`  ${serverName} SIGNALING & RELAY SERVER READY      `);
  console.log(`  Listening on http://localhost:${PORT}        `);
  console.log(`  WebSocket on ws://localhost:${PORT}          `);
  console.log(`===============================================`);
});

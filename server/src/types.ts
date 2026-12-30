export interface VirtualFileNode {
  id: string;
  name: string;
  path: string; // e.g. "documents/report.pdf"
  size: number;
  type: string; // mime type
  lastModified: number;
  isDirectory: boolean;
  children?: VirtualFileNode[];
}

export interface SessionPermissions {
  allowDownload: boolean;
  allowUpload: boolean;
  allowDelete: boolean;
  allowOverwrite: boolean;
}

export interface SessionConfig {
  sessionId: string;
  sessionToken: string;
  folderName: string;
  createdAt: number;
  expiresAt: number | null; // null = never
  isPasswordProtected: boolean;
  passwordHash?: string; // SHA-256 / PBKDF2 hash
  salt?: string;
  permissions: SessionPermissions;
  hostPeerId: string;
  hostDevice: DeviceInfo;
}

export interface DeviceInfo {
  peerId: string;
  deviceName: string;
  os: string;
  browser: string;
  ip?: string;
  connectedAt: number;
  isHost: boolean;
  ping?: number;
}

export interface FileChunkHeader {
  transferId: string;
  fileId: string;
  filePath: string;
  chunkIndex: number;
  totalChunks: number;
  chunkSize: number;
  totalSize: number;
  chunkHash: string; // sha-256 of chunk
  isLastChunk: boolean;
}

export interface TransferProgress {
  transferId: string;
  fileId: string;
  fileName: string;
  filePath: string;
  totalBytes: number;
  transferredBytes: number;
  speedBytesPerSec: number;
  percentage: number;
  elapsedSeconds: number;
  etaSeconds: number;
  status: 'pending' | 'in_progress' | 'paused' | 'completed' | 'failed' | 'cancelled';
  direction: 'download' | 'upload';
  peerId: string;
  error?: string;
}

// WebSocket Signaling Message Types
export type SignalingMessageType =
  | 'join-session'
  | 'session-joined'
  | 'session-error'
  | 'peer-joined'
  | 'peer-left'
  | 'webrtc-signal'
  | 'relay-chunk'
  | 'relay-ack'
  | 'update-index'
  | 'device-ping'
  | 'device-pong'
  | 'end-session';

export interface SignalingMessage {
  type: SignalingMessageType;
  sessionId: string;
  senderId: string;
  targetId?: string; // null or undefined for broadcast to session
  payload?: any;
  timestamp: number;
}

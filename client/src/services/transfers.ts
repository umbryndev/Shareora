import { PeerConnectionManager } from './webrtc';
import { SignalingClient } from './signaling';
import { HostFileSystemStore } from '../utils/fileScanner';
import { AppDatabase } from '../utils/storage';
import { TransferProgress, FileChunkHeader, SessionPermissions } from '../types';

export type TransferUpdateListener = (progress: TransferProgress) => void;
export type FileReceivedListener = (fileId: string, fileName: string, blob: Blob, subPath: string) => void;

interface ActiveOutgoingTransfer {
  transferId: string;
  fileId: string;
  filePath: string;
  targetPeerId: string;
  file: File;
  totalSize: number;
  transferredBytes: number;
  worker: Worker | null;
  status: 'in_progress' | 'paused' | 'cancelled';
  startTime: number;
  lastProgressUpdate: number;
  isRelay: boolean;
}

interface ActiveIncomingTransfer {
  transferId: string;
  fileId: string;
  filePath: string;
  fileName: string;
  sourcePeerId: string;
  totalSize: number;
  transferredBytes: number;
  receivedChunks: Map<number, Uint8Array>;
  totalChunks: number;
  startTime: number;
  lastProgressUpdate: number;
  status: 'in_progress' | 'paused' | 'cancelled';
}

export class TransferPipeline {
  private static instance: TransferPipeline;
  private p2pManager: PeerConnectionManager | null = null;
  private signaling = SignalingClient.getInstance();
  private db = AppDatabase.getInstance();
  private localPeerId = '';
  private sessionId = '';
  private hostPermissions: SessionPermissions | null = null;

  private outgoingTransfers = new Map<string, ActiveOutgoingTransfer>();
  private incomingTransfers = new Map<string, ActiveIncomingTransfer>();
  private requestedDownloads = new Set<string>();

  private progressListeners = new Set<TransferUpdateListener>();
  private fileReceivedListeners = new Set<FileReceivedListener>();

  // Flow control thresholds: 4 MiB high-water mark, 2 MiB low-water threshold
  private readonly MAX_BUFFERED_AMOUNT = 4 * 1024 * 1024;
  private readonly LOW_BUFFERED_AMOUNT = 2 * 1024 * 1024;
  private readonly CHUNK_SIZE = 255 * 1024; // 255 KiB chunks (fits under 256 KiB SCTP limit with header)
  private readonly MAX_INCOMING_FILE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB cap
  private readonly MAX_TOTAL_INCOMING_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB global cap across active transfers
  private readonly MAX_CONCURRENT_INCOMING = 10;
  private readonly MAX_TOTAL_CHUNKS = 32768;
  private readonly PROGRESS_THROTTLE_MS = 100;
  private readonly CHECKPOINT_INTERVAL_CHUNKS = 32;
  private readonly textEncoder = new TextEncoder();

  private constructor() {
    // Listen for WebSocket fallback relay chunks
    this.signaling.onBinary((buffer: ArrayBuffer) => {
      this.handleIncomingBinary(buffer, 'relay-server');
    });
  }

  public static getInstance(): TransferPipeline {
    if (!TransferPipeline.instance) {
      TransferPipeline.instance = new TransferPipeline();
    }
    return TransferPipeline.instance;
  }

  public initialize(localPeerId: string, sessionId: string, p2p: PeerConnectionManager) {
    this.localPeerId = localPeerId;
    this.sessionId = sessionId;
    this.p2pManager = p2p;
  }

  public setPermissions(permissions: SessionPermissions | null) {
    this.hostPermissions = permissions;
  }

  public onProgress(cb: TransferUpdateListener) {
    this.progressListeners.add(cb);
    return () => this.progressListeners.delete(cb);
  }

  public onFileReceived(cb: FileReceivedListener) {
    this.fileReceivedListeners.add(cb);
    return () => this.fileReceivedListeners.delete(cb);
  }

  // Handle incoming control messages (e.g. file download requests, upload requests, acks)
  public async handleControlMessage(remotePeerId: string, msg: any) {
    if (!msg || !msg.action) return;

    if (msg.action === 'request_file_download') {
      // Remote peer is asking us (host) to send a file
      const { transferId, fileId, filePath, offset = 0 } = msg;
      if (this.hostPermissions && !this.hostPermissions.allowDownload) {
        this.sendControl(remotePeerId, {
          action: 'permission_denied',
          transferId,
          filePath,
        });
        return;
      }
      const file = await HostFileSystemStore.getInstance().getFile(filePath);
      if (file) {
        this.startSendingFile(transferId, fileId, filePath, remotePeerId, file, offset);
      } else {
        this.sendControl(remotePeerId, {
          action: 'file_not_found',
          transferId,
          filePath,
        });
      }
    } else if (msg.action === 'pause_transfer') {
      this.pauseTransfer(msg.transferId);
    } else if (msg.action === 'resume_transfer') {
      this.resumeTransfer(msg.transferId);
    } else if (msg.action === 'cancel_transfer') {
      this.cancelTransfer(msg.transferId);
    }
  }

  public async startSendingFile(
    transferId: string,
    fileId: string,
    filePath: string,
    targetPeerId: string,
    file: File,
    startOffset = 0
  ) {
    const isP2P = this.p2pManager?.isDirectP2PReady(targetPeerId) ?? false;

    // Use Web Worker for non-blocking chunking
    const worker = new Worker(
      new URL('../workers/chunkWorker.ts', import.meta.url),
      { type: 'module' }
    );

    const outgoing: ActiveOutgoingTransfer = {
      transferId,
      fileId,
      filePath,
      targetPeerId,
      file,
      totalSize: file.size,
      transferredBytes: startOffset,
      worker,
      status: 'in_progress',
      startTime: Date.now(),
      lastProgressUpdate: Date.now(),
      isRelay: !isP2P,
    };

    this.outgoingTransfers.set(transferId, outgoing);

    const pendingChunks: any[] = [];
    let isDraining = false;
    let workerCompleted = false;
    let workerPaused = false;
    let chunksSinceCheckpoint = 0;

    const finalizeTransfer = async () => {
      if (outgoing.status !== 'in_progress') return;
      worker.terminate();
      outgoing.worker = null;
      this.emitProgress(outgoing, 'upload', 'completed');
      this.outgoingTransfers.delete(transferId);
      await this.db.removeCheckpoint(transferId);
    };

    const drainQueue = async () => {
      if (isDraining) return;
      isDraining = true;

      try {
        while (pendingChunks.length > 0 && outgoing.status === 'in_progress') {
          const data = pendingChunks.shift()!;

          // Resume worker once queue drops below low-water mark
          if (workerPaused && pendingChunks.length <= 4) {
            workerPaused = false;
            worker.postMessage({ action: 'resume', transferId });
          }

          // Event-driven WebRTC backpressure (zero polling)
          if (!outgoing.isRelay && this.p2pManager) {
            if (this.p2pManager.getBufferedAmount(targetPeerId) > this.MAX_BUFFERED_AMOUNT) {
              await this.p2pManager.waitForBufferDrain(
                targetPeerId,
                this.MAX_BUFFERED_AMOUNT,
                this.LOW_BUFFERED_AMOUNT
              );
            }
          }

          if (outgoing.status !== 'in_progress') break;

          // Wrap binary chunk with header
          const binaryPacket = this.encodeChunkPacket({
            transferId,
            fileId,
            filePath,
            chunkIndex: data.chunkIndex,
            totalChunks: data.totalChunks,
            chunkSize: data.chunkSize,
            totalSize: data.totalSize,
            chunkHash: data.chunkHash,
            isLastChunk: data.isLastChunk,
            targetId: targetPeerId,
          }, data.data);

          // Send via WebRTC DataChannel or WebSocket Relay fallback
          let sent = false;
          if (!outgoing.isRelay && this.p2pManager) {
            sent = this.p2pManager.sendChunk(targetPeerId, binaryPacket);
          }

          if (!sent) {
            outgoing.isRelay = true;
            this.signaling.sendBinary(binaryPacket);
          }

          outgoing.transferredBytes += data.chunkSize;
          this.emitProgress(outgoing, 'upload');

          // Batch IndexedDB checkpoint writes instead of awaiting on every chunk
          chunksSinceCheckpoint++;
          if (chunksSinceCheckpoint >= this.CHECKPOINT_INTERVAL_CHUNKS) {
            chunksSinceCheckpoint = 0;
            void this.db.saveCheckpoint({
              transferId,
              fileId,
              filePath,
              fileName: file.name,
              totalSize: file.size,
              transferredBytes: outgoing.transferredBytes,
              lastChunkIndex: data.chunkIndex,
              timestamp: Date.now(),
            });
          }
        }
      } finally {
        isDraining = false;
        if (workerCompleted && pendingChunks.length === 0 && outgoing.status === 'in_progress') {
          await finalizeTransfer();
        }
      }
    };

    worker.onmessage = async (e: MessageEvent) => {
      const data = e.data;
      if (data.type === 'chunk_ready') {
        if (outgoing.status !== 'in_progress') return;

        pendingChunks.push(data);
        if (!workerPaused && pendingChunks.length >= 16) {
          workerPaused = true;
          worker.postMessage({ action: 'pause', transferId });
        }

        void drainQueue();
      } else if (data.type === 'slice_completed') {
        workerCompleted = true;
        if (!isDraining && pendingChunks.length === 0) {
          await finalizeTransfer();
        }
      } else if (data.type === 'slice_error') {
        console.error('[Transfer Pipeline Error]', data.error);
        outgoing.status = 'cancelled';
        worker.terminate();
        outgoing.worker = null;
        this.emitProgress(outgoing, 'upload', 'failed', data.error);
      }
    };

    worker.postMessage({
      action: 'slice_chunks',
      file,
      startByte: startOffset,
      chunkSize: this.CHUNK_SIZE,
      transferId,
      fileId,
    });
  }

  // Handle incoming binary chunk packet (Header + Raw data)
  public async handleIncomingBinary(buffer: ArrayBuffer, fromPeerId: string) {
    if (buffer.byteLength < 4) return;
    const dataView = new DataView(buffer);
    const headerLen = dataView.getUint32(0, false); // big-endian
    if (buffer.byteLength < 4 + headerLen) return;

    const headerBytes = new Uint8Array(buffer, 4, headerLen);
    const headerJson = new TextDecoder().decode(headerBytes);
    let header: FileChunkHeader & { targetId?: string; senderId?: string };

    try {
      header = JSON.parse(headerJson);
    } catch (e) {
      return;
    }

    const isSafeFilePath = (p: unknown): p is string => {
      if (typeof p !== 'string' || p.length === 0 || p.length > 1024) return false;
      const parts = p.split('/');
      return parts.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..' && !/[\\\x00-\x1f]/.test(seg));
    };

    // Enforce file size, path, and chunk count bounds to prevent memory exhaustion and path spoofing
    if (
      !isSafeFilePath(header.filePath) ||
      typeof header.transferId !== 'string' ||
      !header.transferId ||
      typeof header.totalSize !== 'number' ||
      header.totalSize < 0 ||
      header.totalSize > this.MAX_INCOMING_FILE_BYTES ||
      typeof header.totalChunks !== 'number' ||
      header.totalChunks <= 0 ||
      header.totalChunks > this.MAX_TOTAL_CHUNKS ||
      typeof header.chunkIndex !== 'number' ||
      header.chunkIndex < 0 ||
      header.chunkIndex >= header.totalChunks
    ) {
      console.warn('[Transfer Security] Rejected out-of-bounds incoming chunk header');
      return;
    }

    const effectivePeerId =
      fromPeerId === 'relay-server' && typeof header.senderId === 'string' && header.senderId
        ? header.senderId
        : fromPeerId;

    const chunkData = new Uint8Array(buffer, 4 + headerLen);

    // Verify chunk integrity using Web Crypto SHA-256
    const calculatedHashBuffer = await crypto.subtle.digest('SHA-256', chunkData);
    const hashArray = Array.from(new Uint8Array(calculatedHashBuffer));
    const calculatedHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

    if (calculatedHash !== header.chunkHash) {
      console.error(`[Integrity Check Failed] Hash mismatch for chunk ${header.chunkIndex} in ${header.filePath}`);
      const existing = this.incomingTransfers.get(header.transferId);
      if (existing) {
        this.emitIncomingProgress(existing, 'failed');
        this.incomingTransfers.delete(header.transferId);
        this.requestedDownloads.delete(header.transferId);
      }
      return;
    }

    let incoming = this.incomingTransfers.get(header.transferId);
    if (!incoming) {
      if (this.hostPermissions !== null && !this.hostPermissions.allowUpload) {
        console.warn('[Transfer Security] Rejected unsolicited upload chunk while uploads are disabled');
        return;
      }
      if (this.hostPermissions === null && !this.requestedDownloads.has(header.transferId)) {
        console.warn('[Transfer Security] Rejected unrequested incoming transfer:', header.transferId);
        return;
      }
      if (this.incomingTransfers.size >= this.MAX_CONCURRENT_INCOMING) {
        console.warn('[Transfer Security] Rejected incoming transfer: concurrent transfer limit reached');
        return;
      }
      const fileName = header.filePath.split('/').pop() || 'downloaded_file';
      incoming = {
        transferId: header.transferId,
        fileId: header.fileId,
        filePath: header.filePath,
        fileName,
        sourcePeerId: effectivePeerId,
        totalSize: header.totalSize,
        transferredBytes: 0,
        receivedChunks: new Map(),
        totalChunks: header.totalChunks,
        startTime: Date.now(),
        lastProgressUpdate: Date.now(),
        status: 'in_progress',
      };
      this.incomingTransfers.set(header.transferId, incoming);
    } else {
      if (
        header.totalSize !== incoming.totalSize ||
        header.totalChunks !== incoming.totalChunks ||
        header.filePath !== incoming.filePath
      ) {
        console.warn('[Transfer Security] Rejected chunk with mismatched transfer metadata');
        return;
      }
      if (incoming.receivedChunks.has(header.chunkIndex)) {
        return;
      }
    }

    let totalBufferedBytes = 0;
    for (const active of this.incomingTransfers.values()) {
      totalBufferedBytes += active.transferredBytes;
    }

    if (
      incoming.transferredBytes + chunkData.byteLength > this.MAX_INCOMING_FILE_BYTES ||
      totalBufferedBytes + chunkData.byteLength > this.MAX_TOTAL_INCOMING_BYTES
    ) {
      console.error('[Transfer Security] Incoming transfer exceeded size cap');
      this.emitIncomingProgress(incoming, 'failed');
      this.incomingTransfers.delete(header.transferId);
      this.requestedDownloads.delete(header.transferId);
      return;
    }

    incoming.receivedChunks.set(header.chunkIndex, chunkData);
    incoming.transferredBytes += chunkData.byteLength;

    this.emitIncomingProgress(incoming);

    // Check if transfer is complete (all chunks verified and present)
    if (incoming.receivedChunks.size === incoming.totalChunks) {
      // Assemble full file Blob
      const orderedChunks: BlobPart[] = [];
      for (let i = 0; i < incoming.totalChunks; i++) {
        const c = incoming.receivedChunks.get(i);
        if (!c) {
          this.emitIncomingProgress(incoming, 'failed');
          this.incomingTransfers.delete(header.transferId);
          return;
        }
        orderedChunks.push(c as unknown as BlobPart);
      }

      const fileBlob = new Blob(orderedChunks);
      this.emitIncomingProgress(incoming, 'completed');

      // Save to history
      await this.db.saveHistory({
        transferId: incoming.transferId,
        fileName: incoming.fileName,
        filePath: incoming.filePath,
        size: incoming.totalSize,
        completedAt: Date.now(),
        direction: 'download',
      });

      // Notify receivers
      const parts = incoming.filePath.split('/');
      parts.pop();
      const subPath = parts.join('/');
      this.fileReceivedListeners.forEach((l) =>
        l(incoming!.fileId, incoming!.fileName, fileBlob, subPath)
      );

      this.incomingTransfers.delete(incoming.transferId);
      this.requestedDownloads.delete(incoming.transferId);
      await this.db.removeCheckpoint(incoming.transferId);
    }
  }

  // Request a file download from remote peer (host)
  public requestFileDownload(
    fileId: string,
    filePath: string,
    remotePeerId: string,
    startOffset = 0
  ): string {
    const transferId = 'xfer_' + Math.random().toString(36).substring(2, 9);
    this.requestedDownloads.add(transferId);
    this.sendControl(remotePeerId, {
      action: 'request_file_download',
      transferId,
      fileId,
      filePath,
      offset: startOffset,
    });
    return transferId;
  }

  // Request a file upload to remote host
  public requestFileUpload(
    file: File,
    targetSubPath: string,
    remotePeerId: string
  ): string {
    const transferId = 'upl_' + Math.random().toString(36).substring(2, 9);
    const fileId = 'f_' + Math.random().toString(36).substring(2, 9);
    const fullPath = targetSubPath ? `${targetSubPath}/${file.name}` : file.name;
    this.startSendingFile(transferId, fileId, fullPath, remotePeerId, file, 0);
    return transferId;
  }

  public pauseTransfer(transferId: string) {
    const out = this.outgoingTransfers.get(transferId);
    if (out) {
      out.status = 'paused';
      out.worker?.postMessage({ action: 'pause', transferId });
      this.emitProgress(out, 'upload', 'paused');
    }
    const inc = this.incomingTransfers.get(transferId);
    if (inc) {
      inc.status = 'paused';
      this.emitIncomingProgress(inc, 'paused');
    }
  }

  public resumeTransfer(transferId: string) {
    const out = this.outgoingTransfers.get(transferId);
    if (out && out.status === 'paused') {
      out.status = 'in_progress';
      if (out.worker) {
        out.worker.terminate();
        out.worker = null;
      }
      this.startSendingFile(
        out.transferId,
        out.fileId,
        out.filePath,
        out.targetPeerId,
        out.file,
        out.transferredBytes
      );
    }
  }

  public cancelTransfer(transferId: string) {
    const out = this.outgoingTransfers.get(transferId);
    if (out) {
      out.status = 'cancelled';
      if (out.worker) out.worker.terminate();
      this.emitProgress(out, 'upload', 'cancelled');
      this.outgoingTransfers.delete(transferId);
    }
    const inc = this.incomingTransfers.get(transferId);
    if (inc) {
      inc.status = 'cancelled';
      this.emitIncomingProgress(inc, 'cancelled');
      this.incomingTransfers.delete(transferId);
      this.requestedDownloads.delete(transferId);
    }
  }

  private sendControl(targetPeerId: string, payload: any) {
    const sent = this.p2pManager?.sendControl(targetPeerId, payload);
    if (!sent) {
      this.signaling.send({
        type: 'webrtc-signal',
        sessionId: this.sessionId,
        senderId: this.localPeerId,
        targetId: targetPeerId,
        payload,
        timestamp: Date.now(),
      });
    }
  }

  private encodeChunkPacket(header: any, chunkBuffer: ArrayBuffer): ArrayBuffer {
    const headerStr = JSON.stringify(header);
    const headerBytes = this.textEncoder.encode(headerStr);
    const headerLen = headerBytes.byteLength;

    const totalLen = 4 + headerLen + chunkBuffer.byteLength;
    const packet = new Uint8Array(totalLen);
    const view = new DataView(packet.buffer);

    view.setUint32(0, headerLen, false); // big-endian
    packet.set(headerBytes, 4);
    packet.set(new Uint8Array(chunkBuffer), 4 + headerLen);

    return packet.buffer;
  }

  private emitProgress(
    out: ActiveOutgoingTransfer,
    direction: 'download' | 'upload',
    overrideStatus?: TransferProgress['status'],
    error?: string
  ) {
    const now = Date.now();
    if (!overrideStatus && now - out.lastProgressUpdate < this.PROGRESS_THROTTLE_MS) {
      return;
    }
    out.lastProgressUpdate = now;

    const elapsed = Math.max(0.1, (now - out.startTime) / 1000);
    const speed = out.transferredBytes / elapsed;
    const remaining = out.totalSize - out.transferredBytes;
    const eta = speed > 0 ? remaining / speed : 0;
    const percentage = out.totalSize > 0
      ? Math.min(100, Math.round((out.transferredBytes / out.totalSize) * 100))
      : 100;

    const progress: TransferProgress = {
      transferId: out.transferId,
      fileId: out.fileId,
      fileName: out.file.name,
      filePath: out.filePath,
      totalBytes: out.totalSize,
      transferredBytes: out.transferredBytes,
      speedBytesPerSec: speed,
      percentage,
      elapsedSeconds: Math.round(elapsed),
      etaSeconds: Math.round(eta),
      status: overrideStatus || out.status,
      direction,
      peerId: out.targetPeerId,
      error,
    };

    this.progressListeners.forEach((l) => l(progress));
  }

  private emitIncomingProgress(
    inc: ActiveIncomingTransfer,
    overrideStatus?: TransferProgress['status']
  ) {
    const now = Date.now();
    if (!overrideStatus && now - inc.lastProgressUpdate < this.PROGRESS_THROTTLE_MS) {
      return;
    }
    inc.lastProgressUpdate = now;

    const elapsed = Math.max(0.1, (now - inc.startTime) / 1000);
    const speed = inc.transferredBytes / elapsed;
    const remaining = inc.totalSize - inc.transferredBytes;
    const eta = speed > 0 ? remaining / speed : 0;
    const percentage = inc.totalSize > 0
      ? Math.min(100, Math.round((inc.transferredBytes / inc.totalSize) * 100))
      : 100;

    const progress: TransferProgress = {
      transferId: inc.transferId,
      fileId: inc.fileId,
      fileName: inc.fileName,
      filePath: inc.filePath,
      totalBytes: inc.totalSize,
      transferredBytes: inc.transferredBytes,
      speedBytesPerSec: speed,
      percentage,
      elapsedSeconds: Math.round(elapsed),
      etaSeconds: Math.round(eta),
      status: overrideStatus || inc.status,
      direction: 'download',
      peerId: inc.sourcePeerId,
    };

    this.progressListeners.forEach((l) => l(progress));
  }
}

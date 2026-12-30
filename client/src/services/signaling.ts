import { getServiceUrl } from '../config';
import { SignalingMessage, SignalingMessageType } from '../types';

export type SignalingListener = (msg: SignalingMessage) => void;
export type BinaryListener = (buffer: ArrayBuffer) => void;
export type ConnectionListener = (connected: boolean) => void;

export class SignalingClient {
  private static instance: SignalingClient;
  private ws: WebSocket | null = null;
  private listeners: Map<SignalingMessageType | 'all', Set<SignalingListener>> = new Map();
  private binaryListeners: Set<BinaryListener> = new Set();
  private connectionListeners: Set<ConnectionListener> = new Set();
  private isConnecting = false;
  private reconnectAttempts = 0;
  private url: string;

  private messageQueue: (SignalingMessage | ArrayBuffer)[] = [];

  private constructor() {
    this.url = getServiceUrl();
  }

  public static getInstance(): SignalingClient {
    if (!SignalingClient.instance) {
      SignalingClient.instance = new SignalingClient();
    }
    return SignalingClient.instance;
  }

  public setServerUrl(customUrl: string) {
    this.url = customUrl;
    if (this.ws) {
      this.ws.close();
      this.connect();
    }
  }

  public connect(): Promise<boolean> {
    return new Promise((resolve) => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        resolve(true);
        return;
      }

      if (this.isConnecting) {
        resolve(false);
        return;
      }

      this.isConnecting = true;
      try {
        this.ws = new WebSocket(this.url);
        this.ws.binaryType = 'arraybuffer';

        this.ws.onopen = () => {
          this.isConnecting = false;
          this.reconnectAttempts = 0;
          console.log('[SignalingClient] Connected to server at', this.url);

          // Flush queued messages if any were sent before socket opened
          while (this.messageQueue.length > 0) {
            const item = this.messageQueue.shift()!;
            if (typeof item === 'object' && !(item instanceof ArrayBuffer)) {
              this.ws?.send(JSON.stringify(item));
            } else if (item instanceof ArrayBuffer) {
              this.ws?.send(item);
            }
          }

          this.connectionListeners.forEach((cb) => cb(true));
          resolve(true);
        };

        this.ws.onmessage = (event) => {
          if (event.data instanceof ArrayBuffer) {
            this.binaryListeners.forEach((l) => l(event.data));
            return;
          }

          try {
            const msg: SignalingMessage = JSON.parse(event.data);
            const specific = this.listeners.get(msg.type);
            if (specific) {
              specific.forEach((cb) => cb(msg));
            }
            const all = this.listeners.get('all');
            if (all) {
              all.forEach((cb) => cb(msg));
            }
          } catch (e) {
            console.error('[SignalingClient] Message parse error', e);
          }
        };

        this.ws.onclose = () => {
          this.isConnecting = false;
          console.warn('[SignalingClient] Connection closed.');
          this.connectionListeners.forEach((cb) => cb(false));
          this.attemptReconnect();
        };

        this.ws.onerror = (err) => {
          this.isConnecting = false;
          console.error('[SignalingClient] Socket error', err);
          resolve(false);
        };
      } catch (err) {
        this.isConnecting = false;
        resolve(false);
      }
    });
  }

  private attemptReconnect() {
    if (this.reconnectAttempts > 10) return;
    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 10000);
    setTimeout(() => {
      console.log(`[SignalingClient] Attempting reconnect #${this.reconnectAttempts}...`);
      this.connect();
    }, delay);
  }

  public send(msg: SignalingMessage) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    } else {
      console.log('[SignalingClient] Socket connecting/not open yet; queuing message:', msg.type);
      this.messageQueue.push(msg);
      this.connect();
    }
  }

  public sendBinary(buffer: ArrayBuffer) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(buffer);
    } else {
      this.messageQueue.push(buffer);
      this.connect();
    }
  }

  public on(type: SignalingMessageType | 'all', cb: SignalingListener) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, new Set());
    }
    this.listeners.get(type)!.add(cb);
    return () => {
      this.listeners.get(type)?.delete(cb);
    };
  }

  public onBinary(cb: BinaryListener) {
    this.binaryListeners.add(cb);
    return () => {
      this.binaryListeners.delete(cb);
    };
  }

  public onConnectionChange(cb: ConnectionListener) {
    this.connectionListeners.add(cb);
    return () => {
      this.connectionListeners.delete(cb);
    };
  }

  public isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }
}

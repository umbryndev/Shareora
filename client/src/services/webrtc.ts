import { SignalingClient } from './signaling';
import { SignalingMessage } from '../types';

export interface PeerConnectionCallbacks {
  onDataChannelOpen: (peerId: string) => void;
  onDataChannelClose: (peerId: string) => void;
  onBinaryChunk: (peerId: string, data: ArrayBuffer) => void;
  onControlMessage: (peerId: string, message: any) => void;
  onConnectionStateChange: (peerId: string, state: RTCPeerConnectionState) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 10,
};

export class PeerConnectionManager {
  private signaling = SignalingClient.getInstance();
  private localPeerId: string;
  private sessionId: string;
  private connections = new Map<string, RTCPeerConnection>();
  private dataChannels = new Map<string, RTCDataChannel>();
  private callbacks: PeerConnectionCallbacks;
  private unsubs: (() => void)[] = [];

  constructor(localPeerId: string, sessionId: string, callbacks: PeerConnectionCallbacks) {
    this.localPeerId = localPeerId;
    this.sessionId = sessionId;
    this.callbacks = callbacks;
    this.initSignalingListeners();
  }

  private initSignalingListeners() {
    const unsub = this.signaling.on('webrtc-signal', async (msg: SignalingMessage) => {
      if (msg.sessionId !== this.sessionId) return;
      if (msg.targetId && msg.targetId !== this.localPeerId) return;

      const { signal, senderId } = msg.payload || {};
      if (!senderId || senderId === this.localPeerId) return;

      if (signal?.type === 'offer') {
        await this.handleOffer(senderId, signal);
      } else if (signal?.type === 'answer') {
        await this.handleAnswer(senderId, signal);
      } else if (signal?.candidate) {
        await this.handleCandidate(senderId, signal.candidate);
      }
    });

    this.unsubs.push(unsub);
  }

  public async connectToPeer(remotePeerId: string) {
    if (this.connections.has(remotePeerId)) return;

    const pc = this.createPeerConnection(remotePeerId);
    this.connections.set(remotePeerId, pc);

    // Create high-performance SCTP binary data channel (unordered avoids head-of-line blocking;
    // TransferPipeline reassembles chunks by chunkIndex)
    const dc = pc.createDataChannel('p2p_file_transfer', {
      ordered: false,
    });
    this.setupDataChannel(remotePeerId, dc);

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);

    this.signaling.send({
      type: 'webrtc-signal',
      sessionId: this.sessionId,
      senderId: this.localPeerId,
      targetId: remotePeerId,
      payload: { senderId: this.localPeerId, signal: offer },
      timestamp: Date.now(),
    });
  }

  private createPeerConnection(remotePeerId: string): RTCPeerConnection {
    const pc = new RTCPeerConnection(RTC_CONFIG);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.signaling.send({
          type: 'webrtc-signal',
          sessionId: this.sessionId,
          senderId: this.localPeerId,
          targetId: remotePeerId,
          payload: { senderId: this.localPeerId, signal: { candidate: event.candidate } },
          timestamp: Date.now(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      this.callbacks.onConnectionStateChange(remotePeerId, pc.connectionState);
      if (pc.connectionState === 'failed') {
        console.warn(`[WebRTC] Peer ${remotePeerId} failed. Attempting ICE restart...`);
        pc.restartIce();
      }
    };

    pc.ondatachannel = (event) => {
      this.setupDataChannel(remotePeerId, event.channel);
    };

    return pc;
  }

  private setupDataChannel(remotePeerId: string, dc: RTCDataChannel) {
    dc.binaryType = 'arraybuffer';
    this.dataChannels.set(remotePeerId, dc);

    dc.onopen = () => {
      console.log(`[DataChannel Open] Remote Peer: ${remotePeerId}`);
      this.callbacks.onDataChannelOpen(remotePeerId);
    };

    dc.onclose = () => {
      console.log(`[DataChannel Close] Remote Peer: ${remotePeerId}`);
      this.dataChannels.delete(remotePeerId);
      this.callbacks.onDataChannelClose(remotePeerId);
    };

    dc.onerror = (err) => {
      console.error(`[DataChannel Error] Remote Peer: ${remotePeerId}`, err);
    };

    dc.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        this.callbacks.onBinaryChunk(remotePeerId, event.data);
      } else {
        try {
          const parsed = JSON.parse(event.data);
          this.callbacks.onControlMessage(remotePeerId, parsed);
        } catch (e) {
          console.warn('[DataChannel] Received non-JSON string', event.data);
        }
      }
    };
  }

  private async handleOffer(senderId: string, offer: RTCSessionDescriptionInit) {
    let pc = this.connections.get(senderId);
    if (!pc) {
      pc = this.createPeerConnection(senderId);
      this.connections.set(senderId, pc);
    }

    await pc.setRemoteDescription(new RTCSessionDescription(offer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    this.signaling.send({
      type: 'webrtc-signal',
      sessionId: this.sessionId,
      senderId: this.localPeerId,
      targetId: senderId,
      payload: { senderId: this.localPeerId, signal: answer },
      timestamp: Date.now(),
    });
  }

  private async handleAnswer(senderId: string, answer: RTCSessionDescriptionInit) {
    const pc = this.connections.get(senderId);
    if (pc) {
      await pc.setRemoteDescription(new RTCSessionDescription(answer));
    }
  }

  private async handleCandidate(senderId: string, candidate: RTCIceCandidateInit) {
    const pc = this.connections.get(senderId);
    if (pc) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn('[WebRTC] Candidate error', e);
      }
    }
  }

  public sendControl(remotePeerId: string, message: any): boolean {
    const dc = this.dataChannels.get(remotePeerId);
    if (dc && dc.readyState === 'open') {
      dc.send(JSON.stringify(message));
      return true;
    }
    return false;
  }

  public sendChunk(remotePeerId: string, buffer: ArrayBuffer): boolean {
    const dc = this.dataChannels.get(remotePeerId);
    if (dc && dc.readyState === 'open') {
      dc.send(buffer);
      return true;
    }
    return false;
  }

  public getBufferedAmount(remotePeerId: string): number {
    const dc = this.dataChannels.get(remotePeerId);
    return dc ? dc.bufferedAmount : 0;
  }

  public waitForBufferDrain(
    remotePeerId: string,
    highWaterMark: number,
    lowWaterMark = Math.floor(highWaterMark / 2)
  ): Promise<void> {
    const dc = this.dataChannels.get(remotePeerId);
    if (!dc || dc.readyState !== 'open' || dc.bufferedAmount <= highWaterMark) {
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      dc.bufferedAmountLowThreshold = lowWaterMark;
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        dc.removeEventListener('bufferedamountlow', onLow);
        dc.removeEventListener('close', finish);
        clearTimeout(timer);
        resolve();
      };

      const onLow = () => finish();
      dc.addEventListener('bufferedamountlow', onLow);
      dc.addEventListener('close', finish);
      // Safety fallback in case browser doesn't fire bufferedamountlow promptly
      const timer = setTimeout(finish, 100);
    });
  }

  public isDirectP2PReady(remotePeerId: string): boolean {
    const dc = this.dataChannels.get(remotePeerId);
    return dc !== undefined && dc.readyState === 'open';
  }

  public disconnectPeer(remotePeerId: string) {
    const dc = this.dataChannels.get(remotePeerId);
    if (dc) {
      dc.close();
      this.dataChannels.delete(remotePeerId);
    }
    const pc = this.connections.get(remotePeerId);
    if (pc) {
      pc.close();
      this.connections.delete(remotePeerId);
    }
  }

  public destroy() {
    this.unsubs.forEach((unsub) => unsub());
    this.dataChannels.forEach((dc) => dc.close());
    this.connections.forEach((pc) => pc.close());
    this.dataChannels.clear();
    this.connections.clear();
  }
}

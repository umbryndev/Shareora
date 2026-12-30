import { usePreferences } from './preferences';
import { configuredApiUrl, getSessionApiUrl } from './config';
import React, { useState, useEffect, useRef } from 'react';
import {
  Sidebar,
  NavItem
} from './components/common/Sidebar';
import { Header } from './components/common/Header';
import { OverviewView } from './components/dashboard/OverviewView';
import { QuickShareModal } from './components/dashboard/QuickShareModal';
import { ShareSessionModal } from './components/dashboard/ShareSessionModal';
import { JoinRoomModal } from './components/dashboard/JoinRoomModal';
import { RemoteExplorer } from './components/explorer/RemoteExplorer';
import { ConnectedDevicesView } from './components/devices/ConnectedDevicesView';
import { TransfersView } from './components/transfers/TransfersView';
import { TransferHistoryView } from './components/history/TransferHistoryView';
import { FavoritesView } from './components/favorites/FavoritesView';
import { SettingsView } from './components/settings/SettingsView';
import { useToast } from './components/common/Toast';

import { SignalingClient } from './services/signaling';
import { PeerConnectionManager } from './services/webrtc';
import { TransferPipeline } from './services/transfers';
import { HostFileSystemStore } from './utils/fileScanner';
import {
  SessionConfig,
  VirtualFileNode,
  DeviceInfo,
  TransferProgress
} from './types';
import {
  generatePeerId,
  detectDeviceInfo,
  hashPassword,
  sha256
} from './utils/crypto';
import { Lock, KeyRound, AlertTriangle, ArrowRight } from 'lucide-react';

export function App() {
  const { showToast } = useToast();

  // Navigation & UI state
  const { preferences } = usePreferences();
  const [currentTab, setCurrentTab] = useState<NavItem>(preferences.startupPage);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(preferences.startCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isQuickShareOpen, setIsQuickShareOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isJoinModalOpen, setIsJoinModalOpen] = useState(false);

  // Network & Signaling state
  const [isOnline, setIsOnline] = useState(false);
  const [currentDevice] = useState<DeviceInfo>(() => {
    const info = detectDeviceInfo();
    return {
      peerId: generatePeerId(),
      deviceName: info.deviceName,
      os: info.os,
      browser: info.browser,
      connectedAt: Date.now(),
      isHost: false,
    };
  });
  // Host Session State
  const [activeSession, setActiveSession] = useState<SessionConfig | null>(null);
  const [virtualIndex, setVirtualIndex] = useState<VirtualFileNode | null>(null);

  // Guest Remote Session State (when joining via ?session=ID)
  const [guestSessionId, setGuestSessionId] = useState<string | null>(null);
  const [guestSessionConfig, setGuestSessionConfig] = useState<SessionConfig | null>(null);
  const [guestPasswordRequired, setGuestPasswordRequired] = useState(false);
  const [guestPasswordInput, setGuestPasswordInput] = useState('');
  const [guestPasswordError, setGuestPasswordError] = useState('');
  const [isGuestAuthorized, setIsGuestAuthorized] = useState(false);

  // Mesh & Transfers state
  const [connectedDevices, setConnectedDevices] = useState<DeviceInfo[]>([]);
  const [transfers, setTransfers] = useState<TransferProgress[]>([]);

  // Services references
  const signaling = SignalingClient.getInstance();
  const pipeline = TransferPipeline.getInstance();
  const p2pRef = useRef<PeerConnectionManager | null>(null);

  const activeSessionRef = useRef<SessionConfig | null>(null);
  const virtualIndexRef = useRef<VirtualFileNode | null>(null);
  const pendingDownloadIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeSessionRef.current = activeSession;
  }, [activeSession]);

  useEffect(() => {
    virtualIndexRef.current = virtualIndex;
  }, [virtualIndex]);

  // Check URL parameters for guest session
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const rawSid = urlParams.get('session');
    const sid = rawSid?.trim().toLowerCase();
    if (sid) {
      setGuestSessionId(sid);
      checkRemoteSession(sid);
    }
  }, []);

  const checkRemoteSession = async (sid: string) => {
    try {
      // 1. First try configured API URL or relative /api/sessions (works through proxy/same-origin)
      let res = await fetch(getSessionApiUrl(sid));
      const host = window.location.hostname || 'localhost';
      const isLocalHost =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '[::1]' ||
        /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
        /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);

      if (!res.ok && !configuredApiUrl && isLocalHost) {
        // 2. Fallback to direct port 4000 if running split local dev
        const httpProtocol = window.location.protocol;
        res = await fetch(`${httpProtocol}//${host}:${import.meta.env.VITE_DEV_BACKEND_PORT || '4000'}/api/sessions/${sid}`);
      }
      if (res.ok) {
        const data = await res.json();
        setGuestSessionConfig(data);
        if (data.isPasswordProtected) {
          setGuestPasswordRequired(true);
        } else {
          joinGuestSession(sid);
        }
      } else {
        joinGuestSession(sid);
      }
    } catch {
      joinGuestSession(sid);
    }
  };

  const handleGuestPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestSessionId) return;
    setGuestPasswordError('');

    joinGuestSession(guestSessionId, guestPasswordInput);
  };

  const joinGuestSession = async (sid: string, passwordPlain?: string) => {
    const timestamp = Date.now();
    let passwordProof: string | undefined = undefined;
    if (passwordPlain && guestSessionConfig?.salt) {
      const derivedHash = await hashPassword(passwordPlain, guestSessionConfig.salt);
      passwordProof = await sha256(`${derivedHash}:${sid}:${currentDevice.peerId}:${timestamp}`);
    }

    signaling.send({
      type: 'join-session',
      sessionId: sid,
      senderId: currentDevice.peerId,
      payload: {
        isHost: false,
        device: currentDevice,
        passwordProof,
      },
      timestamp,
    });
  };

  // Initialize Network & Signaling
  useEffect(() => {
    let hasAnnouncedConnection = false;
    const unsubConn = signaling.onConnectionChange((connected) => {
      setIsOnline(connected);
      if (connected) {
        if (!hasAnnouncedConnection) {
          hasAnnouncedConnection = true;
          showToast({
            type: 'success',
            title: 'Signaling Mesh Connected',
            message: 'Real-time peer discovery and WebRTC negotiation ready.',
          });
        }

        // Re-register active host session on reconnect (e.g. after server restart or network drop)
        const currentHostSession = activeSessionRef.current;
        const currentIndex = virtualIndexRef.current;
        if (currentHostSession && currentIndex) {
          signaling.send({
            type: 'join-session',
            sessionId: currentHostSession.sessionId,
            senderId: currentDevice.peerId,
            payload: {
              isHost: true,
              hostToken: currentHostSession.sessionToken,
              sessionConfig: currentHostSession,
              virtualIndex: currentIndex,
              device: { ...currentDevice, isHost: true },
            },
            timestamp: Date.now(),
          });
        }
      }
    });

    signaling.connect();

    const unsubJoined = signaling.on('session-joined', (msg) => {
      if (msg.payload?.config) {
        if (msg.payload.isHost) {
          setActiveSession(msg.payload.config);
        } else {
          setGuestSessionConfig(msg.payload.config);
          setIsGuestAuthorized(true);
          setGuestPasswordRequired(false);
          setCurrentTab('folders');
          showToast({
            type: 'info',
            title: 'Joined Remote Session',
            message: `Connected to "${msg.payload.config.folderName}".`,
          });
        }
      }
      if (msg.payload?.virtualIndex) {
        setVirtualIndex(msg.payload.virtualIndex);
      }
      if (msg.payload?.existingPeers) {
        setConnectedDevices(msg.payload.existingPeers);
      }
    });

    const unsubPeerJoined = signaling.on('peer-joined', (msg) => {
      const dev = msg.payload?.device as DeviceInfo;
      if (dev && dev.peerId !== currentDevice.peerId) {
        setConnectedDevices((prev) => {
          if (prev.some((p) => p.peerId === dev.peerId)) return prev;
          return [...prev, dev];
        });

        showToast({
          type: 'info',
          title: 'Peer Device Connected',
          message: `${dev.deviceName} joined the sharing mesh.`,
        });

        if (p2pRef.current) {
          p2pRef.current.connectToPeer(dev.peerId);
        }
      }
    });

    const unsubPeerLeft = signaling.on('peer-left', (msg) => {
      const pid = msg.payload?.peerId;
      if (pid) {
        setConnectedDevices((prev) => prev.filter((d) => d.peerId !== pid));
      }
      if (msg.payload?.isHost && !activeSessionRef.current) {
        setGuestSessionId(null);
        setGuestSessionConfig(null);
        setIsGuestAuthorized(false);
        setGuestPasswordRequired(false);
        setVirtualIndex(null);
        setConnectedDevices([]);
        p2pRef.current?.destroy();
        p2pRef.current = null;
        showToast({
          type: 'info',
          title: 'Host Disconnected',
          message: 'The host closed or ended the sharing session.',
        });
      }
    });

    const unsubError = signaling.on('session-error', (msg) => {
      if (msg.payload?.code === 'PASSWORD_REQUIRED') {
        if (msg.payload?.sessionConfig) {
          setGuestSessionConfig({
            ...msg.payload.sessionConfig,
            salt: msg.payload.salt,
          });
        }
        setGuestPasswordRequired(true);
      } else if (msg.payload?.code === 'INVALID_PASSWORD') {
        setGuestPasswordError('Invalid password. Please try again.');
        showToast({
          type: 'error',
          title: 'Access Denied',
          message: 'The password entered was incorrect.',
        });
      } else {
        if (!activeSessionRef.current && msg.payload?.code !== 'RATE_LIMITED') {
          setGuestSessionId(null);
        }
        showToast({
          type: 'error',
          title: 'Session Error',
          message: msg.payload?.message || 'Error communicating with session server.',
        });
      }
    });

    const unsubIndex = signaling.on('update-index', (msg) => {
      if (msg.payload) {
        setVirtualIndex(msg.payload);
      }
    });

    const unsubEnded = signaling.on('end-session', (msg) => {
      if (!activeSessionRef.current) {
        setGuestSessionId(null);
        setGuestSessionConfig(null);
        setIsGuestAuthorized(false);
        setGuestPasswordRequired(false);
        setVirtualIndex(null);
        setConnectedDevices([]);
        p2pRef.current?.destroy();
        p2pRef.current = null;
        showToast({
          type: 'info',
          title: 'Sharing Ended',
          message: msg.payload?.message || 'The host ended this sharing session.',
        });
      }
    });

    return () => {
      unsubConn();
      unsubJoined();
      unsubPeerJoined();
      unsubPeerLeft();
      unsubError();
      unsubIndex();
      unsubEnded();
    };
  }, [currentDevice.peerId, showToast]);

  // Setup WebRTC and Transfer Pipeline
  useEffect(() => {
    const activeSid = activeSession?.sessionId || guestSessionId;
    if (!activeSid) return;

    const p2p = new PeerConnectionManager(currentDevice.peerId, activeSid, {
      onDataChannelOpen: () => {
        showToast({
          type: 'success',
          title: 'Direct P2P Link Established',
          message: 'Ultra-low latency SCTP binary channel active.',
        });
      },
      onDataChannelClose: () => {},
      onBinaryChunk: (peerId, data) => {
        pipeline.handleIncomingBinary(data, peerId);
      },
      onControlMessage: (peerId, message) => {
        pipeline.handleControlMessage(peerId, message);
      },
      onConnectionStateChange: () => {},
    });

    p2pRef.current = p2p;
    pipeline.initialize(currentDevice.peerId, activeSid, p2p);

    const unsubProgress = pipeline.onProgress((progress) => {
      setTransfers((prev) => {
        const idx = prev.findIndex((t) => t.transferId === progress.transferId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = progress;
          return next;
        }
        return [progress, ...prev];
      });

      if (progress.status === 'completed') {
        showToast({
          type: 'success',
          title: 'Transfer Completed',
          message: `Successfully transferred ${progress.fileName}.`,
        });
      }
    });

    pipeline.setPermissions(activeSession ? activeSession.permissions : null);

    const unsubReceived = pipeline.onFileReceived(async (fileId, fileName, blob, subPath) => {
      if (activeSession) {
        if (!activeSession.permissions.allowUpload) {
          console.warn('[Security] Rejected incoming file write: uploads are disabled for this session.');
          return;
        }
        const success = await HostFileSystemStore.getInstance().writeFile(
          subPath,
          fileName,
          blob,
          activeSession.permissions.allowOverwrite
        );
        if (success) {
          showToast({
            type: 'success',
            title: 'File Saved to Local Disk',
            message: `${fileName} written back to local directory.`,
          });
        }
      } else if (pendingDownloadIdsRef.current.has(fileId)) {
        pendingDownloadIdsRef.current.delete(fileId);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    });

    return () => {
      unsubProgress();
      unsubReceived();
      p2p.destroy();
    };
  }, [activeSession?.sessionId, guestSessionId, currentDevice.peerId, showToast]);

  const handleSessionCreated = async (config: SessionConfig, rootNode: VirtualFileNode) => {
    setActiveSession(config);
    setVirtualIndex(rootNode);
    currentDevice.isHost = true;

    signaling.send({
      type: 'join-session',
      sessionId: config.sessionId,
      senderId: currentDevice.peerId,
      payload: {
        isHost: true,
        hostToken: config.sessionToken,
        sessionConfig: config,
        virtualIndex: rootNode,
        device: currentDevice,
      },
      timestamp: Date.now(),
    });

    setIsShareModalOpen(true);
    showToast({
      type: 'success',
      title: 'Share Session Active',
      message: `Folder "${config.folderName}" is now ready for peer connections.`,
    });
  };

  const handleStopSharing = () => {
    if (activeSession) {
      signaling.send({
        type: 'end-session',
        sessionId: activeSession.sessionId,
        senderId: currentDevice.peerId,
        payload: {
          hostToken: activeSession.sessionToken,
        },
        timestamp: Date.now(),
      });
      activeSessionRef.current = null;
      virtualIndexRef.current = null;
      HostFileSystemStore.getInstance().clear();
      setActiveSession(null);
      setVirtualIndex(null);
      setConnectedDevices([]);
      p2pRef.current?.destroy();
      p2pRef.current = null;
      showToast({
        type: 'info',
        title: 'Sharing Terminated',
        message: 'The folder sharing session has been closed.',
      });
    }
  };

  const handleDownloadFile = (node: VirtualFileNode) => {
    const hostPeer = connectedDevices.find((d) => d.isHost) || connectedDevices[0];
    const targetPeerId = hostPeer ? hostPeer.peerId : 'host';
    pendingDownloadIdsRef.current.add(node.id);
    pipeline.requestFileDownload(node.id, node.path, targetPeerId, 0);
    setCurrentTab('transfers');
    showToast({
      type: 'info',
      title: 'Download Queued',
      message: `Requesting ${node.name} from peer...`,
    });
  };

  const handlePreviewFile = async (node: VirtualFileNode): Promise<Blob | null> => {
    if (activeSession) {
      const file = await HostFileSystemStore.getInstance().getFile(node.path);
      if (file) return file;
    }

    return new Promise((resolve) => {
      const hostPeer = connectedDevices.find((d) => d.isHost) || connectedDevices[0];
      const targetPeerId = hostPeer ? hostPeer.peerId : 'host';

      pipeline.requestFileDownload(node.id, node.path, targetPeerId, 0);
      const unsub = pipeline.onFileReceived((fId, _fName, blob) => {
        if (fId === node.id) {
          unsub();
          resolve(blob);
        }
      });

      setTimeout(() => {
        unsub();
        resolve(null);
      }, 15000);
    });
  };

  const handleUploadFiles = (files: FileList, targetSubPath: string) => {
    const hostPeer = connectedDevices.find((d) => d.isHost) || connectedDevices[0];
    const targetPeerId = hostPeer ? hostPeer.peerId : 'host';

    for (let i = 0; i < files.length; i++) {
      pipeline.requestFileUpload(files[i], targetSubPath, targetPeerId);
    }
    setCurrentTab('transfers');
    showToast({
      type: 'info',
      title: 'Upload Queued',
      message: `Uploading ${files.length} file(s) to host device...`,
    });
  };

  const handleDisconnectPeer = (peerId: string) => {
    p2pRef.current?.disconnectPeer(peerId);
    setConnectedDevices((prev) => prev.filter((d) => d.peerId !== peerId));
    showToast({
      type: 'warning',
      title: 'Peer Disconnected',
      message: `Connection closed with peer ${peerId}.`,
    });
  };

  const activeTransfersCount = transfers.filter((t) => t.status === 'in_progress').length;

  return (
    <div className="workspace-shell flex h-screen w-screen overflow-hidden">
      {/* Password Challenge Screen */}
      {guestPasswordRequired && !isGuestAuthorized ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#07090e]/90 backdrop-blur-xl">
          <div className="w-full max-w-md liquid-glass-modal rounded-3xl p-8 border border-white/10 shadow-2xl text-center space-y-6 animate-fadeIn">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-amber-500/20 to-orange-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 mx-auto shadow-lg shadow-amber-500/10">
              <Lock className="w-8 h-8" />
            </div>

            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">
                Password Protected Share
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Enter the secret password configured by the host to access{' '}
                <span className="text-blue-400 font-semibold font-mono">
                  {guestSessionConfig?.folderName || 'this folder'}
                </span>
                .
              </p>
            </div>

            <form onSubmit={handleGuestPasswordSubmit} className="space-y-4">
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  required
                  value={guestPasswordInput}
                  onChange={(e) => setGuestPasswordInput(e.target.value)}
                  placeholder="Enter session password..."
                  className="w-full pl-10 pr-4 py-3 text-sm rounded-xl liquid-glass-input"
                />
              </div>

              {guestPasswordError && (
                <div className="flex items-center space-x-1.5 text-xs text-rose-400 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{guestPasswordError}</span>
                </div>
              )}

              <button
                type="submit"
                className="w-full py-3 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:opacity-95 text-white font-semibold text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center space-x-2 transition-all cursor-pointer"
              >
                <span>Authorize & Connect</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {/* Main Sidebar */}
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={setMobileMenuOpen}
        activeTransfersCount={activeTransfersCount}
        connectedDevicesCount={connectedDevices.length}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col h-full overflow-hidden w-full">
        {/* Top Header */}
        <Header
          isOnline={isOnline}
          activeSessionId={activeSession?.sessionId || guestSessionId}
          currentDevice={currentDevice}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onOpenQuickShare={() => setIsQuickShareOpen(true)}
          onOpenJoinRoom={() => setIsJoinModalOpen(true)}
          onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
        />

        {/* Viewport Router */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:px-10 lg:py-8">
          <div className="max-w-6xl mx-auto space-y-6">
            {currentTab === 'overview' && (
              <OverviewView
                activeSession={activeSession || guestSessionConfig}
                rootNode={virtualIndex}
                activePeersCount={connectedDevices.length}
                activeTransfers={transfers}
                connectedDevices={connectedDevices}
                onOpenQuickShare={() => setIsQuickShareOpen(true)}
                onOpenShareModal={() => setIsShareModalOpen(true)}
                onOpenJoinModal={() => setIsJoinModalOpen(true)}
                onStopSharing={handleStopSharing}
                onNavigateToTab={setCurrentTab}
              />
            )}

            {currentTab === 'folders' && (
              <div className="space-y-4 animate-fadeIn">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="explorer-page-heading"><div className="page-kicker"><span className="kicker-line" /> Workspace</div>
                    <h2 className="text-xl font-bold text-white tracking-tight">
                      {activeSession
                        ? `Shared: ${activeSession.folderName}`
                        : guestSessionConfig
                        ? `Remote Folder: ${guestSessionConfig.folderName}`
                        : 'Shared folders'}
                    </h2>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Browse folders, preview files and manage your selections.
                    </p>
                  </div>
                  {activeSession && (
                    <button
                      onClick={() => setIsShareModalOpen(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs font-semibold cursor-pointer w-fit"
                    >
                      Share Link & QR
                    </button>
                  )}
                </div>

                <RemoteExplorer
                  rootNode={virtualIndex}
                  folderName={
                    activeSession?.folderName ||
                    guestSessionConfig?.folderName ||
                    'Shared Folder'
                  }
                  permissions={
                    activeSession?.permissions ||
                    guestSessionConfig?.permissions || {
                      allowDownload: true,
                      allowUpload: true,
                      allowDelete: false,
                      allowOverwrite: false,
                    }
                  }
                  onDownloadFile={handleDownloadFile}
                  onPreviewFile={handlePreviewFile}
                  onUploadFiles={handleUploadFiles}
                  isHost={!!activeSession}
                />
              </div>
            )}

            {currentTab === 'devices' && (
              <ConnectedDevicesView
                currentDevice={currentDevice}
                connectedDevices={connectedDevices}
                onDisconnectPeer={handleDisconnectPeer}
                onOpenJoinModal={() => setIsJoinModalOpen(true)}
              />
            )}

            {currentTab === 'transfers' && (
              <TransfersView
                onOpenFolders={() => setCurrentTab('folders')}
                transfers={transfers}
                onPause={(id) => pipeline.pauseTransfer(id)}
                onResume={(id) => pipeline.resumeTransfer(id)}
                onCancel={(id) => pipeline.cancelTransfer(id)}
              />
            )}

            {currentTab === 'history' && (
              <TransferHistoryView />
            )}

            {currentTab === 'favorites' && (
              <FavoritesView onNavigateToExplorer={() => setCurrentTab('folders')} />
            )}

            {currentTab === 'settings' && (
              <SettingsView />
            )}
          </div>
        </main>
      </div>

      {/* Quick Share Modal */}
      <QuickShareModal
        isOpen={isQuickShareOpen}
        onClose={() => setIsQuickShareOpen(false)}
        currentDevice={currentDevice}
        onSessionCreated={handleSessionCreated}
      />

      {/* Active Share Session Details & QR Modal */}
      {isShareModalOpen && (
        <ShareSessionModal
          sessionConfig={activeSession}
          onClose={() => setIsShareModalOpen(false)}
          onStopSharing={handleStopSharing}
        />
      )}

      {/* Manual Pairing / Join Device Modal */}
      <JoinRoomModal
        isOpen={isJoinModalOpen}
        onClose={() => setIsJoinModalOpen(false)}
        onJoinRoom={(sessionId) => {
          setGuestSessionId(sessionId);
          checkRemoteSession(sessionId);
        }}
      />
    </div>
  );
}









import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Share2, Copy, Check, Clock, Download, Upload, ExternalLink, X, Smartphone, Lock, Wifi, Monitor, Link2 } from 'lucide-react';
import { SessionConfig } from '../../types';
import './ShareSessionModal.css';
import { buildShareLink, ShareLinkMode } from '../../utils/shareLink';

interface ShareSessionModalProps {
  isOpen?: boolean;
  sessionConfig: SessionConfig | null;
  onClose: () => void;
  onStopSharing: () => void;
}



export const ShareSessionModal: React.FC<ShareSessionModalProps> = ({
  isOpen = true, sessionConfig, onClose, onStopSharing,
}) => {
  const [mode, setMode] = useState<ShareLinkMode>('local');
  const [lanIp, setLanIp] = useState('');
  const [ipStatus, setIpStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [qr, setQr] = useState<{ url: string; svg: string } | null>(null);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

  useEffect(() => {
    if (!isOpen || !sessionConfig || !isLoopback) return;
    const controller = new AbortController();
    setIpStatus('loading');
    setLanIp('');
    setMode('local');

    // Use the application's existing address endpoint.
    const loadAddress = async () => {
      const urls = ['/api/network-ips', `${window.location.protocol}//${window.location.hostname}:4000/api/network-ips`];
      for (const url of urls) {
        try {
          const response = await fetch(url, { signal: controller.signal });
          if (!response.ok) continue;
          const data = await response.json();
          if (typeof data.primaryIp === 'string' && /^\d{1,3}(\.\d{1,3}){3}$/.test(data.primaryIp)) {
            if (!controller.signal.aborted) {
              setLanIp(data.primaryIp);
              setIpStatus('ready');
            }
            return;
          }
        } catch {
          if (controller.signal.aborted) return;
        }
      }
      if (!controller.signal.aborted) setIpStatus('unavailable');
    };
    void loadAddress();
    return () => controller.abort();
  }, [isOpen, sessionConfig?.sessionId, isLoopback]);

  const effectiveMode = isLoopback && mode === 'lan' && lanIp ? 'lan' : 'local';
  const shareableUrl = sessionConfig
    ? buildShareLink(window.location.origin, sessionConfig.sessionId, effectiveMode, lanIp)
    : '';

  useEffect(() => {
    if (!isOpen || !shareableUrl) return;
    let current = true;
    QRCode.toString(shareableUrl, {
      type: 'svg', color: { dark: '#172018', light: '#ffffff' }, margin: 4, width: 192,
    }).then(svg => {
      if (current) setQr({ url: shareableUrl, svg });
    }).catch(() => {
      if (current) setQr(null);
    });
    return () => { current = false; };
  }, [isOpen, shareableUrl]);

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = window.setTimeout(() => setCopyState('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  useEffect(() => {
    if (!isOpen || !sessionConfig) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, sessionConfig, onClose]);

  if (!isOpen || !sessionConfig) return null;

  const switchMode = (next: ShareLinkMode) => {
    if (next === 'lan' && !lanIp) return;
    setCopyState('idle');
    setMode(next);
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  return <div className="share-dialog-overlay">
    <section className="share-dialog" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
      <header className="share-dialog-header">
        <div className="share-dialog-brand">
          <span className="share-dialog-mark"><Share2 size={20} /></span>
          <div><div className="share-dialog-status"><span /> Sharing active</div>
            <h2 id="share-dialog-title">{sessionConfig.folderName}</h2>
            <p>Session <code>{sessionConfig.sessionId}</code></p>
          </div>
        </div>
        <button className="share-close" onClick={onClose} aria-label="Close sharing details"><X size={20} /></button>
      </header>

      <div className="share-dialog-body">
        <div className="share-link-controls">
          <h3>Share link</h3>
          {isLoopback && <div className="link-mode" role="group" aria-label="Link address">
            <button aria-pressed={effectiveMode === 'local'} onClick={() => switchMode('local')}><Monitor size={15} /> Localhost</button>
            <button aria-pressed={effectiveMode === 'lan'} disabled={!lanIp} onClick={() => switchMode('lan')}><Wifi size={15} /> LAN IP</button>
          </div>}
          <label className="share-url-label" htmlFor="share-url">Current link</label>
          <div className="share-url-row">
            <input id="share-url" readOnly value={shareableUrl} onFocus={e => e.currentTarget.select()} />
            <button onClick={copyLink} aria-label={copyState === 'copied' ? 'Link copied' : 'Copy link'}>
              {copyState === 'copied' ? <Check size={17} /> : <Copy size={17} />}
            </button>
          </div>
          <p className="share-hint" aria-live="polite">
            {copyState === 'failed' ? 'Copy failed. Select the link and copy it manually.' :
              copyState === 'copied' ? 'Link copied.' :
              !isLoopback ? 'This link uses the current app address.' :
              effectiveMode === 'lan' ? 'Use this link on another device connected to the same network.' :
              ipStatus === 'loading' ? 'Checking for the available LAN address…' :
              ipStatus === 'unavailable' ? 'LAN address unavailable. The localhost link works on this computer.' :
              'Localhost works on this computer. Select LAN IP for another device on the same network.'}
          </p>
          <div className="share-meta">
            <span><Lock size={15} /> {sessionConfig.isPasswordProtected ? 'Password protected' : 'No password'}</span>
            <span><Clock size={15} /> {sessionConfig.expiresAt
              ? `Expires in ${Math.max(1, Math.ceil((sessionConfig.expiresAt - Date.now()) / 3600000))}h` : 'No expiration'}</span>
          </div>
        </div>
        <div className="share-qr">
          {qr?.url === shareableUrl
            ? <div className="share-qr-image" role="img" aria-label="QR code for the current share link" dangerouslySetInnerHTML={{ __html: qr.svg }} />
            : <div className="share-qr-placeholder">QR unavailable</div>}
          <span><Smartphone size={14} /> Scan link</span>
        </div>
      </div>
      <div className="share-permissions">
        <span><Download size={15} /> Downloads {sessionConfig.permissions.allowDownload ? 'on' : 'off'}</span>
        <span><Upload size={15} /> Uploads {sessionConfig.permissions.allowUpload ? 'on' : 'off'}</span>
        <a href={shareableUrl} target="_blank" rel="noreferrer"><Link2 size={15} /> Guest view <ExternalLink size={13} /></a>
      </div>
      <footer className="share-dialog-footer">
        <button className="end-share" onClick={() => { onStopSharing(); onClose(); }}>End sharing</button>
        <button className="keep-share" onClick={onClose}>Keep running</button>
      </footer>
    </section>
  </div>;
};


import React, { useEffect, useRef, useState } from 'react';
import { Link2, X, ArrowRight, Keyboard, AlertCircle } from 'lucide-react';
import './JoinRoomModal.css';

interface JoinRoomModalProps {
  isOpen: boolean;
  onClose: () => void;
  onJoinRoom: (sessionId: string) => void;
}

export const JoinRoomModal: React.FC<JoinRoomModalProps> = ({ isOpen, onClose, onJoinRoom }) => {
  const [codeInput, setCodeInput] = useState('');
  const [error, setError] = useState('');
  const [closing, setClosing] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const isLink = /^https?:\/\//i.test(codeInput.trim());

  useEffect(() => {
    if (!isOpen) {
      setClosing(false);
      return;
    }
    const previousFocus = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => {
      window.clearTimeout(closeTimer.current);
      previousFocus?.focus();
    };
  }, [isOpen]);

  const requestClose = () => {
    if (closing) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    setClosing(true);
    closeTimer.current = window.setTimeout(() => {
      setClosing(false);
      onClose();
    }, 160);
  };

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
      }
      if (event.key === 'Tab') {
        const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled)') ?? []);
        const first = items[0];
        const last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!isOpen) return null;

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const clean = codeInput.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    let extractedSession = clean;
    if (codeInput.includes('session=')) {
      const match = codeInput.match(/session=([a-z0-9]+)/i);
      if (match?.[1]) extractedSession = match[1].toLowerCase();
    }
    if (!extractedSession) {
      setError('Enter a pairing code or a share link to continue.');
      inputRef.current?.focus();
      return;
    }
    onJoinRoom(extractedSession);
    setCodeInput('');
    setError('');
    onClose();
  };

  return <div className={`join-overlay ${closing ? 'is-closing' : ''}`} onMouseDown={event => {
    if (event.target === event.currentTarget) requestClose();
  }}>
    <div ref={dialogRef} className="join-dialog" role="dialog" aria-modal="true" aria-labelledby="join-title" aria-describedby="join-description">
      <div className="join-header">
        <div className="join-mark"><Link2 size={21} /></div>
        <div className="join-heading">
          <h2 id="join-title">Pair a device</h2>
          <p id="join-description">Connect to a shared folder using a code or link.</p>
        </div>
        <button type="button" className="join-close" onClick={requestClose} aria-label="Close pairing dialog"><X size={19} /></button>
      </div>
      <form onSubmit={handleSubmit} className="join-form">
        <label htmlFor="pair-code">Pairing code or share link</label>
        <div className={`join-input-wrap ${error ? 'has-error' : ''}`}>
          <span className="join-input-icon" key={isLink ? 'link' : 'code'}>{isLink ? <Link2 size={18} /> : <Keyboard size={18} />}</span>
          <input ref={inputRef} id="pair-code" value={codeInput}
            onChange={event => { setCodeInput(event.target.value); setError(''); }}
            placeholder="Enter code or paste link" autoComplete="off" spellCheck={false}
            aria-invalid={!!error} aria-describedby="join-hint" />
        </div>
        <div id="join-hint" className={`join-hint ${error ? 'is-error' : ''}`} aria-live="polite">
          <span key={error || (isLink ? 'link' : 'code')}>
            {error ? <><AlertCircle size={15} />{error}</> :
              isLink ? <><Link2 size={15} />Share link entered</> :
              <>Find the pairing code in the host’s sharing details.</>}
          </span>
        </div>
        <div className="join-actions">
          <button type="button" className="join-cancel" onClick={requestClose}>Cancel</button>
          <button type="submit" className="join-submit">Connect <ArrowRight size={17} /></button>
        </div>
      </form>
    </div>
  </div>;
};


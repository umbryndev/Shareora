import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, Activity, Pause, Play, X, Check, Clock, FolderOpen, Search } from 'lucide-react';
import { TransferProgress } from '../../types';
import { formatBytes, formatSpeed, formatTimeRemaining } from '../../utils/crypto';
import './TransfersView.css';

interface TransfersViewProps {
  transfers: TransferProgress[];
  onPause: (transferId: string) => void;
  onResume: (transferId: string) => void;
  onCancel: (transferId: string) => void;
  onOpenFolders?: () => void;
}

const isOngoing = (t: TransferProgress) => ['pending', 'in_progress', 'paused'].includes(t.status);
const statusLabels: Record<TransferProgress['status'], string> = {
  pending: 'Pending', in_progress: 'In progress', paused: 'Paused',
  completed: 'Completed', failed: 'Failed', cancelled: 'Cancelled',
};

export const TransfersView: React.FC<TransfersViewProps> = ({ transfers, onPause, onResume, onCancel, onOpenFolders }) => {
  const [filter, setFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [query, setQuery] = useState('');
  const ongoing = transfers.filter(isOngoing).length;
  const completed = transfers.filter(t => t.status === 'completed').length;
  const speed = transfers.reduce((sum, t) => t.status === 'in_progress' ? sum + t.speedBytesPerSec : sum, 0);
  const visible = transfers.filter(t =>
    (filter === 'all' || (filter === 'active' ? isOngoing(t) : t.status === 'completed')) &&
    t.fileName.toLowerCase().includes(query.trim().toLowerCase()));

  return <div className="transfers-page">
    <div className="transfers-heading">
      <div><div className="page-kicker"><span className="kicker-line" /> Workspace</div>
        <h1>Active transfers</h1><p>Track and manage file transfers in this session.</p></div>
    </div>
    <section className="transfer-summary" aria-label="Transfer summary">
      <div><span className="transfer-summary-icon"><Activity size={18} /></span><span><small>Current speed</small><strong>{formatSpeed(speed)}</strong></span></div>
      <div><span className="transfer-summary-icon"><ArrowLeftRight size={18} /></span><span><small>Ongoing</small><strong>{ongoing}</strong></span></div>
      <div><span className="transfer-summary-icon"><Check size={18} /></span><span><small>Completed</small><strong>{completed}</strong></span></div>
    </section>
    <section className="transfer-queue" aria-label="Transfer queue">
      <div className="transfer-toolbar">
        <div className="transfer-filters" role="group" aria-label="Filter transfers">
          {([{ id: 'all', label: 'All', count: transfers.length }, { id: 'active', label: 'Ongoing', count: ongoing },
            { id: 'completed', label: 'Completed', count: completed }] as const).map(item =>
            <button key={item.id} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>
              {item.label} <span>{item.count}</span>
            </button>)}
        </div>
        {transfers.length > 0 && <div className="transfer-search"><Search size={16} />
          <input aria-label="Search transfers" placeholder="Search transfers" value={query} onChange={e => setQuery(e.target.value)} />
        </div>}
      </div>
      {visible.length === 0 ? <div className="transfer-empty">
        <span className="transfer-empty-icon">{transfers.length ? <Clock size={25} /> : <ArrowLeftRight size={25} />}</span>
        <h2>{transfers.length ? 'No matching transfers' : 'No transfers yet'}</h2>
        <p>{transfers.length ? 'Try another filter or search to see more transfers.' : 'Uploads and downloads will appear here when you start a file transfer.'}</p>
        {transfers.length ? <button className="secondary-action" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters</button>
          : onOpenFolders && <button className="secondary-action" onClick={onOpenFolders}><FolderOpen size={16} /> Browse shared folders</button>}
      </div> : <div className="transfer-items">
        {visible.map(t => {
          const progress = Math.max(0, Math.min(100, Number.isFinite(t.percentage) ? t.percentage : 0));
          const Direction = t.direction === 'upload' ? ArrowUpRight : ArrowDownLeft;
          return <article className="transfer-card" key={t.transferId}>
            <div className="transfer-card-top">
              <span className="transfer-direction"><Direction size={21} /></span>
              <div className="transfer-file-info"><h3>{t.fileName}</h3>
                <p>{t.direction === 'upload' ? 'Upload' : 'Download'} · {formatBytes(t.transferredBytes)} of {formatBytes(t.totalBytes)}</p>
              </div>
              <span className={`transfer-status status-${t.status}`}>{statusLabels[t.status]}</span>
            </div>
            <div className="transfer-progress-row">
              <div className="transfer-progress" role="progressbar" aria-label={`Progress for ${t.fileName}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
                <span style={{ width: `${progress}%` }} />
              </div>
              <strong>{Math.round(progress)}%</strong>
            </div>
            <div className="transfer-card-bottom">
              <span>{t.status === 'in_progress' ? `${formatSpeed(t.speedBytesPerSec)} · ${formatTimeRemaining(t.etaSeconds)} remaining` : statusLabels[t.status]}</span>
              <div className="transfer-controls">
                {t.status === 'in_progress' && <button onClick={() => onPause(t.transferId)}><Pause size={15} /> Pause</button>}
                {t.status === 'paused' && <button onClick={() => onResume(t.transferId)}><Play size={15} /> Resume</button>}
                {isOngoing(t) && <button className="cancel-transfer" onClick={() => onCancel(t.transferId)}><X size={15} /> Cancel</button>}
              </div>
            </div>
            {t.status === 'failed' && t.error && <p className="transfer-error">{t.error}</p>}
          </article>;
        })}
      </div>}
    </section>
  </div>;
};

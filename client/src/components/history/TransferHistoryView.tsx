import React, { useEffect, useState } from 'react';
import { History, ArrowDownLeft, ArrowUpRight, HardDrive, Search, Trash2, X } from 'lucide-react';
import { AppDatabase } from '../../utils/storage';
import { formatBytes } from '../../utils/crypto';
import { getFileIcon } from '../common/FileIcon';
import './TransferHistoryView.css';

interface HistoryItem {
  transferId: string;
  fileName: string;
  filePath: string;
  size: number;
  completedAt: number;
  direction: 'download' | 'upload';
}
type DirectionFilter = 'all' | 'download' | 'upload';

export const TransferHistoryView: React.FC = () => {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DirectionFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const db = AppDatabase.getInstance();

  const loadHistory = async () => {
    setLoading(true);
    setError('');
    try {
      const records: HistoryItem[] = await db.getHistory();
      setItems([...records].sort((a, b) => b.completedAt - a.completedAt));
    } catch {
      setError('Transfer history could not be loaded.');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { void loadHistory(); }, []);

  const filtered = items.filter(item =>
    (filter === 'all' || item.direction === filter) &&
    item.fileName.toLowerCase().includes(query.trim().toLowerCase()));
  const total = items.reduce((sum, item) => sum + (item.size || 0), 0);
  const downloads = items.filter(item => item.direction === 'download').length;
  const uploads = items.filter(item => item.direction === 'upload').length;

  const clearHistory = async () => {
    setClearing(true);
    try {
      await db.clearHistory();
      setItems([]);
      setConfirmClear(false);
      setError('');
    } catch {
      setError('History could not be cleared. Please try again.');
      setConfirmClear(false);
    } finally {
      setClearing(false);
    }
  };

  return <div className="history-page">
    <div className="history-heading">
      <div><div className="page-kicker"><span className="kicker-line" /> Workspace</div>
        <h1>Transfer history</h1><p>Review completed uploads and downloads on this device.</p></div>
      {items.length > 0 && <button className="history-clear" onClick={() => setConfirmClear(true)}><Trash2 size={16} /> Clear history</button>}
    </div>
    <section className="history-summary" aria-label="History summary">
      {[
        { label: 'Total transferred', value: formatBytes(total), icon: HardDrive },
        { label: 'Downloads', value: downloads, icon: ArrowDownLeft },
        { label: 'Uploads', value: uploads, icon: ArrowUpRight },
      ].map(({ label, value, icon: Icon }) => <div className="history-stat" key={label}>
        <span className="history-stat-icon"><Icon size={18} /></span>
        <span><small>{label}</small><strong>{value}</strong></span>
      </div>)}
    </section>
    <section className="history-panel" aria-label="Transfer records">
      <div className="history-toolbar">
        <div className="history-search"><Search size={16} />
          <input aria-label="Search transfer history" placeholder="Search file names" value={query} onChange={e => setQuery(e.target.value)} />
          {query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={15} /></button>}
        </div>
        <div className="history-filters" role="group" aria-label="Transfer direction">
          {([{ id: 'all', label: 'All' }, { id: 'download', label: 'Downloads' }, { id: 'upload', label: 'Uploads' }] as const)
            .map(option => <button key={option.id} aria-pressed={filter === option.id} onClick={() => setFilter(option.id)}>{option.label}</button>)}
        </div>
      </div>
      {error ? <div className="history-empty"><p role="alert">{error}</p>
        <button className="secondary-action" onClick={() => void loadHistory()}>Reload history</button></div>
        : loading ? <div className="history-empty" role="status">Loading history…</div>
        : filtered.length === 0 ? <div className="history-empty">
          <span className="history-empty-icon"><History size={25} /></span>
          <h2>{items.length ? 'No matching records' : 'No transfer history yet'}</h2>
          <p>{items.length ? 'Change your search or direction filter to see more records.' : 'Completed uploads and downloads will appear here.'}</p>
          {items.length > 0 && <button className="secondary-action" onClick={() => { setQuery(''); setFilter('all'); }}>Clear filters</button>}
        </div> : <div className="history-records">
          <div className="history-table-heading"><span>File</span><span>Size</span><span>Completed</span></div>
          {filtered.map(item => <article className="history-record" key={item.transferId}>
            <div className="history-file">
              <span className="history-file-icon">{getFileIcon(item.fileName, false, 'w-5 h-5')}</span>
              <span><strong>{item.fileName}</strong><small>{item.direction === 'upload' ? 'Upload' : 'Download'} · {item.filePath || item.fileName}</small></span>
            </div>
            <span className="history-size">{formatBytes(item.size)}</span>
            <time className="history-time" dateTime={new Date(item.completedAt).toISOString()}>{new Date(item.completedAt).toLocaleString()}</time>
          </article>)}
        </div>}
    </section>
    {confirmClear && <div className="history-overlay">
      <div className="history-confirm" role="alertdialog" aria-modal="true" aria-labelledby="clear-history-title">
        <h2 id="clear-history-title">Clear transfer history?</h2>
        <p>This removes the saved history records from this browser.</p>
        <div><button className="secondary-action" autoFocus disabled={clearing} onClick={() => setConfirmClear(false)}>Cancel</button>
          <button className="history-clear" disabled={clearing} onClick={() => void clearHistory()}>{clearing ? 'Clearing…' : 'Clear history'}</button></div>
      </div>
    </div>}
  </div>;
};

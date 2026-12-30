import React, { useEffect, useState } from 'react';
import { Star, Search, X, FolderOpen, ArrowUpRight, File, Folder } from 'lucide-react';
import { AppDatabase, StoredFavorite } from '../../utils/storage';
import { getFileIcon } from '../common/FileIcon';
import { formatBytes } from '../../utils/crypto';
import { CustomSelect, SelectOption } from '../common/CustomSelect';
import './FavoritesView.css';

const SORT_OPTIONS: SelectOption[] = [
  { value: 'recent', label: 'Recently starred' },
  { value: 'name', label: 'Name (A to Z)' },
  { value: 'size', label: 'Size (largest first)' },
];
type Kind = 'all' | 'files' | 'folders';

export const FavoritesView: React.FC<{ onNavigateToExplorer?: () => void }> = ({ onNavigateToExplorer }) => {
  const [favorites, setFavorites] = useState<StoredFavorite[]>([]);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const [kind, setKind] = useState<Kind>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const db = AppDatabase.getInstance();

  const load = async () => {
    setLoading(true);
    setError('');
    try { setFavorites(await db.getFavorites()); }
    catch { setError('Favorites could not be loaded.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const remove = async (id: string) => {
    try {
      await db.removeFavorite(id);
      setFavorites(prev => prev.filter(item => item.id !== id));
      setError('');
    } catch { setError('The favorite could not be removed. Please try again.'); }
  };

  const visible = favorites.filter(item =>
    (kind === 'all' || (kind === 'folders' ? item.isDirectory : !item.isDirectory)) &&
    item.name.toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) :
    sort === 'size' ? b.size - a.size : b.starredAt - a.starredAt);

  return <div className="favorites-page">
    <div className="favorites-heading">
      <div><div className="page-kicker"><span className="kicker-line" /> Workspace</div>
        <h1>Starred & favorites</h1><p>Keep frequently used files and folders close at hand.</p></div>
      <span className="favorite-count"><Star size={15} /> {favorites.length} starred</span>
    </div>
    <section className="favorites-panel" aria-label="Starred items">
      <div className="favorites-toolbar">
        <div className="favorites-filters" role="group" aria-label="Filter favorites">
          {([{ id: 'all', label: 'All', icon: Star }, { id: 'files', label: 'Files', icon: File },
            { id: 'folders', label: 'Folders', icon: Folder }] as const).map(({ id, label, icon: Icon }) =>
            <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}><Icon size={15} /> {label}</button>)}
        </div>
        <div className="favorites-tools">
          <div className="favorites-search"><Search size={16} />
            <input aria-label="Search favorites" placeholder="Search favorites" value={query} onChange={e => setQuery(e.target.value)} />
            {query && <button aria-label="Clear search" onClick={() => setQuery('')}><X size={15} /></button>}
          </div>
          <CustomSelect aria-label="Sort favorites" className="favorites-sort" options={SORT_OPTIONS} value={sort} onChange={setSort} />
        </div>
      </div>
      {error && <div className="favorites-error" role="alert">{error} <button onClick={() => void load()}>Reload</button></div>}
      {loading ? <div className="favorites-empty" role="status">Loading favorites…</div> :
        visible.length === 0 ? <div className="favorites-empty">
          <span className="favorites-empty-icon"><Star size={26} strokeWidth={1.6} /></span>
          <h2>{favorites.length ? 'No matching favorites' : 'No starred items yet'}</h2>
          <p>{favorites.length ? 'Try another search or item filter.' : 'Star files and folders in the explorer to keep them in this collection.'}</p>
          {favorites.length ? <button className="secondary-action" onClick={() => { setQuery(''); setKind('all'); }}>Clear filters</button> :
            onNavigateToExplorer && <button className="secondary-action" onClick={onNavigateToExplorer}><FolderOpen size={16} /> Browse shared folders</button>}
        </div> : <div className="favorites-grid">
          {visible.map(item => <article className="favorite-card" key={item.id}>
            <div className="favorite-card-top">
              <span className="favorite-file-icon">{getFileIcon(item.name, item.isDirectory, 'w-6 h-6')}</span>
              <button aria-label={`Remove ${item.name} from favorites`} title="Remove from favorites" className="unstar-button"
                onClick={() => void remove(item.id)}><Star size={17} fill="currentColor" /></button>
            </div>
            <h2 title={item.name}>{item.name}</h2>
            <p className="favorite-path" title={item.path}>{item.path || item.name}</p>
            <div className="favorite-card-footer">
              <span>{item.isDirectory ? 'Folder' : formatBytes(item.size)} · Starred {new Date(item.starredAt).toLocaleDateString()}</span>
              {onNavigateToExplorer && <button onClick={onNavigateToExplorer} title="Go to explorer" aria-label="Go to explorer"><ArrowUpRight size={16} /></button>}
            </div>
          </article>)}
        </div>}
    </section>
  </div>;
};

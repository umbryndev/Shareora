import { usePreferences } from '../../preferences';
import React, { useState, useMemo } from 'react';
import JSZip from 'jszip';
import './RemoteExplorer.css';
import {
  Folder,
  ChevronRight,
  Download,
  Upload,
  Search,
  Grid,
  List,
  Eye,
  Trash2,
  Archive,
  HardDrive,
  FileCheck,
  Check,
  FolderOpen
} from 'lucide-react';
import { VirtualFileNode, SessionPermissions } from '../../types';
import { getFileIcon } from '../common/FileIcon';
import { formatBytes } from '../../utils/crypto';
import { FilePreviewModal } from './FilePreviewModal';
import { CustomCheckbox } from '../common/CustomCheckbox';
import { CustomSelect, SelectOption } from '../common/CustomSelect';

interface RemoteExplorerProps {
  rootNode: VirtualFileNode | null;
  folderName: string;
  permissions: SessionPermissions;
  onDownloadFile: (node: VirtualFileNode) => void;
  onPreviewFile: (node: VirtualFileNode) => Promise<Blob | null>;
  onUploadFiles: (files: FileList, targetSubPath: string) => void;
  onDeleteFile?: (node: VirtualFileNode) => void;
  isHost: boolean;
}

const SORT_OPTIONS: SelectOption[] = [
  { value: 'name_asc', label: 'Name (A to Z)' },
  { value: 'name_desc', label: 'Name (Z to A)' },
  { value: 'size_desc', label: 'Size (Largest first)' },
  { value: 'size_asc', label: 'Size (Smallest first)' },
  { value: 'date_desc', label: 'Date Modified (Newest)' },
  { value: 'date_asc', label: 'Date Modified (Oldest)' },
];

export const RemoteExplorer: React.FC<RemoteExplorerProps> = ({
  rootNode,
  folderName,
  permissions,
  onDownloadFile,
  onPreviewFile,
  onUploadFiles,
  onDeleteFile,
  isHost,
}) => {
  const { preferences } = usePreferences();
  // Navigation State
  const [currentPathSegments, setCurrentPathSegments] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(preferences.explorerView);
  const [sortKey, setSortKey] = useState<string>(preferences.explorerSort);

  // Multi-Selection State
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Inline Preview State
  const [previewFile, setPreviewFile] = useState<{ name: string; blob: Blob | null } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

  // Drag and Drop Upload state
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Resolve current active directory node based on path segments
  const currentDirNode = useMemo(() => {
    if (!rootNode) return null;
    let curr = rootNode;
    for (const seg of currentPathSegments) {
      const next = curr.children?.find((c) => c.isDirectory && c.name === seg);
      if (next) {
        curr = next;
      } else {
        break;
      }
    }
    return curr;
  }, [rootNode, currentPathSegments]);

  // Filtered & Sorted Children
  const displayedItems = useMemo(() => {
    if (!currentDirNode || !currentDirNode.children) return [];

    let items = [...currentDirNode.children];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter((item) => item.name.toLowerCase().includes(q));
    }

    const [field, direction] = sortKey.split('_');
    const isAsc = direction === 'asc';

    items.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) {
        return a.isDirectory ? -1 : 1;
      }
      let valA: any = a.name.toLowerCase();
      let valB: any = b.name.toLowerCase();

      if (field === 'size') {
        valA = a.size;
        valB = b.size;
      } else if (field === 'date') {
        valA = a.lastModified;
        valB = b.lastModified;
      }

      if (valA < valB) return isAsc ? -1 : 1;
      if (valA > valB) return isAsc ? 1 : -1;
      return 0;
    });

    return items;
  }, [currentDirNode, searchQuery, sortKey]);

  // Handle Multi-file Selection
  const toggleSelect = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const selectAll = () => {
    if (selectedIds.size === displayedItems.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(displayedItems.map((i) => i.id)));
    }
  };

  // Trigger Inline Preview
  const handleItemClick = async (node: VirtualFileNode) => {
    if (node.isDirectory) {
      setCurrentPathSegments((prev) => [...prev, node.name]);
      setSelectedIds(new Set());
    } else {
      setLoadingPreviewId(node.id);
      try {
        const blob = await onPreviewFile(node);
        if (blob) {
          setPreviewFile({ name: node.name, blob });
        }
      } catch (err) {
        console.error('Preview error:', err);
      } finally {
        setLoadingPreviewId(null);
      }
    }
  };

  // Batch ZIP Download
  const handleBatchZipDownload = async () => {
    if (selectedIds.size === 0) return;
    const selectedFiles = displayedItems.filter(
      (item) => selectedIds.has(item.id) && !item.isDirectory
    );
    if (selectedFiles.length === 0) return;

    const zip = new JSZip();
    for (const file of selectedFiles) {
      const blob = await onPreviewFile(file);
      if (blob) {
        zip.file(file.name, blob);
      }
    }
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${folderName}_selected_archive.zip`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Drag and drop upload into current folder
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (!permissions.allowUpload) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const currentSubPath = currentPathSegments.join('/');
      onUploadFiles(e.dataTransfer.files, currentSubPath);
    }
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={handleDrop}
      className={`remote-explorer ${
        isDraggingOver
          ? 'is-dragging'
          : ''
      }`}
    >
      {/* Top Bar: Breadcrumbs & Adaptive Toolbar */}
      <div className="explorer-toolbar">
        {/* Breadcrumb Navigation Bar */}
        <div className="explorer-breadcrumbs">
          <button
            onClick={() => setCurrentPathSegments([])}
            className={`flex items-center space-x-1.5 font-semibold hover:text-white px-2.5 py-1.5 rounded-xl transition-all cursor-pointer flex-shrink-0 ${
              currentPathSegments.length === 0
                ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                : 'text-slate-400 hover:bg-white/5 border border-transparent'
            }`}
          >
            <HardDrive className="w-3.5 h-3.5 text-slate-300" />
            <span className="truncate max-w-[130px]">{folderName || 'Root'}</span>
          </button>

          {currentPathSegments.map((segment, index) => {
            const isLast = index === currentPathSegments.length - 1;
            return (
              <React.Fragment key={index}>
                <ChevronRight className="w-3.5 h-3.5 text-slate-600 flex-shrink-0" />
                <button
                  onClick={() => setCurrentPathSegments(currentPathSegments.slice(0, index + 1))}
                  className={`font-semibold hover:text-white px-2.5 py-1.5 rounded-xl transition-all cursor-pointer flex-shrink-0 ${
                    isLast
                      ? 'bg-white/10 text-white border border-white/15 shadow-sm'
                      : 'text-slate-400 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span className="truncate max-w-[120px]">{segment}</span>
                </button>
              </React.Fragment>
            );
          })}
        </div>

        {/* Right Search, Custom Sort, View Toggles */}
        <div className="explorer-tools">
          {/* Quick Filter Input */}
          <div className="explorer-search">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search current folder" placeholder="Search this folder"
              className="explorer-search-input"
            />
          </div>

          {/* Custom Select for Sorting */}
          <div className="explorer-sort">
            <CustomSelect
              options={SORT_OPTIONS}
              value={sortKey}
              onChange={setSortKey}
            />
          </div>

          {/* View Mode Toggle: Monochrome Glass Pill */}
          <div className="explorer-view-toggle">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'grid'
                  ? 'bg-white/15 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Grid view" aria-label="Grid view" aria-pressed={viewMode === 'grid'}
            >
              <Grid className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-white/15 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="List view" aria-label="List view" aria-pressed={viewMode === 'list'}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Selected Action Header Bar */}
      {selectedIds.size > 0 && (
        <div className="px-4 py-2.5 bg-white/[0.05] border-b border-white/10 flex items-center justify-between text-xs animate-fadeIn">
          <div className="flex items-center space-x-3 text-white font-medium">
            <span className="flex items-center space-x-1.5 font-semibold">
              <FileCheck className="w-4 h-4 text-emerald-400" />
              <span>{selectedIds.size} item{selectedIds.size === 1 ? '' : 's'} selected</span>
            </span>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-slate-400 hover:text-white underline text-[11px] cursor-pointer"
            >
              Deselect All
            </button>
          </div>

          <div className="flex items-center space-x-2">
            {permissions.allowDownload && (
              <button
                onClick={handleBatchZipDownload}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold hover:opacity-95 shadow-md shadow-blue-500/20 transition-all cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>Download Archive (.ZIP)</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Files Display Area */}
      <div className="explorer-content">
        {displayedItems.length === 0 ? (
          <div className="explorer-empty">
            <span className="explorer-empty-icon"><FolderOpen size={27} strokeWidth={1.6} /></span>
            <h3>{searchQuery.trim() ? 'No matching files' : rootNode ? 'This folder is empty' : 'No shared folder connected'}</h3>
            <p>{searchQuery.trim() ? 'Try a different search or clear the current filter.' :
              rootNode ? 'Files and folders added here will appear in this view.' : 'A shared folder will appear here when a session is available.'}</p>
            {searchQuery.trim() && <button className="secondary-action" onClick={() => setSearchQuery('')}>Clear search</button>}
          </div>        ) : viewMode === 'grid' ? (
          /* Grid View */
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4">
            {displayedItems.map((item) => {
              const isSelected = selectedIds.has(item.id);
              const isLoading = loadingPreviewId === item.id;

              return (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  tabIndex={0} role="button" aria-label={`Open ${item.name}`} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); void handleItemClick(item); } }} className={`explorer-file-card group relative flex flex-col p-3.5 rounded-2xl border transition-all duration-200 cursor-pointer ${
                    isSelected
                      ? 'bg-blue-600/[0.12] border-blue-500/40 shadow-lg ring-1 ring-blue-500/30'
                      : 'bg-white/[0.02] hover:bg-white/[0.06] border-white/6 hover:border-white/12'
                  }`}
                >
                  {/* Custom Checkbox on top-right */}
                  <div className="file-select-control absolute top-2.5 right-2.5 z-10">
                    <div
                      onClick={(e) => toggleSelect(item.id, e)}
                      className={`transition-opacity ${
                        isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <CustomCheckbox
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        variant="blue"
                        size="sm"
                      />
                    </div>
                  </div>

                  {/* File/Folder Icon */}
                  <div className="file-card-icon">
                    {getFileIcon(item.name, item.isDirectory, 'w-10 h-10')}
                  </div>

                  {/* Metadata */}
                  <div className="file-card-meta">
                    <p
                      className="text-xs font-semibold text-slate-200 truncate group-hover:text-white transition-colors"
                      title={item.name}
                    >
                      {item.name}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {item.isDirectory ? 'Directory' : formatBytes(item.size)}
                    </p>
                  </div>

                  {/* Quick Action Overlay for Non-directory Files */}
                  {!item.isDirectory && (
                    <div className="file-quick-actions">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleItemClick(item);
                        }}
                        className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                        title="Preview"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {permissions.allowDownload && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDownloadFile(item);
                          }}
                          className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-500/30 transition-all cursor-pointer"
                          title="Download"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}

                  {isLoading && (
                    <div className="absolute inset-0 bg-black/60 backdrop-blur-xs rounded-2xl flex items-center justify-center text-xs text-blue-400 font-semibold z-30">
                      Loading...
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* List View */
          <div className="explorer-list">
            {displayedItems.map((item) => {
              const isSelected = selectedIds.has(item.id);
              const isLoading = loadingPreviewId === item.id;

              return (
                <div
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  tabIndex={0} role="button" aria-label={`Open ${item.name}`} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); void handleItemClick(item); } }} className={`explorer-list-row flex items-center justify-between p-3 rounded-xl hover:bg-white/[0.04] cursor-pointer transition-colors ${
                    isSelected ? 'bg-blue-600/[0.10]' : ''
                  }`}
                >
                  <div className="flex items-center space-x-3.5 truncate">
                    <div onClick={(e) => toggleSelect(item.id, e)} className="flex-shrink-0">
                      <CustomCheckbox
                        checked={isSelected}
                        onChange={() => toggleSelect(item.id)}
                        variant="blue"
                        size="sm"
                      />
                    </div>
                    {getFileIcon(item.name, item.isDirectory, 'w-5 h-5 flex-shrink-0')}
                    <span className="font-semibold text-slate-200 truncate group-hover:text-white">
                      {item.name}
                    </span>
                  </div>

                  <div className="flex items-center space-x-6 text-slate-400 flex-shrink-0 ml-3">
                    <span>{item.isDirectory ? '--' : formatBytes(item.size)}</span>
                    <span className="hidden md:inline">
                      {new Date(item.lastModified).toLocaleDateString()}
                    </span>

                    {!item.isDirectory && (
                      <div className="flex items-center space-x-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleItemClick(item);
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                          title="Preview"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {permissions.allowDownload && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDownloadFile(item);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                            title="Download"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Guest Upload Action Footer */}
      {permissions.allowUpload && rootNode && (
        <div className="explorer-upload-footer">
          <span>Drop files here to upload to the current folder</span>
          <label className="explorer-upload-action" tabIndex={0} role="button" onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.querySelector('input')?.click(); } }}>
            <Upload className="w-3.5 h-3.5" />
            <span>Select files</span>
            <input
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onUploadFiles(e.target.files, currentPathSegments.join('/'));
                }
              }}
            />
          </label>
        </div>
      )}

      {/* Inline Preview Modal */}
      {previewFile && (
        <FilePreviewModal
          fileName={previewFile.name}
          blob={previewFile.blob}
          onClose={() => setPreviewFile(null)}
          onDownload={() => {
            if (previewFile.blob) {
              const url = URL.createObjectURL(previewFile.blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = previewFile.name;
              a.click();
              URL.revokeObjectURL(url);
            }
          }}
        />
      )}
    </div>
  );
};




import React, { useRef, useState } from 'react';
import {
  FolderUp,
  FolderOpen,
  Lock,
  Clock,
  Shield,
  Download,
  Upload,
  Trash2,
  Share2,
  X,
  Sparkles,
  KeyRound
} from 'lucide-react';
import {
  scanFileSystemAccessDirectory,
  scanWebkitFileList
} from '../../utils/fileScanner';
import {
  generateSessionId,
  generateSessionToken,
  generateSalt,
  hashPassword,
  formatBytes
} from '../../utils/crypto';
import { SessionConfig, VirtualFileNode, DeviceInfo } from '../../types';
import './QuickShareModal.css';
import { CustomCheckbox } from '../common/CustomCheckbox';
import { CustomToggle } from '../common/CustomToggle';
import { CustomSelect, SelectOption } from '../common/CustomSelect';

interface QuickShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentDevice: DeviceInfo;
  onSessionCreated: (config: SessionConfig, rootNode: VirtualFileNode) => void;
}

const EXPIRATION_OPTIONS: SelectOption[] = [
  { value: '1h', label: 'Expire after 1 Hour', description: 'Immediate temporary access' },
  { value: '24h', label: 'Expire after 24 Hours', description: 'Recommended default' },
  { value: '7d', label: 'Expire after 7 Days', description: 'Extended peer transfer' },
  { value: 'never', label: 'Never (Until Host Closes)', description: 'Permanent room' },
];

export const QuickShareModal: React.FC<QuickShareModalProps> = ({
  isOpen,
  onClose,
  currentDevice,
  onSessionCreated,
}) => {
  const [folderName, setFolderName] = useState('');
  const [scannedRoot, setScannedRoot] = useState<VirtualFileNode | null>(null);
  const [totalSize, setTotalSize] = useState(0);
  const [totalFiles, setTotalFiles] = useState(0);
  const [isScanning, setIsScanning] = useState(false);

  // Granular Permissions
  const [allowDownload, setAllowDownload] = useState(true);
  const [allowUpload, setAllowUpload] = useState(true);
  const [allowDelete, setAllowDelete] = useState(false);
  const [allowOverwrite, setAllowOverwrite] = useState(false);

  // Security & Expiration
  const [passwordProtection, setPasswordProtection] = useState(false);
  const [password, setPassword] = useState('');
  const [expirationOption, setExpirationOption] = useState<string>('24h');

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  // Modern File System Access API
  const handleNativePicker = async () => {
    try {
      if ('showDirectoryPicker' in window) {
        setIsScanning(true);
        const dirHandle = await (window as any).showDirectoryPicker({
          mode: 'readwrite',
        });
        const res = await scanFileSystemAccessDirectory(dirHandle);
        setScannedRoot(res.rootNode);
        setFolderName(res.rootNode.name);
        setTotalSize(res.totalSize);
        setTotalFiles(res.totalFiles);
      } else {
        fileInputRef.current?.click();
      }
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.error('Picker error:', err);
        fileInputRef.current?.click();
      }
    } finally {
      setIsScanning(false);
    }
  };

  // Fallback webkitdirectory input
  const handleFallbackInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setIsScanning(true);
      const res = scanWebkitFileList(e.target.files);
      setScannedRoot(res.rootNode);
      setFolderName(res.rootName);
      setTotalSize(res.totalSize);
      setTotalFiles(res.totalFiles);
      setIsScanning(false);
    }
  };

  const handleCreateShare = async () => {
    const isPasswordValid = !passwordProtection || password.length >= 6;
    if (!scannedRoot || !isPasswordValid) return;

    const sessionId = generateSessionId();
    let passwordHash: string | undefined = undefined;
    let salt: string | undefined = undefined;

    if (passwordProtection && password) {
      salt = generateSalt();
      passwordHash = await hashPassword(password, salt);
    }

    let expiresAt: number | null = null;
    const now = Date.now();
    if (expirationOption === '1h') expiresAt = now + 60 * 60 * 1000;
    else if (expirationOption === '24h') expiresAt = now + 24 * 60 * 60 * 1000;
    else if (expirationOption === '7d') expiresAt = now + 7 * 24 * 60 * 60 * 1000;

    const config: SessionConfig = {
      sessionId,
      sessionToken: generateSessionToken(),
      folderName: folderName || scannedRoot.name,
      createdAt: now,
      expiresAt,
      isPasswordProtected: passwordProtection && !!password,
      passwordHash,
      salt,
      permissions: {
        allowDownload,
        allowUpload,
        allowDelete,
        allowOverwrite,
      },
      hostPeerId: currentDevice.peerId,
      hostDevice: currentDevice,
    };

    onSessionCreated(config, scannedRoot);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-fadeIn overflow-y-auto">
      {/* Hidden fallback directory input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFallbackInput}
        {...({ webkitdirectory: 'true', directory: 'true' } as React.InputHTMLAttributes<HTMLInputElement>)}
        multiple
        className="hidden"
      />

      <div className="quick-share-dialog" role="dialog" aria-modal="true" aria-labelledby="quick-share-title">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center shadow-sm">
              <FolderUp className="w-5 h-5" />
            </div>
            <div>
              <h2 id="quick-share-title" className="quick-share-title">
                Share a local folder
              </h2>
              <p className="text-xs text-slate-400">
                Choose a folder and set how recipients can use it.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Folder Selection Zone */}
        <div className="mt-5 space-y-4">
          {!scannedRoot ? (
            <button type="button" className="folder-picker-tile" onClick={handleNativePicker} disabled={isScanning}>
              <span className="folder-picker-icon"><FolderOpen size={26} strokeWidth={1.7} /></span>
              <span className="folder-picker-copy">
                <strong>{isScanning ? 'Reading folder…' : 'Choose a local folder'}</strong>
                <span>{isScanning ? 'Preparing your folder for sharing' : 'Select a folder from this device'}</span>
              </span>
              <span className="folder-picker-action">{isScanning ? 'Working' : 'Browse folders'}</span>
            </button>          ) : (
            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex items-center justify-between">
              <div className="flex items-center space-x-3.5 truncate">
                <div className="w-11 h-11 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400 flex-shrink-0">
                  <FolderOpen className="w-6 h-6" />
                </div>
                <div className="truncate">
                  <h4 className="text-sm font-bold text-white truncate">{folderName}</h4>
                  <p className="text-xs text-slate-400">
                    {totalFiles} items • {formatBytes(totalSize)}
                  </p>
                </div>
              </div>
              <button
                onClick={handleNativePicker}
                className="text-xs text-blue-400 hover:text-blue-300 font-semibold px-3 py-1.5 rounded-lg hover:bg-white/5 cursor-pointer flex-shrink-0"
              >
                Change Folder
              </button>
            </div>
          )}

          {/* Granular Permissions Section */}
          <div className="share-permission-panel">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center space-x-1.5">
              <Shield className="w-3.5 h-3.5 text-blue-400" />
              <span>Folder permissions</span>
            </h4>

            <div className="share-permission-grid">
              {/* Allow Download */}
              <div
                onClick={() => setAllowDownload(!allowDownload)}
                className={`flex items-center space-x-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  allowDownload
                    ? 'bg-blue-600/15 border-blue-500/35 text-white shadow-sm'
                    : 'bg-white/[0.02] border-white/8 text-slate-400 hover:bg-white/[0.04]'
                }`}
              >
                <CustomCheckbox
                  aria-label="Allow file downloads" checked={allowDownload}
                  onChange={setAllowDownload}
                  variant="blue"
                />
                <Download className={`w-3.5 h-3.5 ${allowDownload ? 'text-blue-400' : 'text-slate-500'}`} />
                <span className="font-medium">Allow File Download</span>
              </div>

              {/* Allow Upload */}
              <div
                onClick={() => setAllowUpload(!allowUpload)}
                className={`flex items-center space-x-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  allowUpload
                    ? 'bg-emerald-600/15 border-emerald-500/35 text-white shadow-sm'
                    : 'bg-white/[0.02] border-white/8 text-slate-400 hover:bg-white/[0.04]'
                }`}
              >
                <CustomCheckbox
                  aria-label="Allow guest uploads" checked={allowUpload}
                  onChange={setAllowUpload}
                  variant="emerald"
                />
                <Upload className={`w-3.5 h-3.5 ${allowUpload ? 'text-emerald-400' : 'text-slate-500'}`} />
                <span className="font-medium">Allow Guest Uploads</span>
              </div>

              {/* Allow Overwrite */}
              <div
                onClick={() => setAllowOverwrite(!allowOverwrite)}
                className={`flex items-center space-x-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  allowOverwrite
                    ? 'bg-amber-600/15 border-amber-500/35 text-white shadow-sm'
                    : 'bg-white/[0.02] border-white/8 text-slate-400 hover:bg-white/[0.04]'
                }`}
              >
                <CustomCheckbox
                  aria-label="Allow file overwrite" checked={allowOverwrite}
                  onChange={setAllowOverwrite}
                  variant="amber"
                />
                <Sparkles className={`w-3.5 h-3.5 ${allowOverwrite ? 'text-amber-400' : 'text-slate-500'}`} />
                <span className="font-medium">Allow File Overwrite</span>
              </div>

              {/* Allow Delete */}
              <div
                onClick={() => setAllowDelete(!allowDelete)}
                className={`flex items-center space-x-3 p-3 rounded-xl border cursor-pointer transition-all ${
                  allowDelete
                    ? 'bg-rose-600/15 border-rose-500/35 text-white shadow-sm'
                    : 'bg-white/[0.02] border-white/8 text-slate-400 hover:bg-white/[0.04]'
                }`}
              >
                <CustomCheckbox
                  aria-label="Allow file deletion" checked={allowDelete}
                  onChange={setAllowDelete}
                  variant="rose"
                />
                <Trash2 className={`w-3.5 h-3.5 ${allowDelete ? 'text-rose-400' : 'text-slate-500'}`} />
                <span className="font-medium">Allow File Deletion</span>
              </div>
            </div>
          </div>

          {/* Security & Expiration Row */}
          <div className="share-options-grid">
            {/* Password Protection */}
            <div className="share-option-panel">
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label
                    onClick={() => setPasswordProtection(!passwordProtection)}
                    className="text-xs font-semibold text-slate-200 flex items-center space-x-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Password Protection</span>
                  </label>
                  <CustomToggle
                    aria-label="Password protection" checked={passwordProtection}
                    onChange={setPasswordProtection}
                    variant="amber"
                  />
                </div>
                <p className="text-[11px] text-slate-400">
                  {passwordProtection
                    ? 'Recipients must enter password to browse'
                    : 'Open link without password prompt'}
                </p>
              </div>

              {passwordProtection && (
                <div className="space-y-1.5 mt-3">
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      minLength={6}
                      placeholder="Enter secret password (min 6 chars)..."
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl liquid-glass-input"
                    />
                  </div>
                  {password.length > 0 && password.length < 6 && (
                    <p className="text-[11px] text-amber-400">
                      Password must be at least 6 characters.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Link expiration with Custom Select */}
            <div className="share-option-panel">
              <label className="text-xs font-semibold text-slate-200 flex items-center space-x-1.5">
                <Clock className="w-3.5 h-3.5 text-cyan-400" />
                <span>Link expiration</span>
              </label>
              <CustomSelect
                options={EXPIRATION_OPTIONS}
                value={expirationOption}
                onChange={setExpirationOption}
              />
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="quick-share-footer">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-medium text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            disabled={!scannedRoot || (passwordProtection && password.length < 6)}
            onClick={handleCreateShare}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-xl text-xs font-semibold text-white shadow-lg transition-all ${
              scannedRoot && (!passwordProtection || password.length >= 6)
                ? 'bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:opacity-95 shadow-blue-500/25 cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-50'
            }`}
          >
            <Share2 className="w-4 h-4" />
            <span>Create share link</span>
          </button>
        </div>
      </div>
    </div>
  );
};



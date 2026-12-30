import React from 'react';
import {
  FolderOpen,
  Share2,
  Users,
  HardDrive,
  Clock,
  ArrowUpRight,
  ShieldCheck,
  Trash2,
  Lock,
  Download,
  Upload
} from 'lucide-react';
import { SessionConfig, VirtualFileNode } from '../../types';
import { formatBytes } from '../../utils/crypto';

interface SharedFolderCardProps {
  config: SessionConfig;
  rootNode: VirtualFileNode | null;
  activePeersCount: number;
  onOpenDetails: () => void;
  onStopSharing: () => void;
}

export const SharedFolderCard: React.FC<SharedFolderCardProps> = ({
  config,
  rootNode,
  activePeersCount,
  onOpenDetails,
  onStopSharing,
}) => {
  const totalFiles = countFiles(rootNode);
  const totalSize = rootNode?.size || 0;

  function countFiles(node: VirtualFileNode | null): number {
    if (!node) return 0;
    let count = 0;
    if (!node.isDirectory) count++;
    if (node.children) {
      for (const child of node.children) {
        count += countFiles(child);
      }
    }
    return count;
  }

  return (
    <div className="liquid-glass-card rounded-2xl p-5 relative overflow-hidden group">
      {/* Background Glow */}
      <div className="absolute -top-12 -right-12 w-28 h-28 bg-blue-500/10 rounded-full blur-2xl group-hover:bg-blue-500/20 transition-all pointer-events-none" />

      {/* Top Meta */}
      <div className="flex items-start justify-between">
        <div className="flex items-center space-x-3.5">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-600/30 to-indigo-600/30 border border-blue-500/30 flex items-center justify-center text-blue-400 flex-shrink-0 group-hover:scale-105 transition-transform">
            <FolderOpen className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-white tracking-tight flex items-center space-x-2">
              <span className="truncate max-w-[180px]">{config.folderName}</span>
              {config.isPasswordProtected && (
                <span title="Password protected">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                </span>
              )}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {totalFiles} items • {formatBytes(totalSize)}
            </p>
          </div>
        </div>

        {/* Live Status Indicator */}
        <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
          <span>Active</span>
        </span>
      </div>

      {/* Live Metrics Grid */}
      <div className="mt-5 grid grid-cols-3 gap-2 py-3 px-3.5 rounded-xl bg-slate-900/40 border border-white/5 text-center">
        <div>
          <span className="text-[10px] uppercase font-semibold text-slate-500 block">Peers</span>
          <span className="text-sm font-bold text-blue-400">{activePeersCount}</span>
        </div>
        <div>
          <span className="text-[10px] uppercase font-semibold text-slate-500 block">Access</span>
          <span className="text-xs font-semibold text-slate-300">
            {config.permissions.allowUpload ? 'Read/Write' : 'Read Only'}
          </span>
        </div>
        <div>
          <span className="text-[10px] uppercase font-semibold text-slate-500 block">Expires</span>
          <span className="text-xs font-semibold text-slate-300">
            {config.expiresAt ? `${Math.max(1, Math.round((config.expiresAt - Date.now()) / 3600000))}h` : 'Never'}
          </span>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
        <button
          onClick={onStopSharing}
          className="text-xs text-rose-400 hover:text-rose-300 font-medium px-2.5 py-1.5 rounded-lg hover:bg-rose-500/10 transition-colors"
        >
          Stop Sharing
        </button>

        <button
          onClick={onOpenDetails}
          className="flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 text-xs font-semibold transition-colors"
        >
          <span>Sharing Link & QR</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

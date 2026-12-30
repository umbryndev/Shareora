import React from 'react';
import { FolderOpen, ArrowUpRight, QrCode, Folder, Laptop, Activity, ArrowLeftRight, Monitor, Plus, Link2 } from 'lucide-react';
import { SharedFolderCard } from './SharedFolderCard';
import { SessionConfig, VirtualFileNode, DeviceInfo, TransferProgress } from '../../types';
import { formatSpeed } from '../../utils/crypto';
import { NavItem } from '../common/Sidebar';
import './OverviewView.css';

interface OverviewViewProps {
  activeSession: SessionConfig | null;
  rootNode: VirtualFileNode | null;
  activePeersCount: number;
  activeTransfers: TransferProgress[];
  connectedDevices: DeviceInfo[];
  onOpenQuickShare: () => void;
  onOpenShareModal: () => void;
  onOpenJoinModal: () => void;
  onStopSharing: () => void;
  onNavigateToTab: (tab: NavItem) => void;
}

function FolderDiagram() {
  return <svg className="overview-illustration" viewBox="0 0 300 168" fill="none" aria-hidden="true">
    <rect x="10" y="10" width="280" height="148" rx="14" stroke="#3b4738" />
    <path d="M46 84H95M205 84H254" stroke="#728367" strokeWidth="1.5" strokeDasharray="3 4" />
    <rect x="22" y="67" width="34" height="34" rx="9" fill="#303a2e" stroke="#52614b" />
    <path d="M31 76H47V86H31zM29 90H49" stroke="#b4c5aa" strokeWidth="1.6" strokeLinejoin="round" />
    <rect x="244" y="67" width="34" height="34" rx="9" fill="#303a2e" stroke="#52614b" />
    <rect x="256" y="74" width="10" height="19" rx="2" stroke="#b4c5aa" strokeWidth="1.6" />
    <path d="M260 90H262" stroke="#b4c5aa" strokeLinecap="round" />
    <rect x="112" y="36" width="70" height="65" rx="5" fill="#394634" stroke="#657958" />
    <path d="M122 46H162M122 52H171" stroke="#8a9e7c" strokeWidth="2" strokeLinecap="round" />
    <path d="M93 65Q93 59 99 59H125L135 68H199Q205 68 205 74V111Q205 117 199 117H99Q93 117 93 111Z" fill="#bce67a" stroke="#d1ef9b" strokeWidth="1.5" />
    <path d="M94 80H204" stroke="#87ad50" strokeWidth="1.5" />
    <circle cx="150" cy="135" r="3" fill="#bce67a" />
  </svg>;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  activeSession, rootNode, activePeersCount, activeTransfers, connectedDevices,
  onOpenQuickShare, onOpenShareModal, onOpenJoinModal, onStopSharing, onNavigateToTab,
}) => {
  const speed = activeTransfers.reduce((sum, t) => t.status === 'in_progress' ? sum + t.speedBytesPerSec : sum, 0);
  const metrics = [
    { label: 'Shared folders', value: activeSession ? '1' : '0', icon: Folder, tab: 'folders' as const },
    { label: 'Connected devices', value: String(connectedDevices.length), icon: Laptop, tab: 'devices' as const },
    { label: 'Transfer speed', value: formatSpeed(speed), icon: Activity, tab: 'transfers' as const },
    { label: 'Active transfers', value: String(activeTransfers.filter(t => t.status === 'in_progress').length), icon: ArrowLeftRight, tab: 'transfers' as const },
  ];
  return <div className="overview-page overview-refined">
    <div className="overview-heading">
      <div className="page-kicker"><span className="kicker-line" /> Workspace</div>
      <h1>Overview</h1>
      <p>Manage your shared folders, devices and transfers.</p>
    </div>
    <section className="overview-feature">
      <div className="overview-feature-copy">
        <div className="feature-label"><FolderOpen size={15} /> Folder sharing</div>
        <h2>{activeSession ? 'Your folder is being shared' : 'Share a local folder'}</h2>
        <p>{activeSession ? 'View the link and QR code for your current share.' : 'Make a folder available to another device with a share link.'}</p>
        <div className="feature-actions">
          {activeSession
            ? <button className="primary-action" onClick={onOpenShareModal}><QrCode size={17} /> Link and QR</button>
            : <button className="primary-action" onClick={onOpenQuickShare}><Plus size={18} /> Share folder</button>}
        </div>
      </div>
      <FolderDiagram />
    </section>
    <section className="overview-activity" aria-label="Workspace activity">
      <div className="overview-section-label">Workspace activity</div>
      <div className="overview-metrics">
        {metrics.map(({ label, value, icon: Icon, tab }) => <button className="overview-metric" key={label} onClick={() => onNavigateToTab(tab)}>
          <span className="overview-metric-icon"><Icon size={17} strokeWidth={1.7} /></span>
          <span className="overview-metric-text"><span>{label}</span><strong>{value}</strong></span>
          <ArrowUpRight className="metric-arrow" size={15} />
        </button>)}
      </div>
    </section>
    <div className="overview-sections">
      <section className="overview-folder">
        <div className="section-heading"><h2>Shared folder</h2>
          {activeSession && <button className="text-action" onClick={onOpenShareModal}>Sharing details <ArrowUpRight size={15} /></button>}
        </div>
        {activeSession ? <SharedFolderCard config={activeSession} rootNode={rootNode} activePeersCount={activePeersCount}
          onOpenDetails={onOpenShareModal} onStopSharing={onStopSharing} /> :
          <div className="overview-empty">
            <span className="overview-empty-icon"><FolderOpen size={22} strokeWidth={1.6} /></span>
            <div><h3>No folder shared yet</h3><p>Your shared folder and its details will appear here.</p></div>
          </div>}
      </section>
      <section className="overview-devices">
        <div className="section-heading"><h2>Devices</h2>
          <button className="text-action" onClick={() => onNavigateToTab('devices')}>View all <ArrowUpRight size={15} /></button>
        </div>
        <div className="overview-device-panel">
          {connectedDevices.length === 0 ? <div className="overview-device-empty">
            <span className="overview-empty-icon"><Monitor size={21} strokeWidth={1.6} /></span>
            <div><h3>No devices connected</h3><p>Pair a device using a code or link.</p></div>
            <button className="overview-pair" onClick={onOpenJoinModal}><Link2 size={15} /> Pair device</button>
          </div> : connectedDevices.map(device => <div className="device-row" key={device.peerId}>
            <Monitor size={18} /><div><strong>{device.deviceName}</strong><p>{device.os} · {device.browser}</p></div>
            <span className="device-dot" />
          </div>)}
        </div>
      </section>
    </div>
  </div>;
};

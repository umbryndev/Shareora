import React, { useState } from 'react';
import { Search, Wifi, WifiOff, Bell, Monitor, Menu, FolderPlus, Link2 } from 'lucide-react';
import { DeviceInfo } from '../../types';
import { NotificationDropdown } from './NotificationDropdown';
import { useNotifications } from './Toast';

interface HeaderProps {
  isOnline: boolean;
  activeSessionId: string | null;
  currentDevice: DeviceInfo;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onOpenQuickShare: () => void;
  onOpenJoinRoom?: () => void;
  onToggleMobileMenu: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  isOnline, activeSessionId, currentDevice, searchQuery, setSearchQuery,
  onOpenQuickShare, onOpenJoinRoom, onToggleMobileMenu,
}) => {
  const [notificationOpen, setNotificationOpen] = useState(false);
  const { unreadCount } = useNotifications();
  return <header className="workspace-header">
    <div className="header-search">
      <button onClick={onToggleMobileMenu} className="header-icon lg:hidden" aria-label="Open navigation"><Menu size={20} /></button>
      <div className="search-field">
        <Search size={17} aria-hidden="true" />
        <input aria-label="Search workspace" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} placeholder="Search files, folders or devices" />
      </div>
    </div>
    <div className="header-actions">
      <div className={`connection-label ${isOnline ? 'online' : ''}`} title={isOnline ? 'Connected' : 'Connecting'}>
        {isOnline ? <Wifi size={15} /> : <WifiOff size={15} />}
        <span>{isOnline ? 'Online' : 'Connecting'}</span>
      </div>
      {activeSessionId && <span className="session-label" title={activeSessionId}>Room: {activeSessionId}</span>}
      {onOpenJoinRoom && <button className="header-secondary" onClick={onOpenJoinRoom} aria-label="Pair code"><Link2 size={16} /><span>Pair code</span></button>}
      <button className="primary-action" onClick={onOpenQuickShare} aria-label="Share folder"><FolderPlus size={17} /><span>Share folder</span></button>
      <div className="relative">
        <button className="header-icon" onClick={() => setNotificationOpen(!notificationOpen)} aria-label="View notifications" aria-expanded={notificationOpen}>
          <Bell size={18} />{unreadCount > 0 && <span className="notification-dot" />}
        </button>
        <NotificationDropdown isOpen={notificationOpen} onClose={() => setNotificationOpen(false)} />
      </div>
      <div className="device-identity" title={currentDevice.deviceName}><Monitor size={17} /><span>{currentDevice.deviceName}</span></div>
    </div>
  </header>;
};

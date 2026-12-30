import React, { useEffect, useRef } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Clock,
  ExternalLink,
} from 'lucide-react';
import { useNotifications, AppNotification } from './Toast';

interface NotificationDropdownProps {
  isOpen: boolean;
  onClose: () => void;
}

export const NotificationDropdown: React.FC<NotificationDropdownProps> = ({ isOpen, onClose }) => {
  const {
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    clearNotification,
    clearAllNotifications,
  } = useNotifications();

  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const formatTimestamp = (ts: number) => {
    const diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const getIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'success':
        return <CheckCircle2 className="w-4 h-4 text-emerald-400" />;
      case 'error':
        return <AlertCircle className="w-4 h-4 text-rose-400" />;
      case 'warning':
        return <AlertTriangle className="w-4 h-4 text-amber-400" />;
      case 'info':
      default:
        return <Info className="w-4 h-4 text-blue-400" />;
    }
  };

  return (
    <div
      ref={dropdownRef}
      className="absolute right-0 top-12 mt-2 w-[340px] sm:w-[390px] max-w-[calc(100vw-2rem)] rounded-2xl liquid-glass-modal border border-white/10 shadow-2xl backdrop-blur-2xl z-50 overflow-hidden animate-slideUp text-slate-200"
    >
      {/* Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20">
            <Bell className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-white tracking-tight flex items-center space-x-1.5">
              <span>Notifications</span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-blue-500 text-white leading-tight">
                  {unreadCount}
                </span>
              )}
            </h4>
          </div>
        </div>

        <div className="flex items-center space-x-1">
          {unreadCount > 0 && (
            <button
              onClick={markAllAsRead}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors text-xs flex items-center space-x-1 cursor-pointer"
              title="Mark all as read"
            >
              <CheckCheck className="w-3.5 h-3.5 text-blue-400" />
              <span className="text-[11px] hidden sm:inline text-slate-300">Read all</span>
            </button>
          )}

          {notifications.length > 0 && (
            <button
              onClick={clearAllNotifications}
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors text-xs flex items-center space-x-1 cursor-pointer"
              title="Clear all notifications"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Notifications List */}
      <div className="max-h-[380px] overflow-y-auto divide-y divide-white/5">
        {notifications.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/[0.03] border border-white/5 flex items-center justify-center mx-auto text-slate-500">
              <Bell className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-slate-300">No notifications yet</p>
            <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
              Peer connection alerts, transfer completions, and system events will appear here.
            </p>
          </div>
        ) : (
          notifications.map((item) => (
            <div
              key={item.id}
              onClick={() => markAsRead(item.id)}
              className={`p-3.5 sm:p-4 transition-colors flex items-start space-x-3 cursor-pointer group ${
                item.read ? 'bg-transparent hover:bg-white/[0.03]' : 'bg-blue-500/[0.04] hover:bg-blue-500/[0.08]'
              }`}
            >
              {/* Status / Category Icon */}
              <div className="flex-shrink-0 mt-0.5 p-1 rounded-lg bg-white/[0.04] border border-white/5">
                {getIcon(item.type)}
              </div>

              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-1 mb-0.5">
                  <h5
                    className={`text-xs tracking-tight truncate ${
                      item.read ? 'font-medium text-slate-300' : 'font-bold text-white'
                    }`}
                  >
                    {item.title}
                  </h5>
                  <div className="flex items-center space-x-1.5 flex-shrink-0">
                    <span className="text-[10px] text-slate-500 flex items-center space-x-1">
                      <Clock className="w-2.5 h-2.5" />
                      <span>{formatTimestamp(item.timestamp)}</span>
                    </span>
                    {!item.read && (
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                    )}
                  </div>
                </div>

                {item.message && (
                  <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                    {item.message}
                  </p>
                )}
              </div>

              {/* Action buttons on hover */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  clearNotification(item.id);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-slate-500 hover:text-rose-400 hover:bg-white/5 transition-opacity cursor-pointer flex-shrink-0"
                title="Remove notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))
        )}
      </div>

      {/* Footer */}
      {notifications.length > 0 && (
        <div className="p-3 bg-white/[0.01] border-t border-white/5 text-center">
          <p className="text-[10px] text-slate-500">
            Real-time peer & transfer events are retained locally
          </p>
        </div>
      )}
    </div>
  );
};

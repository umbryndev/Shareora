import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { useSiteConfig } from '../../siteConfig';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  AlertTriangle,
  X,
  Bell,
  Trash2,
  CheckCheck,
  Clock,
  Sparkles,
} from 'lucide-react';

export type NotificationType = 'success' | 'error' | 'info' | 'warning';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message?: string;
  timestamp: number;
  read: boolean;
  category?: 'transfer' | 'peer' | 'system' | 'security';
}

interface NotificationContextType {
  notifications: AppNotification[];
  unreadCount: number;
  addNotification: (notification: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearNotification: (id: string) => void;
  clearAllNotifications: () => void;
  showToast: (toast: { type: NotificationType; title: string; message?: string; duration?: number }) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { config } = useSiteConfig();
  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    try {
      const saved = localStorage.getItem('app_notifications');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('Failed to parse notifications from localStorage', e);
    }
    return [
      {
        id: 'notif_welcome',
        type: 'info',
        title: `Welcome to ${config.appName}`,
        message: `Direct, zero-cloud encrypted peer-to-peer sharing ready.`,
        timestamp: Date.now() - 1000 * 60 * 2,
        read: false,
        category: 'system',
      },
    ];
  });

  // Active floating toasts
  const [toasts, setToasts] = useState<Array<{ id: string; type: NotificationType; title: string; message?: string }>>([]);

  // Sync to local storage
  useEffect(() => {
    try {
      localStorage.setItem('app_notifications', JSON.stringify(notifications.slice(0, 50)));
    } catch (e) {
      console.warn('Failed to persist notifications', e);
    }
  }, [notifications]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addNotification = useCallback(
    ({ type, title, message, category = 'system' }: Omit<AppNotification, 'id' | 'timestamp' | 'read'>) => {
      const id = 'notif_' + Math.random().toString(36).substring(2, 9);
      const newNotif: AppNotification = {
        id,
        type,
        title,
        message,
        timestamp: Date.now(),
        read: false,
        category,
      };

      setNotifications((prev) => [newNotif, ...prev]);

      // Also trigger a toast popup
      const toastId = 'toast_' + Math.random().toString(36).substring(2, 9);
      setToasts((prev) => [...prev, { id: toastId, type, title, message }]);

      setTimeout(() => {
        removeToast(toastId);
      }, 4500);
    },
    [removeToast]
  );

  const showToast = useCallback(
    ({ type, title, message, duration = 4000 }: { type: NotificationType; title: string; message?: string; duration?: number }) => {
      addNotification({ type, title, message });
    },
    [addNotification]
  );

  const markAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }, []);

  const clearNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const clearAllNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        addNotification,
        markAsRead,
        markAllAsRead,
        clearNotification,
        clearAllNotifications,
        showToast,
      }}
    >
      {children}

      {/* Floating Animated Toast Container */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col space-y-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start space-x-3 p-3.5 rounded-2xl liquid-glass-modal border shadow-2xl transition-all duration-300 animate-slideUp ${
              toast.type === 'success'
                ? 'border-emerald-500/30 bg-emerald-950/80 text-emerald-200'
                : toast.type === 'error'
                ? 'border-rose-500/30 bg-rose-950/80 text-rose-200'
                : toast.type === 'warning'
                ? 'border-amber-500/30 bg-amber-950/80 text-amber-200'
                : 'border-blue-500/30 bg-blue-950/80 text-blue-200'
            }`}
          >
            <div className="flex-shrink-0 mt-0.5">
              {toast.type === 'success' && <CheckCircle2 className="w-4.5 h-4.5 text-emerald-400" />}
              {toast.type === 'error' && <AlertCircle className="w-4.5 h-4.5 text-rose-400" />}
              {toast.type === 'warning' && <AlertTriangle className="w-4.5 h-4.5 text-amber-400" />}
              {toast.type === 'info' && <Info className="w-4.5 h-4.5 text-blue-400" />}
            </div>

            <div className="flex-1 min-w-0">
              <h5 className="text-xs font-bold text-white tracking-tight">{toast.title}</h5>
              {toast.message && (
                <p className="text-[11px] text-slate-300/90 mt-0.5 leading-snug">{toast.message}</p>
              )}
            </div>

            <button
              onClick={() => removeToast(toast.id)}
              className="p-1 rounded-md text-slate-400 hover:text-white transition-colors cursor-pointer flex-shrink-0"
              aria-label="Close notification toast"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};

// Backwards compatibility alias for code using useToast
export const useToast = useNotifications;
export const ToastProvider = NotificationProvider;

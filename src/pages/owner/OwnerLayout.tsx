import React, { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Clock,
  ClipboardList,
  BarChart3,
  Settings,
  Bell,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import { useOwnerData } from '../../contexts/OwnerDataContext';
import { BrandMark } from '../../components/common/BrandMark';
import { LanguageToggle } from '../../components/common/LanguageToggle';
import { PWAInstallButton } from '../../components/common/PWAInstallButton';
import { OfflineBanner } from '../../components/common/OfflineBanner';
import { markAllNotificationsRead, markNotificationRead } from '../../firebase/firestoreService';
import { formatIstTime } from '../../utils/istTime';

import { deriveWorkspaceCode, formatRoleLabel } from '../../utils/workforce';

export const OwnerLayout: React.FC = () => {
  const { businessId, business, profile, settings, hasPerm, signOut, t } = useApp();
  const { notifications, unreadCount } = useOwnerData();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();
  const wsCode = deriveWorkspaceCode(settings.businessName);

  const roleLabel = formatRoleLabel(profile?.role, profile?.uid, business?.ownerUid);
  const canViewReports = hasPerm('viewReports');

  const navItems = [
    { to: '/owner', label: t('dashboard'), icon: LayoutDashboard, end: true },
    { to: '/owner/workers', label: t('workers'), icon: Users, end: false },
    { to: '/owner/attendance', label: t('attendance'), icon: Clock, end: false },
    { to: '/owner/tasks', label: t('tasks'), icon: ClipboardList, end: false },
    ...(canViewReports
      ? [{ to: '/owner/reports', label: t('reports'), icon: BarChart3, end: false }]
      : []),
    { to: '/owner/settings', label: t('settings'), icon: Settings, end: false },
  ];

  const currentNav =
    navItems.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
    ) ?? navItems[0];

  return (
    <div className="min-h-screen flex bg-[#F4F6F8] text-[#182026]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-[#E2E6EC] sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-[#E2E6EC] flex items-center gap-3">
          <BrandMark size={36} logoUrl={settings.logoUrl || undefined} />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#182026] leading-tight truncate">
              {settings.businessName}
            </p>
            <p className="text-xs text-[#52606D] truncate">
              {t('ownerPortal')} · <span className="font-mono">{wsCode}</span>
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Owner navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 min-h-[44px] px-3.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#F0F5F9] text-[#1E4E79] font-semibold'
                      : 'text-[#52606D] hover:bg-[#F4F6F8] hover:text-[#182026]'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E2E6EC]">
          <div className="mb-3 px-1">
            <p className="text-sm font-semibold text-[#182026] truncate">
              {profile?.name || 'Owner'}
            </p>
            <p className="text-xs font-medium text-[#1E4E79] truncate">
              {roleLabel}
            </p>
            <p className="text-[11px] text-[#52606D] truncate font-mono">
              {profile?.workerId || 'OWNER-01'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full min-h-[42px] px-3.5 rounded-lg border border-[#E2E6EC] bg-white text-sm font-medium text-[#52606D] hover:text-[#B91C1C] hover:border-red-200 hover:bg-red-50 transition-colors flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>{t('logout')}</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 bg-black/45"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-white h-full flex flex-col border-r border-[#E2E6EC]">
            <div className="px-5 py-4 border-b border-[#E2E6EC] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandMark size={34} logoUrl={settings.logoUrl || undefined} />
                <span className="font-display text-sm font-bold text-[#182026] truncate">
                  {settings.businessName}
                </span>
              </div>
              <button
                type="button"
                aria-label={t('close')}
                onClick={() => setSidebarOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#52606D]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 min-h-[48px] px-3.5 rounded-lg text-sm font-medium ${
                        isActive
                          ? 'bg-[#F0F5F9] text-[#1E4E79] font-semibold'
                          : 'text-[#52606D] hover:bg-[#F4F6F8]'
                      }`
                    }
                  >
                    <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[#E2E6EC]">
              <div className="mb-3 px-1">
                <p className="text-sm font-semibold text-[#182026] truncate">
                  {profile?.name || 'Owner'}
                </p>
                <p className="text-xs font-medium text-[#1E4E79] truncate">
                  {roleLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full min-h-[44px] rounded-lg border border-[#E2E6EC] text-sm font-medium text-[#B91C1C] flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                <span>{t('logout')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <OfflineBanner />

        <header className="no-print sticky top-0 z-30 h-16 bg-white border-b border-[#E2E6EC] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center rounded-lg text-[#182026] hover:bg-[#F4F6F8]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg sm:text-xl font-bold text-[#182026] truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>
            <LanguageToggle />

            {/* Notifications popover */}
            <div className="relative">
              <button
                type="button"
                aria-label={`${t('notifications')}${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E2E6EC] bg-white text-[#182026] hover:bg-[#F0F5F9]"
              >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B91C1C] text-white text-[10px] font-bold flex items-center justify-center font-mono">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close notifications"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setNotifOpen(false)}
                  />
                  <div className="absolute right-0 mt-2 z-50 w-80 max-w-[90vw] bg-white border border-[#E2E6EC] rounded-xl shadow-lg overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#E2E6EC] flex items-center justify-between">
                      <span className="text-sm font-semibold text-[#182026]">
                        {t('notifications')}
                      </span>
                      {unreadCount > 0 && businessId && (
                        <button
                          type="button"
                          onClick={() => void markAllNotificationsRead(businessId, notifications)}
                          className="text-xs font-medium text-[#1E4E79] hover:underline"
                        >
                          {t('markAllRead')}
                        </button>
                      )}
                    </div>
                    <div className="max-h-80 overflow-y-auto divide-y divide-[#E2E6EC]">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-sm text-[#52606D]">
                          {t('noData')}
                        </div>
                      ) : (
                        notifications.slice(0, 15).map((n) => (
                          <button
                            key={n.notificationId}
                            type="button"
                            onClick={() => {
                              if (!n.read && businessId) void markNotificationRead(businessId, n.notificationId);
                            }}
                            className={`w-full text-left px-4 py-3 hover:bg-[#F4F6F8] transition-colors ${
                              n.read ? 'bg-white' : 'bg-[#F0F5F9]/70'
                            }`}
                          >
                            <p className="text-sm font-medium text-[#182026]">{n.title}</p>
                            <p className="text-xs text-[#52606D] mt-0.5 line-clamp-2">
                              {n.message}
                            </p>
                            <p className="text-[11px] font-mono text-[#7B8794] mt-1 tabular-nums">
                              {n.createdAt ? formatIstTime(n.createdAt.toDate()) : 'Just now'}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

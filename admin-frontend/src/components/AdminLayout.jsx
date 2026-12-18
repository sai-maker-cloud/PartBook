import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Boxes,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Percent,
  RotateCcw,
  Users,
  Wrench,
  X
} from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Overview & KPIs', icon: LayoutDashboard, end: true },
  { to: '/products', label: 'Parts & Camera Add', icon: Package },
  { to: '/inventory', label: 'Stock & Restock', icon: Boxes },
  { to: '/orders', label: 'Orders', icon: ClipboardList },
  { to: '/part-requests', label: 'Part Requests', icon: Wrench },
  { to: '/returns', label: 'Returns', icon: RotateCcw },
  { to: '/users', label: 'Users & Admins', icon: Users },
  { to: '/tax-config', label: 'GST Tax Rates', icon: Percent },
  { to: '/audit-logs', label: 'Audit Logs', icon: FileSpreadsheet }
];

function SidebarContent({ admin, logout, onNavigate }) {
  return (
    <>
      <div>
        <div className="h-16 px-5 bg-black text-white flex items-center justify-between">
          <div>
            <p className="text-sm font-bold tracking-wider">PARTBOOK ADMIN</p>
            <p className="text-[10px] text-[#A3A3A3] uppercase tracking-widest">
              Isolated Operations Portal
            </p>
          </div>
        </div>

        <nav className="p-3 space-y-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium border transition-colors ${
                  isActive
                    ? 'bg-black text-white border-black font-semibold'
                    : 'bg-transparent text-[#1A1A1A] border-transparent hover:border-[#E5E5E5] hover:bg-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="p-4 border-t border-[#E5E5E5] bg-white">
        <p className="text-xs font-bold truncate">{admin?.fullName}</p>
        <p className="text-[11px] text-[#525252] truncate">{admin?.email}</p>
        <button
          type="button"
          onClick={logout}
          className="mt-3 w-full pb-btn-secondary py-1.5 text-xs gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" /> Sign Out Admin
        </button>
      </div>
    </>
  );
}

export default function AdminLayout({ children }) {
  const { admin, logout } = useAdminAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-white text-black">
      {/* Mobile / Small Tablet Top Bar */}
      <header className="md:hidden sticky top-0 z-40 h-14 bg-black text-white px-4 flex items-center justify-between border-b border-[#1A1A1A]">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="p-2 -ml-2 text-white hover:bg-[#1A1A1A]"
          aria-label="Open admin navigation"
        >
          <Menu className="w-5 h-5" />
        </button>
        <span className="text-xs font-bold tracking-widest uppercase">
          PARTBOOK ADMIN
        </span>
        <button
          type="button"
          onClick={logout}
          className="p-2 -mr-2 text-white hover:bg-[#1A1A1A]"
          aria-label="Sign out admin"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </header>

      {/* Mobile Navigation Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full bg-[#F8F9FA] border-r border-[#E5E5E5] flex flex-col justify-between overflow-y-auto">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-3.5 right-3 p-1.5 text-white hover:bg-[#1A1A1A] z-20"
              aria-label="Close admin navigation"
            >
              <X className="w-4 h-4" />
            </button>
            <SidebarContent
              admin={admin}
              logout={logout}
              onNavigate={() => setMobileMenuOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Desktop Static Sidebar */}
      <aside className="hidden md:flex md:w-64 shrink-0 border-r border-[#E5E5E5] bg-[#F8F9FA] flex-col justify-between md:sticky md:top-0 md:h-screen md:overflow-y-auto">
        <SidebarContent admin={admin} logout={logout} />
      </aside>

      <main className="flex-1 min-w-0 p-4 sm:p-6 md:p-8 bg-white">{children}</main>
    </div>
  );
}

import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Boxes,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Package,
  Percent,
  RotateCcw,
  Users,
  Wrench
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

export default function AdminLayout({ children }) {
  const { admin, logout } = useAdminAuth();

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-white text-black">
      <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-[#E5E5E5] bg-[#F8F9FA] flex flex-col justify-between">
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
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium border transition-colors ${
                    isActive
                      ? 'bg-black text-white border-black font-semibold'
                      : 'bg-transparent text-[#1A1A1A] border-transparent hover:border-[#E5E5E5] hover:bg-white'
                  }`
                }
              >
                <Icon className="w-4 h-4" />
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
      </aside>

      <main className="flex-1 min-w-0 p-5 sm:p-8 bg-white">{children}</main>
    </div>
  );
}

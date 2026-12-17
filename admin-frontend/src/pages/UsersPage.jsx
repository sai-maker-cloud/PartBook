import React, { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminClient';
import { useAdminAuth } from '../context/AdminAuthContext';

export default function UsersPage() {
  const { admin } = useAdminAuth();
  const [users, setUsers] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [newAdmin, setNewAdmin] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'admin'
  });

  const loadData = useCallback(async () => {
    setErrorMsg('');
    try {
      const usersRes = await adminApi('/admin/users');
      setUsers(usersRes.users || []);
      if (admin?.role === 'super_admin') {
        const adminsRes = await adminApi('/admin/admins');
        setAdmins(adminsRes.admins || []);
      }
    } catch (err) {
      setErrorMsg(err.message);
    }
  }, [admin]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleUserActive = async (u) => {
    setErrorMsg('');
    try {
      await adminApi(`/admin/users/${u.id}/status`, {
        method: 'PATCH',
        body: { isActive: !u.isActive }
      });
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleCreateAdmin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await adminApi('/admin/admins', { method: 'POST', body: newAdmin });
      setNewAdmin({ fullName: '', email: '', password: '', role: 'admin' });
      await loadData();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Users, Garages &amp; Admin RBAC</h1>
        <p className="text-xs text-[#525252]">
          Review verified B2B/retail accounts, suspend compromised accounts, and manage admin roles (`super_admin`).
        </p>
      </div>

      {errorMsg && (
        <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium">{errorMsg}</div>
      )}

      <div className="border border-[#E5E5E5] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
              <th className="p-3">Customer / Shop</th>
              <th className="p-3">Email &amp; Mobile</th>
              <th className="p-3">GSTIN</th>
              <th className="p-3">OTP Verified</th>
              <th className="p-3">Account</th>
              <th className="p-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-[#E5E5E5] last:border-b-0">
                <td className="p-3">
                  <p className="font-semibold">{u.fullName}</p>
                  {u.shopName && <p className="text-[#525252]">{u.shopName}</p>}
                </td>
                <td className="p-3">
                  <p>{u.email}</p>
                  <p className="text-[#525252] font-mono">{u.maskedMobile}</p>
                </td>
                <td className="p-3 font-mono">{u.gstin || '—'}</td>
                <td className="p-3">
                  <span className="px-2 py-0.5 border border-black text-[10px] font-bold uppercase">
                    {u.isVerified ? 'Verified' : 'Pending'}
                  </span>
                </td>
                <td className="p-3">
                  <span
                    className={`px-2 py-0.5 border text-[10px] font-bold uppercase ${
                      u.isActive ? 'bg-black text-white border-black' : 'bg-white text-[#525252] border-[#A3A3A3]'
                    }`}
                  >
                    {u.isActive ? 'Active' : 'Suspended'}
                  </span>
                </td>
                <td className="p-3 text-right">
                  <button
                    type="button"
                    onClick={() => toggleUserActive(u)}
                    className="pb-btn-secondary py-1 px-2.5"
                  >
                    {u.isActive ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
            {users.length === 0 && (
              <tr>
                <td colSpan={6} className="p-8 text-center text-[#525252]">
                  No registered users yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {admin?.role === 'super_admin' && (
        <div className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider">
            Admin Operators (Super Admin RBAC)
          </h2>
          <form
            onSubmit={handleCreateAdmin}
            className="border border-[#E5E5E5] p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end"
          >
            <div>
              <label className="block text-xs font-semibold mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newAdmin.fullName}
                onChange={(e) => setNewAdmin({ ...newAdmin, fullName: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Email</label>
              <input
                type="email"
                required
                value={newAdmin.email}
                onChange={(e) => setNewAdmin({ ...newAdmin, email: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Password (Min 10)</label>
              <input
                type="password"
                required
                minLength={10}
                value={newAdmin.password}
                onChange={(e) => setNewAdmin({ ...newAdmin, password: e.target.value })}
                className="pb-input"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Role</label>
              <select
                value={newAdmin.role}
                onChange={(e) => setNewAdmin({ ...newAdmin, role: e.target.value })}
                className="pb-input"
              >
                <option value="admin">admin</option>
                <option value="super_admin">super_admin</option>
              </select>
            </div>
            <button type="submit" className="pb-btn-primary">
              + Add Admin
            </button>
          </form>

          <div className="border border-[#E5E5E5]">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
                  <th className="p-3">Name</th>
                  <th className="p-3">Email</th>
                  <th className="p-3">Role</th>
                  <th className="p-3">Last Login</th>
                </tr>
              </thead>
              <tbody>
                {admins.map((a) => (
                  <tr key={a.id} className="border-b border-[#E5E5E5] last:border-b-0">
                    <td className="p-3 font-semibold">{a.fullName}</td>
                    <td className="p-3">{a.email}</td>
                    <td className="p-3 font-mono uppercase">{a.role}</td>
                    <td className="p-3 text-[#525252]">
                      {a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : 'Never'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

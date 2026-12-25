import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useAdminAuth } from '../context/AdminAuthContext';

export default function AdminLoginPage() {
  const { login } = useAdminAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-black shadow-lg pb-modal-panel">
        <div className="p-6 bg-black text-white flex items-center gap-3">
          <div className="w-9 h-9 border border-white flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-wider">PARTBOOK ADMIN PORTAL</h1>
            <p className="text-[11px] text-[#A3A3A3]">Strictly Isolated Operations Access</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 border border-black bg-[#F8F9FA] text-xs font-medium pb-slide-down">{error}</div>
          )}

          <div>
            <label className="block text-xs font-semibold mb-1">Admin Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="pb-input"
              placeholder="Enter admin email"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pb-input"
              placeholder="Enter admin password"
            />
          </div>

          <button type="submit" disabled={busy} className="w-full pb-btn-primary py-2.5">
            {busy ? 'Authenticating...' : 'Sign In to Admin Portal'}
          </button>

          <p className="text-[11px] text-[#525252] text-center">
            Standard customer tokens are blocked at the API gateway (`verifyAdminToken`).
          </p>
        </form>
      </div>
    </div>
  );
}

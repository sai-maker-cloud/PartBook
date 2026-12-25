import React, { useEffect, useState } from 'react';
import { adminApi } from '../api/adminClient';

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);

  useEffect(() => {
    adminApi('/admin/audit-logs').then((res) => setLogs(res.logs || []));
  }, []);

  return (
    <div className="space-y-6 pb-page-enter">
      <div className="border-b border-[#E5E5E5] pb-4">
        <h1 className="text-2xl font-bold tracking-tight">Admin Audit Trail (MySQL)</h1>
        <p className="text-xs text-[#525252]">
          Immutable record of every product, price, stock, order status, tax rate, and part-request mutation.
        </p>
      </div>

      <div className="border border-[#E5E5E5] overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-[#F8F9FA] border-b border-[#E5E5E5] text-left">
              <th className="p-3">Timestamp</th>
              <th className="p-3">Admin</th>
              <th className="p-3">Action</th>
              <th className="p-3">Entity</th>
              <th className="p-3">After State</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-[#E5E5E5] last:border-b-0 pb-row-hover">
                <td className="p-3 text-[#525252]">{new Date(log.createdAt).toLocaleString()}</td>
                <td className="p-3">{log.admin?.email || `Admin #${log.adminId}`}</td>
                <td className="p-3 font-mono font-bold">{log.action}</td>
                <td className="p-3">
                  {log.entityType} ({log.entityId})
                </td>
                <td className="p-3 font-mono text-[11px] text-[#525252] max-w-md truncate">
                  {JSON.stringify(log.afterState)}
                </td>
              </tr>
            ))}
            {logs.length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-[#525252]">
                  No admin audit logs recorded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

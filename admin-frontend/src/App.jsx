import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AdminLayout from './components/AdminLayout';
import { AdminAuthProvider, useAdminAuth } from './context/AdminAuthContext';
import AdminLoginPage from './pages/AdminLoginPage';
import AuditLogsPage from './pages/AuditLogsPage';
import InventoryPage from './pages/InventoryPage';
import OrdersPage from './pages/OrdersPage';
import OverviewPage from './pages/OverviewPage';
import PartRequestsPage from './pages/PartRequestsPage';
import ProductsPage from './pages/ProductsPage';
import ReturnsPage from './pages/ReturnsPage';
import TaxConfigPage from './pages/TaxConfigPage';
import UsersPage from './pages/UsersPage';

function AdminRoutes() {
  const { admin, loading } = useAdminAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs font-semibold">
        Verifying isolated Admin session...
      </div>
    );
  }

  if (!admin) {
    return <AdminLoginPage />;
  }

  return (
    <AdminLayout>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/inventory" element={<InventoryPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/part-requests" element={<PartRequestsPage />} />
        <Route path="/returns" element={<ReturnsPage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/tax-config" element={<TaxConfigPage />} />
        <Route path="/audit-logs" element={<AuditLogsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AdminLayout>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <AdminRoutes />
      </AdminAuthProvider>
    </BrowserRouter>
  );
}

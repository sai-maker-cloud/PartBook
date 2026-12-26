import React from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import AuthModal from './components/AuthModal';
import Footer from './components/Footer';
import OtpVerifyBanner from './components/OtpVerifyBanner';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { LanguageProvider } from './context/LanguageContext';
import CartCheckoutPage from './pages/CartCheckoutPage';
import DashboardPage from './pages/DashboardPage';
import ProductDetailPage from './pages/ProductDetailPage';
import RequestPartPage from './pages/RequestPartPage';
import StorefrontPage from './pages/StorefrontPage';

export default function App() {
  return (
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <CartProvider>
            <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#18181B]">
              <OtpVerifyBanner />
              <div className="flex-1">
                <Routes>
                  <Route path="/" element={<StorefrontPage />} />
                  <Route path="/parts/:id" element={<ProductDetailPage />} />
                  <Route path="/cart" element={<CartCheckoutPage />} />
                  <Route path="/request-part" element={<RequestPartPage />} />
                  <Route path="/dashboard" element={<DashboardPage />} />
                </Routes>
              </div>
              <Footer />
              <AuthModal />
            </div>
          </CartProvider>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  );
}

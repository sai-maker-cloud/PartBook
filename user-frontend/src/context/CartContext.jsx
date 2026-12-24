import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { useAuth } from './AuthContext';
import { useLanguage } from './LanguageContext';

const CartContext = createContext(null);

const EMPTY_CART = {
  items: [],
  subtotal: 0,
  taxTotal: 0,
  shippingFee: 0,
  grandTotal: 0,
  hasStockIssues: false
};

export function CartProvider({ children }) {
  const { user, openAuthModal } = useAuth();
  const { language } = useLanguage();
  const [cart, setCart] = useState(EMPTY_CART);
  const [cartLoading, setCartLoading] = useState(false);

  const langQuery = language && language !== 'en' ? `?lang=${encodeURIComponent(language)}` : '';

  const refreshCart = useCallback(async () => {
    if (!user) {
      setCart(EMPTY_CART);
      return;
    }
    setCartLoading(true);
    try {
      const res = await apiRequest(`/cart${langQuery}`);
      setCart(res.cart || EMPTY_CART);
    } catch {
      setCart(EMPTY_CART);
    } finally {
      setCartLoading(false);
    }
  }, [user, langQuery]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const addToCart = async (productId, quantity = 1) => {
    if (!user) {
      openAuthModal('login');
      return { ok: false, authRequired: true };
    }
    const res = await apiRequest(`/cart/items${langQuery}`, {
      method: 'POST',
      body: { productId, quantity }
    });
    setCart(res.cart);
    return { ok: true, cart: res.cart };
  };

  const updateItemQuantity = async (productId, quantity) => {
    const res = await apiRequest(`/cart/items/${productId}${langQuery}`, {
      method: 'PUT',
      body: { quantity }
    });
    setCart(res.cart);
    return res.cart;
  };

  const removeItem = async (productId) => {
    const res = await apiRequest(`/cart/items/${productId}${langQuery}`, { method: 'DELETE' });
    setCart(res.cart);
    return res.cart;
  };

  const clearCart = async () => {
    const res = await apiRequest('/cart', { method: 'DELETE' });
    setCart(res.cart || EMPTY_CART);
  };

  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        cartLoading,
        itemCount,
        refreshCart,
        addToCart,
        updateItemQuantity,
        removeItem,
        clearCart
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}

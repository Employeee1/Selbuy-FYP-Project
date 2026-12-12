import { createContext, useContext, useState, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import { API_BASE } from "../lib/api";
import {
  getRecommendationHeaders,
  trackRecommendationSignal,
} from "../lib/recommendationSignals";

type CartItem = {
  id?: string;
  product_id?: string;
  cart_id: string;
  title?: string;
  images?: string[];
  price?: number | string;
  quantity: number;
  qty?: number;
  product?: { id?: string; price?: number | string; stock?: number; category?: string };
};

type CartApiItem = Partial<CartItem> & {
  cart_id?: string;
  product_id?: string;
  id?: string;
  quantity?: number;
  qty?: number;
  price?: number | string;
  product?: { id?: string; price?: number | string; stock?: number; category?: string };
};

type CartContextValue = {
  cart: CartItem[];
  loading: boolean;
  error: string;
  addToCart: (
    product: { id: string },
    quantity?: number
  ) => Promise<{ ok: boolean; needAuth?: boolean; message?: string }>;
  updateQty: (cartId: string, quantity: number) => Promise<void>;
  removeFromCart: (cartId: string) => Promise<void>;
  fetchCart: () => Promise<void>;
  totalItems: number;
  totalPrice: number;
};

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchCart = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`${API_BASE}/cart`, {
        credentials: "include",
        headers: getRecommendationHeaders(),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Unable to load cart");
      }

      const nextItems: CartApiItem[] = Array.isArray(json.data)
        ? json.data
        : Array.isArray(json.items)
          ? json.items
          : [];

      setCart(
        nextItems.map((item: CartApiItem) => ({
          ...item,
          cart_id: String(item.cart_id || item.id || item.product_id || ""),
          product_id: String(item.product_id || item.id || ""),
          quantity: Number(item.quantity ?? item.qty ?? 1),
        }))
      );
      setError("");
    } catch (fetchError) {
      const message =
        fetchError instanceof Error ? fetchError.message : "Unable to load cart";
      console.error("Cart fetch failed:", message);
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCart();
  }, [fetchCart]);

  const addToCart = useCallback(
    async (product: { id: string }, quantity = 1) => {
      try {
        const res = await fetch(`${API_BASE}/cart`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...getRecommendationHeaders(),
          },
          body: JSON.stringify({ product_id: product.id, quantity }),
        });

        const json = await res.json();
        if (!res.ok || !json.success) {
          throw new Error(json.message || "Failed to add item");
        }

        void trackRecommendationSignal("add_to_cart", product.id);
        setError("");
        await fetchCart();
        return { ok: true };
      } catch (addError) {
        const message =
          addError instanceof Error ? addError.message : "Unable to add item";
        setError(message);
        return { ok: false, message };
      }
    },
    [fetchCart]
  );

  const updateQty = useCallback(
    async (cartId: string, quantity: number) => {
      const target = cart.find((item) => item.cart_id === cartId);

      try {
        const response = await fetch(`${API_BASE}/cart/${cartId}`, {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            ...getRecommendationHeaders(),
          },
          body: JSON.stringify({ quantity }),
        });

        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to update quantity");
        }

        setError("");
        const productId = target?.product_id || target?.product?.id;
        if (productId && target && quantity !== target.quantity) {
          void trackRecommendationSignal(
            quantity > target.quantity ? "add_to_cart" : "remove_from_cart",
            String(productId)
          );
        }
        await fetchCart();
      } catch (updateError) {
        setError(
          updateError instanceof Error ? updateError.message : "Unable to update quantity"
        );
      }
    },
    [cart, fetchCart]
  );

  const removeFromCart = useCallback(
    async (cartId: string) => {
      const target = cart.find((item) => item.cart_id === cartId);
      const productId = target?.product_id || target?.product?.id;

      // Take the item off the screen at once; the server call runs behind it.
      setCart((current) => current.filter((item) => item.cart_id !== cartId));
      setError("");

      try {
        const response = await fetch(`${API_BASE}/cart/${cartId}`, {
          method: "DELETE",
          credentials: "include",
          headers: getRecommendationHeaders(),
        });

        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || "Unable to remove item");
        }

        if (productId) {
          void trackRecommendationSignal("remove_from_cart", String(productId));
        }
      } catch (removeError) {
        setError(
          removeError instanceof Error ? removeError.message : "Unable to remove item"
        );
        // The removal failed: reload the cart so the item comes back.
        await fetchCart();
      }
    },
    [cart, fetchCart]
  );

  const totalItems = cart.reduce((sum, item) => sum + (item.quantity || 0), 0);
  const totalPrice = cart.reduce(
    (sum, item) => sum + Number(item.price || item.product?.price || 0) * (item.quantity || 0),
    0
  );

  return (
    <CartContext.Provider
      value={{
        cart,
        loading,
        error,
        addToCart,
        updateQty,
        removeFromCart,
        fetchCart,
        totalItems,
        totalPrice,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}

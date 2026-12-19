/** In-browser state for the screens of Modules 7 and 8. It is lost on reload; nothing reaches a server. */
import { createContext, useContext, useMemo, useState } from 'react';
import { CASES, ORDERS, productById, SELLER_ORDERS, THRESHOLDS } from './data';

const StoreContext = createContext(null);

export function PrototypeProvider({ children }) {
  const [cart, setCart] = useState([{ product: productById(37), quantity: 1 }, { product: productById(53), quantity: 2 }]);
  const [orders, setOrders] = useState(ORDERS);
  const [sellerOrders, setSellerOrders] = useState(SELLER_ORDERS);
  const [cases, setCases] = useState(CASES);
  const [thresholds, setThresholds] = useState(THRESHOLDS);

  const value = useMemo(() => ({
    cart, orders, sellerOrders, cases, thresholds, setThresholds,
    addToCart: (product) => setCart((c) => (c.some((i) => i.product.id === product.id)
      ? c.map((i) => (i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i)) : [...c, { product, quantity: 1 }])),
    setQuantity: (id, quantity) => setCart((c) => (quantity < 1 ? c.filter((i) => i.product.id !== id) : c.map((i) => (i.product.id === id ? { ...i, quantity } : i)))),
    placeOrder: (address, payment) => {
      const number = `MICE-${10492 + orders.length - ORDERS.length}`;
      setOrders((o) => [{ number, placedAt: new Date().toISOString(), status: 'Placed', payment, customer: address.name, address, items: cart }, ...o]);
      setCart([]);
      return number;
    },
    setOrderStatus: (number, status) => {
      const change = (all) => all.map((o) => (o.number === number ? { ...o, status } : o));
      setOrders(change);
      setSellerOrders(change);
    },
    decide: (number, status, note) => setCases((all) => all.map((c) => (c.order.number === number ? { ...c, status, note } : c))),
  }), [cart, orders, sellerOrders, cases, thresholds]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
export const useStore = () => useContext(StoreContext);

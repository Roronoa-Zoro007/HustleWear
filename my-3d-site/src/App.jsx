import { BrowserRouter, Routes, Route } from "react-router-dom";
import MyOrders from "./pages/MyOrders";
import Home from "./pages/Home";
import Shirts from "./pages/Shirts";
import Tshirts from "./pages/Tshirts";
import Jerseys from "./pages/Jerseys";
import Pants from "./pages/Pants";
import About from "./pages/About";
import ProductDetails from "./pages/ProductDetails";
import Cart from "./pages/Cart";
import Checkout from "./pages/Checkout";
import Contact from "./pages/Contact";
import Wishlist from "./pages/Wishlist";
import Shop from "./pages/Shop";
import CartDrawer from "./components/CartDrawer";
import Admin from "./pages/Admin";
import ProtectedAdmin from "./components/ProtectedAdmin";
import Register from "./pages/Register";
import Login from "./pages/Login";

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/admin" element={<ProtectedAdmin><Admin /></ProtectedAdmin>} />
        <Route path="/shirts" element={<Shirts />} />
        <Route path="/tshirts" element={<Tshirts />} />
        <Route path="/jerseys" element={<Jerseys />} />
        <Route path="/pants" element={<Pants />} />
        <Route path="/about" element={<About />} />
        <Route path="/contact" element={<Contact />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/wishlist" element={<Wishlist />} />
        <Route path="/product/:id" element={<ProductDetails />} />
        <Route path="/cart" element={<Cart />} />
        <Route path="/checkout" element={<Checkout />} />
        <Route path="/register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/my-orders" element={<MyOrders />} />
      </Routes>
      <CartDrawer />
    </BrowserRouter>
  );
}
export default App;

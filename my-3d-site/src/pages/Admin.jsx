import { useEffect, useMemo, useState } from "react";
import {
  addDoc, collection, deleteDoc, doc, getDocs, serverTimestamp, updateDoc,
} from "firebase/firestore";
import { db, auth } from "../firebase";

const inputStyle = { width: "100%", padding: "11px 12px", border: "1px solid #334155", borderRadius: 8, background: "#0f172a", color: "#fff", boxSizing: "border-box" };
const buttonStyle = { padding: "10px 14px", border: 0, borderRadius: 8, cursor: "pointer", fontWeight: 600 };

function Admin() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyOrder, setBusyOrder] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ customerName: "", phone: "", address: "", total: "", note: "" });

  const loadOrders = async () => {
    setLoading(true);
    try {
      const snapshot = await getDocs(collection(db, "orders"));
      setOrders(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    } catch (error) {
      setNotice(error.message || "অর্ডার লোড করা যায়নি");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadOrders(); }, []);

  const totalSales = useMemo(() => orders.reduce((sum, order) => sum + (Number(order.total) || 0), 0), [orders]);
  const updateOrder = (id, patch) => setOrders((old) => old.map((order) => order.id === id ? { ...order, ...patch } : order));

  const addMessengerOrder = async (event) => {
    event.preventDefault();
    setSaving(true);
    setNotice("");
    try {
      const total = Number(form.total);
      if (!form.customerName.trim() || !form.phone.trim() || !form.address.trim() || !Number.isFinite(total) || total < 0) {
        throw new Error("নাম, ফোন, ঠিকানা ও সঠিক COD/মোট টাকা দিন।");
      }
      const ref = await addDoc(collection(db, "orders"), {
        orderId: "HW-" + Date.now(),
        customerName: form.customerName.trim(),
        phone: form.phone.trim(),
        address: form.address.trim(),
        total,
        codAmount: total,
        note: form.note.trim(),
        payment: "Cash on Delivery",
        status: "Pending",
        source: "facebook_messenger",
        createdAt: serverTimestamp(),
        userId: null,
      });
      setOrders((old) => [{ id: ref.id, orderId: "HW-" + Date.now(), ...form, total, codAmount: total, payment: "Cash on Delivery", status: "Pending", source: "facebook_messenger" }, ...old]);
      setForm({ customerName: "", phone: "", address: "", total: "", note: "" });
      setNotice("Messenger অর্ডার যোগ হয়েছে। Steadfast-এ পাঠানোর আগে Confirm করুন।");
    } catch (error) {
      setNotice(error.message || "অর্ডার যোগ করা যায়নি");
    } finally {
      setSaving(false);
    }
  };

  const confirmOrder = async (order) => {
    if (!window.confirm("এই অর্ডারটি কাস্টমারের সাথে যাচাই করে Confirm করেছেন?")) return;
    try {
      await updateDoc(doc(db, "orders", order.id), { status: "Confirmed", confirmedAt: serverTimestamp() });
      updateOrder(order.id, { status: "Confirmed" });
      setNotice("অর্ডার Confirm হয়েছে। এখন Steadfast-এ পাঠাতে পারবেন।");
    } catch (error) { setNotice(error.message || "Confirm করা যায়নি"); }
  };

  const sendToSteadfast = async (order) => {
    if (order.status !== "Confirmed") return setNotice("আগে অর্ডারটি Confirm করুন।");
    if (!window.confirm("এই অর্ডারটি Steadfast Courier-এ বুক করবেন?")) return;
    setBusyOrder(order.id);
    setNotice("");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Admin হিসেবে Login করুন।");
      const token = await user.getIdToken();
      const response = await fetch("/api/steadfast/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ orderId: order.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Steadfast booking ব্যর্থ হয়েছে");
      updateOrder(order.id, { steadfast: { ...(order.steadfast || {}), bookingState: "booked", consignmentId: result.consignmentId, trackingCode: result.trackingCode, status: result.status } });
      setNotice("Steadfast booking সফল! Tracking: " + result.trackingCode);
      await loadOrders();
    } catch (error) {
      setNotice(error.message || "Steadfast booking ব্যর্থ হয়েছে");
      await loadOrders();
    } finally { setBusyOrder(""); }
  };

  const deleteOrder = async (order) => {
    if (!window.confirm("এই অর্ডারটি Delete করবেন?")) return;
    try {
      await deleteDoc(doc(db, "orders", order.id));
      setOrders((old) => old.filter((item) => item.id !== order.id));
    } catch (error) { setNotice(error.message || "Delete করা যায়নি"); }
  };

  return (
    <main style={{ minHeight: "100vh", background: "#020617", color: "#e2e8f0", padding: "28px 16px", fontFamily: "Arial, sans-serif" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <h1 style={{ marginBottom: 6 }}>HustleWear Order Manager</h1>
        <p style={{ color: "#94a3b8", marginTop: 0 }}>Website ও Facebook Messenger অর্ডার পরিচালনা করুন</p>
        {notice && <p role="status" style={{ background: "#172554", padding: 12, borderRadius: 8 }}>{notice}</p>}
        <section style={{ display: "flex", gap: 14, flexWrap: "wrap", margin: "22px 0" }}>
          <div style={{ background: "#0f172a", padding: 18, borderRadius: 12, minWidth: 180 }}><div style={{ color: "#94a3b8" }}>Total Orders</div><h2>{orders.length}</h2></div>
          <div style={{ background: "#0f172a", padding: 18, borderRadius: 12, minWidth: 180 }}><div style={{ color: "#94a3b8" }}>Total Order Value</div><h2>৳ {totalSales.toLocaleString("en-BD")}</h2></div>
        </section>
        <section style={{ background: "#0f172a", padding: 20, borderRadius: 14, marginBottom: 24 }}>
          <h2 style={{ marginTop: 0 }}>＋ Add Facebook Messenger Order</h2>
          <form onSubmit={addMessengerOrder} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <input aria-label="Customer name" placeholder="Customer name *" style={inputStyle} value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} required />
            <input aria-label="Phone" placeholder="Phone (01XXXXXXXXX) *" style={inputStyle} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required />
            <input aria-label="COD amount" type="number" min="0" step="0.01" placeholder="COD amount (৳) *" style={inputStyle} value={form.total} onChange={(e) => setForm({ ...form, total: e.target.value })} required />
            <input aria-label="Delivery address" placeholder="Full delivery address *" style={inputStyle} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} required />
            <input aria-label="Note" placeholder="Order note (optional)" style={inputStyle} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            <button disabled={saving} style={{ ...buttonStyle, background: "#16a34a", color: "white" }}>{saving ? "Saving..." : "Add Messenger Order"}</button>
          </form>
        </section>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2>All Orders</h2><button onClick={loadOrders} style={{ ...buttonStyle, background: "#334155", color: "white" }}>Refresh</button>
        </div>
        {loading ? <p>Loading orders...</p> : orders.length === 0 ? <p>No orders yet.</p> : orders.map((order) => (
          <article key={order.id} style={{ background: "#0f172a", border: "1px solid #1e293b", borderRadius: 12, padding: 18, marginBottom: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <h3 style={{ marginTop: 0 }}>{order.orderId || order.id}</h3>
              <span style={{ color: "#93c5fd" }}>{order.source === "facebook_messenger" ? "Facebook Messenger" : "Website"}</span>
            </div>
            <p><b>Name:</b> {order.customerName || "—"}　 <b>Phone:</b> {order.phone || "—"}</p>
            <p><b>Address:</b> {order.address || "—"}</p>
            <p><b>Payment:</b> {order.payment || "Cash on Delivery"}　 <b>COD:</b> ৳ {order.codAmount ?? order.total ?? "—"}</p>
            <p><b>Order status:</b> {order.status || "Pending"}</p>
            {order.steadfast?.trackingCode && <p style={{ color: "#86efac" }}><b>Steadfast Tracking:</b> {order.steadfast.trackingCode}　<b>Consignment:</b> {order.steadfast.consignmentId}</p>}
            <div style={{ display: "flex", gap: 9, flexWrap: "wrap", marginTop: 14 }}>
              {order.status !== "Confirmed" && !order.steadfast?.trackingCode && <button onClick={() => confirmOrder(order)} style={{ ...buttonStyle, background: "#2563eb", color: "#fff" }}>Confirm Order</button>}
              {order.status === "Confirmed" && !order.steadfast?.trackingCode && <button disabled={busyOrder === order.id || order.steadfast?.bookingState === "processing"} onClick={() => sendToSteadfast(order)} style={{ ...buttonStyle, background: "#16a34a", color: "#fff", opacity: busyOrder === order.id ? 0.6 : 1 }}>{busyOrder === order.id ? "Sending..." : "Send to Steadfast"}</button>}
              <button onClick={() => deleteOrder(order)} style={{ ...buttonStyle, background: "#7f1d1d", color: "#fff" }}>Delete</button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

export default Admin;

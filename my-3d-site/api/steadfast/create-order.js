import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";

function getAdminApp() {
  if (getApps().length) return getApps()[0];

  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
  if (!rawServiceAccount) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY is not configured");
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawServiceAccount);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_KEY must be valid JSON");
  }

  return initializeApp({ credential: cert(serviceAccount) });
}

function sendJson(res, status, body) {
  return res.status(status).json(body);
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return sendJson(res, 405, { error: "Method not allowed" });
  }

  const apiKey = process.env.STEADFAST_API_KEY;
  const secretKey = process.env.STEADFAST_SECRET_KEY;
  const adminUid = process.env.ADMIN_UID;

  if (!apiKey || !secretKey || !adminUid) {
    return sendJson(res, 500, { error: "Server integration is not configured" });
  }

  try {
    const app = getAdminApp();
    const authHeader = req.headers.authorization || "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) return sendJson(res, 401, { error: "Sign-in required" });

    const decoded = await getAuth(app).verifyIdToken(match[1]);
    if (decoded.uid !== adminUid) {
      return sendJson(res, 403, { error: "Admin access required" });
    }

    const orderId = String(req.body?.orderId || "").trim();
    if (!orderId || orderId.length > 150) {
      return sendJson(res, 400, { error: "A valid orderId is required" });
    }

    const db = getFirestore(app);
    const orderRef = db.collection("orders").doc(orderId);
    let order;

    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(orderRef);
      if (!snapshot.exists) {
        const error = new Error("Order not found");
        error.statusCode = 404;
        throw error;
      }

      const data = snapshot.data();
      if (data.status !== "Confirmed") {
        const error = new Error("Confirm the order before sending it to Steadfast");
        error.statusCode = 409;
        throw error;
      }

      if (data.steadfast?.consignmentId || data.steadfast?.trackingCode) {
        const error = new Error("This order already has a Steadfast consignment");
        error.statusCode = 409;
        throw error;
      }

      if (data.steadfast?.bookingState === "processing") {
        const error = new Error("A Steadfast booking is already in progress");
        error.statusCode = 409;
        throw error;
      }

      const recipientName = String(data.customerName || data.recipient_name || "").trim();
      const recipientPhone = String(data.phone || data.recipient_phone || "").replace(/\s+/g, "");
      const recipientAddress = String(data.address || data.recipient_address || "").trim();
      const codAmount = Number(data.codAmount ?? data.total ?? data.totalAmount);

      if (!recipientName || !/^01[3-9]\d{8}$/.test(recipientPhone) || !recipientAddress || !Number.isFinite(codAmount) || codAmount < 0) {
        const error = new Error("Order needs a valid Bangladesh phone number, address and COD amount");
        error.statusCode = 422;
        throw error;
      }

      order = {
        recipientName,
        recipientPhone,
        recipientAddress,
        codAmount: Math.round(codAmount * 100) / 100,
        note: String(data.note || "").slice(0, 250),
        invoice: String(data.orderId || orderId).slice(0, 50),
      };

      transaction.update(orderRef, {
        "steadfast.bookingState": "processing",
        "steadfast.bookingStartedAt": FieldValue.serverTimestamp(),
      });
    });

    const baseUrl = (process.env.STEADFAST_BASE_URL || "https://portal.steadfast.com.bd/api/v1").replace(/\/$/, "");
    const response = await fetch(baseUrl + "/create_order", {
      method: "POST",
      headers: {
        "Api-Key": apiKey,
        "Secret-Key": secretKey,
        "Accept": "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        invoice: order.invoice,
        recipient_name: order.recipientName,
        recipient_phone: order.recipientPhone,
        recipient_address: order.recipientAddress,
        cod_amount: order.codAmount,
        note: order.note,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const result = await response.json().catch(() => ({}));
    const consignment = result.consignment || {};
    const consignmentId = consignment.consignment_id;
    const trackingCode = consignment.tracking_code;

    if (!response.ok || result.status !== 200 || !consignmentId || !trackingCode) {
      await orderRef.update({
        "steadfast.bookingState": "failed",
        "steadfast.lastError": String(result.message || "Steadfast rejected the request").slice(0, 300),
        "steadfast.lastAttemptAt": FieldValue.serverTimestamp(),
      });
      return sendJson(res, 502, { error: result.message || "Steadfast booking failed" });
    }

    await orderRef.update({
      "steadfast.bookingState": "booked",
      "steadfast.consignmentId": String(consignmentId),
      "steadfast.trackingCode": String(trackingCode),
      "steadfast.status": String(consignment.status || "in_review"),
      "steadfast.bookedAt": FieldValue.serverTimestamp(),
      "steadfast.lastError": FieldValue.delete(),
    });

    return sendJson(res, 200, {
      success: true,
      consignmentId: String(consignmentId),
      trackingCode: String(trackingCode),
      status: String(consignment.status || "in_review"),
    });
  } catch (error) {
    const status = Number(error.statusCode) || 500;
    if (status >= 500) {
      console.error("Steadfast create-order error:", error.message);
    }
    return sendJson(res, status, { error: status === 500 ? "Unable to process Steadfast booking" : error.message });
  }
}

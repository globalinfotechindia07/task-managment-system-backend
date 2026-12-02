const crypto = require('crypto');
const Razorpay = require('razorpay');

const CASHFREE_API_VERSION = '2023-08-01';

const getCashfreeBaseUrl = (mode) =>
  mode === 'production' ? 'https://api.cashfree.com/pg' : 'https://sandbox.cashfree.com/pg';

/**
 * Normalize stored SiteContent.paymentGateway + env fallbacks into a uniform config.
 */
const resolveGatewaySettings = (siteContent) => {
  const pg = siteContent?.paymentGateway || {};

  const razorpayKeyId = (pg.razorpayKeyId || process.env.RAZORPAY_KEY_ID || '').trim();
  const razorpayKeySecret = (pg.razorpayKeySecret || process.env.RAZORPAY_KEY_SECRET || '').trim();

  const cashfreeAppId = (pg.cashfreeAppId || process.env.CASHFREE_APP_ID || '').trim();
  const cashfreeSecretKey = (pg.cashfreeSecretKey || process.env.CASHFREE_SECRET_KEY || '').trim();
  const cashfreeMode = pg.cashfreeMode === 'production' ? 'production' : 'sandbox';

  // Backwards compatibility: if old docs only have isEnabled + razorpay keys
  const hasRazorpayKeys = Boolean(razorpayKeyId && razorpayKeySecret);
  const hasCashfreeKeys = Boolean(cashfreeAppId && cashfreeSecretKey);

  const razorpayEnabled =
    pg.razorpayEnabled !== undefined
      ? Boolean(pg.razorpayEnabled)
      : Boolean(pg.isEnabled && pg.activeGateway !== 'cashfree' && hasRazorpayKeys);

  const cashfreeEnabled =
    pg.cashfreeEnabled !== undefined
      ? Boolean(pg.cashfreeEnabled)
      : Boolean(pg.isEnabled && pg.activeGateway === 'cashfree' && hasCashfreeKeys);

  const availableGateways = [];
  if (razorpayEnabled && hasRazorpayKeys) availableGateways.push('razorpay');
  if (cashfreeEnabled && hasCashfreeKeys) availableGateways.push('cashfree');

  let activeGateway = pg.activeGateway || 'razorpay';
  if (!availableGateways.includes(activeGateway) && activeGateway !== 'both') {
    activeGateway = availableGateways[0] || 'razorpay';
  }
  if (availableGateways.length === 2 && pg.activeGateway === 'both') {
    activeGateway = 'both';
  }

  return {
    activeGateway,
    isEnabled: availableGateways.length > 0,
    availableGateways,
    currency: (pg.currency || 'INR').trim().toUpperCase(),
    razorpay: {
      enabled: razorpayEnabled,
      configured: hasRazorpayKeys,
      keyId: razorpayKeyId,
      keySecret: razorpayKeySecret,
    },
    cashfree: {
      enabled: cashfreeEnabled,
      configured: hasCashfreeKeys,
      appId: cashfreeAppId,
      secretKey: cashfreeSecretKey,
      mode: cashfreeMode,
    },
  };
};

/**
 * Strip secret keys before sending gateway metadata to public / tenant frontends.
 */
const sanitizePublicGateway = (siteContent) => {
  const resolved = resolveGatewaySettings(siteContent);
  return {
    activeGateway: resolved.activeGateway,
    isEnabled: resolved.isEnabled,
    availableGateways: resolved.availableGateways,
    currency: resolved.currency,
    razorpayEnabled: resolved.razorpay.enabled && resolved.razorpay.configured,
    razorpayKeyId: resolved.razorpay.enabled ? resolved.razorpay.keyId : '',
    cashfreeEnabled: resolved.cashfree.enabled && resolved.cashfree.configured,
    cashfreeMode: resolved.cashfree.mode,
  };
};

/**
 * Pick which gateway to execute for a given checkout request.
 */
const pickCheckoutGateway = (resolved, requestedGateway) => {
  const reqGw = String(requestedGateway || '').trim().toLowerCase();
  if (reqGw && resolved.availableGateways.includes(reqGw)) {
    return reqGw;
  }
  if (resolved.activeGateway === 'both') {
    return resolved.availableGateways[0] || null;
  }
  if (resolved.availableGateways.includes(resolved.activeGateway)) {
    return resolved.activeGateway;
  }
  return resolved.availableGateways[0] || null;
};

const createRazorpayOrder = async ({ keyId, keySecret, amountInINR, currency = 'INR', receipt, notes = {} }) => {
  const instance = new Razorpay({ key_id: keyId, key_secret: keySecret });
  const order = await instance.orders.create({
    amount: Math.max(100, Math.round(Number(amountInINR || 0) * 100)),
    currency,
    receipt,
    notes,
  });
  return {
    orderId: order.id,
    amountPaise: order.amount,
    currency: order.currency,
    keyId,
  };
};

const verifyRazorpaySignature = ({ keySecret, orderId, paymentId, signature }) => {
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return expected === signature;
};

const sanitizePhone = (rawPhone) => {
  const digits = String(rawPhone || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return '9999999999';
};

const createCashfreeOrder = async ({
  appId,
  secretKey,
  mode = 'sandbox',
  orderId,
  amountInINR,
  currency = 'INR',
  customerDetails = {},
  orderNote = '',
}) => {
  const baseUrl = getCashfreeBaseUrl(mode);
  const safeOrderId =
    orderId || `cf_ord_${Date.now()}_${Math.floor(1000 + Math.random() * 9000)}`;

  const payload = {
    order_id: safeOrderId,
    order_amount: Number(Math.max(1, Number(amountInINR || 0)).toFixed(2)),
    order_currency: currency || 'INR',
    customer_details: {
      customer_id: String(customerDetails.customerId || `cust_${Date.now()}`).replace(/[^a-zA-Z0-9_-]/g, '_'),
      customer_name: String(customerDetails.name || 'Customer').trim().slice(0, 100),
      customer_email: String(customerDetails.email || 'billing@company.com').trim(),
      customer_phone: sanitizePhone(customerDetails.phone),
    },
    order_note: String(orderNote || 'Subscription Payment').slice(0, 200),
  };

  const response = await fetch(`${baseUrl}/orders`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-version': CASHFREE_API_VERSION,
      'x-client-id': appId,
      'x-client-secret': secretKey,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.payment_session_id) {
    throw new Error(data.message || `Cashfree order creation failed (${response.status})`);
  }

  return {
    orderId: data.order_id,
    paymentSessionId: data.payment_session_id,
    cashfreeMode: mode,
    currency: data.order_currency || currency,
  };
};

const verifyCashfreeOrder = async ({ appId, secretKey, mode = 'sandbox', orderId }) => {
  if (!appId || !secretKey || !orderId) {
    return { paid: false, message: 'Missing Cashfree credentials or order ID' };
  }

  const baseUrl = getCashfreeBaseUrl(mode);
  const headers = {
    'x-api-version': CASHFREE_API_VERSION,
    'x-client-id': appId,
    'x-client-secret': secretKey,
  };

  const orderRes = await fetch(`${baseUrl}/orders/${encodeURIComponent(orderId)}`, {
    method: 'GET',
    headers,
  });
  const orderData = await orderRes.json().catch(() => ({}));
  if (!orderRes.ok) {
    return {
      paid: false,
      message: orderData.message || `Cashfree verification failed (${orderRes.status})`,
    };
  }

  let cfPaymentId = '';
  try {
    const payRes = await fetch(`${baseUrl}/orders/${encodeURIComponent(orderId)}/payments`, {
      method: 'GET',
      headers,
    });
    const payments = await payRes.json().catch(() => []);
    if (Array.isArray(payments)) {
      const successPayment = payments.find((p) => p.payment_status === 'SUCCESS') || payments[0];
      if (successPayment?.cf_payment_id) {
        cfPaymentId = String(successPayment.cf_payment_id);
      }
    }
  } catch {
    // Non-fatal; order_status check still authoritative
  }

  const isPaid = orderData.order_status === 'PAID';
  return {
    paid: isPaid,
    status: orderData.order_status,
    paymentId: cfPaymentId || orderId,
    orderAmount: orderData.order_amount,
    message: isPaid ? 'Verified PAID via Cashfree' : `Order status is ${orderData.order_status || 'PENDING'}`,
  };
};

module.exports = {
  resolveGatewaySettings,
  sanitizePublicGateway,
  pickCheckoutGateway,
  createRazorpayOrder,
  verifyRazorpaySignature,
  createCashfreeOrder,
  verifyCashfreeOrder,
};


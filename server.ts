import crypto from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

interface RawBodyRequest extends Request {
  rawBody?: string;
}

interface DraftShipping {
  fullName: string;
  phone: string;
  alternatePhone: string;
  houseStreet: string;
  areaLocality: string;
  city: string;
  state: string;
  pinCode: string;
  landmark: string;
}

function sanitizeShipping(input: unknown): DraftShipping | null {
  if (!input || typeof input !== 'object') return null;
  const obj = input as Record<string, unknown>;
  const fullName = String(obj.fullName || '').trim().slice(0, 120);
  const phone = String(obj.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
  const alternatePhone = String(obj.alternatePhone || '').replace(/[^0-9+]/g, '').slice(0, 20);
  const houseStreet = String(obj.houseStreet || '').trim().slice(0, 300);
  const areaLocality = String(obj.areaLocality || '').trim().slice(0, 160);
  const city = String(obj.city || '').trim().slice(0, 80);
  const state = String(obj.state || '').trim().slice(0, 80);
  const pinCode = String(obj.pinCode || '').replace(/[^0-9]/g, '').slice(0, 6);
  const landmark = String(obj.landmark || '').trim().slice(0, 160);

  if (fullName.length < 2 || phone.length < 10 || houseStreet.length < 3 || !/^[0-9]{6}$/.test(pinCode)) {
    return null;
  }
  return {
    fullName,
    phone,
    alternatePhone,
    houseStreet,
    areaLocality,
    city,
    state,
    pinCode,
    landmark,
  };
}

interface PendingGatewayOrder {
  gatewayOrderId: string;
  transactionRef: string;
  amountInRupees: number;
  amountInPaise: number;
  shipping: DraftShipping | null;
  createdAtMs: number;
}

interface VerifiedPaymentSession {
  transactionRef: string;
  gatewayOrderId: string;
  paymentId: string;
  amountInRupees: number;
  shipping: DraftShipping | null;
  sessionToken: string;
  verifiedAt: string;
  consumed: boolean;
  consumedOrderId: string | null;
  source: 'checkout_verify' | 'webhook';
}

const TX_REF_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;
const ORDER_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const MAX_STORE_ENTRIES = 1000;

// In-memory payment session stores for idempotency & anti-replay verification
const pendingOrdersByTxRef = new Map<string, PendingGatewayOrder>();
const txRefByGatewayOrderId = new Map<string, string>();
const verifiedSessionsByTxRef = new Map<string, VerifiedPaymentSession>();

function pruneMap<K, V>(map: Map<K, V>) {
  while (map.size > MAX_STORE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  return {
    configured: Boolean(keyId && keySecret),
    webhookConfigured: Boolean(webhookSecret),
    keyId,
    keySecret,
    webhookSecret,
  };
}

function timingSafeEqualString(expected: string, received: string): boolean {
  if (!expected || !received || expected.length !== received.length) {
    return false;
  }
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(received, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isValidSessionToken(session: VerifiedPaymentSession, providedToken: string): boolean {
  return timingSafeEqualString(session.sessionToken, providedToken);
}

async function createApp() {
  const app = express();

  app.use(
    express.json({
      limit: '1mb',
      verify: (req: RawBodyRequest, _res, buf) => {
        req.rawBody = buf.toString('utf8');
      },
    })
  );

  // Payment gateway readiness check (exposes no secrets)
  app.get('/api/payments/status', (_req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    res.json({
      gateway: cfg.configured ? 'razorpay' : 'none',
      gatewayConfigured: cfg.configured,
      webhookConfigured: cfg.webhookConfigured,
      keyId: cfg.configured ? cfg.keyId : null,
      automaticVerificationEnabled: cfg.configured,
    });
  });

  // Create a real server-side Razorpay order when gateway credentials are configured
  app.post('/api/payments/razorpay/create-order', async (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.configured) {
      res.status(503).json({
        error:
          'Payment gateway is not configured on the server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET environment variables to enable automatic server-side UPI verification.',
      });
      return;
    }

    const amountInRupees = Number(req.body?.amount);
    const receipt = String(req.body?.transactionRef || '').trim();
    const orderId = String(req.body?.orderId || '').trim().slice(0, 64);
    const shipping = sanitizeShipping(req.body?.shipping);

    if (!Number.isFinite(amountInRupees) || amountInRupees <= 0 || amountInRupees > 20000000) {
      res.status(400).json({ error: 'Invalid payable amount.' });
      return;
    }
    if (!TX_REF_REGEX.test(receipt)) {
      res.status(400).json({ error: 'Valid transactionRef is required.' });
      return;
    }

    const existingVerified = verifiedSessionsByTxRef.get(receipt);
    if (existingVerified) {
      res.status(409).json({
        error: 'This transaction reference has already been verified.',
        alreadyVerified: true,
      });
      return;
    }

    const amountInPaise = Math.round(amountInRupees * 100);
    const authHeader = Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64');

    try {
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountInPaise,
          currency: 'INR',
          receipt: receipt.slice(0, 40),
          notes: {
            transactionRef: receipt,
            ...(orderId ? { storeOrderId: orderId } : {}),
          },
        }),
      });

      const payload = (await response.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        error?: { description?: string };
      };

      if (!response.ok || !payload.id) {
        res.status(502).json({
          error: payload.error?.description || 'Failed to create payment gateway order.',
        });
        return;
      }

      pendingOrdersByTxRef.set(receipt, {
        gatewayOrderId: payload.id,
        transactionRef: receipt,
        amountInRupees,
        amountInPaise,
        shipping,
        createdAtMs: Date.now(),
      });
      txRefByGatewayOrderId.set(payload.id, receipt);
      pruneMap(pendingOrdersByTxRef);
      pruneMap(txRefByGatewayOrderId);

      res.json({
        gatewayOrderId: payload.id,
        amount: payload.amount,
        currency: payload.currency || 'INR',
        keyId: cfg.keyId,
        transactionRef: receipt,
      });
    } catch (err) {
      console.error('Razorpay create-order error:', err);
      res.status(502).json({ error: 'Unable to reach payment gateway.' });
    }
  });

  // Verify Razorpay checkout signature server-side using timing-safe HMAC-SHA256 & store idempotent session
  app.post('/api/payments/razorpay/verify', (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.configured) {
      res.status(503).json({
        verified: false,
        error: 'Payment gateway is not configured on the server.',
      });
      return;
    }

    const transactionRef = String(req.body?.transactionRef || '').trim();
    const gatewayOrderId = String(req.body?.razorpay_order_id || '').trim();
    const paymentId = String(req.body?.razorpay_payment_id || '').trim();
    const signature = String(req.body?.razorpay_signature || '').trim();

    if (!gatewayOrderId || !paymentId || !signature || !TX_REF_REGEX.test(transactionRef)) {
      res.status(400).json({ verified: false, error: 'Missing or invalid payment verification parameters.' });
      return;
    }

    // Prevent swapping a valid signature from a different transactionRef/order
    const pending = pendingOrdersByTxRef.get(transactionRef);
    if (!pending || pending.gatewayOrderId !== gatewayOrderId) {
      res.status(400).json({ verified: false, error: 'Payment session mismatch. Please start payment again.' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', cfg.keySecret)
      .update(`${gatewayOrderId}|${paymentId}`)
      .digest('hex');

    if (!timingSafeEqualString(expected, signature)) {
      res.status(400).json({ verified: false, error: 'Invalid payment signature.' });
      return;
    }

    // Idempotency: return existing session if same paymentId already verified
    const existing = verifiedSessionsByTxRef.get(transactionRef);
    if (existing) {
      if (existing.paymentId !== paymentId) {
        res.status(409).json({ verified: false, error: 'Conflicting payment ID for this transaction reference.' });
        return;
      }
      res.json({
        verified: true,
        duplicate: true,
        transactionRef: existing.transactionRef,
        gatewayOrderId: existing.gatewayOrderId,
        paymentId: existing.paymentId,
        amount: existing.amountInRupees,
        shipping: existing.shipping,
        sessionToken: existing.sessionToken,
        verifiedAt: existing.verifiedAt,
        consumed: existing.consumed,
        consumedOrderId: existing.consumedOrderId,
      });
      return;
    }

    const session: VerifiedPaymentSession = {
      transactionRef,
      gatewayOrderId,
      paymentId,
      amountInRupees: pending.amountInRupees,
      shipping: pending.shipping,
      sessionToken: crypto.randomBytes(24).toString('hex'),
      verifiedAt: new Date().toISOString(),
      consumed: false,
      consumedOrderId: null,
      source: 'checkout_verify',
    };

    verifiedSessionsByTxRef.set(transactionRef, session);
    pruneMap(verifiedSessionsByTxRef);

    res.json({
      verified: true,
      transactionRef: session.transactionRef,
      gatewayOrderId: session.gatewayOrderId,
      paymentId: session.paymentId,
      amount: session.amountInRupees,
      shipping: session.shipping,
      sessionToken: session.sessionToken,
      verifiedAt: session.verifiedAt,
      consumed: false,
      consumedOrderId: null,
    });
  });

  // Strict verification check used by Page 3 (Order Confirmation)
  app.get('/api/payments/session/:transactionRef', (req: Request, res: Response) => {
    const transactionRef = String(req.params.transactionRef || '').trim();
    const token = String(req.query.token || '').trim();

    if (!TX_REF_REGEX.test(transactionRef)) {
      res.status(400).json({ verified: false, error: 'Invalid transaction reference.' });
      return;
    }

    const session = verifiedSessionsByTxRef.get(transactionRef);
    if (!session) {
      res.status(404).json({ verified: false, consumed: false, error: 'No verified payment found for this reference.' });
      return;
    }

    if (!token || !isValidSessionToken(session, token)) {
      res.status(403).json({ verified: false, error: 'Payment session token is invalid or missing.' });
      return;
    }

    res.json({
      verified: true,
      consumed: session.consumed,
      consumedOrderId: session.consumedOrderId,
      transactionRef: session.transactionRef,
      gatewayOrderId: session.gatewayOrderId,
      paymentId: session.paymentId,
      amount: session.amountInRupees,
      shipping: session.shipping,
      verifiedAt: session.verifiedAt,
    });
  });

  // Atomically consume a verified payment session so duplicate orders cannot be created
  app.post('/api/payments/session/consume', (req: Request, res: Response) => {
    const transactionRef = String(req.body?.transactionRef || '').trim();
    const sessionToken = String(req.body?.sessionToken || '').trim();
    const orderId = String(req.body?.orderId || '').trim();

    if (!TX_REF_REGEX.test(transactionRef) || !ORDER_ID_REGEX.test(orderId) || !sessionToken) {
      res.status(400).json({ ok: false, error: 'Invalid consume request parameters.' });
      return;
    }

    const session = verifiedSessionsByTxRef.get(transactionRef);
    if (!session) {
      res.status(404).json({ ok: false, error: 'Verified payment session not found.' });
      return;
    }

    if (!isValidSessionToken(session, sessionToken)) {
      res.status(403).json({ ok: false, error: 'Invalid payment session token.' });
      return;
    }

    if (session.consumed) {
      res.status(409).json({
        ok: false,
        error: 'This verified payment has already been used to place an order.',
        consumedOrderId: session.consumedOrderId,
      });
      return;
    }

    session.consumed = true;
    session.consumedOrderId = orderId;
    verifiedSessionsByTxRef.set(transactionRef, session);

    res.json({
      ok: true,
      transactionRef: session.transactionRef,
      paymentId: session.paymentId,
      gatewayOrderId: session.gatewayOrderId,
      orderId,
    });
  });

  // Roll back consumed flag ONLY if Firestore order creation fails for the exact reserved orderId + token
  app.post('/api/payments/session/release', (req: Request, res: Response) => {
    const transactionRef = String(req.body?.transactionRef || '').trim();
    const sessionToken = String(req.body?.sessionToken || '').trim();
    const orderId = String(req.body?.orderId || '').trim();

    if (!TX_REF_REGEX.test(transactionRef) || !ORDER_ID_REGEX.test(orderId) || !sessionToken) {
      res.status(400).json({ ok: false });
      return;
    }

    const session = verifiedSessionsByTxRef.get(transactionRef);
    if (!session || !isValidSessionToken(session, sessionToken)) {
      res.status(403).json({ ok: false });
      return;
    }

    if (session.consumed && session.consumedOrderId === orderId) {
      session.consumed = false;
      session.consumedOrderId = null;
      verifiedSessionsByTxRef.set(transactionRef, session);
    }

    res.json({ ok: true });
  });

  // Webhook endpoint for asynchronous gateway confirmation (signature-verified + idempotent)
  app.post('/api/payments/razorpay/webhook', (req: RawBodyRequest, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.webhookConfigured) {
      res.status(503).json({ error: 'Webhook secret not configured.' });
      return;
    }

    const receivedSignature = String(req.header('x-razorpay-signature') || '').trim();
    const rawBody = req.rawBody || '';

    const expected = crypto
      .createHmac('sha256', cfg.webhookSecret)
      .update(rawBody)
      .digest('hex');

    if (!timingSafeEqualString(expected, receivedSignature)) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const body = req.body as {
      event?: string;
      payload?: {
        payment?: {
          entity?: {
            id?: string;
            order_id?: string;
            amount?: number;
            status?: string;
            notes?: { transactionRef?: string };
          };
        };
      };
    };

    const event = String(body?.event || '');
    const paymentEntity = body?.payload?.payment?.entity;

    if (event === 'payment.captured' && paymentEntity?.order_id && paymentEntity?.id) {
      const mappedTxRef =
        txRefByGatewayOrderId.get(paymentEntity.order_id) ||
        (paymentEntity.notes?.transactionRef && TX_REF_REGEX.test(paymentEntity.notes.transactionRef)
          ? paymentEntity.notes.transactionRef
          : '');

      if (mappedTxRef && !verifiedSessionsByTxRef.has(mappedTxRef)) {
        const pending = pendingOrdersByTxRef.get(mappedTxRef);
        const amountRupees = pending
          ? pending.amountInRupees
          : Number(paymentEntity.amount || 0) / 100;
        verifiedSessionsByTxRef.set(mappedTxRef, {
          transactionRef: mappedTxRef,
          gatewayOrderId: paymentEntity.order_id,
          paymentId: paymentEntity.id,
          amountInRupees: amountRupees,
          shipping: pending?.shipping || null,
          sessionToken: crypto.randomBytes(24).toString('hex'),
          verifiedAt: new Date().toISOString(),
          consumed: false,
          consumedOrderId: null,
          source: 'webhook',
        });
        pruneMap(verifiedSessionsByTxRef);
      }
    }

    console.info(`Verified Razorpay webhook received: ${event}`);
    res.json({ ok: true, event });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MYNTRAZON server listening on http://localhost:${PORT}`);
  });
}

void createApp();

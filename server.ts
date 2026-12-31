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

function timingSafeHexEqual(expectedHex: string, receivedHex: string): boolean {
  if (!expectedHex || !receivedHex || expectedHex.length !== receivedHex.length) {
    return false;
  }
  const a = Buffer.from(expectedHex, 'utf8');
  const b = Buffer.from(receivedHex, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
    const receipt = String(req.body?.transactionRef || '').trim().slice(0, 40);
    const orderId = String(req.body?.orderId || '').trim().slice(0, 64);

    if (!Number.isFinite(amountInRupees) || amountInRupees <= 0 || amountInRupees > 20000000) {
      res.status(400).json({ error: 'Invalid payable amount.' });
      return;
    }
    if (!receipt || receipt.length < 4) {
      res.status(400).json({ error: 'Valid transactionRef is required.' });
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
          receipt,
          notes: orderId ? { storeOrderId: orderId } : undefined,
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

      res.json({
        gatewayOrderId: payload.id,
        amount: payload.amount,
        currency: payload.currency || 'INR',
        keyId: cfg.keyId,
      });
    } catch (err) {
      console.error('Razorpay create-order error:', err);
      res.status(502).json({ error: 'Unable to reach payment gateway.' });
    }
  });

  // Verify Razorpay checkout signature server-side using timing-safe HMAC-SHA256
  app.post('/api/payments/razorpay/verify', (req: Request, res: Response) => {
    const cfg = getRazorpayConfig();
    if (!cfg.configured) {
      res.status(503).json({
        verified: false,
        error: 'Payment gateway is not configured on the server.',
      });
      return;
    }

    const gatewayOrderId = String(req.body?.razorpay_order_id || '').trim();
    const paymentId = String(req.body?.razorpay_payment_id || '').trim();
    const signature = String(req.body?.razorpay_signature || '').trim();

    if (!gatewayOrderId || !paymentId || !signature) {
      res.status(400).json({ verified: false, error: 'Missing payment verification parameters.' });
      return;
    }

    const expected = crypto
      .createHmac('sha256', cfg.keySecret)
      .update(`${gatewayOrderId}|${paymentId}`)
      .digest('hex');

    if (!timingSafeHexEqual(expected, signature)) {
      res.status(400).json({ verified: false, error: 'Invalid payment signature.' });
      return;
    }

    res.json({
      verified: true,
      gatewayOrderId,
      paymentId,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Webhook endpoint for asynchronous gateway confirmation (signature-verified)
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

    if (!timingSafeHexEqual(expected, receivedSignature)) {
      res.status(400).json({ error: 'Invalid webhook signature.' });
      return;
    }

    const event = String((req.body as { event?: string })?.event || '');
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

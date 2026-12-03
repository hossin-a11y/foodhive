import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  DEFAULT_SITE_SETTINGS,
  MENU_ITEMS,
  type CategoryId,
  type CustomerNotification,
  type MenuItem,
  type OrderLineItem,
  type OrderRecord,
  type OrderStatus,
  type SiteSettings,
} from './src/data/menuData.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

interface StoreData {
  settings: SiteSettings;
  menuItems: MenuItem[];
  orders: OrderRecord[];
  adminPasscodeHash: string | null;
}

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

function cloneDefaults(): StoreData {
  return {
    settings: {
      ...DEFAULT_SITE_SETTINGS,
      categoryImages: { ...DEFAULT_SITE_SETTINGS.categoryImages },
    },
    menuItems: MENU_ITEMS.map((item) => ({
      ...item,
      variants: item.variants?.map((v) => ({ ...v })),
    })),
    orders: [],
    adminPasscodeHash: null,
  };
}

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      const initial = cloneDefaults();
      saveStore(initial);
      return initial;
    }
    const raw = fs.readFileSync(STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const defaults = cloneDefaults();

    const mergedMenu = defaults.menuItems.map((def) => {
      const saved = parsed.menuItems?.find((m) => m.id === def.id);
      if (!saved) return def;
      return {
        ...def,
        price: typeof saved.price === 'number' ? saved.price : def.price,
        image: typeof saved.image === 'string' ? saved.image : def.image,
        tag: typeof saved.tag === 'string' ? saved.tag : def.tag,
        variants: def.variants?.map((dv) => {
          const sv = saved.variants?.find((v) => v.id === dv.id);
          return sv && typeof sv.price === 'number'
            ? { ...dv, price: sv.price }
            : dv;
        }),
      };
    });

    const settings: SiteSettings = {
      logoUrl:
        typeof parsed.settings?.logoUrl === 'string'
          ? parsed.settings.logoUrl
          : defaults.settings.logoUrl,
      heroImage:
        typeof parsed.settings?.heroImage === 'string' &&
        parsed.settings.heroImage.length > 0
          ? parsed.settings.heroImage
          : defaults.settings.heroImage,
      locationImage:
        typeof parsed.settings?.locationImage === 'string'
          ? parsed.settings.locationImage
          : defaults.settings.locationImage,
      categoryImages: {
        ...defaults.settings.categoryImages,
        ...(parsed.settings?.categoryImages ?? {}),
      },
    };

    return {
      settings,
      menuItems: mergedMenu,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      adminPasscodeHash:
        typeof parsed.adminPasscodeHash === 'string'
          ? parsed.adminPasscodeHash
          : null,
    };
  } catch (err) {
    console.error('Failed to load store.json, initializing fresh store:', err);
    const initial = cloneDefaults();
    saveStore(initial);
    return initial;
  }
}

function saveStore(data: StoreData): void {
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

const store: StoreData = loadStore();

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyScryptHash(passcode: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expected = Buffer.from(hexHash, 'hex');
  const actual = crypto.scryptSync(passcode, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function createAdminToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 24 * 60 * 60 * 1000,
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf-8')
    ) as { role?: string; exp?: number };
    return (
      decoded.role === 'admin' &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

function isSafeImageUrl(url: string): boolean {
  if (url === '') return true;
  if (url.startsWith('/uploads/') || url.startsWith('/src/assets/')) {
    return !url.includes('..');
  }
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined;
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

interface ClientMeta {
  isAdmin: boolean;
  subscribedOrders: Set<string>;
}

const clientMeta = new WeakMap<WebSocket, ClientMeta>();

function sendWs(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastPublic(payload: unknown): void {
  for (const client of wss.clients) {
    sendWs(client, payload);
  }
}

function broadcastOrderEvent(
  eventType: 'order:created' | 'order:updated' | 'order:notified',
  order: OrderRecord
): void {
  for (const client of wss.clients) {
    const meta = clientMeta.get(client);
    if (!meta) continue;
    if (meta.isAdmin || meta.subscribedOrders.has(order.id)) {
      sendWs(client, { type: eventType, order });
    }
  }
}

wss.on('connection', (ws) => {
  clientMeta.set(ws, { isAdmin: false, subscribedOrders: new Set() });

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type?: string;
        token?: string;
        orderId?: string;
      };
      const meta = clientMeta.get(ws);
      if (!meta) return;

      if (msg.type === 'auth:admin' && typeof msg.token === 'string') {
        if (verifyAdminToken(msg.token)) {
          meta.isAdmin = true;
          sendWs(ws, { type: 'auth:ok' });
        } else {
          sendWs(ws, { type: 'auth:error' });
        }
      } else if (
        msg.type === 'subscribe:order' &&
        typeof msg.orderId === 'string' &&
        msg.orderId.length <= 64
      ) {
        meta.subscribedOrders.add(msg.orderId);
      }
    } catch {
      // Ignore malformed frames
    }
  });
});

app.use(express.json({ limit: '6mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

// Public storefront state
app.get('/api/state', (_req, res) => {
  res.json({
    settings: store.settings,
    menuItems: store.menuItems,
  });
});

// Customer single-order lookup (by private UUID)
app.get('/api/orders/:id', (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  res.json({ order });
});

// Customer places a new order
app.post('/api/orders', (req, res) => {
  const body = req.body as {
    items?: Array<{
      itemId?: string;
      variantLabel?: string;
      quantity?: number;
    }>;
    diningMode?: string;
    paymentMethod?: string;
    customerName?: string;
    customerPhone?: string;
    tableOrAddress?: string;
    trxId?: string;
  };

  if (!Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: 'Order must contain at least one item.' });
    return;
  }

  const customerName =
    typeof body.customerName === 'string' ? body.customerName.trim() : '';
  const customerPhone =
    typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';

  if (!customerName || !customerPhone) {
    res
      .status(400)
      .json({ error: 'Customer name and mobile number are required.' });
    return;
  }

  const diningMode =
    body.diningMode === 'takeaway' || body.diningMode === 'delivery'
      ? body.diningMode
      : 'dinein';
  const paymentMethod = body.paymentMethod === 'cash' ? 'cash' : 'bkash';
  const tableOrAddress =
    typeof body.tableOrAddress === 'string'
      ? body.tableOrAddress.trim().slice(0, 240)
      : '';
  const trxId =
    typeof body.trxId === 'string' && body.trxId.trim().length > 0
      ? body.trxId.trim().slice(0, 64)
      : undefined;

  if (diningMode === 'delivery' && !tableOrAddress) {
    res.status(400).json({ error: 'Delivery address is required.' });
    return;
  }

  // Recompute authoritative prices on server
  const authoritativeItems: OrderLineItem[] = [];
  for (const line of body.items) {
    const menuItem = store.menuItems.find((m) => m.id === line.itemId);
    if (!menuItem) {
      res.status(400).json({ error: 'Invalid menu item in order.' });
      return;
    }
    const qty = Math.max(1, Math.min(50, Math.floor(Number(line.quantity) || 1)));
    let unitPrice = menuItem.price;
    let variantLabel: string | undefined;

    if (line.variantLabel && menuItem.variants) {
      const variant = menuItem.variants.find(
        (v) => v.label === line.variantLabel
      );
      if (!variant) {
        res.status(400).json({ error: 'Invalid item option in order.' });
        return;
      }
      unitPrice = variant.price;
      variantLabel = variant.label;
    } else if (menuItem.variants && menuItem.variants.length > 0) {
      unitPrice = menuItem.variants[0].price;
      variantLabel = menuItem.variants[0].label;
    }

    const key = variantLabel ? `${menuItem.id}::${variantLabel}` : menuItem.id;
    authoritativeItems.push({
      key,
      itemId: menuItem.id,
      name: menuItem.name,
      variantLabel,
      unitPrice,
      quantity: qty,
    });
  }

  const total = authoritativeItems.reduce(
    (sum, it) => sum + it.unitPrice * it.quantity,
    0
  );

  const now = Date.now();
  const order: OrderRecord = {
    id: crypto.randomUUID(),
    orderNumber: `FH-${Math.floor(1000 + Math.random() * 9000)}`,
    items: authoritativeItems,
    total,
    diningMode,
    paymentMethod,
    customerName: customerName.slice(0, 80),
    customerPhone: customerPhone.slice(0, 32),
    tableOrAddress,
    trxId,
    status: 'new',
    createdAt: new Date(now).toISOString(),
    notifyDeadlineAt: new Date(now + 10_000).toISOString(),
    notifications: [],
  };

  store.orders.unshift(order);
  if (store.orders.length > 200) {
    store.orders = store.orders.slice(0, 200);
  }
  saveStore(store);

  broadcastOrderEvent('order:created', order);

  // Server-authoritative 10-second notification dispatch SLA:
  // If admin hasn't manually notified within 10 seconds, send instant confirmation notification
  setTimeout(() => {
    const target = store.orders.find((o) => o.id === order.id);
    if (!target || target.notifications.length > 0) return;

    const autoNotification: CustomerNotification = {
      id: crypto.randomUUID(),
      message: `Order ${target.orderNumber} confirmed! FoodHive-Oxyzen kitchen has received your order.`,
      messageBn: `অর্ডার ${target.orderNumber} কনফার্ম হয়েছে! FoodHive-Oxyzen কিচেন আপনার অর্ডারটি গ্রহণ করেছে।`,
      sentAt: new Date().toISOString(),
      byAdmin: false,
    };
    target.notifications.push(autoNotification);
    if (target.status === 'new') {
      target.status = 'notified';
    }
    saveStore(store);
    broadcastOrderEvent('order:notified', target);
  }, 10_000);

  res.status(201).json({ order });
});

// Admin auth status
app.get('/api/admin/auth-status', (_req, res) => {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    res.json({ mode: 'env' });
    return;
  }
  if (store.adminPasscodeHash) {
    res.json({ mode: 'claimed' });
    return;
  }
  res.json({ mode: 'unclaimed' });
});

// One-time admin first-run passcode setup (only when env unset & unclaimed)
app.post('/api/admin/claim', (req, res) => {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass || store.adminPasscodeHash) {
    res.status(403).json({ error: 'Admin passcode is already configured.' });
    return;
  }

  const passcode =
    typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 6 || passcode.length > 128) {
    res
      .status(400)
      .json({ error: 'Passcode must be between 6 and 128 characters.' });
    return;
  }

  store.adminPasscodeHash = hashPasscode(passcode);
  saveStore(store);

  const token = createAdminToken();
  res.json({ token });
});

// Admin login
app.post('/api/admin/login', (req, res) => {
  const passcode =
    typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Passcode is required.' });
    return;
  }

  const envPass = process.env.ADMIN_PASSCODE?.trim();
  let valid = false;
  if (envPass) {
    valid = verifyEnvPasscode(passcode, envPass);
  } else if (store.adminPasscodeHash) {
    valid = verifyScryptHash(passcode, store.adminPasscodeHash);
  } else {
    res.status(400).json({ error: 'Admin passcode is not set up yet.' });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Invalid admin passcode.' });
    return;
  }

  const token = createAdminToken();
  res.json({ token });
});

// Admin: verify session token
app.get('/api/admin/verify', requireAdmin, (_req, res) => {
  res.json({ ok: true });
});

// Admin: list all orders
app.get('/api/admin/orders', requireAdmin, (_req, res) => {
  res.json({ orders: store.orders });
});

// Admin: send notification to customer
app.post('/api/admin/orders/:id/notify', requireAdmin, (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const message =
    typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const messageBn =
    typeof req.body?.messageBn === 'string' ? req.body.messageBn.trim() : '';
  const nextStatus = req.body?.status as OrderStatus | undefined;

  if (!message && !messageBn) {
    res.status(400).json({ error: 'Notification message is required.' });
    return;
  }

  const notification: CustomerNotification = {
    id: crypto.randomUUID(),
    message: (message || messageBn).slice(0, 240),
    messageBn: (messageBn || message).slice(0, 240),
    sentAt: new Date().toISOString(),
    byAdmin: true,
  };

  order.notifications.push(notification);
  if (
    nextStatus &&
    ['new', 'notified', 'preparing', 'ready', 'completed'].includes(nextStatus)
  ) {
    order.status = nextStatus;
  } else if (order.status === 'new') {
    order.status = 'notified';
  }

  saveStore(store);
  broadcastOrderEvent('order:notified', order);
  res.json({ order });
});

// Admin: update order status
app.patch('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  const order = store.orders.find((o) => o.id === req.params.id);
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }

  const status = req.body?.status as OrderStatus | undefined;
  if (
    !status ||
    !['new', 'notified', 'preparing', 'ready', 'completed'].includes(status)
  ) {
    res.status(400).json({ error: 'Invalid status.' });
    return;
  }

  order.status = status;
  saveStore(store);
  broadcastOrderEvent('order:updated', order);
  res.json({ order });
});

// Admin: upload image file safely
app.post('/api/admin/upload', requireAdmin, (req, res) => {
  const dataUrl =
    typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
  const match = dataUrl.match(
    /^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/
  );
  if (!match) {
    res
      .status(400)
      .json({ error: 'Please upload a valid PNG, JPEG, or WebP image.' });
    return;
  }

  const mime = match[1];
  const base64Data = match[2];
  const buffer = Buffer.from(base64Data, 'base64');
  if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
    res.status(400).json({ error: 'Image must be smaller than 4 MB.' });
    return;
  }

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const filename = `${crypto.randomUUID()}.${ext}`;
  const resolvedPath = path.resolve(UPLOADS_DIR, filename);
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
    res.status(400).json({ error: 'Invalid upload path.' });
    return;
  }

  fs.writeFileSync(resolvedPath, buffer);
  res.json({ url: `/uploads/${filename}` });
});

// Admin: update site logo & page pictures
app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const body = req.body as Partial<SiteSettings>;

  if (typeof body.logoUrl === 'string') {
    const val = body.logoUrl.trim();
    if (!isSafeImageUrl(val)) {
      res.status(400).json({ error: 'Invalid logo image URL.' });
      return;
    }
    store.settings.logoUrl = val;
  }

  if (typeof body.heroImage === 'string') {
    const val = body.heroImage.trim();
    if (!isSafeImageUrl(val)) {
      res.status(400).json({ error: 'Invalid hero image URL.' });
      return;
    }
    store.settings.heroImage = val || DEFAULT_SITE_SETTINGS.heroImage;
  }

  if (typeof body.locationImage === 'string') {
    const val = body.locationImage.trim();
    if (!isSafeImageUrl(val)) {
      res.status(400).json({ error: 'Invalid location image URL.' });
      return;
    }
    store.settings.locationImage = val;
  }

  if (body.categoryImages && typeof body.categoryImages === 'object') {
    const allowedCats: CategoryId[] = [
      'addons',
      'pizza',
      'snacks',
      'coffee',
      'shake',
      'juice',
    ];
    for (const cat of allowedCats) {
      const nextVal = body.categoryImages[cat];
      if (typeof nextVal === 'string') {
        const trimmed = nextVal.trim();
        if (!isSafeImageUrl(trimmed)) {
          res.status(400).json({ error: `Invalid image URL for ${cat}.` });
          return;
        }
        store.settings.categoryImages[cat] = trimmed;
      }
    }
  }

  saveStore(store);
  broadcastPublic({ type: 'settings:updated', settings: store.settings });
  res.json({ settings: store.settings });
});

// Admin: update menu item price, variant prices, or picture
app.patch('/api/admin/menu/:id', requireAdmin, (req, res) => {
  const item = store.menuItems.find((m) => m.id === req.params.id);
  if (!item) {
    res.status(404).json({ error: 'Menu item not found.' });
    return;
  }

  const body = req.body as {
    price?: number;
    image?: string;
    variants?: Array<{ id: string; price: number }>;
  };

  if (typeof body.price === 'number') {
    if (!Number.isFinite(body.price) || body.price < 0 || body.price > 50000) {
      res.status(400).json({ error: 'Invalid item price.' });
      return;
    }
    item.price = Math.round(body.price);
  }

  if (Array.isArray(body.variants) && item.variants) {
    for (const vPatch of body.variants) {
      const targetVar = item.variants.find((v) => v.id === vPatch.id);
      if (
        targetVar &&
        typeof vPatch.price === 'number' &&
        Number.isFinite(vPatch.price) &&
        vPatch.price >= 0 &&
        vPatch.price <= 50000
      ) {
        targetVar.price = Math.round(vPatch.price);
      }
    }
    // Keep base price synced with lowest variant price
    if (item.variants.length > 0) {
      item.price = Math.min(...item.variants.map((v) => v.price));
    }
  }

  if (typeof body.image === 'string') {
    const trimmed = body.image.trim();
    if (!isSafeImageUrl(trimmed)) {
      res.status(400).json({ error: 'Invalid item image URL.' });
      return;
    }
    item.image = trimmed || undefined;
  }

  saveStore(store);
  broadcastPublic({ type: 'menu:updated', menuItems: store.menuItems });
  res.json({ item, menuItems: store.menuItems });
});

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`FoodHive-Oxyzen server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

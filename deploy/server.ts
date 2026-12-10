// Trendology standalone server for the owner's Hostinger VPS (Dokploy).
//
// One Bun process, zero runtime dependencies beyond Bun itself:
//   - serves the built storefront at "/" and the admin at "/admin"
//     (same React bundle; the client picks the surface from the path)
//   - POST /actions { action, args } -> { data } | { error }
//     implementing the exact same actions as server/src/actions.ts
//     (the Muse artifact), so the UI code is shared unchanged
//   - SQLite database (bun:sqlite) at $DATABASE_PATH — in Docker this is
//     /data/trendology.db on a named volume, so products, orders, settings
//     and the admin account survive redeploys.
//
// First run seeds the 13 real Trendology products (deploy/seed.json, copied
// from the artifact catalog) and default settings (WhatsApp 01036522714,
// shipping 50 EGP) only when the tables are empty. No default admin
// credential ships: the owner creates the admin account on first visit
// to /admin, exactly like the Muse version.
import { Database } from "bun:sqlite";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import seedProducts from "./seed.json";

const PORT = Number(process.env.PORT ?? "3000") || 3000;
const DATABASE_PATH =
  process.env.DATABASE_PATH ?? join(import.meta.dir, "data", "trendology.db");
const DIST_DIR = join(import.meta.dir, "dist");

mkdirSync(dirname(DATABASE_PATH), { recursive: true });
const db = new Database(DATABASE_PATH, { create: true });
db.exec("PRAGMA journal_mode = WAL;");
db.exec(`
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  name_en TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  image_key TEXT NOT NULL DEFAULT '',
  price INTEGER,
  old_price INTEGER,
  badge TEXT NOT NULL DEFAULT '',
  in_stock INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '[]',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  governorate TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  items TEXT NOT NULL DEFAULT '[]',
  subtotal INTEGER,
  shipping INTEGER NOT NULL DEFAULT 0,
  total INTEGER,
  status TEXT NOT NULL DEFAULT 'new',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token_hash TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
`);

const DEFAULT_SETTINGS: Record<string, string> = {
  whatsapp: "201036522714",
  shipping: "50",
  instagram: "trendology2026",
};

interface SeedProduct {
  name: string;
  nameEn: string;
  category: string;
  imageKey: string;
  price: number | null;
  badge: string;
  description: string;
  features: string[];
}

function ensureSeed(): void {
  const count = db
    .query<{ n: number }, []>("SELECT COUNT(*) AS n FROM products")
    .get();
  if ((count?.n ?? 0) === 0) {
    const insert = db.prepare(
      `INSERT INTO products
         (name, name_en, category, image_key, price, old_price, badge,
          in_stock, description, features, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?, 1, ?, ?, ?, ?)`,
    );
    const now = Date.now();
    (seedProducts as SeedProduct[]).forEach((p, i) => {
      insert.run(
        p.name,
        p.nameEn,
        p.category,
        p.imageKey,
        p.price,
        p.badge,
        p.description,
        JSON.stringify(p.features),
        i,
        now,
      );
    });
  }
  const insertSetting = db.prepare(
    "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, value);
  }
}
ensureSeed();

// --- helpers ---------------------------------------------------------------

type Args = Record<string, unknown>;

function str(args: Args, key: string, max: number, fallback = ""): string {
  const v = args[key];
  return typeof v === "string" ? v.trim().slice(0, max) : fallback;
}

const PHONE_ERROR = "من فضلك اكتب رقم موبايل صحيح";

// Egyptian mobile: 11 digits starting 010/011/012/015. Accepts Arabic-Indic
// digits (٠١٢٣… and ۰۱۲۳…), spaces/dashes, and the +20 / 0020 country
// prefixes; returns the normalized 01xxxxxxxxx form, or null if invalid.
// Same rule as the checkout form and server/src/actions.ts — an order is
// never saved with an invalid phone, even if the form is bypassed.
function normalizeEgyptianMobile(raw: string): string | null {
  const latin = raw
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
  let digits = latin.replace(/[\s\-()]/g, "");
  let rest: string | null = null;
  if (digits.startsWith("+20")) rest = digits.slice(3);
  else if (digits.startsWith("0020")) rest = digits.slice(4);
  else if (/^20\d{10}$/.test(digits)) rest = digits.slice(2);
  if (rest !== null) digits = `0${rest.replace(/^0/, "")}`;
  return /^01[0125]\d{8}$/.test(digits) ? digits : null;
}

function intOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.max(0, Math.min(1_000_000, Math.round(v)))
    : null;
}

interface ProductRow {
  id: number;
  name: string;
  name_en: string;
  category: string;
  image_key: string;
  price: number | null;
  old_price: number | null;
  badge: string;
  in_stock: number;
  description: string;
  features: string;
}

function parseStringArray(raw: string): string[] {
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v)
      ? v.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
}

function toProduct(row: ProductRow) {
  return {
    id: row.id,
    name: row.name,
    nameEn: row.name_en,
    category: row.category,
    imageKey: row.image_key,
    price: row.price,
    oldPrice: row.old_price,
    badge: row.badge,
    inStock: row.in_stock === 1,
    description: row.description,
    features: parseStringArray(row.features),
  };
}

function loadProducts() {
  const rows = db
    .query<ProductRow, []>(
      "SELECT * FROM products ORDER BY sort_order ASC, id ASC",
    )
    .all();
  return rows.map(toProduct);
}

function loadSettings() {
  const rows = db
    .query<{ key: string; value: string }, []>("SELECT key, value FROM settings")
    .all();
  const map: Record<string, string> = { ...DEFAULT_SETTINGS };
  for (const r of rows) map[r.key] = r.value;
  return {
    whatsapp: map.whatsapp ?? DEFAULT_SETTINGS.whatsapp ?? "",
    shipping: Number(map.shipping ?? "50") || 0,
    instagram: map.instagram ?? "",
  };
}

// --- auth (same scheme as the Muse artifact) -------------------------------

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(input),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  let h = await sha256Hex(`${salt}:${password}`);
  for (let i = 0; i < 2000; i++) h = await sha256Hex(`${h}:${salt}`);
  return h;
}

async function createSession(username: string): Promise<string> {
  const token = randomHex(32);
  db.prepare(
    "INSERT INTO admin_sessions (token_hash, username, expires_at, created_at) VALUES (?, ?, ?, ?)",
  ).run(
    await sha256Hex(token),
    username,
    Date.now() + 30 * 24 * 60 * 60 * 1000,
    Date.now(),
  );
  return token;
}

async function requireAdmin(token: string): Promise<string | null> {
  if (!token) return null;
  const row = db
    .query<{ username: string; expires_at: number }, [string]>(
      "SELECT username, expires_at FROM admin_sessions WHERE token_hash = ?",
    )
    .get(await sha256Hex(token));
  if (!row || row.expires_at < Date.now()) return null;
  return row.username;
}

const SESSION_ERROR = "انتهت الجلسة — سجّل الدخول من جديد";

// --- actions (mirror server/src/actions.ts) --------------------------------

type ActionHandler = (args: Args) => Promise<unknown> | unknown;

const actions: Record<string, ActionHandler> = {
  getStore: () => ({ products: loadProducts(), settings: loadSettings() }),

  seedCatalog: () => {
    ensureSeed();
    return { products: loadProducts().length };
  },

  placeOrder: (args) => {
    const customerName = str(args, "customerName", 120);
    const phone = normalizeEgyptianMobile(str(args, "phone", 30));
    if (!customerName) throw new Error("اكتب الاسم من فضلك.");
    if (!phone) throw new Error(PHONE_ERROR);
    const rawItems = Array.isArray(args.items) ? args.items.slice(0, 50) : [];
    const byId = new Map(loadProducts().map((p) => [p.id, p]));
    const items = rawItems.flatMap((raw) => {
      if (typeof raw !== "object" || raw === null) return [];
      const { productId, qty } = raw as Record<string, unknown>;
      const product =
        typeof productId === "number" ? byId.get(productId) : undefined;
      if (!product) return [];
      const safeQty =
        typeof qty === "number" && Number.isFinite(qty)
          ? Math.max(1, Math.min(99, Math.round(qty)))
          : 1;
      return [
        {
          productId: product.id,
          name: product.name,
          price: product.price,
          qty: safeQty,
        },
      ];
    });
    if (items.length === 0) throw new Error("السلة فارغة");
    const hasUnpriced = items.some((i) => i.price === null);
    const subtotal = hasUnpriced
      ? null
      : items.reduce((sum, i) => sum + (i.price ?? 0) * i.qty, 0);
    const settings = loadSettings();
    const total = subtotal === null ? null : subtotal + settings.shipping;
    const inserted = db
      .prepare(
        `INSERT INTO orders
           (customer_name, phone, governorate, address, notes, items,
            subtotal, shipping, total, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?)
         RETURNING id`,
      )
      .get(
        customerName,
        phone,
        str(args, "governorate", 80),
        str(args, "address", 300),
        str(args, "notes", 500),
        JSON.stringify(items),
        subtotal,
        settings.shipping,
        total,
        Date.now(),
      ) as { id: number } | null;
    if (!inserted) throw new Error("تعذّر حفظ الطلب");
    return {
      orderId: inserted.id,
      subtotal,
      shipping: settings.shipping,
      total,
      hasUnpriced,
    };
  },

  adminStatus: async (args) => {
    const count = db
      .query<{ n: number }, []>("SELECT COUNT(*) AS n FROM admin_users")
      .get();
    return {
      setupNeeded: (count?.n ?? 0) === 0,
      username: await requireAdmin(str(args, "token", 200)),
    };
  },

  adminSetup: async (args) => {
    const username = str(args, "username", 40);
    const password = typeof args.password === "string" ? args.password : "";
    if (username.length < 3 || password.length < 6) {
      return {
        ok: false,
        token: null,
        username: null,
        error: "اسم المستخدم 3 حروف على الأقل وكلمة المرور 6 على الأقل.",
      };
    }
    const count = db
      .query<{ n: number }, []>("SELECT COUNT(*) AS n FROM admin_users")
      .get();
    if ((count?.n ?? 0) > 0) {
      return {
        ok: false,
        token: null,
        username: null,
        error: "حساب الأدمن موجود بالفعل — سجّل الدخول",
      };
    }
    const salt = randomHex(16);
    db.prepare(
      "INSERT INTO admin_users (username, password_hash, salt, created_at) VALUES (?, ?, ?, ?)",
    ).run(username, await hashPassword(password, salt), salt, Date.now());
    return {
      ok: true,
      token: await createSession(username),
      username,
      error: null,
    };
  },

  adminLogin: async (args) => {
    const username = str(args, "username", 40);
    const password = typeof args.password === "string" ? args.password : "";
    const user = db
      .query<{ username: string; password_hash: string; salt: string }, [string]>(
        "SELECT username, password_hash, salt FROM admin_users WHERE username = ?",
      )
      .get(username);
    const invalid = {
      ok: false,
      token: null,
      username: null,
      error: "اسم المستخدم أو كلمة المرور غير صحيحة",
    };
    if (!user) return invalid;
    if ((await hashPassword(password, user.salt)) !== user.password_hash) {
      return invalid;
    }
    return {
      ok: true,
      token: await createSession(user.username),
      username: user.username,
      error: null,
    };
  },

  adminLogout: async (args) => {
    db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").run(
      await sha256Hex(str(args, "token", 200)),
    );
    return { ok: true };
  },

  adminData: async (args) => {
    const username = await requireAdmin(str(args, "token", 200));
    if (!username) {
      return {
        ok: false,
        username: null,
        products: [],
        orders: [],
        settings: loadSettings(),
      };
    }
    interface OrderRow {
      id: number;
      customer_name: string;
      phone: string;
      governorate: string;
      address: string;
      notes: string;
      items: string;
      subtotal: number | null;
      shipping: number;
      total: number | null;
      status: string;
      created_at: number;
    }
    const rows = db
      .query<OrderRow, []>("SELECT * FROM orders ORDER BY id DESC LIMIT 200")
      .all();
    return {
      ok: true,
      username,
      products: loadProducts(),
      orders: rows.map((o) => ({
        id: o.id,
        customerName: o.customer_name,
        phone: o.phone,
        governorate: o.governorate,
        address: o.address,
        notes: o.notes,
        items: (() => {
          try {
            const v: unknown = JSON.parse(o.items);
            return Array.isArray(v) ? v : [];
          } catch {
            return [];
          }
        })(),
        subtotal: o.subtotal,
        shipping: o.shipping,
        total: o.total,
        status: o.status,
        createdAt: new Date(o.created_at).toISOString(),
      })),
      settings: loadSettings(),
    };
  },

  adminSaveProduct: async (args) => {
    const username = await requireAdmin(str(args, "token", 200));
    if (!username) return { ok: false, id: null, error: SESSION_ERROR };
    const p =
      typeof args.product === "object" && args.product !== null
        ? (args.product as Args)
        : {};
    const name = str(p, "name", 200);
    const category = str(p, "category", 80);
    if (!name || !category) {
      return { ok: false, id: null, error: "اكتب اسم المنتج والتصنيف." };
    }
    const features = Array.isArray(p.features)
      ? p.features
          .filter((f): f is string => typeof f === "string")
          .map((f) => f.trim().slice(0, 200))
          .filter(Boolean)
          .slice(0, 10)
      : [];
    const values = [
      name,
      str(p, "nameEn", 200),
      category,
      str(p, "imageKey", 80),
      intOrNull(p.price),
      intOrNull(p.oldPrice),
      str(p, "badge", 40),
      p.inStock === false ? 0 : 1,
      str(p, "description", 1000),
      JSON.stringify(features),
    ] as const;
    const id = typeof args.id === "number" ? args.id : null;
    if (id === null) {
      const inserted = db
        .prepare(
          `INSERT INTO products
             (name, name_en, category, image_key, price, old_price, badge,
              in_stock, description, features, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                   (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM products), ?)
           RETURNING id`,
        )
        .get(...values, Date.now()) as { id: number } | null;
      return { ok: true, id: inserted?.id ?? null, error: null };
    }
    db.prepare(
      `UPDATE products SET name = ?, name_en = ?, category = ?, image_key = ?,
         price = ?, old_price = ?, badge = ?, in_stock = ?, description = ?,
         features = ?
       WHERE id = ?`,
    ).run(...values, id);
    return { ok: true, id, error: null };
  },

  adminDeleteProduct: async (args) => {
    const username = await requireAdmin(str(args, "token", 200));
    if (!username) return { ok: false, error: SESSION_ERROR };
    if (typeof args.id === "number") {
      db.prepare("DELETE FROM products WHERE id = ?").run(args.id);
    }
    return { ok: true, error: null };
  },

  adminUpdateOrderStatus: async (args) => {
    const username = await requireAdmin(str(args, "token", 200));
    if (!username) return { ok: false, error: SESSION_ERROR };
    const allowed = ["new", "confirmed", "shipped", "delivered", "cancelled"];
    if (
      typeof args.id === "number" &&
      typeof args.status === "string" &&
      allowed.includes(args.status)
    ) {
      db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(
        args.status,
        args.id,
      );
    }
    return { ok: true, error: null };
  },

  adminSaveSettings: async (args) => {
    const username = await requireAdmin(str(args, "token", 200));
    if (!username) return { ok: false, error: SESSION_ERROR };
    const whatsapp = str(args, "whatsapp", 20).replace(/\D/g, "");
    const shipping =
      typeof args.shipping === "number" && Number.isFinite(args.shipping)
        ? Math.max(0, Math.min(10_000, Math.round(args.shipping)))
        : 0;
    const upsert = db.prepare(
      `INSERT INTO settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    );
    upsert.run("whatsapp", whatsapp);
    upsert.run("shipping", String(shipping));
    return { ok: true, error: null };
  },

  adminChangePassword: async (args) => {
    const username = await requireAdmin(str(args, "token", 200));
    if (!username) return { ok: false, error: SESSION_ERROR };
    const current =
      typeof args.currentPassword === "string" ? args.currentPassword : "";
    const next = typeof args.newPassword === "string" ? args.newPassword : "";
    if (next.length < 6) {
      return { ok: false, error: "كلمة المرور الجديدة لازم تكون 6 حروف على الأقل." };
    }
    const user = db
      .query<{ id: number; password_hash: string; salt: string }, [string]>(
        "SELECT id, password_hash, salt FROM admin_users WHERE username = ?",
      )
      .get(username);
    if (!user) return { ok: false, error: "المستخدم غير موجود" };
    if ((await hashPassword(current, user.salt)) !== user.password_hash) {
      return { ok: false, error: "كلمة المرور الحالية غير صحيحة" };
    }
    const salt = randomHex(16);
    db.prepare(
      "UPDATE admin_users SET salt = ?, password_hash = ? WHERE id = ?",
    ).run(salt, await hashPassword(next, salt), user.id);
    return { ok: true, error: null };
  },
};

// Basic login throttling per client IP (in-memory; resets on restart).
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
function loginThrottled(ip: string): boolean {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || entry.resetAt < now) {
    loginAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return false;
  }
  entry.count += 1;
  return entry.count > 30;
}

// --- HTTP ------------------------------------------------------------------

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

async function serveStatic(pathname: string): Promise<Response> {
  const relative = normalize(decodeURIComponent(pathname)).replace(
    /^(\.\.[/\\])+/,
    "",
  );
  const filePath = join(DIST_DIR, relative);
  if (!filePath.startsWith(DIST_DIR) || !existsSync(filePath)) {
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  }
  const ext = filePath.slice(filePath.lastIndexOf(".")).toLowerCase();
  const isAsset = pathname.startsWith("/assets/");
  return new Response(Bun.file(filePath), {
    headers: {
      ...SECURITY_HEADERS,
      "content-type": MIME[ext] ?? "application/octet-stream",
      "cache-control": isAsset
        ? "public, max-age=31536000, immutable"
        : "no-cache",
    },
  });
}

const server = Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  async fetch(req, srv) {
    const url = new URL(req.url);
    const { pathname } = url;

    if (pathname === "/health") {
      return json({ ok: true, products: loadProducts().length });
    }

    if (pathname === "/actions" || pathname === "/admin/actions") {
      if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
      let body: unknown;
      try {
        const text = await req.text();
        if (text.length > 1_000_000) return json({ error: "Request too large" }, 413);
        body = JSON.parse(text);
      } catch {
        return json({ error: "Invalid JSON" }, 400);
      }
      const { action, args } = (body ?? {}) as {
        action?: unknown;
        args?: unknown;
      };
      if (typeof action !== "string" || !(action in actions)) {
        return json({ error: "Unknown action" }, 404);
      }
      if (
        action === "adminLogin" &&
        loginThrottled(srv.requestIP(req)?.address ?? "unknown")
      ) {
        return json(
          { error: "محاولات دخول كتيرة — استنى شوية وجرّب تاني." },
          429,
        );
      }
      try {
        const handler = actions[action] as ActionHandler;
        const data = await handler(
          typeof args === "object" && args !== null ? (args as Args) : {},
        );
        return json({ data });
      } catch (error) {
        return json(
          {
            error:
              error instanceof Error
                ? error.message
                : "حصلت مشكلة — جرّب تاني.",
          },
          400,
        );
      }
    }

    // SPA surfaces: public store at "/", admin at "/admin".
    if (
      pathname === "/" ||
      pathname === "/admin" ||
      pathname === "/admin/" ||
      pathname === "/store"
    ) {
      return serveStatic("/index.html");
    }

    if (req.method === "GET" || req.method === "HEAD") {
      return serveStatic(pathname);
    }
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  },
});

console.log(
  `Trendology standalone listening on http://0.0.0.0:${server.port} ` +
    `(db: ${DATABASE_PATH}, products: ${loadProducts().length})`,
);

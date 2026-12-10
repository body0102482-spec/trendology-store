import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
Banknote,
Check,
ChevronLeft,
Camera,
Eye,
KeyRound,
LayoutDashboard,
Lock,
LogOut,
MessageCircle,
Minus,
Package,
Phone,
Plus,
Search,
Settings as SettingsIcon,
ShoppingBag,
Trash2,
Truck,
X,
} from "lucide-react";

import acFoam from "./assets/ac-foam.jpg";
import babyFloat from "./assets/baby-float.jpg";
import blanket from "./assets/blanket.jpg";
import blender from "./assets/blender.jpg";
import grill from "./assets/grill.jpg";
import hairRemoval from "./assets/hair-removal.jpg";
import lunchbox from "./assets/lunchbox.jpg";
import massager from "./assets/massager.jpg";
import mosquito from "./assets/mosquito.jpg";
import nailPen from "./assets/nail-pen.jpg";
import phoneHolder from "./assets/phone-holder.jpg";
import radio from "./assets/radio.jpg";
import sandwich from "./assets/sandwich.jpg";

const FIELDS = actionFields<typeof Actions>();

const IMAGES: Record<string, string> = {
  "ac-foam": acFoam,
  "baby-float": babyFloat,
  blanket,
  blender,
  grill,
  "hair-removal": hairRemoval,
  lunchbox,
  massager,
  mosquito,
  "nail-pen": nailPen,
  "phone-holder": phoneHolder,
  radio,
  sandwich,
};
const IMAGE_KEYS = Object.keys(IMAGES);

type StoreData = ApiResponse<typeof api, "getStore">;
type Product = StoreData["products"][number];
type AdminData = ApiResponse<typeof api, "adminData">;
type Order = AdminData["orders"][number];

const TOKEN_KEY = "trendology-admin-token";
const CART_KEY = "trendology-cart";

// localStorage can throw (SecurityError) inside restricted iframe/webview
// contexts; an unguarded read during render would blank the whole page.
// These helpers fall back to in-memory storage so the store and the admin
// session keep working for the current visit either way.
const memoryStore = new Map<string, string>();
function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key) ?? memoryStore.get(key) ?? null;
  } catch {
    try {
      return sessionStorage.getItem(key) ?? memoryStore.get(key) ?? null;
    } catch {
      return memoryStore.get(key) ?? null;
    }
  }
}
function storageSet(key: string, value: string): void {
  memoryStore.set(key, value);
  try {
    localStorage.setItem(key, value);
  } catch {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // in-memory copy above still serves this session
    }
  }
}
function storageRemove(key: string): void {
  memoryStore.delete(key);
  try {
    localStorage.removeItem(key);
  } catch {
    // already removed from the in-memory copy
  }
  try {
    sessionStorage.removeItem(key);
  } catch {
    // already removed from the in-memory copy
  }
}

function money(n: number): string {
  return `${n.toLocaleString("en-US")} جنيه`;
}

function waLink(whatsapp: string, text: string): string {
  return `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;
}

const PHONE_ERROR = "من فضلك اكتب رقم موبايل صحيح";

// Egyptian mobile: 11 digits starting 010/011/012/015. Accepts Arabic-Indic
// digits (٠١٢٣… and ۰۱۲۳…), spaces/dashes, and the +20 / 0020 country
// prefixes; returns the normalized 01xxxxxxxxx form, or null if invalid.
// The server re-checks with the same rule before saving any order.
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

function badgeColor(badge: string): string {
  if (badge.includes("ترند")) return "bg-[#c8102e] text-white";
  if (badge.includes("جديد") || badge.includes("الأحدث")) return "bg-[#5c6142] text-white";
  return "bg-[#d99a16] text-[#141414]";
}

// One unified app (owner-approved 2026-12-10): the store and its admin
// dashboard live together on the same server and the same real data.
// Inside Muse the app opens directly on the admin, with the storefront
// previewed from the dashboard ("معاينة المتجر" tab). On the owner's
// Hostinger VPS (Dokploy deployment, see deploy/README.md) the same build
// serves customers at "/" and the admin at "/admin" — the storefront
// itself still carries no link, button, or mention of the admin.
//
// Navigation between login and dashboard is plain React state, never the
// URL hash: the owner created his admin account and logged in successfully
// several times (sessions exist server-side) but never reached the
// dashboard — the hash change to "#/admin" did not survive inside the
// host webview, so he bounced back to the login screen. The session token
// is likewise held in state and passed straight to the dashboard, so the
// transition depends on neither the URL nor web storage persisting. The
// URL is read once, only to pick the opening surface (store vs admin).
function initialSurface(): "store" | "admin" {
  try {
    const { pathname, hash, search } = window.location;
    const entry = new URLSearchParams(search).get("entry");
    if (entry === "admin" || hash.startsWith("#/admin") || hash.startsWith("#/login")) {
      return "admin";
    }
    if (entry === "store" || hash.startsWith("#/store")) return "store";
    const segments = pathname.split("/").filter(Boolean);
    if (segments.includes("admin")) return "admin";
    // Standalone VPS deployment: the domain root is the public store.
    // Inside Muse the path is /spaces/v2/<slug>/…, which keeps the
    // owner-approved behaviour of opening straight on the admin.
    if (segments.length === 0 || segments[segments.length - 1] === "store") {
      return "store";
    }
    return "admin";
  } catch {
    return "admin";
  }
}

export function App() {
  const [surface] = useState<"store" | "admin">(initialSurface);
  const [token, setToken] = useState<string>(() => storageGet(TOKEN_KEY) ?? "");
  const [view, setView] = useState<"login" | "admin">(() =>
    storageGet(TOKEN_KEY) ? "admin" : "login",
  );
  useEffect(() => {
    document.title =
      surface === "store"
        ? "Trendology — ترينداتك في مكان واحد"
        : "Trendology — لوحة التحكم والمتجر";
  }, [surface]);

  const handleLogin = (newToken: string) => {
    storageSet(TOKEN_KEY, newToken);
    setToken(newToken);
    setView("admin");
  };
  const handleLogout = () => {
    storageRemove(TOKEN_KEY);
    setToken("");
    setView("login");
  };

  return (
    <div dir="rtl" lang="ar" className="min-h-screen bg-white text-[#141414]">
      {surface === "store" ? (
        <StorePage />
      ) : view === "admin" && token ? (
        <AdminPage token={token} onLogout={handleLogout} />
      ) : (
        <AdminLoginPage token={token} onLogin={handleLogin} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Store front — Shein-style: black promo bar, white header, category tabs,
// editorial hero, category circles, dense 2-column product grid, red prices.
// ---------------------------------------------------------------------------

type Cart = Record<number, number>;

function loadCart(): Cart {
  try {
    const raw = storageGet(CART_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const cart: Cart = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && v > 0) cart[Number(k)] = v;
    }
    return cart;
  } catch {
    return {};
  }
}

function StorePage({ embedded = false }: { embedded?: boolean }) {
  const store = useQuery({ queryKey: ["store"], queryFn: () => api.getStore({}) });
  const [category, setCategory] = useState("الكل");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("featured");
  const [cart, setCart] = useState<Cart>(loadCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [detail, setDetail] = useState<Product | null>(null);
  const [toast, setToast] = useState("");

  useEffect(() => {
    storageSet(CART_KEY, JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const products = useMemo(() => store.data?.products ?? [], [store.data]);
  const settings = store.data?.settings ?? { whatsapp: "201036522714", shipping: 50, instagram: "trendology2026" };

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const p of products) if (!seen.includes(p.category)) seen.push(p.category);
    return seen;
  }, [products]);

  const visible = useMemo(() => {
    let list = products.filter(
      (p) =>
        (category === "الكل" || p.category === category) &&
        (query.trim() === "" ||
          p.name.includes(query.trim()) ||
          p.nameEn.toLowerCase().includes(query.trim().toLowerCase())),
    );
    if (sort === "price-asc") list = [...list].sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (sort === "price-desc") list = [...list].sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    if (sort === "name") list = [...list].sort((a, b) => a.name.localeCompare(b.name, "ar"));
    return list;
  }, [products, category, query, sort]);

  const cartCount = Object.values(cart).reduce((s, n) => s + n, 0);

  const addToCart = (p: Product, qty = 1) => {
    setCart((c) => ({ ...c, [p.id]: (c[p.id] ?? 0) + qty }));
    setToast(`اتضاف للسلة: ${p.name}`);
  };

  const heroPicks = ["blender", "massager", "blanket", "radio"]
    .map((k) => products.find((p) => p.imageKey === k))
    .filter((p): p is Product => Boolean(p));

  return (
    <div>
      {/* Sticky header block (static when previewed inside the dashboard,
          so the dashboard header stays reachable above the preview) */}
      <div className={embedded ? "relative z-30 bg-white" : "sticky top-0 z-40 bg-white"}>
        <div className="overflow-hidden bg-[#141414] pt-safe text-white">
          <div className="marquee-track flex w-max items-center gap-10 py-1.5 text-[11px] font-semibold tracking-wide whitespace-nowrap">
            {[0, 1].map((dup) => (
              <span key={dup} className="flex items-center gap-10" aria-hidden={dup === 1}>
                <span>الدفع عند الاستلام</span>
                <span className="text-[#d99a16]">✦</span>
                <span>شحن لكل محافظات مصر</span>
                <span className="text-[#d99a16]">✦</span>
                <span>اطلب واتساب 01036522714</span>
                <span className="text-[#d99a16]">✦</span>
                <span className="font-latin tracking-[0.2em]">TRENDOLOGY</span>
                <span className="text-[#d99a16]">✦</span>
                <span>ترينداتك في مكان واحد</span>
                <span className="text-[#d99a16]">✦</span>
              </span>
            ))}
          </div>
        </div>

        <header className="border-b border-[#e7e4dc]">
          <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-3 py-2.5 sm:px-5">
            <button
              type="button"
              aria-label="Trendology — الصفحة الرئيسية"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="font-latin text-[22px] font-black tracking-[0.14em] text-[#141414] sm:text-2xl"
            >
              TRENDOLOGY
            </button>
            <div className="relative ms-auto hidden w-full max-w-sm sm:block">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#6e6a61]" />
              <input
                aria-label="ابحث عن منتج"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="بتدور على إيه؟"
                className="w-full rounded-full border border-[#e7e4dc] bg-[#f5f4f0] py-2 pe-4 ps-9 text-sm outline-none focus:border-[#141414]"
              />
            </div>
            <a
              href={waLink(settings.whatsapp, "أهلًا Trendology، عندي استفسار عن منتج")}
              target="_blank"
              rel="noreferrer"
              aria-label="تواصل واتساب"
              className="ms-auto flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#f5f4f0] sm:ms-0"
            >
              <MessageCircle className="h-5 w-5" />
            </a>
            <button
              type="button"
              aria-label={`سلة التسوق، ${cartCount} منتج`}
              onClick={() => setCartOpen(true)}
              className="relative flex h-10 w-10 items-center justify-center rounded-full hover:bg-[#f5f4f0]"
            >
              <ShoppingBag className="h-5 w-5" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -left-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c8102e] px-1 text-[11px] font-bold text-white">
                  {cartCount}
                </span>
              )}
            </button>
          </div>
          <div className="px-3 pb-2.5 sm:hidden">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#6e6a61]" />
              <input
                aria-label="ابحث عن منتج"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="بتدور على إيه؟"
                className="w-full rounded-full border border-[#e7e4dc] bg-[#f5f4f0] py-2 pe-4 ps-9 text-sm outline-none focus:border-[#141414]"
              />
            </div>
          </div>
          <nav aria-label="تصنيفات المتجر" className="no-scrollbar flex gap-5 overflow-x-auto px-3 sm:justify-center sm:px-5">
            {["الكل", ...categories].map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`shrink-0 border-b-2 pb-2 text-sm whitespace-nowrap ${
                  category === c
                    ? "border-[#141414] font-bold text-[#141414]"
                    : "border-transparent text-[#6e6a61] hover:text-[#141414]"
                }`}
              >
                {c}
              </button>
            ))}
          </nav>
        </header>
      </div>

      <main className="mx-auto max-w-[1400px]">
        {/* Hero */}
        <section className="grid items-stretch gap-0 border-b border-[#e7e4dc] sm:grid-cols-2">
          <div className="flex flex-col justify-center px-5 py-8 sm:px-10 sm:py-14">
            <p className="font-latin text-[11px] font-bold tracking-[0.35em] text-[#c8102e]">NEW TRENDS · EGYPT</p>
            <h1 className="mt-3 text-4xl leading-[1.15] font-bold sm:text-5xl">
              ترينداتك
              <br />
              في مكان واحد
            </h1>
            <p className="mt-4 max-w-md text-[15px] leading-relaxed text-[#6e6a61]">
              منتجات ترند مختارة للبيت والمطبخ والعناية — اطلب أونلاين، وادفع عند الاستلام، والشحن لكل المحافظات.
            </p>
            <div className="mt-6 flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => document.getElementById("products")?.scrollIntoView({ behavior: "smooth" })}
                className="bg-[#141414] px-6 py-3 text-sm font-bold text-white hover:bg-[#c8102e]"
              >
                تسوّق دلوقتي
              </button>
              <a
                href={waLink(settings.whatsapp, "أهلًا Trendology، عاوز أطلب منتج")}
                target="_blank"
                rel="noreferrer"
                className="border border-[#141414] px-6 py-3 text-sm font-bold hover:bg-[#f5f4f0]"
              >
                اطلب واتساب
              </a>
            </div>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-2">
            {heroPicks.map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-label={`عرض ${p.name}`}
                onClick={() => setDetail(p)}
                className={`group relative overflow-hidden bg-[#f5f4f0] ${i > 1 ? "hidden sm:block" : ""}`}
              >
                <img
                  src={IMAGES[p.imageKey]}
                  alt={p.name}
                  className="aspect-square h-full w-full object-cover transition duration-500 group-hover:scale-105 sm:aspect-[4/3]"
                />
                {p.price !== null && (
                  <span className="absolute bottom-2 right-2 bg-[#c8102e] px-2 py-0.5 text-xs font-bold text-white">
                    {money(p.price)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </section>

        {/* Category circles */}
        <section aria-label="تسوّق حسب التصنيف" className="no-scrollbar flex gap-4 overflow-x-auto px-5 py-6 sm:justify-center">
          {categories.map((c) => {
            const first = products.find((p) => p.category === c);
            return (
              <button
                key={c}
                type="button"
                aria-label={`تصنيف ${c}`}
                onClick={() => {
                  setCategory(c);
                  document.getElementById("products")?.scrollIntoView({ behavior: "smooth" });
                }}
                className="flex w-[76px] shrink-0 flex-col items-center gap-2"
              >
                <span
                  className={`block h-[68px] w-[68px] overflow-hidden rounded-full border-2 ${
                    category === c ? "border-[#c8102e]" : "border-transparent"
                  } bg-[#f5f4f0]`}
                >
                  {first && IMAGES[first.imageKey] && (
                    <img src={IMAGES[first.imageKey]} alt="" className="h-full w-full object-cover" />
                  )}
                </span>
                <span className="text-center text-xs leading-tight font-medium">{c}</span>
              </button>
            );
          })}
        </section>

        {/* Trust strip */}
        <section className="grid grid-cols-3 divide-x divide-x-reverse divide-[#e7e4dc] border-y border-[#e7e4dc] bg-[#f5f4f0]">
          {[
            { icon: Banknote, title: "الدفع عند الاستلام", sub: "كاش لما يوصلك" },
            { icon: Truck, title: "شحن لكل المحافظات", sub: "لحد باب البيت" },
            { icon: MessageCircle, title: "طلب واتساب", sub: "رد سريع 01036522714" },
          ].map(({ icon: Icon, title, sub }) => (
            <div key={title} className="flex flex-col items-center gap-1 px-2 py-4 text-center">
              <Icon className="h-5 w-5 text-[#5c6142]" />
              <p className="text-[13px] font-bold">{title}</p>
              <p className="text-[11px] text-[#6e6a61]">{sub}</p>
            </div>
          ))}
        </section>

        {/* Products */}
        <section id="products" className="scroll-mt-36 px-3 pt-7 pb-4 sm:px-5">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <p className="font-latin text-[10px] font-bold tracking-[0.3em] text-[#6e6a61]">SHOP THE TREND</p>
              <h2 className="mt-1 text-2xl font-bold">{category === "الكل" ? "كل المنتجات" : category}</h2>
            </div>
            <label className="flex items-center gap-2 text-sm text-[#6e6a61]">
              <span className="hidden sm:inline">ترتيب</span>
              <select
                aria-label="ترتيب المنتجات"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="border border-[#e7e4dc] bg-white px-2 py-1.5 text-sm text-[#141414]"
              >
                <option value="featured">المميزة</option>
                <option value="price-asc">السعر: من الأقل</option>
                <option value="price-desc">السعر: من الأعلى</option>
                <option value="name">الاسم</option>
              </select>
            </label>
          </div>

          {store.isPending && <p className="py-16 text-center text-[#6e6a61]">بنحمّل المنتجات…</p>}
          {store.isError && (
            <div className="py-16 text-center">
              <p className="text-[#c8102e]">حصلت مشكلة في تحميل المتجر.</p>
              <button
                type="button"
                onClick={() => store.refetch()}
                className="mt-3 bg-[#141414] px-5 py-2.5 text-sm font-bold text-white"
              >
                حاول تاني
              </button>
            </div>
          )}
          {store.isSuccess && visible.length === 0 && (
            <p className="py-16 text-center text-[#6e6a61]">مفيش منتجات مطابقة لبحثك — جرّب كلمة تانية.</p>
          )}

          <div className="grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4 xl:grid-cols-5">
            {visible.map((p, i) => (
              <ProductCard
                key={p.id}
                product={p}
                index={i}
                whatsapp={settings.whatsapp}
                onAdd={() => addToCart(p)}
                onOpen={() => setDetail(p)}
              />
            ))}
          </div>
        </section>

        {/* Under-500 strip */}
        {products.some((p) => p.price !== null && p.price < 500) && category === "الكل" && !query && (
          <section className="mt-6 bg-[#141414] px-5 py-8 text-white sm:px-10">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="font-latin text-[10px] font-bold tracking-[0.3em] text-[#d99a16]">UNDER 500 EGP</p>
                <h2 className="mt-1 text-2xl font-bold">ترندات تحت 500 جنيه</h2>
              </div>
              <p className="text-sm text-white/70">أسعار خفيفة، والدفع عند الاستلام</p>
            </div>
            <div className="no-scrollbar mt-5 flex gap-3 overflow-x-auto pb-1">
              {products
                .filter((p) => p.price !== null && p.price < 500)
                .map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-label={`عرض ${p.name}`}
                    onClick={() => setDetail(p)}
                    className="w-36 shrink-0 bg-white text-right text-[#141414] sm:w-44"
                  >
                    <img src={IMAGES[p.imageKey]} alt={p.name} className="aspect-square w-full object-cover" />
                    <span className="block px-2.5 pt-2 text-xs leading-snug font-medium line-clamp-2">{p.name}</span>
                    <span className="block px-2.5 pb-2.5 text-sm font-bold text-[#c8102e]">
                      {p.price !== null ? money(p.price) : ""}
                    </span>
                  </button>
                ))}
            </div>
          </section>
        )}
      </main>

      <footer className="mt-10 border-t border-[#e7e4dc] bg-[#f5f4f0]">
        <div className="mx-auto grid max-w-[1400px] gap-8 px-5 py-10 sm:grid-cols-3">
          <div>
            <p className="font-latin text-xl font-black tracking-[0.14em]">TRENDOLOGY</p>
            <p className="mt-2 text-sm text-[#6e6a61]">ترينداتك في مكان واحد — منتجات ترند للبيت والعناية والمطبخ، بشحن لكل محافظات مصر والدفع عند الاستلام.</p>
          </div>
          <div>
            <p className="text-sm font-bold">تواصل معانا</p>
            <ul className="mt-3 space-y-2 text-sm text-[#6e6a61]">
              <li>
                <a href={waLink(settings.whatsapp, "أهلًا Trendology")} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-[#141414]">
                  <MessageCircle className="h-4 w-4" /> واتساب 01036522714
                </a>
              </li>
              <li>
                <a href="tel:+201036522714" className="flex items-center gap-2 hover:text-[#141414]">
                  <Phone className="h-4 w-4" /> <span dir="ltr">0103 652 2714</span>
                </a>
              </li>
              <li>
                <a href={`https://www.instagram.com/${settings.instagram}/`} target="_blank" rel="noreferrer" className="flex items-center gap-2 hover:text-[#141414]">
                  <Camera className="h-4 w-4" /> <span dir="ltr">@{settings.instagram}</span>
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="text-sm font-bold">التصنيفات</p>
            <ul className="mt-3 space-y-2 text-sm text-[#6e6a61]">
              {categories.map((c) => (
                <li key={c}>
                  <button type="button" onClick={() => setCategory(c)} className="hover:text-[#141414]">
                    {c}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
        <div className="border-t border-[#e7e4dc] px-5 py-4 pb-safe">
          <div className="mx-auto flex max-w-[1400px] items-center justify-between text-xs text-[#6e6a61]">
            <span>© Trendology — كل الحقوق محفوظة</span>
          </div>
        </div>
      </footer>

      {detail && (
        <ProductDetail
          product={detail}
          whatsapp={settings.whatsapp}
          onClose={() => setDetail(null)}
          onAdd={(qty) => {
            addToCart(detail, qty);
            setDetail(null);
            setCartOpen(true);
          }}
        />
      )}

      {cartOpen && (
        <CartDrawer
          cart={cart}
          products={products}
          settings={settings}
          onClose={() => setCartOpen(false)}
          onQty={(id, qty) =>
            setCart((c) => {
              const next = { ...c };
              if (qty <= 0) delete next[id];
              else next[id] = qty;
              return next;
            })
          }
          onClear={() => setCart({})}
        />
      )}

      {toast && (
        <div role="status" className="fixed right-1/2 bottom-6 z-[70] flex translate-x-1/2 items-center gap-2 bg-[#141414] px-4 py-2.5 text-sm font-medium text-white shadow-lg">
          <Check className="h-4 w-4 text-[#d99a16]" /> {toast}
        </div>
      )}
    </div>
  );
}

function ProductCard({
  product: p,
  index,
  whatsapp,
  onAdd,
  onOpen,
}: {
  product: Product;
  index: number;
  whatsapp: string;
  onAdd: () => void;
  onOpen: () => void;
}) {
  return (
    <article className="rise-in" style={{ animationDelay: `${Math.min(index, 10) * 40}ms` }}>
      <div className="group relative overflow-hidden bg-[#f5f4f0]">
        <button type="button" aria-label={`عرض تفاصيل ${p.name}`} onClick={onOpen} className="block w-full">
          {IMAGES[p.imageKey] ? (
            <img
              src={IMAGES[p.imageKey]}
              alt={p.name}
              loading="lazy"
              className="aspect-[3/4] w-full object-cover transition duration-500 group-hover:scale-105"
            />
          ) : (
            <span className="flex aspect-[3/4] w-full items-center justify-center text-[#6e6a61]">
              <Package className="h-10 w-10" />
            </span>
          )}
        </button>
        {p.badge && (
          <span className={`absolute top-2 right-2 px-2 py-0.5 text-[11px] font-bold ${badgeColor(p.badge)}`}>
            {p.badge}
          </span>
        )}
        {!p.inStock && (
          <span className="absolute inset-0 flex items-center justify-center bg-white/70 text-sm font-bold">
            نفدت الكمية
          </span>
        )}
      </div>
      <button type="button" onClick={onOpen} className="mt-2 block w-full text-right">
        <span className="block min-h-10 text-[13px] leading-snug font-medium line-clamp-2">{p.name}</span>
        {p.nameEn && (
          <span className="font-latin mt-0.5 block truncate text-[10px] tracking-[0.12em] text-[#6e6a61] uppercase">
            {p.nameEn}
          </span>
        )}
      </button>
      <div className="mt-1.5 flex items-center gap-2">
        {p.price !== null ? (
          <>
            <span className="text-[15px] font-bold text-[#c8102e]">{money(p.price)}</span>
            {p.oldPrice !== null && p.oldPrice > p.price && (
              <span className="text-xs text-[#6e6a61] line-through">{money(p.oldPrice)}</span>
            )}
          </>
        ) : (
          <span className="text-[13px] font-semibold text-[#5c6142]">السعر عند الطلب</span>
        )}
        <span className="ms-auto flex gap-1.5">
          <a
            href={waLink(whatsapp, `أهلًا Trendology، عاوز أطلب: ${p.name}${p.price !== null ? ` (${money(p.price)})` : ""}`)}
            target="_blank"
            rel="noreferrer"
            aria-label={`اطلب ${p.name} واتساب`}
            className="flex h-9 w-9 items-center justify-center border border-[#e7e4dc] text-[#5c6142] hover:border-[#5c6142]"
          >
            <MessageCircle className="h-4 w-4" />
          </a>
          <button
            type="button"
            aria-label={`أضف ${p.name} إلى السلة`}
            disabled={!p.inStock}
            onClick={onAdd}
            className="flex h-9 w-9 items-center justify-center bg-[#141414] text-white hover:bg-[#c8102e] disabled:opacity-40"
          >
            <Plus className="h-4 w-4" />
          </button>
        </span>
      </div>
    </article>
  );
}

function ProductDetail({
  product: p,
  whatsapp,
  onClose,
  onAdd,
}: {
  product: Product;
  whatsapp: string;
  onClose: () => void;
  onAdd: (qty: number) => void;
}) {
  const [qty, setQty] = useState(1);
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center" role="dialog" aria-modal="true" aria-label={p.name}>
      <button type="button" aria-label="إغلاق التفاصيل" onClick={onClose} className="absolute inset-0 cursor-default" />
      <div className="sheet-in relative max-h-[92vh] w-full max-w-3xl overflow-y-auto bg-white pb-safe sm:mx-4">
        <button
          type="button"
          aria-label="إغلاق"
          onClick={onClose}
          className="absolute top-3 left-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white shadow"
        >
          <X className="h-5 w-5" />
        </button>
        <div className="grid sm:grid-cols-2">
          <div className="relative bg-[#f5f4f0]">
            {IMAGES[p.imageKey] && <img src={IMAGES[p.imageKey]} alt={p.name} className="aspect-square w-full object-cover sm:h-full" />}
            {p.badge && (
              <span className={`absolute top-3 right-3 px-2.5 py-1 text-xs font-bold ${badgeColor(p.badge)}`}>{p.badge}</span>
            )}
          </div>
          <div className="p-5">
            <p className="text-xs font-semibold text-[#5c6142]">{p.category}</p>
            <h2 className="mt-1.5 text-xl leading-snug font-bold">{p.name}</h2>
            {p.nameEn && <p className="font-latin mt-1 text-[11px] tracking-[0.15em] text-[#6e6a61] uppercase">{p.nameEn}</p>}
            <div className="mt-3 flex items-baseline gap-2">
              {p.price !== null ? (
                <>
                  <span className="text-2xl font-bold text-[#c8102e]">{money(p.price)}</span>
                  {p.oldPrice !== null && p.oldPrice > p.price && (
                    <span className="text-sm text-[#6e6a61] line-through">{money(p.oldPrice)}</span>
                  )}
                </>
              ) : (
                <span className="text-lg font-bold text-[#5c6142]">السعر عند الطلب</span>
              )}
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[#3d3a33]">{p.description}</p>
            {p.features.length > 0 && (
              <ul className="mt-4 space-y-2">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#5c6142]" /> {f}
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-6 flex items-center gap-3">
              <span className="flex items-center border border-[#e7e4dc]">
                <button type="button" aria-label="تقليل الكمية" onClick={() => setQty(Math.max(1, qty - 1))} className="flex h-11 w-10 items-center justify-center">
                  <Minus className="h-4 w-4" />
                </button>
                <span aria-label={`الكمية ${qty}`} className="w-8 text-center font-bold">{qty}</span>
                <button type="button" aria-label="زيادة الكمية" onClick={() => setQty(Math.min(99, qty + 1))} className="flex h-11 w-10 items-center justify-center">
                  <Plus className="h-4 w-4" />
                </button>
              </span>
              <button
                type="button"
                disabled={!p.inStock}
                onClick={() => onAdd(qty)}
                className="flex-1 bg-[#141414] py-3 text-sm font-bold text-white hover:bg-[#c8102e] disabled:opacity-40"
              >
                {p.inStock ? "أضف إلى السلة" : "نفدت الكمية"}
              </button>
            </div>
            <a
              href={waLink(whatsapp, `أهلًا Trendology، عاوز أطلب: ${p.name} × ${qty}${p.price !== null ? ` (${money(p.price * qty)})` : ""}`)}
              target="_blank"
              rel="noreferrer"
              className="mt-2.5 flex items-center justify-center gap-2 border border-[#5c6142] py-3 text-sm font-bold text-[#5c6142] hover:bg-[#f5f4f0]"
            >
              <MessageCircle className="h-4 w-4" /> اطلب واتساب مباشرة
            </a>
            <p className="mt-4 flex items-center gap-4 text-xs text-[#6e6a61]">
              <span className="flex items-center gap-1"><Banknote className="h-4 w-4" /> الدفع عند الاستلام</span>
              <span className="flex items-center gap-1"><Truck className="h-4 w-4" /> شحن لكل المحافظات</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cart drawer + checkout (cash on delivery, order saved + WhatsApp handoff)
// ---------------------------------------------------------------------------

function CartDrawer({
  cart,
  products,
  settings,
  onClose,
  onQty,
  onClear,
}: {
  cart: Cart;
  products: Product[];
  settings: StoreData["settings"];
  onClose: () => void;
  onQty: (id: number, qty: number) => void;
  onClear: () => void;
}) {
  const [step, setStep] = useState<"cart" | "checkout" | "done">("cart");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [governorate, setGovernorate] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [placed, setPlaced] = useState<{ orderId: number; text: string } | null>(null);

  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ product: products.find((p) => p.id === Number(id)), qty }))
    .filter((l): l is { product: Product; qty: number } => Boolean(l.product));

  const hasUnpriced = lines.some((l) => l.product.price === null);
  const subtotal = lines.reduce((s, l) => s + (l.product.price ?? 0) * l.qty, 0);
  const total = subtotal + settings.shipping;

  const orderText = (orderId?: number, phoneOverride?: string) =>
    [
      orderId ? `طلب جديد من موقع Trendology — رقم الطلب #${orderId}` : "طلب جديد من موقع Trendology",
      "--------------------------",
      ...lines.map(
        (l) =>
          `• ${l.product.name} × ${l.qty} — ${l.product.price !== null ? money(l.product.price * l.qty) : "السعر عند الطلب"}`,
      ),
      "--------------------------",
      hasUnpriced ? "الإجمالي: يُحسب عند تأكيد الأسعار" : `المجموع: ${money(subtotal)} + شحن ${money(settings.shipping)} = ${money(total)}`,
      "الدفع عند الاستلام",
      name && `الاسم: ${name}`,
      (phoneOverride ?? phone) && `الموبايل: ${phoneOverride ?? phone}`,
      governorate && `المحافظة: ${governorate}`,
      address && `العنوان: ${address}`,
      notes && `ملاحظات: ${notes}`,
    ]
      .filter(Boolean)
      .join("\n");

  const place = useMutation({
    mutationFn: (normalizedPhone: string) =>
      api.placeOrder({
        customerName: name.trim(),
        phone: normalizedPhone,
        governorate: governorate.trim(),
        address: address.trim(),
        notes: notes.trim(),
        items: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
      }),
    onSuccess: (res, normalizedPhone) => {
      setPlaced({ orderId: res.orderId, text: orderText(res.orderId, normalizedPhone) });
      setStep("done");
      onClear();
    },
    onError: (err) => {
      if (err.message.includes(PHONE_ERROR)) setPhoneError(PHONE_ERROR);
      else setFormError("حصلت مشكلة في حفظ الطلب — جرّب تاني أو اطلب واتساب مباشرة.");
    },
  });

  const submitCheckout = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setFormError("اكتب الاسم من فضلك.");
    const normalizedPhone = normalizeEgyptianMobile(phone);
    if (!normalizedPhone) return setPhoneError(PHONE_ERROR);
    setPhoneError("");
    setFormError("");
    setPhone(normalizedPhone);
    place.mutate(normalizedPhone);
  };

  const inputCls =
    "w-full border border-[#e7e4dc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#141414]";

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="سلة التسوق">
      <button type="button" aria-label="إغلاق السلة" onClick={onClose} className="absolute inset-0 bg-black/50" />
      <aside className="drawer-in absolute top-0 left-0 flex h-full w-full max-w-md flex-col bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#e7e4dc] px-5 py-4 pt-safe">
          <h2 className="flex items-center gap-2 text-lg font-bold">
            <ShoppingBag className="h-5 w-5" />
            {step === "done" ? "تم استلام طلبك" : step === "checkout" ? "بيانات التوصيل" : `سلة التسوق (${lines.length})`}
          </h2>
          <button type="button" aria-label="إغلاق" onClick={onClose} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-[#f5f4f0]">
            <X className="h-5 w-5" />
          </button>
        </div>

        {step === "done" && placed ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#5c6142] text-white">
              <Check className="h-8 w-8" />
            </span>
            <h3 className="mt-4 text-xl font-bold">شكرًا! طلبك رقم #{placed.orderId}</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#6e6a61]">
              هنكلمك للتأكيد، والدفع عند الاستلام. ابعت الطلب واتساب عشان يوصلك أسرع:
            </p>
            <a
              href={waLink(settings.whatsapp, placed.text)}
              target="_blank"
              rel="noreferrer"
              className="mt-5 flex w-full items-center justify-center gap-2 bg-[#5c6142] py-3.5 text-sm font-bold text-white"
            >
              <MessageCircle className="h-5 w-5" /> إرسال الطلب واتساب
            </a>
            <button type="button" onClick={onClose} className="mt-3 w-full border border-[#141414] py-3.5 text-sm font-bold">
              كمّل تسوق
            </button>
          </div>
        ) : lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
            <ShoppingBag className="h-12 w-12 text-[#e7e4dc]" />
            <p className="mt-4 font-bold">سلتك فاضية</p>
            <p className="mt-1 text-sm text-[#6e6a61]">ضيف منتجات ترند وارجع هنا لإتمام الطلب.</p>
            <button type="button" onClick={onClose} className="mt-5 bg-[#141414] px-6 py-3 text-sm font-bold text-white">
              تصفح المنتجات
            </button>
          </div>
        ) : step === "cart" ? (
          <>
            <ul className="flex-1 divide-y divide-[#e7e4dc] overflow-y-auto px-5">
              {lines.map(({ product: p, qty }) => (
                <li key={p.id} className="flex gap-3 py-4">
                  {IMAGES[p.imageKey] && (
                    <img src={IMAGES[p.imageKey]} alt={p.name} className="h-20 w-16 shrink-0 object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm leading-snug font-medium line-clamp-2">{p.name}</p>
                    <p className="mt-1 text-sm font-bold text-[#c8102e]">
                      {p.price !== null ? money(p.price * qty) : "السعر عند الطلب"}
                    </p>
                    <div className="mt-2 flex items-center gap-3">
                      <span className="flex items-center border border-[#e7e4dc]">
                        <button type="button" aria-label={`تقليل كمية ${p.name}`} onClick={() => onQty(p.id, qty - 1)} className="flex h-8 w-8 items-center justify-center">
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-bold">{qty}</span>
                        <button type="button" aria-label={`زيادة كمية ${p.name}`} onClick={() => onQty(p.id, Math.min(99, qty + 1))} className="flex h-8 w-8 items-center justify-center">
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </span>
                      <button type="button" aria-label={`حذف ${p.name} من السلة`} onClick={() => onQty(p.id, 0)} className="flex items-center gap-1 text-xs text-[#6e6a61] hover:text-[#c8102e]">
                        <Trash2 className="h-3.5 w-3.5" /> حذف
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-[#e7e4dc] px-5 py-4 pb-safe">
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#6e6a61]">المجموع الفرعي</dt>
                  <dd className="font-semibold">{hasUnpriced ? "يُحسب عند التأكيد" : money(subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#6e6a61]">الشحن</dt>
                  <dd className="font-semibold">{money(settings.shipping)}</dd>
                </div>
                <div className="flex justify-between border-t border-dashed border-[#e7e4dc] pt-2 text-base font-bold">
                  <dt>الإجمالي عند الاستلام</dt>
                  <dd className="text-[#c8102e]">{hasUnpriced ? "—" : money(total)}</dd>
                </div>
              </dl>
              {hasUnpriced && (
                <p className="mt-2 text-xs text-[#5c6142]">في منتجات سعرها عند الطلب — هنأكدلك السعر قبل الشحن.</p>
              )}
              <button type="button" onClick={() => setStep("checkout")} className="mt-4 w-full bg-[#141414] py-3.5 text-sm font-bold text-white hover:bg-[#c8102e]">
                إتمام الطلب — الدفع عند الاستلام
              </button>
              <a
                href={waLink(settings.whatsapp, orderText())}
                target="_blank"
                rel="noreferrer"
                className="mt-2 flex w-full items-center justify-center gap-2 border border-[#5c6142] py-3 text-sm font-bold text-[#5c6142]"
              >
                <MessageCircle className="h-4 w-4" /> أو اطلب واتساب مباشرة
              </a>
            </div>
          </>
        ) : (
          <form onSubmit={submitCheckout} className="flex flex-1 flex-col overflow-y-auto px-5 py-4">
            <div className="space-y-3">
              <div>
                <label htmlFor="co-name" className="mb-1 block text-sm font-semibold">الاسم بالكامل</label>
                <input id="co-name" {...FIELDS.placeOrder.customerName} aria-label="الاسم بالكامل" value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: أحمد محمد" className={inputCls} />
              </div>
              <div>
                <label htmlFor="co-phone" className="mb-1 block text-sm font-semibold">رقم الموبايل (واتساب)</label>
                <input id="co-phone" {...FIELDS.placeOrder.phone} aria-label="رقم الموبايل" aria-invalid={phoneError ? true : undefined} aria-describedby={phoneError ? "co-phone-error" : undefined} value={phone} onChange={(e) => { setPhone(e.target.value); if (phoneError) setPhoneError(""); }} onBlur={() => { if (phone.trim() && !normalizeEgyptianMobile(phone)) setPhoneError(PHONE_ERROR); }} placeholder="01xxxxxxxxx" inputMode="tel" autoComplete="tel" dir="ltr" className={`${inputCls} text-left`} />
                {phoneError && <p id="co-phone-error" role="alert" className="mt-1.5 text-sm font-medium text-[#c8102e]">{phoneError}</p>}
              </div>
              <div>
                <label htmlFor="co-gov" className="mb-1 block text-sm font-semibold">المحافظة</label>
                <input id="co-gov" {...FIELDS.placeOrder.governorate} aria-label="المحافظة" value={governorate} onChange={(e) => setGovernorate(e.target.value)} placeholder="مثال: القاهرة" className={inputCls} />
              </div>
              <div>
                <label htmlFor="co-address" className="mb-1 block text-sm font-semibold">العنوان بالتفصيل</label>
                <input id="co-address" {...FIELDS.placeOrder.address} aria-label="العنوان بالتفصيل" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="الشارع، العمارة، علامة مميزة" className={inputCls} />
              </div>
              <div>
                <label htmlFor="co-notes" className="mb-1 block text-sm font-semibold">ملاحظات (اختياري)</label>
                <textarea id="co-notes" {...FIELDS.placeOrder.notes} aria-label="ملاحظات" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={inputCls} />
              </div>
            </div>
            {formError && <p role="alert" className="mt-3 text-sm font-medium text-[#c8102e]">{formError}</p>}
            <div className="mt-auto pt-5 pb-safe">
              <p className="mb-3 flex justify-between text-sm">
                <span className="text-[#6e6a61]">الإجمالي عند الاستلام (شامل الشحن)</span>
                <span className="font-bold text-[#c8102e]">{hasUnpriced ? "يُحسب عند التأكيد" : money(total)}</span>
              </p>
              <button type="submit" disabled={place.isPending} className="w-full bg-[#c8102e] py-3.5 text-sm font-bold text-white disabled:opacity-50">
                {place.isPending ? "جاري تأكيد الطلب…" : "تأكيد الطلب"}
              </button>
              <button type="button" onClick={() => setStep("cart")} className="mt-2 flex w-full items-center justify-center gap-1 py-2.5 text-sm font-medium text-[#6e6a61]">
                رجوع للسلة <ChevronLeft className="h-4 w-4 rotate-180" />
              </button>
            </div>
          </form>
        )}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Admin — the app's opening screen. Server-side username/password; first
// visit the owner creates the admin account (no default credential ships).
// The dashboard manages the store's real products/orders/settings and
// previews the storefront in its "معاينة المتجر" tab; the storefront
// itself carries no link, button, or mention of the admin.
// ---------------------------------------------------------------------------

function AdminLoginPage({
  token,
  onLogin,
}: {
  token: string;
  onLogin: (token: string) => void;
}) {
  const status = useQuery({
    queryKey: ["admin-status", token],
    queryFn: () => api.adminStatus({ token }),
  });
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");

  const setupNeeded = status.data?.setupNeeded ?? false;

  useEffect(() => {
    if (status.data?.username && token) onLogin(token);
  }, [status.data, token, onLogin]);

  const auth = useMutation({
    mutationFn: async () =>
      setupNeeded
        ? await api.adminSetup({ username: username.trim(), password })
        : await api.adminLogin({ username: username.trim(), password }),
    onSuccess: (res) => {
      if (res.ok && res.token) {
        onLogin(res.token);
      } else {
        setError(res.error ?? "حصلت مشكلة — جرّب تاني.");
      }
    },
    onError: () => setError("حصلت مشكلة في الاتصال — جرّب تاني."),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return setError("اكتب اسم المستخدم.");
    if (password.length < (setupNeeded ? 6 : 1))
      return setError(setupNeeded ? "كلمة المرور لازم تكون 6 حروف على الأقل." : "اكتب كلمة المرور.");
    if (setupNeeded && password !== confirm) return setError("كلمتا المرور مش متطابقتين.");
    setError("");
    auth.mutate();
  };

  const inputCls =
    "w-full border border-[#e7e4dc] bg-white px-3 py-3 text-sm outline-none focus:border-[#141414]";

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f4f0]">
      <div className="bg-[#141414] px-5 py-3 pt-safe text-white">
        <span className="font-latin text-lg font-black tracking-[0.14em]">TRENDOLOGY</span>
        <span className="ms-3 text-xs text-white/60">لوحة التحكم</span>
      </div>
      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <form onSubmit={submit} className="w-full max-w-sm border border-[#e7e4dc] bg-white p-6 shadow-sm">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#141414] text-white">
            <Lock className="h-5 w-5" />
          </span>
          <h1 className="mt-4 text-xl font-bold">
            {status.isPending ? "جاري التحقق…" : setupNeeded ? "إنشاء حساب الأدمن" : "دخول الإدارة"}
          </h1>
          <div className="mt-5 space-y-3">
            <div>
              <label htmlFor="admin-username" className="mb-1 block text-sm font-semibold">اسم المستخدم</label>
              <input
                id="admin-username"
                {...FIELDS.adminSetup.username}
                aria-label="اسم المستخدم"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="مثال: admin"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="admin-password" className="mb-1 block text-sm font-semibold">كلمة المرور</label>
              <input
                id="admin-password"
                {...FIELDS.adminSetup.password}
                aria-label="كلمة المرور"
                type="password"
                autoComplete={setupNeeded ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className={inputCls}
              />
            </div>
            {setupNeeded && (
              <div>
                <label htmlFor="admin-confirm" className="mb-1 block text-sm font-semibold">تأكيد كلمة المرور</label>
                <input
                  id="admin-confirm"
                  aria-label="تأكيد كلمة المرور"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="••••••••"
                  className={inputCls}
                />
              </div>
            )}
          </div>
          {status.isError && (
            <div className="mt-3 flex items-center justify-between gap-3 border border-[#c8102e] px-3 py-2.5">
              <p role="alert" className="text-sm font-medium text-[#c8102e]">تعذّر التحقق من حالة الحساب.</p>
              <button
                type="button"
                onClick={() => status.refetch()}
                className="shrink-0 bg-[#141414] px-3 py-1.5 text-xs font-bold text-white"
              >
                حاول تاني
              </button>
            </div>
          )}
          {error && <p role="alert" className="mt-3 text-sm font-medium text-[#c8102e]">{error}</p>}
          <button
            type="submit"
            disabled={auth.isPending || status.isPending || status.isError}
            className="mt-5 w-full bg-[#141414] py-3.5 text-sm font-bold text-white hover:bg-[#c8102e] disabled:opacity-50"
          >
            {auth.isPending ? "جاري التحقق…" : setupNeeded ? "إنشاء الحساب والدخول" : "تسجيل الدخول"}
          </button>
        </form>
      </main>
    </div>
  );
}

const ORDER_STATUS: Record<Order["status"], { label: string; cls: string }> = {
  new: { label: "جديد", cls: "bg-[#d99a16] text-[#141414]" },
  confirmed: { label: "تم التأكيد", cls: "bg-[#5c6142] text-white" },
  shipped: { label: "تم الشحن", cls: "bg-[#141414] text-white" },
  delivered: { label: "تم التسليم", cls: "bg-[#e7e4dc] text-[#141414]" },
  cancelled: { label: "ملغي", cls: "bg-[#c8102e] text-white" },
};

function AdminPage({ token, onLogout }: { token: string; onLogout: () => void }) {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<"products" | "orders" | "settings" | "preview">("products");
  const [notice, setNotice] = useState("");

  const data = useQuery({
    queryKey: ["admin-data", token],
    queryFn: () => api.adminData({ token }),
    enabled: token !== "",
  });

  useEffect(() => {
    if (token === "" || (data.isSuccess && !data.data.ok)) {
      onLogout();
    }
  }, [token, data.isSuccess, data.data, onLogout]);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-data"] });
    queryClient.invalidateQueries({ queryKey: ["store"] });
  };

  const logout = useMutation({
    mutationFn: () => api.adminLogout({ token }),
    onSettled: () => {
      onLogout();
    },
  });

  if (!data.data?.ok) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#f5f4f0] px-4 text-center">
        {data.isError ? (
          <>
            <p role="alert" className="font-medium text-[#c8102e]">
              تعذّر تحميل لوحة التحكم — اتأكد من الاتصال وجرّب تاني.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => data.refetch()}
                className="bg-[#141414] px-5 py-2.5 text-sm font-bold text-white"
              >
                حاول تاني
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="border border-[#141414] px-5 py-2.5 text-sm font-bold"
              >
                رجوع لتسجيل الدخول
              </button>
            </div>
          </>
        ) : (
          <p className="text-[#6e6a61]">جاري تحميل لوحة التحكم…</p>
        )}
      </div>
    );
  }

  const { products, orders, settings, username } = data.data;
  const unpriced = products.filter((p) => p.price === null).length;
  const newOrders = orders.filter((o) => o.status === "new").length;
  const revenue = orders
    .filter((o) => o.status !== "cancelled" && o.total !== null)
    .reduce((s, o) => s + (o.total ?? 0), 0);

  return (
    <div className="min-h-screen bg-[#f5f4f0]">
      <header className="sticky top-0 z-40 bg-[#141414] text-white">
        <div className="mx-auto flex max-w-[1200px] items-center gap-3 px-4 py-3 pt-safe sm:px-6">
          <span className="font-latin text-lg font-black tracking-[0.14em]">TRENDOLOGY</span>
          <span className="hidden text-xs text-white/60 sm:inline">لوحة التحكم — {username}</span>
          <span className="ms-auto flex items-center gap-2">
            <button
              type="button"
              onClick={() => logout.mutate()}
              className="flex items-center gap-1.5 bg-[#c8102e] px-3.5 py-2 text-sm font-bold"
            >
              <LogOut className="h-4 w-4" /> خروج
            </button>
          </span>
        </div>
        <nav aria-label="أقسام لوحة التحكم" className="no-scrollbar mx-auto flex max-w-[1200px] gap-0.5 overflow-x-auto px-2 sm:gap-1 sm:px-6">
          {(
            [
              { key: "products", label: "المنتجات", icon: Package },
              { key: "orders", label: `الطلبات${newOrders ? ` (${newOrders} جديد)` : ""}`, icon: LayoutDashboard },
              { key: "preview", label: "معاينة المتجر", icon: Eye },
              { key: "settings", label: "الإعدادات", icon: SettingsIcon },
            ] as const
          ).map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
              className={`flex shrink-0 items-center gap-1 border-b-2 px-2 py-2.5 text-[13px] font-semibold whitespace-nowrap sm:gap-1.5 sm:px-3 sm:text-sm ${
                tab === key ? "border-[#d99a16] text-white" : "border-transparent text-white/60 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1200px] px-4 py-6 pb-safe sm:px-6">
        {tab !== "preview" && (
        <section aria-label="ملخص المتجر" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "منتج في الكتالوج", value: String(products.length) },
            { label: "منتج من غير سعر", value: String(unpriced) },
            { label: "طلب جديد", value: String(newOrders) },
            { label: "إجمالي الطلبات (جنيه)", value: revenue.toLocaleString("en-US") },
          ].map((s) => (
            <div key={s.label} className="border border-[#e7e4dc] bg-white px-4 py-4">
              <p className="text-2xl font-bold">{s.value}</p>
              <p className="mt-0.5 text-xs text-[#6e6a61]">{s.label}</p>
            </div>
          ))}
        </section>
        )}

        {notice && (
          <p role="status" className="mt-4 flex items-center gap-2 border border-[#5c6142] bg-white px-4 py-3 text-sm font-medium text-[#5c6142]">
            <Check className="h-4 w-4" /> {notice}
          </p>
        )}

        {tab === "products" && (
          <AdminProducts token={token} products={products} onChanged={(msg) => { invalidate(); setNotice(msg); }} />
        )}
        {tab === "orders" && (
          <AdminOrders token={token} orders={orders} onChanged={(msg) => { invalidate(); setNotice(msg); }} />
        )}
        {tab === "settings" && (
          <AdminSettings token={token} settings={settings} onChanged={(msg) => { invalidate(); setNotice(msg); }} />
        )}
        {tab === "preview" && (
          <section aria-label="معاينة المتجر">
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <div>
                <h2 className="text-xl font-bold">معاينة المتجر</h2>
                <p className="mt-0.5 text-sm text-[#6e6a61]">
                  ده شكل المتجر بنفس المنتجات والأسعار الحقيقية — أي تعديل في اللوحة يظهر هنا فورًا.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTab("products")}
                className="ms-auto bg-[#141414] px-4 py-2.5 text-sm font-bold text-white"
              >
                رجوع للمنتجات
              </button>
            </div>
            <div className="overflow-hidden border border-[#e7e4dc] bg-white">
              <StorePage embedded />
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

function AdminProducts({
  token,
  products,
  onChanged,
}: {
  token: string;
  products: Product[];
  onChanged: (msg: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="mt-6">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-xl font-bold">المنتجات والأسعار</h2>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="flex items-center gap-1.5 bg-[#141414] px-4 py-2.5 text-sm font-bold text-white"
        >
          <Plus className="h-4 w-4" /> منتج جديد
        </button>
      </div>
      {adding && (
        <ProductEditor
          token={token}
          product={null}
          onDone={(msg) => {
            setAdding(false);
            onChanged(msg);
          }}
        />
      )}
      <div className="space-y-3">
        {products.map((p) => (
          <ProductEditor key={`${p.id}-${p.price ?? "x"}-${p.name}`} token={token} product={p} onDone={onChanged} />
        ))}
      </div>
      {products.length === 0 && <p className="py-10 text-center text-[#6e6a61]">مفيش منتجات لسه — ضيف أول منتج.</p>}
    </section>
  );
}

function ProductEditor({
  token,
  product,
  onDone,
}: {
  token: string;
  product: Product | null;
  onDone: (msg: string) => void;
}) {
  const [open, setOpen] = useState(product === null);
  const [name, setName] = useState(product?.name ?? "");
  const [nameEn, setNameEn] = useState(product?.nameEn ?? "");
  const [category, setCategory] = useState(product?.category ?? "المنزل");
  const [imageKey, setImageKey] = useState(product?.imageKey ?? "blender");
  const [price, setPrice] = useState(product?.price !== null && product?.price !== undefined ? String(product.price) : "");
  const [oldPrice, setOldPrice] = useState(product?.oldPrice !== null && product?.oldPrice !== undefined ? String(product.oldPrice) : "");
  const [badge, setBadge] = useState(product?.badge ?? "");
  const [inStock, setInStock] = useState(product?.inStock ?? true);
  const [description, setDescription] = useState(product?.description ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveProduct({
        token,
        id: product?.id ?? null,
        product: {
          name: name.trim(),
          nameEn: nameEn.trim(),
          category: category.trim(),
          imageKey,
          price: price.trim() === "" ? null : Math.max(0, Math.round(Number(price) || 0)),
          oldPrice: oldPrice.trim() === "" ? null : Math.max(0, Math.round(Number(oldPrice) || 0)),
          badge: badge.trim(),
          inStock,
          description: description.trim(),
          features: product?.features ?? [],
        },
      }),
    onSuccess: (res) => {
      if (res.ok) {
        setOpen(product === null ? false : open);
        onDone(product ? `اتحفظ: ${name}` : `اتضاف المنتج: ${name}`);
      } else setError(res.error ?? "حصلت مشكلة في الحفظ.");
    },
    onError: () => setError("حصلت مشكلة في الحفظ — جرّب تاني."),
  });

  const remove = useMutation({
    mutationFn: () => api.adminDeleteProduct({ token, id: product?.id ?? 0 }),
    onSuccess: (res) => {
      if (res.ok) onDone(`اتحذف: ${product?.name ?? ""}`);
      else setError(res.error ?? "حصلت مشكلة في الحذف.");
    },
    onError: () => setError("حصلت مشكلة في الحذف."),
  });

  const inputCls = "w-full border border-[#e7e4dc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#141414]";
  const labelCls = "mb-1 block text-xs font-semibold text-[#6e6a61]";

  return (
    <article className="border border-[#e7e4dc] bg-white">
      {product && (
        <div className="flex items-center gap-3 px-4 py-3">
          {IMAGES[product.imageKey] ? (
            <img src={IMAGES[product.imageKey]} alt="" className="h-14 w-12 shrink-0 object-cover" />
          ) : (
            <span className="flex h-14 w-12 shrink-0 items-center justify-center bg-[#f5f4f0]"><Package className="h-5 w-5 text-[#6e6a61]" /></span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{product.name}</p>
            <p className="mt-0.5 text-xs text-[#6e6a61]">
              {product.category} ·{" "}
              {product.price !== null ? (
                <span className="font-bold text-[#c8102e]">{money(product.price)}</span>
              ) : (
                <span className="font-bold text-[#d99a16]">من غير سعر</span>
              )}
              {!product.inStock && <span className="text-[#c8102e]"> · نفدت الكمية</span>}
            </p>
          </div>
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? "إغلاق" : "تعديل"} ${product.name}`}
            onClick={() => setOpen((v) => !v)}
            className="border border-[#141414] px-4 py-2 text-sm font-bold"
          >
            {open ? "إغلاق" : "تعديل"}
          </button>
        </div>
      )}
      {open && (
        <form
          className="border-t border-[#e7e4dc] px-4 py-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return setError("اكتب اسم المنتج.");
            if (!category.trim()) return setError("اكتب التصنيف.");
            setError("");
            save.mutate();
          }}
        >
          {product === null && <h3 className="mb-4 font-bold">منتج جديد</h3>}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor={`p-name-${product?.id ?? "new"}`} className={labelCls}>اسم المنتج</label>
              <input id={`p-name-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.name} aria-label="اسم المنتج" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor={`p-en-${product?.id ?? "new"}`} className={labelCls}>الاسم بالإنجليزي</label>
              <input id={`p-en-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.nameEn} aria-label="الاسم بالإنجليزي" value={nameEn} onChange={(e) => setNameEn(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor={`p-cat-${product?.id ?? "new"}`} className={labelCls}>التصنيف</label>
              <input id={`p-cat-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.category} aria-label="التصنيف" value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor={`p-price-${product?.id ?? "new"}`} className={labelCls}>السعر (جنيه) — فاضي = عند الطلب</label>
              <input id={`p-price-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.price} aria-label="السعر بالجنيه" type="number" inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="مثال: 350" className={inputCls} />
            </div>
            <div>
              <label htmlFor={`p-old-${product?.id ?? "new"}`} className={labelCls}>السعر قبل الخصم (اختياري)</label>
              <input id={`p-old-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.oldPrice} aria-label="السعر قبل الخصم" type="number" inputMode="numeric" value={oldPrice} onChange={(e) => setOldPrice(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor={`p-badge-${product?.id ?? "new"}`} className={labelCls}>شارة (ترند / جديد…)</label>
              <input id={`p-badge-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.badge} aria-label="شارة المنتج" value={badge} onChange={(e) => setBadge(e.target.value)} className={inputCls} />
            </div>
            <div>
              <label htmlFor={`p-img-${product?.id ?? "new"}`} className={labelCls}>الصورة</label>
              <select id={`p-img-${product?.id ?? "new"}`} aria-label="صورة المنتج" value={imageKey} onChange={(e) => setImageKey(e.target.value)} className={inputCls}>
                {IMAGE_KEYS.map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input type="checkbox" aria-label="متوفر في المخزون" checked={inStock} onChange={(e) => setInStock(e.target.checked)} className="h-5 w-5 accent-[#5c6142]" />
                متوفر في المخزون
              </label>
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <label htmlFor={`p-desc-${product?.id ?? "new"}`} className={labelCls}>الوصف</label>
              <textarea id={`p-desc-${product?.id ?? "new"}`} {...FIELDS.adminSaveProduct.product.description} aria-label="وصف المنتج" value={description} onChange={(e) => setDescription(e.target.value)} rows={2} className={inputCls} />
            </div>
          </div>
          {error && <p role="alert" className="mt-3 text-sm font-medium text-[#c8102e]">{error}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="submit" disabled={save.isPending} className="bg-[#141414] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50">
              {save.isPending ? "جاري الحفظ…" : product ? "حفظ التعديلات" : "إضافة المنتج"}
            </button>
            {product && (
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
                className="flex items-center gap-1.5 border border-[#c8102e] px-4 py-2.5 text-sm font-bold text-[#c8102e] disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> حذف المنتج
              </button>
            )}
          </div>
        </form>
      )}
    </article>
  );
}

function AdminOrders({
  token,
  orders,
  onChanged,
}: {
  token: string;
  orders: Order[];
  onChanged: (msg: string) => void;
}) {
  const update = useMutation({
    mutationFn: (args: { id: number; status: Order["status"] }) =>
      api.adminUpdateOrderStatus({ token, id: args.id, status: args.status }),
    onSuccess: (res) => {
      if (res.ok) onChanged("اتحدّثت حالة الطلب.");
    },
  });

  if (orders.length === 0) {
    return (
      <section className="mt-6 border border-[#e7e4dc] bg-white px-6 py-14 text-center">
        <Package className="mx-auto h-10 w-10 text-[#e7e4dc]" />
        <p className="mt-3 font-bold">لسه مفيش طلبات</p>
        <p className="mt-1 text-sm text-[#6e6a61]">طلبات العملاء من المتجر هتظهر هنا أول ما توصل.</p>
      </section>
    );
  }

  return (
    <section className="mt-6 space-y-3">
      <h2 className="text-xl font-bold">الطلبات</h2>
      {orders.map((o) => (
        <article key={o.id} className="border border-[#e7e4dc] bg-white px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold">طلب #{o.id} — {o.customerName}</p>
            <span className={`px-2 py-0.5 text-[11px] font-bold ${ORDER_STATUS[o.status].cls}`}>
              {ORDER_STATUS[o.status].label}
            </span>
            <span className="ms-auto text-xs text-[#6e6a61]">
              {new Date(o.createdAt).toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </div>
          <ul className="mt-2.5 space-y-1 text-sm">
            {o.items.map((i, idx) => (
              <li key={idx} className="flex justify-between gap-3">
                <span>{i.name} × {i.qty}</span>
                <span className="font-semibold">{i.price !== null ? money(i.price * i.qty) : "عند الطلب"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 border-t border-dashed border-[#e7e4dc] pt-2 text-sm">
            الشحن {money(o.shipping)} · الإجمالي:{" "}
            <span className="font-bold text-[#c8102e]">{o.total !== null ? money(o.total) : "يُحسب عند التأكيد"}</span>
            <span className="text-[#6e6a61]"> — الدفع عند الاستلام</span>
          </p>
          <p className="mt-1.5 text-sm text-[#6e6a61]">
            {o.phone}
            {o.governorate && ` · ${o.governorate}`}
            {o.address && ` · ${o.address}`}
            {o.notes && ` · ملاحظات: ${o.notes}`}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="text-sm font-medium" htmlFor={`order-status-${o.id}`}>الحالة</label>
            <select
              id={`order-status-${o.id}`}
              aria-label={`حالة الطلب ${o.id}`}
              value={o.status}
              onChange={(e) => update.mutate({ id: o.id, status: e.target.value as Order["status"] })}
              className="border border-[#e7e4dc] bg-white px-2 py-2 text-sm"
            >
              {(Object.keys(ORDER_STATUS) as Order["status"][]).map((s) => (
                <option key={s} value={s}>{ORDER_STATUS[s].label}</option>
              ))}
            </select>
            <a
              href={waLink(o.phone.replace(/\D/g, "").replace(/^0/, "20"), `أهلًا ${o.customerName}، بخصوص طلبك رقم #${o.id} من Trendology`)}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 border border-[#5c6142] px-3.5 py-2 text-sm font-bold text-[#5c6142]"
            >
              <MessageCircle className="h-4 w-4" /> كلم العميل واتساب
            </a>
          </div>
        </article>
      ))}
    </section>
  );
}

function AdminSettings({
  token,
  settings,
  onChanged,
}: {
  token: string;
  settings: StoreData["settings"];
  onChanged: (msg: string) => void;
}) {
  const [whatsapp, setWhatsapp] = useState(settings.whatsapp);
  const [shipping, setShipping] = useState(String(settings.shipping));
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      api.adminSaveSettings({ token, whatsapp: whatsapp.trim(), shipping: Math.max(0, Math.round(Number(shipping) || 0)) }),
    onSuccess: (res) => {
      if (res.ok) onChanged("اتحفظت إعدادات المتجر.");
      else setError(res.error ?? "حصلت مشكلة في الحفظ.");
    },
    onError: () => setError("حصلت مشكلة في الحفظ."),
  });

  const changePassword = useMutation({
    mutationFn: () => api.adminChangePassword({ token, currentPassword, newPassword }),
    onSuccess: (res) => {
      if (res.ok) {
        setCurrentPassword("");
        setNewPassword("");
        onChanged("اتغيّرت كلمة المرور.");
      } else setError(res.error ?? "حصلت مشكلة.");
    },
    onError: () => setError("حصلت مشكلة في تغيير كلمة المرور."),
  });

  const inputCls = "w-full border border-[#e7e4dc] bg-white px-3 py-2.5 text-sm outline-none focus:border-[#141414]";
  const labelCls = "mb-1 block text-xs font-semibold text-[#6e6a61]";

  return (
    <section className="mt-6 grid gap-4 lg:grid-cols-2">
      <form
        className="border border-[#e7e4dc] bg-white px-5 py-5"
        onSubmit={(e) => {
          e.preventDefault();
          setError("");
          save.mutate();
        }}
      >
        <h2 className="flex items-center gap-2 text-lg font-bold"><SettingsIcon className="h-5 w-5" /> إعدادات المتجر</h2>
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="set-whatsapp" className={labelCls}>رقم واتساب الطلبات (بكود الدولة)</label>
            <input id="set-whatsapp" {...FIELDS.adminSaveSettings.whatsapp} aria-label="رقم واتساب الطلبات" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} inputMode="tel" className={inputCls} />
          </div>
          <div>
            <label htmlFor="set-shipping" className={labelCls}>رسوم الشحن (جنيه)</label>
            <input id="set-shipping" {...FIELDS.adminSaveSettings.shipping} aria-label="رسوم الشحن بالجنيه" type="number" inputMode="numeric" value={shipping} onChange={(e) => setShipping(e.target.value)} className={inputCls} />
          </div>
        </div>
        <button type="submit" disabled={save.isPending} className="mt-4 bg-[#141414] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50">
          {save.isPending ? "جاري الحفظ…" : "حفظ الإعدادات"}
        </button>
      </form>

      <form
        className="border border-[#e7e4dc] bg-white px-5 py-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (newPassword.length < 6) return setError("كلمة المرور الجديدة لازم تكون 6 حروف على الأقل.");
          setError("");
          changePassword.mutate();
        }}
      >
        <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound className="h-5 w-5" /> تغيير كلمة المرور</h2>
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="pw-current" className={labelCls}>كلمة المرور الحالية</label>
            <input id="pw-current" {...FIELDS.adminChangePassword.currentPassword} aria-label="كلمة المرور الحالية" type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="pw-new" className={labelCls}>كلمة المرور الجديدة</label>
            <input id="pw-new" {...FIELDS.adminChangePassword.newPassword} aria-label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputCls} />
          </div>
        </div>
        <button type="submit" disabled={changePassword.isPending} className="mt-4 bg-[#141414] px-6 py-2.5 text-sm font-bold text-white disabled:opacity-50">
          {changePassword.isPending ? "جاري التغيير…" : "تغيير كلمة المرور"}
        </button>
      </form>

      {error && <p role="alert" className="text-sm font-medium text-[#c8102e] lg:col-span-2">{error}</p>}
    </section>
  );
}

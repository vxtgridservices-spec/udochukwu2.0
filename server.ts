import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import multer from "multer";
import { Resend } from "resend";
import { createServer as createViteServer } from "vite";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB max attachment
    files: 1,
    fields: 10,
  },
});

const resend = new Resend(process.env.RESEND_API_KEY || "fallback_key");

// Ephemeral in-memory signing secret fallback when ADMIN_SESSION_SECRET env is absent
const SESSION_SECRET =
  (process.env.ADMIN_SESSION_SECRET && process.env.ADMIN_SESSION_SECRET.trim()) ||
  crypto.randomBytes(32).toString("hex");
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Live Analytics state models
interface SessionLog {
  timestamp: string;
  action: string;
}

interface GeoDetails {
  ip: string;
  country: string;
  city: string;
  region: string;
  org: string;
  timezone: string;
  latitude: number;
  longitude: number;
  postal: string;
}

interface SystemDetails {
  userAgent: string;
  language: string;
  referrer: string;
  browser: string;
  os: string;
  cores: number;
  memory: string;
}

interface ActiveSession {
  sessionId: string;
  ip: string;
  country: string;
  device: string;
  screenSize: string;
  path: string;
  title: string;
  lastPing: number;
  joinedAt: number;
  durationSeconds: number;
  actions: SessionLog[];
  scrollPercent: number;
  geo?: GeoDetails;
  system?: SystemDetails;
}

interface AdminAuthRecord {
  email: string;
  passwordHash: string;
  salt: string;
  claimedAt: string;
}

interface TokenPayload {
  sub: string;
  role: "admin";
  jti: string;
  iat: number;
  exp: number;
}

const HISTORY_FILE_PATH = path.join(process.cwd(), "visitor_history.json");
const activeSessions = new Map<string, ActiveSession>();
const MAX_ACTIVE_SESSIONS = 500;
const sseClients = new Set<express.Response>();
const revokedTokens = new Map<string, number>(); // jti -> exp
const sseTickets = new Map<string, { email: string; exp: number }>();

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const recent = (rateBuckets.get(bucketKey) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    rateBuckets.set(bucketKey, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(bucketKey, recent);
  if (rateBuckets.size > 5000) {
    for (const [k, list] of rateBuckets.entries()) {
      if (list.length === 0 || list[list.length - 1] <= cutoff) {
        rateBuckets.delete(k);
      }
    }
  }
  return true;
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === "string"
    ? forwarded.split(",")[0]
    : req.socket.remoteAddress || "127.0.0.1";
  return String(raw || "127.0.0.1").trim().slice(0, 64);
}

function clampString(val: unknown, maxLen: number, fallback = ""): string {
  if (typeof val !== "string") return fallback;
  return val.trim().slice(0, maxLen);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeUrl(raw: unknown, allowDataImage = false): boolean {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (allowDataImage && /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function sanitizeUrl(raw: unknown, fallback = "", allowDataImage = false): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  return isSafeUrl(trimmed, allowDataImage) ? trimmed : fallback;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const macA = crypto.createHmac("sha256", SESSION_SECRET).update(a).digest();
  const macB = crypto.createHmac("sha256", SESSION_SECRET).update(b).digest();
  return crypto.timingSafeEqual(macA, macB);
}

function signAdminToken(email: string): string {
  const now = Date.now();
  const payload: TokenPayload = {
    sub: email,
    role: "admin",
    jti: crypto.randomBytes(16).toString("hex"),
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function verifyAdminToken(token: string | undefined | null): TokenPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encodedPayload)
    .digest("base64url");

  if (!timingSafeStringEqual(providedSig, expectedSig)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as TokenPayload;
    if (
      !payload ||
      payload.role !== "admin" ||
      typeof payload.sub !== "string" ||
      typeof payload.jti !== "string" ||
      typeof payload.exp !== "number"
    ) {
      return null;
    }
    if (payload.exp <= Date.now()) return null;
    if (revokedTokens.has(payload.jti)) return null;
    return payload;
  } catch {
    return null;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return authHeader.slice(7).trim() || null;
}

// Load historical visitor data on server boot
function loadHistoryLog() {
  try {
    if (fs.existsSync(HISTORY_FILE_PATH)) {
      const raw = fs.readFileSync(HISTORY_FILE_PATH, "utf8");
      if (raw) {
        const parsed = JSON.parse(raw) as ActiveSession[];
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        if (Array.isArray(parsed)) {
          parsed.forEach((sess) => {
            if (sess && sess.lastPing && sess.lastPing > cutoff && sess.sessionId) {
              activeSessions.set(sess.sessionId, sess);
            }
          });
        }
      }
    }
  } catch (err) {
    console.warn("Could not read visitor history file, initializing fresh:", err);
  }
}

function saveHistoryLog() {
  try {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    const filteredList = Array.from(activeSessions.values()).filter(
      (sess) => sess.lastPing > cutoff
    );
    fs.writeFileSync(HISTORY_FILE_PATH, JSON.stringify(filteredList, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to write visitor history logs to disk:", err);
  }
}

function broadcastSSE(type: string, data: unknown) {
  const payload = JSON.stringify({ type, data });
  for (const client of sseClients) {
    try {
      client.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(client);
    }
  }
}

setInterval(() => {
  const now = Date.now();
  const cutoff = now - 24 * 60 * 60 * 1000;
  let hasChanges = false;

  for (const [id, value] of activeSessions.entries()) {
    if (value.lastPing < cutoff) {
      activeSessions.delete(id);
      hasChanges = true;
    } else {
      value.durationSeconds = Math.round((value.lastPing - value.joinedAt) / 1000);
    }
  }

  for (const [jti, exp] of revokedTokens.entries()) {
    if (exp <= now) revokedTokens.delete(jti);
  }
  for (const [ticket, info] of sseTickets.entries()) {
    if (info.exp <= now) sseTickets.delete(ticket);
  }

  if (hasChanges) {
    saveHistoryLog();
  }

  if (sseClients.size > 0) {
    broadcastSSE("sessions_list", Array.from(activeSessions.values()));
  }
}, 5000);

async function startServer() {
  loadHistoryLog();

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  const PORT = process.env.PORT && !process.env.NG_ALLOWED_HOSTS ? parseInt(process.env.PORT) : 3000;

  // Baseline Security Headers (iframe-compatible)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    next();
  });

  app.use(express.json({ limit: "15mb" }));

  const ADMIN_AUTH_FILE = path.join(process.cwd(), "admin_auth.json");
  const MARKETPLACE_PRODUCTS_FILE = path.join(process.cwd(), "marketplace_products.json");
  const MARKETPLACE_ORDERS_FILE = path.join(process.cwd(), "marketplace_orders.json");
  const REVIEWS_FILE = path.join(process.cwd(), "client_reviews.json");
  const PRODUCT_REVIEWS_FILE = path.join(process.cwd(), "product_reviews.json");
  const PROMO_AD_FILE = path.join(process.cwd(), "promo_ad_config.json");
  const BLOG_POSTS_FILE = path.join(process.cwd(), "blog_posts.json");
  const SITE_SETTINGS_FILE = path.join(process.cwd(), "site_settings.json");
  const LEADS_DATA_FILE = path.join(process.cwd(), "leads_data.json");

  function readJsonFile<T>(filePath: string, fallback: T): T {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf8");
        if (raw) return JSON.parse(raw) as T;
      }
    } catch (e) {
      console.warn(`Failed reading ${filePath}:`, e);
    }
    return fallback;
  }

  function writeJsonFile<T>(filePath: string, data: T) {
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
    } catch (e) {
      console.error(`Failed writing ${filePath}:`, e);
    }
  }

  // Require valid Admin Bearer Token middleware
  function requireAdmin(
    req: express.Request & { adminSession?: TokenPayload },
    res: express.Response,
    next: express.NextFunction
  ) {
    const token = extractBearerToken(req);
    const verified = verifyAdminToken(token);
    if (!verified) {
      res.status(401).json({ error: "Administrator authentication required." });
      return;
    }
    req.adminSession = verified;
    next();
  }

  interface ServerProductRecord {
    id: string;
    title: string;
    subtitle: string;
    category: string;
    price: number;
    compareAtPrice?: number;
    description: string;
    specs: string[];
    inStock: boolean;
    isFeatured?: boolean;
    freeDeliveryEnugu?: boolean;
    paymentOnDeliveryEnugu?: boolean;
    warranty?: string;
    promoVideoUrl?: string;
    promoType?: string;
    createdAt?: string;
    images: string[];
  }

  const DEFAULT_PRODUCTS_CATALOG: ServerProductRecord[] = [
    {
      id: "prod-probook-studio-16",
      title: 'Udochukwu ProWorkstation 16" + Mechanical Keyboard Bundle',
      subtitle: "Flagship Anodized Aluminum Creator & Engineering Laptop Setup",
      category: "Office Systems",
      price: 1150000,
      compareAtPrice: 1320000,
      description:
        "Save ₦170,000. 16-inch anti-glare workstation with 32GB unified memory, 1TB NVMe SSD & wireless tactile mechanical keyboard. Insured nationwide delivery.",
      specs: [
        "16-Inch High-Resolution Anti-Glare Display",
        "32GB Unified Memory · 1TB NVMe SSD",
        "Includes Low-Profile Wireless Mechanical Keyboard",
        "Insured Nationwide Courier Dispatch",
      ],
      inStock: true,
      freeDeliveryEnugu: false,
      paymentOnDeliveryEnugu: false,
      images: ["/share/workstation-laptop.jpg"],
    },
    {
      id: "prod-aetheris-anc-headset",
      title: "Aetheris Studio ANC Wireless Headphones",
      subtitle: "Matte Gunmetal Active Noise-Cancelling Reference Headset",
      category: "Gadgets & Tech",
      price: 145000,
      compareAtPrice: 185000,
      description:
        "Save ₦40,000. Hybrid -42dB active noise cancellation, 45-hour USB-C battery endurance, and dual-device pairing. Nationwide express dispatch.",
      specs: [
        "Hybrid Active Noise Cancellation (-42dB)",
        "45-Hour Fast USB-C Battery Endurance",
        "Machined Aluminum Yokes & Memory Foam Ear Cushions",
        "Nationwide Express Delivery Across Nigeria",
      ],
      inStock: true,
      freeDeliveryEnugu: false,
      paymentOnDeliveryEnugu: false,
      images: ["/share/audio-headset.jpg"],
    },
    {
      id: "prod-itel-powertank-full",
      title: "itel Power Tank Full Setup (500W ESS + 300W Solar + 20m Cable)",
      subtitle: "itel IESS-05K10N 1000Wh LiFePO4 Solar Generator + 300W Panel + 20m Cable",
      category: "Power & Solar",
      price: 550000,
      compareAtPrice: 696000,
      description:
        "Save ₦146,000 (was ₦696,000). Complete 500W/1000Wh LiFePO4 Power Tank + 300W Solar Panel + 20m Cable. Free Enugu doorstep delivery & Pay on Delivery after live testing!",
      specs: [
        "500W Pure Sine Wave Hybrid Inverter (600W Surge)",
        "1,000Wh Class-A LiFePO4 Lithium Battery — 6,000+ Cycles",
        "Includes 300W Monocrystalline Solar Panel + 20m Cable",
        "Enugu Exclusive: Free Delivery & Payment on Delivery",
      ],
      inStock: true,
      freeDeliveryEnugu: true,
      paymentOnDeliveryEnugu: true,
      images: [
        "/share/itel-fb-ad-flyer.jpg",
        "/share/itel-powertank-setup.jpg",
        "/share/itel-powertank-detail.jpg",
        "/share/itel-solar-kit.jpg",
      ],
    },
    {
      id: "prod-forge-usbc-dock",
      title: "Forge Dock Pro 12-in-1 Desktop Hub",
      subtitle: "CNC Machined Aluminum Thunderbolt / USB-C Workstation Dock",
      category: "Accessories",
      price: 78000,
      compareAtPrice: 95000,
      description:
        "Dual 4K HDMI output, 100W Power Delivery pass-through, Gigabit Ethernet, and UHS-II SD readers in a CNC aluminum chassis.",
      specs: [
        "100W USB-C Power Delivery Pass-Through",
        "Dual 4K HDMI + 10Gbps Data Ports",
      ],
      inStock: true,
      freeDeliveryEnugu: false,
      paymentOnDeliveryEnugu: false,
      images: ["/share/usbc-dock.jpg"],
    },
    {
      id: "prod-solar-inverter-unit",
      title: "Hybrid Solar Inverter Backup Unit",
      subtitle: "Wall-Mounted Pure Sine Wave Inverter for Homes & Offices",
      category: "Power & Solar",
      price: 420000,
      compareAtPrice: 480000,
      description:
        "Compact pure sine wave hybrid inverter unit designed for steady office and residential backup power.",
      specs: ["Pure Sine Wave Output", "Digital LCD Monitoring Display"],
      inStock: true,
      freeDeliveryEnugu: false,
      paymentOnDeliveryEnugu: false,
      images: ["/share/itel-powertank-setup.jpg"],
    },
  ];

  interface ServerBlogComment {
    id: string;
    author: string;
    email?: string;
    content: string;
    createdAt: string;
  }

  interface ServerBlogPost {
    id: string;
    title: string;
    slug: string;
    excerpt: string;
    content: string;
    category: string;
    readTime: string;
    date: string;
    image: string;
    views: number;
    likes: number;
    comments: ServerBlogComment[];
    tags: string[];
  }

  const DEFAULT_BLOGS: ServerBlogPost[] = [
    {
      id: "blog-1",
      title: "Why Slow Websites Cost African Businesses Customers (And How to Fix It)",
      slug: "why-slow-websites-cost-african-businesses",
      excerpt:
        "Most mobile visitors browse over cellular 3G/4G connections. Heavy page builders and uncompressed images cause visitors to leave before your offer even appears.",
      content: `## The Mobile Reality of Regional Networks

A large share of internet traffic across Nigeria and West Africa comes from smartphones running on cellular 3G and 4G networks. When a prospect taps your link from search or social media, every extra megabyte of unoptimized assets slows down first paint.

If your site stalls for several seconds on a mobile device, visitors frequently tap back and move on to another provider.

### The Cost of Visual Bloat

Many websites are assembled from heavy drag-and-drop builders that bundle dozens of unused scripts, oversized stock images, and multiple external font stylesheets. They may look fine over office fiber, but feel sluggish on mobile data.

### Practical Engineering Solutions

To build websites that open briskly on everyday mobile networks:

1. **Modern Frontend Bundling**: Use lightweight tools like Vite, React, and Tailwind CSS so only necessary code is shipped.
2. **Compressed Media Assets**: Resize and compress product photos before upload instead of serving raw multi-megabyte files.
3. **Clean Routing & Caching**: Serve static bundles over CDN edge nodes with proper cache headers.

Speed is not merely a technical metric—it directly shapes whether a first-time visitor stays long enough to trust your business.`,
      category: "Web Design",
      readTime: "4 min read",
      date: "June 10, 2026",
      image: "/share/workstation-laptop.jpg",
      views: 0,
      likes: 0,
      comments: [],
      tags: ["Mobile Speed", "Web Design", "Engineering"],
    },
    {
      id: "blog-2",
      title: "Local SEO Foundations: Structuring Pages for High-Intent Search Queries",
      slug: "local-seo-structuring-high-intent-queries",
      excerpt:
        "Paid ads stop bringing traffic the moment budgets pause. Learn how clean Schema markup and city-specific service pages help businesses appear in organic search.",
      content: `## Building Sustainable Search Visibility

Relying solely on paid social ads means customer inquiries drop as soon as ad spend stops. Structured Search Engine Optimization builds lasting discoverability over time.

### Targeting High-Intent Queries

Instead of chasing vague, overly broad keywords, focus on clear service + location phrasing that matches what serious buyers actually search for.

### Technical Foundations

1. **Schema Markup (JSON-LD)**: Provide search crawlers with structured business details, locations, and product metadata.
2. **Dedicated Service Pages**: Give each core offering its own focused page with clear headings and plain explanations.
3. **Clean Mobile Layout**: Ensure text is readable without horizontal scrolling or layout shifts.`,
      category: "SEO",
      readTime: "5 min read",
      date: "May 24, 2026",
      image: "/share/marketplace-collection.jpg",
      views: 0,
      likes: 0,
      comments: [],
      tags: ["SEO", "Local Search", "Architecture"],
    },
    {
      id: "blog-3",
      title: "Why Clear Visual Credibility Strengthens Pricing Power",
      slug: "visual-credibility-and-pricing-power",
      excerpt:
        "Competing solely on the lowest price squeezes margins. Clear typography, fast performance, and transparent presentation help customers trust your value.",
      content: `## Moving Beyond Price Competition

Competing strictly as the cheapest option leaves thin margins and attracts rushed engagements. Customers evaluating higher-value services look closely for signs of competence and reliability.

### Reducing Perceived Risk

A visitor assesses credibility within seconds of landing on your platform:
- **Friction Points**: Broken layouts, slow pages, unclear offers, and missing contact channels create hesitation.
- **Trust Signals**: Crisp typography, honest product or project documentation, responsive speed, and transparent pricing build confidence.

When your digital presence reflects the actual standard of your work, conversations shift from haggling over price to planning execution.`,
      category: "Business Growth",
      readTime: "4 min read",
      date: "April 19, 2026",
      image: "/share/itel-powertank-setup.jpg",
      views: 0,
      likes: 0,
      comments: [],
      tags: ["Branding", "Business Strategy", "Trust"],
    },
  ];

  function getAuthoritativeCatalog(): ServerProductRecord[] {
    const stored = readJsonFile<ServerProductRecord[] | null>(MARKETPLACE_PRODUCTS_FILE, null);
    if (Array.isArray(stored) && stored.length > 0) {
      return stored;
    }
    return DEFAULT_PRODUCTS_CATALOG;
  }

  function getStoredBlogs(): ServerBlogPost[] {
    const stored = readJsonFile<ServerBlogPost[] | null>(BLOG_POSTS_FILE, null);
    if (Array.isArray(stored) && stored.length > 0) {
      return stored;
    }
    writeJsonFile(BLOG_POSTS_FILE, DEFAULT_BLOGS);
    return DEFAULT_BLOGS;
  }

  function stripCommentEmails(post: ServerBlogPost): ServerBlogPost {
    return {
      ...post,
      comments: (post.comments || []).map(({ id, author, content, createdAt }) => ({
        id,
        author,
        email: "",
        content,
        createdAt,
      })),
    };
  }

  function mapAssetToPublicShareUrl(
    rawImg: string,
    origin: string,
    productId: string,
    idx: number
  ): string {
    if (!rawImg) return `${origin}/share/marketplace-collection.jpg`;
    if (rawImg.startsWith("http://") || rawImg.startsWith("https://")) return rawImg;
    if (rawImg.startsWith("/share/")) return `${origin}${rawImg}`;
    if (rawImg.includes("itel_fb_ad_flyer")) return `${origin}/share/itel-fb-ad-flyer.jpg`;
    if (rawImg.includes("itel_enugu_flyer")) return `${origin}/share/itel-enugu-flyer.jpg`;
    if (rawImg.includes("itel_powertank_hero")) return `${origin}/share/itel-powertank-setup.jpg`;
    if (rawImg.includes("itel_powertank_detail")) return `${origin}/share/itel-powertank-detail.jpg`;
    if (rawImg.includes("itel_solar_kit")) return `${origin}/share/itel-solar-kit.jpg`;
    if (rawImg.includes("marketplace_hero_collection"))
      return `${origin}/share/marketplace-collection.jpg`;
    if (rawImg.includes("product_workstation_laptop"))
      return `${origin}/share/workstation-laptop.jpg`;
    if (rawImg.includes("product_audio_headset")) return `${origin}/share/audio-headset.jpg`;
    if (rawImg.includes("product_usbc_dock")) return `${origin}/share/usbc-dock.jpg`;
    if (rawImg.startsWith("data:image/")) {
      return `${origin}/api/share-image/${encodeURIComponent(productId)}/${idx}.jpg`;
    }
    if (rawImg.startsWith("/") && !rawImg.startsWith("//")) return `${origin}${rawImg}`;
    return `${origin}/share/marketplace-collection.jpg`;
  }

  function escapeHtmlAttr(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function getRequestOrigin(req: express.Request): string {
    const forwardedProto = req.headers["x-forwarded-proto"];
    const host =
      (req.headers["x-forwarded-host"] as string) || req.get("host") || "localhost:3000";
    const proto = Array.isArray(forwardedProto)
      ? forwardedProto[0]
      : forwardedProto || (host.includes("localhost") ? req.protocol : "https");
    return `${proto}://${host}`;
  }

  function injectOpenGraphMeta(html: string, req: express.Request): string {
    const origin = getRequestOrigin(req);
    const cleanPath = req.path.replace(/\/+$/, "").toLowerCase() || "/";
    const itemQuery = typeof req.query.item === "string" ? req.query.item.trim() : "";
    const variantQuery =
      typeof req.query.variant === "string" ? req.query.variant.trim().toLowerCase() : "";

    let requestedItemId = itemQuery;
    if (!requestedItemId && cleanPath === "/ad/itel-enugu") {
      requestedItemId = "prod-itel-powertank-full";
    } else if (!requestedItemId && cleanPath.startsWith("/buyfromudochukwu/")) {
      requestedItemId = decodeURIComponent(cleanPath.replace("/buyfromudochukwu/", ""));
    }

    const storedProducts = readJsonFile<any[] | null>(MARKETPLACE_PRODUCTS_FILE, null);
    const mergedProducts: ServerProductRecord[] = [
      ...(Array.isArray(storedProducts) ? storedProducts : []),
      ...DEFAULT_PRODUCTS_CATALOG,
    ];

    let title = "Udochukwu — Web Designer, Digital Strategist & Buyfromudochukwu";
    let description =
      "Official platform of Udochukwu — custom web engineering, strategy, and the Buyfromudochukwu curated marketplace.";
    let ogType = "website";
    let ogImages: string[] = [`${origin}/share/marketplace-collection.jpg`];
    let imgWidth = "1200";
    let imgHeight = "900";
    let matchedProduct: ServerProductRecord | undefined;

    if (requestedItemId) {
      matchedProduct = mergedProducts.find((p) => p.id === requestedItemId);
      if (matchedProduct) {
        const discountPct =
          matchedProduct.compareAtPrice && matchedProduct.compareAtPrice > matchedProduct.price
            ? Math.round(
                ((matchedProduct.compareAtPrice - matchedProduct.price) /
                  matchedProduct.compareAtPrice) *
                  100
              )
            : 0;
        const formattedPrice = `₦${Number(matchedProduct.price).toLocaleString()}`;
        if (matchedProduct.id === "prod-itel-powertank-full") {
          const variantCards: Record<
            string,
            { title: string; desc: string; img: string; w: string; h: string }
          > = {
            setup: {
              title: `3-Piece Full Bundle: itel Power Tank + 300W Panel + 20m Cable — ${formattedPrice}`,
              desc: "Includes 500W/1000Wh LiFePO4 Power Tank, 300W Monocrystalline Solar Panel & 20m Heavy-Duty MC4 Cable. Free Enugu Delivery & Pay on Delivery.",
              img: `${origin}/share/itel-powertank-setup.jpg`,
              w: "1200",
              h: "900",
            },
            detail: {
              title: `Ports & Hardware Close-Up: itel IESS-05K10N 500W/1000Wh — ${formattedPrice}`,
              desc: "Dual universal AC sockets, <20ms UPS switchover, 400W MPPT solar controller & 6,000+ LiFePO4 cycles. Test live before paying in Enugu.",
              img: `${origin}/share/itel-powertank-detail.jpg`,
              w: "1200",
              h: "900",
            },
            solar: {
              title: `Included 300W Monocrystalline Solar Panel + 20m Cable Kit — itel Bundle`,
              desc: "High-efficiency 300W solar panel, 20m MC4 solar cable, mounting brackets & fuses included free in the ₦550,000 Flash Sale bundle.",
              img: `${origin}/share/itel-solar-kit.jpg`,
              w: "1200",
              h: "900",
            },
            lifestyle: {
              title: `21% OFF Enugu Flash Sale: itel Power Tank Solar Setup — ${formattedPrice}`,
              desc: "Power TV, fans, laptops & inverter freezer silently without fuel queues. Free Enugu doorstep testing & Pay on Delivery.",
              img: `${origin}/share/itel-enugu-flyer.jpg`,
              w: "1200",
              h: "900",
            },
          };

          const variantMatch = variantCards[variantQuery];
          if (variantMatch) {
            title = variantMatch.title;
            description = variantMatch.desc;
            ogImages = [variantMatch.img];
            imgWidth = variantMatch.w;
            imgHeight = variantMatch.h;
          } else {
            title = `${discountPct > 0 ? `${discountPct}% OFF Flash Sale: ` : ""}${matchedProduct.title} — ${formattedPrice}`;
            description =
              matchedProduct.compareAtPrice && matchedProduct.compareAtPrice > matchedProduct.price
                ? `Save ₦${(matchedProduct.compareAtPrice - matchedProduct.price).toLocaleString()} (${discountPct}% OFF). Includes 500W/1000Wh itel Power Tank + 300W Solar Panel + 20m Cable. Free Enugu delivery & Pay on Delivery after testing!`
                : matchedProduct.description;
            ogImages = [
              `${origin}/share/itel-fb-ad-flyer.jpg`,
              `${origin}/share/itel-powertank-setup.jpg`,
              `${origin}/share/itel-powertank-detail.jpg`,
              `${origin}/share/itel-solar-kit.jpg`,
            ];
            imgWidth = "1280";
            imgHeight = "720";

            const customAd = readJsonFile<any | null>(PROMO_AD_FILE, null);
            if (customAd && typeof customAd === "object") {
              if (customAd.fbOgTitle && String(customAd.fbOgTitle).trim()) {
                title = String(customAd.fbOgTitle).trim();
              }
              if (customAd.fbOgDescription && String(customAd.fbOgDescription).trim()) {
                description = String(customAd.fbOgDescription).trim();
              }
              if (customAd.fbPosterImage && String(customAd.fbPosterImage).trim()) {
                const rawPoster = String(customAd.fbPosterImage).trim();
                const resolvedPoster = rawPoster.startsWith("data:image/")
                  ? `${origin}/api/ad-poster.jpg`
                  : mapAssetToPublicShareUrl(rawPoster, origin, "prod-itel-powertank-full", 0);
                ogImages = [resolvedPoster, ...ogImages.filter((u) => u !== resolvedPoster)];
              }
            }
          }
        } else {
          title = `${matchedProduct.title} — ${formattedPrice} | Buyfromudochukwu`;
          description = matchedProduct.description || matchedProduct.subtitle;
          const mapped = (matchedProduct.images || []).map((img, idx) =>
            mapAssetToPublicShareUrl(img, origin, matchedProduct!.id, idx)
          );
          if (mapped.length > 0) ogImages = mapped;
        }
        ogType = "product";
      }
    } else if (cleanPath === "/buyfromudochukwu") {
      title = "Buyfromudochukwu Marketplace — itel Power Tank 21% OFF & Verified Tech";
      description =
        "Curated tech, workstations, audio, and the itel Power Tank 500W + 300W Solar + 20m Cable Flash Sale (₦550,000, Free Enugu Delivery & Payment on Delivery).";
      ogImages = [
        `${origin}/share/itel-fb-ad-flyer.jpg`,
        `${origin}/share/itel-powertank-setup.jpg`,
        `${origin}/share/marketplace-collection.jpg`,
      ];
      imgWidth = "1280";
      imgHeight = "720";
    } else if (cleanPath === "/admin") {
      title = "Admin Console | Udochukwu";
    }

    const canonicalUrl = `${origin}${req.originalUrl}`;
    const primaryImage = ogImages[0];

    const imageMetaTags = ogImages
      .slice(0, 4)
      .map(
        (imgUrl, idx) => `
    <meta property="og:image" content="${escapeHtmlAttr(imgUrl)}" />
    <meta property="og:image:secure_url" content="${escapeHtmlAttr(imgUrl)}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="${idx === 0 ? imgWidth : "1200"}" />
    <meta property="og:image:height" content="${idx === 0 ? imgHeight : "900"}" />`
      )
      .join("");

    const productMetaTags = matchedProduct
      ? `
    <meta property="product:price:amount" content="${matchedProduct.price}" />
    <meta property="product:price:currency" content="NGN" />
    <meta property="product:availability" content="${matchedProduct.inStock ? "in stock" : "out of stock"}" />`
      : "";

    const robotsMeta = cleanPath === "/admin" ? `<meta name="robots" content="noindex, nofollow" />` : "";

    const jsonLd = matchedProduct
      ? `<script type="application/ld+json">${JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Product",
          name: matchedProduct.title,
          description,
          image: ogImages,
          brand: {
            "@type": "Brand",
            name: matchedProduct.id.includes("itel") ? "itel Energy" : "Buyfromudochukwu",
          },
          offers: {
            "@type": "Offer",
            url: canonicalUrl,
            priceCurrency: "NGN",
            price: String(matchedProduct.price),
            availability: matchedProduct.inStock
              ? "https://schema.org/InStock"
              : "https://schema.org/OutOfStock",
          },
        }).replace(/</g, "\\u003c")}</script>`
      : "";

    const injectedHeadBlock = `
    <title>${escapeHtmlAttr(title)}</title>
    <meta name="description" content="${escapeHtmlAttr(description)}" />
    ${robotsMeta}
    <link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:site_name" content="Buyfromudochukwu · Udochukwu" />
    <meta property="og:type" content="${ogType}" />
    <meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta property="og:title" content="${escapeHtmlAttr(title)}" />
    <meta property="og:description" content="${escapeHtmlAttr(description)}" />${imageMetaTags}${productMetaTags}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${escapeHtmlAttr(canonicalUrl)}" />
    <meta name="twitter:title" content="${escapeHtmlAttr(title)}" />
    <meta name="twitter:description" content="${escapeHtmlAttr(description)}" />
    <meta name="twitter:image" content="${escapeHtmlAttr(primaryImage)}" />
    ${jsonLd}`;

    const stripped = html
      .replace(/<title>[\s\S]*?<\/title>/gi, "")
      .replace(/<meta[^>]+name=["']description["'][^>]*>/gi, "")
      .replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, "")
      .replace(/<meta[^>]+property=["'](?:og|product):[^"']+["'][^>]*>/gi, "")
      .replace(/<meta[^>]+name=["']twitter:[^"']+["'][^>]*>/gi, "")
      .replace(/<meta[^>]+property=["']twitter:[^"']+["'][^>]*>/gi, "");

    return stripped.replace("</head>", `${injectedHeadBlock}\n  </head>`);
  }

  // =========================================================================
  // ADMIN AUTHENTICATION & FIRST-RUN CLAIM ROUTES (/api/admin/*)
  // =========================================================================
  app.get("/api/admin/status", (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
    const envEmail = (process.env.ADMIN_EMAIL || "hello@udochukwu.com.ng").trim().toLowerCase();
    const storedAuth = readJsonFile<AdminAuthRecord | null>(ADMIN_AUTH_FILE, null);

    const hasEnvPasscode = envPasscode.length > 0;
    const needsClaim = !hasEnvPasscode && !storedAuth;
    const token = extractBearerToken(req);
    const verified = verifyAdminToken(token);

    res.json({
      needsClaim,
      authenticated: Boolean(verified),
      email: verified ? verified.sub : null,
      configuredEmailHint: hasEnvPasscode ? envEmail : storedAuth?.email || null,
    });
  });

  app.post("/api/admin/claim", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`admin-auth:${clientIp}`, 10, 15 * 60 * 1000)) {
      res.status(429).json({ error: "Too many setup attempts. Please wait a few minutes." });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
    if (envPasscode.length > 0) {
      res.status(403).json({ error: "Admin passcode is managed via server secrets." });
      return;
    }
    if (fs.existsSync(ADMIN_AUTH_FILE)) {
      res.status(403).json({ error: "Administrator account has already been claimed." });
      return;
    }

    const email = clampString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Enter a valid administrator email address." });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: "Access key must be between 8 and 128 characters." });
      return;
    }

    const salt = crypto.randomBytes(16).toString("hex");
    const passwordHash = crypto.scryptSync(password, salt, 64).toString("hex");
    const record: AdminAuthRecord = {
      email,
      passwordHash,
      salt,
      claimedAt: new Date().toISOString(),
    };

    try {
      fs.writeFileSync(ADMIN_AUTH_FILE, JSON.stringify(record, null, 2), {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
      });
    } catch {
      res.status(403).json({ error: "Administrator account has already been claimed." });
      return;
    }

    const token = signAdminToken(email);
    res.status(201).json({ token, email });
  });

  app.post("/api/admin/login", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`admin-auth:${clientIp}`, 12, 15 * 60 * 1000)) {
      res.status(429).json({ error: "Too many sign-in attempts. Please try again later." });
      return;
    }

    const email = clampString(req.body?.email, 160).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!email || !password) {
      res.status(400).json({ error: "Email and access key are required." });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || "").trim();
    if (envPasscode.length > 0) {
      const envEmail = (process.env.ADMIN_EMAIL || "hello@udochukwu.com.ng").trim().toLowerCase();
      if (!timingSafeStringEqual(email, envEmail) || !timingSafeStringEqual(password, envPasscode)) {
        res.status(401).json({ error: "Invalid administrator email or access key." });
        return;
      }
      const token = signAdminToken(envEmail);
      res.json({ token, email: envEmail });
      return;
    }

    const storedAuth = readJsonFile<AdminAuthRecord | null>(ADMIN_AUTH_FILE, null);
    if (!storedAuth || !storedAuth.passwordHash || !storedAuth.salt) {
      res.status(403).json({ error: "Administrator setup has not been completed yet." });
      return;
    }

    const derived = crypto.scryptSync(password, storedAuth.salt, 64);
    const storedHashBuf = Buffer.from(storedAuth.passwordHash, "hex");
    const emailMatch = timingSafeStringEqual(email, storedAuth.email.toLowerCase());
    const hashMatch =
      derived.length === storedHashBuf.length && crypto.timingSafeEqual(derived, storedHashBuf);

    if (!emailMatch || !hashMatch) {
      res.status(401).json({ error: "Invalid administrator email or access key." });
      return;
    }

    const token = signAdminToken(storedAuth.email);
    res.json({ token, email: storedAuth.email });
  });

  app.post("/api/admin/logout", requireAdmin, (req: any, res) => {
    if (req.adminSession?.jti && req.adminSession?.exp) {
      revokedTokens.set(req.adminSession.jti, req.adminSession.exp);
    }
    res.json({ success: true });
  });

  // =========================================================================
  // SHARE IMAGES & PROMO AD CONFIGURATION
  // =========================================================================
  app.get("/api/share-image/:productId/:idx.jpg", (req, res) => {
    const { productId, idx } = req.params;
    const index = Math.max(0, parseInt(idx, 10) || 0);
    const storedProducts = readJsonFile<any[] | null>(MARKETPLACE_PRODUCTS_FILE, null);
    const all = [
      ...(Array.isArray(storedProducts) ? storedProducts : []),
      ...DEFAULT_PRODUCTS_CATALOG,
    ];
    const product = all.find((p) => p.id === productId);
    const raw = product?.images?.[index] || product?.images?.[0] || "";

    if (typeof raw === "string" && raw.startsWith("data:image/")) {
      const match = raw.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
      if (match) {
        res.setHeader("Content-Type", match[1]);
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.send(Buffer.from(match[2], "base64"));
        return;
      }
    }

    const fallbackFile = path.join(process.cwd(), "public", "share", "itel-enugu-flyer.jpg");
    if (fs.existsSync(fallbackFile)) {
      res.sendFile(fallbackFile);
      return;
    }
    res.status(404).end();
  });

  app.get("/api/ad-config", (_req, res) => {
    const config = readJsonFile<any | null>(PROMO_AD_FILE, null);
    res.json({ config });
  });

  app.post("/api/ad-config", requireAdmin, (req, res) => {
    const raw = req.body?.config;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      res.status(400).json({ error: "Invalid ad config payload" });
      return;
    }

    const sanitized = {
      enabled: Boolean(raw.enabled),
      targetProductId: clampString(raw.targetProductId, 80, "prod-itel-powertank-full"),
      sharePath: sanitizeUrl(raw.sharePath, "/ad/itel-enugu", false),
      badgeLabel: clampString(raw.badgeLabel, 40),
      tickerLabel: clampString(raw.tickerLabel, 40),
      brandLine: clampString(raw.brandLine, 80),
      headline: clampString(raw.headline, 140),
      priceDisplay: clampString(raw.priceDisplay, 40),
      comparePriceDisplay: clampString(raw.comparePriceDisplay, 40),
      primaryCtaLabel: clampString(raw.primaryCtaLabel, 40),
      secondaryCtaLabel: clampString(raw.secondaryCtaLabel, 40),
      minimizedTitle: clampString(raw.minimizedTitle, 60),
      minimizedSubtitle: clampString(raw.minimizedSubtitle, 60),
      flyerImage: sanitizeUrl(raw.flyerImage, "/share/itel-enugu-flyer.jpg", true),
      fbOgTitle: clampString(raw.fbOgTitle, 180),
      fbOgDescription: clampString(raw.fbOgDescription, 320),
      fbPosterImage: sanitizeUrl(raw.fbPosterImage, "/share/itel-fb-ad-flyer.jpg", true),
      highlights: Array.isArray(raw.highlights)
        ? raw.highlights.slice(0, 8).map((hl: any, i: number) => ({
            id: clampString(hl?.id, 40, `hl-${i}`),
            badge: clampString(hl?.badge, 80),
            line: clampString(hl?.line, 180),
          }))
        : [],
    };

    writeJsonFile(PROMO_AD_FILE, sanitized);
    res.json({ success: true, config: sanitized });
  });

  app.get("/api/ad-poster.jpg", (_req, res) => {
    const config = readJsonFile<any | null>(PROMO_AD_FILE, null);
    const raw = String(config?.fbPosterImage || "");
    if (raw.startsWith("data:image/")) {
      const match = raw.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
      if (match) {
        res.setHeader("Content-Type", match[1]);
        res.setHeader("Cache-Control", "public, max-age=300");
        res.send(Buffer.from(match[2], "base64"));
        return;
      }
    }
    const defaultPoster = path.join(process.cwd(), "public", "share", "itel-fb-ad-flyer.jpg");
    if (fs.existsSync(defaultPoster)) {
      res.sendFile(defaultPoster);
      return;
    }
    res.status(404).end();
  });

  // =========================================================================
  // MARKETPLACE PRODUCTS & SERVER-VALIDATED ORDERS (RLS ENFORCED)
  // =========================================================================
  app.get("/api/marketplace/products", (_req, res) => {
    const products = readJsonFile<any[] | null>(MARKETPLACE_PRODUCTS_FILE, null);
    res.json({ products });
  });

  app.post("/api/marketplace/products", requireAdmin, (req, res) => {
    const { products } = req.body;
    if (!Array.isArray(products) || products.length > 200) {
      res.status(400).json({ error: "Invalid products payload" });
      return;
    }

    const allowedCategories = new Set([
      "Power & Solar",
      "Gadgets & Tech",
      "Office Systems",
      "Accessories",
    ]);

    const sanitized: ServerProductRecord[] = [];
    for (const item of products) {
      if (!item || typeof item !== "object") continue;
      const id = clampString(item.id, 80);
      const title = clampString(item.title, 180);
      const price = Number(item.price);
      if (!id || !title || !Number.isFinite(price) || price <= 0) {
        res.status(400).json({ error: "Each product requires a valid id, title, and positive price." });
        return;
      }
      const compareAt =
        item.compareAtPrice !== undefined && Number(item.compareAtPrice) > price
          ? Number(item.compareAtPrice)
          : undefined;

      const imgs = Array.isArray(item.images)
        ? item.images
            .map((img: unknown) => sanitizeUrl(img, "", true))
            .filter(Boolean)
            .slice(0, 8)
        : [];

      sanitized.push({
        id,
        title,
        subtitle: clampString(item.subtitle, 240, "Buyfromudochukwu Listing"),
        category: allowedCategories.has(item.category) ? item.category : "Gadgets & Tech",
        price: Math.round(price),
        compareAtPrice: compareAt ? Math.round(compareAt) : undefined,
        description: clampString(item.description, 4000),
        specs: Array.isArray(item.specs)
          ? item.specs.slice(0, 20).map((s: unknown) => clampString(s, 240)).filter(Boolean)
          : [],
        images: imgs.length > 0 ? imgs : ["/share/marketplace-collection.jpg"],
        promoVideoUrl: sanitizeUrl(item.promoVideoUrl, "", false) || undefined,
        promoType:
          item.promoType === "itel-motion-ad" || item.promoType === "custom-video"
            ? item.promoType
            : "showcase",
        inStock: Boolean(item.inStock),
        isFeatured: Boolean(item.isFeatured),
        freeDeliveryEnugu: Boolean(item.freeDeliveryEnugu),
        paymentOnDeliveryEnugu: Boolean(item.paymentOnDeliveryEnugu),
        warranty: clampString(item.warranty, 200, "Official Warranty"),
        createdAt: clampString(item.createdAt, 40, new Date().toISOString().split("T")[0]),
      });
    }

    writeJsonFile(MARKETPLACE_PRODUCTS_FILE, sanitized);
    res.json({ success: true, count: sanitized.length });
  });

  // Orders: Read/Update/Delete restricted strictly to Admin; public uses append-only /api/marketplace/order
  app.get("/api/marketplace/orders", requireAdmin, (_req, res) => {
    const orders = readJsonFile<any[]>(MARKETPLACE_ORDERS_FILE, []);
    res.json({ orders });
  });

  app.post("/api/marketplace/order", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`order:${clientIp}`, 15, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Too many order requests. Please wait a few minutes." });
      return;
    }

    const customerName = clampString(req.body?.customerName, 120);
    const phone = clampString(req.body?.phone, 40);
    const city = clampString(req.body?.city, 120);
    const address = clampString(req.body?.address, 300);
    const deliveryNotes = clampString(req.body?.deliveryNotes, 400);
    const requestedPayment = clampString(req.body?.paymentMethod, 80);
    const rawItems = req.body?.items;

    if (!customerName || !phone || !city || !address || !Array.isArray(rawItems) || rawItems.length === 0) {
      res.status(400).json({ error: "Please complete name, phone, city, address, and cart items." });
      return;
    }

    const catalog = getAuthoritativeCatalog();
    const validatedItems: { productId: string; title: string; price: number; quantity: number }[] = [];
    let allSupportEnuguCod = true;

    for (const rawItem of rawItems.slice(0, 20)) {
      const productId = clampString(rawItem?.productId, 80);
      const quantity = Math.floor(Number(rawItem?.quantity));
      if (!productId || !Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
        res.status(400).json({ error: "Invalid product quantity in order." });
        return;
      }

      const product = catalog.find((p) => p.id === productId);
      if (!product) {
        res.status(400).json({ error: "One or more selected products are no longer available." });
        return;
      }
      if (!product.inStock) {
        res.status(400).json({ error: `"${product.title}" is currently out of stock.` });
        return;
      }

      if (!product.paymentOnDeliveryEnugu) {
        allSupportEnuguCod = false;
      }

      validatedItems.push({
        productId: product.id,
        title: product.title,
        price: Number(product.price),
        quantity,
      });
    }

    const allowedPayments = new Set([
      "Payment on Delivery (Enugu - itel Power Tank)",
      "Payment on Delivery (Enugu)",
      "Bank Transfer",
      "Verified Card / Instant Transfer",
    ]);

    let finalPayment = allowedPayments.has(requestedPayment) ? requestedPayment : "Bank Transfer";
    const isEnuguDestination = city.toLowerCase().includes("enugu") || city.toLowerCase().includes("nsukka") || city.toLowerCase().includes("agbani");
    if (finalPayment.includes("Payment on Delivery") && (!allSupportEnuguCod || !isEnuguDestination)) {
      finalPayment = "Bank Transfer";
    }

    const totalAmount = validatedItems.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const newOrder = {
      id: `ord-${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`,
      orderNumber: `UDK-${crypto.randomInt(1000, 9999)}`,
      customerName,
      phone,
      city,
      address,
      deliveryNotes: deliveryNotes || undefined,
      paymentMethod: finalPayment,
      items: validatedItems,
      deliveryFee: 0,
      totalAmount,
      status: "Pending Confirmation",
      createdAt: new Date().toLocaleString(),
    };

    const existing = readJsonFile<any[]>(MARKETPLACE_ORDERS_FILE, []);
    const updated = [newOrder, ...(Array.isArray(existing) ? existing : [])];
    writeJsonFile(MARKETPLACE_ORDERS_FILE, updated);

    res.status(201).json({ success: true, order: newOrder });
  });

  app.patch("/api/marketplace/orders/:id", requireAdmin, (req, res) => {
    const orderId = clampString(req.params.id, 80);
    const status = clampString(req.body?.status, 40);
    const allowedStatuses = new Set([
      "Pending Confirmation",
      "Out for Delivery",
      "Delivered",
      "Cancelled",
    ]);
    if (!allowedStatuses.has(status)) {
      res.status(400).json({ error: "Invalid order status." });
      return;
    }

    const existing = readJsonFile<any[]>(MARKETPLACE_ORDERS_FILE, []);
    const idx = existing.findIndex((o) => o.id === orderId);
    if (idx === -1) {
      res.status(404).json({ error: "Order not found." });
      return;
    }

    existing[idx] = { ...existing[idx], status };
    writeJsonFile(MARKETPLACE_ORDERS_FILE, existing);
    res.json({ success: true, orders: existing });
  });

  app.delete("/api/marketplace/orders/:id", requireAdmin, (req, res) => {
    const orderId = clampString(req.params.id, 80);
    const existing = readJsonFile<any[]>(MARKETPLACE_ORDERS_FILE, []);
    const updated = existing.filter((o) => o.id !== orderId);
    writeJsonFile(MARKETPLACE_ORDERS_FILE, updated);
    res.json({ success: true, orders: updated });
  });

  // =========================================================================
  // CLIENT REVIEWS & PRODUCT REVIEWS (APPEND-ONLY PUBLIC + ADMIN MODERATION)
  // =========================================================================
  app.get("/api/reviews", (_req, res) => {
    const reviews = readJsonFile<any[]>(REVIEWS_FILE, []);
    res.json({ reviews: Array.isArray(reviews) ? reviews : [] });
  });

  app.post("/api/reviews/submit", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`review:${clientIp}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Too many submissions. Please wait a few minutes." });
      return;
    }

    const name = clampString(req.body?.name, 80);
    const role = clampString(req.body?.role, 80, "Client");
    const company = clampString(req.body?.company, 100);
    const comment = clampString(req.body?.comment, 1200);
    const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 5)));
    const rawUrl = clampString(req.body?.projectUrl, 240);
    const projectUrl = rawUrl && isSafeUrl(rawUrl, false) ? rawUrl : undefined;

    if (!name || !company || !comment) {
      res.status(400).json({ error: "Name, organization, and comment are required." });
      return;
    }

    const created = {
      id: `rev-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      name,
      role,
      company,
      rating,
      comment,
      projectUrl,
      submittedAt: new Date().toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    };

    const existing = readJsonFile<any[]>(REVIEWS_FILE, []);
    const updated = [created, ...(Array.isArray(existing) ? existing : [])];
    writeJsonFile(REVIEWS_FILE, updated);
    res.status(201).json({ success: true, review: created, reviews: updated });
  });

  app.delete("/api/reviews/:id", requireAdmin, (req, res) => {
    const id = clampString(req.params.id, 80);
    const existing = readJsonFile<any[]>(REVIEWS_FILE, []);
    const updated = existing.filter((r) => r.id !== id);
    writeJsonFile(REVIEWS_FILE, updated);
    res.json({ success: true, reviews: updated });
  });

  app.get("/api/product-reviews", (req, res) => {
    const productId = clampString(req.query.productId, 80);
    const all = readJsonFile<any[]>(PRODUCT_REVIEWS_FILE, []);
    const list = Array.isArray(all) ? all : [];
    res.json({
      reviews: productId ? list.filter((r) => r.productId === productId) : list,
    });
  });

  app.post("/api/product-reviews", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`prod-review:${clientIp}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Too many reviews submitted. Please try again shortly." });
      return;
    }

    const productId = clampString(req.body?.productId, 80);
    const authorName = clampString(req.body?.authorName, 80);
    const city = clampString(req.body?.city, 80);
    const comment = clampString(req.body?.comment, 1000);
    const rating = Math.min(5, Math.max(1, Math.round(Number(req.body?.rating) || 5)));

    if (!productId || !authorName || !comment) {
      res.status(400).json({ error: "Product, name, and review comment are required." });
      return;
    }

    const created = {
      id: `prv-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      productId,
      authorName,
      city: city || undefined,
      rating,
      comment,
      createdAt: new Date().toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    };

    const existing = readJsonFile<any[]>(PRODUCT_REVIEWS_FILE, []);
    const updated = [created, ...(Array.isArray(existing) ? existing : [])];
    writeJsonFile(PRODUCT_REVIEWS_FILE, updated);
    res.status(201).json({ success: true, review: created, reviews: updated });
  });

  app.delete("/api/product-reviews/:id", requireAdmin, (req, res) => {
    const id = clampString(req.params.id, 80);
    const existing = readJsonFile<any[]>(PRODUCT_REVIEWS_FILE, []);
    const updated = existing.filter((r) => r.id !== id);
    writeJsonFile(PRODUCT_REVIEWS_FILE, updated);
    res.json({ success: true, reviews: updated });
  });

  // =========================================================================
  // BLOGS / ARTICLES (REAL SERVER VIEWS, LIKES, COMMENTS & ADMIN CRUD)
  // =========================================================================
  app.get("/api/blogs", (_req, res) => {
    const blogs = getStoredBlogs().map(stripCommentEmails);
    res.json({ blogs });
  });

  app.post("/api/blogs/:id/view", (req, res) => {
    const blogId = clampString(req.params.id, 80);
    const blogs = getStoredBlogs();
    const idx = blogs.findIndex((b) => b.id === blogId);
    if (idx === -1) {
      res.status(404).json({ error: "Article not found." });
      return;
    }
    blogs[idx] = { ...blogs[idx], views: (blogs[idx].views || 0) + 1 };
    writeJsonFile(BLOG_POSTS_FILE, blogs);
    res.json({ success: true, views: blogs[idx].views, blog: stripCommentEmails(blogs[idx]) });
  });

  app.post("/api/blogs/:id/like", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`blog-like:${clientIp}`, 30, 5 * 60 * 1000)) {
      res.status(429).json({ error: "Too many reactions in a short time." });
      return;
    }
    const blogId = clampString(req.params.id, 80);
    const blogs = getStoredBlogs();
    const idx = blogs.findIndex((b) => b.id === blogId);
    if (idx === -1) {
      res.status(404).json({ error: "Article not found." });
      return;
    }
    blogs[idx] = { ...blogs[idx], likes: (blogs[idx].likes || 0) + 1 };
    writeJsonFile(BLOG_POSTS_FILE, blogs);
    res.json({ success: true, likes: blogs[idx].likes, blog: stripCommentEmails(blogs[idx]) });
  });

  app.post("/api/blogs/:id/comments", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`blog-comment:${clientIp}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Please wait a moment before posting another comment." });
      return;
    }

    const blogId = clampString(req.params.id, 80);
    const author = clampString(req.body?.author, 80);
    const rawEmail = clampString(req.body?.email, 160);
    const email = rawEmail && isValidEmail(rawEmail) ? rawEmail : "";
    const content = clampString(req.body?.content, 1500);

    if (!author || !content) {
      res.status(400).json({ error: "Name and comment content are required." });
      return;
    }

    const blogs = getStoredBlogs();
    const idx = blogs.findIndex((b) => b.id === blogId);
    if (idx === -1) {
      res.status(404).json({ error: "Article not found." });
      return;
    }

    const newComment: ServerBlogComment = {
      id: `com-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      author,
      email,
      content,
      createdAt: new Date().toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
    };

    blogs[idx] = {
      ...blogs[idx],
      comments: [...(blogs[idx].comments || []), newComment],
    };
    writeJsonFile(BLOG_POSTS_FILE, blogs);
    res.status(201).json({
      success: true,
      blog: stripCommentEmails(blogs[idx]),
      blogs: blogs.map(stripCommentEmails),
    });
  });

  app.post("/api/blogs", requireAdmin, (req, res) => {
    const title = clampString(req.body?.title, 180);
    const rawSlug = clampString(req.body?.slug, 120).replace(/[^a-zA-Z0-9-]/g, "-").toLowerCase();
    const excerpt = clampString(req.body?.excerpt, 400);
    const content = clampString(req.body?.content, 20000);
    const category = clampString(req.body?.category, 60, "Web Design");
    const readTime = clampString(req.body?.readTime, 40, "4 min read");
    const image = sanitizeUrl(req.body?.image, "/share/workstation-laptop.jpg", true);
    const tags = Array.isArray(req.body?.tags)
      ? req.body.tags.slice(0, 8).map((t: unknown) => clampString(t, 40)).filter(Boolean)
      : ["Web Engineering"];

    if (!title || !rawSlug || !content) {
      res.status(400).json({ error: "Title, slug, and article content are required." });
      return;
    }

    const newBlog: ServerBlogPost = {
      id: `blog-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      title,
      slug: rawSlug,
      excerpt: excerpt || "Engineering insights and web strategy.",
      content,
      category,
      readTime,
      date: new Date().toLocaleDateString("en-US", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
      image,
      views: 0,
      likes: 0,
      comments: [],
      tags,
    };

    const blogs = [newBlog, ...getStoredBlogs()];
    writeJsonFile(BLOG_POSTS_FILE, blogs);
    res.status(201).json({ success: true, blog: newBlog, blogs: blogs.map(stripCommentEmails) });
  });

  app.delete("/api/blogs/:id", requireAdmin, (req, res) => {
    const blogId = clampString(req.params.id, 80);
    const blogs = getStoredBlogs().filter((b) => b.id !== blogId);
    writeJsonFile(BLOG_POSTS_FILE, blogs);
    res.json({ success: true, blogs: blogs.map(stripCommentEmails) });
  });

  // =========================================================================
  // LEADS, SITE SETTINGS & SUBSCRIBERS (RLS ENFORCED)
  // =========================================================================
  interface LeadsStore {
    bookings: any[];
    contacts: any[];
    audits: any[];
    subscribers: string[];
  }

  function readLeadsStore(): LeadsStore {
    const data = readJsonFile<LeadsStore>(LEADS_DATA_FILE, {
      bookings: [],
      contacts: [],
      audits: [],
      subscribers: [],
    });
    return {
      bookings: Array.isArray(data.bookings) ? data.bookings : [],
      contacts: Array.isArray(data.contacts) ? data.contacts : [],
      audits: Array.isArray(data.audits) ? data.audits : [],
      subscribers: Array.isArray(data.subscribers) ? data.subscribers : [],
    };
  }

  app.get("/api/leads", requireAdmin, (_req, res) => {
    res.json(readLeadsStore());
  });

  app.post("/api/leads/contact", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`lead:${clientIp}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Too many submissions. Please wait a few minutes." });
      return;
    }
    const name = clampString(req.body?.name, 100);
    const email = clampString(req.body?.email, 160);
    const phone = clampString(req.body?.phone, 40);
    const subject = clampString(req.body?.subject, 120, "Inquiry");
    const message = clampString(req.body?.message, 3000);

    if (!name || !isValidEmail(email) || !message) {
      res.status(400).json({ error: "Valid name, email, and message are required." });
      return;
    }

    const record = {
      id: `ct-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      name,
      email,
      phone,
      subject,
      message,
      submittedAt: new Date().toLocaleString(),
    };

    const store = readLeadsStore();
    store.contacts.unshift(record);
    writeJsonFile(LEADS_DATA_FILE, store);
    res.status(201).json({ success: true, id: record.id });
  });

  app.post("/api/leads/audit", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`lead:${clientIp}`, 10, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Too many requests. Please wait a few minutes." });
      return;
    }
    const businessName = clampString(req.body?.businessName, 140);
    const website = clampString(req.body?.website, 240);
    const phone = clampString(req.body?.phone, 40);
    const email = clampString(req.body?.email, 160);
    const industry = clampString(req.body?.industry, 80);
    const challenges = clampString(req.body?.challenges, 2000);

    if (!businessName || !website || !isSafeUrl(website, false) || !phone || !isValidEmail(email)) {
      res.status(400).json({ error: "Valid business name, http/https website, phone, and email are required." });
      return;
    }

    const record = {
      id: `audit-${Date.now().toString(36)}-${crypto.randomBytes(2).toString("hex")}`,
      businessName,
      website,
      phone,
      email,
      industry,
      challenges,
      submittedAt: new Date().toLocaleString(),
      status: "Pending Review",
      reportId: `REQ-${crypto.randomInt(100000, 999999)}`,
    };

    const store = readLeadsStore();
    store.audits.unshift(record);
    writeJsonFile(LEADS_DATA_FILE, store);
    res.status(201).json({ success: true, audit: record });
  });

  app.post("/api/leads/newsletter", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`lead:${clientIp}`, 12, 10 * 60 * 1000)) {
      res.status(429).json({ error: "Too many requests. Please try again shortly." });
      return;
    }
    const email = clampString(req.body?.email, 160).toLowerCase();
    if (!isValidEmail(email)) {
      res.status(400).json({ error: "Please enter a valid email address." });
      return;
    }

    const store = readLeadsStore();
    if (store.subscribers.includes(email)) {
      res.status(409).json({ error: "This email address is already subscribed." });
      return;
    }
    store.subscribers.push(email);
    writeJsonFile(LEADS_DATA_FILE, store);
    res.status(201).json({ success: true });
  });

  app.delete("/api/leads/:type/:id", requireAdmin, (req, res) => {
    const type = clampString(req.params.type, 20);
    const id = clampString(req.params.id, 80);
    const store = readLeadsStore();
    if (type === "bookings") {
      store.bookings = store.bookings.filter((x) => x.id !== id);
    } else if (type === "contacts") {
      store.contacts = store.contacts.filter((x) => x.id !== id);
    } else if (type === "audits") {
      store.audits = store.audits.filter((x) => x.id !== id);
    } else {
      res.status(400).json({ error: "Invalid lead type." });
      return;
    }
    writeJsonFile(LEADS_DATA_FILE, store);
    res.json({ success: true, ...store });
  });

  const DEFAULT_SITE_SETTINGS = {
    aboutImageUrl:
      "https://res.cloudinary.com/drghjqbak/image/upload/q_auto/f_auto/v1781913441/1781783831624_3_a1uctp.jpg",
    heroImageUrl:
      "https://res.cloudinary.com/drghjqbak/image/upload/q_auto/f_auto/v1781921383/20260620_030810_tod4tg.jpg",
  };

  app.get("/api/site-settings", (_req, res) => {
    const settings = readJsonFile(SITE_SETTINGS_FILE, DEFAULT_SITE_SETTINGS);
    res.json({ settings });
  });

  app.post("/api/site-settings", requireAdmin, (req, res) => {
    const raw = req.body?.settings;
    if (!raw || typeof raw !== "object") {
      res.status(400).json({ error: "Invalid settings payload." });
      return;
    }
    const next = {
      aboutImageUrl: sanitizeUrl(raw.aboutImageUrl, DEFAULT_SITE_SETTINGS.aboutImageUrl, true),
      heroImageUrl: sanitizeUrl(raw.heroImageUrl, DEFAULT_SITE_SETTINGS.heroImageUrl, true),
    };
    writeJsonFile(SITE_SETTINGS_FILE, next);
    res.json({ success: true, settings: next });
  });

  // =========================================================================
  // VISITOR TRACKER (AUTHENTICATED MONITORING & BOUNDED PUBLIC PING)
  // =========================================================================
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.post("/api/tracker/sse-ticket", requireAdmin, (req: any, res) => {
    const ticket = crypto.randomBytes(24).toString("hex");
    sseTickets.set(ticket, {
      email: req.adminSession.sub,
      exp: Date.now() + 30 * 1000,
    });
    res.json({ ticket });
  });

  app.get("/api/tracker/live-sse", (req, res) => {
    const ticket = clampString(req.query.ticket, 100);
    const ticketEntry = ticket ? sseTickets.get(ticket) : undefined;
    if (!ticketEntry || ticketEntry.exp <= Date.now()) {
      res.status(401).json({ error: "Administrator stream authorization required." });
      return;
    }
    sseTickets.delete(ticket); // One-time ticket consumption

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    sseClients.add(res);

    const initialPayload = JSON.stringify({
      type: "sessions_list",
      data: Array.from(activeSessions.values()),
    });
    res.write(`data: ${initialPayload}\n\n`);

    req.on("close", () => {
      sseClients.delete(res);
    });
  });

  app.get("/api/tracker/sessions", requireAdmin, (_req, res) => {
    res.json(Array.from(activeSessions.values()));
  });

  app.post("/api/tracker/ping", (req, res) => {
    const clientIp = getClientIp(req);
    if (!checkRateLimit(`ping:${clientIp}`, 120, 60 * 1000)) {
      res.status(429).json({ error: "Rate limit exceeded." });
      return;
    }

    const sessionId = clampString(req.body?.sessionId, 64).replace(/[^a-zA-Z0-9_-]/g, "");
    if (!sessionId) {
      res.status(400).json({ error: "Missing session token credentials." });
      return;
    }

    const routePath = clampString(req.body?.path, 120, "/home");
    const title = clampString(req.body?.title, 120, "Udochukwu Platform");
    const action = clampString(req.body?.action, 160, "Exploring pages");
    const device = clampString(req.body?.device, 32, "Desktop");
    const screenSize = clampString(req.body?.screenSize, 32, "1920x1080");
    const scrollPercent = Math.min(100, Math.max(0, Math.round(Number(req.body?.scrollPercent) || 0)));

    const rawGeo = req.body?.geo;
    const rawSys = req.body?.system;
    const now = Date.now();
    const ipAddress =
      rawGeo && typeof rawGeo.ip === "string" && rawGeo.ip !== "127.0.0.1"
        ? clampString(rawGeo.ip, 64)
        : clientIp;

    const sanitizedGeo: GeoDetails = {
      ip: ipAddress,
      country: clampString(rawGeo?.country, 64, "Nigeria"),
      city: clampString(rawGeo?.city, 64, "Lagos"),
      region: clampString(rawGeo?.region, 64, "Lagos State"),
      org: clampString(rawGeo?.org, 100, "Local Network Provider"),
      timezone: clampString(rawGeo?.timezone, 64, "Africa/Lagos"),
      latitude: Number.isFinite(Number(rawGeo?.latitude)) ? Number(rawGeo.latitude) : 6.45,
      longitude: Number.isFinite(Number(rawGeo?.longitude)) ? Number(rawGeo.longitude) : 3.39,
      postal: clampString(rawGeo?.postal, 24, "100001"),
    };

    const sanitizedSystem: SystemDetails = {
      userAgent: clampString(rawSys?.userAgent || req.headers["user-agent"], 240, "Browser"),
      language: clampString(rawSys?.language, 24, "en-US"),
      referrer: clampString(rawSys?.referrer, 200, "Direct Link"),
      browser: clampString(rawSys?.browser, 40, "Chrome"),
      os: clampString(rawSys?.os, 40, "Windows"),
      cores: Math.min(256, Math.max(1, Math.round(Number(rawSys?.cores) || 4))),
      memory: clampString(rawSys?.memory, 24, "N/A"),
    };

    let session = activeSessions.get(sessionId);
    const logItem: SessionLog = {
      timestamp: new Date().toLocaleTimeString("en-US", { hour12: false }),
      action,
    };

    if (!session) {
      if (activeSessions.size >= MAX_ACTIVE_SESSIONS) {
        const oldestKey = activeSessions.keys().next().value;
        if (oldestKey) activeSessions.delete(oldestKey);
      }

      session = {
        sessionId,
        ip: ipAddress,
        country: sanitizedGeo.country,
        device,
        screenSize,
        path: routePath,
        title,
        lastPing: now,
        joinedAt: now,
        durationSeconds: 0,
        actions: [logItem],
        scrollPercent,
        geo: sanitizedGeo,
        system: sanitizedSystem,
      };
      activeSessions.set(sessionId, session);
    } else {
      session.lastPing = now;
      session.path = routePath || session.path;
      session.title = title || session.title;
      session.scrollPercent = scrollPercent;
      session.durationSeconds = Math.round((now - session.joinedAt) / 1000);
      session.ip = ipAddress;
      session.geo = sanitizedGeo;
      session.system = sanitizedSystem;

      if (action) {
        const lastAction = session.actions[session.actions.length - 1];
        if (!lastAction || lastAction.action !== action) {
          session.actions.push(logItem);
          if (session.actions.length > 50) {
            session.actions.shift();
          }
        }
      }
    }

    saveHistoryLog();
    res.json({ success: true });
    if (sseClients.size > 0) {
      broadcastSSE("sessions_list", Array.from(activeSessions.values()));
    }
  });

  // =========================================================================
  // AUTHENTICATED ADMIN EMAIL DISPATCH (Resend)
  // =========================================================================
  app.post("/api/send-email", requireAdmin, upload.single("attachment"), async (req, res) => {
    try {
      const to = clampString(req.body?.to, 160);
      const subject = clampString(req.body?.subject, 200);
      const message = clampString(req.body?.message, 10000);
      const file = req.file;

      if (!isValidEmail(to) || !subject || !message) {
        res.status(400).json({ error: "Valid recipient email, subject, and message are required." });
        return;
      }

      if (!process.env.RESEND_API_KEY) {
        res.status(500).json({ error: "RESEND_API_KEY is not configured on the server." });
        return;
      }

      const safeMessageHtml = escapeHtml(message).replace(/\n/g, "<br>");

      const htmlContent = `
        <div style="font-family: 'Inter', -apple-system, sans-serif; max-width: 600px; margin: 0 auto; background-color: #020617; color: #f8fafc; padding: 40px; border-radius: 8px; border: 1px solid #1e293b;">
          <h1 style="color: #ffffff; font-size: 24px; font-weight: bold; margin-bottom: 32px;">Udochukwu</h1>
          <div style="color: #e2e8f0; font-size: 16px; line-height: 1.7; margin-bottom: 40px;">
            ${safeMessageHtml}
          </div>
          <div style="margin-top: 32px; font-size: 14px; color: #94a3b8; border-top: 1px solid #1e293b; padding-top: 24px;">
            <p style="margin: 0; font-weight: 600; color: #f8fafc;">Udochukwu</p>
            <p style="margin: 4px 0 0;">Web Designer &amp; Digital Strategist</p>
            <p style="margin: 4px 0 16px;"><a href="https://udochukwu.com.ng" style="color: #3b82f6; text-decoration: none;">udochukwu.com.ng</a></p>
          </div>
        </div>
      `;

      const attachments = file
        ? [
            {
              filename: clampString(file.originalname, 120, "attachment.bin").replace(/[^a-zA-Z0-9._-]/g, "_"),
              content: file.buffer,
            },
          ]
        : [];

      const data = await resend.emails.send({
        from: "Udochukwu <hi@udochukwu.com.ng>",
        to: [to],
        subject,
        html: htmlContent,
        attachments: attachments.length > 0 ? attachments : undefined,
      });

      if (data.error) {
        console.error("Resend Error Context:", data.error);
        res.status(400).json({ error: data.error.message });
        return;
      }

      res.status(200).json({ success: true, data });
    } catch (error: any) {
      console.error("Error sending email:", error);
      res.status(500).json({ error: "Failed to send email." });
    }
  });

  // Vite middleware or production Static File Routing with dynamic OpenGraph injection
  const isHtmlPageRequest = (req: express.Request) => {
    if (req.method !== "GET") return false;
    const reqPath = req.path;
    if (
      reqPath.startsWith("/api/") ||
      reqPath.startsWith("/@") ||
      reqPath.startsWith("/src/") ||
      reqPath.startsWith("/node_modules/") ||
      reqPath.startsWith("/assets/") ||
      reqPath.startsWith("/share/")
    ) {
      return false;
    }
    return !/\.[a-zA-Z0-9]+$/.test(reqPath);
  };

  if (process.env.NODE_ENV !== "production") {
    console.log("Mounting Vite developer middlewares...");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });

    app.use(async (req, res, next) => {
      if (!isHtmlPageRequest(req)) {
        next();
        return;
      }
      try {
        const rawHtml = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
        const ogHtml = injectOpenGraphMeta(rawHtml, req);
        const transformed = await vite.transformIndexHtml(req.originalUrl, ogHtml);
        res.status(200).set({ "Content-Type": "text/html" }).end(transformed);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    console.log("Serving build assets statically in production pipeline...");
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { index: false }));
    app.get("*", (req, res) => {
      try {
        const rawHtml = fs.readFileSync(path.join(distPath, "index.html"), "utf8");
        const ogHtml = injectOpenGraphMeta(rawHtml, req);
        res.status(200).set({ "Content-Type": "text/html" }).end(ogHtml);
      } catch {
        res.sendFile(path.join(distPath, "index.html"));
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Node Full-Stack Server running on container ingress Port ${PORT}`);
  });
}

startServer();

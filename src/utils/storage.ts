import {
  BlogPost,
  ResourceItem,
  AuditSubmission,
  ContactSubmission,
  Booking,
  ClientReview,
  MarketplaceProduct,
  MarketplaceOrder,
  ProductReview,
} from '../types';
import { GENERATED_ASSETS } from './generatedAssets';

export function safeUrl(url: string | undefined, allowDataImage = false): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (
    allowDataImage &&
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function authHeaders(adminToken: string, extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...extra,
    Authorization: `Bearer ${adminToken}`,
  };
}

// Blog Posts (Zero fake view/like counts; factual prose)
export const PRELOADED_BLOGS: BlogPost[] = [
  {
    id: 'blog-1',
    title: 'Why Slow Websites Cost African Businesses Customers (And How to Fix It)',
    slug: 'why-slow-websites-cost-african-businesses',
    excerpt:
      'Most mobile visitors browse over cellular 3G/4G connections. Heavy page builders and uncompressed images cause visitors to leave before your offer even appears.',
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
    category: 'Web Design',
    readTime: '4 min read',
    date: 'June 10, 2026',
    image: GENERATED_ASSETS.productWorkstationLaptop,
    views: 0,
    likes: 0,
    comments: [],
    tags: ['Mobile Speed', 'Web Design', 'Engineering'],
  },
  {
    id: 'blog-2',
    title: 'Local SEO Foundations: Structuring Pages for High-Intent Search Queries',
    slug: 'local-seo-structuring-high-intent-queries',
    excerpt:
      'Paid ads stop bringing traffic the moment budgets pause. Learn how clean Schema markup and city-specific service pages help businesses appear in organic search.',
    content: `## Building Sustainable Search Visibility

Relying solely on paid social ads means customer inquiries drop as soon as ad spend stops. Structured Search Engine Optimization builds lasting discoverability over time.

### Targeting High-Intent Queries

Instead of chasing vague, overly broad keywords, focus on clear service + location phrasing that matches what serious buyers actually search for.

### Technical Foundations

1. **Schema Markup (JSON-LD)**: Provide search crawlers with structured business details, locations, and product metadata.
2. **Dedicated Service Pages**: Give each core offering its own focused page with clear headings and plain explanations.
3. **Clean Mobile Layout**: Ensure text is readable without horizontal scrolling or layout shifts.`,
    category: 'SEO',
    readTime: '5 min read',
    date: 'May 24, 2026',
    image: GENERATED_ASSETS.marketplaceHeroCollection,
    views: 0,
    likes: 0,
    comments: [],
    tags: ['SEO', 'Local Search', 'Architecture'],
  },
  {
    id: 'blog-3',
    title: 'Why Clear Visual Credibility Strengthens Pricing Power',
    slug: 'visual-credibility-and-pricing-power',
    excerpt:
      'Competing solely on the lowest price squeezes margins. Clear typography, fast performance, and transparent presentation help customers trust your value.',
    content: `## Moving Beyond Price Competition

Competing strictly as the cheapest option leaves thin margins and attracts rushed engagements. Customers evaluating higher-value services look closely for signs of competence and reliability.

### Reducing Perceived Risk

A visitor assesses credibility within seconds of landing on your platform:
- **Friction Points**: Broken layouts, slow pages, unclear offers, and missing contact channels create hesitation.
- **Trust Signals**: Crisp typography, honest product or project documentation, responsive speed, and transparent pricing build confidence.

When your digital presence reflects the actual standard of your work, conversations shift from haggling over price to planning execution.`,
    category: 'Business Growth',
    readTime: '4 min read',
    date: 'April 19, 2026',
    image: GENERATED_ASSETS.itelPowerTankSetup,
    views: 0,
    likes: 0,
    comments: [],
    tags: ['Branding', 'Business Strategy', 'Trust'],
  },
];

// Downloadable Resources (Starts at 0 real downloads)
export const PRELOADED_RESOURCES: ResourceItem[] = [
  {
    id: 'res-01',
    title: 'Corporate Website Planning & Scoping Blueprint',
    type: 'Template',
    description:
      'A practical project planning outline for defining pages, timelines, and technical requirements before commissioning a website build.',
    downloadUrl: 'Planning_Blueprint.pdf',
    fileSize: '1.2 MB',
    downloadCount: 0,
  },
  {
    id: 'res-02',
    title: 'Technical SEO & Performance Launch Checklist',
    type: 'Checklist',
    description:
      'A step-by-step pre-launch checklist covering semantic headings, metadata, Schema.org markup, mobile responsiveness, and asset compression.',
    downloadUrl: 'Local_SEO_Checklist.pdf',
    fileSize: '850 KB',
    downloadCount: 0,
  },
  {
    id: 'res-03',
    title: 'Direct Booking & E-Commerce Checkout Guide',
    type: 'PDF Guide',
    description:
      'Practical guidelines for structuring transparent pricing, local checkout flows, and Payment on Delivery verification for regional commerce.',
    downloadUrl: 'Direct_Commerce_Guide.pdf',
    fileSize: '1.5 MB',
    downloadCount: 0,
  },
];

// Default Marketplace Products for Buyfromudochukwu (Multi-category curated hardware & tech)
export const PRELOADED_PRODUCTS: MarketplaceProduct[] = [
  {
    id: 'prod-probook-studio-16',
    title: 'Udochukwu ProWorkstation 16" + Mechanical Keyboard Bundle',
    subtitle: 'Flagship Anodized Aluminum Creator & Engineering Laptop Setup',
    category: 'Office Systems',
    price: 1150000,
    compareAtPrice: 1320000,
    description:
      'High-performance aluminum workstation paired with a wireless tactile mechanical keyboard for software engineers, designers, and business executives. Ships nationwide via insured express courier.',
    specs: [
      '16-Inch High-Resolution Anti-Glare Display',
      '32GB Unified Memory · 1TB NVMe SSD',
      'Includes Low-Profile Wireless Mechanical Keyboard',
      'Insured Nationwide Courier Dispatch (Lagos, Abuja, Enugu & All States)',
    ],
    images: [GENERATED_ASSETS.productWorkstationLaptop],
    promoVideoUrl: '',
    promoType: 'showcase',
    inStock: true,
    isFeatured: true,
    freeDeliveryEnugu: false,
    paymentOnDeliveryEnugu: false,
    warranty: '12-Month Hardware Warranty + 7-Day Inspection Return Guarantee',
    createdAt: '2026-11-12',
  },
  {
    id: 'prod-aetheris-anc-headset',
    title: 'Aetheris Studio ANC Wireless Headphones',
    subtitle: 'Matte Gunmetal Active Noise-Cancelling Reference Headset',
    category: 'Gadgets & Tech',
    price: 145000,
    compareAtPrice: 185000,
    description:
      'Precision-tuned wireless studio headphones with adaptive noise cancellation, dual-device Bluetooth 5.3 pairing, and 45-hour battery endurance for deep work, calls, and studio mixing.',
    specs: [
      'Hybrid Active Noise Cancellation (-42dB)',
      '45-Hour Fast USB-C Battery Endurance',
      'Machined Aluminum Yokes & Memory Foam Ear Cushions',
      'Nationwide Express Delivery Across Nigeria',
    ],
    images: [GENERATED_ASSETS.productAudioHeadset],
    promoVideoUrl: '',
    promoType: 'showcase',
    inStock: true,
    isFeatured: true,
    freeDeliveryEnugu: false,
    paymentOnDeliveryEnugu: false,
    warranty: '12-Month Official Replacement Warranty',
    createdAt: '2026-11-14',
  },
  {
    id: 'prod-itel-powertank-full',
    title: 'itel Power Tank Full Setup (500W ESS + 300W Solar + 20m Cable)',
    subtitle: 'itel IESS-05K10N 1000Wh LiFePO4 Solar Generator · 300W Monocrystalline Panel · 20m Cable',
    category: 'Power & Solar',
    price: 550000,
    compareAtPrice: 696000,
    description:
      'Complete plug-and-play itel IESS-05K10N 3-in-1 Solar Energy Storage System (500W Pure Sine Wave Hybrid Inverter + 400W MPPT Solar Controller + 1,000Wh Class-A LiFePO4 Battery rated for 6,000+ cycles / 8–10 years). Bundled complete with a 300W Monocrystalline Solar Panel and 20m Heavy-Duty Solar Extension Cable (not sold separately!). Includes Free Doorstep Delivery & Payment on Delivery across Enugu cities after live testing.',
    specs: [
      '500W Pure Sine Wave Hybrid Inverter (600W Surge) — Safe for TV, Laptop, Fan & Inverter Freezer',
      '1,000Wh Class-A LiFePO4 Lithium Battery — 6,000+ Life Cycles (8–10 Years)',
      'Includes 300W Monocrystalline Solar Panel + 20m Heavy-Duty Solar Cable',
      'Built-in 400W (11–60V) MPPT Controller · Dual PV + Grid Fast Charge (0–100% in 2 Hrs)',
      'Ultra-Fast <20ms UPS Switchover · Quiet <45dB Cooling · Weight: 5kg',
      'Box Includes: itel IESS-05K10P, 300W Panel, 20m Cable, AC & Solar Cables, Fuse, 2-Yr Warranty Card',
      'Enugu Exclusive: Free Delivery & Payment on Delivery After Live Testing',
    ],
    images: [
      GENERATED_ASSETS.itelPowerTankSetup,
      GENERATED_ASSETS.itelPowerTankDetail,
      GENERATED_ASSETS.itelSolarPanelKit,
      GENERATED_ASSETS.itelFbAdFlyer,
      GENERATED_ASSETS.itelEnuguFlyer,
    ],
    promoVideoUrl: '',
    promoType: 'itel-motion-ad',
    inStock: true,
    isFeatured: true,
    freeDeliveryEnugu: true,
    paymentOnDeliveryEnugu: true,
    warranty: '2-Year Official itel Replacement Warranty + Live Enugu Doorstep Testing Before Payment',
    createdAt: '2026-11-01',
  },
  {
    id: 'prod-forge-usbc-dock',
    title: 'Forge Dock Pro 12-in-1 Desktop Hub',
    subtitle: 'CNC Machined Aluminum Thunderbolt / USB-C Workstation Dock',
    category: 'Accessories',
    price: 78000,
    compareAtPrice: 95000,
    description:
      'Upgrade single-cable laptop setups with dual 4K display output, 100W Power Delivery pass-through, Gigabit Ethernet, and ultra-fast SD/microSD readers in a solid CNC aluminum chassis.',
    specs: [
      '100W USB-C Power Delivery Pass-Through',
      'Dual 4K HDMI + 10Gbps Data Ports',
      'UHS-II SD & MicroSD Card Readers',
      'Braided Shielded Host Cable Included',
    ],
    images: [GENERATED_ASSETS.productUsbcDock],
    promoVideoUrl: '',
    promoType: 'showcase',
    inStock: true,
    isFeatured: false,
    freeDeliveryEnugu: false,
    paymentOnDeliveryEnugu: false,
    warranty: '12-Month Hardware Replacement Warranty',
    createdAt: '2026-11-16',
  },
  {
    id: 'prod-solar-inverter-unit',
    title: 'Hybrid Solar Inverter Backup Unit',
    subtitle: 'Wall-Mounted Pure Sine Wave Inverter for Homes & Offices',
    category: 'Power & Solar',
    price: 420000,
    compareAtPrice: 480000,
    description:
      'Compact pure sine wave hybrid inverter unit designed for steady office and residential backup power. Clean digital status panel with overload protection and fast grid/solar changeover.',
    specs: [
      'Pure Sine Wave Output',
      'Digital LCD Monitoring Display',
      'Surge & Overload Protection',
      'Nationwide Freight Dispatch Available',
    ],
    images: [GENERATED_ASSETS.solarInverter],
    promoVideoUrl: '',
    promoType: 'showcase',
    inStock: true,
    isFeatured: false,
    freeDeliveryEnugu: false,
    paymentOnDeliveryEnugu: false,
    warranty: '12-Month Hardware Warranty',
    createdAt: '2026-11-05',
  },
];

// --- MARKETPLACE PRODUCTS (PUBLIC READ + ADMIN WRITE) ---
export const getMarketplaceProducts = (): MarketplaceProduct[] => {
  try {
    const stored = localStorage.getItem('vxt_marketplace_products');
    if (!stored) return PRELOADED_PRODUCTS;
    const parsed = JSON.parse(stored) as MarketplaceProduct[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : PRELOADED_PRODUCTS;
  } catch {
    return PRELOADED_PRODUCTS;
  }
};

export const syncMarketplaceProductsFromServer = async (): Promise<MarketplaceProduct[]> => {
  const local = getMarketplaceProducts();
  try {
    const prodRes = await fetch('/api/marketplace/products');
    if (prodRes.ok) {
      const data = await prodRes.json();
      if (Array.isArray(data.products) && data.products.length > 0) {
        localStorage.setItem('vxt_marketplace_products', JSON.stringify(data.products));
        return data.products;
      }
    }
  } catch {
    // fallback silently
  }
  return local;
};

export const persistMarketplaceProductsServer = async (
  products: MarketplaceProduct[],
  adminToken: string
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/marketplace/products', {
      method: 'POST',
      headers: authHeaders(adminToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ products }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data.error || 'Failed to save products.' };
    }
    localStorage.setItem('vxt_marketplace_products', JSON.stringify(products));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while saving products.' };
  }
};

// --- MARKETPLACE ORDERS (PUBLIC APPEND-ONLY CHECKOUT + ADMIN MANAGEMENT) ---
export const submitMarketplaceOrder = async (payload: {
  customerName: string;
  phone: string;
  city: string;
  address: string;
  paymentMethod: MarketplaceOrder['paymentMethod'];
  items: { productId: string; quantity: number }[];
  deliveryNotes?: string;
}): Promise<{ ok: boolean; order?: MarketplaceOrder; error?: string }> => {
  try {
    const res = await fetch('/api/marketplace/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.order) {
      return { ok: false, error: data.error || 'Unable to place order right now.' };
    }
    return { ok: true, order: data.order as MarketplaceOrder };
  } catch {
    return { ok: false, error: 'Network error while placing order.' };
  }
};

export const fetchAdminOrders = async (adminToken: string): Promise<MarketplaceOrder[]> => {
  try {
    const res = await fetch('/api/marketplace/orders', {
      headers: authHeaders(adminToken),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.orders) ? data.orders : [];
  } catch {
    return [];
  }
};

export const updateOrderStatusServer = async (
  orderId: string,
  status: MarketplaceOrder['status'],
  adminToken: string
): Promise<{ ok: boolean; orders?: MarketplaceOrder[]; error?: string }> => {
  try {
    const res = await fetch(`/api/marketplace/orders/${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: authHeaders(adminToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to update order.' };
    return { ok: true, orders: Array.isArray(data.orders) ? data.orders : [] };
  } catch {
    return { ok: false, error: 'Network error while updating order.' };
  }
};

export const deleteOrderServer = async (
  orderId: string,
  adminToken: string
): Promise<{ ok: boolean; orders?: MarketplaceOrder[]; error?: string }> => {
  try {
    const res = await fetch(`/api/marketplace/orders/${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
      headers: authHeaders(adminToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to delete order.' };
    return { ok: true, orders: Array.isArray(data.orders) ? data.orders : [] };
  } catch {
    return { ok: false, error: 'Network error while deleting order.' };
  }
};

// --- PER-PRODUCT RATINGS & REVIEWS ---
export const fetchProductReviewsServer = async (productId?: string): Promise<ProductReview[]> => {
  try {
    const query = productId ? `?productId=${encodeURIComponent(productId)}` : '';
    const res = await fetch(`/api/product-reviews${query}`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.reviews) ? data.reviews : [];
  } catch {
    return [];
  }
};

export const submitProductReviewServer = async (
  review: Omit<ProductReview, 'id' | 'createdAt'>
): Promise<{ ok: boolean; reviews?: ProductReview[]; error?: string }> => {
  try {
    const res = await fetch('/api/product-reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(review),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Unable to save review.' };
    return { ok: true, reviews: Array.isArray(data.reviews) ? data.reviews : [] };
  } catch {
    return { ok: false, error: 'Network error submitting review.' };
  }
};

export const deleteProductReviewServer = async (
  reviewId: string,
  adminToken: string
): Promise<{ ok: boolean; reviews?: ProductReview[]; error?: string }> => {
  try {
    const res = await fetch(`/api/product-reviews/${encodeURIComponent(reviewId)}`, {
      method: 'DELETE',
      headers: authHeaders(adminToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to delete review.' };
    return { ok: true, reviews: Array.isArray(data.reviews) ? data.reviews : [] };
  } catch {
    return { ok: false, error: 'Network error deleting review.' };
  }
};

// --- CLIENT REVIEWS (PUBLIC APPEND-ONLY + ADMIN MODERATION) ---
export const fetchClientReviewsServer = async (): Promise<ClientReview[]> => {
  try {
    const res = await fetch('/api/reviews');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.reviews) ? data.reviews : [];
  } catch {
    return [];
  }
};

export const submitClientReviewServer = async (
  review: Omit<ClientReview, 'id' | 'submittedAt'>
): Promise<{ ok: boolean; reviews?: ClientReview[]; error?: string }> => {
  try {
    const res = await fetch('/api/reviews/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(review),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Unable to submit review.' };
    return { ok: true, reviews: Array.isArray(data.reviews) ? data.reviews : [] };
  } catch {
    return { ok: false, error: 'Network error submitting review.' };
  }
};

export const deleteClientReviewServer = async (
  id: string,
  adminToken: string
): Promise<{ ok: boolean; reviews?: ClientReview[]; error?: string }> => {
  try {
    const res = await fetch(`/api/reviews/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(adminToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to delete review.' };
    return { ok: true, reviews: Array.isArray(data.reviews) ? data.reviews : [] };
  } catch {
    return { ok: false, error: 'Network error deleting review.' };
  }
};

// --- BLOGS (REAL SERVER VIEWS, LIKES, COMMENTS & ADMIN CRUD) ---
export const getBlogs = (): BlogPost[] => {
  try {
    const stored = localStorage.getItem('vxt_blogs');
    if (!stored) return PRELOADED_BLOGS;
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : PRELOADED_BLOGS;
  } catch {
    return PRELOADED_BLOGS;
  }
};

export const fetchBlogsServer = async (): Promise<BlogPost[]> => {
  const fallback = getBlogs();
  try {
    const res = await fetch('/api/blogs');
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.blogs) && data.blogs.length > 0) {
        localStorage.setItem('vxt_blogs', JSON.stringify(data.blogs));
        return data.blogs;
      }
    }
  } catch {
    // silent fallback
  }
  return fallback;
};

export const recordBlogViewServer = async (blogId: string): Promise<BlogPost | null> => {
  try {
    const res = await fetch(`/api/blogs/${encodeURIComponent(blogId)}/view`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.blog || null;
  } catch {
    return null;
  }
};

export const likeBlogServer = async (blogId: string): Promise<BlogPost | null> => {
  try {
    const res = await fetch(`/api/blogs/${encodeURIComponent(blogId)}/like`, {
      method: 'POST',
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.blog || null;
  } catch {
    return null;
  }
};

export const postBlogCommentServer = async (
  blogId: string,
  comment: { author: string; email?: string; content: string }
): Promise<{ ok: boolean; blog?: BlogPost; blogs?: BlogPost[]; error?: string }> => {
  try {
    const res = await fetch(`/api/blogs/${encodeURIComponent(blogId)}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(comment),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to post comment.' };
    return { ok: true, blog: data.blog, blogs: data.blogs };
  } catch {
    return { ok: false, error: 'Network error posting comment.' };
  }
};

export const createBlogServer = async (
  blog: Omit<BlogPost, 'id' | 'views' | 'likes' | 'comments' | 'date'>,
  adminToken: string
): Promise<{ ok: boolean; blogs?: BlogPost[]; error?: string }> => {
  try {
    const res = await fetch('/api/blogs', {
      method: 'POST',
      headers: authHeaders(adminToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify(blog),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to create blog post.' };
    return { ok: true, blogs: data.blogs };
  } catch {
    return { ok: false, error: 'Network error creating blog post.' };
  }
};

export const deleteBlogServer = async (
  blogId: string,
  adminToken: string
): Promise<{ ok: boolean; blogs?: BlogPost[]; error?: string }> => {
  try {
    const res = await fetch(`/api/blogs/${encodeURIComponent(blogId)}`, {
      method: 'DELETE',
      headers: authHeaders(adminToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to delete article.' };
    return { ok: true, blogs: data.blogs };
  } catch {
    return { ok: false, error: 'Network error deleting article.' };
  }
};

// --- LEADS & SUBSCRIBERS (PUBLIC SUBMIT + ADMIN READ/DELETE) ---
export interface AdminLeadsPayload {
  bookings: Booking[];
  contacts: ContactSubmission[];
  audits: AuditSubmission[];
  subscribers: string[];
}

export const fetchAdminLeadsServer = async (adminToken: string): Promise<AdminLeadsPayload> => {
  try {
    const res = await fetch('/api/leads', {
      headers: authHeaders(adminToken),
    });
    if (!res.ok) return { bookings: [], contacts: [], audits: [], subscribers: [] };
    const data = await res.json();
    return {
      bookings: Array.isArray(data.bookings) ? data.bookings : [],
      contacts: Array.isArray(data.contacts) ? data.contacts : [],
      audits: Array.isArray(data.audits) ? data.audits : [],
      subscribers: Array.isArray(data.subscribers) ? data.subscribers : [],
    };
  } catch {
    return { bookings: [], contacts: [], audits: [], subscribers: [] };
  }
};

export const submitContactServer = async (
  c: Omit<ContactSubmission, 'id' | 'submittedAt'>
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/leads/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(c),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Unable to submit inquiry.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error submitting inquiry.' };
  }
};

export const submitAuditServer = async (
  a: Omit<AuditSubmission, 'id' | 'submittedAt' | 'status'>
): Promise<{ ok: boolean; audit?: AuditSubmission; error?: string }> => {
  try {
    const res = await fetch('/api/leads/audit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(a),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Unable to submit audit request.' };
    return { ok: true, audit: data.audit as AuditSubmission };
  } catch {
    return { ok: false, error: 'Network error submitting audit request.' };
  }
};

export const subscribeNewsletterServer = async (
  email: string
): Promise<{ ok: boolean; error?: string }> => {
  try {
    const res = await fetch('/api/leads/newsletter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Subscription failed.' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error subscribing.' };
  }
};

export const deleteLeadServer = async (
  type: 'bookings' | 'contacts' | 'audits',
  id: string,
  adminToken: string
): Promise<{ ok: boolean; leads?: AdminLeadsPayload; error?: string }> => {
  try {
    const res = await fetch(`/api/leads/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: authHeaders(adminToken),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to delete lead.' };
    return {
      ok: true,
      leads: {
        bookings: Array.isArray(data.bookings) ? data.bookings : [],
        contacts: Array.isArray(data.contacts) ? data.contacts : [],
        audits: Array.isArray(data.audits) ? data.audits : [],
        subscribers: Array.isArray(data.subscribers) ? data.subscribers : [],
      },
    };
  } catch {
    return { ok: false, error: 'Network error deleting lead.' };
  }
};

// --- SITE SETTINGS ---
export interface SiteSettings {
  aboutImageUrl: string;
  heroImageUrl: string;
}

const DEFAULT_SETTINGS: SiteSettings = {
  aboutImageUrl:
    'https://res.cloudinary.com/drghjqbak/image/upload/q_auto/f_auto/v1781913441/1781783831624_3_a1uctp.jpg',
  heroImageUrl:
    'https://res.cloudinary.com/drghjqbak/image/upload/q_auto/f_auto/v1781921383/20260620_030810_tod4tg.jpg',
};

export const getSiteSettings = (): SiteSettings => {
  try {
    const s = localStorage.getItem('vxt_site_settings');
    const parsed = s ? JSON.parse(s) : DEFAULT_SETTINGS;
    return {
      aboutImageUrl: safeUrl(parsed.aboutImageUrl, true) || DEFAULT_SETTINGS.aboutImageUrl,
      heroImageUrl: safeUrl(parsed.heroImageUrl, true) || DEFAULT_SETTINGS.heroImageUrl,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

export const fetchSiteSettingsServer = async (): Promise<SiteSettings> => {
  try {
    const res = await fetch('/api/site-settings');
    if (res.ok) {
      const data = await res.json();
      if (data?.settings) {
        const clean: SiteSettings = {
          aboutImageUrl: safeUrl(data.settings.aboutImageUrl, true) || DEFAULT_SETTINGS.aboutImageUrl,
          heroImageUrl: safeUrl(data.settings.heroImageUrl, true) || DEFAULT_SETTINGS.heroImageUrl,
        };
        localStorage.setItem('vxt_site_settings', JSON.stringify(clean));
        return clean;
      }
    }
  } catch {
    // fallback
  }
  return getSiteSettings();
};

export const saveSiteSettingsServer = async (
  settings: SiteSettings,
  adminToken: string
): Promise<{ ok: boolean; settings?: SiteSettings; error?: string }> => {
  try {
    const res = await fetch('/api/site-settings', {
      method: 'POST',
      headers: authHeaders(adminToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ settings }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to update site settings.' };
    if (data.settings) {
      localStorage.setItem('vxt_site_settings', JSON.stringify(data.settings));
    }
    return { ok: true, settings: data.settings };
  } catch {
    return { ok: false, error: 'Network error saving site settings.' };
  }
};

// --- PROMOTIONAL AD & FACEBOOK CAMPAIGN CONFIG (ADMIN MANAGED) ---
export interface PromoAdHighlight {
  id: string;
  badge: string;
  line: string;
}

export interface PromoAdConfig {
  enabled: boolean;
  targetProductId: string;
  sharePath: string;
  badgeLabel: string;
  tickerLabel: string;
  brandLine: string;
  headline: string;
  priceDisplay: string;
  comparePriceDisplay: string;
  primaryCtaLabel: string;
  secondaryCtaLabel: string;
  minimizedTitle: string;
  minimizedSubtitle: string;
  flyerImage: string;
  fbOgTitle: string;
  fbOgDescription: string;
  fbPosterImage: string;
  highlights: PromoAdHighlight[];
}

export const DEFAULT_PROMO_AD_CONFIG: PromoAdConfig = {
  enabled: true,
  targetProductId: 'prod-itel-powertank-full',
  sharePath: '/ad/itel-enugu',
  badgeLabel: '21% OFF',
  tickerLabel: 'itel Flash',
  brandLine: 'itel Energy × Buyfromudochukwu',
  headline: '500W ESS + 300W Panel + 20m Cable',
  priceDisplay: '₦550,000',
  comparePriceDisplay: '₦696,000',
  primaryCtaLabel: 'Claim ₦550k COD',
  secondaryCtaLabel: 'View Item',
  minimizedTitle: '21% OFF · itel 500W + Solar',
  minimizedSubtitle: '₦550,000 · Enugu Free COD',
  flyerImage: GENERATED_ASSETS.itelEnuguFlyer,
  fbOgTitle: '21% OFF Flash Sale: itel Power Tank Full Setup (500W ESS + 300W Solar + 20m Cable) — ₦550,000',
  fbOgDescription:
    'Save ₦146,000 (was ₦696,000). Complete 500W/1000Wh LiFePO4 Power Tank + 300W Solar Panel + 20m Cable. Free Enugu doorstep delivery & Pay on Delivery after live testing!',
  fbPosterImage: '/share/itel-fb-ad-flyer.jpg',
  highlights: [
    {
      id: 'deal',
      badge: '₦146,000 Off · 21% Sponsored Flash Sale',
      line: 'Keep TV, Fan, Laptop & Freezer ON in Silence — ₦550,000',
    },
    {
      id: 'bundle',
      badge: '300W Solar Panel + 20m Cable Included',
      line: 'Complete 3-in-1 Box Ready to Mount From Roof to Room.',
    },
    {
      id: 'enugu',
      badge: 'Enugu Cities · ₦0 Delivery Fee',
      line: 'Test Live With Your Appliances at Your Gate Before Paying.',
    },
    {
      id: 'warranty',
      badge: '6,000+ Cycles · 2-Year Warranty',
      line: 'Zero Fuel Queues, Zero Noise — Official Replacement Cover.',
    },
  ],
};

export const getPromoAdConfig = (): PromoAdConfig => {
  try {
    const raw = localStorage.getItem('vxt_promo_ad_config');
    if (!raw) return DEFAULT_PROMO_AD_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_PROMO_AD_CONFIG,
      ...parsed,
      flyerImage: safeUrl(parsed.flyerImage, true) || DEFAULT_PROMO_AD_CONFIG.flyerImage,
      fbPosterImage: safeUrl(parsed.fbPosterImage, true) || DEFAULT_PROMO_AD_CONFIG.fbPosterImage,
      highlights:
        Array.isArray(parsed.highlights) && parsed.highlights.length > 0
          ? parsed.highlights
          : DEFAULT_PROMO_AD_CONFIG.highlights,
    };
  } catch {
    return DEFAULT_PROMO_AD_CONFIG;
  }
};

export const savePromoAdConfigServer = async (
  config: PromoAdConfig,
  adminToken: string
): Promise<{ ok: boolean; config?: PromoAdConfig; error?: string }> => {
  try {
    const res = await fetch('/api/ad-config', {
      method: 'POST',
      headers: authHeaders(adminToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ config }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || 'Failed to save promo configuration.' };
    const merged: PromoAdConfig = {
      ...DEFAULT_PROMO_AD_CONFIG,
      ...(data.config || config),
    };
    localStorage.setItem('vxt_promo_ad_config', JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent('vxt-ad-config-updated', { detail: merged }));
    return { ok: true, config: merged };
  } catch {
    return { ok: false, error: 'Network error saving promo configuration.' };
  }
};

export const syncPromoAdConfigFromServer = async (): Promise<PromoAdConfig> => {
  const local = getPromoAdConfig();
  try {
    const res = await fetch('/api/ad-config');
    if (res.ok) {
      const data = await res.json();
      if (data && data.config && typeof data.config === 'object') {
        const merged: PromoAdConfig = {
          ...DEFAULT_PROMO_AD_CONFIG,
          ...data.config,
          flyerImage: safeUrl(data.config.flyerImage, true) || DEFAULT_PROMO_AD_CONFIG.flyerImage,
          fbPosterImage: safeUrl(data.config.fbPosterImage, true) || DEFAULT_PROMO_AD_CONFIG.fbPosterImage,
          highlights:
            Array.isArray(data.config.highlights) && data.config.highlights.length > 0
              ? data.config.highlights
              : DEFAULT_PROMO_AD_CONFIG.highlights,
        };
        localStorage.setItem('vxt_promo_ad_config', JSON.stringify(merged));
        window.dispatchEvent(new CustomEvent('vxt-ad-config-updated', { detail: merged }));
        return merged;
      }
    }
  } catch {
    // Fallback to local config
  }
  return local;
};

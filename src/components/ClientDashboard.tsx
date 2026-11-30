import React, { useState, useEffect, useCallback } from 'react';
import { useSettings } from '../context/ThemeContext';
import {
  getMarketplaceProducts,
  syncMarketplaceProductsFromServer,
  persistMarketplaceProductsServer,
  fetchAdminOrders,
  updateOrderStatusServer,
  deleteOrderServer,
  fetchProductReviewsServer,
  deleteProductReviewServer,
  fetchAdminLeadsServer,
  deleteLeadServer,
  fetchBlogsServer,
  createBlogServer,
  deleteBlogServer,
  fetchClientReviewsServer,
  deleteClientReviewServer,
  fetchSiteSettingsServer,
  saveSiteSettingsServer,
  PromoAdConfig,
  DEFAULT_PROMO_AD_CONFIG,
  getPromoAdConfig,
  savePromoAdConfigServer,
  syncPromoAdConfigFromServer,
  safeUrl,
} from '../utils/storage';
import {
  LayoutDashboard,
  Package,
  Inbox,
  FileEdit,
  LineChart,
  Lock,
  KeyRound,
  LogOut,
  Copy,
  Trash2,
  Paperclip,
  AlertTriangle,
  Pencil,
  Save,
  Upload,
  ShieldCheck,
} from 'lucide-react';
import VisitorTracker from './VisitorTracker';
import AIConversionMonitor from './AIConversionMonitor';
import {
  MarketplaceOrder,
  MarketplaceProduct,
  ClientReview,
  ProductReview,
  BlogPost,
} from '../types';
import { GENERATED_ASSETS } from '../utils/generatedAssets';

type AdminPage = 'overview' | 'marketplace' | 'leads' | 'content' | 'analytics';

export default function ClientDashboard() {
  const { isWhatsAppEnabled, toggleWhatsApp } = useSettings();

  // Strictly in-memory session token (never persisted in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [needsClaim, setNeedsClaim] = useState(false);

  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [errorText, setErrorText] = useState('');

  // Multi-page navigation state
  const [activeSection, setActiveSection] = useState<AdminPage>('overview');
  const [marketSubTab, setMarketSubTab] = useState<'orders' | 'products' | 'addProduct' | 'ads'>('orders');
  const [leadsSubTab, setLeadsSubTab] = useState<'bookings' | 'contacts' | 'audits' | 'subscribers'>('bookings');
  const [contentSubTab, setContentSubTab] = useState<'blog' | 'reviews' | 'assets'>('blog');
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'visitors' | 'funnel' | 'email' | 'webhooks'>('visitors');

  // Inline notification banner
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const showNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setNotice({ text, type });
    setTimeout(() => setNotice(null), 4000);
  };

  // Data States
  const [bookings, setBookings] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [audits, setAudits] = useState<any[]>([]);
  const [subscribers, setSubscribers] = useState<string[]>([]);
  const [blogs, setBlogs] = useState<BlogPost[]>([]);
  const [reviews, setReviews] = useState<ClientReview[]>([]);
  const [productReviews, setProductReviews] = useState<ProductReview[]>([]);
  const [products, setProducts] = useState<MarketplaceProduct[]>(() => getMarketplaceProducts());
  const [orders, setOrders] = useState<MarketplaceOrder[]>([]);

  // Blog Form
  const [newBlog, setNewBlog] = useState({
    title: '',
    slug: '',
    excerpt: '',
    content: '',
    category: 'Web Design' as BlogPost['category'],
    readTime: '',
    image: '',
    tags: '',
  });

  // Marketplace Add Product Form
  const [newProd, setNewProd] = useState({
    title: '',
    subtitle: '',
    category: 'Power & Solar' as MarketplaceProduct['category'],
    price: '',
    compareAtPrice: '',
    description: '',
    specs: '',
    imageUrl: '',
    promoVideoUrl: '',
    warranty: 'Official Manufacturer Warranty',
    freeDeliveryEnugu: false,
    paymentOnDeliveryEnugu: false,
  });

  // Admin Product Edit State (Lives strictly in /admin console)
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [editProdForm, setEditProdForm] = useState({
    title: '',
    subtitle: '',
    category: 'Power & Solar' as MarketplaceProduct['category'],
    price: '',
    compareAtPrice: '',
    description: '',
    specs: '',
    primaryImage: '',
    secondaryImage: '',
    promoVideoUrl: '',
    warranty: '',
    inStock: true,
    freeDeliveryEnugu: false,
    paymentOnDeliveryEnugu: false,
  });

  // Site Assets & Webhooks
  const [siteSettings, setSiteSettings] = useState({
    aboutImageUrl: '',
    heroImageUrl: '',
  });
  const [discordWebhookUrl, setDiscordWebhookUrl] = useState(
    () => localStorage.getItem('vxt_discord_webhook_url') || ''
  );
  const [discordEnabled, setDiscordEnabled] = useState(
    () => localStorage.getItem('vxt_discord_webhook_enabled') === 'true'
  );

  // Promotional Ad & Admin Facebook Share Kit State
  const [promoAdForm, setPromoAdForm] = useState<PromoAdConfig>(() => getPromoAdConfig());
  const [fbShareProductId, setFbShareProductId] = useState<string>('prod-itel-powertank-full');
  const [copiedFbKey, setCopiedFbKey] = useState<string>('');

  // Email Sender
  const [emailTo, setEmailTo] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailMessage, setEmailMessage] = useState('');
  const [emailAttachment, setEmailAttachment] = useState<File | null>(null);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Check whether first-run setup claim is required
  useEffect(() => {
    let active = true;
    fetch('/api/admin/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setNeedsClaim(Boolean(data.needsClaim));
        if (data.configuredEmailHint && !emailInput) {
          setEmailInput(String(data.configuredEmailHint));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const reloadAllData = useCallback(async (token: string) => {
    const [
      syncedProducts,
      adminOrders,
      leadsData,
      blogsList,
      clientRevs,
      prodRevs,
      settingsData,
      promoCfg,
    ] = await Promise.all([
      syncMarketplaceProductsFromServer(),
      fetchAdminOrders(token),
      fetchAdminLeadsServer(token),
      fetchBlogsServer(),
      fetchClientReviewsServer(),
      fetchProductReviewsServer(),
      fetchSiteSettingsServer(),
      syncPromoAdConfigFromServer(),
    ]);

    setProducts(syncedProducts);
    setOrders(adminOrders);
    setBookings(leadsData.bookings);
    setContacts(leadsData.contacts);
    setAudits(leadsData.audits);
    setSubscribers(leadsData.subscribers);
    setBlogs(blogsList);
    setReviews(clientRevs);
    setProductReviews(prodRevs);
    setSiteSettings(settingsData);
    setPromoAdForm(promoCfg);
  }, []);

  useEffect(() => {
    if (adminToken) {
      reloadAllData(adminToken);
    }
  }, [adminToken, reloadAllData]);

  const handleAdminAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = emailInput.trim().toLowerCase();
    const password = passwordInput;

    if (!email || !password) {
      setErrorText('Enter your administrator email and access key.');
      return;
    }

    if (needsClaim) {
      if (password.length < 8) {
        setErrorText('Access key must be at least 8 characters.');
        return;
      }
      if (password !== confirmPasswordInput) {
        setErrorText('Access keys do not match.');
        return;
      }
    }

    setErrorText('');
    setIsAuthenticating(true);
    try {
      const endpoint = needsClaim ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setErrorText(data.error || 'Authentication failed.');
        return;
      }
      setNeedsClaim(false);
      setAdminToken(data.token);
      setAdminEmail(data.email || email);
      setPasswordInput('');
      setConfirmPasswordInput('');
    } catch {
      setErrorText('Network error while signing in.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleAdminLogout = async () => {
    const token = adminToken;
    setAdminToken(null);
    setAdminEmail('');
    setPasswordInput('');
    setOrders([]);
    setBookings([]);
    setContacts([]);
    setAudits([]);
    setSubscribers([]);
    if (token) {
      fetch('/api/admin/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  };

  const handleProductImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoad: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoad(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const numericPrice = Number(newProd.price.replace(/[^0-9.]/g, ''));
    if (!newProd.title.trim() || !numericPrice || !newProd.description.trim()) {
      showNotice('Enter product title, valid price, and description.', 'error');
      return;
    }

    const compareVal = newProd.compareAtPrice
      ? Number(newProd.compareAtPrice.replace(/[^0-9.]/g, ''))
      : undefined;

    const specsArr = newProd.specs
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter(Boolean);

    const createdProduct: MarketplaceProduct = {
      id: `prod-${Date.now().toString(36)}`,
      title: newProd.title.trim(),
      subtitle: newProd.subtitle.trim() || 'Official Buyfromudochukwu Listing',
      category: newProd.category,
      price: numericPrice,
      compareAtPrice: compareVal && compareVal > numericPrice ? compareVal : undefined,
      description: newProd.description.trim(),
      specs: specsArr.length > 0 ? specsArr : ['Verified Quality', 'Enugu Delivery Available'],
      images: [safeUrl(newProd.imageUrl, true) || GENERATED_ASSETS.itelPowerTankDetail],
      promoVideoUrl: safeUrl(newProd.promoVideoUrl, false) || undefined,
      promoType: safeUrl(newProd.promoVideoUrl, false) ? 'custom-video' : 'showcase',
      inStock: true,
      isFeatured: false,
      freeDeliveryEnugu: newProd.freeDeliveryEnugu,
      paymentOnDeliveryEnugu: newProd.paymentOnDeliveryEnugu,
      warranty: newProd.warranty.trim() || 'Official Warranty',
      createdAt: new Date().toISOString().split('T')[0],
    };

    const updated = [createdProduct, ...products];
    const result = await persistMarketplaceProductsServer(updated, adminToken);
    if (!result.ok) {
      showNotice(result.error || 'Failed to publish product.', 'error');
      return;
    }

    setProducts(updated);
    setNewProd({
      title: '',
      subtitle: '',
      category: 'Power & Solar',
      price: '',
      compareAtPrice: '',
      description: '',
      specs: '',
      imageUrl: '',
      promoVideoUrl: '',
      warranty: 'Official Manufacturer Warranty',
      freeDeliveryEnugu: false,
      paymentOnDeliveryEnugu: false,
    });
    setMarketSubTab('products');
    showNotice('Product published to Buyfromudochukwu marketplace.');
  };

  const openProductEditor = (prod: MarketplaceProduct) => {
    setEditingProductId(prod.id);
    setEditProdForm({
      title: prod.title,
      subtitle: prod.subtitle,
      category: prod.category,
      price: String(prod.price),
      compareAtPrice: prod.compareAtPrice ? String(prod.compareAtPrice) : '',
      description: prod.description,
      specs: (prod.specs || []).join('\n'),
      primaryImage: prod.images?.[0] || '',
      secondaryImage: prod.images?.[1] || '',
      promoVideoUrl: prod.promoVideoUrl || '',
      warranty: prod.warranty || '',
      inStock: prod.inStock,
      freeDeliveryEnugu: prod.freeDeliveryEnugu,
      paymentOnDeliveryEnugu: prod.paymentOnDeliveryEnugu,
    });
  };

  const handleSaveEditedProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !editingProductId) return;
    const numericPrice = Number(editProdForm.price.replace(/[^0-9.]/g, ''));
    if (!editProdForm.title.trim() || !numericPrice || !editProdForm.description.trim()) {
      showNotice('Product title, valid price, and description are required.', 'error');
      return;
    }

    const numericCompare = editProdForm.compareAtPrice
      ? Number(editProdForm.compareAtPrice.replace(/[^0-9.]/g, ''))
      : undefined;

    const existingTarget = products.find((p) => p.id === editingProductId);
    if (!existingTarget) return;

    const imagesList = [editProdForm.primaryImage.trim(), editProdForm.secondaryImage.trim()]
      .map((u) => safeUrl(u, true))
      .filter(Boolean);
    const specsList = editProdForm.specs
      .split(/\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const updatedItem: MarketplaceProduct = {
      ...existingTarget,
      title: editProdForm.title.trim(),
      subtitle: editProdForm.subtitle.trim() || existingTarget.subtitle,
      category: editProdForm.category,
      price: numericPrice,
      compareAtPrice:
        numericCompare && numericCompare > numericPrice ? numericCompare : undefined,
      description: editProdForm.description.trim(),
      specs: specsList.length > 0 ? specsList : existingTarget.specs,
      images: imagesList.length > 0 ? imagesList : existingTarget.images,
      promoVideoUrl: safeUrl(editProdForm.promoVideoUrl, false) || undefined,
      promoType: safeUrl(editProdForm.promoVideoUrl, false)
        ? 'custom-video'
        : existingTarget.promoType,
      warranty: editProdForm.warranty.trim() || existingTarget.warranty,
      inStock: editProdForm.inStock,
      freeDeliveryEnugu: editProdForm.freeDeliveryEnugu,
      paymentOnDeliveryEnugu: editProdForm.paymentOnDeliveryEnugu,
    };

    const nextProducts = products.map((p) => (p.id === editingProductId ? updatedItem : p));
    const result = await persistMarketplaceProductsServer(nextProducts, adminToken);
    if (!result.ok) {
      showNotice(result.error || 'Failed to save product updates.', 'error');
      return;
    }

    setProducts(nextProducts);
    setEditingProductId(null);
    showNotice(`Saved changes to "${updatedItem.title}".`);
  };

  const handleToggleStock = async (prod: MarketplaceProduct) => {
    if (!adminToken) return;
    const nextProducts = products.map((p) =>
      p.id === prod.id ? { ...p, inStock: !p.inStock } : p
    );
    const result = await persistMarketplaceProductsServer(nextProducts, adminToken);
    if (!result.ok) {
      showNotice(result.error || 'Failed to update stock status.', 'error');
      return;
    }
    setProducts(nextProducts);
    showNotice('Product stock status updated.');
  };

  const handleDeleteProduct = async (prodId: string) => {
    if (!adminToken) return;
    const nextProducts = products.filter((p) => p.id !== prodId);
    const result = await persistMarketplaceProductsServer(nextProducts, adminToken);
    if (!result.ok) {
      showNotice(result.error || 'Failed to delete product.', 'error');
      return;
    }
    setProducts(nextProducts);
    if (editingProductId === prodId) setEditingProductId(null);
    showNotice('Product removed from catalog.');
  };

  const handlePromoAdImageUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    field: 'flyerImage' | 'fbPosterImage'
  ) => {
    handleProductImageUpload(e, (dataUrl) => {
      setPromoAdForm((prev) => ({ ...prev, [field]: dataUrl }));
    });
  };

  const handleSavePromoAd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    const result = await savePromoAdConfigServer(promoAdForm, adminToken);
    if (!result.ok) {
      showNotice(result.error || 'Failed to save ad settings.', 'error');
      return;
    }
    if (result.config) setPromoAdForm(result.config);
    showNotice('Promotional ad campaign and Facebook OpenGraph preview updated across website.');
  };

  const handleResetPromoAd = async () => {
    if (!adminToken) return;
    const result = await savePromoAdConfigServer(DEFAULT_PROMO_AD_CONFIG, adminToken);
    if (!result.ok) {
      showNotice(result.error || 'Failed to reset ad settings.', 'error');
      return;
    }
    if (result.config) setPromoAdForm(result.config);
    showNotice('Promotional ad settings restored to default itel Flash Sale campaign.');
  };

  const copyAdminText = (key: string, textValue: string) => {
    navigator.clipboard?.writeText(textValue);
    setCopiedFbKey(key);
    setTimeout(() => setCopiedFbKey(''), 2500);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    if (!emailTo || !emailSubject || !emailMessage) {
      showNotice('Please complete recipient, subject, and message.', 'error');
      return;
    }

    setIsSendingEmail(true);
    const formData = new FormData();
    formData.append('to', emailTo);
    formData.append('subject', emailSubject);
    formData.append('message', emailMessage);
    if (emailAttachment) formData.append('attachment', emailAttachment);

    try {
      const response = await fetch('/api/send-email', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: formData,
      });
      const result = await response.json();
      if (response.ok && result.success) {
        showNotice('Email dispatched.');
        setEmailTo('');
        setEmailSubject('');
        setEmailMessage('');
        setEmailAttachment(null);
      } else {
        showNotice(result.error || 'Failed to send email.', 'error');
      }
    } catch {
      showNotice('Network error while sending email.', 'error');
    } finally {
      setIsSendingEmail(false);
    }
  };

  const handleCreateBlogPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    if (!newBlog.title || !newBlog.slug || !newBlog.content) {
      showNotice('Fill in article title, slug, and content.', 'error');
      return;
    }

    const res = await createBlogServer(
      {
        title: newBlog.title.trim(),
        slug: newBlog.slug.replace(/\s+/g, '-').toLowerCase(),
        excerpt: newBlog.excerpt.trim() || 'Engineering insights and web strategy.',
        content: newBlog.content,
        category: newBlog.category,
        readTime: newBlog.readTime.trim() || '4 min read',
        image: safeUrl(newBlog.image, true) || '/share/workstation-laptop.jpg',
        tags: newBlog.tags
          ? newBlog.tags.split(',').map((t) => t.trim()).filter(Boolean)
          : ['Web Engineering'],
      },
      adminToken
    );

    if (!res.ok) {
      showNotice(res.error || 'Failed to publish blog article.', 'error');
      return;
    }

    if (res.blogs) setBlogs(res.blogs);
    setNewBlog({
      title: '',
      slug: '',
      excerpt: '',
      content: '',
      category: 'Web Design',
      readTime: '',
      image: '',
      tags: '',
    });
    showNotice('Blog post published.');
  };

  if (!adminToken) {
    return (
      <div className="min-h-[82vh] bg-[#1b243b] flex items-center justify-center px-6 py-20 text-white">
        <div className="w-full max-w-md bg-[#141a2b]/85 border border-white/25 p-8 sm:p-10 space-y-6">
          <div className="space-y-3 text-left">
            <div className="h-11 w-11 bg-white/10 border border-white/25 flex items-center justify-center text-white">
              {needsClaim ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>
            <h1 className="text-3xl font-sans font-semibold text-white tracking-tight">
              {needsClaim ? 'Claim Admin Access' : 'Admin Console'}
            </h1>
            <div className="w-24 h-[1px] bg-white/80" />
            <p className="text-xs text-white/80 font-mono uppercase tracking-[0.14em] leading-relaxed">
              {authStatusLoading
                ? 'Checking server security status...'
                : needsClaim
                ? 'First-time setup: register your administrator email and private access key.'
                : 'Sign in with your administrator credentials to manage the platform.'}
            </p>
          </div>

          {errorText && (
            <div className="bg-rose-950/40 border border-rose-400/50 p-3 text-xs font-mono text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorText}</span>
            </div>
          )}

          <form onSubmit={handleAdminAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-mono text-white/80 uppercase tracking-wider block">
                Administrator Email
              </label>
              <input
                type="email"
                required
                placeholder="admin@domain.com"
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-mono text-white/80 uppercase tracking-wider block">
                {needsClaim ? 'Create Access Key (min 8 chars)' : 'Access Key'}
              </label>
              <input
                type="password"
                required
                placeholder="••••••••"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
              />
            </div>

            {needsClaim && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-mono text-white/80 uppercase tracking-wider block">
                  Confirm Access Key
                </label>
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={confirmPasswordInput}
                  onChange={(e) => setConfirmPasswordInput(e.target.value)}
                  className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={authStatusLoading || isAuthenticating}
              className="w-full border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white disabled:opacity-50 py-3.5 font-mono text-xs font-semibold uppercase tracking-[0.18em] flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <KeyRound className="w-4 h-4" />
              <span>
                {isAuthenticating
                  ? 'Verifying...'
                  : needsClaim
                  ? 'Initialize Admin Account'
                  : 'Sign In'}
              </span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const sidebarItems: { id: AdminPage; label: string; icon: any; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    {
      id: 'marketplace',
      label: 'Buyfromudochukwu',
      icon: Package,
      count: orders.filter((o) => o.status === 'Pending Confirmation').length,
    },
    {
      id: 'leads',
      label: 'Leads & Inbox',
      icon: Inbox,
      count: bookings.length + contacts.length + audits.length,
    },
    { id: 'content', label: 'Content & Media', icon: FileEdit },
    { id: 'analytics', label: 'Analytics & Tools', icon: LineChart },
  ];

  const sectionTitles: Record<AdminPage, string> = {
    overview: 'Operations Overview',
    marketplace: 'Buyfromudochukwu Storefront',
    leads: 'Leads, Bookings & Inquiries',
    content: 'Articles, Reviews & Site Media',
    analytics: 'Visitor Analytics & Tools',
  };

  return (
    <div className="min-h-[85vh] bg-[#1b243b] text-white">
      <div className="max-w-7xl mx-auto flex flex-col lg:flex-row min-h-[85vh]">
        {/* LEFT SIDEBAR NAVIGATION */}
        <aside className="lg:w-64 shrink-0 bg-[#141a2b] border-b lg:border-b-0 lg:border-r border-white/15 p-6 flex flex-col justify-between gap-6">
          <div className="space-y-6">
            <div className="border-b border-white/15 pb-4">
              <span className="text-[10px] font-mono text-white/70 uppercase tracking-[0.18em] block">
                Udochukwu Console
              </span>
              <h1 className="text-xl font-sans font-semibold text-white mt-1">Admin Dashboard</h1>
              <p className="text-[11px] font-mono text-white/65 truncate mt-0.5">
                {adminEmail || 'Authenticated'}
              </p>
            </div>

            <nav className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
              {sidebarItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveSection(item.id)}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                      isActive
                        ? 'bg-white text-slate-950 border-white'
                        : 'text-white/80 border-transparent hover:border-white/20 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.count !== undefined && item.count > 0 && (
                      <span
                        className={`text-[10px] tabular-nums px-1.5 py-0.5 ${
                          isActive ? 'bg-slate-950 text-white' : 'bg-white/15 text-white'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <button
            type="button"
            onClick={handleAdminLogout}
            className="hidden lg:flex items-center justify-center gap-2 border border-white/25 hover:border-white hover:bg-white hover:text-slate-950 text-white py-2.5 px-4 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </aside>

        {/* MAIN CONTENT VIEWPORT */}
        <div className="flex-1 p-6 sm:p-8 lg:p-10 space-y-8 min-w-0">
          {/* Top Header Strip */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/20 pb-5">
            <div>
              <h2 className="text-2xl font-sans font-semibold text-white tracking-tight">
                {sectionTitles[activeSection]}
              </h2>
              <div className="w-24 h-[1px] bg-white/75 mt-3" />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleWhatsApp}
                className={`px-3.5 py-2 text-xs font-mono font-semibold uppercase border cursor-pointer transition-colors ${
                  isWhatsAppEnabled
                    ? 'border-white bg-white/10 text-white'
                    : 'border-white/25 bg-[#141a2b] text-white/65'
                }`}
              >
                WhatsApp: {isWhatsAppEnabled ? 'Visible' : 'Hidden'}
              </button>
              <button
                type="button"
                onClick={handleAdminLogout}
                className="lg:hidden border border-white/30 px-3.5 py-2 text-xs font-mono font-semibold uppercase text-white cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          </div>

          {/* Inline Notification */}
          {notice && (
            <div
              className={`p-4 border text-xs font-mono ${
                notice.type === 'success'
                  ? 'bg-emerald-950/40 border-emerald-400/50 text-emerald-200'
                  : 'bg-rose-950/40 border-rose-400/50 text-rose-200'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* PAGE 1: OVERVIEW */}
          {activeSection === 'overview' && (
            <div className="space-y-8">
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                <div className="bg-[#141a2b]/75 border border-white/20 p-5">
                  <span className="text-[11px] font-mono text-white/75 uppercase block">
                    Marketplace Products
                  </span>
                  <p className="text-3xl font-sans font-semibold text-white mt-2 tabular-nums">
                    {products.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('marketplace');
                      setMarketSubTab('products');
                    }}
                    className="text-xs font-mono text-white/85 hover:underline underline-offset-4 mt-3 cursor-pointer"
                  >
                    Manage inventory →
                  </button>
                </div>

                <div className="bg-[#141a2b]/75 border border-white/20 p-5">
                  <span className="text-[11px] font-mono text-white/75 uppercase block">
                    Store Orders
                  </span>
                  <p className="text-3xl font-sans font-semibold text-white mt-2 tabular-nums">
                    {orders.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('marketplace');
                      setMarketSubTab('orders');
                    }}
                    className="text-xs font-mono text-white/85 hover:underline underline-offset-4 mt-3 cursor-pointer"
                  >
                    View Enugu COD orders →
                  </button>
                </div>

                <div className="bg-[#141a2b]/75 border border-white/20 p-5">
                  <span className="text-[11px] font-mono text-white/75 uppercase block">
                    Consultations
                  </span>
                  <p className="text-3xl font-sans font-semibold text-white mt-2 tabular-nums">
                    {bookings.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('leads');
                      setLeadsSubTab('bookings');
                    }}
                    className="text-xs font-mono text-white/85 hover:underline underline-offset-4 mt-3 cursor-pointer"
                  >
                    Open bookings →
                  </button>
                </div>

                <div className="bg-[#141a2b]/75 border border-white/20 p-5">
                  <span className="text-[11px] font-mono text-white/75 uppercase block">
                    Inbox Inquiries
                  </span>
                  <p className="text-3xl font-sans font-semibold text-white mt-2 tabular-nums">
                    {contacts.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('leads');
                      setLeadsSubTab('contacts');
                    }}
                    className="text-xs font-mono text-white/85 hover:underline underline-offset-4 mt-3 cursor-pointer"
                  >
                    Read messages →
                  </button>
                </div>

                <div className="bg-[#141a2b]/75 border border-white/20 p-5">
                  <span className="text-[11px] font-mono text-white/75 uppercase block">
                    Audit Requests
                  </span>
                  <p className="text-3xl font-sans font-semibold text-white mt-2 tabular-nums">
                    {audits.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('leads');
                      setLeadsSubTab('audits');
                    }}
                    className="text-xs font-mono text-white/85 hover:underline underline-offset-4 mt-3 cursor-pointer"
                  >
                    Review audits →
                  </button>
                </div>

                <div className="bg-[#141a2b]/75 border border-white/20 p-5">
                  <span className="text-[11px] font-mono text-white/75 uppercase block">
                    Newsletter Emails
                  </span>
                  <p className="text-3xl font-sans font-semibold text-white mt-2 tabular-nums">
                    {subscribers.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('leads');
                      setLeadsSubTab('subscribers');
                    }}
                    className="text-xs font-mono text-white/85 hover:underline underline-offset-4 mt-3 cursor-pointer"
                  >
                    Export list →
                  </button>
                </div>
              </div>

              <div className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4">
                <h3 className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-white">
                  Quick Actions
                </h3>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('marketplace');
                      setMarketSubTab('addProduct');
                    }}
                    className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Post New Product
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('marketplace');
                      setMarketSubTab('ads');
                    }}
                    className="border border-amber-300/50 text-amber-300 hover:border-amber-300 px-5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Edit Ad &amp; Facebook Kit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('content');
                      setContentSubTab('blog');
                    }}
                    className="border border-white/30 hover:border-white text-white px-5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Write Blog Article
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('analytics');
                      setAnalyticsSubTab('email');
                    }}
                    className="border border-white/30 hover:border-white text-white px-5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Send Client Email
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSection('analytics');
                      setAnalyticsSubTab('visitors');
                    }}
                    className="border border-white/30 hover:border-white text-white px-5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Live Visitor Monitor
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* PAGE 2: MARKETPLACE */}
          {activeSection === 'marketplace' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-1 bg-[#141a2b] p-1 border border-white/20 w-fit">
                {[
                  { id: 'orders', label: `Customer Orders (${orders.length})` },
                  { id: 'products', label: `Products (${products.length})` },
                  { id: 'addProduct', label: 'Post New Product' },
                  { id: 'ads', label: 'Ad & Facebook Kit' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMarketSubTab(tab.id as any)}
                    className={`px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      marketSubTab === tab.id ? 'bg-white text-slate-950' : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {marketSubTab === 'orders' && (
                <div className="space-y-4">
                  {orders.length === 0 ? (
                    <div className="bg-[#141a2b]/75 border border-white/20 p-10 text-center text-xs font-mono text-white/70">
                      No orders placed on Buyfromudochukwu yet.
                    </div>
                  ) : (
                    orders.map((ord) => (
                      <div key={ord.id} className="bg-[#141a2b]/75 border border-white/20 p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/15 pb-3">
                          <div>
                            <span className="text-xs font-mono text-white/75 font-bold">
                              {ord.orderNumber}
                            </span>
                            <h3 className="text-base font-sans font-semibold text-white mt-0.5">
                              {ord.customerName} · {ord.phone}
                            </h3>
                            <p className="text-xs font-mono text-white/70">
                              {ord.city} — {ord.address}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={ord.status}
                              onChange={async (e) => {
                                if (!adminToken) return;
                                const res = await updateOrderStatusServer(
                                  ord.id,
                                  e.target.value as MarketplaceOrder['status'],
                                  adminToken
                                );
                                if (!res.ok) {
                                  showNotice(res.error || 'Failed to update status.', 'error');
                                  return;
                                }
                                if (res.orders) setOrders(res.orders);
                                showNotice(`Order ${ord.orderNumber} status updated.`);
                              }}
                              className="bg-[#181d2c] border border-white/25 px-3 py-1.5 text-xs font-mono text-white"
                            >
                              <option value="Pending Confirmation">Pending Confirmation</option>
                              <option value="Out for Delivery">Out for Delivery</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!adminToken) return;
                                const res = await deleteOrderServer(ord.id, adminToken);
                                if (!res.ok) {
                                  showNotice(res.error || 'Failed to delete order.', 'error');
                                  return;
                                }
                                if (res.orders) setOrders(res.orders);
                                showNotice(`Order ${ord.orderNumber} removed.`);
                              }}
                              className="p-2 text-rose-300 hover:bg-rose-950/40 border border-white/20 cursor-pointer"
                              title="Delete order"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap justify-between items-center gap-4 text-xs font-mono">
                          <div className="space-y-1 text-white/85">
                            {ord.items.map((it, idx) => (
                              <div key={idx}>
                                {it.title} × {it.quantity} — ₦{(it.price * it.quantity).toLocaleString()}
                              </div>
                            ))}
                          </div>
                          <div className="text-right">
                            <span className="text-white/70 block">{ord.paymentMethod}</span>
                            <span className="text-lg font-bold text-white tabular-nums">
                              Total: ₦{ord.totalAmount.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}

              {marketSubTab === 'products' && (
                <div className="space-y-6">
                  <div className="bg-[#141a2b]/75 border border-white/20 p-4 text-xs font-mono text-white/80 flex flex-wrap items-center justify-between gap-3">
                    <span>
                      Admin-Only Catalog: Edit product details, pricing, stock, or media strictly inside this dashboard.
                    </span>
                  </div>

                  {editingProductId && (
                    <form
                      onSubmit={handleSaveEditedProduct}
                      className="bg-[#141a2b]/90 border border-white/30 p-6 space-y-5"
                    >
                      <div className="flex items-center justify-between border-b border-white/15 pb-3">
                        <h3 className="text-sm font-mono uppercase tracking-wider text-white font-semibold">
                          Editing Product
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditingProductId(null)}
                          className="text-xs font-mono text-white/70 hover:text-white cursor-pointer"
                        >
                          Close Editor
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <input
                          type="text"
                          required
                          placeholder="Product Title"
                          value={editProdForm.title}
                          onChange={(e) => setEditProdForm({ ...editProdForm, title: e.target.value })}
                          className="bg-[#181d2c] border border-white/25 px-3.5 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Short Subtitle"
                          value={editProdForm.subtitle}
                          onChange={(e) => setEditProdForm({ ...editProdForm, subtitle: e.target.value })}
                          className="bg-[#181d2c] border border-white/25 px-3.5 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <select
                          value={editProdForm.category}
                          onChange={(e) =>
                            setEditProdForm({ ...editProdForm, category: e.target.value as any })
                          }
                          className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                        >
                          <option value="Office Systems">Office Systems</option>
                          <option value="Gadgets & Tech">Gadgets &amp; Tech</option>
                          <option value="Power & Solar">Power &amp; Solar</option>
                          <option value="Accessories">Accessories</option>
                        </select>
                        <input
                          type="number"
                          required
                          placeholder="Sale Price (₦)"
                          value={editProdForm.price}
                          onChange={(e) => setEditProdForm({ ...editProdForm, price: e.target.value })}
                          className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                        />
                        <input
                          type="number"
                          placeholder="Compare Price"
                          value={editProdForm.compareAtPrice}
                          onChange={(e) =>
                            setEditProdForm({ ...editProdForm, compareAtPrice: e.target.value })
                          }
                          className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                        />
                        <input
                          type="text"
                          placeholder="Warranty"
                          value={editProdForm.warranty}
                          onChange={(e) => setEditProdForm({ ...editProdForm, warranty: e.target.value })}
                          className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <textarea
                          rows={3}
                          required
                          placeholder="Description"
                          value={editProdForm.description}
                          onChange={(e) =>
                            setEditProdForm({ ...editProdForm, description: e.target.value })
                          }
                          className="bg-[#181d2c] border border-white/25 px-3.5 py-2.5 text-xs font-mono text-white resize-none"
                        />
                        <textarea
                          rows={3}
                          placeholder="Specs (one per line)"
                          value={editProdForm.specs}
                          onChange={(e) => setEditProdForm({ ...editProdForm, specs: e.target.value })}
                          className="bg-[#181d2c] border border-white/25 px-3.5 py-2.5 text-xs font-mono text-white resize-none"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Primary Image URL"
                            value={editProdForm.primaryImage}
                            onChange={(e) =>
                              setEditProdForm({ ...editProdForm, primaryImage: e.target.value })
                            }
                            className="flex-1 bg-[#181d2c] border border-white/25 px-3 py-2 text-xs font-mono text-white"
                          />
                          <label className="border border-white/25 px-3 py-2 text-xs font-mono text-white cursor-pointer flex items-center">
                            <Upload className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleProductImageUpload(e, (url) =>
                                  setEditProdForm((prev) => ({ ...prev, primaryImage: url }))
                                )
                              }
                            />
                          </label>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Second Photo URL"
                            value={editProdForm.secondaryImage}
                            onChange={(e) =>
                              setEditProdForm({ ...editProdForm, secondaryImage: e.target.value })
                            }
                            className="flex-1 bg-[#181d2c] border border-white/25 px-3 py-2 text-xs font-mono text-white"
                          />
                          <label className="border border-white/25 px-3 py-2 text-xs font-mono text-white cursor-pointer flex items-center">
                            <Upload className="w-3.5 h-3.5" />
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) =>
                                handleProductImageUpload(e, (url) =>
                                  setEditProdForm((prev) => ({ ...prev, secondaryImage: url }))
                                )
                              }
                            />
                          </label>
                        </div>
                        <input
                          type="url"
                          placeholder="Promo Video URL (.mp4)"
                          value={editProdForm.promoVideoUrl}
                          onChange={(e) =>
                            setEditProdForm({ ...editProdForm, promoVideoUrl: e.target.value })
                          }
                          className="bg-[#181d2c] border border-white/25 px-3 py-2 text-xs font-mono text-white"
                        />
                      </div>

                      <div className="flex flex-wrap gap-5 text-xs font-mono text-slate-300">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editProdForm.inStock}
                            onChange={(e) =>
                              setEditProdForm({ ...editProdForm, inStock: e.target.checked })
                            }
                            className="accent-white"
                          />
                          <span>In Stock</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editProdForm.freeDeliveryEnugu}
                            onChange={(e) =>
                              setEditProdForm({
                                ...editProdForm,
                                freeDeliveryEnugu: e.target.checked,
                              })
                            }
                            className="accent-white"
                          />
                          <span>Enugu Free Delivery</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={editProdForm.paymentOnDeliveryEnugu}
                            onChange={(e) =>
                              setEditProdForm({
                                ...editProdForm,
                                paymentOnDeliveryEnugu: e.target.checked,
                              })
                            }
                            className="accent-white"
                          />
                          <span>Enugu COD Eligible</span>
                        </label>
                      </div>

                      <div className="flex gap-3">
                        <button
                          type="submit"
                          className="inline-flex items-center gap-2 bg-white text-slate-950 px-5 py-2.5 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save Product Changes</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingProductId(null)}
                          className="border border-white/25 text-white/80 px-4 py-2.5 text-xs font-mono uppercase cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}

                  {products.map((prod) => (
                    <div
                      key={prod.id}
                      className="bg-[#141a2b]/75 border border-white/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <img
                          src={safeUrl(prod.images[0], true) || GENERATED_ASSETS.marketplaceHeroCollection}
                          alt={prod.title}
                          className="w-16 h-12 object-cover border border-white/20 shrink-0"
                        />
                        <div className="min-w-0">
                          <h4 className="text-sm font-sans font-semibold text-white truncate">
                            {prod.title}
                          </h4>
                          <p className="text-xs font-mono text-white/70 tabular-nums">
                            ₦{prod.price.toLocaleString()} · {prod.category} ·{' '}
                            {prod.inStock ? 'In Stock' : 'Out of Stock'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openProductEditor(prod)}
                          className="inline-flex items-center gap-1.5 border border-white/25 hover:border-white px-3 py-1.5 text-xs font-mono text-white cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleStock(prod)}
                          className="border border-white/25 hover:border-white px-3 py-1.5 text-xs font-mono text-white cursor-pointer"
                        >
                          {prod.inStock ? 'Mark Sold Out' : 'Mark In Stock'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(prod.id)}
                          className="border border-rose-400/40 text-rose-300 hover:bg-rose-950/40 px-3 py-1.5 text-xs font-mono cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Buyer Product Reviews Moderation (Admin Only) */}
                  <div className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4">
                    <h4 className="text-sm font-mono font-semibold text-white uppercase tracking-wider">
                      Product Buyer Reviews ({productReviews.length})
                    </h4>
                    {productReviews.length === 0 ? (
                      <p className="text-xs font-mono text-white/65">
                        No buyer product reviews submitted yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/15">
                        {productReviews.map((prv) => (
                          <div key={prv.id} className="py-3 flex justify-between items-start gap-4">
                            <div className="space-y-1">
                              <p className="text-xs font-semibold text-white">
                                {prv.authorName} ({prv.rating}/5) ·{' '}
                                <span className="font-mono text-white/60">{prv.productId}</span>
                              </p>
                              <p className="text-xs text-white/80">{prv.comment}</p>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                if (!adminToken) return;
                                const res = await deleteProductReviewServer(prv.id, adminToken);
                                if (res.ok && res.reviews) {
                                  setProductReviews(res.reviews);
                                  showNotice('Buyer review removed.');
                                }
                              }}
                              className="text-rose-300 text-xs font-mono cursor-pointer shrink-0"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {marketSubTab === 'addProduct' && (
                <form
                  onSubmit={handleCreateProduct}
                  className="bg-[#141a2b]/75 border border-white/20 p-6 sm:p-8 space-y-4 max-w-3xl"
                >
                  <h3 className="text-lg font-sans font-semibold text-white">
                    Post Product to Buyfromudochukwu
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input
                      type="text"
                      required
                      placeholder="Product Title *"
                      value={newProd.title}
                      onChange={(e) => setNewProd({ ...newProd, title: e.target.value })}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                    />
                    <select
                      value={newProd.category}
                      onChange={(e) => setNewProd({ ...newProd, category: e.target.value as any })}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                    >
                      <option value="Power & Solar">Power &amp; Solar</option>
                      <option value="Gadgets & Tech">Gadgets &amp; Tech</option>
                      <option value="Office Systems">Office Systems</option>
                      <option value="Accessories">Accessories</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <input
                      type="number"
                      required
                      placeholder="Price in NGN (e.g. 550000) *"
                      value={newProd.price}
                      onChange={(e) => setNewProd({ ...newProd, price: e.target.value })}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                    />
                    <input
                      type="number"
                      placeholder="Compare Price (Optional)"
                      value={newProd.compareAtPrice}
                      onChange={(e) => setNewProd({ ...newProd, compareAtPrice: e.target.value })}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Warranty"
                      value={newProd.warranty}
                      onChange={(e) => setNewProd({ ...newProd, warranty: e.target.value })}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="Short Subtitle"
                    value={newProd.subtitle}
                    onChange={(e) => setNewProd({ ...newProd, subtitle: e.target.value })}
                    className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none"
                  />

                  <textarea
                    rows={3}
                    required
                    placeholder="Full Product Description *"
                    value={newProd.description}
                    onChange={(e) => setNewProd({ ...newProd, description: e.target.value })}
                    className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none resize-none"
                  />

                  <textarea
                    rows={2}
                    placeholder="Specs (comma or newline separated)"
                    value={newProd.specs}
                    onChange={(e) => setNewProd({ ...newProd, specs: e.target.value })}
                    className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white focus:border-white focus:outline-none resize-none"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Image URL or upload →"
                        value={newProd.imageUrl}
                        onChange={(e) => setNewProd({ ...newProd, imageUrl: e.target.value })}
                        className="flex-1 bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                      />
                      <label className="border border-white/25 px-3 py-2.5 text-xs font-mono text-white cursor-pointer hover:bg-white hover:text-slate-950 transition-colors">
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            handleProductImageUpload(e, (url) =>
                              setNewProd((prev) => ({ ...prev, imageUrl: url }))
                            )
                          }
                        />
                      </label>
                    </div>
                    <input
                      type="url"
                      placeholder="Promo Video URL (.mp4)"
                      value={newProd.promoVideoUrl}
                      onChange={(e) => setNewProd({ ...newProd, promoVideoUrl: e.target.value })}
                      className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap gap-6 text-xs font-mono text-white/85">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProd.freeDeliveryEnugu}
                        onChange={(e) =>
                          setNewProd({ ...newProd, freeDeliveryEnugu: e.target.checked })
                        }
                        className="accent-white"
                      />
                      <span>Free Delivery in Enugu Cities</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newProd.paymentOnDeliveryEnugu}
                        onChange={(e) =>
                          setNewProd({ ...newProd, paymentOnDeliveryEnugu: e.target.checked })
                        }
                        className="accent-white"
                      />
                      <span>Payment on Delivery in Enugu</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.16em] cursor-pointer transition-colors"
                  >
                    Publish Product
                  </button>
                </form>
              )}

              {marketSubTab === 'ads' && (
                <div className="space-y-8">
                  {/* SECTION 1: SITEWIDE FLOATING AD & FACEBOOK OG EDITOR */}
                  <form
                    onSubmit={handleSavePromoAd}
                    className="bg-[#141a2b]/75 border border-white/20 p-6 sm:p-8 space-y-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-4">
                      <div>
                        <span className="text-[10px] font-mono text-amber-300 uppercase tracking-[0.16em] block">
                          Admin Ad Control Center
                        </span>
                        <h3 className="text-lg font-sans font-semibold text-white mt-0.5">
                          Edit Floating Sitewide Ad &amp; Facebook Link Card
                        </h3>
                      </div>
                      <label className="flex items-center gap-2.5 text-xs font-mono text-white cursor-pointer border border-white/20 px-3 py-2 bg-[#181d2c]">
                        <input
                          type="checkbox"
                          checked={promoAdForm.enabled}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, enabled: e.target.checked }))
                          }
                          className="accent-amber-400"
                        />
                        <span>{promoAdForm.enabled ? 'Floating Ad Active' : 'Floating Ad Hidden'}</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Target Product (When Clicked)
                        </label>
                        <select
                          value={promoAdForm.targetProductId}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, targetProductId: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title} (₦{p.price.toLocaleString()})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Brand Line Tag
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.brandLine}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, brandLine: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Discount Badge
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.badgeLabel}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, badgeLabel: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Timer Prefix
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.tickerLabel}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, tickerLabel: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Promo Price Text
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.priceDisplay}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, priceDisplay: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Old Price (Crossed)
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.comparePriceDisplay}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({
                              ...prev,
                              comparePriceDisplay: e.target.value,
                            }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="md:col-span-1 space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Main Flyer Headline
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.headline}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, headline: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Primary Button Label
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.primaryCtaLabel}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, primaryCtaLabel: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Secondary Button Label
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.secondaryCtaLabel}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({
                              ...prev,
                              secondaryCtaLabel: e.target.value,
                            }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Minimized Bar Title
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.minimizedTitle}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, minimizedTitle: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Minimized Bar Subtitle
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.minimizedSubtitle}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({
                              ...prev,
                              minimizedSubtitle: e.target.value,
                            }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Floating Ad Visual Picker / Upload */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t border-white/10 pt-5">
                      <div className="space-y-2">
                        <label className="text-[11px] font-mono text-white/75 uppercase block">
                          Sitewide Floating Flyer Image
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={promoAdForm.flyerImage}
                            onChange={(e) =>
                              setPromoAdForm((prev) => ({ ...prev, flyerImage: e.target.value }))
                            }
                            placeholder="Image URL or upload →"
                            className="flex-1 bg-[#181d2c] border border-white/25 px-3 py-2 text-xs font-mono text-white focus:border-white focus:outline-none"
                          />
                          <label className="border border-white/25 px-3 py-2 text-xs font-mono text-white cursor-pointer hover:bg-white hover:text-slate-950 transition-colors shrink-0">
                            Upload
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handlePromoAdImageUpload(e, 'flyerImage')}
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {[
                            { label: 'Use Lifestyle Model', src: GENERATED_ASSETS.itelEnuguFlyer },
                            { label: 'Use Graphic Poster', src: GENERATED_ASSETS.itelFbAdFlyer },
                            { label: 'Use 3-Piece Studio', src: GENERATED_ASSETS.itelPowerTankSetup },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                setPromoAdForm((prev) => ({ ...prev, flyerImage: preset.src }))
                              }
                              className="text-[10px] font-mono border border-white/20 px-2.5 py-1 text-slate-300 hover:border-white hover:text-white cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="text-[11px] font-mono text-white/75 uppercase block">
                          Facebook Link Preview Poster (/ad/itel-enugu)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={promoAdForm.fbPosterImage}
                            onChange={(e) =>
                              setPromoAdForm((prev) => ({ ...prev, fbPosterImage: e.target.value }))
                            }
                            placeholder="/share/itel-fb-ad-flyer.jpg or upload →"
                            className="flex-1 bg-[#181d2c] border border-white/25 px-3 py-2 text-xs font-mono text-white focus:border-white focus:outline-none"
                          />
                          <label className="border border-white/25 px-3 py-2 text-xs font-mono text-white cursor-pointer hover:bg-white hover:text-slate-950 transition-colors shrink-0">
                            Upload
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handlePromoAdImageUpload(e, 'fbPosterImage')}
                            />
                          </label>
                        </div>
                        <div className="flex flex-wrap gap-2 pt-1">
                          {[
                            { label: 'Default Ad Poster', val: '/share/itel-fb-ad-flyer.jpg' },
                            { label: 'Solar Bundle Studio', val: '/share/itel-powertank-setup.jpg' },
                            { label: 'Model Photo', val: '/share/itel-enugu-flyer.jpg' },
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() =>
                                setPromoAdForm((prev) => ({ ...prev, fbPosterImage: preset.val }))
                              }
                              className="text-[10px] font-mono border border-white/20 px-2.5 py-1 text-slate-300 hover:border-white hover:text-white cursor-pointer"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Facebook OG Title & Description */}
                    <div className="grid grid-cols-1 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Facebook Link Preview Headline (og:title)
                        </label>
                        <input
                          type="text"
                          value={promoAdForm.fbOgTitle}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({ ...prev, fbOgTitle: e.target.value }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/75 uppercase">
                          Facebook Link Preview Description (og:description)
                        </label>
                        <textarea
                          rows={2}
                          value={promoAdForm.fbOgDescription}
                          onChange={(e) =>
                            setPromoAdForm((prev) => ({
                              ...prev,
                              fbOgDescription: e.target.value,
                            }))
                          }
                          className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none resize-none"
                        />
                      </div>
                    </div>

                    {/* Rotating Ad Highlights Editor */}
                    <div className="space-y-3 border-t border-white/10 pt-5">
                      <h4 className="text-xs font-mono uppercase tracking-wider text-white/80">
                        Rotating Sales Highlights ({promoAdForm.highlights.length})
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {promoAdForm.highlights.map((hl, idx) => (
                          <div
                            key={hl.id || idx}
                            className="bg-[#181d2c] border border-white/15 p-3 space-y-2"
                          >
                            <input
                              type="text"
                              value={hl.badge}
                              placeholder="Highlight Badge"
                              onChange={(e) => {
                                const next = [...promoAdForm.highlights];
                                next[idx] = { ...hl, badge: e.target.value };
                                setPromoAdForm((prev) => ({ ...prev, highlights: next }));
                              }}
                              className="w-full bg-[#141a2b] border border-white/20 px-2.5 py-1.5 text-[11px] font-mono text-amber-300 focus:border-white focus:outline-none"
                            />
                            <input
                              type="text"
                              value={hl.line}
                              placeholder="Highlight Text Line"
                              onChange={(e) => {
                                const next = [...promoAdForm.highlights];
                                next[idx] = { ...hl, line: e.target.value };
                                setPromoAdForm((prev) => ({ ...prev, highlights: next }));
                              }}
                              className="w-full bg-[#141a2b] border border-white/20 px-2.5 py-1.5 text-xs font-sans text-white focus:border-white focus:outline-none"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <button
                        type="submit"
                        className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-6 py-3 font-mono text-xs font-semibold uppercase tracking-[0.16em] cursor-pointer transition-colors"
                      >
                        Save Ad &amp; Facebook Settings
                      </button>
                      <button
                        type="button"
                        onClick={handleResetPromoAd}
                        className="border border-white/25 hover:border-white text-white/80 hover:text-white px-5 py-3 font-mono text-xs uppercase tracking-wider cursor-pointer transition-colors"
                      >
                        Reset to Defaults
                      </button>
                    </div>
                  </form>

                  {/* SECTION 2: ADMIN-ONLY FACEBOOK AD LINK & CAROUSEL KIT */}
                  {(() => {
                    const selectedShareProd =
                      products.find((p) => p.id === fbShareProductId) || products[0];
                    const sharePath =
                      selectedShareProd?.id === 'prod-itel-powertank-full'
                        ? '/ad/itel-enugu'
                        : `/buyfromudochukwu?item=${encodeURIComponent(selectedShareProd?.id || '')}`;
                    const shareUrl = `${window.location.origin}${sharePath}`;
                    const fbCaption =
                      selectedShareProd?.id === 'prod-itel-powertank-full'
                        ? `🔥 21% OFF itel Sponsored Flash Sale — Now ${promoAdForm.priceDisplay} (Was ${promoAdForm.comparePriceDisplay})\n\n✅ itel Power Tank 500W Hybrid Inverter + 1,000Wh LiFePO4 Battery\n✅ 300W Monocrystalline Solar Panel + 20m Cable Included\n✅ Free Doorstep Delivery & Pay on Delivery after live testing in Enugu\n\nOrder directly here 👇\n${shareUrl}`
                        : `${selectedShareProd?.title} — ₦${Number(selectedShareProd?.price || 0).toLocaleString()} on Buyfromudochukwu.\n${selectedShareProd?.subtitle || ''}\n\nOrder directly here 👇\n${shareUrl}`;

                    const carouselSlides = [
                      {
                        id: 'flyer',
                        label: 'Card 1: Graphic Ad Poster (21% OFF)',
                        url: `${window.location.origin}/ad/itel-enugu`,
                        download: '/share/itel-fb-ad-flyer.jpg',
                        filename: 'itel-enugu-21off-ad-flyer.jpg',
                      },
                      {
                        id: 'setup',
                        label: 'Card 2: 3-Piece Solar Bundle',
                        url: `${window.location.origin}/ad/itel-enugu?variant=setup`,
                        download: '/share/itel-powertank-setup.jpg',
                        filename: 'itel-powertank-bundle.jpg',
                      },
                      {
                        id: 'detail',
                        label: 'Card 3: Ports & Hardware Close-Up',
                        url: `${window.location.origin}/ad/itel-enugu?variant=detail`,
                        download: '/share/itel-powertank-detail.jpg',
                        filename: 'itel-powertank-ports.jpg',
                      },
                      {
                        id: 'solar',
                        label: 'Card 4: 300W Panel + 20m Cable',
                        url: `${window.location.origin}/ad/itel-enugu?variant=solar`,
                        download: '/share/itel-solar-kit.jpg',
                        filename: 'itel-300w-solar-20m-cable.jpg',
                      },
                    ];

                    return (
                      <div className="bg-[#141a2b]/75 border border-white/20 p-6 sm:p-8 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 pb-4">
                          <div>
                            <span className="text-[10px] font-mono text-sky-300 uppercase tracking-[0.16em] block">
                              Private Admin Marketing Toolkit
                            </span>
                            <h3 className="text-lg font-sans font-semibold text-white mt-0.5">
                              Facebook Ad Link &amp; Swappable Carousel Kit
                            </h3>
                          </div>
                          <a
                            href={`https://developers.facebook.com/tools/debug/?q=${encodeURIComponent(shareUrl)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-mono text-sky-300 hover:text-sky-200 underline underline-offset-4"
                          >
                            Verify / Refresh FB Cache ↗
                          </a>
                        </div>

                        <div className="space-y-1.5 max-w-xl">
                          <label className="text-[11px] font-mono text-white/75 uppercase">
                            Generate Share Link For Product
                          </label>
                          <select
                            value={fbShareProductId}
                            onChange={(e) => setFbShareProductId(e.target.value)}
                            className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white focus:border-white focus:outline-none"
                          >
                            {products.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.title} — ₦{p.price.toLocaleString()}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="bg-[#181d2c] border border-white/15 p-4 space-y-3">
                          <p className="text-xs font-mono text-slate-200 break-all select-all">
                            {shareUrl}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => copyAdminText('main-link', shareUrl)}
                              className="bg-white text-slate-950 hover:bg-slate-200 px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer"
                            >
                              {copiedFbKey === 'main-link' ? 'Copied Link' : 'Copy Ad Link'}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyAdminText('main-caption', fbCaption)}
                              className="border border-white/25 text-white hover:bg-white/5 px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer"
                            >
                              {copiedFbKey === 'main-caption'
                                ? 'Copied Caption + Link'
                                : 'Copy Facebook Caption + Link'}
                            </button>
                            <a
                              href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="border border-sky-400/40 text-sky-300 hover:bg-sky-500/10 px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider inline-flex items-center"
                            >
                              Post to Facebook ↗
                            </a>
                          </div>
                        </div>

                        {selectedShareProd?.id === 'prod-itel-powertank-full' && (
                          <div className="space-y-3 pt-1">
                            <p className="text-xs font-sans text-slate-300 leading-relaxed">
                              For <strong className="text-white">swappable multi-image Carousel ads</strong> in Facebook Page Composer or Meta Ads Manager, copy each card link below or download all 4 JPGs:
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                              {carouselSlides.map((slide) => (
                                <div
                                  key={slide.id}
                                  className="flex items-center justify-between gap-2 bg-[#181d2c] border border-white/15 px-3 py-2.5 text-xs font-mono"
                                >
                                  <span className="text-white/90 truncate">{slide.label}</span>
                                  <div className="flex items-center gap-3 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => copyAdminText(`slide-${slide.id}`, slide.url)}
                                      className="text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
                                    >
                                      {copiedFbKey === `slide-${slide.id}` ? 'Copied' : 'Copy URL'}
                                    </button>
                                    <a
                                      href={slide.download}
                                      download={slide.filename}
                                      className="text-slate-300 hover:text-white underline underline-offset-4"
                                    >
                                      Save JPG
                                    </a>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* PAGE 3: LEADS & INBOX */}
          {activeSection === 'leads' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-1 bg-[#141a2b] p-1 border border-white/20 w-fit">
                {[
                  { id: 'bookings', label: `Bookings (${bookings.length})` },
                  { id: 'contacts', label: `Inquiries (${contacts.length})` },
                  { id: 'audits', label: `Audits (${audits.length})` },
                  { id: 'subscribers', label: `Subscribers (${subscribers.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLeadsSubTab(tab.id as any)}
                    className={`px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      leadsSubTab === tab.id ? 'bg-white text-slate-950' : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {leadsSubTab === 'bookings' && (
                <div className="space-y-3">
                  {bookings.length === 0 ? (
                    <div className="bg-[#141a2b]/75 border border-white/20 p-10 text-center text-xs font-mono text-white/70">
                      No consultation bookings found.
                    </div>
                  ) : (
                    bookings.map((b) => (
                      <div
                        key={b.id}
                        className="bg-[#141a2b]/75 border border-white/20 p-5 flex justify-between items-start gap-4"
                      >
                        <div className="space-y-1">
                          <h4 className="text-sm font-sans font-semibold text-white">{b.name}</h4>
                          <p className="text-xs font-mono text-white/70">{b.email}</p>
                          <p className="text-xs font-mono text-white/90">
                            {b.date} · {b.timeSlot}
                          </p>
                          {b.notes && <p className="text-xs text-white/80 pt-2">{b.notes}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!adminToken) return;
                            const res = await deleteLeadServer('bookings', b.id, adminToken);
                            if (res.ok && res.leads) {
                              setBookings(res.leads.bookings);
                              showNotice('Booking removed.');
                            }
                          }}
                          className="p-2 text-rose-300 hover:bg-rose-950/40 border border-white/20 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {leadsSubTab === 'contacts' && (
                <div className="space-y-3">
                  {contacts.length === 0 ? (
                    <div className="bg-[#141a2b]/75 border border-white/20 p-10 text-center text-xs font-mono text-white/70">
                      No inbox inquiries found.
                    </div>
                  ) : (
                    contacts.map((c) => (
                      <div key={c.id} className="bg-[#141a2b]/75 border border-white/20 p-5 space-y-3">
                        <div className="flex justify-between items-start gap-4">
                          <div>
                            <span className="text-[11px] font-mono text-white/75 uppercase">
                              {c.subject || 'Inquiry'}
                            </span>
                            <h4 className="text-sm font-sans font-semibold text-white">{c.name}</h4>
                            <p className="text-xs font-mono text-white/70">
                              {c.email} {c.phone ? `· ${c.phone}` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!adminToken) return;
                              const res = await deleteLeadServer('contacts', c.id, adminToken);
                              if (res.ok && res.leads) {
                                setContacts(res.leads.contacts);
                                showNotice('Inquiry removed.');
                              }
                            }}
                            className="p-2 text-rose-300 hover:bg-rose-950/40 border border-white/20 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <p className="text-xs text-white/85 bg-[#181d2c] p-3.5 border border-white/15">
                          {c.message}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {leadsSubTab === 'audits' && (
                <div className="space-y-3">
                  {audits.length === 0 ? (
                    <div className="bg-[#141a2b]/75 border border-white/20 p-10 text-center text-xs font-mono text-white/70">
                      No audit requests found.
                    </div>
                  ) : (
                    audits.map((a) => (
                      <div
                        key={a.id}
                        className="bg-[#141a2b]/75 border border-white/20 p-5 flex justify-between items-start gap-4"
                      >
                        <div className="space-y-1">
                          <h4 className="text-sm font-sans font-semibold text-white">
                            {a.businessName}
                          </h4>
                          <p className="text-xs font-mono text-white/90">{a.website}</p>
                          <p className="text-xs font-mono text-white/70">
                            {a.email} · {a.phone} · {a.industry}
                          </p>
                          {a.challenges && <p className="text-xs text-white/80 pt-1">{a.challenges}</p>}
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!adminToken) return;
                            const res = await deleteLeadServer('audits', a.id, adminToken);
                            if (res.ok && res.leads) {
                              setAudits(res.leads.audits);
                              showNotice('Audit request removed.');
                            }
                          }}
                          className="p-2 text-rose-300 hover:bg-rose-950/40 border border-white/20 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {leadsSubTab === 'subscribers' && (
                <div className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-sm font-mono font-semibold text-white uppercase">
                      Newsletter Subscribers ({subscribers.length})
                    </h3>
                    {subscribers.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(subscribers.join(', '));
                          showNotice('Subscriber emails copied to clipboard.');
                        }}
                        className="inline-flex items-center gap-2 border border-white bg-white text-slate-950 px-4 py-2 text-xs font-mono font-semibold uppercase cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy All</span>
                      </button>
                    )}
                  </div>
                  {subscribers.length === 0 ? (
                    <p className="text-xs font-mono text-white/70">No subscribers recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-white/15 border border-white/15">
                      {subscribers.map((email, idx) => (
                        <div key={idx} className="p-3 text-xs font-mono text-white/85 flex justify-between">
                          <span>{email}</span>
                          <span className="text-white/50 tabular-nums">#{idx + 1}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* PAGE 4: CONTENT & MEDIA */}
          {activeSection === 'content' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-1 bg-[#141a2b] p-1 border border-white/20 w-fit">
                {[
                  { id: 'blog', label: `Blog (${blogs.length})` },
                  { id: 'reviews', label: `Reviews (${reviews.length})` },
                  { id: 'assets', label: 'Site Images' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setContentSubTab(tab.id as any)}
                    className={`px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      contentSubTab === tab.id ? 'bg-white text-slate-950' : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {contentSubTab === 'blog' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={handleCreateBlogPost}
                    className="lg:col-span-7 bg-[#141a2b]/75 border border-white/20 p-6 space-y-4"
                  >
                    <h3 className="text-lg font-sans font-semibold text-white">
                      Publish Blog Article
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <input
                        type="text"
                        required
                        placeholder="Title *"
                        value={newBlog.title}
                        onChange={(e) => setNewBlog({ ...newBlog, title: e.target.value })}
                        className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                      />
                      <input
                        type="text"
                        required
                        placeholder="URL Slug *"
                        value={newBlog.slug}
                        onChange={(e) => setNewBlog({ ...newBlog, slug: e.target.value })}
                        className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <select
                        value={newBlog.category}
                        onChange={(e) => setNewBlog({ ...newBlog, category: e.target.value as any })}
                        className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                      >
                        <option value="Web Design">Web Design</option>
                        <option value="Business Growth">Business Growth</option>
                        <option value="SEO">SEO</option>
                        <option value="Marketing">Marketing</option>
                        <option value="Branding">Branding</option>
                        <option value="Technology">Technology</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Read time (e.g. 4 min read)"
                        value={newBlog.readTime}
                        onChange={(e) => setNewBlog({ ...newBlog, readTime: e.target.value })}
                        className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                      />
                      <input
                        type="text"
                        placeholder="Tags (comma separated)"
                        value={newBlog.tags}
                        onChange={(e) => setNewBlog({ ...newBlog, tags: e.target.value })}
                        className="bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Cover Image URL (optional)"
                      value={newBlog.image}
                      onChange={(e) => setNewBlog({ ...newBlog, image: e.target.value })}
                      className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      placeholder="Excerpt *"
                      value={newBlog.excerpt}
                      onChange={(e) => setNewBlog({ ...newBlog, excerpt: e.target.value })}
                      className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                    />
                    <textarea
                      rows={6}
                      required
                      placeholder="Markdown Content *"
                      value={newBlog.content}
                      onChange={(e) => setNewBlog({ ...newBlog, content: e.target.value })}
                      className="w-full bg-[#181d2c] border border-white/25 px-3 py-2.5 text-xs font-mono text-white"
                    />
                    <button
                      type="submit"
                      className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                    >
                      Publish Article
                    </button>
                  </form>

                  <div className="lg:col-span-5 bg-[#141a2b]/75 border border-white/20 p-6 space-y-3">
                    <h4 className="text-xs font-mono font-semibold uppercase text-white/75">
                      Published Articles ({blogs.length})
                    </h4>
                    <div className="divide-y divide-white/15">
                      {blogs.map((b) => (
                        <div key={b.id} className="py-3 flex justify-between items-start gap-3">
                          <div>
                            <p className="text-xs font-semibold text-white">{b.title}</p>
                            <span className="text-[11px] font-mono text-white/65 tabular-nums">
                              {b.date} · {b.views} reads · {b.comments?.length || 0} comments
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!adminToken) return;
                              const res = await deleteBlogServer(b.id, adminToken);
                              if (res.ok && res.blogs) {
                                setBlogs(res.blogs);
                                showNotice('Blog article removed.');
                              }
                            }}
                            className="text-rose-300 text-xs font-mono cursor-pointer shrink-0"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {contentSubTab === 'reviews' && (
                <div className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4">
                  <h3 className="text-lg font-sans font-semibold text-white">
                    Submitted Client Reviews ({reviews.length})
                  </h3>
                  {reviews.length === 0 ? (
                    <p className="text-xs font-mono text-white/70">
                      No client reviews have been submitted yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/15">
                      {reviews.map((rev) => (
                        <div key={rev.id} className="py-4 flex justify-between items-start gap-4">
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-white">
                              {rev.name} — {rev.role}, {rev.company}
                            </p>
                            <p className="text-xs text-white/80">{rev.comment}</p>
                            <span className="text-[11px] font-mono text-white/65">
                              Rating: {rev.rating}/5 · {rev.submittedAt}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              if (!adminToken) return;
                              const res = await deleteClientReviewServer(rev.id, adminToken);
                              if (res.ok && res.reviews) {
                                setReviews(res.reviews);
                                showNotice('Review deleted.');
                              }
                            }}
                            className="text-rose-300 text-xs font-mono cursor-pointer shrink-0"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {contentSubTab === 'assets' && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!adminToken) return;
                    const res = await saveSiteSettingsServer(siteSettings, adminToken);
                    if (!res.ok) {
                      showNotice(res.error || 'Failed to save media URLs.', 'error');
                      return;
                    }
                    if (res.settings) setSiteSettings(res.settings);
                    showNotice('Site image URLs saved.');
                  }}
                  className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4 max-w-2xl"
                >
                  <h3 className="text-lg font-sans font-semibold text-white">
                    Site Portrait Image URLs
                  </h3>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-mono text-white/80 uppercase block">
                      Hero Portrait URL
                    </label>
                    <input
                      type="text"
                      value={siteSettings.heroImageUrl}
                      onChange={(e) =>
                        setSiteSettings({ ...siteSettings, heroImageUrl: e.target.value })
                      }
                      className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-mono text-white/80 uppercase block">
                      About Portrait URL
                    </label>
                    <input
                      type="text"
                      value={siteSettings.aboutImageUrl}
                      onChange={(e) =>
                        setSiteSettings({ ...siteSettings, aboutImageUrl: e.target.value })
                      }
                      className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Save Media URLs
                  </button>
                </form>
              )}
            </div>
          )}

          {/* PAGE 5: ANALYTICS & TOOLS */}
          {activeSection === 'analytics' && (
            <div className="space-y-6">
              <div className="flex flex-wrap gap-1 bg-[#141a2b] p-1 border border-white/20 w-fit">
                {[
                  { id: 'visitors', label: 'Live Visitors' },
                  { id: 'funnel', label: 'Funnel Insights' },
                  { id: 'email', label: 'Send Email' },
                  { id: 'webhooks', label: 'Discord Alerts' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setAnalyticsSubTab(tab.id as any)}
                    className={`px-4 py-2 text-xs font-mono font-semibold uppercase tracking-wider cursor-pointer transition-colors ${
                      analyticsSubTab === tab.id ? 'bg-white text-slate-950' : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className={analyticsSubTab === 'visitors' ? 'block' : 'hidden'}>
                <VisitorTracker adminToken={adminToken} />
              </div>

              {analyticsSubTab === 'funnel' && <AIConversionMonitor adminToken={adminToken} />}

              {analyticsSubTab === 'email' && (
                <form
                  onSubmit={handleSendEmail}
                  className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4 max-w-2xl"
                >
                  <h3 className="text-lg font-sans font-semibold text-white">
                    Send Branded Email
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input
                      type="email"
                      required
                      placeholder="Recipient Email *"
                      value={emailTo}
                      onChange={(e) => setEmailTo(e.target.value)}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white"
                    />
                    <input
                      type="text"
                      required
                      placeholder="Subject *"
                      value={emailSubject}
                      onChange={(e) => setEmailSubject(e.target.value)}
                      className="bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white"
                    />
                  </div>
                  <textarea
                    rows={6}
                    required
                    placeholder="Email message *"
                    value={emailMessage}
                    onChange={(e) => setEmailMessage(e.target.value)}
                    className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white"
                  />
                  <div className="flex items-center gap-3">
                    <label className="inline-flex items-center gap-2 border border-white/25 px-4 py-2 text-xs font-mono text-white cursor-pointer hover:border-white">
                      <Paperclip className="w-4 h-4" />
                      <span>{emailAttachment ? emailAttachment.name : 'Attach File'}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => setEmailAttachment(e.target.files?.[0] || null)}
                      />
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={isSendingEmail}
                    className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:opacity-50 transition-colors"
                  >
                    {isSendingEmail ? 'Sending...' : 'Send Email'}
                  </button>
                </form>
              )}

              {analyticsSubTab === 'webhooks' && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const cleaned = safeUrl(discordWebhookUrl, false);
                    if (discordWebhookUrl.trim() && !cleaned) {
                      showNotice('Webhook URL must use https://', 'error');
                      return;
                    }
                    localStorage.setItem('vxt_discord_webhook_url', cleaned);
                    localStorage.setItem(
                      'vxt_discord_webhook_enabled',
                      discordEnabled ? 'true' : 'false'
                    );
                    showNotice('Discord alert settings saved.');
                  }}
                  className="bg-[#141a2b]/75 border border-white/20 p-6 space-y-4 max-w-2xl"
                >
                  <h3 className="text-lg font-sans font-semibold text-white">
                    Discord Webhook Alerts
                  </h3>
                  <input
                    type="url"
                    placeholder="https://discord.com/api/webhooks/..."
                    value={discordWebhookUrl}
                    onChange={(e) => setDiscordWebhookUrl(e.target.value)}
                    className="w-full bg-[#181d2c] border border-white/25 px-4 py-3 text-xs font-mono text-white"
                  />
                  <label className="flex items-center gap-2 text-xs font-mono text-white/85 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={discordEnabled}
                      onChange={(e) => setDiscordEnabled(e.target.checked)}
                      className="accent-white"
                    />
                    <span>Enable Discord webhook notifications</span>
                  </label>
                  <button
                    type="submit"
                    className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white px-6 py-3 font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer transition-colors"
                  >
                    Save Webhook Settings
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

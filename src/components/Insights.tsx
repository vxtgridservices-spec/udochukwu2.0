import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  getBlogs,
  fetchBlogsServer,
  recordBlogViewServer,
  likeBlogServer,
  postBlogCommentServer,
  safeUrl,
} from '../utils/storage';
import { BlogPost } from '../types';
import {
  Search,
  ThumbsUp,
  ArrowLeft,
  ArrowUpRight,
  MessageSquare,
  Eye,
  SendHorizontal,
  Copy,
  Check,
} from 'lucide-react';

interface BlogProps {
  onNavigate: (page: string) => void;
  isHome?: boolean;
}

function renderInlineBold(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={index} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={index}>{part}</React.Fragment>;
  });
}

function slugifyHeading(text: string, index: number): string {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return `section-${clean || 'part'}-${index}`;
}

export default function Insights({ onNavigate, isHome }: BlogProps) {
  const [blogs, setBlogs] = useState<BlogPost[]>(() => getBlogs());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [activeBlogPost, setActiveBlogPost] = useState<BlogPost | null>(null);

  const [commentName, setCommentName] = useState('');
  const [commentEmail, setCommentEmail] = useState('');
  const [commentContent, setCommentContent] = useState('');
  const [commentError, setCommentError] = useState('');
  const [isPostingComment, setIsPostingComment] = useState(false);

  const [likingId, setLikingId] = useState<string | null>(null);
  const [readingProgress, setReadingProgress] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    let active = true;
    fetchBlogsServer().then((serverBlogs) => {
      if (!active || !Array.isArray(serverBlogs) || serverBlogs.length === 0) return;
      setBlogs(serverBlogs);
      setActiveBlogPost((prev) => {
        if (!prev) return prev;
        return serverBlogs.find((b) => b.id === prev.id) || prev;
      });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!activeBlogPost) {
      setReadingProgress(0);
      return;
    }

    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) {
        setReadingProgress(100);
        return;
      }
      const pct = Math.min(100, Math.max(0, Math.round((scrollTop / docHeight) * 100)));
      setReadingProgress(pct);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activeBlogPost]);

  const categoriesList = useMemo(() => {
    const base = ['All', 'Web Design', 'SEO', 'Business Growth'];
    const dynamic = blogs.map((b) => b.category).filter(Boolean);
    return Array.from(new Set([...base, ...dynamic]));
  }, [blogs]);

  const filteredBlogs = useMemo(() => {
    if (isHome) {
      return blogs.slice(0, 3);
    }
    return blogs.filter((post) => {
      const matchCategory = selectedCategory === 'All' || post.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        post.content.toLowerCase().includes(q);
      return matchCategory && matchSearch;
    });
  }, [blogs, selectedCategory, searchQuery, isHome]);

  const featuredArticle = useMemo(() => blogs[0] || null, [blogs]);

  const gridArticles = useMemo(() => {
    if (!isHome && searchQuery.trim() === '' && selectedCategory === 'All' && featuredArticle) {
      return filteredBlogs.filter((p) => p.id !== featuredArticle.id);
    }
    return filteredBlogs;
  }, [filteredBlogs, featuredArticle, isHome, searchQuery, selectedCategory]);

  const activeOutline = useMemo(() => {
    if (!activeBlogPost) return [];
    const blocks = activeBlogPost.content.split('\n\n');
    const items: { id: string; label: string; level: 2 | 3 }[] = [];
    blocks.forEach((block, idx) => {
      const trimmed = block.trim();
      if (trimmed.startsWith('## ')) {
        const label = trimmed.slice(3).trim();
        items.push({ id: slugifyHeading(label, idx), label, level: 2 });
      } else if (trimmed.startsWith('### ')) {
        const label = trimmed.slice(4).trim();
        items.push({ id: slugifyHeading(label, idx), label, level: 3 });
      }
    });
    return items;
  }, [activeBlogPost]);

  const nextArticle = useMemo(() => {
    if (!activeBlogPost || blogs.length < 2) return null;
    const idx = blogs.findIndex((b) => b.id === activeBlogPost.id);
    if (idx === -1) return blogs[0];
    return blogs[(idx + 1) % blogs.length];
  }, [blogs, activeBlogPost]);

  const mergeServerBlog = (serverPost: BlogPost) => {
    setBlogs((prev) => {
      const next = prev.map((p) => (p.id === serverPost.id ? serverPost : p));
      try {
        localStorage.setItem('vxt_blogs', JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
    setActiveBlogPost((prev) => (prev && prev.id === serverPost.id ? serverPost : prev));
  };

  const handleOpenPost = async (post: BlogPost) => {
    if (isHome) {
      onNavigate('blog');
      return;
    }

    setActiveBlogPost(post);
    setCommentError('');
    setCopiedLink(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    const serverUpdated = await recordBlogViewServer(post.id);
    if (serverUpdated) {
      mergeServerBlog(serverUpdated);
    }
  };

  const handleLikePost = async (postId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (likingId === postId) return;
    setLikingId(postId);
    const serverUpdated = await likeBlogServer(postId);
    setLikingId(null);
    if (serverUpdated) {
      mergeServerBlog(serverUpdated);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBlogPost || !commentName.trim() || !commentContent.trim()) {
      setCommentError('Please enter your name and comment before submitting.');
      return;
    }

    setCommentError('');
    setIsPostingComment(true);
    const res = await postBlogCommentServer(activeBlogPost.id, {
      author: commentName.trim(),
      email: commentEmail.trim(),
      content: commentContent.trim(),
    });
    setIsPostingComment(false);

    if (!res.ok) {
      setCommentError(res.error || 'Unable to post your comment right now.');
      return;
    }

    if (Array.isArray(res.blogs) && res.blogs.length > 0) {
      setBlogs(res.blogs);
      try {
        localStorage.setItem('vxt_blogs', JSON.stringify(res.blogs));
      } catch {
        // ignore storage quota errors
      }
      const updatedActive = res.blogs.find((b) => b.id === activeBlogPost.id);
      if (updatedActive) setActiveBlogPost(updatedActive);
    } else if (res.blog) {
      mergeServerBlog(res.blog);
    }

    setCommentName('');
    setCommentEmail('');
    setCommentContent('');
  };

  const handleCopyArticleLink = () => {
    if (!activeBlogPost) return;
    const url = `${window.location.origin}/blog#${encodeURIComponent(activeBlogPost.slug || activeBlogPost.id)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(() => {
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2200);
      }).catch(() => {});
    }
  };

  const firstProseIndex = useMemo(() => {
    if (!activeBlogPost) return -1;
    const blocks = activeBlogPost.content.split('\n\n');
    return blocks.findIndex((b) => {
      const t = b.trim();
      return t && !t.startsWith('## ') && !t.startsWith('### ') && !t.startsWith('- ') && !/^\d+\.\s/.test(t);
    });
  }, [activeBlogPost]);

  return (
    <div className="bg-[#181d2c] text-white">
      <AnimatePresence mode="wait">
        {!activeBlogPost ? (
          <motion.div
            key="archive"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {/* 1. HERO MASTHEAD (Slate-Cyan Wash) */}
            <section className="bg-[#3b6e82] py-20 sm:py-24 border-b border-white/15">
              <div className="w-full max-w-5xl mx-auto px-6 sm:px-10 lg:px-14 text-left">
                <span className="text-[11px] font-mono text-white/80 uppercase tracking-[0.22em] block mb-4">
                  Editorial Notes &amp; Field Dispatches
                </span>
                <h1 className="text-4xl sm:text-5xl lg:text-6xl font-serif font-semibold text-white tracking-tight">
                  Udochukwu Latest Articles
                </h1>
                <div className="w-full max-w-2xl h-[1px] bg-white/80 my-6" />
                <p className="text-white/95 text-xs sm:text-sm tracking-[0.16em] font-mono leading-relaxed max-w-2xl uppercase">
                  PRACTICAL NOTES ON WEBSITE LOADING SPEED, SEARCH VISIBILITY, AND STRUCTURING CLEAR BUSINESS PORTALS.
                </p>
              </div>
            </section>

            {/* 2. FILTER & EDITORIAL ARCHIVE BAND (Deep Navy) */}
            <section className="bg-[#1b243b] py-16 sm:py-24">
              <div className="w-full max-w-5xl mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
                {!isHome && (
                  <div className="border border-white/15 bg-[#141a2b]/80 p-4 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center gap-4 justify-between">
                    <div className="relative w-full md:max-w-xs">
                      <input
                        type="text"
                        placeholder="Search essays..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        aria-label="Search articles"
                        className="w-full bg-[#181d2c] text-white pl-10 pr-4 py-2.5 text-xs font-mono border border-white/20 focus:border-white focus:outline-hidden transition-colors"
                      />
                      <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-white/55" />
                    </div>

                    <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
                      {categoriesList.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`px-3.5 py-2 text-[11px] font-mono font-semibold uppercase tracking-wider whitespace-nowrap cursor-pointer border transition-colors ${
                            selectedCategory === cat
                              ? 'bg-white text-slate-950 border-white'
                              : 'bg-transparent text-white/75 border-white/15 hover:border-white hover:text-white'
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* LEAD FEATURE ESSAY */}
                {!isHome && searchQuery.trim() === '' && selectedCategory === 'All' && featuredArticle && (
                  <article
                    onClick={() => void handleOpenPost(featuredArticle)}
                    className="bg-[#141a2b]/85 border border-white/15 hover:border-white/60 transition-colors cursor-pointer group grid grid-cols-1 lg:grid-cols-12 items-stretch"
                  >
                    <div className="lg:col-span-6 relative min-h-[280px] sm:min-h-[340px] overflow-hidden bg-[#101522] border-b lg:border-b-0 lg:border-r border-white/15">
                      <img
                        src={safeUrl(featuredArticle.image, true) || '/share/workstation-laptop.jpg'}
                        alt={featuredArticle.title}
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-500"
                      />
                    </div>

                    <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-between space-y-8">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-white/70 text-[11px] font-mono uppercase tracking-[0.16em]">
                          <span className="text-white font-semibold">Lead Essay</span>
                          <span aria-hidden="true">·</span>
                          <span>{featuredArticle.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{featuredArticle.date}</span>
                          <span aria-hidden="true">·</span>
                          <span>{featuredArticle.readTime}</span>
                        </div>

                        <h2 className="text-2xl sm:text-3xl lg:text-4xl font-serif font-semibold text-white mt-5 leading-[1.2] tracking-tight">
                          {featuredArticle.title}
                        </h2>

                        <div className="w-24 h-[1px] bg-white/45 my-5" />

                        <p className="text-white/80 text-sm sm:text-base leading-relaxed font-sans">
                          {featuredArticle.excerpt}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-4 pt-5 border-t border-white/15 text-xs font-mono">
                        <span className="text-white font-semibold uppercase tracking-[0.16em] inline-flex items-center gap-2 group-hover:translate-x-0.5 transition-transform">
                          <span>Read Essay</span>
                          <ArrowUpRight className="w-4 h-4" />
                        </span>

                        <div className="flex items-center gap-4 text-white/75 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <Eye className="w-3.5 h-3.5" />
                            {featuredArticle.views} reads
                          </span>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={(e) => void handleLikePost(featuredArticle.id, e)}
                            disabled={likingId === featuredArticle.id}
                            className="inline-flex items-center gap-1.5 hover:text-white transition-colors cursor-pointer"
                          >
                            <ThumbsUp className="w-3.5 h-3.5" />
                            <span>{featuredArticle.likes}</span>
                          </button>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5" />
                            {featuredArticle.comments?.length || 0}
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                )}

                {/* ARTICLES GRID */}
                {filteredBlogs.length === 0 ? (
                  <div className="border border-white/15 bg-[#141a2b]/75 p-12 text-center space-y-2">
                    <p className="text-white font-serif font-semibold text-xl">
                      No matching essays found
                    </p>
                    <p className="text-white/70 text-xs font-mono uppercase tracking-wider">
                      Try clearing your search terms or selecting All categories.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {gridArticles.map((post) => (
                      <article
                        key={post.id}
                        id={`blog-card-${post.id}`}
                        onClick={() => void handleOpenPost(post)}
                        className="cursor-pointer group flex flex-col justify-between bg-[#141a2b]/80 border border-white/15 hover:border-white/60 transition-colors p-6"
                      >
                        <div>
                          <div className="relative h-48 overflow-hidden mb-5 border border-white/15 bg-[#101522]">
                            <img
                              src={safeUrl(post.image, true) || '/share/workstation-laptop.jpg'}
                              alt={post.title}
                              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-white/70 text-[11px] font-mono uppercase tracking-wider">
                            <span className="text-white font-semibold">{post.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{post.date}</span>
                            <span aria-hidden="true">·</span>
                            <span>{post.readTime}</span>
                          </div>

                          <h3 className="font-serif font-semibold text-white mt-3.5 text-xl leading-snug">
                            {post.title}
                          </h3>

                          <p className="text-white/75 text-xs sm:text-sm mt-3 leading-relaxed font-sans line-clamp-3">
                            {post.excerpt}
                          </p>
                        </div>

                        <div className="pt-4 border-t border-white/15 mt-6 flex items-center justify-between text-xs font-mono">
                          <span className="text-white font-semibold uppercase tracking-[0.14em] inline-flex items-center gap-1.5">
                            <span>Read</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>

                          <div className="flex items-center gap-3 text-white/70 tabular-nums">
                            <span>{post.views} reads</span>
                            <span aria-hidden="true">·</span>
                            <span>{post.comments?.length || 0} comments</span>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </motion.div>
        ) : (
          /* MUSEUM-GRADE ESSAY READER CANVAS */
          <motion.section
            key="post-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bg-[#1b243b] py-14 sm:py-20 min-h-screen relative"
          >
            {/* Reading Progress Indicator */}
            <div className="fixed top-0 left-0 right-0 z-50 h-[2px] bg-white/10 pointer-events-none">
              <div
                className="h-full bg-white transition-all duration-150"
                style={{ width: `${readingProgress}%` }}
              />
            </div>

            <div className="w-full max-w-5xl mx-auto px-6 sm:px-10 lg:px-14 space-y-12">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/15 pb-6">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBlogPost(null);
                    window.scrollTo({ top: 0, behavior: 'instant' });
                  }}
                  className="border border-white/25 px-4 py-2 text-white/85 hover:text-white hover:border-white text-xs font-mono inline-flex items-center gap-2 transition-colors cursor-pointer uppercase tracking-wider"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>All Articles</span>
                </button>

                <span className="text-[11px] font-mono text-white/70 uppercase tracking-[0.18em] tabular-nums">
                  {readingProgress}% Read
                </span>
              </div>

              {/* ESSAY HEADER */}
              <header className="max-w-3xl space-y-5">
                <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono text-white/75 uppercase tracking-[0.16em]">
                  <span className="text-white font-semibold">{activeBlogPost.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeBlogPost.date}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeBlogPost.readTime}</span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-serif font-semibold text-white tracking-tight leading-[1.15]">
                  {activeBlogPost.title}
                </h1>

                <p className="text-white/80 text-base sm:text-lg font-sans leading-relaxed">
                  {activeBlogPost.excerpt}
                </p>

                <div className="w-32 h-[1px] bg-white/75 pt-1" />
              </header>

              {/* 12-COLUMN ASYMMETRIC READER CANVAS */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
                {/* LEFT 8 COLUMNS: HERO PLATE & ESSAY PROSE */}
                <div className="lg:col-span-8 space-y-10">
                  <figure className="space-y-3">
                    <div className="aspect-[16/10] border border-white/20 overflow-hidden bg-[#101522]">
                      <img
                        src={safeUrl(activeBlogPost.image, true) || '/share/workstation-laptop.jpg'}
                        alt={activeBlogPost.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <figcaption className="text-[11px] font-mono text-white/60 uppercase tracking-[0.16em]">
                      FIG. 01 · {activeBlogPost.category} — Udochukwu Editorial Desk
                    </figcaption>
                  </figure>

                  <div className="max-w-prose text-white/90 font-sans text-base sm:text-[17px] leading-[1.8] space-y-6">
                    {activeBlogPost.content.split('\n\n').map((para, pIdx) => {
                      const trimmed = para.trim();
                      if (!trimmed) return null;

                      if (trimmed.startsWith('## ')) {
                        const headingText = trimmed.slice(3).trim();
                        return (
                          <h2
                            key={pIdx}
                            id={slugifyHeading(headingText, pIdx)}
                            className="text-2xl sm:text-3xl font-serif font-semibold text-white pt-6 pb-1 scroll-mt-24"
                          >
                            {headingText}
                          </h2>
                        );
                      }

                      if (trimmed.startsWith('### ')) {
                        const subText = trimmed.slice(4).trim();
                        return (
                          <h3
                            key={pIdx}
                            id={slugifyHeading(subText, pIdx)}
                            className="text-xl font-serif font-semibold text-white pt-4 scroll-mt-24"
                          >
                            {subText}
                          </h3>
                        );
                      }

                      if (trimmed.startsWith('- ') || /^\d+\.\s/.test(trimmed)) {
                        const items = trimmed.split('\n').filter((line) => line.trim().length > 0);
                        const isOrdered = /^\d+\.\s/.test(trimmed);
                        const Tag = isOrdered ? 'ol' : 'ul';
                        return (
                          <Tag
                            key={pIdx}
                            className={`space-y-3 pl-5 text-white/85 ${
                              isOrdered ? 'list-decimal' : 'list-disc'
                            }`}
                          >
                            {items.map((it, itIdx) => (
                              <li key={itIdx} className="leading-relaxed">
                                {renderInlineBold(it.replace(/^(\d+\.\s*|-\s*)/, ''))}
                              </li>
                            ))}
                          </Tag>
                        );
                      }

                      const isLeadPara = pIdx === firstProseIndex;
                      return (
                        <p
                          key={pIdx}
                          className={
                            isLeadPara
                              ? 'first-letter:font-serif first-letter:text-5xl first-letter:font-semibold first-letter:float-left first-letter:mr-3.5 first-letter:mt-1 first-letter:leading-none first-letter:text-white leading-[1.8]'
                              : 'leading-[1.8]'
                          }
                        >
                          {renderInlineBold(trimmed)}
                        </p>
                      );
                    })}
                  </div>
                </div>

                {/* RIGHT 4 COLUMNS: STICKY MARGIN RAIL */}
                <aside className="lg:col-span-4 lg:sticky lg:top-20 space-y-6">
                  {/* Live Metrics & Actions Card */}
                  <div className="bg-[#141a2b]/85 border border-white/15 p-6 space-y-5">
                    <span className="text-[10px] font-mono text-white/65 uppercase tracking-[0.2em] block">
                      Article Telemetry
                    </span>

                    <div className="grid grid-cols-3 gap-3 border-y border-white/15 py-4 text-left font-mono tabular-nums">
                      <div>
                        <span className="text-[10px] text-white/60 uppercase block">Reads</span>
                        <strong className="text-lg text-white font-semibold">
                          {activeBlogPost.views}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-white/60 uppercase block">Upvotes</span>
                        <strong className="text-lg text-white font-semibold">
                          {activeBlogPost.likes}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-white/60 uppercase block">Notes</span>
                        <strong className="text-lg text-white font-semibold">
                          {activeBlogPost.comments?.length || 0}
                        </strong>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={(e) => void handleLikePost(activeBlogPost.id, e)}
                        disabled={likingId === activeBlogPost.id}
                        className="w-full border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white text-xs font-mono font-semibold uppercase tracking-[0.16em] py-3 px-4 flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>
                          {likingId === activeBlogPost.id
                            ? 'Recording...'
                            : `Upvote Essay (${activeBlogPost.likes})`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleCopyArticleLink}
                        className="w-full border border-white/25 hover:border-white text-white text-xs font-mono font-semibold uppercase tracking-[0.16em] py-3 px-4 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        {copiedLink ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-300" />
                            <span>Copied Link</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy Essay Link</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Section Outline */}
                  {activeOutline.length > 0 && (
                    <div className="bg-[#141a2b]/85 border border-white/15 p-6 space-y-3">
                      <span className="text-[10px] font-mono text-white/65 uppercase tracking-[0.2em] block">
                        Section Outline
                      </span>
                      <nav className="space-y-2">
                        {activeOutline.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              const target = document.getElementById(item.id);
                              if (target) {
                                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }
                            }}
                            className={`block w-full text-left text-xs font-sans text-white/80 hover:text-white transition-colors cursor-pointer ${
                              item.level === 3 ? 'pl-3 text-white/65' : 'font-medium'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </nav>
                    </div>
                  )}

                  {/* Unboxed Topic Keywords & Next Essay Jump */}
                  <div className="bg-[#141a2b]/85 border border-white/15 p-6 space-y-5">
                    {activeBlogPost.tags && activeBlogPost.tags.length > 0 && (
                      <div className="space-y-2">
                        <span className="text-[10px] font-mono text-white/65 uppercase tracking-[0.2em] block">
                          Topics Covered
                        </span>
                        <p className="text-xs font-mono text-white/80 leading-relaxed">
                          {activeBlogPost.tags.join(' · ')}
                        </p>
                      </div>
                    )}

                    {nextArticle && nextArticle.id !== activeBlogPost.id && (
                      <div className="pt-4 border-t border-white/15 space-y-2">
                        <span className="text-[10px] font-mono text-white/65 uppercase tracking-[0.2em] block">
                          Continue Reading
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleOpenPost(nextArticle)}
                          className="text-left group w-full cursor-pointer space-y-1.5"
                        >
                          <span className="block font-serif text-base font-semibold text-white group-hover:underline underline-offset-4 leading-snug">
                            {nextArticle.title}
                          </span>
                          <span className="text-[11px] font-mono text-white/65 uppercase tracking-wider inline-flex items-center gap-1">
                            <span>Open Next Essay</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                </aside>
              </div>

              {/* READER FEEDBACK & COMMENTS */}
              <div className="pt-12 border-t border-white/15 max-w-3xl space-y-8">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-2xl font-serif font-semibold text-white flex items-center gap-3">
                    <MessageSquare className="w-5 h-5" />
                    <span>Reader Feedback ({activeBlogPost.comments?.length || 0})</span>
                  </h3>
                </div>

                <div className="space-y-4">
                  {!activeBlogPost.comments || activeBlogPost.comments.length === 0 ? (
                    <p className="text-white/70 text-xs font-mono uppercase tracking-wider border border-white/15 bg-[#141a2b]/60 p-6">
                      No reader notes published yet. Share your perspective below.
                    </p>
                  ) : (
                    activeBlogPost.comments.map((com) => (
                      <div
                        key={com.id}
                        className="bg-[#141a2b]/85 p-5 sm:p-6 border border-white/15 flex gap-4"
                      >
                        <div className="h-10 w-10 bg-white text-slate-950 flex items-center justify-center shrink-0 text-xs font-mono font-bold uppercase">
                          {com.author.slice(0, 2)}
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-sm font-semibold text-white">{com.author}</span>
                            <span aria-hidden="true" className="text-white/40">
                              ·
                            </span>
                            <span className="text-[11px] font-mono text-white/60">
                              {com.createdAt}
                            </span>
                          </div>
                          <p className="text-white/85 text-sm leading-relaxed font-sans">
                            {com.content}
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="bg-[#141a2b]/85 p-6 sm:p-8 border border-white/15">
                  <h4 className="text-xs font-mono font-semibold text-white uppercase tracking-[0.18em] mb-5">
                    Leave a Comment
                  </h4>

                  <form onSubmit={handlePostComment} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/80 uppercase block">
                          Name *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="e.g., Segun Adesola"
                          value={commentName}
                          onChange={(e) => setCommentName(e.target.value)}
                          className="w-full bg-[#181d2c] text-white px-4 py-3 border border-white/20 text-xs font-mono focus:border-white focus:outline-hidden"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/80 uppercase block">
                          Email (Private · Optional)
                        </label>
                        <input
                          type="email"
                          placeholder="name@company.com"
                          value={commentEmail}
                          onChange={(e) => setCommentEmail(e.target.value)}
                          className="w-full bg-[#181d2c] text-white px-4 py-3 border border-white/20 text-xs font-mono focus:border-white focus:outline-hidden"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-mono text-white/80 uppercase block">
                        Comment *
                      </label>
                      <textarea
                        rows={4}
                        required
                        placeholder="Write your thoughts..."
                        value={commentContent}
                        onChange={(e) => setCommentContent(e.target.value)}
                        className="w-full bg-[#181d2c] text-white px-4 py-3 border border-white/20 text-xs font-mono focus:border-white focus:outline-hidden"
                      />
                    </div>

                    {commentError && (
                      <p className="text-xs font-mono text-rose-300">{commentError}</p>
                    )}

                    <button
                      type="submit"
                      id="submit-comment-button"
                      disabled={isPostingComment}
                      className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.18em] px-6 py-3.5 inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <span>{isPostingComment ? 'Posting...' : 'Post Comment'}</span>
                      <SendHorizontal className="w-3.5 h-3.5" />
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

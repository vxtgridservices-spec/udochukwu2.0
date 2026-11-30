import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { submitContactServer } from '../utils/storage';
import { trackAction } from '../utils/tracker';
import {
  PhoneForwarded,
  Linkedin,
  Facebook,
  Instagram,
  CheckSquare,
  SendHorizontal,
} from 'lucide-react';
import { ContactPreFill } from '../types';

export default function Contact({ preFill }: { preFill?: ContactPreFill }) {
  const [cName, setCName] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cSubject, setCSubject] = useState(preFill?.subject || 'Acquiring New Website');
  const [cMessage, setCMessage] = useState(preFill?.message || '');
  const [contactError, setContactError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isContactSubmitted, setIsContactSubmitted] = useState(false);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cEmail.trim() || !cMessage.trim()) {
      setContactError('Please complete your name, email address, and project message.');
      return;
    }

    setContactError('');
    setIsSubmitting(true);
    const result = await submitContactServer({
      name: cName.trim(),
      email: cEmail.trim(),
      phone: cPhone.trim(),
      subject: cSubject,
      message: cMessage.trim(),
    });
    setIsSubmitting(false);

    if (!result.ok) {
      setContactError(result.error || 'Unable to send your message right now. Please try again.');
      return;
    }

    trackAction(`Submitted an Inbound Inquiry: Subject: "${cSubject}" by ${cName}`);

    setIsContactSubmitted(true);
    setCName('');
    setCEmail('');
    setCPhone('');
    setCMessage('');
  };

  return (
    <div className="bg-[#181d2c] text-white">
      {/* 1. HERO BAND (Periwinkle Indigo Wash — Editorial Header) */}
      <section className="bg-[#485180] py-20 sm:py-24 border-b border-white/10">
        <div className="w-full max-w-5xl mx-auto px-6 sm:px-10 lg:px-14 text-left">
          <span className="text-[11px] font-mono text-white/80 tracking-[0.22em] uppercase block mb-4">
            Direct Inquiries &amp; Client Desk
          </span>
          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-sans font-semibold text-white tracking-tight">
            Contact / Inquiries
          </h1>
          <div className="w-full max-w-2xl h-[1px] bg-white/80 my-6" />
          <p className="text-white/95 text-xs sm:text-sm tracking-[0.16em] font-mono leading-relaxed max-w-2xl uppercase">
            SHARE PROJECT SPECIFICATIONS, MARKETPLACE QUESTIONS, OR REACH DIRECT CLIENT SUPPORT.
          </p>
        </div>
      </section>

      {/* 2. UNIFIED INQUIRY WORKSPACE & SINGLE CONTACT DIRECTORY (Deep Navy) */}
      <section className="bg-[#1b243b] py-16 sm:py-24">
        <div className="w-full max-w-5xl mx-auto px-6 sm:px-10 lg:px-14">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* LEFT: PROJECT & ORDER INQUIRY FORM */}
            <div className="lg:col-span-7 bg-[#141a2b]/85 border border-white/15 p-6 sm:p-10 space-y-8 shadow-2xl">
              <div className="space-y-2.5 border-b border-white/15 pb-6">
                <span className="text-[11px] font-mono text-white/70 tracking-[0.2em] block uppercase">
                  01. Project &amp; Order Intake
                </span>
                <h2 className="text-2xl sm:text-3xl font-sans font-semibold text-white tracking-tight">
                  Send an Inquiry
                </h2>
                <p className="text-white/75 text-xs font-mono leading-relaxed uppercase tracking-wider">
                  Describe your web build requirements, hardware question, or partnership note below.
                </p>
              </div>

              <AnimatePresence mode="wait">
                {!isContactSubmitted ? (
                  <motion.form
                    key="contact-editor"
                    onSubmit={handleContactSubmit}
                    className="space-y-5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/85 uppercase tracking-wider font-semibold block">
                          Name *
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Your full name"
                          value={cName}
                          onChange={(e) => setCName(e.target.value)}
                          className="w-full bg-[#181d2c] text-white px-4 py-3.5 border border-white/20 focus:border-white focus:outline-none font-mono text-xs sm:text-sm transition-colors"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/85 uppercase tracking-wider font-semibold block">
                          Work Email *
                        </label>
                        <input
                          type="email"
                          required
                          placeholder="name@company.com"
                          value={cEmail}
                          onChange={(e) => setCEmail(e.target.value)}
                          className="w-full bg-[#181d2c] text-white px-4 py-3.5 border border-white/20 focus:border-white focus:outline-none font-mono text-xs sm:text-sm transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/85 uppercase tracking-wider font-semibold block">
                          Phone Number
                        </label>
                        <input
                          type="tel"
                          placeholder="+234 800 000 0000"
                          value={cPhone}
                          onChange={(e) => setCPhone(e.target.value)}
                          className="w-full bg-[#181d2c] text-white px-4 py-3.5 border border-white/20 focus:border-white focus:outline-none font-mono text-xs sm:text-sm transition-colors"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[11px] font-mono text-white/85 uppercase tracking-wider font-semibold block">
                          Inquiry Topic
                        </label>
                        <select
                          value={cSubject}
                          onChange={(e) => setCSubject(e.target.value)}
                          className="w-full bg-[#181d2c] text-white px-4 py-3.5 border border-white/20 focus:border-white focus:outline-none font-mono text-xs sm:text-sm cursor-pointer transition-colors"
                        >
                          <option value="Acquiring New Website">Acquiring New Website</option>
                          <option value="Website Speed Tuneup">Website Speed Tuneup</option>
                          <option value="Google Local SEO Ranking">Google Local SEO Ranking</option>
                          <option value="Buyfromudochukwu Hardware Order">
                            Buyfromudochukwu Hardware Order
                          </option>
                          <option value="Learn with Udochukwu">Learn with Udochukwu</option>
                          <option value="Collaboration Inquiries">Collaboration Inquiries</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-mono text-white/85 uppercase tracking-wider font-semibold block">
                        Project or Order Details *
                      </label>
                      <textarea
                        rows={5}
                        required
                        placeholder="Describe your specifications, timeline, or question..."
                        value={cMessage}
                        onChange={(e) => setCMessage(e.target.value)}
                        className="w-full bg-[#181d2c] text-white px-4 py-3.5 border border-white/20 focus:border-white focus:outline-none font-mono text-xs sm:text-sm min-h-[130px] transition-colors"
                      />
                    </div>

                    {contactError && (
                      <p className="text-xs font-mono text-rose-300">{contactError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full sm:w-auto border border-white bg-white text-slate-950 font-mono text-xs font-semibold tracking-[0.18em] uppercase px-8 py-4 hover:bg-transparent hover:text-white transition-colors cursor-pointer inline-flex items-center justify-center gap-2.5 disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <SendHorizontal className="w-4 h-4" />
                      <span>{isSubmitting ? 'Sending...' : 'Send Message'}</span>
                    </button>
                  </motion.form>
                ) : (
                  <motion.div
                    key="contact-success"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="border border-white/25 p-8 space-y-5 bg-[#181d2c]"
                  >
                    <div className="flex items-center gap-3">
                      <CheckSquare className="w-5 h-5 text-emerald-300" />
                      <h3 className="text-white font-mono text-xs uppercase font-bold tracking-widest">
                        Message Logged
                      </h3>
                    </div>
                    <p className="text-white/85 text-sm font-sans leading-relaxed">
                      Thank you for reaching out. Your inquiry has been saved for Udochukwu&apos;s direct review.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsContactSubmitted(false)}
                      className="border border-white text-white hover:bg-white hover:text-slate-950 text-xs font-mono font-semibold tracking-widest uppercase px-6 py-3 transition-colors cursor-pointer"
                    >
                      Send Another Message
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* RIGHT: SINGLE AUTHORITATIVE CONTACT DIRECTORY & SUPPORT DESK */}
            <div className="lg:col-span-5 space-y-6">
              <div className="border border-white/15 bg-[#141a2b]/85 p-7 sm:p-8 space-y-7 shadow-2xl">
                <div className="space-y-2 border-b border-white/15 pb-5">
                  <span className="text-[11px] font-mono text-white/70 tracking-[0.2em] block uppercase">
                    02. Direct Channels
                  </span>
                  <h2 className="text-2xl font-sans font-semibold text-white tracking-tight">
                    Contact Directory
                  </h2>
                </div>

                <div className="space-y-4 font-mono text-xs tracking-wider uppercase">
                  <div className="pb-3.5 border-b border-white/10">
                    <span className="text-white/60 block mb-1 text-[10px]">Operations</span>
                    <strong className="text-white font-semibold block">
                      Nigeria &amp; Remote Worldwide
                    </strong>
                  </div>
                  <div className="pb-3.5 border-b border-white/10">
                    <span className="text-white/60 block mb-1 text-[10px]">Hotline &amp; WhatsApp</span>
                    <a
                      href="tel:+2347052199651"
                      className="text-white hover:text-emerald-300 font-semibold block transition-colors"
                    >
                      +234 (0) 705 219 9651
                    </a>
                  </div>
                  <div className="pb-3.5 border-b border-white/10">
                    <span className="text-white/60 block mb-1 text-[10px]">General Inquiries</span>
                    <a
                      href="mailto:hello@udochukwu.com.ng"
                      className="text-white hover:text-sky-300 font-semibold block transition-colors break-all"
                    >
                      hello@udochukwu.com.ng
                    </a>
                  </div>
                  <div>
                    <span className="text-white/60 block mb-1 text-[10px]">Project Proposals</span>
                    <a
                      href="mailto:projects@udochukwu.com.ng"
                      className="text-white hover:text-sky-300 font-semibold block transition-colors break-all"
                    >
                      projects@udochukwu.com.ng
                    </a>
                  </div>
                </div>

                <div className="pt-5 border-t border-white/15 space-y-4">
                  <a
                    href="https://wa.me/2347052199651?text=Hello%20Udochukwu%2C%20I%20would%20like%20to%20connect."
                    target="_blank"
                    rel="noreferrer"
                    className="border border-white bg-white text-slate-950 hover:bg-transparent hover:text-white font-mono text-xs font-semibold tracking-[0.16em] uppercase px-5 py-3.5 transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                  >
                    <PhoneForwarded className="w-4 h-4" />
                    <span>Open WhatsApp Desk</span>
                  </a>

                  <div className="flex gap-2.5 justify-center">
                    {[
                      {
                        href: 'https://www.linkedin.com/in/victor-udochukwu-b34b7a36a',
                        label: 'LinkedIn',
                        icon: <Linkedin className="w-4 h-4" />,
                      },
                      {
                        href: 'https://www.facebook.com/share/1BnWYPhbzQ/',
                        label: 'Facebook',
                        icon: <Facebook className="w-4 h-4" />,
                      },
                      {
                        href: 'https://www.instagram.com/senatorsson001',
                        label: 'Instagram',
                        icon: <Instagram className="w-4 h-4" />,
                      },
                    ].map((s) => (
                      <a
                        key={s.label}
                        href={s.href}
                        target="_blank"
                        rel="noreferrer"
                        className="h-10 w-10 border border-white/20 hover:border-white bg-[#181d2c] hover:bg-white text-white/80 hover:text-slate-950 flex items-center justify-center transition-colors"
                        title={s.label}
                      >
                        {s.icon}
                      </a>
                    ))}
                  </div>
                </div>
              </div>

              <div className="border border-white/15 bg-[#3c7b8c]/25 p-7 space-y-3">
                <span className="text-[11px] font-mono text-white/75 tracking-[0.18em] block uppercase">
                  Marketplace &amp; Client Support
                </span>
                <h3 className="text-lg font-sans font-semibold text-white">
                  Buyfromudochukwu Desk
                </h3>
                <div className="w-16 h-[1px] bg-white/70" />
                <p className="text-xs font-mono text-white/85 leading-relaxed uppercase tracking-wider">
                  Order status updates, Enugu Payment-on-Delivery coordination, nationwide courier tracking, and buyer warranty support.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

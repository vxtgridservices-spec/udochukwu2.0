# Security Summary

**Reviewed Files**: 17
**Issues Resolved**: 9

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Credentials & Client Auth Bypass | `src/components/ClientDashboard.tsx` | 29–647 | Admin sign-in verified a hardcoded passcode (`Holy5346`) in browser JavaScript and stored an authentication flag in `localStorage`. | Critical | Fixed | Replaced with server-verified `/api/admin/claim` (first-run `scryptSync` password setup with `0600` file lock) and `/api/admin/login` issuing 12-hour HMAC-SHA256 Bearer tokens held solely in React memory. |
| Public Admin Exposure & Storefront Tampering | `src/components/Layout.tsx`, `src/components/Buyfromudochukwu.tsx` | 30–316 | Navigation drawer, footer links, and public product cards exposed `/dashboard` links, inline edit buttons, product editing forms, and review deletion controls to anonymous visitors. | High | Fixed | Removed all admin links from navigation/footer and removed all editing/delete UI from public pages; administrative actions now exist exclusively behind direct `/admin` authentication. |
| Unauthenticated Write & Delete API Endpoints | `server.ts` | 358–1741 | Admin mutations (`POST /api/marketplace/products`, `POST /api/ad-config`, `POST/DELETE /api/blogs`, `DELETE /api/reviews/:id`, `POST /api/site-settings`, `POST /api/send-email`, `PATCH/DELETE /api/marketplace/orders/:id`, `DELETE /api/leads/:type/:id`) lacked Bearer authorization checks. | Critical | Fixed | Applied `requireAdmin` middleware verifying HMAC-SHA256 tokens, expiration, and server-side revocation (`revokedTokens`) on every privileged read, write, and delete route. |
| Client-Controlled Checkout Pricing & COD Rules | `server.ts`, `src/components/Buyfromudochukwu.tsx` | 1203–1293 | Checkout previously accepted client-calculated totals, payment rules, and arbitrary item records from browser requests. | High | Fixed | `POST /api/marketplace/order` now looks up products from the server catalog, rejects out-of-stock or invalid quantities, recomputes `totalAmount`, and enforces Enugu-only Payment-on-Delivery eligibility server-side. |
| Unauthenticated Customer PII & Telemetry Access | `server.ts`, `src/components/VisitorTracker.tsx` | 1198–1788 | Customer orders (`GET /api/marketplace/orders`), lead inbox (`/api/leads`), commenter emails inside `GET /api/blogs`, and live visitor SSE/session logs were readable without sign-in. | High | Fixed | Gated orders, leads, and session telemetry behind `requireAdmin`, switched live SSE to one-time 30-second tickets (`POST /api/tracker/sse-ticket`), and stripped private emails from `GET /api/blogs`. |
| Unsanitized HTML Injection & Raw DOM Sinks | `server.ts`, `src/App.tsx` | 827–896, 1917 | Admin outbound emails interpolated raw message text into HTML templates, and JSON-LD schema used `innerHTML`. | Medium | Fixed | Added `escapeHtml` before converting newlines in `/api/send-email`, escaped `<` inside server JSON-LD, and switched client Schema.org injection in `src/App.tsx` to `.textContent`. |
| Unsafe URL Protocols in User Links & Media | `src/utils/storage.ts`, `src/components/Testimonials.tsx`, `src/components/FreeAudit.tsx` | 14–36 | User-submitted website links, promo video URLs, and image fields could contain `javascript:` or `data:text/html` payloads. | Medium | Fixed | Added `safeUrl` on the client and `isSafeUrl`/`sanitizeUrl` on the server to enforce `http://`, `https://`, safe root-relative paths, or strictly typed image base64 URLs. |
| Unbounded Multipart Uploads & Endpoint Abuse | `server.ts` | 9–16, 95–113 | `/api/send-email` accepted unbounded file uploads prior to authentication, and login/order/review/comment/ping routes lacked rate limits. | Medium | Fixed | Placed `requireAdmin` ahead of `upload.single("attachment")` with a 5 MB file limit and added sliding-window IP rate limiting across login, orders, leads, comments, reviews, and tracker pings. |
| Fabricated Client-Only Article Counters | `src/components/Insights.tsx`, `server.ts` | 1444–1527 | Article views, likes, and comments previously mutated browser `localStorage` without persisting across users. | Low | Fixed | Wired `Insights.tsx` directly to `GET /api/blogs`, `POST /api/blogs/:id/view`, `POST /api/blogs/:id/like`, and `POST /api/blogs/:id/comments` with server JSON persistence. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Admin Session & Secrets | `server.ts`, `.env.example` | Passcodes are verified with constant-time comparisons (`crypto.timingSafeEqual`) against `ADMIN_PASSCODE` or salted `scryptSync` hashes (`admin_auth.json`), issuing signed 12-hour tokens never stored in `localStorage`. |
| Checkout & Order Integrity | `server.ts` | Unit prices, stock checks, Enugu Payment-on-Delivery eligibility, and order totals are computed strictly on the server from authoritative catalog data. |
| Resource Access Control (RLS) | `server.ts` | Public routes are read-only or validated append-only intakes (`order`, `review`, `comment`, `contact`, `audit`, `newsletter`); reading/modifying customer PII or deleting records requires an authenticated admin token. |
| Safe URL & Content Rendering | `src/utils/storage.ts`, `src/components/Insights.tsx` | Article prose and markdown bold spans render as native React elements without `dangerouslySetInnerHTML`, and external URLs are verified via `safeUrl` before rendering links or media. |
| HTTP Security Headers & Crawling | `server.ts` | Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, disables `x-powered-by`, keeps iframe compatibility, and adds `noindex, nofollow` on `/admin`. |

---

## PoC Verification

### 1. Client-Side Admin Bypass & Unauthenticated API Mutation Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Authentication & Missing Access Control |
| Impact | Critical |
| Affected File | `server.ts:358–371`, `src/components/ClientDashboard.tsx:60–115` |
| Test Scenario | Sending `POST /api/marketplace/products` or `GET /api/marketplace/orders` with no `Authorization` header or a forged Bearer token |

#### How It Was Fixed
Removed the hardcoded passcode from frontend code and attached `requireAdmin` middleware to all privileged catalog, order, lead, blog, review-deletion, settings, and email endpoints on the server.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/marketplace/products` or `GET /api/marketplace/orders` hits `server.ts:1131` / `server.ts:1198` | Routed into `requireAdmin` |
| 2 | `extractBearerToken(req)` (`server.ts:226`) returns `null` or `verifyAdminToken(token)` (`server.ts:189`) rejects invalid HMAC-SHA256 signature | Token validation fails |
| 3 | Middleware returns HTTP `401` `{ error: "Administrator authentication required." }` (`server.ts:366`) before reading or writing data files | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Privileged marketplace catalog writes and private customer order lists cannot be read or modified without a server-signed, non-revoked admin Bearer token.

---

### 2. Tampered Order Price & Non-Enugu Payment-on-Delivery Rejected Server-Side

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Price & Eligibility Tampering |
| Impact | High |
| Affected File | `server.ts:1203–1293` |
| Test Scenario | Submitting `POST /api/marketplace/order` with `city: "Lagos"`, `paymentMethod: "Payment on Delivery (Enugu - itel Power Tank)"`, and forged/negative item price or out-of-stock `productId` |

#### How It Was Fixed
Checkout requests send only `productId` and `quantity`. The server looks up authoritative catalog items, validates stock and positive integer quantities, recalculates `totalAmount`, and forces `Bank Transfer` if the product or city does not qualify for Enugu COD.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload arrives at `POST /api/marketplace/order` (`server.ts:1203`) | Rate limit checked (`server.ts:1205`) |
| 2 | Server iterates `rawItems`, resolves `product` from `getAuthoritativeCatalog()` (`server.ts:1223–1243`), ignoring any client-supplied price or total | Authoritative price & stock enforced |
| 3 | `city: "Lagos"` fails `isEnuguDestination` check (`server.ts:1265–1268`), downgrading `finalPayment` from COD to `"Bank Transfer"` and calculating `totalAmount` from server prices (`server.ts:1270`) | **Handled Safely** |

#### Conclusion
**Fix Verified** - Attackers cannot discount items, order out-of-stock goods, or force Enugu Payment-on-Delivery on ineligible cities or products.

---

### 3. Unsafe `javascript:` URL Protocol Rejected in Testimonials & Audits

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe Link / Script URI Injection |
| Impact | Medium |
| Affected File | `server.ts:139–160, 1349–1350, 1653`, `src/utils/storage.ts:14–36` |
| Test Scenario | Submitting `website: "javascript:alert(document.domain)"` in `/api/leads/audit` or `projectUrl: "javascript:alert(1)"` in `/api/reviews/submit` |

#### How It Was Fixed
Added strict URL scheme validation (`http://` and `https://` only) on both form handlers (`FreeAudit.tsx`, `Testimonials.tsx`), storage helpers (`safeUrl`), and server request handlers (`isSafeUrl`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious URL `javascript:alert(1)` enters `POST /api/leads/audit` (`server.ts:1653`) or `POST /api/reviews/submit` (`server.ts:1350`) | Checked via `isSafeUrl(raw, false)` |
| 2 | `new URL("javascript:alert(1)").protocol` evaluates to `"javascript:"`, failing `protocol === "http:" \|\| protocol === "https:"` (`server.ts:149`) | Returns `false` |
| 3 | Audit request rejects with HTTP `400`; review strips `projectUrl` to `undefined`; UI `safeUrl` refuses to render non-HTTP anchors | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Arbitrary `javascript:` or `data:text/html` URIs are rejected before storage and blocked from rendering in `<a href>` attributes.

---

### 4. Raw HTML Injection & Private Commenter Email Exposure Prevented

#### Summary
| Field | Value |
|---|---|
| Issue Type | HTML Injection in Email Templates & PII Leakage in Public Feeds |
| Impact | Medium |
| Affected File | `server.ts:626–637, 1917` |
| Test Scenario | Sending `<img src=x onerror=alert(1)>` in email message body, or calling `GET /api/blogs` to inspect comment author email addresses |

#### How It Was Fixed
Email bodies pass through `escapeHtml` before line breaks are converted to `<br>`, and `GET /api/blogs` maps every post through `stripCommentEmails` before serialization.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `<img src=x onerror=alert(1)>` enters `POST /api/send-email` (`server.ts:1900`) after `requireAdmin` passes | Reaches `escapeHtml(message)` (`server.ts:1917`) |
| 2 | `<`, `>`, `"`, `'` convert to HTML entities (`&lt;img ...&gt;`) inside email markup | Rendered as literal text, not active DOM |
| 3 | Public `GET /api/blogs` (`server.ts:1444`) executes `getStoredBlogs().map(stripCommentEmails)` (`server.ts:1445`) setting `email: ""` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Active HTML payloads cannot execute inside outbound emails, and private reader emails never appear in public blog API responses.

---

### 5. Live Visitor Stream Authentication with One-Time Short-Lived Tickets

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unauthenticated Telemetry Stream Access |
| Impact | High |
| Affected File | `server.ts:1750–1788`, `src/components/VisitorTracker.tsx` |
| Test Scenario | Opening `EventSource('/api/tracker/live-sse')` or `GET /api/tracker/live-sse?ticket=forged` without first obtaining a ticket via authenticated `POST /api/tracker/sse-ticket` |

#### How It Was Fixed
Replaced open `GET /api/tracker/live-sse` and `/api/tracker/sessions` endpoints with `requireAdmin` protection and an ephemeral 30-second one-time ticket exchange so long-lived admin Bearer tokens never appear in query strings.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Direct request hits `GET /api/tracker/live-sse?ticket=forged` (`server.ts:1759`) | Looks up `sseTickets.get("forged")` (`server.ts:1761`) |
| 2 | Lookup returns `undefined` (or expired entry); server returns HTTP `401` (`server.ts:1763`) | Stream connection refused |
| 3 | Valid tickets from authenticated `POST /api/tracker/sse-ticket` are immediately deleted upon use (`server.ts:1766`) preventing replay | **Blocked Safely** |

#### Conclusion
**Fix Verified** - Live visitor IP addresses, geo records, and session activity streams are restricted to authenticated admin sessions with single-use stream tickets.

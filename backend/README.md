# Dream Spex API

Spring Boot 3.4 / Java 21 backend foundation for Dream Spex.

## Local startup

Activate the `local` profile and set the database values in the process environment, then run from either the repository root or `backend`. With the `local` profile, Spring also imports an optional `.env` file from the working directory or `backend/.env`; process environment variables take precedence.

```powershell
$env:SPRING_PROFILES_ACTIVE = "local"
$env:DREAMSPEX_SMS_PROVIDER = "mock"
$env:SPRING_DATASOURCE_URL = "jdbc:mysql://localhost:3306/dreamspex?serverTimezone=UTC"
$env:SPRING_DATASOURCE_USERNAME = "..."
$env:SPRING_DATASOURCE_PASSWORD = "..."
$env:DREAMSPEX_JWT_SECRET = "a-local-secret-with-at-least-32-characters"
$env:DREAMSPEX_OTP_SECRET = "another-local-secret-with-at-least-32-characters"
$env:MAIL_HOST = "smtp.gmail.com"
$env:MAIL_PORT = "587"
$env:MAIL_USERNAME = "your-gmail-address@gmail.com"
$env:MAIL_PASSWORD = "your-gmail-app-password"
$env:MAIL_FROM = "your-gmail-address@gmail.com"
mvn spring-boot:run
```

Flyway creates the identity tables and seeds role definitions only. It never creates a production user or logs OTP values. The API is available under `/api/v1`; OpenAPI UI is at `/swagger-ui.html`.

## Implemented Phase 2 foundation

- Java 21 and Spring Boot/Maven project
- Profile-based datasource and CORS configuration
- Flyway identity baseline
- Request correlation IDs and stable `application/problem+json` errors
- BCrypt password hashing
- Registration, login, registration OTP verification, password reset, refresh rotation, and logout endpoints
- JWT access tokens with role authorities and active-user checks
- Customer-only `/api/v1/auth/login` and dedicated `/api/v1/auth/admin/login` for `SUPER_ADMIN`
- OTP resend with a 30-second cooldown, attempt/resend limits, and pluggable delivery service
- Server-enforced `CUSTOMER` and `SUPER_ADMIN` authorization
- Customer profile and owned address CRUD under `/api/v1/me`
- Audit-log persistence for authentication events

The refresh token is currently accepted in the JSON request contract so the future frontend client can choose its storage policy. A production deployment should use an HttpOnly, Secure refresh cookie and enable CSRF protection for cookie-authenticated mutations.

OTP codes are stored as HMAC-SHA-256 values using `DREAMSPEX_OTP_SECRET`; if it is omitted, the JWT secret is used as a fallback. Configure a separate secret in deployed environments.

## Phase 1 endpoints

- `POST /api/v1/auth/register`
- `GET /api/v1/auth/registration-options`
- `POST /api/v1/auth/registration/contact` to update a pending registration's contact or verification method
- `POST /api/v1/auth/login` (customer accounts only)
- `POST /api/v1/auth/admin/login` (Super Admin accounts only)
- `POST /api/v1/auth/verify-otp`
- `POST /api/v1/auth/resend-otp`
- `POST /api/v1/auth/verify-widget-access-token`
- `POST /api/v1/auth/registration-widget-sent`
- `POST /api/v1/auth/password-reset-widget-sent`
- `POST /api/v1/auth/resend-widget-otp`
- `GET /api/v1/auth/password-reset-widget-config`
- `POST /api/v1/auth/resend-password-reset-widget-otp`
- `POST /api/v1/auth/forgot-password`
- `POST /api/v1/auth/verify-reset-otp`
- `POST /api/v1/auth/verify-reset-widget-access-token`
- `POST /api/v1/auth/reset-password`
- `POST /api/v1/auth/refresh`
- `POST /api/v1/auth/logout`
- `GET/PATCH /api/v1/me`
- `GET/POST/PATCH/DELETE /api/v1/me/addresses`
- `GET /api/v1/admin/session` (Super Admin authorization smoke endpoint)

The test profile uses a no-op OTP delivery adapter. Local, `prod`, and `production` profiles use Gmail SMTP and require `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, and `MAIL_FROM`; startup fails if the required mail configuration is missing. For Gmail, use an app password rather than an account password and enable STARTTLS on port 587. OTP values are never logged or returned by the API.

Customer registration OTP channels are stored in the `admin_settings` row and are controlled independently by a SUPER_ADMIN through Admin Settings. Email OTP is enabled by default and mobile OTP is disabled by default; changing either setting does not require an application redeployment. Customer login accepts email or phone with a password. Registration mobile OTP uses the MSG91 OTP Widget. Configure these values only in the backend environment:

- `DREAMSPEX_SMS_PROVIDER=msg91`
- `DREAMSPEX_SMS_MSG91_WIDGET_ID` with the Widget ID
- `DREAMSPEX_SMS_MSG91_WIDGET_AUTH_TOKEN` with the Widget Auth Token
- `DREAMSPEX_SMS_MSG91_AUTH_KEY` with the account Authkey used in the documented retry, verify, and access-token verification request headers

Mobile registration uses MSG91's Web SDK custom-UI flow so CAPTCHA remains enabled and is rendered and verified by MSG91 in the browser. The browser receives the Widget ID and Widget Auth Token from `GET /api/v1/auth/registration-widget-config`; the Widget Auth Token is a client-side widget credential and is visible in browser traffic by design. The account Authkey is never sent to the frontend. MSG91 handles mobile OTP send, retry, and OTP verification through the SDK; Dream Spex sends the returned access token to the backend, which validates it with the account Authkey before activating registration. The Widget Auth Token, account Authkey, CAPTCHA proof, OTP, and access token are never written to Dream Spex logs. Existing Flow SMS remains available for notifications.

Promotional SMS campaigns are separate from OTP and transactional SMS. They use the existing MSG91 Flow gateway and only the approved promotional DLT templates configured in the backend. The backend template endpoint returns this configured catalog; it does not fetch templates live from MSG91, so copy each approved ID and body from MSG91 exactly:

- `DREAMSPEX_SMS_PROMOTIONAL_TEMPLATE_ID` — approved promotional DLT/Flow template identifier
- `DREAMSPEX_SMS_PROMOTIONAL_TEMPLATE_BODY` — exact approved template body; use only `{{name}}` and/or `{{offerCode}}` for approved variable positions
- Or configure multiple templates with `DREAMSPEX_SMS_PROMOTIONAL_TEMPLATES` as a JSON array of `{"id":"...","body":"..."}` entries. When this list is present, it replaces the legacy single-template pair.
- `DREAMSPEX_SMS_MSG91_TEMPLATE_ID` is accepted as a legacy fallback for the promotional template ID only when the promotional-specific ID is unset. The promotional template body is still required; an explicitly configured multi-template list takes precedence.
- `DREAMSPEX_SMS_PROMOTIONAL_NAME_VARIABLE` and `DREAMSPEX_SMS_PROMOTIONAL_OFFER_CODE_VARIABLE` — MSG91 Flow variable keys for those positions (default `VAR1` and `VAR2`)
- `DREAMSPEX_SMS_PROVIDER=msg91`, `DREAMSPEX_SMS_MSG91_AUTH_KEY`, and optional `DREAMSPEX_SMS_MSG91_FLOW_URL` (defaults to `https://control.msg91.com/api/v5/flow/`)

`DREAMSPEX_SMS_PROVIDER` must be explicitly configured. `msg91` selects the real MSG91 Flow gateway in any supported profile; `mock` is accepted only with `local`, `dev`, or `test`. The local startup example sets `mock` to prevent accidental external sends. For an explicitly authorized test, set `DREAMSPEX_SMS_PROVIDER=msg91` and use only an opted-in test number. The MSG91 Flow must already be approved for promotional traffic and configured with the correct sender ID, Principal Entity ID, and promotional route. These are associated with the approved Flow/template in MSG91; they are not sent as route overrides in the Flow request. The Admin Panel remains unable to send while no valid template ID/body pair is configured. The selected ID and exact configured body are saved on each campaign; dispatch stops if the current backend body no longer matches the saved body. The account registration preference is stored separately as `promotional_sms_opt_in` and defaults to false for existing customers; customers can grant or withdraw consent in Account settings. Campaign creation accepts active accounts with valid Indian mobile numbers and explicit SMS consent, and delivery rechecks those conditions immediately before sending. The queue is asynchronous, one recipient per tracked campaign record, and new campaigns are limited to 10,000 recipients per request. MSG91 does not provide cost estimates through the current Flow send integration. A successful Flow response with a valid request ID marks the recipient `ACCEPTED` and its submission status `SUBMITTED`; this does not mean `SENT` or `DELIVERED`. This backend has no verified delivery-report callback contract, so delivery status remains `UNKNOWN` until one is integrated.

Flyway migration V62 adds the dedicated consent timestamp and promotional campaign/recipient persistence. V63 aligns its UUID columns with Hibernate's `VARCHAR(36)` mappings. V64 stores each campaign's selected promotional template ID. V65 stores provider submission evidence and separate submission/delivery statuses; it reclassifies legacy unverified `SENT` rows as `UNKNOWN`. Deploy the backend so Flyway applies these migrations before using Customer Management or Promotional SMS. No OTP endpoint, template, verification flow, or browser credential is changed by promotional campaign setup.

Password recovery accepts either `identifier` or the legacy `email` field. Email recovery sends a one-time reset link using `FRONTEND_BASE_URL` (15-minute expiry). Phone recovery uses the same browser MSG91 OTP Widget SDK send, retry, and access-token verification calls as mobile registration; `PASSWORD_RESET` is stored only as the Dream Spex challenge purpose. The backend returns the same Widget ID and Widget Auth Token configuration and verifies the returned access token with the account Authkey. `/api/v1/auth/verify-reset-widget-access-token` exchanges a verified provider token for a ten-minute reset token accepted by `/api/v1/auth/reset-password`. Requests are limited to three per identifier per ten minutes, and five incorrect verification attempts block further attempts for fifteen minutes. The older server-generated SMS OTP verification endpoint and challenge-ID/OTP reset request remain available for compatibility.

The optional `.env` imports are active only with the `local` profile. If `DREAMSPEX_SMS_PROVIDER=msg91` is loaded from `.env`, the local profile selects the real gateway; this can send queued SMS, so use `mock` for ordinary local development and switch to `msg91` only for an explicitly authorized test. Production and staging must receive secrets through their process environment or secret manager; `.env` is not imported for those profiles.

OTP verification is idempotent: a verified challenge returns success without another MSG91 request, and the provider's code `703` response for an already-verified OTP completes the local challenge. Resending returns a replacement challenge ID and expires older pending challenges for that identifier and purpose.

For web registration, keep CAPTCHA Validation enabled and disable Invisible OTP and Mobile Integration if they are enabled; MSG91 documents those features for mobile-app integrations, not its Web SDK. The custom OTP screen must include the SDK CAPTCHA render container. Do not call the Widget REST send/retry/verify endpoints from the backend for this CAPTCHA-enabled web flow, because MSG91 documents CAPTCHA validation as unsupported by those REST endpoints.

At startup, the backend logs safe resolved SMTP diagnostics: active profile, host, port, whether username/password are configured, sender, whether username matches sender, the resolved JavaMailSender username, and whether SMTP authentication/STARTTLS are enabled. It never logs the password. Gmail App Password formatting spaces are removed before configuring JavaMail.

## Phase 2 endpoints

- `GET /api/v1/categories` and `GET /api/v1/categories/{slug}`
- `GET /api/v1/products` and `GET /api/v1/products/{id}`
- `GET /api/v1/offers`
- `POST /api/v1/coupons/validate` for customers
- `GET/POST/PATCH/DELETE /api/v1/cart` and `/api/v1/cart/items`
- `GET/POST/DELETE /api/v1/wishlist/items`
- `GET/POST/PATCH/DELETE /api/v1/admin/categories`
- `GET/POST/PATCH/DELETE /api/v1/admin/products`

Public product responses include variant availability and image metadata. Cart quantities are checked against available inventory (`quantity - reserved_quantity`) on the server. Checkout, order, payment, and Franchise Admin APIs are intentionally not included in Phase 2.

## Phase 3 endpoints

- `GET/POST/PATCH/DELETE /api/v1/prescriptions`
- `POST /api/v1/prescriptions/{id}/files`
- `GET /api/v1/prescriptions/files/{fileId}`
- `GET /api/v1/admin/prescriptions`
- `PATCH /api/v1/admin/prescriptions/{id}/review`
- Customer lens options at `GET /api/v1/prescriptions/lens-options` and `GET /api/v1/prescriptions/{id}/recommendations`
- SUPER_ADMIN lens option CRUD at `GET/POST /api/v1/admin/prescriptions/lens-options` and `PATCH/DELETE /api/v1/admin/prescriptions/lens-options/{id}`
- `GET /api/v1/membership-plans`
- `POST /api/v1/membership-plans/{id}/activate`
- `GET /api/v1/membership-plans/me/current`
- `GET/POST/PATCH/DELETE /api/v1/admin/membership-plans`
- `GET /api/v1/me/notifications`
- `POST /api/v1/me/notifications/{id}/read`

Prescription uploads use the local development filesystem adapter under the system temporary directory and store only metadata in MySQL. The adapter accepts JPEG, PNG, and PDF files up to 10 MB. Replace it with a managed storage adapter before non-local deployment. Memberships do not perform wallet, referral, or automatic renewal billing.

Lens option prices, availability, and display order are managed in the existing `lens_options` table. Customer responses omit unavailable or unpriced options; cart configuration and checkout validate the current server-side price and require re-selection when a cart price has changed. V18 adds display order and safely ensures the standard material option without modifying earlier migrations.

## Phase 4 endpoints

- `POST /api/v1/checkout/quote`
- `POST /api/v1/orders` with an `Idempotency-Key` header
- `GET /api/v1/orders`, `GET /api/v1/orders/{id}`, `POST /api/v1/orders/{id}/cancel`
- `POST /api/v1/payments/orders/{orderId}/intent`
- `GET /api/v1/payments/{id}`
- `POST /api/v1/payments/webhooks/razorpay`
- `GET /api/v1/admin/orders`, `PATCH /api/v1/admin/orders/{id}/status`
- `GET /api/v1/admin/payments`

Checkout recalculates prices, discounts, shipping, and stock on the server. Razorpay integration is test-mode structure only; no provider calls or real transactions are performed. Shipping is configurable with `DREAMSPEX_FREE_SHIPPING_THRESHOLD` and `DREAMSPEX_SHIPPING_CHARGE`.

Delivery availability is calculated on the server from the customer's saved address coordinates and the nearest active, configured store using Haversine straight-line distance. The Super Admin manages each store's latitude, longitude, and delivery radius under Admin Settings; active stores require a valid coordinate pair and a radius. `POST /api/v1/checkout/quote` includes availability, distance, and radius, while `POST /api/v1/orders` independently enforces the same rule and records the selected fulfilment store. PIN codes are not used to estimate serviceability. V34 adds nullable store delivery configuration and the order fulfilment-store association; existing stores must be configured before they can serve checkout.

## Phase 5 Super Admin operations

SUPER_ADMIN-only APIs include:

- `GET /api/v1/admin/dashboard`
- `GET /api/v1/admin/customers`, `PATCH /api/v1/admin/customers/{id}/status`
- `PATCH /api/v1/admin/inventory/{variantId}`
- `PATCH /api/v1/admin/products/{id}/status`
- Coupon CRUD under `/api/v1/admin/coupons`
- Customer notifications under `/api/v1/admin/customers/{id}/notifications`
- Audit search under `/api/v1/admin/audit-logs`
- Banner, homepage-content, store, and service CRUD under `/api/v1/admin`

V6 adds banner, homepage content, store, and service tables. All sensitive Phase 5 mutations record audit actions and revoke customer JWT versions when account status changes.

V7 aligns persisted Java `String` UUID and fixed-width string columns with Hibernate's `VARCHAR` mapping. It preserves rows, indexes, and foreign-key names while dropping and recreating only the affected foreign-key constraints during the type change. Run V7 through Flyway before starting with `ddl-auto=validate`.

V8 aligns numeric columns with their Java entity types: counters, quantities, inventory reservations, prescription axes, membership duration, file sizes, and the product-variant optimistic-lock version. It preserves existing data and constraints without table recreation.

V9 changes `refresh_tokens.token_hash` from the historical `CHAR(64)` to `VARCHAR(255)` to match the `String` mapping in `RefreshToken`. The existing unique constraint and index are preserved by the in-place column modification.

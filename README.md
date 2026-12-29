# Myntrazon

Myntrazon is a responsive, multi-category Indian fashion and lifestyle e-commerce web application built with React, TypeScript, Vite, Tailwind CSS v4, and Firebase (Cloud Firestore & Firebase Authentication).

## Key Features

- **Storefront**: Slim navigation header (`MEN`, `WOMEN`, `KIDS`, `HOME`, `BEAUTY`, `GENZ`, `STUDIO`), rotating promotional banner carousel, dynamic Shop By Category grid (including `Men's Wear`), trending/best-selling/new-arrival product shelves, live search, wishlist, shopping bag, and multi-column footer.
- **Dynamic Product Categories**: Admin-managed database categories (`category_tiles`) power both the homepage grid and the mandatory **Select Product Category** dropdown when uploading or editing products, with duplicate prevention, category renaming (synced across linked products), and safe deletion with required product reassignment.
- **Product-Specific UPI QR Checkout**: Each product carries its own isolated UPI payment QR code (`product_qrs`). Customers submit payment proof (screenshot and/or UTR reference) for manual admin verification. Cash On Delivery is not enabled.
- **Customer Accounts & Support**: Google and email/password authentication, saved addresses, order history & tracking timeline, verified buyer reviews, return/refund requests, PDF invoices, real-time customer support chat, and official email support.
- **Standalone Admin Access**: Dedicated **Admin Login** page (`#/admin-login`) accessible from the discreet **Administrator Access** section at the bottom of the footer, backed by verified email and role-based Firestore security rules.

## Tech Stack

- React 19 + TypeScript
- Vite 8 + Tailwind CSS v4
- Firebase Web SDK (Firestore & Authentication)
- Lucide React, Recharts, jsPDF, qrcode

## Local Development

```bash
npm install
npm run dev
```

The development server runs at `http://localhost:3000`.

## Quality Checks & Production Build

```bash
# Type check
npm run lint

# Production build (outputs to dist/)
npm run build

# Preview production build locally
npm run preview

# Lint Firestore security rules
npx eslint firestore.rules
```

## Environment & Firebase Configuration

- Copy `.env.example` to `.env` only if you need to override optional variables such as `VITE_BASE_PATH` (do **not** commit real `.env` files or secrets to GitHub).
- Client Firebase configuration lives in `firebase-applet-config.json`. Firebase Web SDK config values are public client identifiers—security is enforced by `firestore.rules` and Firebase Authentication.
- Before sharing broadly, review and deploy `firestore.rules` to your Firebase project and verify your production domain is listed under **Firebase Console → Authentication → Settings → Authorized domains** so Google Sign-In works smoothly.

## Deployment

Myntrazon uses **hash-based SPA routing** (`#/catalog/...`, `#/product/...`, `#/admin-login`) and a relative Vite base path (`./`), so the compiled `dist/` bundle deploys cleanly without server rewrite rules:

- **Recommended Hosting (with full Firebase backend)**: Firebase Hosting, Vercel, Netlify, or Cloud Run.
- **GitHub Pages**: Static frontend files in `dist/` work cleanly under `https://<username>.github.io/<repo>/` (optionally set `VITE_BASE_PATH="/<repo>/"` during build). All live database reads/writes, authentication, image uploads, checkout, chat, and admin actions communicate securely with Firebase directly from the browser.

## Project Structure

- `src/components/` — Reusable UI components (`Header`, `Footer`, `BrandLogo`, `ProductCard`, `SafeImage`, `AuthModal`, `LiveChatWidget`, `ErrorBoundary`)
- `src/context/StoreContext.tsx` — App state, routing, auth, catalog loading, cart, wishlist, and dynamic category resolution
- `src/pages/` — Customer storefront pages and standalone `AdminLoginPage`
- `src/pages/admin/` — Admin dashboard tabs (products, orders, categories, banners, inventory, returns, coupons, shipping, reviews, analytics, logs, settings)
- `src/lib/` — Firebase initialization, media compression, invoice PDF generation, audit logging, and starter seed helper
- `src/assets/images/` — Local storefront photography copied into `dist/src/assets` on build
- `firestore.rules` & `firebase-blueprint.json` — Firestore security rules and data schema

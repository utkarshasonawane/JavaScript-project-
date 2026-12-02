# QueueLess – Smart Virtual Queue Management System

A modern, responsive, frontend-only SaaS web application for virtual queue management built with **HTML5**, **CSS3**, and **Vanilla JavaScript** — running directly in any browser with **LocalStorage** persistence and **Chart.js** analytics.

## Overview

QueueLess replaces physical waiting lines with digital tokens, live queue tracking, and real-time wait-time estimates for:

- **Hospitals & Clinics**
- **Salons & Beauty Parlours**
- **Banks**
- **Government Service Centres**
- **Restaurants**
- **Other Service-Based Businesses**

## Key Features

- **Landing Page (`index.html`)**: SaaS homepage with live preview ticket, How It Works, features overview, clickable business categories, statistics, and testimonials.
- **Customer Portal (`customer.html`)**:
  - Name & 10-digit mobile validation with session persistence
  - Category filtering, business operating hours & capacity indicators, and service cards
  - Instant sequential token generation (e.g., `A-025`) with duplicate active booking prevention
  - Digital ticket view with offline pure-JS **QR code** generator and **PNG Receipt download**
  - Token cancellation and today's token history
- **Live Queue Tracking (`tracking.html`)**:
  - Search by token number or mobile number + quick switch chips
  - Real-time **Now Serving** spotlight, people ahead, estimated waiting time (`People Ahead × Avg Service Duration`), progress bar, and milestone steps
  - Cross-tab live synchronization via `storage` events & `BroadcastChannel`
- **Browser & In-App Notifications**:
  - Alerts when a token is generated, only 3 people remain ahead, your turn approaches (`Almost Your Turn`), or your token is `Now Serving`
- **Admin Portal (`admin-login.html`, `admin-dashboard.html`, `queue-management.html`, `business-management.html`)**:
  - Demo authentication guard (Credentials: `admin` / `QueueLess@2026` — *for demonstration only, not production security*)
  - KPI stat cards & **Chart.js** analytics (hourly queue traffic & status breakdown)
  - Queue management table with **Call Next**, **Serve**, **Complete**, **Skip**, **Cancel**, **Walk-In Token**, search, and status filtering
  - Business & service management (add/edit businesses, operating hours, capacities, service durations, and activate/deactivate toggles)
  - Light / Dark theme toggle and Reset / Clear Demo Data controls

## Tech Stack

- **Frontend:** HTML5, CSS3, Vanilla JavaScript (zero frameworks)
- **Persistence:** Browser `localStorage` + `BroadcastChannel`
- **Charts & Icons:** Chart.js, Font Awesome 6, Google Fonts (`Inter`, `Plus Jakarta Sans`, `JetBrains Mono`)

## Project Structure

```text
QueueLess/
├── index.html
├── customer.html
├── tracking.html
├── admin-login.html
├── admin-dashboard.html
├── queue-management.html
├── business-management.html
├── css/
│   ├── style.css
│   ├── dashboard.css
│   └── responsive.css
├── js/
│   ├── app.js
│   ├── customer.js
│   ├── queue.js
│   ├── tracking.js
│   ├── admin.js
│   ├── storage.js
│   └── notifications.js
├── assets/
│   └── images/
│       └── logo.svg
└── README.md
```

## Running Locally

Open `index.html` directly in any modern browser, or serve the folder with any static HTTP server:

```bash
npx serve .
```

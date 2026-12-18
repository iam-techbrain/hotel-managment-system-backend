# Hotel Delta Dream — Hotel Management & Channel Manager

A full-stack Property Management System (PMS) and OTA Channel Manager built with React, Vite, Tailwind CSS v4, official `shadcn/ui`, Node.js/Express, and SQLite. Runs as a unified single-container monorepo where the Express backend serves both the REST API and the compiled React frontend on a single port (`5000`, mapped to `5001` in Docker).

## Tech Stack 

- **Frontend:** React 18, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), official `shadcn/ui` (Radix UI, CVA, Sonner toasts), `next-themes`, `lucide-react`, `recharts`
- **Backend:** Node.js, Express 4, SQLite (`sql.js` persisted to `backend/data/hotel.db`), OpenAPI/Swagger JSON
- **Containerization:** Single-container Docker setup (`Dockerfile`, `docker-compose.yml`, port `5001:5000`)

## Key Features

- **Dashboard Overview:**
  - Live KPI cards for Total Bookings, Occupancy Rate, Available Rooms (Deluxe & Premium Deluxe breakdown), and Total Revenue (OTA vs Direct).
  - Date period filtering (`Today`, `Last 7 Days`, `This Month`) with loading skeletons.
  - Channel Distribution progress bars and interactive Recharts Donut chart across MakeMyTrip, Agoda, Goibibo, Booking.com, and Direct / Walk-in.
  - Today's Arrivals and Departures panels with one-click Check-In and Check-Out actions.
- **Official shadcn/ui Collapsible Sidebar & Header:**
  - Desktop icon-only collapsible mode (`collapsible="icon"`) with hover tooltips, edge rail toggle, and `Ctrl + B` keyboard shortcut.
  - Mobile responsive slide-over drawer (`Sheet`).
  - Live available rooms and active bookings count badges.
  - Bottom user menu with Staff Profile editor, PMS Settings dialog, and Log Out.
- **Rooms List & 1st Floor Banquet Hall:**
  - 16 guest rooms across 2nd to 5th floors (`Deluxe` and `Premium Deluxe`) plus 1st Floor Celebration Hall (up to 250 guests).
  - Filter by floor, room type, and live status (`Available`, `Occupied`, `Reserved`, `Cleaning/Maintenance`).
  - Slide-over Room Detail drawer displaying active guest folio, ID proofs, room amenities, housekeeping log, and status actions.
- **Walk-in, Multi-Guest & Concession Booking:**
  - Unified modal supporting both Guest Room and Marriage / Birthday Hall bookings.
  - Guest count stepper (1 to 4 guests) that dynamically adds Name, Phone Number, ID Proof Type (`Aadhaar Card`, `Voter ID`, `Passport`, `Driving License`, `PAN Card`), and ID Number fields for each guest.
  - Built-in Concession / Discount calculation with live final total preview.
- **Bookings Table & Printable Tax Invoice:**
  - Search by guest name, booking ID, room number, or phone; filter by OTA channel and status; sort columns.
  - Printable Room Bill & Tax Invoice modal with editable Food/Room Service charges, Laundry/Extra Bed charges, Concession/Discount, and toggleable 12% GST (6% CGST + 6% SGST).
- **Analytics & Reports:**
  - Hospitality KPIs: ADR, RevPAR, Direct Booking Share, and blended OTA Commissions.
  - 7-Day Revenue Split (Bar Chart) and 7-Day Occupancy Velocity (Area Chart).
  - Channel Net Settlement ledger, Room Category Performance, and CSV export.
- **Express + SQLite REST API:**
  - Persistent SQLite database (`backend/data/hotel.db`) with automatic seeding (`backend/seed.js`).
  - API endpoints for rooms, bookings, banquet hall bookings, staff sign-in, health check (`/api/health`), and OpenAPI specification (`/api/docs`).

## Project Structure

```text
hotel-managment-system/
├── .dockerignore
├── .env.example
├── docker-compose.yml
├── Dockerfile
├── README.md
├── backend/
│   ├── .gitignore
│   ├── database.js
│   ├── package.json
│   ├── seed.js
│   ├── server.js
│   ├── swagger.json
│   ├── data/
│   │   └── .gitkeep
│   ├── models/
│   │   ├── bookingModel.js
│   │   ├── hallModel.js
│   │   └── roomModel.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   ├── bookingRoutes.js
│   │   ├── hallRoutes.js
│   │   └── roomRoutes.js
│   └── utils/
│       └── seedData.js
└── frontend/
    ├── components.json
    ├── index.html
    ├── jsconfig.json
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── hooks/
        │   └── use-mobile.js
        ├── lib/
        │   └── api.js
        ├── data/
        │   └── mockHotelData.js
        └── components/
            ├── AnalyticsReports.jsx
            ├── BookingsTable.jsx
            ├── ChannelBadge.jsx
            ├── DashboardOverview.jsx
            ├── Footer.jsx
            ├── Header.jsx
            ├── LoginScreen.jsx
            ├── ModeToggle.jsx
            ├── NewBookingModal.jsx
            ├── RoomDetailDrawer.jsx
            ├── RoomGrid.jsx
            ├── RoomInvoiceModal.jsx
            ├── Sidebar.jsx
            ├── UserAccountDialogs.jsx
            └── ui/                  # Official shadcn/ui components
```

## Local Development (Without Docker)

### 1. Start Backend Server (Port 5000)

```powershell
cd backend
npm install
npm run seed
npm run dev
```

### 2. Start Frontend Dev Server (Port 6001)

```powershell
cd frontend
npm install
npm run dev
```

Open: `http://localhost:6001` (Vite proxies `/api` requests to `http://127.0.0.1:5000`).

### 3. Production Build Served by Express (Port 5000)

```powershell
cd frontend
npm run build
cd ..\backend
npm start
```

Open: `http://localhost:5000`

## Docker Commands (Single-Container Setup)

### 1. Build & Run Production Container (Port 5001 -> 5000)

```powershell
docker compose up --build -d
```

Open: `http://localhost:5001`

### 2. Check Container Status & Health

```powershell
docker compose ps
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
docker inspect --format "{{.State.Health.Status}}" hotel-delta-dream
```

### 3. View Logs, Restart & Stop

```powershell
docker compose logs -f
docker compose restart
docker compose down
```

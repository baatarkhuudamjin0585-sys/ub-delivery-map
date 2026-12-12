# PROJECT_NOTES.md — UB Delivery Map (Улаанбаатар Хотхон & Байрны Хөтөч)

## 1. Project Overview
- **Purpose:** Mobile-first, night-mode web application for night-shift electronics delivery drivers in Ulaanbaatar, Mongolia.
- **Core Problem Solved:** Google Maps often only locates an apartment complex (`хотхон`) without clearly displaying individual building numbers (`байрны дугаар`), gates (`шлагбаум/хаалт`), entrances (`орц`), or parking (`зогсоол`). This app overlays OpenStreetMap building numbers, entrances, gates, and parking onto an interactive dark/satellite map, allows instant search by complex + building number, and hands off exact building coordinates to Google Maps for turn-by-turn navigation.
- **Target User:** Delivery drivers working in Ulaanbaatar (especially at night / in harsh weather).

## 2. Tech Stack & Build Flags
- **Framework:** React 19 + Vite 6 + TypeScript
- **Styling:** Tailwind CSS v4 (or custom CSS + Lucide icons)
- **Mapping:** MapLibre GL JS (`maplibre-gl`) with OpenFreeMap WebGL vector tiles (`dark` and `liberty` styles) and Esri World Imagery (Satellite) for 60fps smooth zooming without raster tile lag
- **Data Sources (Client-side, Free, No API Key Required):**
  - **OpenStreetMap `api.openstreetmap.org/api/0.6/map.json`:** Fast live fetching of building polygons, `addr:housenumber` / `name` labels, residential complexes (`landuse=residential`), entrances (`entrance`), gates (`barrier=gate`/`lift_gate`), and parking (`amenity=parking`) within the visible map bounds.
  - **OpenStreetMap Nominatim API:** Searching Ulaanbaatar complexes (`хотхон`, `хороолол`), streets, and addresses bounded to UB (`viewbox=106.45,48.10,107.35,47.70`).
- **Persistence:** `localStorage` for driver notes (gate codes, parking tips, lift info), custom night-parking pins (`ub_delivery_custom_parking_v1`), and JSON export.
- **Commands:**
  - `npm.cmd install`
  - `npm.cmd run dev`
  - `npm.cmd run build`

## 3. Design Tokens
- **Theme:** Night Delivery High-Contrast Dark Mode
- **Background:** `#0B0F17` (Deep Slate), `#111827` (Card Surface), `#1F2937` (Elevated Surface)
- **Primary Accent:** `#F59E0B` (Amber 500 — high visibility at night without harsh glare)
- **Secondary Accent:** `#38BDF8` (Sky 400 — GPS / navigation)
- **Success / Parking:** `#10B981` (Emerald 500)
- **Warning / Gate:** `#EF4444` (Red 500)
- **Font:** `Inter`, system-ui, sans-serif (supports Cyrillic cleanly)

## 4. Key Routes / Views
- Single-page mobile-first map interface (`/`) with:
  - Top Search Bar: Complex (`хотхон`) + Building number (`байр`) instant fuzzy search, reverse building-number-to-complex lookup (`src/data/buildingIndex.json` with 685 building numbers extracted from the 2026 report), Smart Copy-Paste Address Parser (`src/services/addressParser.ts`), and quick-jump 58+ UB complexes (`src/data/ubComplexes.ts`)
  - Map Canvas: Large building number badges, gates, entrances, parking, GPS dot, Dark/Satellite layer switcher
  - Bottom Sheet / Drawer: Selected building or complex details, 1-tap Google Maps navigation to exact building coordinates, and Driver Notes (`Шөнийн тэмдэглэл`)

## 5. Environment Variables
- None required for core functionality (uses public OpenStreetMap / Overpass / Nominatim / CartoDB / Esri endpoints).
- Optional future `.env` variables if a backend is added:
  - `VITE_CUSTOM_OVERPASS_URL` (optional custom Overpass mirror)

## 6. Deployment & Git Workflow
- Can be built as a static SPA (`npm.cmd run build` -> `dist/`) and deployed to Vercel, Netlify, or Firebase Hosting.
- Remember: Never commit `.env` files; always confirm before `git push`.

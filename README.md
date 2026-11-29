# Selbuy — AI-Driven Hybrid Buying & Selling Marketplace

Final Year Project (BSE, COMSATS University Islamabad, Attock Campus).
Web-based marketplace with fixed-price listings, auctions/bidding, cart & checkout,
seller/admin dashboards, and an ML recommendation service.

## Structure
| Folder | What it is |
|---|---|
| `selbuy_frontend/` | React + TypeScript + Vite + Tailwind web app |
| `selbuy_backend/` | Node.js / Express API, Supabase (Postgres) migrations, Brevo email |
| `selbuy_ml/` | Python FastAPI recommendation service + training scripts |
| `docs/` | UI mockups and Gantt chart |

## Setup

### 1. Environment variables
Copy the example files and fill in your own keys (never commit the real `.env`):
```bash
cp selbuy_backend/.env.example selbuy_backend/.env
cp selbuy_frontend/.env.example selbuy_frontend/.env
```

### 2. ML service
```bash
cd selbuy_ml/service
python -m venv venv
venv\Scripts\activate        # Windows  (source venv/bin/activate on Linux/macOS)
pip install -r requirements.txt
uvicorn app:app --host 127.0.0.1 --port 8000
```

### 3. Backend
```bash
cd selbuy_backend
npm install
npm run dev
```

### 4. Frontend
```bash
cd selbuy_frontend
npm install
npm run dev
```

On Windows you can start all three at once with `start_selbuy.bat`.

## Notes
- Trained model checkpoints (`*.pt`, `*.joblib`) are not included because of size.
- Database schema lives in `selbuy_backend/supabase/migrations/`.

# Smart Budget — Intelligent Personal Finance Management System

**Course:** Software Engineering (CSE251) — Alamein International University (AIU)  
**Faculty of Computer Science & Engineering**

Smart Budget is a full-stack personal finance management platform integrating **FastAPI**, **SQLite**, **React (Vite + Tailwind CSS)**, and **scikit-learn Machine Learning** trained on a **real public banking dataset** (`misatadata/us-bank-transactions` — 2,000 real bank transactions in `server/data/us_bank_transactions.csv`):
- **S-6 Automatic Transaction Categorization:** `scikit-learn` TF-IDF (1–2 n-grams) + Balanced Logistic Regression (`94.76%` held-out Accuracy, `96.82%` Macro-F1), persisted via `joblib`, with live Admin retraining on approved user corrections.
- **S-7 Spending Forecasting:** `scikit-learn` Ridge Regression time-series forecaster with seasonal features.
- **S-8 Anomaly & Duplicate Detection:** `scikit-learn` `IsolationForest` (fitted on real category amounts from the dataset) + Category Z-Score + duplicate transaction matching.

---

## Team Members & Branches

| U-ID | Student ID | Name | Email | Assigned FRs | Git Branch |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **AG-1** | 24102447 | **Ahmed Mohammed Elgamasy** *(Team Leader)* | ahmed.elgamasy.2025@aiu.edu.eg | FR-17 – FR-20 (ML Categorization, Corrections, Forecasting, Anomalies) | `feature/ahmed-elgamasy-ml` |
| **SH-2** | 24102100 | **Salah Saber Shinkar** | salah.mohamed.2025@aiu.edu.eg | FR-05 – FR-08, FR-21 (Transactions, Categories, Search, Duplicates) | `feature/salah-shinkar-transactions` |
| **RK-3** | 24100545 | **Rana Kamal Ahmed** | rana.younis.2025@aiu.edu.eg | FR-13 – FR-16 (Summaries, Analytics, Reports, Comparisons) | `feature/rana-kamal-analytics` |
| **AW-4** | 24102110 | **Ahmed Wael Shokr** | ahmed.shukr.2025@aiu.edu.eg | FR-21 – FR-24 (Shared Budgets, Insights, Data Import/Export) | `feature/ahmed-wael-shared-budgets` |
| **AA-5** | 24102305 | **Ahmed Abdelwahed Abdo** | ahmed.ahmed.2025@aiu.edu.eg | FR-09 – FR-12 (Budgets, Spending Tracking, Alerts, Savings Goals) | `feature/ahmed-abdelwahed-budgets` |
| **AE-6** | 24100483 | **Ahmed Elsayed Abdelwahed** | ahmed.abdalwahed.2025@aiu.edu.eg | FR-01 – FR-04 (Authentication, Profile, Accounts, Currency) | `feature/ahmed-elsayed-auth` |

---

## Architecture & Implemented Subsystems

The codebase follows our C4 Level 0–3 Architecture Diagrams:

- **Backend:** Python **FastAPI** (`server/`) with interactive OpenAPI Swagger docs at `/docs`
- **Database:** **SQLite3** (`server/db/smart_budget.db`) with 18 relational tables (`users`, `financial_accounts`, `exchange_rates`, `categories`, `transactions`, `budgets`, `savings_goals`, `shared_budgets`, `shared_budget_members`, `shared_expenses`, `shared_expense_splits`, `alerts`, `notification_preferences`, `email_logs`, `category_corrections`, `ml_models`, `flags`, `password_resets`)
- **Frontend:** **React 18 + Vite + Tailwind CSS + Recharts** (`client/`) with **separate portals for each user role**:
  - **Regular User Portal (`/dashboard`, `/transactions`, ...):** 13 full pages covering Workspace + Smart Tools + Shared Budgets (Owner & Member flows)
  - **Administrator Portal (`/admin/dashboard`, `/admin/ml`, `/admin/users`, `/admin/logs`):** Restricted to `admin` role for ML model governance, approving user corrections, live Naive Bayes retraining with Precision/Recall/Macro-F1 evaluation, user role management, and live SQLite/Email Gateway logs
- **Clickable UI Prototype:** Standalone interactive prototype at [`prototype/index.html`](prototype/index.html) (also served live at `http://127.0.0.1:8000/prototype/`)

---

## Demo Accounts (Pre-seeded in SQLite)

| Role | Name | Email | Password | Portal |
| :--- | :--- | :--- | :--- | :--- |
| **User (Owner)** | Ahmed Elgamasy | `ahmed@smartbudget.ai` | `SmartBudget@123` | User Workspace + Shared Budget Owner |
| **User (Member)** | Salah Shinkar | `salah@smartbudget.ai` | `SmartBudget@123` | User Workspace + Shared Budget Member |
| **User (Invited)** | Rana Kamal | `rana@smartbudget.ai` | `SmartBudget@123` | Pending Shared Budget Invitation |
| **Administrator** | System Administrator | `admin@smartbudget.ai` | `Admin@123` | Separate Administrator & ML Portal (`/admin`) |

---

## How to Run Locally

### Prerequisites
- **Python 3.11+**
- **Node.js 18+**

### 1. Setup Backend (FastAPI + SQLite)
```powershell
python -m venv server\.venv
server\.venv\Scripts\pip.exe install -r server\requirements.txt
server\.venv\Scripts\python.exe -m server.db.seed
```

### 2. Setup & Build Frontend (React)
```powershell
cd client
npm install
npm run build
cd ..
```

### 3. Run the Application (Single Command — Serves Frontend + API + Prototype)
```powershell
server\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8000 --reload
```

Open in your browser:
- **Web App (User & Admin Portals):** http://127.0.0.1:8000
- **Interactive API Docs (Swagger UI):** http://127.0.0.1:8000/docs
- **Clickable UI Prototype:** http://127.0.0.1:8000/prototype/ (or open `prototype/index.html` directly)

*(Optional — Frontend hot-reload dev mode)*: run `npm --prefix client run dev` in a second terminal and open `http://localhost:5173`.

---

## ML Evaluation & Confusion Matrix

Run the standalone training & evaluation pipeline at any time:
```powershell
server\.venv\Scripts\python.exe -m server.ml.train_and_evaluate
```
- **Dataset:** `misatadata/us-bank-transactions` (2,000 real bank records, 80/20 stratified split)
- **Accuracy:** `94.76%` | **Macro Precision:** `96.22%` | **Macro Recall:** `97.50%` | **Macro F1-Score:** `96.82%`
- **Generated Artifacts:** `server/data/evaluation_report.json` and `server/data/confusion_matrix.svg` (also rendered interactively inside the **Admin Portal → ML Model & Retraining** page).

---

## Deployment (Free Hosting — Render.com / Docker)

This repository includes a production multi-stage [`Dockerfile`](Dockerfile), [`render.yaml`](render.yaml), and [`Procfile`](Procfile) that build the React frontend, install FastAPI + scikit-learn, pre-train the ML model & Confusion Matrix, and serve the entire app (Frontend + API + Prototype + Swagger Docs) from one URL:

1. Push all branches to a public GitHub repository:
   ```bash
   git remote add origin https://github.com/<your-username>/smart-budget.git
   git push -u origin --all
   ```
2. On **[Render.com](https://render.com)**: click **New + → Blueprint** (or **Web Service → Docker**), select your GitHub repo, and click **Apply**. Render automatically builds and deploys the entire stack on the Free plan.
3. *(Optional split hosting)*: If you deploy `client/` separately on Vercel/Netlify, set the environment variable `VITE_API_URL=https://<your-backend-url>` in your frontend host.

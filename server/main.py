import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from server.db.seed import seed_database
from server.routers import admin, analytics, auth, budgets, smart_tools, transactions
from server.services.ml_service import load_and_train_classifier


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed_database(force=False)
    load_and_train_classifier()
    yield


app = FastAPI(
    title="Smart Budget API",
    description="Intelligent Personal Finance Management System Using Machine Learning (CSE251 - Alamein International University)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Register all Subsystem Routers (S-1 through S-9 + Admin Portal)
app.include_router(auth.router)
app.include_router(transactions.router)
app.include_router(budgets.router)
app.include_router(analytics.router)
app.include_router(smart_tools.router)
app.include_router(admin.router)


@app.get("/api/health")
def health():
    return {"status": "ok", "database": "SQLite", "framework": "FastAPI"}


# Mount standalone Clickable UI Prototype at /prototype
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROTOTYPE_DIR = os.path.join(ROOT_DIR, "prototype")
if os.path.isdir(PROTOTYPE_DIR):
    app.mount("/prototype", StaticFiles(directory=PROTOTYPE_DIR, html=True), name="prototype")

# Serve built React frontend if available
CLIENT_DIST = os.path.join(ROOT_DIR, "client", "dist")
if os.path.isdir(CLIENT_DIST):
    app.mount("/assets", StaticFiles(directory=os.path.join(CLIENT_DIST, "assets")), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("docs") or full_path.startswith("openapi.json"):
            return {"detail": "Not Found"}
        index_path = os.path.join(CLIENT_DIST, "index.html")
        if os.path.exists(index_path):
            return FileResponse(index_path)
        return {"detail": "Frontend not built yet"}

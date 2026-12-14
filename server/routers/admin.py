from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from server.core.security import require_admin
from server.db.database import get_db
from server.services.ml_service import (
    get_dataset_info,
    get_evaluation_report,
    retrain_and_evaluate_model,
)

router = APIRouter(prefix="/api/admin", tags=["Administrator Portal"])


class ReviewCorrectionReq(BaseModel):
    status: str  # 'approved' | 'rejected'


class UpdateUserRoleReq(BaseModel):
    role: str  # 'user' | 'admin'


@router.get("/overview")
def admin_overview(admin: dict = Depends(require_admin)):
    with get_db() as conn:
        total_users = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        total_txns = conn.execute("SELECT COUNT(*) AS cnt FROM transactions").fetchone()["cnt"]
        total_budgets = conn.execute("SELECT COUNT(*) AS cnt FROM budgets").fetchone()["cnt"]
        total_shared = conn.execute("SELECT COUNT(*) AS cnt FROM shared_budgets").fetchone()["cnt"]
        pending_corrections = conn.execute(
            "SELECT COUNT(*) AS cnt FROM category_corrections WHERE status = 'pending'"
        ).fetchone()["cnt"]
        approved_corrections = conn.execute(
            "SELECT COUNT(*) AS cnt FROM category_corrections WHERE status = 'approved'"
        ).fetchone()["cnt"]
        open_anomalies = conn.execute(
            "SELECT COUNT(*) AS cnt FROM flags WHERE flag_type = 'anomaly' AND status = 'open'"
        ).fetchone()["cnt"]
        open_duplicates = conn.execute(
            "SELECT COUNT(*) AS cnt FROM flags WHERE flag_type = 'duplicate' AND status = 'open'"
        ).fetchone()["cnt"]
        total_emails = conn.execute("SELECT COUNT(*) AS cnt FROM email_logs").fetchone()["cnt"]
        active_model = conn.execute(
            "SELECT * FROM ml_models WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
        ).fetchone()

        return {
            "total_users": total_users,
            "total_transactions": total_txns,
            "total_budgets": total_budgets,
            "total_shared_budgets": total_shared,
            "pending_corrections": pending_corrections,
            "approved_corrections": approved_corrections,
            "open_anomalies": open_anomalies,
            "open_duplicates": open_duplicates,
            "total_emails_sent": total_emails,
            "active_model": dict(active_model) if active_model else None,
        }


@router.get("/ml/models")
def list_ml_models(admin: dict = Depends(require_admin)):
    with get_db() as conn:
        models = conn.execute("SELECT * FROM ml_models ORDER BY id DESC").fetchall()
        corrections = conn.execute(
            """
            SELECT cc.*, u.name AS user_name, u.email AS user_email
            FROM category_corrections cc
            JOIN users u ON u.id = cc.user_id
            ORDER BY CASE WHEN cc.status = 'pending' THEN 0 ELSE 1 END, cc.id DESC
            """
        ).fetchall()
        return {
            "models": [dict(m) for m in models],
            "corrections": [dict(c) for c in corrections],
            "dataset_info": get_dataset_info(),
            "evaluation_report": get_evaluation_report(),
        }


@router.put("/ml/corrections/{correction_id}")
def review_correction(
    correction_id: int, req: ReviewCorrectionReq, admin: dict = Depends(require_admin)
):
    if req.status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="Status must be approved or rejected.")
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM category_corrections WHERE id = ?", (correction_id,)
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Correction not found.")
        conn.execute(
            "UPDATE category_corrections SET status = ? WHERE id = ?", (req.status, correction_id)
        )
        return {"message": f"Correction marked as {req.status}."}


@router.post("/ml/retrain")
def retrain_ml_model(admin: dict = Depends(require_admin)):
    new_model = retrain_and_evaluate_model(admin["name"])
    return {
        "message": f"Model {new_model['version']} trained and activated successfully.",
        "model": new_model,
    }


@router.get("/users")
def list_all_users(admin: dict = Depends(require_admin)):
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT u.id, u.name, u.email, u.role, u.preferred_currency, u.created_at,
                   (SELECT COUNT(*) FROM financial_accounts a WHERE a.user_id = u.id) AS account_count,
                   (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) AS transaction_count,
                   (SELECT COUNT(*) FROM budgets b WHERE b.user_id = u.id) AS budget_count
            FROM users u
            ORDER BY u.id ASC
            """
        ).fetchall()
        return [dict(r) for r in rows]


@router.put("/users/{user_id}/role")
def update_user_role(user_id: int, req: UpdateUserRoleReq, admin: dict = Depends(require_admin)):
    if req.role not in ("user", "admin"):
        raise HTTPException(status_code=400, detail="Role must be user or admin.")
    if user_id == admin["id"]:
        raise HTTPException(status_code=400, detail="Cannot change your own administrator role.")
    with get_db() as conn:
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (req.role, user_id))
        return {"message": f"User role updated to {req.role}."}


@router.get("/logs")
def get_system_logs(admin: dict = Depends(require_admin)):
    with get_db() as conn:
        emails = conn.execute(
            "SELECT * FROM email_logs ORDER BY id DESC LIMIT 50"
        ).fetchall()
        tables = [
            "users", "financial_accounts", "categories", "transactions",
            "budgets", "savings_goals", "shared_budgets", "shared_expenses",
            "alerts", "flags", "category_corrections", "ml_models", "email_logs"
        ]
        db_stats = []
        for t in tables:
            cnt = conn.execute(f"SELECT COUNT(*) AS cnt FROM {t}").fetchone()["cnt"]
            db_stats.append({"table": t, "rows": cnt})
        return {
            "emails": [dict(e) for e in emails],
            "database_tables": db_stats,
        }

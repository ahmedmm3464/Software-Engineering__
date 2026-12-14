from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from server.core.security import get_current_user
from server.db.database import get_db
from server.services.ml_service import (
    generate_spending_forecast,
    get_dataset_info,
    predict_category_for_user,
)

router = APIRouter(tags=["S-6, S-7, S-8 Smart ML Tools"])


class PredictReq(BaseModel):
    description: str


class CorrectCategoryReq(BaseModel):
    category_id: int
    feedback_reason: str = ""


class ResolveFlagReq(BaseModel):
    action: str  # 'reviewed' | 'keep_both' | 'remove_duplicate' | 'dismiss'


# --- FR-17 & FR-18: Automatic Transaction Categorization & Corrections ---
@router.post("/api/smart/predict-category")
def predict_category(req: PredictReq, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        return predict_category_for_user(conn, user["id"], req.description)


@router.get("/api/smart/categorization")
def list_categorization_items(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        txns = conn.execute(
            """
            SELECT t.id, t.date, t.description, t.amount, t.type,
                   t.category_id, c.name AS category_name,
                   t.predicted_category_id, pc.name AS predicted_category_name,
                   t.prediction_confidence, t.prediction_accepted, t.needs_manual_review
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN categories pc ON pc.id = t.predicted_category_id
            WHERE t.user_id = ?
            ORDER BY t.needs_manual_review DESC, t.date DESC, t.id DESC
            LIMIT 40
            """,
            (user["id"],),
        ).fetchall()

        corrections = conn.execute(
            """
            SELECT * FROM category_corrections
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT 25
            """,
            (user["id"],),
        ).fetchall()

        active_model = conn.execute(
            "SELECT * FROM ml_models WHERE is_active = 1 ORDER BY id DESC LIMIT 1"
        ).fetchone()

        return {
            "active_model": dict(active_model) if active_model else None,
            "dataset_info": get_dataset_info(),
            "transactions": [dict(r) for r in txns],
            "corrections": [dict(r) for r in corrections],
        }


@router.post("/api/smart/categorization/{txn_id}/accept")
def accept_prediction(txn_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        txn = conn.execute(
            "SELECT * FROM transactions WHERE id = ? AND user_id = ?", (txn_id, user["id"])
        ).fetchone()
        if not txn:
            raise HTTPException(status_code=404, detail="Transaction not found.")
        conn.execute(
            "UPDATE transactions SET category_id = COALESCE(predicted_category_id, category_id), prediction_accepted = 1, needs_manual_review = 0 WHERE id = ?",
            (txn_id,),
        )
        return {"message": "Predicted category accepted."}


@router.post("/api/smart/categorization/{txn_id}/correct")
def correct_prediction(txn_id: int, req: CorrectCategoryReq, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        txn = conn.execute(
            """
            SELECT t.*, pc.name AS predicted_name
            FROM transactions t
            LEFT JOIN categories pc ON pc.id = t.predicted_category_id
            WHERE t.id = ? AND t.user_id = ?
            """,
            (txn_id, user["id"]),
        ).fetchone()
        if not txn:
            raise HTTPException(status_code=404, detail="Transaction not found.")

        new_cat = conn.execute(
            "SELECT id, name FROM categories WHERE id = ? AND user_id = ?",
            (req.category_id, user["id"]),
        ).fetchone()
        if not new_cat:
            raise HTTPException(status_code=404, detail="Selected category not found.")

        conn.execute(
            "UPDATE transactions SET category_id = ?, prediction_accepted = 0, needs_manual_review = 0 WHERE id = ?",
            (req.category_id, txn_id),
        )
        conn.execute(
            """
            INSERT INTO category_corrections
                (user_id, transaction_id, description, predicted_category_name, corrected_category_name, feedback_reason, status)
            VALUES (?, ?, ?, ?, ?, ?, 'pending')
            """,
            (
                user["id"],
                txn_id,
                txn["description"],
                txn["predicted_name"] or "Unpredicted",
                new_cat["name"],
                req.feedback_reason.strip() or "User manual correction",
            ),
        )
        return {"message": f"Category updated to '{new_cat['name']}' and correction saved for ML retraining."}


# --- FR-19: Spending Forecasting ---
@router.get("/api/smart/forecast")
def get_forecast(months_ahead: int = Query(default=1, ge=1, le=6), user: dict = Depends(get_current_user)):
    with get_db() as conn:
        return generate_spending_forecast(conn, user["id"], months_ahead=months_ahead)


# --- FR-20 & FR-21: Anomaly & Duplicate Detection Review ---
@router.get("/api/smart/flags")
def list_flags(flag_type: Optional[str] = None, user: dict = Depends(get_current_user)):
    query = """
        SELECT f.*,
               t.description AS txn_description, t.amount AS txn_amount, t.date AS txn_date, t.type AS txn_type,
               c.name AS txn_category, a.name AS txn_account,
               rt.description AS related_description, rt.amount AS related_amount, rt.date AS related_date
        FROM flags f
        JOIN transactions t ON t.id = f.transaction_id
        LEFT JOIN categories c ON c.id = t.category_id
        LEFT JOIN financial_accounts a ON a.id = t.account_id
        LEFT JOIN transactions rt ON rt.id = f.related_transaction_id
        WHERE f.user_id = ?
    """
    params = [user["id"]]
    if flag_type in ("anomaly", "duplicate"):
        query += " AND f.flag_type = ?"
        params.append(flag_type)
    query += " ORDER BY CASE WHEN f.status = 'open' THEN 0 ELSE 1 END, f.id DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        return [dict(r) for r in rows]


@router.post("/api/smart/flags/{flag_id}/resolve")
def resolve_flag(flag_id: int, req: ResolveFlagReq, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        flag = conn.execute(
            "SELECT * FROM flags WHERE id = ? AND user_id = ?", (flag_id, user["id"])
        ).fetchone()
        if not flag:
            raise HTTPException(status_code=404, detail="Flag not found.")

        if req.action == "remove_duplicate" and flag["flag_type"] == "duplicate":
            txn = conn.execute("SELECT * FROM transactions WHERE id = ?", (flag["transaction_id"],)).fetchone()
            if txn:
                delta = txn["amount"] if txn["type"] == "income" else -txn["amount"]
                conn.execute(
                    "UPDATE financial_accounts SET balance = ROUND(balance - ?, 2) WHERE id = ?",
                    (delta, txn["account_id"]),
                )
                conn.execute("UPDATE flags SET status = 'resolved' WHERE id = ?", (flag_id,))
                conn.execute("DELETE FROM transactions WHERE id = ?", (flag["transaction_id"],))
            return {"message": "Duplicate transaction removed and account balance recalculated."}

        new_status = "reviewed" if req.action in ("reviewed", "keep_both") else "dismissed"
        conn.execute("UPDATE flags SET status = ? WHERE id = ?", (new_status, flag_id))
        return {"message": f"Flag marked as {new_status}."}

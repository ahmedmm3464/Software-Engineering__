import csv
import io
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from server.core.security import get_current_user
from server.db.database import get_db
from server.services.ml_service import (
    check_anomaly_transaction,
    check_duplicate_transaction,
    predict_category_for_user,
)
from server.services.notification_service import evaluate_budget_alerts

router = APIRouter(tags=["S-2 & S-3 Transactions & Financial Data"])


class CategoryReq(BaseModel):
    name: str
    type: str
    icon: str = "tag"
    color: str = "#10b981"


class TransactionReq(BaseModel):
    account_id: int
    category_id: Optional[int] = None
    type: str
    amount: float
    currency: str = "USD"
    date: str
    description: str


class ImportConfirmItem(BaseModel):
    date: str
    description: str
    type: str
    amount: float
    account_id: int
    category_id: Optional[int] = None
    predicted_category_id: Optional[int] = None
    prediction_confidence: Optional[float] = None


class ImportConfirmReq(BaseModel):
    items: List[ImportConfirmItem]


class RestoreBackupReq(BaseModel):
    accounts: List[dict] = []
    categories: List[dict] = []
    transactions: List[dict] = []
    budgets: List[dict] = []
    savings_goals: List[dict] = []


# --- FR-06: Categories ---
@router.get("/api/categories")
def list_categories(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT c.*,
                   (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id AND t.user_id = ?) AS transaction_count
            FROM categories c
            WHERE c.user_id = ?
            ORDER BY c.type DESC, c.name ASC
            """,
            (user["id"], user["id"]),
        ).fetchall()
        return [dict(r) for r in rows]


@router.post("/api/categories")
def create_category(req: CategoryReq, user: dict = Depends(get_current_user)):
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Category name is required.")
    if req.type not in ("income", "expense"):
        raise HTTPException(status_code=400, detail="Category type must be income or expense.")
    with get_db() as conn:
        dup = conn.execute(
            "SELECT id FROM categories WHERE user_id = ? AND lower(name) = lower(?) AND type = ?",
            (user["id"], req.name.strip(), req.type),
        ).fetchone()
        if dup:
            raise HTTPException(status_code=409, detail="A category with this name and type already exists.")
        cur = conn.execute(
            "INSERT INTO categories (user_id, name, type, icon, color, is_default) VALUES (?, ?, ?, ?, ?, 0)",
            (user["id"], req.name.strip(), req.type, req.icon, req.color),
        )
        row = conn.execute("SELECT * FROM categories WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


@router.put("/api/categories/{cat_id}")
def update_category(cat_id: int, req: CategoryReq, user: dict = Depends(get_current_user)):
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Category name is required.")
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM categories WHERE id = ? AND user_id = ?", (cat_id, user["id"])
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Category not found.")
        conn.execute(
            "UPDATE categories SET name = ?, type = ?, icon = ?, color = ? WHERE id = ?",
            (req.name.strip(), req.type, req.icon, req.color, cat_id),
        )
        row = conn.execute("SELECT * FROM categories WHERE id = ?", (cat_id,)).fetchone()
        return dict(row)


@router.delete("/api/categories/{cat_id}")
def delete_category(
    cat_id: int,
    reassign_to: Optional[int] = Query(default=None),
    user: dict = Depends(get_current_user),
):
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM categories WHERE id = ? AND user_id = ?", (cat_id, user["id"])
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Category not found.")
        linked = conn.execute(
            "SELECT COUNT(*) AS cnt FROM transactions WHERE category_id = ? AND user_id = ?",
            (cat_id, user["id"]),
        ).fetchone()["cnt"]
        if linked > 0:
            if reassign_to:
                conn.execute(
                    "UPDATE transactions SET category_id = ? WHERE category_id = ? AND user_id = ?",
                    (reassign_to, cat_id, user["id"]),
                )
            else:
                raise HTTPException(
                    status_code=400,
                    detail=f"This category has {linked} linked transaction(s). Please reassign them before deleting.",
                )
        conn.execute("DELETE FROM categories WHERE id = ?", (cat_id,))
        return {"message": "Category deleted successfully."}


# --- FR-05 & FR-07: Transactions + Search/Filter/Sort ---
@router.get("/api/transactions")
def list_transactions(
    search: Optional[str] = None,
    type: Optional[str] = None,
    category_id: Optional[int] = None,
    account_id: Optional[int] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    min_amount: Optional[float] = None,
    max_amount: Optional[float] = None,
    sort_by: str = "date",
    sort_dir: str = "desc",
    user: dict = Depends(get_current_user),
):
    query = """
        SELECT t.*,
               c.name AS category_name,
               c.color AS category_color,
               pc.name AS predicted_category_name,
               a.name AS account_name
        FROM transactions t
        LEFT JOIN categories c ON c.id = t.category_id
        LEFT JOIN categories pc ON pc.id = t.predicted_category_id
        LEFT JOIN financial_accounts a ON a.id = t.account_id
        WHERE t.user_id = ?
    """
    params = [user["id"]]

    if search and search.strip():
        query += " AND (lower(t.description) LIKE ? OR lower(COALESCE(c.name,'')) LIKE ?)"
        term = f"%{search.strip().lower()}%"
        params.extend([term, term])
    if type in ("income", "expense"):
        query += " AND t.type = ?"
        params.append(type)
    if category_id:
        query += " AND t.category_id = ?"
        params.append(category_id)
    if account_id:
        query += " AND t.account_id = ?"
        params.append(account_id)
    if date_from:
        query += " AND t.date >= ?"
        params.append(date_from)
    if date_to:
        query += " AND t.date <= ?"
        params.append(date_to)
    if min_amount is not None:
        query += " AND t.amount >= ?"
        params.append(min_amount)
    if max_amount is not None:
        query += " AND t.amount <= ?"
        params.append(max_amount)

    sort_col = "t.amount" if sort_by == "amount" else "t.date"
    direction = "ASC" if sort_dir.lower() == "asc" else "DESC"
    query += f" ORDER BY {sort_col} {direction}, t.id DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
        return [dict(r) for r in rows]


@router.post("/api/transactions")
def create_transaction(req: TransactionReq, user: dict = Depends(get_current_user)):
    if req.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero.")
    if req.type not in ("income", "expense"):
        raise HTTPException(status_code=400, detail="Type must be income or expense.")
    if not req.description.strip() or not req.date.strip():
        raise HTTPException(status_code=400, detail="Description and date are required.")

    with get_db() as conn:
        acc = conn.execute(
            "SELECT id, balance FROM financial_accounts WHERE id = ? AND user_id = ?",
            (req.account_id, user["id"]),
        ).fetchone()
        if not acc:
            raise HTTPException(status_code=404, detail="Selected financial account not found.")

        # S-6: Automatic ML categorization (extend UC-05)
        pred = predict_category_for_user(conn, user["id"], req.description)
        final_cat_id = req.category_id or pred["predicted_category_id"]
        needs_review = 1 if (req.category_id is None and pred["needs_manual_review"]) else 0

        cur = conn.execute(
            """
            INSERT INTO transactions
                (user_id, account_id, category_id, type, amount, currency, date, description,
                 predicted_category_id, prediction_confidence, needs_manual_review)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user["id"],
                req.account_id,
                final_cat_id,
                req.type,
                req.amount,
                req.currency,
                req.date[:10],
                req.description.strip(),
                pred["predicted_category_id"],
                pred["confidence"],
                needs_review,
            ),
        )
        txn_id = cur.lastrowid

        # If user chose a different category than the ML prediction, record correction (FR-18)
        if req.category_id and pred["predicted_category_id"] and req.category_id != pred["predicted_category_id"]:
            chosen_row = conn.execute("SELECT name FROM categories WHERE id = ?", (req.category_id,)).fetchone()
            if chosen_row and pred["predicted_category_name"]:
                conn.execute(
                    """
                    INSERT INTO category_corrections
                        (user_id, transaction_id, description, predicted_category_name, corrected_category_name, feedback_reason)
                    VALUES (?, ?, ?, ?, ?, 'User overrode prediction during transaction creation')
                    """,
                    (user["id"], txn_id, req.description.strip(), pred["predicted_category_name"], chosen_row["name"]),
                )

        # Recalculate affected account balance (UC-05 postcondition)
        delta = req.amount if req.type == "income" else -req.amount
        conn.execute(
            "UPDATE financial_accounts SET balance = ROUND(balance + ?, 2) WHERE id = ?",
            (delta, req.account_id),
        )

        # S-8: Duplicate & Anomaly Detection (extend UC-05)
        dup_flag = check_duplicate_transaction(
            conn, user["id"], txn_id, req.amount, req.date[:10], req.account_id, req.description.strip()
        )
        anom_flag = check_anomaly_transaction(
            conn, user["id"], txn_id, req.amount, final_cat_id, req.type, req.description.strip()
        )

        # S-4: Budget threshold & exceeded alerts
        if req.type == "expense" and final_cat_id:
            evaluate_budget_alerts(conn, user["id"], final_cat_id, req.date[:10])

        txn_row = conn.execute(
            """
            SELECT t.*, c.name AS category_name, a.name AS account_name
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN financial_accounts a ON a.id = t.account_id
            WHERE t.id = ?
            """,
            (txn_id,),
        ).fetchone()
        return {
            "transaction": dict(txn_row),
            "prediction": pred,
            "duplicate_warning": dup_flag,
            "anomaly_warning": anom_flag,
        }


@router.put("/api/transactions/{txn_id}")
def update_transaction(txn_id: int, req: TransactionReq, user: dict = Depends(get_current_user)):
    if req.amount <= 0:
        raise HTTPException(status_code=400, detail="Amount must be greater than zero.")
    with get_db() as conn:
        old = conn.execute(
            "SELECT * FROM transactions WHERE id = ? AND user_id = ?", (txn_id, user["id"])
        ).fetchone()
        if not old:
            raise HTTPException(status_code=404, detail="Transaction not found.")

        # Reverse old balance effect
        old_delta = old["amount"] if old["type"] == "income" else -old["amount"]
        conn.execute(
            "UPDATE financial_accounts SET balance = ROUND(balance - ?, 2) WHERE id = ?",
            (old_delta, old["account_id"]),
        )

        # Apply new balance effect
        new_delta = req.amount if req.type == "income" else -req.amount
        conn.execute(
            "UPDATE financial_accounts SET balance = ROUND(balance + ?, 2) WHERE id = ?",
            (new_delta, req.account_id),
        )

        conn.execute(
            """
            UPDATE transactions
            SET account_id = ?, category_id = ?, type = ?, amount = ?, currency = ?, date = ?, description = ?, needs_manual_review = 0
            WHERE id = ?
            """,
            (
                req.account_id,
                req.category_id,
                req.type,
                req.amount,
                req.currency,
                req.date[:10],
                req.description.strip(),
                txn_id,
            ),
        )
        updated = conn.execute(
            """
            SELECT t.*, c.name AS category_name, a.name AS account_name
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN financial_accounts a ON a.id = t.account_id
            WHERE t.id = ?
            """,
            (txn_id,),
        ).fetchone()
        return dict(updated)


@router.delete("/api/transactions/{txn_id}")
def delete_transaction(txn_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        old = conn.execute(
            "SELECT * FROM transactions WHERE id = ? AND user_id = ?", (txn_id, user["id"])
        ).fetchone()
        if not old:
            raise HTTPException(status_code=404, detail="Transaction not found.")

        old_delta = old["amount"] if old["type"] == "income" else -old["amount"]
        conn.execute(
            "UPDATE financial_accounts SET balance = ROUND(balance - ?, 2) WHERE id = ?",
            (old_delta, old["account_id"]),
        )
        conn.execute("DELETE FROM transactions WHERE id = ?", (txn_id,))
        return {"message": "Transaction deleted and account balance recalculated."}


# --- FR-08 & FR-24: Import Preview/Confirm, Export CSV, Backup & Restore ---
@router.post("/api/data/import/preview")
async def preview_csv_import(file: UploadFile = File(...), user: dict = Depends(get_current_user)):
    content = await file.read()
    try:
        text = content.decode("utf-8-sig")
    except Exception:
        raise HTTPException(status_code=400, detail="Unsupported file encoding. Please upload a UTF-8 CSV file.")

    reader = csv.DictReader(io.StringIO(text))
    valid_rows = []
    invalid_rows = []

    with get_db() as conn:
        default_acc = conn.execute(
            "SELECT id FROM financial_accounts WHERE user_id = ? ORDER BY id ASC LIMIT 1",
            (user["id"],),
        ).fetchone()
        default_acc_id = default_acc["id"] if default_acc else None

        existing_txns = conn.execute(
            "SELECT amount, date, lower(description) AS desc_l FROM transactions WHERE user_id = ?",
            (user["id"],),
        ).fetchall()
        existing_set = {(round(float(r["amount"]), 2), r["date"][:10], r["desc_l"]) for r in existing_txns}

        for idx, row in enumerate(reader, start=2):
            norm = {k.strip().lower(): (v.strip() if v else "") for k, v in row.items() if k}
            dt = norm.get("date", "")
            desc = norm.get("description", "")
            ttype = norm.get("type", "expense").lower()
            amt_str = norm.get("amount", "")
            errors = []
            if not dt or len(dt) < 8:
                errors.append("Missing or invalid date")
            if not desc:
                errors.append("Missing description")
            if ttype not in ("income", "expense"):
                errors.append("Type must be income or expense")
            try:
                amt = float(amt_str)
                if amt <= 0:
                    errors.append("Amount must be positive")
            except Exception:
                amt = 0.0
                errors.append("Invalid amount")

            if errors:
                invalid_rows.append({"row": idx, "raw": norm, "errors": errors})
            else:
                pred = predict_category_for_user(conn, user["id"], desc)
                is_dup = (round(amt, 2), dt[:10], desc.lower()) in existing_set
                valid_rows.append(
                    {
                        "row": idx,
                        "date": dt[:10],
                        "description": desc,
                        "type": ttype,
                        "amount": round(amt, 2),
                        "account_id": default_acc_id,
                        "predicted_category_id": pred["predicted_category_id"],
                        "predicted_category_name": pred["predicted_category_name"],
                        "prediction_confidence": pred["confidence"],
                        "needs_manual_review": pred["needs_manual_review"],
                        "potential_duplicate": is_dup,
                    }
                )

    return {
        "filename": file.filename,
        "valid_count": len(valid_rows),
        "invalid_count": len(invalid_rows),
        "valid_rows": valid_rows,
        "invalid_rows": invalid_rows,
    }


@router.post("/api/data/import/confirm")
def confirm_csv_import(req: ImportConfirmReq, user: dict = Depends(get_current_user)):
    imported = 0
    with get_db() as conn:
        for item in req.items:
            conn.execute(
                """
                INSERT INTO transactions
                    (user_id, account_id, category_id, type, amount, currency, date, description, predicted_category_id, prediction_confidence)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user["id"],
                    item.account_id,
                    item.category_id or item.predicted_category_id,
                    item.type,
                    item.amount,
                    user["preferred_currency"],
                    item.date[:10],
                    item.description,
                    item.predicted_category_id,
                    item.prediction_confidence,
                ),
            )
            delta = item.amount if item.type == "income" else -item.amount
            conn.execute(
                "UPDATE financial_accounts SET balance = ROUND(balance + ?, 2) WHERE id = ? AND user_id = ?",
                (delta, item.account_id, user["id"]),
            )
            imported += 1
    return {"message": f"Successfully imported {imported} transaction(s).", "imported": imported}


@router.get("/api/data/export/transactions")
def export_transactions_csv(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    query = """
        SELECT t.date, t.description, t.type, t.amount, t.currency,
               COALESCE(c.name, 'Uncategorized') AS category,
               COALESCE(a.name, '') AS account
        FROM transactions t
        LEFT JOIN categories c ON c.id = t.category_id
        LEFT JOIN financial_accounts a ON a.id = t.account_id
        WHERE t.user_id = ?
    """
    params = [user["id"]]
    if date_from:
        query += " AND t.date >= ?"
        params.append(date_from)
    if date_to:
        query += " AND t.date <= ?"
        params.append(date_to)
    query += " ORDER BY t.date DESC"

    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Date", "Description", "Type", "Amount", "Currency", "Category", "Account"])
    for r in rows:
        writer.writerow([r["date"], r["description"], r["type"], r["amount"], r["currency"], r["category"], r["account"]])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=smart_budget_transactions.csv"},
    )


@router.get("/api/data/backup")
def backup_user_data(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        payload = {
            "exported_by": user["email"],
            "accounts": [dict(r) for r in conn.execute("SELECT * FROM financial_accounts WHERE user_id = ?", (user["id"],)).fetchall()],
            "categories": [dict(r) for r in conn.execute("SELECT * FROM categories WHERE user_id = ?", (user["id"],)).fetchall()],
            "transactions": [dict(r) for r in conn.execute("SELECT * FROM transactions WHERE user_id = ?", (user["id"],)).fetchall()],
            "budgets": [dict(r) for r in conn.execute("SELECT * FROM budgets WHERE user_id = ?", (user["id"],)).fetchall()],
            "savings_goals": [dict(r) for r in conn.execute("SELECT * FROM savings_goals WHERE user_id = ?", (user["id"],)).fetchall()],
        }
        return payload


@router.post("/api/data/restore")
def restore_user_data(req: RestoreBackupReq, user: dict = Depends(get_current_user)):
    restored_counts = {"accounts": 0, "categories": 0, "savings_goals": 0}
    with get_db() as conn:
        for acc in req.accounts:
            exists = conn.execute(
                "SELECT id FROM financial_accounts WHERE user_id = ? AND lower(name) = lower(?)",
                (user["id"], acc.get("name", "")),
            ).fetchone()
            if not exists and acc.get("name"):
                conn.execute(
                    "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, ?, ?, ?, ?)",
                    (user["id"], acc["name"], acc.get("type", "Bank Account"), float(acc.get("balance", 0)), acc.get("currency", "USD")),
                )
                restored_counts["accounts"] += 1

        for cat in req.categories:
            exists = conn.execute(
                "SELECT id FROM categories WHERE user_id = ? AND lower(name) = lower(?)",
                (user["id"], cat.get("name", "")),
            ).fetchone()
            if not exists and cat.get("name"):
                conn.execute(
                    "INSERT INTO categories (user_id, name, type, icon, color) VALUES (?, ?, ?, ?, ?)",
                    (user["id"], cat["name"], cat.get("type", "expense"), cat.get("icon", "tag"), cat.get("color", "#10b981")),
                )
                restored_counts["categories"] += 1

        for g in req.savings_goals:
            exists = conn.execute(
                "SELECT id FROM savings_goals WHERE user_id = ? AND lower(name) = lower(?)",
                (user["id"], g.get("name", "")),
            ).fetchone()
            if not exists and g.get("name"):
                conn.execute(
                    "INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date, status) VALUES (?, ?, ?, ?, ?, ?)",
                    (user["id"], g["name"], float(g.get("target_amount", 100)), float(g.get("current_amount", 0)), g.get("target_date", "2027-01-01"), g.get("status", "active")),
                )
                restored_counts["savings_goals"] += 1

    return {"message": "Backup validated and restored successfully.", "restored": restored_counts}

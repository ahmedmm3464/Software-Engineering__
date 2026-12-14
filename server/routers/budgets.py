from datetime import datetime
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from server.core.security import get_current_user
from server.db.database import get_db
from server.services.notification_service import dispatch_alert, get_preferences

router = APIRouter(tags=["S-4 & S-9 Budgets, Alerts, Goals & Shared Budgets"])


class BudgetReq(BaseModel):
    category_id: int
    period: str = "monthly"
    limit_amount: float
    alert_threshold: float = 80.0


class NotificationPrefReq(BaseModel):
    budget_alerts: bool = True
    anomaly_alerts: bool = True
    duplicate_alerts: bool = True
    shared_invites: bool = True
    email_enabled: bool = True


class SavingsGoalReq(BaseModel):
    name: str
    target_amount: float
    current_amount: float = 0.0
    target_date: str


class ContributionReq(BaseModel):
    amount: float


class SharedBudgetReq(BaseModel):
    name: str
    limit_amount: float
    period: str = "monthly"


class InviteReq(BaseModel):
    email: str


class RespondInviteReq(BaseModel):
    action: str  # 'accept' | 'decline'


class SharedExpenseReq(BaseModel):
    description: str
    amount: float
    date: str
    split_type: str = "equal"
    custom_splits: Optional[Dict[str, float]] = None


# --- FR-09 & FR-10: Budgets & Spending Tracking ---
@router.get("/api/budgets")
def list_budgets(month: Optional[str] = None, user: dict = Depends(get_current_user)):
    target_month = month or datetime.now().strftime("%Y-%m")
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT b.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon
            FROM budgets b
            JOIN categories c ON c.id = b.category_id
            WHERE b.user_id = ?
            ORDER BY b.id ASC
            """,
            (user["id"],),
        ).fetchall()

        result = []
        for r in rows:
            d = dict(r)
            spent_row = conn.execute(
                """
                SELECT COALESCE(SUM(amount), 0) AS spent
                FROM transactions
                WHERE user_id = ? AND category_id = ? AND type = 'expense' AND substr(date, 1, 7) = ?
                """,
                (user["id"], r["category_id"], target_month),
            ).fetchone()
            spent = round(float(spent_row["spent"]), 2)
            limit_amt = float(r["limit_amount"])
            remaining = round(limit_amt - spent, 2)
            pct = round((spent / limit_amt) * 100.0, 1) if limit_amt > 0 else 0.0
            status = "exceeded" if pct >= 100 else ("warning" if pct >= float(r["alert_threshold"]) else "healthy")
            d.update(
                {
                    "spent": spent,
                    "remaining": remaining,
                    "percent_used": pct,
                    "status": status,
                    "month": target_month,
                }
            )
            result.append(d)
        return result


@router.post("/api/budgets")
def create_budget(req: BudgetReq, user: dict = Depends(get_current_user)):
    if req.limit_amount <= 0:
        raise HTTPException(status_code=400, detail="Spending limit must be greater than zero.")
    if req.period not in ("weekly", "monthly", "yearly"):
        raise HTTPException(status_code=400, detail="Period must be weekly, monthly, or yearly.")
    with get_db() as conn:
        dup = conn.execute(
            "SELECT id FROM budgets WHERE user_id = ? AND category_id = ? AND period = ?",
            (user["id"], req.category_id, req.period),
        ).fetchone()
        if dup:
            raise HTTPException(status_code=409, detail="A budget already exists for this category and period.")
        cur = conn.execute(
            "INSERT INTO budgets (user_id, category_id, period, limit_amount, alert_threshold) VALUES (?, ?, ?, ?, ?)",
            (user["id"], req.category_id, req.period, req.limit_amount, req.alert_threshold),
        )
        row = conn.execute("SELECT * FROM budgets WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


@router.put("/api/budgets/{budget_id}")
def update_budget(budget_id: int, req: BudgetReq, user: dict = Depends(get_current_user)):
    if req.limit_amount <= 0:
        raise HTTPException(status_code=400, detail="Spending limit must be greater than zero.")
    with get_db() as conn:
        existing = conn.execute("SELECT * FROM budgets WHERE id = ?", (budget_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Budget not found.")
        if existing["user_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Access denied: cannot modify another user's budget.")
        conn.execute(
            "UPDATE budgets SET category_id = ?, period = ?, limit_amount = ?, alert_threshold = ? WHERE id = ?",
            (req.category_id, req.period, req.limit_amount, req.alert_threshold, budget_id),
        )
        row = conn.execute("SELECT * FROM budgets WHERE id = ?", (budget_id,)).fetchone()
        return dict(row)


@router.delete("/api/budgets/{budget_id}")
def delete_budget(budget_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        existing = conn.execute("SELECT * FROM budgets WHERE id = ?", (budget_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Budget not found.")
        if existing["user_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Access denied: cannot delete another user's budget.")
        conn.execute("DELETE FROM budgets WHERE id = ?", (budget_id,))
        return {"message": "Budget deleted successfully."}


# --- FR-11: Alerts & Notification Preferences ---
@router.get("/api/alerts")
def list_alerts(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM alerts WHERE user_id = ? ORDER BY id DESC LIMIT 50", (user["id"],)
        ).fetchall()
        return [dict(r) for r in rows]


@router.put("/api/alerts/{alert_id}/read")
def mark_alert_read(alert_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute("UPDATE alerts SET is_read = 1 WHERE id = ? AND user_id = ?", (alert_id, user["id"]))
        return {"message": "Alert marked as read."}


@router.put("/api/alerts/read-all")
def mark_all_alerts_read(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute("UPDATE alerts SET is_read = 1 WHERE user_id = ?", (user["id"],))
        return {"message": "All alerts marked as read."}


@router.get("/api/notifications/preferences")
def get_notification_prefs(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        return get_preferences(conn, user["id"])


@router.put("/api/notifications/preferences")
def update_notification_prefs(req: NotificationPrefReq, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO notification_preferences (user_id, budget_alerts, anomaly_alerts, duplicate_alerts, shared_invites, email_enabled)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                budget_alerts = excluded.budget_alerts,
                anomaly_alerts = excluded.anomaly_alerts,
                duplicate_alerts = excluded.duplicate_alerts,
                shared_invites = excluded.shared_invites,
                email_enabled = excluded.email_enabled
            """,
            (
                user["id"],
                1 if req.budget_alerts else 0,
                1 if req.anomaly_alerts else 0,
                1 if req.duplicate_alerts else 0,
                1 if req.shared_invites else 0,
                1 if req.email_enabled else 0,
            ),
        )
        return get_preferences(conn, user["id"])


@router.get("/api/notifications/emails")
def list_user_emails(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM email_logs WHERE user_id = ? ORDER BY id DESC LIMIT 30", (user["id"],)
        ).fetchall()
        return [dict(r) for r in rows]


# --- FR-12: Savings Goals ---
@router.get("/api/savings-goals")
def list_savings_goals(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM savings_goals WHERE user_id = ? ORDER BY status ASC, target_date ASC",
            (user["id"],),
        ).fetchall()
        result = []
        for r in rows:
            d = dict(r)
            pct = round((float(d["current_amount"]) / float(d["target_amount"])) * 100.0, 1) if d["target_amount"] > 0 else 0.0
            d["progress_percent"] = min(pct, 100.0)
            d["remaining_amount"] = round(max(0.0, float(d["target_amount"]) - float(d["current_amount"])), 2)
            result.append(d)
        return result


@router.post("/api/savings-goals")
def create_savings_goal(req: SavingsGoalReq, user: dict = Depends(get_current_user)):
    if not req.name.strip() or req.target_amount <= 0:
        raise HTTPException(status_code=400, detail="Valid goal name and positive target amount are required.")
    if req.target_date < datetime.now().strftime("%Y-%m-%d"):
        raise HTTPException(status_code=400, detail="Target date must be in the future.")
    status = "achieved" if req.current_amount >= req.target_amount else "active"
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date, status) VALUES (?, ?, ?, ?, ?, ?)",
            (user["id"], req.name.strip(), req.target_amount, req.current_amount, req.target_date, status),
        )
        row = conn.execute("SELECT * FROM savings_goals WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


@router.put("/api/savings-goals/{goal_id}")
def update_savings_goal(goal_id: int, req: SavingsGoalReq, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        existing = conn.execute("SELECT * FROM savings_goals WHERE id = ?", (goal_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Savings goal not found.")
        if existing["user_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Access denied.")
        status = "achieved" if req.current_amount >= req.target_amount else "active"
        conn.execute(
            "UPDATE savings_goals SET name = ?, target_amount = ?, current_amount = ?, target_date = ?, status = ? WHERE id = ?",
            (req.name.strip(), req.target_amount, req.current_amount, req.target_date, status, goal_id),
        )
        row = conn.execute("SELECT * FROM savings_goals WHERE id = ?", (goal_id,)).fetchone()
        return dict(row)


@router.post("/api/savings-goals/{goal_id}/contribute")
def contribute_savings_goal(goal_id: int, req: ContributionReq, user: dict = Depends(get_current_user)):
    if req.amount <= 0:
        raise HTTPException(status_code=400, detail="Contribution amount must be positive.")
    with get_db() as conn:
        existing = conn.execute(
            "SELECT * FROM savings_goals WHERE id = ? AND user_id = ?", (goal_id, user["id"])
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Savings goal not found.")
        new_amt = round(float(existing["current_amount"]) + req.amount, 2)
        status = "achieved" if new_amt >= float(existing["target_amount"]) else "active"
        conn.execute(
            "UPDATE savings_goals SET current_amount = ?, status = ? WHERE id = ?",
            (new_amt, status, goal_id),
        )
        row = conn.execute("SELECT * FROM savings_goals WHERE id = ?", (goal_id,)).fetchone()
        return dict(row)


@router.delete("/api/savings-goals/{goal_id}")
def delete_savings_goal(goal_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        existing = conn.execute("SELECT * FROM savings_goals WHERE id = ?", (goal_id,)).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Savings goal not found.")
        if existing["user_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Access denied.")
        conn.execute("DELETE FROM savings_goals WHERE id = ?", (goal_id,))
        return {"message": "Savings goal deleted."}


# --- FR-23 / UC-23: Shared Budgets ---
@router.get("/api/shared-budgets")
def list_shared_budgets(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        memberships = conn.execute(
            """
            SELECT sb.*, m.role AS my_role, m.status AS my_status, u.name AS owner_name, u.email AS owner_email
            FROM shared_budget_members m
            JOIN shared_budgets sb ON sb.id = m.shared_budget_id
            JOIN users u ON u.id = sb.owner_id
            WHERE m.user_id = ? AND m.status != 'declined'
            ORDER BY sb.id DESC
            """,
            (user["id"],),
        ).fetchall()

        results = []
        for sb in memberships:
            d = dict(sb)
            sb_id = sb["id"]
            members = conn.execute(
                """
                SELECT m.user_id, m.role, m.status, u.name, u.email
                FROM shared_budget_members m
                JOIN users u ON u.id = m.user_id
                WHERE m.shared_budget_id = ?
                ORDER BY m.role DESC, u.name ASC
                """,
                (sb_id,),
            ).fetchall()
            d["members"] = [dict(m) for m in members]

            if sb["my_status"] == "accepted":
                expenses = conn.execute(
                    """
                    SELECT e.*, u.name AS paid_by_name
                    FROM shared_expenses e
                    JOIN users u ON u.id = e.paid_by_user_id
                    WHERE e.shared_budget_id = ?
                    ORDER BY e.date DESC, e.id DESC
                    """,
                    (sb_id,),
                ).fetchall()
                exp_list = []
                total_spent = 0.0
                for e in expenses:
                    ed = dict(e)
                    total_spent += float(e["amount"])
                    splits = conn.execute(
                        """
                        SELECT s.id, s.user_id, s.share_amount, s.is_settled, u.name, u.email
                        FROM shared_expense_splits s
                        JOIN users u ON u.id = s.user_id
                        WHERE s.shared_expense_id = ?
                        """,
                        (e["id"],),
                    ).fetchall()
                    ed["splits"] = [dict(s) for s in splits]
                    exp_list.append(ed)
                d["expenses"] = exp_list
                d["total_spent"] = round(total_spent, 2)
                d["remaining"] = round(float(sb["limit_amount"]) - total_spent, 2)
            else:
                d["expenses"] = []
                d["total_spent"] = 0.0
                d["remaining"] = float(sb["limit_amount"])
            results.append(d)
        return results


@router.post("/api/shared-budgets")
def create_shared_budget(req: SharedBudgetReq, user: dict = Depends(get_current_user)):
    if not req.name.strip() or req.limit_amount <= 0:
        raise HTTPException(status_code=400, detail="Valid shared budget name and spending limit are required.")
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO shared_budgets (owner_id, name, limit_amount, period) VALUES (?, ?, ?, ?)",
            (user["id"], req.name.strip(), req.limit_amount, req.period),
        )
        sb_id = cur.lastrowid
        conn.execute(
            "INSERT INTO shared_budget_members (shared_budget_id, user_id, role, status) VALUES (?, ?, 'owner', 'accepted')",
            (sb_id, user["id"]),
        )
        return {"id": sb_id, "message": "Shared budget created."}


@router.post("/api/shared-budgets/{sb_id}/invite")
def invite_member(sb_id: int, req: InviteReq, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        sb = conn.execute("SELECT * FROM shared_budgets WHERE id = ?", (sb_id,)).fetchone()
        if not sb:
            raise HTTPException(status_code=404, detail="Shared budget not found.")
        if sb["owner_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Only the shared budget owner can invite members.")

        target = conn.execute(
            "SELECT id, name, email FROM users WHERE lower(email) = ?", (req.email.strip().lower(),)
        ).fetchone()
        if not target:
            raise HTTPException(status_code=404, detail="No registered user found with that email.")

        existing = conn.execute(
            "SELECT id, status FROM shared_budget_members WHERE shared_budget_id = ? AND user_id = ?",
            (sb_id, target["id"]),
        ).fetchone()
        if existing and existing["status"] == "accepted":
            raise HTTPException(status_code=409, detail="User is already a member of this shared budget.")

        conn.execute(
            """
            INSERT INTO shared_budget_members (shared_budget_id, user_id, role, status)
            VALUES (?, ?, 'member', 'pending')
            ON CONFLICT(shared_budget_id, user_id) DO UPDATE SET status = 'pending'
            """,
            (sb_id, target["id"]),
        )
        dispatch_alert(
            conn,
            target["id"],
            "shared_invite",
            f"Shared Budget Invitation: {sb['name']}",
            f"{user['name']} invited you to join the shared budget '{sb['name']}' (${sb['limit_amount']:,.2f}/{sb['period']}).",
            "info",
        )
        return {"message": f"Invitation sent to {target['email']}."}


@router.post("/api/shared-budgets/{sb_id}/respond")
def respond_invitation(sb_id: int, req: RespondInviteReq, user: dict = Depends(get_current_user)):
    if req.action not in ("accept", "decline"):
        raise HTTPException(status_code=400, detail="Action must be accept or decline.")
    new_status = "accepted" if req.action == "accept" else "declined"
    with get_db() as conn:
        mem = conn.execute(
            "SELECT * FROM shared_budget_members WHERE shared_budget_id = ? AND user_id = ?",
            (sb_id, user["id"]),
        ).fetchone()
        if not mem or mem["status"] != "pending":
            raise HTTPException(status_code=404, detail="No pending invitation found.")
        conn.execute(
            "UPDATE shared_budget_members SET status = ? WHERE id = ?", (new_status, mem["id"])
        )
        return {"message": f"Invitation {new_status}."}


@router.delete("/api/shared-budgets/{sb_id}/members/{member_user_id}")
def remove_member(sb_id: int, member_user_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        sb = conn.execute("SELECT * FROM shared_budgets WHERE id = ?", (sb_id,)).fetchone()
        if not sb:
            raise HTTPException(status_code=404, detail="Shared budget not found.")
        if sb["owner_id"] != user["id"]:
            raise HTTPException(status_code=403, detail="Only the shared budget owner can manage members.")
        if member_user_id == sb["owner_id"]:
            raise HTTPException(status_code=400, detail="Owner cannot be removed from their own shared budget.")
        conn.execute(
            "DELETE FROM shared_budget_members WHERE shared_budget_id = ? AND user_id = ?",
            (sb_id, member_user_id),
        )
        return {"message": "Member removed from shared budget."}


@router.post("/api/shared-budgets/{sb_id}/expenses")
def add_shared_expense(sb_id: int, req: SharedExpenseReq, user: dict = Depends(get_current_user)):
    if req.amount <= 0 or not req.description.strip():
        raise HTTPException(status_code=400, detail="Valid description and positive amount are required.")
    with get_db() as conn:
        mem = conn.execute(
            "SELECT * FROM shared_budget_members WHERE shared_budget_id = ? AND user_id = ? AND status = 'accepted'",
            (sb_id, user["id"]),
        ).fetchone()
        if not mem:
            raise HTTPException(status_code=403, detail="You are not an accepted member of this shared budget.")

        accepted_members = conn.execute(
            "SELECT user_id FROM shared_budget_members WHERE shared_budget_id = ? AND status = 'accepted'",
            (sb_id,),
        ).fetchall()
        member_ids = [m["user_id"] for m in accepted_members]

        cur = conn.execute(
            """
            INSERT INTO shared_expenses (shared_budget_id, paid_by_user_id, description, amount, date, split_type)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (sb_id, user["id"], req.description.strip(), req.amount, req.date[:10], req.split_type),
        )
        expense_id = cur.lastrowid

        if req.split_type == "custom" and req.custom_splits:
            for uid_str, share in req.custom_splits.items():
                uid = int(uid_str)
                if uid in member_ids and float(share) > 0:
                    conn.execute(
                        "INSERT INTO shared_expense_splits (shared_expense_id, user_id, share_amount, is_settled) VALUES (?, ?, ?, ?)",
                        (expense_id, uid, round(float(share), 2), 1 if uid == user["id"] else 0),
                    )
        else:
            equal_share = round(req.amount / max(len(member_ids), 1), 2)
            for uid in member_ids:
                conn.execute(
                    "INSERT INTO shared_expense_splits (shared_expense_id, user_id, share_amount, is_settled) VALUES (?, ?, ?, ?)",
                    (expense_id, uid, equal_share, 1 if uid == user["id"] else 0),
                )

        return {"id": expense_id, "message": "Shared expense recorded and split across members."}


@router.put("/api/shared-budgets/splits/{split_id}/settle")
def settle_split(split_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        conn.execute("UPDATE shared_expense_splits SET is_settled = 1 WHERE id = ?", (split_id,))
        return {"message": "Share marked as settled."}

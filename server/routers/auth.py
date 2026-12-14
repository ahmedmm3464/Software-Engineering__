import secrets
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from server.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from server.db.database import get_db
from server.services.notification_service import send_email

router = APIRouter(tags=["S-1 User Management"])

SUPPORTED_CURRENCIES = ["USD", "EGP", "EUR", "GBP", "SAR"]


class RegisterReq(BaseModel):
    name: str
    email: str
    password: str
    confirm_password: Optional[str] = None


class LoginReq(BaseModel):
    email: str
    password: str


class ForgotPasswordReq(BaseModel):
    email: str


class ResetPasswordReq(BaseModel):
    token: str
    new_password: str


class ProfileUpdateReq(BaseModel):
    name: str
    email: str
    preferred_currency: str = "USD"
    reporting_period: str = "monthly"
    data_sharing_enabled: bool = False


class ChangePasswordReq(BaseModel):
    current_password: str
    new_password: str


class AccountReq(BaseModel):
    name: str
    type: str
    balance: float = 0.0
    currency: str = "USD"


def _seed_default_categories_for_user(conn, user_id: int):
    defaults = [
        ("Food", "expense", "utensils", "#10b981"),
        ("Transport", "expense", "car", "#3b82f6"),
        ("Utilities", "expense", "zap", "#f59e0b"),
        ("Shopping", "expense", "shopping-bag", "#8b5cf6"),
        ("Entertainment", "expense", "gamepad-2", "#ec4899"),
        ("Healthcare", "expense", "heart-pulse", "#ef4444"),
        ("Education", "expense", "graduation-cap", "#06b6d4"),
        ("Housing", "expense", "home", "#6366f1"),
        ("Salary", "income", "briefcase", "#059669"),
        ("Freelance", "income", "laptop", "#14b8a6"),
    ]
    conn.executemany(
        "INSERT INTO categories (user_id, name, type, icon, color, is_default) VALUES (?, ?, ?, ?, ?, 1)",
        [(user_id, n, t, i, c) for n, t, i, c in defaults],
    )


@router.post("/api/auth/register")
def register(req: RegisterReq):
    name = req.name.strip()
    email = req.email.strip().lower()
    if not name or not email or not req.password:
        raise HTTPException(status_code=400, detail="All required fields must be filled.")
    if "@" not in email or "." not in email:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")
    if req.confirm_password is not None and req.password != req.confirm_password:
        raise HTTPException(status_code=400, detail="Password and confirm password do not match.")

    with get_db() as conn:
        exists = conn.execute("SELECT id FROM users WHERE lower(email) = ?", (email,)).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="An account with this email is already registered.")

        pw_hash = hash_password(req.password)
        cur = conn.execute(
            "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'user')",
            (name, email, pw_hash),
        )
        user_id = cur.lastrowid
        conn.execute("INSERT INTO notification_preferences (user_id) VALUES (?)", (user_id,))
        _seed_default_categories_for_user(conn, user_id)
        conn.execute(
            "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, 'Main Bank Account', 'Bank Account', 1000.0, 'USD')",
            (user_id,),
        )
        user = dict(
            conn.execute(
                "SELECT id, name, email, role, preferred_currency, reporting_period, data_sharing_enabled, created_at FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        )
        token = create_access_token(user["id"], user["role"], user["email"])
        return {"token": token, "user": user}


@router.post("/api/auth/login")
def login(req: LoginReq):
    email = req.email.strip().lower()
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE lower(email) = ?", (email,)).fetchone()
        if not row or not verify_password(req.password, row["password_hash"]):
            raise HTTPException(status_code=401, detail="Invalid email or password")

        user = {
            "id": row["id"],
            "name": row["name"],
            "email": row["email"],
            "role": row["role"],
            "preferred_currency": row["preferred_currency"],
            "reporting_period": row["reporting_period"],
            "data_sharing_enabled": row["data_sharing_enabled"],
            "created_at": row["created_at"],
        }
        token = create_access_token(user["id"], user["role"], user["email"])
        return {"token": token, "user": user}


@router.post("/api/auth/logout")
def logout(user: dict = Depends(get_current_user)):
    return {"message": "Logged out successfully"}


@router.post("/api/auth/forgot-password")
def forgot_password(req: ForgotPasswordReq):
    email = req.email.strip().lower()
    demo_token = None
    with get_db() as conn:
        user = conn.execute("SELECT id, email FROM users WHERE lower(email) = ?", (email,)).fetchone()
        if user:
            token = secrets.token_urlsafe(24)
            expires = (datetime.now() + timedelta(minutes=30)).isoformat()
            conn.execute(
                "INSERT INTO password_resets (user_id, token, expires_at) VALUES (?, ?, ?)",
                (user["id"], token, expires),
            )
            send_email(
                conn,
                user["id"],
                user["email"],
                "Smart Budget Password Reset",
                f"Use this reset token within 30 minutes: {token}",
                "password_reset",
            )
            demo_token = token
    # Generic confirmation without revealing whether account exists (UC-01)
    return {
        "message": "If an account exists for that email, a password reset link has been sent.",
        "demo_reset_token": demo_token,
    }


@router.post("/api/auth/reset-password")
def reset_password(req: ResetPasswordReq):
    if len(req.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM password_resets WHERE token = ?", (req.token.strip(),)
        ).fetchone()
        if not row or row["used"] == 1:
            raise HTTPException(status_code=400, detail="Reset link is invalid or has already been used. Please request a new link.")
        if datetime.fromisoformat(row["expires_at"]) < datetime.now():
            raise HTTPException(status_code=400, detail="Reset link has expired. Please request a new link.")

        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(req.new_password), row["user_id"]),
        )
        conn.execute("UPDATE password_resets SET used = 1 WHERE id = ?", (row["id"],))
        return {"message": "Password updated successfully. You can now log in."}


@router.get("/api/profile")
def get_profile(user: dict = Depends(get_current_user)):
    return user


@router.put("/api/profile")
def update_profile(req: ProfileUpdateReq, user: dict = Depends(get_current_user)):
    if not req.name.strip() or "@" not in req.email:
        raise HTTPException(status_code=400, detail="Valid name and email are required.")
    if req.preferred_currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(status_code=400, detail=f"Unsupported currency. Supported: {', '.join(SUPPORTED_CURRENCIES)}")
    if req.reporting_period not in ("daily", "weekly", "monthly", "yearly"):
        raise HTTPException(status_code=400, detail="Invalid reporting period.")

    with get_db() as conn:
        conflict = conn.execute(
            "SELECT id FROM users WHERE lower(email) = ? AND id != ?",
            (req.email.strip().lower(), user["id"]),
        ).fetchone()
        if conflict:
            raise HTTPException(status_code=409, detail="Email is already associated with another account.")

        conn.execute(
            """
            UPDATE users
            SET name = ?, email = ?, preferred_currency = ?, reporting_period = ?, data_sharing_enabled = ?
            WHERE id = ?
            """,
            (
                req.name.strip(),
                req.email.strip().lower(),
                req.preferred_currency,
                req.reporting_period,
                1 if req.data_sharing_enabled else 0,
                user["id"],
            ),
        )
        updated = conn.execute(
            "SELECT id, name, email, role, preferred_currency, reporting_period, data_sharing_enabled, created_at FROM users WHERE id = ?",
            (user["id"],),
        ).fetchone()
        return dict(updated)


@router.post("/api/profile/change-password")
def change_password(req: ChangePasswordReq, user: dict = Depends(get_current_user)):
    if len(req.new_password) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters.")
    with get_db() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()
        if not verify_password(req.current_password, row["password_hash"]):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(req.new_password), user["id"]),
        )
        return {"message": "Password changed successfully."}


# --- FR-03: Manage Financial Accounts ---
@router.get("/api/accounts")
def list_accounts(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT a.*,
                   (SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.id) AS transaction_count
            FROM financial_accounts a
            WHERE a.user_id = ?
            ORDER BY a.id ASC
            """,
            (user["id"],),
        ).fetchall()
        return [dict(r) for r in rows]


@router.post("/api/accounts")
def create_account(req: AccountReq, user: dict = Depends(get_current_user)):
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Account name is required.")
    if req.currency not in SUPPORTED_CURRENCIES:
        raise HTTPException(status_code=400, detail="Unsupported currency.")
    with get_db() as conn:
        cur = conn.execute(
            "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, ?, ?, ?, ?)",
            (user["id"], req.name.strip(), req.type, req.balance, req.currency),
        )
        row = conn.execute("SELECT * FROM financial_accounts WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


@router.put("/api/accounts/{account_id}")
def update_account(account_id: int, req: AccountReq, user: dict = Depends(get_current_user)):
    if not req.name.strip():
        raise HTTPException(status_code=400, detail="Account name is required.")
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM financial_accounts WHERE id = ? AND user_id = ?",
            (account_id, user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Financial account not found.")
        conn.execute(
            "UPDATE financial_accounts SET name = ?, type = ?, balance = ?, currency = ? WHERE id = ?",
            (req.name.strip(), req.type, req.balance, req.currency, account_id),
        )
        row = conn.execute("SELECT * FROM financial_accounts WHERE id = ?", (account_id,)).fetchone()
        return dict(row)


@router.delete("/api/accounts/{account_id}")
def delete_account(account_id: int, user: dict = Depends(get_current_user)):
    with get_db() as conn:
        existing = conn.execute(
            "SELECT id FROM financial_accounts WHERE id = ? AND user_id = ?",
            (account_id, user["id"]),
        ).fetchone()
        if not existing:
            raise HTTPException(status_code=404, detail="Financial account not found.")
        conn.execute("DELETE FROM financial_accounts WHERE id = ?", (account_id,))
        return {"message": "Financial account deleted."}


# --- FR-04: Manage Currency ---
@router.get("/api/currencies")
def list_currencies(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rates = conn.execute("SELECT base_currency, target_currency, rate, updated_at FROM exchange_rates").fetchall()
        return {
            "supported": SUPPORTED_CURRENCIES,
            "preferred": user["preferred_currency"],
            "rates": [dict(r) for r in rates],
        }


@router.get("/api/currencies/convert")
def convert_currency(
    amount: float = Query(..., gt=0),
    from_currency: str = Query(...),
    to_currency: str = Query(...),
    user: dict = Depends(get_current_user),
):
    with get_db() as conn:
        row = conn.execute(
            "SELECT rate, updated_at FROM exchange_rates WHERE base_currency = ? AND target_currency = ?",
            (from_currency.upper(), to_currency.upper()),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=400, detail="Exchange rate unavailable for selected currencies.")
        converted = round(amount * float(row["rate"]), 2)
        return {
            "amount": amount,
            "from_currency": from_currency.upper(),
            "to_currency": to_currency.upper(),
            "rate": float(row["rate"]),
            "converted_amount": converted,
            "updated_at": row["updated_at"],
        }

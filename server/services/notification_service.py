from server.db.database import get_db


def get_preferences(conn, user_id: int) -> dict:
    row = conn.execute(
        "SELECT * FROM notification_preferences WHERE user_id = ?", (user_id,)
    ).fetchone()
    if not row:
        conn.execute(
            "INSERT OR IGNORE INTO notification_preferences (user_id) VALUES (?)",
            (user_id,),
        )
        row = conn.execute(
            "SELECT * FROM notification_preferences WHERE user_id = ?", (user_id,)
        ).fetchone()
    return dict(row)


def send_email(conn, user_id, recipient_email: str, subject: str, body: str, email_type: str):
    conn.execute(
        """
        INSERT INTO email_logs (user_id, recipient_email, subject, body, type)
        VALUES (?, ?, ?, ?, ?)
        """,
        (user_id, recipient_email, subject, body, email_type),
    )


def dispatch_alert(
    conn,
    user_id: int,
    alert_type: str,
    title: str,
    message: str,
    severity: str = "info",
):
    prefs = get_preferences(conn, user_id)

    # Respect user notification preferences (FR-11)
    if alert_type in ("budget_warning", "budget_exceeded") and not prefs.get("budget_alerts", 1):
        return None
    if alert_type == "anomaly" and not prefs.get("anomaly_alerts", 1):
        return None
    if alert_type == "duplicate" and not prefs.get("duplicate_alerts", 1):
        return None
    if alert_type == "shared_invite" and not prefs.get("shared_invites", 1):
        return None

    cur = conn.execute(
        """
        INSERT INTO alerts (user_id, type, title, message, severity)
        VALUES (?, ?, ?, ?, ?)
        """,
        (user_id, alert_type, title, message, severity),
    )

    if prefs.get("email_enabled", 1):
        user_row = conn.execute("SELECT email FROM users WHERE id = ?", (user_id,)).fetchone()
        if user_row:
            send_email(conn, user_id, user_row["email"], f"Smart Budget: {title}", message, alert_type)

    return cur.lastrowid


def evaluate_budget_alerts(conn, user_id: int, category_id: int, txn_date: str):
    """Check if adding/updating an expense triggers budget threshold or exceeded alerts."""
    if not category_id:
        return
    month_prefix = txn_date[:7]  # YYYY-MM
    budget = conn.execute(
        """
        SELECT b.*, c.name AS category_name
        FROM budgets b
        JOIN categories c ON c.id = b.category_id
        WHERE b.user_id = ? AND b.category_id = ? AND b.period = 'monthly'
        """,
        (user_id, category_id),
    ).fetchone()
    if not budget:
        return

    spent_row = conn.execute(
        """
        SELECT COALESCE(SUM(amount), 0) AS total
        FROM transactions
        WHERE user_id = ? AND category_id = ? AND type = 'expense' AND substr(date, 1, 7) = ?
        """,
        (user_id, category_id, month_prefix),
    ).fetchone()
    spent = float(spent_row["total"])
    limit_amt = float(budget["limit_amount"])
    pct = (spent / limit_amt) * 100.0 if limit_amt > 0 else 0.0

    if pct >= 100.0:
        dispatch_alert(
            conn,
            user_id,
            "budget_exceeded",
            f"{budget['category_name']} Budget Exceeded",
            f"Your {budget['category_name']} spending (${spent:,.2f}) exceeded your ${limit_amt:,.2f} budget ({pct:.0f}%).",
            "danger",
        )
    elif pct >= float(budget["alert_threshold"]):
        dispatch_alert(
            conn,
            user_id,
            "budget_warning",
            f"{budget['category_name']} Budget at {pct:.0f}%",
            f"You have spent ${spent:,.2f} of your ${limit_amt:,.2f} {budget['category_name']} budget.",
            "warning",
        )

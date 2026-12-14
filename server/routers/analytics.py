import csv
import io
from collections import defaultdict
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from server.core.security import get_current_user
from server.db.database import get_db

router = APIRouter(tags=["S-5 Financial Analytics, Reports & Insights"])


@router.get("/api/analytics/dashboard")
def get_dashboard_summary(month: Optional[str] = None, user: dict = Depends(get_current_user)):
    target_month = month or datetime.now().strftime("%Y-%m")
    with get_db() as conn:
        # Total Balance across all accounts
        bal_row = conn.execute(
            "SELECT COALESCE(SUM(balance), 0) AS total_balance FROM financial_accounts WHERE user_id = ?",
            (user["id"],),
        ).fetchone()
        total_balance = round(float(bal_row["total_balance"]), 2)

        # Monthly Income & Expenses
        inc_row = conn.execute(
            "SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE user_id = ? AND type = 'income' AND substr(date, 1, 7) = ?",
            (user["id"], target_month),
        ).fetchone()
        exp_row = conn.execute(
            "SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE user_id = ? AND type = 'expense' AND substr(date, 1, 7) = ?",
            (user["id"], target_month),
        ).fetchone()
        monthly_income = round(float(inc_row["total"]), 2)
        monthly_expenses = round(float(exp_row["total"]), 2)
        net_cash_flow = round(monthly_income - monthly_expenses, 2)

        # Total Savings Goals Progress
        sav_row = conn.execute(
            "SELECT COALESCE(SUM(current_amount), 0) AS total_saved FROM savings_goals WHERE user_id = ?",
            (user["id"],),
        ).fetchone()
        total_savings = round(float(sav_row["total_saved"]), 2)

        # Cash flow last 6 months
        cf_rows = conn.execute(
            """
            SELECT substr(date, 1, 7) AS month, type, SUM(amount) AS total
            FROM transactions
            WHERE user_id = ?
            GROUP BY month, type
            ORDER BY month ASC
            """,
            (user["id"],),
        ).fetchall()
        cf_map = defaultdict(lambda: {"income": 0.0, "expenses": 0.0})
        for r in cf_rows:
            if r["type"] == "income":
                cf_map[r["month"]]["income"] = round(float(r["total"]), 2)
            else:
                cf_map[r["month"]]["expenses"] = round(float(r["total"]), 2)

        cash_flow = []
        running_net = 0.0
        for m in sorted(cf_map.keys())[-6:]:
            inc = cf_map[m]["income"]
            exp = cf_map[m]["expenses"]
            running_net += inc - exp
            cash_flow.append(
                {
                    "month": m,
                    "income": inc,
                    "expenses": exp,
                    "net": round(inc - exp, 2),
                    "cumulative_balance": round(running_net, 2),
                }
            )

        # Spending by category for target month
        cat_rows = conn.execute(
            """
            SELECT COALESCE(c.name, 'Other') AS name,
                   COALESCE(c.color, '#94a3b8') AS color,
                   SUM(t.amount) AS value
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            WHERE t.user_id = ? AND t.type = 'expense' AND substr(t.date, 1, 7) = ?
            GROUP BY name
            ORDER BY value DESC
            """,
            (user["id"], target_month),
        ).fetchall()
        spending_by_category = [
            {
                "name": r["name"],
                "color": r["color"],
                "value": round(float(r["value"]), 2),
                "percent": round((float(r["value"]) / monthly_expenses) * 100.0, 1) if monthly_expenses > 0 else 0.0,
            }
            for r in cat_rows
        ]

        # Recent 6 transactions
        recent = conn.execute(
            """
            SELECT t.*, c.name AS category_name, c.color AS category_color, a.name AS account_name
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            LEFT JOIN financial_accounts a ON a.id = t.account_id
            WHERE t.user_id = ?
            ORDER BY t.date DESC, t.id DESC
            LIMIT 6
            """,
            (user["id"],),
        ).fetchall()

        # Budget health
        budgets = conn.execute(
            """
            SELECT b.id, b.limit_amount, b.alert_threshold, c.id AS category_id, c.name AS category_name, c.color
            FROM budgets b
            JOIN categories c ON c.id = b.category_id
            WHERE b.user_id = ? AND b.period = 'monthly'
            """,
            (user["id"],),
        ).fetchall()
        budget_health = []
        for b in budgets:
            s = conn.execute(
                "SELECT COALESCE(SUM(amount), 0) AS spent FROM transactions WHERE user_id = ? AND category_id = ? AND type = 'expense' AND substr(date, 1, 7) = ?",
                (user["id"], b["category_id"], target_month),
            ).fetchone()["spent"]
            pct = round((float(s) / float(b["limit_amount"])) * 100.0, 1) if b["limit_amount"] > 0 else 0.0
            budget_health.append(
                {
                    "id": b["id"],
                    "category_name": b["category_name"],
                    "color": b["color"],
                    "spent": round(float(s), 2),
                    "limit_amount": float(b["limit_amount"]),
                    "percent_used": pct,
                }
            )

        # Unread alerts & open flags counts
        unread_alerts = conn.execute(
            "SELECT COUNT(*) AS cnt FROM alerts WHERE user_id = ? AND is_read = 0", (user["id"],)
        ).fetchone()["cnt"]
        open_flags = conn.execute(
            "SELECT COUNT(*) AS cnt FROM flags WHERE user_id = ? AND status = 'open'", (user["id"],)
        ).fetchone()["cnt"]

        return {
            "month": target_month,
            "total_balance": total_balance,
            "monthly_income": monthly_income,
            "monthly_expenses": monthly_expenses,
            "net_cash_flow": net_cash_flow,
            "total_savings": total_savings,
            "cash_flow": cash_flow,
            "spending_by_category": spending_by_category,
            "recent_transactions": [dict(r) for r in recent],
            "budget_health": budget_health,
            "unread_alerts": unread_alerts,
            "open_flags": open_flags,
        }


# --- FR-15 / UC-15: Generate & Export Financial Reports ---
@router.get("/api/analytics/report")
def generate_report(
    date_from: str = Query(...),
    date_to: str = Query(...),
    category_id: Optional[int] = None,
    type: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    if date_from > date_to:
        raise HTTPException(status_code=400, detail="Invalid date range: start date must be before end date.")

    query = """
        SELECT t.*, COALESCE(c.name, 'Uncategorized') AS category_name, COALESCE(c.color, '#94a3b8') AS category_color,
               COALESCE(a.name, '') AS account_name
        FROM transactions t
        LEFT JOIN categories c ON c.id = t.category_id
        LEFT JOIN financial_accounts a ON a.id = t.account_id
        WHERE t.user_id = ? AND t.date BETWEEN ? AND ?
    """
    params = [user["id"], date_from, date_to]
    if category_id:
        query += " AND t.category_id = ?"
        params.append(category_id)
    if type in ("income", "expense"):
        query += " AND t.type = ?"
        params.append(type)
    query += " ORDER BY t.date DESC"

    with get_db() as conn:
        rows = [dict(r) for r in conn.execute(query, params).fetchall()]

    total_income = round(sum(float(r["amount"]) for r in rows if r["type"] == "income"), 2)
    total_expenses = round(sum(float(r["amount"]) for r in rows if r["type"] == "expense"), 2)
    net_balance = round(total_income - total_expenses, 2)

    cat_breakdown = defaultdict(lambda: {"income": 0.0, "expense": 0.0, "count": 0, "color": "#10b981"})
    for r in rows:
        entry = cat_breakdown[r["category_name"]]
        entry[r["type"]] += float(r["amount"])
        entry["count"] += 1
        entry["color"] = r["category_color"]

    breakdown_list = [
        {
            "category": k,
            "income": round(v["income"], 2),
            "expense": round(v["expense"], 2),
            "count": v["count"],
            "color": v["color"],
        }
        for k, v in cat_breakdown.items()
    ]
    breakdown_list.sort(key=lambda x: x["expense"] + x["income"], reverse=True)

    return {
        "date_from": date_from,
        "date_to": date_to,
        "has_data": len(rows) > 0,
        "transaction_count": len(rows),
        "total_income": total_income,
        "total_expenses": total_expenses,
        "net_balance": net_balance,
        "category_breakdown": breakdown_list,
        "transactions": rows,
    }


@router.get("/api/analytics/report/export")
def export_report_csv(
    date_from: str = Query(...),
    date_to: str = Query(...),
    category_id: Optional[int] = None,
    type: Optional[str] = None,
    user: dict = Depends(get_current_user),
):
    report = generate_report(date_from, date_to, category_id, type, user)
    if not report["has_data"]:
        raise HTTPException(status_code=400, detail="There is no report data to export for the selected period.")

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Smart Budget Financial Report", f"{date_from} to {date_to}"])
    writer.writerow(["Total Income", report["total_income"]])
    writer.writerow(["Total Expenses", report["total_expenses"]])
    writer.writerow(["Net Balance", report["net_balance"]])
    writer.writerow([])
    writer.writerow(["Category", "Income", "Expense", "Transactions"])
    for b in report["category_breakdown"]:
        writer.writerow([b["category"], b["income"], b["expense"], b["count"]])
    writer.writerow([])
    writer.writerow(["Date", "Description", "Category", "Type", "Account", "Amount"])
    for t in report["transactions"]:
        writer.writerow([t["date"], t["description"], t["category_name"], t["type"], t["account_name"], t["amount"]])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=smart_budget_report_{date_from}_{date_to}.csv"},
    )


# --- FR-16: Period & Category Comparisons ---
@router.get("/api/analytics/compare")
def compare_periods(
    period1: str = Query(..., description="YYYY-MM"),
    period2: str = Query(..., description="YYYY-MM"),
    user: dict = Depends(get_current_user),
):
    with get_db() as conn:
        def get_period_cats(ym: str):
            rows = conn.execute(
                """
                SELECT COALESCE(c.name, 'Other') AS category, t.type, SUM(t.amount) AS total
                FROM transactions t
                LEFT JOIN categories c ON c.id = t.category_id
                WHERE t.user_id = ? AND substr(t.date, 1, 7) = ?
                GROUP BY category, t.type
                """,
                (user["id"], ym),
            ).fetchall()
            exp_map = {}
            inc_total = 0.0
            exp_total = 0.0
            for r in rows:
                if r["type"] == "income":
                    inc_total += float(r["total"])
                else:
                    exp_map[r["category"]] = round(float(r["total"]), 2)
                    exp_total += float(r["total"])
            return {"income": round(inc_total, 2), "expenses": round(exp_total, 2), "categories": exp_map}

        p1 = get_period_cats(period1)
        p2 = get_period_cats(period2)

        all_cats = sorted(set(list(p1["categories"].keys()) + list(p2["categories"].keys())))
        comparison = []
        for cat in all_cats:
            v1 = p1["categories"].get(cat, 0.0)
            v2 = p2["categories"].get(cat, 0.0)
            diff = round(v2 - v1, 2)
            pct = round(((v2 - v1) / v1) * 100.0, 1) if v1 > 0 else (100.0 if v2 > 0 else 0.0)
            comparison.append({"category": cat, "period1": v1, "period2": v2, "diff": diff, "change_pct": pct})

        return {
            "period1": {"month": period1, "income": p1["income"], "expenses": p1["expenses"]},
            "period2": {"month": period2, "income": p2["income"], "expenses": p2["expenses"]},
            "expense_diff": round(p2["expenses"] - p1["expenses"], 2),
            "income_diff": round(p2["income"] - p1["income"], 2),
            "categories": comparison,
        }


# --- FR-22: Personalized Spending Insights & Saving Suggestions ---
@router.get("/api/analytics/insights")
def get_spending_insights(user: dict = Depends(get_current_user)):
    with get_db() as conn:
        rows = conn.execute(
            """
            SELECT substr(t.date, 1, 7) AS ym, COALESCE(c.name, 'Other') AS category, SUM(t.amount) AS total
            FROM transactions t
            LEFT JOIN categories c ON c.id = t.category_id
            WHERE t.user_id = ? AND t.type = 'expense'
            GROUP BY ym, category
            ORDER BY ym ASC
            """,
            (user["id"],),
        ).fetchall()

        by_month = defaultdict(lambda: defaultdict(float))
        for r in rows:
            by_month[r["ym"]][r["category"]] = float(r["total"])

        months = sorted(by_month.keys())
        insights = []
        suggestions = []
        trends = []

        if len(months) >= 2:
            curr_m = months[-1]
            prev_m = months[-2]
            curr_cats = by_month[curr_m]
            prev_cats = by_month[prev_m]

            curr_total = sum(curr_cats.values())
            prev_total = sum(prev_cats.values())
            total_change = ((curr_total - prev_total) / prev_total * 100.0) if prev_total > 0 else 0.0

            insights.append(
                {
                    "title": f"Overall Monthly Spending ({curr_m} vs {prev_m})",
                    "severity": "warning" if total_change > 10 else ("success" if total_change < 0 else "info"),
                    "summary": (
                        f"Your total expenses {'increased' if total_change >= 0 else 'decreased'} by "
                        f"{abs(total_change):.1f}% (${curr_total:,.2f} vs ${prev_total:,.2f})."
                    ),
                    "metric": f"{'+' if total_change >= 0 else ''}{total_change:.1f}%",
                }
            )

            all_cats = sorted(set(list(curr_cats.keys()) + list(prev_cats.keys())))
            for cat in all_cats:
                cv = curr_cats.get(cat, 0.0)
                pv = prev_cats.get(cat, 0.0)
                diff = cv - pv
                pct = ((diff / pv) * 100.0) if pv > 0 else (100.0 if cv > 0 else 0.0)
                trends.append(
                    {
                        "category": cat,
                        "current": round(cv, 2),
                        "previous": round(pv, 2),
                        "diff": round(diff, 2),
                        "change_pct": round(pct, 1),
                    }
                )
                if pct >= 20 and diff >= 40:
                    insights.append(
                        {
                            "title": f"Significant Increase in {cat}",
                            "severity": "danger" if pct >= 50 else "warning",
                            "summary": f"{cat} spending rose by {pct:.1f}% (+${diff:,.2f}) compared to {prev_m}.",
                            "metric": f"+${diff:,.2f}",
                        }
                    )
                    potential_save = round(cv * 0.15, 2)
                    suggestions.append(
                        {
                            "category": cat,
                            "title": f"Trim {cat} by 15%",
                            "description": f"Reducing {cat} spending from ${cv:,.2f} back toward your previous ${pv:,.2f} pace could save ~${potential_save:,.2f}/month.",
                            "estimated_monthly_savings": potential_save,
                        }
                    )

            # Top spending category suggestion
            if curr_cats:
                top_cat = max(curr_cats, key=curr_cats.get)
                top_val = curr_cats[top_cat]
                share = (top_val / curr_total * 100.0) if curr_total > 0 else 0.0
                insights.append(
                    {
                        "title": f"Top Expense Driver: {top_cat}",
                        "severity": "info",
                        "summary": f"{top_cat} accounts for {share:.1f}% (${top_val:,.2f}) of your spending in {curr_m}.",
                        "metric": f"{share:.1f}%",
                    }
                )

            # Budget adherence suggestions
            budgets = conn.execute(
                """
                SELECT b.limit_amount, c.name
                FROM budgets b JOIN categories c ON c.id = b.category_id
                WHERE b.user_id = ? AND b.period = 'monthly'
                """,
                (user["id"],),
            ).fetchall()
            for b in budgets:
                spent = curr_cats.get(b["name"], 0.0)
                if spent > float(b["limit_amount"]):
                    over = round(spent - float(b["limit_amount"]), 2)
                    suggestions.append(
                        {
                            "category": b["name"],
                            "title": f"Bring {b['name']} Back Under Budget",
                            "description": f"You are ${over:,.2f} over your ${b['limit_amount']:,.2f} {b['name']} limit. Pause non-essential {b['name']} purchases to stay on track.",
                            "estimated_monthly_savings": over,
                        }
                    )

        trends.sort(key=lambda x: abs(x["diff"]), reverse=True)
        return {
            "insights": insights,
            "suggestions": suggestions,
            "trends": trends,
            "potential_total_savings": round(sum(s["estimated_monthly_savings"] for s in suggestions), 2),
        }

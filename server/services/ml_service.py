import math
import re
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from typing import Dict, List, Optional, Tuple

from server.db.database import get_db
from server.services.notification_service import dispatch_alert

# Base labeled dataset for S-6 Naive Bayes Transaction Categorization Model
BASE_TRAINING_DATA: List[Tuple[str, str]] = [
    # Food
    ("grocery store supermarket produce market", "Food"),
    ("carrefour grocery supermarket weekly market", "Food"),
    ("starbucks coffee bakery cafe latte", "Food"),
    ("coffee shop bakery breakfast cafe", "Food"),
    ("restaurant dinner lunch burger pizza", "Food"),
    ("restaurant pizza delivery dinner meal", "Food"),
    ("talabat ubereats food delivery restaurant", "Food"),
    ("fresh market organic grocery produce", "Food"),
    # Transport
    ("uber ride taxi downtown airport", "Transport"),
    ("uber airport transfer commute ride", "Transport"),
    ("careem ride trip commute taxi", "Transport"),
    ("fuel gas station petrol car", "Transport"),
    ("gas station fuel petrol highway", "Transport"),
    ("metro bus train transit pass", "Transport"),
    ("public transit metro bus pass", "Transport"),
    # Utilities
    ("electricity bill power utility payment", "Utilities"),
    ("monthly electricity gas utility bill", "Utilities"),
    ("water bill municipal utility power", "Utilities"),
    ("home fiber internet wifi bill", "Utilities"),
    ("internet fiber wifi mobile phone bill", "Utilities"),
    ("natural gas heating electricity bill", "Utilities"),
    # Shopping
    ("amazon online shopping store order", "Shopping"),
    ("online shopping electronics store order", "Shopping"),
    ("zara clothing fashion mall store", "Shopping"),
    ("clothing shoes jacket mall boutique", "Shopping"),
    ("electronics accessories tech store gear", "Shopping"),
    ("luxury watch boutique jewelry store", "Shopping"),
    # Entertainment
    ("netflix spotify streaming subscription", "Entertainment"),
    ("netflix movie streaming cinema tickets", "Entertainment"),
    ("cinema movie tickets theater night", "Entertainment"),
    ("concert tickets bowling event night", "Entertainment"),
    ("playstation steam gaming subscription", "Entertainment"),
    ("gaming concert movie tickets streaming", "Entertainment"),
    # Healthcare
    ("pharmacy medicine vitamin supplement", "Healthcare"),
    ("pharmacy prescription medicine health", "Healthcare"),
    ("hospital clinic doctor dental visit", "Healthcare"),
    ("doctor clinic medical lab checkup", "Healthcare"),
    ("health insurance medical clinic hospital", "Healthcare"),
    # Education
    ("coursera udemy online course tuition", "Education"),
    ("online course workshop certification tuition", "Education"),
    ("university college textbook books tuition", "Education"),
    ("exam fee university course books", "Education"),
    # Housing
    ("monthly apartment rent lease housing", "Housing"),
    ("apartment rent mortgage home lease", "Housing"),
    ("mortgage home payment rent maintenance", "Housing"),
    ("home repair maintenance apartment rent", "Housing"),
    # Salary
    ("monthly software salary paycheck deposit", "Salary"),
    ("software salary payroll deposit wages", "Salary"),
    ("payroll bonus salary compensation deposit", "Salary"),
    ("monthly salary wages paycheck", "Salary"),
    # Freelance
    ("freelance project web design client", "Freelance"),
    ("freelance api integration project milestone", "Freelance"),
    ("consulting freelance client project milestone", "Freelance"),
    ("web design consulting client project", "Freelance"),
    # Investments
    ("stock dividend interest investment return", "Investments"),
    ("investment portfolio dividend stock return", "Investments"),
    ("bond interest stock dividend investment", "Investments"),
    ("mutual fund investment return dividend", "Investments"),
]

STOPWORDS = {"the", "and", "for", "with", "from", "this", "that", "your", "payment", "monthly"}


def tokenize(text: str) -> List[str]:
    tokens = re.findall(r"[a-zA-Z0-9]+", (text or "").lower())
    return [t for t in tokens if len(t) >= 2 and t not in STOPWORDS]


class NaiveBayesCategorizer:
    """Multinomial Naive Bayes classifier trained on base corpus + approved SQLite user corrections."""

    def __init__(self):
        self.class_doc_counts: Counter = Counter()
        self.class_word_counts: Dict[str, Counter] = defaultdict(Counter)
        self.class_total_words: Counter = Counter()
        self.vocab: set = set()
        self.total_docs: int = 0
        self.trained = False

    def fit(self, samples: List[Tuple[str, str]]):
        self.class_doc_counts = Counter()
        self.class_word_counts = defaultdict(Counter)
        self.class_total_words = Counter()
        self.vocab = set()
        self.total_docs = len(samples)

        for text, label in samples:
            self.class_doc_counts[label] += 1
            tokens = tokenize(text)
            for tok in tokens:
                self.vocab.add(tok)
                self.class_word_counts[label][tok] += 1
                self.class_total_words[label] += 1
        self.trained = True

    def predict(self, description: str) -> Tuple[Optional[str], float, bool]:
        if not self.trained or not description or len(description.strip()) < 3:
            return None, 0.0, True

        tokens = tokenize(description)
        if not tokens:
            return None, 0.0, True

        matched_tokens = [t for t in tokens if t in self.vocab]
        if not matched_tokens:
            return None, 0.35, True

        vocab_size = max(len(self.vocab), 1)
        log_probs: Dict[str, float] = {}

        for label, doc_count in self.class_doc_counts.items():
            log_p = math.log((doc_count + 1.0) / (self.total_docs + len(self.class_doc_counts)))
            denom = self.class_total_words[label] + vocab_size
            for tok in tokens:
                count = self.class_word_counts[label][tok]
                log_p += math.log((count + 1.0) / denom)
            log_probs[label] = log_p

        # Softmax for calibrated confidence
        max_lp = max(log_probs.values())
        exp_scores = {k: math.exp(v - max_lp) for k, v in log_probs.items()}
        total_exp = sum(exp_scores.values())
        probs = {k: v / total_exp for k, v in exp_scores.items()}

        best_label = max(probs, key=probs.get)
        best_conf = round(float(probs[best_label]), 2)
        # Scale confidence slightly by vocabulary overlap ratio
        overlap_ratio = len(matched_tokens) / len(tokens)
        adjusted_conf = round(min(0.99, best_conf * (0.65 + 0.35 * overlap_ratio)), 2)
        needs_manual = adjusted_conf < 0.55
        return best_label, adjusted_conf, needs_manual


_classifier = NaiveBayesCategorizer()


def load_and_train_classifier() -> int:
    samples = list(BASE_TRAINING_DATA)
    with get_db() as conn:
        rows = conn.execute(
            "SELECT description, corrected_category_name FROM category_corrections WHERE status = 'approved'"
        ).fetchall()
        for r in rows:
            # Give approved user corrections higher weight (3x) so the model learns from feedback
            for _ in range(3):
                samples.append((r["description"], r["corrected_category_name"]))
    _classifier.fit(samples)
    return len(samples)


def predict_category_for_user(conn, user_id: int, description: str) -> dict:
    if not _classifier.trained:
        load_and_train_classifier()
    pred_name, confidence, needs_manual = _classifier.predict(description)
    cat_id = None
    if pred_name:
        row = conn.execute(
            "SELECT id, name FROM categories WHERE user_id = ? AND lower(name) = lower(?) LIMIT 1",
            (user_id, pred_name),
        ).fetchone()
        if row:
            cat_id = row["id"]
            pred_name = row["name"]
    return {
        "predicted_category_id": cat_id,
        "predicted_category_name": pred_name,
        "confidence": confidence,
        "needs_manual_review": needs_manual,
    }


def retrain_and_evaluate_model(admin_name: str) -> dict:
    """FR-18.3: Retrain ML categorization model using approved user corrections & evaluate metrics."""
    with get_db() as conn:
        approved = conn.execute(
            "SELECT description, corrected_category_name FROM category_corrections WHERE status = 'approved'"
        ).fetchall()
        all_samples = list(BASE_TRAINING_DATA)
        for r in approved:
            all_samples.append((r["description"], r["corrected_category_name"]))

        # Evaluate via leave-one-out / 80-20 split
        eval_clf = NaiveBayesCategorizer()
        y_true = []
        y_pred = []
        for idx, (text, label) in enumerate(all_samples):
            train_subset = all_samples[:idx] + all_samples[idx + 1 :]
            eval_clf.fit(train_subset)
            pred, _, _ = eval_clf.predict(text)
            y_true.append(label)
            y_pred.append(pred or "Unknown")

        correct = sum(1 for t, p in zip(y_true, y_pred) if t == p)
        accuracy = round(correct / max(len(y_true), 1), 4)

        labels = sorted(set(y_true))
        precisions, recalls, f1s = [], [], []
        for lbl in labels:
            tp = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p == lbl)
            fp = sum(1 for t, p in zip(y_true, y_pred) if t != lbl and p == lbl)
            fn = sum(1 for t, p in zip(y_true, y_pred) if t == lbl and p != lbl)
            prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
            precisions.append(prec)
            recalls.append(rec)
            f1s.append(f1)

        macro_p = round(sum(precisions) / max(len(precisions), 1), 4)
        macro_r = round(sum(recalls) / max(len(recalls), 1), 4)
        macro_f1 = round(sum(f1s) / max(len(f1s), 1), 4)

        # Fit active live classifier on full dataset + weighted corrections
        total_samples = load_and_train_classifier()

        # Increment semantic version
        last_model = conn.execute("SELECT version FROM ml_models ORDER BY id DESC LIMIT 1").fetchone()
        if last_model and last_model["version"].startswith("v1."):
            parts = last_model["version"].lstrip("v").split(".")
            new_version = f"v{parts[0]}.{int(parts[1]) + 1}.0"
        else:
            new_version = "v1.1.0"

        conn.execute("UPDATE ml_models SET is_active = 0")
        cur = conn.execute(
            """
            INSERT INTO ml_models (version, accuracy, precision_score, recall_score, macro_f1, training_samples, is_active, trained_by)
            VALUES (?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (new_version, accuracy, macro_p, macro_r, macro_f1, total_samples, admin_name),
        )
        new_row = conn.execute("SELECT * FROM ml_models WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(new_row)


# --- S-8: Duplicate & Anomaly Detection ---
def check_duplicate_transaction(
    conn, user_id: int, txn_id: int, amount: float, date_str: str, account_id: int, description: str
) -> Optional[dict]:
    """FR-21: Detect potential duplicate transactions using amount, date, account, and description."""
    try:
        dt = datetime.strptime(date_str[:10], "%Y-%m-%d")
        d_min = (dt - timedelta(days=1)).strftime("%Y-%m-%d")
        d_max = (dt + timedelta(days=1)).strftime("%Y-%m-%d")
    except Exception:
        d_min = date_str[:10]
        d_max = date_str[:10]

    candidates = conn.execute(
        """
        SELECT id, description, amount, date
        FROM transactions
        WHERE user_id = ? AND id != ? AND account_id = ?
          AND ABS(amount - ?) < 0.01
          AND date BETWEEN ? AND ?
        """,
        (user_id, txn_id, account_id, amount, d_min, d_max),
    ).fetchall()

    norm_desc = " ".join(tokenize(description))
    for cand in candidates:
        cand_norm = " ".join(tokenize(cand["description"]))
        # Similarity check
        same_text = norm_desc == cand_norm or (norm_desc and cand_norm and (norm_desc in cand_norm or cand_norm in norm_desc))
        if same_text or cand["date"][:10] == date_str[:10]:
            reason = (
                f"Potential duplicate of transaction #{cand['id']} "
                f"(${amount:,.2f} on {cand['date']} — '{cand['description']}')"
            )
            cur = conn.execute(
                """
                INSERT INTO flags (user_id, transaction_id, related_transaction_id, flag_type, reason, score, status)
                VALUES (?, ?, ?, 'duplicate', ?, 0.95, 'open')
                """,
                (user_id, txn_id, cand["id"], reason),
            )
            dispatch_alert(
                conn,
                user_id,
                "duplicate",
                "Potential Duplicate Transaction Detected",
                reason,
                "warning",
            )
            return {"flag_id": cur.lastrowid, "related_transaction_id": cand["id"], "reason": reason}
    return None


def check_anomaly_transaction(
    conn, user_id: int, txn_id: int, amount: float, category_id: Optional[int], ttype: str, description: str
) -> Optional[dict]:
    """FR-20: Statistical Z-score anomaly detection on expense transactions."""
    if ttype != "expense":
        return None

    if category_id:
        rows = conn.execute(
            """
            SELECT amount FROM transactions
            WHERE user_id = ? AND category_id = ? AND type = 'expense' AND id != ?
            """,
            (user_id, category_id, txn_id),
        ).fetchall()
    else:
        rows = conn.execute(
            "SELECT amount FROM transactions WHERE user_id = ? AND type = 'expense' AND id != ?",
            (user_id, txn_id),
        ).fetchall()

    amounts = [float(r["amount"]) for r in rows]
    if len(amounts) < 3:
        return None

    mean = sum(amounts) / len(amounts)
    variance = sum((x - mean) ** 2 for x in amounts) / len(amounts)
    std = math.sqrt(variance)

    z_score = (amount - mean) / std if std > 1.0 else (amount / mean if mean > 0 else 0.0)
    if (std > 1.0 and z_score >= 2.2 and amount > mean * 1.8) or (std <= 1.0 and amount > mean * 2.5):
        ratio = amount / mean if mean > 0 else 1.0
        reason = (
            f"Amount (${amount:,.2f}) is {ratio:.1f}x higher than your historical average "
            f"(${mean:,.2f}) — Z-score: {z_score:.2f}"
        )
        cur = conn.execute(
            """
            INSERT INTO flags (user_id, transaction_id, related_transaction_id, flag_type, reason, score, status)
            VALUES (?, ?, NULL, 'anomaly', ?, ?, 'open')
            """,
            (user_id, txn_id, reason, round(z_score, 2)),
        )
        dispatch_alert(
            conn,
            user_id,
            "anomaly",
            "Unusual Transaction Flagged",
            f"'{description}' (${amount:,.2f}): {reason}",
            "danger",
        )
        return {"flag_id": cur.lastrowid, "z_score": round(z_score, 2), "reason": reason}
    return None


# --- S-7: Spending Forecasting ---
def generate_spending_forecast(conn, user_id: int, months_ahead: int = 1) -> dict:
    """FR-19: Time-series spending forecast using weighted moving average + linear trend."""
    rows = conn.execute(
        """
        SELECT substr(t.date, 1, 7) AS ym,
               t.type,
               c.id AS category_id,
               COALESCE(c.name, 'Other') AS category_name,
               COALESCE(c.color, '#10b981') AS color,
               SUM(t.amount) AS total
        FROM transactions t
        LEFT JOIN categories c ON c.id = t.category_id
        WHERE t.user_id = ?
        GROUP BY ym, t.type, c.id
        ORDER BY ym ASC
        """,
        (user_id,),
    ).fetchall()

    monthly_income = defaultdict(float)
    monthly_expense = defaultdict(float)
    cat_monthly = defaultdict(lambda: defaultdict(float))
    cat_meta = {}

    for r in rows:
        ym = r["ym"]
        if r["type"] == "income":
            monthly_income[ym] += float(r["total"])
        else:
            monthly_expense[ym] += float(r["total"])
            cat_monthly[r["category_name"]][ym] += float(r["total"])
            cat_meta[r["category_name"]] = {"id": r["category_id"], "color": r["color"]}

    months = sorted(set(list(monthly_income.keys()) + list(monthly_expense.keys())))
    if len(months) < 2:
        return {
            "has_enough_data": False,
            "message": "At least 2 months of transaction history are needed for reliable forecasting.",
            "expected_expenses": 0.0,
            "current_budget": 0.0,
            "expected_change_pct": 0.0,
            "confidence": "Low",
            "timeline": [],
            "by_category": [],
        }

    # Use last 6 months for history
    recent_months = months[-6:]
    exp_series = [monthly_expense[m] for m in recent_months]

    def forecast_series(series: List[float], steps: int) -> List[float]:
        n = len(series)
        if n == 0:
            return [0.0] * steps
        if n == 1:
            return [round(series[0], 2)] * steps
        # Weighted average + dampened linear slope
        weights = list(range(1, n + 1))
        w_avg = sum(v * w for v, w in zip(series, weights)) / sum(weights)
        x_mean = (n - 1) / 2.0
        y_mean = sum(series) / n
        num = sum((i - x_mean) * (series[i] - y_mean) for i in range(n))
        den = sum((i - x_mean) ** 2 for i in range(n)) or 1.0
        slope = (num / den) * 0.4  # dampened trend for stability
        preds = []
        for s in range(1, steps + 1):
            val = max(0.0, w_avg + slope * s)
            preds.append(round(val, 2))
        return preds

    future_exps = forecast_series(exp_series, max(months_ahead, 2))
    expected_next = future_exps[months_ahead - 1]
    current_month_exp = exp_series[-1] if exp_series else 0.0
    change_pct = round(((expected_next - current_month_exp) / current_month_exp * 100.0), 1) if current_month_exp > 0 else 0.0

    # Active monthly budgets
    budget_rows = conn.execute(
        """
        SELECT b.limit_amount, c.name AS category_name
        FROM budgets b
        JOIN categories c ON c.id = b.category_id
        WHERE b.user_id = ? AND b.period = 'monthly'
        """,
        (user_id,),
    ).fetchall()
    budget_by_cat = {r["category_name"]: float(r["limit_amount"]) for r in budget_rows}
    total_budget = round(sum(budget_by_cat.values()), 2)

    # Category forecasts + budget comparison (FR-19.2 & FR-19.3)
    by_category = []
    for cat_name, m_map in cat_monthly.items():
        c_series = [m_map.get(m, 0.0) for m in recent_months]
        c_pred = forecast_series(c_series, months_ahead)[-1]
        b_limit = budget_by_cat.get(cat_name)
        over_budget = (c_pred > b_limit) if b_limit else False
        by_category.append(
            {
                "category_id": cat_meta[cat_name]["id"],
                "category_name": cat_name,
                "color": cat_meta[cat_name]["color"],
                "predicted_amount": c_pred,
                "budget_limit": b_limit,
                "remaining_projected": round(b_limit - c_pred, 2) if b_limit is not None else None,
                "exceeds_budget": over_budget,
            }
        )
    by_category.sort(key=lambda x: x["predicted_amount"], reverse=True)

    # Build timeline (actuals + 2 forecast months)
    timeline = []
    for m in recent_months:
        timeline.append(
            {
                "month": m,
                "income": round(monthly_income[m], 2),
                "expenses": round(monthly_expense[m], 2),
                "is_forecast": False,
            }
        )

    last_y, last_m = map(int, recent_months[-1].split("-"))
    for step_idx in range(1, max(months_ahead, 2) + 1):
        nm = last_m + step_idx
        ny = last_y + (nm - 1) // 12
        nm = ((nm - 1) % 12) + 1
        timeline.append(
            {
                "month": f"{ny:04d}-{nm:02d}*",
                "income": 0.0,
                "expenses": future_exps[step_idx - 1],
                "is_forecast": True,
            }
        )

    confidence = "High" if len(recent_months) >= 5 else ("Medium" if len(recent_months) >= 3 else "Low")

    return {
        "has_enough_data": True,
        "expected_expenses": expected_next,
        "current_budget": total_budget,
        "room_remaining": round(total_budget - expected_next, 2),
        "expected_change_pct": change_pct,
        "confidence": confidence,
        "timeline": timeline,
        "by_category": by_category,
    }

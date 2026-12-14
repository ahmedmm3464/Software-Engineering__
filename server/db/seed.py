import bcrypt
from datetime import datetime, timedelta
from server.db.database import get_db, init_db


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")


def seed_database(force: bool = False):
    init_db()
    with get_db() as conn:
        existing = conn.execute("SELECT COUNT(*) as cnt FROM users").fetchone()["cnt"]
        if existing > 0 and not force:
            return False

        if force:
            tables = [
                "flags", "ml_models", "category_corrections", "email_logs",
                "notification_preferences", "alerts", "shared_expense_splits",
                "shared_expenses", "shared_budget_members", "shared_budgets",
                "savings_goals", "budgets", "transactions", "categories",
                "exchange_rates", "financial_accounts", "password_resets", "users"
            ]
            for t in tables:
                conn.execute(f"DELETE FROM {t}")

        # 1. Seed Exchange Rates (USD, EGP, EUR, GBP, SAR)
        rates = [
            ("USD", "USD", 1.0), ("USD", "EGP", 49.5), ("USD", "EUR", 0.92), ("USD", "GBP", 0.79), ("USD", "SAR", 3.75),
            ("EGP", "USD", 0.0202), ("EGP", "EGP", 1.0), ("EGP", "EUR", 0.0186), ("EGP", "GBP", 0.016), ("EGP", "SAR", 0.0758),
            ("EUR", "USD", 1.087), ("EUR", "EGP", 53.8), ("EUR", "EUR", 1.0), ("EUR", "GBP", 0.858), ("EUR", "SAR", 4.076),
            ("GBP", "USD", 1.266), ("GBP", "EGP", 62.65), ("GBP", "EUR", 1.165), ("GBP", "GBP", 1.0), ("GBP", "SAR", 4.747),
            ("SAR", "USD", 0.2667), ("SAR", "EGP", 13.2), ("SAR", "EUR", 0.245), ("SAR", "GBP", 0.2107), ("SAR", "SAR", 1.0),
        ]
        conn.executemany(
            "INSERT OR REPLACE INTO exchange_rates (base_currency, target_currency, rate) VALUES (?, ?, ?)",
            rates,
        )

        # 2. Seed Users (Regular Users + System Administrator)
        user_pw = hash_password("SmartBudget@123")
        admin_pw = hash_password("Admin@123")

        cur = conn.execute(
            "INSERT INTO users (name, email, password_hash, role, preferred_currency, reporting_period) VALUES (?, ?, ?, ?, ?, ?)",
            ("Ahmed Elgamasy", "ahmed@smartbudget.ai", user_pw, "user", "USD", "monthly"),
        )
        ahmed_id = cur.lastrowid

        cur = conn.execute(
            "INSERT INTO users (name, email, password_hash, role, preferred_currency, reporting_period) VALUES (?, ?, ?, ?, ?, ?)",
            ("Salah Shinkar", "salah@smartbudget.ai", user_pw, "user", "USD", "monthly"),
        )
        salah_id = cur.lastrowid

        cur = conn.execute(
            "INSERT INTO users (name, email, password_hash, role, preferred_currency, reporting_period) VALUES (?, ?, ?, ?, ?, ?)",
            ("Rana Kamal", "rana@smartbudget.ai", user_pw, "user", "USD", "monthly"),
        )
        rana_id = cur.lastrowid

        cur = conn.execute(
            "INSERT INTO users (name, email, password_hash, role, preferred_currency, reporting_period) VALUES (?, ?, ?, ?, ?, ?)",
            ("System Administrator", "admin@smartbudget.ai", admin_pw, "admin", "USD", "monthly"),
        )
        admin_id = cur.lastrowid

        for uid in (ahmed_id, salah_id, rana_id, admin_id):
            conn.execute(
                "INSERT INTO notification_preferences (user_id, budget_alerts, anomaly_alerts, duplicate_alerts, shared_invites, email_enabled) VALUES (?, 1, 1, 1, 1, 1)",
                (uid,),
            )

        # 3. Seed Financial Accounts for Ahmed & Salah
        acc_bank = conn.execute(
            "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, ?, ?, ?, ?)",
            (ahmed_id, "Bank Account", "Bank Account", 3850.00, "USD"),
        ).lastrowid
        acc_cc = conn.execute(
            "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, ?, ?, ?, ?)",
            (ahmed_id, "Credit Card", "Credit Card", 1120.00, "USD"),
        ).lastrowid
        acc_cash = conn.execute(
            "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, ?, ?, ?, ?)",
            (ahmed_id, "Cash Wallet", "Cash", 450.00, "USD"),
        ).lastrowid

        salah_bank = conn.execute(
            "INSERT INTO financial_accounts (user_id, name, type, balance, currency) VALUES (?, ?, ?, ?, ?)",
            (salah_id, "Main Checking", "Bank Account", 2400.00, "USD"),
        ).lastrowid

        # 4. Seed Default Categories for Ahmed & Salah
        default_cats = [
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
            ("Investments", "income", "trending-up", "#22c55e"),
        ]

        cat_map = {}
        for name, ctype, icon, color in default_cats:
            cid = conn.execute(
                "INSERT INTO categories (user_id, name, type, icon, color, is_default) VALUES (?, ?, ?, ?, ?, 1)",
                (ahmed_id, name, ctype, icon, color),
            ).lastrowid
            cat_map[name] = cid

        salah_cat_map = {}
        for name, ctype, icon, color in default_cats:
            cid = conn.execute(
                "INSERT INTO categories (user_id, name, type, icon, color, is_default) VALUES (?, ?, ?, ?, ?, 1)",
                (salah_id, name, ctype, icon, color),
            ).lastrowid
            salah_cat_map[name] = cid

        # 5. Seed 6 Months of Realistic Transactions for Ahmed
        now = datetime.now()
        def d_ago(months_back: int, day: int) -> str:
            year = now.year
            month = now.month - months_back
            while month <= 0:
                month += 12
                year -= 1
            safe_day = min(day, 28)
            return f"{year:04d}-{month:02d}-{safe_day:02d}"

        txns = [
            # 5 months ago
            (acc_bank, "Salary", "income", 2700.00, d_ago(5, 1), "Monthly Software Salary", 0.98),
            (acc_cc, "Food", "expense", 340.00, d_ago(5, 6), "Carrefour Grocery Store", 0.94),
            (acc_cc, "Transport", "expense", 115.00, d_ago(5, 9), "Uber City Rides", 0.96),
            (acc_bank, "Utilities", "expense", 145.00, d_ago(5, 12), "Electricity & Water Bill", 0.95),
            (acc_cc, "Shopping", "expense", 210.00, d_ago(5, 18), "Amazon Online Shopping", 0.92),
            (acc_cc, "Entertainment", "expense", 85.00, d_ago(5, 22), "Netflix & Cinema Tickets", 0.93),
            (acc_bank, "Housing", "expense", 650.00, d_ago(5, 3), "Monthly Apartment Rent", 0.97),

            # 4 months ago
            (acc_bank, "Salary", "income", 2700.00, d_ago(4, 1), "Monthly Software Salary", 0.98),
            (acc_bank, "Freelance", "income", 300.00, d_ago(4, 15), "Freelance Web Design Project", 0.95),
            (acc_cc, "Food", "expense", 365.00, d_ago(4, 5), "Supermarket Weekly Groceries", 0.94),
            (acc_cc, "Transport", "expense", 125.00, d_ago(4, 10), "Fuel Station & Careem", 0.93),
            (acc_bank, "Utilities", "expense", 150.00, d_ago(4, 13), "Home Fiber Internet & Power", 0.95),
            (acc_cc, "Shopping", "expense", 240.00, d_ago(4, 19), "Zara Clothing Store", 0.91),
            (acc_cc, "Entertainment", "expense", 92.00, d_ago(4, 24), "Spotify & Bowling Night", 0.90),
            (acc_bank, "Housing", "expense", 650.00, d_ago(4, 3), "Monthly Apartment Rent", 0.97),

            # 3 months ago
            (acc_bank, "Salary", "income", 2750.00, d_ago(3, 1), "Monthly Software Salary", 0.98),
            (acc_cc, "Food", "expense", 390.00, d_ago(3, 7), "Restaurant Dinner & Groceries", 0.95),
            (acc_cc, "Transport", "expense", 118.00, d_ago(3, 11), "Uber Airport Transfer", 0.96),
            (acc_bank, "Utilities", "expense", 158.00, d_ago(3, 14), "Electricity Bill Payment", 0.96),
            (acc_cc, "Shopping", "expense", 265.00, d_ago(3, 17), "Electronics Accessories Store", 0.89),
            (acc_cc, "Entertainment", "expense", 88.00, d_ago(3, 21), "Netflix Subscription & Gaming", 0.94),
            (acc_bank, "Housing", "expense", 650.00, d_ago(3, 3), "Monthly Apartment Rent", 0.97),

            # 2 months ago
            (acc_bank, "Salary", "income", 2800.00, d_ago(2, 1), "Monthly Software Salary", 0.98),
            (acc_bank, "Freelance", "income", 420.00, d_ago(2, 16), "Freelance API Integration", 0.94),
            (acc_cc, "Food", "expense", 410.00, d_ago(2, 4), "Fresh Market & Coffee Shop", 0.93),
            (acc_cc, "Transport", "expense", 132.00, d_ago(2, 8), "Metro Pass & Uber Rides", 0.95),
            (acc_bank, "Utilities", "expense", 162.00, d_ago(2, 12), "Monthly Gas & Electricity", 0.96),
            (acc_cc, "Shopping", "expense", 290.00, d_ago(2, 20), "Online Shopping Shoes & Jacket", 0.92),
            (acc_cc, "Entertainment", "expense", 95.00, d_ago(2, 25), "Concert Tickets & Streaming", 0.91),
            (acc_bank, "Housing", "expense", 650.00, d_ago(2, 3), "Monthly Apartment Rent", 0.97),

            # 1 month ago
            (acc_bank, "Salary", "income", 2800.00, d_ago(1, 1), "Monthly Software Salary", 0.98),
            (acc_bank, "Freelance", "income", 350.00, d_ago(1, 18), "Freelance Project Milestone", 0.95),
            (acc_cc, "Food", "expense", 435.00, d_ago(1, 5), "Grocery Store & Cafe Lunch", 0.95),
            (acc_cc, "Transport", "expense", 128.00, d_ago(1, 10), "Uber Commute Rides", 0.96),
            (acc_bank, "Utilities", "expense", 160.00, d_ago(1, 14), "Electricity & Internet Bill", 0.97),
            (acc_cc, "Shopping", "expense", 275.00, d_ago(1, 19), "Online Shopping Tech Gear", 0.92),
            (acc_cc, "Entertainment", "expense", 90.00, d_ago(1, 23), "Netflix & Movie Night", 0.94),
            (acc_bank, "Housing", "expense", 650.00, d_ago(1, 3), "Monthly Apartment Rent", 0.97),

            # Current month
            (acc_bank, "Salary", "income", 2800.00, d_ago(0, 1), "Salary Deposit", 0.99),
            (acc_bank, "Freelance", "income", 350.00, d_ago(0, 8), "Freelance Project", 0.96),
            (acc_bank, "Housing", "expense", 650.00, d_ago(0, 2), "Apartment Monthly Rent", 0.97),
            (acc_cc, "Food", "expense", 145.20, d_ago(0, 4), "Grocery Store", 0.96),
            (acc_cc, "Food", "expense", 82.40, d_ago(0, 7), "Restaurant Dinner with Friends", 0.94),
            (acc_cash, "Food", "expense", 122.40, d_ago(0, 11), "Supermarket Organic Produce", 0.93),
            (acc_bank, "Utilities", "expense", 160.00, d_ago(0, 5), "Electricity Bill", 0.97),
            (acc_cc, "Entertainment", "expense", 15.99, d_ago(0, 6), "Netflix Subscription", 0.98),
            (acc_cc, "Transport", "expense", 68.50, d_ago(0, 9), "Uber Ride Downtown", 0.97),
            (acc_cc, "Shopping", "expense", 120.00, d_ago(0, 10), "Online Shopping", 0.93),
            # Duplicate pair for FR-21 demo
            (acc_cc, "Food", "expense", 45.20, d_ago(0, 12), "Starbucks Coffee & Bakery", 0.91),
            (acc_cc, "Food", "expense", 45.20, d_ago(0, 12), "Starbucks Coffee & Bakery", 0.91),
            # Unusual high-value anomaly for FR-20 demo
            (acc_cc, "Shopping", "expense", 1480.00, d_ago(0, 13), "Luxury Watch Boutique Express", 0.85),
            # Low confidence transaction for manual review (FR-17)
            (acc_cash, "Food", "expense", 34.00, d_ago(0, 13), "Misc Corner Kiosk #442", 0.42),
        ]

        txn_ids = []
        for acc_id, cat_name, ttype, amt, dt, desc, conf in txns:
            cid = cat_map[cat_name]
            needs_review = 1 if conf < 0.6 else 0
            cur = conn.execute(
                """
                INSERT INTO transactions
                    (user_id, account_id, category_id, type, amount, currency, date, description, predicted_category_id, prediction_confidence, needs_manual_review)
                VALUES (?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?, ?)
                """,
                (ahmed_id, acc_id, cid, ttype, amt, dt, desc, cid, conf, needs_review),
            )
            txn_ids.append(cur.lastrowid)

        # Add a couple of transactions for Salah
        conn.execute(
            """
            INSERT INTO transactions (user_id, account_id, category_id, type, amount, currency, date, description, predicted_category_id, prediction_confidence)
            VALUES (?, ?, ?, 'income', 2200.00, 'USD', ?, 'Monthly Salary', ?, 0.98)
            """,
            (salah_id, salah_bank, salah_cat_map["Salary"], d_ago(0, 1), salah_cat_map["Salary"]),
        )
        conn.execute(
            """
            INSERT INTO transactions (user_id, account_id, category_id, type, amount, currency, date, description, predicted_category_id, prediction_confidence)
            VALUES (?, ?, ?, 'expense', 210.00, 'USD', ?, 'Weekly Grocery Market', ?, 0.94)
            """,
            (salah_id, salah_bank, salah_cat_map["Food"], d_ago(0, 5), salah_cat_map["Food"]),
        )

        # 6. Seed Budgets for Ahmed (FR-09, FR-10, FR-11)
        budgets_data = [
            ("Food", "monthly", 500.00, 80.0),
            ("Transport", "monthly", 180.00, 80.0),
            ("Utilities", "monthly", 200.00, 80.0),
            ("Shopping", "monthly", 400.00, 75.0),
            ("Entertainment", "monthly", 120.00, 80.0),
            ("Housing", "monthly", 700.00, 90.0),
        ]
        for cat_name, period, limit_amt, thresh in budgets_data:
            conn.execute(
                "INSERT INTO budgets (user_id, category_id, period, limit_amount, alert_threshold) VALUES (?, ?, ?, ?, ?)",
                (ahmed_id, cat_map[cat_name], period, limit_amt, thresh),
            )

        # 7. Seed Savings Goals (FR-12)
        next_yr = (now + timedelta(days=180)).strftime("%Y-%m-%d")
        next_6m = (now + timedelta(days=90)).strftime("%Y-%m-%d")
        conn.execute(
            "INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date, status) VALUES (?, ?, ?, ?, ?, ?)",
            (ahmed_id, "Emergency Fund", 5000.00, 3250.00, next_yr, "active"),
        )
        conn.execute(
            "INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date, status) VALUES (?, ?, ?, ?, ?, ?)",
            (ahmed_id, "New Laptop Upgrade", 1800.00, 1100.00, next_6m, "active"),
        )
        conn.execute(
            "INSERT INTO savings_goals (user_id, name, target_amount, current_amount, target_date, status) VALUES (?, ?, ?, ?, ?, ?)",
            (ahmed_id, "Summer Vacation", 1200.00, 1200.00, next_6m, "achieved"),
        )

        # 8. Seed Shared Budget (FR-23) - Ahmed is Owner, Salah is Accepted Member, Rana is Pending Invite
        sb_id = conn.execute(
            "INSERT INTO shared_budgets (owner_id, name, limit_amount, period) VALUES (?, ?, ?, ?)",
            (ahmed_id, "Apartment & Team Trip", 1500.00, "monthly"),
        ).lastrowid
        conn.execute(
            "INSERT INTO shared_budget_members (shared_budget_id, user_id, role, status) VALUES (?, ?, 'owner', 'accepted')",
            (sb_id, ahmed_id),
        )
        conn.execute(
            "INSERT INTO shared_budget_members (shared_budget_id, user_id, role, status) VALUES (?, ?, 'member', 'accepted')",
            (sb_id, salah_id),
        )
        conn.execute(
            "INSERT INTO shared_budget_members (shared_budget_id, user_id, role, status) VALUES (?, ?, 'member', 'pending')",
            (sb_id, rana_id),
        )

        # Shared Expenses & Splits
        se1 = conn.execute(
            "INSERT INTO shared_expenses (shared_budget_id, paid_by_user_id, description, amount, date, split_type) VALUES (?, ?, ?, ?, ?, 'equal')",
            (sb_id, ahmed_id, "Shared Fiber Internet & Utilities", 180.00, d_ago(0, 4)),
        ).lastrowid
        conn.execute("INSERT INTO shared_expense_splits (shared_expense_id, user_id, share_amount, is_settled) VALUES (?, ?, ?, 1)", (se1, ahmed_id, 90.00))
        conn.execute("INSERT INTO shared_expense_splits (shared_expense_id, user_id, share_amount, is_settled) VALUES (?, ?, ?, 0)", (se1, salah_id, 90.00))

        se2 = conn.execute(
            "INSERT INTO shared_expenses (shared_budget_id, paid_by_user_id, description, amount, date, split_type) VALUES (?, ?, ?, ?, ?, 'equal')",
            (sb_id, salah_id, "Group Grocery Run", 140.00, d_ago(0, 9)),
        ).lastrowid
        conn.execute("INSERT INTO shared_expense_splits (shared_expense_id, user_id, share_amount, is_settled) VALUES (?, ?, ?, 0)", (se2, ahmed_id, 70.00))
        conn.execute("INSERT INTO shared_expense_splits (shared_expense_id, user_id, share_amount, is_settled) VALUES (?, ?, ?, 1)", (se2, salah_id, 70.00))

        # 9. Seed Flags (1 Anomaly + 1 Duplicate)
        dup_first_id = txn_ids[-4]
        dup_second_id = txn_ids[-3]
        anomaly_id = txn_ids[-2]

        conn.execute(
            """
            INSERT INTO flags (user_id, transaction_id, related_transaction_id, flag_type, reason, score, status)
            VALUES (?, ?, ?, 'duplicate', 'Exact match on amount ($45.20), date, account, and description (Starbucks Coffee & Bakery)', 0.98, 'open')
            """,
            (ahmed_id, dup_second_id, dup_first_id),
        )
        conn.execute(
            """
            INSERT INTO flags (user_id, transaction_id, related_transaction_id, flag_type, reason, score, status)
            VALUES (?, ?, NULL, 'anomaly', 'Amount ($1,480.00) is 4.8x higher than your typical Shopping average ($233.33) — Z-score: 3.92', 3.92, 'open')
            """,
            (ahmed_id, anomaly_id),
        )

        # 10. Seed Alerts & Email Logs
        conn.execute(
            "INSERT INTO alerts (user_id, type, title, message, severity) VALUES (?, 'budget_exceeded', 'Shopping Budget Exceeded', 'Your Shopping spending ($1,600.00) has exceeded your monthly budget of $400.00.', 'danger')",
            (ahmed_id,),
        )
        conn.execute(
            "INSERT INTO alerts (user_id, type, title, message, severity) VALUES (?, 'budget_warning', 'Food Budget Reached 88%', 'You have spent $440.40 of your $500.00 monthly Food budget.', 'warning')",
            (ahmed_id,),
        )
        conn.execute(
            "INSERT INTO alerts (user_id, type, title, message, severity) VALUES (?, 'anomaly', 'Unusual Transaction Flagged', 'Luxury Watch Boutique Express ($1,480.00) was flagged as potentially unusual.', 'danger')",
            (ahmed_id,),
        )
        conn.execute(
            "INSERT INTO alerts (user_id, type, title, message, severity) VALUES (?, 'duplicate', 'Potential Duplicate Detected', 'Two identical $45.20 Starbucks Coffee & Bakery charges were found on the same day.', 'warning')",
            (ahmed_id,),
        )
        conn.execute(
            "INSERT INTO alerts (user_id, type, title, message, severity) VALUES (?, 'shared_invite', 'Shared Budget Invitation', 'Ahmed Elgamasy invited you to join Apartment & Team Trip ($1,500/month).', 'info')",
            (rana_id,),
        )

        conn.execute(
            "INSERT INTO email_logs (user_id, recipient_email, subject, body, type) VALUES (?, 'ahmed@smartbudget.ai', 'Smart Budget Alert: Shopping Budget Exceeded', 'Your monthly Shopping budget of $400.00 has been exceeded.', 'budget_alert')",
            (ahmed_id,),
        )
        conn.execute(
            "INSERT INTO email_logs (user_id, recipient_email, subject, body, type) VALUES (?, 'rana@smartbudget.ai', 'Invitation: Join Shared Budget Apartment & Team Trip', 'Ahmed Elgamasy invited you to collaborate on Apartment & Team Trip.', 'shared_invite')",
            (rana_id,),
        )

        # 11. Seed User Category Corrections & Initial ML Model Record (FR-18)
        conn.execute(
            """
            INSERT INTO category_corrections (user_id, transaction_id, description, predicted_category_name, corrected_category_name, feedback_reason, status)
            VALUES (?, ?, 'Pharmacy Vitamin Supplement', 'Shopping', 'Healthcare', 'Pharmacy items belong to Healthcare', 'pending')
            """,
            (ahmed_id, txn_ids[-1]),
        )
        conn.execute(
            """
            INSERT INTO category_corrections (user_id, transaction_id, description, predicted_category_name, corrected_category_name, feedback_reason, status)
            VALUES (?, ?, 'Coursera Python ML Course', 'Entertainment', 'Education', 'Online courses are Education expenses', 'pending')
            """,
            (ahmed_id, txn_ids[-1]),
        )
        conn.execute(
            """
            INSERT INTO category_corrections (user_id, transaction_id, description, predicted_category_name, corrected_category_name, feedback_reason, status)
            VALUES (?, ?, 'Talabat Pizza Delivery', 'Shopping', 'Food', 'Food delivery service', 'approved')
            """,
            (ahmed_id, txn_ids[-1]),
        )

        conn.execute(
            """
            INSERT INTO ml_models (version, accuracy, precision_score, recall_score, macro_f1, training_samples, is_active, trained_by)
            VALUES ('v1.0.0', 0.9476, 0.9622, 0.9750, 0.9682, 2000, 1, 'Real Dataset (misatadata/us-bank-transactions)')
            """
        )

        return True


if __name__ == "__main__":
    seeded = seed_database(force=True)
    print("Smart Budget SQLite database seeded successfully:", seeded)

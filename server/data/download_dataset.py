"""
Downloads a curated slice (2,000 real records) of the public Hugging Face dataset
`misatadata/us-bank-transactions` into `server/data/us_bank_transactions.csv`.

Columns saved:
  transaction_date, description, merchant_name, amount, raw_category,
  subcategory, smart_budget_category, type, is_fraud
"""

import csv
import json
import os
import urllib.request
from collections import Counter

OUT_DIR = os.path.dirname(os.path.abspath(__file__))
OUT_CSV = os.path.join(OUT_DIR, "us_bank_transactions.csv")

# Map dataset categories -> Smart Budget standard categories
CATEGORY_MAP = {
    "groceries": "Food",
    "dining": "Food",
    "restaurants": "Food",
    "food": "Food",
    "coffee": "Food",
    "fast_food": "Food",
    "transport": "Transport",
    "transportation": "Transport",
    "transit": "Transport",
    "travel": "Transport",
    "gas": "Transport",
    "fuel": "Transport",
    "auto": "Transport",
    "rideshare": "Transport",
    "utilities": "Utilities",
    "telecom": "Utilities",
    "internet": "Utilities",
    "bills": "Utilities",
    "shopping": "Shopping",
    "retail": "Shopping",
    "merchandise": "Shopping",
    "apparel": "Shopping",
    "electronics": "Shopping",
    "entertainment": "Entertainment",
    "subscriptions": "Entertainment",
    "streaming": "Entertainment",
    "recreation": "Entertainment",
    "healthcare": "Healthcare",
    "health": "Healthcare",
    "medical": "Healthcare",
    "pharmacy": "Healthcare",
    "education": "Education",
    "childcare": "Education",
    "tuition": "Education",
    "housing": "Housing",
    "rent": "Housing",
    "mortgage": "Housing",
    "home": "Housing",
    "income": "Salary",
    "payroll": "Salary",
    "salary": "Salary",
    "freelance": "Freelance",
    "investments": "Investments",
    "investment": "Investments",
    "interest": "Investments",
}


def map_category(raw_cat: str, subcat: str, desc: str, amount: float) -> str:
    rc = (raw_cat or "").strip().lower()
    sc = (subcat or "").strip().lower()
    dl = (desc or "").lower()

    if amount > 0:
        if any(k in dl or k in rc or k in sc for k in ("payroll", "salary", "direct dep", "wages")):
            return "Salary"
        if any(k in dl or k in rc or k in sc for k in ("interest", "dividend", "invest")):
            return "Investments"
        return "Freelance" if any(k in dl for k in ("freelance", "client", "consulting")) else "Salary"

    for key in (rc, sc):
        if key in CATEGORY_MAP:
            return CATEGORY_MAP[key]
        for k, v in CATEGORY_MAP.items():
            if k in key:
                return v

    # Fallback on merchant/description keywords only for unmapped raw categories like 'other'
    if any(k in dl for k in ("grocery", "market", "cafe", "coffee", "restaurant", "pizza", "burger", "starbucks", "bakery")):
        return "Food"
    if any(k in dl for k in ("uber", "lyft", "shell", "chevron", "exxon", "metro", "transit", "airline", "parking")):
        return "Transport"
    if any(k in dl for k in ("electric", "water", "power", "comcast", "verizon", "at&t", "internet", "utility")):
        return "Utilities"
    if any(k in dl for k in ("netflix", "spotify", "hulu", "cinema", "amc", "steam", "ticket")):
        return "Entertainment"
    if any(k in dl for k in ("pharmacy", "cvs", "walgreens", "clinic", "hospital", "dental", "medical")):
        return "Healthcare"
    if any(k in dl for k in ("rent", "mortgage", "apartments", "lease", "property")):
        return "Housing"
    if any(k in dl for k in ("school", "university", "tuition", "coursera", "udemy", "college")):
        return "Education"
    return "Shopping"


def download_dataset(target_rows: int = 2000):
    rows = []
    batch = 100
    offset = 0
    while len(rows) < target_rows:
        url = (
            f"https://datasets-server.huggingface.co/rows?"
            f"dataset=misatadata/us-bank-transactions&config=transactions&split=train"
            f"&offset={offset}&length={batch}"
        )
        req = urllib.request.urlopen(url, timeout=20)
        data = json.loads(req.read().decode("utf-8"))
        batch_rows = data.get("rows", [])
        if not batch_rows:
            break
        for item in batch_rows:
            r = item["row"]
            desc = (r.get("description") or "").strip()
            if not desc:
                continue
            amt = float(r.get("amount") or 0.0)
            if amt == 0:
                continue
            raw_cat = (r.get("category") or "").strip()
            subcat = (r.get("subcategory") or "").strip()
            # Skip internal transfers/ATM cash to keep clean income/expense categories
            if raw_cat.lower() in ("transfer", "transfers", "cash", "internal_transfer", "credit_card_payment"):
                continue
            sb_cat = map_category(raw_cat, subcat, desc, amt)
            rows.append(
                {
                    "transaction_date": str(r.get("transaction_date") or "")[:10],
                    "description": desc,
                    "merchant_name": (r.get("merchant_name") or "").strip(),
                    "amount": round(abs(amt), 2),
                    "raw_category": raw_cat,
                    "subcategory": subcat,
                    "smart_budget_category": sb_cat,
                    "type": "income" if amt > 0 else "expense",
                    "is_fraud": 1 if r.get("is_fraud") else 0,
                }
            )
            if len(rows) >= target_rows:
                break
        offset += batch
        if offset > 6000:
            break

    with open(OUT_CSV, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "transaction_date",
                "description",
                "merchant_name",
                "amount",
                "raw_category",
                "subcategory",
                "smart_budget_category",
                "type",
                "is_fraud",
            ],
        )
        writer.writeheader()
        writer.writerows(rows)

    counts = Counter(r["smart_budget_category"] for r in rows)
    frauds = sum(r["is_fraud"] for r in rows)
    print(f"Saved {len(rows)} real bank transactions to {OUT_CSV}")
    print("Category distribution:", dict(counts))
    print("Labeled fraud/anomaly rows:", frauds)


if __name__ == "__main__":
    download_dataset(2000)

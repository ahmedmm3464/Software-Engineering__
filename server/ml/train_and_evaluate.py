"""
Standalone training & evaluation CLI for Smart Budget ML models.
Run:
    python -m server.ml.train_and_evaluate
Generates:
  - server/data/categorizer_model.joblib
  - server/data/evaluation_report.json
  - server/data/confusion_matrix.svg
"""

from server.db.seed import seed_database
from server.services.ml_service import (
    CONFUSION_SVG,
    EVAL_REPORT_JSON,
    MODEL_ARTIFACT,
    retrain_and_evaluate_model,
)


def main():
    seed_database(force=False)
    res = retrain_and_evaluate_model("CLI Training Pipeline")
    ev = res["evaluation"]

    print("\n============================================================")
    print("  SMART BUDGET — ML TRAINING & EVALUATION REPORT")
    print("============================================================")
    print(f"Dataset        : {ev['dataset']}")
    print(f"Model Version  : {res['version']}")
    print(f"Train / Test   : {ev['train_size']} / {ev['test_size']} (80/20 stratified split)")
    print(f"Accuracy       : {ev['accuracy']*100:.2f}%")
    print(f"Macro Precision: {ev['macro_precision']*100:.2f}%")
    print(f"Macro Recall   : {ev['macro_recall']*100:.2f}%")
    print(f"Macro F1-Score : {ev['macro_f1']*100:.2f}%")
    print(f"Weighted F1    : {ev['weighted_f1']*100:.2f}%")
    print("\nPer-Class Classification Report:")
    print(f"{'Category':<16} {'Precision':>10} {'Recall':>10} {'F1-Score':>10} {'Support':>9}")
    print("-" * 58)
    for row in ev["per_class"]:
        print(
            f"{row['category']:<16} {row['precision']*100:>9.2f}% {row['recall']*100:>9.2f}% "
            f"{row['f1']*100:>9.2f}% {row['support']:>9d}"
        )

    labels = ev["labels"]
    cm = ev["confusion_matrix"]
    print("\nConfusion Matrix (Rows = Actual, Columns = Predicted):")
    short = [l[:7] for l in labels]
    header = f"{'Actual \\ Pred':<14} " + " ".join(f"{s:>7}" for s in short)
    print(header)
    print("-" * len(header))
    for lbl, row_vals in zip(labels, cm):
        print(f"{lbl:<14} " + " ".join(f"{v:>7d}" for v in row_vals))

    print("\nSaved artifacts:")
    print(f"  Model : {MODEL_ARTIFACT}")
    print(f"  JSON  : {EVAL_REPORT_JSON}")
    print(f"  SVG   : {CONFUSION_SVG}\n")


if __name__ == "__main__":
    main()

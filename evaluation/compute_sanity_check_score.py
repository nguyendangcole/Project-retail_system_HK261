"""
Script tính điểm tự động sau khi chấm tay (Manual Sanity Check) cho Grounding DINO hoặc SAM 2.
Cách dùng:
    python evaluation/compute_sanity_check_score.py
    hoặc:
    python evaluation/compute_sanity_check_score.py --csv path/to/file.csv
"""

import argparse
import pandas as pd
from pathlib import Path

DEFAULT_CSVS = [
    Path("evaluation/reports/yody_model_e1_generic_full_results/dino_sanity_check_model_e1_generic.csv"),
    Path("evaluation/reports/yody_model_e1_guided_full_results/dino_sanity_check_model_e1_guided.csv"),
    Path("evaluation/reports/yody_feedback_e1_generic_full_results/dino_sanity_check_feedback_e1_generic.csv"),
    Path("evaluation/reports/yody_feedback_e1_guided_full_results/dino_sanity_check_feedback_e1_guided.csv"),
]

def evaluate_csv(csv_path: Path):
    if not csv_path.exists():
        print(f"❌ File không tồn tại: {csv_path}")
        return

    df = pd.read_csv(csv_path)
    if "correct_crop" not in df.columns:
        print(f"⚠️ File {csv_path.name} không có cột 'correct_crop'.")
        return

    total = len(df)
    # Lấy các dòng đã điền 0 hoặc 1 (bỏ qua khoảng trắng / NaN)
    valid_mask = df["correct_crop"].astype(str).str.strip().isin(["0", "1", "0.0", "1.0"])
    evaluated = df[valid_mask].copy()
    num_evaluated = len(evaluated)

    print("=" * 70)
    print(f"📊 BÁO CÁO KẾT QUẢ CHẤM TAY: {csv_path.name}")
    print(f"📁 Đường dẫn: {csv_path}")
    print("=" * 70)
    print(f"• Tổng số mẫu trong file: {total}")
    print(f"• Số mẫu đã chấm điểm:   {num_evaluated} / {total} ({num_evaluated / total * 100:.1f}%)")

    if num_evaluated == 0:
        print("\n⚠️ Bạn chưa điền giá trị 0 hoặc 1 vào cột 'correct_crop'. Hãy mở file CSV và điền nhé!\n")
        return

    evaluated["correct_crop_int"] = evaluated["correct_crop"].astype(str).str.strip().astype(float).astype(int)
    correct_count = evaluated["correct_crop_int"].sum()
    fail_count = num_evaluated - correct_count
    accuracy = (correct_count / num_evaluated) * 100.0

    print(f"• Số mẫu CROP ĐÚNG (1):   {correct_count}")
    print(f"• Số mẫu CROP SAI  (0):   {fail_count}")
    print(f"🏆 ĐỘ CHÍNH XÁC CROP (Crop Accuracy): {accuracy:.2f}%")
    print("-" * 70)

    # Phân rã theo category nếu có
    cat_col = "target_category" if "target_category" in evaluated.columns else None
    if cat_col:
        print("📌 Phân rã theo Nhóm Sản phẩm (Category):")
        cat_stats = evaluated.groupby(cat_col)["correct_crop_int"].agg(
            total="count",
            correct="sum",
            acc=lambda x: f"{x.sum() / len(x) * 100:.1f}%"
        ).reset_index()
        print(cat_stats.to_string(index=False))
        print("-" * 70)

    print()

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=str, default=None, help="Đường dẫn tới file CSV cần tính điểm")
    args = parser.parse_args()

    if args.csv:
        evaluate_csv(Path(args.csv))
    else:
        for p in DEFAULT_CSVS:
            if p.exists():
                evaluate_csv(p)

if __name__ == "__main__":
    main()


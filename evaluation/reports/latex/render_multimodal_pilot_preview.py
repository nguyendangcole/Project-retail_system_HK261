import os
import matplotlib.pyplot as plt

os.makedirs('evaluation/reports/latex/images', exist_ok=True)

def render_table_multimodal():
    headers = [
        "Cấu Hình Pipeline",
        "Hit@1",
        "Hit@5",
        "Hit@10",
        "MRR@10",
        "MSR@5 (Đổi thuộc tính)",
        "PSR@5 (Giữ phom/dáng)"
    ]
    rows = [
        ["E0: Image-Only Baseline", "5.0%", "20.0%", "20.0%", "0.0933", "47.5%", "68.0% ★"],
        ["E1: Text-Only Baseline", "0.0%", "7.5%", "7.5%", "0.0196", "82.0% ★", "45.0%"],
        ["E2: Weighted Score Fusion", "0.0%", "7.5%", "15.0%", "0.0401", "77.5%", "55.0%"],
        ["E3: RRF Rank Fusion", "0.0%", "2.5%", "10.0%", "0.0155", "80.5%", "47.5%"],
        ["E4: Vector Blend (α=0.5)", "5.0%", "7.5%", "12.5%", "0.0692", "60.0%", "67.0%"],
        ["E5: Vector Blend (α=0.7)", "5.0%", "12.5%", "17.5%", "0.0815", "52.0%", "67.5%"],
        ["E6: Vector Blend (Dynamic α - LLM)", "5.0%", "12.5% ★", "17.5%", "0.0815", "52.0% – 60.0%", "67.5% ★"]
    ]

    fig, ax = plt.subplots(figsize=(11.5, 3.8), dpi=250)
    ax.axis('off')

    table = ax.table(
        cellText=rows,
        colLabels=headers,
        loc='center',
        cellLoc='center',
    )
    table.auto_set_font_size(False)
    table.set_fontsize(8.8)
    table.scale(1, 1.45)

    for (row, col), cell in table.get_celld().items():
        cell.set_edgecolor('#B0BEC5')
        cell.set_linewidth(0.6)
        if row == 0:
            cell.set_facecolor('#1E293B')
            cell.get_text().set_color('white')
            cell.get_text().set_fontweight('bold')
        elif row == 1:
            cell.set_facecolor('#FFFBEB') # Image only
        elif row == 2:
            cell.set_facecolor('#EFF6FF') # Text only
        elif row == 7:
            cell.set_facecolor('#F0FDF4') # E6 Proposed
            cell.get_text().set_fontweight('bold')
            cell.get_text().set_color('#166534')
        else:
            cell.set_facecolor('#FFFFFF')

    plt.title("BẢNG SO SÁNH 7 CẤU HÌNH PIPELINE MULTIMODAL RETRIEVAL (PILOT BENCHMARK)", fontsize=11, fontweight='bold', pad=15)
    out_path = 'evaluation/reports/latex/images/table_multimodal_pilot.png'
    plt.tight_layout()
    plt.savefig(out_path, bbox_inches='tight')
    plt.close()
    print(f"Generated {out_path}")

if __name__ == '__main__':
    render_table_multimodal()

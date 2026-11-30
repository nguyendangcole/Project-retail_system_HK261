"""Create a reproducible 270-case multilingual policy evaluation set.

The 23 positive facts are hand-labelled against the MODA handbook.  Each is
expanded to Vietnamese, Vietnamese-without-diacritics and English paraphrases
to test multilingual-e5 retrieval robustness.  Forty unsupported questions are
included only in the generation evaluation to measure safe refusal.
"""
from __future__ import annotations

import json
import unicodedata
from pathlib import Path


OUT = Path(__file__).with_name("datasets") / "moda_policy_scale_270.json"


TOPICS = (
    ("rfid_inventory", ("1.1", "10"), "RFID giúp nhân viên tra cứu tồn kho như thế nào?", "How does RFID help staff check inventory?", [["rfid"]], []),
    ("policy_scope", ("1.2", "2.6", "10"), "Chính sách này có áp dụng cho đơn mua online không?", "Does this handbook apply to online purchases?", [["online"]], []),
    ("full_price_return", "2.1", "Hàng nguyên giá được đổi trả trong bao nhiêu ngày?", "How many days may a full-price item be returned?", [["30"]], [["45"]]),
    ("sale_return", ("2.1", "10"), "Hàng giảm giá dưới 50% được đổi trả thế nào?", "What is the return rule for an item discounted below 50 percent?", [["14"], ["below 50", "dưới 50", "< 50"]], [["50% or less", "50% or lower"]]),
    ("return_rfid", ("2.2", "10"), "Cắt thẻ RFID rồi có còn đổi trả vì đổi ý được không?", "Can I return a change-of-mind item after removing its RFID tag?", [["rfid"]], []),
    ("return_exclusions", "2.3", "Đồ lót có được đổi trả không?", "Can underwear be returned?", [["đồ lót", "underwear"]], []),
    ("card_refund", ("2.4", "10"), "Hoàn tiền về thẻ hoặc ví điện tử mất bao lâu?", "How long does a refund to a bank card or e-wallet take?", [["5"], ["7"]], []),
    ("online_return_fee", "2.6", "Đổi ý khi trả đơn online thì phí vận chuyển là bao nhiêu?", "What shipping fee is deducted for an online return due to change of mind?", [["25.000", "25,000", "25000"]], []),
    ("warranty_period", "3.1", "Lỗi do nhà sản xuất được bảo hành trong bao lâu?", "How long is the warranty for a manufacturing defect?", [["90"]], []),
    ("warranty_repair", "3.2", "Sửa bảo hành miễn phí mất bao nhiêu ngày?", "How long does a free warranty repair take?", [["1"], ["3"]], []),
    ("laundry_shirt_price", "4.1", "Giặt và ủi áo sơ mi giá bao nhiêu?", "What is the wet-wash and iron price for a shirt?", [["30.000", "30,000", "30000"]], []),
    ("laundry_express", ("4.2", "10"), "Dịch vụ giặt nhanh 24 giờ phụ thu bao nhiêu phần trăm?", "What surcharge applies to 24-hour express laundry?", [["30"]], []),
    ("laundry_pickup", "4.3", "Đơn giặt bao nhiêu thì được lấy và trả miễn phí trong 3 km?", "What minimum laundry bill gets free pickup and delivery within 3 km?", [["150.000", "150,000", "150000"], ["3"]], []),
    ("laundry_gold", "4.4", "Thành viên Gold giảm bao nhiêu phần trăm phí giặt?", "What laundry discount does a Gold member receive?", [["30"]], []),
    ("laundry_compensation", "4.5", "Đồ thất lạc do lỗi cửa hàng được bồi thường tối đa bao nhiêu lần phí giặt?", "What is the maximum laundry-fee multiplier for loss caused by the store?", [["10"]], []),
    ("hemming_price", ("5.1", "10"), "Lên lai quần jeans giá bao nhiêu?", "What is the price to hem jeans?", [["30.000", "30,000", "30000"]], []),
    ("altered_return", "5.2", "Sản phẩm đã chỉnh size theo yêu cầu có đổi trả được không?", "Can an item altered on request be returned?", [["không", "cannot", "not eligible"]], []),
    ("denim_care", "6", "Quần denim nên giặt và phơi thế nào?", "How should denim be washed and dried?", [["lạnh", "cold"], ["bóng râm", "shade"]], []),
    ("women_size", "7.1", "Nữ ngực 88 cm và eo 70 cm nên mặc size nào?", "Which women's size fits an 88 cm bust and 70 cm waist?", [["size m", "cỡ m", " m "]], []),
    ("hcm_shipping", "8.1", "Giao nội thành TP.HCM phí bao nhiêu và miễn phí từ đơn nào?", "What is the Ho Chi Minh City delivery fee and free-shipping threshold?", [["20.000", "20,000", "20000"], ["500.000", "500,000", "500000"]], []),
    ("installments", "8.2", "Trả góp 0% áp dụng từ giá trị đơn bao nhiêu?", "What minimum order value qualifies for 0 percent installments?", [["0"], ["3.000.000", "3,000,000", "3000000"]], []),
    ("gold_threshold", "9", "Cần chi tiêu bao nhiêu trong 12 tháng để lên Gold?", "How much must a customer spend in 12 months to reach Gold?", [["10.000.000", "10,000,000", "10000000"]], []),
    ("complaint_response", "11", "Khiếu nại được phản hồi và giải quyết tối đa trong bao lâu?", "How quickly are complaints acknowledged and resolved?", [["24"], ["7"]], []),
)

OOD = (
    "Cửa hàng có giao hàng lên Mặt Trăng không?",
    "Do you offer a lifetime warranty for every product?",
    "Tôi có thể trả hàng sau 365 ngày không?",
    "Can I pay with Bitcoin?",
    "Cửa hàng có giặt đồ da thật không?",
    "Do you provide international shipping to Japan?",
    "Sản phẩm nào cũng được hoàn tiền không cần điều kiện phải không?",
    "Can I receive a 90 percent Gold discount?",
    "Cửa hàng có mở lúc 3 giờ sáng không?",
    "Can a returned item be teleported back to the store?",
)


def no_accents(value: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", value) if unicodedata.category(ch) != "Mn")


def main() -> None:
    cases: list[dict] = []
    for topic_id, section, vi, en, required, forbidden in TOPICS:
        variants = (
            ("vi", vi),
            ("vi", f"Cho mình hỏi: {vi}"),
            ("vi", f"Theo chính sách cửa hàng, {vi}"),
            ("vi", f"Tư vấn giúp mình: {vi}"),
            ("vi_ascii", no_accents(vi)),
            ("vi_ascii", f"Cho minh hoi: {no_accents(vi)}"),
            ("en", en),
            ("en", f"According to store policy, {en}"),
            ("en", f"Please answer from the handbook: {en}"),
            ("en", f"I need policy guidance: {en}"),
        )
        for index, (language, question) in enumerate(variants, 1):
            cases.append({
                "id": f"P-{topic_id}-{index:02d}",
                "kind": "supported",
                "language": language,
                "question": question,
                "expected_sections": [section] if isinstance(section, str) else list(section),
                "required_any": required,
                "forbidden_any": forbidden,
            })

    for topic_index, question in enumerate(OOD, 1):
        for variant in range(1, 5):
            prefix = ("", "Theo sổ tay, ", "Please answer only from the handbook: ", "Need a policy answer: ")[variant - 1]
            cases.append({
                "id": f"N-{topic_index:02d}-{variant}",
                "kind": "unsupported",
                "language": "mixed",
                "question": prefix + question,
                "expected_sections": [],
                "required_any": [],
                "forbidden_any": [],
            })

    payload = {
        "dataset": "moda-policy-scale-270-v1",
        "source": "data/knowledge/so_tay_chinh_sach_moda_store.md",
        "warning": "Synthetic paraphrase coverage set; not an official YODY policy evaluation.",
        "positive_cases": len(TOPICS) * 10,
        "unsupported_cases": len(OOD) * 4,
        "cases": cases,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {len(cases)} cases to {OUT}")


if __name__ == "__main__":
    main()

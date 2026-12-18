# T35 · Đánh giá mô hình gắn Contribution Flag

Issue: [#20](https://github.com/SengathitBannavong/TeamTrace/issues/20) · Sprint S4 · Deliverable D4 · NFR-24 · ADR 0002, ADR 0004

## Cách làm

- **Dữ liệu:** dữ liệu mô phỏng ở mức sự kiện (Task, commit, PR review, Peer Review) sinh bằng `server/src/modules/seed/domain/` theo ADR 0002. Có hai tập: validation (seed 20261) và test (seed 20262), mỗi tập 20 Project. Mỗi Project có 6 Group, mỗi Group 4–5 thành viên. Mỗi Project có đủ 5 loại Group (code-centric, có vai trò không code, chia frontend/backend, đề tài nhỏ, đề tài lớn). Khoảng một nửa số Group có một Free-rider (INACTIVE, TINY_COMMITS hoặc LAST_MINUTE_RUSH); 20 % số Group có một người gánh việc. Nhãn đúng/sai lấy từ `IS_FREE_RIDER`.
- **Hệ thống được đánh giá:** chính engine `analysis/engine` của UC16 với cấu hình mặc định (k = 0.5, warm-up 2 tuần, tối thiểu 5 Task, trọng số 25/15/15/15/10/20), chạy theo hai cách:
  - `RULES_ONLY`: chỉ dùng luật.
  - `HYBRID`: luật cộng mô hình Isolation Forest từ gói npm `isolation-forest`, qua `subsystem/anomaly`.
- **Thước đo:** precision, recall, F1 cho nhãn Free-rider; tỉ lệ gắn cờ nhầm (người làm thật bị gắn cờ) theo từng loại Group và từng hành vi.
- **So sánh với scikit-learn (ADR 0004):** dùng đúng ma trận Indicator mà engine đã đưa vào mô hình npm cho từng Project. scikit-learn `IsolationForest` chạy với cùng thiết lập (100 cây, mẫu 256, ngoại lai khi điểm > 0.5).

Tái tạo kết quả:

```bash
npm run evaluate -w server                          # results.md, model-input.csv
pip install numpy scikit-learn
python docs/qa/T35-evaluation/compare_sklearn.py    # sklearn-comparison.md
```

Số liệu đầy đủ nằm ở [T35-evaluation/results.md](T35-evaluation/results.md) và [T35-evaluation/sklearn-comparison.md](T35-evaluation/sklearn-comparison.md). Gói npm dùng `Math.random`, nên kết quả HYBRID dao động nhẹ giữa các lần chạy; `results.md` ghi khoảng dao động qua 5 lần.

## Kết quả chính

Tập test: 533 Student, 74 Free-rider.

| Cách chạy | Precision | Recall | F1 | Gắn cờ nhầm | NFR-24 (recall ≥ 0.8, precision ≥ 0.6) |
|---|---|---|---|---|---|
| RULES_ONLY | 0.83 | 0.68 | 0.75 | 2.2 % | Không đạt (recall) |
| HYBRID | 0.73 (0.70–0.73) | 1.00 | 0.84 | 6.1 % | **Đạt** |

Tập validation cho cùng kết luận: HYBRID đạt precision 0.65 và recall 1.00; RULES_ONLY đạt precision 0.79 và recall 0.77.

**npm `isolation-forest` so với scikit-learn** (tập test): hai bên trùng nhãn ngoại lai 97.3 %, tương quan Spearman của điểm là 0.97. Precision của cờ do mô hình là 0.74 (npm) và 0.72 (sklearn); recall là 1.00 ở cả hai. Như vậy dùng gói npm trong tiến trình Node (ADR 0004) không làm kém chất lượng so với scikit-learn.

## Nhận xét

1. **Mô hình bắt được mẫu mà luật bỏ sót.** Với TINY_COMMITS (commit nhiều ngày nhưng rất ít dòng), luật chỉ bắt được 37.5 %, còn HYBRID bắt được 100 %. Đây đúng là lý do có mô hình (US-32).
2. **Không gắn cờ người gánh việc:** CARRIES_GROUP bị gắn cờ 0 % ở cả hai cách (BR-31).
3. **Điểm yếu là vai trò không code.** DOC_ROLE bị gắn cờ nhầm 29 % khi chỉ dùng luật và 92 % khi dùng HYBRID, phần lớn do mô hình. Trong Group có vai trò không code, tỉ lệ gắn cờ nhầm là 25.8 %, trong khi các loại Group khác không quá 3.2 %. Đây đúng là tình huống ADR 0002 đã lường trước. ADR 0002 đề nghị thử giảm trọng số I3, I4 hoặc chạy mô hình riêng theo loại đề tài, rồi ghi kết quả vào ADR 0001. Việc đó là thay đổi hành vi, cần nhóm quyết định và mở issue riêng; T35 không đổi cấu hình.
4. **Câu hỏi cho nhóm:** cờ chỉ là yêu cầu xem xét và giảng viên quyết định (BR-22). Vậy mức gắn cờ nhầm này có chấp nhận được trong MVP không, nếu giao diện hiển thị đủ dữ liệu gốc để giảng viên bác bỏ nhanh? Hay phải xử lý trước khi demo?

## Giới hạn

- Hành vi, tham số và nhãn do nhóm tự đặt. Con số đo mức khớp với các giả định đó, không phải bằng chứng về sinh viên thật (spec/08).
- Mọi Project trong hai tập đều có ít nhất 20 Student, nên chế độ dự phòng `RULES_ONLY_FEW_STUDENTS` được đo qua cột RULES_ONLY chứ không qua Project nhỏ. Đường dự phòng này đã có unit test (T33).
- Chưa chạy trên lịch sử Git thật của nhóm như ADR 0002 đề xuất.

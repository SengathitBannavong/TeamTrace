# T33 · Unit test Indicator, luật và fallback mô hình

Issue: [#18](https://github.com/SengathitBannavong/TeamTrace/issues/18) · Sprint S4 · Deliverable D4 · NFR-21

## Phạm vi

Phần phân tích đóng góp (M6): `server/src/modules/analysis/engine/` (hàm thuần), `server/src/modules/analysis/service/` (dựng dữ liệu đầu vào, chạy phân tích, quyết định cờ) và `server/src/subsystem/anomaly/` (mô hình Isolation Forest). Không tính controller, repository (Prisma) và các file test.

## Các nhóm test

| Nhóm | File test | Số test | Nội dung chính |
|---|---|---|---|
| Indicator I1–I6 | `engine/indicators.test.ts` | 12 | Bội số của Fair Share; Indicator cả Group không có dữ liệu bị loại; Student đã rời không tính vào Fair Share (FR20, FR22) |
| Contribution Score | `engine/contributionScore.test.ts` | 9 | Trung bình có trọng số; chia lại trọng số khi loại Indicator; dưới 3 Indicator thì không có điểm (FR21) |
| Luật gắn cờ | `engine/flagRules.test.ts` | 17 | Ngưỡng k × Fair Share, warm-up, số Task tối thiểu, lý do sinh từ giá trị Indicator (ADR 0001) |
| Vòng đời cờ | `engine/flagLifecycle.test.ts` | 19 | Tạo, cập nhật, tự đóng, không tạo lại cờ đã bác bỏ, báo dữ liệu đổi sau khi xác nhận (BR-21, BR-22) |
| Nhãn Group | `engine/groupLabels.test.ts` | 5 | TOO_EARLY, INSUFFICIENT_DATA, WORK_CONCENTRATED; người gánh việc không bị gắn cờ (BR-31) |
| Mô hình | `engine/isolationForestDetector.test.ts` | 11 | Chỉ giữ ngoại lai phía dưới Fair Share; Indicator bị loại nhận 1.0 |
| Mô hình (subsystem) | `subsystem/anomaly/anomaly.test.ts` | 4 | Dưới 20 Student thì từ chối (BR-18); ngưỡng điểm > 0.5; lỗi thư viện thành `ModelFailedException` |
| **Fallback** | `engine/analysisEngine.test.ts` | 8 | Mô hình lỗi → `RULES_ONLY_MODEL_FAILED`, ít hơn 20 Student → `RULES_ONLY_FEW_STUDENTS`; cờ theo luật vẫn được tạo (NFR-17) |
| Chạy phân tích | `analysis.test.ts` | 9 | Phân tích vẫn hoàn tất bằng luật khi Project nhỏ; lỗi thì run FAILED và không phát sự kiện |
| Dữ liệu đầu vào (mới, T33) | `service/analysisInput.test.ts` | 5 | Student rời rồi vào lại: hoạt động thuộc dòng ACTIVE; merge commit và Group khác bị bỏ; không tính review PR của chính mình; điểm Peer Review trong Group |

## Độ phủ

Đo ngày 18/12/2026 trên nhánh `T33-unit-tests` (từ `main` tại `3553478`):

| Phần | Câu lệnh | Nhánh | Hàm | Dòng |
|---|---|---|---|---|
| `analysis/engine` | 100 % | 96.52 % | 100 % | 100 % |
| `analysis/service` | 97.09 % | 89.07 % | 98 % | 99.29 % |
| `subsystem/anomaly` | 100 % | 91.66 % | 100 % | 100 % |
| **Tổng** | **98.87 %** | **92.68 %** | **99.33 %** | **99.71 %** |

Mục tiêu ≥ 80 % đạt ở mọi phần. Trước T33, `analysisInput.ts` chỉ phủ 56.52 % nhánh; test mới đưa lên 95.65 %.

## Cách đo lại

`@vitest/coverage-v8` không nằm trong stack được phép (`.github/scripts/check-deps.mjs`), nên chỉ cài tạm, không ghi vào `package.json`:

```bash
npm i --no-save @vitest/coverage-v8@5.1.2
cd server
npx vitest run --coverage.enabled --coverage.reporter=text \
  --coverage.include="src/modules/analysis/engine/**" \
  --coverage.include="src/modules/analysis/service/**" \
  --coverage.include="src/subsystem/anomaly/**" \
  --coverage.exclude="**/*.test.ts"
```

Lần `npm install` sau sẽ gỡ gói này.

# T09 — PACKAGE DIAGRAM (TEAMTRACE)

- **Phụ trách phần M2 & M5:** `@ounpunleu918-design`
- **Module phụ trách:** `Projects and Groups (M2)`, `Peer Review (M5)`.
- **Mục tiêu:** Phân chia các package theo kiến trúc phân lớp, xác định trách nhiệm của từng package và làm rõ phạm vi hai module M2 và M5 trong hệ thống TeamTrace.

---

## 1. Biểu đồ gói (Package Diagram — Mermaid)

```mermaid
flowchart TB
    subgraph UI["Presentation Layer (ui)"]
        UI_M2["project_group_ui (M2)"]
        UI_M5["peer_review_ui (M5)"]
        UI_Other["indicator_report_ui"]
    end

    subgraph APP["Application Layer (service)"]
        SVC_M2["ProjectService / GroupService (M2)"]
        SVC_M5["PeerReviewService (M5)"]
        SVC_Other["IndicatorFlagService"]
        PORT_M2["ProjectRepository Interface"]
        PORT_M5["GroupRepository / PeerReviewRepository Interface"]
    end

    subgraph DOMAIN["Domain Layer (model)"]
        DOM_M2["Project, Group, GroupMember (M2)"]
        DOM_M5["PeerReviewSession, PeerReviewRecord (M5)"]
        DOM_Other["Indicator, Threshold, FlagRule"]
    end

    subgraph INFRA["Infrastructure / Persistence Layer"]
        REP_M2["ProjectRepositoryImpl / GroupRepositoryImpl"]
        REP_M5["PeerReviewRepositoryImpl"]
        DB["Database / ORM"]
        AUTH["Authentication / Role Guard"]
    end

    UI --> APP
    APP --> DOMAIN
    APP --> PORT_M2
    APP --> PORT_M5

    REP_M2 -.-> PORT_M2
    REP_M5 -.-> PORT_M5

    REP_M2 --> DB
    REP_M5 --> DB
    UI --> AUTH
```

**Chú thích:**
- Mũi tên liền (`-->`): Thể hiện quan hệ phụ thuộc hoặc sử dụng.
- Mũi tên nét đứt (`-.->`): Thể hiện quan hệ triển khai Interface (Implementation).

---

## 2. Vai trò từng gói (Package) trong hệ thống

### 2.1. Presentation Layer (`ui`)

Chịu trách nhiệm hiển thị giao diện và tiếp nhận thao tác từ người dùng.

Bao gồm:
- `project_group_ui (M2)`: Giao diện quản lý Project, Group, thành viên và Group Leader.
- `peer_review_ui (M5)`: Giao diện thực hiện và theo dõi Peer Review.
- `indicator_report_ui`: Giao diện theo dõi Indicator và báo cáo.

### 2.2. Application Layer (`service`)

Chịu trách nhiệm xử lý nghiệp vụ và điều phối hoạt động giữa các thành phần của hệ thống.

Bao gồm:
- `ProjectService`: Xử lý tạo, cập nhật, đóng Project.
- `GroupService`: Quản lý Group, thành viên và trưởng nhóm.
- `PeerReviewService`: Quản lý các phiên Peer Review và phiếu đánh giá.
- `IndicatorFlagService`: Xử lý chỉ số và điều kiện cảnh báo.
- Repository Interfaces: Định nghĩa các phương thức truy cập dữ liệu mà Service cần sử dụng.

### 2.3. Domain Layer (`model`)

Chứa các thực thể và quy tắc nghiệp vụ cốt lõi của hệ thống.

Bao gồm:
- M2: `Project`, `Group`, `GroupMember`.
- M5: `PeerReviewSession`, `PeerReviewRecord`.
- Module khác: `Indicator`, `Threshold`, `FlagRule`.

Domain Layer không phụ thuộc trực tiếp vào giao diện, cơ sở dữ liệu hoặc các công nghệ bên ngoài.

### 2.4. Infrastructure / Persistence Layer

Chịu trách nhiệm triển khai các chức năng kỹ thuật và truy xuất dữ liệu.

Bao gồm:
- `ProjectRepositoryImpl`: Triển khai truy xuất dữ liệu Project.
- `GroupRepositoryImpl`: Triển khai truy xuất dữ liệu Group.
- `PeerReviewRepositoryImpl`: Triển khai truy xuất dữ liệu Peer Review.
- `Database / ORM`: Kết nối và thao tác với cơ sở dữ liệu.
- `Authentication / Role Guard`: Kiểm tra xác thực và quyền truy cập.

Các Repository Implementation triển khai Repository Interfaces được định nghĩa ở tầng Application.

---

## 3. Quy tắc phụ thuộc (Dependency Rules)

1. Presentation Layer (`ui`) gọi các chức năng thông qua Application Layer (`service`).
2. Application Layer sử dụng Domain Model để thực hiện các quy tắc nghiệp vụ.
3. Application Layer phụ thuộc vào Repository Interfaces để truy cập dữ liệu, không phụ thuộc trực tiếp vào các Repository Implementation.
4. Infrastructure / Persistence Layer triển khai các Repository Interfaces và sử dụng Database / ORM để lưu trữ, truy xuất dữ liệu.
5. Domain Layer không phụ thuộc trực tiếp vào Presentation, Database hoặc Infrastructure.

Các quy tắc này giúp giảm sự phụ thuộc chặt chẽ giữa các thành phần, hỗ trợ bảo trì, kiểm thử và mở rộng hệ thống.

---

## 4. Phạm vi module được phân công

| Module | Chức năng chính | Package liên quan |
|---|---|---|
| M2 – Projects and Groups | Tạo và quản lý Project, tạo Group, quản lý thành viên, phân công và chuyển giao Group Leader. | `project_group_ui`, `ProjectService`, `GroupService`, `Project`, `Group`, `GroupMember`, các Repository tương ứng. |
| M5 – Peer Review | Mở và đóng phiên Peer Review, quản lý phiếu đánh giá, ghi nhận và tổng hợp kết quả đánh giá giữa các thành viên. | `peer_review_ui`, `PeerReviewService`, `PeerReviewSession`, `PeerReviewRecord`, `PeerReviewRepository`. |

---

## 5. Liên hệ với nguyên lý SOLID

| Nguyên lý | Cách áp dụng trong TeamTrace |
|---|---|
| SRP | Mỗi Service và Repository đảm nhiệm một nhóm trách nhiệm riêng biệt. |
| OCP | Có thể mở rộng chức năng đánh giá và quản lý nghiệp vụ thông qua các lớp mới. |
| LSP | Các Repository Implementation phải tuân thủ hợp đồng của Repository Interfaces. |
| ISP | Chia Repository Interfaces theo từng nhóm chức năng như Project, Group và Peer Review. |
| DIP | Service phụ thuộc vào Repository Interfaces thay vì các lớp triển khai truy cập cơ sở dữ liệu. |

---

## 6. Kết luận

Package Diagram của TeamTrace được tổ chức theo kiến trúc phân lớp nhằm phân chia rõ trách nhiệm giữa giao diện, xử lý nghiệp vụ, dữ liệu miền và hạ tầng.

Hai module M2 (Projects and Groups) và M5 (Peer Review) được phân chia thành các package riêng biệt, giúp quản lý chức năng độc lập nhưng vẫn có thể phối hợp với nhau thông qua Application Layer.

Việc áp dụng Dependency Inversion Principle và các nguyên lý SOLID giúp hệ thống giảm sự phụ thuộc, dễ bảo trì, kiểm thử và mở rộng trong quá trình phát triển.

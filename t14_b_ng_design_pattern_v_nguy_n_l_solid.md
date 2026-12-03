# T14: BẢNG DESIGN PATTERN VÀ NGUYÊN LÝ SOLID
## Hệ thống TeamTrace

## 1. Bảng đối chiếu nguyên lý SOLID và Design Patterns

| Nguyên lý SOLID | Ý nghĩa cốt lõi | Design Patterns hỗ trợ | Vai trò và áp dụng trong TeamTrace |
|---|---|---|---|
| **S – Single Responsibility Principle** (Nguyên lý đơn trách nhiệm) | Mỗi class/module chỉ nên đảm nhiệm một trách nhiệm chính và chỉ có một lý do để thay đổi. | Facade, Strategy, Command | Phân chia trách nhiệm nghiệp vụ thành các Service riêng biệt như `ProjectService`, `GroupService`, `PeerReviewService`, tránh tập trung toàn bộ xử lý trong Controller. |
| **O – Open/Closed Principle** (Nguyên lý đóng/mở) | Cho phép mở rộng chức năng mà không cần sửa đổi mã nguồn đã ổn định. | Strategy, Observer, Template Method | Cho phép bổ sung các quy tắc đánh giá, tính điểm và ngưỡng cảnh báo Indicator thông qua các lớp triển khai mới mà không thay đổi luồng xử lý chính. |
| **L – Liskov Substitution Principle** (Nguyên lý thay thế Liskov) | Đối tượng của lớp con có thể thay thế lớp cha mà không làm sai lệch tính đúng đắn của chương trình. | Strategy, Factory Method, Template Method | Các chiến lược đánh giá khác nhau phải tuân thủ cùng một interface `FlagEvaluationStrategy`, đảm bảo có thể thay thế lẫn nhau mà không ảnh hưởng đến `IndicatorEvaluator`. |
| **I – Interface Segregation Principle** (Nguyên lý phân tách interface) | Không nên ép một class triển khai những phương thức mà nó không sử dụng. | Adapter (hỗ trợ tích hợp), Facade (hỗ trợ đơn giản hóa giao diện) | Chia nhỏ interface theo chức năng và vai trò. Ví dụ: Student chỉ sử dụng chức năng xem thông tin nhóm và đánh giá, trong khi Instructor có thêm chức năng quản lý và cấu hình. |
| **D – Dependency Inversion Principle** (Nguyên lý đảo ngược sự phụ thuộc) | Module cấp cao và module cấp thấp đều phụ thuộc vào abstraction, không phụ thuộc trực tiếp vào lớp triển khai cụ thể. | Factory Method, Repository, Dependency Injection | Các Service giao tiếp thông qua interface thay vì phụ thuộc trực tiếp vào class cụ thể. Sử dụng Dependency Injection để truyền các thành phần cần thiết vào đối tượng. |

**Lưu ý:** Design Pattern là các giải pháp thiết kế phổ biến, còn SOLID là năm nguyên lý thiết kế phần mềm. Các Pattern có thể hỗ trợ việc tuân thủ SOLID nhưng không tự động đảm bảo hệ thống tuân thủ tất cả các nguyên lý.

## 2. Chi tiết các Design Pattern áp dụng cho TeamTrace

### 2.1. Strategy Pattern (Behavioral Pattern – Nhóm hành vi)

- **Mục đích:** Đóng gói các thuật toán hoặc quy tắc nghiệp vụ khác nhau thành những lớp riêng biệt, cho phép thay đổi chiến lược xử lý mà không cần sửa đổi lớp sử dụng chúng.
- **Nguyên lý SOLID hỗ trợ:** SRP, OCP, DIP.
- **Áp dụng trong TeamTrace:**
  - Xây dựng các chiến lược đánh giá Indicator.
  - Kiểm tra điểm số của Student theo ngưỡng quy định.
  - Kiểm tra mức chênh lệch tỷ lệ đóng góp giữa các thành viên.
  - Cho phép thay đổi quy tắc đánh giá tùy theo cấu hình Project.

**Ví dụ:** Hệ thống có thể sử dụng chiến lược kiểm tra điểm số hoặc chiến lược kiểm tra tỷ lệ đóng góp. Khi cần thêm một quy tắc mới, chỉ cần tạo lớp triển khai interface mà không cần sửa `IndicatorEvaluator`.

### 2.2. Facade Pattern (Structural Pattern – Nhóm cấu trúc)

- **Mục đích:** Cung cấp một giao diện thống nhất, đơn giản hóa việc sử dụng các chức năng phức tạp bên trong hệ thống.
- **Nguyên lý SOLID hỗ trợ:** SRP và DIP khi được thiết kế phù hợp.
- **Áp dụng trong TeamTrace:**
  - Đóng Project và xử lý các tài nguyên nghiệp vụ liên quan.
  - Khóa các Group thuộc Project.
  - Đóng các phiên Peer Review đang hoạt động.
  - Điều phối nhiều Service thông qua một điểm gọi duy nhất.

**Ví dụ:** Khi Instructor đóng Project, hệ thống sử dụng `ProjectLifecycleFacade` để lần lượt đóng các phiên Peer Review, khóa Group và cập nhật trạng thái Project.

### 2.3. Observer Pattern (Behavioral Pattern – Nhóm hành vi)

- **Mục đích:** Thiết lập cơ chế thông báo tự động khi một đối tượng phát sinh sự kiện, giúp các thành phần quan tâm nhận được thông tin mà không cần phụ thuộc trực tiếp vào nhau.
- **Nguyên lý SOLID hỗ trợ:** OCP và DIP.
- **Áp dụng trong TeamTrace:**
  - Thông báo khi Instructor mở đợt Peer Review.
  - Thông báo khi Group Leader chuyển giao quyền trưởng nhóm.
  - Cập nhật thông tin khi Student vượt ngưỡng cảnh báo Indicator.

**Ví dụ:** Khi Instructor mở một đợt Peer Review, hệ thống phát sinh sự kiện để các Observer nhận thông tin và gửi thông báo đến Student.

### 2.4. Factory Method Pattern (Creational Pattern – Nhóm khởi tạo)

- **Mục đích:** Định nghĩa phương thức tạo đối tượng trong lớp cơ sở và cho phép các lớp con quyết định loại đối tượng cụ thể được tạo ra.
- **Nguyên lý SOLID hỗ trợ:** OCP và DIP khi được thiết kế phù hợp.
- **Áp dụng trong TeamTrace:**
  - Khởi tạo các chiến lược đánh giá Indicator.
  - Tạo bộ đánh giá điểm số hoặc tỷ lệ đóng góp.
  - Mở rộng các loại chiến lược đánh giá mới mà không cần thay đổi phần code sử dụng chiến lược.

**Ví dụ:** Khi hệ thống cần đánh giá điểm số, Factory tạo `MinScoreFlagStrategy`. Khi cần đánh giá tỷ lệ đóng góp, Factory tạo `ContributionGapFlagStrategy`.

## 3. Code Java minh họa tổng hợp

Đoạn code dưới đây kết hợp bốn Design Patterns: Strategy, Factory Method, Facade và Observer, đồng thời minh họa các nguyên lý SOLID trong hệ thống TeamTrace.

**File: Main.java**

```java
import java.util.ArrayList;
import java.util.List;

// ==========================================
// 1. STRATEGY PATTERN
// SRP + OCP + LSP + DIP
// ==========================================

// Interface chung cho các chiến lược đánh giá
interface FlagEvaluationStrategy {
    boolean isFlagged(double value, double threshold);
}

// Chiến lược kiểm tra điểm số
class MinScoreFlagStrategy implements FlagEvaluationStrategy {

    @Override
    public boolean isFlagged(double score, double threshold) {
        return score < threshold;
    }
}

// Chiến lược kiểm tra tỷ lệ đóng góp
class ContributionGapFlagStrategy
        implements FlagEvaluationStrategy {

    @Override
    public boolean isFlagged(
            double contributionRatio,
            double maxAllowedGap) {

        return contributionRatio < (1.0 - maxAllowedGap);
    }
}

// Lớp thực hiện đánh giá Indicator
class IndicatorEvaluator {

    private final FlagEvaluationStrategy strategy;

    public IndicatorEvaluator(FlagEvaluationStrategy strategy) {
        this.strategy = strategy;
    }

    public boolean evaluate(double value, double threshold) {
        return strategy.isFlagged(value, threshold);
    }
}

// ==========================================
// 2. FACTORY METHOD PATTERN
// OCP + DIP
// ==========================================

// Lớp Creator khai báo phương thức tạo Strategy
abstract class FlagStrategyFactory {

    public abstract FlagEvaluationStrategy createStrategy();
}

// Factory tạo chiến lược đánh giá điểm số
class MinScoreStrategyFactory extends FlagStrategyFactory {

    @Override
    public FlagEvaluationStrategy createStrategy() {
        return new MinScoreFlagStrategy();
    }
}

// Factory tạo chiến lược đánh giá đóng góp
class ContributionGapStrategyFactory
        extends FlagStrategyFactory {

    @Override
    public FlagEvaluationStrategy createStrategy() {
        return new ContributionGapFlagStrategy();
    }
}

// ==========================================
// 3. FACADE PATTERN
// SRP + DIP
// ==========================================

// Các interface nghiệp vụ
interface IProjectService {
    boolean canClose(Long projectId);
    void markAsClosed(Long projectId);
}

interface IGroupService {
    void lockAllGroups(Long projectId);
}

interface IPeerReviewService {
    void closeAllActiveSessions(Long projectId);
}

// Service quản lý Project
class ProjectService implements IProjectService {

    @Override
    public boolean canClose(Long projectId) {
        return projectId != null && projectId > 0;
    }

    @Override
    public void markAsClosed(Long projectId) {
        System.out.println(
            "[ProjectService] Da dong Project #" + projectId
        );
    }
}

// Service quản lý Group
class GroupService implements IGroupService {

    @Override
    public void lockAllGroups(Long projectId) {
        System.out.println(
            "[GroupService] Da khoa toan bo Group cua Project #"
            + projectId
        );
    }
}

// Service quản lý Peer Review
class PeerReviewService implements IPeerReviewService {

    @Override
    public void closeAllActiveSessions(Long projectId) {
        System.out.println(
            "[PeerReviewService] Da dong cac phien Peer Review "
            + "cua Project #" + projectId
        );
    }
}

// Facade điều phối các Service
class ProjectLifecycleFacade {

    private final IProjectService projectService;
    private final IGroupService groupService;
    private final IPeerReviewService peerReviewService;

    public ProjectLifecycleFacade(
            IProjectService projectService,
            IGroupService groupService,
            IPeerReviewService peerReviewService) {

        this.projectService = projectService;
        this.groupService = groupService;
        this.peerReviewService = peerReviewService;
    }

    public void closeAndArchiveProject(Long projectId) {

        // Kiểm tra điều kiện trước khi đóng Project
        if (!projectService.canClose(projectId)) {
            System.out.println("Project ID khong hop le!");
            return;
        }

        peerReviewService.closeAllActiveSessions(projectId);

        groupService.lockAllGroups(projectId);

        projectService.markAsClosed(projectId);
    }
}

// ==========================================
// 4. OBSERVER PATTERN
// OCP + DIP
// ==========================================

// Interface Observer
interface PeerReviewObserver {

    void onPeerReviewOpened(Long projectId, Long sessionId);
}

// Observer nhận thông báo dành cho Student
class StudentNotificationObserver
        implements PeerReviewObserver {

    @Override
    public void onPeerReviewOpened(
            Long projectId,
            Long sessionId) {

        System.out.println(
            "[Notification] Thong bao den Student: "
            + "Peer Review #" + sessionId
            + " da mo cho Project #" + projectId
        );
    }
}

// Publisher quản lý danh sách Observer
class PeerReviewEventPublisher {

    private final List<PeerReviewObserver> observers =
            new ArrayList<>();

    public void subscribe(PeerReviewObserver observer) {
        observers.add(observer);
    }

    public void notifyOpened(
            Long projectId,
            Long sessionId) {

        for (PeerReviewObserver observer :
                new ArrayList<>(observers)) {

            observer.onPeerReviewOpened(
                projectId,
                sessionId
            );
        }
    }
}

// ==========================================
// 5. MAIN - CHAY THU CHUONG TRINH
// ==========================================

public class Main {

    public static void main(String[] args) {

        // TEST 1: STRATEGY + FACTORY METHOD

        FlagStrategyFactory scoreFactory =
                new MinScoreStrategyFactory();

        IndicatorEvaluator scoreEvaluator =
                new IndicatorEvaluator(
                    scoreFactory.createStrategy()
                );

        System.out.println(
            "Diem 5.5 < nguong 6.0 -> Gan co? "
            + scoreEvaluator.evaluate(5.5, 6.0)
        );

        FlagStrategyFactory gapFactory =
                new ContributionGapStrategyFactory();

        IndicatorEvaluator gapEvaluator =
                new IndicatorEvaluator(
                    gapFactory.createStrategy()
                );

        System.out.println(
            "Ty le dong gop 0.65 voi muc lech "
            + "cho phep 0.3 -> Gan co? "
            + gapEvaluator.evaluate(0.65, 0.3)
        );

        // TEST 2: FACADE

        ProjectLifecycleFacade facade =
                new ProjectLifecycleFacade(
                    new ProjectService(),
                    new GroupService(),
                    new PeerReviewService()
                );

        facade.closeAndArchiveProject(101L);

        // TEST 3: OBSERVER

        PeerReviewEventPublisher publisher =
                new PeerReviewEventPublisher();

        publisher.subscribe(
            new StudentNotificationObserver()
        );

        publisher.notifyOpened(101L, 1L);
    }
}
```

## 4. Kết quả chạy kiểm thử (Console Output)

```text
Diem 5.5 < nguong 6.0 -> Gan co? true
Ty le dong gop 0.65 voi muc lech cho phep 0.3 -> Gan co? true
[PeerReviewService] Da dong cac phien Peer Review cua Project #101
[GroupService] Da khoa toan bo Group cua Project #101
[ProjectService] Da dong Project #101
[Notification] Thong bao den Student: Peer Review #1 da mo cho Project #101
```

## 5. Phân tích mức độ áp dụng SOLID trong Code

| Nguyên lý | Thành phần minh họa | Giải thích |
|---|---|---|
| SRP | `IndicatorEvaluator`, `ProjectService`, `GroupService` | Mỗi lớp đảm nhận một nhiệm vụ riêng biệt. |
| OCP | `FlagEvaluationStrategy`, các Factory | Có thể thêm chiến lược đánh giá mới bằng cách tạo lớp triển khai mới. |
| LSP | `MinScoreFlagStrategy`, `ContributionGapFlagStrategy` | Các lớp đều có thể thay thế nhau thông qua interface `FlagEvaluationStrategy`. |
| ISP | `IProjectService`, `IGroupService`, `IPeerReviewService` | Các interface được chia theo từng nhóm chức năng riêng biệt. |
| DIP | `ProjectLifecycleFacade` | Facade phụ thuộc vào các interface thay vì phụ thuộc trực tiếp vào các lớp Service cụ thể. |

## 6. Kết luận

Việc kết hợp các nguyên lý SOLID và Design Patterns trong hệ thống TeamTrace giúp xây dựng phần mềm có cấu trúc rõ ràng, giảm sự phụ thuộc giữa các thành phần và dễ dàng bảo trì, mở rộng.

Bốn Design Patterns được áp dụng có vai trò cụ thể:

- **Strategy:** Thay đổi linh hoạt các quy tắc đánh giá.
- **Factory Method:** Chuẩn hóa việc khởi tạo các chiến lược đánh giá.
- **Facade:** Đơn giản hóa các luồng nghiệp vụ phức tạp.
- **Observer:** Tự động thông báo khi có sự kiện xảy ra.

Nhờ đó, TeamTrace có thể dễ dàng bổ sung chức năng mới, thay đổi quy tắc nghiệp vụ và nâng cao khả năng bảo trì trong tương lai.
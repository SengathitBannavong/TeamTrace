// The API answers in English (spec/07-api.md → Errors); every screen shows this Vietnamese text instead.
// UI-R7: say the cause and what to do next.
const BY_REASON: Record<string, string> = {
  ADMIN_ACCOUNT: 'Không thể đổi vai trò của tài khoản Admin.',
  ALREADY_IN_GROUP: 'Student đã thuộc một Group trong Project này.',
  ALREADY_MEMBER: 'Bạn đã tham gia Project này.',
  ALREADY_PROJECT_INSTRUCTOR: 'Giảng viên này đã phụ trách Project.',
  APP_NOT_INSTALLED: 'GitHub App chưa được cài trên repository này.',
  CROSS_PROJECT: 'Group đích thuộc Project khác.',
  DUPLICATE_PENDING_CLAIM: 'Bạn đã gửi yêu cầu cho email này, hãy chờ duyệt.',
  DUPLICATE_PENDING_REQUEST: 'Yêu cầu tham gia trước đó vẫn đang chờ duyệt.',
  EMAIL_ALREADY_ASSIGNED: 'Email này đã được gán cho Student khác trong Group.',
  EMAIL_TAKEN: 'Email này đã được dùng.',
  GITHUB_ACCOUNT_ALREADY_LINKED: 'Tài khoản GitHub này đã liên kết với Student khác.',
  GROUPING_LOCKED: 'Phân nhóm đã khoá. Hãy liên hệ giảng viên nếu cần đổi Group.',
  GROUP_FULL: 'Group đã đủ thành viên.',
  GROUP_NAME_TAKEN: 'Tên Group này đã có trong Project. Hãy chọn tên khác.',
  GROUP_NOT_EMPTY: 'Group vẫn còn thành viên khác nên không thể xoá.',
  LAST_INSTRUCTOR: 'Không thể gỡ giảng viên cuối cùng.',
  LEADER_TRANSFER_CONFLICT: 'Group vừa thay đổi. Hãy tải lại trang rồi thử lại.',
  LEADER_TRANSFER_REQUIRED: 'Cần chuyển quyền Group Leader cho thành viên khác trước.',
  NO_GITHUB_ACCOUNT: 'Chưa liên kết tài khoản GitHub.',
  NO_REPOSITORY_PERMISSION: 'Tài khoản GitHub của bạn không có quyền ghi vào repository này.',
  NO_REPOSITORY: 'Group chưa liên kết repository.',
  PEER_REVIEW_CLOSED: 'Vòng Peer Review đã đóng.',
  PROJECT_ALREADY_CLOSED: 'Project đã đóng trước đó.',
  PROJECT_CLOSED: 'Project đã đóng, chỉ có thể xem.',
  REPOSITORY_ALREADY_LINKED: 'Repository này đã liên kết với Group khác trong Project.',
  ROUND_ALREADY_OPEN: 'Project đang có một vòng Peer Review mở.',
  SAME_GROUP: 'Student đã ở trong Group này.',
  SAME_LEADER: 'Thành viên này đang là Group Leader.',
  STUDENT_CODE_TAKEN: 'MSSV này đã được tài khoản khác dùng. Hãy kiểm tra lại.',
  TASK_DONE: 'Task đã Done nên không thể thay đổi.',
};

const BY_FIELD: Record<string, string> = {
  classCode: 'Mã lớp gồm 1–20 chữ hoặc số, ví dụ 157240.',
  closesAt: 'Hạn nộp phải ở trong tương lai.',
  confirmationName: 'Tên nhập vào không khớp với tên Project.',
  courseCode: 'Mã học phần gồm 2–20 chữ in hoa hoặc số, ví dụ IT4490.',
  currentPassword: 'Mật khẩu hiện tại không đúng.',
  documentUrl: 'Liên kết phải bắt đầu bằng http:// hoặc https://.',
  endDate: 'Ngày kết thúc phải sau ngày bắt đầu.',
  ratings: 'Hãy chấm điểm 1–5 và viết nhận xét (tối đa 1000 ký tự) cho mọi thành viên khác.',
  studentCode: 'MSSV gồm 5–20 chữ hoặc số, ví dụ 20225678.',
  term: 'Học kỳ có dạng YYYYS, ví dụ 20261.',
};

const BY_CODE: Record<string, string> = {
  ACCOUNT_LOCKED: 'Tài khoản đã bị khoá. Hãy liên hệ quản trị viên.',
  ALREADY_RUNNING: 'Một lượt xử lý khác đang chạy. Hãy thử lại sau ít phút.',
  CONFLICT: 'Dữ liệu vừa thay đổi. Hãy tải lại trang rồi thử lại.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  INVALID_TRANSITION: 'Trạng thái vừa thay đổi nên không thể thao tác. Hãy tải lại trang.',
  NOT_FOUND: 'Không tìm thấy dữ liệu. Có thể dữ liệu đã bị xoá.',
  RATE_LIMITED: 'Thao tác quá nhiều lần. Hãy thử lại sau một phút.',
  SERVICE_UNAVAILABLE: 'Dịch vụ chưa được cấu hình trên máy chủ này.',
  UNAUTHENTICATED: 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.',
  VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Hãy kiểm tra lại.',
  VERSION_CONFLICT: 'Dữ liệu đã được người khác cập nhật. Hãy tải lại trang.',
};

export function errorMessage(code: string, details: Record<string, unknown> = {}): string {
  const field = (details.fields as { path?: unknown[] }[] | undefined)?.[0]?.path?.[0];
  return (
    BY_REASON[String(details.reason)] ??
    (code === 'VALIDATION_ERROR' ? BY_FIELD[String(field)] : undefined) ??
    BY_CODE[code] ??
    'Máy chủ gặp lỗi. Hãy thử lại sau ít phút.'
  );
}

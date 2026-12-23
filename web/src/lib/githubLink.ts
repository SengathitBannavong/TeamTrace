// What happened on GitHub, by the `github` flag the server adds to the page it returns to (UC07).
// UI-R7: each message says what happened and what to do next.
export const GITHUB_MESSAGE: Record<string, { error: boolean; title: string; text: string }> = {
  linked: {
    error: false,
    title: 'Đã liên kết GitHub',
    text: 'Hoạt động Git của bạn sẽ được tính vào lần đồng bộ tiếp theo.',
  },
  denied: {
    error: true,
    title: 'Bạn chưa cấp quyền trên GitHub',
    text: 'Tài khoản chưa được liên kết. Bấm "Liên kết GitHub" và chọn Authorize để thử lại.',
  },
  taken: {
    error: true,
    title: 'Tài khoản GitHub này đã được liên kết với sinh viên khác',
    text: 'Hãy dùng tài khoản GitHub của chính bạn, hoặc nhờ Giảng viên kiểm tra nếu bạn cho rằng đây là nhầm lẫn.',
  },
  error: {
    error: true,
    title: 'Không thể liên kết GitHub',
    text: 'Phiên liên kết đã hết hạn hoặc GitHub gặp sự cố. Vui lòng thử lại.',
  },
};

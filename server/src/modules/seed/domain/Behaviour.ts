// Member behaviours and Group kinds from ADR 0002 and spec/08-ai-feature.md → Data.
export const BEHAVIOURS = [
  'NORMAL',
  'FRONTEND',
  'BACKEND',
  'DOC_ROLE',
  'CARRIES_GROUP',
  'INACTIVE',
  'TINY_COMMITS',
  'LAST_MINUTE_RUSH',
] as const;
export type Behaviour = (typeof BEHAVIOURS)[number];

export const GROUP_KINDS = [
  'CODE_CENTRIC',
  'NON_CODE_ROLE',
  'FRONTEND_BACKEND_SPLIT',
  'SMALL_TOPIC',
  'LARGE_TOPIC',
] as const;
export type GroupKind = (typeof GROUP_KINDS)[number];

// The ground truth the flags are measured against. A documentation role or a member who carries
// the Group works fully although some Indicators look unusual; those must not be flagged.
export const IS_FREE_RIDER: Record<Behaviour, boolean> = {
  NORMAL: false,
  FRONTEND: false,
  BACKEND: false,
  DOC_ROLE: false,
  CARRIES_GROUP: false,
  INACTIVE: true,
  TINY_COMMITS: true,
  LAST_MINUTE_RUSH: true,
};

export const DESCRIPTION: Record<Behaviour, string> = {
  NORMAL: 'Works steadily on Tasks, code and reviews',
  FRONTEND: 'Full worker on the frontend: many lines changed per commit',
  BACKEND: 'Full worker on the backend: few lines changed per commit',
  DOC_ROLE: 'Design or documentation role: Tasks on time, good Peer Review, commits little',
  CARRIES_GROUP: 'Does far more than a Fair Share of everything',
  INACTIVE: 'Free-rider: almost no Tasks, commits or reviews',
  TINY_COMMITS: 'Free-rider: commits on many days but each commit changes only a few lines',
  LAST_MINUTE_RUSH: 'Free-rider: does a small share, all of it late in the last days',
};

export type Profile = {
  /** Tasks assigned, relative to a NORMAL member */
  taskWeight: number;
  /** chance an assigned Task whose deadline has passed is Done */
  doneRate: number;
  /** chance a Done Task was done by its deadline */
  onTimeRate: number;
  /** chance of committing on a day of the active window */
  commitDayRate: number;
  commitsPerDay: [number, number];
  linesPerCommit: [number, number];
  /** pull requests opened per week of the active window */
  prsPerWeek: number;
  /** chance of reviewing a pull request of another member */
  reviewRate: number;
  /** mean Peer Review score received (1–5) */
  peerScore: number;
  /** fraction of the elapsed Project before the member starts working */
  startsAt: number;
};

const normal: Profile = {
  taskWeight: 1,
  doneRate: 0.85,
  onTimeRate: 0.85,
  commitDayRate: 0.35,
  commitsPerDay: [1, 3],
  linesPerCommit: [20, 120],
  prsPerWeek: 0.6,
  reviewRate: 0.5,
  peerScore: 4,
  startsAt: 0,
};

export const PROFILES: Record<Behaviour, Profile> = {
  NORMAL: normal,
  FRONTEND: { ...normal, linesPerCommit: [120, 400] },
  BACKEND: { ...normal, linesPerCommit: [8, 40] },
  DOC_ROLE: {
    ...normal,
    doneRate: 0.95,
    onTimeRate: 0.95,
    commitDayRate: 0.05,
    commitsPerDay: [1, 1],
    linesPerCommit: [5, 30],
    prsPerWeek: 0.1,
    reviewRate: 0.1,
    peerScore: 4.4,
  },
  CARRIES_GROUP: {
    taskWeight: 2.2,
    doneRate: 0.95,
    onTimeRate: 0.9,
    commitDayRate: 0.7,
    commitsPerDay: [2, 5],
    linesPerCommit: [40, 200],
    prsPerWeek: 1.4,
    reviewRate: 0.9,
    peerScore: 4.8,
    startsAt: 0,
  },
  INACTIVE: {
    taskWeight: 0.35,
    doneRate: 0.3,
    onTimeRate: 0.4,
    commitDayRate: 0.03,
    commitsPerDay: [1, 1],
    linesPerCommit: [5, 40],
    prsPerWeek: 0.05,
    reviewRate: 0.03,
    peerScore: 1.8,
    startsAt: 0,
  },
  TINY_COMMITS: {
    taskWeight: 0.5,
    doneRate: 0.6,
    onTimeRate: 0.6,
    commitDayRate: 0.6,
    commitsPerDay: [2, 6],
    linesPerCommit: [1, 4],
    prsPerWeek: 0.2,
    reviewRate: 0.15,
    peerScore: 2.6,
    startsAt: 0,
  },
  LAST_MINUTE_RUSH: {
    taskWeight: 0.6,
    doneRate: 0.75,
    onTimeRate: 0,
    commitDayRate: 0.9,
    commitsPerDay: [2, 5],
    linesPerCommit: [30, 150],
    prsPerWeek: 1,
    reviewRate: 0.1,
    peerScore: 2.4,
    startsAt: 0.88,
  },
};

/** Topic size: scales the volume of Tasks, commits and lines of the whole Group. */
export const TOPIC_VOLUME: Record<GroupKind, number> = {
  CODE_CENTRIC: 1,
  NON_CODE_ROLE: 1,
  FRONTEND_BACKEND_SPLIT: 1,
  SMALL_TOPIC: 0.5,
  LARGE_TOPIC: 2.5,
};

export type GroupPlan = {
  name: string;
  kind: GroupKind;
  topic: string;
  description: string;
  documentUrl?: string;
  members: Behaviour[];
};
export type ProjectPlan = {
  name: string;
  /** Default IT4490. */
  courseCode?: string;
  weeksElapsed: number;
  weeksLeft: number;
  groups: GroupPlan[];
  /** Students who joined but have no Group yet; grouping stays open when `groups` is empty. */
  ungrouped?: number;
  /** A finished Project of an earlier Term: everything above is moved `weeksAgo` into the past. */
  archive?: { term: string; weeksAgo: number };
  /** Students of earlier Projects by number (1 = student01), dealt out one per Group in turn. */
  students?: number[];
};

const range = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i);

// Project 1 has ≥ 20 eligible Students so the model runs (BR-18, mode HYBRID); Project 2 has
// fewer, so the analysis falls back to rules only (RULES_ONLY_FEW_STUDENTS, NFR-17). New
// Projects go last so the earlier ones stay the same for a given seed. The last two are other
// courses of the same Students: everyone is in at least 2 Projects, student01–student08 in 3.
export const DEMO_PLAN: ProjectPlan[] = [
  {
    name: 'IT4490 Demo — Software Design (hybrid)',
    weeksElapsed: 10,
    weeksLeft: 4,
    groups: [
      {
        name: 'Group 1',
        kind: 'CODE_CENTRIC',
        topic: 'Quản lý công việc nhóm TeamTrace',
        description: 'Bảng Kanban, đồng bộ GitHub và báo cáo đóng góp của từng Student.',
        documentUrl: 'https://sengathitbannavong.github.io/TeamTrace/',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 2',
        kind: 'CODE_CENTRIC',
        topic: 'Đặt lịch khám bệnh trực tuyến',
        description: 'Bệnh nhân chọn bác sĩ và khung giờ; phòng khám xác nhận và nhắc lịch.',
        members: ['CARRIES_GROUP', 'NORMAL', 'NORMAL', 'TINY_COMMITS'],
      },
      {
        name: 'Group 3',
        kind: 'NON_CODE_ROLE',
        topic: 'Quản lý thư viện trường',
        description: 'Tra cứu, mượn, trả sách và nhắc hạn trả qua email.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE'],
      },
      {
        name: 'Group 4',
        kind: 'NON_CODE_ROLE',
        topic: 'Cửa hàng sách trực tuyến',
        description: 'Giỏ hàng, đơn hàng và quản lý tồn kho cho cửa hàng nhỏ.',
        members: ['NORMAL', 'NORMAL', 'DOC_ROLE', 'INACTIVE'],
      },
      {
        name: 'Group 5',
        kind: 'FRONTEND_BACKEND_SPLIT',
        topic: 'Theo dõi chi tiêu cá nhân',
        description: 'Ứng dụng web ghi thu chi, đặt ngân sách và xem biểu đồ theo tháng.',
        members: ['FRONTEND', 'FRONTEND', 'BACKEND', 'BACKEND', 'LAST_MINUTE_RUSH'],
      },
      {
        name: 'Group 6',
        kind: 'SMALL_TOPIC',
        topic: 'Danh bạ câu lạc bộ sinh viên',
        description: 'Trang giới thiệu câu lạc bộ và form đăng ký thành viên.',
        members: ['NORMAL', 'NORMAL', 'DOC_ROLE', 'INACTIVE'],
      },
      {
        name: 'Group 7',
        kind: 'LARGE_TOPIC',
        topic: 'Nền tảng học trực tuyến',
        description: 'Khoá học, bài kiểm tra, diễn đàn và báo cáo tiến độ cho giảng viên.',
        members: ['CARRIES_GROUP', 'NORMAL', 'NORMAL', 'NORMAL', 'LAST_MINUTE_RUSH'],
      },
    ],
  },
  {
    name: 'IT4490 Demo — Small class (rules only)',
    weeksElapsed: 8,
    weeksLeft: 6,
    groups: [
      {
        name: 'Group 1',
        kind: 'CODE_CENTRIC',
        topic: 'Gọi món tại nhà hàng',
        description: 'Khách quét mã QR để gọi món; bếp thấy đơn theo thời gian thực.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 2',
        kind: 'NON_CODE_ROLE',
        topic: 'Tìm đồ thất lạc trong trường',
        description: 'Đăng tin, tìm kiếm và nhận lại đồ thất lạc.',
        members: ['NORMAL', 'NORMAL', 'DOC_ROLE', 'TINY_COMMITS'],
      },
    ],
  },
  {
    name: 'IT4490 Demo — Web Project (archived)',
    weeksElapsed: 12,
    weeksLeft: 3,
    archive: { term: '20252', weeksAgo: 29 },
    groups: [
      {
        name: 'Group 1',
        kind: 'NON_CODE_ROLE',
        topic: 'Trang tin tức khoa',
        description: 'Đăng bài, phân loại và tìm kiếm tin tức của khoa.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE'],
      },
      {
        name: 'Group 2',
        kind: 'CODE_CENTRIC',
        topic: 'Quản lý ký túc xá',
        description: 'Đăng ký phòng, hoá đơn điện nước và yêu cầu sửa chữa.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 3',
        kind: 'FRONTEND_BACKEND_SPLIT',
        topic: 'Đặt sân thể thao',
        description: 'Xem sân trống, đặt giờ và thanh toán khi đến.',
        members: ['FRONTEND', 'FRONTEND', 'BACKEND', 'BACKEND'],
      },
    ],
  },
  {
    name: 'IT4490 Demo — New class (no Groups yet)',
    weeksElapsed: 1,
    weeksLeft: 14,
    groups: [],
    ungrouped: 12,
  },
  {
    name: 'IT3090 Demo — Databases',
    courseCode: 'IT3090',
    weeksElapsed: 9,
    weeksLeft: 5,
    students: range(1, 35),
    groups: [
      {
        name: 'Group 1',
        kind: 'CODE_CENTRIC',
        topic: 'Quản lý điểm sinh viên',
        description: 'Lưu điểm, tính GPA và tra cứu bảng điểm theo học kỳ.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 2',
        kind: 'NON_CODE_ROLE',
        topic: 'Cơ sở dữ liệu bệnh viện',
        description: 'Hồ sơ bệnh nhân, lịch trực và đơn thuốc.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE'],
      },
      {
        name: 'Group 3',
        kind: 'CODE_CENTRIC',
        topic: 'Đặt vé xem phim',
        description: 'Suất chiếu, chọn ghế và giữ chỗ khi nhiều người đặt cùng lúc.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL'],
      },
      {
        name: 'Group 4',
        kind: 'FRONTEND_BACKEND_SPLIT',
        topic: 'Quản lý kho hàng',
        description: 'Nhập, xuất, tồn kho và cảnh báo hàng sắp hết.',
        members: ['FRONTEND', 'FRONTEND', 'BACKEND', 'BACKEND', 'LAST_MINUTE_RUSH'],
      },
      {
        name: 'Group 5',
        kind: 'NON_CODE_ROLE',
        topic: 'Quản lý phòng trọ',
        description: 'Hợp đồng thuê, chỉ số điện nước và hoá đơn hằng tháng.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE', 'INACTIVE'],
      },
      {
        name: 'Group 6',
        kind: 'CODE_CENTRIC',
        topic: 'Quản lý chuyến bay',
        description: 'Lịch bay, hành khách và hạng vé.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL'],
      },
      {
        name: 'Group 7',
        kind: 'CODE_CENTRIC',
        topic: 'Quản lý giải bóng đá',
        description: 'Đội bóng, lịch thi đấu và bảng xếp hạng.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
    ],
  },
  {
    name: 'IT4409 Demo — Web Technology',
    courseCode: 'IT4409',
    weeksElapsed: 7,
    weeksLeft: 7,
    students: [...range(36, 62), ...range(1, 8)],
    groups: [
      {
        name: 'Group 1',
        kind: 'CODE_CENTRIC',
        topic: 'Mạng xã hội cho sinh viên',
        description: 'Đăng bài, bình luận và kết bạn trong trường.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 2',
        kind: 'NON_CODE_ROLE',
        topic: 'Blog chia sẻ công thức nấu ăn',
        description: 'Viết công thức, tìm theo nguyên liệu và lưu món yêu thích.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE'],
      },
      {
        name: 'Group 3',
        kind: 'CODE_CENTRIC',
        topic: 'Đi chung xe đến trường',
        description: 'Đăng chuyến, ghép người cùng tuyến và nhắn tin.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'INACTIVE'],
      },
      {
        name: 'Group 4',
        kind: 'FRONTEND_BACKEND_SPLIT',
        topic: 'Nghe nhạc trực tuyến',
        description: 'Phát nhạc, tạo danh sách phát và gợi ý bài hát.',
        members: ['FRONTEND', 'FRONTEND', 'BACKEND', 'BACKEND', 'LAST_MINUTE_RUSH'],
      },
      {
        name: 'Group 5',
        kind: 'CODE_CENTRIC',
        topic: 'Khảo sát trực tuyến',
        description: 'Tạo biểu mẫu, thu câu trả lời và xem biểu đồ.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL'],
      },
      {
        name: 'Group 6',
        kind: 'NON_CODE_ROLE',
        topic: 'Bán đồ cũ trong ký túc xá',
        description: 'Đăng món đồ, trả giá và hẹn nơi giao.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'DOC_ROLE', 'INACTIVE'],
      },
      {
        name: 'Group 7',
        kind: 'CODE_CENTRIC',
        topic: 'Lịch học và nhắc việc',
        description: 'Nhập thời khoá biểu và nhắc bài tập đến hạn.',
        members: ['NORMAL', 'NORMAL', 'NORMAL', 'NORMAL', 'NORMAL'],
      },
    ],
  },
];

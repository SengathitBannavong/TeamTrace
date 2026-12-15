# 00 · Context and glossary

Use these terms exactly, in code, UI copy, issues and docs. Identifiers in code use the English term in camelCase / PascalCase (`complexityPoints`, `ContributionFlag`). The UI is in Vietnamese (C-01); the Vietnamese label is in brackets.

## People and structure

| Term | Meaning |
|---|---|
| **Project** (Dự án môn học) | A group assignment an Instructor creates once for many Students. Has a period, Group size limits and evaluation settings; contains many Groups. Labelled with a Term, a Course Code and a Class Code; these are fields, not separate entities (no enrolment lists). |
| **Term** (Học kỳ) | The university term a Project belongs to, written `YYYYS` (`20261` = 2026, term 1; S ∈ 1–3). Projects are listed by Term. |
| **Course Code / Class Code** (Mã học phần / Mã lớp) | The course (`IT4490`) and class section the Project is for, as given by the university. |
| **Archived Project** (Dự án lưu trữ) | A closed Project: read-only, listed under its Term in the archive. A Project closes when the Instructor closes it or 30 days after its end date (BR-33). |
| **Group** (Nhóm) | Students working together in one Project. A Student belongs to at most one Group per Project. Table name `student_group` (`group` is an SQL keyword). |
| **Join Code** (Mã tham gia) | Code the Instructor gives Students to join a Project. 8 upper-case letters/digits. |
| **Student** (Sinh viên) | A user who joins Projects and Groups. |
| **Group Leader** (Nhóm trưởng) | A *position* of one Student inside one Group, not an account type. Every Group always has exactly one. |
| **Instructor** (Giảng viên / Trợ giảng) | A user who runs a Project. A Project can have several. |
| **Admin** (Quản trị viên) | Manages accounts; takes no part in evaluation. |
| **Active member** (Thành viên đang hoạt động) | A Student still in the Group, not marked as left. Only active members count toward Fair Share. |
| **Grouping lock** (Khoá phân nhóm) | Project state after the Instructor locks it: Students can no longer join or leave Groups themselves. |

## Work and Git

| Term | Meaning |
|---|---|
| **Task** (Nhiệm vụ) | A unit of Group work with exactly one assignee and a deadline. Status: To Do → In Progress → In Review → Done. No sub-tasks. |
| **Complexity Points** (Điểm độ phức tạp) | Official size of a Task set by the Group Leader: one of {1, 2, 3, 5}. |
| **Suggested Points** (Điểm gợi ý) | Size proposed by the LLM service for reference only. Never stored, never used in Indicators. |
| **Repository** (Kho mã) | The GitHub repository linked to a Group; one per Group within a Project. Class `GitRepository`. |
| **GitHub App** | The system's GitHub App, installed on a repository with read-only permissions. |
| **Linked GitHub Account** | A GitHub account a Student proved they own via OAuth. |
| **Unattributed Commit** (Commit chưa xác định tác giả) | A commit not yet matched to any Student. |

## Evaluation

| Term | Meaning |
|---|---|
| **Peer Review** (Đánh giá chéo) | A 1–5 score with a comment a Student gives another member of the same Group in a round. |
| **Peer Review round** (Đợt Peer Review) | A period the Instructor opens for Peer Review. |
| **Indicator** (Chỉ số) | One measure of a Student's contribution, expressed as a multiple of Fair Share. Six: I1–I6 (BR-15). |
| **Objective indicator** | I1–I5, from Tasks and Git (not Peer Review). |
| **Fair Share** (Phần chia đều) | What each member would do if work were split equally; 1.0 as a multiple. |
| **Contribution Score** (Điểm đóng góp) | Weighted average of the Indicators. Supporting data, not a course grade. |
| **Contribution Flag** (Cờ đóng góp) | Signal raised when a Student's Indicators deviate abnormally below Fair Share. A request for review, not a conclusion. |
| **Free-rider** (Thành viên tự do) | A Student whose flag an Instructor has confirmed. The system never calls anyone a Free-rider by itself. |
| **Work concentration label** (Nhãn "Tập trung công việc") | Group-level label when one member has I1 ≥ 2.0 or the model finds a high-side outlier (BR-31). |
| **Warm-up period** (Thời gian khởi động) | First weeks of a Project with no flagging (default 2). |
| **Isolation Forest** | Unsupervised anomaly-detection algorithm used in UC31. |
| **Analysis mode** (Chế độ phân tích) | `HYBRID` (rules + model) or rules only (`RULES_ONLY_FEW_STUDENTS`, `RULES_ONLY_MODEL_FAILED`); shown in reports. |
| **Explanation** (Giải trình) | What a Student submits in answer to an Instructor's request about a flag. |

## Indicators

| Code | Measures | Source |
|---|---|---|
| I1 | Sum of Complexity Points of Done Tasks | Task |
| I2 | Tasks Done on time ÷ Tasks Done or overdue | Task |
| I3 | Number of days with a commit | Git |
| I4 | Lines changed (filtered, capped at 1,000 per commit) | Git |
| I5 | Reviews of other members' pull requests | Git |
| I6 | Average Peer Review score from closed rounds | Peer Review |

Exact formulas and edge cases: BR-15, BR-16, BR-25.

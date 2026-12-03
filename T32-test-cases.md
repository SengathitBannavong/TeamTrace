# T32 (#17) — Test Cases (US-06 to US-44)

## 1. Valid Test Cases (Trường hợp hợp lệ)

| TC_ID | US_ID | Feature / Scenario | Preconditions | Test Data / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-T32-001 | US-06 | Create task with valid data | User is logged in with write permission | Title: "Setup API auth", Priority: "High", Due Date: valid future date | Task is created and saved; appears in task list with expected attributes |
| TC-T32-010 | US-15 | Update task status cleanly | Existing task in "In Progress" | Status: "Completed" | Task status updates to "Completed" and persists after reload |
| TC-T32-020 | US-25 | Filter/search items by valid criteria | Dataset contains matching and non-matching items | Keyword/filter matching existing record | Only matching records are returned accurately |
| TC-T32-030 | US-35 | Assign member to task/item | Target user is active in workspace/project | Valid member ID/name | Member is assigned and visible on the item |
| TC-T32-040 | US-44 | Complete final workflow action | Item meets all required workflow conditions | Valid confirmation input | Action succeeds, state transitions properly, and audit/history updates |

## 2. Boundary Test Cases (Trường hợp biên)

| TC_ID | US_ID | Feature / Scenario | Preconditions | Test Data / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-T32-101 | US-06 | Title at exact minimum length | User on create/edit form | Title with minimum allowed character count (e.g., 1 char) | Accepted without validation error |
| TC-T32-102 | US-06 | Title at exact maximum length | User on create/edit form | Title with exact max allowed character count (e.g., 255 chars) | Accepted and saved without truncation |
| TC-T32-110 | US-18 | Pagination / list limit at boundary | Items exist around page size threshold | Page size = exact max per page (e.g., 20 or 50) | Displays exact max items without off-by-one missing or duplicate item |
| TC-T32-120 | US-30 | Date/time at exact boundary | Form/filter with date range | Start date == End date, or exact allowed boundary timestamp | Handled cleanly according to inclusive/exclusive rule without crash |
| TC-T32-130 | US-44 | Batch / list count at max limit | Multiple items available | Exact maximum allowed batch count | Processed cleanly within allowed limit |

## 3. Invalid / Exception Test Cases (Trường hợp không hợp lệ / ngoại lệ)

| TC_ID | US_ID | Feature / Scenario | Preconditions | Test Data / Input | Expected Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| TC-T32-201 | US-06 | Missing required field(s) | User on create form | Empty title or missing mandatory field | Blocked; clear validation error message shown; no record saved |
| TC-T32-202 | US-06 | Exceeding maximum length | User on create/edit form | Title exceeding max allowed length (e.g., 256+ chars) | Blocked or rejected with clear length validation message |
| TC-T32-210 | US-15 | Invalid status transition / ID | Task exists or invalid ID requested | Non-existent ID or disallowed state change | Request rejected with proper error handling; existing data unchanged |
| TC-T32-220 | US-28 | Unauthorized / forbidden action | User lacks required role/permission | Restricted action attempted by unauthorized user | Access denied (403 / permission error); protected data untouched |
| TC-T32-230 | US-44 | Malformed payload / network error | Action submitted | Invalid format / simulated timeout or server error | Graceful error message shown; UI remains stable without corrupt state |
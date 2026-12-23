import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { groupApi, type ProjectGroup } from '@/api/groups';
import { projectApi, type StudentProject } from '@/api/projects';
import { StudentName } from '@/components/StudentName';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  groupingErrorMessage,
  matchesStudent,
  nameWithCode,
  type ProjectStudent,
} from '@/lib/grouping';

type Props = {
  project: StudentProject;
  // null: create a new Group.
  group: ProjectGroup | null;
  students: ProjectStudent[];
  onClose: () => void;
  onChanged: () => void;
};

/** UC23: the Instructor creates a Group, or adds Students to one, by ticking names. */
export function GroupMembersDialog({ project, group, students, onClose, onChanged }: Props) {
  const [name, setName] = useState('');
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [leader, setLeader] = useState('');
  const [busy, setBusy] = useState(false);

  const choices = students.filter((s) => s.group === null || s.group.id !== group?.id);
  const shown = choices.filter((s) => matchesStudent(s, query));
  const chosen = choices.filter((s) => picked.includes(s.userId));
  const leaderId = picked.includes(leader) ? leader : (picked[0] ?? '');
  const size = (group?.members.length ?? 0) + picked.length;

  function toggle(userId: string) {
    setPicked((now) =>
      now.includes(userId) ? now.filter((id) => id !== userId) : [...now, userId],
    );
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    let target = group;
    if (!target) {
      try {
        const created = await groupApi.create(project.id, name.trim(), leaderId);
        target = { ...created.group, members: [] };
      } catch (err) {
        toast.error(groupingErrorMessage(err, 'Không thể tạo Group.'));
        setBusy(false);
        return;
      }
    }
    const failed: string[] = [];
    for (const student of chosen) {
      if (!group && student.userId === leaderId) continue;
      try {
        await projectApi.assignStudent(project.id, student.userId, target.id);
      } catch (err) {
        failed.push(`${student.name}: ${groupingErrorMessage(err, 'Không thể thêm.')}`);
      }
    }
    if (failed.length > 0) toast.error(`Chưa thêm được ${failed.join(' ')}`);
    else if (group) toast.success(`Đã thêm ${chosen.length} Student vào ${group.name}.`);
    else toast.success(`Đã tạo ${target.name} với ${chosen.length} Student.`);
    onChanged();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <form className="space-y-4" onSubmit={(event) => void save(event)}>
          <DialogHeader>
            <DialogTitle>{group ? `Thêm Student vào ${group.name}` : 'Tạo Group'}</DialogTitle>
            <DialogDescription>
              Mỗi Group có {project.minGroupSize}–{project.maxGroupSize} Student.
            </DialogDescription>
          </DialogHeader>

          {!group && (
            <label className="block space-y-1 text-sm">
              <span>Tên Group</span>
              <Input
                required
                maxLength={100}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          )}

          <div className="space-y-2">
            <Input
              type="search"
              aria-label="Tìm Student"
              placeholder="Tìm theo tên hoặc MSSV"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ul className="h-56 overflow-y-auto rounded-md border p-1 text-sm">
              {shown.length === 0 && (
                <li className="p-2 text-muted-foreground">Không có Student phù hợp.</li>
              )}
              {shown.map((student) => (
                <li key={student.userId}>
                  <label
                    className={`flex items-center gap-2 rounded px-2 py-1.5 ${
                      student.isLeader ? 'text-muted-foreground' : 'cursor-pointer hover:bg-muted'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="size-4 accent-primary"
                      disabled={student.isLeader}
                      checked={picked.includes(student.userId)}
                      onChange={() => toggle(student.userId)}
                    />
                    <span className="min-w-0 flex-1 truncate">
                      <StudentName name={student.name} code={student.studentCode} />
                    </span>
                    {student.group ? (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {student.isLeader ? 'Leader của ' : ''}
                        {student.group.name}
                      </span>
                    ) : (
                      <Badge className="bg-warning-bg text-warning-fg">Chưa có Group</Badge>
                    )}
                  </label>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              Muốn chuyển một Leader, hãy đặt Leader mới cho Group của họ trước.
            </p>
          </div>

          {!group && chosen.length > 0 && (
            <label className="block space-y-1 text-sm">
              <span>Group Leader</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={leaderId}
                onChange={(event) => setLeader(event.target.value)}
              >
                {chosen.map((s) => (
                  <option key={s.userId} value={s.userId}>
                    {nameWithCode(s)}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="space-y-1 text-sm" aria-live="polite">
            <p>
              Đã chọn <strong>{picked.length}</strong> · Group sẽ có{' '}
              <strong>
                {size}/{project.maxGroupSize}
              </strong>{' '}
              Student
            </p>
            {size > project.maxGroupSize && (
              <p className="text-warning-fg">Vượt mức tối đa. Bạn vẫn có thể lưu.</p>
            )}
            {chosen.some((s) => s.group) && (
              <p className="text-warning-fg">
                Student đang ở Group khác sẽ được chuyển; Task chưa xong ở lại với Leader của Group
                cũ.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Huỷ
            </Button>
            <Button
              type="submit"
              disabled={busy || picked.length === 0 || (!group && !name.trim())}
            >
              {busy ? 'Đang lưu…' : group ? 'Thêm vào Group' : 'Tạo Group'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

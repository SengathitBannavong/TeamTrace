import { useState } from 'react';
import { toast } from 'sonner';
import { AiNotice } from '@/components/AiNotice';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { FlagBadge } from '@/components/FlagBadge';
import { IndicatorBar } from '@/components/IndicatorBar';
import { StatCard } from '@/components/StatCard';
import { SyncStatus } from '@/components/SyncStatus';
import { TaskCard } from '@/components/TaskCard';
import { TaskStatusBadge } from '@/components/TaskStatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Toaster } from '@/components/ui/sonner';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-[22px] font-semibold">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

const row = 'flex flex-wrap items-center gap-2';

export function UiKitPage() {
  const [confirm, setConfirm] = useState<'normal' | 'danger' | null>(null);
  return (
    <div className="space-y-8">
      <Toaster />
      <h1 className="text-3xl font-bold">UI kit</h1>

      <Section title="Button">
        <div className={row}>
          <Button>Tạo Task</Button>
          <Button variant="outline">Huỷ</Button>
          <Button variant="secondary">Phân tích lại</Button>
          <Button variant="destructive">Xác nhận cờ</Button>
          <Button variant="link">Xem chi tiết</Button>
          <Button variant="disabled" disabled>
            Đã khoá
          </Button>
        </div>
      </Section>

      <Section title="Badge">
        <div className={row}>
          <TaskStatusBadge status="TODO" />
          <TaskStatusBadge status="IN_PROGRESS" />
          <TaskStatusBadge status="IN_REVIEW" />
          <TaskStatusBadge status="DONE" />
        </div>
        <div className={row}>
          <FlagBadge state="open" />
          <FlagBadge state="awaiting" />
          <FlagBadge state="confirmed" />
          <FlagBadge state="rejected" />
        </div>
        <div className={row}>
          <span className="text-sm text-muted-foreground">Góc nhìn Student:</span>
          <FlagBadge state="open" viewer="student" />
          <FlagBadge state="confirmed" viewer="student" />
        </div>
        <div className={row}>
          <Badge>default</Badge>
          <Badge variant="secondary">secondary</Badge>
          <Badge variant="outline">outline</Badge>
        </div>
      </Section>

      <Section title="Input, Select, Textarea">
        <div className="grid max-w-md gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="jc">Join Code</Label>
            <Input id="jc" defaultValue="TKXD-7Q4M" className="font-mono" />
          </div>
          <div className="grid gap-1.5">
            <Label>Complexity Points</Label>
            <Select defaultValue="3">
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 5, 8].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="due">Hạn chót</Label>
            <Input id="due" defaultValue="31/12/2026" aria-invalid />
            <p className="text-xs text-danger-fg">
              Hạn chót nằm ngoài thời gian Project (kết thúc 20/12/2026). Chọn ngày trước 20/12.
            </p>
          </div>
          <Textarea placeholder="Mô tả" />
        </div>
      </Section>

      <Section title="TaskCard">
        <div className="grid max-w-3xl gap-3 sm:grid-cols-3">
          <TaskCard
            code="T-31"
            points={3}
            title="Viết test case cho luồng Peer Review"
            assignee="Phạm Gia Bảo"
            dueDate="2026-12-05"
          />
          <TaskCard
            code="T-24"
            points={3}
            title="Thiết kế ERD cho module Peer Review"
            assignee="Nguyễn Minh An"
            dueDate="2026-12-02"
            action={
              <Button size="sm" className="w-full">
                Gửi duyệt
              </Button>
            }
          />
          <TaskCard
            code="T-26"
            points={5}
            title="API đồng bộ GitHub (incremental)"
            assignee="Trần Thu Hà"
            dueDate="2026-11-25"
            overdue
          />
        </div>
      </Section>

      <Section title="IndicatorBar">
        <div className="max-w-lg">
          <IndicatorBar label="I1 · Points Done" value={0.42} k={0.5} />
          <IndicatorBar label="I2 · Đúng hạn" value={0.96} k={0.5} />
          <IndicatorBar
            label="I3 · Ngày commit"
            value={1.24}
            k={0.5}
            onClick={() => toast('Mở danh sách commit nguồn')}
          />
          <IndicatorBar label="I4 · Vượt thang" value={3.1} k={0.5} />
        </div>
      </Section>

      <Section title="StatCard, SyncStatus">
        <div className="grid max-w-xl grid-cols-2 gap-3">
          <StatCard label="Cờ đang mở" value={4} hint="+1 từ lần phân tích trước" highlight />
          <StatCard label="Group" value={12} hint="58 Student" />
        </div>
        <div className="max-w-xl space-y-2">
          <SyncStatus status="ok" syncedAt="2026-11-26" analyzedAt="2026-11-26" />
          <SyncStatus status="error" dataUntil="2026-11-24" />
        </div>
      </Section>

      <Section title="AiNotice">
        <AiNotice />
      </Section>

      <Section title="ConfirmDialog, Sheet, Toast">
        <div className={row}>
          <Button variant="outline" onClick={() => setConfirm('normal')}>
            Dialog thường
          </Button>
          <Button variant="destructive" onClick={() => setConfirm('danger')}>
            Dialog xác nhận cờ
          </Button>
          <Sheet>
            <SheetTrigger asChild>
              <Button variant="secondary">Mở Sheet</Button>
            </SheetTrigger>
            <SheetContent>
              <SheetHeader>
                <SheetTitle>Chi tiết Task</SheetTitle>
                <SheetDescription>Sheet bên phải (SCR-10).</SheetDescription>
              </SheetHeader>
            </SheetContent>
          </Sheet>
          <Button
            variant="outline"
            onClick={() => toast.success('Đã gửi Task T-24 để Group Leader xác nhận.')}
          >
            Toast
          </Button>
        </div>
        <ConfirmDialog
          open={confirm === 'normal'}
          onOpenChange={() => setConfirm(null)}
          title="Gửi Task để duyệt?"
          description="Group Leader sẽ nhận thông báo."
          onConfirm={() => toast.success('Đã gửi')}
        />
        <ConfirmDialog
          open={confirm === 'danger'}
          onOpenChange={() => setConfirm(null)}
          title="Xác nhận Free-rider cho Lê Đức Huy?"
          description="Student sẽ được ghi nhận là Free-rider trong Nhóm 07 và nhận thông báo. Có thể mở lại cờ sau."
          confirmLabel="Xác nhận"
          destructive
          onConfirm={() => toast.error('Đã xác nhận cờ')}
        />
      </Section>

      <Section title="EmptyState, Alert">
        <EmptyState
          title="Chưa có Task nào"
          description="Group Leader tạo Task đầu tiên để bắt đầu ghi nhận đóng góp."
          action={<Button size="sm">Tạo Task</Button>}
        />
        <Alert>
          <AlertTitle>Thông tin</AlertTitle>
          <AlertDescription>Alert mặc định.</AlertDescription>
        </Alert>
        <Alert variant="destructive">
          <AlertTitle>Lỗi</AlertTitle>
          <AlertDescription>Không lưu được. Kiểm tra kết nối rồi thử lại.</AlertDescription>
        </Alert>
      </Section>

      <Section title="Card, Tabs, Table">
        <Card className="max-w-sm">
          <CardHeader>
            <CardTitle>Card</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">Nội dung thẻ.</CardContent>
        </Card>
        <Tabs defaultValue="all" className="max-w-md">
          <TabsList>
            <TabsTrigger value="all">Tất cả</TabsTrigger>
            <TabsTrigger value="mine">Của tôi</TabsTrigger>
            <TabsTrigger value="review">Chờ tôi xác nhận · 2</TabsTrigger>
          </TabsList>
          <TabsContent value="all">Tất cả Task</TabsContent>
          <TabsContent value="mine">Task của tôi</TabsContent>
          <TabsContent value="review">Task chờ xác nhận</TabsContent>
        </Tabs>
        <Table className="max-w-xl">
          <TableHeader>
            <TableRow>
              <TableHead>Group</TableHead>
              <TableHead>Thành viên</TableHead>
              <TableHead>Task Done</TableHead>
              <TableHead>Cờ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>Nhóm 05</TableCell>
              <TableCell>4</TableCell>
              <TableCell>14/20</TableCell>
              <TableCell>
                <FlagBadge state="open" />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell>Nhóm 12</TableCell>
              <TableCell>5</TableCell>
              <TableCell>20/24</TableCell>
              <TableCell />
            </TableRow>
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}

import { Link } from 'react-router';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <EmptyState
      title="Không tìm thấy trang"
      description="Đường dẫn này không tồn tại hoặc trang chưa được xây dựng."
      action={
        <Button asChild>
          <Link to="/">Về trang chủ</Link>
        </Button>
      }
    />
  );
}

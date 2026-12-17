export type TaskComment = {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  content: string;
  links: string[];
  createdAt: Date;
};

export function isSafeTaskCommentLink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

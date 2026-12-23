import { MoreHorizontal } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { cn } from 'cn';

export type MenuAction = { label: string; onSelect: () => void; destructive?: boolean };

type ActionMenuProps = { label: string; actions: MenuAction[]; disabled?: boolean };

export function ActionMenu({ label, actions, disabled }: ActionMenuProps) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button variant="ghost" size="icon-sm" disabled={disabled} aria-label={label}>
          <MoreHorizontal />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-44 rounded-md border bg-card p-1 text-sm shadow-md"
        >
          {actions.map((action) => (
            <DropdownMenu.Item
              key={action.label}
              className={cn(
                'cursor-pointer rounded-sm px-3 py-2 outline-none data-highlighted:bg-accent',
                action.destructive && 'text-destructive',
              )}
              onSelect={action.onSelect}
            >
              {action.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

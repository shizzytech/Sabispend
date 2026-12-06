'use client';

import { useRouter } from 'next/navigation';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';

export type GroupOption = {
  id: string;
  name: string;
  memberCount: number;
};

/**
 * Dropdown allowing an admin to switch which contribution group they are
 * generating invites for on the Add Members page.
 */
export function GroupInviteSelector({
  groups,
  currentGroupId,
}: {
  groups: GroupOption[];
  currentGroupId: string;
}) {
  const router = useRouter();
  const selectedGroup = groups.find((g) => g.id === currentGroupId);

  const handleGroupChange = (groupId: string) => {
    if (groupId && groupId !== currentGroupId) {
      router.push(`/groups/${groupId}/add-members`);
    }
  };

  return (
    <Card className="mb-6">
      <CardContent className="pt-6 space-y-2">
        <Label htmlFor="contribution-group-select">Contribution Group</Label>
        <Select value={currentGroupId} onValueChange={handleGroupChange}>
          <SelectTrigger id="contribution-group-select" className="w-full">
            <SelectValue placeholder="Choose a contribution group" />
          </SelectTrigger>
          <SelectContent>
            {groups.map((group) => (
              <SelectItem key={group.id} value={group.id}>
                {group.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {selectedGroup && (
          <p className="text-xs text-muted-foreground">
            {selectedGroup.memberCount}{' '}
            {selectedGroup.memberCount === 1 ? 'member' : 'members'}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

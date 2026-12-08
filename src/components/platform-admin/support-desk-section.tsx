'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { createSupportTicketAction } from '@/app/platform-admin/actions';
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import {
  SUPPORT_CATEGORY_GROUPS,
  SUPPORT_STATUS_FLOW,
  formatTicketCategoryLabel,
  formatTicketStatusLabel,
  normalizeTicketStatus,
  type SupportCategoryId,
} from '@/lib/platform-admin/support-taxonomy';
import { Headphones, Loader2, Paperclip, Search } from 'lucide-react';

interface SupportDeskSectionProps {
  snapshot: PlatformControlCentreSnapshot;
  initialQuery?: string;
  initialFilter?: string;
}

export function SupportDeskSection({
  snapshot,
  initialQuery = '',
  initialFilter = 'all',
}: SupportDeskSectionProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [query, setQuery] = React.useState(initialQuery);
  const [statusFilter, setStatusFilter] = React.useState(initialFilter);
  const [categoryFilter, setCategoryFilter] = React.useState<string>('all');

  // Create Ticket Form State
  const [category, setCategory] = React.useState<SupportCategoryId>('account');
  const [subcategory, setSubcategory] = React.useState<string>(
    SUPPORT_CATEGORY_GROUPS[0].subcategories[0]
  );
  const [priority, setPriority] = React.useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [memberId, setMemberId] = React.useState<string>('none');
  const [groupId, setGroupId] = React.useState<string>('none');
  const [subject, setSubject] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [attachmentUrl, setAttachmentUrl] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  React.useEffect(() => {
    setStatusFilter(initialFilter);
  }, [initialFilter]);

  const currentSubcategories =
    SUPPORT_CATEGORY_GROUPS.find((c) => c.id === category)?.subcategories || [];

  const handleCategoryChange = (nextCategory: SupportCategoryId) => {
    setCategory(nextCategory);
    const firstSub =
      SUPPORT_CATEGORY_GROUPS.find((c) => c.id === nextCategory)?.subcategories[0] || '';
    setSubcategory(firstSub);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    const res = await createSupportTicketAction({
      subject,
      category,
      subcategory,
      priority,
      description,
      userId: memberId !== 'none' ? memberId : undefined,
      groupId: groupId !== 'none' ? groupId : undefined,
      attachments: attachmentUrl.trim()
        ? [{ name: 'Attachment Evidence', url: attachmentUrl.trim() }]
        : [],
    });
    setCreating(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not create ticket', description: res.error });
      return;
    }

    toast({ title: `Ticket ${res.ticketNumber} created` });
    setSubject('');
    setDescription('');
    setAttachmentUrl('');
    setMemberId('none');
    setGroupId('none');
    router.refresh();
  };

  const q = query.trim().toLowerCase();
  const filteredTickets = snapshot.supportTickets.items.filter((t) => {
    const normStatus = normalizeTicketStatus(t.status);
    if (statusFilter !== 'all' && normStatus !== statusFilter) return false;
    if (categoryFilter !== 'all') {
      const catLower = (t.category || '').toLowerCase();
      if (categoryFilter === 'account' && !['account', 'account_recovery'].includes(catLower))
        return false;
      if (categoryFilter === 'groups' && !['groups', 'invite_problem'].includes(catLower))
        return false;
      if (
        categoryFilter === 'contributions' &&
        !['contributions', 'contribution_dispute'].includes(catLower)
      )
        return false;
      if (categoryFilter === 'payouts' && !['payouts', 'payout_issue'].includes(catLower))
        return false;
      if (categoryFilter === 'technical' && catLower !== 'technical') return false;
    }

    if (!q) return true;
    return (
      t.ticket_number.toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q) ||
      (t.memberName || '').toLowerCase().includes(q) ||
      (t.groupName || '').toLowerCase().includes(q) ||
      (t.subcategory || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-2xl font-bold flex items-center gap-2">
            <Headphones className="h-6 w-6 text-primary" />
            Support Desk
          </h1>
          <p className="text-sm text-muted-foreground">
            Centralized customer support workflow with predefined categories, lifecycle tracking, internal-only investigation notes, and member responses.
          </p>
        </div>
        <div className="relative w-64">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ticket #, member, or subject..."
            className="pl-8 h-9"
          />
        </div>
      </div>

      {/* Status + Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={statusFilter === 'all' ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => setStatusFilter('all')}
          >
            All ({snapshot.supportTickets.items.length})
          </Button>
          {SUPPORT_STATUS_FLOW.map((st) => (
            <Button
              key={st.id}
              type="button"
              size="sm"
              variant={statusFilter === st.id ? 'default' : 'outline'}
              className="h-7 text-xs"
              onClick={() => setStatusFilter(st.id)}
            >
              {st.label}
            </Button>
          ))}
        </div>

        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-44 h-8 text-xs">
            <SelectValue placeholder="All Categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {SUPPORT_CATEGORY_GROUPS.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* New Support Ticket Intake Form */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Log Support Ticket</CardTitle>
            <CardDescription className="text-xs">
              Assign a predefined issue category and link the affected member or group.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateTicket} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Category</Label>
                  <Select
                    value={category}
                    onValueChange={(v) => handleCategoryChange(v as SupportCategoryId)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORT_CATEGORY_GROUPS.map((cat) => (
                        <SelectItem key={cat.id} value={cat.id}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Priority</Label>
                  <Select
                    value={priority}
                    onValueChange={(v) => setPriority(v as typeof priority)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low">Low</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="high">High</SelectItem>
                      <SelectItem value="urgent">Urgent</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">Issue Type</Label>
                <Select value={subcategory} onValueChange={setSubcategory}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {currentSubcategories.map((sub) => (
                      <SelectItem key={sub} value={sub}>
                        {sub}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs">Member (Optional)</Label>
                  <Select value={memberId} onValueChange={setMemberId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select member" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Unlinked / General</SelectItem>
                      {snapshot.users.slice(0, 80).map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.display_name || 'Unnamed'} ({u.auth_id ? 'Reg' : 'Guest'})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Group (Optional)</Label>
                  <Select value={groupId} onValueChange={setGroupId}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select group" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {snapshot.groups.slice(0, 80).map((g) => (
                        <SelectItem key={g.id} value={g.id}>
                          {g.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sd-subject" className="text-xs">
                  Subject
                </Label>
                <Input
                  id="sd-subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Short summary of member's issue..."
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sd-desc" className="text-xs">
                  Description
                </Label>
                <Textarea
                  id="sd-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Detailed report, payment ref, or steps to reproduce..."
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sd-attach" className="text-xs flex items-center gap-1">
                  <Paperclip className="h-3 w-3" />
                  Attachment Link / Evidence URL (Optional)
                </Label>
                <Input
                  id="sd-attach"
                  value={attachmentUrl}
                  onChange={(e) => setAttachmentUrl(e.target.value)}
                  placeholder="https://... or receipt reference"
                />
              </div>

              <Button type="submit" className="w-full" disabled={creating}>
                {creating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Create Support Ticket
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* A. Support Ticket Dashboard Table */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">
              Support Ticket Dashboard ({filteredTickets.length})
            </CardTitle>
            <CardDescription className="text-xs">
              Click any ticket to manage workflow status, add internal notes, or post member-visible responses.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ticket</TableHead>
                  <TableHead>Member</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Priority</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Manage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTickets.map((t) => {
                  const statusLabel = formatTicketStatusLabel(t.status);
                  const normStatus = normalizeTicketStatus(t.status);
                  return (
                    <TableRow key={t.id}>
                      <TableCell>
                        <Link
                          href={`/platform-admin/support/${t.id}`}
                          className="font-mono text-xs font-semibold text-primary hover:underline block"
                        >
                          {t.ticket_number}
                        </Link>
                        <p className="text-xs font-medium line-clamp-1">{t.subject}</p>
                        {t.assigned_admin_email && (
                          <p className="text-[10px] text-muted-foreground">
                            Assigned: {t.assigned_admin_email}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {t.user_id && t.memberName ? (
                          <Link
                            href={`/platform-admin/users/${t.user_id}`}
                            className="hover:underline font-medium"
                          >
                            {t.memberName}
                          </Link>
                        ) : (
                          <span className="text-muted-foreground">General</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">
                        {formatTicketCategoryLabel(t.category, t.subcategory)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            t.priority === 'urgent' || t.priority === 'high'
                              ? 'destructive'
                              : 'outline'
                          }
                          className="text-[10px] capitalize"
                        >
                          {t.priority}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            normStatus === 'resolved' || normStatus === 'closed'
                              ? 'secondary'
                              : normStatus === 'investigating'
                              ? 'outline'
                              : 'default'
                          }
                          className="text-[10px]"
                        >
                          {statusLabel}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link href={`/platform-admin/support/${t.id}`}>Open</Link>
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filteredTickets.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="text-center py-8 text-xs text-muted-foreground">
                      No support tickets match the selected filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

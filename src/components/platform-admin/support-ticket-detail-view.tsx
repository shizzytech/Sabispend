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
import { useToast } from '@/hooks/use-toast';
import {
  addSupportTicketMessageAction,
  updateSupportTicketStatusAction,
} from '@/app/platform-admin/actions';
import type { SupportDeskTicketDetail } from '@/lib/platform-admin/support-desk';
import { formatAdminDateTime } from '@/lib/platform-admin/format';
import {
  SUPPORT_STATUS_FLOW,
  formatTicketCategoryLabel,
  formatTicketStatusLabel,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from '@/lib/platform-admin/support-taxonomy';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  MessageSquare,
  Paperclip,
  Send,
  UserCheck,
} from 'lucide-react';

interface SupportTicketDetailViewProps {
  ticket: SupportDeskTicketDetail;
  currentAdminEmail: string;
}

export function SupportTicketDetailView({
  ticket,
  currentAdminEmail,
}: SupportTicketDetailViewProps) {
  const router = useRouter();
  const { toast } = useToast();

  // Ticket Controls
  const [status, setStatus] = React.useState<SupportTicketStatus>(ticket.status);
  const [priority, setPriority] = React.useState<SupportTicketPriority>(ticket.priority);
  const [assignedAdmin, setAssignedAdmin] = React.useState(
    ticket.assignedAdminEmail || 'unassigned'
  );
  const [resolutionSummary, setResolutionSummary] = React.useState(
    ticket.resolutionSummary || ''
  );
  const [savingMeta, setSavingMeta] = React.useState(false);

  // Messages / Internal Notes Composer
  const [visibility, setVisibility] = React.useState<'internal' | 'member_visible'>('internal');
  const [messageText, setMessageText] = React.useState('');
  const [attachUrl, setAttachUrl] = React.useState('');
  const [postingMsg, setPostingMsg] = React.useState(false);
  const [timelineFilter, setTimelineFilter] = React.useState<'all' | 'internal' | 'member_visible'>(
    'all'
  );

  const handleSaveControls = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMeta(true);
    const res = await updateSupportTicketStatusAction(ticket.id, status, resolutionSummary, {
      priority,
      assignedAdminEmail: assignedAdmin === 'unassigned' ? null : assignedAdmin,
    });
    setSavingMeta(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Update failed', description: res.error });
      return;
    }

    toast({ title: `Ticket ${ticket.ticketNumber} updated (${formatTicketStatusLabel(status)})` });
    router.refresh();
  };

  const handlePostMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostingMsg(true);
    const res = await addSupportTicketMessageAction({
      ticketId: ticket.id,
      visibility,
      message: messageText,
      attachmentUrl: attachUrl,
    });
    setPostingMsg(false);

    if (res?.error) {
      toast({ variant: 'destructive', title: 'Could not add entry', description: res.error });
      return;
    }

    toast({
      title:
        visibility === 'internal'
          ? 'Internal note saved (hidden from member)'
          : 'Member-visible response posted',
    });
    setMessageText('');
    setAttachUrl('');
    router.refresh();
  };

  const visibleMessages = ticket.messages.filter((m) => {
    if (timelineFilter === 'all') return true;
    return m.visibility === timelineFilter;
  });

  const adminChoices = Array.from(
    new Set([
      currentAdminEmail,
      ...(ticket.assignedAdminEmail ? [ticket.assignedAdminEmail] : []),
      ...ticket.availableAdmins.map((a) => a.email),
    ])
  ).filter(Boolean);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="link" className="p-0 h-auto text-muted-foreground">
          <Link href="/platform-admin?section=support">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Back to Support Desk
          </Link>
        </Button>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>Created {formatAdminDateTime(ticket.createdAt)}</span>
          <span>•</span>
          <span>Updated {formatAdminDateTime(ticket.updatedAt)}</span>
        </div>
      </div>

      {/* Ticket Header Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono">
                  {ticket.ticketNumber}
                </Badge>
                <Badge variant="secondary">
                  {formatTicketCategoryLabel(ticket.category, ticket.subcategory)}
                </Badge>
                <Badge
                  variant={
                    ticket.priority === 'urgent' || ticket.priority === 'high'
                      ? 'destructive'
                      : 'outline'
                  }
                  className="capitalize"
                >
                  {ticket.priority} priority
                </Badge>
                <Badge>{formatTicketStatusLabel(ticket.status)}</Badge>
              </div>
              <CardTitle className="font-headline text-2xl">{ticket.subject}</CardTitle>
              {ticket.description && (
                <CardDescription className="text-sm text-foreground/80 whitespace-pre-wrap pt-1">
                  {ticket.description}
                </CardDescription>
              )}
            </div>
          </div>
        </CardHeader>
        {ticket.resolutionSummary && (
          <CardContent className="border-t pt-4">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 text-xs space-y-1">
              <p className="font-semibold text-emerald-900 dark:text-emerald-200">
                Resolution Summary
              </p>
              <p className="text-emerald-800 dark:text-emerald-300">{ticket.resolutionSummary}</p>
            </div>
          </CardContent>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Communications: Internal Notes vs Member-Visible Responses */}
        <div className="lg:col-span-2 space-y-6">
          {!ticket.messagesTableReady && (
            <Card className="border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20">
              <CardContent className="p-4 text-xs">
                Run <code>supabase/migrations/20261208_platform_control_centre.sql</code> to enable <code>support_ticket_messages</code> for persisted internal investigation notes and member-visible responses.
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-primary" />
                  Case Timeline &amp; Notes ({ticket.messages.length})
                </CardTitle>
                <CardDescription className="text-xs">
                  Internal notes stay strictly hidden from the member.
                </CardDescription>
              </div>

              <div className="flex gap-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'internal', label: 'Internal Only' },
                  { id: 'member_visible', label: 'Member-Visible' },
                ].map((tab) => (
                  <Button
                    key={tab.id}
                    type="button"
                    size="sm"
                    variant={timelineFilter === tab.id ? 'default' : 'outline'}
                    className="h-7 text-xs"
                    onClick={() => setTimelineFilter(tab.id as typeof timelineFilter)}
                  >
                    {tab.label}
                  </Button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              {visibleMessages.length > 0 ? (
                <div className="space-y-3">
                  {visibleMessages.map((msg) => {
                    const isInternal = msg.visibility === 'internal';
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-lg border p-3.5 space-y-2 ${
                          isInternal
                            ? 'border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20'
                            : 'border-emerald-500/30 bg-emerald-50/30 dark:bg-emerald-950/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold">
                              {msg.authorName || msg.authorEmail || 'Support Admin'}
                            </span>
                            {isInternal ? (
                              <Badge
                                variant="outline"
                                className="border-amber-600/50 text-amber-800 dark:text-amber-300 text-[10px] gap-1"
                              >
                                <EyeOff className="h-3 w-3" />
                                Internal Note (Hidden from Member)
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-emerald-600/50 text-emerald-800 dark:text-emerald-300 text-[10px] gap-1"
                              >
                                <Eye className="h-3 w-3" />
                                Member-Visible Response
                              </Badge>
                            )}
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            {formatAdminDateTime(msg.createdAt)}
                          </span>
                        </div>
                        <p className="text-sm whitespace-pre-wrap">{msg.message}</p>
                        {msg.attachmentUrls.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {msg.attachmentUrls.map((att, idx) => (
                              <span
                                key={idx}
                                className="inline-flex items-center gap-1 rounded border bg-background px-2 py-0.5 text-xs font-mono"
                              >
                                <Paperclip className="h-3 w-3" />
                                {att.url}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground py-4 text-center border border-dashed rounded-lg">
                  No messages or internal investigation notes added yet.
                </p>
              )}

              {/* Add Internal Note or Member Response */}
              <form onSubmit={handlePostMessage} className="border-t pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">Add Entry</Label>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={visibility === 'internal' ? 'default' : 'outline'}
                      className="h-7 text-xs gap-1"
                      onClick={() => setVisibility('internal')}
                    >
                      <Lock className="h-3 w-3" />
                      Internal Note
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={visibility === 'member_visible' ? 'default' : 'outline'}
                      className="h-7 text-xs gap-1"
                      onClick={() => setVisibility('member_visible')}
                    >
                      <Eye className="h-3 w-3" />
                      Member-Visible Response
                    </Button>
                  </div>
                </div>

                <Textarea
                  rows={3}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder={
                    visibility === 'internal'
                      ? 'Internal investigation note (never exposed to member)...'
                      : 'Official response visible to the member...'
                  }
                  required
                />

                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={attachUrl}
                    onChange={(e) => setAttachUrl(e.target.value)}
                    placeholder="Optional attachment URL or reference..."
                    className="h-9 text-xs flex-1"
                  />
                  <Button type="submit" size="sm" disabled={postingMsg}>
                    {postingMsg ? (
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {visibility === 'internal' ? 'Save Internal Note' : 'Post Response'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar: Lifecycle Controls, Member & Group Details, Attachments */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Ticket Management</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveControls} className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Workflow Status</Label>
                  <Select
                    value={status}
                    onValueChange={(v) => setStatus(v as SupportTicketStatus)}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORT_STATUS_FLOW.map((st) => (
                        <SelectItem key={st.id} value={st.id}>
                          {st.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Priority</Label>
                  <Select
                    value={priority}
                    onValueChange={(v) => setPriority(v as SupportTicketPriority)}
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

                <div className="space-y-1.5">
                  <Label className="text-xs">Assigned Support Admin</Label>
                  <Select value={assignedAdmin} onValueChange={setAssignedAdmin}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="unassigned">Unassigned</SelectItem>
                      {adminChoices.map((email) => (
                        <SelectItem key={email} value={email}>
                          {email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="td-resolution" className="text-xs">
                    Resolution Summary
                  </Label>
                  <Textarea
                    id="td-resolution"
                    rows={3}
                    value={resolutionSummary}
                    onChange={(e) => setResolutionSummary(e.target.value)}
                    placeholder="Document verified root cause and resolution..."
                  />
                </div>

                <Button type="submit" className="w-full" disabled={savingMeta}>
                  {savingMeta && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Ticket Details
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-primary" />
                Linked Member &amp; Group
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {ticket.member ? (
                <div className="rounded border p-2.5 space-y-1">
                  <p className="text-muted-foreground">Member</p>
                  <Link
                    href={`/platform-admin/users/${ticket.member.id}`}
                    className="font-semibold text-sm text-primary hover:underline block"
                  >
                    {ticket.member.displayName}
                  </Link>
                  <p className="font-mono text-muted-foreground">
                    {ticket.member.maskedPhone || 'No phone'} • {ticket.member.accountType}
                  </p>
                </div>
              ) : (
                <p className="text-muted-foreground">No member record linked.</p>
              )}

              {ticket.group && (
                <div className="rounded border p-2.5 space-y-1">
                  <p className="text-muted-foreground">Group</p>
                  <Link
                    href={`/platform-admin/groups/${ticket.group.id}`}
                    className="font-semibold text-sm text-primary hover:underline block"
                  >
                    {ticket.group.name}
                  </Link>
                  <p className="text-muted-foreground">{ticket.group.groupKind}</p>
                </div>
              )}

              <div className="space-y-1 pt-1">
                <p className="font-semibold">Ticket Attachments ({ticket.attachments.length})</p>
                {ticket.attachments.length > 0 ? (
                  <ul className="space-y-1">
                    {ticket.attachments.map((att, idx) => (
                      <li key={idx} className="rounded bg-muted p-2 font-mono text-[11px] break-all">
                        {att.name}: {att.url}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground">No initial attachments.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

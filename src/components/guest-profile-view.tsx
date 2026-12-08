'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { leaveGroupSafely } from '@/app/actions';
import { UpgradeNudge } from '@/components/upgrade-nudge';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  ExternalLink,
  History,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Phone,
  PlusCircle,
  Receipt,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';

export interface GuestJoinedGroupItem {
  id: string;
  name: string;
  groupKind: string;
  memberCount: number;
  role: string;
  joinedAt: string | null;
  hasBlockingObligation: boolean;
}

interface GuestProfileViewProps {
  user: {
    id: string;
    displayName: string;
    phoneNumber: string | null;
    avatarUrl: string | null;
  };
  joinedGroups: GuestJoinedGroupItem[];
  hasRecoveryKey: boolean;
  recoveryTokenPrefix: string | null;
  activeSessionCount: number;
}

function getInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'G';
}

function formatGroupKindLabel(kind: string) {
  if (kind === 'rotational') return 'Rotational Ajo';
  if (kind === 'accumulated_savings') return 'Accumulated Savings';
  return 'Shared Expenses';
}

const LOCKED_VALUABLE_FEATURES = [
  {
    title: 'Create & Own Groups',
    description: 'Start new Rotational Ajo, Accumulated Savings, or Shared Expense groups.',
    icon: PlusCircle,
  },
  {
    title: 'Invite & Manage Members',
    description: 'Send WhatsApp invites, manage join links, and configure group rules.',
    icon: UserPlus,
  },
  {
    title: 'Add Expenses & Upload Proofs',
    description: 'Create new shared group bills and attach receipt proofs for payments.',
    icon: Receipt,
  },
  {
    title: 'Full Transaction History',
    description: 'View your complete cross-group activity and detailed payment history.',
    icon: History,
  },
  {
    title: 'Profile Editing & Privacy Controls',
    description: 'Update phone verification, notification alerts, and contribution history consent.',
    icon: Bell,
  },
];

export function GuestProfileView({
  user,
  joinedGroups: initialGroups,
  hasRecoveryKey,
  recoveryTokenPrefix,
  activeSessionCount,
}: GuestProfileViewProps) {
  const { toast } = useToast();
  const router = useRouter();
  const [groups, setGroups] = React.useState<GuestJoinedGroupItem[]>(initialGroups);
  const [leavingGroupId, setLeavingGroupId] = React.useState<string | null>(null);
  const [nudgeFeature, setNudgeFeature] = React.useState<string | null>(null);

  const handleLeaveGroup = async (groupId: string, groupName: string) => {
    setLeavingGroupId(groupId);
    const res = await leaveGroupSafely(groupId);
    setLeavingGroupId(null);

    if (res?.error) {
      toast({
        variant: 'destructive',
        title: 'Cannot leave group',
        description: res.error,
      });
      return;
    }

    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    toast({
      title: `Left "${groupName}"`,
      description: 'You are no longer a member of this group.',
    });
    router.refresh();
  };

  return (
    <div className="space-y-8">
      {/* Guest Identity Summary Card */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4">
            <Avatar className="h-14 w-14 border">
              <AvatarImage src={user.avatarUrl || undefined} alt={user.displayName} />
              <AvatarFallback className="text-lg font-semibold">
                {getInitials(user.displayName)}
              </AvatarFallback>
            </Avatar>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-xl">{user.displayName}</CardTitle>
                <Badge variant="secondary">Guest Member</Badge>
              </div>
              <CardDescription className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="h-3.5 w-3.5" />
                  {user.phoneNumber || 'WhatsApp number not added'}
                </span>
                <span>•</span>
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" />
                  {hasRecoveryKey
                    ? `Recovery key active (${recoveryTokenPrefix || 'saved'}...)`
                    : 'No recovery key yet'}
                </span>
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/login">
                Complete Account Setup
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="border-t pt-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg bg-muted/40 p-3.5 text-xs sm:text-sm">
            <div className="flex items-start gap-2.5 text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-primary flex-shrink-0 mt-0.5" />
              <span>
                You joined SabiSpend via an invite with <strong>{activeSessionCount}</strong> active guest{' '}
                {activeSessionCount === 1 ? 'session' : 'sessions'}. You can view your joined groups and leave whenever eligible, or set up a full account to unlock all features.
              </span>
            </div>
            <Button asChild variant="outline" size="sm" className="flex-shrink-0">
              <Link href="/dashboard?continue_as_guest=true">
                Manage Recovery Key
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Groups Joined + Leave Action */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              Groups You Joined ({groups.length})
            </CardTitle>
            <CardDescription>
              View the groups you belong to as a guest member, or leave a group when you have no unresolved obligations.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {groups.length > 0 ? (
            <ul className="space-y-3">
              {groups.map((group) => (
                <li
                  key={group.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border p-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold truncate">{group.name}</p>
                      <Badge variant="outline" className="text-xs">
                        {formatGroupKindLabel(group.groupKind)}
                      </Badge>
                      {group.role === 'owner' && (
                        <Badge variant="secondary" className="text-xs">
                          Admin
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                      {group.joinedAt
                        ? ` • Joined ${new Date(group.joinedAt).toLocaleDateString()}`
                        : ''}
                    </p>
                    {group.hasBlockingObligation && (
                      <p className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1 pt-0.5">
                        <AlertTriangle className="h-3.5 w-3.5 flex-shrink-0" />
                        Active rotational obligation or unresolved default in this group.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/groups/${group.id}`}>
                        View Group
                        <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                      </Link>
                    </Button>

                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="destructive"
                          size="sm"
                          disabled={leavingGroupId === group.id}
                        >
                          {leavingGroupId === group.id ? (
                            <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <LogOut className="mr-1.5 h-3.5 w-3.5" />
                          )}
                          Leave
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>
                            Leave &ldquo;{group.name}&rdquo;?
                          </AlertDialogTitle>
                          <AlertDialogDescription>
                            This will remove your membership from this group. Groups with unpaid rotational cycle obligations or unresolved defaults cannot be left until settled, and existing shared expense shares remain recorded.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleLeaveGroup(group.id, group.name)}
                          >
                            Yes, Leave Group
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border-2 border-dashed py-10 px-4 text-center space-y-3">
              <Users className="mx-auto h-10 w-10 text-muted-foreground" />
              <div className="space-y-1">
                <h3 className="font-semibold">You have not joined any groups</h3>
                <p className="text-sm text-muted-foreground max-w-md mx-auto">
                  Join a group using a friend&apos;s invite link, or complete full account setup to create and manage your own groups.
                </p>
              </div>
              <Button asChild size="sm">
                <Link href="/login">Complete Account Setup</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Features Requiring Full Account Setup */}
      <Card className="border-primary/20 bg-muted/20">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Lock className="h-5 w-5 text-primary" />
                Unlock Full SabiSpend Features
              </CardTitle>
              <CardDescription className="mt-1">
                Guest accounts let you view your joined groups and leave safely. Complete full account setup to interact with these features:
              </CardDescription>
            </div>
            <Button asChild>
              <Link href="/login">Set Up Full Account</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            {LOCKED_VALUABLE_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <button
                  key={feature.title}
                  type="button"
                  onClick={() => setNudgeFeature(feature.title)}
                  className="flex items-start gap-3 rounded-lg border bg-background p-3.5 text-left transition-colors hover:border-primary/40 hover:bg-muted/30"
                >
                  <div className="mt-0.5 rounded-md bg-primary/10 p-2 text-primary flex-shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium">{feature.title}</p>
                      <Badge variant="outline" className="text-[10px] gap-1 flex-shrink-0">
                        <Lock className="h-2.5 w-2.5" />
                        Full Account
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">{feature.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <UpgradeNudge
        open={Boolean(nudgeFeature)}
        onOpenChange={(open) => {
          if (!open) setNudgeFeature(null);
        }}
        featureName={nudgeFeature || undefined}
      />
    </div>
  );
}

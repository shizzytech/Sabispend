'use client';

import * as React from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import type { PlatformControlCentreSnapshot } from '@/lib/platform-admin/data';
import type { PlatformAdminRole } from '@/lib/platform-admin/auth';
import { IdentityRecoverySection } from '@/components/platform-admin/identity-recovery-section';
import { DisputesDefaultsSection } from '@/components/platform-admin/disputes-defaults-section';
import { SupportDeskSection } from '@/components/platform-admin/support-desk-section';
import { InvitationsSection } from '@/components/platform-admin/invitations-section';
import { NotificationsSection } from '@/components/platform-admin/notifications-section';
import {
  Database,
  Loader2,
} from 'lucide-react';

export function MigrationNotice({ tableName }: { tableName: string }) {
  return (
    <Card className="border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20">
      <CardContent className="p-4 flex items-start gap-3 text-sm">
        <Database className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            Database table <code>{tableName}</code> is not created yet
          </p>
          <p className="text-xs text-amber-800 dark:text-amber-300">
            Run <code>supabase/migrations/20261208_platform_control_centre.sql</code> in Supabase SQL Editor to enable full read/write operations for this module.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

export function ConfirmReasonActionButton({
  triggerLabel,
  title,
  description,
  actionLabel,
  variant = 'destructive',
  disabled,
  onConfirm,
}: {
  triggerLabel: string;
  title: string;
  description: string;
  actionLabel: string;
  variant?: 'destructive' | 'outline';
  disabled?: boolean;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size="sm" variant={variant} disabled={disabled}>
          {triggerLabel}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="space-y-2 py-2">
          <Label htmlFor="admin-action-reason" className="text-xs">
            Operational Audit Reason (Required)
          </Label>
          <Input
            id="admin-action-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Member confirmed request on support case..."
          />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => setReason('')}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy || reason.trim().length < 3}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              await onConfirm(reason);
              setBusy(false);
              setReason('');
            }}
          >
            {busy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {actionLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

interface TrustAndSupportSectionsProps {
  section: 'recovery' | 'invitations' | 'disputes' | 'support' | 'notifications';
  snapshot: PlatformControlCentreSnapshot;
  adminRole: PlatformAdminRole;
  initialQuery?: string;
  initialFilter?: string;
}

export function TrustAndSupportSections({
  section,
  snapshot,
  adminRole,
  initialQuery = '',
  initialFilter = 'all',
}: TrustAndSupportSectionsProps) {
  if (section === 'recovery') {
    return (
      <IdentityRecoverySection
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'invitations') {
    return (
      <InvitationsSection
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'disputes') {
    return (
      <DisputesDefaultsSection
        snapshot={snapshot}
        adminRole={adminRole}
        initialQuery={initialQuery}
        initialFilter={initialFilter}
      />
    );
  }

  if (section === 'support') {
    return (
      <>
        {!snapshot.supportTickets.tableReady && <MigrationNotice tableName="support_tickets" />}
        <SupportDeskSection
          snapshot={snapshot}
          initialQuery={initialQuery}
          initialFilter={initialFilter}
        />
      </>
    );
  }

  return (
    <NotificationsSection
      snapshot={snapshot}
      adminRole={adminRole}
      initialQuery={initialQuery}
      initialFilter={initialFilter}
    />
  );
}

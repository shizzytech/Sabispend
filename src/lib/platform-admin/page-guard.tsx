import type * as React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Clock, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import {
  getPlatformAdminSession,
  type PlatformAdminSession,
} from '@/lib/platform-admin/auth';
import {
  PLATFORM_ADMIN_ROLE_META,
  canAccessSection,
  type ControlCentreSection,
} from '@/lib/platform-admin/rbac';

function AdminBlockedScreen({
  title,
  description,
  detailTitle,
  detailBody,
  icon = 'shield',
}: {
  title: string;
  description: string;
  detailTitle: string;
  detailBody: string;
  icon?: 'shield' | 'mfa' | 'expired';
}) {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <Card className="max-w-lg w-full bg-slate-900 border-slate-800 text-slate-100">
        <CardHeader className="text-center items-center space-y-3">
          <div className="h-12 w-12 rounded-full bg-destructive/15 text-destructive flex items-center justify-center">
            {icon === 'mfa' ? (
              <KeyRound className="h-6 w-6" />
            ) : icon === 'expired' ? (
              <Clock className="h-6 w-6" />
            ) : (
              <ShieldAlert className="h-6 w-6" />
            )}
          </div>
          <CardTitle className="font-headline text-2xl">{title}</CardTitle>
          <CardDescription className="text-slate-400">{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-slate-300">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3.5 space-y-1.5 text-xs">
            <p className="font-medium text-slate-200 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-amber-400" />
              {detailTitle}
            </p>
            <p className="text-slate-400">{detailBody}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button
              asChild
              variant="outline"
              className="flex-1 border-slate-700 bg-slate-900 text-slate-100 hover:bg-slate-800"
            >
              <Link href="/platform-admin">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Control Centre Home
              </Link>
            </Button>
            <Button asChild className="flex-1">
              <Link href="/login">Sign In / Re-authenticate</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Enforces Supabase Auth authentication, session validity, MFA requirement,
 * and server-side RBAC section permissions before any Control Centre page loads data.
 */
export async function requirePlatformAdminPageAccess(
  requiredSection?: ControlCentreSection
): Promise<
  | { allowed: true; admin: PlatformAdminSession }
  | { allowed: false; fallback: React.ReactNode }
> {
  const session = await getPlatformAdminSession();

  if (session.status === 'unauthenticated') {
    redirect('/login');
  }

  if (session.status === 'session_expired') {
    return {
      allowed: false,
      fallback: (
        <AdminBlockedScreen
          icon="expired"
          title="Administrator Session Expired"
          description={`Signed in as ${session.email || 'Administrator'}`}
          detailTitle="Re-authentication Required"
          detailBody={session.reason}
        />
      ),
    };
  }

  if (session.status === 'mfa_required') {
    return {
      allowed: false,
      fallback: (
        <AdminBlockedScreen
          icon="mfa"
          title="Multi-Factor Verification Required (AAL2)"
          description={`Role "${PLATFORM_ADMIN_ROLE_META[session.role]?.label || session.role}" for ${session.email} enforces verified MFA.`}
          detailTitle={session.mfaEnrolled ? 'Complete MFA Challenge' : 'Enroll MFA Factor First'}
          detailBody={
            session.mfaEnrolled
              ? 'Your current session is at AAL1. Sign in again and complete your enrolled TOTP/MFA challenge to elevate to AAL2.'
              : 'Your administrator policy requires Multi-Factor Authentication, but no verified MFA factor is enrolled on your Supabase Auth account yet.'
          }
        />
      ),
    };
  }

  if (session.status === 'forbidden') {
    return {
      allowed: false,
      fallback: (
        <AdminBlockedScreen
          title="Restricted: Platform Control Centre"
          description={`Signed in as ${session.email || 'Authenticated User'}, which is not authorized for platform-level administration.`}
          detailTitle="Separate Permission Boundary"
          detailBody="Creating or administering groups does not grant Platform Control Centre access. An authorized Super Admin must add your Supabase Auth account via platform_admins or PLATFORM_ADMIN_EMAILS."
        />
      ),
    };
  }

  if (requiredSection && !canAccessSection(session.admin.role, requiredSection)) {
    const roleMeta = PLATFORM_ADMIN_ROLE_META[session.admin.role];
    return {
      allowed: false,
      fallback: (
        <AdminBlockedScreen
          title="403: Insufficient Role Privileges"
          description={`Signed in as ${session.admin.email} with role "${roleMeta.label}".`}
          detailTitle={`Access to "${requiredSection}" is restricted`}
          detailBody={`Your assigned role does not include permission for this Control Centre module. ${roleMeta.restrictions[0] || ''}`}
        />
      ),
    };
  }

  return { allowed: true, admin: session.admin };
}

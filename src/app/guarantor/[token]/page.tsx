import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { GuarantorConfirmForm } from '@/components/guarantor-confirm-form';
import { getFrequencyLabel, type RotationalFrequency } from '@/lib/rotational/schedule';
import { UserCheck } from 'lucide-react';

export default async function GuarantorConfirmationPage({
  params,
}: {
  params: { token: string };
}) {
  const supabase = createClient();

  const { data: slot } = await supabase
    .from('rotational_slots')
    .select(
      'id, cycle_id, group_id, user_id, slot_order, guarantor_name, guarantor_contact, guarantor_status, guarantor_confirmed_at'
    )
    .eq('guarantor_token', params.token)
    .maybeSingle();

  if (!slot || !slot.guarantor_name) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4 text-center">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>Guarantor Link Not Found</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This guarantor confirmation link is invalid or has been replaced. Ask the member or
              group Admin to resend the latest link.
            </p>
            <Button asChild className="w-full">
              <Link href="/">Go to SabiSpend</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const [{ data: member }, { data: group }, { data: cycle }] = await Promise.all([
    supabase
      .from('users')
      .select('display_name')
      .eq('id', slot.user_id)
      .maybeSingle(),
    supabase
      .from('groups')
      .select('name')
      .eq('id', slot.group_id)
      .maybeSingle(),
    supabase
      .from('rotational_cycles')
      .select('contribution_amount, frequency, custom_interval_days, target_members, total_rounds')
      .eq('id', slot.cycle_id)
      .maybeSingle(),
  ]);

  const memberName = member?.display_name || 'Group Member';
  const groupName = group?.name || 'Rotational Contribution Group';
  const totalRounds = Number(cycle?.total_rounds || cycle?.target_members || 1);
  const contributionAmount = Number(cycle?.contribution_amount || 0);
  const poolAmount = contributionAmount * totalRounds;
  const freqLabel = cycle?.frequency
    ? getFrequencyLabel(cycle.frequency as RotationalFrequency, cycle.custom_interval_days)
    : 'Scheduled';

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-4">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold uppercase tracking-wider mb-1">
            <UserCheck className="h-4 w-4" />
            SabiSpend Guarantor Confirmation
          </div>
          <CardTitle className="text-2xl">{groupName}</CardTitle>
          <CardDescription>
            {memberName} nominated you as an optional guarantor for their rotational contribution turn.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-3 rounded-lg border bg-muted/20 p-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Member Name</p>
              <p className="font-semibold">{memberName}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Collection Position</p>
              <p className="font-semibold">
                Position #{slot.slot_order} of {totalRounds}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Contribution Schedule</p>
              <p className="font-semibold">
                ₦{contributionAmount.toLocaleString()} · {freqLabel}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total Cycle Commitment</p>
              <p className="font-semibold text-primary">₦{poolAmount.toLocaleString()}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Guarantor Name</p>
              <p className="font-medium">{slot.guarantor_name}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Guarantor Contact</p>
              <p className="font-medium">{slot.guarantor_contact}</p>
            </div>
          </div>

          <GuarantorConfirmForm
            token={params.token}
            memberName={memberName}
            guarantorName={slot.guarantor_name}
            guarantorContact={slot.guarantor_contact || ''}
            status={slot.guarantor_status || 'pending_confirmation'}
            confirmedAt={slot.guarantor_confirmed_at}
          />
        </CardContent>
      </Card>
    </div>
  );
}

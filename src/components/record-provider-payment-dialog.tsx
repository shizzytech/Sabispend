'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { recordProviderPayment } from '@/app/actions';
import { useToast } from '@/hooks/use-toast';

type MemberOption = {
  id: string;
  display_name: string | null;
};

export function RecordProviderPaymentDialog({
  expenseId,
  expenseTitle,
  groupId,
  members,
  defaultPayerId,
  remainingGroupFunds,
  remainingBillBalance,
}: {
  expenseId: string;
  expenseTitle: string;
  groupId: string;
  members: MemberOption[];
  defaultPayerId: string;
  remainingGroupFunds: number;
  remainingBillBalance: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const maxPayable = Math.max(0, Math.min(remainingGroupFunds, remainingBillBalance));
  const todayISO = React.useMemo(() => new Date().toISOString().split('T')[0], []);

  const [amount, setAmount] = React.useState<string>(maxPayable > 0 ? String(maxPayable) : '');
  const [paymentDate, setPaymentDate] = React.useState<string>(todayISO);
  const [paidTo, setPaidTo] = React.useState<string>('');
  const [paidByUserId, setPaidByUserId] = React.useState<string>(defaultPayerId);
  const [reference, setReference] = React.useState<string>('');

  React.useEffect(() => {
    if (open) {
      const nextMax = Math.max(0, Math.min(remainingGroupFunds, remainingBillBalance));
      setAmount(nextMax > 0 ? String(nextMax) : '');
      setPaymentDate(todayISO);
      setPaidByUserId(defaultPayerId);
    }
  }, [open, remainingGroupFunds, remainingBillBalance, todayISO, defaultPayerId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);

    startTransition(async () => {
      const result = await recordProviderPayment({
        expenseId,
        groupId,
        amount: numericAmount,
        paidTo,
        paidByUserId,
        paymentDate,
        reference,
      });

      if (result.error) {
        toast({
          variant: 'destructive',
          title: 'Could not record payment',
          description: result.error,
        });
      } else {
        toast({
          title: 'Provider Payment Recorded',
          description: `Recorded ₦${numericAmount.toLocaleString()} paid to ${paidTo}.`,
        });
        setPaidTo('');
        setReference('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={maxPayable <= 0}>
          <CheckCircle2 className="h-4 w-4 mr-1.5" />
          {remainingBillBalance > 0 && remainingGroupFunds < remainingBillBalance
            ? 'Record Partial Payment'
            : 'Mark Expense as Paid'}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark Expense as Paid</DialogTitle>
          <DialogDescription>
            Record a full or partial payout for <strong>{expenseTitle}</strong>. Available collected funds:{' '}
            <strong>₦{remainingGroupFunds.toLocaleString()}</strong>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="provider-amount">Amount Paid (₦)</Label>
              <Input
                id="provider-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={maxPayable}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="provider-date">Payment Date</Label>
              <Input
                id="provider-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provider-paid-to">Paid To (Provider / Recipient)</Label>
            <Input
              id="provider-paid-to"
              placeholder="e.g. NEPA / Ikeja Electric"
              value={paidTo}
              onChange={(e) => setPaidTo(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provider-paid-by">Person Who Made Payment</Label>
            <Select value={paidByUserId} onValueChange={setPaidByUserId}>
              <SelectTrigger id="provider-paid-by">
                <SelectValue placeholder="Select member" />
              </SelectTrigger>
              <SelectContent>
                {members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.display_name || 'Group Member'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="provider-ref">Payment Reference / Evidence (Optional)</Label>
            <Input
              id="provider-ref"
              placeholder="e.g. Receipt #NEPA-8832 or bank ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Save Payment
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

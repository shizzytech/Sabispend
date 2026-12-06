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
import { Check, Loader2 } from 'lucide-react';
import { recordMemberPayment } from '@/app/actions';
import { useToast } from '@/hooks/use-toast';

export function RecordMemberPaymentDialog({
  splitId,
  groupId,
  expenseTitle,
  memberName,
  remainingAmount,
  buttonLabel = 'Record Payment',
}: {
  splitId: string;
  groupId: string;
  expenseTitle: string;
  memberName: string;
  remainingAmount: number;
  buttonLabel?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = React.useState(false);
  const [isPending, startTransition] = React.useTransition();

  const todayISO = React.useMemo(() => new Date().toISOString().split('T')[0], []);
  const [amount, setAmount] = React.useState<string>(String(remainingAmount));
  const [paymentDate, setPaymentDate] = React.useState<string>(todayISO);
  const [paymentMethod, setPaymentMethod] = React.useState<string>('bank_transfer');
  const [reference, setReference] = React.useState<string>('');

  React.useEffect(() => {
    if (open) {
      setAmount(String(remainingAmount));
      setPaymentDate(todayISO);
    }
  }, [open, remainingAmount, todayISO]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(amount);

    startTransition(async () => {
      const result = await recordMemberPayment({
        splitId,
        groupId,
        amount: numericAmount,
        paymentDate,
        paymentMethod,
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
          title: 'Payment Recorded',
          description: `Recorded ₦${numericAmount.toLocaleString()} from ${memberName}.`,
        });
        setReference('');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <Check className="h-3.5 w-3.5 mr-1" />
          {buttonLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record Member Payment</DialogTitle>
          <DialogDescription>
            Record a full or partial payment from <strong>{memberName}</strong> for{' '}
            <strong>{expenseTitle}</strong>. Remaining balance:{' '}
            <strong>₦{remainingAmount.toLocaleString()}</strong>.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="member-pay-amount">Amount Paid (₦)</Label>
              <Input
                id="member-pay-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={remainingAmount}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="member-pay-date">Payment Date</Label>
              <Input
                id="member-pay-date"
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="member-pay-method">Payment Method</Label>
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger id="member-pay-method">
                <SelectValue placeholder="Select payment method" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="mobile_money">Mobile Money / POS</SelectItem>
                <SelectItem value="card">Card</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="member-pay-ref">Transaction Reference (Optional)</Label>
            <Input
              id="member-pay-ref"
              placeholder="e.g. Transfer ref or receipt note"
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

'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { sendReminder, type SendReminderInput } from '@/ai/flows/gentle-reminders';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { Copy, Loader2, Send } from 'lucide-react';

const FormSchema = z.object({
  tone: z.enum(['friendly', 'neutral', 'very-gentle', 'church', 'housemates', 'event', 'follow-up', 'last-soft-nudge'], {
    required_error: 'Please select a message tone.',
  }),
});

type GentleReminderFormProps = {
  recipient: { id: string; display_name: string | null };
  expense: {
    title?: string | null;
    description: string;
    is_pay_when_you_can: boolean;
    expense_splits: {
      user_id: string;
      amount: number;
      amount_paid?: number | null;
      is_paid?: boolean | null;
    }[];
  };
  groupName: string;
  remainingAmount?: number;
  amountPaid?: number;
  totalShareAmount?: number;
};

export default function GentleReminderForm({
  recipient,
  expense,
  groupName,
  remainingAmount,
  amountPaid,
  totalShareAmount,
}: GentleReminderFormProps) {
  const [generatedMessage, setGeneratedMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const matchedSplit = expense.expense_splits.find((s) => s.user_id === recipient.id);
  const resolvedTotal = totalShareAmount ?? Number(matchedSplit?.amount || 0);
  const resolvedPaid =
    amountPaid ??
    (matchedSplit?.is_paid ? resolvedTotal : Number(matchedSplit?.amount_paid || 0));
  const resolvedRemaining =
    remainingAmount ?? Math.max(0, Math.round((resolvedTotal - resolvedPaid) * 100) / 100);
  const reasonLabel = expense.title || expense.description;

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      tone: 'friendly',
    },
  });

  async function onSubmit(data: z.infer<typeof FormSchema>) {
    setIsLoading(true);
    setGeneratedMessage('');

    const recipientName = recipient.display_name?.split(' ')[0] || 'Friend';

    const input: SendReminderInput = {
      recipientName: recipientName,
      amount: resolvedRemaining,
      paidAmount: resolvedPaid > 0 ? resolvedPaid : undefined,
      totalAmount: resolvedTotal > 0 ? resolvedTotal : undefined,
      reason: reasonLabel,
      groupName: groupName,
      tone: data.tone,
      isPayWhenYouCan: expense.is_pay_when_you_can,
    };

    try {
      const result = await sendReminder(input);
      setGeneratedMessage(result.message);
    } catch (error) {
      console.error('Error generating reminder:', error);
      toast({
        variant: 'destructive',
        title: 'Message not generated',
        description: 'Something went wrong. Please try again in a moment.',
      });
    } finally {
      setIsLoading(false);
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedMessage);
      toast({
        title: 'Message Copied',
        description: `Copied reminder for ${recipient.display_name || 'member'}.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'Copy failed',
        description: 'Please select and copy the message manually.',
      });
    }
  };

  const handleSend = (channel: 'WhatsApp' | 'SabiSpend') => {
    if (channel === 'WhatsApp') {
      const url = `https://wa.me/?text=${encodeURIComponent(generatedMessage)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    toast({
      title: 'Reminder Ready',
      description:
        channel === 'WhatsApp'
          ? `Opened WhatsApp with your reminder for ${recipient.display_name || 'member'}.`
          : `Reminder logged for ${recipient.display_name || 'member'} via ${channel}.`,
    });
  };

  return (
    <>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Send a Gentle Reminder</CardTitle>
            <CardDescription>
              Send a clear, no-embarrassment reminder. The app helps you compose a respectful message, so there’s no wahala.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="text-sm p-4 bg-accent/10 rounded-lg border space-y-1">
                  <p><strong>To:</strong> {recipient.display_name || 'Member'}</p>
                  <p>
                    <strong>{resolvedPaid > 0 ? 'Remaining Balance:' : 'Amount:'}</strong>{' '}
                    ₦{resolvedRemaining.toLocaleString()}
                    {resolvedPaid > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {' '}
                        (Paid ₦{resolvedPaid.toLocaleString()} of ₦{resolvedTotal.toLocaleString()})
                      </span>
                    )}
                  </p>
                  <p><strong>For:</strong> {reasonLabel} ({groupName})</p>
                </div>

                <FormField
                  control={form.control}
                  name="tone"
                  render={({ field }) => (
                    <FormItem className="space-y-3">
                      <FormLabel>Choose a message tone</FormLabel>
                      <FormControl>
                        <RadioGroup
                          onValueChange={field.onChange}
                          defaultValue={field.value}
                          className="flex flex-col space-y-2"
                        >
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="friendly" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Friendly
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="neutral" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Neutral
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="very-gentle" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Gentle (No pressure)
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="follow-up" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Follow-up (Still polite)
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="last-soft-nudge" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Last soft nudge (No shame)
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="housemates" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Housemates / Utilities
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="church" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Church / Fellowship
                            </FormLabel>
                          </FormItem>
                          <FormItem className="flex items-center space-x-3 space-y-0">
                            <FormControl>
                              <RadioGroupItem value="event" />
                            </FormControl>
                            <FormLabel className="font-normal">
                              Event / Aso-Ebi
                            </FormLabel>
                          </FormItem>
                        </RadioGroup>
                      </FormControl>
                      <FormDescription>
                        You are always in control. The app only generates a message for you to review; it never sends anything automatically. To keep things calm, we suggest waiting 3 days for a first reminder.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button type="submit" disabled={isLoading} className="w-full">
                  {isLoading ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    'Generate Message'
                  )}
                </Button>
              </form>
            </Form>
          </CardContent>
        </Card>

        {generatedMessage && (
          <Card className="animate-in fade-in">
            <CardHeader>
              <CardTitle>Preview &amp; Edit Message</CardTitle>
              <CardDescription>Review or customize your message before copying or sending via WhatsApp.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                value={generatedMessage}
                onChange={(e) => setGeneratedMessage(e.target.value)}
                rows={6}
                className="font-body"
              />
              <div className="grid grid-cols-2 gap-3">
                <Button type="button" onClick={handleCopy} variant="outline">
                  <Copy className="mr-2 h-4 w-4" /> Copy Message
                </Button>
                <Button type="button" onClick={() => handleSend('WhatsApp')}>
                  <Send className="mr-2 h-4 w-4" /> Send via WhatsApp
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}

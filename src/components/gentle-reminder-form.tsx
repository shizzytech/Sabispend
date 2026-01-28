'use client';

import { useState, useEffect } from 'react';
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
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { UpgradeNudge } from './upgrade-nudge';

const FormSchema = z.object({
  tone: z.enum(['friendly', 'neutral', 'very-gentle', 'church', 'housemates', 'event', 'follow-up', 'last-soft-nudge'], {
    required_error: 'Please select a message tone.',
  }),
});

type GentleReminderFormProps = {
  recipient: { id: string; display_name: string | null };
  expense: {
    description: string;
    is_pay_when_you_can: boolean;
    expense_splits: { participant_id: string; amount: number }[];
  };
  groupName: string;
};

export default function GentleReminderForm({ recipient, expense, groupName }: GentleReminderFormProps) {
  const [generatedMessage, setGeneratedMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();
  const [showUpgradeNudge, setShowUpgradeNudge] = useState(false);
  const [isGuest, setIsGuest] = useState<boolean|null>(null);

  useEffect(() => {
    const checkUserIsGuest = async () => {
        const supabase = createClient();
        const { data: { session } } = await supabase.auth.getSession();
        setIsGuest(!session);
    };
    checkUserIsGuest();
  }, []);


  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      tone: 'friendly',
    },
  });

  async function onSubmit(data: z.infer<typeof FormSchema>) {
    if (isGuest) {
      setShowUpgradeNudge(true);
      return;
    }

    setIsLoading(true);
    setGeneratedMessage('');

    const shareAmount = expense.expense_splits.find(s => s.participant_id === recipient.id)?.amount || 0;
    const recipientName = recipient.display_name?.split(' ')[0] || 'Friend';

    const input: SendReminderInput = {
      recipientName: recipientName,
      amount: shareAmount,
      reason: expense.description,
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

  const handleSend = (channel: 'WhatsApp' | 'SabiSpend') => {
     toast({
        title: 'Reminder Sent',
        description: `Your reminder was sent to ${recipient.display_name} via ${channel}.`,
      });
  }
  
  const shareAmount = expense.expense_splits.find(s => s.participant_id === recipient.id)?.amount || 0;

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
                <div className="text-sm p-4 bg-accent/10 rounded-lg border">
                  <p><strong>To:</strong> {recipient.display_name}</p>
                  <p><strong>Amount:</strong> ₦{shareAmount.toLocaleString()}</p>
                  <p><strong>For:</strong> {expense.description} ({groupName})</p>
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
              <CardTitle>Preview Message</CardTitle>
              <CardDescription>You can edit, copy, or send this message directly.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="p-4 bg-background rounded-lg border whitespace-pre-wrap font-body">
                {generatedMessage}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Button onClick={() => handleSend('SabiSpend')} variant="outline">
                  <Send className="mr-2 h-4 w-4" /> Send via SabiSpend
                </Button>
                <Button onClick={() => handleSend('WhatsApp')}>
                  <Send className="mr-2 h-4 w-4" /> Send via WhatsApp
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
      <UpgradeNudge open={showUpgradeNudge} onOpenChange={setShowUpgradeNudge} />
    </>
  );
}

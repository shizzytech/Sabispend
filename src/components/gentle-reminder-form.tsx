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
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send } from 'lucide-react';
import { type Expense, type User } from '@/lib/definitions';

const FormSchema = z.object({
  specialRequest: z.string().optional(),
});

type GentleReminderFormProps = {
  recipient: User;
  expense: Expense;
  groupName: string;
};

export default function GentleReminderForm({ recipient, expense, groupName }: GentleReminderFormProps) {
  const [generatedMessage, setGeneratedMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const form = useForm<z.infer<typeof FormSchema>>({
    resolver: zodResolver(FormSchema),
  });

  async function onSubmit(data: z.infer<typeof FormSchema>) {
    setIsLoading(true);
    setGeneratedMessage('');

    const debtAmount = expense.splits.find(s => s.userId === recipient.id)?.amount || 0;

    const input: SendReminderInput = {
      recipientName: recipient.name.split(' ')[0], // Use first name
      amount: debtAmount,
      reason: expense.description,
      groupName: groupName,
      specialRequest: data.specialRequest,
    };

    try {
      const result = await sendReminder(input);
      setGeneratedMessage(result.message);
    } catch (error) {
      console.error('Error generating reminder:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'Failed to generate reminder. Please try again.',
      });
    } finally {
      setIsLoading(false);
    }
  }

  const handleSend = () => {
     toast({
        title: 'Reminder Sent!',
        description: `Your gentle reminder has been sent to ${recipient.name}.`,
      });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Send a Gentle Reminder</CardTitle>
          <CardDescription>
            AI will craft a friendly, no-pressure message to {recipient.name} for you.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="text-sm p-4 bg-accent/30 rounded-lg border">
                <p><strong>Recipient:</strong> {recipient.name}</p>
                <p><strong>Amount:</strong> ₦{expense.splits.find(s => s.userId === recipient.id)?.amount.toLocaleString()}</p>
                <p><strong>For:</strong> {expense.description} ({groupName})</p>
              </div>

              <FormField
                control={form.control}
                name="specialRequest"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Special Request (Optional)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="e.g., 'Please be extra nice, they are going through a tough time' or 'Mention that we can talk about a payment plan.'"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      The AI will incorporate this into the message.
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
                  'Generate Reminder Message'
                )}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>

      {generatedMessage && (
        <Card className="animate-in fade-in">
          <CardHeader>
            <CardTitle>Generated Message</CardTitle>
            <CardDescription>Review the message below before sending.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="p-4 bg-background rounded-lg border whitespace-pre-wrap font-body">
              {generatedMessage}
            </div>
            <Button onClick={handleSend} className="w-full">
              <Send className="mr-2 h-4 w-4" /> Send via WhatsApp (Mock)
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

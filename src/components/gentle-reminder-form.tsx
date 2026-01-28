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
import { useToast } from '@/hooks/use-toast';
import { Loader2, Send } from 'lucide-react';
import { type Expense, type User } from '@/lib/definitions';

const FormSchema = z.object({
  tone: z.enum(['friendly', 'neutral', 'very-gentle'], {
    required_error: 'Please select a message tone.',
  }),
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
    defaultValues: {
      tone: 'friendly',
    },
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
      tone: data.tone,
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

  const handleSend = (channel: 'WhatsApp' | 'SabiSpend') => {
     toast({
        title: 'Reminder Sent!',
        description: `Your reminder has been sent to ${recipient.name} via ${channel}.`,
      });
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Create a Reminder</CardTitle>
          <CardDescription>
            Our AI helps write a clear, respectful reminder about the pending share.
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
                name="tone"
                render={({ field }) => (
                  <FormItem className="space-y-3">
                    <FormLabel>Choose a Tone</FormLabel>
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
                            Direct
                          </FormLabel>
                        </FormItem>
                        <FormItem className="flex items-center space-x-3 space-y-0">
                          <FormControl>
                            <RadioGroupItem value="very-gentle" />
                          </FormControl>
                          <FormLabel className="font-normal">
                            Gentle
                          </FormLabel>
                        </FormItem>
                      </RadioGroup>
                    </FormControl>
                     <FormDescription>
                      The AI will generate a message based on your selection.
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
            <CardTitle>Generated Message Preview</CardTitle>
            <CardDescription>You can copy this message or send it directly.</CardDescription>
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
  );
}

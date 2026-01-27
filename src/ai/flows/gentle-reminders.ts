'use server';

/**
 * @fileOverview Sends friendly reminders via in-app notifications, WhatsApp, or SMS, customizable in frequency.
 *
 * - sendReminder - A function that handles sending personalized reminders.
 * - SendReminderInput - The input type for the sendReminder function.
 * - SendReminderOutput - The return type for the sendReminder function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const SendReminderInputSchema = z.object({
  recipientName: z.string().describe('The name of the person receiving the reminder.'),
  amount: z.number().describe('The amount owed.'),
  reason: z.string().describe('The reason for the debt.'),
  groupName: z.string().describe('The name of the group the debt is associated with.'),
  specialRequest: z.string().optional().describe('Any special request from the sender regarding the reminder delivery.'),
});
export type SendReminderInput = z.infer<typeof SendReminderInputSchema>;

const SendReminderOutputSchema = z.object({
  message: z.string().describe('The personalized reminder message.'),
});
export type SendReminderOutput = z.infer<typeof SendReminderOutputSchema>;

export async function sendReminder(input: SendReminderInput): Promise<SendReminderOutput> {
  return sendReminderFlow(input);
}

const prompt = ai.definePrompt({
  name: 'gentleReminderPrompt',
  input: {schema: SendReminderInputSchema},
  output: {schema: SendReminderOutputSchema},
  prompt: `You are a helpful assistant that crafts gentle and respectful reminders for debts.

  Create a personalized message for {{recipientName}} regarding a debt of ₦{{amount}} for {{reason}} in the {{groupName}} group.

  Ensure the message is friendly and avoids any language that could be perceived as aggressive or accusatory.

  Incorporate the following special request from the sender, if provided: {{{specialRequest}}}

  If no special request is provided, maintain a tone of understanding and flexibility.

  The message should be appropriate for sending via WhatsApp or SMS.
  `,
});

const sendReminderFlow = ai.defineFlow(
  {
    name: 'sendReminderFlow',
    inputSchema: SendReminderInputSchema,
    outputSchema: SendReminderOutputSchema,
  },
  async input => {
    const {output} = await prompt(input);
    return output!;
  }
);

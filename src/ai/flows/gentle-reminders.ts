'use server';
export const runtime = 'nodejs';

/**
 * @fileOverview Sends friendly reminders via in-app notifications, WhatsApp, or SMS, customizable in frequency.
 *
 * - sendReminder - A function that handles sending personalized reminders.
 * - SendReminderInput - The input type for the sendReminder function.
 * - SendReminderOutput - The return type for the sendReminder function.
 */

import {ai} from '@/ai/genkit';
import {googleAI} from '@genkit-ai/google-genai';
import {z} from 'genkit';

const SendReminderInputSchema = z.object({
  recipientName: z.string().describe('The name of the person receiving the reminder.'),
  amount: z.number().describe('The amount owed.'),
  reason: z.string().describe('The reason for the debt.'),
  groupName: z.string().describe('The name of the group the debt is associated with.'),
  tone: z.enum(['friendly', 'neutral', 'very-gentle']).describe('The desired tone of the reminder message.'),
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
  model: googleAI.model('gemini-1.5-flash-latest'),
  input: {schema: SendReminderInputSchema},
  output: {schema: SendReminderOutputSchema},
  prompt: `You are a helpful assistant that crafts gentle and respectful reminders for debts.

  Create a personalized message for {{recipientName}} regarding a debt of ₦{{amount}} for {{reason}} in the {{groupName}} group.

  The tone of the message should be {{tone}}.
  - If 'friendly', be warm and casual. Use emojis where appropriate.
  - If 'neutral', be polite and to the point.
  - If 'very-gentle', be extra considerate and soft, suggesting flexibility and opening a door for conversation.

  Always ensure the message is respectful and avoids any language that could be perceived as aggressive or accusatory.
  The message should be concise, clear, and appropriate for sending via WhatsApp or SMS.
  Start with a friendly greeting like 'Hi {{recipientName}} 👋🏽,'.
  End with a warm closing. For 'very-gentle' tone, something like 'No pressure at all! 💛'.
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

'use server';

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
  if (input.tone === 'very-gentle') {
    const message = `Hi ${input.recipientName} 👋🏽
Just a gentle reminder about ₦${input.amount} for "${input.reason}".

Please pay whenever it’s convenient for you 💛`;
    return { message };
  }
  if (input.tone === 'friendly') {
    const message = `Hey ${input.recipientName} 😊
Just a quick heads-up about ₦${input.amount} for "${input.reason}".

No rush at all 👍🏽`;
    return { message };
  }
  return sendReminderFlow(input);
}

const prompt = ai.definePrompt({
  name: 'gentleReminderPrompt',
  model: googleAI.model('gemini-2.5-flash'),
  input: {schema: SendReminderInputSchema},
  output: {schema: SendReminderOutputSchema},
  prompt: `You are a helpful assistant for SabiSpend, an app that helps groups track shared money without stress. Your personality is calm, clear, and respectful.

  Craft a gentle reminder for {{recipientName}} about their pending contribution of ₦{{amount}} for "{{reason}}" in the "{{groupName}}" group.

  The tone of the message must be neutral. Be polite and straightforward, focused on clarity.

  Core Rules (Non-negotiable):
  - Clarity over cleverness: The message must be easy to understand.
  - Gentle, not forceful: We remind, we don’t chase.
  - No Shame: Never use words like "debt," "owe," "failed," or "overdue." Instead, use "pending contribution," "pending share," or "not yet recorded."
  - Writing Style: Use short, simple sentences. Punctuation should be calm (full stops, not exclamation marks, except for a friendly closing).
  - Start with a simple greeting (e.g., "Hi {{recipientName}},").
  - Keep it concise for SMS/WhatsApp.
  - End with a calm closing. A simple "Thanks." or "Cheers," is fine.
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

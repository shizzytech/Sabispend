'use server';

/**
 * @fileOverview Sends friendly reminders via in-app notifications, WhatsApp, or SMS, customizable in frequency.
 *
 * - sendReminder - A function that handles sending personalized reminders.
 * - SendReminderInput - The input type for the sendReminder function.
 * - SendReminderOutput - The return type for the sendReminder function.
 */

import {z} from 'zod';

const SendReminderInputSchema = z.object({
  recipientName: z.string().describe('The name of the person receiving the reminder.'),
  amount: z.number().describe('The remaining unpaid amount to remind about.'),
  paidAmount: z.number().optional().describe('Amount already paid toward the share.'),
  totalAmount: z.number().optional().describe('Original total share amount.'),
  reason: z.string().describe('The reason for the share.'),
  groupName: z.string().describe('The name of the group the share is associated with.'),
  tone: z.enum(['friendly', 'neutral', 'very-gentle', 'church', 'housemates', 'event', 'follow-up', 'last-soft-nudge']).describe('The desired tone of the reminder message.'),
  isPayWhenYouCan: z.boolean().optional().describe('Whether the expense is a "pay when you can" type.'),
});
export type SendReminderInput = z.infer<typeof SendReminderInputSchema>;

const SendReminderOutputSchema = z.object({
  message: z.string().describe('The personalized reminder message.'),
});
export type SendReminderOutput = z.infer<typeof SendReminderOutputSchema>;

export async function sendReminder(input: SendReminderInput): Promise<SendReminderOutput> {
  const appName = 'SabiSpend';
  const footer = `\n\n---\nSent via ${appName} — to keep things clear and stress-free`;
  const formattedAmount = Number(input.amount || 0).toLocaleString();
  const hasPartialPayment = Boolean(input.paidAmount && input.paidAmount > 0);
  const amountPhrase = hasPartialPayment
    ? `the remaining ₦${formattedAmount} balance`
    : `₦${formattedAmount}`;
  const partialNote =
    hasPartialPayment && input.totalAmount
      ? ` (thanks for the ₦${Number(input.paidAmount).toLocaleString()} already paid out of ₦${Number(input.totalAmount).toLocaleString()})`
      : '';
  
  let messageBody: string;

  if (input.isPayWhenYouCan) {
    messageBody = `Hi ${input.recipientName} 👋🏽
This is just a gentle reminder about ${amountPhrase} for "${input.reason}"${partialNote}.

Please take your time and pay when you’re ready 💛`;
  } else {
    switch (input.tone) {
      case 'last-soft-nudge':
        messageBody = `Hi ${input.recipientName},
Hope you’re doing well. Just checking in on ${amountPhrase} for "${input.reason}"${partialNote}.

No pressure at all — thanks 😊`;
        break;
      case 'follow-up':
        messageBody = `Hi ${input.recipientName} 👋🏽
Just following up on ${amountPhrase} for "${input.reason}"${partialNote}.

Please pay whenever it’s convenient for you 🙏🏽`;
        break;
      case 'event':
        messageBody = `Hi ${input.recipientName} 😊
Just a reminder about ${amountPhrase} for "${input.reason}"${partialNote}.

Thank you for your support 💕`;
        break;
      case 'housemates':
        messageBody = `Hi ${input.recipientName} 👋🏽
This is a reminder about ${amountPhrase} for "${input.reason}"${partialNote}.

Please pay when you can, thanks 🙏🏽`;
        break;
      case 'church':
        messageBody = `Good day ${input.recipientName} 🙏🏽
Kindly remember ${amountPhrase} contribution for "${input.reason}"${partialNote}.

Thank you and God bless.`;
        break;
      case 'very-gentle':
        messageBody = `Hi ${input.recipientName} 👋🏽
Just a gentle reminder about ${amountPhrase} for "${input.reason}"${partialNote}.

Please pay whenever it’s convenient for you 💛`;
        break;
      case 'friendly':
        messageBody = `Hey ${input.recipientName} 😊
Just a quick heads-up about ${amountPhrase} for "${input.reason}"${partialNote}.

No rush at all 👍🏽`;
        break;
      default: // neutral
        messageBody = `Hello ${input.recipientName},
This is a reminder about ${amountPhrase} for "${input.reason}"${partialNote}.

Thank you.`;
        break;
    }
  }

  const message = messageBody + footer;
  return { message };
}

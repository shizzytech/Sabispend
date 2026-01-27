import {genkit} from 'genkit';
import {googleAI} from '@genkit-ai/google-genai';

export const ai = genkit({
  plugins: [googleAI({
    apiVersion: 'v1',
    // In dev, models are running in a different project.
    // In prod, this will be the same as the hosting project.
    // projectId: 'firebase-studio-prototyping',
  })],
});

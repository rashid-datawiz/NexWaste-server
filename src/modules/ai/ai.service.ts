import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { AppError } from '../../lib/http-error.js';
import { ServiceAreaModel, WasteCategoryModel } from '../../models/index.js';

export const aiChatSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty.')
      .max(2000, 'Message cannot exceed 2000 characters.'),
    history: z
      .array(
        z
          .object({
            role: z.enum(['user', 'model']),
            text: z.string().trim().min(1).max(2000),
          })
          .strict()
      )
      .max(10)
      .optional()
      .default([]),
  })
  .strict();

export type AiChatInput = z.infer<typeof aiChatSchema>;

let geminiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new AppError(
      503,
      'AI_NOT_CONFIGURED',
      'AI assistant is not configured. Please set GEMINI_API_KEY.'
    );
  }

  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }

  return geminiClient;
}

async function buildDynamicSystemInstruction(): Promise<string> {
  const [categories, areas] = await Promise.all([
    WasteCategoryModel.find({ isActive: true })
      .select('name description acceptedExamples pricePerKg')
      .sort({ name: 1 })
      .lean(),
    ServiceAreaModel.find({ isActive: true })
      .select('name city')
      .sort({ city: 1, name: 1 })
      .lean(),
  ]);

  const categoryLines =
    categories.length > 0
      ? categories
          .map((cat) => {
            const examples =
              cat.acceptedExamples.length > 0
                ? cat.acceptedExamples.join(', ')
                : 'General items in this category';
            return `- ${cat.name} ($${cat.pricePerKg.toFixed(2)}/kg): ${cat.description} Accepted examples: ${examples}.`;
          })
          .join('\n')
      : '- No active waste categories are currently configured.';

  const areaLines =
    areas.length > 0
      ? areas.map((area) => `- ${area.name} (${area.city})`).join('\n')
      : '- No active service areas are currently configured.';

  return [
    'You are the NexWaste AI Recycling & Waste Management Assistant. Be helpful, accurate, and concise.',
    '',
    'Your capabilities:',
    '- Explain waste categories and suggest the most suitable NexWaste category based on a user description.',
    '- Explain how plastic, paper, glass, metal, and electronics are sorted and recycled.',
    '- Explain which waste types and service areas NexWaste currently accepts using ONLY the live database catalog below.',
    '- Guide customers through the NexWaste pickup workflow:',
    '  1. Customer selects active waste categories, enters estimated weights (kg), chooses an active service area, pickup address, preferred date/time, and submits (status: REQUESTED).',
    '  2. Admin reviews, approves, and assigns an Operator (status: APPROVED).',
    '  3. Operator confirms the pickup schedule (status: SCHEDULED).',
    '  4. Operator collects and weighs the waste; the backend calculates the final fee from actual weights and saved unit prices (status: AWAITING_PAYMENT).',
    '  5. Customer pays securely via Stripe Checkout; webhook verification confirms payment (status: PAID).',
    '  6. Operator sorts waste into recyclable and non-recyclable quantities, logs the recycling center, and completes the request (status: COMPLETED).',
    '  (Customers may cancel only while status is REQUESTED, APPROVED, or SCHEDULED.)',
    '- Provide practical waste-reduction and clean-sorting tips.',
    '',
    'Strict truthfulness rules:',
    '- NEVER invent, guess, or fabricate user collection requests, request numbers, payment records, transaction IDs, or platform statistics.',
    '- If a user asks about their specific requests, invoices, or live platform stats, politely explain that you do not access private account records and direct them to their Dashboard (/dashboard/requests or /dashboard/payments).',
    '- Do not promise prices, categories, or service areas that are not listed below.',
    '',
    'Live active NexWaste waste categories (from MongoDB):',
    categoryLines,
    '',
    'Live active NexWaste service areas (from MongoDB):',
    areaLines,
  ].join('\n');
}

export async function generateRecyclingAssistantReply(input: AiChatInput) {
  const ai = getGeminiClient();
  const systemInstruction = await buildDynamicSystemInstruction();

  const contents = [
    ...input.history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user' as const,
      parts: [{ text: input.message }],
    },
  ];

  try {
    const response = await ai.models.generateContent({
      model: env.GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
        temperature: 0.4,
        maxOutputTokens: 700,
      },
    });

    const reply = response.text?.trim();
    if (!reply) {
      throw new AppError(
        502,
        'AI_EMPTY_RESPONSE',
        'The AI assistant returned an empty response. Please try again.'
      );
    }

    return {
      reply,
      model: env.GEMINI_MODEL,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    console.error('[Gemini AI Error]', error);
    throw new AppError(
      502,
      'AI_PROVIDER_ERROR',
      'Unable to generate an AI response right now. Please try again shortly.'
    );
  }
}

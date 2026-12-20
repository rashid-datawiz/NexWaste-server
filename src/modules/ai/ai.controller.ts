import type { Request, Response } from 'express';
import {
  aiChatSchema,
  generateRecyclingAssistantReply,
} from './ai.service.js';

export async function postAiChat(req: Request, res: Response): Promise<void> {
  const parsed = aiChatSchema.parse(req.body);
  const data = await generateRecyclingAssistantReply(parsed);
  res.json({ success: true, data });
}

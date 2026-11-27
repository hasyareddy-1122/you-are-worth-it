import { Router } from 'express';
import { generateUserInsights } from '../services/insightsService';

export const insightsRouter = Router();

insightsRouter.get('/user/:userId', async (req, res) => {
  try {
    const result = await generateUserInsights(req.params.userId);
    res.json(result);
  } catch (err) {
    res.status(404).json({ error: String(err) });
  }
});
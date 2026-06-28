import { Router } from 'express';

export function createBriefRouter({ watsonxService, provenanceService }) {
  const router = Router();

  router.post('/generate', async (req, res) => {
    const { projectId, roughIdea, medium, client } = req.body || {};
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }

    try {
      const brief = await watsonxService.generateBrief(roughIdea, { medium, client });
      const event = provenanceService.addEvent({
        projectId,
        actorType: 'ai',
        actorId: brief._meta.model,
        action: 'generate',
        component: 'brief',
        metadata: {
          model: brief._meta.model,
          temperature: brief._meta.temperature,
          tokens: brief._meta.tokens,
        },
      });
      res.status(200).json({ brief, event });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  return router;
}

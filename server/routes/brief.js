import { Router } from 'express';

export function createBriefRouter({ watsonxService, provenanceService, requireAuth }) {
  const router = Router();

  router.post('/generate', requireAuth, async (req, res) => {
    const { projectId, roughIdea, medium, client } = req.body || {};
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }
    if (!roughIdea || !roughIdea.trim()) {
      return res.status(400).json({ error: 'roughIdea is required' });
    }

    // Generation is a call to an external AI service. A failure here is an
    // upstream problem, not a malformed client request — surface it as 502 so
    // a future real watsonx timeout/auth error isn't misreported as the
    // caller's fault.
    let brief;
    try {
      brief = await watsonxService.generateBrief(roughIdea, { medium, client });
    } catch (err) {
      return res.status(502).json({ error: `Brief generation failed: ${err.message}` });
    }

    // The generation already happened; a provenance-write failure is an
    // internal server fault (500), distinct from the upstream failure above.
    try {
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
      res.status(500).json({ error: `Failed to log provenance: ${err.message}` });
    }
  });

  return router;
}

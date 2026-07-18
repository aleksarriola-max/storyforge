import { Router } from 'express';

export function createBriefRouter({ watsonxService, provenanceService, projectsService, requireAuth }) {
  const router = Router();

  router.post('/generate', requireAuth, async (req, res) => {
    const { projectId, roughIdea, medium, client } = req.body || {};
    if (!projectId) {
      return res.status(400).json({ error: 'projectId is required' });
    }
    if (!roughIdea || !roughIdea.trim()) {
      return res.status(400).json({ error: 'roughIdea is required' });
    }
    if (!projectsService.projectExists(projectId)) {
      return res.status(404).json({ error: 'project not found' });
    }

    // Generation is a call to an external AI service. A failure here is an
    // upstream problem, not a malformed client request -- surface it as 502 so
    // a future real watsonx timeout/auth error isn't misreported as the
    // caller's fault.
    let brief;
    try {
      brief = await watsonxService.generateBrief(roughIdea, { medium, client });
    } catch (err) {
      return res.status(502).json({ error: `Brief generation failed: ${err.message}` });
    }

    try {
      // Real weight for the contribution metric: the size of the content this
      // generation actually produced (excluding the _meta envelope), not a
      // flat per-event count.
      const { _meta, ...briefContent } = brief;
      const contentLength = JSON.stringify(briefContent).length;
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
          contentLength,
        },
      });
      res.status(200).json({ brief, event });
    } catch (err) {
      // Generation already happened -- a real, paid-for watsonx.ai call in
      // production. Discarding the brief because this secondary bookkeeping
      // write failed would waste that cost and hand the user nothing for it.
      // Return the brief anyway; surface the provenance failure as a field so
      // the caller knows this generation's audit trail is incomplete, instead
      // of silently pretending it succeeded.
      res.status(200).json({ brief, event: null, provenanceError: `Failed to log provenance: ${err.message}` });
    }
  });

  return router;
}
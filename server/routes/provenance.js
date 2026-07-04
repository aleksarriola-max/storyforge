import { Router } from 'express';

export function createProvenanceRouter({ provenanceService, signingService, requireAuth }) {
  const router = Router();

  router.get('/:projectId', (req, res) => {
    const events = provenanceService.getEvents(req.params.projectId);
    const humanContributionPct = provenanceService.humanContributionPct(events);
    res.status(200).json({ events, humanContributionPct });
  });

  router.get('/:projectId/verify', (req, res) => {
    const result = provenanceService.verifyChain(req.params.projectId);
    const chainHead = provenanceService.chainHead(req.params.projectId);
    const signature = signingService.sign(chainHead);
    const signatureValid = signingService.verify(chainHead, signature, signingService.publicKeyPem);
    res.status(200).json({
      ...result,
      chainHead,
      signature,
      publicKey: signingService.publicKeyPem,
      signatureValid,
    });
  });

  router.get('/:projectId/certificate', (req, res) => {
    res.status(200).json(provenanceService.buildCertificate(req.params.projectId, signingService));
  });

  // Writes require an authenticated user. The actor is the authenticated
  // principal, always logged as 'human' — the body cannot claim an actor type
  // or impersonate another user, so the human-contribution metric is not
  // forgeable through this endpoint. AI/system events are written server-side
  // only (e.g. the brief route), never here.
  router.post('/:projectId', requireAuth, (req, res) => {
    const { action, component, metadata } = req.body || {};
    if (!action) {
      return res.status(400).json({ error: 'action is required' });
    }
    const event = provenanceService.addEvent({
      projectId: req.params.projectId,
      actorType: 'human',
      actorId: req.user.id,
      action,
      component,
      metadata,
    });
    res.status(201).json({ event });
  });

  return router;
}

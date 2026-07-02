import { Router } from 'express';

const VALID_ACTOR_TYPES = ['human', 'ai', 'system'];

export function createProvenanceRouter({ provenanceService, signingService }) {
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

  router.post('/:projectId', (req, res) => {
    const { actorType, actorId, action, component, metadata } = req.body || {};
    if (!VALID_ACTOR_TYPES.includes(actorType)) {
      return res.status(400).json({ error: `actorType must be one of ${VALID_ACTOR_TYPES.join(', ')}` });
    }
    if (!action) {
      return res.status(400).json({ error: 'action is required' });
    }
    const event = provenanceService.addEvent({
      projectId: req.params.projectId,
      actorType,
      actorId,
      action,
      component,
      metadata,
    });
    res.status(201).json({ event });
  });

  return router;
}

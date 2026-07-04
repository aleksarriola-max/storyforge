import { Router } from 'express';

export function createProjectsRouter({ projectsService, requireAuth }) {
  const router = Router();

  router.post('/', requireAuth, (req, res) => {
    const { id, title } = req.body || {};
    if (!id) {
      return res.status(400).json({ error: 'id is required' });
    }
    const project = projectsService.ensureProject({ id, title });
    res.status(200).json({ project });
  });

  return router;
}

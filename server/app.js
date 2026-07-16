import express from 'express';
import { createDb } from './db/db.js';
import { createProvenanceService } from './services/provenanceService.js';
import { createProjectsService } from './services/projectsService.js';
import * as watsonxService from './services/watsonxService.js';
import { createBriefRouter } from './routes/brief.js';
import { createProjectsRouter } from './routes/projects.js';
import { createProvenanceRouter } from './routes/provenance.js';
import { loadOrCreateKeyPair, createSigningService } from './services/signingService.js';
import { loadUserStore } from './services/authService.js';
import { makeRequireAuth } from './middleware/requireAuth.js';

export function createApp({ db, signingService, userStore } = {}) {
  const resolvedDb = db || createDb();
  const provenanceService = createProvenanceService(resolvedDb);
  const projectsService = createProjectsService(resolvedDb);
  const resolvedSigning = signingService || createSigningService(loadOrCreateKeyPair());
  const requireAuth = makeRequireAuth(userStore || loadUserStore());

  const app = express();
  app.use(express.json());

  app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
  app.use('/api/projects', createProjectsRouter({ projectsService, requireAuth }));
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService, projectsService, requireAuth }));
  app.use('/api/provenance', createProvenanceRouter({ provenanceService, signingService: resolvedSigning, projectsService, requireAuth }));

  // Unmatched routes: JSON 404 instead of Express's default HTML page.
  app.use((req, res) => {
    res.status(404).json({ error: `Not found: ${req.method} ${req.path}` });
  });

  // Central error handler: any error thrown by middleware/routes (including
  // body-parser JSON errors) becomes a JSON response. Honor an error's own
  // status if it set one (e.g. 400 for malformed JSON), else 500.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    res.status(err.status || err.statusCode || 500).json({
      error: err.message || 'Internal server error',
    });
  });

  return app;
}

import express from 'express';
import { createDb } from './db/db.js';
import { createProvenanceService } from './services/provenanceService.js';
import * as watsonxService from './services/watsonxService.js';
import { createBriefRouter } from './routes/brief.js';
import { createProvenanceRouter } from './routes/provenance.js';

export function createApp({ db } = {}) {
  const resolvedDb = db || createDb();
  const provenanceService = createProvenanceService(resolvedDb);

  const app = express();
  app.use(express.json());

  app.get('/api/health', (req, res) => res.status(200).json({ status: 'ok' }));
  app.use('/api/brief', createBriefRouter({ watsonxService, provenanceService }));
  app.use('/api/provenance', createProvenanceRouter({ provenanceService }));

  return app;
}

import { app } from '@azure/functions';
import { buildHealthPayload } from '../liveDataCore.js';

app.http('health', {
  methods: ['GET'],
  authLevel: 'anonymous',
  route: 'health',
  handler: async () => ({
    status: 200,
    jsonBody: buildHealthPayload(),
  }),
});

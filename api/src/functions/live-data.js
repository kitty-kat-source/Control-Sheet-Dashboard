import { app } from '@azure/functions';
import {
  checkDashboardApiKey,
  fetchLatestWorkflowData,
  warnMissingEnv,
} from '../liveDataCore.js';

warnMissingEnv();

app.http('live-data', {
  methods: ['GET', 'OPTIONS'],
  authLevel: 'anonymous',
  route: 'live-data',
  handler: async (request, context) => {
    if (request.method === 'OPTIONS') {
      return { status: 204 };
    }

    const gate = checkDashboardApiKey(request.headers);
    if (!gate.ok) {
      return { status: gate.status, jsonBody: gate.body };
    }

    try {
      const result = await fetchLatestWorkflowData();
      return { status: 200, jsonBody: result };
    } catch (err) {
      context.error('[Live Sync Error]', err.message);
      return {
        status: 500,
        jsonBody: {
          success: false,
          live: false,
          source: 'error',
          error: err.message,
          message: err.message,
          data: [],
          timestamp: new Date().toISOString(),
        },
      };
    }
  },
});

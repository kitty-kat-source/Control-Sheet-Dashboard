import { app } from '@azure/functions';
import {
  checkDashboardApiKey,
  triggerIncompleteMailWebhook,
  warnMissingEnv,
} from '../liveDataCore.js';

warnMissingEnv();

app.http('send-incomplete-mail', {
  methods: ['POST', 'OPTIONS'],
  authLevel: 'anonymous',
  route: 'send-incomplete-mail',
  handler: async (request, context) => {
    if (request.method === 'OPTIONS') {
      return { status: 204 };
    }

    const gate = checkDashboardApiKey(request.headers);
    if (!gate.ok) {
      return { status: gate.status, jsonBody: gate.body };
    }

    try {
      const payload = await request.json();
      const upstream = await triggerIncompleteMailWebhook(payload || {});
      return {
        status: 200,
        jsonBody: {
          success: true,
          source: 'n8n_mail_webhook',
          ownerName: payload?.ownerName,
          incompleteCount: payload?.incompleteCount,
          upstreamStatus: upstream.statusCode,
          message: `Reminder queued for ${payload?.ownerName}`,
          timestamp: new Date().toISOString(),
        },
      };
    } catch (err) {
      context.error('[Mail Webhook Error]', err.message);
      const status =
        err.code === 'MAIL_NOT_CONFIGURED' || err.code === 'MAIL_BAD_PAYLOAD'
          ? 400
          : err.statusCode && err.statusCode < 600
            ? err.statusCode
            : 502;
      return {
        status,
        jsonBody: {
          success: false,
          error: err.message,
          message: err.message,
          timestamp: new Date().toISOString(),
        },
      };
    }
  },
});

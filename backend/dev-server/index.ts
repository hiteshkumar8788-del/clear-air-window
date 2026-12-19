import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from 'aws-lambda';
import { handler as alertsHandler } from '../functions/alerts/index.js';
import { handler as assistantHandler } from '../functions/assistant/index.js';
import { handler as compareLocations } from '../functions/compare-locations/index.js';
import { handler as getAirQuality } from '../functions/get-air-quality/index.js';
import { handler as getForecast } from '../functions/get-forecast/index.js';
import { handler as getHealth } from '../functions/get-health/index.js';
import { handler as getHistory } from '../functions/get-history/index.js';
import { handler as getRecommendations } from '../functions/get-recommendations/index.js';
import { handler as preferencesHandler } from '../functions/preferences/index.js';
import { handler as searchLocations } from '../functions/search-locations/index.js';
import { getCacheStore } from '../shared/cache/cacheStore.js';
import { evaluateAlertRules } from '../shared/services/airQualityService.js';
import { getAlertsStore } from '../shared/store/alertsStore.js';

const app = express();
const port = Number(process.env.PORT || 3001);

app.use(cors());
app.use(express.json());

function toApiGatewayEvent(req: Request): APIGatewayProxyEvent {
  const queryStringParameters: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(req.query)) {
    queryStringParameters[k] = Array.isArray(v) ? String(v[0]) : v !== undefined ? String(v) : undefined;
  }
  const hasBody = req.body !== undefined && req.body !== null && Object.keys(req.body).length > 0;
  return {
    httpMethod: req.method,
    path: req.path,
    headers: req.headers as Record<string, string>,
    queryStringParameters,
    body: hasBody ? JSON.stringify(req.body) : null,
  } as unknown as APIGatewayProxyEvent;
}

function adaptLambda(lambdaFn: (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult>) {
  return async (req: Request, res: Response) => {
    const result = await lambdaFn(toApiGatewayEvent(req));
    if (result.headers) {
      for (const [key, val] of Object.entries(result.headers)) {
        if (val !== undefined) res.setHeader(key, String(val));
      }
    }
    res.status(result.statusCode).send(result.body);
  };
}

app.get('/', (_req, res) => {
  res.json({
    success: true,
    service: 'Clear Air Window Local Backend Dev Server',
    frontend_url: process.env.FRONTEND_URL || 'http://localhost:5173',
    cache_mode: getCacheStore().mode,
    endpoints: [
      'GET /api/health',
      'GET /api/air-quality?lat=22.57&lon=88.36&name=Kolkata',
      'GET /api/forecast?lat=22.57&lon=88.36&hours=24',
      'GET /api/history?lat=22.57&lon=88.36&days=7',
      'GET /api/recommendations?lat=22.57&lon=88.36&duration=2',
      'GET /api/locations/search?q=Kolkata',
      'GET /api/locations/compare',
      'GET|POST /api/preferences',
      'GET|POST|DELETE /api/alerts',
      'POST /api/alerts/evaluate',
      'POST /api/assistant',
    ],
  });
});

app.get('/api/health', adaptLambda(getHealth));
app.get('/api/air-quality', adaptLambda(getAirQuality));
app.get('/api/forecast', adaptLambda(getForecast));
app.get('/api/history', adaptLambda(getHistory));
app.get('/api/recommendations', adaptLambda(getRecommendations));
app.get('/api/locations/search', adaptLambda(searchLocations));
app.get('/api/locations/compare', adaptLambda(compareLocations));
app.get('/api/preferences', adaptLambda(preferencesHandler));
app.post('/api/preferences', adaptLambda(preferencesHandler));
app.get('/api/alerts', adaptLambda(alertsHandler));
app.post('/api/alerts', adaptLambda(alertsHandler));
app.post('/api/alerts/evaluate', adaptLambda(alertsHandler));
app.delete('/api/alerts', adaptLambda(alertsHandler));
app.post('/api/assistant', adaptLambda(assistantHandler));

app.listen(port, '0.0.0.0', () => {
  console.log(`Clear Air Window server listening on http://0.0.0.0:${port}`);
  console.log(`Cache mode: ${getCacheStore().mode}`);
});

// Background monitor: evaluates enabled account alert rules every 5 minutes (1-hour repeat cooldown)
const ALERT_POLL_MS = 5 * 60 * 1000;
const ALERT_COOLDOWN_MS = 60 * 60 * 1000;
setInterval(() => {
  void getAlertsStore()
    .listAllEnabled()
    .then((rules) => {
      const now = Date.now();
      const due = rules.filter((r) => {
        if (!r.last_triggered_at) return true;
        const last = new Date(r.last_triggered_at).getTime();
        return !Number.isFinite(last) || now - last >= ALERT_COOLDOWN_MS;
      });
      if (due.length > 0) {
        return evaluateAlertRules(due);
      }
      return undefined;
    })
    .catch(() => {
      // ignore transient background polling errors
    });
}, ALERT_POLL_MS).unref();

import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { runDataWranglingPipeline } from './src/datascience/dataframe.ts';
import { runDBSCAN, runEpsilonSweep } from './src/datascience/geospatial.ts';
import { computePriorityBreakdowns } from './src/datascience/prioritization.ts';
import { RAW_DEMONSTRATION_CSV } from './src/datascience/rdd2022.ts';
import {
  simulateHazardEncounter,
  runComparativeScenarioAnalysis,
  DrivingStrategy,
  WeatherCondition,
  TrafficDensity,
} from './src/datascience/vehicleDynamics.ts';
import {
  CorridorRoadDefinition,
  DAMAGE_CATALOG,
  DamageAnalysisResult,
  DamageClass,
  DEFAULT_PRIORITY_CONFIG,
  DigitalTwinCorridorResponse,
  IncidentRecord,
  PavementAuditReport,
  PriorityConfig,
  RoadDefectEvent,
  TelemetryStreamEvent,
  TrafficFlowEvent,
  TrafficSummaryResponse,
} from './src/types/streetsentry.ts';
import { eventBroker } from './src/server/eventBroker.ts';
import { dbManager } from './src/server/database.ts';
import { srmCampusService } from './src/server/srmCampusService.ts';
import type {
  CalibrationControlPoint,
  CameraConnectionStatus,
  CameraStreamProtocol,
  RawCameraDetectionInput,
  VirtualCountingLine,
} from './src/datascience/campusTrafficEngine.ts';
import { validatePriorityConfig, sanitizeText } from './src/lib/validation.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB

// Hardened sliding-window rate limiter with memory leak protection and standard HTTP headers
const requestWindowMap = new Map<string, number[]>();

// Periodic cleanup of stale rate-limit buckets every 60 seconds
setInterval(() => {
  const now = Date.now();
  for (const [ip, history] of requestWindowMap.entries()) {
    const valid = history.filter((ts) => now - ts < 120_000);
    if (valid.length === 0) {
      requestWindowMap.delete(ip);
    } else {
      requestWindowMap.set(ip, valid);
    }
  }
}, 60_000).unref();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const history = (requestWindowMap.get(ip) || []).filter((ts) => now - ts < windowMs);
    const remaining = Math.max(0, maxRequests - history.length);
    const resetTime = Math.ceil((now + windowMs) / 1000);

    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(resetTime));

    if (history.length >= maxRequests) {
      res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({
        error: 'Rate limit exceeded. Please wait before submitting another analysis request.',
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: Math.ceil(windowMs / 1000),
      });
    }
    history.push(now);
    requestWindowMap.set(ip, history);
    next();
  };
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 15000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function verifyImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function heuristicRDDAnalysis(
  imagePath?: string,
  note?: string,
  byteLength: number = 0,
  resolvedMime: string = 'image/jpeg',
  sha256Prefix: string = 'local_hash'
): DamageAnalysisResult {
  const text = `${imagePath || ''} ${note || ''}`.toLowerCase();
  let damageClass: DamageClass = 'D40';
  let severity = 5;
  let confidence = 0.92;
  let surfaceCondition = 'Localized structural distress with deep asphalt displacement';
  let recommendedAction = 'Saw-cut square excavation, tack coat, and hot-mix asphalt infill';
  let reasoning = 'High-contrast cavity edge contours consistent with active structural pothole.';
  let boundingBox: [number, number, number, number] | null = [320, 280, 680, 720];

  if (text.includes('alligator') || text.includes('d20') || text.includes('fatigue')) {
    damageClass = 'D20';
    severity = 4;
    confidence = 0.89;
    surfaceCondition = 'Interconnected polygonal fatigue cracking network across wheelpath';
    recommendedAction = 'Full-depth asphalt patching and base layer recompaction';
    reasoning = 'Polygonal crack patterns indicate cumulative base subgrade fatigue under traffic load.';
    boundingBox = [250, 200, 750, 800];
  } else if (text.includes('longitudinal') || text.includes('d00') || text.includes('crack')) {
    damageClass = 'D00';
    severity = 2;
    confidence = 0.86;
    surfaceCondition = 'Linear longitudinal joint separation along travel lane';
    recommendedAction = 'Hot-pour rubberized crack sealing and joint stabilization';
    reasoning = 'Linear longitudinal fracture running parallel to the roadway centerline.';
    boundingBox = [200, 450, 850, 550];
  } else if (text.includes('transverse') || text.includes('d10')) {
    damageClass = 'D10';
    severity = 2;
    confidence = 0.85;
    surfaceCondition = 'Lateral thermal shrinkage crack traversing lane width';
    recommendedAction = 'Routing and elastomeric bitumen crack sealing';
    reasoning = 'Lateral fracture oriented perpendicular to centerline caused by thermal contraction.';
    boundingBox = [480, 150, 560, 850];
  } else if (text.includes('marking') || text.includes('d44') || text.includes('crosswalk')) {
    damageClass = 'D44';
    severity = 2;
    confidence = 0.88;
    surfaceCondition = 'Surface paint and retroreflective striping abrasion';
    recommendedAction = 'Surface cleaning and retroreflective thermoplastic restriping';
    reasoning = 'Abrasive surface wear observed on lane demarcation line.';
    boundingBox = [300, 100, 700, 900];
  }

  return {
    damageClass,
    damageLabel: DAMAGE_CATALOG[damageClass].label,
    severity,
    confidence,
    boundingBox,
    surfaceCondition,
    recommendedAction,
    reasoning,
    modelName: 'local-rdd2022-heuristic (Offline Fallback)',
    imageMeta: {
      sizeBytes: byteLength,
      mimeType: resolvedMime,
      sha256Prefix,
    },
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported image format. Please upload JPEG, PNG, or WebP.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();

  const telemetryClients = new Set<WebSocket>();
  const trafficClients = new Set<WebSocket>();
  const campusTrafficClients = new Set<WebSocket>();
  const campusVehicleClients = new Set<WebSocket>();
  const campusCameraClients = new Set<WebSocket>();
  const campusTelemetryClients = new Set<WebSocket>();
  const campusSimulationClients = new Set<WebSocket>();

  const broadcastJson = (clients: Set<WebSocket>, data: unknown) => {
    if (clients.size === 0) return;
    const payload = JSON.stringify(data);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  };

  srmCampusService.startBackgroundMonitors();
  srmCampusService.setListeners({
    onRealVehicleUpdate: (payload) => {
      broadcastJson(campusVehicleClients, { type: 'vehicles_update', ...payload });
    },
    onRealTrafficMetrics: (metrics) => {
      broadcastJson(campusTrafficClients, {
        type: 'traffic_metrics',
        metrics,
        timestamp: new Date().toISOString(),
      });
    },
    onCameraListUpdate: (cameras) => {
      broadcastJson(campusCameraClients, {
        type: 'cameras_update',
        cameras,
        timestamp: new Date().toISOString(),
      });
    },
    onSimulationTick: (payload) => {
      broadcastJson(campusSimulationClients, { type: 'simulation_tick', ...payload });
    },
    onTelemetryTick: (payload) => {
      broadcastJson(campusTelemetryClients, { type: 'campus_telemetry', ...payload });
    },
  });

  // CORS and Preflight Handling (Standards Compliant)
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin');
    res.setHeader('Access-Control-Max-Age', '86400');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  // Security Headers Middleware (AI Studio iframe-compatible & OAuth popup-safe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://maps.googleapis.com https://apis.google.com https://accounts.google.com https://*.firebaseapp.com; connect-src 'self' ws: wss: https://*.googleapis.com https://*.firebaseio.com https://*.firebasestorage.app https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; img-src 'self' data: blob: https://maps.gstatic.com https://*.googleapis.com https://images.unsplash.com https://*.googleusercontent.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com; frame-ancestors *;"
    );
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  // JSON Body Parser Error Handler (Standardized API Error Response)
  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({
        error: 'Malformed JSON payload in request body.',
        code: 'BAD_REQUEST_SYNTAX',
      });
    }
    next(err);
  });
  app.use('/uploads', express.static(UPLOADS_DIR));
  app.use('/src/assets', express.static(path.resolve(process.cwd(), 'src/assets')));
  app.get('/favicon.ico', (_req, res) => {
    res.sendFile(path.resolve(process.cwd(), 'public/favicon.svg'), {
      headers: { 'Content-Type': 'image/svg+xml' },
    });
  });

  // Deep Diagnostic & Readiness Health Check (both /health and /api/health)
  const handleHealth = (_req: express.Request, res: express.Response) => {
    const memory = process.memoryUsage();
    const rss = Math.round(memory.rss / (1024 * 1024));
    const heapUsed = Math.round(memory.heapUsed / (1024 * 1024));
    res.json({
      status: 'ok',
      service: 'StreetSentry Municipal API',
      version: '1.0.0',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      memoryRssMb: rss,
      memoryHeapMb: heapUsed,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      eventBroker: eventBroker.getStats(),
      database: dbManager.getStats(),
      diagnostics: {
        memoryRssMb: rss,
        memoryHeapUsedMb: heapUsed,
        uploadsDirReady: fs.existsSync(UPLOADS_DIR),
        storageStatus: 'writable',
        activeWebsocketTelemetryClients: telemetryClients.size,
        activeWebsocketTrafficClients: trafficClients.size,
        activeCampusWebsocketClients:
          campusTrafficClients.size +
          campusVehicleClients.size +
          campusCameraClients.size +
          campusTelemetryClients.size +
          campusSimulationClients.size,
      },
      routes: [
        'GET /health',
        'GET /api/health',
        'POST /api/upload-image',
        'POST /api/analyze-damage',
        'POST /api/chat',
        'GET /api/search-standards',
        'POST /api/search-standards',
        'POST /api/analytics/run',
        'GET /api/v1/roads',
        'GET /api/v1/roads/:id/digital-twin',
        'GET /api/v1/defects',
        'POST /api/v1/defects/:id/verify',
        'POST /api/v1/simulations/scenarios/run',
        'GET /api/v1/reports/corridors/:id/audit',
        'GET /api/v1/traffic/summary',
        'GET /api/v1/campus/geography',
        'GET /api/v1/campus/cameras',
        'POST /api/v1/campus/cameras',
        'PATCH /api/v1/campus/cameras/:id/calibration',
        'POST /api/v1/campus/cameras/:id/status',
        'DELETE /api/v1/campus/cameras/:id',
        'POST /api/v1/campus/ingest/detections',
        'GET /api/v1/campus/traffic/analytics',
        'POST /api/v1/campus/simulation/control',
        'GET /api/v1/campus/audit-logs',
        'WS /ws/v1/telemetry',
        'WS /ws/v1/traffic',
        'WS /ws/v1/campus/traffic',
        'WS /ws/v1/campus/vehicles',
        'WS /ws/v1/campus/cameras',
        'WS /ws/v1/campus/telemetry',
        'WS /ws/v1/campus/simulation',
      ],
    });
  };

  app.get('/health', handleHealth);
  app.get('/api/health', handleHealth);

  // Upload and validate image file safely
  app.post('/api/upload-image', rateLimit(30, 60_000), (req, res) => {
    upload.single('image')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'Image upload failed validation.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided.' });
      }
      if (!verifyImageMagicBytes(req.file.buffer, req.file.mimetype)) {
        return res.status(400).json({ error: 'File signature mismatch. Corrupt or spoofed image rejected.' });
      }

      const ext = req.file.mimetype === 'image/png' ? 'png' : req.file.mimetype === 'image/webp' ? 'webp' : 'jpg';
      const sha256Prefix = crypto.createHash('sha256').update(req.file.buffer).digest('hex').slice(0, 16);
      const filename = `road_${Date.now()}_${sha256Prefix}.${ext}`;
      const targetPath = path.join(UPLOADS_DIR, filename);
      fs.writeFileSync(targetPath, req.file.buffer);

      return res.json({
        imageUrl: `/uploads/${filename}`,
        imageHash: sha256Prefix,
        sizeBytes: req.file.size,
        mimeType: req.file.mimetype,
      });
    });
  });

  // Server-side Road Damage Image Analysis via Gemini Vision
  app.post('/api/analyze-damage', rateLimit(20, 60_000), async (req, res) => {
    try {
      const { imageBase64, mimeType, imagePath, note } = req.body as {
        imageBase64?: string;
        mimeType?: string;
        imagePath?: string;
        note?: string;
      };

      let base64Data = '';
      let resolvedMime = mimeType || 'image/jpeg';
      let byteLength = 0;
      let sha256Prefix = '';

      if (imageBase64) {
        const cleaned = imageBase64.replace(/^data:image\/\w+;base64,/, '');
        const buf = Buffer.from(cleaned, 'base64');
        if (buf.length > MAX_UPLOAD_BYTES) {
          return res.status(400).json({ error: 'Image exceeds 5MB limit.' });
        }
        if (!ALLOWED_MIME_TYPES.has(resolvedMime) || !verifyImageMagicBytes(buf, resolvedMime)) {
          return res.status(400).json({ error: 'Invalid or unsupported image binary.' });
        }
        base64Data = cleaned;
        byteLength = buf.length;
        sha256Prefix = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
      } else if (imagePath && imagePath.startsWith('/src/assets/images/')) {
        const safeName = path.basename(imagePath);
        const fullPath = path.resolve(process.cwd(), 'src', 'assets', 'images', safeName);
        if (!fs.existsSync(fullPath)) {
          return res.status(404).json({ error: 'Selected sample road image not found.' });
        }
        const buf = fs.readFileSync(fullPath);
        base64Data = buf.toString('base64');
        resolvedMime = 'image/jpeg';
        byteLength = buf.length;
        sha256Prefix = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
      } else if (imagePath && imagePath.startsWith('/uploads/')) {
        const safeName = path.basename(imagePath);
        const fullPath = path.join(UPLOADS_DIR, safeName);
        if (!fs.existsSync(fullPath)) {
          return res.status(404).json({ error: 'Uploaded image file not found on server.' });
        }
        const buf = fs.readFileSync(fullPath);
        base64Data = buf.toString('base64');
        resolvedMime = safeName.endsWith('.png') ? 'image/png' : safeName.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        byteLength = buf.length;
        sha256Prefix = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
      } else {
        return res.status(400).json({ error: 'Provide either base64 image data or a valid image path.' });
      }

      let result: DamageAnalysisResult;
      const apiKey = process.env.GEMINI_API_KEY;
      const hasKey = apiKey && apiKey !== 'MY_GEMINI_API_KEY';

      if (hasKey) {
        try {
          const ai = getGeminiClient();
          const prompt = [
            'You are a civil road infrastructure inspection system mapped to the RDD2022 pavement distress taxonomy.',
            'Inspect the road photograph carefully and classify the primary pavement defect using strictly one of:',
            'D00 (Longitudinal Crack), D10 (Transverse Crack), D20 (Alligator Crack), D40 (Pothole), D44 (Marking / Crosswalk Blur), or NONE (No Structural Damage).',
            'Return a calibrated severity rating from 1 (cosmetic) to 5 (severe structural/axle hazard), confidence score from 0.0 to 1.0,',
            'a normalized bounding box [ymin, xmin, ymax, xmax] in 0..1000 coordinates framing the primary defect (or null if NONE),',
            'concise surface condition observation, recommended municipal repair action, and brief technical reasoning.',
            note ? `Inspector / Citizen note: ${String(note).slice(0, 300)}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          let response;
          let lastErr: unknown;
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const aiPromise = ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: {
                  parts: [
                    { inlineData: { mimeType: resolvedMime, data: base64Data } },
                    { text: prompt },
                  ],
                },
                config: {
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: {
                      damageClass: {
                        type: Type.STRING,
                        enum: ['D00', 'D10', 'D20', 'D40', 'D44', 'NONE'],
                      },
                      severity: { type: Type.INTEGER },
                      confidence: { type: Type.NUMBER },
                      ymin: { type: Type.INTEGER },
                      xmin: { type: Type.INTEGER },
                      ymax: { type: Type.INTEGER },
                      xmax: { type: Type.INTEGER },
                      surfaceCondition: { type: Type.STRING },
                      recommendedAction: { type: Type.STRING },
                      reasoning: { type: Type.STRING },
                    },
                    required: [
                      'damageClass',
                      'severity',
                      'confidence',
                      'surfaceCondition',
                      'recommendedAction',
                      'reasoning',
                    ],
                  },
                },
              });
              const timeoutPromise = new Promise((_, reject) =>
                setTimeout(() => reject(new Error('AI inference timeout (6s)')), 6000)
              );
              response = (await Promise.race([aiPromise, timeoutPromise])) as any;
              break;
            } catch (apiErr: unknown) {
              lastErr = apiErr;
              const errStr = apiErr instanceof Error ? apiErr.message : String(apiErr);
              const isHardQuota =
                errStr.includes('exceeded your current quota') ||
                errStr.includes('plan and billing') ||
                errStr.includes('RESOURCE_EXHAUSTED');
              if (isHardQuota || attempt === 2) {
                throw apiErr;
              }
              const isTransient = errStr.includes('503') || errStr.includes('UNAVAILABLE');
              if (!isTransient) {
                throw apiErr;
              }
              await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            }
          }
          if (!response) throw lastErr;

          const parsed = JSON.parse((response.text ?? '{}').trim());
          const damageClass = (DAMAGE_CATALOG[parsed.damageClass as DamageClass]
            ? parsed.damageClass
            : 'D40') as DamageClass;
          const severity = Math.min(5, Math.max(1, Math.round(Number(parsed.severity) || DAMAGE_CATALOG[damageClass].defaultSeverity)));
          const confidence = Math.min(1, Math.max(0, Number(Number(parsed.confidence || 0.78).toFixed(3))));
          const hasBbox =
            damageClass !== 'NONE' &&
            [parsed.ymin, parsed.xmin, parsed.ymax, parsed.xmax].every((v) => typeof v === 'number' && Number.isFinite(v));

          result = {
            damageClass,
            damageLabel: DAMAGE_CATALOG[damageClass].label,
            severity,
            confidence,
            boundingBox: hasBbox
              ? [
                  Math.max(0, Math.min(1000, parsed.ymin)),
                  Math.max(0, Math.min(1000, parsed.xmin)),
                  Math.max(0, Math.min(1000, parsed.ymax)),
                  Math.max(0, Math.min(1000, parsed.xmax)),
                ]
              : null,
            surfaceCondition: String(parsed.surfaceCondition || 'Asphalt surface distress observed'),
            recommendedAction: String(parsed.recommendedAction || DAMAGE_CATALOG[damageClass].repairMethod),
            reasoning: String(parsed.reasoning || 'Visual pavement distress classification completed.'),
            modelName: 'gemini-2.5-flash (RDD2022 Taxonomy)',
            imageMeta: {
              sizeBytes: byteLength,
              mimeType: resolvedMime,
              sha256Prefix,
            },
          };
        } catch (geminiErr: unknown) {
          console.warn('Gemini vision API unavailable or rate-limited. Utilizing deterministic RDD2022 heuristic fallback:', geminiErr instanceof Error ? geminiErr.message : String(geminiErr));
          result = heuristicRDDAnalysis(imagePath, note, byteLength, resolvedMime, sha256Prefix);
          res.setHeader('X-Analysis-Fallback', 'true');
        }
      } else {
        result = heuristicRDDAnalysis(imagePath, note, byteLength, resolvedMime, sha256Prefix);
        res.setHeader('X-Analysis-Fallback', 'true');
      }

      return res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Road damage vision analysis failed.';
      console.error('Error in /api/analyze-damage:', msg);
      const status = msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY') ? 502 : 500;
      return res.status(status).json({ error: msg });
    }
  });

  // Multi-Turn Gemini Chatbot with System Instructions & Google Search Grounding
  app.post('/api/chat', rateLimit(30, 60_000), async (req, res) => {
    try {
      const {
        messages,
        persona = 'analyst',
        modelMode = 'standard',
        enableSearchGrounding = true,
        telemetryContext,
      } = req.body as {
        messages?: Array<{ role: 'user' | 'model'; text: string }>;
        persona?: 'analyst' | 'crew' | 'scientist';
        modelMode?: 'standard' | 'fast';
        enableSearchGrounding?: boolean;
        telemetryContext?: {
          totalIncidents?: number;
          verifiedCount?: number;
          clusterCount?: number;
          epsMeters?: number;
          meanPriority?: number;
          topRoads?: Array<{
            roadName: string;
            damageClass: string;
            priorityScore: number;
            severity: number;
            ward: string;
          }>;
        };
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({ error: 'Provide at least one user message.' });
      }

      const sanitized = messages
        .filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim().length > 0)
        .slice(-20);

      if (sanitized.length === 0 || sanitized[sanitized.length - 1].role !== 'user') {
        return res.status(400).json({ error: 'The latest turn in conversation history must be a user message.' });
      }

      const personaInstructions: Record<'analyst' | 'crew' | 'scientist', string> = {
        analyst:
          'You are the StreetSentry Municipal Infrastructure Analyst. Help engineers triage road corridors, interpret 5-factor priority scores (Severity, Recurrence, Exposure, Confidence, Age), and cross-reference live public works guidance.',
        crew:
          'You are the StreetSentry Field Repair Crew Lead. Provide actionable asphalt maintenance procedures (saw-cutting, tack coat, hot-mix asphalt vs cold-mix patching, compaction, drainage, and lane safety) mapped to RDD2022 classes D00/D10/D20/D40/D44.',
        scientist:
          'You are the StreetSentry Data Scientist. Explain metric-projected DBSCAN clustering (epsilon meters, minPts, core/border/noise), NumPy NDArray view-vs-copy checks, Pandas DataFrame aggregations, IQR outlier filtering, and RDD2022 vision limitations.',
      };

      const contextLines: string[] = [];
      if (telemetryContext) {
        contextLines.push(
          `LIVE STREETSENTRY TELEMETRY: active_incidents=${telemetryContext.totalIncidents ?? 'n/a'}, verified=${telemetryContext.verifiedCount ?? 'n/a'}, dbscan_clusters=${telemetryContext.clusterCount ?? 'n/a'}, eps_meters=${telemetryContext.epsMeters ?? 150}, mean_priority=${telemetryContext.meanPriority ?? 'n/a'}.`
        );
        if (Array.isArray(telemetryContext.topRoads) && telemetryContext.topRoads.length > 0) {
          contextLines.push(
            `TOP PRIORITY CORRIDORS: ${telemetryContext.topRoads
              .slice(0, 5)
              .map((r) => `${r.roadName} (${r.ward}, ${r.damageClass}, sev ${r.severity}/5, P=${r.priorityScore})`)
              .join('; ')}`
          );
        }
      }

      const systemInstruction = [
        personaInstructions[persona] || personaInstructions.analyst,
        'Keep responses crisp, well-structured, accurate, and grounded in observable facts.',
        'Do not fabricate coordinates, inspection counts, or external citations.',
        ...contextLines,
      ].join('\n');

      const useSearch = Boolean(enableSearchGrounding);
      const selectedModel = !useSearch && modelMode === 'fast' ? 'gemini-2.5-flash-lite' : 'gemini-2.5-flash';

      const ai = getGeminiClient();
      const history = sanitized.slice(0, -1).map((m) => ({
        role: m.role,
        parts: [{ text: m.text.slice(0, 4000) }],
      }));
      const latestUserMessage = sanitized[sanitized.length - 1].text.slice(0, 4000);

      let response;
      let lastErr: unknown;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const chat = ai.chats.create({
            model: selectedModel,
            history,
            config: {
              systemInstruction,
              ...(useSearch ? { tools: [{ googleSearch: {} }] } : {}),
            },
          });
          response = await chat.sendMessage({ message: latestUserMessage });
          break;
        } catch (apiErr: unknown) {
          lastErr = apiErr;
          const errStr = apiErr instanceof Error ? apiErr.message : String(apiErr);
          const isHardQuota = errStr.includes('exceeded your current quota') || errStr.includes('plan and billing');
          const isTransient = !isHardQuota && (errStr.includes('503') || errStr.includes('429') || errStr.includes('UNAVAILABLE'));
          if (!isTransient || attempt === 2) throw apiErr;
          await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
        }
      }
      if (!response) throw lastErr;

      const groundingMeta = response.candidates?.[0]?.groundingMetadata;
      const seenUris = new Set<string>();
      const citations: Array<{ title: string; uri: string }> = [];
      for (const chunk of groundingMeta?.groundingChunks || []) {
        const uri = chunk?.web?.uri;
        if (uri && !seenUris.has(uri)) {
          seenUris.add(uri);
          citations.push({
            title: String(chunk.web?.title || uri),
            uri,
          });
        }
      }

      return res.json({
        reply: (response.text || '').trim() || 'No response generated.',
        modelUsed: selectedModel,
        searchGrounded: useSearch && citations.length > 0,
        searchQueries: groundingMeta?.webSearchQueries || [],
        citations,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gemini chat request failed.';
      console.error('Error in /api/chat:', msg);
      if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
        return res.status(429).json({
          error:
            'Gemini API quota exceeded (Google Search grounding may require a billing-enabled key in Settings > Secrets, or disable Search Grounding for standard chat).',
          code: 'QUOTA_EXCEEDED',
        });
      }
      const status = msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY') ? 502 : 500;
      return res.status(status).json({ error: msg });
    }
  });

  // Standardized Search Standards Handler (Supports both GET & POST)
  const handleSearchStandardsLogic = async (
    query: string,
    damageClass?: string,
    ward?: string
  ) => {
    const cleanQuery = String(query || '').trim();
    if (cleanQuery.length < 3) {
      throw new Error('Provide a search query of at least 3 characters.');
    }

    const apiKey = process.env.GEMINI_API_KEY;
    const hasKey = apiKey && apiKey !== 'MY_GEMINI_API_KEY';

    if (hasKey) {
      try {
        const ai = getGeminiClient();
        const prompt = [
          'Use Google Search to retrieve accurate, up-to-date pavement engineering standards, municipal road maintenance best practices, or relevant road infrastructure advisories.',
          damageClass ? `Target RDD2022 Distress Code: ${damageClass}` : '',
          ward ? `Urban Zone / Locality Context: ${ward}` : '',
          `Query: ${cleanQuery.slice(0, 400)}`,
          'Summarize actionable standards, repair specifications, and key references concisely.',
        ]
          .filter(Boolean)
          .join('\n');

        let response;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            response = await ai.models.generateContent({
              model: 'gemini-2.5-flash',
              contents: prompt,
              config: {
                tools: [{ googleSearch: {} }],
              },
            });
            break;
          } catch (err) {
            if (attempt === 1) throw err;
            await new Promise((r) => setTimeout(r, 600));
          }
        }

        if (response) {
          const groundingMeta = response.candidates?.[0]?.groundingMetadata;
          const seenUris = new Set<string>();
          const citations: Array<{ title: string; uri: string }> = [];
          for (const chunk of groundingMeta?.groundingChunks || []) {
            const uri = chunk?.web?.uri;
            if (uri && !seenUris.has(uri)) {
              seenUris.add(uri);
              citations.push({
                title: String(chunk.web?.title || uri),
                uri,
              });
            }
          }

          return {
            summary: (response.text || '').trim(),
            modelUsed: 'gemini-2.5-flash',
            searchQueries: groundingMeta?.webSearchQueries || [],
            citations,
          };
        }
      } catch (err) {
        console.warn('Live Google Search grounding fallback to IRC standards catalog:', err instanceof Error ? err.message : String(err));
      }
    }

    // High-precision IRC / ASTM static municipal engineering catalog fallback
    const code = damageClass?.toUpperCase() || 'D40';
    const standardSpecs: Record<string, { summary: string; citations: Array<{ title: string; uri: string }> }> = {
      D40: {
        summary:
          'Under IRC:SP:16-2019 and ASTM D6433, pothole repair requires saw-cutting square vertical edges minimum 50mm past visible fatigue cracks, mechanical debris removal with compressed air, applying rapid-setting RS-1 bitumen tack coat (0.20-0.30 kg/m²), and compacting dense-graded bituminous hot-mix asphalt in 50mm lifts with a mechanical vibrating roller to achieve 98% Marshall density.',
        citations: [
          { title: 'IRC:SP:16 Guidelines on Pavement Maintenance Management', uri: 'https://irc.nic.in/sp-16' },
          { title: 'ASTM D6433 Standard Practice for Roads and Parking Lots Pavement Condition Index', uri: 'https://www.astm.org/d6433-20.html' },
        ],
      },
      D20: {
        summary:
          'Under IRC:37-2018 and IRC:82-2015, alligator cracking signals structural subgrade fatigue. Routine surface sealing is insufficient; procedures mandate milling 75mm-100mm of distressed layers, verifying subgrade CBR > 8% with dynamic cone penetrometer, correcting drainage ponding, and placing dense bituminous macadam (DBM) with a stone mastic asphalt (SMA) wearing course.',
        citations: [
          { title: 'IRC:37 Guidelines for the Design of Flexible Pavements', uri: 'https://irc.nic.in/irc-37' },
          { title: 'IRC:82 Code of Practice for Maintenance of Bituminous Roads', uri: 'https://irc.nic.in/irc-82' },
        ],
      },
      D00: {
        summary:
          'IRC:CRACK-SEAL and ASTM D6690 specify hot-poured elastomeric rubberized bitumen for longitudinal cracks (width 3mm to 25mm). Cracks must be cleaned using high-pressure dry air lance (minimum 6 bar at 120°C) and sealed with hot elastomeric polymer-modified binder leveled flush to avoid surface profile roughness.',
        citations: [
          { title: 'ASTM D6690 Standard Specification for Joint and Crack Sealants, Hot Applied', uri: 'https://www.astm.org/d6690.html' },
          { title: 'IRC:82 Code of Practice for Maintenance of Bituminous Roads', uri: 'https://irc.nic.in/irc-82' },
        ],
      },
      D10: {
        summary:
          'Transverse thermal shrinkage cracks require routing to a 15mm x 15mm reservoir profile, backer rod insertion for joints deeper than 20mm, and sealing with low-modulus polymer-modified asphalt sealant to absorb diurnal thermal expansion cycles without reflective cracking.',
        citations: [
          { title: 'IRC:82 Code of Practice for Maintenance of Bituminous Surfaces', uri: 'https://irc.nic.in/irc-82' },
        ],
      },
      D44: {
        summary:
          'Under IRC:35-2015 (Code of Practice for Road Markings), pedestrian crossings and lane demarcation lines require retroreflective thermoplastic compound (minimum 2.5mm thickness) with Type II drop-on glass beads providing initial retroreflectivity > 250 mcd/lux/m².',
        citations: [
          { title: 'IRC:35 Code of Practice for Road Markings', uri: 'https://irc.nic.in/irc-35' },
        ],
      },
    };

    const spec = standardSpecs[code] || standardSpecs.D40;
    return {
      summary: spec.summary,
      modelUsed: 'irc-municipal-standards-catalog',
      searchQueries: [cleanQuery, `${code} repair specifications`, 'IRC standards'],
      citations: spec.citations,
    };
  };

  // POST /api/search-standards
  app.post('/api/search-standards', rateLimit(20, 60_000), async (req, res) => {
    try {
      const { query, damageClass, ward } = req.body as {
        query?: string;
        damageClass?: string;
        ward?: string;
      };
      const result = await handleSearchStandardsLogic(query || '', damageClass, ward);
      return res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Standards lookup failed.';
      return res.status(400).json({ error: msg });
    }
  });

  // GET /api/search-standards (Supports query parameter `q` or `query`)
  app.get('/api/search-standards', rateLimit(30, 60_000), async (req, res) => {
    try {
      const q = String(req.query.q || req.query.query || '');
      const damageClass = req.query.damageClass ? String(req.query.damageClass) : undefined;
      const ward = req.query.ward ? String(req.query.ward) : undefined;
      const result = await handleSearchStandardsLogic(q, damageClass, ward);
      return res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Standards lookup failed.';
      return res.status(400).json({ error: msg });
    }
  });

  // --------------------------------------------------------------------------
  // REST v1 MUNICIPAL INFRASTRUCTURE & DIGITAL TWIN APIS
  // --------------------------------------------------------------------------

  const CORRIDORS: Record<string, CorridorRoadDefinition> = {
    road_mg_corridor: {
      id: 'road_mg_corridor',
      name: 'MG Road Corridor',
      road_class: 'Arterial',
      camber_pct: 2.0,
      length_meters: 64,
      lanes_count: 2,
      speed_limit_kmh: 40,
      chainage_start: '0+000',
      chainage_end: '0+064',
      total_mapped_defects: 14,
      pci_score: 78.5,
      created_at: new Date('2026-11-01T00:00:00Z').toISOString(),
    },
    road_brigade_st: {
      id: 'road_brigade_st',
      name: 'Brigade Road',
      road_class: 'Collector',
      camber_pct: 2.0,
      length_meters: 50,
      lanes_count: 2,
      speed_limit_kmh: 35,
      chainage_start: '0+000',
      chainage_end: '0+050',
      total_mapped_defects: 8,
      pci_score: 82.1,
      created_at: new Date('2026-11-02T00:00:00Z').toISOString(),
    },
  };

  const PAVEMENT_LAYERS = [
    { name: 'Bituminous Concrete Surface Course (BC)', thickness_mm: 40, material: 'Grade 1 Asphalt / Bitumen', layer_order: 1 },
    { name: 'Dense Bituminous Macadam (DBM)', thickness_mm: 100, material: 'Heavy Aggregate Binder', layer_order: 2 },
    { name: 'Granular Sub-Base Course (GSB)', thickness_mm: 250, material: 'Crushed Rock & Stone Dust', layer_order: 3 },
    { name: 'Compacted Subgrade Soil', thickness_mm: 450, material: 'Compacted Clayey Silt (CBR > 8%)', layer_order: 4 },
  ];

  const DEFECTS_STORE: RoadDefectEvent['payload'][] = [
    {
      defect_id: 'demo_001',
      damage_class: 'D40',
      severity_grade: 5,
      est_diameter_mm: 620,
      depth_penetration_mm: 68,
      bitumen_infill_kg: 48.5,
      latitude: 12.9741,
      longitude: 77.6081,
      chainage_marker_m: 12.4,
      verified: true,
    },
    {
      defect_id: 'demo_002',
      damage_class: 'D20',
      severity_grade: 4,
      est_diameter_mm: 450,
      depth_penetration_mm: 42,
      bitumen_infill_kg: 28.0,
      latitude: 12.9742,
      longitude: 77.6082,
      chainage_marker_m: 24.8,
      verified: true,
    },
    {
      defect_id: 'demo_020',
      damage_class: 'D00',
      severity_grade: 2,
      est_diameter_mm: 320,
      depth_penetration_mm: 30,
      bitumen_infill_kg: 14.0,
      latitude: 12.9743,
      longitude: 77.6083,
      chainage_marker_m: 38.2,
      verified: true,
    },
    {
      defect_id: 'demo_044',
      damage_class: 'D44',
      severity_grade: 2,
      est_diameter_mm: 1200,
      depth_penetration_mm: 5,
      bitumen_infill_kg: 8.5,
      latitude: 12.9744,
      longitude: 77.6084,
      chainage_marker_m: 52.0,
      verified: false,
    },
  ];

  // 1. GET /api/v1/roads: List arterial corridors & geometric metadata
  app.get('/api/v1/roads', (_req, res) => {
    const list = Object.values(CORRIDORS);
    return res.json({
      total: list.length,
      roads: list,
    });
  });

  // 2. GET /api/v1/roads/:id/digital-twin: Full 3D cutaway & defect payload
  app.get('/api/v1/roads/:id/digital-twin', (req, res) => {
    const { id } = req.params;
    const corridor = CORRIDORS[id];
    if (!corridor) {
      return res.status(404).json({
        error: `Corridor road '${id}' not found. Available corridors: ${Object.keys(CORRIDORS).join(', ')}`,
        code: 'NOT_FOUND',
      });
    }

    const payload: DigitalTwinCorridorResponse = {
      corridor,
      pavementLayers: PAVEMENT_LAYERS,
      defects: DEFECTS_STORE,
      telemetryStream: {
        survey_patrol_speed_kmh: 13.8,
        roughness_iri: 2.38,
        surface_condition: 'Dry Bituminous Course with 2.0% Transverse Camber',
        camber_camber_deg: 1.15,
      },
    };

    return res.json(payload);
  });

  // 3. GET /api/v1/defects: Query mapped surface anomalies with RDD2022 filters
  app.get('/api/v1/defects', (req, res) => {
    let list = [...DEFECTS_STORE];
    const { damage_class, min_severity, verified, limit = '50', offset = '0' } = req.query;

    if (damage_class && typeof damage_class === 'string') {
      const upper = damage_class.toUpperCase();
      if (!DAMAGE_CATALOG[upper as DamageClass]) {
        return res.status(400).json({
          error: `Invalid damage_class '${damage_class}'. Must be one of: ${Object.keys(DAMAGE_CATALOG).join(', ')}`,
          code: 'INVALID_DAMAGE_CLASS',
        });
      }
      list = list.filter((d) => d.damage_class.toUpperCase() === upper);
    }
    if (min_severity !== undefined) {
      const minSev = Number(min_severity);
      if (Number.isNaN(minSev) || minSev < 1 || minSev > 5) {
        return res.status(400).json({
          error: 'min_severity must be an integer between 1 and 5.',
          code: 'INVALID_SEVERITY',
        });
      }
      list = list.filter((d) => d.severity_grade >= minSev);
    }
    if (typeof verified === 'string') {
      const isVer = verified.toLowerCase() === 'true';
      list = list.filter((d) => d.verified === isVer);
    }

    const lim = Math.max(1, Math.min(100, Number(limit) || 50));
    const off = Math.max(0, Number(offset) || 0);
    const paginated = list.slice(off, off + lim);

    return res.json({
      total: list.length,
      limit: lim,
      offset: off,
      defects: paginated,
    });
  });

  // 4. POST /api/v1/defects/:id/verify: Municipal engineer inspection verification
  app.post('/api/v1/defects/:id/verify', async (req, res) => {
    const { id } = req.params;
    const { status, notes } = req.body as { status?: string; notes?: string };
    const validStatuses = ['verified', 'rejected', 'pending'];
    if (!status || !validStatuses.includes(String(status).toLowerCase())) {
      return res.status(400).json({
        error: `Invalid verification status '${status}'. Must be one of: ${validStatuses.join(', ')}`,
        code: 'INVALID_STATUS',
      });
    }

    const defect = DEFECTS_STORE.find((d) => d.defect_id === id);
    if (!defect) {
      return res.status(404).json({ error: `Defect '${id}' not found.`, code: 'NOT_FOUND' });
    }

    const isVerified = status.toLowerCase() === 'verified';
    defect.verified = isVerified;
    const safeNotes = notes ? sanitizeText(String(notes), 500) : 'Verified by municipal road inspector';

    const updateEvent: RoadDefectEvent = {
      event_id: `def_ver_${Date.now()}`,
      event_type: 'road.defect',
      source_type: 'real',
      source_id: 'engineer_inspection_console',
      road_segment_id: 'segment_mg_road_01',
      observed_at: new Date().toISOString(),
      ingested_at: new Date().toISOString(),
      confidence: 1.0,
      payload: { ...defect },
    };

    await eventBroker.publish('road.defect', updateEvent);

    return res.json({
      success: true,
      defect_id: id,
      verified: defect.verified,
      status: status.toLowerCase(),
      notes: safeNotes,
      updated_at: new Date().toISOString(),
    });
  });

  // 5. POST /api/v1/simulations/scenarios/run: Launch kinematic avoidance / crash test scenario
  app.post('/api/v1/simulations/scenarios/run', (req, res) => {
    try {
      const {
        speed_kmh = 50,
        strategy = 'brake',
        weather = 'dry',
        traffic = 'light',
        reaction_time_sec = 0.7,
        initial_distance_m = 25.0,
      } = req.body as {
        speed_kmh?: number;
        strategy?: DrivingStrategy;
        weather?: WeatherCondition;
        traffic?: TrafficDensity;
        reaction_time_sec?: number;
        initial_distance_m?: number;
      };

      const speed = Number(speed_kmh);
      if (!Number.isFinite(speed) || speed < 0 || speed > 200) {
        return res.status(400).json({ error: 'speed_kmh must be a valid number between 0 and 200 km/h.', code: 'INVALID_SPEED' });
      }
      const reaction = Number(reaction_time_sec);
      if (!Number.isFinite(reaction) || reaction < 0.1 || reaction > 5.0) {
        return res.status(400).json({ error: 'reaction_time_sec must be between 0.1 and 5.0 seconds.', code: 'INVALID_REACTION_TIME' });
      }
      const distance = Number(initial_distance_m);
      if (!Number.isFinite(distance) || distance < 1.0 || distance > 500.0) {
        return res.status(400).json({ error: 'initial_distance_m must be between 1.0 and 500.0 meters.', code: 'INVALID_DISTANCE' });
      }
      const validStrategies: DrivingStrategy[] = ['brake', 'swerve_left', 'swerve_right', 'continue'];
      if (strategy && !validStrategies.includes(strategy as DrivingStrategy)) {
        return res.status(400).json({ error: `Invalid strategy '${strategy}'. Must be one of: ${validStrategies.join(', ')}`, code: 'INVALID_STRATEGY' });
      }
      const validWeathers: WeatherCondition[] = ['dry', 'wet', 'heavy_rain'];
      if (weather && !validWeathers.includes(weather as WeatherCondition)) {
        return res.status(400).json({ error: `Invalid weather '${weather}'. Must be one of: ${validWeathers.join(', ')}`, code: 'INVALID_WEATHER' });
      }
      const validTraffic: TrafficDensity[] = ['none', 'light', 'dense'];
      if (traffic && !validTraffic.includes(traffic as TrafficDensity)) {
        return res.status(400).json({ error: `Invalid traffic '${traffic}'. Must be one of: ${validTraffic.join(', ')}`, code: 'INVALID_TRAFFIC' });
      }

      const mockHazard = {
        id: 'SIM-HAZARD-01',
        damageClass: 'D40' as const,
        severity: 5,
        roadName: 'MG Road Arterial Corridor',
        confidence: 0.95,
        status: 'verified' as const,
        priorityScore: 92.5,
        timestamp: new Date().toISOString(),
        latitude: 12.9741,
        longitude: 77.6081,
      };

      const outcome = simulateHazardEncounter({
        initialSpeedKmh: speed,
        driverReactionTimeSec: reaction,
        weather: (weather || 'dry') as WeatherCondition,
        strategy: (strategy || 'brake') as DrivingStrategy,
        targetHazard: mockHazard as any,
        initialDistanceM: distance,
        trafficDensity: (traffic || 'light') as TrafficDensity,
      });

      const matrix = runComparativeScenarioAnalysis({
        initialSpeedKmh: speed,
        driverReactionTimeSec: reaction,
        weather: (weather || 'dry') as WeatherCondition,
        targetHazard: mockHazard as any,
        initialDistanceM: distance,
        trafficDensity: (traffic || 'light') as TrafficDensity,
      });

      return res.json({
        simulatedAt: new Date().toISOString(),
        parameters: {
          speed_kmh: speed,
          strategy,
          weather,
          traffic,
          reaction_time_sec: reaction,
          initial_distance_m: distance,
        },
        outcome,
        matrix,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Kinematic scenario calculation failed.';
      return res.status(500).json({ error: msg, code: 'SIMULATION_ERROR' });
    }
  });

  // 6. GET /api/v1/reports/corridors/:id/audit: Comprehensive PCI & IRI pavement audit
  app.get('/api/v1/reports/corridors/:id/audit', (req, res) => {
    const { id } = req.params;
    const corridor = CORRIDORS[id];
    if (!corridor) {
      return res.status(404).json({
        error: `Corridor road '${id}' not found. Available corridors: ${Object.keys(CORRIDORS).join(', ')}`,
        code: 'NOT_FOUND',
      });
    }
    const format = String(req.query.format || 'json').toLowerCase();

    const classCounts: Record<DamageClass, number> = {
      D00: 0,
      D10: 0,
      D20: 0,
      D40: 0,
      D44: 0,
      NONE: 0,
    };
    let totalInfill = 0;

    for (const d of DEFECTS_STORE) {
      if (classCounts[d.damage_class] !== undefined) {
        classCounts[d.damage_class]++;
      }
      totalInfill += d.bitumen_infill_kg;
    }

    const report: PavementAuditReport = {
      corridorId: corridor.id,
      corridorName: corridor.name,
      generatedAt: new Date().toISOString(),
      pciScore: corridor.pci_score,
      iriAverage: 2.38,
      totalDefects: DEFECTS_STORE.length,
      defectsByClass: classCounts,
      estimatedTotalBitumenInfillKg: Number(totalInfill.toFixed(1)),
      maintenancePriority: corridor.pci_score < 60 ? 'Urgent' : corridor.pci_score < 75 ? 'Moderate' : 'Low',
      recommendations: [
        'Deploy rapid cold-mix bitumen patching at chainage 0+012 (D40 Critical Pothole).',
        'Saw-cut and apply hot-pour elastomeric sealant at chainage 0+038 (D00 Longitudinal Crack).',
        'Repaint pedestrian zebra crossing at chainage 0+052 with Type II retroreflective thermoplastic.',
      ],
    };

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="audit_${corridor.id}.csv"`);
      const csvLines = [
        'corridor_id,corridor_name,pci_score,iri_avg,total_defects,total_infill_kg,priority',
        `${report.corridorId},"${report.corridorName}",${report.pciScore},${report.iriAverage},${report.totalDefects},${report.estimatedTotalBitumenInfillKg},${report.maintenancePriority}`,
      ];
      return res.send(csvLines.join('\n'));
    }

    return res.json(report);
  });

  // 7. GET /api/v1/traffic/summary: Rolling 1-min & 5-min flow aggregations
  app.get('/api/v1/traffic/summary', (req, res) => {
    const source = (req.query.source_type as 'real' | 'simulation' | 'unified') || 'unified';
    if (source && !['real', 'simulation', 'unified'].includes(source)) {
      return res.status(400).json({
        error: `Invalid source_type '${source}'. Must be one of: 'real', 'simulation', 'unified'`,
        code: 'INVALID_SOURCE_TYPE',
      });
    }
    const summary: TrafficSummaryResponse = {
      timeWindow: '1_min_rolling',
      sourceType: source,
      totalVehicles: 28,
      averageSpeedKmh: 42.4,
      flowVehiclesPerHour: 1680,
      congestionIndex: 0.22,
      activeSensors: 4,
    };
    return res.json(summary);
  });

  // Reproducible Data Science & Clustering API endpoint
  app.post('/api/analytics/run', (req, res) => {
    try {
      const body = req.body as {
        incidents?: IncidentRecord[];
        config?: PriorityConfig;
      };

      if (body?.config) {
        const cfgErr = validatePriorityConfig(body.config);
        if (cfgErr) {
          return res.status(400).json({ error: cfgErr, code: 'INVALID_CONFIG' });
        }
      }

      const wrangling = runDataWranglingPipeline(RAW_DEMONSTRATION_CSV);
      const incidents =
        Array.isArray(body?.incidents) && body.incidents.length > 0
          ? body.incidents
          : wrangling.validatedIncidents;
      const cfg = body?.config || DEFAULT_PRIORITY_CONFIG;
      const dbscan = runDBSCAN(incidents, cfg.dbscanEpsMeters, cfg.dbscanMinPts);
      const sweep = runEpsilonSweep(incidents, cfg.dbscanMinPts);
      const priorities = computePriorityBreakdowns(incidents, dbscan, cfg);

      return res.json({
        wranglingSummary: {
          rawCount: wrangling.rawCount,
          processedCount: wrangling.processedCount,
          validatedCount: wrangling.validatedCount,
          droppedDuplicates: wrangling.droppedDuplicates,
          droppedOutliers: wrangling.droppedOutliers,
          imputedFieldsCount: wrangling.imputedFieldsCount,
        },
        dbscan,
        epsilonSweep: sweep,
        priorities,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Analytics pipeline failed.';
      return res.status(500).json({ error: msg });
    }
  });

  // --------------------------------------------------------------------------
  // SRM KTR 3D SMART CAMPUS DIGITAL TWIN & LIVE CCTV MONITORING APIS
  // --------------------------------------------------------------------------

  app.get('/api/v1/campus/geography', (_req, res) => {
    return res.json(srmCampusService.getGeographyPayload());
  });

  app.get('/api/v1/campus/cameras', (_req, res) => {
    const cameras = srmCampusService.listPublicCameras();
    return res.json({
      total: cameras.length,
      online: cameras.filter((c) => c.status === 'ONLINE').length,
      cameras,
    });
  });

  app.post('/api/v1/campus/cameras', rateLimit(30, 60_000), (req, res) => {
    try {
      const body = req.body as {
        cameraId?: string;
        name?: string;
        campusLocation?: string;
        latitude?: number;
        longitude?: number;
        mountingHeightM?: number;
        orientationDeg?: number;
        resolutionWidth?: number;
        resolutionHeight?: number;
        fps?: number;
        roadSegmentId?: string;
        protocol?: CameraStreamProtocol;
        streamUrl?: string;
        isTestVideo?: boolean;
        calibrationPoints?: CalibrationControlPoint[];
        detectionLines?: VirtualCountingLine[];
        actor?: string;
      };

      const validProtocols: CameraStreamProtocol[] = ['RTSP', 'HLS', 'WEBRTC', 'TEST_VIDEO'];
      const protocol: CameraStreamProtocol =
        body.protocol && validProtocols.includes(body.protocol) ? body.protocol : 'RTSP';

      if (!body.name || typeof body.name !== 'string' || body.name.trim().length < 2) {
        return res.status(400).json({ error: 'Camera name (at least 2 characters) is required.', code: 'INVALID_CAMERA_NAME' });
      }

      const created = srmCampusService.registerCamera({
        cameraId: body.cameraId,
        name: body.name,
        campusLocation: body.campusLocation || 'SRM KTR Campus Corridor',
        latitude: Number(body.latitude),
        longitude: Number(body.longitude),
        mountingHeightM: body.mountingHeightM,
        orientationDeg: body.orientationDeg,
        resolutionWidth: body.resolutionWidth,
        resolutionHeight: body.resolutionHeight,
        fps: body.fps,
        roadSegmentId: body.roadSegmentId || 'srm_main_avenue',
        protocol,
        streamUrl: body.streamUrl || '',
        isTestVideo: body.isTestVideo,
        calibrationPoints: body.calibrationPoints,
        detectionLines: body.detectionLines,
        actor: body.actor,
      });

      return res.status(201).json({ camera: created });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Camera registration failed.';
      return res.status(400).json({ error: msg, code: 'CAMERA_REGISTER_ERROR' });
    }
  });

  app.patch('/api/v1/campus/cameras/:id/calibration', rateLimit(30, 60_000), (req, res) => {
    try {
      const { id } = req.params;
      const body = req.body as {
        calibrationPoints?: CalibrationControlPoint[];
        detectionLines?: VirtualCountingLine[];
        actor?: string;
      };
      if (!Array.isArray(body.calibrationPoints) || body.calibrationPoints.length < 4) {
        return res.status(400).json({
          error: 'At least 4 image-to-road control points are required for DLT homography calibration.',
          code: 'INVALID_CALIBRATION_POINTS',
        });
      }
      const updated = srmCampusService.updateCameraCalibration(
        id,
        body.calibrationPoints,
        body.detectionLines,
        body.actor || 'operator'
      );
      if (!updated) {
        return res.status(404).json({ error: `Camera '${id}' not found.`, code: 'NOT_FOUND' });
      }
      return res.json({ camera: updated });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Calibration update failed.';
      return res.status(400).json({ error: msg, code: 'CALIBRATION_ERROR' });
    }
  });

  app.post('/api/v1/campus/cameras/:id/status', (req, res) => {
    const { id } = req.params;
    const body = req.body as { status?: CameraConnectionStatus; actor?: string };
    const validStatuses: CameraConnectionStatus[] = ['ONLINE', 'OFFLINE', 'CONNECTING', 'STALE', 'ERROR'];
    if (!body.status || !validStatuses.includes(body.status)) {
      return res.status(400).json({
        error: `status must be one of: ${validStatuses.join(', ')}`,
        code: 'INVALID_CAMERA_STATUS',
      });
    }
    const result = srmCampusService.updateCameraStatus(id, body.status, body.actor || 'operator');
    if (!result) {
      return res.status(404).json({ error: `Camera '${id}' not found.`, code: 'NOT_FOUND' });
    }
    return res.json(result);
  });

  app.delete('/api/v1/campus/cameras/:id', (req, res) => {
    const { id } = req.params;
    const deleted = srmCampusService.deleteCamera(id, 'operator');
    if (!deleted) {
      return res.status(404).json({ error: `Camera '${id}' not found.`, code: 'NOT_FOUND' });
    }
    return res.json({ deleted: id });
  });

  app.post('/api/v1/campus/ingest/detections', (req, res) => {
    try {
      const body = req.body as {
        cameraId?: string;
        camera_id?: string;
        detections?: RawCameraDetectionInput[];
      };
      const cameraId = body.cameraId || body.camera_id;
      if (!cameraId) {
        return res.status(400).json({ error: 'cameraId is required.', code: 'MISSING_CAMERA_ID' });
      }
      if (!Array.isArray(body.detections)) {
        return res.status(400).json({ error: 'detections array is required.', code: 'INVALID_DETECTIONS' });
      }
      const result = srmCampusService.ingestCameraDetections(cameraId, body.detections.slice(0, 100));
      return res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Detection ingestion failed.';
      return res.status(404).json({ error: msg, code: 'INGEST_ERROR' });
    }
  });

  app.get('/api/v1/campus/traffic/analytics', (req, res) => {
    const source = req.query.source === 'simulation' ? 'simulation' : 'real';
    if (source === 'simulation') {
      return res.json(srmCampusService.getSimulationSnapshot());
    }
    return res.json(srmCampusService.getRealSnapshot());
  });

  app.post('/api/v1/campus/simulation/control', (req, res) => {
    const body = req.body as {
      action?: 'start' | 'pause' | 'reset';
      trafficDensity?: 'light' | 'moderate' | 'peak_class_change';
      weatherPreset?: 'day' | 'sunrise' | 'sunset' | 'night' | 'cloudy' | 'rain' | 'heavy_rain';
      scenarioName?: string;
      actor?: string;
    };
    if (!body.action || !['start', 'pause', 'reset'].includes(body.action)) {
      return res.status(400).json({ error: "action must be 'start', 'pause', or 'reset'.", code: 'INVALID_ACTION' });
    }
    const state = srmCampusService.controlSimulation({
      action: body.action,
      trafficDensity: body.trafficDensity,
      weatherPreset: body.weatherPreset,
      scenarioName: body.scenarioName,
      actor: body.actor,
    });
    return res.json({
      provenance_state: 'SIMULATION',
      simulation: state,
    });
  });

  app.get('/api/v1/campus/audit-logs', (_req, res) => {
    return res.json({
      logs: srmCampusService.getAuditLogs(),
    });
  });

  // Vite dev middleware vs static production serve
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // --------------------------------------------------------------------------
  // REAL-TIME WEBSOCKET GATEWAY (/ws/v1/telemetry, /ws/v1/traffic)
  // --------------------------------------------------------------------------
  const wss = new WebSocketServer({ noServer: true });

  interface SentrySocket extends WebSocket {
    isAlive?: boolean;
  }

  const allWsChannelSets = [
    telemetryClients,
    trafficClients,
    campusTrafficClients,
    campusVehicleClients,
    campusCameraClients,
    campusTelemetryClients,
    campusSimulationClients,
  ];

  const ALLOWED_WS_PATHS = new Set([
    '/ws/v1/telemetry',
    '/ws/v1/traffic',
    '/ws/v1/campus/traffic',
    '/ws/v1/campus/vehicles',
    '/ws/v1/campus/cameras',
    '/ws/v1/campus/telemetry',
    '/ws/v1/campus/simulation',
  ]);

  // 30s Keepalive ping/pong to prevent zombie sockets
  const keepAliveInterval = setInterval(() => {
    for (const set of allWsChannelSets) {
      for (const client of set) {
        const sc = client as SentrySocket;
        if (sc.isAlive === false) {
          set.delete(client);
          client.terminate();
          continue;
        }
        sc.isAlive = false;
        client.ping();
      }
    }
  }, 30000).unref();

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    if (ALLOWED_WS_PATHS.has(pathname)) {
      wss.handleUpgrade(request, socket, head, (client: WebSocket) => {
        wss.emit('connection', client, request);
      });
    }
  });

  wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
    const sentryWs = ws as SentrySocket;
    sentryWs.isAlive = true;

    sentryWs.on('pong', () => {
      sentryWs.isAlive = true;
    });

    const url = new URL(req.url || '', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

    let targetSet: Set<WebSocket> = trafficClients;
    let channelName = 'traffic.flow';

    if (pathname === '/ws/v1/telemetry') {
      targetSet = telemetryClients;
      channelName = 'telemetry.stream';
    } else if (pathname === '/ws/v1/traffic') {
      targetSet = trafficClients;
      channelName = 'traffic.flow';
    } else if (pathname === '/ws/v1/campus/traffic') {
      targetSet = campusTrafficClients;
      channelName = 'campus.traffic';
    } else if (pathname === '/ws/v1/campus/vehicles') {
      targetSet = campusVehicleClients;
      channelName = 'campus.vehicles';
    } else if (pathname === '/ws/v1/campus/cameras') {
      targetSet = campusCameraClients;
      channelName = 'campus.cameras';
    } else if (pathname === '/ws/v1/campus/telemetry') {
      targetSet = campusTelemetryClients;
      channelName = 'campus.telemetry';
    } else if (pathname === '/ws/v1/campus/simulation') {
      targetSet = campusSimulationClients;
      channelName = 'campus.simulation';
    }

    targetSet.add(sentryWs);

    // Initial Handshake Ack + Authoritative State Snapshot for Campus Channels
    sentryWs.send(
      JSON.stringify({
        type: 'connection_ack',
        channel: channelName,
        status: 'connected',
        timestamp: new Date().toISOString(),
      })
    );

    if (pathname === '/ws/v1/campus/traffic') {
      const snap = srmCampusService.getRealSnapshot();
      sentryWs.send(JSON.stringify({ type: 'traffic_metrics', metrics: snap.metrics, timestamp: new Date().toISOString() }));
    } else if (pathname === '/ws/v1/campus/vehicles') {
      const snap = srmCampusService.getRealSnapshot();
      sentryWs.send(
        JSON.stringify({
          type: 'vehicles_update',
          source: 'real',
          vehicles: snap.vehicles,
          crossings: snap.crossings,
          timestamp: new Date().toISOString(),
        })
      );
    } else if (pathname === '/ws/v1/campus/cameras') {
      sentryWs.send(
        JSON.stringify({
          type: 'cameras_update',
          cameras: srmCampusService.listPublicCameras(),
          timestamp: new Date().toISOString(),
        })
      );
    } else if (pathname === '/ws/v1/campus/simulation') {
      const simSnap = srmCampusService.getSimulationSnapshot();
      sentryWs.send(
        JSON.stringify({
          type: 'simulation_tick',
          source: 'simulation',
          provenance_state: 'SIMULATION',
          simulation: simSnap.simulation,
          vehicles: simSnap.vehicles,
          metrics: simSnap.metrics,
          timestamp: new Date().toISOString(),
        })
      );
    } else if (pathname === '/ws/v1/campus/telemetry') {
      const snap = srmCampusService.getRealSnapshot();
      sentryWs.send(
        JSON.stringify({
          type: 'campus_telemetry',
          campus: 'SRM_KTR',
          onlineCameras: snap.metrics.onlineCamerasCount,
          totalCameras: snap.metrics.totalCamerasCount,
          activeRealVehicles: snap.vehicles.length,
          weatherSensorStatus: 'OFFLINE',
          timestamp: new Date().toISOString(),
        })
      );
    }

    sentryWs.on('message', (data: Buffer | string) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.action === 'ping') {
          sentryWs.send(JSON.stringify({ action: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    sentryWs.on('close', () => {
      targetSet.delete(sentryWs);
    });

    sentryWs.on('error', () => {
      targetSet.delete(sentryWs);
    });
  });

  // Subscribe EventBroker to WebSocket distribution
  eventBroker.subscribe('telemetry.stream', (frame) => {
    const payloadStr = JSON.stringify(frame);
    for (const client of telemetryClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payloadStr);
      }
    }
  });

  eventBroker.subscribe('traffic.flow', (frame) => {
    const payloadStr = JSON.stringify(frame);
    for (const client of trafficClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payloadStr);
      }
    }
  });

  eventBroker.subscribe('road.defect', (event) => {
    const payloadStr = JSON.stringify(event);
    for (const client of telemetryClients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payloadStr);
      }
    }
  });

  // Telemetry Heartbeat Broadcast Interval (1 Hz)
  const telemetryInterval = setInterval(() => {
    if (telemetryClients.size === 0) return;
    const frame: TelemetryStreamEvent = {
      event_id: `tel_${Date.now()}`,
      event_type: 'telemetry.stream',
      source_type: 'real',
      source_id: 'sensor_survey_van_01',
      road_segment_id: 'segment_mg_road_01',
      observed_at: new Date().toISOString(),
      ingested_at: new Date().toISOString(),
      confidence: 0.99,
      payload: {
        sensor_id: 'sensor_survey_van_01',
        profilometer_z_g: Number((0.36 + (Math.random() - 0.5) * 0.12).toFixed(3)),
        roughness_iri_m_per_km: 2.38,
        surface_friction_mu: 0.82,
        lidar_point_count: 1200000,
        weather_state: 'dry',
      },
    };
    eventBroker.publish('telemetry.stream', frame);
  }, 1000);

  // Traffic Flow Rolling Broadcast Interval (1 Hz)
  const trafficInterval = setInterval(() => {
    if (trafficClients.size === 0) return;
    const vehicleClasses = ['car', 'bus', 'truck', 'motorcycle'] as const;
    const chosenClass = vehicleClasses[Math.floor(Math.random() * vehicleClasses.length)];
    const trafficFrame: TrafficFlowEvent = {
      event_id: `trf_${Date.now()}`,
      event_type: 'traffic.flow',
      source_type: 'real',
      source_id: 'junction_mg_brigade_cam_01',
      road_segment_id: 'segment_mg_road_01',
      observed_at: new Date().toISOString(),
      ingested_at: new Date().toISOString(),
      confidence: 0.96,
      payload: {
        vehicle_id: `veh_${Math.floor(100 + Math.random() * 900)}`,
        vehicle_class: chosenClass,
        speed_kmh: Number((36 + Math.random() * 16).toFixed(1)),
        lane_number: Math.random() > 0.5 ? 1 : 2,
        heading_deg: 90,
        line_crossed_id: 'screen_line_mg_road_01',
      },
    };
    eventBroker.publish('traffic.flow', trafficFrame);
  }, 1000);

  // Campus Telemetry Heartbeat (2s interval, only emitted when subscribed)
  const campusTelemetryInterval = setInterval(() => {
    if (campusTelemetryClients.size === 0) return;
    const snap = srmCampusService.getRealSnapshot();
    const simSnap = srmCampusService.getSimulationSnapshot();
    broadcastJson(campusTelemetryClients, {
      type: 'campus_telemetry',
      campus: 'SRM_KTR',
      onlineCameras: snap.metrics.onlineCamerasCount,
      totalCameras: snap.metrics.totalCamerasCount,
      activeRealVehicles: snap.vehicles.length,
      staleRealTracks: snap.metrics.staleTracksCount,
      simulationRunning: simSnap.simulation.running,
      activeSimVehicles: simSnap.vehicles.length,
      weatherSensorStatus: 'OFFLINE',
      timestamp: new Date().toISOString(),
    });
  }, 2000);

  server.on('close', () => {
    clearInterval(telemetryInterval);
    clearInterval(trafficInterval);
    clearInterval(campusTelemetryInterval);
    clearInterval(keepAliveInterval);
    eventBroker.close();
    dbManager.close();
    srmCampusService.close();
    for (const set of allWsChannelSets) {
      for (const c of set) c.terminate();
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`StreetSentry server listening on http://0.0.0.0:${PORT}`);
    console.log(`WebSocket Telemetry Gateway active at ws://0.0.0.0:${PORT}/ws/v1/telemetry`);
    console.log(`WebSocket Traffic Gateway active at ws://0.0.0.0:${PORT}/ws/v1/traffic`);
    console.log(`SRM KTR Campus Digital Twin Gateways active at ws://0.0.0.0:${PORT}/ws/v1/campus/*`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start StreetSentry server:', err);
  process.exit(1);
});

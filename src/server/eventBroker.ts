import { EventEmitter } from 'events';
import Redis from 'ioredis';

export type EventChannel = 'telemetry.stream' | 'traffic.flow' | 'road.defect';

export interface EventBrokerStats {
  isRedisConnected: boolean;
  totalPublished: number;
  activeLocalSubscribers: number;
  redisUrlConfigured: boolean;
}

export class EventBroker {
  private localEmitter: EventEmitter;
  private pubClient: Redis | null = null;
  private subClient: Redis | null = null;
  private isRedisConnected = false;
  private totalPublished = 0;
  private redisUrl: string | null = null;

  constructor(redisUrl?: string) {
    this.localEmitter = new EventEmitter();
    this.localEmitter.setMaxListeners(100);
    this.redisUrl = redisUrl || process.env.REDIS_URL || null;

    if (this.redisUrl) {
      this.initRedis(this.redisUrl);
    } else {
      console.log('[EventBroker] No REDIS_URL provided; operating in standalone in-memory pub/sub mode.');
    }
  }

  private initRedis(url: string) {
    try {
      this.pubClient = new Redis(url, {
        maxRetriesPerRequest: 1,
        retryStrategy: (times) => {
          if (times > 5) {
            console.warn('[EventBroker] Redis retry limit reached; continuing with local pub/sub.');
            return null; // Stop retrying
          }
          return Math.min(times * 500, 3000);
        },
        enableOfflineQueue: false,
        lazyConnect: true,
      });

      this.subClient = this.pubClient.duplicate();

      this.pubClient.on('connect', () => {
        this.isRedisConnected = true;
        console.log(`[EventBroker] Connected to Redis publisher at ${url}`);
      });

      this.pubClient.on('error', (err) => {
        this.isRedisConnected = false;
        // Suppress unhandled crash on local dev when Redis is not started
      });

      this.subClient.on('error', (err) => {
        // Suppress unhandled crash
      });

      this.subClient.on('message', (channel, message) => {
        try {
          const parsed = JSON.parse(message);
          this.localEmitter.emit(channel, parsed);
        } catch {
          this.localEmitter.emit(channel, message);
        }
      });

      // Attempt non-blocking connection
      this.pubClient.connect().catch(() => {
        console.log('[EventBroker] Standalone mode: Redis server unreachable, using in-memory bus.');
      });
      this.subClient.connect().catch(() => {});
    } catch (err) {
      console.warn('[EventBroker] Redis initialization skipped:', err);
    }
  }

  public async publish(channel: EventChannel, payload: any): Promise<void> {
    this.totalPublished++;

    // Always emit locally to all registered WebSocket listeners & in-process subscribers
    this.localEmitter.emit(channel, payload);

    // If Redis is active, broadcast across distributed cluster nodes
    if (this.isRedisConnected && this.pubClient) {
      try {
        await this.pubClient.publish(channel, JSON.stringify(payload));
      } catch {
        // Fallback silently if pub fails
      }
    }
  }

  public subscribe(channel: EventChannel, listener: (data: any) => void): () => void {
    this.localEmitter.on(channel, listener);

    if (this.isRedisConnected && this.subClient) {
      this.subClient.subscribe(channel).catch(() => {});
    }

    return () => {
      this.localEmitter.off(channel, listener);
    };
  }

  public getStats(): EventBrokerStats {
    return {
      isRedisConnected: this.isRedisConnected,
      totalPublished: this.totalPublished,
      activeLocalSubscribers: this.localEmitter.listenerCount('telemetry.stream') +
        this.localEmitter.listenerCount('traffic.flow') +
        this.localEmitter.listenerCount('road.defect'),
      redisUrlConfigured: Boolean(this.redisUrl),
    };
  }

  public async close(): Promise<void> {
    this.localEmitter.removeAllListeners();
    if (this.pubClient) {
      try { await this.pubClient.quit(); } catch {}
    }
    if (this.subClient) {
      try { await this.subClient.quit(); } catch {}
    }
  }
}

export const eventBroker = new EventBroker();

import { NewsItem, globalNews, systemStatus } from '../state';
import { dbStorage } from '../db/storage';
import { translateBatch } from '../services/translation';

export interface PipelineTask {
  id: string;
  type: 'SCRAPE_INGEST' | 'NLP_TRANSLATION' | 'GEO_RISK_CLASSIFY' | 'PERSIST_BROADCAST';
  payload: any;
  status: 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  createdAt: string;
}

// Memory/Redis backed task queue for BullMQ-like worker processing
const taskQueue: PipelineTask[] = [];
let isPipelineWorkerRunning = false;

export const pipelineEngine = {
  enqueue(type: PipelineTask['type'], payload: any): string {
    const id = `task_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const task: PipelineTask = {
      id,
      type,
      payload,
      status: 'PENDING',
      createdAt: new Date().toISOString()
    };
    taskQueue.push(task);
    
    // Kick off worker processing loop asynchronously
    this.triggerWorker();
    return id;
  },

  async triggerWorker(): Promise<void> {
    if (isPipelineWorkerRunning) return;
    isPipelineWorkerRunning = true;

    try {
      while (taskQueue.length > 0) {
        const task = taskQueue.shift();
        if (!task) break;

        task.status = 'PROCESSING';
        try {
          await this.processTask(task);
          task.status = 'COMPLETED';
        } catch (err: any) {
          console.error(`[Pipeline Error] Task ${task.id} (${task.type}) failed:`, err?.message || err);
          task.status = 'FAILED';
        }
      }
    } finally {
      isPipelineWorkerRunning = false;
    }
  },

  async processTask(task: PipelineTask): Promise<void> {
    switch (task.type) {
      case 'SCRAPE_INGEST': {
        const { items } = task.payload as { items: NewsItem[] };
        for (const item of items) {
          // Pass item to NLP Translation worker task
          this.enqueue('NLP_TRANSLATION', { item });
        }
        break;
      }

      case 'NLP_TRANSLATION': {
        const { item } = task.payload as { item: NewsItem };
        let title = item.title;
        let summary = item.summary || '';

        const titleNeedsTranslate = !/[а-яё]/i.test(title);
        if (titleNeedsTranslate) {
          try {
            // MarianMT -> NLLB-200 Fallback cascade
            const translated = await translateBatch([title, summary].filter(Boolean));
            if (translated[0]) title = translated[0];
            if (translated[1]) summary = translated[1];
          } catch (err) {
            console.warn('[Pipeline NLP] Translation fallback triggered:', err);
          }
        }

        const processedItem: NewsItem = {
          ...item,
          title,
          summary
        };

        // Forward to Geo Risk Classifier
        this.enqueue('GEO_RISK_CLASSIFY', { item: processedItem });
        break;
      }

      case 'GEO_RISK_CLASSIFY': {
        const { item } = task.payload as { item: NewsItem };
        
        // Calculate threat score and geo region
        let threatScore = 5;
        let region = 'GLOBAL';

        const textUpper = (item.title + ' ' + (item.summary || '')).toUpperCase();
        if (textUpper.includes('WAR') || textUpper.includes('CRITICAL') || textUpper.includes('MISSILE') || textUpper.includes('STRIKE')) {
          threatScore = 8.5;
        } else if (textUpper.includes('ALERT') || textUpper.includes('ATTACK') || textUpper.includes('CYBER')) {
          threatScore = 7.0;
        }

        if (textUpper.includes('RU') || textUpper.includes('RUSSIA') || textUpper.includes('MOSCOW')) region = 'RU';
        else if (textUpper.includes('EU') || textUpper.includes('EUROPE') || textUpper.includes('NATO')) region = 'EU';
        else if (textUpper.includes('CHINA') || textUpper.includes('APAC') || textUpper.includes('TAIWAN')) region = 'APAC';
        else if (textUpper.includes('ISRAEL') || textUpper.includes('IRAN') || textUpper.includes('ME')) region = 'ME';

        const enrichedItem: NewsItem = {
          ...item,
          threatScore,
          region
        };

        // Forward to Persistence and Broadcast
        this.enqueue('PERSIST_BROADCAST', { item: enrichedItem });
        break;
      }

      case 'PERSIST_BROADCAST': {
        const { item } = task.payload as { item: NewsItem };
        
        // Save to time-series DB / Cache
        await dbStorage.recordTimeSeriesEvent({
          id: item.key,
          region: item.region || 'GLOBAL',
          severity: item.threatScore || 5,
          details: { title: item.title, source: item.source }
        });

        // Add to global state if not present
        const exists = globalNews.some(n => n.key === item.key);
        if (!exists) {
          globalNews.unshift(item);
          if (globalNews.length > 500) globalNews.pop();
        }

        break;
      }
    }
  }
};

import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { INGESTION_QUEUE, IngestionJobPayload, IngestionService } from './ingestion.service';

@Processor(INGESTION_QUEUE)
export class IngestionProcessor extends WorkerHost {
  constructor(private readonly ingestionService: IngestionService) {
    super();
  }

  async process(job: Job<IngestionJobPayload>): Promise<void> {
    const attemptNumber = (job.attemptsMade ?? 0) + 1;
    await this.ingestionService.processDocument(
      job.data.documentId,
      job.data.jobRecordId,
      attemptNumber,
    );
  }
}

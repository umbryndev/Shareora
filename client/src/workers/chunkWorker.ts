// High-throughput Web Worker for pipelined file slicing and parallel SHA-256 hashing

const PIPELINE_CONCURRENCY = 4;

interface SliceJob {
  file: File;
  startByte: number;
  endByte: number;
  chunkSize: number;
  transferId: string;
  fileId: string;
  totalSize: number;
  totalChunks: number;
  nextChunkIndex: number;
  nextOffset: number;
  inFlight: number;
  maxInFlight: number;
  paused: boolean;
  cancelled: boolean;
  completedDispatched: boolean;
}

const activeJobs = new Map<string, SliceJob>();

async function processChunk(job: SliceJob, chunkIndex: number, offset: number, nextOffset: number) {
  try {
    const slice = job.file.slice(offset, nextOffset);
    const arrayBuffer = await slice.arrayBuffer();

    if (job.cancelled) return;

    const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const chunkHash = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');

    if (job.cancelled) return;

    (self as unknown as Worker).postMessage(
      {
        type: 'chunk_ready',
        transferId: job.transferId,
        fileId: job.fileId,
        chunkIndex,
        totalChunks: job.totalChunks,
        offset,
        chunkSize: arrayBuffer.byteLength,
        totalSize: job.totalSize,
        chunkHash,
        isLastChunk: nextOffset >= job.totalSize,
        data: arrayBuffer,
      },
      [arrayBuffer]
    );
  } catch (err: any) {
    job.cancelled = true;
    activeJobs.delete(job.transferId);
    (self as unknown as Worker).postMessage({
      type: 'slice_error',
      transferId: job.transferId,
      fileId: job.fileId,
      error: err?.message || 'Chunk slicing failed',
    });
  }
}

function pumpJob(job: SliceJob) {
  if (job.cancelled || job.paused) return;

  while (
    !job.cancelled &&
    !job.paused &&
    job.nextOffset < job.endByte &&
    job.inFlight < job.maxInFlight
  ) {
    const offset = job.nextOffset;
    const nextOffset = Math.min(offset + job.chunkSize, job.endByte);
    const chunkIndex = job.nextChunkIndex;

    job.nextOffset = nextOffset;
    job.nextChunkIndex++;
    job.inFlight++;

    // Run up to PIPELINE_CONCURRENCY chunks concurrently
    void processChunk(job, chunkIndex, offset, nextOffset).then(() => {
      job.inFlight--;
      if (job.cancelled) return;

      if (job.nextOffset >= job.endByte && job.inFlight === 0 && !job.completedDispatched) {
        job.completedDispatched = true;
        activeJobs.delete(job.transferId);
        (self as unknown as Worker).postMessage({
          type: 'slice_completed',
          transferId: job.transferId,
          fileId: job.fileId,
        });
      } else {
        pumpJob(job);
      }
    });
  }
}

self.onmessage = (e: MessageEvent) => {
  const { action, file, startByte, endByte, chunkSize, transferId, fileId, maxInFlight } = e.data;

  if (action === 'slice_chunks') {
    const totalSize = file.size;
    const start = startByte || 0;
    const end = endByte !== undefined ? Math.min(endByte, totalSize) : totalSize;
    const step = chunkSize || 255 * 1024;
    const totalChunks = Math.max(1, Math.ceil(totalSize / step));

    const job: SliceJob = {
      file,
      startByte: start,
      endByte: end,
      chunkSize: step,
      transferId,
      fileId,
      totalSize,
      totalChunks,
      nextChunkIndex: Math.floor(start / step),
      nextOffset: start,
      inFlight: 0,
      maxInFlight: Math.max(PIPELINE_CONCURRENCY, maxInFlight || 8),
      paused: false,
      cancelled: false,
      completedDispatched: false,
    };

    if (totalSize === 0) {
      (self as unknown as Worker).postMessage({
        type: 'slice_completed',
        transferId,
        fileId,
      });
      return;
    }

    activeJobs.set(transferId, job);
    pumpJob(job);
  } else if (action === 'pause') {
    const job = activeJobs.get(transferId);
    if (job) job.paused = true;
  } else if (action === 'resume') {
    const job = activeJobs.get(transferId);
    if (job) {
      job.paused = false;
      pumpJob(job);
    }
  } else if (action === 'cancel') {
    const job = activeJobs.get(transferId);
    if (job) {
      job.cancelled = true;
      activeJobs.delete(transferId);
    }
  }
};
export {};

import { WalkshedEngine } from '../application/walkshed/engine';
import type { FromWorker, ToWorker } from '../application/walkshed/protocol';

const post = (message: FromWorker): void => self.postMessage(message);
const engine = new WalkshedEngine({ post });

function requestIds(message: ToWorker): { requestId: number | null; runId: number | null } {
  switch (message.type) {
    case 'checkSource':
      return { requestId: message.requestId, runId: null };
    case 'network':
    case 'display':
    case 'streets':
    case 'downloaded':
    case 'inspect':
      return { requestId: message.requestId, runId: message.runId };
    case 'build':
      return { requestId: null, runId: message.runId };
    default:
      return { requestId: null, runId: null };
  }
}

self.onmessage = (event: MessageEvent<ToWorker>) => {
  const message = event.data;
  engine.handle(message).catch((error: unknown) => {
    const ids = requestIds(message);
    // Only request messages wait for a reply; background messages fail silently.
    if (ids.requestId === null && ids.runId === null) return;
    post({
      type: 'failed',
      ...ids,
      error: `Walkshed worker error: ${error instanceof Error ? error.message : String(error)}`,
    });
  });
};

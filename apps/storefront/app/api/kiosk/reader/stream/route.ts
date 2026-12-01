import type { NextRequest } from 'next/server';
import { cleanChannel, relayStatus, subscribe } from '@/lib/kiosk-relay';
import { guard } from '../../_shared';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/kiosk/reader/stream?channel=<name>[&token=] — Server-Sent Events for
 * /kiosk?relay=<name>: the reads the reader page posts, plus its status
 * every 4 s (also a keep-alive). See lib/kiosk-relay.ts.
 */
export async function GET(req: NextRequest) {
  const blocked = guard(req, 'reader-stream', 120, { queryToken: true });
  if (blocked) return blocked;
  const channel = cleanChannel(req.nextUrl.searchParams.get('channel'));
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const send = (data: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`data: ${data}\n\n`));
        } catch {
          cleanup();
        }
      };
      controller.enqueue(encoder.encode('retry: 2000\n\n'));
      const unsubscribe = subscribe(channel, send);
      send(JSON.stringify(relayStatus(channel)));
      const timer = setInterval(() => send(JSON.stringify(relayStatus(channel))), 4000);
      cleanup = () => {
        if (!open) return;
        open = false;
        clearInterval(timer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // already closed
        }
      };
      req.signal.addEventListener('abort', () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform: keeps Next's compression from buffering the stream.
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

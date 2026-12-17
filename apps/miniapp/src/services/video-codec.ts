export type VideoCodec = 'h264' | 'h265';
export type DecodeEvidence = { environment: 'wechat' | 'browser'; decodedHevcFrame: boolean; timedOut: boolean };
export function selectVideoCodec(evidence: DecodeEvidence): VideoCodec {
  return evidence.environment === 'wechat' && evidence.decodedHevcFrame && !evidence.timedOut ? 'h265' : 'h264';
}
export interface CodecProbeDecoder {
  start(options: { source: string; mode: number; abortAudio: boolean }): Promise<unknown>;
  getFrameData(): unknown;
  remove(): Promise<unknown>;
}
export async function probeHevcDecoder(createDecoder: (() => CodecProbeDecoder) | undefined, timeoutMs = 800): Promise<VideoCodec> {
  if (!createDecoder) return 'h264';
  let decoder: CodecProbeDecoder | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let poll: ReturnType<typeof setTimeout> | undefined;
  try {
    decoder = createDecoder();
    const activeDecoder = decoder;
    const result = await new Promise<VideoCodec>(resolve => {
      let finished = false;
      const finish = (decodedHevcFrame: boolean, timedOut: boolean) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer); clearTimeout(poll);
        resolve(selectVideoCodec({ environment: 'wechat', decodedHevcFrame, timedOut }));
      };
      timer = setTimeout(() => finish(false, true), timeoutMs);
      const read = () => {
        if (finished) return;
        try {
          const frame = activeDecoder.getFrameData();
          if (typeof frame === 'object' && frame !== null) {
            const width: unknown = Reflect.get(frame, 'width');
            const height: unknown = Reflect.get(frame, 'height');
            const data: unknown = Reflect.get(frame, 'data');
            if (typeof width === 'number' && width > 0 && typeof height === 'number' && height > 0 && data instanceof ArrayBuffer && data.byteLength > 0) { finish(true, false); return; }
          }
          poll = setTimeout(read, 25);
        } catch { finish(false, false); }
      };
      void activeDecoder.start({ source: '/static/media/hevc-probe.mp4', mode: 1, abortAudio: true }).then(read, () => finish(false, false));
    });
    return result;
  } catch { return 'h264'; }
  finally { clearTimeout(timer); clearTimeout(poll); if (decoder) { try { void decoder.remove().catch(() => {}); } catch { /* Cleanup failure cannot establish codec support. */ } } }
}

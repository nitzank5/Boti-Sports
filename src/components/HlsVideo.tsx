import { useEffect, useRef } from 'react';

/**
 * An HLS video (Walla's highlights). iPhone and Android browsers play HLS themselves;
 * elsewhere hls.js is loaded on demand (it is large, so it stays out of the main bundle).
 */
export default function HlsVideo({ src, poster, title }: { src: string; poster?: string | null; title: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.canPlayType('application/vnd.apple.mpegurl')) {
      v.src = src;
      void v.play().catch(() => {});
      return;
    }
    let hls: { destroy: () => void } | undefined;
    let gone = false;
    void import('hls.js').then(({ default: Hls }) => {
      if (gone || !Hls.isSupported()) return;
      const h = new Hls();
      h.loadSource(src);
      h.attachMedia(v);
      h.on(Hls.Events.MANIFEST_PARSED, () => void v.play().catch(() => {}));
      hls = h;
    });
    return () => {
      gone = true;
      hls?.destroy();
    };
  }, [src]);
  return <video ref={ref} className="h-full w-full" controls playsInline poster={poster ?? undefined} aria-label={title} />;
}

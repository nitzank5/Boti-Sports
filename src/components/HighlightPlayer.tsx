import type { Highlight } from '../../shared/types';
import HlsVideo from './HlsVideo';

/** Plays a highlights video in place: YouTube in its player, Walla's in ours. */
export default function HighlightPlayer({ h }: { h: Highlight }) {
  return (
    <>
      <div className="aspect-video w-full bg-black">
        {h.source === 'youtube' ? (
          <iframe
            className="h-full w-full"
            src={`https://www.youtube-nocookie.com/embed/${h.id}?autoplay=1&playsinline=1&rel=0`}
            title={h.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <HlsVideo src={h.video!} poster={h.image} title={h.title} />
        )}
      </div>
      <a
        href={h.source === 'youtube' ? `https://www.youtube.com/watch?v=${h.id}` : h.url}
        target="_blank"
        rel="noopener noreferrer"
        className="block px-3 pt-2 text-xs text-brand-600"
      >
        {h.source === 'youtube' ? 'לא מתנגן? לפתוח ביוטיוב ↗' : 'לכתבה המלאה בוואלה ↗'}
      </a>
    </>
  );
}

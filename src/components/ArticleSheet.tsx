import type { ArticleResponse, NewsItem } from '../../shared/types';
import { LEAGUES } from '../../shared/types';
import { useApi, useNow } from '../lib/api';
import { fmtAgo } from '../lib/format';
import { nextFontSize, useFontSize } from '../lib/fontSize';
import { articleShareText } from '../lib/share';
import { SheetFrame, WhatsAppButton } from './Sheet';

const hasOpening = (id: string) => id.startsWith('sport1:');

/** In-app preview of a news item: image, title, summary (and Sport1's opening paragraphs),
 *  then a button to the full article on the source site. */
export default function ArticleSheet({ item }: { item: NewsItem }) {
  const now = useNow(60000);
  const fontSize = useFontSize();
  const { data, loading } = useApi<ArticleResponse>(hasOpening(item.id) ? `/api/article?id=${encodeURIComponent(item.id)}` : null);
  const opening = data?.paragraphs ?? [];
  // Sport1's summary is usually the first paragraph; don't show it twice.
  const showSummary = item.summary && !(opening[0] && opening[0].startsWith(item.summary.replace(/…$/, '').slice(0, 40)));

  return (
    <SheetFrame
      label="תצוגה מקדימה של כתבה"
      title={null}
      actions={
        <>
        <WhatsAppButton text={articleShareText(item)} />
        <button
          type="button"
          onClick={nextFontSize}
          aria-label="שינוי גודל טקסט"
          className="flex h-9 items-baseline gap-0.5 rounded-full bg-white px-3 font-bold text-slate-700 shadow-sm active:opacity-60"
        >
          <span className="text-sm">א</span>
          <span className="text-lg">א</span>
          {fontSize !== 'normal' && <span className="mr-1 text-xs text-brand-600">{fontSize === 'large' ? '+' : '++'}</span>}
        </button>
        </>
      }
    >
      {item.image && (
        <img
          src={item.image}
          alt=""
          referrerPolicy="no-referrer"
          className="mb-3 aspect-video w-full rounded-2xl bg-slate-100 object-cover"
        />
      )}
      <div className="text-xs text-slate-500">
        {item.source} · {fmtAgo(item.publishedAt, now)} · {item.leagues.map((l) => LEAGUES[l].name).join(', ')}
      </div>
      <h1 className="mt-1 text-2xl font-extrabold leading-tight">{item.title}</h1>
      <div className="mt-3 space-y-3 text-[1.0625rem] leading-relaxed text-slate-700">
        {showSummary && <p className="font-medium">{item.summary}</p>}
        {opening.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
        {loading && !data && <div className="h-16 animate-pulse rounded-lg bg-slate-200/70" />}
      </div>
      <a
        href={item.link}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-6 block rounded-xl bg-brand-600 py-3.5 text-center text-base font-bold text-[#fff] active:bg-brand-700"
      >
        להמשך קריאה באתר {item.source}
      </a>
      {item.source === 'הארץ' && /premium/.test(item.link) && (
        <p className="mt-2 text-center text-xs text-slate-500">כתבה למנויים</p>
      )}
    </SheetFrame>
  );
}

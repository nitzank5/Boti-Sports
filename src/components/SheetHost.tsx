import { useEffect } from 'react';
import { closeSheet, useSheet } from '../lib/sheets';
import FavoritesPicker from './FavoritesPicker';
import SettingsSheet from './SettingsSheet';
import MatchSheet from './MatchSheet';
import TeamSheet from './TeamSheet';
import ArticleSheet from './ArticleSheet';

/** Renders the open sheet, if any. Mounted once in App. */
export default function SheetHost() {
  const sheet = useSheet();
  useEffect(() => {
    if (!sheet) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeSheet();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [sheet]);
  if (!sheet) return null;
  if (sheet.kind === 'team') return <TeamSheet key={sheet.id} id={sheet.id} />;
  if (sheet.kind === 'match') return <MatchSheet key={sheet.id} id={sheet.id} />;
  if (sheet.kind === 'article') return <ArticleSheet key={sheet.item.id} item={sheet.item} />;
  if (sheet.kind === 'favorites') return <FavoritesPicker />;
  return <SettingsSheet />;
}


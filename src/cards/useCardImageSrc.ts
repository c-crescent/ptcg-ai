import { useEffect, useState } from 'react';
import { CARD_DB } from './data';
import { cardImageUrl, isCardImageLoaded, loadCardImage } from './images';

/**
 * The best card art available right now: the original 736x1024 file once it has loaded, the
 * preloaded 460x640 version until then. The original is fetched only when this hook is first
 * given that card (i.e. when it is hovered or opened), then cached.
 */
export function useCardImageSrc(cardId: string | null | undefined): string | undefined {
  const card = cardId ? CARD_DB[cardId] : undefined;
  const fullUrl = cardImageUrl(card?.imageUrl, 'FULL');
  const largeUrl = cardImageUrl(card?.imageUrl, 'LG');
  const [, setLoadedTick] = useState(0);

  useEffect(() => {
    if (!fullUrl || isCardImageLoaded(fullUrl)) return;
    let cancelled = false;
    void loadCardImage(fullUrl).then(() => {
      if (!cancelled) setLoadedTick((tick) => tick + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [fullUrl]);

  return isCardImageLoaded(fullUrl) ? fullUrl : largeUrl;
}

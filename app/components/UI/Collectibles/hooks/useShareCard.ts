import { useCallback } from 'react';
import { Share, type ShareContent } from 'react-native';

interface ShareCardInput {
  name: string | null;
  imageUrl: string | null;
}

export function buildShareCardContent({
  name,
}: Pick<ShareCardInput, 'name'>): ShareContent {
  const message = name ?? '';

  return { ...(message ? { title: message } : {}), message };
}

export function useShareCard(card: ShareCardInput | undefined) {
  const handleShare = useCallback(async () => {
    if (!card) return;
    try {
      await Share.share(buildShareCardContent(card));
    } catch {
      // User dismissed the sheet or share failed.
    }
  }, [card]);

  return handleShare;
}

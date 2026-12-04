import { useCallback } from 'react';
import { Platform, Share, type ShareContent } from 'react-native';

interface ShareCardInput {
  name: string | null;
  imageUrl: string | null;
}

export function buildShareCardContent({
  name,
  imageUrl,
}: ShareCardInput): ShareContent {
  const title = name ?? '';
  const imageLink = imageUrl ?? undefined;

  if (Platform.OS === 'ios' && imageLink) {
    return {
      title,
      message: title,
      url: imageLink,
    };
  }

  const message = [title, imageLink].filter(Boolean).join('\n\n');

  return { ...(title ? { title } : {}), message };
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

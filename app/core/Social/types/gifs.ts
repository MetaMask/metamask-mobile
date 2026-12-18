/** The proxy forwards provider parameters and returns its page unchanged. */
export type GifQueryParams = Record<
  string,
  string | number | boolean | undefined
>;

export interface GifMediaFile {
  url?: string;
  width?: number;
  height?: number;
  size?: number;
}

export interface GifMediaSize {
  gif?: GifMediaFile;
  webp?: GifMediaFile;
  mp4?: GifMediaFile;
}

export interface GifItem {
  id?: string | number;
  slug?: string;
  title?: string;
  file?: {
    hd?: GifMediaSize;
    md?: GifMediaSize;
    sm?: GifMediaSize;
    xs?: GifMediaSize;
  };
}

export interface GifPageResponse {
  result: boolean;
  data: {
    data?: GifItem[];
    /* eslint-disable @typescript-eslint/naming-convention -- Provider-owned wire keys. */
    current_page?: number;
    per_page?: number;
    has_next?: boolean;
    /* eslint-enable @typescript-eslint/naming-convention */
  };
}

const onlyKeepHost = (url: string) => {
  if (!url) {
    return url;
  }

  try {
    return new URL(url).host;
  } catch (error) {
    return url;
  }
};

/**
 * Base64-encodes the host of a URL for analytics payloads.
 */
export const encodeHostForAnalytics = (url: string) =>
  Buffer.from(onlyKeepHost(url)).toString('base64');

export default onlyKeepHost;

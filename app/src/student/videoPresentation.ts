const directVideoExtensions = new Set(['m3u8', 'mp4', 'm4v', 'mov', 'webm', 'mpd']);

export function isHttpVideoLink(value: string | undefined): value is string {
  if (!value) {
    return false;
  }

  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isDirectVideoSource(value: string | undefined): value is string {
  if (!isHttpVideoLink(value)) {
    return false;
  }

  try {
    const extension = new URL(value).pathname.split('.').pop()?.toLowerCase();
    return extension !== undefined && directVideoExtensions.has(extension);
  } catch {
    return false;
  }
}

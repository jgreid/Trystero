// Sharing and copying (V3_HARDENING_PLAN E2 / E5). Browsers differ a lot:
//   - `navigator.share` (the OS share sheet) exists on phones and some
//     desktops, and only in a secure context;
//   - `navigator.clipboard` exists only in a secure context (https or
//     localhost), so a LAN build on http://192.168.x.x has none — the old
//     "copy invite" button did nothing at all there;
//   - `document.execCommand('copy')` is deprecated but still works almost
//     everywhere, from a user gesture, on a selected text field.
// So: share sheet if asked for and present, else the async clipboard, else the
// execCommand fallback, else report failure so the caller can say "select the
// link and copy it" (the link is always shown in a selectable field).

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

interface ClipboardEnv {
  readonly navigator?: Partial<Pick<Navigator, 'clipboard' | 'share'>>;
  readonly document?: Document;
}

const defaultEnv = (): ClipboardEnv => ({
  ...(typeof navigator !== 'undefined' ? { navigator } : {}),
  ...(typeof document !== 'undefined' ? { document } : {}),
});

/** The execCommand path: a hidden, selected textarea. False when the browser refuses. */
function legacyCopy(text: string, doc: Document | undefined): boolean {
  if (!doc?.body || typeof doc.execCommand !== 'function') return false;
  const area = doc.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.top = '-1000px';
  area.style.opacity = '0';
  doc.body.appendChild(area);
  try {
    area.select();
    area.setSelectionRange(0, text.length);
    return doc.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

/** Copy `text`: async clipboard, else execCommand. Never throws. */
export async function copyText(text: string, env: ClipboardEnv = defaultEnv()): Promise<boolean> {
  const clip = env.navigator?.clipboard;
  if (clip && typeof clip.writeText === 'function') {
    try {
      await clip.writeText(text);
      return true;
    } catch {
      // Permission denied, or not focused: try the legacy path.
    }
  }
  return legacyCopy(text, env.document);
}

/** Whether a share sheet is available here. */
export function canShare(env: ClipboardEnv = defaultEnv()): boolean {
  return typeof env.navigator?.share === 'function';
}

/**
 * Offer `url` through the share sheet when there is one, else copy it.
 * `cancelled` is the user closing the sheet: not a failure, nothing to report.
 */
export async function shareOrCopy(
  data: { readonly title: string; readonly text?: string; readonly url: string },
  env: ClipboardEnv = defaultEnv(),
): Promise<ShareOutcome> {
  const share = env.navigator?.share;
  if (typeof share === 'function') {
    try {
      await share.call(env.navigator, { title: data.title, url: data.url, ...(data.text ? { text: data.text } : {}) });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
      // A sheet that refused (unsupported data, no gesture): fall through to copy.
    }
  }
  return (await copyText(data.url, env)) ? 'copied' : 'failed';
}

/**
 * True when `href` is served from this machine only — an invite built on it
 * cannot be opened by anyone else. `localhost`, `127.x`, `[::1]`, `0.0.0.0`.
 */
export function isLocalOnlyOrigin(href: string): boolean {
  let host: string;
  try {
    host = new URL(href).hostname;
  } catch {
    return false;
  }
  return host === 'localhost' || host.endsWith('.localhost') || host === '0.0.0.0' || host === '[::1]' || host === '::1' || /^127\./.test(host);
}

/**
 * Apple iOS Emoji Renderer for HTML5 Canvas
 * Segments text into plain-text runs and Apple Emoji images so Windows/Linux
 * browsers render authentic iOS emojis aligned cleanly with Lao & Latin text.
 */

const APPLE_EMOJI_CDN =
  'https://cdn.jsdelivr.net/npm/emoji-datasource-apple@15.1.2/img/apple/64';

const emojiImageCache = new Map<string, HTMLImageElement | null>();
const emojiPromiseCache = new Map<string, Promise<HTMLImageElement | null>>();

const EMOJI_TEST_REGEX = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

export interface TextSegment {
  type: 'text' | 'emoji';
  value: string;
}

/**
 * Split a string into grapheme clusters using Intl.Segmenter (with fallback).
 */
function getGraphemes(text: string): string[] {
  if (!text) return [];
  const IntlAny = Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      options?: { granularity: 'grapheme' }
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  };
  if (typeof IntlAny.Segmenter === 'function') {
    const segmenter = new IntlAny.Segmenter(undefined, { granularity: 'grapheme' });
    const out: string[] = [];
    for (const s of segmenter.segment(text)) {
      out.push(s.segment);
    }
    return out;
  }
  return Array.from(text);
}

/**
 * Convert an emoji grapheme to Apple emoji-datasource filename variants.
 * emoji-datasource-apple uses lowercase hex codepoints joined by '-'.
 * Some emojis include fe0f in filenames (e.g. 2764-fe0f.png), while others omit it.
 */
function getEmojiCodepointVariants(emoji: string): string[] {
  const codepoints: string[] = [];
  for (const ch of emoji) {
    const cp = ch.codePointAt(0);
    if (cp !== undefined) {
      codepoints.push(cp.toString(16).toLowerCase());
    }
  }
  const full = codepoints.join('-');
  const withoutFe0f = codepoints.filter((cp) => cp !== 'fe0f').join('-');
  if (full !== withoutFe0f && withoutFe0f.length > 0) {
    return [full, withoutFe0f];
  }
  return [full];
}

function loadImageWithCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

/**
 * Load an Apple emoji image with caching and fallback across fe0f filename variants.
 */
export function loadAppleEmoji(emoji: string): Promise<HTMLImageElement | null> {
  if (emojiImageCache.has(emoji)) {
    return Promise.resolve(emojiImageCache.get(emoji) ?? null);
  }
  if (emojiPromiseCache.has(emoji)) {
    return emojiPromiseCache.get(emoji)!;
  }

  const promise = (async () => {
    const variants = getEmojiCodepointVariants(emoji);
    for (const code of variants) {
      if (!code) continue;
      const img = await loadImageWithCors(`${APPLE_EMOJI_CDN}/${code}.png`);
      if (img && img.naturalWidth > 0) {
        emojiImageCache.set(emoji, img);
        return img;
      }
    }
    emojiImageCache.set(emoji, null);
    return null;
  })();

  emojiPromiseCache.set(emoji, promise);
  return promise;
}

/**
 * Segment text into contiguous plain-text runs and individual emoji graphemes.
 */
export function segmentRichText(text: string): TextSegment[] {
  const graphemes = getGraphemes(text);
  const segments: TextSegment[] = [];
  let textBuffer = '';

  const flushText = () => {
    if (textBuffer.length > 0) {
      segments.push({ type: 'text', value: textBuffer });
      textBuffer = '';
    }
  };

  for (const g of graphemes) {
    if (EMOJI_TEST_REGEX.test(g)) {
      flushText();
      segments.push({ type: 'emoji', value: g });
    } else {
      textBuffer += g;
    }
  }
  flushText();
  return segments;
}

/**
 * Preload all Apple emoji images contained in one or more strings.
 */
export async function preloadEmojisFromTexts(texts: string[]): Promise<void> {
  const uniqueEmojis = new Set<string>();
  for (const t of texts) {
    if (!t) continue;
    for (const seg of segmentRichText(t)) {
      if (seg.type === 'emoji') {
        uniqueEmojis.add(seg.value);
      }
    }
  }
  if (uniqueEmojis.size === 0) return;
  await Promise.all(Array.from(uniqueEmojis).map((e) => loadAppleEmoji(e)));
}

/**
 * Measure total width of a line containing mixed text and Apple emojis.
 */
export function measureRichTextWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  fontSize: number
): number {
  const segments = segmentRichText(text);
  const emojiSize = fontSize * 1.06;
  const emojiPad = fontSize * 0.06;
  let width = 0;

  for (const seg of segments) {
    if (seg.type === 'text') {
      width += ctx.measureText(seg.value).width;
    } else {
      const cached = emojiImageCache.get(seg.value);
      if (cached) {
        width += emojiSize + emojiPad * 2;
      } else {
        width += ctx.measureText(seg.value).width;
      }
    }
  }
  return width;
}

/**
 * Wrap text into multiple lines accounting for Apple emoji widths and long Lao words.
 */
export function wrapRichText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  fontSize: number
): string[] {
  const lines: string[] = [];
  const rawParagraphs = (text || '').split('\n');

  for (const paragraph of rawParagraphs) {
    if (paragraph.trim() === '') {
      lines.push('');
      continue;
    }

    const words = paragraph.split(' ');
    let currentLine = '';

    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      const testLine = currentLine === '' ? word : currentLine + ' ' + word;
      const lineWidth = measureRichTextWidth(ctx, testLine, fontSize);

      if (lineWidth > maxWidth && currentLine !== '') {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine !== '') {
      lines.push(currentLine);
    }
  }

  return lines;
}

/**
 * Draw a single line of text containing mixed text and Apple iOS emoji images.
 * Assumes ctx.textAlign === 'left' and ctx.textBaseline === 'alphabetic'.
 */
export function drawRichText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fontSize: number
): void {
  const segments = segmentRichText(text);
  const emojiSize = fontSize * 1.06;
  const emojiPad = fontSize * 0.06;
  // Align Apple emoji cleanly with alphabetic baseline of Lao Sangam MN
  const emojiOffsetY = -fontSize * 0.84;

  let cursorX = x;
  for (const seg of segments) {
    if (seg.type === 'text') {
      ctx.fillText(seg.value, cursorX, y);
      cursorX += ctx.measureText(seg.value).width;
    } else {
      const img = emojiImageCache.get(seg.value);
      if (img) {
        ctx.drawImage(img, cursorX + emojiPad, y + emojiOffsetY, emojiSize, emojiSize);
        cursorX += emojiSize + emojiPad * 2;
      } else {
        ctx.fillText(seg.value, cursorX, y);
        cursorX += ctx.measureText(seg.value).width;
      }
    }
  }
}

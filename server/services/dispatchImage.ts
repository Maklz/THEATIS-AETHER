import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import * as fs from 'fs';

let fontsReady = false;
let FONT = 'sans-serif';
let FONT_BOLD = 'sans-serif';

/**
 * @napi-rs/canvas ships no fonts, so we must register one that covers Cyrillic.
 * Prefer Arial on Windows, DejaVu on Linux, with a couple of fallbacks. The first
 * pair of files that actually exists is registered; if none do, the canvas keeps
 * its (likely empty) default and we log a warning rather than crashing.
 */
function ensureFonts(): void {
  if (fontsReady) return;
  const candidates = [
    { n: 'C:\\Windows\\Fonts\\arial.ttf', b: 'C:\\Windows\\Fonts\\arialbd.ttf' },
    { n: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', b: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' },
    { n: '/usr/share/fonts/TTF/DejaVuSans.ttf', b: '/usr/share/fonts/TTF/DejaVuSans-Bold.ttf' },
    { n: '/System/Library/Fonts/Supplemental/Arial.ttf', b: '/System/Library/Fonts/Supplemental/Arial Bold.ttf' },
    { n: '/Library/Fonts/Arial.ttf', b: '/Library/Fonts/Arial Bold.ttf' },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.n) && fs.existsSync(c.b)) {
      try {
        GlobalFonts.registerFromPath(c.n, 'Dispatch');
        GlobalFonts.registerFromPath(c.b, 'DispatchBold');
        FONT = 'Dispatch';
        FONT_BOLD = 'DispatchBold';
        fontsReady = true;
        return;
      } catch {
        /* try next candidate */
      }
    }
  }
  console.warn('[DispatchImage] Не найден ни один системный шрифт с кириллицей — текст на карточке может не отрисоваться.');
  fontsReady = true;
}

export interface DispatchCardData {
  title: string;
  summary?: string;
  /** AI-generated take on the item (Gemini). Rendered above the source summary. */
  aiSummary?: string;
  source?: string;
  tier?: string;
  region?: string;
  sourceStamp?: string;
  dispatchStamp?: string;
  threatScore?: number;
  corroborating?: number;
  confidence?: string;
  probability?: number;
  probabilityRange?: [number, number] | string;
  sourceUrl?: string;
}

const TIER_COLOR: Record<string, string> = {
  A: '#C0392B',
  B: '#D68910',
  C: '#2E86C1',
  D: '#5F646B',
};

function tierColor(tier?: string): string {
  return TIER_COLOR[(tier || '').toUpperCase()] || TIER_COLOR.D;
}

function roundRectPath(
  ctx: any,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

/** Word/char wrap that returns the lines needed to fit `maxWidth`. */
function wrapText(
  ctx: any,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || '').split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';

  const pushLine = (line: string) => {
    if (lines.length >= maxLines) return;
    lines.push(line);
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
      continue;
    }
    // Word itself too long for the line — break by characters.
    if (ctx.measureText(word).width > maxWidth) {
      if (current) {
        pushLine(current);
        current = '';
        if (lines.length >= maxLines) break;
      }
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth) {
          pushLine(chunk);
          chunk = ch;
          if (lines.length >= maxLines) break;
        } else {
          chunk += ch;
        }
      }
      current = chunk;
      if (lines.length >= maxLines) break;
      continue;
    }
    pushLine(current);
    current = word;
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) pushLine(current);

  if (lines.length >= maxLines && lines.length > 0) {
    // Add an ellipsis to the last rendered line if we truncated content.
    const truncated =
      lines.join(' ').replace(/\s+/g, ' ').trim().length < (text || '').replace(/\s+/g, ' ').trim().length;
    if (truncated) {
      let last = lines[lines.length - 1];
      while (last.length > 0 && ctx.measureText(last + '…').width > maxWidth) {
        last = last.slice(0, -1);
      }
      lines[lines.length - 1] = last + '…';
    }
  }
  return lines;
}

/**
 * Renders the Aether Flow dispatch onto a light "titanium" gradient card and
 * returns a PNG buffer. The card carries the source LINK (not the original
 * article title/summary — those are deliberately not duplicated in the channel)
 * plus the Aether metadata: source, tier, region, threat/confidence and
 * timestamps. The clickable link itself travels in the photo caption.
 */
export function renderDispatchCard(d: DispatchCardData): Buffer {
  ensureFonts();

  const W = 1200;
  const pad = 56;
  const innerW = W - pad * 2;

  // Measure with a throwaway context first (canvas size is fixed at creation).
  const measureCtx = createCanvas(W, 10).getContext('2d');

  const titleFont = (size: number) => `${size}px ${FONT_BOLD}`;
  const bodyFont = (size: number) => `${size}px ${FONT}`;

  const headerSize = 30;
  const labelSize = 22;
  const valueSize = 28;
  const footerSize = 24;
  const linkLabelSize = 24;
  const linkSize = 34;

  // The channel card intentionally does NOT render the original article
  // title/summary (per operator request: the Telegram post carries only the
  // source link, not duplicated article text). We render the source URL itself.
  measureCtx.font = bodyFont(linkSize);
  const linkText = (d.sourceUrl || d.source || '—').trim();
  const linkLines = wrapText(measureCtx, linkText, innerW, 6);

  // Vertical layout budget.
  const headerH = 64;
  const linkLabelH = linkLabelSize + 8;
  const linkBlockH = linkLines.length * (linkSize + 14);
  // Footer holds two field rows (~78px each) + the timestamp/forecast line;
  // the forecast may wrap below, so budget the worst case generously.
  const footerBlockH = 220;
  const H =
    pad +
    headerH +
    28 +
    linkLabelH +
    linkBlockH +
    18 +
    footerBlockH +
    pad;

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // Background — titanium gradient with a soft top-left sheen.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#FBFCFD');
  bg.addColorStop(1, '#E7EBEF');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const sheen = ctx.createRadialGradient(pad, pad, 40, pad, pad, W * 0.9);
  sheen.addColorStop(0, 'rgba(255,255,255,0.65)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, W, H);

  // Card border.
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(20,30,50,0.10)';
  roundRectPath(ctx, 1, 1, W - 2, H - 2, 28);
  ctx.stroke();

  // Top accent strip in tier colour.
  const accent = tierColor(d.tier);
  ctx.save();
  roundRectPath(ctx, 1, 1, W - 2, 14, 28);
  ctx.clip();
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 14);
  ctx.restore();

  let y = pad;

  // Header: brand + tier badge.
  ctx.textBaseline = 'middle';
  ctx.font = titleFont(headerSize);
  ctx.fillStyle = '#1B1F24';
  ctx.fillText('AETHER FLOW', pad, y + headerH / 2);

  ctx.font = bodyFont(20);
  ctx.fillStyle = '#6B7280';
  const brandTag = '· INTELLIGENCE DISPATCH';
  ctx.fillText(brandTag, pad + ctx.measureText('AETHER FLOW').width + 14, y + headerH / 2);

  // Tier badge (right aligned).
  const tierLabel = `TIER ${(d.tier || '—').toUpperCase()}`;
  ctx.font = titleFont(26);
  const badgeW = ctx.measureText(tierLabel).width + 36;
  const badgeH = 46;
  ctx.fillStyle = accent;
  roundRectPath(ctx, W - pad - badgeW, y + (headerH - badgeH) / 2, badgeW, badgeH, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = titleFont(26);
  ctx.textAlign = 'center';
  ctx.fillText(tierLabel, W - pad - badgeW / 2, y + headerH / 2 + 1);
  ctx.textAlign = 'left';

  y += headerH + 28;

  // Source link only — the original article title/summary is deliberately NOT
  // rendered here, so the channel post does not duplicate the source text.
  ctx.font = bodyFont(linkLabelSize);
  ctx.fillStyle = '#8A93A0';
  ctx.fillText('ССЫЛКА НА ИСТОЧНИК', pad, y + linkLabelSize / 2);
  y += linkLabelH;

  ctx.font = bodyFont(linkSize);
  ctx.fillStyle = '#1B5FA8';
  for (const line of linkLines) {
    ctx.fillText(line, pad, y + linkSize / 2);
    y += linkSize + 14;
  }

  y += 18;

  // Divider.
  ctx.strokeStyle = 'rgba(20,30,50,0.10)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, y);
  ctx.lineTo(W - pad, y);
  ctx.stroke();
  y += 28;

  // Footer info grid.
  const colGap = 48;
  const colW = (innerW - colGap) / 2;
  const leftX = pad;
  const rightX = pad + colW + colGap;

  const drawField = (x: number, label: string, value: string) => {
    ctx.font = bodyFont(labelSize);
    ctx.fillStyle = '#8A93A0';
    ctx.fillText(label, x, y + labelSize / 2);
    ctx.font = titleFont(valueSize);
    ctx.fillStyle = '#1B1F24';
    const v = value || '—';
    ctx.fillText(v.length > 28 ? v.slice(0, 27) + '…' : v, x, y + labelSize + 6 + valueSize / 2);
  };

  drawField(leftX, 'ИСТОЧНИК', d.source || '—');
  drawField(rightX, 'РЕГИОН', d.region || '—');

  y += labelSize + 6 + valueSize + 22;

  const threat = d.threatScore != null ? `${Math.round(d.threatScore)}/100` : '—';
  const conf = d.confidence ? `${d.confidence}` : '—';
  drawField(leftX, 'УГРОЗА', threat);
  drawField(rightX, 'ДОСТОВЕРНОСТЬ', conf);

  y += labelSize + 6 + valueSize + 22;

  // Timestamps + forecast line.
  ctx.font = bodyFont(footerSize);
  ctx.fillStyle = '#6B7280';
  const srcStamp = d.sourceStamp ? `ИСТОЧНИК ${d.sourceStamp}` : '';
  const dispStamp = d.dispatchStamp ? `ОТПРАВЛЕНО ${d.dispatchStamp}` : '';
  ctx.fillText([srcStamp, dispStamp].filter(Boolean).join('   ·   '), pad, y + footerSize / 2);

  if (d.probability != null) {
    const range =
      typeof d.probabilityRange === 'string'
        ? d.probabilityRange
        : Array.isArray(d.probabilityRange)
        ? `${d.probabilityRange[0]}–${d.probabilityRange[1]}%`
        : '';
    const fc = `ПРОГНОЗ 48Ч: ${Math.round(d.probability)}%${range ? ` (${range})` : ''}`;
    ctx.fillStyle = '#475569';
    ctx.font = bodyFont(footerSize);
    // place on same row right side if fits, else below
    if (ctx.measureText(fc).width < innerW - ctx.measureText([srcStamp, dispStamp].filter(Boolean).join('   ·   ')).width - 20) {
      ctx.textAlign = 'right';
      ctx.fillText(fc, W - pad, y + footerSize / 2);
      ctx.textAlign = 'left';
    } else {
      y += footerSize + 10;
      ctx.fillText(fc, pad, y + footerSize / 2);
    }
  }

  return canvas.toBuffer('image/png');
}

import type { HardwareInfo, LogEntry } from '../types';

export const FEEDBACK_REPO = 'SnowwhiteOakheart/OtakuSoul';
/** GitHub refuses very long addresses; the body is cut to stay below this. */
const MAX_URL_LENGTH = 7500;
const LOG_LINES = 30;

export interface FeedbackFacts {
  version: string;
  hardware: HardwareInfo | null;
  /** E.g. "local · gemma-4-E4B-it-Q4_K_M.gguf" or "cloud · open_router · model". */
  backend: string;
  logs: LogEntry[];
}

/**
 * Removes what does not belong in a public issue: user folders in paths and things that look
 * like keys or tokens.
 */
export function redact(text: string): string {
  return text
    // Home folders: C:\Users\name, /home/name, /Users/name.
    .replace(/([A-Za-z]:[\\/]+Users[\\/]+)[^\\/\s"']+/gi, '$1<user>')
    .replace(/(\/(?:home|Users)\/)[^/\s"']+/g, '$1<user>')
    // Known key shapes.
    .replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '$1-<key>')
    .replace(/\bhf_[A-Za-z0-9]{12,}/g, 'hf_<key>')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 <key>')
    // key=value / "token": "value".
    .replace(/((?:api[_-]?key|token|secret|password|passwort|auth)["']?\s*[:=]\s*["']?)[^\s"'&,}]+/gi, '$1<key>')
    // Long hex or base64 runs (tokens, hashes of secrets).
    .replace(/\b[A-Fa-f0-9]{32,}\b/g, '<hex>')
    .replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, '<key>');
}

const gpuLine = (hardware: HardwareInfo | null) => {
  const gpu = hardware?.gpus[0];
  if (!gpu) return '–';
  const vram = gpu.total_vram_mb > 0 ? `, ${Math.round(gpu.total_vram_mb / 1024)} GB` : '';
  return `${gpu.name}${vram}${gpu.integrated ? ' (integrated)' : ''}`;
};

/** The facts block and, if wanted, the last warnings and errors of the log (redacted). */
export function feedbackBody(facts: FeedbackFacts, includeLogs: boolean): string {
  const { hardware } = facts;
  const lines = [
    '**Was ist passiert? / What happened?**',
    '',
    '',
    '**Was hast Du erwartet? / What did you expect?**',
    '',
    '',
    '---',
    `- Version: ${facts.version}`,
    `- System: ${hardware ? `${hardware.os_name} ${hardware.os_version}` : '–'}`,
    `- RAM: ${hardware ? `${Math.round(hardware.total_ram_mb / 1024)} GB` : '–'}`,
    `- GPU: ${gpuLine(hardware)}`,
    `- KI / AI: ${redact(facts.backend)}`,
  ];
  if (includeLogs) {
    const entries = facts.logs
      .filter((entry) => /warn|error/i.test(entry.level))
      .slice(-LOG_LINES)
      .map((entry) => `${entry.timestamp} ${entry.level} ${entry.target}: ${redact(entry.message)}`);
    lines.push('', '<details><summary>Protokoll / Log</summary>', '', '```', ...(entries.length ? entries : ['(leer / empty)']), '```', '</details>');
  }
  return lines.join('\n');
}

/** The prefilled "new issue" page; the body is shortened from the end if the address gets too long. */
export function feedbackIssueUrl(title: string, body: string): string {
  const base = `https://github.com/${FEEDBACK_REPO}/issues/new?title=${encodeURIComponent(title)}&body=`;
  let text = body;
  while (text.length > 0 && base.length + encodeURIComponent(text).length > MAX_URL_LENGTH) {
    text = text.slice(0, Math.floor(text.length * 0.9));
  }
  // A cut inside the log block closes it again.
  if (text.length < body.length) text = `${text}\n…${text.split('```').length % 2 === 0 ? '\n```' : ''}`;
  return base + encodeURIComponent(text);
}

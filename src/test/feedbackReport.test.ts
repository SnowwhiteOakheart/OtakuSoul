import { describe, expect, it } from 'vitest';
import { feedbackBody, feedbackIssueUrl, redact } from '../utils/feedbackReport';
import type { HardwareInfo, LogEntry } from '../types';

const hardware: HardwareInfo = {
  os_name: 'Windows', os_version: '11', cpu_name: 'CPU', cpu_cores: 8, total_ram_mb: 32768, available_ram_mb: 16000,
  gpus: [{ name: 'RTX 4070', vendor: 'NVIDIA', total_vram_mb: 12288, free_vram_mb: 10000, integrated: false }],
};
const log = (level: string, message: string): LogEntry => ({ timestamp: '12:00', level, target: 'app', message });

describe('redact', () => {
  it('hides user folders', () => {
    expect(redact('C:\\Users\\Sebas\\AppData\\x.gguf')).toBe('C:\\Users\\<user>\\AppData\\x.gguf');
    expect(redact('/home/anna/.local/share')).toBe('/home/<user>/.local/share');
    expect(redact('/Users/bob/Library')).toBe('/Users/<user>/Library');
  });

  it('hides keys and tokens', () => {
    expect(redact('key sk-abcdefghijklmnop1234 used')).not.toContain('abcdefghijklmnop');
    expect(redact('hf_ABCDEFGHIJKLMNOPqrst')).toBe('hf_<key>');
    expect(redact('Authorization: Bearer abc.def.ghi123')).toContain('Bearer <key>');
    expect(redact('http://x/?token=s3cr3tvalue&a=1')).toBe('http://x/?token=<key>&a=1');
    expect(redact('"api_key": "secretvalue"')).not.toContain('secretvalue');
    expect(redact('id 0123456789abcdef0123456789abcdef')).toBe('id <hex>');
  });

  it('keeps ordinary text', () => {
    expect(redact('llama-server exited with code 1')).toBe('llama-server exited with code 1');
  });
});

describe('feedbackBody', () => {
  const facts = { version: '0.7.9', hardware, backend: 'local · model.gguf', logs: [log('INFO', 'started'), log('WARN', 'slow /home/anna/x'), log('ERROR', 'boom')] };

  it('names version, system and GPU', () => {
    const body = feedbackBody(facts, false);
    expect(body).toContain('Version: 0.7.9');
    expect(body).toContain('Windows 11');
    expect(body).toContain('RTX 4070, 12 GB');
    expect(body).not.toContain('Protokoll');
  });

  it('attaches only warnings and errors, redacted', () => {
    const body = feedbackBody(facts, true);
    expect(body).toContain('WARN app: slow /home/<user>/x');
    expect(body).toContain('ERROR app: boom');
    expect(body).not.toContain('started');
  });
});

describe('feedbackIssueUrl', () => {
  it('stays below the length GitHub accepts and closes a cut log block', () => {
    const body = `intro\n\`\`\`\n${'x'.repeat(20_000)}\n\`\`\``;
    const url = feedbackIssueUrl('Problem: ', body);
    expect(url.length).toBeLessThanOrEqual(7600);
    expect(url.startsWith('https://github.com/SnowwhiteOakheart/OtakuSoul/issues/new?title=')).toBe(true);
    const sent = decodeURIComponent(url.split('&body=')[1] ?? '');
    expect(sent.split('```').length % 2).toBe(1);
  });
});

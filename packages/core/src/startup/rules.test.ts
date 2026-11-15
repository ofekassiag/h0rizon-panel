import { describe, expect, it } from 'vitest';
import { phpRegex, renderStartup, ruleInfo, validateVariable } from './rules';

describe('egg variable rules', () => {
  it('validates the rules used by the installed eggs', () => {
    const jar = ['required', 'regex:/^([\\w\\d._-]+)(\\.jar)$/'];
    expect(validateVariable(jar, 'server.jar')).toBeNull();
    expect(validateVariable(jar, 'server.zip')).toMatch(/format/);
    expect(validateVariable(jar, '')).toMatch(/required/);
    const ver = ['nullable', 'string', 'max:20'];
    expect(validateVariable(ver, '')).toBeNull();
    expect(validateVariable(ver, '1.21.10')).toBeNull();
    expect(validateVariable(ver, 'x'.repeat(21))).toMatch(/20/);
  });

  it('handles numeric, boolean, in and between', () => {
    expect(validateVariable(['required', 'integer', 'between:1,10'], '11')).toMatch(/between/);
    expect(validateVariable(['required', 'integer'], '1.5')).toMatch(/whole/);
    expect(validateVariable(['boolean'], 'yes')).toMatch(/true/);
    expect(validateVariable(['in:a,b'], 'c')).toMatch(/one of/);
    expect(ruleInfo(['required', 'in:a,b']).options).toEqual(['a', 'b']);
  });

  it('ignores unknown rules and bad regexes', () => {
    expect(validateVariable(['some_future_rule:1'], 'x')).toBeNull();
    expect(phpRegex('/(unclosed/')).toBeNull();
    expect(phpRegex('/^a$/i')?.test('A')).toBe(true);
  });

  it('renders the startup preview with secrets masked', () => {
    const out = renderStartup(
      'java -Xmx{{SERVER_MEMORY}}M -jar {{SERVER_JARFILE}} --pw {{env.PW}} {{UNKNOWN}}',
      [
        { env_variable: 'SERVER_JARFILE', value: 'server.jar', is_secret: false },
        { env_variable: 'PW', value: 'hunter2', is_secret: true },
      ],
      { SERVER_MEMORY: '4096' },
    );
    expect(out).toBe('java -Xmx4096M -jar server.jar --pw •••• {{UNKNOWN}}');
  });
});

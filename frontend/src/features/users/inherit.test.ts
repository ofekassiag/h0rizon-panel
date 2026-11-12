import { describe, expect, it } from 'vitest';
import { appendInherited, stripInherited } from './inherit';

describe('inherited ignored files', () => {
  it('appends the editor’s own list and strips it again for editing', () => {
    expect(appendInherited(['logs/'], ['/private'])).toEqual(['logs/', '/private']);
    expect(appendInherited(['logs/'], [])).toEqual(['logs/']);
    expect(stripInherited(['logs/', '/private'], ['/private'])).toEqual(['logs/']);
    expect(stripInherited(['/private', 'logs/'], ['/private'])).toEqual(['/private', 'logs/']); // not a tail
    expect(stripInherited([], ['/private'])).toEqual([]);
  });
});

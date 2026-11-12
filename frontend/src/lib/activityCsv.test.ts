import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './activity';

describe('activity CSV', () => {
  it('quotes and neutralises formulas', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('-1+2')).toBe("'-1+2");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell(null)).toBe('');
    expect(csvCell(' =1+1')).toBe("' =1+1");
    expect(csvCell('＝cmd')).toBe("'＝cmd");
    expect(csvCell('|calc')).toBe("'|calc");
    expect(csvCell('a=b')).toBe('a=b');
    expect(csvCell({ file: '/a,b' })).toBe('"{""file"":""/a,b""}"');
  });
  it('joins rows with CRLF', () => {
    expect(
      toCsv([
        ['a', 'b'],
        ['1', 'x\ny'],
      ]),
    ).toBe('a,b\r\n1,"x\ny"\r\n');
  });
});

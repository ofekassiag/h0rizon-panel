import { describe, expect, it } from 'vitest';
import {
  b64urlToBuffer,
  bufferToB64url,
  creationOptions,
  requestOptions,
  rpMatches,
  serializeCredential,
} from './webauthn';

describe('webauthn glue', () => {
  it('round-trips base64url without padding', () => {
    const bytes = new Uint8Array([0, 255, 62, 63, 1]);
    const s = bufferToB64url(bytes.buffer);
    expect(s).toBe('AP8-PwE');
    expect([...new Uint8Array(b64urlToBuffer(s))]).toEqual([...bytes]);
  });
  it('converts Calagopus option strings into buffers', () => {
    const c = creationOptions({
      publicKey: {
        rp: { id: 'ofekassiag.com', name: 'H0rizon' },
        user: { id: 'AQID', name: 'ofek', displayName: 'ofek' },
        challenge: 'BAUG',
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        excludeCredentials: [{ type: 'public-key', id: 'BwgJ' }],
      },
    });
    expect(new Uint8Array(c.publicKey?.challenge as ArrayBuffer)).toEqual(new Uint8Array([4, 5, 6]));
    expect(new Uint8Array(c.publicKey?.user.id as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]));
    expect(c.publicKey?.excludeCredentials?.[0]?.id).toBeInstanceOf(ArrayBuffer);
    const r = requestOptions({
      publicKey: { challenge: 'BAUG', rpId: 'ofekassiag.com', allowCredentials: [] },
    });
    expect(r.publicKey?.challenge).toBeInstanceOf(ArrayBuffer);
    expect(() => requestOptions({})).toThrow();
  });
  it('accepts the RP domain and its subdomains only', () => {
    expect(rpMatches('ofekassiag.com', 'panel.ofekassiag.com')).toBe(true);
    expect(rpMatches('panel.ofekassiag.com', 'panel.ofekassiag.com')).toBe(true);
    expect(rpMatches('panel.ofekassiag.com', 'old.ofekassiag.com')).toBe(false);
    expect(rpMatches('localhost', 'panel.ofekassiag.com')).toBe(false);
    expect(rpMatches('ofekassiag.com', 'evilofekassiag.com')).toBe(false);
    expect(rpMatches(undefined, 'x')).toBe(true);
  });
  it('serialises a credential with base64url fields', () => {
    const buf = (n: number[]) => new Uint8Array(n).buffer;
    const cred = {
      id: 'abc',
      rawId: buf([1, 2]),
      type: 'public-key',
      response: {
        clientDataJSON: buf([3]),
        authenticatorData: buf([4]),
        signature: buf([5]),
        userHandle: null,
      },
      getClientExtensionResults: () => ({}),
    } as unknown as PublicKeyCredential;
    expect(serializeCredential(cred)).toEqual({
      id: 'abc',
      rawId: 'AQI',
      type: 'public-key',
      response: { clientDataJSON: 'Aw', authenticatorData: 'BA', signature: 'BQ' },
      clientExtensionResults: {},
    });
  });
});

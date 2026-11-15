/**
 * WebAuthn glue for Calagopus security keys / passkeys (stock api/me/security-keys + api/auth @550027d).
 * Calagopus (webauthn-rs) sends options with base64url strings where the browser API wants ArrayBuffers,
 * and expects credentials back with base64url fields. The relying-party ID is an admin setting
 * (`webauthn.rp_id`, default "localhost"), so we check it against this host before asking the browser:
 * a mismatch would otherwise fail with an opaque SecurityError.
 */
export function b64urlToBuffer(s: string): ArrayBuffer {
  const b64 = s
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(s.length / 4) * 4, '=');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export function bufferToB64url(buf: ArrayBuffer | ArrayBufferView): string {
  const bytes =
    buf instanceof ArrayBuffer
      ? new Uint8Array(buf)
      : new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const buf = (v: unknown) => (typeof v === 'string' ? b64urlToBuffer(v) : (v as BufferSource));
type Desc = { id: unknown; type?: string; transports?: AuthenticatorTransport[] };
const descs = (l: unknown) =>
  Array.isArray(l)
    ? (l as Desc[]).map((d) => ({ ...d, type: 'public-key' as const, id: buf(d.id) }))
    : undefined;

/** `{publicKey: …}` creation options from Calagopus → browser shape. */
export function creationOptions(raw: unknown): CredentialCreationOptions {
  const pk = (raw as { publicKey?: Record<string, unknown> })?.publicKey;
  if (!pk) throw new Error('The server sent no passkey options.');
  const user = pk.user as Record<string, unknown>;
  return {
    publicKey: {
      ...(pk as unknown as PublicKeyCredentialCreationOptions),
      challenge: buf(pk.challenge),
      user: { ...(user as unknown as PublicKeyCredentialUserEntity), id: buf(user.id) },
      excludeCredentials: descs(pk.excludeCredentials),
    },
  };
}

/** `{publicKey: …}` request options from Calagopus → browser shape. */
export function requestOptions(raw: unknown): CredentialRequestOptions {
  const pk = (raw as { publicKey?: Record<string, unknown> })?.publicKey;
  if (!pk) throw new Error('The server sent no passkey options.');
  return {
    publicKey: {
      ...(pk as unknown as PublicKeyCredentialRequestOptions),
      challenge: buf(pk.challenge),
      allowCredentials: descs(pk.allowCredentials),
    },
  };
}

/** Credential → JSON with base64url fields, as Calagopus' `public_key_credential`. */
export function serializeCredential(c: PublicKeyCredential) {
  const r = c.response as AuthenticatorResponse & {
    attestationObject?: ArrayBuffer;
    authenticatorData?: ArrayBuffer;
    signature?: ArrayBuffer;
    userHandle?: ArrayBuffer | null;
  };
  const response: Record<string, string> = { clientDataJSON: bufferToB64url(r.clientDataJSON) };
  if (r.attestationObject) response.attestationObject = bufferToB64url(r.attestationObject);
  if (r.authenticatorData) response.authenticatorData = bufferToB64url(r.authenticatorData);
  if (r.signature) response.signature = bufferToB64url(r.signature);
  if (r.userHandle) response.userHandle = bufferToB64url(r.userHandle);
  return {
    id: c.id,
    rawId: bufferToB64url(c.rawId),
    type: c.type,
    response,
    clientExtensionResults: c.getClientExtensionResults?.() ?? {},
  };
}

/** A passkey for `rpId` works on `host` when the host is that domain or a subdomain of it. */
export function rpMatches(rpId: string | undefined, host: string): boolean {
  if (!rpId) return true; // browser defaults to the current host
  const r = rpId.toLowerCase();
  const h = host.toLowerCase();
  return h === r || h.endsWith(`.${r}`);
}

export function rpMismatchText(rpId: string, host: string) {
  return `Passkeys on this panel are set up for "${rpId}", so they can't be used on ${host}. An administrator can set the WebAuthn RP ID to "ofekassiag.com" (covers panel. and old.) in the admin settings.`;
}

export const passkeysSupported = () =>
  typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials;

/** Friendly text for browser WebAuthn errors. */
export function webauthnError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'The passkey prompt was closed or timed out.';
  if (name === 'InvalidStateError') return 'This passkey is already registered.';
  if (name === 'SecurityError') return "This site isn't allowed to use passkeys for that domain.";
  if (name === 'NotSupportedError') return "This browser or device can't create that kind of passkey.";
  return (e as Error)?.message || 'Passkey request failed.';
}

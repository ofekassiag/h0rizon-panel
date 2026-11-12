import { describe, expect, it } from 'vitest';
import { isIPv4, isIPv6, maskAddress, redactLine } from './redact';

describe('address redaction', () => {
  it('recognises IP literals', () => {
    expect(isIPv4('192.168.1.10')).toBe(true);
    expect(isIPv4('256.1.1.1')).toBe(false);
    expect(isIPv4('01.2.3.4')).toBe(false);
    expect(isIPv6('2001:db8::1')).toBe(true);
    expect(isIPv6('12:30')).toBe(false);
  });
  it('masks hosts but keeps ports, hostnames and loopback', () => {
    expect(maskAddress('203.0.113.7:25565')).toBe('***********:25565');
    expect(maskAddress('[2001:db8::1]:25565')).toBe('*************:25565');
    expect(maskAddress('2001:db8::1')).toBe('***********');
    expect(maskAddress('play.example.com:25565')).toBe('play.example.com:25565');
    expect(maskAddress('127.0.0.1:8080')).toBe('127.0.0.1:8080');
    expect(maskAddress('0.0.0.0')).toBe('0.0.0.0');
    expect(maskAddress(null)).toBe('');
  });
  it('masks IPs inside console lines only', () => {
    expect(redactLine('[12:30:01 INFO]: Steve[/203.0.113.7:51234] logged in')).toBe(
      '[12:30:01 INFO]: Steve[/***********:51234] logged in',
    );
    expect(redactLine('Starting on 0.0.0.0:25565, version 1.21.4')).toBe(
      'Starting on 0.0.0.0:25565, version 1.21.4',
    );
    expect(redactLine('\x1b[33m10.0.0.5 joined')).toBe('\x1b[33m******** joined');
    expect(redactLine('time 12:30:01 ok')).toBe('time 12:30:01 ok');
    // a sentence-ending dot must not protect the address (review finding)
    expect(redactLine('Connecting to 203.0.113.5.')).toBe('Connecting to ***********.');
    expect(redactLine('Bound to 2001:db8::1.')).toBe('Bound to ***********.');
    expect(redactLine('version 1.2.3.4.5')).toBe('version 1.2.3.4.5');
  });
});

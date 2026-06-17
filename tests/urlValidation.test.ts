import { httpWarningFor } from '../src/utils/url-validation';

describe('httpWarningFor', () => {
  it('returns null for HTTPS URLs', () => {
    expect(httpWarningFor('https://wiki.example.com')).toBeNull();
  });

  it('returns null for empty input', () => {
    expect(httpWarningFor('')).toBeNull();
  });

  it('returns null for unparseable URLs', () => {
    expect(httpWarningFor('not-a-url')).toBeNull();
  });

  it('returns null for non-http(s) protocols', () => {
    expect(httpWarningFor('ftp://wiki.example.com')).toBeNull();
  });

  it('returns null for HTTP localhost', () => {
    expect(httpWarningFor('http://localhost:3000')).toBeNull();
  });

  it('returns null for HTTP 127.0.0.1', () => {
    expect(httpWarningFor('http://127.0.0.1:3000')).toBeNull();
  });

  it('returns null for HTTP IPv6 loopback', () => {
    expect(httpWarningFor('http://[::1]:3000')).toBeNull();
  });

  it('warns for plain HTTP to non-loopback hosts', () => {
    const msg = httpWarningFor('http://wiki.example.com');
    expect(msg).toContain('Plain HTTP');
    expect(msg).toContain('unencrypted');
  });

  it('warns for HTTP to a public IP', () => {
    expect(httpWarningFor('http://10.0.0.5')).toContain('Plain HTTP');
  });
});

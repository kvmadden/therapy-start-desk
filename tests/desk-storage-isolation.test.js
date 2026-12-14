import { describe, expect, it } from 'vitest';
import { deskStorageKey, hasSeatStorage } from '../src/ui/deskStorage.js';

describe('fictional desk session storage namespaces', () => {
  it('keeps unrelated standalone mounts separate', () => {
    const base = 'demo:work-list';
    expect(deskStorageKey(base, '/therapy-start/desk/', false)).toBe(base + ':/therapy-start/desk');
    expect(deskStorageKey(base, '/another-demo/', false)).not.toBe(deskStorageKey(base, '/therapy-start/desk/', false));
    expect(deskStorageKey(base, '/therapy-start/desk/index.html', false)).toBe(deskStorageKey(base, '/therapy-start/desk/', false));
    expect(deskStorageKey(base, '/index.html', false)).toBe(base);
  });

  it('does not mistake a normal storage object for a protected host', () => {
    const ordinary = {};
    Object.defineProperty(ordinary, 'sessionStorage', { value: {}, configurable: false });
    const replaceable = {};
    Object.defineProperty(replaceable, 'sessionStorage', { value: Object.create(null), configurable: true });
    expect(hasSeatStorage(ordinary)).toBe(false);
    expect(hasSeatStorage(replaceable)).toBe(false);
    expect(hasSeatStorage(undefined)).toBe(false);
  });

  it('preserves original keys only for the recognized seat storage view', () => {
    const host = {};
    Object.defineProperty(host, 'sessionStorage', { value: Object.create(null), configurable: false });
    expect(hasSeatStorage(host)).toBe(true);
    expect(deskStorageKey('demo:work-list', '/therapy-start/desk/', hasSeatStorage(host))).toBe('demo:work-list');
  });
});

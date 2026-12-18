import { describe, expect, it } from 'vitest';
import { isSafeTaskCommentLink } from './taskComment';

describe('isSafeTaskCommentLink', () => {
  it('accepts absolute HTTP and HTTPS links only', () => {
    expect(isSafeTaskCommentLink('https://example.com/path')).toBe(true);
    expect(isSafeTaskCommentLink('http://example.com')).toBe(true);
    expect(isSafeTaskCommentLink('javascript:alert(1)')).toBe(false);
    expect(isSafeTaskCommentLink('data:text/html,hello')).toBe(false);
    expect(isSafeTaskCommentLink('/relative/path')).toBe(false);
    expect(isSafeTaskCommentLink('not a URL')).toBe(false);
  });
});

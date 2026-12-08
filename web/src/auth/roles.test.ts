import { describe, expect, it } from 'vitest';
import { afterLoginPath, homeFor } from './roles';

describe('homeFor', () => {
  it('sends each role to its own home page', () => {
    expect(homeFor('STUDENT')).toBe('/student');
    expect(homeFor('INSTRUCTOR')).toBe('/instructor');
    expect(homeFor('ADMIN')).toBe('/admin');
  });
});

describe('afterLoginPath', () => {
  it('goes to the role home when there is no saved page', () => {
    expect(afterLoginPath('INSTRUCTOR', undefined)).toBe('/instructor');
  });

  it('reopens a saved page inside the role section', () => {
    expect(afterLoginPath('STUDENT', '/student')).toBe('/student');
    expect(afterLoginPath('STUDENT', '/student/tasks/1')).toBe('/student/tasks/1');
  });

  it.each([
    ['another role section', '/admin'],
    ['a path that only shares the prefix', '/studentx'],
    ['another site', '//evil.example/student'],
    ['an absolute URL', 'https://evil.example/student'],
  ])('ignores %s', (_case, from) => {
    expect(afterLoginPath('STUDENT', from)).toBe('/student');
  });
});

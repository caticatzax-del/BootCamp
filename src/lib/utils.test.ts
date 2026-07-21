import { describe, it, expect } from 'vitest';
import { cn } from './utils';

describe('cn', () => {
  it('should merge standard classes', () => {
    expect(cn('bg-red-500', 'text-white')).toBe('bg-red-500 text-white');
  });

  it('should resolve tailwind conflicts', () => {
    expect(cn('bg-red-500', 'bg-blue-500')).toBe('bg-blue-500');
    expect(cn('px-2 py-1', 'p-4')).toBe('p-4');
  });

  it('should handle conditional classes', () => {
    expect(cn('bg-red-500', true && 'text-white')).toBe('bg-red-500 text-white');
    expect(cn('bg-red-500', false && 'text-white')).toBe('bg-red-500');
    expect(cn('bg-red-500', undefined, null, '', 'text-white')).toBe('bg-red-500 text-white');
  });

  it('should handle objects and arrays', () => {
    expect(cn('bg-red-500', { 'text-white': true, 'font-bold': false })).toBe('bg-red-500 text-white');
    expect(cn(['bg-red-500', 'text-white'])).toBe('bg-red-500 text-white');
  });
});

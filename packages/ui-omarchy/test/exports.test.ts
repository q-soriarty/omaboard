import { describe, expect, it } from 'vitest';
import { faviconTone, memoryHistory } from '../src/index';

const pixels = (...rgba: number[][]): Uint8ClampedArray => new Uint8ClampedArray(rgba.flat());

describe('the tone of a favicon', () => {
  it('is dark or light when nearly all that shows of it is, and none otherwise', () => {
    expect(faviconTone(pixels([0, 0, 0, 255], [10, 10, 10, 255]))).toBe('dark');
    expect(faviconTone(pixels([255, 255, 255, 255], [240, 240, 240, 255]))).toBe('light');
    expect(faviconTone(pixels([0, 0, 0, 255], [255, 255, 255, 255]))).toBeUndefined();
    expect(faviconTone(pixels([220, 30, 30, 255]))).toBeUndefined();
  });

  it('counts only what shows: a transparent pixel adds nothing, and a blank image has no tone', () => {
    expect(faviconTone(pixels([0, 0, 0, 255], [255, 255, 255, 0]))).toBe('dark');
    expect(faviconTone(pixels([255, 255, 255, 0]))).toBeUndefined();
    expect(faviconTone(new Uint8ClampedArray())).toBeUndefined();
  });
});

describe('the history in memory', () => {
  it('gives back what it was given and keeps what it is told', () => {
    const history = memoryHistory(['a']);
    expect(history.load()).toEqual(['a']);
    history.save(['b', 'a']);
    expect(history.load()).toEqual(['b', 'a']);
    expect(memoryHistory().load()).toEqual([]);
  });
});

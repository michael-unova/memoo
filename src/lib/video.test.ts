import { describe, expect, it } from 'vitest';
import { baseMime, clock, extOf, fitVideo } from './video';

describe('video stories', () => {
  it('sends at most 720p with even sizes', () => {
    expect(fitVideo(1080, 1920)).toEqual({ width: 720, height: 1280 });
    expect(fitVideo(3840, 2160)).toEqual({ width: 1280, height: 720 });
    expect(fitVideo(481, 853)).toEqual({ width: 482, height: 854 });
    const odd = fitVideo(1079, 1917);
    expect(odd.width % 2 + odd.height % 2).toBe(0);
  });
  it('names files by type', () => {
    expect(baseMime('video/webm;codecs=vp9,opus')).toBe('video/webm');
    expect(extOf('video/webm;codecs=vp8')).toBe('webm');
    expect(extOf('video/mp4')).toBe('mp4');
    expect(extOf('video/quicktime')).toBe('mov');
  });
  it('shows times', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(29.6)).toBe('0:30');
    expect(clock(75)).toBe('1:15');
  });
});

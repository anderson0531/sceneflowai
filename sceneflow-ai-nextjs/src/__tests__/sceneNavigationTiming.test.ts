import { describe, expect, it } from 'vitest'
import {
  buildSceneNavigationTimeline,
  formatNavigationClock,
  NAVIGATION_SECONDS_PER_BEAT,
  sceneNavigationDurationSeconds,
} from '@/lib/script/sceneNavigationTiming'

function sceneWithBeats(count: number, excludedFrom = count) {
  return {
    beats: Array.from({ length: count }, (_, index) => ({
      beatId: `b${index}`,
      sequenceIndex: index,
      kind: 'action' as const,
      excluded: index >= excludedFrom,
    })),
  }
}

describe('sceneNavigationTiming', () => {
  it('counts active beats at 15 seconds each (240 beats = 60:00)', () => {
    expect(NAVIGATION_SECONDS_PER_BEAT).toBe(15)
    expect(sceneNavigationDurationSeconds(sceneWithBeats(4))).toBe(60)
    expect(formatNavigationClock(240 * NAVIGATION_SECONDS_PER_BEAT)).toBe('60:00')
  })

  it('honors explicit legacy navigationSecondsPerBeat on older scenes', () => {
    expect(
      sceneNavigationDurationSeconds({ ...sceneWithBeats(4), navigationSecondsPerBeat: 10 })
    ).toBe(40)
  })

  it('skips excluded beats', () => {
    expect(sceneNavigationDurationSeconds(sceneWithBeats(3, 2))).toBe(30)
  })

  it('is zero when a scene has no active beats', () => {
    expect(sceneNavigationDurationSeconds({})).toBe(0)
    expect(sceneNavigationDurationSeconds(sceneWithBeats(2, 0))).toBe(0)
  })

  it('accumulates start, end, and total across scenes', () => {
    const { marks, totalSeconds } = buildSceneNavigationTimeline([
      sceneWithBeats(2),
      sceneWithBeats(1),
      {},
    ])
    expect(marks.map((mark) => mark.startSeconds)).toEqual([0, 30, 45])
    expect(marks.map((mark) => mark.endSeconds)).toEqual([30, 45, 45])
    expect(marks.map((mark) => mark.durationSeconds)).toEqual([30, 15, 0])
    expect(totalSeconds).toBe(45)
  })

  it('formats floored clocks', () => {
    expect(formatNavigationClock(0)).toBe('0:00')
    expect(formatNavigationClock(200)).toBe('3:20')
    expect(formatNavigationClock(2890)).toBe('48:10')
    expect(formatNavigationClock(10.9)).toBe('0:10')
  })
})

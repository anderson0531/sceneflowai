import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  parseBlueprintProse,
  parseInlineProseRuns,
  splitDenseParagraph,
} from '@/lib/blueprint/formatBlueprintProse'

const ROOT = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('Blueprint prose formatter (readability on mobile & desktop)', () => {
  it('splits a long unbroken wall of prose into readable 2-3 sentence paragraphs while respecting abbreviations', () => {
    const denseWall =
      'Dr. Elena Vance arrives at the coastal observatory before dawn. ' +
      'The U.S. grid telemetry shows a silent cascade building beneath the harbor. ' +
      'She calls St. Jude Medical to warn her sister before the transformers overload. ' +
      'Down in the substation vault, Marcus discovers a deliberate override written into the firmware. ' +
      'Every minute they hesitate pushes the entire peninsula closer to a permanent blackout. ' +
      'Together they must decide whether to cut the main feed or expose the conspiracy live on air.'

    const chunks = splitDenseParagraph(denseWall)
    expect(chunks.length).toBeGreaterThanOrEqual(2)
    expect(chunks.join(' ')).toBe(denseWall)
    // Abbreviations must not cause bogus sentence splits
    expect(chunks[0]).toContain('Dr. Elena Vance')
    expect(chunks[0]).toContain('U.S. grid telemetry')
  })

  it('keeps short paragraphs intact without unnecessary splitting', () => {
    const short = 'A retired watchmaker restores a sunken heirloom. Inside the gears lies an unsent letter.'
    expect(splitDenseParagraph(short)).toEqual([short])
  })

  it('parses markdown headings, bullet lists, ordered lists, and labeled lines into structured blocks', () => {
    const raw = [
      '### Act I — The Fracture',
      '- Opens in rain-slicked amber light.',
      '- Introduces Nadia on the night shift.',
      '',
      '1. Grid anomaly detected',
      '2. Substation lockdown triggered',
      '',
      'Visual Palette: Deep slate blues contrasted against sodium-vapor amber.',
      'Camera Language: Handheld intimacy shifting into locked architectural wide shots.',
    ].join('\n')

    const blocks = parseBlueprintProse(raw)
    expect(blocks).toEqual([
      { type: 'heading', text: 'Act I — The Fracture' },
      {
        type: 'bullet-list',
        items: ['Opens in rain-slicked amber light.', 'Introduces Nadia on the night shift.'],
      },
      {
        type: 'ordered-list',
        items: ['Grid anomaly detected', 'Substation lockdown triggered'],
      },
      {
        type: 'paragraph',
        text: 'Visual Palette: Deep slate blues contrasted against sodium-vapor amber.',
      },
      {
        type: 'paragraph',
        text: 'Camera Language: Handheld intimacy shifting into locked architectural wide shots.',
      },
    ])
  })

  it('parses inline bold, italic, and leading labels cleanly without leaking markdown asterisks', () => {
    expect(parseInlineProseRuns('Tone: **Taut thriller** with *quiet grief*.')).toEqual([
      { type: 'strong', text: 'Tone:' },
      { type: 'text', text: ' ' },
      { type: 'strong', text: 'Taut thriller' },
      { type: 'text', text: ' with ' },
      { type: 'em', text: 'quiet grief' },
      { type: 'text', text: '.' },
    ])
  })

  it('handles CJK dense paragraphs gracefully', () => {
    const cjk =
      '清晨的雾气笼罩着整座海港观测站，海风穿过生锈的铁桥发出低沉的呼啸声。' +
      '艾琳娜在控制台前发现了异常的电流波形，这说明海底主电缆正在承受远超设计上限的负荷。' +
      '她立刻联系地下变电站的马库斯，要求他检查备用断路器的手动锁止装置是否完好。' +
      '马库斯顺着狭窄的检修梯一路向下，在潮湿的配电室里发现了被人刻意篡改过的固件日志。' +
      '如果他们不能在潮汐最高点到来前切断主馈线，整个半岛的医院和交通信号都将陷入黑暗。' +
      '在倒计时的最后十分钟里，两人必须在保护城市基础设施与揭露幕后真相之间做出艰难抉择。'

    const blocks = parseBlueprintProse(cjk)
    expect(blocks.length).toBeGreaterThanOrEqual(2)
    expect(blocks.every((b) => b.type === 'paragraph')).toBe(true)
  })
})

describe('Blueprint share mobile UI layout & overlay fixes', () => {
  it('removes the hovering Open Live Link overlay from PipelineReviewDialog and separates close bar from iframe', () => {
    const dialog = readSource('src/components/landing/PipelineReviewDialog.tsx')
    expect(dialog).not.toContain('Open Live Link')
    expect(dialog).not.toContain('absolute end-3 top-3')
    expect(dialog).toContain('flex flex-col')
    expect(dialog).toContain('min-h-0 flex-1')
    expect(dialog).toContain('className="h-full w-full border-0 bg-black"')
  })

  it('keeps BlueprintReviewHero artwork clean on mobile and renders readable details below the image', () => {
    const hero = readSource('src/components/blueprint/BlueprintReviewHero.tsx')
    expect(hero).toContain('data-mobile-hero-details="true"')
    expect(hero).toContain('sm:hidden')
    // Desktop overlays must stay hidden below sm so they never collide over small mobile posters
    expect(hero).toContain('hidden sm:flex absolute inset-x-0 top-0')
    expect(hero).toContain('hidden sm:flex absolute inset-x-0 bottom-0')
    expect(hero).toContain('BlueprintProseText')
  })

  it('keeps BlueprintShareViewer sticky header slim by rendering promo and round-limit banners inside main', () => {
    const viewer = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const headerEnd = viewer.indexOf('</header>')
    const mainStart = viewer.indexOf('<main')
    const expressBanner = viewer.indexOf('{isExpress4kOrder && !isGuestReviewer && (')
    const roundLimitBanner = viewer.indexOf(
      '{roundLimitReached && !isApproved && !isGuestReviewer && !shareSettings?.clientAutoReviseMode && ('
    )

    expect(headerEnd).toBeGreaterThan(-1)
    expect(mainStart).toBeGreaterThan(headerEnd)
    expect(expressBanner).toBeGreaterThan(mainStart)
    expect(roundLimitBanner).toBeGreaterThan(mainStart)
  })

  it('uses BlueprintProseText across field cards, review sections, resonance panel, and storyboard captions', () => {
    for (const rel of [
      'src/components/blueprint/BlueprintFieldCard.tsx',
      'src/components/blueprint/BlueprintReviewSection.tsx',
      'src/components/blueprint/BlueprintShareResonancePanel.tsx',
      'src/components/blueprint/BlueprintStoryboardPlayer.tsx',
    ]) {
      expect(readSource(rel), `${rel} should render formatted prose`).toContain('BlueprintProseText')
    }
  })

  it('keeps non-fullscreen mobile storyboard stills clear of floating chapter badge overlays and avoids line-clamping captions', () => {
    const player = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    expect(player).toContain("isFullscreen ? 'flex' : 'hidden sm:flex'")
    expect(player).not.toContain('line-clamp-3')
    expect(player).toContain('max-h-40 overflow-y-auto')
  })
})

import {
  DEFAULT_UNIT_BY_LANGUAGE,
  formatLocalizedArea,
  formatLocalizedListingPrice,
  localize360LivingExperienceLabel,
} from './playerI18n'
import type {
  PropertyLanguageCode,
  PropertySocialReelShot,
  PropertySocialReelSpec,
  PropertyTourDTO,
} from './types'

function formatSrtTimestamp(sec: number): string {
  const safe = Math.max(0, sec)
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = Math.floor(safe % 60)
  const ms = Math.round((safe - Math.floor(safe)) * 1000)
  const pad = (n: number, len = 2) => String(n).padStart(len, '0')
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)},${pad(ms, 3)}`
}

const REEL_HOOK_BY_LANG: Record<PropertyLanguageCode, { tourInside: string; linkInBio: string }> = {
  en: { tourInside: 'Step inside in True-Space 360°', linkInBio: 'Tap link to orbit 360° & compare Virtual Staging' },
  es: { tourInside: 'Explora en 360° Real', linkInBio: 'Toca el enlace para explorar en 360° y ver estilos' },
  ja: { tourInside: '360°ルームツアーを体験', linkInBio: 'リンクから360°内覧＆バーチャル模様替えを体験' },
  th: { tourInside: 'ชมห้องจริงแบบ 360°', linkInBio: 'แตะลิงก์เพื่อหมุนชม 360° และเปรียบเทียบสไตล์ตกแต่ง' },
  zh: { tourInside: '沉浸式 360° 实景看房', linkInBio: '点击链接体验 360° 全景看房与虚拟软装对比' },
  ar: { tourInside: 'جولة عقارية حقيقية 360°', linkInBio: 'انقر على الرابط للاستكشاف 360° ومقارنة الديكور' },
  fr: { tourInside: 'Visitez en 360° Réel', linkInBio: 'Cliquez le lien pour explorer en 360° et comparer le home staging' },
  de: { tourInside: 'Echte 360°-Besichtigung', linkInBio: 'Link öffnen für 360°-Rundgang & virtuelles Staging' },
  ko: { tourInside: '실사 360° 룸투어', linkInBio: '링크에서 360° 투어 및 가상 인테리어를 체험하세요' },
  pt: { tourInside: 'Explore em 360° Real', linkInBio: 'Toque no link para girar em 360° e comparar decoração' },
  ru: { tourInside: 'Реальный 360° тур', linkInBio: 'Откройте ссылку для 360° обзора и сравнения декора' },
}

/**
 * Deterministic 9:16 Vertical Social Reel Storyboard & SRT Generator.
 * Repurposes verified room photos, 360° decor layers, Veo Living Experience clips,
 * and Chirp 3 HD multilingual narration into a zero-extra-API-cost TikTok / Reels /
 * YouTube Shorts / WhatsApp / LINE teaser package.
 */
export function buildSocialReelStoryboard(
  tour: PropertyTourDTO,
  options?: {
    language?: PropertyLanguageCode
    includeLivingClips?: boolean
    shareUrl?: string
  }
): PropertySocialReelSpec {
  const lang: PropertyLanguageCode = options?.language || 'en'
  const unit = DEFAULT_UNIT_BY_LANGUAGE[lang] ?? 'usd_sqft'
  const priceStr = formatLocalizedListingPrice(tour.propertySpecs, unit)
  const areaObj = formatLocalizedArea(tour.propertySpecs, unit)
  const specsLine = [
    priceStr,
    tour.propertySpecs?.beds ? `${tour.propertySpecs.beds} BD` : null,
    tour.propertySpecs?.baths ? `${tour.propertySpecs.baths} BA` : null,
    areaObj ? `${areaObj.value} ${areaObj.label}` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const hooks = REEL_HOOK_BY_LANG[lang] ?? REEL_HOOK_BY_LANG.en
  const rooms = [...(tour.rooms || [])].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
  const shots: PropertySocialReelShot[] = []

  // Pick up to 6 punchy shots (interleaving Living Motion videos + hero room stills/panos)
  const panCycle: Array<'left' | 'right' | 'zoom_in'> = ['zoom_in', 'right', 'left']
  let shotIdx = 0

  for (const room of rooms.slice(0, 5)) {
    const heroImg =
      room.room360?.decorLayers?.find((l) => !l.isVirtuallyModified)?.panoramaUrl ||
      room.room360?.asIsMasterUrl ||
      room.perspectives?.N?.originalImageUrl ||
      room.perspectives?.N?.variants?.[0]?.imageUrl ||
      ''

    const scriptRaw =
      room.narrationByLanguage?.[lang]?.script ||
      room.narrationByLanguage?.en?.script ||
      room.description ||
      room.name
    const firstSentence = scriptRaw.split(/(?<=[.!?。！？])\s+/)[0]?.slice(0, 120) || room.name

    if (heroImg) {
      shots.push({
        id: `reel-still-${room.id}`,
        roomId: room.id,
        roomName: room.name,
        durationSec: shotIdx === 0 ? 4.5 : 4.0,
        mediaType: 'image',
        mediaUrl: heroImg,
        overlayHeadline: shotIdx === 0 ? specsLine || tour.title : room.name,
        overlaySubtext: shotIdx === 0 ? tour.propertyAddress || hooks.tourInside : hooks.tourInside,
        captionLine: firstSentence,
        panDirection: panCycle[shotIdx % panCycle.length],
      })
      shotIdx++
    }

    if (options?.includeLivingClips !== false && room.room360?.livingExperiences?.length) {
      const exp = room.room360.livingExperiences[0]
      if (exp.videoUrl && shots.length < 6) {
        shots.push({
          id: `reel-living-${exp.id}`,
          roomId: room.id,
          roomName: room.name,
          durationSec: 4.5,
          mediaType: 'video',
          mediaUrl: exp.videoUrl,
          overlayHeadline: localize360LivingExperienceLabel(exp, lang),
          overlaySubtext: room.name,
          captionLine:
            exp.summaryByLanguage?.[lang] ||
            exp.summary ||
            `${localize360LivingExperienceLabel(exp, lang)} — ${room.name}`,
          panDirection: 'zoom_in',
        })
        shotIdx++
      }
    }

    if (shots.length >= 6) break
  }

  // Build valid SRT subtitle file synced to the exact shot durations
  let cursor = 0
  const srtBlocks: string[] = []
  shots.forEach((shot, i) => {
    const start = formatSrtTimestamp(cursor)
    const end = formatSrtTimestamp(cursor + shot.durationSec - 0.1)
    srtBlocks.push(`${i + 1}\n${start} --> ${end}\n${shot.captionLine}`)
    cursor += shot.durationSec
  })

  const firstAudioUrl =
    rooms[0]?.narrationByLanguage?.[lang]?.audioUrl ||
    rooms[0]?.narrationByLanguage?.en?.audioUrl ||
    null

  const cityTag = (tour.propertyAddress || '')
    .split(',')[1]
    ?.trim()
    .replace(/[^a-zA-Z0-9]/g, '')
  const hashtags = [
    '#RealEstate360',
    '#VirtualTour',
    '#PropertyShowcase',
    '#HomeTour',
    '#VirtualStaging',
    cityTag ? `#${cityTag}RealEstate` : '#LuxuryRealEstate',
  ]

  const linkLine = options?.shareUrl ? `\n\n🔗 ${hooks.linkInBio}: ${options.shareUrl}` : `\n\n🔗 ${hooks.linkInBio}`
  const captionCopy = `${tour.title}${specsLine ? ` | ${specsLine}` : ''}\n${tour.propertyAddress || ''}\n\n${hooks.tourInside} — Verified As-Is 360°, Virtual Declutter & Decor, plus Living Experience motion previews.${linkLine}\n\n${hashtags.join(' ')}`.trim()

  return {
    aspectRatio: '9:16',
    language: lang,
    totalDurationSec: Number(cursor.toFixed(1)),
    title: `${tour.title} — 9:16 Vertical Reel (${lang.toUpperCase()})`,
    captionCopy,
    hashtags,
    srtSubtitles: srtBlocks.join('\n\n'),
    audioUrl: firstAudioUrl,
    shots,
    generatedAt: new Date().toISOString(),
  }
}

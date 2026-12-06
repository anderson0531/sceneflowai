import { describe, expect, it } from 'vitest'
import {
  DIRECTOR_ASSISTANTS,
  buildAssistantPreviewMessage,
  buildAssistantSceneDirection,
  buildAssistantSystemInstruction,
} from '@/lib/tts/productionAssistants'
import { isStructuredSystemInstruction } from '@/lib/tts/characterSystemInstruction'
import { buildGeminiTtsPrompt } from '@/lib/tts/geminiTtsPrompt'
import {
  buildAdvisorNarrationScript,
  buildAdvisorRewritePrompt,
  humanizeSlugline,
  normalizeForSpokenAdvice,
  sanitizeAdvisorSpokenOutput,
} from '@/lib/script/audienceResonance/advisorNarration'

describe('Production Stage AR Advisor Narration', () => {
  it('builds structured Gemini-TTS system instructions for every Production Assistant', () => {
    for (const assistant of DIRECTOR_ASSISTANTS) {
      const instruction = buildAssistantSystemInstruction(assistant, { directorName: 'Brian' })
      expect(isStructuredSystemInstruction(instruction)).toBe(true)
      expect(instruction).toContain(`ROLE: ${assistant.name}`)
      expect(instruction).toContain('DELIVERY RULES:')
      expect(instruction).toContain('WPM')

      const prompt = buildGeminiTtsPrompt({
        audioType: 'dialogue',
        voicePrompt: instruction,
        sceneDirection: buildAssistantSceneDirection('analysis', {
          directorName: 'Brian',
          scriptTitle: 'Night Shift',
        }),
      })
      // Structured path bypasses generic audiobook narrator prosody
      expect(prompt).not.toContain('audiobook narrator')
      expect(prompt).toContain('SCENE DIRECTION:')
      expect(prompt).toContain('Speak only the words in the text field.')
    }
  })

  it('produces natural, non-robotic assistant preview greetings', () => {
    for (const assistant of DIRECTOR_ASSISTANTS) {
      const msg = buildAssistantPreviewMessage(assistant, 'Brian')
      expect(msg).toContain('Brian')
      expect(msg).toContain(assistant.name)
      expect(msg).toContain('[short pause]')
      expect(msg.toLowerCase()).not.toContain('highly optimized')
      expect(msg.toLowerCase()).not.toContain('will be your voice for this session')
    }
  })

  it('humanizes screenplay sluglines for natural speech', () => {
    expect(humanizeSlugline('INT. COFFEE SHOP - NIGHT')).toBe('inside the coffee shop at night')
    expect(humanizeSlugline('EXT. CITY ROOFTOP - DAY')).toBe('outside at the city rooftop during the day')
    expect(humanizeSlugline('INT. THE ARCHIVE - DAWN')).toBe('inside the archive at dawn')
    expect(humanizeSlugline('INT./EXT. SEDAN - CONTINUOUS')).toBe('around sedan')
  })

  it('normalizes markdown, abbreviations, scores, and ranges into spoken language', () => {
    const raw =
      '**Scene 3** (INT. LAB - NIGHT) has heavy V.O. and weak CTA [high]. Score 78/100 across Scenes 3-5 with Show/Tell issues.'
    const spoken = normalizeForSpokenAdvice(raw)
    expect(spoken).not.toContain('**')
    expect(spoken).not.toContain('INT.')
    expect(spoken).not.toContain('V.O.')
    expect(spoken).not.toContain('CTA')
    expect(spoken).not.toContain('[high]')
    expect(spoken).toContain('inside the lab at night')
    expect(spoken).toContain('voiceover')
    expect(spoken).toContain('call to action')
    expect(spoken).toContain('78 out of 100')
    expect(spoken).toContain('Scenes 3 through 5')
    expect(spoken).toContain('show versus tell')
  })

  it('preserves documented Gemini pacing tags while stripping unsupported stage brackets', () => {
    const raw = 'First point. [short pause] [whispering loudly] Second point. [medium pause]'
    const cleaned = sanitizeAdvisorSpokenOutput(`"${raw}"`)
    expect(cleaned).toContain('[short pause]')
    expect(cleaned).toContain('[medium pause]')
    expect(cleaned).not.toContain('[whispering loudly]')
    expect(cleaned.startsWith('"')).toBe(false)
  })

  it('writes conversational advisor briefings for overview, strengths, improvements, and recommendations', () => {
    const marcus = DIRECTOR_ASSISTANTS[0]!
    const sampleReview = {
      overallScore: 84,
      categories: [
        { name: 'Pacing', score: 88 },
        { name: 'Emotional Resonance', score: 90 },
        { name: 'Dialogue', score: 74 },
      ],
      analysis: 'Act one hooks quickly.\n\nAct two lingers in Scene 4 (INT. HALLWAY - NIGHT).',
      strengths: ['Sharp opening hook in Scene 1', 'Compelling character chemistry in Scene 3'],
      improvements: ['Tighten V.O. exposition in Scene 4', 'Clarify the stakes before Scene 7'],
      recommendations: [{ text: 'Trim the hallway monologue in Scene 4', priority: 'high' }],
      sceneAnalysis: [
        {
          sceneNumber: 4,
          sceneHeading: 'INT. HALLWAY - NIGHT',
          score: 68,
          notes: 'Over-explained V.O. slows momentum.',
        },
      ],
      targetDemographic: 'Prestige sci-fi thriller fans',
      emotionalImpact: 'Builds slow-burn dread with a heartfelt finale',
    }

    const overview = buildAdvisorNarrationScript(sampleReview, 'overview', {
      assistant: marcus,
      directorName: 'Brian',
      scriptTitle: 'Signal Lost',
    })
    expect(overview).toContain('84 out of 100')
    expect(overview).toContain('Brian')
    expect(overview).toContain('Signal Lost')
    expect(overview).not.toContain('Overall score:')
    expect(overview).not.toContain('Category scores.')

    const strengths = buildAdvisorNarrationScript(sampleReview, 'strengths', {
      assistant: marcus,
      directorName: 'Brian',
    })
    expect(strengths).toContain('First off,')
    expect(strengths).toContain('[short pause]')
    expect(strengths).not.toMatch(/^Strengths:/i)

    const improvements = buildAdvisorNarrationScript(sampleReview, 'improvements', {
      assistant: marcus,
      directorName: 'Brian',
    })
    expect(improvements).toContain('voiceover')
    expect(improvements).not.toContain('V.O.')
    expect(improvements).not.toMatch(/^Areas for improvement:/i)

    const recs = buildAdvisorNarrationScript(sampleReview, 'recommendations', {
      assistant: marcus,
    })
    expect(recs).toContain('inside the hallway at night')
    expect(recs).not.toContain('INT. HALLWAY')
  })

  it('builds a targeted multilingual advisor rewrite prompt', () => {
    const sarah = DIRECTOR_ASSISTANTS.find((a) => a.id === 'creative-story-partner')!
    const prompt = buildAdvisorRewritePrompt({
      section: 'strengths',
      assistant: sarah,
      review: { strengths: ['Great visual tension in Scene 2'] },
      language: 'es',
      directorName: 'Brian',
      scriptTitle: 'Echoes',
    })
    expect(prompt).toContain('Sarah')
    expect(prompt).toContain('Creative Story Partner')
    expect(prompt).toContain('language code "es"')
    expect(prompt).toContain('[short pause]')
  })

  it('produces deterministic spoken scripts via advisorAudioServer when skipLlmPolish is set', async () => {
    const { generateAdvisorSpokenScript } = await import(
      '@/lib/script/audienceResonance/advisorAudioServer'
    )
    const marcus = DIRECTOR_ASSISTANTS[0]!
    const res = await generateAdvisorSpokenScript({
      section: 'briefing',
      assistant: marcus,
      review: {
        overallScore: 86,
        categories: [
          { name: 'Pacing', score: 90 },
          { name: 'Dialogue', score: 78 },
        ],
        strengths: ['Opening tension in Scene 1 (INT. SUBWAY - NIGHT) hooks instantly.'],
        improvements: ['Reduce V.O. in Scene 3 to let the visual beat land.'],
      },
      directorName: 'Brian',
      scriptTitle: 'Night Train',
      skipLlmPolish: true,
    })

    expect(res.polishedByLlm).toBe(false)
    expect(res.spokenText).toContain('86 out of 100')
    expect(res.spokenText).toContain('inside the subway at night')
    expect(res.spokenText).toContain('voiceover')
    expect(res.spokenText).not.toContain('INT. SUBWAY')
    expect(res.spokenText).not.toContain('V.O.')
  })
})

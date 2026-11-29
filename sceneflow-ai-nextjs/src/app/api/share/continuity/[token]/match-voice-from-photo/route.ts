import { NextRequest, NextResponse } from 'next/server'
import ClientAssetSubmission from '@/models/ClientAssetSubmission'
import Project from '@/models/Project'
import { ensureProducerPlatformSchema } from '@/lib/database/migrateProducerPlatform'
import { resolveActiveContinuitySession } from '@/lib/continuity/continuityPortalService'
import { getLatestCustomerConsent } from '@/lib/producer/producerProfileService'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import { generateText, generateWithVision } from '@/lib/vertexai/gemini'
import {
  buildWardrobeVoiceAnalysisPrompt,
  parseWardrobeVoiceAnalysisJson,
} from '@/lib/character/wardrobeVoiceAnalysis'
import { buildGoogleVoiceAssignment } from '@/lib/tts/pickGeminiBaseVoice'

export const runtime = 'nodejs'
export const maxDuration = 60

type RouteCtx = { params: Promise<{ token: string }> }

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await ensureProducerPlatformSchema()

    const resolved = await resolveActiveContinuitySession(token)
    if (!resolved) {
      return NextResponse.json(
        { success: false, error: 'Continuity link not found or expired' },
        { status: 404 }
      )
    }

    const { session, payload } = resolved
    if (payload.allowVoiceCapture === false) {
      return NextResponse.json(
        { success: false, error: 'Voice capture is disabled on this continuity link' },
        { status: 403 }
      )
    }

    const consent = await getLatestCustomerConsent(session.id)
    if (payload.clientMode && !consent) {
      return NextResponse.json(
        {
          success: false,
          error: 'CONSENT_REQUIRED: Customer consent is required before generating a voice profile',
        },
        { status: 403 }
      )
    }

    const body = await req.json().catch(() => ({}))
    const characterSlotId = String(body.characterSlotId || '').trim()
    const slotMatch = payload.slots.find((s) => s.slotId === characterSlotId)
    const characterName = String(
      body.characterName || slotMatch?.name || 'Listing Advisor'
    )
      .trim()
      .slice(0, 120)

    if (!characterSlotId) {
      return NextResponse.json(
        { success: false, error: 'characterSlotId is required' },
        { status: 400 }
      )
    }

    // Resolve best portrait photo URL (explicit body -> latest uploaded image for slot -> slot reference image)
    let photoUrl = typeof body.photoUrl === 'string' ? body.photoUrl.trim() : ''
    if (!photoUrl) {
      const latestPhoto = await ClientAssetSubmission.findOne({
        where: {
          collab_session_id: session.id,
          slot_id: characterSlotId,
          slot_type: 'character',
          quarantine_status: 'clean',
        },
        order: [['created_at', 'DESC']],
      })
      photoUrl = latestPhoto?.blob_url || slotMatch?.referenceImageUrl || ''
    }

    const role = String(body.role || slotMatch?.role || 'Listing Advisor').trim()
    const description = String(body.description || slotMatch?.description || '').trim()
    const hasPortrait = Boolean(photoUrl && /^https?:\/\//i.test(photoUrl))

    const prompt = buildWardrobeVoiceAnalysisPrompt(characterName, {
      characterRole: role,
      characterDescription:
        description ||
        `${characterName} (${role}), warm consultative property tour host with clear articulation and approachable luxury tone.`,
      hasPortrait,
    })

    let voiceSummary = `Warm, polished, consultative voice matched to ${characterName} (${role}).`
    let voiceDescription = voiceSummary
    let gender: string | undefined
    let apparentAge: string | undefined
    let vocalAttributes:
      | {
          register: 'low' | 'low-mid' | 'mid' | 'mid-high' | 'high'
          vocalWeight: 'light' | 'medium' | 'heavy'
          timbre: string
          accent: string
          cadence: string
          wpm: number
          emotionalState: string
          inflection: string
          tone: string
        }
      | undefined

    try {
      let resultText = ''
      if (hasPortrait) {
        const imgRes = await fetch(photoUrl)
        if (imgRes.ok) {
          const buf = Buffer.from(await imgRes.arrayBuffer())
          const mimeType = imgRes.headers.get('content-type') || 'image/jpeg'
          const visionRes = await generateWithVision(
            [
              { inlineData: { mimeType, data: buf.toString('base64') } },
              { text: prompt },
            ],
            {
              model: getGeminiTextModel('flash'),
              responseMimeType: 'application/json',
              temperature: 0.4,
              maxOutputTokens: 2048,
              thinkingLevel: 'low',
            }
          )
          resultText = visionRes.text?.trim() || ''
        }
      }

      if (!resultText) {
        const textRes = await generateText(prompt, {
          model: getGeminiTextModel('flash'),
          responseMimeType: 'application/json',
          temperature: 0.4,
          maxOutputTokens: 2048,
          thinkingLevel: 'low',
        })
        resultText = textRes.text?.trim() || ''
      }

      const parsed = parseWardrobeVoiceAnalysisJson(resultText, {
        confidence: hasPortrait ? 'vision' : 'narrative',
      })
      if (parsed) {
        voiceDescription = parsed.voiceDescription || voiceSummary
        voiceSummary = voiceDescription.slice(0, 180)
        gender = parsed.gender || undefined
        apparentAge = parsed.apparentAge || undefined
        const va = parsed.vocalAttributes
        if (va) {
          const reg = String(va.register || va.pitch || '').toLowerCase()
          const register: 'low' | 'low-mid' | 'mid' | 'mid-high' | 'high' = reg.includes('high')
            ? 'mid-high'
            : reg.includes('low') || reg.includes('deep')
              ? 'low-mid'
              : 'mid'
          vocalAttributes = {
            register,
            vocalWeight: 'medium',
            timbre: va.timbre || va.texture || 'warm, clear, studio-balanced',
            accent: va.accent || 'neutral standard',
            cadence: va.pace || 'measured consultative walkthrough cadence',
            wpm: typeof va.wpm === 'number' && va.wpm > 80 ? va.wpm : 145,
            emotionalState: va.emotionalDefault || 'welcoming and confident',
            inflection: va.inflection || 'natural conversational rise and warmth',
            tone: va.warmth || va.authority || 'approachable luxury host',
          }
        }
      }
    } catch (analysisErr) {
      console.warn('[continuity match-voice-from-photo] Using deterministic voice fallback:', analysisErr)
    }

    const assignment = buildGoogleVoiceAssignment(voiceDescription, {
      gender,
      name: characterName,
      age: apparentAge,
      role,
      displayName: `${characterName} — AI Photo-Matched Voice`,
    })

    const acousticVoiceDna = {
      summary: voiceSummary,
      gender,
      apparentAge,
      vocalAttributes: vocalAttributes || {
        register: 'mid' as const,
        vocalWeight: 'medium' as const,
        timbre: 'warm, articulate, welcoming',
        accent: 'neutral standard',
        cadence: 'measured consultative tour pacing',
        wpm: 145,
        emotionalState: 'confident and approachable',
        inflection: 'conversational clarity',
        tone: 'polished real estate advisor',
      },
      voiceDesignPrompt: assignment.prompt.slice(0, 290),
      veoVoiceCue: `${characterName} speaks with a ${voiceSummary.slice(0, 140)}`,
      recommendedGeminiBaseVoice: assignment.voiceId,
    }

    const uploaderName =
      String(body.reviewerName || '').trim() ||
      consent?.customer_name ||
      payload.lastReviewerName ||
      'Client'

    const submission = await ClientAssetSubmission.create({
      collab_session_id: session.id,
      project_id: session.project_id,
      owner_user_id: session.owner_user_id,
      slot_id: `voice:${characterSlotId}`,
      slot_type: 'character_voice',
      slot_name: characterName,
      customer_name: uploaderName,
      customer_email: consent?.customer_email || null,
      blob_url: photoUrl || 'ai://photo-matched-voice',
      mime_type: 'application/json',
      file_size_bytes: 0,
      caption: `AI Voice Matched to Photo (${assignment.voiceName})`,
      metadata: {
        mediaKind: 'audio',
        usageIntent: 'reenactment_vo',
        voiceSource: 'photo_matched_ai',
        matchedPhotoUrl: photoUrl || null,
        geminiVoiceId: assignment.voiceId,
        targetCharacterId: characterSlotId,
        targetCharacterName: characterName,
        languageCode: typeof body.locale === 'string' ? body.locale : payload.locale || 'en',
        acousticVoiceDna,
        voiceCloneStatus: 'tier2_dna_ready',
        voiceCloneNote: hasPortrait
          ? 'Generated automatically by AI from agent portrait photo.'
          : 'Generated automatically by AI from host profile.',
      },
      quarantine_status: 'clean',
      approval_status: 'promoted',
    })

    // Sync voice assignment back to Project characters + Continuity session slot
    const project = await Project.findByPk(session.project_id).catch(() => null)
    if (project) {
      const md = ((project.metadata || {}) as Record<string, any>)
      const visionPhase = { ...(md.visionPhase || {}) }
      const chars = Array.isArray(visionPhase.characters) ? [...visionPhase.characters] : []
      let matchedChar = false
      const updatedChars = chars.map((c: any) => {
        if (
          String(c.id || '') === characterSlotId ||
          String(c.name || '').trim().toLowerCase() === characterName.toLowerCase()
        ) {
          matchedChar = true
          return {
            ...c,
            voiceProvider: 'google',
            voiceId: assignment.voiceId,
            voiceName: assignment.voiceName,
            voiceDescription,
            voiceDesignPrompt: acousticVoiceDna.voiceDesignPrompt,
            veoVoiceCue: acousticVoiceDna.veoVoiceCue,
            voiceAcousticDna: acousticVoiceDna,
            voiceSource: 'photo_matched_ai',
          }
        }
        return c
      })
      if (matchedChar) {
        visionPhase.characters = updatedChars
        await project.update({
          metadata: {
            ...md,
            visionPhase,
          },
        })
      }
    }

    const updatedSlots = payload.slots.map((s) =>
      s.slotId === characterSlotId
        ? {
            ...s,
            hasVoiceProfile: true,
            voiceSummary: acousticVoiceDna.summary.slice(0, 160),
            voiceProvider: 'google-photo-match',
          }
        : s
    )
    await session.update({
      payload: {
        ...payload,
        slots: updatedSlots,
      } as unknown as Record<string, unknown>,
    })

    return NextResponse.json({
      success: true,
      submission: {
        id: submission.id,
        slotId: submission.slot_id,
        slotType: submission.slot_type,
        slotName: submission.slot_name,
        customerName: submission.customer_name,
        blobUrl: submission.blob_url,
        mimeType: submission.mime_type,
        caption: submission.caption,
        metadata: submission.metadata || null,
        approvalStatus: submission.approval_status,
      },
      voiceProfile: {
        voiceId: assignment.voiceId,
        voiceName: assignment.voiceName,
        voiceSource: 'photo_matched_ai' as const,
        matchedPhotoUrl: photoUrl || null,
        summary: acousticVoiceDna.summary,
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Photo-matched voice generation failed'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

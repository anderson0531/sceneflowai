import { describe, expect, it } from 'vitest'
import {
  buildClientDeliveryPayload,
  generateHandoffToken,
  hashHandoffToken,
  signSeriesOAuthState,
  verifySeriesOAuthState,
} from '@/lib/series/seriesPublishHandoff'
import { cloneSceneFromSourceEpisode } from '@/lib/series/seriesSceneImport'
import { createDefaultSeriesPublishingConfig } from '@/lib/series/seriesPublishing'

describe('Phase 3 — Client Publish Handoff, Series OAuth State & Scoped Scene Import', () => {
  it('generates opaque handoff tokens and deterministic SHA-256 hashes', () => {
    const t1 = generateHandoffToken()
    const t2 = generateHandoffToken()
    expect(t1.length).toBeGreaterThanOrEqual(32)
    expect(t1).not.toBe(t2)
    expect(hashHandoffToken(t1)).toBe(hashHandoffToken(`  ${t1}  `))
    expect(hashHandoffToken(t1)).toHaveLength(64)
  })

  it('signs and verifies series_handoff OAuth state and rejects tampering or expiry', () => {
    const now = 1_750_000_000_000
    const tokenHash = hashHandoffToken('raw-secret-handoff-token')
    const state = signSeriesOAuthState(
      {
        seriesId: 'series-uuid-1',
        handoffTokenHash: tokenHash,
        returnTo: '/deliver/raw-secret-handoff-token',
        openerOrigin: 'https://sceneflowai.studio',
        popup: false,
      },
      now,
      60_000
    )

    const verified = verifySeriesOAuthState(state, now + 10_000)
    expect(verified).not.toBeNull()
    expect(verified?.seriesId).toBe('series-uuid-1')
    expect(verified?.handoffTokenHash).toBe(tokenHash)

    // Expired rejected
    expect(verifySeriesOAuthState(state, now + 61_000)).toBeNull()

    // Tampered state rejected
    const outer = JSON.parse(Buffer.from(state, 'base64url').toString('utf8')) as {
      kind: string
      body: string
      sig: string
    }
    const decodedBody = JSON.parse(Buffer.from(outer.body, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >
    decodedBody.seriesId = 'attacker-series-uuid'
    const tampered = Buffer.from(
      JSON.stringify({
        ...outer,
        body: Buffer.from(JSON.stringify(decodedBody), 'utf8').toString('base64url'),
      }),
      'utf8'
    ).toString('base64url')
    expect(verifySeriesOAuthState(tampered, now + 10_000)).toBeNull()
  })

  it('builds strict allowlist ClientDeliveryPayload without exposing secrets or revoked bindings', () => {
    const publishing = createDefaultSeriesPublishingConfig('Anderson Family Legacy', 'family_legacy')
    publishing.branding = { studioName: 'LifeFocus Stories', accentColor: '#0ea5e9' }
    publishing.joinCode = {
      code: 'ANDERSON-4821',
      enabled: true,
      studioIntakeToken: 'lf-intake',
    }
    publishing.episodes['ep-1'] = {
      episodeId: 'ep-1',
      episodeNumber: 1,
      projectId: 'secret-internal-project-id',
      publishedToPremierePage: false,
      thumbnailUrl: 'https://cdn.example.com/thumb-1.jpg',
      watchUrlsByLanguage: { en: 'https://cdn.example.com/ep1-4k.mp4' },
      assignedPlaylistKeys: ['all_chapters', 'grandparents'],
      metadataByLanguage: {
        en: {
          title: "Grandad's Air Force Years",
          youtubeDescription: 'Full chaptered description with Series Code: ANDERSON-4821',
          socialPostCopy: 'Watch Grandad’s chapter!',
          tiktokCaption: 'Family legacy',
          tags: ['Family Story'],
        },
      },
    }

    const activePayload = buildClientDeliveryPayload({
      handoff: {
        status: 'active',
        recipient_role: 'steward',
        recipient_name: 'John Anderson',
        allowed_actions: ['preview', 'approve', 'connect_youtube', 'publish_youtube'],
        expires_at: new Date('2026-12-31T00:00:00Z'),
        episode_id: 'ep-1',
        episode_number: 1,
      },
      seriesTitle: 'Anderson Family Legacy',
      seriesMetadata: { shareToken: 'tok-xyz', publishing },
      episodeBlueprint: {
        id: 'ep-1',
        episodeNumber: 1,
        title: "Grandad's Air Force Years",
        logline: 'Memories from 1968.',
        synopsis: 'Ray shares his Air Force years.',
      },
      binding: {
        external_channel_id: 'UC_FAMILY_123',
        external_channel_title: 'The Anderson Family Stories',
        external_channel_url: 'https://www.youtube.com/channel/UC_FAMILY_123',
        allow_pm_publish: true,
        revoked_at: null,
      },
      clientOAuthEnabled: true,
      appOrigin: 'https://stories.lifefocus.com',
    })

    expect(activePayload.connectedChannel).toEqual({
      connected: true,
      channelId: 'UC_FAMILY_123',
      channelTitle: 'The Anderson Family Stories',
      channelUrl: 'https://www.youtube.com/channel/UC_FAMILY_123',
      allowPmPublish: true,
    })
    expect(activePayload.episode.videoUrl).toBe('https://cdn.example.com/ep1-4k.mp4')
    expect(activePayload.joinCode).toBe('ANDERSON-4821')
    expect(JSON.stringify(activePayload)).not.toContain('secret-internal-project-id')

    // Revoked channel binding must appear disconnected
    const revokedPayload = buildClientDeliveryPayload({
      handoff: {
        status: 'active',
        recipient_role: 'steward',
        allowed_actions: ['preview', 'approve'],
        expires_at: new Date('2026-12-31T00:00:00Z'),
        episode_id: 'ep-1',
        episode_number: 1,
      },
      seriesTitle: 'Anderson Family Legacy',
      seriesMetadata: { publishing },
      episodeBlueprint: {
        id: 'ep-1',
        episodeNumber: 1,
        title: "Grandad's Air Force Years",
        logline: 'Memories from 1968.',
        synopsis: 'Ray shares his Air Force years.',
      },
      binding: {
        external_channel_id: 'UC_FAMILY_123',
        external_channel_title: 'The Anderson Family Stories',
        allow_pm_publish: true,
        revoked_at: new Date('2026-12-01T00:00:00Z'),
      },
      clientOAuthEnabled: false,
    })
    expect(revokedPayload.connectedChannel.connected).toBe(false)
    expect(revokedPayload.clientOAuthEnabled).toBe(false)
  })

  it('performs one-way scoped scene import without mutating the source episode', () => {
    const sourceMetadata = {
      visionPhase: {
        script: {
          scenes: [
            { id: 'sc-wedding', sceneNumber: 1, heading: 'EXT. 1958 CHURCH STEPS - DAY' },
            { id: 'sc-home', sceneNumber: 2, heading: 'INT. MAPLE STREET KITCHEN - NIGHT' },
          ],
        },
        sceneProductionState: {
          'sc-wedding': { segments: [{ id: 'seg-1', actualDuration: 18 }] },
        },
      },
    }

    const targetMetadata = {
      visionPhase: {
        script: {
          scenes: [{ id: 'ep2-sc-1', sceneNumber: 1, heading: 'INT. BAKERY - MORNING' }],
        },
        sceneProductionState: {
          'ep2-sc-1': { segments: [{ id: 'seg-ep2', actualDuration: 22 }] },
        },
      },
    }

    const result = cloneSceneFromSourceEpisode({
      sourceMetadata,
      targetMetadata,
      sourceEpisodeNumber: 1,
      sourceSceneId: 'sc-wedding',
      insertAtIndex: 0,
      includeProductionMedia: true,
    })

    expect(result.insertedAtIndex).toBe(0)
    expect(result.newSceneId).toMatch(/^imported-ep1-/)

    const updatedVision = result.updatedTargetMetadata.visionPhase as {
      script: { scenes: Array<Record<string, unknown>> }
      sceneProductionState: Record<string, unknown>
    }
    expect(updatedVision.script.scenes).toHaveLength(2)
    expect(updatedVision.script.scenes[0].id).toBe(result.newSceneId)
    expect(updatedVision.script.scenes[0].sceneNumber).toBe(1)
    expect(updatedVision.script.scenes[1].sceneNumber).toBe(2)
    expect(updatedVision.sceneProductionState[result.newSceneId]).toEqual({
      segments: [{ id: 'seg-1', actualDuration: 18 }],
    })

    // Source metadata remains completely untouched
    expect(sourceMetadata.visionPhase.script.scenes[0].id).toBe('sc-wedding')
    expect(targetMetadata.visionPhase.script.scenes).toHaveLength(1)
  })
})

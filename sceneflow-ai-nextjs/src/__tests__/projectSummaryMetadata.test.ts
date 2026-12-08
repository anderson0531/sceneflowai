import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/config/database', () => ({
  sequelize: {
    query: vi.fn(),
  },
}))

vi.mock('@/lib/database/schemaProbe', () => ({
  hasColumns: vi.fn().mockResolvedValue(true),
}))

import {
  buildFallbackSummaryFromRow,
  buildProjectSummaryMetadata,
} from '@/lib/projects/projectSummaryMetadata'

const ROOT = path.resolve(__dirname, '..', '..')

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8')
}

describe('buildProjectSummaryMetadata', () => {
  it('extracts compact dashboard & card fields and strips huge base64 data URIs', () => {
    const fullMeta = {
      genre: 'Sci-Fi',
      format: 'Short Film',
      duration: 180,
      concept: 'A'.repeat(600),
      tone: 'Cinematic',
      style: 'Neo-Noir',
      targetAudience: 'B'.repeat(400),
      estimatedCost: 42,
      creditsUsed: 120,
      creditsBudget: 500,
      estimatedTotalCredits: 350,
      estimatedCreditsToComplete: 230,
      thumbnailUrl: 'data:image/png;base64,' + 'x'.repeat(50000),
      posterUrl: 'https://blob.vercel-storage.com/poster.jpg',
      thumbnailGeneratedAt: '2026-12-08T00:00:00.000Z',
      seriesId: 'series-123',
      episodeNumber: 2,
      visionPhase: {
        thumbnailUrl: 'https://blob.vercel-storage.com/thumb.jpg',
        billboardUrl: 'https://blob.vercel-storage.com/billboard.jpg',
        reviews: {
          director: { overallScore: 88 },
          audience: { overallScore: 91 },
        },
        script: {
          script: {
            scenes: [{ id: 's1' }, { id: 's2' }, { id: 's3' }],
          },
        },
        production: { hugeBlob: 'z'.repeat(100000) },
      },
      clientOrder: {
        isClientProject: true,
        actionState: 'action_required',
        locale: 'en',
        vertical: 'video_memoir',
        customerName: 'Jane Doe',
        orderCode: 'ORD-42',
        giantUnusedArray: [1, 2, 3],
      },
    }

    const summary = buildProjectSummaryMetadata(fullMeta)

    expect(summary.genre).toBe('Sci-Fi')
    expect(summary.concept).toHaveLength(400)
    expect(summary.targetAudience).toHaveLength(240)
    expect(summary.directorScore).toBe(88)
    expect(summary.audienceScore).toBe(91)
    expect(summary.sceneCount).toBe(3)
    // Base64 thumbnailUrl is ignored in favor of clean HTTPS visionPhase.thumbnailUrl
    expect(summary.thumbnailUrl).toBe('https://blob.vercel-storage.com/thumb.jpg')
    expect(summary.billboardUrl).toBe('https://blob.vercel-storage.com/billboard.jpg')
    expect(summary.posterUrl).toBe('https://blob.vercel-storage.com/poster.jpg')
    expect(summary.visionPhase).toBeUndefined()
    expect(summary.clientOrder).toEqual({
      isClientProject: true,
      actionState: 'action_required',
      locale: 'en',
      vertical: 'video_memoir',
      customerName: 'Jane Doe',
      orderCode: 'ORD-42',
    })
    // Guaranteed tiny inline heap JSONB (<2 KB)
    expect(JSON.stringify(summary).length).toBeLessThan(2048)
  })

  it('builds fallback summary purely from inline scalar columns when summary_metadata is null', () => {
    const fallback = buildFallbackSummaryFromRow({
      genre: 'Documentary',
      duration: 120,
      style: 'Naturalistic',
      tone: 'Warm',
      concept: 'Story of a harbor bookshop',
      target_audience: 'Families',
      series_id: 'ser-1',
      episode_number: 1,
    })

    expect(fallback).toEqual({
      genre: 'Documentary',
      duration: 120,
      style: 'Naturalistic',
      tone: 'Warm',
      concept: 'Story of a harbor bookshop',
      targetAudience: 'Families',
      seriesId: 'ser-1',
      episodeNumber: 1,
    })
  })
})

describe('Zero-TOAST GET /api/projects & index contracts', () => {
  it('reads inline summary_metadata instead of 35x metadata-> SQL TOAST decompressions or COUNT(*) OVER()', () => {
    const routeSrc = readRepoFile('src/app/api/projects/route.ts')
    expect(routeSrc).toContain('ensureProjectSummaryColumn')
    expect(routeSrc).toContain('backfillProjectSummaryMetadata')
    expect(routeSrc).toContain('syncProjectSummaryMetadata')
    expect(routeSrc).toContain('"summary_metadata"')
    expect(routeSrc).not.toContain('SUMMARY_METADATA_SQL')
    expect(routeSrc).not.toContain("sequelize.literal('COUNT(*) OVER()')")
    // Client-order facet query uses summary_metadata instead of TOASTed metadata
    expect(routeSrc).toContain("summary_metadata->'clientOrder'->>'isClientProject'")
    expect(routeSrc).not.toMatch(/[^_]metadata->'clientOrder'->>'isClientProject'/)
  })

  it('indexes inline summary_metadata instead of scanning TOASTed metadata in migrateProjectsIndexes', () => {
    const idxSrc = readRepoFile('src/lib/database/migrateProjectsIndexes.ts')
    expect(idxSrc).toContain('ensureProjectSummaryColumn')
    expect(idxSrc).toContain("summary_metadata->'clientOrder'->>'isClientProject'")
    expect(idxSrc).not.toMatch(/[^_]metadata->'clientOrder'->>'isClientProject'/)
  })
})

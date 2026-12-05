import { NextRequest, NextResponse } from 'next/server'
import { generateText } from '@/lib/vertexai/gemini'
import { getAudienceResonanceModel } from '@/lib/config/modelConfig'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { localeDirective } from '@/lib/prompts/localeDirective'
import { resolveProductionAnalysisProfile } from '@/lib/script/audienceResonance/contentProfiles'
import { computeDiminishingSceneScore } from '@/lib/script/audienceResonance/scoring'

export const maxDuration = 120
export const runtime = 'nodejs'

interface SceneAnalysis {
  sceneNumber: number
  sceneHeading: string
  score: number
  storyWeight?: number
  pacing: 'slow' | 'moderate' | 'fast'
  tension: 'low' | 'medium' | 'high'
  characterDevelopment: 'minimal' | 'moderate' | 'strong'
  visualPotential: 'low' | 'medium' | 'high'
  notes: string
  recommendations: SceneRecommendation[]
}

interface SceneRecommendation {
  text: string
  category: string // Matches script-level categories: Dialogue Issues, Narration/Description Issues, etc.
  targetElement?: string // The specific line, action, or element to change
  impact: 'structural' | 'polish' // structural = requires rewrite, polish = minor adjustment
  priority: 'high' | 'medium' | 'low'
  pointsDeducted?: number
}

interface AudienceReviewContext {
  overallScore: number
  categories?: { name: string; score: number; weight: number }[]
  recommendations?: { text: string; priority: string; category?: string }[]
  improvements?: string[]
}

interface AnalyzeScenesRequest {
  projectId: string
  script: {
    title?: string
    logline?: string
    scenes: any[]
    characters?: any[]
  }
  /** Target audience profile + optional user direction (from project audienceDefinition) */
  targetDemographic?: string
  format?: string
  contentIntent?: string
  genre?: string
  vertical?: string
  audienceReview?: AudienceReviewContext
  /** Previous analysis for progressive recommendations (don't repeat old recs) */
  previousAnalyses?: Array<{
    sceneIndex: number
    score: number
    recommendations: Array<string | { text: string; category?: string }>
    analyzedAt?: string
    optimizedAt?: string
  }>
}

export async function POST(req: NextRequest) {
  try {
    const {
      projectId,
      script,
      audienceReview,
      previousAnalyses,
      targetDemographic,
      format,
      contentIntent,
      genre,
      vertical,
    }: AnalyzeScenesRequest = await req.json()

    if (!projectId || !script?.scenes?.length) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      )
    }

    const sceneCount = script.scenes.length
    const profile = resolveProductionAnalysisProfile({
      format,
      contentIntent,
      genre,
      vertical,
      script,
    })
    console.log(`[Scene Analysis] Analyzing ${sceneCount} scenes for project: ${projectId} [profile=${profile.id}]${previousAnalyses?.length ? ' (progressive re-analysis)' : ''}`)

    // Notes and recommendations quote scene content back to the creator, so the
    // analysis has to be written in the language the script is in.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, { projectId })

    const sceneAnalysis = await generateSceneAnalysis(
      script,
      audienceReview,
      previousAnalyses,
      targetDemographic,
      localeDirective(storyLocale, {
        properNouns,
        note: 'The JSON keys and every enum value ("pacing", "impact", "priority", "category") stay exactly as specified.',
      }),
      profile
    )

    console.log(`[Scene Analysis] Generated analysis for ${sceneAnalysis.length} scenes`)

    return NextResponse.json({
      success: true,
      sceneAnalysis,
      sceneCount,
      productionProfile: { id: profile.id, label: profile.label },
      generatedAt: new Date().toISOString()
    })
  } catch (error: any) {
    console.error('[Scene Analysis] Error:', error)
    return NextResponse.json(
      { error: error.message || 'Failed to analyze scenes' },
      { status: 500 }
    )
  }
}

async function generateSceneAnalysis(
  script: any,
  audienceReview?: AudienceReviewContext,
  previousAnalyses?: AnalyzeScenesRequest['previousAnalyses'],
  targetDemographic?: string,
  languageBlock: string = '',
  profile = resolveProductionAnalysisProfile({ script })
): Promise<SceneAnalysis[]> {
  const sceneCount = script.scenes?.length || 0
  
  if (sceneCount === 0) {
    return []
  }

  // Build progressive analysis context if re-analyzing
  let progressiveContext = ''
  if (previousAnalyses && previousAnalyses.length > 0) {
    const prevEntries = previousAnalyses.map(pa => {
      const prevRecs = (pa.recommendations || []).map(r => typeof r === 'string' ? r : r?.text || '').filter(Boolean)
      const wasOptimized = pa.optimizedAt && pa.analyzedAt && new Date(pa.optimizedAt) > new Date(pa.analyzedAt)
      return `Scene ${pa.sceneIndex + 1} (previous score: ${pa.score}${wasOptimized ? ', EDITED since last analysis' : ''}):
  Previous recommendations already given:
${prevRecs.map(r => `    - ${r}`).join('\n')}`
    }).join('\n\n')

    progressiveContext = `
## PROGRESSIVE ANALYSIS — RE-ANALYSIS MODE
This is a RE-ANALYSIS. The user has already received feedback and may have applied changes.

${prevEntries}

**CRITICAL PROGRESSIVE RULES:**
1. DO NOT repeat any recommendation that was already given above — the user has seen them.
2. If a scene was EDITED since last analysis, evaluate the CURRENT content freshly and acknowledge improvements.
3. If improvements were made, the score MUST increase proportionally (a scene that fixed 2 of 3 structural issues should gain 5-10+ points).
4. Focus on NEW issues, deeper refinements, or next-level polish opportunities.
5. If a scene is now excellent, say so — scores CAN reach 90+ after successful edits.
6. If the same problems persist (user didn't fix them), you may reference them briefly but frame as "still outstanding" rather than repeating the full recommendation.
7. Provide DIFFERENT categories of feedback than previous rounds when possible (e.g., if previous focused on Dialogue, now look at Pacing or Visual).
`
  }

  // Build detailed scene content for analysis
  // Strip empty/trivial narration so the AI doesn't recommend removing narration that doesn't exist
  const sceneDetails = script.scenes.map((scene: any, idx: number) => {
    const heading = scene.heading || 'Untitled'
    const action = scene.action || 'No action'
    const rawNarration = (scene.narration || '').trim()
    const narration = (rawNarration && rawNarration.toLowerCase() !== 'none' && rawNarration !== 'null') ? rawNarration : ''
    const dialogueLines = (scene.dialogue || []).map((d: any) => 
      `    ${d.character || 'UNKNOWN'}: ${d.line || ''}`
    ).join('\n')
    const duration = scene.duration || 0
    
    return `=== SCENE ${idx + 1}: ${heading} ===
Duration: ${duration}s
Action: ${action}
${narration ? `Narration: ${narration}` : ''}
${dialogueLines ? `Dialogue:\n${dialogueLines}` : 'No dialogue'}
---`
  }).join('\n\n')

  // Build script-level context from audienceReview
  let scriptContext = ''
  if (audienceReview) {
    scriptContext = `
## SCRIPT-LEVEL ANALYSIS CONTEXT (from overall review)
The script received an overall Audience Resonance score of ${audienceReview.overallScore}/100.

${audienceReview.categories && audienceReview.categories.length > 0 ? `
Category Scores:
${audienceReview.categories.map(c => `- ${c.name}: ${c.score}/100 (weight: ${c.weight}%)`).join('\n')}
` : ''}

${audienceReview.recommendations && audienceReview.recommendations.length > 0 ? `
Script-Level Issues Identified:
${audienceReview.recommendations.map(r => `- [${r.priority}] ${r.category || 'General'}: ${r.text}`).join('\n')}

IMPORTANT: Your scene-level analysis should identify WHERE these script-level issues occur. 
For each script-level recommendation, identify which specific scenes exhibit this problem.
` : ''}

${audienceReview.improvements && audienceReview.improvements.length > 0 ? `
Required Improvements:
${audienceReview.improvements.map(i => `- ${i}`).join('\n')}
` : ''}

SCORE CALIBRATION:
- The overall script score is ${audienceReview.overallScore}. Scene scores should be consistent with this.
- If the script overall is ${audienceReview.overallScore}, individual scenes should average around that score.
- Some scenes may score higher/lower, but avoid inflating all scenes to 85+ when overall is ${audienceReview.overallScore}.
`
  }

  const hasCulturalSpecificity = /Cultural specificity:/i.test(targetDemographic || '')
  const culturalInstruction = hasCulturalSpecificity
    ? ` This audience is culturally specific — for each scene, validate cultural authenticity (character names & identities, language, customs, faith, setting) and flag generic or stereotyped elements with concrete, culturally-grounded fixes.`
    : ''

  const audienceBlock = targetDemographic?.trim()
    ? `\n## TARGET AUDIENCE (CRITICAL)\n${targetDemographic.trim()}\n\nAnalyze each scene for how well it resonates with this audience. Tailor scores, notes, and recommendations accordingly.${culturalInstruction}\n`
    : ''

  const prompt = `${profile.sceneAnalystPersona}

PRODUCTION TYPE: ${profile.label}
${profile.sceneGuardrail}

Script: ${script.title || 'Untitled Script'}
Logline: ${script.logline || 'No logline provided'}
Total Scenes: ${sceneCount}
${audienceBlock}
${scriptContext}
${progressiveContext}

${sceneDetails}

For EACH scene (1 through ${sceneCount}), provide:

1. **score** (1-100): Overall quality score - USE THIS CALIBRATION:
   - Calculate strictly as 100 minus the sum of \`pointsDeducted\` from recommendations.
   - 90-100: Exceptional - production ready, masterful execution
   - 80-89: Strong - minor polish needed, works well
   - 75-79: Good - solid foundation, some refinement needed
   - 65-74: Fair - has potential but needs noticeable work  
   - 55-64: Needs Work - significant issues to address
   - Below 55: Major Revision - fundamental problems
   
   Note: Be honest and calibrated. A scene that "works but has issues" is 70-79, not 85+.

2. **storyWeight** (1-100): ${profile.sceneMetricSemantics.storyWeight}

3. **pacing**: slow / moderate / fast — ${profile.sceneMetricSemantics.pacing}

4. **tension**: low / medium / high — ${profile.sceneMetricSemantics.tension}

5. **characterDevelopment**: minimal / moderate / strong — ${profile.sceneMetricSemantics.characterDevelopment}

6. **visualPotential**: low / medium / high — ${profile.sceneMetricSemantics.visualPotential}

7. **notes**: One sentence identifying what works well for this ${profile.label} format AND/OR the most impactful improvement needed

8. **recommendations**: Array of 2-4 specific, format-appropriate, actionable fixes. CRITICAL REQUIREMENTS:
   - Each must quote or reference SPECIFIC content from the scene
   - NEVER recommend converting non-fiction, training, memoir, podcast, commercial, or real-estate content into fictional drama
   - Each must specify the category of issue matching this ${profile.label} format
   - Each should include the targetElement (the specific line, action, or element to change)
   - Each MUST specify impact level:
     * "structural" = requires rewriting/restructuring (e.g., condense dialogue, reorder beats, convert narration to action)
     * "polish" = minor adjustment to existing content (e.g., add emotional tag, tweak word choice)
   - Each MUST specify priority and pointsDeducted:
     * "high" = major issue severely affecting scene quality, clarity, or narrative purpose. Assign \`pointsDeducted\`: 10-15
     * "medium" = noticeable issue that weakens the scene's impact. Assign \`pointsDeducted\`: 5-9
     * "low" = minor polish or subjective improvement. Assign \`pointsDeducted\`: 1-4
   
   STRUCTURAL EXAMPLES (impact: "structural"):
   - { "text": "Condense the initial confrontation - combine Ben's first two speeches into one", "category": "Pacing Issues", "targetElement": "Lines 13-15", "impact": "structural", "priority": "high", "pointsDeducted": 12 }
   - { "text": "Replace narration 'Sarah felt torn' with visual action showing hesitation through body language", "category": "Narration/Description Issues", "targetElement": "Narration about Sarah's feelings", "impact": "structural", "priority": "medium", "pointsDeducted": 7 }
   - { "text": "Rewrite Alexander's dialogue to be subtly manipulative instead of directly dismissive", "category": "Dialogue Issues", "targetElement": "ALEXANDER: I understand your concern", "impact": "structural", "priority": "high", "pointsDeducted": 10 }
   
   POLISH EXAMPLES (impact: "polish"):
   - { "text": "Add [hesitantly] tag to SARAH's line to convey internal conflict", "category": "Dialogue Issues", "targetElement": "SARAH: I'll do it", "impact": "polish", "priority": "low", "pointsDeducted": 2 }
   - { "text": "Strengthen the visual description of the security guards' synchronized movements", "category": "Narration/Description Issues", "targetElement": "Action describing guards", "impact": "polish", "priority": "medium", "pointsDeducted": 5 }

OUTPUT FORMAT - Return ONLY valid JSON (no markdown, no code fences):
{
  "sceneAnalysis": [
    {
      "sceneNumber": 1,
      "sceneHeading": "INT. LOCATION - TIME",
      "score": 75,
      "storyWeight": 60,
      "pacing": "moderate",
      "tension": "medium",
      "characterDevelopment": "moderate",
      "visualPotential": "high",
      "notes": "Strong visual opening but dialogue needs more subtext",
      "recommendations": [
        { "text": "Replace 'She was nervous' with visual cues - trembling hands, avoiding eye contact", "category": "Narration/Description Issues", "targetElement": "Narration: She was nervous", "impact": "structural", "priority": "high", "pointsDeducted": 15 },
        { "text": "Add a beat before JOHN's reveal to build suspense", "category": "Pacing Issues", "targetElement": "JOHN: I'm your father", "impact": "structural", "priority": "medium", "pointsDeducted": 10 }
      ]
    }
  ]
}

CRITICAL REMINDERS:
- Analyze ALL ${sceneCount} scenes
- Be constructive but HONEST - calibrate scores realistically
- Every recommendation must reference specific content from the scene
- Mark issues that require REWRITING as "structural", minor tweaks as "polish"
- Ensure JSON is valid with proper escaping
${languageBlock}`

  // Token budget: 500 tokens per scene for detailed analysis
  const tokenBudget = Math.min(32000, 4000 + sceneCount * 500)
  
  console.log(`[Scene Analysis] Calling Gemini with ${tokenBudget} token budget for ${sceneCount} scenes`)

  const result = await generateText(prompt, {
    model: getAudienceResonanceModel(),
    temperature: 0.2,
    maxOutputTokens: tokenBudget,
    responseMimeType: 'application/json',
  })

  if (!result.text) {
    console.error('[Scene Analysis] Empty response from Gemini')
    return []
  }

  console.log(`[Scene Analysis] Raw response length: ${result.text.length}`)

  // Parse JSON response
  let jsonText = result.text.trim()
  
  // Extract from markdown code blocks if present
  const codeBlockMatch = jsonText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  if (codeBlockMatch) {
    jsonText = codeBlockMatch[1].trim()
  }

  try {
    const parsed = JSON.parse(jsonText)
    const analyses = parsed.sceneAnalysis || parsed.scenes || []
    
    // Validate and normalize each scene analysis with diminishing deduction calibration
    return analyses.map((sa: any, idx: number) => {
      const normalizedRecs: SceneRecommendation[] = Array.isArray(sa.recommendations)
        ? sa.recommendations.map((rec: any) => {
            if (typeof rec === 'string') {
              return { text: rec, category: 'General', impact: 'structural' as const, priority: 'medium' as const }
            }
            return {
              text: rec.text || rec,
              category: rec.category || 'General',
              targetElement: rec.targetElement,
              impact: rec.impact === 'polish' ? ('polish' as const) : ('structural' as const),
              priority: ['high', 'medium', 'low'].includes(rec.priority) ? rec.priority : ('medium' as const),
              pointsDeducted: typeof rec.pointsDeducted === 'number' ? rec.pointsDeducted : undefined,
            }
          })
        : []
      return {
        sceneNumber: sa.sceneNumber || idx + 1,
        sceneHeading: sa.sceneHeading || script.scenes[idx]?.heading || 'Unknown',
        score: computeDiminishingSceneScore(
          normalizedRecs,
          typeof sa.score === 'number' ? sa.score : undefined
        ),
        storyWeight: Math.min(100, Math.max(1, sa.storyWeight || 50)),
        pacing: ['slow', 'moderate', 'fast'].includes(sa.pacing) ? sa.pacing : 'moderate',
        tension: ['low', 'medium', 'high'].includes(sa.tension) ? sa.tension : 'medium',
        characterDevelopment: ['minimal', 'moderate', 'strong'].includes(sa.characterDevelopment)
          ? sa.characterDevelopment
          : 'moderate',
        visualPotential: ['low', 'medium', 'high'].includes(sa.visualPotential) ? sa.visualPotential : 'medium',
        notes: sa.notes || 'No specific notes',
        recommendations: normalizedRecs,
      }
    })
  } catch (parseError) {
    console.error('[Scene Analysis] JSON parse error:', parseError)
    console.error('[Scene Analysis] Response preview:', jsonText.substring(0, 500))
    return []
  }
}

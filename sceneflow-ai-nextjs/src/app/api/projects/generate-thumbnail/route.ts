import { NextRequest, NextResponse } from 'next/server'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import Project from '@/models/Project'
import { sequelize } from '@/config/database'
import { uploadImageToBlob } from '@/lib/storage/blob'
import { generateImageWithGemini } from '@/lib/gemini/imageClient'
import { GEMINI_IMAGE_MODELS } from '@/lib/config/modelConfig'
import { syncProjectSummaryMetadata } from '@/lib/projects/projectSummaryMetadata'

export const maxDuration = 60

export async function POST(request: NextRequest) {
  try {
    const { projectId, description, title, genre, userApiKey, customPrompt } = await request.json()

    if (!projectId) {
      return NextResponse.json(
        { success: false, error: 'Project ID is required' },
        { status: 400 }
      )
    }

    // TODO: BYOK - Use user's Gemini API key when BYOK is implemented
    // For now, use platform Gemini API key
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({
        success: false,
        error: 'Gemini API not configured. Please set GEMINI_API_KEY.',
        requiresBYOK: true
      }, { status: 400 })
    }

    // Use custom prompt if provided, otherwise generate default
    let enhancedPrompt: string
    
    if (customPrompt) {
      // Typed by the creator; the image model needs English.
      const { storyLocale, properNouns } = await resolveRequestStoryLocale(request, { projectId })
      enhancedPrompt = await englishForModel(customPrompt, storyLocale, properNouns)
      console.log('[Thumbnail] Using custom prompt from user')
    } else {
      // Build default cinematic thumbnail prompt
      const projectInfo = [
        title ? `Film Title: ${title}` : '',
        genre ? `Genre: ${genre}` : '',
        description ? `Concept: ${description}` : ''
      ].filter(Boolean).join('\n')

      enhancedPrompt = `Create an engaging and cinematic 16:9 thumbnail image for a film with the following details:

${projectInfo}

Style Requirements:
- Professional film poster quality, suitable for thumbnail display
- Cinematic lighting with high contrast and dramatic shadows
- Visually striking composition with strong focal point
- Film marketing quality, eye-catching and memorable
- Wide angle cinematic framing
- Professional studio lighting with dramatic highlights
- 16:9 landscape aspect ratio
- No text, titles, or watermarks on the image
- Photorealistic or stylized based on genre appropriateness`
      
      console.log('[Thumbnail] Using default generated prompt')
    }

    console.log('[Thumbnail] Generating with Gemini 3 Pro Image...')

    // Generate image using Gemini API
    const base64Image = await generateImageWithGemini(enhancedPrompt, {
      aspectRatio: '16:9',
      numberOfImages: 1,
      imageSize: '2K'
    })
    
    console.log('[Thumbnail] Image generated, uploading to Vercel Blob...')
    
    // Upload to Vercel Blob storage
    const blobUrl = await uploadImageToBlob(base64Image, `thumbnails/${projectId}-${Date.now()}.png`)
    console.log('[Thumbnail] Uploaded to Blob:', blobUrl)
    
    // Update project metadata with the thumbnail
    await sequelize.authenticate()
    
    const project = await Project.findByPk(projectId)
    if (!project) {
      return NextResponse.json({
        success: false,
        error: 'Project not found'
      }, { status: 404 })
    }

    // Update the metadata with Blob URL and prompt used
    const updatedMetadata = {
      ...project.metadata,
      thumbnail: blobUrl, // URL instead of base64
      thumbnailPrompt: enhancedPrompt, // Save prompt for editing/reference
      thumbnailGeneratedAt: new Date().toISOString()
    }

    await project.update({ metadata: updatedMetadata })
    await syncProjectSummaryMetadata(projectId, updatedMetadata)

    console.log('[Thumbnail] Successfully generated and saved thumbnail for project:', projectId)

    return NextResponse.json({ 
      success: true, 
      imageUrl: blobUrl, // Return Blob URL, not base64
      promptUsed: enhancedPrompt, // Return the actual prompt used
      model: GEMINI_IMAGE_MODELS.flash,
      provider: 'vertex-gemini-image',
      usedBYOK: !!userApiKey,
      storageType: 'vercel-blob'
    })

  } catch (error) {
    console.error('[Thumbnail] Generation error:', error)
    return NextResponse.json({ 
      success: false,
      error: error instanceof Error ? error.message : 'Internal server error' 
    }, { status: 500 })
  }
}


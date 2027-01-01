import { create } from 'zustand';
import type { SidebarProjectBudgetSummary } from '@/lib/credits/sceneBudgetTypes';
// Local fallback type since legacy Vision types were removed
export interface StoryboardPanelData {
  id: string;
  frameNumber?: number;
  shotType?: string;
  description?: string;
  imagePrompt?: string;
  audio?: {
    scene?: boolean;
    natural?: boolean;
    dialogue?: boolean;
    ai?: boolean;
  };
  duration?: string;
  style?: string;
  camera?: string;
  lighting?: string;
}

export interface Beat {
  id: string;
  title: string;
  act: string;
  slugline: string;
  summary?: string;
  // Story Hub structured metadata
  objective?: string;
  keyAction?: string;
  emotionalTone?: 'Tense' | 'Wondrous' | 'Contemplative' | 'Joyful' | 'Somber';
  charactersPresent?: string[];
  // Visuals
  thumbnailUrl?: string | null;
  storyboardFrames?: Array<{ id: string; imageUrl: string; prompt?: string; updatedAt?: string }>;
  // Timeline
  estimatedDuration?: number; // seconds
  startTimeSec?: number; // computed timeline start
  endTimeSec?: number;   // computed timeline end
  // Script
  script?: string;
  scriptVersions?: Array<{ id: string; createdAt: string; label?: string; text: string }>;
  // New context controls
  sceneCharacters?: string[]; // ids from treatment.characters
  targetSeconds?: number;     // desired duration target for balancing
}

export interface User {
  id: string;
  email: string;
  name: string;
  userType: 'filmmaker' | 'content-creator' | 'business' | 'educator';
  credits: number;
  monthlyCredits: number;
  subscriptionTier: 'trial' | 'starter' | 'pro' | 'studio' | 'enterprise';
  hasBYOK: boolean;
  projects: Project[];
  ideas: Idea[];
  createdAt: Date;
  updatedAt: Date;
}

export interface Scene {
  id: string;
  title: string;
  description: string;
  duration: number;
  visualNotes: string;
  audioNotes: string;
  order: number;
}

export interface Direction {
  id: string;
  sceneId: string;
  cameraAngle: string;
  movement: string;
  lighting: string;
  props: string;
  talent: string;
  notes: string;
}

export interface VideoVersion {
  id: string;
  name: string;
  status: 'processing' | 'completed' | 'failed';
  progress: number;
  duration: number;
  quality: string;
  createdAt: string;
  thumbnail?: string;
}

export interface GenerationSettings {
  quality: string;
  format: string;
  aspectRatio: string;
  frameRate: string;
}

export interface Project {
  id: string;
  title: string;
  description: string;
  currentStep: WorkflowStep;
  progress: number; // 0-100
  status: 'draft' | 'in-progress' | 'completed' | 'archived';
  createdAt: Date;
  updatedAt: Date;
  completedSteps: WorkflowStep[];
  metadata: {
    genre?: string;
    format?: string;
    contentIntent?: 'fiction' | 'informational' | 'commercial' | 'conversational' | 'real_estate';
    duration?: number;
    targetAudience?: string;
    style?: string;
    concept?: string;
    keyMessage?: string;
    tone?: string;
    scenes?: Scene[];
    directions?: Direction[];
    videoVersions?: VideoVersion[];
    generationSettings?: GenerationSettings;
    selectedIdea?: any;
    storyboard?: any[];
    storyboardMetadata?: any;
    notes?: string[];
    prompts?: string[];
    fountain?: string;
    scriptBlocks?: any[];
    changelog?: { id: string; timestamp: string; action: string; details?: string }[];
    // Enhanced project structure
    projectType?: 'short' | 'medium' | 'long';
    storyStructure?: 'linear' | 'three-act' | 'hero-journey' | 'save-the-cat' | 'custom';
    targetRuntime?: number;
    budget?: number;
    acts?: any[];
    currentChapter?: string;
    globalElements?: {
      characters?: any[];
      locations?: any[];
      props?: any[];
      visualStyle?: any;
      tone?: string;
      theme?: string;
        blueprintStoryboard?: any;
      };
  };
}

export interface Idea {
  id: string;
  title: string;
  description: string;
  category: string;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

export type { WorkflowStep } from '@/types/enhanced-project'
import type { WorkflowStep } from '@/types/enhanced-project'

export interface BYOKSettings {
  llmProvider: {
    name: 'google-gemini' | 'openai' | 'anthropic';
    apiKey: string;
    isConfigured: boolean;
  };
  imageGenerationProvider: {
    name: 'google-gemini' | 'openai-dalle' | 'stability-ai';
    apiKey: string;
    isConfigured: boolean;
  };
  videoGenerationProvider: {
    name: 'google-veo' | 'runway' | 'pika-labs';
    apiKey: string;
    isConfigured: boolean;
  };
}

interface AppState {
  // User state
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  
  // Project state
  currentProject: Project | null;
  projects: Project[];
  setProjects: (projects: Project[]) => void;
  storyboardPanels: StoryboardPanelData[];
  beatSheet: Beat[];
  isBeatSheetDirty: boolean;
  
  // Workflow state
  currentStep: WorkflowStep;
  stepProgress: Record<WorkflowStep, number>; // 0-100 for each step
  
  // BYOK settings
  byokSettings: BYOKSettings;
  
  // UI state
  sidebarOpen: boolean;
  theme: 'light' | 'dark' | 'system';
  cueAssistantOpen: boolean;
  
  // Sidebar data for unified GlobalSidebar
  sidebarData: {
    reviewScores: { director: number | null; audience: number | null } | null;
    audienceReviewDetails: {
      categories: { name: string; score: number; weight?: number }[];
      targetDemographic?: string;
      emotionalImpact?: string;
    } | null;
    projectStats: { sceneCount: number; castCount: number; durationMinutes: number; estimatedCredits: number } | null;
    projectBudgetSummary: SidebarProjectBudgetSummary | null;
    progressData: {
      hasFilmTreatment?: boolean;
      hasScreenplay?: boolean;
      sceneCount?: number;
      refLibraryCount?: number;
      imageProgress?: number;
      audioProgress?: number;
    } | null;
    quickActionHandlers: Record<string, () => void>;
    isGeneratingReviews?: boolean;
    selectedVoiceId: string | null;
    selectedVoiceName: string | null;
  };
  
  // Sidebar actions
  setSidebarReviewScores: (scores: { director: number | null; audience: number | null } | null) => void;
  setSidebarAudienceReviewDetails: (details: { categories: { name: string; score: number; weight?: number }[]; targetDemographic?: string; emotionalImpact?: string } | null) => void;
  setSidebarProjectStats: (stats: { sceneCount: number; castCount: number; durationMinutes: number; estimatedCredits: number } | null) => void;
  setSidebarProjectBudgetSummary: (summary: SidebarProjectBudgetSummary | null) => void;
  setSidebarProgressData: (data: { hasFilmTreatment?: boolean; hasScreenplay?: boolean; sceneCount?: number; refLibraryCount?: number; imageProgress?: number; audioProgress?: number } | null) => void;
  registerQuickActionHandler: (actionId: string, handler: () => void) => void;
  unregisterQuickActionHandler: (actionId: string) => void;
  setIsGeneratingReviews: (isGenerating: boolean) => void;
  setSidebarVoiceSelection: (voiceId: string | null, voiceName: string | null) => void;
  clearSidebarData: () => void;
  
  // Cue Assistant state
  cueConversation: {
    messages: Array<{
      id: string;
      type: 'user' | 'assistant';
      content: string;
      timestamp: Date;
    }>;
    hasUnreadNotifications: boolean;
    lastProjectRatingChange: Date | null;
  };
  
  // Actions
  setUser: (user: User | null) => void;
  setAuthenticated: (status: boolean) => void;
  setLoading: (loading: boolean) => void;
  
  setCurrentProject: (project: Project | null) => void;
  addProject: (project: Project) => void;
  updateProject: (projectId: string, updates: Partial<Project>) => void;
  deleteProject: (projectId: string) => void;
  
  setStoryboardPanels: (panels: StoryboardPanelData[]) => void;
  updateStoryboardPanel: (panelId: string, updatedData: Partial<StoryboardPanelData>) => void;

  setBeats: (beats: Beat[]) => void;
  updateBeat: (beatId: string, updates: Partial<Beat>) => void;
  reorderBeats: (newOrder: Beat[]) => void;
  addBeat: () => void;
  deleteBeat: (beatId: string) => void;
  saveBeatSheet: () => Promise<void>;

  setCurrentStep: (step: WorkflowStep) => void;
  updateStepProgress: (step: WorkflowStep, progress: number) => void;
  advanceToNextStep: () => void;
  canAdvanceToStep: (step: WorkflowStep) => boolean;
  
  updateBYOKSettings: (provider: keyof BYOKSettings, settings: Partial<BYOKSettings[keyof BYOKSettings]>) => void;
  setBYOKProvider: (provider: keyof BYOKSettings, name: string, apiKey: string) => void;
  appendCurrentProjectNote: (note: string) => void;
  applyCueSuggestion: (opts: { content: string; addNote?: boolean; addStoryboard?: boolean; addDirections?: boolean; addPrompts?: boolean; creditsCost?: number }) => void;
  spendCredits: (amount: number) => void;
  
  setSidebarOpen: (open: boolean) => void;
  setTheme: (theme: 'light' | 'dark' | 'system') => void;
  setCueAssistantOpen: (open: boolean) => void;
  
  // Cue Assistant actions
  addCueMessage: (message: { type: 'user' | 'assistant'; content: string }) => void;
  clearCueConversation: () => void;
  setCueNotification: (hasNotifications: boolean) => void;
  markNotificationsAsRead: () => void;
  
  // Computed values
  getCurrentStepProgress: () => number;
  getOverallProgress: () => number;
  getNextStep: () => WorkflowStep | null;
}

export const useStore = create<AppState>((set, get) => ({
  // Initial state
  user: null,
  isAuthenticated: false,
  isLoading: false,
  currentProject: null,
  projects: [],
  setProjects: (projects) => set({ projects }),
  storyboardPanels: [],
  beatSheet: [],
  isBeatSheetDirty: false,
  currentStep: 'blueprint' as WorkflowStep,
  stepProgress: {
    blueprint: 0,
    vision: 0,
    creation: 0,
    polish: 0,
    launch: 0,
  },
  byokSettings: {
    llmProvider: { name: 'google-gemini', apiKey: '', isConfigured: false },
    imageGenerationProvider: { name: 'google-gemini', apiKey: '', isConfigured: false },
    videoGenerationProvider: { name: 'google-veo', apiKey: '', isConfigured: false }
  },
  sidebarOpen: true,
  theme: 'system',
  cueAssistantOpen: true,
  sidebarData: {
    reviewScores: null,
    audienceReviewDetails: null,
    projectStats: null,
    projectBudgetSummary: null,
    progressData: null,
    quickActionHandlers: {},
    isGeneratingReviews: false,
    selectedVoiceId: null,
    selectedVoiceName: null,
  },
  cueConversation: {
    messages: [],
    hasUnreadNotifications: false,
    lastProjectRatingChange: null
  },

  // Actions
  setUser: (user) => set({ user }),
  setAuthenticated: (status) => set({ isAuthenticated: status }),
  setLoading: (loading) => set({ isLoading: loading }),
  
  setCurrentProject: (project) => set({ currentProject: project }),
  addProject: (project) => set((state) => ({ 
    projects: [...state.projects, project] 
  })),
  updateProject: (projectId, updates) => set((state) => ({
    projects: state.projects.map(p => 
      p.id === projectId ? { ...p, ...updates, updatedAt: new Date() } : p
    ),
    currentProject: state.currentProject?.id === projectId 
      ? { ...state.currentProject, ...updates, updatedAt: new Date() }
      : state.currentProject
  })),
  deleteProject: (projectId) => set((state) => ({
    projects: state.projects.filter(p => p.id !== projectId),
    currentProject: state.currentProject?.id === projectId ? null : state.currentProject
  })),
  
  setStoryboardPanels: (panels) => set({ storyboardPanels: panels }),
  updateStoryboardPanel: (panelId, updatedData) => set((state) => ({
    storyboardPanels: state.storyboardPanels.map((p) =>
      p.id === panelId ? { ...p, ...updatedData } : p
    ),
  })),

  setBeats: (beats) => set({ beatSheet: beats, isBeatSheetDirty: false }),
  updateBeat: (beatId, updates) => set((state) => ({
    beatSheet: state.beatSheet.map((b) =>
      b.id === beatId ? { ...b, ...updates } : b
    ),
    isBeatSheetDirty: true,
  })),
  reorderBeats: (newOrder) => set({ beatSheet: newOrder, isBeatSheetDirty: true }),
  addBeat: () => set((state) => {
    const newBeat: Beat = {
      id: `beat-${Date.now()}`,
      slugline: 'NEW SCENE',
      summary: '',
      // @ts-ignore
      act: 1, 
      estimatedDuration: 60,
    };
    return { 
      beatSheet: [...state.beatSheet, newBeat],
      isBeatSheetDirty: true
    };
  }),
  deleteBeat: (beatId) => set((state) => ({
    beatSheet: state.beatSheet.filter((b) => b.id !== beatId),
    isBeatSheetDirty: true,
  })),
  saveBeatSheet: async () => {
    const { currentProject, beatSheet } = get();
    if (!currentProject) throw new Error("No active project.");
    // Compact: ensure versions arrays aren't huge
    const compact = beatSheet.map(b=> ({
      ...b,
      scriptVersions: (b.scriptVersions || []).slice(-10)
    }))
    await fetch(`/api/projects`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: currentProject.id,
        metadata: { ...currentProject.metadata, acts: compact },
      }),
    });
    set({ isBeatSheetDirty: false });
  },

  setCurrentStep: (step) => set({ currentStep: step }),
  updateStepProgress: (step, progress) => set((state) => ({
    stepProgress: { ...state.stepProgress, [step]: progress }
  })),
  advanceToNextStep: () => {
    const steps: WorkflowStep[] = ['blueprint', 'vision', 'creation', 'polish', 'launch']
    const current = get().currentStep
    const currentIndex = steps.indexOf(current)
    if (currentIndex < steps.length - 1) {
      set({ currentStep: steps[currentIndex + 1] })
    }
  },
  canAdvanceToStep: (step) => {
    const steps: WorkflowStep[] = ['blueprint', 'vision', 'creation', 'polish', 'launch']
    const current = get().currentStep
    const currentIndex = steps.indexOf(current)
    const targetIndex = steps.indexOf(step)
    return targetIndex <= currentIndex + 1
  },
  
  updateBYOKSettings: (provider, settings) => set((state) => ({
    byokSettings: {
      ...state.byokSettings,
      [provider]: { ...state.byokSettings[provider], ...settings }
    }
  })),
  setBYOKProvider: (provider, name, apiKey) => set((state) => ({
    byokSettings: {
      ...state.byokSettings,
      [provider]: { name, apiKey, isConfigured: !!apiKey }
    }
  })),
  appendCurrentProjectNote: (note) => set((state) => {
    if (!state.currentProject) return state
    const notes = [...(state.currentProject.metadata.notes || []), note]
    return {
      currentProject: {
        ...state.currentProject,
        metadata: { ...state.currentProject.metadata, notes }
      }
    }
  }),
  applyCueSuggestion: (opts) => {
    // Implementation for applying Cue suggestions
    console.log('Applying Cue suggestion:', opts)
  },
  spendCredits: (amount) => set((state) => ({
    user: state.user ? { ...state.user, credits: Math.max(0, state.user.credits - amount) } : null
  })),
  
  // Sidebar data actions
  setSidebarReviewScores: (scores) => set((state) => ({
    sidebarData: { ...state.sidebarData, reviewScores: scores }
  })),
  setSidebarAudienceReviewDetails: (details) => set((state) => ({
    sidebarData: { ...state.sidebarData, audienceReviewDetails: details }
  })),
  setSidebarProjectStats: (stats) => set((state) => ({
    sidebarData: { ...state.sidebarData, projectStats: stats }
  })),
  setSidebarProjectBudgetSummary: (summary) => set((state) => ({
    sidebarData: { ...state.sidebarData, projectBudgetSummary: summary }
  })),
  setSidebarProgressData: (data) => set((state) => ({
    sidebarData: { ...state.sidebarData, progressData: data }
  })),
  registerQuickActionHandler: (actionId, handler) => set((state) => ({
    sidebarData: {
      ...state.sidebarData,
      quickActionHandlers: { ...state.sidebarData.quickActionHandlers, [actionId]: handler }
    }
  })),
  unregisterQuickActionHandler: (actionId) => set((state) => {
    const { [actionId]: _, ...rest } = state.sidebarData.quickActionHandlers
    return {
      sidebarData: { ...state.sidebarData, quickActionHandlers: rest }
    }
  }),
  setIsGeneratingReviews: (isGenerating) => set((state) => ({
    sidebarData: { ...state.sidebarData, isGeneratingReviews: isGenerating }
  })),
  setSidebarVoiceSelection: (voiceId, voiceName) => set((state) => ({
    sidebarData: { ...state.sidebarData, selectedVoiceId: voiceId, selectedVoiceName: voiceName }
  })),
  clearSidebarData: () => set((state) => ({
    sidebarData: {
      reviewScores: null,
      audienceReviewDetails: null,
      projectStats: null,
      projectBudgetSummary: null,
      progressData: null,
      quickActionHandlers: {},
      isGeneratingReviews: false,
      selectedVoiceId: null,
      selectedVoiceName: null,
    }
  })),
  
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  setTheme: (theme) => set({ theme }),
  setCueAssistantOpen: (open) => set({ cueAssistantOpen: open }),
  
  addCueMessage: (message) => set((state) => ({
    cueConversation: {
      ...state.cueConversation,
      messages: [...state.cueConversation.messages, {
        ...message,
        id: Date.now().toString(),
        timestamp: new Date()
      }]
    }
  })),
  clearCueConversation: () => set((state) => ({
    cueConversation: { ...state.cueConversation, messages: [] }
  })),
  setCueNotification: (hasNotifications) => set((state) => ({
    cueConversation: { ...state.cueConversation, hasUnreadNotifications: hasNotifications }
  })),
  markNotificationsAsRead: () => set((state) => ({
    cueConversation: { ...state.cueConversation, hasUnreadNotifications: false }
  })),
  
  getCurrentStepProgress: () => get().stepProgress[get().currentStep],
  getOverallProgress: () => {
    const state = get()
    const total = Object.values(state.stepProgress).reduce((sum, progress) => sum + progress, 0)
    return total / Object.keys(state.stepProgress).length
  },
  getNextStep: () => {
    const steps: WorkflowStep[] = ['blueprint', 'vision', 'creation', 'polish', 'launch']
    const current = get().currentStep
    const currentIndex = steps.indexOf(current)
    return currentIndex < steps.length - 1 ? steps[currentIndex + 1] : null
  }
}))

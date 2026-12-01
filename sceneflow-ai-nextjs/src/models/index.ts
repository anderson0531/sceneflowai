import { sequelize } from '../config/database'
import User from './User'
import AIPricing from './AIPricing'
import CreditLedger from './CreditLedger'
import CreditLotRow from './CreditLot'
import CreditHold from './CreditHold'
import ProviderApiRun from './ProviderApiRun'
import PropertyTour from './PropertyTour'
import PropertyTourLead from './PropertyTourLead'
import PropertyTourHostingEvent from './PropertyTourHostingEvent'
import AIUsage from './AIUsage'
import Project from './Project'
import Series from './Series'
import UserProviderConfig from './UserProviderConfig'
import APIUsageLog from './APIUsageLog'
import PlatformModel from './PlatformModel'
import PromptTemplate from './PromptTemplate'
import FeatureUpdate from './FeatureUpdate'
import CollabSession from './CollabSession'
import CollabParticipant from './CollabParticipant'
import CollabScore from './CollabScore'
import CollabComment from './CollabComment'
import CollabRecommendation from './CollabRecommendation'
import CollabChatMessage from './CollabChatMessage'
import CollabBlueprintFeedback from './CollabBlueprintFeedback'
import SubscriptionTier from './SubscriptionTier'
import RateCard from './RateCard'
import CreditPricing from './CreditPricing'
import PlatformInfraCost from './PlatformInfraCost'
// Compliance Layer models
import VoiceConsent from './VoiceConsent'
import UserVoiceClone from './UserVoiceClone'
import AssetProvenanceLog from './AssetProvenanceLog'
import ModerationEvent from './ModerationEvent'
import PaymentWebhookEvent from './PaymentWebhookEvent'
import UserIntegration from './UserIntegration'
import GenerationJob from './GenerationJob'
import Notification from './Notification'
import PushSubscription from './PushSubscription'
import ReferenceAsset from './ReferenceAsset'
import ReferenceAssetLink from './ReferenceAssetLink'
import ProducerProfile from './ProducerProfile'
import CustomerConsent from './CustomerConsent'
import ClientAssetSubmission from './ClientAssetSubmission'
import WorkspaceMember from './WorkspaceMember'
import ProjectAssignment from './ProjectAssignment'
import SeriesAssignment from './SeriesAssignment'
import SeriesSubscriber from './SeriesSubscriber'
import SeriesNotificationDispatch from './SeriesNotificationDispatch'
import SeriesChannelBinding from './SeriesChannelBinding'
import SeriesPublishHandoff from './SeriesPublishHandoff'

// Define model associations
User.hasMany(Project, {
  foreignKey: 'user_id',
  as: 'projects',
  onDelete: 'CASCADE',
})

Project.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
})

// Series model associations - wrapped in try/catch to prevent app crash
// if Series table doesn't exist yet (pre-migration state)
try {
  User.hasMany(Series, {
    foreignKey: 'user_id',
    as: 'series',
    onDelete: 'CASCADE',
  })

  Series.belongsTo(User, {
    foreignKey: 'user_id',
    as: 'user',
  })

  Series.hasMany(Project, {
    foreignKey: 'series_id',
    as: 'episodes',
    onDelete: 'SET NULL',
  })

  Project.belongsTo(Series, {
    foreignKey: 'series_id',
    as: 'series',
  })
} catch (error) {
  console.warn('[Models] Series associations not set up - run migration to enable Series feature:', error)
}

User.hasMany(UserProviderConfig, {
  foreignKey: 'user_id',
  as: 'providerConfigs',
  onDelete: 'CASCADE',
})

UserProviderConfig.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
})

// Subscription model associations
User.belongsTo(SubscriptionTier, {
  foreignKey: 'subscription_tier_id',
  as: 'subscriptionTier',
})

SubscriptionTier.hasMany(User, {
  foreignKey: 'subscription_tier_id',
  as: 'users',
})

// Compliance Layer model associations
User.hasMany(VoiceConsent, {
  foreignKey: 'user_id',
  as: 'voiceConsents',
  onDelete: 'CASCADE',
})

VoiceConsent.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
})

User.hasMany(ReferenceAsset, {
  foreignKey: 'user_id',
  as: 'referenceAssets',
  onDelete: 'CASCADE',
})

ReferenceAsset.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
})

ReferenceAsset.hasMany(ReferenceAssetLink, {
  foreignKey: 'asset_id',
  as: 'links',
  onDelete: 'CASCADE',
})

ReferenceAssetLink.belongsTo(ReferenceAsset, {
  foreignKey: 'asset_id',
  as: 'asset',
})

ReferenceAsset.belongsTo(ReferenceAsset, {
  foreignKey: 'parent_asset_id',
  as: 'parentAsset',
})

User.hasMany(UserVoiceClone, {
  foreignKey: 'user_id',
  as: 'voiceClones',
  onDelete: 'CASCADE',
})

UserVoiceClone.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
})

UserVoiceClone.belongsTo(VoiceConsent, {
  foreignKey: 'consent_id',
  as: 'consent',
})

VoiceConsent.hasOne(UserVoiceClone, {
  foreignKey: 'consent_id',
  as: 'voiceClone',
})

User.hasMany(ModerationEvent, {
  foreignKey: 'user_id',
  as: 'moderationEvents',
  onDelete: 'CASCADE',
})

ModerationEvent.belongsTo(User, {
  foreignKey: 'user_id',
  as: 'user',
})

// DOL model associations
PlatformModel.hasMany(PromptTemplate, {
  foreignKey: 'modelId',
  sourceKey: 'modelId',
  as: 'templates',
})

PromptTemplate.belongsTo(PlatformModel, {
  foreignKey: 'modelId',
  targetKey: 'modelId',
  as: 'model',
})

PlatformModel.hasMany(FeatureUpdate, {
  foreignKey: 'modelId',
  sourceKey: 'modelId',
  as: 'featureUpdates',
})

FeatureUpdate.belongsTo(PlatformModel, {
  foreignKey: 'modelId',
  targetKey: 'modelId',
  as: 'model',
})

// Export all models
export {
  sequelize,
  User,
  Project,
  Series,
  UserProviderConfig,
  PlatformModel,
  PromptTemplate,
  FeatureUpdate,
  APIUsageLog,
  AIPricing,
  CreditLedger,
  CreditLotRow,
  CreditHold,
  ProviderApiRun,
  PropertyTour,
  PropertyTourLead,
  PropertyTourHostingEvent,
  AIUsage,
  CreditPricing,
  PlatformInfraCost,
  CollabSession,
  CollabParticipant,
  CollabScore,
  CollabComment,
  CollabRecommendation,
  CollabChatMessage,
  CollabBlueprintFeedback,
  SubscriptionTier,
  RateCard,
  // Compliance Layer models
  VoiceConsent,
  UserVoiceClone,
  ModerationEvent,
  AssetProvenanceLog,
  PaymentWebhookEvent,
  UserIntegration,
  GenerationJob,
  Notification,
  PushSubscription,
  ReferenceAsset,
  ReferenceAssetLink,
  ProducerProfile,
  CustomerConsent,
  ClientAssetSubmission,
  WorkspaceMember,
  ProjectAssignment,
  SeriesAssignment,
  SeriesSubscriber,
  SeriesNotificationDispatch,
  SeriesChannelBinding,
  SeriesPublishHandoff,
}

// Export default for convenience
export default {
  sequelize,
  User,
  Project,
  Series,
  UserProviderConfig,
  PlatformModel,
  PromptTemplate,
  FeatureUpdate,
  APIUsageLog,
  AIPricing,
  CreditLedger,
  CreditLotRow,
  CreditHold,
  ProviderApiRun,
  PropertyTour,
  PropertyTourLead,
  PropertyTourHostingEvent,
  AIUsage,
  CreditPricing,
  PlatformInfraCost,
  CollabSession,
  CollabParticipant,
  CollabScore,
  CollabComment,
  CollabRecommendation,
  CollabChatMessage,
  CollabBlueprintFeedback,
  SubscriptionTier,
  RateCard,
  // Compliance Layer models
  VoiceConsent,
  UserVoiceClone,
  ModerationEvent,
  AssetProvenanceLog,
  PaymentWebhookEvent,
  UserIntegration,
  GenerationJob,
  Notification,
  PushSubscription,
  ReferenceAsset,
  ReferenceAssetLink,
  ProducerProfile,
  CustomerConsent,
  ClientAssetSubmission,
  WorkspaceMember,
  ProjectAssignment,
  SeriesAssignment,
  SeriesSubscriber,
  SeriesNotificationDispatch,
  SeriesChannelBinding,
  SeriesPublishHandoff,
}

import { DataTypes, Model, Optional } from 'sequelize'
import { sequelize } from '../config/database'

export type SeriesHandoffRecipientRole = 'steward' | 'contributor'
export type SeriesHandoffStatus = 'active' | 'approved' | 'published' | 'revoked' | 'expired'
export type SeriesHandoffAction =
  | 'preview'
  | 'approve'
  | 'connect_youtube'
  | 'publish_youtube'
  | 'notify_subscribers'

export interface SeriesPublishHandoffAttributes {
  id: string
  series_id: string
  episode_id: string
  episode_number: number
  token_hash: string
  recipient_role: SeriesHandoffRecipientRole
  recipient_name?: string | null
  recipient_email?: string | null
  allowed_actions: SeriesHandoffAction[]
  status: SeriesHandoffStatus
  approved_at?: Date | null
  published_at?: Date | null
  expires_at: Date
  created_by_user_id: string
  created_at: Date
  updated_at: Date
}

export interface SeriesPublishHandoffCreationAttributes
  extends Optional<
    SeriesPublishHandoffAttributes,
    | 'id'
    | 'recipient_role'
    | 'recipient_name'
    | 'recipient_email'
    | 'allowed_actions'
    | 'status'
    | 'approved_at'
    | 'published_at'
    | 'created_at'
    | 'updated_at'
  > {}

export class SeriesPublishHandoff
  extends Model<SeriesPublishHandoffAttributes, SeriesPublishHandoffCreationAttributes>
  implements SeriesPublishHandoffAttributes
{
  declare id: string
  declare series_id: string
  declare episode_id: string
  declare episode_number: number
  declare token_hash: string
  declare recipient_role: SeriesHandoffRecipientRole
  declare recipient_name: string | null
  declare recipient_email: string | null
  declare allowed_actions: SeriesHandoffAction[]
  declare status: SeriesHandoffStatus
  declare approved_at: Date | null
  declare published_at: Date | null
  declare expires_at: Date
  declare created_by_user_id: string
  declare created_at: Date
  declare updated_at: Date
}

SeriesPublishHandoff.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    series_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'series', key: 'id' },
      onDelete: 'CASCADE',
    },
    episode_id: {
      type: DataTypes.STRING(128),
      allowNull: false,
    },
    episode_number: {
      type: DataTypes.INTEGER,
      allowNull: false,
    },
    token_hash: {
      type: DataTypes.STRING(128),
      allowNull: false,
      unique: true,
    },
    recipient_role: {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: 'steward',
    },
    recipient_name: {
      type: DataTypes.STRING(120),
      allowNull: true,
    },
    recipient_email: {
      type: DataTypes.STRING(320),
      allowNull: true,
    },
    allowed_actions: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: ['preview', 'approve', 'connect_youtube', 'publish_youtube'],
    },
    status: {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: 'active',
    },
    approved_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    published_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    expires_at: {
      type: DataTypes.DATE,
      allowNull: false,
    },
    created_by_user_id: {
      type: DataTypes.UUID,
      allowNull: false,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  },
  {
    sequelize,
    tableName: 'series_publish_handoffs',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        fields: ['series_id', 'episode_id', 'status'],
        name: 'idx_series_handoffs_series_episode',
      },
    ],
  }
)

export default SeriesPublishHandoff

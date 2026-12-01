import { DataTypes, Model, Optional } from 'sequelize'
import { sequelize } from '../config/database'

export type SeriesNotificationDispatchStatus =
  | 'queued'
  | 'sending'
  | 'completed'
  | 'partial_failure'

export interface SeriesNotificationDispatchAttributes {
  id: string
  series_id: string
  episode_id: string
  episode_number: number
  triggered_by_user_id?: string | null
  personal_note?: string | null
  recipient_count: number
  sent_count: number
  failed_count: number
  languages_breakdown: Record<string, number>
  status: SeriesNotificationDispatchStatus
  created_at: Date
  completed_at?: Date | null
}

export interface SeriesNotificationDispatchCreationAttributes
  extends Optional<
    SeriesNotificationDispatchAttributes,
    | 'id'
    | 'triggered_by_user_id'
    | 'personal_note'
    | 'recipient_count'
    | 'sent_count'
    | 'failed_count'
    | 'languages_breakdown'
    | 'status'
    | 'created_at'
    | 'completed_at'
  > {}

export class SeriesNotificationDispatch
  extends Model<
    SeriesNotificationDispatchAttributes,
    SeriesNotificationDispatchCreationAttributes
  >
  implements SeriesNotificationDispatchAttributes
{
  declare id: string
  declare series_id: string
  declare episode_id: string
  declare episode_number: number
  declare triggered_by_user_id: string | null
  declare personal_note: string | null
  declare recipient_count: number
  declare sent_count: number
  declare failed_count: number
  declare languages_breakdown: Record<string, number>
  declare status: SeriesNotificationDispatchStatus
  declare created_at: Date
  declare completed_at: Date | null
}

SeriesNotificationDispatch.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    series_id: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'series',
        key: 'id',
      },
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
    triggered_by_user_id: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    personal_note: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    recipient_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    sent_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    failed_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    languages_breakdown: {
      type: DataTypes.JSONB,
      allowNull: false,
      defaultValue: {},
    },
    status: {
      type: DataTypes.STRING(24),
      allowNull: false,
      defaultValue: 'queued',
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    completed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    sequelize,
    tableName: 'series_notification_dispatches',
    timestamps: false,
    indexes: [
      {
        fields: ['series_id', 'episode_id', 'created_at'],
        name: 'idx_series_dispatches_series_episode',
      },
    ],
  }
)

export default SeriesNotificationDispatch

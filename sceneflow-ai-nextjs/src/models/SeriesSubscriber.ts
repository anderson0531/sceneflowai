import { DataTypes, Model, Optional } from 'sequelize'
import { sequelize } from '../config/database'

export type SeriesSubscriberSource = 'premiere_page' | 'creator_invite'
export type SeriesSubscriberStatus = 'pending' | 'confirmed' | 'unsubscribed'

export interface SeriesSubscriberAttributes {
  id: string
  series_id: string
  email: string
  email_normalized: string
  display_name?: string | null
  preferred_language: string
  source: SeriesSubscriberSource
  status: SeriesSubscriberStatus
  invited_by_user_id?: string | null
  last_confirm_sent_at?: Date | null
  confirmed_at?: Date | null
  unsubscribed_at?: Date | null
  created_at: Date
  updated_at: Date
}

export interface SeriesSubscriberCreationAttributes
  extends Optional<
    SeriesSubscriberAttributes,
    | 'id'
    | 'display_name'
    | 'preferred_language'
    | 'source'
    | 'status'
    | 'invited_by_user_id'
    | 'last_confirm_sent_at'
    | 'confirmed_at'
    | 'unsubscribed_at'
    | 'created_at'
    | 'updated_at'
  > {}

export class SeriesSubscriber
  extends Model<SeriesSubscriberAttributes, SeriesSubscriberCreationAttributes>
  implements SeriesSubscriberAttributes
{
  declare id: string
  declare series_id: string
  declare email: string
  declare email_normalized: string
  declare display_name: string | null
  declare preferred_language: string
  declare source: SeriesSubscriberSource
  declare status: SeriesSubscriberStatus
  declare invited_by_user_id: string | null
  declare last_confirm_sent_at: Date | null
  declare confirmed_at: Date | null
  declare unsubscribed_at: Date | null
  declare created_at: Date
  declare updated_at: Date
}

SeriesSubscriber.init(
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
    email: {
      type: DataTypes.STRING(320),
      allowNull: false,
    },
    email_normalized: {
      type: DataTypes.STRING(320),
      allowNull: false,
    },
    display_name: {
      type: DataTypes.STRING(120),
      allowNull: true,
    },
    preferred_language: {
      type: DataTypes.STRING(16),
      allowNull: false,
      defaultValue: 'en',
    },
    source: {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: 'premiere_page',
    },
    status: {
      type: DataTypes.STRING(24),
      allowNull: false,
      defaultValue: 'pending',
    },
    invited_by_user_id: {
      type: DataTypes.UUID,
      allowNull: true,
    },
    last_confirm_sent_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    confirmed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    unsubscribed_at: {
      type: DataTypes.DATE,
      allowNull: true,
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
    tableName: 'series_subscribers',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        unique: true,
        fields: ['series_id', 'email_normalized'],
        name: 'uq_series_subscriber_email',
      },
      {
        fields: ['series_id', 'status'],
        name: 'idx_series_subscribers_series_status',
      },
    ],
  }
)

export default SeriesSubscriber

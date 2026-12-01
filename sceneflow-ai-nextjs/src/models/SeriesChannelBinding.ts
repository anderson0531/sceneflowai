import { DataTypes, Model, Optional } from 'sequelize'
import { sequelize } from '../config/database'

export type SeriesChannelProvider = 'youtube' | 'facebook' | 'tiktok'
export type SeriesChannelOwnerType = 'steward' | 'creator'

export interface SeriesChannelBindingAttributes {
  id: string
  series_id: string
  provider: SeriesChannelProvider
  owner_type: SeriesChannelOwnerType
  steward_name?: string | null
  steward_email?: string | null
  external_channel_id: string
  external_channel_title: string
  external_channel_url?: string | null
  allow_pm_publish: boolean
  encrypted_credentials: string
  scopes?: string | null
  revoked_at?: Date | null
  created_at: Date
  updated_at: Date
}

export interface SeriesChannelBindingCreationAttributes
  extends Optional<
    SeriesChannelBindingAttributes,
    | 'id'
    | 'provider'
    | 'owner_type'
    | 'steward_name'
    | 'steward_email'
    | 'external_channel_url'
    | 'allow_pm_publish'
    | 'scopes'
    | 'revoked_at'
    | 'created_at'
    | 'updated_at'
  > {}

export class SeriesChannelBinding
  extends Model<SeriesChannelBindingAttributes, SeriesChannelBindingCreationAttributes>
  implements SeriesChannelBindingAttributes
{
  declare id: string
  declare series_id: string
  declare provider: SeriesChannelProvider
  declare owner_type: SeriesChannelOwnerType
  declare steward_name: string | null
  declare steward_email: string | null
  declare external_channel_id: string
  declare external_channel_title: string
  declare external_channel_url: string | null
  declare allow_pm_publish: boolean
  declare encrypted_credentials: string
  declare scopes: string | null
  declare revoked_at: Date | null
  declare created_at: Date
  declare updated_at: Date
}

SeriesChannelBinding.init(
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
    provider: {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: 'youtube',
    },
    owner_type: {
      type: DataTypes.STRING(32),
      allowNull: false,
      defaultValue: 'steward',
    },
    steward_name: {
      type: DataTypes.STRING(120),
      allowNull: true,
    },
    steward_email: {
      type: DataTypes.STRING(320),
      allowNull: true,
    },
    external_channel_id: {
      type: DataTypes.STRING(128),
      allowNull: false,
    },
    external_channel_title: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    external_channel_url: {
      type: DataTypes.STRING(512),
      allowNull: true,
    },
    allow_pm_publish: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    encrypted_credentials: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    scopes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    revoked_at: {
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
    tableName: 'series_channel_bindings',
    timestamps: true,
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    indexes: [
      {
        unique: true,
        fields: ['series_id', 'provider'],
        name: 'uq_series_channel_provider',
      },
    ],
  }
)

export default SeriesChannelBinding

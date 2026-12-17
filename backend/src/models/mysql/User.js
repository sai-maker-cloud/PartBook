import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const User = sequelize.define(
  'User',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    fullName: {
      type: DataTypes.STRING(150),
      allowNull: false,
      field: 'full_name'
    },
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true
    },
    passwordHash: {
      type: DataTypes.STRING(255),
      allowNull: true,
      field: 'password_hash'
    },
    googleId: {
      type: DataTypes.STRING(255),
      allowNull: true,
      unique: true,
      field: 'google_id'
    },
    authProvider: {
      type: DataTypes.ENUM('local', 'google'),
      allowNull: false,
      defaultValue: 'local',
      field: 'auth_provider'
    },
    mobileEncrypted: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'mobile_encrypted'
    },
    mobileHash: {
      type: DataTypes.CHAR(64),
      allowNull: true,
      unique: true,
      field: 'mobile_hash'
    },
    shopName: {
      type: DataTypes.STRING(200),
      allowNull: true,
      field: 'shop_name'
    },
    shopAddressEncrypted: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'shop_address_encrypted'
    },
    gstin: {
      type: DataTypes.STRING(20),
      allowNull: true
    },
    isVerified: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: 'is_verified'
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      field: 'is_active'
    },
    refreshTokenHash: {
      type: DataTypes.CHAR(64),
      allowNull: true,
      field: 'refresh_token_hash'
    }
  },
  {
    tableName: 'users'
  }
);

import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const OtpVerification = sequelize.define(
  'OtpVerification',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    userId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'user_id'
    },
    purpose: {
      type: DataTypes.ENUM('registration', 'google_onboarding', 'mobile_update', 'login_2fa', 'password_reset'),
      allowNull: false,
      defaultValue: 'registration'
    },
    mobileHash: {
      type: DataTypes.CHAR(64),
      allowNull: false,
      field: 'mobile_hash'
    },
    otpHash: {
      type: DataTypes.CHAR(64),
      allowNull: false,
      field: 'otp_hash'
    },
    expiresAt: {
      type: DataTypes.DATE,
      allowNull: false,
      field: 'expires_at'
    },
    attempts: {
      type: DataTypes.TINYINT.UNSIGNED,
      allowNull: false,
      defaultValue: 0
    },
    maxAttempts: {
      type: DataTypes.TINYINT.UNSIGNED,
      allowNull: false,
      defaultValue: 3,
      field: 'max_attempts'
    },
    verifiedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: 'verified_at'
    }
  },
  {
    tableName: 'otp_verifications'
  }
);

import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const AuditLog = sequelize.define(
  'AuditLog',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    adminId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'admin_id'
    },
    action: {
      type: DataTypes.STRING(100),
      allowNull: false
    },
    entityType: {
      type: DataTypes.STRING(60),
      allowNull: false,
      field: 'entity_type'
    },
    entityId: {
      type: DataTypes.STRING(80),
      allowNull: false,
      field: 'entity_id'
    },
    beforeState: {
      type: DataTypes.JSON,
      allowNull: true,
      field: 'before_state'
    },
    afterState: {
      type: DataTypes.JSON,
      allowNull: true,
      field: 'after_state'
    },
    ipAddress: {
      type: DataTypes.STRING(64),
      allowNull: true,
      field: 'ip_address'
    },
    userAgent: {
      type: DataTypes.STRING(255),
      allowNull: true,
      field: 'user_agent'
    }
  },
  {
    tableName: 'audit_logs'
  }
);

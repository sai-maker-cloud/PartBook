import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const ReturnTicket = sequelize.define(
  'ReturnTicket',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    ticketNumber: {
      type: DataTypes.STRING(40),
      allowNull: false,
      unique: true,
      field: 'ticket_number'
    },
    orderId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'order_id'
    },
    orderItemId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: true,
      field: 'order_item_id'
    },
    userId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'user_id'
    },
    type: {
      type: DataTypes.ENUM('return', 'replacement'),
      allowNull: false,
      defaultValue: 'replacement'
    },
    reason: {
      type: DataTypes.STRING(200),
      allowNull: false
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: false
    },
    evidenceUrls: {
      type: DataTypes.JSON,
      allowNull: true,
      field: 'evidence_urls'
    },
    status: {
      type: DataTypes.ENUM('Requested', 'Approved', 'Rejected', 'Completed'),
      allowNull: false,
      defaultValue: 'Requested'
    },
    adminNotes: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'admin_notes'
    }
  },
  {
    tableName: 'returns'
  }
);

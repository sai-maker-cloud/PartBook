import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const OrderItem = sequelize.define(
  'OrderItem',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    orderId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'order_id'
    },
    productMongoId: {
      type: DataTypes.STRING(24),
      allowNull: false,
      field: 'product_mongo_id'
    },
    sku: {
      type: DataTypes.STRING(80),
      allowNull: false
    },
    partName: {
      type: DataTypes.STRING(255),
      allowNull: false,
      field: 'part_name'
    },
    oemNumber: {
      type: DataTypes.STRING(120),
      allowNull: true,
      field: 'oem_number'
    },
    category: {
      type: DataTypes.STRING(120),
      allowNull: false
    },
    quantity: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false
    },
    unitPrice: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      field: 'unit_price'
    },
    taxRate: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: false,
      defaultValue: 18.0,
      field: 'tax_rate'
    },
    taxAmount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: 'tax_amount'
    },
    lineTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      field: 'line_total'
    },
    metadataSnapshot: {
      type: DataTypes.JSON,
      allowNull: true,
      field: 'metadata_snapshot'
    }
  },
  {
    tableName: 'order_items'
  }
);

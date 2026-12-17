import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const UserAddress = sequelize.define(
  'UserAddress',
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
    label: {
      type: DataTypes.STRING(80),
      allowNull: false
    },
    shopName: {
      type: DataTypes.STRING(200),
      allowNull: true,
      field: 'shop_name'
    },
    addressEncrypted: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'address_encrypted'
    },
    isDefault: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
      field: 'is_default'
    }
  },
  {
    tableName: 'user_addresses'
  }
);

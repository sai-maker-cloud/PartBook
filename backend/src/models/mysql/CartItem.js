import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const CartItem = sequelize.define(
  'CartItem',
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
    productMongoId: {
      type: DataTypes.STRING(24),
      allowNull: false,
      field: 'product_mongo_id'
    },
    quantity: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      defaultValue: 1
    }
  },
  {
    tableName: 'cart_items',
    indexes: [
      {
        unique: true,
        fields: ['user_id', 'product_mongo_id']
      }
    ]
  }
);

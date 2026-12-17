import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const CategoryTaxRate = sequelize.define(
  'CategoryTaxRate',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    category: {
      type: DataTypes.STRING(120),
      allowNull: false,
      unique: true
    },
    gstPercentage: {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: false,
      defaultValue: 18.0,
      field: 'gst_percentage'
    },
    hsnCode: {
      type: DataTypes.STRING(20),
      allowNull: true,
      field: 'hsn_code'
    },
    updatedByAdminId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: true,
      field: 'updated_by_admin_id'
    }
  },
  {
    tableName: 'category_tax_rates'
  }
);

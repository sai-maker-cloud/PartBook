import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const UserVehicle = sequelize.define(
  'UserVehicle',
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
    nickname: {
      type: DataTypes.STRING(100),
      allowNull: true
    },
    make: {
      type: DataTypes.STRING(80),
      allowNull: false
    },
    model: {
      type: DataTypes.STRING(80),
      allowNull: false
    },
    year: {
      type: DataTypes.SMALLINT.UNSIGNED,
      allowNull: false
    },
    engine: {
      type: DataTypes.STRING(100),
      allowNull: true
    }
  },
  {
    tableName: 'user_vehicles'
  }
);

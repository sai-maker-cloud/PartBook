import { Sequelize } from 'sequelize';
import { env } from './env.js';

export const sequelize = new Sequelize(
  env.mysql.database,
  env.mysql.user,
  env.mysql.password,
  {
    host: env.mysql.host,
    port: env.mysql.port,
    dialect: 'mysql',
    logging: false,
    pool: {
      max: 30,
      min: 0,
      acquire: 30000,
      idle: 10000
    },
    dialectOptions: env.mysql.ssl
      ? {
          enableKeepAlive: true,
          ssl: {
            require: true,
            minVersion: 'TLSv1.2',
            rejectUnauthorized: true
          }
        }
      : {
          allowPublicKeyRetrieval: true
        },
    define: {
      underscored: true,
      timestamps: true
    }
  }
);

export async function connectMySQL() {
  await sequelize.authenticate();
  return sequelize;
}

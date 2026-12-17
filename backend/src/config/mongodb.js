import mongoose from 'mongoose';
import { env } from './env.js';

mongoose.set('strictQuery', true);

export async function connectMongoDB() {
  const options = {
    dbName: env.mongodb.dbName,
    maxPoolSize: 30,
    serverSelectionTimeoutMS: 5000,
    ...(env.mongodb.tls ? { tls: true, tlsAllowInvalidCertificates: false } : {})
  };

  await mongoose.connect(env.mongodb.uri, options);
  return mongoose.connection;
}

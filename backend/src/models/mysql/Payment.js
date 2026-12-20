import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const Payment = sequelize.define(
  'Payment',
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
    userId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'user_id'
    },
    provider: {
      type: DataTypes.ENUM('razorpay', 'stripe', 'sandbox', 'cod'),
      allowNull: false
    },
    providerOrderId: {
      type: DataTypes.STRING(120),
      allowNull: false,
      field: 'provider_order_id'
    },
    providerPaymentId: {
      type: DataTypes.STRING(120),
      allowNull: true,
      field: 'provider_payment_id'
    },
    providerSignature: {
      type: DataTypes.STRING(255),
      allowNull: true,
      field: 'provider_signature'
    },
    paymentMethod: {
      type: DataTypes.STRING(60),
      allowNull: true,
      field: 'payment_method'
    },
    amount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false
    },
    currency: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: 'INR'
    },
    status: {
      type: DataTypes.ENUM('created', 'authorized', 'captured', 'failed', 'refunded'),
      allowNull: false,
      defaultValue: 'created'
    },
    verifiedVia: {
      type: DataTypes.ENUM('callback', 'webhook', 'sandbox', 'cod'),
      allowNull: true,
      field: 'verified_via'
    },
    rawPayload: {
      type: DataTypes.JSON,
      allowNull: true,
      field: 'raw_payload'
    }
  },
  {
    tableName: 'payments'
  }
);

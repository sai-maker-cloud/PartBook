import { DataTypes } from 'sequelize';
import { sequelize } from '../../config/mysql.js';

export const Order = sequelize.define(
  'Order',
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      autoIncrement: true,
      primaryKey: true
    },
    orderNumber: {
      type: DataTypes.STRING(40),
      allowNull: false,
      unique: true,
      field: 'order_number'
    },
    invoiceNumber: {
      type: DataTypes.STRING(40),
      allowNull: false,
      unique: true,
      field: 'invoice_number'
    },
    userId: {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      field: 'user_id'
    },
    status: {
      type: DataTypes.ENUM('Pending', 'Confirmed', 'Packed', 'Shipped', 'Completed', 'Cancelled'),
      allowNull: false,
      defaultValue: 'Pending'
    },
    paymentStatus: {
      type: DataTypes.ENUM('Pending', 'Paid', 'Failed', 'Refunded'),
      allowNull: false,
      defaultValue: 'Pending',
      field: 'payment_status'
    },
    subtotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0
    },
    taxTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: 'tax_total'
    },
    shippingFee: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: 'shipping_fee'
    },
    grandTotal: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.0,
      field: 'grand_total'
    },
    currency: {
      type: DataTypes.STRING(10),
      allowNull: false,
      defaultValue: 'INR'
    },
    customerNameSnapshot: {
      type: DataTypes.STRING(150),
      allowNull: false,
      field: 'customer_name_snapshot'
    },
    customerEmail: {
      type: DataTypes.STRING(255),
      allowNull: false,
      field: 'customer_email'
    },
    customerMobileEncrypted: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'customer_mobile_encrypted'
    },
    deliveryAddressEncrypted: {
      type: DataTypes.TEXT,
      allowNull: false,
      field: 'delivery_address_encrypted'
    },
    shopNameSnapshot: {
      type: DataTypes.STRING(200),
      allowNull: true,
      field: 'shop_name_snapshot'
    },
    gstinSnapshot: {
      type: DataTypes.STRING(20),
      allowNull: true,
      field: 'gstin_snapshot'
    },
    trackingNumber: {
      type: DataTypes.STRING(100),
      allowNull: true,
      field: 'tracking_number'
    },
    courierName: {
      type: DataTypes.STRING(100),
      allowNull: true,
      field: 'courier_name'
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true
    },
    confirmedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: 'confirmed_at'
    },
    shippedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: 'shipped_at'
    },
    completedAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: 'completed_at'
    },
    cancelledAt: {
      type: DataTypes.DATE,
      allowNull: true,
      field: 'cancelled_at'
    }
  },
  {
    tableName: 'orders'
  }
);

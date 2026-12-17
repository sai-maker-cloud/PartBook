import { sequelize } from '../../config/mysql.js';
import { User } from './User.js';
import { OtpVerification } from './OtpVerification.js';
import { Admin } from './Admin.js';
import { CategoryTaxRate } from './CategoryTaxRate.js';
import { CartItem } from './CartItem.js';
import { Order } from './Order.js';
import { OrderItem } from './OrderItem.js';
import { Payment } from './Payment.js';
import { ReturnTicket } from './ReturnTicket.js';
import { AuditLog } from './AuditLog.js';
import { UserAddress } from './UserAddress.js';
import { UserVehicle } from './UserVehicle.js';

// Associations
User.hasMany(OtpVerification, { foreignKey: 'userId', as: 'otpVerifications' });
OtpVerification.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(CartItem, { foreignKey: 'userId', as: 'cartItems' });
CartItem.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(Order, { foreignKey: 'userId', as: 'orders' });
Order.belongsTo(User, { foreignKey: 'userId', as: 'user' });

Order.hasMany(OrderItem, { foreignKey: 'orderId', as: 'items' });
OrderItem.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });

Order.hasMany(Payment, { foreignKey: 'orderId', as: 'payments' });
Payment.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
User.hasMany(Payment, { foreignKey: 'userId', as: 'payments' });
Payment.belongsTo(User, { foreignKey: 'userId', as: 'user' });

Order.hasMany(ReturnTicket, { foreignKey: 'orderId', as: 'returns' });
ReturnTicket.belongsTo(Order, { foreignKey: 'orderId', as: 'order' });
OrderItem.hasMany(ReturnTicket, { foreignKey: 'orderItemId', as: 'returns' });
ReturnTicket.belongsTo(OrderItem, { foreignKey: 'orderItemId', as: 'orderItem' });
User.hasMany(ReturnTicket, { foreignKey: 'userId', as: 'returns' });
ReturnTicket.belongsTo(User, { foreignKey: 'userId', as: 'user' });

Admin.hasMany(AuditLog, { foreignKey: 'adminId', as: 'auditLogs' });
AuditLog.belongsTo(Admin, { foreignKey: 'adminId', as: 'admin' });

Admin.hasMany(CategoryTaxRate, { foreignKey: 'updatedByAdminId', as: 'updatedTaxRates' });
CategoryTaxRate.belongsTo(Admin, { foreignKey: 'updatedByAdminId', as: 'updatedByAdmin' });

User.hasMany(UserAddress, { foreignKey: 'userId', as: 'addresses' });
UserAddress.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(UserVehicle, { foreignKey: 'userId', as: 'vehicles' });
UserVehicle.belongsTo(User, { foreignKey: 'userId', as: 'user' });

export {
  sequelize,
  User,
  OtpVerification,
  Admin,
  CategoryTaxRate,
  CartItem,
  Order,
  OrderItem,
  Payment,
  ReturnTicket,
  AuditLog,
  UserAddress,
  UserVehicle
};

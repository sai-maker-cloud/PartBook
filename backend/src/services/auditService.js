import { AuditLog } from '../models/mysql/index.js';

export async function logAdminAudit({
  adminId,
  action,
  entityType,
  entityId,
  beforeState = null,
  afterState = null,
  req = null
}) {
  try {
    await AuditLog.create({
      adminId,
      action,
      entityType,
      entityId: String(entityId),
      beforeState,
      afterState,
      ipAddress: req?.ip || req?.socket?.remoteAddress || null,
      userAgent: req?.get?.('user-agent')?.slice(0, 250) || null
    });
  } catch (err) {
    console.error('Audit log write failed:', err.message);
  }
}

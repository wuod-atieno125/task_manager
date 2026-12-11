const pool = require('../config/database');

async function record(userId, action, resourceType = null, resourceId = null, metadata = {}) {
  await pool.query(`
    INSERT INTO audit_log (user_id,action,resource_type,resource_id,metadata)
    VALUES ($1,$2,$3,$4,$5)
  `, [userId, action, resourceType, resourceId ? String(resourceId) : null, metadata]);
}

module.exports = { record };

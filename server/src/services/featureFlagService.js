const pool = require('../config/database');

async function isEnabled(flag, userId) {
  const { rows } = await pool.query(`
    SELECT 1 FROM feature_flags
    WHERE flag=$1
      AND (enabled_for_all=true OR $2=ANY(user_ids))
  `, [flag, userId]);
  return rows.length > 0;
}

module.exports = { isEnabled };

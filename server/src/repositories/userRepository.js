const pool = require('../config/database');

async function createUser({name, email, passwordHash, timezone = 'Africa/Nairobi'}){

  const query = 'INSERT INTO users (name, email, password_hash, timezone, email_verified) VALUES ($1, $2, $3, $4, false) RETURNING id, name, email, pending_email, profile_picture, timezone, work_days, work_start, work_end, email_verified, created_at';

  const values = [name, email, passwordHash, timezone]

  const {rows} = await pool.query(query,values);

  return rows[0];

}


async function findUserByEmail(email) {
  const query = `
        SELECT id, name, email, pending_email, password_hash, profile_picture, timezone, work_days, work_start, work_end, email_verified, created_at
        FROM users
        WHERE email = $1
    `;

  const { rows } = await pool.query(query, [email]);

  return rows[0] || null;
}


async function findUserById(id) {
  const query = `
        SELECT id, name, email, pending_email, profile_picture, timezone, work_days, work_start, work_end, email_verified, created_at
        FROM users
        WHERE id = $1
    `;

  const { rows } = await pool.query(query, [id]);

  return rows[0] || null;
}

async function findUserCredentialsById(id) {
  const { rows } = await pool.query(
    'SELECT id, email, pending_email, email_verified, password_hash, profile_picture FROM users WHERE id = $1',
    [id]
  );
  return rows[0] || null;
}

async function findUserByEmailForOtherId(email, id) {
  const { rows } = await pool.query(
    'SELECT id FROM users WHERE (LOWER(email) = LOWER($1) OR LOWER(pending_email) = LOWER($1)) AND id <> $2',
    [email, id]
  );
  return rows[0] || null;
}

async function updateUserProfile(id, { name, email, profilePicture, timezone, workDays, workStart, workEnd }) {
  const query = `
    UPDATE users
    SET name = $2,
        pending_email = CASE WHEN $3 = email THEN NULL ELSE $3 END,
        profile_picture = $4,
        timezone = COALESCE($5, timezone),
        work_days = COALESCE($6, work_days),
        work_start = COALESCE($7, work_start),
        work_end = COALESCE($8, work_end)
    WHERE id = $1
    RETURNING id, name, email, pending_email, profile_picture, timezone, work_days, work_start, work_end, email_verified, created_at
  `;
  const { rows } = await pool.query(query, [id, name, email, profilePicture, timezone, workDays, workStart, workEnd]);
  return rows[0] || null;
}

async function findUserByEmailForVerification(email) {
  const { rows } = await pool.query(
    `SELECT id, COALESCE(pending_email, email) AS email, pending_email, email_verified
     FROM users
     WHERE (email = $1 AND email_verified = false) OR pending_email = $1`,
    [email]
  );
  return rows[0] || null;
}

async function deleteUnverifiedUser(id) {
  const { rows } = await pool.query(
    'DELETE FROM users WHERE id = $1 AND email_verified = false RETURNING id',
    [id]
  );
  return rows[0] || null;
}

async function updateUserPassword(id, passwordHash, currentSessionId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id',
      [id, passwordHash]
    );
    if (currentSessionId) {
      await client.query(
        "DELETE FROM session WHERE sess->>'userId' = $1 AND sid <> $2",
        [String(id), currentSessionId]
      );
    }
    await client.query('COMMIT');
    return rows[0] || null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function deleteUserAndData(id) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM tasks WHERE user_id = $1', [id]);
    // Invalidate every stored session associated with this account.
    await client.query("DELETE FROM session WHERE sess->>'userId' = $1", [String(id)]);
    const { rows } = await client.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    await client.query('COMMIT');
    return rows[0] || null;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  createUser,
  findUserByEmail,
  findUserById,
  findUserCredentialsById,
  findUserByEmailForOtherId,
  findUserByEmailForVerification,
  deleteUnverifiedUser,
  updateUserProfile,
  updateUserPassword,
  deleteUserAndData,
}

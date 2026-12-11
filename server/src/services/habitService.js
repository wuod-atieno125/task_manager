const pool = require('../config/database');

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());
}

async function list(userId) {
  const { rows } = await pool.query(`
    SELECT h.id, h.name, h.frequency, h.target_per_period, h.days_of_week,
           COALESCE(array_agg(hl.log_date::text) FILTER (WHERE hl.id IS NOT NULL), '{}') AS completed_dates
    FROM habits h
    LEFT JOIN habit_logs hl ON hl.habit_id = h.id AND hl.user_id = $1
    WHERE h.user_id = $1 AND h.archived_at IS NULL
    GROUP BY h.id
    ORDER BY h.created_at, h.id
  `, [userId]);
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    frequency: row.frequency,
    targetPerPeriod: row.target_per_period,
    daysOfWeek: row.days_of_week,
    completedDates: row.completed_dates,
  }));
}

async function create(userId, body) {
  if (typeof body?.name !== 'string' || !body.name.trim()) throw fail('Habit name is required.');
  const name = body.name.trim().slice(0, 60);
  const frequency = ['daily', 'weekly', 'custom'].includes(body.frequency) ? body.frequency : 'daily';
  const { rows } = await pool.query(`
    INSERT INTO habits (user_id, name, frequency, target_per_period, days_of_week)
    VALUES ($1,$2,$3,$4,$5) RETURNING id
  `, [userId, name, frequency, Number(body.targetPerPeriod) || 1, body.daysOfWeek || null]);
  return { id: rows[0].id, name, frequency, completedDates: [] };
}

async function update(userId, habitId, body) {
  if (body?.name !== undefined && (typeof body.name !== 'string' || !body.name.trim())) throw fail('Habit name is required.');
  const { rows } = await pool.query(`
    UPDATE habits SET name = COALESCE($3,name), frequency = COALESCE($4,frequency),
      target_per_period = COALESCE($5,target_per_period), days_of_week = COALESCE($6,days_of_week)
    WHERE id=$2 AND user_id=$1 AND archived_at IS NULL
    RETURNING id,name,frequency,target_per_period AS "targetPerPeriod",days_of_week AS "daysOfWeek"
  `, [userId, habitId, body.name?.trim() || null,
    ['daily','weekly','custom'].includes(body.frequency) ? body.frequency : null,
    Number.isInteger(body.targetPerPeriod) ? body.targetPerPeriod : null,
    body.daysOfWeek || null]);
  if (!rows[0]) throw fail('Habit not found.', 404);
  return rows[0];
}

async function archive(userId, habitId) {
  const { rows } = await pool.query(`
    UPDATE habits SET archived_at=now() WHERE id=$2 AND user_id=$1 AND archived_at IS NULL RETURNING id
  `, [userId, habitId]);
  if (!rows[0]) throw fail('Habit not found.', 404);
  return { id: habitId, archived: true };
}

async function log(userId, habitId, date) {
  if (!validDate(date)) throw fail('Invalid log date.');
  const client = await pool.connect();
  try {
    const owned = await client.query('SELECT id FROM habits WHERE id=$1 AND user_id=$2 AND archived_at IS NULL', [habitId,userId]);
    if (!owned.rows[0]) throw fail('Habit not found.', 404);
    await client.query(`
      INSERT INTO habit_logs (habit_id,user_id,log_date) VALUES ($1,$2,$3)
      ON CONFLICT (habit_id,log_date) DO NOTHING
    `, [habitId,userId,date]);
    return { habitId, logDate: date, completed: true };
  } finally {
    client.release();
  }
}

async function unlog(userId, habitId, date) {
  if (!validDate(date)) throw fail('Invalid log date.');
  const { rows } = await pool.query(
    'DELETE FROM habit_logs WHERE habit_id=$1 AND user_id=$2 AND log_date=$3 RETURNING id',
    [habitId,userId,date]);
  return { habitId, logDate: date, completed: false, removed: rows.length > 0 };
}

async function importHabits(userId, habits) {
  if (!Array.isArray(habits)) throw fail('Habits must be an array.');
  let imported = 0;
  for (const habit of habits) {
    if (!habit || typeof habit.name !== 'string' || !habit.name.trim()) continue;
    const existing = await pool.query('SELECT id FROM habits WHERE user_id=$1 AND LOWER(name)=LOWER($2) AND archived_at IS NULL', [userId, habit.name.trim()]);
    let habitId = existing.rows[0]?.id;
    if (!habitId) {
      const created = await pool.query('INSERT INTO habits (user_id,name,frequency) VALUES ($1,$2,\'daily\') RETURNING id', [userId, habit.name.trim().slice(0,60)]);
      habitId = created.rows[0].id;
    }
    for (const date of Array.isArray(habit.completedDates) ? habit.completedDates : []) {
      if (validDate(date)) {
        await pool.query('INSERT INTO habit_logs (habit_id,user_id,log_date) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [habitId,userId,date]);
      }
    }
    imported++;
  }
  return { imported };
}

module.exports = { list, create, update, archive, log, unlog, importHabits };

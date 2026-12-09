const pool = require('../config/database');

function escapeKey(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function localTimeParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.hour}:${values.minute}`;
}

function inQuietHours(date, quietStart, quietEnd, timezone) {
  const time = localTimeParts(date, timezone);
  const start = String(quietStart).slice(0, 5);
  const end = String(quietEnd).slice(0, 5);
  if (start === end) return false;
  if (start > end) return time >= start || time < end;
  return time >= start && time < end;
}

function moveOutOfQuietHours(date, quietStart, quietEnd, timezone) {
  if (!inQuietHours(date, quietStart, quietEnd, timezone)) return date;
  let moved = new Date(date);
  for (let minute = 0; minute < 1440; minute += 15) {
    moved = new Date(date.getTime() + minute * 60 * 1000);
    if (!inQuietHours(moved, quietStart, quietEnd, timezone)) break;
  }
  return moved;
}

async function cancelForTask(userId, taskId) {
  await pool.query(`
    UPDATE reminders SET status='cancelled', cancelled_at=now()
    WHERE user_id=$1 AND task_id=$2 AND status='scheduled'
  `, [userId, taskId]);
}

async function regenerateForTask(task) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      UPDATE reminders SET status='cancelled', cancelled_at=now()
      WHERE user_id=$1 AND task_id=$2 AND status='scheduled'
    `, [task.user_id, task.id]);

    if (task.status === 'completed' || task.deleted_at) {
      await client.query('COMMIT');
      return [];
    }

    const preference = await client.query(`
      SELECT np.*, u.timezone
      FROM users u
      LEFT JOIN notification_preferences np ON np.user_id=u.id
      WHERE u.id=$1
    `, [task.user_id]);
    const prefs = preference.rows[0] || {
      email_enabled: true,
      in_app_enabled: true,
      quiet_start: '22:00',
      quiet_end: '06:00',
      default_offsets: [0, 60],
    };
    const timezone = prefs.timezone || 'Africa/Nairobi';

    const dueAt = task.due_at || (task.due_date ? `${task.due_date.toISOString ? task.due_date.toISOString().slice(0,10) : String(task.due_date).slice(0,10)}T09:00:00Z` : null);
    if (!dueAt) {
      await client.query('COMMIT');
      return [];
    }

    const due = new Date(dueAt);
    if (Number.isNaN(due.getTime())) {
      await client.query('COMMIT');
      return [];
    }

    const channels = [];
    if (prefs.in_app_enabled) channels.push('in_app');
    if (prefs.email_enabled) channels.push('email');
    const offsets = Array.isArray(prefs.default_offsets) ? prefs.default_offsets : [0, 60];
    const created = [];

    for (const channel of channels) {
      for (const offset of offsets) {
        const allowedOffsets = [0, 15, 60, 1440];
        if (!allowedOffsets.includes(Number(offset))) continue;
        const scheduled = new Date(due.getTime() - Number(offset) * 60 * 1000);
        const remindAt = moveOutOfQuietHours(
          scheduled,
          prefs.quiet_start || '22:00',
          prefs.quiet_end || '06:00',
          timezone
        );
        if (remindAt.getTime() <= Date.now()) continue;
        const key = `${task.id}:${channel}:${offset}:${due.toISOString()}`;
        const { rows } = await client.query(`
          INSERT INTO reminders (
            task_id,user_id,remind_at,offset_minutes,channel,idempotency_key
          ) VALUES ($1,$2,$3,$4,$5,$6)
          ON CONFLICT (idempotency_key) DO NOTHING
          RETURNING *
        `, [task.id, task.user_id, remindAt, offset, channel, key]);
        if (rows[0]) created.push(rows[0]);
      }
    }
    await client.query('COMMIT');
    return created;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function snooze(userId, reminderId, minutes) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const old = await client.query(`
      SELECT r.*, t.title, t.status, t.deleted_at, t.due_at, t.due_date
      FROM reminders r JOIN tasks t ON t.id=r.task_id
      WHERE r.id=$1 AND r.user_id=$2
      FOR UPDATE
    `, [reminderId, userId]);
    if (!old.rows[0]) throw Object.assign(new Error('Reminder not found.'), { statusCode: 404 });
    if (old.rows[0].status !== 'scheduled') throw Object.assign(new Error('Reminder cannot be snoozed.'), { statusCode: 409 });
    await client.query("UPDATE reminders SET status='snoozed',cancelled_at=now() WHERE id=$1", [reminderId]);
    const reminder = old.rows[0];
    const remindAt = new Date(Date.now() + minutes * 60 * 1000);
    const due = reminder.due_at || reminder.due_date;
    const key = `${reminder.task_id}:snooze:${minutes}:${reminder.id}:${remindAt.toISOString()}`;
    const { rows } = await client.query(`
      INSERT INTO reminders (task_id,user_id,remind_at,offset_minutes,channel,status,idempotency_key)
      VALUES ($1,$2,$3,$4,'in_app','scheduled',$5)
      RETURNING *
    `, [reminder.task_id,userId,remindAt,minutes,key]);
    await client.query('COMMIT');
    return rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { cancelForTask, regenerateForTask, snooze };

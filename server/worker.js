require('dotenv').config({ path: require('node:path').resolve(__dirname, '.env') });
const { PgBoss } = require('pg-boss');
const crypto = require('node:crypto');
const pool = require('./src/config/database');
const { rrulestr } = require('rrule');
const emailService = require('./src/services/emailService');

const MAX_DELIVERY_ATTEMPTS = 5;
const CLAIM_RECOVERY_MS = 5 * 60 * 1000;

const boss = new PgBoss({
  connectionString: process.env.DATABASE_URL,
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  ssl: process.env.DB_SSL_CA
    ? { rejectUnauthorized: true, ca: process.env.DB_SSL_CA }
    : process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : false,
});

boss.on('error', (error) => console.error('Worker queue error:', error.message));

async function heartbeat() {
  await pool.query(`
    INSERT INTO worker_heartbeats(name,heartbeat_at) VALUES('reminder-worker',now())
    ON CONFLICT(name) DO UPDATE SET heartbeat_at=now()
  `);
}

async function sendDueReminders() {
  const client = await pool.connect();
  let reminders;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      WITH due AS (
        SELECT r.id FROM reminders r
        JOIN tasks t ON t.id=r.task_id
        WHERE r.status='scheduled'
          AND COALESCE(r.next_attempt_at, r.remind_at)<=now()
          AND t.status='pending'
          AND t.deleted_at IS NULL
        ORDER BY r.remind_at
        LIMIT 100
        FOR UPDATE SKIP LOCKED
      )
      UPDATE reminders r
      SET status='processing',processing_started_at=now(),next_attempt_at=NULL
      FROM due
      WHERE r.id=due.id
      RETURNING r.id,r.idempotency_key
    `);
    reminders = rows;
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  let dispatchError;
  for (const reminder of reminders) {
    try {
      await boss.send('jipange360.reminder.send', {
        reminderId: reminder.id,
        idempotencyKey: reminder.idempotency_key,
      }, { singletonKey: reminder.idempotency_key });
    } catch (error) {
      await pool.query(`
        UPDATE reminders
        SET status='scheduled',processing_started_at=NULL,next_attempt_at=now()+interval '30 seconds'
        WHERE id=$1 AND status='processing'
      `, [reminder.id]);
      dispatchError ||= error;
    }
  }
  if (dispatchError) throw dispatchError;
  await heartbeat();
}

async function purgeDeletedTasks() {
  await pool.query(`
    DELETE FROM tasks
    WHERE deleted_at IS NOT NULL AND deleted_at < now()-interval '15 days'
  `);
}

async function generateDigestJobs() {
  const { rows: users } = await pool.query(`
    SELECT u.id,u.email,u.timezone,np.digest_time,np.email_enabled,np.in_app_enabled
    FROM users u
    JOIN notification_preferences np ON np.user_id=u.id
    WHERE np.digest_enabled=true
  `);
  for (const user of users) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: user.timezone || 'Africa/Nairobi',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    if (`${values.hour}:${values.minute}` !== String(user.digest_time).slice(0, 5)) continue;
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: user.timezone || 'Africa/Nairobi',
      year:'numeric', month:'2-digit', day:'2-digit',
    }).format(new Date());
    await boss.send('jipange360.digest', {
      userId:user.id,
      email:user.email,
      timezone:user.timezone || 'Africa/Nairobi',
      idempotencyKey:`${user.id}:digest:${today}`,
      emailEnabled:user.email_enabled,
      inAppEnabled:user.in_app_enabled,
    }, { singletonKey:`${user.id}:digest:${today}` });
  }
  await heartbeat();
}

async function generateWeeklyReviews() {
  const { rows: users } = await pool.query(`
    SELECT u.id,u.email,u.timezone,np.email_enabled,np.in_app_enabled
    FROM users u
    JOIN notification_preferences np ON np.user_id=u.id
  `);
  for (const user of users) {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: user.timezone || 'Africa/Nairobi',
      weekday:'long', hour:'2-digit', minute:'2-digit', hourCycle:'h23',
    }).formatToParts(now);
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
    if (values.weekday !== 'Sunday' || values.hour !== '18') continue;
    const weekStart = new Date(now);
    weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
    const weekKey = weekStart.toISOString().slice(0, 10);
    await boss.send('jipange360.weekly-review', {
      userId:user.id,
      email:user.email,
      timezone:user.timezone || 'Africa/Nairobi',
      idempotencyKey:`${user.id}:weekly:${weekKey}`,
      emailEnabled:user.email_enabled,
      inAppEnabled:user.in_app_enabled,
    }, { singletonKey:`${user.id}:weekly:${weekKey}` });
  }
}

async function recoverClaimedReminders() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      UPDATE reminders r
      SET status='sent',processing_started_at=NULL,next_attempt_at=NULL
      FROM notification_deliveries d
      WHERE d.reminder_id=r.id AND d.status='sent' AND r.status='processing'
    `);
    await client.query(`
      UPDATE notification_deliveries
      SET status='failed',
          processing_started_at=NULL,
          last_error=COALESCE(last_error,'Worker claim expired before delivery was confirmed.')
      WHERE status='processing'
        AND processing_started_at < now() - ($1 * interval '1 millisecond')
    `, [CLAIM_RECOVERY_MS]);
    await client.query(`
      UPDATE reminders r
      SET status=CASE WHEN d.attempt_count >= $1 THEN 'failed' ELSE 'scheduled' END,
          next_attempt_at=CASE
            WHEN d.attempt_count >= $1 THEN NULL
            ELSE now() + LEAST(30 * power(2, GREATEST(d.attempt_count - 1, 0)), 3600) * interval '1 second'
          END,
          processing_started_at=NULL
      FROM notification_deliveries d
      WHERE d.reminder_id=r.id AND d.status='failed' AND r.status='processing'
    `, [MAX_DELIVERY_ATTEMPTS]);
    await client.query(`
      UPDATE reminders
      SET status='scheduled',
          processing_started_at=NULL,
          next_attempt_at=now()+interval '30 seconds'
      WHERE status='processing'
        AND processing_started_at < now() - ($1 * interval '1 millisecond')
        AND NOT EXISTS (
          SELECT 1 FROM notification_deliveries d WHERE d.reminder_id=reminders.id
        )
    `, [CLAIM_RECOVERY_MS]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function generateRecurringTasks() {
  const { rows: rules } = await pool.query(`
    SELECT * FROM recurring_rules
    WHERE paused=false AND (end_date IS NULL OR end_date>=CURRENT_DATE)
  `);
  for (const rule of rules) {
    try {
      const start = new Date(`${rule.start_date.toISOString ? rule.start_date.toISOString().slice(0,10) : String(rule.start_date).slice(0,10)}T12:00:00Z`);
      const recurrence = rrulestr(rule.rrule, { dtstart: start });
      const horizon = new Date();
      horizon.setUTCDate(horizon.getUTCDate() + 14);
      const lower = rule.last_generated_until
        ? new Date(`${String(rule.last_generated_until).slice(0,10)}T12:00:00Z`)
        : new Date(start.getTime() - 86400000);
      const occurrences = recurrence.between(lower, horizon, true);
      let latest = rule.last_generated_until ? new Date(`${String(rule.last_generated_until).slice(0,10)}T12:00:00Z`) : lower;
      for (const occurrence of occurrences) {
        const date = occurrence.toISOString().slice(0,10);
        const template = rule.template || {};
        await pool.query(`
          INSERT INTO tasks (
            user_id,title,due_date,priority,estimate_minutes,notes,status,rule_id,occurrence_date
          ) VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$3)
          ON CONFLICT (rule_id,occurrence_date) WHERE rule_id IS NOT NULL DO NOTHING
        `, [
          rule.user_id, template.title || 'Recurring task', date,
          template.priority || 'medium', template.estimate || null,
          template.notes || null, rule.id,
        ]);
        if (occurrence > latest) latest = occurrence;
      }

      await pool.query(
        'UPDATE recurring_rules SET last_generated_until=$2 WHERE id=$1',
        [rule.id, latest.toISOString().slice(0,10)]);
    } catch (error) {
      console.error('Recurring task generation failed:', rule.id, error.message);
    }
  }
}

async function claimReminderDelivery(reminderId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT r.*,t.title,t.status AS task_status,t.deleted_at,u.email,
             d.status AS delivery_status,d.attempt_count AS delivery_attempt_count,
             d.processing_started_at AS delivery_started_at
      FROM reminders r
      LEFT JOIN tasks t ON t.id=r.task_id AND t.user_id=r.user_id
      LEFT JOIN users u ON u.id=r.user_id
      LEFT JOIN notification_deliveries d ON d.reminder_id=r.id AND d.channel=r.channel
      WHERE r.id=$1 AND r.status='processing'
      FOR UPDATE OF r
    `, [reminderId]);
    const reminder = rows[0];
    if (!reminder) {
      await client.query('COMMIT');
      return null;
    }
    if (!reminder.task_id || reminder.task_status !== 'pending' || reminder.deleted_at) {
      await client.query(`
        UPDATE reminders SET status='cancelled',cancelled_at=now(),processing_started_at=NULL
        WHERE id=$1
      `, [reminderId]);
      await client.query('COMMIT');
      return null;
    }
    if (reminder.delivery_status === 'sent') {
      await client.query(`
        UPDATE reminders SET status='sent',processing_started_at=NULL,next_attempt_at=NULL
        WHERE id=$1
      `, [reminderId]);
      await client.query('COMMIT');
      return null;
    }
    if (reminder.delivery_status === 'processing' &&
        new Date(reminder.delivery_started_at).getTime() > Date.now() - CLAIM_RECOVERY_MS) {
      await client.query('COMMIT');
      return null;
    }

    const previousAttempts = Number(reminder.delivery_attempt_count || 0);
    if (previousAttempts >= MAX_DELIVERY_ATTEMPTS) {
      await client.query(`
        UPDATE notification_deliveries
        SET status='failed',processing_started_at=NULL,
            last_error=COALESCE(last_error,'Delivery attempt limit reached.')
        WHERE reminder_id=$1 AND channel=$2
      `, [reminder.id, reminder.channel]);
      await client.query(`
        UPDATE reminders SET status='failed',processing_started_at=NULL,next_attempt_at=NULL
        WHERE id=$1
      `, [reminderId]);
      await client.query('COMMIT');
      return null;
    }

    const { rows: deliveryRows } = await client.query(`
      INSERT INTO notification_deliveries (
        reminder_id,user_id,channel,status,attempt_count,processing_started_at
      ) VALUES ($1,$2,$3,'processing',1,now())
      ON CONFLICT (reminder_id,channel) DO UPDATE SET
        status='processing',
        attempt_count=notification_deliveries.attempt_count+1,
        processing_started_at=now(),
        last_error=NULL
      WHERE notification_deliveries.status <> 'sent'
      RETURNING attempt_count
    `, [reminder.id, reminder.user_id, reminder.channel]);
    if (!deliveryRows[0]) {
      await client.query('COMMIT');
      return null;
    }

    if (reminder.channel === 'in_app') {
      await client.query(`
        INSERT INTO notifications (reminder_id,user_id,type,task_id,title,body)
        VALUES ($1,$2,'task due',$3,$4,$5)
        ON CONFLICT (reminder_id) WHERE reminder_id IS NOT NULL DO NOTHING
      `, [reminder.id, reminder.user_id, reminder.task_id, `Task due: ${reminder.title}`, reminder.title]);
      await client.query(`
        UPDATE notification_deliveries
        SET status='sent',sent_at=now(),processing_started_at=NULL,last_error=NULL
        WHERE reminder_id=$1 AND channel='in_app'
      `, [reminder.id]);
      await client.query(`
        UPDATE reminders SET status='sent',processing_started_at=NULL,next_attempt_at=NULL
        WHERE id=$1
      `, [reminder.id]);
      await client.query('COMMIT');
      return null;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await client.query(`
      UPDATE email_action_tokens SET used_at=now()
      WHERE reminder_id=$1 AND action='open' AND used_at IS NULL
    `, [reminder.id]);
    const { rows: tokenRows } = await client.query(`
      INSERT INTO email_action_tokens (token_hash,user_id,reminder_id,action,expires_at)
      VALUES ($1,$2,$3,'open',now()+interval '48 hours')
      RETURNING id
    `, [tokenHash, reminder.user_id, reminder.id]);
    await client.query('COMMIT');
    return {
      reminder,
      rawToken,
      actionTokenId: tokenRows[0].id,
      attemptCount: deliveryRows[0].attempt_count,
    };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function handleReminderDelivery(reminderId) {
  const claim = await claimReminderDelivery(reminderId);
  if (!claim) return;

  const { reminder, rawToken, actionTokenId, attemptCount } = claim;
  const appUrl = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  const actionUrl = `${appUrl}/a/${rawToken}`;
  let messageId;
  try {
    ({ messageId } = await emailService.sendEmail({
      to: reminder.email,
      subject: `Reminder: ${reminder.title}`,
      text: `${reminder.title} is due. Confirm an action: ${actionUrl}`,
      messageId: `<jipange360-reminder-${reminder.id}@jipange360.local>`,
      headers: {
        'List-Unsubscribe': `<${appUrl}/account>`,
      },
    }));
  } catch (error) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'UPDATE email_action_tokens SET used_at=now() WHERE id=$1 AND used_at IS NULL',
        [actionTokenId]
      );
      await client.query(`
        UPDATE notification_deliveries
        SET status='failed',last_error=$2,processing_started_at=NULL
        WHERE reminder_id=$1 AND channel='email' AND status='processing'
      `, [reminder.id, String(error.code || error.message).slice(0, 500)]);
      await client.query(`
        UPDATE reminders
        SET status=CASE WHEN $2 >= $3 THEN 'failed' ELSE 'scheduled' END,
            next_attempt_at=CASE
              WHEN $2 >= $3 THEN NULL
              ELSE now() + LEAST(30 * power(2, GREATEST($2 - 1, 0)), 3600) * interval '1 second'
            END,
            processing_started_at=NULL
        WHERE id=$1 AND status='processing'
      `, [reminder.id, attemptCount, MAX_DELIVERY_ATTEMPTS]);
      await client.query('COMMIT');
    } catch (recordError) {
      await client.query('ROLLBACK');
      throw recordError;
    } finally {
      client.release();
    }
    console.error('Reminder email delivery failed:', error.code || error.message);
    return;
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      UPDATE notification_deliveries
      SET status='sent',sent_at=now(),provider_message_id=$2,processing_started_at=NULL,last_error=NULL
      WHERE reminder_id=$1 AND channel='email' AND status='processing'
    `, [reminder.id, String(messageId || '').slice(0, 200)]);
    await client.query(`
      UPDATE reminders
      SET status='sent',processing_started_at=NULL,next_attempt_at=NULL
      WHERE id=$1 AND status='processing'
    `, [reminder.id]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  await boss.start();
  await boss.createQueue('jipange360.reminder.send');
  await boss.createQueue('jipange360.digest');
  await boss.createQueue('jipange360.weekly-review');
  await boss.work('jipange360.reminder.send', async ([job]) => {
    await handleReminderDelivery(job.data.reminderId);
  });
  await boss.work('jipange360.digest', async ([job]) => {
    const { userId, email, timezone, idempotencyKey, emailEnabled, inAppEnabled } = job.data;
    const todayParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone, year:'numeric', month:'2-digit', day:'2-digit',
    }).formatToParts(new Date());
    const values = Object.fromEntries(todayParts.map(({ type, value }) => [type, value]));
    const today = `${values.year}-${values.month}-${values.day}`;
    const { rows } = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status='pending' AND due_date::date=$2::date)::int AS due_today,
        COUNT(*) FILTER (WHERE status='pending' AND due_date::date<$2::date)::int AS overdue
      FROM tasks WHERE user_id=$1 AND deleted_at IS NULL
    `, [userId, today]);
    const dueToday = Number(rows[0].due_today);
    const overdue = Number(rows[0].overdue);
    if (inAppEnabled) {
      await pool.query(`
        INSERT INTO notifications (user_id,type,title,body)
        SELECT $1,'daily planning prompt','Your daily digest',$2
        WHERE NOT EXISTS (
          SELECT 1 FROM notifications WHERE user_id=$1 AND body=$2 AND created_at>now()-interval '20 hours'
        )
      `, [userId, `${dueToday} due today · ${overdue} overdue`]);
    }
    if (emailEnabled) {
      await emailService.sendEmail({
        to: email,
        subject: 'Your Jipange360 daily digest',
        text: `${dueToday} tasks are due today. ${overdue} tasks are overdue.`,
        headers: { 'X-Jipange360-Key': idempotencyKey },
      });
    }
  });
  await boss.work('jipange360.weekly-review', async ([job]) => {
    const { userId, email, timezone, idempotencyKey, emailEnabled, inAppEnabled } = job.data;
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone:timezone, year:'numeric', month:'2-digit', day:'2-digit',
    }).format(new Date());
    const { rows } = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE status='completed' AND updated_at>=now()-interval '7 days')::int AS completed,
        COUNT(*) FILTER (WHERE status='pending' AND due_date::date< $2::date)::int AS overdue
      FROM tasks WHERE user_id=$1 AND deleted_at IS NULL
    `, [userId,today]);
    const title = 'Your weekly productivity review';
    const body = `${rows[0].completed} tasks completed · ${rows[0].overdue} overdue`;
    if (inAppEnabled) {
      await pool.query(`
        INSERT INTO notifications (user_id,type,title,body)
        VALUES ($1,'weekly summary',$2,$3)
      `, [userId,title,body]);
    }
    if (emailEnabled) {
      await emailService.sendEmail({
        to: email,
        subject: title,
        text: body,
        headers: { 'X-Jipange360-Key': idempotencyKey },
      });
    }
  });

  await sendDueReminders();
  await generateRecurringTasks().catch((error) => console.error(error.message));
  setInterval(() => sendDueReminders().catch((error) => console.error(error.message)), 30000);
  setInterval(() => purgeDeletedTasks().catch((error) => console.error(error.message)), 6 * 60 * 60 * 1000);
  setInterval(() => generateRecurringTasks().catch((error) => console.error(error.message)), 24 * 60 * 60 * 1000);
  await generateDigestJobs();
  await generateWeeklyReviews();
  setInterval(() => generateDigestJobs().catch((error) => console.error(error.message)), 60 * 1000);
  setInterval(() => generateWeeklyReviews().catch((error) => console.error(error.message)), 60 * 1000);
  setInterval(() => recoverClaimedReminders().catch((error) => console.error(error.message)), 5 * 60 * 1000);
  console.log('Jipange360 worker started');
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}

module.exports = {
  sendDueReminders,
  recoverClaimedReminders,
  claimReminderDelivery,
  handleReminderDelivery,
};

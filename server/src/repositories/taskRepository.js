
const pool = require('../config/database');

async function createTask({
  userId,
  title,
  description,
  dueDate,
  priority,
  dueAt,
  estimateMinutes,
  amountCents,
  currency,
  category,
  notes,
}){
  const query = `
    INSERT INTO tasks (
      user_id,title,description,due_date,priority,due_at,estimate_minutes,
      amount_cents,currency,category,notes
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    RETURNING *
  `;

  const values = [
    userId, 
    title,
    description || null,
    dueDate || null,
    priority || 'medium',
    dueAt || null,
    estimateMinutes || null,
    amountCents ?? 0,
    currency || 'KES',
    category || null,
    notes || null,
  ];

  const {rows} = await pool.query(query,values);

  return rows[0]
}


async function findTaskByUser(userId, filters = {}) {
  const { search, status, priority, sort = 'created_at', dir = 'desc', limit, cursor } = filters;

  const conditions = ['user_id = $1', 'deleted_at IS NULL'];
  const values = [userId];

  if (search) {
    const escaped = String(search).replace(/[\\%_]/g, (match) => `\\${match}`);
    values.push(`%${escaped}%`);
    conditions.push(`(
      title ILIKE $${values.length} ESCAPE '\\'
      OR COALESCE(description,'') ILIKE $${values.length} ESCAPE '\\'
      OR COALESCE(notes,'') ILIKE $${values.length} ESCAPE '\\'
      OR EXISTS (
        SELECT 1 FROM task_tags tt
        WHERE tt.task_id=tasks.id
          AND tt.tag ILIKE $${values.length} ESCAPE '\\'
      )
    )`);
  }

  if (status) {
    values.push(status.toLowerCase());
    conditions.push(`status = $${values.length}`);
  }

  if (priority) {
    values.push(priority.toLowerCase());
    conditions.push(`priority = $${values.length}`);
  }

  const sortColumns = {
    due_date: 'due_date',
    priority: `CASE priority WHEN 'high' THEN 3 WHEN 'medium' THEN 2 ELSE 1 END`,
    created_at: 'created_at',
    completed_at: 'completed_at',
  };
  const sortColumn = sortColumns[sort] || sortColumns.created_at;
  const direction = String(dir).toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const shouldPaginate = limit !== undefined || cursor !== undefined;
  const parsedLimit = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 50));

  if (cursor) {
    try {
      const decoded = JSON.parse(Buffer.from(String(cursor), 'base64').toString('utf8'));
      if (decoded && decoded.id !== undefined && Object.prototype.hasOwnProperty.call(decoded, 'v')) {
        values.push(decoded.v);
        const cursorValue = values.length;
        values.push(Number(decoded.id));
        const cursorId = values.length;
        const comparison = direction === 'ASC' ? '>' : '<';
        conditions.push(`(${sortColumn} ${comparison} $${cursorValue} OR (${sortColumn} IS NOT DISTINCT FROM $${cursorValue} AND id ${comparison} $${cursorId}))`);
      }
    } catch {
      throw Object.assign(new Error('Invalid pagination cursor.'), { statusCode: 400 });
    }
  }

  if (!shouldPaginate) {
    const query = `
      SELECT tasks.*,
        (SELECT COUNT(*)::int FROM subtasks s WHERE s.task_id=tasks.id) AS subtask_total,
        (SELECT COUNT(*)::int FROM subtasks s WHERE s.task_id=tasks.id AND s.done_at IS NOT NULL) AS subtask_done
      FROM tasks
      WHERE ${conditions.join(' AND ')}
      ORDER BY ${sortColumn} ${direction} NULLS LAST, id ${direction}
    `;
    const { rows } = await pool.query(query, values);
    return rows;
  }

  values.push(parsedLimit + 1);
  const limitIndex = values.length;
  const query = `
    SELECT tasks.*,
      (SELECT COUNT(*)::int FROM subtasks s WHERE s.task_id=tasks.id) AS subtask_total,
      (SELECT COUNT(*)::int FROM subtasks s WHERE s.task_id=tasks.id AND s.done_at IS NOT NULL) AS subtask_done
    FROM tasks
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${sortColumn} ${direction} NULLS LAST, id ${direction}
    LIMIT $${limitIndex}
  `;
  const { rows } = await pool.query(query, values);
  const hasMore = rows.length > parsedLimit;
  const items = hasMore ? rows.slice(0, parsedLimit) : rows;
  const last = items[items.length - 1];
  let nextCursor = null;
  if (hasMore && last) {
    const sortValue = sort === 'due_date'
      ? (last.due_date ? String(last.due_date).slice(0, 10) : null)
      : sort === 'priority'
        ? ({ high: 3, medium: 2, low: 1 }[String(last.priority).toLowerCase()] || 0)
        : last.created_at;
    nextCursor = Buffer.from(JSON.stringify({ v: sortValue, id: last.id }), 'utf8').toString('base64');
  }
  return { items, nextCursor };
}


async function findTaskById(userId,taskId){
  const query = 'select * from tasks where user_id = $1 and id = $2 and deleted_at IS NULL';

  const {rows} = await pool.query(query,[userId, taskId]);

  return rows[0] || null;
}

// Update a task belonging to a specific user
async function updateTask(userId, taskId, {
  title,
  description,
  dueDate,
  priority,
  status,
  dueAt,
  estimateMinutes,
  amountCents,
  currency,
  category,
  notes,
}) {
  const query = `
        UPDATE tasks SET title = $3,
            description = $4,
            due_date = $5,
            priority = $6,
            status = COALESCE($7, status),
            due_at = $8,
            estimate_minutes = $9,
            amount_cents = $10,
            currency = $11,
            category = $12,
            notes = $13,
            updated_at = now()
        WHERE user_id = $1 AND id = $2 AND status <> 'completed' AND deleted_at IS NULL
        RETURNING *
    `;

  const values = [
    userId,
    taskId,
    title,
    description || null,
    dueDate || null,
    priority,
    status || null,
    dueAt,
    estimateMinutes,
    amountCents,
    currency,
    category,
    notes,
  ];

  const { rows } = await pool.query(query, values);
  return rows[0] || null;
}

// Delete a task belonging to a specific user
async function deleteTask(userId, taskId) {
  const query = `
    UPDATE tasks SET deleted_at=now(), updated_at=now()
    WHERE user_id=$1 AND id=$2 AND deleted_at IS NULL
    RETURNING *
  `;

  const { rows } = await pool.query(query, [userId, taskId]);
  return rows[0] || null;
}

// Mark a task as completed
async function completeTask(userId, taskId) {
  const query = `
        UPDATE tasks
        SET status = 'completed',
            completed_at = now(),
            updated_at = now()
        WHERE user_id = $1 AND id = $2 AND status <> 'completed' AND deleted_at IS NULL
        RETURNING *
    `;

  const { rows } = await pool.query(query, [userId, taskId]);
  return rows[0] || null;
}

async function reopenTask(userId, taskId) {
  const { rows } = await pool.query(`
  UPDATE tasks SET status='pending', completed_at=NULL, updated_at=now()
  WHERE user_id=$1 AND id=$2 AND status='completed' AND deleted_at IS NULL
  RETURNING *
  `, [userId, taskId]);
  return rows[0] || null;
}

async function restoreTask(userId, taskId) {
  const { rows } = await pool.query(`
  UPDATE tasks SET deleted_at=NULL, updated_at=now()
  WHERE user_id=$1 AND id=$2 AND deleted_at > now() - interval '15 days'
  RETURNING *
  `, [userId, taskId]);
  return rows[0] || null;
}

async function findTrashByUser(userId) {
  const { rows } = await pool.query(`
    SELECT *, deleted_at + interval '15 days' AS recovery_expires_at
    FROM tasks
    WHERE user_id=$1
      AND deleted_at > now() - interval '15 days'
    ORDER BY deleted_at DESC, id DESC
  `, [userId]);
  return rows;
}

async function permanentlyDeleteTask(userId, taskId) {
  const { rows } = await pool.query(`
    DELETE FROM tasks
    WHERE user_id=$1 AND id=$2 AND deleted_at IS NOT NULL
    RETURNING id
  `, [userId, taskId]);
  return rows[0] || null;
}

async function emptyTrash(userId) {
  const { rows } = await pool.query(`
    DELETE FROM tasks
    WHERE user_id=$1 AND deleted_at IS NOT NULL
    RETURNING id
  `, [userId]);
  return rows.length;
}
// Retrieve dashboard statistics and task lists for one user
async function getDashboardData(userId, today) {
  const statsQuery = `
    SELECT
      COUNT(*)::int AS total_tasks,
      (COUNT(*) FILTER (
        WHERE status = 'completed'
      ))::int AS completed_tasks,
      (COUNT(*) FILTER (
        WHERE status = 'pending'
      ))::int AS pending_tasks,
      (COUNT(*) FILTER (
        WHERE status = 'pending'
          AND due_date IS NOT NULL
          AND due_date::date < $2::date
      ))::int AS overdue_tasks,
      (COUNT(*) FILTER (
        WHERE status = 'pending'
          AND due_date::date = $2::date
      ))::int AS due_today
    FROM tasks
    WHERE user_id = $1 AND deleted_at IS NULL
  `;

  const dueTodayQuery = `
    SELECT id, title, description, TO_CHAR(due_date::date, 'YYYY-MM-DD') AS due_date, priority, status
    FROM tasks
    WHERE user_id = $1
      AND status = 'pending'
      AND deleted_at IS NULL
      AND due_date::date = $2::date
    ORDER BY due_date ASC
  `;

  const upcomingQuery = `
    SELECT id, title, description, TO_CHAR(due_date::date, 'YYYY-MM-DD') AS due_date, priority, status
    FROM tasks
    WHERE user_id = $1
      AND status = 'pending'
      AND deleted_at IS NULL
      AND due_date::date > $2::date
    ORDER BY due_date ASC
    LIMIT 5
  `;

  const [statsResult, dueTodayResult, upcomingResult] =
    await Promise.all([
      pool.query(statsQuery, [userId, today]),
      pool.query(dueTodayQuery, [userId, today]),
      pool.query(upcomingQuery, [userId, today]),
    ]);

  return {
    stats: statsResult.rows[0],
    dueToday: dueTodayResult.rows,
    upcoming: upcomingResult.rows,
  };
}
module.exports = {
  createTask,
  findTaskByUser,
  findTaskById,
  updateTask,
  deleteTask,
  completeTask,
  reopenTask,
  restoreTask,
  findTrashByUser,
  permanentlyDeleteTask,
  emptyTrash,
  getDashboardData
};

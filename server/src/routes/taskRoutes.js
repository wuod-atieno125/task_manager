
const express = require('express');

const taskController = require('../controllers/taskController');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');
const asyncHandler = require('../utils/asyncHandler');
const pool = require('../config/database');

const router = express.Router();

//create a new task

router.post('/', requireTrustedOrigin, taskController.createTask);

//get all tasks belonging to the logged in user

router.get('/', taskController.getTasksByUser);
router.get('/trash', taskController.getTrashByUser);
router.delete('/trash', requireTrustedOrigin, taskController.emptyTrash);

//get a specific task by id

router.get('/:id', taskController.getTaskById);

//update a specific task by id

router.put('/:id', requireTrustedOrigin, taskController.updateTask);

//delete a specific task by id

router.delete('/:id', requireTrustedOrigin, taskController.deleteTask);
router.delete('/:id/permanent', requireTrustedOrigin, taskController.permanentlyDeleteTask);

//mark a specific task as completed

router.patch('/:id/complete', requireTrustedOrigin, taskController.completedTask);
router.post('/:id/reopen', requireTrustedOrigin, taskController.reopenTask);
router.post('/:id/restore', requireTrustedOrigin, taskController.restoreTask);

async function ownedTask(userId, taskId, client = pool) {
  const { rows } = await client.query(
    'SELECT id FROM tasks WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL',
    [taskId, userId]);
  return rows[0] || null;
}

router.get('/:id/subtasks', asyncHandler(async (req, res) => {
  const taskId = Number(req.params.id);
  if (!await ownedTask(req.session.userId, taskId)) {
    return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Task not found', requestId:req.id } });
  }
  const { rows } = await pool.query(
    'SELECT * FROM subtasks WHERE task_id=$1 ORDER BY position,id',
    [taskId]);
  res.json({ status:'success', data:rows });
}));

router.post('/:id/subtasks', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const taskId = Number(req.params.id);
  if (!await ownedTask(req.session.userId, taskId)) {
    return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Task not found', requestId:req.id } });
  }
  if (typeof req.body?.title !== 'string' || !req.body.title.trim()) {
    throw Object.assign(new Error('Subtask title is required.'), { statusCode:400 });
  }
  const { rows } = await pool.query(`
    INSERT INTO subtasks(task_id,title,position)
    VALUES ($1,$2,COALESCE($3,0)) RETURNING *
  `, [taskId, req.body.title.trim(), Number(req.body.position) || 0]);
  res.status(201).json({ status:'success', data:rows[0] });
}));

router.patch('/:id/subtasks/:subtaskId', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const taskId = Number(req.params.id);
  if (!await ownedTask(req.session.userId, taskId)) {
    return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Task not found', requestId:req.id } });
  }
  const { rows } = await pool.query(`
    UPDATE subtasks SET
      title=COALESCE($3,title),
      done_at=CASE
        WHEN $4::boolean=true THEN COALESCE(done_at,now())
        WHEN $4::boolean=false THEN NULL
        ELSE done_at
      END,
      position=COALESCE($5,position),
      updated_at=now()
    WHERE id=$1 AND task_id=$2
    RETURNING *
  `, [Number(req.params.subtaskId), taskId,
    typeof req.body?.title === 'string' ? req.body.title.trim() : null,
    typeof req.body?.done === 'boolean' ? req.body.done : null,
    Number.isInteger(req.body?.position) ? req.body.position : null]);
  if (!rows[0]) return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Subtask not found', requestId:req.id } });
  res.json({ status:'success', data:rows[0] });
}));

router.delete('/:id/subtasks/:subtaskId', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const taskId = Number(req.params.id);
  if (!await ownedTask(req.session.userId, taskId)) {
    return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Task not found', requestId:req.id } });
  }
  const { rows } = await pool.query(
    'DELETE FROM subtasks WHERE id=$1 AND task_id=$2 RETURNING id',
    [Number(req.params.subtaskId), taskId]);
  if (!rows[0]) return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Subtask not found', requestId:req.id } });
  res.json({ status:'success', data:{ deleted:true } });
}));

router.get('/:id/activity', asyncHandler(async (req, res) => {
  const taskId = Number(req.params.id);
  if (!await ownedTask(req.session.userId, taskId)) {
    return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Task not found', requestId:req.id } });
  }
  const { rows } = await pool.query(
    'SELECT * FROM task_activity WHERE task_id=$1 AND user_id=$2 ORDER BY created_at DESC',
    [taskId, req.session.userId]);
  res.json({ status:'success', data:rows });
}));

router.put('/:id/tags', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const taskId = Number(req.params.id);
  if (!await ownedTask(req.session.userId, taskId)) {
    return res.status(404).json({ error:{ code:'NOT_FOUND', message:'Task not found', requestId:req.id } });
  }
  const tags = Array.isArray(req.body?.tags)
    ? [...new Set(req.body.tags.map((tag) => String(tag).trim().slice(0, 40)).filter(Boolean))]
    : [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM task_tags WHERE task_id=$1', [taskId]);
    for (const tag of tags) {
      await client.query('INSERT INTO task_tags(task_id,tag) VALUES ($1,$2)', [taskId, tag]);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  res.json({ status:'success', data:{ tags } });
}));

module.exports = router;
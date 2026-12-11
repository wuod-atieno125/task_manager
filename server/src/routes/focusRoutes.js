const express = require('express');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');
const asyncHandler = require('../utils/asyncHandler');
const pool = require('../config/database');

const router = express.Router();

router.post('/', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const active = await pool.query(
    "SELECT id FROM focus_sessions WHERE user_id=$1 AND state IN ('running','paused')",
    [req.session.userId]);
  if (active.rows[0]) {
    return res.status(409).json({ error:{code:'FOCUS_SESSION_ACTIVE',message:'An active focus session already exists',requestId:req.id}});
  }
  const taskId = req.body?.taskId ? Number(req.body.taskId) : null;
  if (taskId) {
    const owned = await pool.query('SELECT id FROM tasks WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL', [taskId, req.session.userId]);
    if (!owned.rows[0]) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Task not found', requestId: req.id } });
  }
  const { rows } = await pool.query(`
    INSERT INTO focus_sessions (user_id,task_id,planned_minutes,started_at,state)
    VALUES ($1,$2,$3,now(),'running') RETURNING *
  `, [req.session.userId, taskId, Number(req.body?.plannedMinutes) || null]);
  res.status(201).json({ status:'success', data:rows[0] });
}));

function stateChange(state) {
  return asyncHandler(async (req,res) => {
    const { rows } = await pool.query(`
      UPDATE focus_sessions SET state=$3,
        ended_at=CASE WHEN $3 IN ('finished','abandoned') THEN now() ELSE ended_at END,
        paused_seconds=CASE WHEN $3='paused' THEN paused_seconds ELSE paused_seconds END
      WHERE id=$1 AND user_id=$2 AND state IN ('running','paused') RETURNING *
    `, [Number(req.params.id), req.session.userId, state]);
    if (!rows[0]) return res.status(404).json({ error:{code:'NOT_FOUND',message:'Active focus session not found',requestId:req.id}});
    res.json({status:'success',data:rows[0]});
  });
}

router.post('/:id/pause', requireTrustedOrigin, stateChange('paused'));
router.post('/:id/resume', requireTrustedOrigin, stateChange('running'));
router.post('/:id/finish', requireTrustedOrigin, stateChange('finished'));
router.post('/:id/abandon', requireTrustedOrigin, stateChange('abandoned'));
router.get('/', asyncHandler(async (req,res) => {
  const { rows } = await pool.query(
    'SELECT * FROM focus_sessions WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',
    [req.session.userId]);
  res.json({status:'success',data:rows});
}));

module.exports = router;

const express = require('express');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');
const asyncHandler = require('../utils/asyncHandler');
const habitService = require('../services/habitService');
const pool = require('../config/database');

const router = express.Router();

router.get('/', asyncHandler(async (req, res) => {
  res.json({ status: 'success', data: await habitService.list(req.session.userId) });
}));

router.post('/', requireTrustedOrigin, asyncHandler(async (req, res) => {
  res.status(201).json({ status: 'success', data: await habitService.create(req.session.userId, req.body) });
}));

router.patch('/:id', requireTrustedOrigin, asyncHandler(async (req, res) => {
  res.json({ status: 'success', data: await habitService.update(req.session.userId, Number(req.params.id), req.body) });
}));

router.delete('/:id', requireTrustedOrigin, asyncHandler(async (req, res) => {
  res.json({ status: 'success', data: await habitService.archive(req.session.userId, Number(req.params.id)) });
}));

router.put('/:id/logs/:date', requireTrustedOrigin, asyncHandler(async (req, res) => {
  res.json({ status: 'success', data: await habitService.log(req.session.userId, Number(req.params.id), req.params.date) });
}));

router.delete('/:id/logs/:date', requireTrustedOrigin, asyncHandler(async (req, res) => {
  res.json({ status: 'success', data: await habitService.unlog(req.session.userId, Number(req.params.id), req.params.date) });
}));

router.post('/import', requireTrustedOrigin, asyncHandler(async (req, res) => {
  res.json({ status: 'success', data: await habitService.importHabits(req.session.userId, req.body?.habits || []) });
}));

router.post('/:id/daily-task', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const habitId = Number(req.params.id);
  const owned = await pool.query(
    'SELECT id,name FROM habits WHERE id=$1 AND user_id=$2 AND archived_at IS NULL',
    [habitId, req.session.userId]);
  if (!owned.rows[0]) {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Habit not found', requestId: req.id } });
  }
  const rule = await pool.query(`
    INSERT INTO recurring_rules (user_id,template,rrule,start_date)
    VALUES ($1,$2,'FREQ=DAILY',CURRENT_DATE)
    RETURNING *
  `, [req.session.userId, { title: owned.rows[0].name, priority: 'medium', estimate: 30, notes: 'Generated from habit' }]);
  const task = await pool.query(`
    INSERT INTO tasks (user_id,title,due_date,priority,estimate_minutes,notes,status,rule_id,occurrence_date)
    VALUES ($1,$2,CURRENT_DATE,'medium',30,'Generated from habit','pending',$3,CURRENT_DATE)
    ON CONFLICT (rule_id,occurrence_date) WHERE rule_id IS NOT NULL DO NOTHING
    RETURNING *
  `, [req.session.userId, owned.rows[0].name, rule.rows[0].id]);
  res.status(201).json({ status: 'success', data: task.rows[0] || null });
}));

module.exports = router;

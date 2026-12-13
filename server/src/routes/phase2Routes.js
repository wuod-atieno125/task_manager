const express = require('express');
const crypto = require('node:crypto');
const chrono = require('chrono-node');
const pool = require('../config/database');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');
const asyncHandler = require('../utils/asyncHandler');
const reminderService = require('../services/reminderService');
const { rrulestr } = require('rrule');

const router = express.Router();

router.get('/settings/notifications', asyncHandler(async (req, res) => {
  await pool.query(
    'INSERT INTO notification_preferences (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING',
    [req.session.userId]);
  const result = await pool.query('SELECT * FROM notification_preferences WHERE user_id=$1', [req.session.userId]);
  res.json({ status:'success', data:result.rows[0] });
}));

router.put('/settings/notifications', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const offsets = Array.isArray(body.default_offsets)
    ? body.default_offsets.filter((value) => [0,15,60,1440].includes(Number(value))).map(Number)
    : [0,60];
  const { rows } = await pool.query(`
    INSERT INTO notification_preferences (
      user_id,email_enabled,in_app_enabled,quiet_start,quiet_end,digest_enabled,digest_time,default_offsets
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
    ON CONFLICT (user_id) DO UPDATE SET
      email_enabled=EXCLUDED.email_enabled,in_app_enabled=EXCLUDED.in_app_enabled,
      quiet_start=EXCLUDED.quiet_start,quiet_end=EXCLUDED.quiet_end,
      digest_enabled=EXCLUDED.digest_enabled,digest_time=EXCLUDED.digest_time,
      default_offsets=EXCLUDED.default_offsets
    RETURNING *
  `, [req.session.userId,
    body.email_enabled !== false, body.in_app_enabled !== false,
    body.quiet_start || '22:00', body.quiet_end || '06:00',
    body.digest_enabled === true, body.digest_time || '07:00', offsets]);
  await pool.query(`
    UPDATE reminders r SET status='cancelled',cancelled_at=now()
    WHERE r.user_id=$1 AND r.status='scheduled'
  `, [req.session.userId]);
  const pending = await pool.query(`
    SELECT * FROM tasks
    WHERE user_id=$1 AND status='pending' AND deleted_at IS NULL
  `, [req.session.userId]);
  for (const task of pending.rows) {
    await reminderService.regenerateForTask(task);
  }
  res.json({ status:'success', data:rows[0] });
}));

router.post('/reminders/:id/snooze', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const { minutes } = req.body || {};
  const allowed = minutes === 'tomorrow' ? 960 : [15,60].includes(Number(minutes)) ? Number(minutes) : null;
  if (!allowed) throw Object.assign(new Error('Snooze must be 15, 60, or tomorrow.'), { statusCode:400 });
  const snoozed = await reminderService.snooze(req.session.userId, Number(req.params.id), allowed);
  res.json({ status:'success', data:snoozed });
}));

router.get('/notifications', asyncHandler(async (req, res) => {
  const unread = req.query.unread === 'true';
  const { rows } = await pool.query(
    `SELECT * FROM notifications WHERE user_id=$1${unread?' AND read_at IS NULL':''} ORDER BY created_at DESC LIMIT 100`,
    [req.session.userId]);
  res.json({ status:'success', data:rows });
}));

router.post('/notifications/:id/read', requireTrustedOrigin, asyncHandler(async (req, res) => {
  const { rows } = await pool.query(
    'UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2 RETURNING *',
    [Number(req.params.id), req.session.userId]);
  if (!rows[0]) throw Object.assign(new Error('Notification not found.'), { statusCode:404 });
  res.json({ status:'success', data:rows[0] });
}));

router.post('/notifications/read-all', requireTrustedOrigin, asyncHandler(async (req, res) => {
  await pool.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL', [req.session.userId]);
  res.json({ status:'success', data:{ read:true } });
}));

function getToday(timezone) {
  const parts = new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const values=Object.fromEntries(parts.map(({type,value})=>[type,value]));
  return `${values.year}-${values.month}-${values.day}`;
}

router.get('/today', asyncHandler(async (req, res) => {
  const availableMinutes = Math.min(1440, Math.max(1, Number(req.query.availableMinutes)||240));
  const user = await pool.query('SELECT timezone FROM users WHERE id=$1',[req.session.userId]);
  const timezone=user.rows[0]?.timezone||'Africa/Nairobi';
  const today=getToday(timezone);
  const { rows:tasks }=await pool.query(`
    SELECT * FROM tasks WHERE user_id=$1 AND status='pending' AND deleted_at IS NULL
  `,[req.session.userId]);
  const scored=tasks.map((task)=>{
    const due=task.due_date?String(task.due_date).slice(0,10):null;
    let urgency=0.1;
    if(due===today) urgency=1;
    else if(due){
      const delta=Math.round((new Date(due+'T00:00:00Z')-new Date(today+'T00:00:00Z'))/86400000);
      if(delta===1) urgency=.7;
      else if(delta>=2&&delta<=7) urgency=.4;
    }
    const priorityWeight={high:1,medium:.6,low:.2}[String(task.priority).toLowerCase()]||.6;
    let overdueBoost=0;
    if(due&&due<today){
      overdueBoost=Math.min(Math.max(Math.round((new Date(today+'T00:00:00Z')-new Date(due+'T00:00:00Z'))/86400000),0),7)/7;
    }
    const effortFit=task.estimate_minutes ? (task.estimate_minutes<=availableMinutes?1:.3) : .5;
    const score=40*urgency+30*priorityWeight+20*overdueBoost+10*effortFit;
    const reasons=[];
    if(due===today) reasons.push('Due today');
    if(due&&due<today) reasons.push('Overdue');
    if(String(task.priority).toLowerCase()==='high') reasons.push('High priority');
    if(task.estimate_minutes) reasons.push(`${task.estimate_minutes} minute estimate`);
    else reasons.push('Estimate not set');
    return {task,score:Math.round(score*10)/10,reasons};
  }).sort((a,b)=>b.score-a.score||(a.task.id-b.task.id));
  let plannedMinutes=0; const items=[];
  for(const item of scored){ if(items.length>=5) break; items.push(item); plannedMinutes+=item.task.estimate_minutes||30; }
  res.json({status:'success',data:{items,plannedMinutes,capacityMinutes:availableMinutes,overloaded:plannedMinutes>availableMinutes}});
}));

router.post('/today/defer', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const taskIds=Array.isArray(req.body?.taskIds)?req.body.taskIds.map(Number).filter(Number.isInteger):[];
  if(!taskIds.length) throw Object.assign(new Error('At least one task is required.'),{statusCode:400});
  const tomorrow=new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const date=tomorrow.toISOString().slice(0,10);
  const { rows }=await pool.query(`
    UPDATE tasks SET due_date=$3::date,updated_at=now()
    WHERE user_id=$1 AND id=ANY($2::int[]) AND status='pending' AND deleted_at IS NULL
    RETURNING id,title,due_date
  `,[req.session.userId,taskIds,date]);
  for (const task of rows) {
    await pool.query(`
      INSERT INTO task_activity(task_id,user_id,action,to_json)
      VALUES ($1,$2,'defer',jsonb_build_object('due_date',$3::date))
    `,[task.id,req.session.userId,date]);
  }
  res.json({status:'success',data:rows});
}));

router.get('/tasks/overdue', asyncHandler(async (req,res)=>{
  const user=await pool.query('SELECT timezone FROM users WHERE id=$1',[req.session.userId]);
  const timezone=user.rows[0]?.timezone||'Africa/Nairobi';
  const today=getToday(timezone);
  const {rows}=await pool.query(`
    SELECT * FROM tasks WHERE user_id=$1 AND status='pending' AND deleted_at IS NULL AND due_date<$2::date
    ORDER BY due_date,id
  `,[req.session.userId,today]);
  const groups={yesterday:[],thisWeek:[],older:[]};
  for(const task of rows){
    const due=String(task.due_date).slice(0,10);
    const days=Math.round((new Date(today+'T00:00:00Z')-new Date(due+'T00:00:00Z'))/86400000);
    if(days===1) groups.yesterday.push(task); else if(days<=7) groups.thisWeek.push(task); else groups.older.push(task);
  }
  res.json({status:'success',data:groups});
}));

router.post('/tasks/overdue/move-to-tomorrow', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const taskIds=Array.isArray(req.body?.taskIds)?req.body.taskIds.map(Number).filter(Number.isInteger):[];
  if(!taskIds.length) throw Object.assign(new Error('At least one task is required.'),{statusCode:400});
  const user=await pool.query('SELECT timezone FROM users WHERE id=$1',[req.session.userId]);
  const timezone=user.rows[0]?.timezone||'Africa/Nairobi';
  const tomorrow=new Date(`${getToday(timezone)}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate()+1);
  const dueDate=tomorrow.toISOString().slice(0,10);
  const {rows}=await pool.query(`
    UPDATE tasks SET due_date=$3::date,updated_at=now()
    WHERE user_id=$1 AND id=ANY($2::int[]) AND status='pending' AND deleted_at IS NULL
    RETURNING id,title,due_date
  `,[req.session.userId,taskIds,dueDate]);
  for (const task of rows) {
    await pool.query(`
      INSERT INTO task_activity(task_id,user_id,action,to_json)
      VALUES ($1,$2,'move_to_tomorrow',jsonb_build_object('due_date',$3::date))
    `,[task.id,req.session.userId,String(task.due_date).slice(0,10)]);
  }
  res.json({status:'success',data:rows});
}));

router.post('/tasks/:id/reschedule', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const dueDate=req.body?.dueDate;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(dueDate||'')) {
    throw Object.assign(new Error('A valid due date is required.'),{statusCode:400});
  }
  const {rows}=await pool.query(`
    UPDATE tasks SET due_date=$3::date,updated_at=now()
    WHERE id=$1 AND user_id=$2 AND status='pending' AND deleted_at IS NULL
    RETURNING *
  `,[Number(req.params.id),req.session.userId,dueDate]);
  if(!rows[0]) throw Object.assign(new Error('Task not found.'),{statusCode:404});
  await pool.query(`
    INSERT INTO task_activity(task_id,user_id,action,to_json)
    VALUES ($1,$2,'reschedule',jsonb_build_object('due_date',$3::date))
  `,[rows[0].id,req.session.userId,dueDate]);
  await reminderService.regenerateForTask(rows[0]);
  res.json({status:'success',data:rows[0]});
}));

router.post('/tasks/:id/drop', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const {rows}=await pool.query(`
    UPDATE tasks SET deleted_at=now(),updated_at=now()
    WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL
    RETURNING *
  `,[Number(req.params.id),req.session.userId]);
  if(!rows[0]) throw Object.assign(new Error('Task not found.'),{statusCode:404});
  await pool.query(`
    UPDATE reminders SET status='cancelled',cancelled_at=now()
    WHERE task_id=$1 AND user_id=$2 AND status='scheduled'
  `,[rows[0].id,req.session.userId]);
  await pool.query(`
    INSERT INTO task_activity(task_id,user_id,action,to_json)
    VALUES ($1,$2,'drop',jsonb_build_object('deleted_at',$3::timestamptz))
  `,[rows[0].id,req.session.userId,new Date().toISOString()]);
  res.json({status:'success',data:{id:rows[0].id,dropped:true}});
}));

router.post('/tasks/parse', asyncHandler(async (req,res)=>{
  const text=typeof req.body?.text==='string'?req.body.text.trim():'';
  if(!text) throw Object.assign(new Error('Capture text is required.'),{statusCode:400});
  const user=await pool.query('SELECT timezone FROM users WHERE id=$1',[req.session.userId]);
  const timezone=user.rows[0]?.timezone||'Africa/Nairobi';
  const parsed=chrono.parse(text,new Date(),{timezone});
  const priority=/\b(urgent|high)\b|!!/i.test(text)?'high':/\b(low)\b/i.test(text)?'low':'medium';
  const estimateMatch=text.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*(m|min|minutes|h|hours)\b/i);
  const estimate=estimateMatch?(Number(estimateMatch[1])*(/h/i.test(estimateMatch[2])?60:1)):null;
  let title=text.replace(/\b(urgent|high|low)\b|!!|\b\d+(?:\.\d+)?\s*(?:m|min|minutes|h|hours)\b/gi,' ').replace(/\s+/g,' ').trim();
  let dueAt=null; const ambiguities=[];
  if(parsed[0]?.start?.isCertain('day')===false) ambiguities.push('Date');
  if(parsed[0]){
    dueAt=parsed[0].start.date().toISOString();
    title=text.slice(0,parsed[0].index).trim()+text.slice(parsed[0].index+parsed[0].text.length).trim();
  } else if(/\b(leo|kesho|keshokutwa)\b/i.test(text)){
    const kiswahili=text.match(/\b(leo|kesho|keshokutwa)\b/i)?.[1].toLowerCase();
    const nowLocal=new Date();
    const offset=kiswahili==='leo'?0:kiswahili==='kesho'?1:2;
    const localDay=new Date(nowLocal);
    localDay.setUTCDate(localDay.getUTCDate()+offset);
    dueAt=localDay.toISOString();
  } else if(/\b(jumatatu|jumanne|jumatano|alhamisi|ijumaa|jumamosi|jumapili)\b/i.test(text)){
    const weekdays=['jumapili','jumatatu','jumanne','jumatano','alhamisi','ijumaa','jumamosi'];
    const match=text.match(/\b(jumatatu|jumanne|jumatano|alhamisi|ijumaa|jumamosi|jumapili)\b/i)?.[1].toLowerCase();
    const target=weekdays.indexOf(match);
    if(target>=0){
      const now=new Date();
      const distance=(target-now.getUTCDay()+7)%7||7;
      now.setUTCDate(now.getUTCDate()+distance);
      dueAt=now.toISOString();
    }
  }
  title=title.replace(/\b(urgent|high|low|leo|kesho|keshokutwa|jumatatu|jumanne|jumatano|alhamisi|ijumaa|jumamosi|jumapili)\b|!!|\b\d+(?:\.\d+)?\s*(?:m|min|minutes|h|hours)\b/gi,' ').replace(/\s+/g,' ').trim();
  if(!title) ambiguities.push('Title');
  res.json({status:'success',data:{title:title||text,dueAt,priority,estimate,confidence:dueAt||estimate?0.8:0.55,ambiguities}});
}));

router.get('/action-preview/:token', asyncHandler(async (req,res)=>{
  const hash=crypto.createHash('sha256').update(req.params.token).digest('hex');
  const {rows}=await pool.query(
    'SELECT * FROM email_action_tokens WHERE token_hash=$1 AND expires_at>now() AND used_at IS NULL',
    [hash]);
  if(!rows[0]) throw Object.assign(new Error('Token is invalid or expired.'),{statusCode:404});
  res.json({status:'success',data:{action:rows[0].action}});
}));

router.post('/recurring', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const body=req.body||{};
  if(typeof body.title!=='string'||!body.title.trim()) throw Object.assign(new Error('Recurring task title is required.'),{statusCode:400});
  const rrule=typeof body.rrule==='string'&&body.rrule.trim()?body.rrule.trim():`FREQ=${body.frequency==='monthly'?'MONTHLY':body.frequency==='weekly'?'WEEKLY':'DAILY'}`;
  rrulestr(rrule);
  const startDate=body.startDate||getToday((await pool.query('SELECT timezone FROM users WHERE id=$1',[req.session.userId])).rows[0]?.timezone||'Africa/Nairobi');
  const {rows}=await pool.query(`
    INSERT INTO recurring_rules (user_id,template,rrule,start_date,end_date)
    VALUES ($1,$2,$3,$4,$5) RETURNING *
  `,[req.session.userId,{title:body.title.trim(),priority:body.priority||'medium',estimate:body.estimateMinutes||null,notes:body.notes||null},rrule,startDate,body.endDate||null]);
  res.status(201).json({status:'success',data:rows[0]});
}));

router.patch('/tasks/:id/paid', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const {rows}=await pool.query(`
    UPDATE tasks SET paid_at=COALESCE($3,now()),updated_at=now()
    WHERE id=$1 AND user_id=$2 AND deleted_at IS NULL
    RETURNING *
  `,[Number(req.params.id),req.session.userId,req.body?.paidAt||null]);
  if(!rows[0]) throw Object.assign(new Error('Task not found.'),{statusCode:404});
  res.json({status:'success',data:rows[0]});
}));

const templates={
  semester:[
    {title:'Collect course outline',offsetDays:0,priority:'high',estimate:30},
    {title:'Create study timetable',offsetDays:1,priority:'high',estimate:60},
    {title:'Order required materials',offsetDays:3,priority:'medium',estimate:45},
  ],
  job_application:[
    {title:'Tailor CV',offsetDays:0,priority:'high',estimate:60},
    {title:'Submit application',offsetDays:1,priority:'high',estimate:30},
    {title:'Prepare interview answers',offsetDays:3,priority:'medium',estimate:60},
  ],
  monthly_restock:[
    {title:'Review pantry inventory',offsetDays:0,priority:'medium',estimate:30},
    {title:'Buy household essentials',offsetDays:2,priority:'high',estimate:60},
  ],
  business_closing:[
    {title:'Reconcile sales',offsetDays:0,priority:'high',estimate:60},
    {title:'File closing records',offsetDays:1,priority:'medium',estimate:45},
  ],
  event_contributions:[
    {title:'Confirm contribution list',offsetDays:0,priority:'high',estimate:30},
    {title:'Collect contributions',offsetDays:2,priority:'medium',estimate:60},
  ],
};

router.post('/templates/:id/apply', requireTrustedOrigin, asyncHandler(async (req,res)=>{
  const items=templates[String(req.params.id)];
  if(!items) throw Object.assign(new Error('Template not found.'),{statusCode:404});
  const anchor=/^\d{4}-\d{2}-\d{2}$/.test(req.body?.anchorDate||'')?req.body.anchorDate:getToday('UTC');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const created=[];
    for(const item of items){
      const date=new Date(`${anchor}T12:00:00Z`);
      date.setUTCDate(date.getUTCDate()+item.offsetDays);
      const {rows}=await client.query(`
        INSERT INTO tasks (user_id,title,due_date,priority,estimate_minutes,status)
        VALUES ($1,$2,$3::date,$4,$5,'pending') RETURNING *
      `,[req.session.userId,item.title,date.toISOString().slice(0,10),item.priority,item.estimate]);
      created.push(rows[0]);
    }
    await client.query('COMMIT');
    res.status(201).json({status:'success',data:created});
  }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}));

router.get('/summary/cash-due', asyncHandler(async (req,res)=>{
  const range=['week','month'].includes(req.query.range)?req.query.range:'month';
  const interval=range==='week'?"interval '7 days'":"interval '1 month'";
  const {rows}=await pool.query(`
    SELECT COALESCE(category,'Uncategorized') AS category,
           SUM(CASE WHEN paid_at IS NULL THEN amount_cents ELSE 0 END)::bigint AS unpaid_cents,
           SUM(CASE WHEN paid_at IS NOT NULL THEN amount_cents ELSE 0 END)::bigint AS paid_cents
    FROM tasks
    WHERE user_id=$1 AND deleted_at IS NULL
      AND (due_date IS NULL OR due_date>=CURRENT_DATE-${interval})
    GROUP BY COALESCE(category,'Uncategorized')
    ORDER BY COALESCE(category,'Uncategorized')
  `,[req.session.userId]);
  const {rows:items}=await pool.query(`
    SELECT id,title,due_date,amount_cents,currency,category,paid_at
    FROM tasks
    WHERE user_id=$1 AND deleted_at IS NULL AND amount_cents>0
    ORDER BY due_date NULLS LAST,id
  `,[req.session.userId]);
  res.json({status:'success',data:{totalsByCategory:rows,items}});
}));

router.get('/summary/weekly', asyncHandler(async (req,res)=>{
  const user=await pool.query('SELECT timezone FROM users WHERE id=$1',[req.session.userId]);
  const timezone=user.rows[0]?.timezone||'Africa/Nairobi';
  const today=getToday(timezone);
  const {rows}=await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE status='completed' AND updated_at>=now()-interval '7 days')::int AS completed,
      COUNT(*) FILTER (WHERE status='completed' AND completed_at IS NOT NULL
        AND due_date IS NOT NULL AND completed_at::date<=due_date)::int AS on_time,
      COUNT(*) FILTER (WHERE status='pending' AND due_date<$2::date)::int AS overdue,
      COUNT(*) FILTER (WHERE status='pending' AND updated_at>=now()-interval '7 days')::int AS carried_forward
    FROM tasks
    WHERE user_id=$1 AND deleted_at IS NULL
  `,[req.session.userId,today]);
  const focus=await pool.query(`
    SELECT COALESCE(SUM(EXTRACT(EPOCH FROM (COALESCE(ended_at,now())-started_at))/60)::int,0) AS actual_minutes
    FROM focus_sessions WHERE user_id=$1 AND started_at>=now()-interval '7 days'
  `,[req.session.userId]);
  const completed=Number(rows[0].completed);
  const onTime=Number(rows[0].on_time);
  res.json({status:'success',data:{
    completedTasks:completed,
    onTimeRate:completed?Math.round(onTime/completed*100):0,
    overdueTasks:Number(rows[0].overdue),
    carriedForward:Number(rows[0].carried_forward),
    focusMinutes:Number(focus.rows[0].actual_minutes),
  }});
}));

module.exports=router;


const taskRepository = require('../repositories/taskRepository');
const userRepository = require('../repositories/userRepository');
const reminderService = require('./reminderService');
const auditService = require('./auditService');
const pool = require('../config/database');

async function recordActivity(userId, taskId, action, fromJson = null, toJson = null) {
  await pool.query(`
    INSERT INTO task_activity(task_id,user_id,action,from_json,to_json)
    VALUES ($1,$2,$3,$4,$5)
  `, [taskId, userId, action, fromJson, toJson]);
  await auditService.record(userId, action, 'task', taskId, toJson || {});
}

function validateDueDate(dueDate, required = false, timezone = 'Africa/Nairobi') {
  if (dueDate === undefined || dueDate === null || dueDate === '') {
    if (!required) return;

    const error = new Error('A due date is required to create a task.');
    error.statusCode = 400;
    throw error;
  }

  if (typeof dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    const error = new Error('Due date must be a valid date.');
    error.statusCode = 400;
    throw error;
  }

  const [year, month, day] = dueDate.split('-').map(Number);
  const parsedDate = new Date(Date.UTC(year, month - 1, day));
  if (parsedDate.toISOString().slice(0, 10) !== dueDate) {
    const error = new Error('Due date must be a valid date.');
    error.statusCode = 400;
    throw error;
  }

  const todayParts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const todayValues = Object.fromEntries(
    todayParts
      .filter(({ type }) => ['year', 'month', 'day'].includes(type))
      .map(({ type, value }) => [type, value])
  );
  const today = `${todayValues.year}-${todayValues.month}-${todayValues.day}`;

  if (dueDate < today) {
    const error = new Error('Due date cannot be earlier than today.');
    error.statusCode = 400;
    throw error;
  }
}

// Create a task
async function createTask(userId, taskData) {
  const user = await userRepository.findUserById(userId);
  const timezone = user?.timezone || 'Africa/Nairobi';
  const {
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
  } = taskData;

  validateDueDate(dueDate, true, timezone);

  if (!title || !title.trim()) {
    const error = new Error('Task title is required.');
    error.statusCode = 400;
    throw error;
  }

  if (title.trim().length > 150) {
    const error = new Error('Task title must not exceed 150 characters.');
    error.statusCode = 400;
    throw error;
  }

  if (estimateMinutes !== undefined && estimateMinutes !== null && (!Number.isInteger(Number(estimateMinutes)) || Number(estimateMinutes) <= 0)) {
    const error = new Error('Estimate must be a positive whole number of minutes.');
    error.statusCode = 400;
    throw error;
  }
  if (amountCents !== undefined && (!Number.isInteger(Number(amountCents)) || Number(amountCents) < 0)) {
    const error = new Error('Amount must be a non-negative integer in minor units.');
    error.statusCode = 400;
    throw error;
  }
  if (currency !== undefined && (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency))) {
    const error = new Error('Currency must be a three-letter uppercase code.');
    error.statusCode = 400;
    throw error;
  }
  if (dueAt !== undefined && dueAt !== null && Number.isNaN(new Date(dueAt).getTime())) {
    const error = new Error('Due time must be a valid date and time.');
    error.statusCode = 400;
    throw error;
  }

  // Validate priority if provided
  const allowedPriorities = ['low', 'medium', 'high'];

  if (
    priority !== undefined &&
    (
      typeof priority !== 'string' ||
        !allowedPriorities.includes(priority.toLowerCase())
    )
  ) {
    const error = new Error(
      'Priority must be Low, Medium, or High.'
    );
    error.statusCode = 400;
    throw error;
  }

  const task = await taskRepository.createTask({
    userId,
    title: title.trim(),
    description,
    dueDate,
    priority,
    dueAt: dueAt || null,
    estimateMinutes: estimateMinutes === undefined ? null : Number(estimateMinutes),
    amountCents: amountCents === undefined ? 0 : Number(amountCents),
    currency: currency || 'KES',
    category: typeof category === 'string' ? category.trim().slice(0, 80) || null : null,
    notes: typeof notes === 'string' ? notes : null,
  });
  await recordActivity(userId, task.id, 'create', null, task);
  await reminderService.regenerateForTask(task);
  return task;
}

// Get all tasks belonging to a user

// Get tasks belonging to a user, with optional filters
async function getTasksByUser(userId, filters = {}) {
  const { search, status, priority, sort, dir, limit, cursor } = filters;

  const allowedStatuses = ['pending', 'completed'];
  const allowedPriorities = ['low', 'medium', 'high'];

  if (status !== undefined && status !== '') {
    if (
      typeof status !== 'string' ||
            !allowedStatuses.includes(status.toLowerCase())
    ) {
      const error = new Error(
        'Status must be Pending or Completed.'
      );
      error.statusCode = 400;
      throw error;
    }
  }

  if (priority !== undefined && priority !== '') {
    if (
      typeof priority !== 'string' ||
            !allowedPriorities.includes(priority.toLowerCase())
    ) {
      const error = new Error(
        'Priority must be Low, Medium, or High.'
      );
      error.statusCode = 400;
      throw error;
    }
  }

  if (search !== undefined && typeof search !== 'string') {
    const error = new Error('Search must be a string.');
    error.statusCode = 400;
    throw error;
  }

  return taskRepository.findTaskByUser(userId, {
    search: search?.trim(),
    status: status?.toLowerCase(),
    priority: priority?.toLowerCase(),
    sort,
    dir,
    limit,
    cursor,
  });
}


// Get one task belonging to a user
async function getTaskById(userId, taskId) {
  const task = await taskRepository.findTaskById(userId, taskId);

  if (!task) {
    const error = new Error('Task not found.');
    error.statusCode = 404;
    throw error;
  }

  return task;
}

// Update a task


async function updateTask(userId, taskId, taskData) {
  const existingTask = await getTaskById(userId, taskId);
  const user = await userRepository.findUserById(userId);
  const timezone = user?.timezone || 'Africa/Nairobi';

  const {
    title,
    description,
    dueDate,
    priority,
    status,
  } = taskData;

  if (dueDate !== undefined) {
    const existingDate = existingTask.due_date
      ? String(existingTask.due_date).slice(0, 10)
      : '';
    if (dueDate !== existingDate) validateDueDate(dueDate, false, timezone);
  }

  // Validate title when provided
  if (title !== undefined) {
    if (typeof title !== 'string' || !title.trim()) {
      const error = new Error('Task title cannot be empty.');
      error.statusCode = 400;
      throw error;
    }

    if (title.trim().length > 150) {
      const error = new Error(
        'Task title must not exceed 150 characters.'
      );
      error.statusCode = 400;
      throw error;
    }
  }

  // Validate priority when provided
  const allowedPriorities = ['low', 'medium', 'high'];

  if (priority !== undefined) {
    if (
      typeof priority !== 'string' ||
            !allowedPriorities.includes(priority.toLowerCase())
    ) {
      const error = new Error(
        'Priority must be Low, Medium, or High.'
      );
      error.statusCode = 400;
      throw error;
    }
  }

  if (taskData.estimateMinutes !== undefined && taskData.estimateMinutes !== null &&
      (!Number.isInteger(Number(taskData.estimateMinutes)) || Number(taskData.estimateMinutes) <= 0)) {
    const error = new Error('Estimate must be a positive whole number of minutes.');
    error.statusCode = 400;
    throw error;
  }

  if (taskData.amountCents !== undefined && taskData.amountCents !== null &&
      (!Number.isInteger(Number(taskData.amountCents)) || Number(taskData.amountCents) < 0)) {
    const error = new Error('Amount must be a non-negative integer in minor units.');
    error.statusCode = 400;
    throw error;
  }

  if (taskData.currency !== undefined &&
      (typeof taskData.currency !== 'string' || !/^[A-Z]{3}$/.test(taskData.currency))) {
    const error = new Error('Currency must be a three-letter uppercase code.');
    error.statusCode = 400;
    throw error;
  }

  if (taskData.dueAt !== undefined && taskData.dueAt !== null &&
      Number.isNaN(new Date(taskData.dueAt).getTime())) {
    const error = new Error('Due time must be a valid date and time.');
    error.statusCode = 400;
    throw error;
  }

  // Validate status when provided
  const allowedStatuses = ['pending', 'completed'];

  if (status !== undefined) {
    if (
      typeof status !== 'string' ||
            !allowedStatuses.includes(status.toLowerCase())
    ) {
      const error = new Error(
        'Status must be Pending or Completed.'
      );
      error.statusCode = 400;
      throw error;
    }
  }

  const updatedTask = await taskRepository.updateTask(userId, taskId, {
    title: title === undefined
      ? existingTask.title
      : title.trim(),
    description: description === undefined
      ? existingTask.description
      : description,
    dueDate: dueDate === undefined
      ? existingTask.due_date
      : dueDate,
    priority: priority === undefined
      ? existingTask.priority
      : priority.toLowerCase(),
    status: status === undefined
      ? existingTask.status
      : status.toLowerCase(),
    dueAt: taskData.dueAt === undefined ? existingTask.due_at : taskData.dueAt,
    estimateMinutes: taskData.estimateMinutes === undefined ? existingTask.estimate_minutes : taskData.estimateMinutes,
    amountCents: taskData.amountCents === undefined ? existingTask.amount_cents : Number(taskData.amountCents),
    currency: taskData.currency === undefined ? existingTask.currency : taskData.currency,
    category: taskData.category === undefined ? existingTask.category : taskData.category,
    notes: taskData.notes === undefined ? existingTask.notes : taskData.notes,
  });

  if (!updatedTask) {
    const error = new Error('Task was completed or changed and cannot be edited.');
    error.statusCode = 409;
    throw error;
  }
  await reminderService.regenerateForTask(updatedTask);
  await recordActivity(userId, taskId, 'edit', existingTask, updatedTask);

  return updatedTask;
}


// Delete a task
async function deleteTask(userId, taskId) {
  const deletedTask = await taskRepository.deleteTask(userId, taskId);

  if (!deletedTask) {
    const error = new Error('Task not found.');
    error.statusCode = 404;
    throw error;
  }
  await reminderService.cancelForTask(userId, taskId);
  await recordActivity(userId, taskId, 'delete');
  return deletedTask;
}

// Mark a task as completed
async function completedTask(userId, taskId) {
  const task = await taskRepository.completeTask(userId, taskId);

  if (!task) {
    const error = new Error('Task not found.');
    error.statusCode = 404;
    throw error;
  }
  await reminderService.cancelForTask(userId, taskId);
  await recordActivity(userId, taskId, 'complete', null, task);
  return task;
}

async function reopenTask(userId, taskId) {
  const reopened = await taskRepository.reopenTask(userId, taskId);
  if (reopened) {
    await reminderService.regenerateForTask(reopened);
    await recordActivity(userId, taskId, 'reopen', null, reopened);
    return reopened;
  }
  const existing = await taskRepository.findTaskById(userId, taskId);
  if (!existing) {
    const error = new Error('Task not found.');
    error.statusCode = 404;
    throw error;
  }
  const error = new Error('Task is not completed.');
  error.statusCode = 409;
  throw error;
}

async function restoreTask(userId, taskId) {
  const restored = await taskRepository.restoreTask(userId, taskId);
  if (!restored) {
    const error = new Error('This task is not in the recoverable bin. Deleted tasks can be restored within 15 days.');
    error.statusCode = 404;
    throw error;
  }
  await recordActivity(userId, taskId, 'restore', null, restored);
  return restored;
}

async function getTrashByUser(userId) {
  return taskRepository.findTrashByUser(userId);
}

async function permanentlyDeleteTask(userId, taskId) {
  const deleted = await taskRepository.permanentlyDeleteTask(userId, taskId);
  if (!deleted) {
    const error = new Error('Deleted task not found.');
    error.statusCode = 404;
    throw error;
  }
  return deleted;
}

async function emptyTrash(userId) {
  return taskRepository.emptyTrash(userId);
}

module.exports = {
  createTask,
  getTasksByUser,
  getTaskById,
  updateTask,
  deleteTask,
  completedTask,
  reopenTask,
  restoreTask,
  getTrashByUser,
  permanentlyDeleteTask,
  emptyTrash,
};

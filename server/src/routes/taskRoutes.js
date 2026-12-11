
const express = require('express');

const taskController = require('../controllers/taskController');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');

const router = express.Router();

//create a new task

router.post('/', requireTrustedOrigin, taskController.createTask);

//get all tasks belonging to the logged in user

router.get('/', taskController.getTasksByUser);

//get a specific task by id

router.get('/:id', taskController.getTaskById);

//update a specific task by id

router.put('/:id', requireTrustedOrigin, taskController.updateTask);

//delete a specific task by id

router.delete('/:id', requireTrustedOrigin, taskController.deleteTask);

//mark a specific task as completed

router.patch('/:id/complete', requireTrustedOrigin, taskController.completedTask);

module.exports = router;
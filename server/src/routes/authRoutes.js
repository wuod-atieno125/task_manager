
const express = require('express');
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');
const loginRateLimiter = require('../middleware/loginRateLimiter');

const router = express.Router();

router.post('/register', requireTrustedOrigin, authController.register);
router.post('/login', requireTrustedOrigin, loginRateLimiter, authController.login);
router.get('/me', authController.getCurrentUser);
router.post('/logout', requireTrustedOrigin, authController.logout);
router.post('/session/extend', authMiddleware, requireTrustedOrigin, authController.extendSession);
router.put('/profile', authMiddleware, requireTrustedOrigin, authController.updateProfile);
router.put('/password', authMiddleware, requireTrustedOrigin, authController.updatePassword);
router.delete('/account', authMiddleware, requireTrustedOrigin, authController.deleteAccount);
router.post('/account/delete', authMiddleware, requireTrustedOrigin, authController.deleteAccount);

module.exports = router;


const express = require('express');
const authController = require('../controllers/authController');
const authMiddleware = require('../middleware/authMiddleware');
const requireTrustedOrigin = require('../middleware/requireTrustedOrigin');
const { loginRateLimiters } = require('../middleware/loginRateLimiter');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const router = express.Router();
const verificationEmailRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Too many verification email requests. Please wait before trying again.',
  },
});
const passwordRecoveryRequestRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 3,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Too many password recovery requests. Please wait before trying again.',
  },
});
const passwordRecoveryResetRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 'error',
    message: 'Too many recovery code attempts. Please wait before trying again.',
  },
});

router.post('/register', verificationEmailRateLimiter, requireTrustedOrigin, authController.register);
router.post('/verify-email', verificationEmailRateLimiter, requireTrustedOrigin, authController.verifyEmail);
router.post('/verification/resend', verificationEmailRateLimiter, requireTrustedOrigin, authController.resendVerification);
router.post('/password/forgot', passwordRecoveryRequestRateLimiter, requireTrustedOrigin, authController.requestPasswordRecovery);
router.post('/password/reset', passwordRecoveryResetRateLimiter, requireTrustedOrigin, authController.resetPasswordWithCode);
router.post('/login', requireTrustedOrigin, ...loginRateLimiters, authController.login);
router.get('/me', authController.getCurrentUser);
router.post('/logout', requireTrustedOrigin, authController.logout);
router.post('/session/extend', authMiddleware, requireTrustedOrigin, authController.extendSession);
router.put('/profile', authMiddleware, requireTrustedOrigin, authController.updateProfile);
router.put('/password', authMiddleware, requireTrustedOrigin, authController.updatePassword);
router.delete('/account', authMiddleware, requireTrustedOrigin, authController.deleteAccount);
router.post('/account/delete', authMiddleware, requireTrustedOrigin, authController.deleteAccount);

module.exports = router;

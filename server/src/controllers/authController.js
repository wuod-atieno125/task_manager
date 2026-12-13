

const authServices = require('../services/authServices');
const asyncHandler = require('../utils/asyncHandler');

const register = asyncHandler(async (req, res) => {
  const user = await authServices.registerUser(req.body);
  try {
    const code = await authServices.createEmailVerificationCode(user.id);
    await authServices.sendVerificationEmail(user, code);
  } catch (error) {
    try {
      await authServices.deleteUnverifiedUser(user.id);
    } catch (cleanupError) {
      console.error(`Could not clean up unverified account ${user.id}:`, cleanupError.message);
    }
    throw error;
  }
  res.status(201).json({
    status: 'success',
    message: 'Account created. Enter the verification code sent to your email address.',
    data: { email: user.email },
  });
});

const verifyEmail = asyncHandler(async (req, res) => {
  const user = await authServices.verifyEmail(req.body?.email, req.body?.code);
  req.session.regenerate((error) => {
    if (error) {
      return res.status(500).json({
        status: 'error',
        message: 'Email verified, but a session could not be created. Please sign in.',
      });
    }
    req.session.userId = user.id;
    req.session.createdAt = Date.now();
    return res.status(200).json({
      status: 'success',
      message: 'Email verified.',
      data: { user },
    });
  });
});

const resendVerification = asyncHandler(async (req, res) => {
  await authServices.resendVerificationEmail(req.body?.email);
  res.status(200).json({
    status: 'success',
    message: 'If that account needs verification, a new six-digit code has been sent.',
  });
});

const requestPasswordRecovery = asyncHandler(async (req, res) => {
  await authServices.requestPasswordRecovery(req.body?.email);
  res.status(200).json({
    status: 'success',
    message: 'If an account exists for that email, a six-digit recovery code has been sent.',
  });
});

const resetPasswordWithCode = asyncHandler(async (req, res) => {
  await authServices.resetPasswordWithCode(req.body);
  res.status(200).json({
    status: 'success',
    message: 'Password reset successfully. Please sign in with your new password.',
  });
});

const login = asyncHandler(async (req, res) => {
  const user = await authServices.loginUser(req.body);

  req.session.regenerate((error) => {
    if (error) {
      return res.status(500).json({
        status: 'error',
        message: 'Login succeeded, but the session could not be created.',
      });
    }
    req.session.userId = user.id;
    req.session.createdAt = Date.now();
    return res.status(200).json({
      status: 'success',
      message: 'Login successful.',
      data: { user },
    });
  });
});

const getCurrentUser = asyncHandler(async (req, res) => {
  const user = await authServices.getUserById(req.session.userId);

  if (!user) {
    return res.status(401).json({
      status: 'error',
      message: 'User account not found. Please log in again.',
    });
  }

  res.status(200).json({
    status: 'success',
    data: { user },
  });
});

const logout = asyncHandler(async (req, res) => {
  req.session.destroy((error) => {
    if (error) {
      return res.status(500).json({
        status: 'error',
        message: 'Could not log out.',
      });
    }

    res.clearCookie('connect.sid');

    return res.status(200).json({
      status: 'success',
      message: 'Logout successful.',
    });
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const user = await authServices.updateProfile(req.session.userId, req.body);
  res.status(200).json({ status: 'success', message: 'Profile updated.', data: { user } });
});

const updatePassword = asyncHandler(async (req, res) => {
  await authServices.updatePassword(req.session.userId, req.body, req.sessionID);
  res.status(200).json({ status: 'success', message: 'Password updated.' });
});

const deleteAccount = asyncHandler(async (req, res) => {
  await authServices.deleteAccount(req.session.userId, req.body.currentPassword);
  req.session.destroy((error) => {
    if (error) return res.status(500).json({ status: 'error', message: 'Account deleted, but the session could not be cleared.' });
    res.clearCookie('connect.sid');
    return res.status(200).json({ status: 'success', message: 'Account deleted.' });
  });
});

const extendSession = asyncHandler(async (req, res) => {
  req.session.touch();
  res.status(200).json({
    status: 'success',
    data: { expiresIn: 10 * 60 * 1000 },
  });
});

module.exports = {
  register,
  verifyEmail,
  resendVerification,
  requestPasswordRecovery,
  resetPasswordWithCode,
  login,
  logout,
  getCurrentUser,
  updateProfile,
  updatePassword,
  deleteAccount,
  extendSession
};

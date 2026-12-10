
const bycript = require('bcrypt');
const crypto = require('node:crypto');

const userRepository = require('../repositories/userRepository');
const pool = require('../config/database');
const emailService = require('./emailService');

function assertVerificationEmailConfigured() {
  emailService.assertEmailConfigured();
}

function validatePassword(password) {
  if (typeof password !== 'string') {
    throw accountError('Password is required.', 400);
  }
  if (
    password.length < 8 ||
    password.length > 72 ||
    Buffer.byteLength(password, 'utf8') > 72 ||
    !/[A-Za-z]/.test(password) ||
    !/\d/.test(password) ||
    !/[^A-Za-z0-9\s]/.test(password)
  ) {
    throw accountError(
      'Password must be 8-72 characters, fit within 72 bytes, and include letters, digits, and special characters.',
      400
    );
  }
}

async function registerUser(userData = {}) {
  const {
    name,
    email,
    password,
    timezone = 'Africa/Nairobi',
    termsAccepted,
  } = userData;

  // Check that all required fields are provided
  if (
    typeof name !== 'string' ||
        typeof email !== 'string' ||
        typeof password !== 'string' ||
        !name.trim() ||
        !email.trim() ||
        !password
  ) {
    const error = new Error(
      'Name, email, and password are required.'
    );
    error.statusCode = 400;
    throw error;
  }

  const normalName = name.trim();
  const normalEmail = email.trim().toLowerCase();

  // Validate email format
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  if (!emailPattern.test(normalEmail)) {
    const error = new Error(
      'Please provide a valid email address.'
    );
    error.statusCode = 400;
    throw error;
  }

  // Enforce the approved name-length requirement
  if (normalName.length < 2 || normalName.length > 40) {
    const error = new Error(
      'Name must be between 2 and 40 characters.'
    );
    error.statusCode = 400;
    throw error;
  }
  validatePassword(password);
  const normalTimezone = normalizeTimezone(timezone);
  if (termsAccepted !== true) {
    throw accountError('You must agree to the Terms and Privacy Policy.', 400);
  }
  assertVerificationEmailConfigured();

  // Prevent duplicate accounts
  const existingUser =
        await userRepository.findUserByEmail(normalEmail);

  if (existingUser) {
    const error = new Error(
      'User with this email already exists.'
    );
    error.statusCode = 400;
    throw error;
  }

  // Hash the password before storing it
  const passwordHash = await bycript.hash(password, 12);

  try {
    return await userRepository.createUser({
      name: normalName,
      email: normalEmail,
      passwordHash,
      timezone: normalTimezone,
    });
  } catch (error) {
    if (error.code === '23505') {
      throw accountError('User with this email already exists.', 400);
    }
    throw error;
  }
}

async function loginUser({email, password}){
  if (typeof email !== 'string' || typeof password !== 'string') {
    const error = new Error('Email and password are required.');
    error.statusCode = 400;
    throw error;
  }

  const normalEmail = email.trim().toLowerCase();

  const user = await userRepository.findUserByEmail(normalEmail);

  if (!user) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }

  const isPasswordValid = await bycript.compare(password, user.password_hash);

  if (!isPasswordValid) {
    const error = new Error('Invalid email or password');
    error.statusCode = 401;
    throw error;
  }

  if (!user.email_verified) {
    throw accountError('Verify your email address before signing in.', 403);
  }

  const safeUser = { ...user };
  delete safeUser.password_hash;

  return safeUser;
}
async function getUserById(id) {
  return await userRepository.findUserById(id);
}

async function sendVerificationEmail(user, code) {
  try {
    await emailService.sendEmail({
      to: user.email,
      subject: 'Your Jipange360 verification code',
      text: `Your Jipange360 verification code is ${code}. It expires in 10 minutes. If you did not create this account, you can ignore this email.`,
      html: `<p>Your Jipange360 verification code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>This code expires in 10 minutes. If you did not create this account, you can ignore this email.</p>`,
    });
  } catch (error) {
    console.error('Email verification delivery request failed:', error.code || error.message);
    throw accountError('Could not send the verification email. Check your email provider settings and try again.', 503);
  }
}

function hashVerificationCode(userId, salt, code) {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is required to hash verification codes.');
  return crypto.createHmac('sha256', secret).update(`${userId}:${salt}:${code}`).digest('hex');
}

async function createEmailVerificationCode(userId) {
  assertVerificationEmailConfigured();
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [userId]);
    await client.query(
      'UPDATE email_verification_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',
      [userId]
    );
    const salt = crypto.randomBytes(16).toString('hex');
    await client.query(
      `INSERT INTO email_verification_tokens (user_id, token_hash, token_salt, expires_at)
       VALUES ($1, $2, $3, now() + interval '10 minutes')`,
      [userId, hashVerificationCode(userId, salt, code), salt]
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return code;
}

async function resendVerificationEmail(email) {
  if (typeof email !== 'string' || !email.trim()) {
    throw accountError('Email is required.', 400);
  }
  assertVerificationEmailConfigured();
  const user = await userRepository.findUserByEmailForVerification(email.trim().toLowerCase());
  if (!user || user.email_verified) return;
  const code = await createEmailVerificationCode(user.id);
  await sendVerificationEmail(user, code);
}

async function verifyEmail(email, code) {
  if (typeof email !== 'string' || !email.trim() || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    throw accountError('Enter the six-digit verification code sent to your email address.', 400);
  }
  const normalEmail = email.trim().toLowerCase();
  const client = await pool.connect();
  let userId;
  let invalidCode = false;
  let transactionComplete = false;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT t.id, t.user_id, t.token_hash, t.token_salt, t.attempt_count
       FROM email_verification_tokens t
       JOIN users u ON u.id=t.user_id
       WHERE u.email=$1 AND t.used_at IS NULL AND t.expires_at > now()
       ORDER BY t.created_at DESC
       LIMIT 1
       FOR UPDATE OF t`,
      [normalEmail]
    );
    if (!rows[0]) {
      throw accountError('The verification code is invalid or expired. Request a new code.', 400);
    }
    const storedHash = Buffer.from(rows[0].token_hash, 'hex');
    const submittedHash = Buffer.from(hashVerificationCode(rows[0].user_id, rows[0].token_salt, code), 'hex');
    const codeMatches = storedHash.length === submittedHash.length &&
      crypto.timingSafeEqual(storedHash, submittedHash);
    if (rows[0].attempt_count >= 5 || !codeMatches) {
      invalidCode = true;
      if (rows[0].attempt_count < 5) {
        await client.query(
          `UPDATE email_verification_tokens
           SET attempt_count=attempt_count+1,
               used_at=CASE WHEN attempt_count+1 >= 5 THEN now() ELSE used_at END
           WHERE id=$1`,
          [rows[0].id]
        );
      }
      await client.query('COMMIT');
      transactionComplete = true;
    } else {
      userId = rows[0].user_id;
      await client.query(
        'UPDATE users SET email_verified = true WHERE id = $1 AND email_verified = false',
        [userId]
      );
      await client.query(
        'UPDATE email_verification_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
        [userId]
      );
      await client.query('COMMIT');
      transactionComplete = true;
    }
  } catch (error) {
    if (!transactionComplete) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  if (invalidCode) {
    throw accountError('The verification code is invalid or expired. Request a new code.', 400);
  }
  const user = await userRepository.findUserById(userId);
  if (!user) throw accountError('The account for this verification code no longer exists.', 404);
  return user;
}

async function requestPasswordRecovery(email) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    throw accountError('Enter a valid email address.', 400);
  }
  emailService.assertEmailConfigured();

  const normalEmail = email.trim().toLowerCase();
  const client = await pool.connect();
  let recoveryUser;
  let code;
  let tokenHash;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'SELECT id, email FROM users WHERE email=$1 AND email_verified=true FOR UPDATE',
      [normalEmail]
    );
    recoveryUser = rows[0];
    if (recoveryUser) {
      code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      const salt = crypto.randomBytes(16).toString('hex');
      tokenHash = hashVerificationCode(recoveryUser.id, salt, code);
      await client.query(
        'UPDATE password_recovery_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',
        [recoveryUser.id]
      );
      await client.query(
        `INSERT INTO password_recovery_tokens
          (user_id, token_hash, token_salt, expires_at)
         VALUES ($1, $2, $3, now() + interval '5 minutes')`,
        [recoveryUser.id, tokenHash, salt]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (!recoveryUser) return;

  try {
    await emailService.sendEmail({
      to: recoveryUser.email,
      subject: 'Your Jipange360 password recovery code',
      text: `Your password recovery code is ${code}. It expires in 5 minutes. If you did not request a password reset, you can ignore this email.`,
      html: `<p>Your Jipange360 password recovery code is:</p><p style="font-size:28px;font-weight:bold;letter-spacing:8px">${code}</p><p>This code expires in 5 minutes. If you did not request a password reset, you can ignore this email.</p>`,
    });
  } catch (error) {
    await pool.query(
      'UPDATE password_recovery_tokens SET used_at=now() WHERE user_id=$1 AND token_hash=$2 AND used_at IS NULL',
      [recoveryUser.id, tokenHash]
    );
    console.error('Password recovery email delivery failed:', error.code || error.message);
    throw accountError('Could not send the password recovery email. Please try again later.', 503);
  }
}

async function resetPasswordWithCode({ email, code, newPassword } = {}) {
  if (
    typeof email !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
    typeof code !== 'string' ||
    !/^\d{6}$/.test(code)
  ) {
    throw accountError('Enter a valid email address and the six-digit recovery code.', 400);
  }
  validatePassword(newPassword);

  const normalEmail = email.trim().toLowerCase();
  const client = await pool.connect();
  let invalidCode = false;
  let transactionComplete = false;
  try {
    await client.query('BEGIN');
    const { rows: userRows } = await client.query(
      'SELECT id FROM users WHERE email=$1 AND email_verified=true FOR UPDATE',
      [normalEmail]
    );
    if (!userRows[0]) {
      throw accountError('The recovery code is invalid or expired. Request a new code.', 400);
    }
    const { rows } = await client.query(
      `SELECT id, user_id, token_hash, token_salt, attempt_count
       FROM password_recovery_tokens
       WHERE user_id=$1 AND used_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE`,
      [userRows[0].id]
    );
    if (!rows[0]) {
      throw accountError('The recovery code is invalid or expired. Request a new code.', 400);
    }

    const token = rows[0];
    const storedHash = Buffer.from(token.token_hash, 'hex');
    const submittedHash = Buffer.from(
      hashVerificationCode(token.user_id, token.token_salt, code),
      'hex'
    );
    const codeMatches = storedHash.length === submittedHash.length &&
      crypto.timingSafeEqual(storedHash, submittedHash);
    if (token.attempt_count >= 5 || !codeMatches) {
      invalidCode = true;
      if (token.attempt_count < 5) {
        await client.query(
          `UPDATE password_recovery_tokens
           SET attempt_count=attempt_count+1,
               used_at=CASE WHEN attempt_count+1 >= 5 THEN now() ELSE used_at END
           WHERE id=$1`,
          [token.id]
        );
      }
      await client.query('COMMIT');
      transactionComplete = true;
    } else {
      const passwordHash = await bycript.hash(newPassword, 12);
      await client.query(
        'UPDATE users SET password_hash=$2 WHERE id=$1',
        [token.user_id, passwordHash]
      );
      await client.query(
        'UPDATE password_recovery_tokens SET used_at=now() WHERE user_id=$1 AND used_at IS NULL',
        [token.user_id]
      );
      await client.query(
        "DELETE FROM session WHERE sess->>'userId'=$1",
        [String(token.user_id)]
      );
      await client.query('COMMIT');
      transactionComplete = true;
    }
  } catch (error) {
    if (!transactionComplete) await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (invalidCode) {
    throw accountError('The recovery code is invalid or expired. Request a new code.', 400);
  }
}

async function deleteUnverifiedUser(userId) {
  return userRepository.deleteUnverifiedUser(userId);
}

function accountError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

function normalizeTimezone(timezone) {
  if (typeof timezone !== 'string' || !timezone.trim()) {
    throw accountError('Timezone is required.', 400);
  }
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timezone.trim() })
      .resolvedOptions().timeZone;
  } catch {
    throw accountError('Timezone is invalid.', 400);
  }
}

function validateProfilePicture(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw accountError('Invalid profile picture.', 400);
  const match = value.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) throw accountError('Use a PNG, JPEG, or WebP profile picture.', 400);
  const imageBytes = Buffer.from(match[2], 'base64');
  if (imageBytes.length > 1024 * 1024) {
    throw accountError('Profile pictures must be 1 MB or smaller.', 400);
  }
  const validImage = match[1] === 'png'
    ? imageBytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : match[1] === 'jpeg'
      ? imageBytes[0] === 0xff && imageBytes[1] === 0xd8 && imageBytes[2] === 0xff
      : imageBytes.toString('ascii', 0, 4) === 'RIFF' && imageBytes.toString('ascii', 8, 12) === 'WEBP';
  if (!validImage) throw accountError('The uploaded file is not a valid image.', 400);
  return value;
}

async function updateProfile(userId, { name, email, profilePicture, currentPassword, timezone, workDays, workStart, workEnd } = {}) {
  if (typeof name !== 'string' || typeof email !== 'string') {
    throw accountError('Name and email are required.', 400);
  }
  const normalName = name.trim();
  const normalEmail = email.trim().toLowerCase();
  if (normalName.length < 2 || normalName.length > 40) {
    throw accountError('Name must be between 2 and 40 characters.', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalEmail)) {
    throw accountError('Please provide a valid email address.', 400);
  }
  const existingUser = await userRepository.findUserCredentialsById(userId);
  if (!existingUser) throw accountError('Account not found. Please log in again.', 401);
  if (normalEmail !== existingUser.email.toLowerCase()) {
    if (typeof currentPassword !== 'string' || !(await bycript.compare(currentPassword, existingUser.password_hash))) {
      throw accountError('Enter your current password to change your email.', 401);
    }
  }
  if (await userRepository.findUserByEmailForOtherId(normalEmail, userId)) {
    throw accountError('An account with this email already exists.', 409);
  }
  const safePicture = profilePicture === undefined
    ? existingUser.profile_picture
    : validateProfilePicture(profilePicture);
  const normalTimezone = timezone === undefined ? undefined : normalizeTimezone(timezone);
  if (workDays !== undefined && (!Array.isArray(workDays) || workDays.some((day) => !Number.isInteger(day) || day < 1 || day > 7))) {
    throw accountError('Work days must contain values from 1 to 7.', 400);
  }
  try {
    return await userRepository.updateUserProfile(userId, {
      name: normalName,
      email: normalEmail,
      profilePicture: safePicture,
      timezone: normalTimezone,
      workDays: workDays || null,
      workStart: workStart || null,
      workEnd: workEnd || null,
    });
  } catch (error) {
    if (error.code === '23505') throw accountError('An account with this email already exists.', 409);
    throw error;
  }
}

async function updatePassword(userId, { currentPassword, newPassword } = {}, currentSessionId) {
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
    throw accountError('Current and new passwords are required.', 400);
  }
  validatePassword(newPassword);
  const user = await userRepository.findUserCredentialsById(userId);
  if (!user || !(await bycript.compare(currentPassword, user.password_hash))) {
    throw accountError('Current password is incorrect.', 401);
  }
  const passwordHash = await bycript.hash(newPassword, 12);
  await userRepository.updateUserPassword(userId, passwordHash, currentSessionId);
}

async function deleteAccount(userId, currentPassword) {
  if (typeof currentPassword !== 'string' || !currentPassword) {
    throw accountError('Enter your password to delete your account.', 400);
  }
  const user = await userRepository.findUserCredentialsById(userId);
  if (!user || !(await bycript.compare(currentPassword, user.password_hash))) {
    throw accountError('Password is incorrect.', 401);
  }
  return userRepository.deleteUserAndData(userId);
}

module.exports = {
  registerUser,
  loginUser,
  getUserById,
  createEmailVerificationCode,
  resendVerificationEmail,
  verifyEmail,
  requestPasswordRecovery,
  resetPasswordWithCode,
  sendVerificationEmail,
  deleteUnverifiedUser,
  updateProfile,
  updatePassword,
  deleteAccount,
}

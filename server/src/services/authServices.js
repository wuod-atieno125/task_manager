
const bycript = require('bcrypt');
const crypto = require('node:crypto');

const userRepository = require('../repositories/userRepository');
const pool = require('../config/database');

function assertVerificationEmailConfigured() {
  if (!process.env.EMAIL_PROVIDER_API_KEY) {
    throw accountError('Email verification is not configured. Set EMAIL_PROVIDER_API_KEY before registering.', 503);
  }
  if (process.env.NODE_ENV === 'production' && !process.env.CLIENT_ORIGIN) {
    throw accountError('Email verification is not configured. Set CLIENT_ORIGIN before registering.', 503);
  }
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

  const { password_hash, ...safeUser } = user;

  return safeUser;
}
async function getUserById(id) {
  return await userRepository.findUserById(id);
}

async function sendVerificationEmail(user, token) {
  const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
  const verificationUrl = new URL('/register', clientOrigin);
  verificationUrl.searchParams.set('token', token);
  const safeEmail = user.email.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.EMAIL_PROVIDER_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'Jipange360 <onboarding@resend.dev>',
        to: [user.email],
        subject: 'Verify your Jipange360 email',
        text: `Verify your email address to finish creating your Jipange360 account: ${verificationUrl}`,
        html: `<p>Verify your email address to finish creating your Jipange360 account.</p><p><a href="${verificationUrl}">Verify email address</a></p><p>This link expires in 24 hours. If you did not request this account, ignore this email sent to ${safeEmail}.</p>`,
      }),
      signal: AbortSignal.timeout(10000),
    });
  } catch (error) {
    console.error('Email verification delivery request failed:', error.message);
    throw accountError('Could not send the verification email. Check your email provider settings and try again.', 503);
  }
  if (!response.ok) {
    console.error(`Email verification delivery failed with status ${response.status}.`);
    throw accountError('Could not send the verification email. Check your email provider settings and try again.', 503);
  }
}

async function createEmailVerification(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO email_verification_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '24 hours')`,
    [userId, crypto.createHash('sha256').update(token).digest('hex')]
  );
  return token;
}

async function resendVerificationEmail(email) {
  if (typeof email !== 'string' || !email.trim()) {
    throw accountError('Email is required.', 400);
  }
  assertVerificationEmailConfigured();
  const user = await userRepository.findUserByEmailForVerification(email.trim().toLowerCase());
  if (!user || user.email_verified) return;
  const token = await createEmailVerification(user.id);
  await sendVerificationEmail(user, token);
}

async function verifyEmail(token) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 128) {
    throw accountError('This verification link is invalid or has expired. Request a new email link.', 400);
  }
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const client = await pool.connect();
  let userId;
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT user_id FROM email_verification_tokens
       WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
       FOR UPDATE`,
      [tokenHash]
    );
    if (!rows[0]) {
      throw accountError('This verification link is invalid or has expired. Request a new email link.', 400);
    }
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
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  const user = await userRepository.findUserById(userId);
  if (!user) throw accountError('The account for this verification link no longer exists.', 404);
  return user;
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
  createEmailVerification,
  resendVerificationEmail,
  verifyEmail,
  sendVerificationEmail,
  deleteUnverifiedUser,
  updateProfile,
  updatePassword,
  deleteAccount,
}

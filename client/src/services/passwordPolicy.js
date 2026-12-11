function isStrongPassword(password) {
  return typeof password === 'string' &&
    password.length >= 8 &&
    password.length <= 72 &&
    new TextEncoder().encode(password).length <= 72 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9\s]/.test(password)
}

const passwordPolicyMessage =
  'Password must be 8-72 characters, fit within 72 bytes, and include letters, digits, and special characters.'

export { isStrongPassword, passwordPolicyMessage }

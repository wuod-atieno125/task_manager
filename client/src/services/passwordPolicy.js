function isStrongPassword(password) {
  return typeof password === 'string' &&
    password.length >= 6 &&
    password.length <= 72 &&
    /[A-Za-z]/.test(password) &&
    /\d/.test(password) &&
    /[^A-Za-z0-9\s]/.test(password)
}

const passwordPolicyMessage =
  'Password must be 6-72 characters and include letters, digits, and special characters.'

export { isStrongPassword, passwordPolicyMessage }

const USER_ROLES = [
  "admin",
  "buyer",
  "seller",
];

const USER_STATUS = [
  "active",
  "inactive",
  "blocked",
];

function validateUserData(data) {
  const errors = {};

  if (!data.name || !String(data.name).trim()) {
    errors.name = "Name is required";
  }

  if (!data.email || !String(data.email).trim()) {
    errors.email = "Email is required";
  }

  if (data.email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(data.email)) {
      errors.email = "Invalid email address";
    }
  }

  if (!data.password) {
    errors.password = "Password is required";
  }

  if (data.password && data.password.length < 6) {
    errors.password = "Password must be at least 6 characters";
  }

  if (data.role && !USER_ROLES.includes(data.role)) {
    errors.role = "Invalid user role";
  }

  if (data.status && !USER_STATUS.includes(data.status)) {
    errors.status = "Invalid user status";
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
  };
}

module.exports = {
  USER_ROLES,
  USER_STATUS,
  validateUserData,
};
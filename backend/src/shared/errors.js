// Application errors that map onto the documented error envelope:
// { success: false, error: { code, message, details } }

export class AppError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends AppError {
  constructor(details = [], message = 'Please check the submitted fields.') {
    super(400, 'VALIDATION_ERROR', message, details);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found.', details = []) {
    super(404, 'NOT_FOUND', message, details);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  constructor(message = 'The request conflicts with existing data.', details = []) {
    super(409, 'CONFLICT', message, details);
    this.name = 'ConflictError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(code = 'DEMO_IDENTITY_REQUIRED', message = 'Choose a demo participant to continue.', details = []) {
    super(401, code, message, details);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'This participant is not allowed to do that.', details = []) {
    super(403, 'FORBIDDEN', message, details);
    this.name = 'ForbiddenError';
  }
}

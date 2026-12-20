export class ReportingError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'ReportingError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const validationError = (details) =>
  new ReportingError(400, 'VALIDATION_ERROR', 'Please check the submitted fields.', details);
export const notFoundError = (message) => new ReportingError(404, 'NOT_FOUND', message);
export const forbiddenError = (message) => new ReportingError(403, 'FORBIDDEN', message);

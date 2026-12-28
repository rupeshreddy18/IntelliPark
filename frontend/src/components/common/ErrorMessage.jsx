import { FiAlertCircle } from "react-icons/fi";

/**
 * ErrorMessage — Displays an error alert.
 */
const ErrorMessage = ({ message, onRetry }) => {
  if (!message) return null;

  return (
    <div className="alert alert-error error-message" role="alert">
      <FiAlertCircle aria-hidden="true" />
      <span>{message}</span>
      {onRetry && (
        <button
          type="button"
          className="btn btn-sm btn-secondary"
          onClick={onRetry}
        >
          Retry
        </button>
      )}
    </div>
  );
};

export default ErrorMessage;

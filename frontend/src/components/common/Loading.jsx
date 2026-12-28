const Loading = ({ message = "Loading…", variant = "dashboard" }) => (
  <div className="loading-container product-loading" role="status" aria-busy="true">
    <p className="loading-caption"><span className="loading-spinner" aria-hidden="true" />{message}</p>
    <div className={"skeleton-layout skeleton-" + variant} aria-hidden="true">
      {Array.from({ length: variant === "table" ? 5 : variant === "list" ? 3 : 4 }, (_, index) => (
        <div className="skeleton-panel" key={index}><span className="skeleton-line short" /><span className="skeleton-line" /><span className="skeleton-line medium" /></div>
      ))}
    </div>
  </div>
);
export default Loading;

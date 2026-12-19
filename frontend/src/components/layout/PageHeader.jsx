import usePageTitle from './usePageTitle.js';

export default function PageHeader({ title, description, actions = null }) {
  usePageTitle(title);
  return (
    <div className="page-header">
      <div>
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="form-actions">{actions}</div> : null}
    </div>
  );
}

import { LinkButton } from '../components/common/Button.jsx';
import PageHeader from '../components/layout/PageHeader.jsx';
import { ROUTES } from './routes.js';

export default function NotFoundPage() {
  return (
    <>
      <PageHeader
        title="Page not found"
        description="This address does not match any SolarGrid Ledger page. Check the link, or return to a main section."
      />
      <div className="form-actions">
        <LinkButton to={ROUTES.dashboard}>Go to dashboard</LinkButton>
        <LinkButton to={ROUTES.marketplace} variant="secondary">Browse marketplace</LinkButton>
      </div>
    </>
  );
}

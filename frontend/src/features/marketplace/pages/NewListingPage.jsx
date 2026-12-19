import { ROUTES } from '../../../app/routes.js';
import { LinkButton } from '../../../components/common/Button.jsx';
import Card from '../../../components/common/Card.jsx';
import DemoNotice from '../../../components/common/DemoNotice.jsx';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import NewListingForm from '../components/NewListingForm.jsx';

export default function NewListingPage() {
  return (
    <div className="stack">
      <PageHeader
        title="Create energy listing"
        description="Offer surplus energy to other participants. Set how much you will sell, the price per kWh, and when the offer ends."
        actions={<LinkButton to={ROUTES.marketplace} variant="secondary">Back to marketplace</LinkButton>}
      />
      <DemoNotice>
        Demo form. You can fill it in and check it, but no listing is created, saved, or published.
      </DemoNotice>
      <Card title="Listing details" headingLevel={2}>
        <NewListingForm />
      </Card>
    </div>
  );
}

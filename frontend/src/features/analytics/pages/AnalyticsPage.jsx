import DemoNotice from '../../../components/common/DemoNotice.jsx';
import ViewStateSwitcher from '../../../components/feedback/ViewStateSwitcher.jsx';
import useViewState from '../../../components/feedback/useViewState.js';
import PageHeader from '../../../components/layout/PageHeader.jsx';
import SurplusLeadersSection from '../components/SurplusLeadersSection.jsx';
import UnlistedSurplusSection from '../components/UnlistedSurplusSection.jsx';
import ZoneRevenueSection from '../components/ZoneRevenueSection.jsx';
import { SAMPLE_SURPLUS_LEADERS, SAMPLE_UNLISTED_SURPLUS, SAMPLE_ZONE_REVENUE } from '../services/sampleAnalytics.js';

export default function AnalyticsPage() {
  const viewState = useViewState();
  const pick = (rows) => (viewState === 'empty' ? [] : rows);

  return (
    <div className="stack">
      <PageHeader
        title="Analytics"
        description="Three views of the microgrid: who leads on surplus, who could be selling but is not, and how each zone trades."
      />
      <DemoNotice>
        All figures are fictional sample data. Each analysis will be calculated by the backend once the analytics API is connected.
      </DemoNotice>
      <ViewStateSwitcher />
      <SurplusLeadersSection state={viewState} rows={pick(SAMPLE_SURPLUS_LEADERS)} />
      <UnlistedSurplusSection state={viewState} rows={pick(SAMPLE_UNLISTED_SURPLUS)} />
      <ZoneRevenueSection state={viewState} rows={pick(SAMPLE_ZONE_REVENUE)} />
    </div>
  );
}

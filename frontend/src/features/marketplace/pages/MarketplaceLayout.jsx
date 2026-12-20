import { Outlet } from 'react-router-dom';
import DemoIdentityBar from '../components/DemoIdentityBar.jsx';
import { DemoIdentityProvider } from '../context/DemoIdentityContext.jsx';
import '../marketplace.css';

// Wraps every marketplace page so they share one demo participant choice.
export default function MarketplaceLayout() {
  return (
    <DemoIdentityProvider>
      <div className="marketplace">
        <DemoIdentityBar />
        <Outlet />
      </div>
    </DemoIdentityProvider>
  );
}

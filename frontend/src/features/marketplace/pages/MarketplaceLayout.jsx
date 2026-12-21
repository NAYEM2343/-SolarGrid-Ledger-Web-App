import { Outlet } from 'react-router-dom';
import '../marketplace.css';

// Marketplace route layout wrapper. DemoIdentityProvider & DemoIdentityBar
// now live globally in App.jsx / AppShell.jsx.
export default function MarketplaceLayout() {
  return (
    <div className="marketplace">
      <Outlet />
    </div>
  );
}

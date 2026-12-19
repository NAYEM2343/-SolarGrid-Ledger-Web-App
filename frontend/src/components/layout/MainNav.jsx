import { NavLink } from 'react-router-dom';
import { NAV_ITEMS } from '../../app/routes.js';

export default function MainNav() {
  return (
    <nav className="main-nav" aria-label="Main">
      <ul>
        {NAV_ITEMS.map((item) => (
          <li key={item.to}>
            <NavLink to={item.to}>{item.label}</NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
